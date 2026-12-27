import bcrypt from 'bcryptjs';
import { db, pool, schema } from './index';

const { regions, nucleos, users, plants, fertilizations } = schema;

const monthsAgo = (m: number, d = 0) => {
  const date = new Date();
  date.setMonth(date.getMonth() - m);
  date.setDate(date.getDate() - d);
  return date;
};

/**
 * Dados de exemplo baseados no Figma, para desenvolvimento e testes (`npm run seed:demo`). Senha de todos: 123456.
 * O servidor de verdade começa vazio, só com o Coordenador Geral (ver seed.ts).
 */
async function main() {
  if ((await db.select({ id: users.id }).from(users).limit(1)).length) {
    console.log('ℹ️  Banco já possui dados, seed ignorado');
    return;
  }

  // 2ª Região (Amazonas) com os quatro núcleos e a 3ª Região (Porto Velho), ainda sem núcleos
  const [amazonas] = await db
    .insert(regions)
    .values([
      { number: 2, name: 'Amazonas', ufs: ['AM'] },
      { number: 3, name: 'Porto Velho', ufs: ['RO'] },
    ])
    .onConflictDoNothing()
    .returning();
  const nucleoRows = await db
    .insert(nucleos)
    .values(['Jardim do Norte', 'Flor do Norte', 'Menino Deus', 'Novo Airão'].map((name) => ({ name, regionId: amazonas.id })))
    .onConflictDoNothing()
    .returning();
  const byName = (n: string) => nucleoRows.find((r) => r.name === n)!.id;
  const jardim = byName('Jardim do Norte');
  const passwordHash = await bcrypt.hash('123456', 10);

  const [felipe, andre] = await db
    .insert(users)
    .values([
      { name: 'Felipe Matheus', email: 'felipe@meuplantio.app', role: 'COORDENADOR_GERAL', nucleoId: jardim, passwordHash },
      { name: 'André Melo', email: 'andre@meuplantio.app', role: 'MONITOR', nucleoId: jardim, passwordHash },
      { name: 'Lucas Nascimento', email: 'lucas@meuplantio.app', role: 'MONITOR', nucleoId: byName('Flor do Norte'), passwordHash },
      { name: 'Julio Cesar', email: 'julio@meuplantio.app', role: 'MONITOR', nucleoId: byName('Menino Deus'), passwordHash },
      { name: 'Julia Amorim', email: 'julia@meuplantio.app', role: 'MONITOR', nucleoId: byName('Novo Airão'), passwordHash },
    ])
    .returning();

  const samples = [
    { species: 'Mariri Pajezinho', history: [[monthsAgo(3, 20), 'Terra preta'], [monthsAgo(0, 20), 'Esterco de galinha']] },
    { species: 'Chacrona Língua', history: [[monthsAgo(4), 'Terra preta']] },
    { species: 'Chacrona Caianinha', history: [[monthsAgo(2, 25), 'Esterco de galinha']] },
    { species: 'Chacrona Língua de Vaca', history: [] },
  ] as const;

  for (const [i, s] of samples.entries()) {
    const [plant] = await db
      .insert(plants)
      .values({
        species: s.species,
        planterName: felipe.name,
        monitorId: andre.id,
        plantedAt: monthsAgo(8 + i),
        address: 'Sítio Meu Cajueiro',
        latitude: -3.0442 + i * 0.001,
        longitude: -60.0212 - i * 0.001,
        nucleoId: jardim,
        createdById: felipe.id,
      })
      .returning();
    for (const [date, type] of s.history) {
      await db.insert(fertilizations).values({ plantId: plant.id, date, type, registeredById: felipe.id });
    }
  }
  console.log('🌱 Seed concluído — login: felipe@meuplantio.app / 123456');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => pool.end());
