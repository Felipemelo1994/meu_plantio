import * as Crypto from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * Fila de envio: cada alteração feita no celular vira o mesmo pedido que o servidor entende (ex.: POST /plants),
 * com os ids gerados aqui. sync.ts envia a fila na ordem quando há internet.
 */
export interface OutboxOp {
  /** O que aparece para a pessoa ("Cadastrar planta Mariri"), na lista de pendências e de falhas. */
  label: string;
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: string;
  body?: unknown;
  /** Linha que a alteração mexe: não é sobrescrita pelo que vem do servidor enquanto não for enviada. */
  entity?: { table: string; id: string };
}

type Conn = Pick<SQLiteDatabase, 'runAsync'>;

const listeners = new Set<() => void>();

/**
 * Avisa quando algo mudou no celular (entrou na fila, ou uma alteração feita direto no servidor): o sincronizador
 * envia e busca as novidades logo em seguida, se houver internet.
 */
export function onLocalChange(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function notifyLocalChange() {
  listeners.forEach((fn) => fn());
}

/** Põe a alteração na fila. Use a mesma conexão da gravação local, quando ela for numa transação. */
export async function enqueue(conn: Conn, op: OutboxOp) {
  await conn.runAsync(
    `INSERT INTO outbox (id, label, method, path, body, entity_table, entity_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    Crypto.randomUUID(),
    op.label,
    op.method,
    op.path,
    op.body === undefined ? null : JSON.stringify(op.body),
    op.entity?.table ?? null,
    op.entity?.id ?? null,
    new Date().toISOString(),
  );
  notifyLocalChange();
}

/**
 * Uma escrita por vez no banco do celular: as alterações da pessoa e a gravação do que veio do servidor não se
 * misturam (a sincronização usa outra conexão, numa transação exclusiva).
 */
let tail: Promise<unknown> = Promise.resolve();
export function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = tail.then(fn, fn);
  tail = run.catch(() => undefined);
  return run;
}
