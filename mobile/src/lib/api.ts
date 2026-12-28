import type { MapArea, Ring } from './geo';
import { localApi, setSession, setUnauthorizedHandler } from './local/service';

export type { MapArea, Ring };

/**
 * Dados do app: as telas leem e gravam no armazenamento interno do celular (SQLite em ./local), que funciona sem
 * internet; o que muda vai para a fila e sync.ts envia ao servidor. As funções e os tipos são os da API.
 */
export { ApiError } from './local/errors';
export type { ScopeSel } from './local/service';
export { setUnauthorizedHandler };

/* ---------- Tipos ---------- */
export type Role = 'COORDENADOR_GERAL' | 'COORDENADOR_REGIONAL' | 'MONITOR';
export type FertilizationStatus = 'ADUBADA' | 'PROXIMA' | 'NAO_ADUBADA';

/** Região (ex.: 2ª Região = Amazonas), com os estados (UFs) que abrange. */
export interface Region {
  id: string;
  /** País ou continente ("Brasil", "EUA", "Europa"): a numeração recomeça em cada um. */
  country: string;
  number: number;
  name: string;
  /** Siglas dos estados da região (uma ou mais no Brasil; nenhuma fora dele). */
  ufs: string[];
  /** Fora do Brasil: países (sigla ISO) e continentes inteiros que a região abrange (ver lib/places.ts). */
  places: string[];
  /** "2ª Região"; fora do Brasil, "1ª Região · EUA" */
  label: string;
}

export { BRAZIL, compareRegions, normalizeCountry, regionLabel } from './regions';

export interface Nucleo {
  id: string;
  name: string;
  region?: Region;
}

/** Região com os núcleos (painel "Regiões e núcleos"). */
export interface RegionWithNucleos extends Region {
  nucleos: {
    id: string;
    name: string;
    fertilizationPeriodMonths: number;
    users: number;
    activePlants: number;
    /** Área do núcleo no mapa (núcleos antigos podem não ter). */
    area: Ring | null;
    plantios: Plantio[];
  }[];
}

/** Área de plantio do núcleo (pode ficar fora da área do núcleo). */
export interface Plantio {
  id: string;
  name: string;
  area: Ring;
  activePlants: number;
}

/** Núcleo como o formulário envia: a lista de plantios é completa (sem id = novo; os que saem são removidos). */
export interface NucleoInput {
  name: string;
  regionId: string;
  fertilizationPeriodMonths?: number;
  area?: Ring;
  plantios?: { id?: string; name: string; area: Ring }[];
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  avatarUrl: string | null;
  theme: 'CLARO' | 'ESCURO';
  /** Só o Coordenador Geral pode estar sem núcleo (ele escolhe um no perfil para cadastrar plantas). */
  nucleoId: string | null;
  nucleo: (Nucleo & { region?: Region }) | null;
}

/** Estatísticas do perfil (plantas que o usuário plantou e adubou, e a atividade das últimas 8 semanas). */
export interface UserStats {
  joinedAt: string;
  /** Plantas que cadastrou ou acompanha como monitor (inclui as finalizadas). */
  planted: number;
  active: number;
  /** Das ativas dele, quantas estão com o adubamento em dia. */
  upToDate: number;
  /** Plantas diferentes que ele adubou. */
  fertilizedPlants: number;
  fertilizations: number;
  species: number;
  /** Plantas ativas do núcleo (para a parte dele no total). */
  nucleoPlants: number;
  topSpecies: string | null;
  /** Dia da semana com mais atividade (0 = domingo). */
  bestWeekday: number | null;
  perWeek: number;
  weeks: { start: string; planted: number; fertilized: number }[];
}

type StatusCount = { count: number; percent: number };
type StatPlant = { id: string; species: string; photoUrl: string | null };

/** Estatísticas do plantio do núcleo (painel aberto pelo cartão de adubamento). */
export interface NucleoStats {
  /** O que as estatísticas cobrem: um núcleo (com o período de adubação dele), uma região ou todas. */
  nucleo: { id: string; name: string; periodMonths: number };
  scope: 'nucleo' | 'region' | 'all';
  nucleoCount: number;
  total: number;
  active: number;
  finished: number;
  species: number;
  members: number;
  withLocation: number;
  withPhoto: number;
  fertilized: StatusCount;
  near: StatusCount;
  notFertilized: StatusCount;
  /** Ativas que nunca receberam adubo. */
  neverFertilized: number;
  fertilizations: number;
  /** Adubações nos últimos 30 dias. */
  last30: number;
  avgAgeDays: number;
  /** Mais atrasadas primeiro; `days` nulo = nunca adubada. */
  overdue: (StatPlant & { days: number | null })[];
  overdueTotal: number;
  /** Vencem nos próximos 30 dias. */
  upcoming: (StatPlant & { days: number })[];
  upcomingTotal: number;
  months: { start: string; planted: number; fertilized: number }[];
  topSpecies: { name: string; count: number }[];
  topPlanters: { name: string; count: number }[];
  topMonitors: { id: string; name: string; avatarUrl: string | null; count: number }[];
  finishReasons: { name: string; count: number }[];
}

export interface Fertilization {
  id: string;
  type: string;
  date: string;
}

export interface Plant {
  id: string;
  species: string;
  planterName: string;
  monitorId: string | null;
  monitor: { id: string; name: string } | null;
  plantedAt: string;
  photoUrl: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  status: 'ATIVA' | 'FINALIZADA';
  finishReason: string | null;
  nucleo: Nucleo;
  /** Plantio em que a planta está (pelo local). */
  plantio: { id: string; name: string } | null;
  fertilizations: Fertilization[];
  fertilizationPeriodMonths: number;
  lastFertilizationAt: string | null;
  nextFertilizationAt: string | null;
  fertilizationStatus: FertilizationStatus;
}

export interface Dashboard {
  /** O que o resumo cobre: o núcleo (id e nome) ou, numa região ou em todas, só o nome ("2ª Região · Amazonas"). */
  nucleo: Nucleo;
  scope: 'nucleo' | 'region' | 'all';
  totalPlants: number;
  speciesCount: number;
  fertilized: { count: number; percent: number };
  near: { count: number; percent: number };
  notFertilized: { count: number; percent: number };
}

export interface PlantInput {
  species: string;
  planterName: string;
  monitorId?: string | null;
  plantedAt: string;
  photoUrl?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  initialFertilization?: { type: string; date?: string };
}

export const roleLabel: Record<Role, string> = {
  COORDENADOR_GERAL: 'Coordenador Geral',
  COORDENADOR_REGIONAL: 'Coordenador Regional',
  MONITOR: 'Monitor',
};

/** Sessão: o "token" é o id do usuário logado, guardado no SecureStore (ver session.ts). */
export function setAuthToken(token: string | null) {
  setSession(token);
}

export const api = localApi;

/** Conteúdo do QR Code de uma planta. */
export const plantQrValue = (id: string) => `meuplantio://plant/${id}`;
export function parsePlantQr(data: string): string | null {
  const m = data.match(/plant\/([0-9a-f-]{36})/i);
  return m ? m[1] : null;
}
