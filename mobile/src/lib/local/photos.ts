import { File } from 'expo-file-system';
import type { SQLiteDatabase } from 'expo-sqlite';
import { isTransient, uploadPhoto } from '../remote';
import { ApiError } from './errors';
import { getDb, photosDir } from './db';

type Conn = Pick<SQLiteDatabase, 'getFirstAsync' | 'runAsync'>;

/** É uma foto guardada no celular (pasta de fotos do app)? */
export const isLocalPhoto = (v: unknown): v is string => typeof v === 'string' && v.startsWith(photosDir().uri);

/**
 * Endereço da foto no servidor: envia a do celular na primeira vez (e lembra), devolve as outras como estão.
 * Foto local que sumiu do celular vira null.
 */
export async function toServerPhoto(url: string | null | undefined): Promise<string | null> {
  if (!isLocalPhoto(url)) return url ?? null;
  const db = await getDb();
  const sent = await db.getFirstAsync<{ remote_url: string }>('SELECT remote_url FROM uploads WHERE local_uri = ?', url);
  if (sent) return sent.remote_url;
  if (!new File(url).exists) return null;
  // Chave fixa por arquivo: um reenvio depois de a resposta se perder devolve o mesmo endereço
  const name = url.split('/').pop() ?? '';
  let remote: string;
  try {
    remote = await uploadPhoto(url, `up-${name.replace(/[^\w-]/g, '-')}`.slice(0, 100));
  } catch (e) {
    // Foto recusada pelo servidor (ex.: grande demais): o resto da alteração segue sem ela. Outros erros param o envio.
    if (!(e instanceof ApiError) || isTransient(e) || e.status === 401) throw e;
    return null;
  }
  await db.runAsync('INSERT OR REPLACE INTO uploads (local_uri, remote_url) VALUES (?, ?)', url, remote);
  return remote;
}

/** Foto vinda do servidor que foi enviada por este celular: mostra o arquivo local (funciona sem internet). */
export async function toLocalPhoto(url: string | null, conn: Conn): Promise<string | null> {
  if (!url) return url;
  const own = await conn.getFirstAsync<{ local_uri: string }>('SELECT local_uri FROM uploads WHERE remote_url = ?', url);
  return own && new File(own.local_uri).exists ? own.local_uri : url;
}

/** Troca as fotos do celular dentro do corpo de um pedido pelos endereços no servidor (envia as que faltam). */
export async function withServerPhotos(body: unknown): Promise<unknown> {
  if (isLocalPhoto(body)) return toServerPhoto(body);
  if (Array.isArray(body)) return Promise.all(body.map(withServerPhotos));
  if (body && typeof body === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(body)) out[k] = await withServerPhotos(v);
    return out;
  }
  return body;
}
