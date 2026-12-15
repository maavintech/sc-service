'use strict';
// A successful fetch must never replace a saved value with an empty one.
// In-memory model: no database, no ULIP calls.
const test = require('node:test');
const assert = require('node:assert');
const { upsertRtoDetail } = require('../src/services/rtoMapper');

const vehicle = { id: 766, vehicleNumber: 'DL11DC2997' };
const day = (d) => d && new Date(d).toISOString().slice(0, 10);

const model = (saved) => {
  const rows = saved ? [{ ...saved, async update(p) { Object.assign(this, p); } }] : [];
  return { rows, async findOne() { return rows[0] || null; }, async create(d) { rows.push(d); return d; } };
};

const savedRow = () => ({
  vehicleId: 766,
  ownerName: 'SAVED OWNER',
  insuranceExpiry: new Date('2027-03-01'),
  roadTaxExpiry: new Date('2030-04-02'),
  fitnessExpiry: new Date('2031-05-03'),
  pollutionExpiry: new Date('2027-06-04'),
  insuranceCompany: 'TYPED BY HAND',
  rawData: { VehicleDetails: { rc_regn_dt: '05-Jan-2021', rc_permit_exp: '06-Feb-2028', rc_owner_name: 'SAVED OWNER' } },
});

const fetch = async (vehicleDetails, saved = savedRow()) => {
  const RtoDetail = model(saved);
  await upsertRtoDetail(RtoDetail, vehicle, { VehicleDetails: vehicleDetails });
  return RtoDetail.rows[0];
};

const assertKept = (row) => {
  assert.strictEqual(row.ownerName, 'SAVED OWNER');
  assert.strictEqual(day(row.insuranceExpiry), '2027-03-01');
  assert.strictEqual(day(row.roadTaxExpiry), '2030-04-02');
  assert.strictEqual(day(row.fitnessExpiry), '2031-05-03');
  assert.strictEqual(day(row.pollutionExpiry), '2027-06-04');
  assert.strictEqual(row.insuranceCompany, 'TYPED BY HAND');
  assert.strictEqual(row.rawData.VehicleDetails.rc_regn_dt, '05-Jan-2021');
  assert.strictEqual(row.rawData.VehicleDetails.rc_permit_exp, '06-Feb-2028');
};

for (const empty of [null, undefined, '', '   ', 'NA', 'n/a', 'N.A.', 'NULL', 'Not Available', '-', '00-00-0000']) {
  test(`${JSON.stringify(empty)} keeps the saved values`, async () => {
    const row = await fetch({
      rc_model: 'TIGOR',
      rc_owner_name: empty, rc_insurance_upto: empty, rc_tax_upto: empty, rc_fit_upto: empty,
      rc_pucc_upto: empty, rc_regn_dt: empty, rc_permit_exp: empty,
    });
    assertKept(row);
    assert.strictEqual(row.rawData.VehicleDetails.rc_model, 'TIGOR', 'new real values are stored');
  });
}

test('a field ULIP leaves out altogether keeps the saved value', async () => {
  assertKept(await fetch({ rc_model: 'TIGOR' }));
});

test('unparseable dates keep the saved dates', async () => {
  const row = await fetch({ rc_insurance_upto: 'LTT', rc_tax_upto: 'As per RTO', rc_fit_upto: '0', rc_pucc_upto: '01-01-1900' });
  assertKept(row);
});

test('real values still update, and only those', async () => {
  const row = await fetch({ rc_owner_name: 'NEW OWNER', rc_insurance_upto: '15-Aug-2028', rc_tax_upto: 'NA', rc_regn_dt: '07-Jan-2021' });
  assert.strictEqual(row.ownerName, 'NEW OWNER');
  assert.strictEqual(day(row.insuranceExpiry), '2028-08-15');
  assert.strictEqual(day(row.roadTaxExpiry), '2030-04-02');
  assert.strictEqual(row.rawData.VehicleDetails.rc_regn_dt, '07-Jan-2021');
  assert.strictEqual(row.fetchStatus, 'success');
  assert.match(row.fetchError, /Kept saved value.*roadTaxExpiry/);
});

test('a response with every value empty is treated as blank, not as success', async () => {
  const row = await fetch({ rc_owner_name: '', rc_insurance_upto: 'NA' });
  assertKept(row);
  assert.strictEqual(row.fetchStatus, 'error');
});

test('first fetch for a vehicle stores what is real and leaves the rest empty', async () => {
  const row = await fetch({ rc_owner_name: 'NA', rc_insurance_upto: '15-Aug-2028' }, null);
  assert.ok(!row.ownerName, "the column is left to its NULL default");
  assert.strictEqual(day(row.insuranceExpiry), '2028-08-15');
  assert.strictEqual(row.fetchError, null);
});

test('a real response clears an earlier "not found" marker', async () => {
  const saved = { vehicleId: 766, rawData: { VehicleDetails: { stautsMessage: 'Vehicle Data Not Found' } } };
  const row = await fetch({ rc_owner_name: 'NEW OWNER' }, saved);
  assert.ok(!('stautsMessage' in row.rawData.VehicleDetails));
});
