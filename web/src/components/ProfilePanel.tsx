import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { Link } from 'react-router';
import { Check, ChevronRight, Warning, CheckCircle, Clock, Copy, Logout, Mail, MapPin, Moon, Nucleo, ShieldCheck, Leaf } from '../lib/icons';
import { api, roleLabel } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatNumber, formatPercent, percentOf, plural } from '../lib/format';
import { centerOf, useTheme } from '../lib/theme';
import { usePeriod } from '../lib/usePeriod';
import { useQuery } from '../lib/useQuery';
import { FertilizerIcon, PlantIcon } from './icons';
import { usePeriodQuery } from './Panel';
import { RowIcon, RowText, SideRow, Switch, useSidePanelDismiss } from './SidePanel';
import { Avatar } from './ui';
import { NotchClose } from './Notch';

export const PROFILE_PANEL_ID = 'profile-panel';

/**
 * Painel de perfil que abre pelo avatar, flutuando à direita ao lado dos controles do mapa
 * (mesmo padrão dos painéis laterais da referência: cabeçalho com fechar, destaque, blocos e linhas agrupadas).
 */
export function ProfilePanel({ anchorRef, onClose }: { anchorRef: RefObject<HTMLButtonElement | null>; onClose: () => void }) {
  const { user, isCoordinator, isGeneral, signOut } = useAuth();
  const { mode, toggle } = useTheme();
  const [months] = usePeriod();
  const query = usePeriodQuery();
  // Mesma chave das telas de visão geral: se já foi carregado, abre na hora.
  const { data } = useQuery(() => api.overview(months), 'overview', String(months));
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useSidePanelDismiss(panelRef, anchorRef, closeRef, onClose);

  if (!user) return null;

  const totals = data?.totals;
  const status = data?.status;
  const late = status?.NAO_ADUBADA ?? 0;
  const ownNucleo = data?.nucleos.find((n) => n.id === user.nucleoId);
  const statsPath = (isCoordinator ? '/estatisticas' : `/nucleos/${user.nucleoId}/estatisticas`) + query;
  const value = (n: number | undefined) => (n === undefined ? '–' : formatNumber(n));

  const alertStyle = {
    '--tone': late > 0 ? 'var(--status-critical)' : 'var(--status-good)',
    '--ink': late > 0 ? 'var(--status-critical-ink)' : 'var(--status-good-ink)',
  } as CSSProperties;

  return (
    <section ref={panelRef} id={PROFILE_PANEL_ID} className="side-shell notched" role="dialog" aria-labelledby="profile-title">
      <NotchClose label="Fechar perfil" onClose={onClose} buttonRef={closeRef} />
      <div className="side-panel profile-panel notch-card">
        <header className="side-head">
          <Avatar name={user.name} uri={user.avatarUrl} size={52} ring />
          <div className="side-head-text">
            <h2 id="profile-title">{user.name}</h2>
            <p className="profile-role">
              <span className="profile-role-dot" aria-hidden="true" />
              {roleLabel[user.role]}
            </p>
          </div>
        </header>

        {status ? (
          <Link to={statsPath} className="profile-alert" style={alertStyle} onClick={onClose}>
            <span className="profile-alert-icon" aria-hidden="true">
              {late > 0 ? <Warning size={20} /> : <CheckCircle size={20} />}
            </span>
            <span className="profile-alert-text">
              <strong>{late > 0 ? 'Sem adubo em dia' : 'Adubamento em dia'}</strong>
              <small>
                {late > 0
                  ? `${formatPercent(percentOf(late, totals?.activePlants ?? 0))} das plantas ativas · ver estatísticas`
                  : 'Nenhuma planta atrasada'}
              </small>
            </span>
            <span className="profile-alert-value">{formatNumber(late)}</span>
          </Link>
        ) : null}

        <div className="side-block">
          <p className="side-label">
            {isGeneral ? 'Resumo de todas as regiões' : isCoordinator ? `Resumo da ${user.nucleo?.region.label ?? 'sua região'}` : 'Resumo do seu núcleo'}
          </p>
          <div className="profile-tiles">
            <ProfileTile icon={<PlantIcon size={18} />} label="Plantas ativas" value={value(totals?.activePlants)} />
            <ProfileTile icon={<Leaf size={18} />} label="Espécies" value={value(totals?.speciesCount)} />
            <ProfileTile
              icon={<FertilizerIcon size={18} />}
              label="Adubações"
              value={value(totals?.fertilizationsLast30Days)}
              hint="em 30 dias"
            />
            {isCoordinator ? (
              <ProfileTile icon={<Nucleo size={18} />} label="Núcleos" value={value(totals?.nucleos)} />
            ) : (
              <ProfileTile
                icon={<Clock size={18} />}
                label="Próximas"
                value={value(status?.PROXIMA)}
                hint="em 15 dias"
                tone="var(--status-warning)"
              />
            )}
          </div>
        </div>

        <div className="side-block">
          <p className="side-label">Conta e preferências</p>
          <div className="side-group">
            <SideRow
              icon={<Mail size={18} />}
              label="E-mail"
              value={user.email}
              action={<CopyButton text={user.email} label="Copiar e-mail" />}
            />
            {user.nucleo ? (
              <Link to={`/nucleos/${user.nucleoId}${query}`} className="side-row is-link" onClick={onClose}>
                <RowIcon>
                  <MapPin size={18} />
                </RowIcon>
                <RowText
                  label="Núcleo"
                  value={user.nucleo.name}
                  sub={`${user.nucleo.region.label} · ${user.nucleo.region.name}${ownNucleo ? ` · adubar a cada ${plural(ownNucleo.fertilizationPeriodMonths, 'mês', 'meses')}` : ''}`}
                />
                <ChevronRight size={18} className="side-row-chevron" aria-hidden="true" />
              </Link>
            ) : (
              <SideRow icon={<MapPin size={18} />} label="Núcleo" value="Coordenação geral" sub="Sem núcleo próprio" />
            )}
            <SideRow
              icon={<ShieldCheck size={18} />}
              label="Acesso"
              value={isGeneral ? 'Todas as regiões e núcleos' : isCoordinator ? `Núcleos da ${user.nucleo?.region.label ?? 'sua região'}` : 'Só o seu núcleo'}
              sub="Somente leitura no dashboard"
            />
            <SideRow
              icon={<Moon size={18} />}
              label="Aparência"
              value="Tema escuro"
              action={<Switch checked={mode === 'dark'} onChange={(_, el) => toggle(centerOf(el))} label="Tema escuro" />}
            />
          </div>
        </div>

        <button type="button" className="profile-signout" onClick={signOut}>
          <Logout size={18} aria-hidden="true" />
          Sair da conta
        </button>
        <p className="side-foot">Cadastros e adubamentos são feitos no app.</p>
      </div>
    </section>
  );
}

function ProfileTile({ icon, label, value, hint, tone }: { icon: ReactNode; label: string; value: string; hint?: string; tone?: string }) {
  return (
    <div className="profile-tile" style={tone ? ({ '--tone': tone } as CSSProperties) : undefined}>
      <span className="profile-tile-icon" aria-hidden="true">
        {icon}
      </span>
      <span className="profile-tile-text">
        <span className="profile-tile-label">{label}</span>
        <strong className="profile-tile-value">
          {value}
          {hint ? <small className="profile-tile-hint">{hint}</small> : null}
        </strong>
      </span>
    </div>
  );
}

/** Copiar só existe em contexto seguro (https ou localhost); fora dele o botão some. */
function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(t);
  }, [copied]);

  if (!window.isSecureContext || !navigator.clipboard) return null;
  return (
    <button
      type="button"
      className={`profile-copy${copied ? ' is-copied' : ''}`}
      aria-label={copied ? 'Copiado' : label}
      title={copied ? 'Copiado' : label}
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => setCopied(true),
          () => undefined,
        )
      }
    >
      {copied ? <Check size={16} /> : <Copy size={16} />}
    </button>
  );
}
