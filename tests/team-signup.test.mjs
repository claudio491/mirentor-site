// The sign-up sheet of a new site (F-02a in the architecture sheet): one check shared by the phone and the server, kept
// on the site, editable after the site opened, and read out as rows of R-04 Sites by the sheet's own field names.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkSignup, signupOf, signupStart, sheetRow, SHEET_COLUMNS, JOBS } from '../team/signup-steps.js';
import { emptyState, applyEvent } from '../lib/team/state.mjs';
import { start, logBody } from './team-helper.mjs';

const SHEET = {
  legalName: 'Panificadora La Espiga S.A.', tradingName: 'Panadería La Espiga', city: 'Panama City', address: 'Calle 50, local 3, Bella Vista',
  industry: 'food', work: 'Amasan, hornean y empacan pan', owner: { name: 'Dueña Prueba', email: 'Duena@Ejemplo.com', phone: '+507 6000-0001' },
  pocSame: false, poc: { name: 'Encargado Prueba', email: 'encargado@ejemplo.com', phone: '6000-0002' },
  jobs: { cook: '6_10', cleaner: '1_5', welder: '0' }, workers: 9, hoursWeek: 20, weeks: 8, signedOn: '2026-11-13',
};

test('a whole sheet is kept trimmed, with the email in lower case and the empty jobs left out', () => {
  const got = checkSignup({ ...SHEET, legalName: '  Panificadora   La Espiga S.A. ' }, '2026-11-30');
  assert.equal(got.error, undefined);
  assert.equal(got.signup.legalName, 'Panificadora La Espiga S.A.');
  assert.equal(got.signup.owner.email, 'duena@ejemplo.com');
  assert.deepEqual(got.signup.jobs, { cook: '6_10', cleaner: '1_5' });
});

test('each field that does not hold says which one', () => {
  const bad = (patch, code) => assert.equal(checkSignup({ ...SHEET, ...patch }, '2026-11-30').error, code, JSON.stringify(patch));
  bad({ legalName: 'X' }, 'signup_legal');
  bad({ city: '' }, 'signup_city');
  bad({ address: 'abc' }, 'signup_address');
  bad({ industry: 'mining' }, 'signup_industry');
  bad({ work: '' }, 'signup_work');
  bad({ owner: { ...SHEET.owner, email: 'no-at-sign' } }, 'signup_owner_email');
  bad({ owner: { ...SHEET.owner, phone: '12' } }, 'signup_owner_phone');
  bad({ pocSame: 'yes' }, 'signup_poc_same');
  bad({ poc: { name: 'Encargado', email: 'encargado@ejemplo.com', phone: '' } }, 'signup_poc_phone');
  bad({ jobs: { cook: '0' } }, 'signup_jobs');
  bad({ jobs: { astronaut: '1_5' } }, 'signup_jobs');
  bad({ jobs: { cook: '7' } }, 'signup_jobs');
  bad({ workers: 0 }, 'signup_workers');
  bad({ hoursWeek: 81 }, 'signup_hours');
  bad({ weeks: 2.5 }, 'signup_weeks');
  bad({ signedOn: '2026-12-01' }, 'signup_signed');   // after today
  bad({ signedOn: '2026-02-30' }, 'signup_signed');
  bad({ signedOn: '2025-12-31' }, 'signup_signed');
});

test('the owner as the point of contact needs no second person', () => {
  const got = checkSignup({ ...SHEET, pocSame: true, poc: undefined }, '2026-11-30');
  assert.equal(got.signup.poc, null);
});

test('the form\'s flat values become the sheet, and a sheet kept fills the form again', () => {
  const flat = signupStart(checkSignup(SHEET, '2026-11-30').signup);
  assert.equal(flat.pocSame, 'no');
  assert.equal(flat.job_cook, '6_10'); assert.equal(flat.job_welder, '0');
  assert.deepEqual(signupOf(flat, '2026-11-30'), checkSignup(SHEET, '2026-11-30').signup);
  assert.throws(() => signupOf({ ...flat, workers: 'nueve' }, '2026-11-30'), { code: 'signup_workers' });
  // a new form starts from what the app knows of the business
  const fresh = signupStart(null, { name: 'Panadería La Espiga', city: 'Panama City', contact: 'Dueña Prueba', eligible: 9 });
  assert.deepEqual([fresh.tradingName, fresh.city, fresh.ownerName, fresh.workers, fresh.pocSame], ['Panadería La Espiga', 'Panama City', 'Dueña Prueba', '9', '']);
  assert.equal(JOBS.every((k) => fresh[`job_${k}`] === '0'), true);
});

