import bcrypt from 'bcryptjs';
import { db, pool, schema } from './index';

const { users } = schema;

/**
 * Banco novo começa vazio, só com o Coordenador Geral (sem núcleo: ele cria as regiões e os núcleos e depois
 * escolhe o dele no perfil). Os dados vêm do `.env`: ADMIN_NAME, ADMIN_EMAIL e ADMIN_PASSWORD.
 * Roda a cada subida da API e não faz nada se já houver alguém cadastrado.
 */
async function main() {
  if ((await db.select({ id: users.id }).from(users).limit(1)).length) {
    console.log('ℹ️  Banco já possui usuários, seed ignorado');
    return;
  }
  const name = process.env.ADMIN_NAME?.trim() || 'Coordenador Geral';
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? '';
  if (!email || password.length < 6) {
    console.warn('⚠️  Banco vazio: defina ADMIN_EMAIL e ADMIN_PASSWORD (6+ caracteres) para criar o Coordenador Geral');
    return;
  }
  await db.insert(users).values({ name, email, role: 'COORDENADOR_GERAL', nucleoId: null, passwordHash: await bcrypt.hash(password, 10) });
  console.log(`🌱 Coordenador Geral criado: ${email}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => pool.end());
