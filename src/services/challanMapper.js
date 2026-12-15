const { isEmpty, mergeKeepingSaved, usableDate } = require('../utils/ulipValue');

const challanNoOf = (item) => item && (item.challan_no || item.challan_number);

const FINE_KEYS = ['fine_imposed', 'fine_amount', 'penalty_amount'];
const PAID_KEYS = ['received_amount', 'amount_paid', 'paid_amount'];
const TYPE_KEYS = ['department', 'challan_type'];
const DUE_KEYS = ['due_date', 'date_of_proceeding'];
const LOCATION_KEYS = ['challan_place', 'rto_distric_name', 'rto_district_name', 'state_code'];
const DATE_KEYS = ['challan_date_time', 'payment_date', ...DUE_KEYS];
// challans.amount and challans.challanDate are NOT NULL.
const REQUIRED = ['amount', 'challanDate'];

/** A non-negative number, or null for anything that is not one. */
function usableAmount(v) {
  if (isEmpty(v)) return null;
  const n = Number(String(v).replace(/,/g, '').trim());
  return Number.isFinite(n) && n >= 0 ? n : null;
}

const firstText = (o, keys) => keys.map((k) => o[k]).find((v) => !isEmpty(v)) ?? null;
const firstDate = (o, keys) => keys.map((k) => usableDate(o[k])).find(Boolean) ?? null;
const paidAmountOf = (o) => PAID_KEYS.map((k) => usableAmount(o[k])).find((n) => n > 0) ?? null;
// A zero fine is a value ULIP sent; a zero "received" is just "nothing paid".
const amountOf = (o) => FINE_KEYS.map((k) => usableAmount(o[k])).find((n) => n !== null) ?? paidAmountOf(o);

const offencesOf = (o) => (Array.isArray(o.offence_details) ? o.offence_details : []);
const offenceNames = (o) => offencesOf(o).map((x) => x?.name).filter((n) => !isEmpty(n));

/** The stored item with the fresh one laid over it; blank and unreadable values do not count. */
function mergeItem(saved, item) {
  if (!saved) return item;
  const fresh = { ...item };
  for (const k of DATE_KEYS) if (k in fresh && usableDate(saved[k]) && !usableDate(fresh[k])) delete fresh[k];
  for (const k of [...FINE_KEYS, ...PAID_KEYS]) if (k in fresh && usableAmount(saved[k]) !== null && usableAmount(fresh[k]) === null) delete fresh[k];
  return mergeKeepingSaved(saved, fresh);
}

/**
 * The challan columns this response has a usable value for. A column it says
 * nothing about is left out, so an update does not touch it. `raw` is the merged
 * item, so a lesser fallback (state_code) never replaces a saved better field.
 */
function columnsFrom(item, raw, savedOffense) {
  const out = {};
  const set = (column, sent, value) => { if (sent !== null && value !== null) out[column] = value; };
  set('amount', amountOf(item), amountOf(raw));
  set('challanType', firstText(item, TYPE_KEYS), firstText(raw, TYPE_KEYS));
  set('challanDate', firstDate(item, ['challan_date_time']), firstDate(raw, ['challan_date_time']));
  set('dueDate', firstDate(item, DUE_KEYS), firstDate(raw, DUE_KEYS));
  set('location', firstText(item, LOCATION_KEYS), firstText(raw, LOCATION_KEYS));

  const names = offenceNames(raw);
  const complete = names.length === offencesOf(raw).length;
  const text = ['offense', 'violation'];
  if (offenceNames(item).length) {
    // Never shorten a saved list just because ULIP sent one entry unnamed.
    if (complete || !savedOffense) out.offense = names.join(' | ');
  } else {
    set('offense', firstText(item, text), firstText(raw, text));
  }
  return out;
}

/** A sync never takes 'paid' back, nor undoes what a person marked on the challan. */
function nextStatus(saved, fresh) {
  if (saved === 'paid' || fresh === 'paid') return 'paid';
  if (saved === 'waived') return 'waived';
  if (saved === 'disputed' && fresh === 'pending') return 'disputed';
  return fresh;
}

/**
 * Upsert one Challan row for a single pending/disposed ULIP item. Only ever
 * touches rows this job created (source:'ulip') — a hand-entered challan
 * (source:'manual') with a clashing challanNumber is left alone.
 *
 * Returns null, or a description of a new challan that could not be saved
 * because ULIP sent no amount or date for it (neither is ever made up).
 */
async function upsertChallanItem(Challan, vehicle, item, disposition) {
  const challanNumber = challanNoOf(item);
  if (!challanNumber) return null;

  const existing = await Challan.findOne({ where: { challanNumber } });
  if (existing && existing.source !== 'ulip') return null;

  const rawData = mergeItem(existing?.rawData, item);
  const columns = columnsFrom(item, rawData, existing?.offense);
  const fresh = disposition === 'pending' ? 'pending' : (paidAmountOf(rawData) ? 'paid' : 'disposed');
  const status = nextStatus(existing?.status, fresh);
  const paidOn = status === 'paid' ? usableDate(item.payment_date) : null;

  const payload = {
    vehicleId: vehicle.id,
    vehicleNumber: vehicle.vehicleNumber,
    challanNumber,
    ...columns,
    status,
    ...(paidOn && { paymentDate: paidOn }),
    source: 'ulip',
    rawData,
    lastSyncedAt: new Date(),
  };

  if (existing) {
    await existing.update(payload);
    return null;
  }
  const missing = REQUIRED.filter((c) => !(c in payload));
  if (missing.length) return `${challanNumber} (no ${missing.join(', ')})`;
  await Challan.create({ challanType: 'Not provided', ...payload });
  return null;
}

/**
 * Upsert a vehicle's pending and disposed items.
 *
 * A challan missing from a response is left exactly as it is. ULIP has no
 * "withdrawn" marker, and an empty or short response looks the same as a
 * withdrawal, so absence never cancels anything. lastSyncedAt stays at the last
 * time ULIP listed the challan.
 *
 * Throws after saving everything else if a new challan had to be left out, so
 * the caller records the vehicle as failed instead of complete.
 */
async function syncVehicleChallans(Challan, vehicle, data) {
  const lists = { pending: data.Pending_data, disposed: data.Disposed_data };
  const unsaved = [];
  for (const [disposition, items] of Object.entries(lists)) {
    for (const item of Array.isArray(items) ? items : []) {
      const problem = await upsertChallanItem(Challan, vehicle, item, disposition);
      if (problem) unsaved.push(problem);
    }
  }
  if (unsaved.length) throw new Error(`ULIP challan(s) not saved: ${unsaved.join('; ')}`);
}

module.exports = { syncVehicleChallans };