test('the R-04 row speaks the architecture sheet\'s words', () => {
  const sheet = { ...checkSignup(SHEET, '2026-11-30').signup, at: '2026-11-30T15:00:00.000Z' };
  const row = sheetRow({ lead: { id: 'PA-0042', name: 'Panadería La Espiga' } }, sheet, 'ana@mirentor.com');
  assert.deepEqual(Object.keys(row), SHEET_COLUMNS);
  assert.equal(row.industry, 'Food production');
  assert.equal(row.job_mix, 'Cook / food prep: 6–10; Cleaner: 1–5');
  assert.deepEqual([row.poc_same_as_owner, row.poc_name, row.lead, row.submitter_email], ['No', 'Encargado Prueba', 'PA-0042', 'ana@mirentor.com']);
  const same = sheetRow({ lead: { id: 'PA-0042', name: 'x' } }, { ...sheet, pocSame: true, poc: null });
  assert.deepEqual([same.poc_same_as_owner, same.poc_name, same.poc_phone], ['Yes', 'Dueña Prueba', '+507 6000-0001']);
});

test('a sheet that no longer holds is dropped on replay; a good one is kept with its time', () => {
  const base = [{ type: 'rep.created', t: '2026-11-01T10:00:00Z', id: 'r1', handle: 'r1', name: 'Rep', role: 'rep', country: 'PA', tz: 'America/Panama' }];
  const site = (signup) => ({ type: 'site', t: '2026-11-20T15:00:00Z', id: 's_signup-0001', rep: 'r1', lead: { id: 'PA-1', name: 'X' }, signup, by: 'r1' });
  const ok = [...base, site(SHEET)].reduce(applyEvent, emptyState());
  assert.equal(ok.sites.get('s_signup-0001').signup.at, '2026-11-20T15:00:00Z');
  const broken = [...base, site({ ...SHEET, industry: 'mining' })].reduce(applyEvent, emptyState());
  assert.equal(broken.sites.get('s_signup-0001').signup, null);
  const fixed = [...base, site(null), { type: 'site.signup', t: '2026-11-21T15:00:00Z', siteId: 's_signup-0001', signup: SHEET, by: 'r1' }].reduce(applyEvent, emptyState());
  assert.equal(fixed.sites.get('s_signup-0001').signup.legalName, SHEET.legalName);
});

// ---- the server ----
const API = '/equipo/api';
async function signed(t) {
  const s = await start(); t.after(() => s.srv.close());
  const a = await s.admin(), ana = await s.addRep(a.cookie, 'ana');
  const r = await s.call('POST', `${API}/log`, logBody('contract-log-0001', { kind: 'contract', lead: { name: 'Panadería La Espiga', zone: 'Centro' } }), { cookie: ana.cookie });
  assert.equal(r.status, 200);
  const lead = s.lines().find((e) => e.type === 'log').lead.id;
  for (const what of ['contract_sent', 'contract_signed']) assert.equal((await s.call('POST', `${API}/confirm`, { logId: 'contract-log-0001', what }, { cookie: a.cookie })).status, 200);
  return { s, a, ana, lead };
}

test('opening the site with its sheet: the sheet is kept, and stands for the city, the eligible workers and the coordinator', async (t) => {
  const { s, ana, lead } = await signed(t);
  const r = await s.call('POST', `${API}/route/site`, { id: 's_signup-open-01', lead, request: 9, signup: SHEET }, { cookie: ana.cookie });
  assert.equal(r.status, 200);
  const ev = s.lines().find((e) => e.type === 'site');
  assert.deepEqual([ev.city, ev.eligible, ev.coordinator], ['Panama City', 9, { name: 'Encargado Prueba', phone: '6000-0002' }]);
  assert.equal(ev.signup.legalName, SHEET.legalName);
  const route = r.json.me.routes.find((x) => x.lead.id === lead);
  assert.equal(route.site.signup.workers, 9);
});

test('a bad sheet opens nothing', async (t) => {
  const { s, ana, lead } = await signed(t);
  const r = await s.call('POST', `${API}/route/site`, { id: 's_signup-open-02', lead, request: 9, signup: { ...SHEET, weeks: 0 } }, { cookie: ana.cookie });
  assert.deepEqual([r.status, r.json.error], [400, 'signup_weeks']);
  assert.equal(s.lines().filter((e) => e.type === 'site').length, 0);
});

