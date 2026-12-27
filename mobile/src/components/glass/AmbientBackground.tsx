import { createContext, useContext, useState, type ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions, type ImageSourcePropType } from 'react-native';
import Svg, { Defs, Image as SvgImage, Mask, RadialGradient, LinearGradient as SvgLinear, Rect, Stop } from 'react-native-svg';
import { useTheme } from '@/theme/ThemeProvider';
import { BackgroundBlurTarget } from './BlurTargets';

export type GlowLevel = 'strong' | 'soft' | 'none';

/** Opacidade da arte opcional (`art`): bem apagada, só o desenho aparece de leve, sem disputar com o conteúdo. */
const ART_OPACITY = 0.12;
/**
 * Quanto da arte aparece em cada altura da tela (0 = topo, 1 = base): inteira no alto, em volta do logo, e bem
 * mais fraca do meio para baixo, onde ficam os textos (os campos, de vidro fosco, já a desfocam em manchas).
 */
const ART_FADE: readonly (readonly [number, number])[] = [
  [0, 1],
  [0.3, 1],
  [0.55, 0.45],
  [1, 0.35],
];

/** Verdadeiro quando um ancestral (ex.: o layout das abas) já desenha o fundo. */
const SharedBackground = createContext(false);

/**
 * Manchas do gradiente de malha: cada uma é um brilho radial suave que some até a transparência.
 * Posições e raios em frações da tela (x e r pela largura, y pela altura). Verdes escuros com cantos
 * acinzentados, como numa malha de cores difusa.
 */
type Blob = { id: string; x: number; y: number; r: number; color: string; opacity: number };
const darkBlobs: Blob[] = [
  { id: 'top', x: 0.55, y: 0.16, r: 1.05, color: '#1C7F4B', opacity: 0.9 }, // brilho principal, alto e ao centro
  { id: 'right', x: 1.05, y: 0.46, r: 0.9, color: '#0F5E37', opacity: 0.75 },
  { id: 'left', x: -0.1, y: 0.62, r: 0.85, color: '#0B4A33', opacity: 0.65 }, // verde mais azulado
  { id: 'cornerTL', x: -0.05, y: -0.02, r: 0.75, color: '#33433B', opacity: 0.55 }, // canto cinza-esverdeado
  { id: 'cornerTR', x: 1.05, y: 0.02, r: 0.6, color: '#25332C', opacity: 0.5 },
  // Parte de baixo: verdes também, um pouco mais fundos que os de cima
  { id: 'bottomLeft', x: 0.08, y: 1.02, r: 0.95, color: '#146B40', opacity: 0.75 },
  { id: 'bottomRight', x: 0.98, y: 0.9, r: 0.8, color: '#0E5233', opacity: 0.65 },
  { id: 'low', x: 0.5, y: 0.82, r: 0.7, color: '#0B3F27', opacity: 0.5 },
];

/** No tema claro: as mesmas manchas em verdes-menta suaves sobre o fundo gelo. */
const lightBlobs: Blob[] = [
  { id: 'top', x: 0.55, y: 0.16, r: 1.05, color: '#7FD9A4', opacity: 0.55 },
  { id: 'right', x: 1.05, y: 0.46, r: 0.9, color: '#A9E5C2', opacity: 0.5 },
  { id: 'left', x: -0.1, y: 0.62, r: 0.85, color: '#A3DCCB', opacity: 0.45 },
  { id: 'cornerTL', x: -0.05, y: -0.02, r: 0.75, color: '#DCE6DF', opacity: 0.6 },
  { id: 'cornerTR', x: 1.05, y: 0.02, r: 0.6, color: '#E3EAE5', opacity: 0.55 },
  { id: 'bottomLeft', x: 0.08, y: 1.02, r: 0.95, color: '#BDE8CD', opacity: 0.55 },
  { id: 'bottomRight', x: 0.98, y: 0.9, r: 0.8, color: '#C9EBD6', opacity: 0.5 },
  { id: 'low', x: 0.5, y: 0.82, r: 0.7, color: '#D5F0DF', opacity: 0.45 },
];

/**
 * Fundo em gradiente de malha: manchas difusas de verde escuro sobre preto, com cantos acinzentados no alto
 * e verdes mais fundos embaixo.
 *
 * Use `shared` num layout de navegação (ex.: abas) para desenhar o fundo uma vez só, atrás das telas:
 * as telas dentro dele ficam transparentes e, na troca, só o conteúdo se move. Se cada tela desenhasse o
 * próprio fundo, as duas ficariam semitransparentes ao mesmo tempo durante a animação e o fundo
 * "apagaria" no meio, o que aparece como uma sombra entre as telas.
 *
 * `art` põe uma imagem bem apagada por cima das manchas, cobrindo a tela (ex.: a paisagem nas telas de entrada):
 * aparece no alto e some do meio para baixo, para não atrapalhar a leitura dos campos.
 */
