import { File } from 'expo-file-system';
import { ApiError } from './local/errors';

/**
 * Cliente da API do servidor. O app grava tudo no próprio celular e usa o servidor para entrar, para o que exige
 * internet (gerenciar usuários) e para sincronizar (ver sync.ts).
 *
 * O endereço vem de `EXPO_PUBLIC_API_URL`, definido no build (ex.: https://meuplantio.exemplo.com/api).
 */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/$/, '');

/** Sem conexão com o servidor: sem internet, servidor fora do ar ou demorando demais. Vale tentar de novo depois. */
export class OfflineError extends Error {
  constructor(message = 'Sem conexão com o servidor') {
    super(message);
  }
}

/** Erro que pode passar numa nova tentativa (sem conexão, servidor com problema, limite de pedidos). */
export function isTransient(e: unknown) {
  return e instanceof OfflineError || (e instanceof ApiError && (e.status >= 500 || e.status === 408 || e.status === 429));
}

let token: string | null = null;

export function setRemoteToken(t: string | null) {
  token = t;
}
export const remoteToken = () => token;

const TIMEOUT_MS = 20_000;

/** O pedido nem chegou ao servidor: sem rede, servidor fora do ar ou endereço inalcançável. */
function isNetworkFailure(e: unknown) {
  if (!(e instanceof Error)) return false;
  // fetch do Expo: "fetch failed: ..."; do React Native: "Network request failed"; navegadores: "Failed to fetch" etc.
  return e.message.startsWith('fetch failed') || (e instanceof TypeError && /network|failed to fetch|load failed/i.test(e.message));
}

async function send(path: string, init: RequestInit, timeoutMs = TIMEOUT_MS) {
  if (!API_URL) throw new OfflineError('Servidor não configurado neste app');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(API_URL + path, { ...init, signal: ctrl.signal });
  } catch (e) {
    if (ctrl.signal.aborted || isNetworkFailure(e)) throw new OfflineError();
    // Falha ao montar o pedido no próprio app (não é falta de internet): mostra o motivo
    throw e instanceof Error ? e : new Error(String(e));
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text().catch(() => '');
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const message = (data as { message?: string } | null)?.message;
    // Proxy sem a API atrás (502/503/504) também é "fora do ar": tenta de novo depois
    throw new ApiError(res.status, message ?? (res.status >= 500 ? 'O servidor está com problemas' : `Erro ${res.status}`));
  }
  return data;
}

function headers(key?: string): Record<string, string> {
  return {
    Accept: 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    // Mesma chave no reenvio = o servidor devolve a resposta já dada, sem repetir a ação
    ...(key ? { 'Idempotency-Key': key } : {}),
  };
}

/** Pedido JSON à API. `key` vai no cabeçalho Idempotency-Key. */
export async function request<T>(method: string, path: string, opts: { body?: unknown; key?: string; timeoutMs?: number } = {}) {
  const init: RequestInit = { method, headers: headers(opts.key) };
  if (opts.body !== undefined) {
    init.headers = { ...init.headers, 'Content-Type': 'application/json' };
    init.body = JSON.stringify(opts.body);
  }
  return (await send(path, init, opts.timeoutMs)) as T;
}

/** Envia uma foto do celular (file://) para o servidor e devolve o endereço dela lá. */
export async function uploadPhoto(uri: string, key: string) {
  const name = uri.split('/').pop() ?? 'foto.jpg';
  const ext = (name.split('.').pop() ?? 'jpg').toLowerCase();
  const type = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : ext === 'heic' ? 'image/heic' : 'image/jpeg';
  const file = new File(uri);
  const form = new FormData();
  // O fetch do Expo lê o arquivo por `bytes()`; o do React Native, por `uri`
  form.append('file', { uri, name, type, bytes: () => file.bytes() } as unknown as Blob);
  const data = (await send('/uploads', { method: 'POST', headers: headers(key), body: form }, 60_000)) as { url: string };
  return data.url;
}
