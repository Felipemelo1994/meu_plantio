function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) throw new Error(`Variável de ambiente ausente: ${name}`);
  return value;
}

export const env = {
  port: Number(process.env.PORT ?? 3333),
  jwtSecret: required('JWT_SECRET', process.env.NODE_ENV === 'production' ? undefined : 'dev-secret-change-me'),
  /** Cada sincronização do app renova o token: só quem fica 30 dias sem internet precisa entrar de novo. */
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '30d',
  uploadDir: process.env.UPLOAD_DIR ?? 'uploads',
  publicUrl: process.env.PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 3333}`,
};
