import { eq } from 'drizzle-orm';
import { db, schema } from '../db';
import { BRAZIL } from '../db/schema';
import type { AuthUser } from '../middleware/auth';
import { HttpError } from './errors';

const { nucleos } = schema;

/**
 * O que cada cargo enxerga:
 * - Coordenador Geral: todas as regiões e núcleos;
 * - Coordenador Regional: os núcleos da própria região (a região do núcleo dele);
 * - Monitor: só o próprio núcleo.
 */
export type Scope = { kind: 'all' } | { kind: 'region'; regionId: string } | { kind: 'nucleo'; nucleoId: string };

export const isGeneral = (u: AuthUser) => u.role === 'COORDENADOR_GERAL';
export const isCoordinator = (u: AuthUser) => u.role === 'COORDENADOR_GERAL' || u.role === 'COORDENADOR_REGIONAL';

/**
 * Núcleo do próprio usuário, para o que só existe dentro de um núcleo (cadastrar plantas, período de adubamento).
 * Só o Coordenador Geral pode estar sem núcleo: ele escolhe um no perfil.
 */
export function ownNucleo(u: AuthUser): string {
  if (!u.nucleoId) throw new HttpError(400, 'Escolha o seu núcleo no perfil para fazer isso');
  return u.nucleoId;
}

/** Região do núcleo do usuário (o token só guarda o núcleo, e a região pode mudar). */
export async function regionOfNucleo(nucleoId: string) {
  const row = await db.query.nucleos.findFirst({ where: eq(nucleos.id, nucleoId), columns: { regionId: true } });
  if (!row) throw new HttpError(401, 'Núcleo do usuário não encontrado');
  return row.regionId;
}

export async function scopeOf(u: AuthUser): Promise<Scope> {
  if (isGeneral(u)) return { kind: 'all' };
  if (u.role === 'COORDENADOR_REGIONAL') return { kind: 'region', regionId: await regionOfNucleo(ownNucleo(u)) };
  return { kind: 'nucleo', nucleoId: ownNucleo(u) };
}

/** Ids dos núcleos visíveis no escopo (`null` = todos). */
export async function visibleNucleoIds(scope: Scope): Promise<string[] | null> {
  if (scope.kind === 'all') return null;
  if (scope.kind === 'nucleo') return [scope.nucleoId];
  const rows = await db.select({ id: nucleos.id }).from(nucleos).where(eq(nucleos.regionId, scope.regionId));
  return rows.map((r) => r.id);
}

/** O usuário pode ver (e, se coordenador, gerenciar) este núcleo? */
export async function canSeeNucleo(u: AuthUser, nucleoId: string) {
  const scope = await scopeOf(u);
  if (scope.kind === 'all') return true;
  if (scope.kind === 'nucleo') return scope.nucleoId === nucleoId;
  return (await regionOfNucleo(nucleoId).catch(() => null)) === scope.regionId;
}

/** Rótulo ordinal da região: 2 → "2ª Região"; fora do Brasil, com o país: "1ª Região · EUA". */
export const regionLabel = (n: number, country = BRAZIL) => (country === BRAZIL ? `${n}ª Região` : `${n}ª Região · ${country}`);

/** Ordem das regiões nas listas: as do Brasil primeiro, depois os outros países, cada um pela numeração. */
export function compareRegions(a: { country: string; number: number }, b: { country: string; number: number }) {
  return (
    Number(a.country !== BRAZIL) - Number(b.country !== BRAZIL) || a.country.localeCompare(b.country, 'pt-BR') || a.number - b.number
  );
}

/** Siglas dos estados (validação do campo UF). */
export const UFS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
  'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
] as const;
