import type { MapArea, Ring } from './geo';

export type { MapArea, Ring };

/**
 * Cliente da API do MeuPlantio para o dashboard web.
 * Por padrão chama `/api` (proxy do Vite em dev e do nginx no Docker); VITE_API_URL sobrescreve.
 */
export const API_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');

/* ---------- Tipos (espelham as respostas da API) ---------- */
export type Role = 'COORDENADOR_GERAL' | 'COORDENADOR_REGIONAL' | 'MONITOR';
export type FertilizationStatus = 'ADUBADA' | 'PROXIMA' | 'NAO_ADUBADA';
export type StatusCounts = Record<FertilizationStatus, number>;

/** Região (ex.: 2ª Região = Amazonas), com os estados (UFs) que abrange, usados no mapa. */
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

/** País das regiões brasileiras (as únicas com estados). */
export const BRAZIL = 'Brasil';

export interface Nucleo {
  id: string;
  name: string;
  region?: Region;
}

/** Região com os núcleos, como em "Regiões e núcleos". */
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

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  avatarUrl: string | null;
  /** Só o Coordenador Geral pode estar sem núcleo. */
  nucleoId: string | null;
  nucleo: (Nucleo & { region: Region }) | null;
}

export interface Period {
  months: number;
  timeZone: string;
  from: string;
  to: string;
}

export interface MonthlyActivity {
  month: string;
  fertilizations: number;
  planted: number;
}

export interface MapPoint {
  id: string;
  nucleoId: string;
  species: string;
  latitude: number;
  longitude: number;
  fertilizationStatus: FertilizationStatus;
}

export interface NucleoSummary {
  id: string;
  name: string;
  regionId: string | null;
  fertilizationPeriodMonths: number;
  activePlants: number;
  finishedPlants: number;
  speciesCount: number;
  status: StatusCounts;
  fertilizationsLast30Days: number;
  lastFertilizationAt: string | null;
}

export interface Overview {
  generatedAt: string;
  period: Period;
  totals: {
    nucleos: number;
    activePlants: number;
    finishedPlants: number;
    speciesCount: number;
    fertilizationsLast30Days: number;
    fertilizationsInPeriod: number;
    plantedInPeriod: number;
  };
  status: StatusCounts;
  monthly: MonthlyActivity[];
  nucleos: NucleoSummary[];
  points: MapPoint[];
  /** Regiões visíveis (para o filtro), com os núcleos de cada uma. */
  regions: (Region & { nucleoIds: string[] })[];
  /** Região filtrada (`?region=`), ou null com todas. */
  region: Region | null;
  /** Áreas dos núcleos e plantios mostrados. */
  areas: MapArea[];
}

export interface PlantRow {
  id: string;
  species: string;
  planterName: string;
  monitor: { id: string; name: string } | null;
  /** Plantio em que a planta está (pelo local). */
  plantio: { id: string; name: string } | null;
  plantedAt: string;
  photoUrl: string | null;
  latitude: number | null;
  longitude: number | null;
  status: 'ATIVA' | 'FINALIZADA';
  finishedAt: string | null;
  finishReason: string | null;
  fertilizationsCount: number;
  lastFertilizationAt: string | null;
  nextFertilizationAt: string | null;
  fertilizationStatus: FertilizationStatus | null;
}

export interface NucleoStats {
  nucleo: Nucleo & { fertilizationPeriodMonths: number; region: Region };
  /** Área do núcleo e dos plantios dele. */
  areas: MapArea[];
  generatedAt: string;
  period: Period;
  totals: {
    activePlants: number;
    finishedPlants: number;
    speciesCount: number;
    fertilizationsInPeriod: number;
    plantedInPeriod: number;
  };
  status: StatusCounts;
  monthly: MonthlyActivity[];
  species: { name: string; count: number }[];
  fertilizerTypes: { type: string; count: number }[];
  finishReasons: { reason: string; count: number }[];
  plants: PlantRow[];
}