test('a site opened without a sheet gets it later; the same sheet again writes nothing; a manager reads R-04 rows', async (t) => {
  const { s, a, ana, lead } = await signed(t);
  assert.equal((await s.call('POST', `${API}/route/signup`, { lead, signup: SHEET }, { cookie: ana.cookie })).status, 404);   // no site yet
  assert.equal((await s.call('POST', `${API}/route/site`, { id: 's_signup-open-03', lead, request: 5 }, { cookie: ana.cookie })).status, 200);
  assert.equal((await s.call('POST', `${API}/route/signup`, { lead, signup: SHEET }, { cookie: ana.cookie })).status, 200);
  assert.equal((await s.call('POST', `${API}/route/signup`, { lead, signup: SHEET }, { cookie: ana.cookie })).status, 200);
  assert.equal(s.lines().filter((e) => e.type === 'site.signup').length, 1);
  assert.equal((await s.call('GET', `${API}/signups.csv`, undefined, { cookie: ana.cookie })).status, 403);
  const out = await s.call('GET', `${API}/signups.csv`, undefined, { cookie: a.cookie });
  assert.equal(out.status, 200);
  const [head, row] = out.text.trim().split('\n');
  assert.equal(head, SHEET_COLUMNS.join(','));
  assert.match(row, /"Panificadora La Espiga S\.A\."/);
  assert.match(row, /"ana@/);
});

// ---- the signed agreement: photos or PDFs, several per site ----
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);
const PDF_BYTES = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n');
const put = (s, cookie, siteId, bytes) => s.call('PUT', `${API}/agreement/${siteId}`, bytes, { cookie, raw: true });

test('the rep adds the signed agreement as photos or a PDF; the same file twice is one; a manager reads it and finds it in R-04', async (t) => {
  const { s, a, ana, lead } = await signed(t);
  assert.equal((await s.call('POST', `${API}/route/site`, { id: 's_agreement-001', lead, request: 9, signup: SHEET }, { cookie: ana.cookie })).status, 200);
  const one = await put(s, ana.cookie, 's_agreement-001', JPG);
  assert.equal(one.status, 200);
  assert.deepEqual(one.json.files.map((f) => f.ext), ['jpg']);
  assert.equal((await put(s, ana.cookie, 's_agreement-001', JPG)).json.files.length, 1, 'the same photo again');
  const two = await put(s, ana.cookie, 's_agreement-001', PDF_BYTES);
  assert.deepEqual(two.json.files.map((f) => f.ext), ['jpg', 'pdf']);
  assert.deepEqual(two.json.me.routes.find((r) => r.lead.id === lead).site.agreement.map((f) => f.ext), ['jpg', 'pdf']);
  const pdf = two.json.files[1];
  const got = await s.call('GET', `${API}/agreement/s_agreement-001/${pdf.v}`, undefined, { cookie: a.cookie });
  assert.deepEqual([got.status, got.headers.get('content-type'), got.text], [200, 'application/pdf', PDF_BYTES.toString()]);
  const row = (await s.call('GET', `${API}/signups.csv`, undefined, { cookie: a.cookie })).text.trim().split('\n')[1];
  assert.match(row, new RegExp(`/agreement/s_agreement-001/${pdf.v}`));
  // taken off: no longer on the site, and no longer read
  const off = await s.call('DELETE', `${API}/agreement/s_agreement-001/${pdf.v}`, undefined, { cookie: ana.cookie });
  assert.deepEqual(off.json.files.map((f) => f.ext), ['jpg']);
  assert.equal((await s.call('GET', `${API}/agreement/s_agreement-001/${pdf.v}`, undefined, { cookie: a.cookie })).status, 404);
});

test('an agreement that is not a photo or a PDF, or on someone else\'s site, is refused and nothing is written', async (t) => {
  const { s, a, ana, lead } = await signed(t);
  const beto = await s.addRep(a.cookie, 'beto');
  assert.equal((await s.call('POST', `${API}/route/site`, { id: 's_agreement-002', lead, request: 9 }, { cookie: ana.cookie })).status, 200);
  const before = s.lines().length;
  const text = await put(s, ana.cookie, 's_agreement-002', Buffer.from('hola, no soy un contrato'));
  assert.deepEqual([text.status, text.json.error], [400, 'file_kind']);
  const other = await put(s, beto.cookie, 's_agreement-002', JPG);
  assert.deepEqual([other.status, other.json.error], [403, 'not_yours']);
  assert.equal((await s.call('GET', `${API}/agreement/s_agreement-002`, undefined, { cookie: beto.cookie })).status, 403);
  assert.equal(s.lines().length, before);
});
