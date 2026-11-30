// The daily backup in Google: the app answers the Apps Script (service key only) with readable tables, the whole event
// log and the files. Reps report once in the app; this is the copy, and nothing of it writes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start, logBody } from './team-helper.mjs';

const API = '/equipo/api';
const SHEET = {
  legalName: 'Panificadora La Espiga S.A.', tradingName: 'Panadería La Espiga', city: 'Panama City', address: 'Calle 50, local 3, Bella Vista',
  industry: 'food', work: 'Amasan, hornean y empacan pan', owner: { name: 'Dueña Prueba', email: 'duena@ejemplo.com', phone: '+507 6000-0001' },
  pocSame: true, jobs: { cook: '6_10' }, workers: 9, hoursWeek: 20, weeks: 8, signedOn: '2026-11-13',
};
const PDF_BYTES = Buffer.from('%PDF-1.7\n%%EOF\n');

async function withSite(t) {
  const s = await start(); t.after(() => s.srv.close());
  const a = await s.admin(), ana = await s.addRep(a.cookie, 'ana');
  assert.equal((await s.call('POST', `${API}/log`, logBody('contract-log-0001', { kind: 'contract', lead: { name: 'Panadería La Espiga', zone: 'Centro' } }), { cookie: ana.cookie })).status, 200);
  const lead = s.lines().find((e) => e.type === 'log').lead.id;
  for (const what of ['contract_sent', 'contract_signed']) await s.call('POST', `${API}/confirm`, { logId: 'contract-log-0001', what }, { cookie: a.cookie });
  assert.equal((await s.call('POST', `${API}/route/site`, { id: 's_backup-site-1', lead, request: 9, signup: SHEET }, { cookie: ana.cookie })).status, 200);
  assert.equal((await s.call('PUT', `${API}/agreement/s_backup-site-1`, PDF_BYTES, { cookie: ana.cookie, raw: true })).status, 200);
  return { s, a, ana };
}

test('only the service key reads the backup', async (t) => {
  const { s, a } = await withSite(t);
  for (const p of ['backup', 'backup.jsonl', 'backup/file?kind=agreement&id=x&v=0&ext=pdf']) {
    assert.equal((await s.call('GET', `${API}/${p}`)).status, 401, p);
    assert.equal((await s.call('GET', `${API}/${p}`, undefined, { cookie: a.cookie })).status, 401, `${p} with a session`);
  }
});

test('the tables carry the activity, the site with its sheet, and the files to copy; the log is whole', async (t) => {
  const { s } = await withSite(t);
  const got = await s.call('GET', `${API}/backup`, undefined, { bearer: 'push-token' });
  assert.equal(got.status, 200);
  const byName = Object.fromEntries(got.json.tables.map((x) => [x.name, x]));
  assert.deepEqual(Object.keys(byName), ['Actividad', 'Reportes de sitio', 'Sitios', 'Trabajadores']);
  assert.equal(byName.Actividad.rows.length, 1);
  assert.equal(byName.Actividad.rows[0][6], 'contract');
  const site = byName.Sitios.rows[0], col = (k) => site[byName.Sitios.head.indexOf(k)];
  assert.deepEqual([col('site_id'), col('legal_business_name'), col('industry'), col('agreement_files')], ['s_backup-site-1', 'Panificadora La Espiga S.A.', 'Food production', 1]);
  assert.equal(got.json.files.length, 1);
  const f = got.json.files[0];
  const file = await s.call('GET', `${API}/backup/file?kind=${f.kind}&id=${f.id}&v=${f.v}&ext=${f.ext}`, undefined, { bearer: 'push-token' });
  assert.deepEqual([file.status, file.text], [200, PDF_BYTES.toString()]);
  assert.equal((await s.call('GET', `${API}/backup/file?kind=agreement&id=../x&v=${f.v}&ext=pdf`, undefined, { bearer: 'push-token' })).status, 404);
  const log = await s.call('GET', `${API}/backup.jsonl`, undefined, { bearer: 'push-token' });
  assert.equal(log.status, 200);
  const lines = log.text.trim().split('\n');
  assert.equal(lines.length, s.lines().length);
  assert.equal(got.json.counts.events, lines.length);
  assert.ok(lines.some((l) => JSON.parse(l).type === 'site.agreement'));
});

test('practice reps and their sites stay out of the tables', async (t) => {
  const s = await start({ sample: true }); t.after(() => s.srv.close());
  const got = await s.call('GET', `${API}/backup`, undefined, { bearer: 'push-token' });
  assert.equal(got.status, 200);
  const sites = got.json.tables.find((x) => x.name === 'Sitios').rows;
  assert.ok(sites.every((r) => !String(r[0]).includes('practice')));
});