export interface PlantDetail extends PlantRow {
  address: string | null;
  finishDescription: string | null;
  nucleo: Nucleo;
  fertilizationPeriodMonths: number;
  history: { id: string; type: string; date: string; registeredBy: { id: string; name: string } | null }[];
  stats: {
    fertilizationsCount: number;
    ageDays: number;
    daysSinceLastFertilization: number | null;
    daysUntilNextFertilization: number | null;
    averageIntervalDays: number | null;
  };
}

export const roleLabel: Record<Role, string> = {
  COORDENADOR_GERAL: 'Coordenador Geral',
  COORDENADOR_REGIONAL: 'Coordenador Regional',
  MONITOR: 'Monitor',
};

/* ---------- Cliente HTTP ---------- */
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const TOKEN_KEY = 'meuplantio.web.token';
let authToken: string | null = readToken();
let onUnauthorized: (() => void) | null = null;

function readToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getAuthToken() {
  return authToken;
}

export function setAuthToken(token: string | null) {
  authToken = token;
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* modo privado: segue só em memória */
  }
}

export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

async function request<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...rest,
      headers: {
        Accept: 'application/json',
        ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...headers,
      },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    throw new ApiError(0, 'Não foi possível conectar ao servidor. Verifique sua conexão.');
  }
  const text = await res.text();
  let data: { message?: string } | null = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* resposta não-JSON (ex.: proxy fora do ar) */
  }
  if (!res.ok) {
    if (res.status === 401 && authToken) onUnauthorized?.();
    throw new ApiError(res.status, data?.message ?? 'Algo deu errado. Tente novamente.');
  }
  return data as T;
}

/** Fuso do navegador: a API usa para decidir em que mês cada adubamento cai. */
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const periodQuery = (months: number) => `?months=${months}&tz=${encodeURIComponent(timeZone)}`;

export const api = {
  login: (email: string, password: string) =>
    request<{ token: string; user: User }>('/auth/login', { method: 'POST', json: { email, password } }),
  me: () => request<User>('/auth/me'),
  nucleos: () => request<Nucleo[]>('/nucleos'),
  overview: (months: number, regionId?: string | null) =>
    request<Overview>(`/stats/overview${periodQuery(months)}${regionId ? `&region=${encodeURIComponent(regionId)}` : ''}`),
  nucleoStats: (id: string, months: number) => request<NucleoStats>(`/stats/nucleos/${id}${periodQuery(months)}`),
  plant: (id: string) => request<PlantDetail>(`/stats/plants/${id}`),

  /* Regiões e núcleos (Coordenador Geral: tudo; Regional: núcleos da própria região) */
  regions: () => request<RegionWithNucleos[]>('/regions'),
  createRegion: (data: RegionInput) => request<RegionWithNucleos>('/regions', { method: 'POST', json: data }),
  updateRegion: (id: string, data: Partial<RegionInput>) => request<Region>(`/regions/${id}`, { method: 'PATCH', json: data }),
  deleteRegion: (id: string) => request<null>(`/regions/${id}`, { method: 'DELETE' }),
  createNucleo: (data: NucleoInput) => request<Nucleo>('/nucleos', { method: 'POST', json: data }),
  updateNucleo: (id: string, data: Partial<NucleoInput>) => request<Nucleo>(`/nucleos/${id}`, { method: 'PATCH', json: data }),
  deleteNucleo: (id: string) => request<null>(`/nucleos/${id}`, { method: 'DELETE' }),
};

export interface RegionInput {
  country: string;
  number: number;
  name: string;
  ufs: string[];
  places: string[];
}

export interface NucleoInput {
  name: string;
  regionId: string;
  fertilizationPeriodMonths?: number;
  area?: Ring;
  /** Lista completa dos plantios (sem id = novo; os que ficarem de fora são removidos). */
  plantios?: { id?: string; name: string; area: Ring }[];
}
