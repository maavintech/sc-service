'use strict';
// A challan sync must never lose saved data. In-memory model: no database, no ULIP calls.
const test = require('node:test');
const assert = require('node:assert');
const { syncVehicleChallans } = require('../src/services/challanMapper');

const vehicle = { id: 766, vehicleNumber: 'DL11DC2997' };
const day = (d) => d && new Date(d).toISOString().slice(0, 10);

const model = (...saved) => {
  const wrap = (r) => ({ ...r, async update(p) { Object.assign(this, p); } });
  const rows = saved.map(wrap);
  return {
    rows,
    async findOne({ where }) { return rows.find((r) => r.challanNumber === where.challanNumber) || null; },
    async findAll({ where }) { return rows.filter((r) => Object.entries(where).every(([k, v]) => r[k] === v)); },
    async create(d) { rows.push(wrap(d)); return d; },
  };
};

const savedItem = () => ({
  challan_no: 'C1',
  fine_imposed: '1500',
  challan_date_time: '05-03-2026 10:15:00',
  date_of_proceeding: '2026-04-06 00:00:00',
  department: 'Traffic',
  challan_place: 'MG Road',
  state_code: 'DL',
  offence_details: [{ name: 'Speeding' }, { name: 'No seat belt' }],
});

const saved = (over = {}) => ({
  vehicleId: 766,
  challanNumber: 'C1',
  source: 'ulip',
  status: 'pending',
  amount: 1500,
  challanType: 'Traffic',
  offense: 'Speeding | No seat belt',
  challanDate: new Date('2026-03-05T10:15:00Z'),
  dueDate: new Date('2026-04-06'),
  location: 'MG Road',
  paymentDate: null,
  rawData: savedItem(),
  ...over,
});

const sync = async (data, ...rows) => {
  const Challan = model(...rows);
  await syncVehicleChallans(Challan, vehicle, data);
  return Challan.rows;
};
const pending = async (item, row = saved()) => (await sync({ Pending_data: [item] }, row))[0];
const disposed = async (item, row = saved()) => (await sync({ Disposed_data: [item] }, row))[0];

const assertKept = (row) => {
  assert.strictEqual(row.amount, 1500);
  assert.strictEqual(row.challanType, 'Traffic');
  assert.strictEqual(row.offense, 'Speeding | No seat belt');
  assert.strictEqual(day(row.challanDate), '2026-03-05');
  assert.strictEqual(day(row.dueDate), '2026-04-06');
  assert.strictEqual(row.location, 'MG Road');
  const raw = row.rawData;
  assert.strictEqual(raw.fine_imposed, '1500');
  assert.strictEqual(raw.challan_date_time, '05-03-2026 10:15:00');
  assert.strictEqual(raw.challan_place, 'MG Road');
  assert.deepStrictEqual(raw.offence_details.map((o) => o.name), ['Speeding', 'No seat belt']);
};

for (const empty of [null, '', '   ', 'NA', 'N.A.', 'null', '-']) {
  test(`${JSON.stringify(empty)} keeps the saved values`, async () => {
    assertKept(await pending({
      challan_no: 'C1', fine_imposed: empty, challan_date_time: empty, date_of_proceeding: empty,
      department: empty, challan_place: empty, state_code: empty, offence_details: empty,
    }));
  });
}

test('fields ULIP leaves out keep the saved values', async () => {
  assertKept(await pending({ challan_no: 'C1' }));
});

test('unreadable amounts and dates keep the saved values', async () => {
  assertKept(await pending({ challan_no: 'C1', fine_imposed: 'pending in court', challan_date_time: 'soon', date_of_proceeding: '00-00-0000' }));
});

test('a lesser location field does not replace the saved place', async () => {
  assertKept(await pending({ challan_no: 'C1', state_code: 'DL' }));
});

test('an offence sent without its name does not shorten the saved list', async () => {
  assertKept(await pending({ challan_no: 'C1', offence_details: [{ name: 'Speeding' }, { name: '' }] }));
});

