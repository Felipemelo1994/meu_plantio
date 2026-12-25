import { useId } from 'react';
import logoStamp from '../assets/logo-stamp.png';

/**
 * Marca do Meu Plantio, a mesma do login do app (mobile/src/components/auth/AuthForm.tsx): o logo em carimbo
 * (mobile/assets/images/logo-stamp.png, reduzido para 320 px) e, no selo, "MEU PLANTIO • MEU PLANTIO •" em volta.
 */

/** Só o logo, para lugares pequenos (barra do topo). */
export function BrandLogo({ size = 40 }: { size?: number }) {
  return <img className="brand-logo" src={logoStamp} width={size} height={size} alt="" aria-hidden="true" draggable={false} />;
}

// Medidas do selo do app (BrandTitle), em unidades do viewBox
const LOGO = 160;
const LOGO_SHIFT = -LOGO * 0.047; // o miolo da espiral fica abaixo do centro da imagem: sobe o logo até o centro do anel
const RING_RADIUS = LOGO / 2 + 18; // linha do centro das letras
const CHAR_BOX = 28;
const SIZE = (RING_RADIUS + CHAR_BOX / 2) * 2;
const C = SIZE / 2;
const FONT = 20;
const RING_TEXT = 'MEU PLANTIO';
// Cada "MEU PLANTIO" ocupa uns 145° do anel, como no app (largura por letra: espaço e I mais estreitos, M mais largo)
const ARC_DEG = [...RING_TEXT].reduce((sum, c) => sum + (c === ' ' ? 0.9 : c === 'I' ? 0.6 : c === 'M' ? 1.2 : 1), 0) * 13.6;
const ARC_LENGTH = (ARC_DEG / 360) * 2 * Math.PI * RING_RADIUS;
// Desvio de cada letra, como se fosse carimbada à mão (mesma fórmula do app)
const tilts = (seed: number) => [...RING_TEXT].map((_, i) => (((i + seed) * 37) % 7) - 3).join(' ');

/**
 * Selo redondo: o texto corre no sentido horário com as letras de pé para fora; o primeiro "MEU PLANTIO" fica em
 * cima e o segundo embaixo (de cabeça para baixo, seguindo o círculo), com um ponto entre eles. A textura de
 * carimbo gasto das letras sai de um filtro de ruído (o app usa a fonte Rubik Dirt, que a web não tem).
 */
export function BrandSeal({ size = SIZE }: { size?: number }) {
  const id = useId();
  const ring = `${id}-ring`;
  const worn = `${id}-worn`;
  // Círculo inteiro, no sentido horário, começando às 9 horas: 25% é o topo, 50% as 3 horas, 75% embaixo
  const path = `M ${C - RING_RADIUS} ${C} A ${RING_RADIUS} ${RING_RADIUS} 0 1 1 ${C + RING_RADIUS} ${C} A ${RING_RADIUS} ${RING_RADIUS} 0 1 1 ${C - RING_RADIUS} ${C}`;
  const word = (offset: string, seed: number) => (
    <text rotate={tilts(seed)}>
      <textPath href={`#${ring}`} startOffset={offset} textAnchor="middle" textLength={ARC_LENGTH} lengthAdjust="spacing">
        {RING_TEXT}
      </textPath>
    </text>
  );

  return (
    <svg className="brand-seal" width={size} height={size} viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label="Meu Plantio">
      <defs>
        <path id={ring} d={path} />
        {/* Furinhos e bordas irregulares de tinta gasta, como no logo */}
        <filter id={worn} x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.6" numOctaves="2" seed="4" result="noise" />
          <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  22 0 0 0 -14.6" result="holes" />
          <feComposite in="SourceGraphic" in2="holes" operator="out" result="punched" />
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" seed="9" result="grain" />
          <feDisplacementMap in="punched" in2="grain" scale="1.6" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
      <g className="brand-seal-ring" filter={`url(#${worn})`} fontSize={FONT} dominantBaseline="central">
        {word('25%', 0)}
        {word('75%', 11)}
        <circle cx={C + RING_RADIUS} cy={C} r={3} />
        <circle cx={C - RING_RADIUS} cy={C} r={3} />
      </g>
      <image href={logoStamp} x={(SIZE - LOGO) / 2} y={(SIZE - LOGO) / 2 + LOGO_SHIFT} width={LOGO} height={LOGO} />
    </svg>
  );
}
