// What the CRM row's note says before the rep's words: a name that matched two CRM rows, and a contact the phone says
// happened on an earlier day than the one the log counts for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MON_10, start, logBody } from './team-helper.mjs';

const B = { bearer: 'push-token' };
const H = 3600 * 1000;

test('a typed name and area that match two CRM rows: the one the rep already logged, else the first and a flag', async (t) => {
  const s = await start(); t.after(() => s.srv.close());
  const a = await s.admin(); const m = await s.addRep(a.cookie, 'mario'); const j = await s.addRep(a.cookie, 'jose');
  const put = await s.call('PUT', '/equipo/api/leads', [
    { id: 'PA-0010', company: 'Super Uno', city: 'Panama City', zone: 'Centro', stage: 'New' },
    { id: 'PA-0011', company: 'Super Uno', city: 'Panama City', zone: 'Centro', stage: 'New' },
    { id: 'PA-0012', company: 'Super Dos', city: 'Panama City', zone: 'Centro', stage: 'New' }], B);
  assert.equal(put.status, 200, put.text);
  // Mario never logged either: the first one, with the other named
  const r1 = await s.call('POST', '/equipo/api/log', logBody('ab120001', { lead: { name: 'super uno', zone: 'centro' }, note: 'hablé con el gerente' }), { cookie: m.cookie });
  assert.equal(r1.status, 200, r1.text);
  // Jose logged PA-0011 by its id before: typing the name finds his, and nothing to check
  await s.call('POST', '/equipo/api/log', logBody('ab120002', { lead: { id: 'PA-0011' }, kind: 'call' }), { cookie: j.cookie });
  await s.call('POST', '/equipo/api/log', logBody('ab120003', { lead: { name: 'Super Uno', zone: 'Centro' }, kind: 'noanswer', channel: 'call' }), { cookie: j.cookie });
  // a name only one row has: as before
  await s.call('POST', '/equipo/api/log', logBody('ab120004', { lead: { name: 'Super Dos', zone: 'Centro' }, kind: 'noanswer', channel: 'call', note: 'x' }), { cookie: m.cookie });
  const ex = (await s.call('GET', '/equipo/api/export?since=', undefined, B)).json;
  const by = Object.fromEntries(ex.logs.map((l) => [l.id, [l.lead.id, l.note]]));
  assert.deepEqual(by.ab120001, ['PA-0010', '[Check: also PA-0011] hablé con el gerente']);
  assert.deepEqual(by.ab120003, ['PA-0011', '']);
  assert.deepEqual(by.ab120004, ['PA-0012', 'x']);
});

test('a log that waited offline keeps the day it arrived, and the CRM note says the day the phone made it', async (t) => {
  const s = await start(); t.after(() => s.srv.close());
  const a = await s.admin(); const m = await s.addRep(a.cookie, 'mario');
  const sentAt = new Date(MON_10).toISOString();
  // Sunday 04:00 in Panama, sent Monday 10:00
  await s.call('POST', '/equipo/api/log', logBody('ab130001', { clientAt: new Date(MON_10 - 30 * H).toISOString(), sentAt, note: 'folleto' }), { cookie: m.cookie });
  // twenty days before: a phone clock that far off says nothing worth a flag
  await s.call('POST', '/equipo/api/log', logBody('ab130002', { lead: { name: 'Otra Ferretería', zone: 'Centro' }, clientAt: new Date(MON_10 - 20 * 24 * H).toISOString(), sentAt }), { cookie: m.cookie });
  // same day
  await s.call('POST', '/equipo/api/log', logBody('ab130003', { lead: { name: 'Tercera', zone: 'Centro' }, clientAt: new Date(MON_10 - H).toISOString(), sentAt }), { cookie: m.cookie });
  const ex = (await s.call('GET', '/equipo/api/export?since=', undefined, B)).json;
  const by = Object.fromEntries(ex.logs.map((l) => [l.id, [l.day, l.note]]));
  assert.deepEqual(by.ab130001, ['2026-11-16', '[Made 2026-11-15] folleto']);
  assert.deepEqual(by.ab130002, ['2026-11-16', '']);
  assert.deepEqual(by.ab130003, ['2026-11-16', '']);
});
