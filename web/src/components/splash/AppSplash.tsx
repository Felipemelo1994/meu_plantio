import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../../lib/auth';
import bodySrc from '../../assets/splash/logo-body.png';
import backdropSrc from '../../assets/splash/splash-bg.webp';
import { ART, BRUSH, BRUSH_LENGTH, HEAD, LEAVES, SPIRAL_CENTER } from './logoArt';

/*
 * Abertura do site: a mesma animação do app (mobile/src/components/splash/AppSplash.tsx). O logo se desenha
 * sozinho, sem troca de imagem: um pincel percorre a faixa verde da espiral do miolo para fora, revelando o
 * próprio logo, enquanto a câmera se aproxima devagar. As folhas brotam quando a última volta passa por elas.
 * O logo gira de leve, a câmera mergulha no centro da espiral (desfocando e sumindo) e a página aparece por
 * baixo, ainda desfocada e um pouco menor. Atrás do logo fica a paisagem do fundo, escurecida, que surge quando
 * carrega (sem atrasar a animação) e acompanha a câmera bem menos que o logo, como algo mais distante.
 *
 * Tudo sai de um relógio só (performance.now), escrito direto no DOM a cada quadro, sem renderizar o React.
 */

/** Linha do tempo (ms), a mesma do app. */
const T = {
  shadow: [0, 450], // a sombra em volta do logo escurece o fundo antes do pincel ganhar corpo
  draw: [80, 1700], // o pincel desenha o logo, do miolo para fora
  fill: [1700, 160], // garante os últimos pixels que o pincel não alcança (imperceptível)
  leaf: 420, // duração do broto de cada folha (começa quando o pincel passa por ela)
  push: [300, 1850], // aproximação lenta (1 -> 1,2)
  tilt: [1600, 950], // giro leve no fim do desenho e no mergulho
  zoom: [2150, 380], // mergulho no centro da espiral
  fade: [2310, 220], // o logo some durante o mergulho
  reveal: [2410, 540], // a página aparece
} as const;
const TOTAL = T.reveal[0] + T.reveal[1];

/** Com "reduzir movimento": o logo pronto aparece e some com fades curtos. */
const T_REDUCED = { logoIn: [0, 250], logoOut: [850, 250], reveal: [950, 400] } as const;
const TOTAL_REDUCED = T_REDUCED.reveal[0] + T_REDUCED.reveal[1];

/** Espera máxima pela sessão e pelas imagens antes de começar mesmo assim. */
const MAX_WAIT_MS = 3000;

/* ---------- Curvas ---------- */

function span(t: number, [start, duration]: readonly number[]) {
  return Math.min(1, Math.max(0, (t - start) / duration));
}
const easeInOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeInOutQuad = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
const easeInOutSine = (x: number) => -(Math.cos(Math.PI * x) - 1) / 2;
function easeOutBack(x: number) {
  const c1 = 1.6;
  return 1 + (c1 + 1) * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}
/** cubic-bezier(x1, y1, x2, y2) como função (busca binária no x, como o CSS). */
function bezier(x1: number, y1: number, x2: number, y2: number) {
  const at = (a: number, b: number, s: number) => 3 * (1 - s) * (1 - s) * s * a + 3 * (1 - s) * s * s * b + s * s * s;
  return (x: number) => {
    if (x <= 0 || x >= 1) return x <= 0 ? 0 : 1;
    let lo = 0;
    let hi = 1;
    let s = x;
    for (let i = 0; i < 24; i++) {
      s = (lo + hi) / 2;
      if (at(x1, x2, s) < x) lo = s;
      else hi = s;
    }
    return at(y1, y2, s);
  };
}
/** O pincel: arranca suave, segue quase constante e assenta no fim. */
const easeDraw = bezier(0.45, 0.04, 0.3, 1);

/** Instante (ms) em que o pincel chega a uma fração do caminho: é quando a folha daquele ponto brota. */
function drawTimeAt(fraction: number) {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (easeDraw(mid) < fraction) lo = mid;
    else hi = mid;
  }
  return T.draw[0] + T.draw[1] * hi;
}
const LEAF_START = LEAVES.map((leaf) => drawTimeAt(leaf.at));

