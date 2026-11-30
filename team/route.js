// route.js: the site's route, as the rep sees it. Three places: the route of one business, six stops from interested to
// installed, the one to do open with what it asks for; "Mis sitios en camino", every business from the meeting on with
// the stop it is at; and a Hoy card for the business furthest along that has something to do now. The look is the
// ladder's: the contract on porcelain, the site on graphite, round ticks and a meter that fills.
// The server computes every route (lib/team/route.mjs) and judges every write; route-steps.js decides what each stop
// offers. Through view-as on a real rep nothing that writes shows, and no write leaves this module. Acting as the
// practice rep, the stops that wait on a manager offer the manager's part, labeled practice.
import { $, $$, h, s, put, t, num, stamp, countTo, recount, flipList, toast, toastErr, src, once, ringAt, lock, reduce, isQuiet, quiet, formSheet, newId, dayMonth } from './ui.js';
import { reveal, stagger } from './fx.js';
import { stopLine, stopControls, routeCard, openSiteBody, routeCount, phonesLine, requestBody, advanceLine } from './route-steps.js';
import { actingMode, readOnlyIn } from './practice-steps.js';
import { docsAt } from './docs-steps.js';
import { paintArt } from './art-lead.js';
import { leadArt } from './craft-steps.js';
import { INDUSTRIES, JOBS, RANGES, signupOf, signupStart } from './signup-steps.js';
import { shrink } from './shrink.js';

const DEAL = [0, 1, 2], SITE = [3, 4, 5];   // the contract's stops, then the site's

/** The ladder's round tick: a disc that locks in and a check that draws itself. `now` rings it: the stop to do. */
const tickNode = () => h('span', { class: 'inst-tick', 'aria-hidden': 'true' }, h('i'),
  s('svg', { viewBox: '0 0 24 24', focusable: 'false' }, s('path', { class: 'ck', d: 'M7.2 12.6l3.2 3.2 6.6-7', pathLength: 1 })));
function setTick(node, on, now = false) {
  const was = node.classList.contains('on');
  node.classList.toggle('on', on); node.classList.toggle('now', !on && now);
  if (on && !was && node.dataset.seen && !isQuiet()) { lock(node); ringAt(node); }
  node.dataset.seen = '1';
}

