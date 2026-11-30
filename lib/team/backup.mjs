// backup.mjs: what the daily backup in Google copies, read from the state (the nightly Apps Script in the Mirentor
// account calls it with the service key). Two parts: the whole event log as it is on disk (that is the restore: replayed,
// it is the app again), and the same facts as readable tables for a person who opens the sheet. Nothing here writes.
// Reps report once, in the app; this is the copy. Practice reps, practice sites and voided rows stay out of the tables.
import { sheetText } from './sheet.mjs';
import { localDay } from './rules.mjs';
import { reportRows } from './report.mjs';
import { siteRecord } from './install.mjs';
import { sheetRow, SHEET_COLUMNS } from '../../team/signup-steps.js';

const TZ = 'America/Panama';
const cell = (v) => (v === null || v === undefined ? '' : typeof v === 'number' ? v : sheetText(String(v)));

/** The readable tables: activity (every log), daily site reports, sites (with their sign-up sheet in R-04 words),
 *  workers (who signed and which phone they hold), and the list of files to copy (consents, signed agreements). */
export function backupTables(state, { now, api = '' }) {
  const real = (repId) => { const r = state.reps.get(repId); return !!r && !r.practice; };
  const name = (repId) => state.reps.get(repId)?.name || '';
  const day = (t, repId) => (t ? localDay(t, state.reps.get(repId)?.tz || TZ) : '');

  const activityHead = ['log_id', 'created_at', 'day', 'rep', 'lead_id', 'business', 'kind', 'tag', 'contact', 'note', 'meeting_when', 'meeting_time', 'meeting_held', 'contract_sent', 'contract_signed', 'did_not_happen', 'voided'];
  const activity = [...state.logs.values()].filter((l) => real(l.rep)).sort((a, b) => (a.t < b.t ? -1 : 1)).map((l) => {
    const c = state.confirms.get(l.id) || {};
    return [l.id, l.t, l.day || day(l.t, l.rep), name(l.rep), l.lead?.id || '', l.lead?.name || '', l.kind, l.tag || '', l.contact || '', l.note || '', l.when || '', l.time || '',
      day(c.meeting_held, l.rep), day(c.contract_sent, l.rep), day(c.contract_signed, l.rep), state.missed?.has(l.id) ? 'yes' : '', state.voids.has(l.id) ? 'yes' : ''].map(cell);
  });

  const reports = reportRows(state, '', now);

  const sites = [...state.sites.values()].filter((s) => !s.practice && real(s.rep));
  const siteHead = ['site_id', 'rep', 'opened', 'eligible', 'phones_requested', 'phones_arrived', 'installed', 'legacy', 'voided', 'agreement_files', ...SHEET_COLUMNS];
  const siteRows = sites.map((s) => {
    const files = (s.agreement || []).map((f) => `${api}/agreement/${s.id}/${f.v}`);
    const sheet = s.signup ? sheetRow(s, s.signup, state.reps.get(s.signup.by)?.email || '', files) : {};
    return [s.id, name(s.rep), day(s.t, s.rep), s.eligible ?? '', s.requested ?? '', s.phones ?? '', day(s.steps?.installed, s.rep), s.legacy ? 'yes' : '', s.void ? 'yes' : '', files.length,
      ...SHEET_COLUMNS.map((k) => (k === 'trading_name' && !s.signup ? s.lead.name : k === 'lead' && !s.signup ? s.lead.id || '' : sheet[k] ?? ''))].map(cell);
  });

  const workerHead = ['site_id', 'business', 'worker_id', 'worker', 'email', 'consent_signed_on', 'consent_form', 'imei', 'phone_given_on', 'phone_returned_on', 'removed_on'];
  const workers = sites.flatMap((s) => siteRecord(state, s.id).map((r) => [s.id, s.lead.name, r.workerId, r.worker, r.email, r.signedOn, r.form, r.imei, r.givenOn, r.returnedOn, r.removedOn].map(cell)));

  // the files to copy: each named by what it is, so a copy already in Drive is never fetched again
  const files = [];
  for (const s of sites) {
    for (const f of s.agreement || []) files.push({ kind: 'agreement', id: s.id, v: f.v, ext: f.ext, name: `agreement-${s.id}-${f.v}.${f.ext}` });
  }
  for (const w of state.workers.values()) {
    const s = state.sites.get(w.site);
    if (!w.consent || !s || s.practice || !real(s.rep)) continue;
    files.push({ kind: 'consent', id: w.id, v: w.consent.v || '', ext: w.consent.ext, name: `consent-${w.id}-${w.consent.v || 'v0'}.${w.consent.ext}` });
  }

  return {
    at: now,
    counts: { logs: activity.length, reports: reports.rows.length, sites: siteRows.length, workers: workers.length, files: files.length },
    tables: [
      { name: 'Actividad', head: activityHead, rows: activity },
      { name: 'Reportes de sitio', head: reports.headers, rows: reports.rows },   // already written for a sheet (report.mjs)
      { name: 'Sitios', head: siteHead, rows: siteRows },
      { name: 'Trabajadores', head: workerHead, rows: workers },
    ],
    files,
  };
}
