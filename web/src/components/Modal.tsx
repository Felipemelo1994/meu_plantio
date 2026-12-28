import { useEffect, useId, useRef, type ReactNode } from 'react';
import { NotchClose } from './Notch';

/**
 * Modal de vidro (sobre o mapa), com o <dialog> nativo: prende o foco, fecha com Esc e
 * devolve o foco a quem abriu. Entra subindo com mola; o fundo escurece e desfoca.
 * O botão de fechar fica logo abaixo do cartão, num recorte da borda de baixo.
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
        // O "fechar" fica embaixo do cartão, num recorte da borda (ver Notch.tsx)
        <div className={`modal-shell notched${wide ? ' is-wide' : ''}`}>
          <NotchClose label="Fechar" onClose={onClose} />
          {onSubmit ? (
            <form
              className={`modal-card notch-card${wide ? ' is-wide' : ''}`}
              onSubmit={(e) => {
                e.preventDefault();
                onSubmit();
              }}
            >
              {body}
            </form>
          ) : (
            <div className={`modal-card notch-card${wide ? ' is-wide' : ''}`}>{body}</div>
          )}
        </div>
      ) : null}
    </dialog>
  );
}
