/** Validação dos contornos das áreas de núcleos e plantios (não precisa de banco). */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ringAreaM2, ringSchema, selfIntersects } from '../src/lib/geo';
import type { Ring } from '../src/db/schema';

const quadrado: Ring = [
  [-60, -3],
  [-59.999, -3],
  [-59.999, -3.001],
  [-60, -3.001],
];

const schema = ringSchema('do plantio');
const message = (ring: unknown) => {
  const r = schema.safeParse(ring);
  return r.success ? null : r.error.issues[0].message;
};

describe('contorno das áreas', () => {
  it('quadrado de ~111 m de lado tem ~1,23 ha', () => {
    const ha = ringAreaM2(quadrado) / 10_000;
    assert.ok(ha > 1.2 && ha < 1.26, `área ${ha}`);
  });

  it('detecta o laço (lados que se cruzam)', () => {
    assert.equal(selfIntersects(quadrado), false);
    assert.equal(selfIntersects([quadrado[0], quadrado[2], quadrado[1], quadrado[3]]), true);
  });

  it('polígono côncavo (formato de L) é válido', () => {
    const l: Ring = [
      [0, 0],
      [2, 0],
      [2, 1],
      [1, 1],
      [1, 2],
      [0, 2],
    ];
    assert.equal(selfIntersects(l), false);
    assert.equal(message(l), null);
  });

  it('remove o fechamento do GeoJSON', () => {
    assert.equal(schema.parse([...quadrado, quadrado[0]]).length, 4);
  });

  it('recusa contornos inválidos com a mensagem certa', () => {
    assert.equal(message(quadrado.slice(0, 2)), 'A área do plantio precisa de pelo menos 3 pontos');
    assert.equal(message([quadrado[0], quadrado[2], quadrado[1], quadrado[3]]), 'O contorno da área do plantio cruza a si mesmo');
    assert.equal(message([[0, 0], [1, 1], [2, 2]]), 'A área do plantio está vazia (os pontos estão em linha)');
    assert.equal(message([[0, 0], [1, 0], [1, 0], [0, 1]]), 'A área do plantio tem pontos repetidos');
    assert.notEqual(message([[0, 0], [200, 0], [0, 1]]), null); // longitude fora
  });
});
