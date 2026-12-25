import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

/** Folha redonda com nervuras, a mesma dos marcadores e da lista do app. */
export function PlantIcon({ size = 24, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <circle cx="12" cy="12" r="9.5" fill="currentColor" />
      <g stroke="rgba(0,0,0,0.5)" strokeWidth="1.4" strokeLinecap="round" fill="none">
        <path d="M12 3.5v17" />
        <path d="M12 8.2c-1.6-1.4-3.6-2-5.8-1.7M12 8.2c1.6-1.4 3.6-2 5.8-1.7" />
        <path d="M12 12.4c-2-1.6-4.6-2.2-7.4-1.6M12 12.4c2-1.6 4.6-2.2 7.4-1.6" />
        <path d="M12 16.6c-1.8-1.3-4-1.8-6.3-1.3M12 16.6c1.8-1.3 4-1.8 6.3-1.3" />
      </g>
    </svg>
  );
}

/** Saco de adubo, usado no histórico de adubamento. */
export function FertilizerIcon({ size = 24, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <path d="M8.4 2.8h7.2l-1.4 3.4H9.8z" fill="currentColor" />
      <path
        d="M8.6 7.4h6.8c.5 0 .9.3 1 .8l1.8 11.1a1.8 1.8 0 0 1-1.8 2.1H7.6a1.8 1.8 0 0 1-1.8-2.1L7.6 8.2c.1-.5.5-.8 1-.8z"
        fill="currentColor"
      />
      <g stroke="rgba(0,0,0,0.5)" strokeWidth="1.3" strokeLinecap="round" fill="none">
        <circle cx="12" cy="14.6" r="3.6" />
        <path d="M12 11v7.2M12 13.2l-1.8-1M12 13.2l1.8-1M12 15.6l-2.2-1.1M12 15.6l2.2-1.1" />
      </g>
    </svg>
  );
}

/*
 * Núcleo: a fachada da igreja, com três arcos. O do meio é o mais alto e tem o sol; o da esquerda tem a estrela e o
 * da direita, a lua. Em linha, no mesmo peso dos Unicons, para ficar ao lado dos outros ícones do painel.
 */
const NUCLEO_ARCHES = 'M7.6 21V7.4a4.4 4.4 0 0 1 8.8 0V21M1.2 21v-6.8a3.2 3.2 0 0 1 6.4 0M16.4 14.2a3.2 3.2 0 0 1 6.4 0V21M.9 21h22.2';
const NUCLEO_SUN_RAYS =
  'M14.15 7.7L14.85 7.7M13.52 9.22L14.02 9.72M12 9.85L12 10.55M10.48 9.22L9.98 9.72M9.85 7.7L9.15 7.7M10.48 6.18L9.98 5.68M12 5.55L12 4.85M13.52 6.18L14.02 5.68';
const NUCLEO_STAR = 'M4.4 13.35L4.88 14.64L6.25 14.7L5.18 15.55L5.55 16.88L4.4 16.12L3.25 16.88L3.62 15.55L2.55 14.7L3.92 14.64Z';
const NUCLEO_MOON = 'M21.3 15.74A1.85 1.85 0 1 1 19.52 13.45A1.45 1.45 0 0 0 21.3 15.74Z';

/** Ícone dos núcleos: três arcos, com a estrela, o sol e a lua. */
export function NucleoIcon({ size = 24, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d={NUCLEO_ARCHES} />
        <path d={NUCLEO_SUN_RAYS} strokeWidth="1.15" />
      </g>
      <g fill="currentColor">
        <circle cx="12" cy="7.7" r="1.45" />
        <path d={NUCLEO_STAR} />
        <path d={NUCLEO_MOON} />
      </g>
    </svg>
  );
}

/** HTML do ícone de planta para os marcadores do Leaflet (que recebem string). */
export const plantIconMarkup = `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="currentColor"/><g stroke="rgba(0,0,0,0.5)" stroke-width="1.6" stroke-linecap="round" fill="none"><path d="M12 3.5v17"/><path d="M12 8.2c-1.6-1.4-3.6-2-5.8-1.7M12 8.2c1.6-1.4 3.6-2 5.8-1.7"/><path d="M12 12.4c-2-1.6-4.6-2.2-7.4-1.6M12 12.4c2-1.6 4.6-2.2 7.4-1.6"/><path d="M12 16.6c-1.8-1.3-4-1.8-6.3-1.3M12 16.6c1.8-1.3 4-1.8 6.3-1.3"/></g></svg>`;
