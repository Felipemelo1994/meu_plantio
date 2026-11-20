import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const notFound = (what = 'Registro') => new HttpError(404, `${what} não encontrado`);

/** Erros do Postgres podem vir direto ou embrulhados pelo Drizzle em `cause`. */
function pgCode(err: unknown): string | undefined {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code ?? e?.cause?.code;
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) return res.status(err.status).json({ message: err.message });
  if (err instanceof ZodError) {
    return res.status(400).json({ message: err.issues[0]?.message ?? 'Dados inválidos', issues: err.issues });
  }
  const code = pgCode(err);
  if (code === '23505') return res.status(409).json({ message: 'Já existe um registro com esses dados' });
  if (code === '23503') return res.status(409).json({ message: 'Não é possível concluir: existem registros vinculados' });
  if (code === '22P02') return res.status(400).json({ message: 'Identificador inválido' });
  console.error(err);
  return res.status(500).json({ message: 'Erro interno do servidor' });
}
