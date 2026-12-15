const { parseUlipDate } = require('./ulipDate');

// What ULIP (and the state registries behind it) send when they have no value.
const PLACEHOLDER = /^(n\.?\s*\/?\s*a\.?|nil|null|none|undefined|not[\s_-]*available|-+|\.+|0{1,4}[-/.]0{1,2}[-/.]0{1,4})$/i;

const isPlainObject = (v) => Object.prototype.toString.call(v) === '[object Object]';

/** True for a value that carries no information and so must never replace one. */
function isEmpty(v) {
  if (v === null || v === undefined) return true;
  if (typeof v === 'string') return !v.trim() || PLACEHOLDER.test(v.trim());
  if (Array.isArray(v)) return v.every(isEmpty);
  if (isPlainObject(v)) return Object.values(v).every(isEmpty);
  return false;
}

/** `fresh` laid over `saved`: an empty fresh value leaves the saved one in place. */
function mergeKeepingSaved(saved, fresh) {
  if (isPlainObject(saved) && isPlainObject(fresh)) {
    const out = { ...saved };
    for (const [k, v] of Object.entries(fresh)) out[k] = k in saved ? mergeKeepingSaved(saved[k], v) : v;
    return out;
  }
  // Same-length lists (a challan's offence_details) are merged entry by entry.
  if (Array.isArray(saved) && Array.isArray(fresh) && saved.length === fresh.length) {
    return fresh.map((v, i) => mergeKeepingSaved(saved[i], v));
  }
  return isEmpty(fresh) && !isEmpty(saved) ? saved : fresh;
}

/** A ULIP date, or null for anything that is not one (including 1900-style fillers). */
function usableDate(val) {
  const s = String(val ?? '').trim();
  if (!/^(\d{1,2}-([A-Za-z]{3}|\d{1,2})-\d{2,4}|\d{4}-\d{2}-\d{2})/.test(s)) return null;
  const d = parseUlipDate(s);
  return d && d.getUTCFullYear() > 1970 ? d : null;
}

module.exports = { isPlainObject, isEmpty, mergeKeepingSaved, usableDate };
