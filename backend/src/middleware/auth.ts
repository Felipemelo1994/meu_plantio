import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { eq } from 'drizzle-orm';
import { db, schema } from '../db';
import type { Role } from '../db/schema';
import { env } from '../lib/env';
import { HttpError } from '../lib/errors';
import { idempotency } from './idempotency';

export interface AuthUser {
  id: string;
  role: Role;
  /** Só o Coordenador Geral pode estar sem núcleo. */
  nucleoId: string | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function signToken(user: AuthUser) {
  return jwt.sign(user, env.jwtSecret, { expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'] });
}

/**
 * Confere o token e lê o cargo e o núcleo atuais no banco: se um coordenador mudar o cargo ou o núcleo de alguém
 * (ou remover a pessoa), vale na hora, sem esperar um novo login.
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return next(new HttpError(401, 'Não autenticado'));
  let payload: AuthUser;
  try {
    payload = jwt.verify(header.slice(7), env.jwtSecret) as AuthUser;
  } catch {
    return next(new HttpError(401, 'Sessão expirada, faça login novamente'));
  }
  try {
    const row = await db.query.users.findFirst({
      where: eq(schema.users.id, payload.id),
      columns: { id: true, role: true, nucleoId: true },
    });
    if (!row) return next(new HttpError(401, 'Sessão expirada, faça login novamente'));
    req.user = { id: row.id, role: row.role, nucleoId: row.nucleoId };
  } catch (e) {
    return next(e);
  }
  // Alteração reenviada pelo app (mesma Idempotency-Key): devolve a resposta já dada
  await idempotency(req, res, next);
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new HttpError(403, 'Você não tem permissão para esta ação'));
    }
    next();
  };
}

export function currentUser(req: Request): AuthUser {
  if (!req.user) throw new HttpError(401, 'Não autenticado');
  return req.user;
}