export function createRoute({ api, S, errText, adopt, renderAll, setTab, openLog, openInstall, hooks = () => {} }) {
  let leadId = null, fetched = null, back = 'today', waysBack = 'today';
  const mode = () => actingMode(S.as, S.me);
  const readOnly = () => readOnlyIn(mode());
  const write = (method, path, body) => (readOnly() ? Promise.reject(Object.assign(new Error('read_only'), { code: 'read_only' })) : api(method, path, body));
  const routes = () => (S.me && Array.isArray(S.me.routes) ? S.me.routes : []);
  const tz = () => S.me.me.tz;
  /** The route on screen: the one in the person's view when the business is on the way, or the one read for it. */
  const current = () => routes().find((r) => r.lead.id === leadId) || (fetched && fetched.lead.id === leadId ? fetched : null);
  const stopName = (r) => t(`route.stop.${r.stops[Math.min(r.at, 5)].key}`);
  /** What the route says now, in one line: whose move it is and on which stop. */
  /** whose move a stop is, as the word in its keys: the rep's, a manager's, or a wait that expired (the rep's again) */
  const whose = (st) => (st.status === 'wait' ? (st.expired ? 'expired' : 'wait') : 'now');
  const summary = (r) => (r.complete ? t('route.support.done') : t(`route.support.${whose(r.stops[r.at])}`, { stop: stopName(r) }));

  // ---- one business ----
  async function open(id, from = null) {
    if (!id) return;
    leadId = id; back = from || 'today';
    if (!routes().some((r) => r.lead.id === id)) {
      try { fetched = (await api('GET', `route?lead=${encodeURIComponent(id)}`)).route; } catch (e) { toastErr(errText(e)); return; }
    }
    for (const sel of ['#rtDeal', '#rtSite', '#rtMeter']) $(sel).replaceChildren();
    $('#rtGiant').replaceChildren();
    quiet(paint);
    setTab('route', { onArrive: arrive });
  }
  /** The screen has just arrived: the headline rises, the meter fills again, the two zones and their stops come in. */
  function arrive() {
    if (reduce || S.tab !== 'route') return;
    reveal($('#rtGiant'));
    const n = $('#rtGiant .num'); if (n) recount(n);
    stagger([$('#rtDealZone'), $('#rtSiteZone')], { delay: 160, step: 120, y: 14 });
    stagger([...$$('#rtDeal li'), ...$$('#rtSite li')], { delay: 300, step: 45, y: 6 });
    const lit = $$('#rtMeter i.on');
    lit.forEach((c, i) => { c.style.setProperty('--k', String(i + 3)); c.classList.toggle('on', false); });
    void $('#rtMeter').offsetWidth;
    lit.forEach((c) => c.classList.toggle('on', true));
  }

  /** Draw the route of the business last opened, so coming back from its install finds it current, and the list when it
   *  is open. Quiet unless `animate`: then a stop that finished locks in. */
  function render(animate = false) {
    const run = () => { if (leadId) paint(); if (S.tab === 'ways') paintWays(); };
    if (animate) run(); else quiet(run);
  }

  function paint() {
    const r = current();
    if (!r) return;
    const c = routeCount(r), practice = mode() === 'practice' && r.practice;
    $('#rtName').textContent = r.lead.name;
    $('#rtPractice').hidden = !r.practice;
    $('#rtRO').hidden = !readOnly();
    $('#rtPracNote').hidden = !practice;
    $('#rtLead').textContent = t('route.lead');

    // The headline: stops done of six. The number counts; it opens into where each stop is read from.
    const g = $('#rtGiant');
    const [pre, post = ''] = t('route.giant', { a: '\u0001', b: num(c.of) }).split('\u0001');
    const n = $('.num', g) || h('span', { class: 'num' });
    const srcBtn = g.firstChild && g.firstChild.classList && g.firstChild.classList.contains('src') ? g.firstChild
      : src(h('button', { class: 'src', type: 'button' }), () => t('c.source'), () => { const k = current() ? routeCount(current()) : c; return t('route.src', { a: k.done, b: k.of }); });
    put(srcBtn, pre, n, post.replace(/\.$/, ''));
    put(g, srcBtn, h('em', { text: '.' }));
    countTo(n, c.done);
    g.classList.toggle('full', r.complete);
    $('#rtSupport').textContent = summary(r);

    const meter = $('#rtMeter');
    if (meter.childElementCount !== c.of) meter.replaceChildren(...r.stops.map(() => h('i')));
    const before = $$('i.on', meter).length;
    [...meter.children].forEach((cell, i) => { cell.style.setProperty('--k', String(Math.max(0, i - before))); cell.classList.toggle('on', r.stops[i].status === 'done'); cell.classList.toggle('now', i === r.at); });
    meter.setAttribute('aria-label', t('route.meter', { n: c.done, b: c.of }));
    $('#rtMeterT').textContent = t('route.meter', { n: c.done, b: c.of });

    paintRows($('#rtDeal'), r, DEAL);
    paintRows($('#rtSite'), r, SITE);
    $('#rtDealCount').textContent = t('install.zone.count', { a: DEAL.filter((i) => r.stops[i].status === 'done').length, b: DEAL.length });
    $('#rtSiteCount').textContent = t('install.zone.count', { a: SITE.filter((i) => r.stops[i].status === 'done').length, b: SITE.length });
    paintArt($('#rtArt'), leadArt('route', { at: r.at, complete: r.complete }));
  }

  function paintRows(list, r, idx) {
    flipList(list, idx.map((i) => ({ i, stop: r.stops[i] })), (x) => x.stop.key,
      () => h('li', { class: 'inst-row lad-row rt-row' }, tickNode(), h('span', { class: 'inst-n' }, h('b'), h('small')), h('span', { class: 'inst-tag' }), h('div', { class: 'lad-more' }), h('div', { class: 'doc-hooks lad-docs', hidden: true })),
      (li, { i, stop }) => {
        const now = i === r.at, was = li.classList.contains('lad-now'), ctl = stopControls(r, i, mode()), line = stopLine(r, i, { agreement: docsAt(S.docs || [], 'contract').length > 0 });
        setTick($('.inst-tick', li), stop.status === 'done', now);
        li.classList.toggle('lad-now', now); li.classList.toggle('done', stop.status === 'done');
        $('b', li).textContent = t(`route.stop.${stop.key}`);
        $('small', li).textContent = t(line.key, { when: line.at ? stamp(line.at, tz()) : '' });
        // whose move it is, on the stop to do
        const tag = $('.inst-tag', li);
        tag.hidden = !now || stop.status === 'later';
        tag.textContent = now ? t(`route.tag.${whose(stop)}`) : '';
        tag.classList.toggle('ok', now && stop.status === 'now'); tag.classList.toggle('miss', now && stop.status === 'wait');
        const more = $('.lad-more', li), nodes = controls(r, i, ctl);
        more.hidden = !nodes.length;
        put(more, ...nodes);
        if (now && nodes.length && !was && li.dataset.painted && !isQuiet()) { stagger([more], { y: 10, delay: 220 }); ringAt($('.inst-tick', li)); }
        // the agreement at hand while the contract is sent and signed
        const docsBox = $('.lad-docs', li);
        if (ctl.docs) hooks(docsBox, 'contract'); else docsBox.hidden = true;
        li.dataset.painted = '1';
      });
  }

  /** What a stop offers: its own button, the practice control in the manager's place, or the way into the install. */
  function controls(r, i, ctl) {
    const out = [];
    // the phones stop: how many were requested and how many came, then "Cambiar pedido"
    const ph = i === 4 ? phonesLine(r.site) : null;
    if (ph) out.push(h('p', { class: 'rt-phones num', text: t(ph.key, ph) }));
    // the site stop: the advance a manager marked, requested or paid, in one line; nothing with no mark
    const adv = i === 3 ? advanceLine(r.site) : null;
    if (adv) out.push(h('p', { class: 'rt-phones rt-adv', text: t(adv.key, { date: dayMonth(adv.date) }) }));
    if (ctl.request) out.push(h('button', { class: 'btn wide', type: 'button', text: t('route.btn.request'), onclick: () => requestForm(r) }));
    if (ctl.log) out.push(h('button', { class: 'btn primary wide', type: 'button', text: t(`route.btn.${ctl.log}`), onclick: () => openLog({ lead: r.lead, kind: ctl.log, from: 'route' }) }));
    if (ctl.openSite) out.push(h('button', { class: 'btn primary wide', type: 'button', text: t('route.btn.site'), onclick: () => siteForm(r) }));
    // the site's sign-up sheet: a line that says whether it is complete, and the way to fill it in or correct it
    if (ctl.signup) {
      out.push(h('p', { class: `rt-phones rt-signup${ctl.signup === 'fill' ? ' miss' : ''}`, text: t(ctl.signup === 'fill' ? 'signup.line.missing' : 'signup.line.done') }));
      out.push(h('button', { class: ctl.signup === 'fill' ? 'btn primary wide' : 'btn wide', type: 'button', text: t(`signup.btn.${ctl.signup}`), onclick: () => signupForm(r) }));
      out.push(...agreementNodes(r));
    }
    if (ctl.practice) out.push(h('button', { class: 'btn primary wide rt-prac', type: 'button', text: t(`route.btn.${ctl.practice}`), onclick: (e) => practiceMove(e.currentTarget, r, ctl.practice) }));
    if (ctl.install) out.push(h('button', { class: ctl.install === 'open' && r.stops[i].status === 'now' ? 'btn primary wide' : 'btn wide', type: 'button', text: t(ctl.install === 'open' ? 'route.btn.install' : 'route.btn.install.view'), onclick: () => openInstall(r.site.id, 'route') }));
    if (out.length > (ph ? 1 : 0) + (adv ? 1 : 0)) out.push(h('p', { class: 'formerr', role: 'alert', hidden: true }));
    return out;
  }

  /** A write answered with the whole view: everything follows, and the route draws the difference with motion. */
  const took = (res, okKey) => { adopt(res.me); renderAll(false); render(true); if (okKey) toast(t(okKey)); };

  /** The manager's part, done from the route while acting as the practice rep. */
  function practiceMove(btn, r, what) {
    if (what === 'phones') {
      formSheet({ title: t('route.btn.phones'), intro: t('site.phones.intro', { name: r.lead.name }), submit: t('site.phones.submit'),
        fields: [{ name: 'count', type: 'number', label: t('site.phones.count'), value: r.site && r.site.eligible ? String(Math.min(500, r.site.eligible)) : '' }],
        onSubmit: async (v) => {
          const count = Number(v.count);
          if (!/^\d+$/.test(v.count) || count < 1 || count > 500) throw Object.assign(new Error('fields'), { code: 'fields' });
          took(await write('POST', 'route/phones', { lead: r.lead.id, count }), 'route.prac.saved');
        } });
      return;
    }
    once(btn, async () => {
      const err = btn.parentNode && $('.formerr', btn.parentNode);
      if (err) err.hidden = true;
      try {
        const res = what === 'installed' ? await write('POST', 'route/installed', { lead: r.lead.id }) : await write('POST', 'route/confirm', { lead: r.lead.id, what });
        took(res, 'route.prac.saved');   // practice: nothing of it counts, so no toast says points do
      } catch (e) { if (err) { err.textContent = errText(e); err.hidden = false; } else toastErr(errText(e)); }
    });
  }

  /** The rep's day, yyyy-mm-dd: the latest day a signature can carry. */
  const todayOf = () => new Intl.DateTimeFormat('en-CA', { timeZone: tz() || 'America/Panama', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

  /** What the app already knows of the business, for the sheet to start from: read from its card, and nothing when the
   *  card cannot be read (the form then starts from the business's name and the rep's city). */
  async function knownOf(r) {
    const known = { name: r.lead.name, city: (r.site && r.site.city) || S.me.me.city || '', eligible: r.site && r.site.eligible,
      signedOn: r.contract && r.contract.signed ? todayIn(r.contract.signed) : '' };
    try {
      const res = await api('GET', `biz/${encodeURIComponent(r.lead.id)}`);
      const b = res && res.biz, l = (b && b.lead) || {};
      if (b) Object.assign(known, { city: known.city || b.city || '', address: l.address || '', contact: b.contact || '', phone: b.phone || '', email: l.email || '' });
    } catch { /* the card is a help, not a need */ }
    return known;
  }
  const todayIn = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: tz() || 'America/Panama', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));

  /** A row of tap choices that answers one field: a hidden input holds the value, so the sheet reads it like any field. */
  function choiceRow(name, label, options, value) {
    const input = h('input', { type: 'hidden', value: value || '' });
    const buttons = options.map((o) => h('button', { class: 'pick', type: 'button', 'aria-pressed': String(o.value === value), text: o.label,
      onclick: (e) => { input.value = o.value; for (const b of buttons) b.setAttribute('aria-pressed', String(b === e.currentTarget)); input.dispatchEvent(new Event('change')); } }));
    return h('div', { class: 'field', 'data-name': name, 'data-type': 'choice', role: 'group', 'aria-label': label }, h('span', { class: 'label', text: label }), input, h('div', { class: 'chipset' }, buttons));
  }

  /** The sign-up sheet (F-02a): the business, its owner and point of contact, the jobs and the time it can record, and the
   *  day the agreement was signed. `open` adds how many phones it needs and opens the site with it; without it, the sheet
   *  of a site already open is filled in or corrected. The id is made when the form opens: sending it twice opens one site. */
  async function sheetForm(r, { open }) {
    const v0 = signupStart(r.site && r.site.signup, await knownOf(r));
    const siteId = `s_${newId()}`;
    const f = (name, label, extra = {}) => ({ name, label, value: v0[name] || '', max: 120, ...extra });
    const fields = [
      f('legalName', t('signup.legal')), f('tradingName', t('signup.trading')), f('city', t('site.form.city'), { max: 60 }),
      f('address', t('signup.address'), { max: 200 }),
      { name: 'industry', type: 'select', label: t('signup.industry'), value: v0.industry, options: [{ value: '', label: t('signup.pick') }, ...INDUSTRIES.map((k) => ({ value: k, label: t(`signup.ind.${k}`) }))] },
      f('work', t('signup.work'), { max: 160, hint: t('signup.work.hint') }),
      f('ownerName', t('signup.owner.name'), { max: 80 }), f('ownerEmail', t('signup.owner.email'), { type: 'email', lower: true }), f('ownerPhone', t('signup.owner.phone'), { type: 'tel', max: 30 }),
      f('pocName', t('signup.poc.name'), { max: 80 }), f('pocEmail', t('signup.poc.email'), { type: 'email', lower: true }), f('pocPhone', t('signup.poc.phone'), { type: 'tel', max: 30 }),
      f('workers', t('signup.workers'), { type: 'number' }), f('hoursWeek', t('signup.hours'), { type: 'number', hint: t('signup.hours.hint') }), f('weeks', t('signup.weeks'), { type: 'number' }),
      ...(open ? [{ name: 'request', type: 'number', label: t('site.form.request'), hint: t('site.form.request.hint'), value: v0.workers ? String(Math.min(500, Number(v0.workers))) : '' }] : []),
      f('signedOn', t('signup.signed'), { type: 'date' }),
    ];
    const dlg = formSheet({ title: t(open ? 'route.site.title' : 'signup.title'), intro: t(open ? 'signup.p.open' : 'signup.p', { name: r.lead.name }), submit: t(open ? 'route.btn.site' : 'signup.submit'), fields,
      onSubmit: async (v) => {
        const signup = signupOf(v, todayOf());
        if (open) took(await write('POST', 'route/site', { ...openSiteBody({ request: v.request }, siteId, r.lead.id), signup }), 'route.site.done');
        else took(await write('POST', 'route/signup', { lead: r.lead.id, signup }), 'signup.done');
      } });
    const box = $('#fsFields', dlg), at = (name) => $(`[data-name="${name}"]`, box);
    // the sections, and the two rows of tap choices: is the owner the point of contact, and the job mix
    const head = (key) => h('p', { class: 'rt-sheet-h', text: t(key) });
    at('legalName').before(head('signup.h.business'));
    at('ownerName').before(head('signup.h.people'));
    const same = choiceRow('pocSame', t('signup.poc.same'), [{ value: 'yes', label: t('signup.yes') }, { value: 'no', label: t('signup.no') }], v0.pocSame);
    at('pocName').before(same);
    const grid = h('div', { class: 'rt-jobs' }, head('signup.h.jobs'), h('p', { class: 'hint', text: t('signup.jobs.hint') }),
      ...JOBS.map((k) => choiceRow(`job_${k}`, t(`signup.job.${k}`), RANGES.map((x) => ({ value: x, label: t(`signup.range.${x}`) })), v0[`job_${k}`])));
    at('workers').before(grid);
    at('signedOn').before(head('signup.h.signed'));
    // the point of contact's three questions only when the owner is not the point of contact
    const pocs = ['pocName', 'pocEmail', 'pocPhone'].map(at);
    const showPoc = () => { const hide = $('input', same).value !== 'no'; for (const n of pocs) n.hidden = hide; };
    $('input', same).addEventListener('change', showPoc); showPoc();
    // "Teléfonos que necesita" follows the workers who will record (at most 500), until the rep types it
    const workers = $('input', at('workers')), request = open && $('input', at('request'));
    if (workers && request) {
      let typed = false;
      request.addEventListener('input', () => { typed = true; });
      workers.addEventListener('input', () => { const n = Number(workers.value); if (!typed && /^\d+$/.test(workers.value.trim()) && n > 0) request.value = String(Math.min(500, n)); });
    }
    const signed = $('input', at('signedOn'));
    if (signed) signed.max = todayOf();
  }
  /** The signed Site Agreement and Rate Schedule: how many files the site has, each to look at or take off, and the
   *  way to add more (photos of the pages, or a PDF). Photos are shrunk on the phone; a PDF goes as it is. */
  function agreementNodes(r) {
    const files = (r.site && r.site.agreement) || [], siteId = r.site.id;
    const list = h('ul', { class: 'rt-files' }, files.map((f, i) => h('li', {},
      h('a', { href: `api/agreement/${encodeURIComponent(siteId)}/${f.v}`, target: '_blank', rel: 'noopener', text: t('agreement.file', { n: i + 1, kind: f.ext === 'pdf' ? 'PDF' : t('agreement.photo') }) }),
      readOnly() ? null : h('button', { class: 'mini-btn', type: 'button', text: t('agreement.remove'), onclick: (e) => once(e.currentTarget, async () => { try { took(await write('DELETE', `agreement/${encodeURIComponent(siteId)}/${f.v}`), 'agreement.removed'); } catch (err) { toastErr(errText(err)); } }) }))));
    const input = h('input', { type: 'file', accept: 'image/*,application/pdf', multiple: true, hidden: true, onchange: () => { const picked = [...input.files]; input.value = ''; if (picked.length) sendAgreement(siteId, picked, btn); } });
    const btn = h('button', { class: files.length ? 'btn wide' : 'btn primary wide', type: 'button', text: t(files.length ? 'agreement.add.more' : 'agreement.add'), onclick: () => input.click() });
    return [h('p', { class: `rt-phones rt-signup${files.length ? '' : ' miss'}`, text: t(files.length > 1 ? 'agreement.line' : files.length ? 'agreement.line.one' : 'agreement.line.missing', { n: files.length }) }),
      ...(files.length ? [list] : []), ...(readOnly() ? [] : [input, btn])];
  }
  /** The files picked, one after another: a photo shrunk to JPEG, a PDF as it is (refused on the phone when it is over
   *  the server's limit). The first that fails stops the rest and says why; the ones before it are kept. */
  async function sendAgreement(siteId, picked, btn) {
    if (btn.disabled) return;
    btn.disabled = true; btn.setAttribute('aria-busy', 'true');
    const said = btn.textContent;
    let res = null;
    try {
      for (const [i, file] of picked.entries()) {
        btn.textContent = t('agreement.sending', { n: i + 1, of: picked.length });
        const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
        if (pdf && file.size > 5 * 1024 * 1024) throw Object.assign(new Error('too_big_pdf'), { code: 'too_big_pdf' });
        const blob = pdf ? file : await shrink(file, { maxSide: 2200, maxBytes: 1500 * 1024 });
        res = await write('PUT', `agreement/${encodeURIComponent(siteId)}`, blob);
      }
      took(res, 'agreement.done');
    } catch (e) {
      if (res) took(res, null);
      toastErr(errText(e));
    } finally { btn.disabled = false; btn.removeAttribute('aria-busy'); btn.textContent = said; }
  }
  const siteForm = (r) => sheetForm(r, { open: true });
  const signupForm = (r) => sheetForm(r, { open: false });
  /** "Cambiar pedido": how many phones the site needs, from 1 to 500. */
  function requestForm(r) {
    formSheet({ title: t('site.act.request'), intro: r.lead.name, submit: t('site.phones.submit'),
      fields: [{ name: 'count', type: 'number', label: t('site.form.request'), hint: t('site.form.request.hint'), value: r.site && r.site.requested ? String(r.site.requested) : '' }],
      onSubmit: async (v) => { took(await write('POST', 'route/request', { lead: r.lead.id, ...requestBody(v) }), 'site.request.done'); } });
  }

  // ---- my sites on the way ----
  function openWays(from = null) {
    waysBack = from || 'today';
    $('#wyList').replaceChildren();
    quiet(paintWays);
    setTab('ways', { onArrive: () => { reveal($('#wyGiant')); stagger($$('#wyList li'), { delay: 160, step: 45, y: 8 }); } });
  }
  function paintWays() {
    const list = routes();
    $('#wyRO').hidden = !readOnly();
    const g = $('#wyGiant'), n = $('.num', g) || h('span', { class: 'num' });
    put(g, n, h('em', { text: '.' }));
    countTo(n, list.length);
    $('#wySupport').textContent = list.length ? t('ways.support', { n: list.filter((r) => !r.complete && r.stops[r.at].status === 'now').length }) : t('ways.empty');
    flipList($('#wyList'), list, (r) => r.lead.id,
      () => h('li', { class: 'inst-row tap rt-way' }, tickNode(), h('span', { class: 'inst-n' }, h('b'), h('small')), h('span', { class: 'inst-tag' }),
        h('button', { class: 'inst-hit', type: 'button', onclick: (e) => open(e.currentTarget.closest('li').dataset.key, 'ways') })),
      (li, r) => {
        const st = r.complete ? null : r.stops[r.at];
        setTick($('.inst-tick', li), r.complete, !!st && st.status === 'now');
        $('b', li).textContent = r.lead.name;
        $('small', li).textContent = r.complete ? t('ways.complete') : t('ways.stop', { n: r.at + 1, b: r.stops.length, stop: stopName(r) });
        const tag = $('.inst-tag', li);
        tag.hidden = r.complete;
        tag.textContent = st ? t(`route.tag.${whose(st)}`) : '';
        tag.classList.toggle('ok', !!st && st.status === 'now'); tag.classList.toggle('miss', !!st && st.status === 'wait');
        $('.inst-hit', li).setAttribute('aria-label', t('route.row.aria', { lead: r.lead.name }));
      });
    $('#wyCount').textContent = t('ways.count', { n: list.length });
    paintArt($('#wyArt'), leadArt('ways', { count: list.length, yours: list.filter((r) => !r.complete && r.stops[r.at].status === 'now').length }));
  }

  // ---- Hoy and the profile ----
  /** The Hoy card: the business furthest along with something to do now, its stop and the way to its route. */
  function card(slot) {
    const r = S.mgr ? null : routeCard(routes(), mode());
    if (!r) { slot.hidden = true; slot.replaceChildren(); return; }
    slot.hidden = false;
    const c = routeCount(r);
    const meter = $('.inst-meter', slot) || h('div', { class: 'inst-meter', 'aria-hidden': 'true' });
    if (meter.childElementCount !== c.of) meter.replaceChildren(...r.stops.map(() => h('i')));
    const before = $$('i.on', meter).length;
    [...meter.children].forEach((cell, i) => { cell.style.setProperty('--k', String(Math.max(0, i - before))); cell.classList.toggle('on', r.stops[i].status === 'done'); });
    const more = routes().length - 1;
    put(slot,
      h('div', { class: 'inst-card-h' }, h('span', { class: 'label', text: t('route.chip') }), r.practice ? h('span', { class: 'chip inst-prac', text: t('install.practice') }) : h('span', { class: 'label num', text: t('install.zone.count', { a: c.done, b: c.of }) })),
      meter,
      h('p', { class: 'lead', id: 'rtCardName', text: r.lead.name }),
      h('p', { text: summary(r) }),
      h('button', { class: 'btn', type: 'button', text: t(readOnly() ? 'route.card.view' : 'route.card.go'), onclick: () => open(r.lead.id, 'today') }),
      more > 0 ? h('button', { class: 'mini-btn rt-more', type: 'button', text: t('route.card.more', { n: more }), onclick: () => openWays('today') }) : null);
  }
  /** The profile keeps the way to the list. */
  const profileButtons = () => (routes().length ? [h('button', { class: 'btn', type: 'button', onclick: () => openWays('profile') }, t('ways.chip'), h('span', { class: 'num lad-of', text: ` · ${num(routes().length)}` }))] : []);

  function wire() {
    $('#rtBack').addEventListener('click', () => setTab(back));
    $('#wyBack').addEventListener('click', () => setTab(waysBack));
  }

  return { open, openWays, render, card, profileButtons, wire };
}
