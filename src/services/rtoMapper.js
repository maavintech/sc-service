const { isEmpty, mergeKeepingSaved, usableDate } = require('../utils/ulipValue');

/**
 * The RtoDetail date/owner columns present in a normalized VAHAN VehicleDetails
 * object. A column ULIP gave no usable value for is left out, so an update does
 * not touch it.
 */
function extractFields(vd) {
  const fields = {
    insuranceExpiry: usableDate(vd.rc_insurance_upto),
    roadTaxExpiry: usableDate(vd.rc_tax_upto),
    fitnessExpiry: usableDate(vd.rc_fit_upto),
    pollutionExpiry: usableDate(vd.rc_pucc_upto),
    ownerName: isEmpty(vd.rc_owner_name) ? null : vd.rc_owner_name,
  };
  return Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== null));
}

const COLUMNS = ['insuranceExpiry', 'roadTaxExpiry', 'fitnessExpiry', 'pollutionExpiry', 'ownerName'];

/** True when VehicleDetails has nothing but the "not found" marker or empty values. */
function isBlank(vd) {
  return Object.entries(vd || {}).every(([k, v]) => k === 'stautsMessage' || isEmpty(v));
}

/**
 * Upsert one RtoDetail row from a successful VAHAN response, never letting a
 * blank/not-found response overwrite a row that already holds real data (a
 * blank response with existing real data on file is far more likely a
 * transient ULIP hiccup than a genuine change). Returns true when the row now
 * reflects usable data (success or a genuine not-found), false when the
 * update was skipped/errored.
 *
 * The same rule holds field by field: an empty, placeholder or unparseable
 * value keeps what is saved, both in the columns and in rawData (the web page
 * reads some fields from there). fetchError names the columns kept that way.
 */
async function upsertRtoDetail(RtoDetail, vehicle, data) {
  const vd = data?.VehicleDetails || {};
  const existing = await RtoDetail.findOne({ where: { vehicleId: vehicle.id } });

  if (isBlank(vd)) {
    const existingHasRealData = existing && !isBlank(existing.rawData?.VehicleDetails);
    if (existingHasRealData) {
      await existing.update({ lastFetchedAt: new Date(), fetchStatus: 'error', fetchError: 'ULIP returned blank; kept existing data' });
      return false;
    }
    const payload = { rawData: data, lastFetchedAt: new Date(), fetchStatus: 'not_found', fetchError: null };
    if (existing) await existing.update(payload);
    else await RtoDetail.create({ vehicleId: vehicle.id, vehicleNumber: vehicle.vehicleNumber, ...payload });
    return true;
  }

  const fields = extractFields(vd);
  const kept = COLUMNS.filter((c) => !(c in fields) && existing?.[c]);
  const rawData = mergeKeepingSaved(existing?.rawData, data);
  delete rawData.VehicleDetails.stautsMessage;
  const payload = {
    ...fields,
    rawData,
    lastFetchedAt: new Date(),
    fetchStatus: 'success',
    fetchError: kept.length ? `Kept saved value(s) ULIP did not send: ${kept.join(', ')}` : null,
  };
  if (existing) await existing.update(payload);
  else await RtoDetail.create({ vehicleId: vehicle.id, vehicleNumber: vehicle.vehicleNumber, ...payload });
  return true;
}

/** Records a failed fetch attempt against an existing/new RtoDetail row. */
async function recordRtoFetchError(RtoDetail, vehicle, errorMessage) {
  const existing = await RtoDetail.findOne({ where: { vehicleId: vehicle.id } });
  const payload = { lastFetchedAt: new Date(), fetchStatus: 'error', fetchError: errorMessage || 'Unknown error' };
  if (existing) await existing.update(payload);
  else await RtoDetail.create({ vehicleId: vehicle.id, vehicleNumber: vehicle.vehicleNumber, ...payload });
}

module.exports = { upsertRtoDetail, recordRtoFetchError };
