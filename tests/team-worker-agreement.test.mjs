// The worker agreement process from the 7 Dec 2026 call: every worker on a site installed through the app records under
// their own personal email (the data buyer does not pay hours from shared or invented accounts), one email is one worker, and a
// consent signed from now on is on the D-15 Worker Agreement.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync } from 'node:fs';
import path from 'node:path';
import { start } from './team-helper.mjs';

const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), Buffer.from('JFIF consent bytes'), Buffer.from([0xff, 0xd9])]);
const API = '/equipo/api';
const W1 = 'w_11111111', W2 = 'w_22222222', W3 = 'w_33333333';

async function setup(t) {
  const s = await start(); t.after(() => s.srv.close());
  const a = await s.admin(), ana = await s.addRep(a.cookie, 'ana');
  const made = await s.call('POST', `${API}/site`, { rep: ana.id, lead: { name: 'Ferretería La Prueba' } }, { cookie: a.cookie });
  const siteId = made.json.sites?.[0]?.id || s.lines().find((e) => e.type === 'site').id;
  const addWorker = (id, over = {}) => s.call('POST', `${API}/install/${siteId}/workers`, { id, name: `Persona ${id.slice(-1)}`, email: `p${id.slice(-1)}@equipo.test`, phone: true, ...over }, { cookie: ana.cookie });
  const edit = (id, body) => s.call('POST', `${API}/worker/${id}/edit`, body, { cookie: ana.cookie });
  const upload = (id) => fetch(`${s.url}${API}/worker/${id}/consent`, { method: 'PUT', headers: { 'content-type': 'image/jpeg', cookie: ana.cookie }, body: JPG });
  const view = async () => (await s.call('GET', `${API}/install/${siteId}`, undefined, { cookie: ana.cookie })).json;
  return { s, a, ana, siteId, addWorker, edit, upload, view };
}

test('a worker on a new site cannot be added as "has no email"', async (t) => {
  const { s, addWorker } = await setup(t);
  const r = await addWorker(W1, { email: '', noEmail: true });
  assert.deepEqual([r.status, r.json.error], [400, 'email']);
  assert.equal(s.lines().some((e) => e.type === 'worker.added'), false);
});

test('an email already used by another worker is refused: one email is one worker', async (t) => {
  const { s, addWorker } = await setup(t);
  assert.equal((await addWorker(W1, { email: 'compartido@equipo.test' })).status, 200);
  const r = await addWorker(W2, { email: 'Compartido@Equipo.test' });
  assert.deepEqual([r.status, r.json.error], [409, 'email_shared']);
  assert.equal(s.lines().filter((e) => e.type === 'worker.added').length, 1);
});

test('the same worker sent again with its own email is still fine (a retry)', async (t) => {
  const { addWorker } = await setup(t);
  assert.equal((await addWorker(W1)).status, 200);
  assert.equal((await addWorker(W1)).status, 200);
});

test('an edit cannot take an email another worker has, nor drop the email on a new site', async (t) => {
  const { addWorker, edit } = await setup(t);
  await addWorker(W1); await addWorker(W2);
  const shared = await edit(W2, { name: 'Persona 2', email: 'p1@equipo.test' });
  assert.deepEqual([shared.status, shared.json.error], [409, 'email_shared']);
  const none = await edit(W2, { name: 'Persona 2', email: '', noEmail: true });
  assert.deepEqual([none.status, none.json.error], [400, 'email']);
  assert.equal((await edit(W2, { name: 'Persona Dos', email: 'p2@equipo.test' })).status, 200);
});

test('a removed worker frees their email', async (t) => {
  const { s, a, addWorker } = await setup(t);
  await addWorker(W1);
  const gone = await s.call('POST', `${API}/worker/${W1}/remove`, {}, { cookie: a.cookie });
  assert.equal(gone.status, 200);
  assert.equal((await addWorker(W2, { email: 'p1@equipo.test' })).status, 200);
});

test('a consent signed from now on is on the D-15 worker agreement', async (t) => {
  const { s, addWorker, upload, view } = await setup(t);
  await addWorker(W1);
  assert.equal((await upload(W1)).status, 200);
  assert.equal(s.lines().find((e) => e.type === 'worker.consent').form, 'd15');
  assert.equal((await view()).workers[0].consent.form, 'd15');
});

test('the site list marks workers filed before the rule: no email, or an email two workers share', async (t) => {
  const { s, ana, siteId } = await setup(t);
  // Filed by an older build, before the rule: written to the log, then the server starts again.
  const file = path.join(s.dir, 'team', 'events.jsonl'), at = '2026-11-20T15:00:00.000Z';
  const add = (id, name, email, extra = {}) => appendFileSync(file, `${JSON.stringify({ type: 'worker.added', siteId, id, name, email, phone: true, by: ana.id, t: at, ...extra })}\n`);
  add(W1, 'Uno', '', { noEmail: true }); add(W2, 'Dos', 'agente001@equipo.test'); add(W3, 'Tres', 'agente001@equipo.test');
  const again = await start({ dir: s.dir }); t.after(() => again.srv.close());
  const got = await again.call('GET', `${API}/install/${siteId}`, undefined, { cookie: ana.cookie });
  const ws = Object.fromEntries(got.json.workers.map((w) => [w.id, w]));
  assert.equal(ws[W1].fixEmail, 'missing');
  assert.equal(ws[W2].fixEmail, 'shared');
  assert.equal(ws[W3].fixEmail, 'shared');
  // Fixing one frees the other: once W3 has their own email, nobody is marked.
  assert.equal((await again.call('POST', `${API}/worker/${W3}/edit`, { name: 'Tres', email: 'tres@equipo.test' }, { cookie: ana.cookie })).status, 200);
  const after = await again.call('GET', `${API}/install/${siteId}`, undefined, { cookie: ana.cookie });
  assert.equal(after.json.workers.find((w) => w.id === W2).fixEmail, undefined);
});
