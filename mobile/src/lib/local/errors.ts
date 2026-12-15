/** Erro com o código no estilo HTTP (400, 401, 403, 404, 409), para as telas tratarem como antes. */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export const notFound = (what = 'Registro') => new ApiError(404, `${what} não encontrado`);

/** Traduz erros do SQLite (UNIQUE, FOREIGN KEY) para as mesmas mensagens que o servidor dava. */
export function friendlySqlError(e: unknown, uniqueMessage = 'Já existe um registro com esses dados'): never {
  const msg = e instanceof Error ? e.message : String(e);
  if (/UNIQUE constraint failed/i.test(msg)) throw new ApiError(409, uniqueMessage);
  if (/FOREIGN KEY constraint failed/i.test(msg)) throw new ApiError(409, 'Não é possível concluir: existem registros vinculados');
  throw e;
}