/* ---------- Geometria ---------- */

/** Lado do logo na tela: o do app (150) em telas de celular, um pouco maior em telas grandes. */
function logoSize() {
  const short = Math.min(window.innerWidth, window.innerHeight);
  return Math.round(Math.min(190, Math.max(130, short * 0.2)));
}

function geometry(logo: number) {
  const u = logo / ART;
  const pad = logo / 2; // folga em volta: o desfoque do mergulho não é cortado na borda da camada
  return {
    logo,
    u,
    pad,
    stage: logo + pad * 2,
    hx: pad + HEAD.x * u,
    hy: pad + HEAD.y * u,
    /** Escala do desfoque: o do app foi pensado para o logo de 150. */
    k: logo / 150,
  };
}

/**
 * Chama `cb` quando a página terminar de montar por baixo: o navegador fica ocioso e mais alguns quadros passam.
 * Começar antes faria o pincel engasgar enquanto a página monta. Devolve uma função que cancela a espera.
 */
function whenSettled(cb: () => void, frames = 3) {
  let raf = 0;
  let idle = 0;
  let cancelled = false;
  const next = (left: number) => {
    raf = requestAnimationFrame(() => {
      if (cancelled) return;
      if (left > 1) next(left - 1);
      else cb();
    });
  };
  // O Safari não tem requestIdleCallback: lá espera um pouco
  const hasIdle = typeof window.requestIdleCallback === 'function';
  if (hasIdle) idle = window.requestIdleCallback(() => next(frames), { timeout: 1200 });
  else idle = window.setTimeout(() => next(frames), 60);
  return () => {
    cancelled = true;
    cancelAnimationFrame(raf);
    if (hasIdle) window.cancelIdleCallback(idle);
    else clearTimeout(idle);
  };
}

/**
 * Prepara a página para a revelação. Com `transform` e `filter` no #root, o que é `position: fixed` lá dentro
 * (a moldura do app, `.app-frame`) passa a se posicionar no #root em vez da janela. Como a moldura é fixa, o
 * #root não tem altura e ela ficaria achatada até o efeito sair. Com a altura da janela, o #root ocupa o mesmo
 * lugar dela e a moldura fica do tamanho certo o tempo todo.
 */
function holdPage(root: HTMLElement) {
  root.style.minHeight = `${window.innerHeight}px`;
  root.style.transformOrigin = `50% ${window.scrollY + window.innerHeight / 2}px`;
}

/** Tira o efeito da revelação da página (sem transformação, o `position: fixed` volta a valer para a janela). */
function clearPage(root: HTMLElement | null) {
  if (!root) return;
  root.style.transform = '';
  root.style.transformOrigin = '';
  root.style.filter = '';
  root.style.minHeight = '';
}

/** Folga no tracejado: o trecho começa invisível de verdade, sem a ponta redonda aparecer antes da hora. */
const DASH_PAD = 2;

