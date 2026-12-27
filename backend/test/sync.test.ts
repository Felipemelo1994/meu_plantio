/**
 * Sincronização do app (GET /sync/pull e Idempotency-Key). Requer o mesmo banco de api.test.ts
 * (migrações + `npm run seed:demo`). Cria os próprios registros com nomes únicos e apaga no fim.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { app } from '../src/server';
import { pool } from '../src/db';

let server: Server;
let base = '';

async function call(path: string, token: string | null, init: RequestInit & { json?: unknown; key?: string } = {}) {
  const res = await fetch(base + path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.key ? { 'Idempotency-Key': init.key } : {}),
    },
    body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
  });
  const text = await res.text();
  return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
}

async function login(email: string, password = '123456') {
  const r = await call('/auth/login', null, { method: 'POST', json: { email, password } });
  assert.equal(r.status, 200, `login ${email}`);
  return r.body as { token: string; user: { id: string; nucleoId: string | null; nucleo: { id: string } | null } };
}

const ids = (rows: { id: string }[]) => new Set(rows.map((r) => r.id));
const tag = crypto.randomUUID().slice(0, 8);

before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  server.close();
  await pool.end();
});

describe('sincronização', () => {
  let general = '';
  let monitor = '';
  let monitorNucleo = '';
  let cursor = 0;
  const plantId = crypto.randomUUID();
  const fertId = crypto.randomUUID();

  it('pull completo do Coordenador Geral traz tudo, sem senhas', async () => {
    general = (await login('felipe@meuplantio.app')).token;
    const r = await call('/sync/pull?since=0', general);
    assert.equal(r.status, 200);
    assert.equal(r.body.full, true);
    assert.ok(r.body.cursor > 0);
    assert.ok(r.body.changes.regions.length >= 2);
    assert.ok(r.body.changes.plants.length >= 4);
    assert.ok(r.body.token);
    for (const u of r.body.changes.users) assert.equal(u.password_hash, undefined);
    cursor = r.body.cursor;
  });

  it('planta enviada com id do celular e Idempotency-Key não duplica no reenvio', async () => {
    const key = crypto.randomUUID();
    const body = {
      id: plantId,
      species: `Sync ${tag}`,
      planterName: 'Teste',
      plantedAt: '2026-01-10T12:00:00.000Z',
      initialFertilization: { id: fertId, type: 'Terra preta', date: '2026-01-11T12:00:00.000Z' },
    };
    const first = await call('/plants', general, { method: 'POST', json: body, key });
    assert.equal(first.status, 201);
    assert.equal(first.body.id, plantId);
    assert.equal(first.body.fertilizations[0].id, fertId);
    // A resposta só sai depois de gravada: o reenvio imediato já a encontra
    const again = await call('/plants', general, { method: 'POST', json: body, key });
    assert.equal(again.status, 201);
    assert.equal(again.headers.get('idempotent-replay'), 'true');
    assert.equal(again.body.id, plantId);
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM plants WHERE id = $1', [plantId]);
    assert.equal(rows[0].n, 1);
  });

  it('dois envios simultâneos com a mesma chave não rodam juntos', async () => {
    const key = crypto.randomUUID();
    const id = crypto.randomUUID();
    const body = { id, species: `Sync par ${tag}`, planterName: 'Teste', plantedAt: '2026-01-10T12:00:00.000Z' };
    const [a, b] = await Promise.all([
      call('/plants', general, { method: 'POST', json: body, key }),
      call('/plants', general, { method: 'POST', json: body, key }),
    ]);
    const statuses = [a.status, b.status];
    // Um cria; o outro recebe a resposta guardada (201) ou "ainda processando" (503), nunca um 409 de id repetido
    assert.ok(statuses.includes(201), JSON.stringify(statuses));
    assert.ok(statuses.every((s) => s === 201 || s === 503), JSON.stringify(statuses));
    const replay = await call('/plants', general, { method: 'POST', json: body, key });
    assert.equal(replay.status, 201);
    assert.equal(replay.headers.get('idempotent-replay'), 'true');
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM plants WHERE id = $1', [id]);
    assert.equal(rows[0].n, 1);
    await pool.query('DELETE FROM plants WHERE id = $1', [id]);
  });

  it('reserva abandonada (pedido que morreu no meio) libera a chave depois de um tempo', async () => {
    const { rows: me } = await pool.query(`SELECT id FROM users WHERE email = 'felipe@meuplantio.app'`);
    const [old, fresh] = [crypto.randomUUID(), crypto.randomUUID()];
    const reserve = (key: string, age: string) =>
      pool.query(`INSERT INTO sync_requests (key, user_id, status, body, created_at) VALUES ($1, $2, 0, NULL, now() - $3::interval)`, [
        key,
        me[0].id,
        age,
      ]);
    await reserve(old, '10 minutes');
    await reserve(fresh, '0 seconds');
    const description = `Bug de teste de sync ${tag}`;
    const busy = await call('/bugs', general, { method: 'POST', json: { description }, key: fresh });
    assert.equal(busy.status, 503);
    const taken = await call('/bugs', general, { method: 'POST', json: { description }, key: old });
    assert.equal(taken.status, 201);
    const replay = await call('/bugs', general, { method: 'POST', json: { description }, key: old });
    assert.equal(replay.headers.get('idempotent-replay'), 'true');
    assert.equal(replay.body.id, taken.body.id);
    await pool.query('DELETE FROM bug_reports WHERE description = $1', [description]);
    await pool.query('DELETE FROM sync_requests WHERE key = ANY($1)', [[old, fresh]]);
  });

  it('pull incremental traz só o que mudou depois do cursor', async () => {
    const r = await call(`/sync/pull?since=${cursor}`, general);
    assert.equal(r.status, 200);
    assert.equal(r.body.full, false);
    assert.ok(r.body.cursor > cursor);
    assert.ok(ids(r.body.changes.plants).has(plantId));
    assert.ok(ids(r.body.changes.fertilizations).has(fertId));
    assert.ok(!r.body.changes.regions.length || r.body.changes.regions.every((x: { id: string }) => x.id));
    cursor = r.body.cursor;
  });

  it('finalizar sem internet guarda a hora informada pelo app', async () => {
    const at = '2026-02-01T09:30:00.000Z';
    const r = await call(`/plants/${plantId}/finish`, general, {
      method: 'POST',
      json: { reason: 'Teste de sync', finishedAt: at },
      key: crypto.randomUUID(),
    });
    assert.equal(r.status, 200);
    const { rows } = await pool.query('SELECT finished_at FROM plants WHERE id = $1', [plantId]);
    assert.equal(new Date(rows[0].finished_at).toISOString(), at);
  });

  it('planta apagada (e o adubamento em cascata) aparece em removed', async () => {
    assert.equal((await call(`/plants/${plantId}`, general, { method: 'DELETE', key: crypto.randomUUID() })).status, 204);
    const r = await call(`/sync/pull?since=${cursor}`, general);
    assert.ok(r.body.removed.plants.includes(plantId));
    assert.ok(r.body.removed.fertilizations.includes(fertId));
    assert.ok(!ids(r.body.changes.plants).has(plantId));
  });

  it('Monitor recebe só a própria região e as plantas do próprio núcleo', async () => {
    const m = await login('andre@meuplantio.app');
    monitor = m.token;
    monitorNucleo = m.user.nucleoId!;
    const r = await call('/sync/pull?since=0', monitor);
    assert.equal(r.status, 200);
    assert.equal(r.body.changes.regions.length, 1);
    assert.ok(r.body.changes.plants.length > 0);
    for (const p of r.body.changes.plants) assert.equal(p.nucleo_id, monitorNucleo);
    for (const p of r.body.changes.plantios) assert.equal(p.nucleo_id, monitorNucleo);
    const regionNucleos = ids(r.body.changes.nucleos);
    for (const u of r.body.changes.users) assert.ok(regionNucleos.has(u.nucleo_id));
    assert.match(r.body.scopeKey, /^MONITOR:/);
  });

  it('plantio novo com id do celular é criado com esse id', async () => {
    const nucleoId = crypto.randomUUID();
    const plantioId = crypto.randomUUID();
    const area = [
      [-60.1, -3.1],
      [-60.09, -3.1],
      [-60.09, -3.09],
    ];
    const regions = await call('/regions', general);
    const created = await call('/nucleos', general, {
      method: 'POST',
      json: { id: nucleoId, name: `Núcleo ${tag}`, regionId: regions.body[0].id, area, plantios: [{ id: plantioId, name: 'Área 1', area }] },
      key: crypto.randomUUID(),
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.id, nucleoId);
    assert.equal(created.body.plantios[0].id, plantioId);
    // Outro núcleo não pode "puxar" esse plantio
    const steal = await call(`/nucleos/${monitorNucleo}`, general, {
      method: 'PATCH',
      json: { plantios: [{ id: plantioId, name: 'Roubado', area }] },
    });
    assert.equal(steal.status, 400);
    assert.equal((await call(`/nucleos/${nucleoId}`, general, { method: 'DELETE' })).status, 204);
  });

  it('Coordenador Geral sem núcleo entra, sincroniza e precisa escolher um núcleo para cadastrar plantas', async () => {
    const email = `geral-${tag}@meuplantio.app`;
    const created = await call('/users', general, {
      method: 'POST',
      json: { name: 'Geral Sem Núcleo', email, role: 'COORDENADOR_GERAL', password: 'segredo1' },
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.nucleo, null);
    const g = await login(email, 'segredo1');
    assert.equal(g.user.nucleo, null);
    const pull = await call('/sync/pull?since=0', g.token);
    assert.equal(pull.status, 200);
    const plant = await call('/plants', g.token, {
      method: 'POST',
      json: { species: 'Sem núcleo', planterName: 'Teste', plantedAt: '2026-01-01' },
    });
    assert.equal(plant.status, 400);
    // Monitor e Regional precisam de núcleo
    const monitorWithout = await call('/users', general, {
      method: 'POST',
      json: { name: 'Sem Núcleo', email: `m-${tag}@meuplantio.app`, role: 'MONITOR', password: 'segredo1' },
    });
    assert.equal(monitorWithout.status, 400);
    assert.equal((await call(`/users/${created.body.id}`, general, { method: 'DELETE' })).status, 204);
  });
});
