// signup-steps.js: the sign-up sheet of a new site (F-02a "Sign up a new site" in the architecture sheet, entity E-04),
// filled in by the rep when the site opens. One check, used by the phone before it sends and by the server before it
// writes (and again when the log replays), so the two never disagree. No imports: the reducer reads it too.
//
// The launch details (Wi-Fi, no-recording zones, delivery, import) are another link of F-02 and are not asked here.
// The agreement version is Back Office's, read from the signed paperwork.

/** F-02 industry. The values the sheet lists, in its order. */
export const INDUSTRIES = Object.freeze(['construction', 'manufacturing', 'logistics', 'auto_repair', 'food', 'cleaning', 'retail', 'other']);
/** F-02 job_mix rows, in the sheet's order. */
export const JOBS = Object.freeze(['mechanic', 'welder', 'assembler', 'picker', 'loader', 'cook', 'cleaner', 'laborer', 'electrician', 'carpenter', 'other']);
/** F-02 job_mix columns: how many workers do that job. '0' is the default and is never kept. */
export const RANGES = Object.freeze(['0', '1_5', '6_10', '11_25', '26_50', '50plus']);
/** No site agreement of this program was signed before this day: an earlier date is a typo. */
export const FIRST_SIGNUP_DAY = '2026-01-01';

/** The words the sheet's own columns use, for the R-04 export: our key -> its allowed value. */
export const SHEET_WORDS = Object.freeze({
  industry: { construction: 'Construction', manufacturing: 'Manufacturing', logistics: 'Logistics & warehouse', auto_repair: 'Auto repair', food: 'Food production', cleaning: 'Cleaning', retail: 'Retail', other: 'Other' },
  job: { mechanic: 'Mechanic / technician', welder: 'Welder / fabricator', assembler: 'Assembler / machine operator', picker: 'Warehouse picker / packer', loader: 'Loader / driver helper', cook: 'Cook / food prep', cleaner: 'Cleaner', laborer: 'Construction laborer', electrician: 'Electrician / plumber / HVAC', carpenter: 'Carpenter', other: 'Other' },
  range: { 0: '0', '1_5': '1–5', '6_10': '6–10', '11_25': '11–25', '26_50': '26–50', '50plus': 'More than 50' },
});

const s = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const phoneOk = (p) => p.length <= 30 && (p.match(/\d/g) || []).length >= 7 && /^[+\d\s().-]+$/.test(p);
const whole = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);
const calendarDay = (v) => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};

/** A person on the sheet (the owner, the point of contact): a name, an email and a phone, each well formed, or the
 *  error code of the first that is not. */
function person(o, who) {
  const p = o && typeof o === 'object' ? o : {};
  const name = s(p.name), email = s(p.email).toLowerCase(), phone = s(p.phone);
  if (name.length < 2 || name.length > 80) return { error: `signup_${who}_name` };
  if (!EMAIL.test(email) || email.length > 120) return { error: `signup_${who}_email` };
  if (!phoneOk(phone)) return { error: `signup_${who}_phone` };
  return { person: { name, email, phone } };
}

/** The sheet, checked whole. `today` (yyyy-mm-dd, the writer's day) bounds the signing date. Answers `{ signup }`, the
 *  sheet as it is kept, or `{ error }`, a code for the first thing that does not hold ('signup_<field>'). */
export function checkSignup(input, today) {
  const o = input && typeof input === 'object' ? input : {};
  const legalName = s(o.legalName), tradingName = s(o.tradingName), city = s(o.city), address = s(o.address), work = s(o.work);
  if (legalName.length < 2 || legalName.length > 120) return { error: 'signup_legal' };
  if (tradingName.length > 120) return { error: 'signup_trading' };
  if (city.length < 2 || city.length > 60) return { error: 'signup_city' };
  if (address.length < 5 || address.length > 200) return { error: 'signup_address' };
  if (!INDUSTRIES.includes(o.industry)) return { error: 'signup_industry' };
  if (work.length < 5 || work.length > 160) return { error: 'signup_work' };
  const owner = person(o.owner, 'owner');
  if (owner.error) return owner;
  if (typeof o.pocSame !== 'boolean') return { error: 'signup_poc_same' };
  let poc = null;
  if (!o.pocSame) { const p = person(o.poc, 'poc'); if (p.error) return p; poc = p.person; }
  // the job mix: a job the sheet does not list or a range it does not have is refused; only jobs with workers are kept
  const mix = o.jobs && typeof o.jobs === 'object' && !Array.isArray(o.jobs) ? o.jobs : null;
  if (!mix) return { error: 'signup_jobs' };
  const jobs = {};
  for (const [k, v] of Object.entries(mix)) {
    if (!JOBS.includes(k) || !RANGES.includes(v)) return { error: 'signup_jobs' };
    if (v !== '0') jobs[k] = v;
  }
  if (!Object.keys(jobs).length) return { error: 'signup_jobs' };
  const workers = whole(o.workers, 1, 5000), hours = whole(o.hoursWeek, 1, 80), weeks = whole(o.weeks, 1, 104);
  if (workers === null) return { error: 'signup_workers' };
  if (hours === null) return { error: 'signup_hours' };
  if (weeks === null) return { error: 'signup_weeks' };
  if (!calendarDay(o.signedOn) || o.signedOn < FIRST_SIGNUP_DAY || (typeof today === 'string' && o.signedOn > today)) return { error: 'signup_signed' };
  return { signup: { legalName, tradingName, city, address, industry: o.industry, work, owner: owner.person, pocSame: o.pocSame, poc, jobs, workers, hoursWeek: hours, weeks, signedOn: o.signedOn } };
}

