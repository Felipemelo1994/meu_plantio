/**
 * Teste de integração dos fluxos do app. Requer um Postgres com migrações + seed aplicados:
 *   DATABASE_URL=... npm run db:migrate && npm run seed:demo && npm test
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { app } from '../src/server';
import { pool } from '../src/db';
import { computeStatus } from '../src/lib/fertilization';

let server: Server;
let base = '';
let token = '';

async function api(path: string, init: RequestInit & { json?: unknown } = {}) {
  const res = await fetch(base + path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {}),
    },
    body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  server.close();
  await pool.end();
});

describe('status de adubamento', () => {
  const now = new Date('2026-06-01T00:00:00Z');
  it('sem adubamento → não adubada', () => assert.equal(computeStatus(null, 3, now).status, 'NAO_ADUBADA'));
  it('recente → adubada', () => assert.equal(computeStatus(new Date('2026-05-01'), 3, now).status, 'ADUBADA'));
  it('perto do vencimento → próxima', () => assert.equal(computeStatus(new Date('2026-03-10'), 3, now).status, 'PROXIMA'));
  it('vencida → não adubada', () => assert.equal(computeStatus(new Date('2026-01-01'), 3, now).status, 'NAO_ADUBADA'));
});

describe('API', () => {
  it('health', async () => assert.equal((await api('/health')).status, 200));

  it('rejeita login inválido', async () => {
    const r = await api('/auth/login', { method: 'POST', json: { email: 'felipe@meuplantio.app', password: 'errada' } });
    assert.equal(r.status, 401);
  });

  it('login do coordenador', async () => {
    const r = await api('/auth/login', { method: 'POST', json: { email: 'felipe@meuplantio.app', password: '123456' } });
    assert.equal(r.status, 200);
    assert.equal(r.body.user.role, 'COORDENADOR_GERAL');
    assert.equal(r.body.user.nucleo.region.label, '2ª Região');
    assert.equal(r.body.user.passwordHash, undefined);
    token = r.body.token;
  });

  it('dashboard da home', async () => {
    const r = await api('/dashboard');
    assert.equal(r.status, 200);
    assert.equal(r.body.nucleo.name, 'Jardim do Norte');
    assert.ok(r.body.totalPlants >= 4);
  });

  let plantId = '';
  it('adicionar planta com adubamento inicial', async () => {
    const r = await api('/plants', {
      method: 'POST',
      json: {
        species: 'Mariri Teste',
        planterName: 'Felipe Matheus',
        plantedAt: '2026-01-23',
        latitude: -3.04,
        longitude: -60.02,
        address: 'Sítio Teste',
        initialFertilization: { type: 'Terra preta' },
      },
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.fertilizationStatus, 'ADUBADA');
    plantId = r.body.id;
  });

  it('busca no Gerenciar Plantio', async () => {
    const r = await api('/plants?q=mariri');
    assert.ok(r.body.some((p: { id: string }) => p.id === plantId));
  });

  it('registrar adubamento', async () => {
    const r = await api(`/plants/${plantId}/fertilizations`, { method: 'POST', json: { type: 'Esterco de galinha' } });
    assert.equal(r.status, 201);
    assert.equal(r.body.fertilizations.length, 2);
  });

  it('período de adubamento fora de 3–6 meses é rejeitado', async () => {
    assert.equal((await api('/preferences/fertilization-period', { method: 'PUT', json: { months: 8 } })).status, 400);
    assert.equal((await api('/preferences/fertilization-period', { method: 'PUT', json: { months: 4 } })).status, 200);
    assert.equal((await api('/preferences')).body.fertilizationPeriodMonths, 4);
  });

  it('finalizar planta tira da lista ativa', async () => {
    const r = await api(`/plants/${plantId}/finish`, { method: 'POST', json: { reason: 'Colheita' } });
    assert.equal(r.body.status, 'FINALIZADA');
    const list = await api('/plants');
    assert.ok(!list.body.some((p: { id: string }) => p.id === plantId));
  });

  it('gerenciar usuários: busca por núcleo', async () => {
    const r = await api('/users?q=novo');
    assert.ok(r.body.some((u: { name: string }) => u.name === 'Julia Amorim'));
  });

  it('criar conta entra como monitor e monitor não cria usuários', async () => {
    const nucleos = (await api('/nucleos')).body;
    const email = `teste${Date.now()}@meuplantio.app`;
    const reg = await api('/auth/register', {
      method: 'POST',
      json: { name: 'Novo Monitor', email, nucleoId: nucleos[0].id, password: '123456', confirmPassword: '123456' },
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.body.user.role, 'MONITOR');
    const coordToken = token;
    token = reg.body.token;
    const denied = await api('/users', {
      method: 'POST',
      json: { name: 'X', email: 'x@x.com', role: 'MONITOR', nucleoId: nucleos[0].id, password: '123456' },
    });
    assert.equal(denied.status, 403);
    token = coordToken;
  });

  it('reportar bug', async () => {
    const r = await api('/bugs', { method: 'POST', json: { description: 'O mapa não carrega na tela da planta' } });
    assert.equal(r.status, 201);
  });

  it('id inválido devolve 400 e não 500', async () => {
    assert.equal((await api('/plants/abc')).status, 400);
  });
});

describe('regiões e núcleos', () => {
  let regionId = '';
  let nucleoId = '';
  const name = `Núcleo Teste ${Date.now()}`;

  it('lista pública de núcleos traz a região', async () => {
    const r = await api('/nucleos');
    assert.equal(r.status, 200);
    assert.match(r.body[0].region.label, /^\d+ª Região$/);
  });

  it('coordenador geral cria região', async () => {
    const r = await api('/regions', { method: 'POST', json: { number: 98, name: 'Região de Teste', ufs: ['ro', 'AC', 'RO'] } });
    assert.equal(r.status, 201);
    assert.equal(r.body.label, '98ª Região');
    assert.deepEqual(r.body.ufs, ['RO', 'AC']);
    regionId = r.body.id;
  });

  it('não repete o número da região', async () => {
    const r = await api('/regions', { method: 'POST', json: { number: 98, name: 'Outra', ufs: ['AM'] } });
    assert.equal(r.status, 409);
  });

  it('rejeita UF inválida e região sem estado', async () => {
    assert.equal((await api('/regions', { method: 'POST', json: { number: 97, name: 'X', ufs: ['XX'] } })).status, 400);
    assert.equal((await api('/regions', { method: 'POST', json: { number: 97, name: 'X', ufs: [] } })).status, 400);
  });

  it('região fora do Brasil tem numeração própria, países e continentes, e não tem estados', async () => {
    const json = { country: 'Testelândia', number: 98, name: 'Exterior de Teste', ufs: ['AM'], places: ['Europa', 'au', 'AU'] };
    const r = await api('/regions', { method: 'POST', json });
    assert.equal(r.status, 201);
    assert.equal(r.body.country, 'Testelândia');
    assert.equal(r.body.label, '98ª Região · Testelândia');
    assert.deepEqual(r.body.ufs, []);
    assert.deepEqual(r.body.places, ['europa', 'AU'], 'continente em minúsculas, país pela sigla, sem repetir');
    const bad = await api(`/regions/${r.body.id}`, { method: 'PATCH', json: { places: ['Atlântida'] } });
    assert.equal(bad.status, 400);
    const edited = await api(`/regions/${r.body.id}`, { method: 'PATCH', json: { places: ['ES', 'JP'] } });
    assert.deepEqual(edited.body.places, ['ES', 'JP']);
    const again = await api('/regions', { method: 'POST', json: { ...json, name: 'Outra' } });
    assert.equal(again.status, 409);
    assert.match(again.body.message, /98ª Região · Testelândia/);
    // Trazer para o Brasil exige estados, e aí os países saem
    assert.equal((await api(`/regions/${r.body.id}`, { method: 'PATCH', json: { country: 'brasil' } })).status, 400);
    const br = await api(`/regions/${r.body.id}`, { method: 'PATCH', json: { country: 'Brasil', number: 97, ufs: ['AC'] } });
    assert.equal(br.status, 200, JSON.stringify(br.body));
    assert.deepEqual(br.body.places, []);
    assert.equal((await api(`/regions/${r.body.id}`, { method: 'PATCH', json: { country: 'Testelândia', number: 98 } })).status, 200);
    const list = await api('/regions');
    const order = list.body.map((x: { country: string }) => x.country);
    assert.ok(order.indexOf('Testelândia') > order.lastIndexOf('Brasil'), 'as regiões do Brasil vêm primeiro');
    assert.equal((await api(`/regions/${r.body.id}`, { method: 'DELETE' })).status, 204);
  });

  // Quadrado de ~200 m em volta de (-3.04, -60.02)
  const square = (lat: number, lon: number, d = 0.001) => [
    [lon - d, lat - d],
    [lon + d, lat - d],
    [lon + d, lat + d],
    [lon - d, lat + d],
  ];

  it('núcleo novo precisa da área', async () => {
    const r = await api('/nucleos', { method: 'POST', json: { name, regionId } });
    assert.equal(r.status, 400);
    assert.match(r.body.message, /área do núcleo/);
    const short = await api('/nucleos', { method: 'POST', json: { name, regionId, area: [[-60, -3], [-60.1, -3]] } });
    assert.equal(short.status, 400);
  });

  it('cria núcleo na região com área e plantios', async () => {
    const area = [...square(-3.5, -60.5), square(-3.5, -60.5)[0]]; // fechado: a repetição sai
    const r = await api('/nucleos', {
      method: 'POST',
      json: { name, regionId, area, plantios: [{ name: 'Plantio A', area: square(-3.6, -60.6) }] },
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.region.number, 98);
    assert.equal(r.body.area.length, 4);
    assert.equal(r.body.plantios.length, 1);
    nucleoId = r.body.id;
  });

  it('não aceita dois plantios com o mesmo nome', async () => {
    const r = await api(`/nucleos/${nucleoId}`, {
      method: 'PATCH',
      json: { plantios: [{ name: 'Igual', area: square(-3, -60) }, { name: 'igual', area: square(-3.1, -60) }] },
    });
    assert.equal(r.status, 400);
  });

  it('planta cai no plantio que contém o local', async () => {
    const me = (await api('/auth/me')).body;
    const jardim = me.nucleoId;
    const set = await api(`/nucleos/${jardim}`, { method: 'PATCH', json: { plantios: [{ name: 'Plantio Teste', area: square(-3.04, -60.02) }] } });
    assert.equal(set.status, 200, JSON.stringify(set.body));
    const plantioId = set.body.plantios[0].id;
    const p = await api('/plants', {
      method: 'POST',
      json: { species: 'Planta no plantio', planterName: 'Teste', plantedAt: '2026-02-01', latitude: -3.04, longitude: -60.02 },
    });
    assert.equal(p.body.plantio?.id, plantioId);
    const moved = await api(`/plants/${p.body.id}`, { method: 'PATCH', json: { latitude: -3.2 } });
    assert.equal(moved.body.plantio, null);
    // Plantio novo sobre o local: a planta passa para ele sozinha
    await api(`/plants/${p.body.id}`, { method: 'PATCH', json: { latitude: -3.04 } });
    const renamed = await api(`/nucleos/${jardim}`, { method: 'PATCH', json: { plantios: [{ id: plantioId, name: 'Renomeado', area: square(-3.04, -60.02) }] } });
    assert.equal(renamed.body.plantios[0].name, 'Renomeado');
    assert.equal((await api(`/plants/${p.body.id}`)).body.plantio?.name, 'Renomeado');
    // Sem plantios: a planta fica sem plantio
    await api(`/nucleos/${jardim}`, { method: 'PATCH', json: { plantios: [] } });
    assert.equal((await api(`/plants/${p.body.id}`)).body.plantio, null);
    assert.equal((await api(`/plants/${p.body.id}`, { method: 'DELETE' })).status, 204);
  });

  it('não remove região com núcleos', async () => {
    assert.equal((await api(`/regions/${regionId}`, { method: 'DELETE' })).status, 409);
  });

  it('monitor não cria região nem núcleo', async () => {
    const saved = token;
    token = (await api('/auth/login', { method: 'POST', json: { email: 'andre@meuplantio.app', password: '123456' } })).body.token;
    try {
      assert.equal((await api('/regions', { method: 'POST', json: { number: 96, name: 'X', ufs: ['AM'] } })).status, 403);
      assert.equal((await api('/nucleos', { method: 'POST', json: { name: 'X Y', regionId } })).status, 403);
    } finally {
      token = saved;
    }
  });

  it('remove o núcleo vazio e depois a região', async () => {
    assert.equal((await api(`/nucleos/${nucleoId}`, { method: 'DELETE' })).status, 204);
    assert.equal((await api(`/regions/${regionId}`, { method: 'DELETE' })).status, 204);
  });
});