test('real values still update', async () => {
  const row = await pending({
    challan_no: 'C1', fine_imposed: '2,000', challan_date_time: '07-03-2026 09:00:00', due_date: '01-05-2026',
    department: 'Transport', challan_place: 'Ring Road', offence_details: [{ name: 'Red light' }],
  });
  assert.strictEqual(row.amount, 2000);
  assert.strictEqual(day(row.challanDate), '2026-03-07');
  assert.strictEqual(day(row.dueDate), '2026-05-01');
  assert.strictEqual(row.challanType, 'Transport');
  assert.strictEqual(row.location, 'Ring Road');
  assert.strictEqual(row.offense, 'Red light');
});

test('a blank fine does not turn into 0 through the received amount', async () => {
  assert.strictEqual((await disposed({ challan_no: 'C1', fine_imposed: '', received_amount: '0' })).amount, 1500);
});

test('paid with no payment date gets no invented date', async () => {
  const row = await disposed({ challan_no: 'C1', received_amount: '1500' });
  assert.strictEqual(row.status, 'paid');
  assert.ok(!row.paymentDate);
});

test('a real payment date is stored, and a later blank keeps it', async () => {
  const row = await disposed({ challan_no: 'C1', received_amount: '1500', payment_date: '09-03-2026' });
  assert.strictEqual(day(row.paymentDate), '2026-03-09');
  await syncVehicleChallans({ findOne: async () => row }, vehicle, { Disposed_data: [{ challan_no: 'C1', payment_date: '' }] });
  assert.strictEqual(day(row.paymentDate), '2026-03-09');
});

for (const [name, run] of [['disposed without an amount', disposed], ['listed as pending', pending]]) {
  test(`paid is not downgraded when ${name}`, async () => {
    const paidOn = new Date('2026-03-09');
    const row = await run({ challan_no: 'C1' }, saved({ status: 'paid', paymentDate: paidOn }));
    assert.strictEqual(row.status, 'paid');
    assert.strictEqual(row.paymentDate, paidOn);
  });
}

test('a status a person set is not reset to pending', async () => {
  assert.strictEqual((await pending({ challan_no: 'C1' }, saved({ status: 'disputed' }))).status, 'disputed');
  assert.strictEqual((await pending({ challan_no: 'C1' }, saved({ status: 'waived' }))).status, 'waived');
});

test('pending still moves to disposed, and a cancelled challan listed again is pending', async () => {
  assert.strictEqual((await disposed({ challan_no: 'C1' })).status, 'disposed');
  assert.strictEqual((await pending({ challan_no: 'C1' }, saved({ status: 'cancelled' }))).status, 'pending');
});

for (const [name, data] of [
  ['an empty response', { Pending_data: [], Disposed_data: [] }],
  ['a response with no lists', {}],
  ['a short response', { Pending_data: [{ challan_no: 'C1' }] }],
]) {
  test(`${name} cancels nothing`, async () => {
    const rows = await sync(data, saved(), saved({ challanNumber: 'C2' }));
    assert.deepStrictEqual(rows.map((r) => r.status), ['pending', 'pending']);
  });
}

test('a hand-entered challan is left alone', async () => {
  const row = await pending({ challan_no: 'C1', fine_imposed: '9' }, saved({ source: 'manual' }));
  assert.strictEqual(row.amount, 1500);
});

test('a new challan missing optional fields stores no made-up values', async () => {
  const [row] = await sync({ Pending_data: [{ challan_no: 'N1', fine_imposed: '500', challan_date_time: '05-03-2026' }] });
  assert.strictEqual(row.amount, 500);
  assert.strictEqual(row.challanType, 'Not provided');
  assert.ok(!row.offense && !row.location && !row.dueDate && !row.paymentDate);
});

test('a new challan without amount or date is reported, not invented; the others are saved', async () => {
  const Challan = model();
  await assert.rejects(
    syncVehicleChallans(Challan, vehicle, { Pending_data: [
      { challan_no: 'N1', challan_date_time: '05-03-2026' },
      { challan_no: 'N2', fine_imposed: '500' },
      { challan_no: 'N3', fine_imposed: '500', challan_date_time: '05-03-2026' },
    ] }),
    /N1 \(no amount\); N2 \(no challanDate\)/,
  );
  assert.deepStrictEqual(Challan.rows.map((r) => r.challanNumber), ['N3']);
});