const refuse = (code) => { throw Object.assign(new Error(code), { code }); };
const num = (v) => { const t = String(v ?? '').trim(); return /^\d+$/.test(t) ? Number(t) : NaN; };

/** The sheet from the form's flat values (the names fieldsOf() gives), checked as the server will check it: the sheet,
 *  or a refusal with the code of the first field that does not hold. */
export function signupOf(v, today) {
  const pocSame = v.pocSame === 'yes' ? true : v.pocSame === 'no' ? false : null;
  const jobs = Object.fromEntries(JOBS.map((k) => [k, RANGES.includes(v[`job_${k}`]) ? v[`job_${k}`] : '0']));
  const got = checkSignup({
    legalName: v.legalName, tradingName: v.tradingName, city: v.city, address: v.address, industry: v.industry, work: v.work,
    owner: { name: v.ownerName, email: v.ownerEmail, phone: v.ownerPhone }, pocSame,
    poc: pocSame === false ? { name: v.pocName, email: v.pocEmail, phone: v.pocPhone } : null,
    jobs, workers: num(v.workers), hoursWeek: num(v.hoursWeek), weeks: num(v.weeks), signedOn: String(v.signedOn || '').trim(),
  }, today);
  if (got.error) refuse(got.error);
  return got.signup;
}

/** What the form starts with: a sheet already kept, else what the app knows of the business (its name, city, address,
 *  contact) and of the rep (their city). Flat, as the form names its fields. */
export function signupStart(saved, known = {}) {
  if (saved) {
    const p = saved.poc || {};
    return { legalName: saved.legalName, tradingName: saved.tradingName, city: saved.city, address: saved.address, industry: saved.industry, work: saved.work,
      ownerName: saved.owner.name, ownerEmail: saved.owner.email, ownerPhone: saved.owner.phone, pocSame: saved.pocSame ? 'yes' : 'no',
      pocName: p.name || '', pocEmail: p.email || '', pocPhone: p.phone || '',
      ...Object.fromEntries(JOBS.map((k) => [`job_${k}`, saved.jobs[k] || '0'])),
      workers: String(saved.workers), hoursWeek: String(saved.hoursWeek), weeks: String(saved.weeks), signedOn: saved.signedOn };
  }
  return { legalName: '', tradingName: known.name || '', city: known.city || '', address: known.address || '', industry: '', work: '',
    ownerName: known.contact || '', ownerEmail: known.email || '', ownerPhone: known.phone || '', pocSame: '',
    pocName: '', pocEmail: '', pocPhone: '', ...Object.fromEntries(JOBS.map((k) => [`job_${k}`, '0'])),
    workers: known.eligible ? String(known.eligible) : '', hoursWeek: '', weeks: '', signedOn: known.signedOn || '' };
}

/** The R-04 row of a site's sheet, by the F-02 field names, in the sheet's words. The job mix is one cell:
 *  "Welder / fabricator: 6–10; Cleaner: 1–5". `files` are the app's addresses of the signed agreement's files. */
export function sheetRow(site, signup, submitter = '', files = []) {
  const pocFrom = signup.pocSame ? signup.owner : signup.poc || {};
  return {
    submission_type: 'New site', lead: site.lead && site.lead.id ? site.lead.id : '', legal_business_name: signup.legalName,
    trading_name: signup.tradingName || (site.lead ? site.lead.name : ''), city: signup.city, site_address: signup.address,
    industry: SHEET_WORDS.industry[signup.industry], work_description: signup.work,
    owner_name: signup.owner.name, owner_email: signup.owner.email, owner_phone: signup.owner.phone,
    poc_same_as_owner: signup.pocSame ? 'Yes' : 'No', poc_name: pocFrom.name || '', poc_email: pocFrom.email || '', poc_phone: pocFrom.phone || '',
    job_mix: JOBS.filter((k) => signup.jobs[k]).map((k) => `${SHEET_WORDS.job[k]}: ${SHEET_WORDS.range[signup.jobs[k]]}`).join('; '),
    worker_count: signup.workers, hours_per_worker_per_week: signup.hoursWeek, expected_weeks: signup.weeks,
    site_agreement_file: files.join(' '), agreement_signed_date: signup.signedOn, submitted_at: signup.at || '', submitter_email: submitter,
  };
}
/** The R-04 columns, in order. */
export const SHEET_COLUMNS = Object.freeze(['submission_type', 'lead', 'legal_business_name', 'trading_name', 'city', 'site_address', 'industry', 'work_description',
  'owner_name', 'owner_email', 'owner_phone', 'poc_same_as_owner', 'poc_name', 'poc_email', 'poc_phone', 'job_mix', 'worker_count', 'hours_per_worker_per_week',
  'expected_weeks', 'site_agreement_file', 'agreement_signed_date', 'submitted_at', 'submitter_email']);
