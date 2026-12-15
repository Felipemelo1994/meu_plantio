/** Testes das agregações do dashboard web (não precisam de banco). */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  lastMonthKeys,
  monthKey,
  plantDetailStats,
  summarizeNucleo,
  summarizeOverview,
  type PlantInput,
} from '../src/lib/stats';

const now = new Date('2026-12-14T12:00:00Z');
const opts = { months: 3, timeZone: 'America/Sao_Paulo', now };

function plant(overrides: Partial<PlantInput> = {}): PlantInput {
  return {
    id: crypto.randomUUID(),
    species: 'Chacrona',
    planterName: 'Felipe',
    plantedAt: new Date('2026-01-10T12:00:00Z'),
    photoUrl: null,
    latitude: null,
    longitude: null,
    status: 'ATIVA',
    finishedAt: null,
    finishReason: null,
    monitor: null,
    fertilizations: [],
    ...overrides,
  };
}

describe('meses', () => {
  it('usa o fuso informado: 1º de dezembro 01h UTC ainda é novembro em São Paulo', () => {
    const d = new Date('2026-12-01T01:00:00Z');
    assert.equal(monthKey(d, 'UTC'), '2026-12');
    assert.equal(monthKey(d, 'America/Sao_Paulo'), '2026-11');
  });

  it('últimos meses atravessam a virada do ano', () => {
    assert.deepEqual(lastMonthKeys(3, new Date('2026-02-15T12:00:00Z'), 'UTC'), ['2025-12', '2026-01', '2026-02']);
  });
});

describe('summarizeNucleo', () => {
  const plants = [
    plant({ species: 'Chacrona', fertilizations: [{ date: new Date('2026-12-01T12:00:00Z'), type: 'Terra preta' }] }),
    plant({ species: ' chacrona ', fertilizations: [{ date: new Date('2026-09-20T12:00:00Z'), type: 'terra preta ' }] }),
    plant({ species: 'Mariri', plantedAt: new Date('2026-11-05T12:00:00Z') }),
    plant({
      species: 'Mariri',
      status: 'FINALIZADA',
      finishReason: 'Colheita',
      fertilizations: [{ date: new Date('2026-10-03T12:00:00Z'), type: 'Esterco' }],
    }),
  ];
  const s = summarizeNucleo(plants, 3, opts);

  it('status conta só plantas ativas', () => {
    // 01/12 + 3 meses = ADUBADA; 20/09 + 3 meses = 20/12 (faltam 6 dias) = PROXIMA; sem adubo = NAO_ADUBADA
    assert.deepEqual(s.status, { ADUBADA: 1, PROXIMA: 1, NAO_ADUBADA: 1 });
    assert.equal(s.totals.activePlants, 3);
    assert.equal(s.totals.finishedPlants, 1);
  });

  it('espécies e tipos de adubo ignoram maiúsculas e espaços', () => {
    assert.equal(s.totals.speciesCount, 2);
    assert.deepEqual(s.species, [
      { name: 'Chacrona', count: 2 },
      { name: 'Mariri', count: 1 },
    ]);
    // 20/09 fica fora dos últimos 3 meses (out–dez); o adubo da planta finalizada entra (é histórico)
    assert.deepEqual(s.fertilizerTypes, [
      { type: 'Esterco', count: 1 },
      { type: 'Terra preta', count: 1 },
    ]);
  });

  it('atividade mensal no período', () => {
    assert.deepEqual(s.monthly, [
      { month: '2026-10', fertilizations: 1, planted: 0 },
      { month: '2026-11', fertilizations: 0, planted: 1 },
      { month: '2026-12', fertilizations: 1, planted: 0 },
    ]);
    assert.equal(s.totals.fertilizationsInPeriod, 2);
    assert.equal(s.totals.plantedInPeriod, 1);
  });

  it('planta finalizada não tem status nem próximo adubamento', () => {
    const finished = s.plants.find((p) => p.status === 'FINALIZADA')!;
    assert.equal(finished.fertilizationStatus, null);
    assert.equal(finished.nextFertilizationAt, null);
    assert.deepEqual(s.finishReasons, [{ reason: 'Colheita', count: 1 }]);
  });
});

describe('summarizeOverview', () => {
  it('soma núcleos e conta a mesma espécie uma vez só', () => {
    const nucleos = [
      { id: 'a', name: 'A', fertilizationPeriodMonths: 3 },
      { id: 'b', name: 'B', fertilizationPeriodMonths: 6 },
    ];
    const recent = [{ date: new Date('2026-12-10T12:00:00Z') }];
    const base = {
      status: 'ATIVA' as const,
      plantedAt: new Date('2026-01-01'),
      latitude: null,
      longitude: null,
      fertilizations: [] as { date: Date }[],
    };
    const o = summarizeOverview(
      nucleos,
      [
        { ...base, id: '1', nucleoId: 'a', species: 'Chacrona', latitude: -3.04, longitude: -60.02, fertilizations: recent },
        { ...base, id: '2', nucleoId: 'b', species: 'chacrona' },
        { ...base, id: '3', nucleoId: 'b', species: 'Mariri', status: 'FINALIZADA', latitude: -3.1, longitude: -60.1 },
      ],
      opts,
    );
    assert.equal(o.totals.activePlants, 2);
    assert.equal(o.totals.speciesCount, 1);
    assert.equal(o.totals.finishedPlants, 1);
    assert.equal(o.totals.fertilizationsLast30Days, 1);
    assert.deepEqual(o.status, { ADUBADA: 1, PROXIMA: 0, NAO_ADUBADA: 1 });
    // Só plantas ativas com localização vão para o mapa
    assert.deepEqual(
      o.points.map((p) => [p.id, p.fertilizationStatus]),
      [['1', 'ADUBADA']],
    );
    assert.deepEqual(
      o.nucleos.map((n) => [n.name, n.activePlants, n.status.ADUBADA]),
      [
        ['A', 1, 1],
        ['B', 1, 0],
      ],
    );
  });
});

describe('plantDetailStats', () => {
  it('intervalo médio, dias desde o último e atraso', () => {
    const s = plantDetailStats(
      {
        plantedAt: new Date('2026-01-14T12:00:00Z'),
        status: 'ATIVA',
        fertilizations: [
          { date: new Date('2026-07-14T12:00:00Z') },
          { date: new Date('2026-03-14T12:00:00Z') },
          { date: new Date('2026-05-14T12:00:00Z') },
        ],
      },
      3,
      now,
    );
    assert.equal(s.fertilizationsCount, 3);
    assert.equal(s.averageIntervalDays, 61);
    assert.equal(s.daysSinceLastFertilization, 153);
    assert.ok(s.daysUntilNextFertilization! < 0, 'vencido desde 14/10');
    assert.equal(s.ageDays, 334);
  });

  it('sem adubamento', () => {
    const s = plantDetailStats({ plantedAt: now, status: 'ATIVA', fertilizations: [] }, 3, now);
    assert.equal(s.daysSinceLastFertilization, null);
    assert.equal(s.daysUntilNextFertilization, null);
    assert.equal(s.averageIntervalDays, null);
  });
});
