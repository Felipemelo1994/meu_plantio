import { useEffect, type ReactNode, type RefObject } from 'react';

/**
 * Comportamento comum dos painéis que abrem à direita (perfil, camadas do mapa):
 * foco no botão de fechar ao abrir, Esc fecha e devolve o foco ao botão que abriu,
 * clique fora fecha (o botão que abriu fica de fora: ele mesmo alterna).
 */
export function useSidePanelDismiss(
  panelRef: RefObject<HTMLElement | null>,
  anchorRef: RefObject<HTMLElement | null>,
  closeRef: RefObject<HTMLButtonElement | null>,
  onClose: () => void,
) {
  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
    const anchor = anchorRef.current;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (panelRef.current?.contains(target) || anchor?.contains(target)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      onClose();
      anchor?.focus();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [panelRef, anchorRef, closeRef, onClose]);
}

export function RowIcon({ children }: { children: ReactNode }) {
  return (
    <span className="side-row-icon" aria-hidden="true">
      {children}
    </span>
  );
}

export function RowText({ label, value, sub, id }: { label?: string; value: string; sub?: string; id?: string }) {
  return (
    <span className="side-row-text">
      {label ? <small className="side-row-label">{label}</small> : null}
      <strong className="side-row-value" id={id}>
        {value}
      </strong>
      {sub ? <small className="side-row-sub">{sub}</small> : null}
    </span>
  );
}

export function SideRow({ icon, label, value, sub, action }: { icon: ReactNode; label?: string; value: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="side-row">
      <RowIcon>{icon}</RowIcon>
      <RowText label={label} value={value} sub={sub} />
      {action}
    </div>
  );
}

/** Interruptor liga/desliga (role="switch"), rotulado pelo texto da linha. */
export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  /** `target` é o próprio botão (para animações que partem dele). */
  onChange: (next: boolean, target: HTMLButtonElement) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className="switch"
      disabled={disabled}
      onClick={(e) => onChange(!checked, e.currentTarget)}
    >
      <span className="switch-knob" />
    </button>
  );
}
