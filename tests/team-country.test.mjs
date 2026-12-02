// One app, several countries: a rep sees only the reps of their own country (table, feed, claps, team numbers, crew).
// A manager or an admin sees every country, and can narrow any of their views to one with ?country=XX.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start, logBody } from './team-helper.mjs';

const API = '/equipo/api';

/** An admin, two reps in Panama (ana, beto), one in Colombia (caro), a manager; each rep logs one talk. */
async function setup(t) {
  const s = await start(); t.after(() => s.srv.close());
  const a = await s.admin();
  const ana = await s.addRep(a.cookie, 'ana'), beto = await s.addRep(a.cookie, 'beto');
  const caro = await s.addRep(a.cookie, 'caro', { country: 'CO', city: 'Medellín', tz: 'America/Bogota' });
  const mgr = await s.addRep(a.cookie, 'memo', { role: 'manager' });
  for (const [r, n] of [[ana, 1], [beto, 2], [caro, 3]]) {
    const done = await s.call('POST', `${API}/log`, logBody(`country-log-000${n}`), { cookie: r.cookie });
    assert.equal(done.status, 200, done.text);
  }
  const me = async (cookie, qs = '') => { const r = await s.call('GET', `${API}/me${qs}`, undefined, { cookie }); assert.equal(r.status, 200, r.text); return r.json; };
  return { s, a, ana, beto, caro, mgr, me };
}
const has = (view, id) => JSON.stringify(view).includes(id);

test('a rep in Panama sees Panama only: no Colombian rep in the table, the feed, the crew or the team numbers', async (t) => {
  const { ana, beto, caro, me } = await setup(t);
  const v = await me(ana.cookie);
  assert.equal(has(v, caro.id), false);
  assert.equal(v.feed.some((f) => f.rep === beto.id), true);
  assert.deepEqual(v.crew.map((c) => c.id).sort(), [ana.id, beto.id].sort());
});

test('a rep in Colombia sees Colombia only', async (t) => {
  const { ana, beto, caro, me } = await setup(t);
  const v = await me(caro.cookie);
  assert.equal(has(v, ana.id), false);
  assert.equal(has(v, beto.id), false);
  assert.deepEqual(v.crew.map((c) => c.id), [caro.id]);
});

test('a rep cannot clap a move from another country, even with its id guessed', async (t) => {
  const { s, ana, caro, me } = await setup(t);
  const line = (await me(ana.cookie)).feed.find((f) => f.rep === ana.id);
  const r = await s.call('POST', `${API}/kudos`, { target: line.id }, { cookie: caro.cookie });
  assert.equal(r.status, 400);
});

test('an admin and a manager see every country, and ?country= narrows the view to one', async (t) => {
  const { a, mgr, ana, caro, me } = await setup(t);
  for (const cookie of [a.cookie, mgr.cookie]) {
    const all = await me(cookie);
    assert.equal(has(all, ana.id) && has(all, caro.id), true);
    const co = await me(cookie, '?country=co');
    assert.equal(has(co, ana.id), false);
    assert.equal(co.feed.some((f) => f.rep === caro.id), true);
  }
});

test('an admin reading as a rep sees what that rep sees: their own country', async (t) => {
  const { a, ana, caro, me } = await setup(t);
  const v = await me(a.cookie, `?as=${caro.id}`);
  assert.equal(has(v.feed, ana.id), false);
  assert.equal(has(v.table, ana.id), false);
});

test('the manager team view lists every country, and ?country= keeps one with its own lists', async (t) => {
  const { s, a, ana, caro } = await setup(t);
  const all = await s.call('GET', `${API}/team`, undefined, { cookie: a.cookie });
  assert.equal(all.status, 200, all.text);
  assert.deepEqual(new Set(all.json.reps.map((r) => r.id)).has(caro.id), true);
  assert.deepEqual(all.json.countries, ['CO', 'PA']);
  const pa = await s.call('GET', `${API}/team?country=PA`, undefined, { cookie: a.cookie });
  assert.equal(pa.status, 200, pa.text);
  assert.equal(has(pa.json.reps, caro.id), false);
  assert.equal(has(pa.json.needs, caro.id), false);
  assert.equal(pa.json.reps.some((r) => r.id === ana.id), true);
  assert.equal(pa.json.country, 'PA');
});

test('a rep cannot widen their view with ?country=', async (t) => {
  const { ana, caro, me } = await setup(t);
  const v = await me(ana.cookie, '?country=CO');
  assert.equal(has(v, caro.id), false);
});
