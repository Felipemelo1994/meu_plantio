import { useId, type SVGProps } from 'react';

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

/** Marca do Meu Plantio: folha branca no círculo verde (ícone do app). */
export function BrandMark({ size = 40 }: { size?: number }) {
  const gradientId = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2BBF6F" />
          <stop offset="1" stopColor="#077E41" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="32" fill={`url(#${gradientId})`} />
      <path
        d="M21.2 19.6c1.4 1.5 3.6 3 8.3 3.8 8.2 1.4 13.3 6.6 13.3 13.6 0 5.4-4.3 9.1-9.9 9.1-8.6 0-14-7.4-14-19.2 0-3.4.7-5.9 2.3-7.3z"
        fill="#fff"
      />
      <path d="M28.8 33.4c4.2 4 9.4 6.6 15.6 7.6" stroke="#0F8A4C" strokeWidth="2.6" strokeLinecap="round" fill="none" />
    </svg>
  );
}

/** HTML do ícone de planta para os marcadores do Leaflet (que recebem string). */
export const plantIconMarkup = `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="currentColor"/><g stroke="rgba(0,0,0,0.5)" stroke-width="1.6" stroke-linecap="round" fill="none"><path d="M12 3.5v17"/><path d="M12 8.2c-1.6-1.4-3.6-2-5.8-1.7M12 8.2c1.6-1.4 3.6-2 5.8-1.7"/><path d="M12 12.4c-2-1.6-4.6-2.2-7.4-1.6M12 12.4c2-1.6 4.6-2.2 7.4-1.6"/><path d="M12 16.6c-1.8-1.3-4-1.8-6.3-1.3M12 16.6c1.8-1.3 4-1.8 6.3-1.3"/></g></svg>`;
