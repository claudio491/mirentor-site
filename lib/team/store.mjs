// store.mjs: the team's source of truth on disk. Every change is one JSON line in team/events.jsonl, replayed on open.
// The lead list the reps pick from is a cache in team/leads.json, pushed by the nightly CRM routine.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { emptyState, applyEvent } from './state.mjs';

const CLOSED_STAGES = new Set(['Contract signed', 'Setup day set', 'Live']);
export const norm = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** A lead a rep may pick: in their city, not signed, not marked do-not-call. Accents and case are ignored. A business the
 *  practice rep added is offered to the practice rep only (`practice`). A rep with no city has nothing of the list to
 *  pick (the screen says so, and the manager sees zero businesses in their city). The practice world, a demonstration
 *  that never counts, works wherever its practice rep is: its manager's city, which may be none. A business a rep added
 *  (`by` is that rep's id) stays theirs to log, whatever their city says, even none. `stage`, when given, is the stage
 *  the app reads (biz.mjs): a business it holds as signed is closed too. */
export function pickable(lead, city, { practice = false, by = null, stage = null } = {}) {
  // `stage` is the business's stage as the app reads it (biz.mjs): a contract the app holds as signed is closed before
  // the bridge writes it to the CRM's cell
  if (lead.doNotCall || CLOSED_STAGES.has(lead.stage) || CLOSED_STAGES.has(stage) || (lead.practice && !practice)) return false;
  if (by && lead.by === by) return true;
  const where = norm(city);
  if (!where) return practice;
  return !(lead.city && norm(lead.city) !== where);
}

/** Matches by name. With `zones` (the rep's picked areas), leads in those areas come first; the order inside each group
 *  is unchanged. `skip(lead)` drops a business the list must not offer (one marked "do not call" in the app). `stage(lead)`
 *  is the stage the app reads (biz.mjs), which pickable judges too. `any` reads every real business whatever its city (a
 *  leader's search): practice ones stay out. */
export function searchLeads(leads, q, city, limit = 20, zones = null, { practice = false, by = null, skip = null, stage = null, any = false } = {}) {
  const needle = norm(q);
  if (!needle) return [];
  const mine = Array.isArray(zones) && zones.length ? new Set(zones.map(norm)) : null;
  const out = [];
  for (const lead of leads.values()) {
    if (any ? lead.practice : !pickable(lead, city, { practice, by })) continue;
    if (!norm(lead.company).includes(needle)) continue;
    // the stage the app reads is worked out only for a name that matches
    if (!any && stage && !pickable(lead, city, { practice, by, stage: stage(lead) })) continue;
    if (skip && skip(lead)) continue;
    out.push(lead);
    if (!mine && out.length >= limit) break;
  }
  if (!mine) return out;
  return [...out.filter((l) => mine.has(norm(l.zone))), ...out.filter((l) => !mine.has(norm(l.zone)))].slice(0, limit);
}

/** The words of a company's name that tell it apart: no accents, no case, punctuation as spaces, words of three letters
 *  or more, and none of the legal suffixes (S.R.L., Inc., Corp., Ltda., Cía., S.A.S., Sociedad Anónima...). */
export const NAME_SUFFIXES = ['srl', 'inc', 'corp', 'corporacion', 'ltda', 'limitada', 'cia', 'sas', 'sociedad', 'anonima'];
export function nameKey(name) {
  return norm(name).replace(/[^\p{L}\p{N}]+/gu, ' ').split(' ').filter((w) => w.length >= 3 && !NAME_SUFFIXES.includes(w));
}

/** "¿Es alguno de estos?": the businesses of the city (one with no city counts as any) of the same world (practice or
 *  real), signed and "do not call" ones included, whose name starts a word with every word typed (nameKey). The same
 *  words first, then by name; `limit` at most. Nothing when the typed name has no word that counts. */
export function similarLeads(leads, name, city, { practice = false, limit = 5 } = {}) {
  const typed = nameKey(name), where = norm(city);
  if (!typed.length) return [];
  const same = typed.join(' '), out = [];
  for (const lead of leads.values()) {
    if (!!lead.practice !== !!practice) continue;
    if (where && lead.city && norm(lead.city) !== where) continue;
    const words = nameKey(lead.company);
    if (typed.every((w) => words.some((x) => x.startsWith(w)))) out.push({ lead, equal: words.join(' ') === same });
  }
  return out.sort((a, b) => (b.equal - a.equal) || String(a.lead.company).localeCompare(String(b.lead.company), 'es')).slice(0, limit).map((x) => x.lead);
}

/** A business already on the list with this name and area in this city, whatever its stage. Typing it again as new finds it.
 *  A practice business is found only for the practice rep: for anyone else the same name is a new business. */
export function findLead(leads, name, zone, city, opts = {}) {
  return findLeads(leads, name, zone, city, opts)[0] || null;
}

/** Every business on the list with this name and area in this city, in list order. The CRM can hold two (a chain's
 *  branches typed with the same zone): the log route then has to choose one and say so. */
export function findLeads(leads, name, zone, city, { practice = false } = {}) {
  const n = norm(name), z = norm(zone), where = norm(city), out = [];
  if (!n) return out;
  for (const lead of leads.values()) {
    if (lead.practice && !practice) continue;
    if (norm(lead.company) !== n || norm(lead.zone) !== z) continue;
    if (where && lead.city && norm(lead.city) !== where) continue;
    out.push(lead);
  }
  return out;
}

export function openTeamStore(dir, { now = () => new Date().toISOString(), log = console.error } = {}) {
  const folder = path.join(dir, 'team');
  mkdirSync(folder, { recursive: true });
  const file = path.join(folder, 'events.jsonl'), leadsFile = path.join(folder, 'leads.json');
  const state = emptyState();
  let endsClean = true;
  if (existsSync(file)) {
    const text = readFileSync(file, 'utf8');
    endsClean = text === '' || text.endsWith('\n');
    for (const line of text.split('\n')) {
      if (!line) continue;
      let e;
      try { e = JSON.parse(line); } catch { log('team store: skipped a line that is not JSON'); continue; }
      // One line the reducer cannot apply must not keep the whole service from starting.
      try { applyEvent(state, e); } catch (err) { log(`team store: skipped an event the reducer could not apply (${e && e.type}): ${err.message}`); }
    }
  }
  let leads = new Map();
  if (existsSync(leadsFile)) { try { leads = new Map(JSON.parse(readFileSync(leadsFile, 'utf8')).map((l) => [l.id, l])); } catch { log('team store: leads.json unreadable, starting empty'); leads = new Map(); } }
  // The event log is the truth for businesses added in the app: if the cache lost them, they come back from it.
  for (const l of state.appLeads.values()) if (!leads.has(l.id)) leads.set(l.id, { ...l, stage: 'New', app: true });
  // ...and a practice business the log no longer holds (its practice rep was removed) leaves the cache.
  for (const l of [...leads.values()]) if (l.practice && !state.appLeads.has(l.id)) leads.delete(l.id);
  // A practice business is never written to the cache: a build that does not know practice would send it to the CRM.
  // It lives in the event log under its own event type, and comes back from there on every start.
  const saveLeads = () => { const tmp = `${leadsFile}.tmp`; writeFileSync(tmp, JSON.stringify([...leads.values()].filter((l) => !l.practice))); renameSync(tmp, leadsFile); };

  function append(e) {
    const ev = { t: e.t || now(), ...e };
    // A write cut short by a crash leaves a line without its newline: start on a fresh line so nothing is glued to it.
    appendFileSync(file, `${endsClean ? '' : '\n'}${JSON.stringify(ev)}\n`);
    endsClean = true;
    applyEvent(state, ev);
    return ev;
  }

  return {
    dir: folder, state, append,
    leads: () => leads,
    /** How many businesses came from the CRM (not added in the app). */
    crmCount: () => [...leads.values()].filter((l) => !l.app).length,
    /** Replace the CRM's leads. Businesses added in the app that the CRM does not know yet are kept. */
    setLeads(list) {
      const next = new Map(list.filter((l) => l && (typeof l.id === 'string' || typeof l.id === 'number') && typeof l.company === 'string' && String(l.id) && l.company.trim()).map((l) => [String(l.id), { ...l, id: String(l.id) }]));
      for (const l of leads.values()) if (l.app && !next.has(l.id)) next.set(l.id, l);
      leads = next; saveLeads();
      return leads.size;
    },
    /** A business a rep adds from the field. It is written to the event log first, so it never depends on the cache.
     *  One the practice rep adds is a practice business: never exported, never offered to a real rep, and written under
     *  its own event type (practice.lead.added), never as lead.added, so a build that does not know practice ignores it.
     *  `actor` is the manager who typed it while acting as the practice rep. */
    addLead({ company, zone = '', city = '', by = null, practice = false, actor = null }) {
      let id;
      do { id = `APP-${randomBytes(4).toString('hex').toUpperCase()}`; } while (leads.has(id) || state.appLeads.has(id));
      const ev = append({ type: practice ? 'practice.lead.added' : 'lead.added', lead: { id, company: String(company).trim().slice(0, 120), zone: String(zone).trim().slice(0, 80), city, by, ...(practice ? { practice: true } : {}) }, ...(actor ? { by: actor } : {}) });
      const lead = { ...ev.lead, stage: 'New', app: true, createdAt: ev.t };
      leads.set(id, lead); saveLeads();
      return lead;
    },
    /** The practice businesses of a rep that was just removed leave the list with it. */
    dropPracticeLeads(repId) {
      let gone = 0;
      for (const l of [...leads.values()]) if (l.practice && l.by === repId) { leads.delete(l.id); gone += 1; }
      if (gone) saveLeads();
      return gone;
    },
    /** The CRM gave a business added in the app its real id: logs and the list follow. */
    mapLead(temp, real) {
      const lead = leads.get(temp) || state.appLeads.get(temp);
      if (!lead) return false;
      append({ type: 'lead.map', temp, real });
      leads.delete(temp);
      if (!leads.has(real)) leads.set(real, { ...lead, id: real, app: false });   // the CRM's own record, when it is already here, stays as it is
      saveLeads();
      return true;
    },
  };
}
