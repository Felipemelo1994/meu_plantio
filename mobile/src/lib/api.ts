import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * URL da API. Defina EXPO_PUBLIC_API_URL (ex.: http://192.168.0.10:3333) para usar no celular.
 * Sem ela, tenta o mesmo host do Metro (funciona no Expo Go na mesma rede).
 */
function resolveBaseUrl() {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL.replace(/\/$/, '');
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (host) return `http://${host}:3333`;
  return Platform.OS === 'android' ? 'http://10.0.2.2:3333' : 'http://localhost:3333';
}

export const API_URL = resolveBaseUrl();

/* ---------- Tipos (espelham as respostas da API) ---------- */
export type Role = 'COORDENADOR_REGIONAL' | 'MONITOR';
export type FertilizationStatus = 'ADUBADA' | 'PROXIMA' | 'NAO_ADUBADA';

export interface Nucleo {
  id: string;
  name: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  avatarUrl: string | null;
  theme: 'CLARO' | 'ESCURO';
  nucleoId: string;
  nucleo: Nucleo;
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
  fertilizations: Fertilization[];
  fertilizationPeriodMonths: number;
  lastFertilizationAt: string | null;
  nextFertilizationAt: string | null;
  fertilizationStatus: FertilizationStatus;
}

export interface Dashboard {
  nucleo: Nucleo;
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
  COORDENADOR_REGIONAL: 'Coordenador Regional',
  MONITOR: 'Monitor',
};

/* ---------- Cliente HTTP ---------- */
export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

let authToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}
export function setUnauthorizedHandler(fn: () => void) {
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
    throw new ApiError(0, `Não foi possível conectar ao servidor (${API_URL}). Verifique sua conexão.`);
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    if (res.status === 401 && authToken) onUnauthorized?.();
    throw new ApiError(res.status, data?.message ?? 'Algo deu errado. Tente novamente.');
  }
  return data as T;
}

export const api = {
  login: (email: string, password: string) =>
    request<{ token: string; user: User }>('/auth/login', { method: 'POST', json: { email, password } }),
  register: (body: { name: string; email: string; nucleoId: string; password: string; confirmPassword: string }) =>
    request<{ token: string; user: User }>('/auth/register', { method: 'POST', json: body }),
  me: () => request<User>('/auth/me'),

  nucleos: () => request<Nucleo[]>('/nucleos'),
  dashboard: () => request<Dashboard>('/dashboard'),

  plants: (q = '') => request<Plant[]>(`/plants${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  plant: (id: string) => request<Plant>(`/plants/${id}`),
  createPlant: (body: PlantInput) => request<Plant>('/plants', { method: 'POST', json: body }),
  updatePlant: (id: string, body: Partial<PlantInput>) => request<Plant>(`/plants/${id}`, { method: 'PATCH', json: body }),
  finishPlant: (id: string, reason: string, description?: string) =>
    request<Plant>(`/plants/${id}/finish`, { method: 'POST', json: { reason, description } }),
  fertilize: (id: string, type: string, date?: string) =>
    request<Plant>(`/plants/${id}/fertilizations`, { method: 'POST', json: { type, date } }),
  deletePlant: (id: string) => request<void>(`/plants/${id}`, { method: 'DELETE' }),

  users: (q = '') => request<User[]>(`/users${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  user: (id: string) => request<User>(`/users/${id}`),
  createUser: (body: { name: string; email: string; role: Role; nucleoId: string; password: string; avatarUrl?: string | null }) =>
    request<User>('/users', { method: 'POST', json: body }),
  updateUser: (id: string, body: Partial<{ name: string; email: string; role: Role; nucleoId: string; password: string; avatarUrl: string | null }>) =>
    request<User>(`/users/${id}`, { method: 'PATCH', json: body }),
  deleteUser: (id: string) => request<void>(`/users/${id}`, { method: 'DELETE' }),

  preferences: () => request<{ theme: 'CLARO' | 'ESCURO'; fertilizationPeriodMonths: number }>('/preferences'),
  setTheme: (theme: 'CLARO' | 'ESCURO') => request<{ theme: string }>('/preferences/theme', { method: 'PUT', json: { theme } }),
  setFertilizationPeriod: (months: number) =>
    request<{ fertilizationPeriodMonths: number }>('/preferences/fertilization-period', { method: 'PUT', json: { months } }),
  reportBug: (description: string) => request('/bugs', { method: 'POST', json: { description } }),

  /** Envia uma imagem local (câmera/galeria) e devolve a URL pública. */
  upload: async (uri: string) => {
    const form = new FormData();
    const name = uri.split('/').pop() ?? 'foto.jpg';
    const ext = name.split('.').pop()?.toLowerCase();
    // React Native aceita { uri, name, type } como arquivo no FormData
    form.append('file', { uri, name, type: ext === 'png' ? 'image/png' : 'image/jpeg' } as unknown as Blob);
    return request<{ url: string }>('/uploads', { method: 'POST', body: form });
  },
};

/** Conteúdo do QR Code de uma planta. */
export const plantQrValue = (id: string) => `meuplantio://plant/${id}`;
export function parsePlantQr(data: string): string | null {
  const m = data.match(/plant\/([0-9a-f-]{36})/i);
  return m ? m[1] : null;
}
