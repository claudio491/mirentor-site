// agreement.mjs: the signed Site Agreement and Site Rate Schedule of a site (F-02 site_agreement_file), kept as files
// next to the event log (<data>/team/agreements/<site id>.<version>.<ext>). Photos (JPEG, PNG, WebP) and PDFs, each
// read from its first bytes, never from a name or a header. A site can carry several files (one per page or one per
// document). The event log says which files a site has; this file only moves the bytes. A file taken off the site
// stays on disk on a real site, for the record, like a consent.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { photoKind } from './photo.mjs';

export const MAX_AGREEMENT = 5 * 1024 * 1024;
/** How many files one site may carry. */
export const MAX_AGREEMENT_FILES = 12;
const PDF = { ext: 'pdf', type: 'application/pdf' };
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;   // the id becomes a file name: nothing that could leave the folder
export const AGREEMENT_V = /^[a-f0-9]{12}$/;
const EXTS = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf' };
const folder = (dir) => path.join(dir, 'team', 'agreements');
const fileOf = (dir, id, v, ext) => path.join(folder(dir), `${id}.${v}.${ext}`);

/** What these bytes are: { ext, type } for a photo or a PDF, else null. */
export function agreementKind(bytes) {
  if (!Buffer.isBuffer(bytes)) return null;
  if (bytes.length > 5 && bytes.toString('latin1', 0, 5) === '%PDF-') return PDF;
  return photoKind(bytes);
}
export const agreementType = (ext) => EXTS[ext] || null;

/** Write the bytes as one of the site's files. { v, ext, fresh }, or null when they cannot be used. The caller writes
 *  the event, or calls discardAgreement() if it could not. The same bytes again are the same file. */
export function saveAgreement(dir, siteId, bytes) {
  const kind = agreementKind(bytes);
  if (!kind || !SAFE_ID.test(siteId) || bytes.length > MAX_AGREEMENT) return null;
  mkdirSync(folder(dir), { recursive: true });
  const v = createHash('sha256').update(bytes).digest('hex').slice(0, 12), target = fileOf(dir, siteId, v, kind.ext);
  const fresh = !existsSync(target);
  if (fresh) { const draft = `${target}.new`; writeFileSync(draft, bytes); renameSync(draft, target); }   // never a half-written file
  return { v, ext: kind.ext, fresh };
}
/** The event naming a new file could not be written: the file goes back, unless it was there before. */
export function discardAgreement(dir, siteId, kept) {
  if (kept && kept.fresh && SAFE_ID.test(siteId) && AGREEMENT_V.test(kept.v) && EXTS[kept.ext]) rmSync(fileOf(dir, siteId, kept.v, kept.ext), { force: true });
}
/** The bytes of one of the site's files, or null. */
export function readAgreement(dir, siteId, v, ext) {
  if (!SAFE_ID.test(siteId) || !AGREEMENT_V.test(String(v)) || !EXTS[ext]) return null;
  const file = fileOf(dir, siteId, v, ext);
  return existsSync(file) ? readFileSync(file) : null;
}
/** A file leaves the disk (a practice site's only). */
export function dropAgreement(dir, siteId, v, ext) {
  if (SAFE_ID.test(siteId) && AGREEMENT_V.test(String(v)) && EXTS[ext]) rmSync(fileOf(dir, siteId, v, ext), { force: true });
}