export function AmbientBackground({
  children,
  glow = 'soft',
  shared,
  art,
}: {
  children?: ReactNode;
  glow?: GlowLevel;
  shared?: boolean;
  art?: ImageSourcePropType;
}) {
  const { colors } = useTheme();
  // Tamanho real da área (no Android a altura da janela não inclui a barra de gestos, e o fundo ficaria curto)
  const win = useWindowDimensions();
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const w = size?.w ?? win.width;
  const h = size?.h ?? win.height;
  const inShared = useContext(SharedBackground);
  const dark = colors.scheme === 'dark';
  const blobs = dark ? darkBlobs : lightBlobs;

  if (inShared) return <View style={styles.root}>{children}</View>;

  const content = shared ? <SharedBackground.Provider value>{children}</SharedBackground.Provider> : children;

  // Pintado uma vez numa camada da GPU e reaproveitado: são 9 degradês da tela inteira, e redesenhá-los a cada quadro
  // (rolagem, mapa, animações) era o que mais pesava na GPU. A cor de fundo vai junto, na mesma camada
  const backdrop = (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}
      renderToHardwareTextureAndroid
      shouldRasterizeIOS
    >
      {glow !== 'none' || art ? (
        <Svg pointerEvents="none" width={w} height={h} style={StyleSheet.absoluteFill}>
          <Defs>
            {glow !== 'none'
              ? blobs.map((b) => (
                  <RadialGradient key={b.id} id={b.id} cx={b.x * w} cy={b.y * h} r={b.r * w} gradientUnits="userSpaceOnUse">
                    <Stop offset="0" stopColor={b.color} stopOpacity={b.opacity} />
                    <Stop offset="0.45" stopColor={b.color} stopOpacity={b.opacity * 0.45} />
                    <Stop offset="1" stopColor={b.color} stopOpacity={0} />
                  </RadialGradient>
                ))
              : null}
            {/* Escurece de leve a parte de baixo, sem apagar o verde, para o texto das listas continuar legível */}
            <SvgLinear id="fade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0.45" stopColor={colors.background} stopOpacity={0} />
              <Stop offset="0.8" stopColor={colors.background} stopOpacity={dark ? 0.2 : 0.3} />
              <Stop offset="1" stopColor={colors.background} stopOpacity={dark ? 0.35 : 0.5} />
            </SvgLinear>
            {/* A arte aparece no alto e quase some no meio para baixo, onde ficam os campos e os textos */}
            {art ? (
              <SvgLinear id="artFade" x1="0" y1="0" x2="0" y2="1">
                {ART_FADE.map(([offset, opacity]) => (
                  <Stop key={offset} offset={offset} stopColor="#FFFFFF" stopOpacity={opacity} />
                ))}
              </SvgLinear>
            ) : null}
            {art ? (
              <Mask id="artMask" maskUnits="userSpaceOnUse" x={0} y={0} width={w} height={h}>
                <Rect x={0} y={0} width={w} height={h} fill="url(#artFade)" />
              </Mask>
            ) : null}
          </Defs>
          {glow !== 'none'
            ? blobs.map((b) => <Rect key={b.id} x={0} y={0} width={w} height={h} fill={`url(#${b.id})`} />)
            : null}
          {/* A arte bem apagada, cobrindo a tela (como `cover`), entre as manchas e o escurecimento de baixo */}
          {art ? (
            <SvgImage
              href={art}
              x={0}
              y={0}
              width={w}
              height={h}
              preserveAspectRatio="xMidYMid slice"
              opacity={ART_OPACITY}
              mask="url(#artMask)"
            />
          ) : null}
          {glow !== 'none' ? <Rect x={0} y={0} width={w} height={h} fill="url(#fade)" /> : null}
        </Svg>
      ) : null}
    </View>
  );

  return (
    <View
      style={styles.root}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (!size || size.w !== width || size.h !== height) setSize({ w: width, h: height });
      }}
    >
      {/* O fundo fica num alvo de desfoque: os botões de vidro desfocam o gradiente atrás deles (no Android) */}
      <BackgroundBlurTarget background={backdrop}>{content}</BackgroundBlurTarget>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