export function AppSplash() {
  const { loading } = useAuth();
  const [reduce] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [g] = useState(() => geometry(logoSize()));
  const [imagesReady, setImagesReady] = useState(false);
  const [backdropReady, setBackdropReady] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [done, setDone] = useState(false);

  const curtain = useRef<HTMLDivElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const shadow = useRef<HTMLDivElement>(null);
  const strokes = useRef<(SVGPathElement | null)[]>([]);
  const fill = useRef<SVGRectElement>(null);
  const leaves = useRef<(HTMLImageElement | null)[]>([]);

  // A capa do index.html (mesma cor de fundo) segura a tela até aqui; agora esta abertura cobre a página
  useEffect(() => document.getElementById('boot-splash')?.remove(), []);

  // Sem barra de rolagem enquanto a abertura está na tela. Na revelação, o #root ganha `transform`, `filter` e
  // a altura da janela arredondada, e tudo que é `position: fixed` lá dentro passa a contar para a altura da
  // página: um painel escondido fora da tela ou menos de 1px de arredondamento (zoom do Windows) bastava para
  // a barra aparecer até o efeito acabar.
  useEffect(() => {
    if (done) return;
    const html = document.documentElement;
    html.style.overflow = 'hidden';
    return () => {
      html.style.overflow = '';
    };
  }, [done]);

  // As imagens do logo prontas para desenhar, para nada surgir pela metade
  useEffect(() => {
    let alive = true;
    Promise.all(
      [bodySrc, ...LEAVES.map((l) => l.src)].map((src) => {
        const img = new Image();
        img.src = src;
        return img.decode().catch(() => undefined);
      }),
    ).then(() => alive && setImagesReady(true));
    // A paisagem do fundo é a imagem maior: a animação não espera por ela, que surge quando chegar
    const bg = new Image();
    bg.src = backdropSrc;
    bg.decode().then(
      () => alive && setBackdropReady(true),
      () => undefined,
    );
    const id = window.setTimeout(() => setTimedOut(true), MAX_WAIT_MS);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, []);

  // Começa com a sessão verificada (a página por baixo já é a certa, não o "carregando") e a página montada
  const ready = (imagesReady && !loading) || timedOut;
  useEffect(() => {
    if (!ready) return;
    const root = document.getElementById('root');
    let raf = 0;
    const paint = (t: number) => {
      if (reduce) {
        const logo = easeInOutQuad(span(t, T_REDUCED.logoIn)) * (1 - easeInOutQuad(span(t, T_REDUCED.logoOut)));
        if (stage.current) stage.current.style.opacity = `${logo}`;
        if (curtain.current) curtain.current.style.opacity = `${1 - easeInOutCubic(span(t, T_REDUCED.reveal))}`;
        return;
      }
      if (shadow.current) shadow.current.style.opacity = `${easeInOutQuad(span(t, T.shadow))}`;
      // O pincel: cada trecho mostra a parte do caminho que ele já percorreu
      const reach = easeDraw(span(t, T.draw)) * BRUSH_LENGTH;
      BRUSH.forEach((seg, i) => {
        const el = strokes.current[i];
        if (!el) return;
        const shown = Math.min(seg.len, Math.max(0, reach - seg.start));
        el.style.opacity = shown > 0 ? '1' : '0';
        el.style.strokeDashoffset = `${seg.len + DASH_PAD - shown}`;
      });
      if (fill.current) fill.current.style.opacity = `${span(t, T.fill)}`;
      // Cada folha brota quando o pincel passa por ela: cresce passando um pouco do tamanho, vinda de perto do centro
      LEAVES.forEach((leaf, i) => {
        const el = leaves.current[i];
        if (!el) return;
        const p = span(t, [LEAF_START[i], T.leaf]);
        const e = easeOutBack(p);
        const fx = (SPIRAL_CENTER.x - (leaf.x + leaf.w / 2)) * 0.3 * g.u;
        const fy = (SPIRAL_CENTER.y - (leaf.y + leaf.h / 2)) * 0.3 * g.u;
        el.style.opacity = `${Math.min(1, p / 0.3)}`;
        el.style.transform = `translate(${fx * (1 - e)}px, ${fy * (1 - e)}px) rotate(${-28 * (1 - e)}deg) scale(${Math.max(0.001, e)})`;
      });
      // Câmera: aproximação lenta, giro leve e o mergulho no centro da espiral (acelerando, desfocando e sumindo)
      const push = 1 + 0.2 * easeInOutQuad(span(t, T.push));
      const z = span(t, T.zoom);
      const f = span(t, T.fade);
      if (stage.current) {
        const s = stage.current.style;
        s.opacity = `${1 - f * f}`;
        s.transform = `scale(${push * (1 + 5 * z * z * z)}) rotate(${10 * easeInOutSine(span(t, T.tilt))}deg)`;
        s.filter = z > 0 ? `blur(${16 * g.k * z * z}px)` : '';
      }
      // O fundo, mais distante, acompanha bem menos: aproxima um pouco e avança no mergulho
      if (backdrop.current) {
        const scale = (1 + 0.05 * easeInOutQuad(span(t, T.push))) * (1 + 0.15 * z * z * z);
        backdrop.current.style.transform = `scale(${scale})`;
      }
      // A página aparece: cresce de 94% para 100% e perde o desfoque
      const r = easeInOutCubic(span(t, T.reveal));
      if (curtain.current) curtain.current.style.opacity = `${1 - r}`;
      if (root && t >= T.reveal[0]) {
        if (r < 1) {
          holdPage(root);
          root.style.transform = `scale(${0.94 + 0.06 * r})`;
          root.style.filter = `blur(${10 * (1 - r)}px)`;
        } else clearPage(root);
      }
    };
    const total = reduce ? TOTAL_REDUCED : TOTAL;
    const cancelWait = whenSettled(() => {
      const t0 = performance.now();
      const frame = (now: number) => {
        const t = Math.max(0, now - t0);
        paint(t);
        if (t < total) raf = requestAnimationFrame(frame);
        else {
          clearPage(root);
          setDone(true);
        }
      };
      raf = requestAnimationFrame(frame);
    });
    return () => {
      cancelWait();
      cancelAnimationFrame(raf);
      clearPage(root);
    };
  }, [ready, reduce, g]);

  if (done) return null;

  const box = { left: g.pad, top: g.pad, width: g.logo, height: g.logo };
  return createPortal(
    <div ref={curtain} className="app-splash" role="status" aria-label="Abrindo o Meu Plantio">
      <div className={`app-splash-backdrop${backdropReady ? ' is-ready' : ''}`} aria-hidden="true">
        <div ref={backdrop} className="app-splash-backdrop-image" style={{ backgroundImage: `url(${backdropSrc})` }} />
      </div>
      <div
        ref={stage}
        className="app-splash-stage"
        aria-hidden="true"
        style={{ width: g.stage, height: g.stage, transformOrigin: `${g.hx}px ${g.hy}px`, opacity: reduce ? 0 : 1 }}
      >
        {/* Sombra em volta do logo (com "reduzir movimento" aparece junto com ele) */}
        <div ref={shadow} className="app-splash-shadow" style={{ opacity: reduce ? 1 : 0 }} />
        <svg className="app-splash-layer" style={box} viewBox={`0 0 ${ART} ${ART}`}>
          {reduce ? null : (
            <defs>
              {/* O pincel: o que ele já pintou mostra a imagem do logo */}
              <mask id="app-splash-brush" maskUnits="userSpaceOnUse" x={0} y={0} width={ART} height={ART}>
                {BRUSH.map((seg, i) => (
                  <path
                    key={seg.start}
                    ref={(el) => {
                      strokes.current[i] = el;
                    }}
                    d={seg.d}
                    fill="none"
                    stroke="#fff"
                    strokeWidth={seg.w}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray={`${seg.len + DASH_PAD} ${seg.len + DASH_PAD}`}
                    style={{ strokeDashoffset: seg.len + DASH_PAD, opacity: 0 }}
                  />
                ))}
                <rect ref={fill} width={ART} height={ART} fill="#fff" style={{ opacity: 0 }} />
              </mask>
            </defs>
          )}
          <image href={bodySrc} width={ART} height={ART} mask={reduce ? undefined : 'url(#app-splash-brush)'} />
        </svg>
        <div className="app-splash-layer" style={box}>
          {LEAVES.map((leaf, i) => (
            <img
              key={leaf.src}
              ref={(el) => {
                leaves.current[i] = el;
              }}
              className="app-splash-layer"
              src={leaf.src}
              alt=""
              draggable={false}
              style={{
                left: leaf.x * g.u,
                top: leaf.y * g.u,
                width: leaf.w * g.u,
                height: leaf.h * g.u,
                opacity: reduce ? 1 : 0,
              }}
            />
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
