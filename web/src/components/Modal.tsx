import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Close } from '../lib/icons';

/**
 * Modal de vidro (sobre o mapa), com o <dialog> nativo: prende o foco, fecha com Esc e
 * devolve o foco a quem abriu. Entra subindo com mola; o fundo escurece e desfoca.
 */
export function Modal({
  open,
  title,
  icon,
  onClose,
  children,
  footer,
  onSubmit,
  wide = false,
}: {
  open: boolean;
  title: string;
  icon?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** Com `onSubmit`, o conteúdo vira um formulário (Enter envia). */
  onSubmit?: () => void;
  /** Cartão mais largo (formulários com mapa). */
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const body = (
    <>
      <header className="modal-header">
        {icon ? <span className="modal-icon">{icon}</span> : null}
        <h2 id={id}>{title}</h2>
        <button type="button" className="modal-close" onClick={onClose} aria-label="Fechar">
          <Close size={18} />
        </button>
      </header>
      <div className="modal-body">{children}</div>
      {footer ? <footer className="modal-footer">{footer}</footer> : null}
    </>
  );

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        // Clique fora do cartão (no fundo) fecha
        if (e.target === ref.current) onClose();
      }}
    >
      {open ? (
        onSubmit ? (
          <form
            className={`modal-card${wide ? ' is-wide' : ''}`}
            onSubmit={(e) => {
              e.preventDefault();
              onSubmit();
            }}
          >
            {body}
          </form>
        ) : (
          <div className={`modal-card${wide ? ' is-wide' : ''}`}>{body}</div>
        )
      ) : null}
    </dialog>
  );
}
