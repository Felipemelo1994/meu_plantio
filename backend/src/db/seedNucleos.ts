import { and, eq } from 'drizzle-orm';
import { db, pool, schema } from './index';
import { REGIONS } from './nucleosData';
import { BRAZIL } from './schema';

const { regions, nucleos } = schema;

/**
 * Cadastra as regiões e os núcleos da lista (nucleosData.ts): `npm run seed:nucleos` (ou `seed:nucleos:prod` no
 * servidor). Só acrescenta o que falta: região pelo país e número, núcleo pelo nome. Não altera nem apaga nada que já
 * exista (só preenche os países de uma região de fora do Brasil que ainda não tenha); um núcleo que já está em outra
 * região só gera um aviso. Os núcleos entram sem área no mapa (dá para
 * desenhar depois, na edição do núcleo) e com o período de adubamento padrão.
 */
async function main() {
  const created = { regions: 0, nucleos: 0, places: 0 };
  const warnings: string[] = [];

  await db.transaction(async (tx) => {
    for (const r of REGIONS) {
      const country = r.country ?? BRAZIL;
      let [region] = await tx
        .select()
        .from(regions)
        .where(and(eq(regions.country, country), eq(regions.number, r.number)));
      if (!region) {
        [region] = await tx
          .insert(regions)
          .values({ country, number: r.number, name: r.name, ufs: r.ufs, places: r.places ?? [] })
          .returning();
        created.regions++;
      } else if (r.places?.length && !region.places.length) {
        [region] = await tx.update(regions).set({ places: r.places }).where(eq(regions.id, region.id)).returning();
        created.places++;
      }
      for (const n of r.nucleos) {
        const [existing] = await tx.select().from(nucleos).where(eq(nucleos.name, n.name));
        if (!existing) {
          await tx.insert(nucleos).values({ name: n.name, regionId: region.id });
          created.nucleos++;
        } else if (existing.regionId !== region.id) {
          warnings.push(`Núcleo ${n.name} já existe em outra região; ficou onde estava`);
        }
      }
    }
  });

  const total = REGIONS.reduce((s, r) => s + r.nucleos.length, 0);
  console.log(
    `🌱 ${created.regions} regiões e ${created.nucleos} núcleos criados, ${created.places} regiões com os países preenchidos ` +
      `(lista: ${REGIONS.length} regiões, ${total} núcleos)`,
  );
  for (const w of warnings) console.warn(`⚠️  ${w}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => pool.end());
