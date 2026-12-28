import type { Ref } from 'react';
import { Close } from '../lib/icons';

/**
 * Botão de fechar logo abaixo do cartão, num recorte arredondado da borda de baixo (o cartão da estação, na referência).
 * Vai dentro de um `.notched`, antes do `.notch-card`: fica primeiro na ordem do foco, como o "fechar" do topo ficava.
 * O recorte é uma máscara no cartão, que corta também a sombra dele; a sombra vem de uma cópia desfocada do mesmo
 * formato, ao lado do cartão (e não em volta dele), para o desfoque do vidro continuar vendo o mapa.
 */
export function NotchClose({ label, onClose, buttonRef }: { label: string; onClose: () => void; buttonRef?: Ref<HTMLButtonElement> }) {
  return (
    <>
      <span className="notch-shadow" aria-hidden="true">
        <span />
      </span>
      <button ref={buttonRef} type="button" className="notch-close" onClick={onClose} aria-label={label} title={label}>
        <Close size={20} />
      </button>
    </>
  );
}
