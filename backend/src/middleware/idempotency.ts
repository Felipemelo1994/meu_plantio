import type { NextFunction, Request, Response } from 'express';
import { and, eq, lt } from 'drizzle-orm';
import { db, schema } from '../db';
import { HttpError } from '../lib/errors';

const { syncRequests } = schema;

const KEY = /^[\w-]{8,100}$/;
/** Por quanto tempo uma resposta fica guardada (o app costuma reenviar em minutos ou dias, não meses). */
const KEEP_DAYS = 60;
/** Reserva sem resposta há mais tempo que isso: o pedido morreu no meio (ex.: a API reiniciou) e pode rodar de novo. */
const STALE_MS = 2 * 60_000;
/** `status` da reserva enquanto o pedido roda. */
const RUNNING = 0;

/**
 * O app grava sem internet e depois envia a fila de alterações, cada uma com o cabeçalho `Idempotency-Key`.
 * Se a resposta se perder (a conexão caiu no meio) e ele reenviar, a mesma chave devolve a resposta gravada,
 * sem repetir a ação. Roda depois de `requireAuth` (a chave vale por usuário).
 *
 * A chave é reservada antes de o pedido rodar: um reenvio que chega enquanto o primeiro ainda roda recebe 503
 * (tente de novo daqui a pouco), em vez de repetir a ação ao mesmo tempo.
 */
export async function idempotency(req: Request, res: Response, next: NextFunction) {
  const key = req.header('Idempotency-Key');
  if (!key || req.method === 'GET' || !req.user) return next();
  if (!KEY.test(key)) return next(new HttpError(400, 'Idempotency-Key inválida'));
  const userId = req.user.id;
  const where = and(eq(syncRequests.userId, userId), eq(syncRequests.key, key));

  try {
    if (!(await reserve(key, userId))) {
      const row = await db.query.syncRequests.findFirst({ where });
      if (row && row.status !== RUNNING) {
        res.setHeader('Idempotent-Replay', 'true');
        if (row.body === null) return void res.status(row.status).end();
        return void res.status(row.status).json(row.body);
      }
      // Ainda rodando (ou outro reenvio acabou de assumir): o app tenta de novo depois
      const stale = row && Date.now() - row.createdAt.getTime() > STALE_MS;
      const mine = stale ? await takeOver(key, userId) : !row && (await reserve(key, userId));
      if (!mine) {
        res.setHeader('Retry-After', '5');
        return next(new HttpError(503, 'Este envio ainda está sendo processado. Tente de novo em instantes.'));
      }
    }
  } catch (e) {
    return next(e);
  }

  // Guarda a resposta quando o pedido termina (mesmo que o app já tenha desistido de esperar) e só então a envia:
  // um reenvio logo em seguida já encontra a resposta pronta
  let body: unknown = null;
  const json = res.json.bind(res);
  res.json = (b: unknown) => {
    body = b;
    return json(b);
  };
  const target = res as unknown as { end: (...args: unknown[]) => unknown };
  const end = target.end.bind(res);
  let settled = false;
  target.end = (...args: unknown[]) => {
    if (settled) return end(...args);
    settled = true;
    void settle(key, userId, res.statusCode, body).finally(() => end(...args));
    return res;
  };
  next();
}

async function reserve(key: string, userId: string) {
  const rows = await db
    .insert(syncRequests)
    .values({ key, userId, status: RUNNING, body: null })
    .onConflictDoNothing()
    .returning({ key: syncRequests.key });
  return rows.length > 0;
}

/** Assume uma reserva abandonada (só um reenvio consegue, se dois chegarem juntos). */
async function takeOver(key: string, userId: string) {
  const rows = await db
    .update(syncRequests)
    .set({ createdAt: new Date() })
    .where(
      and(
        eq(syncRequests.userId, userId),
        eq(syncRequests.key, key),
        eq(syncRequests.status, RUNNING),
        lt(syncRequests.createdAt, new Date(Date.now() - STALE_MS)),
      ),
    )
    .returning({ key: syncRequests.key });
  return rows.length > 0;
}

async function settle(key: string, userId: string, status: number, body: unknown) {
  const where = and(eq(syncRequests.userId, userId), eq(syncRequests.key, key));
  try {
    // Erros passageiros (servidor, sessão, limite) podem dar certo num reenvio: a chave fica livre
    if (status >= 500 || status === 401 || status === 408 || status === 429) {
      await db.delete(syncRequests).where(and(where, eq(syncRequests.status, RUNNING)));
    } else {
      await db.update(syncRequests).set({ status, body: body ?? null }).where(where);
    }
    if (Math.random() < 0.02) await cleanup();
  } catch (e) {
    console.error('idempotency', e);
  }
}

function cleanup() {
  return db.delete(syncRequests).where(lt(syncRequests.createdAt, new Date(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000)));
}
