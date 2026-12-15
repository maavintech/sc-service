const { callUlipWithRetry } = require('../utils/callUlip');

/**
 * Fetch challan details for one vehicle number.
 * Resolves to { Pending_data: [...], Disposed_data: [...] } (either array
 * may be empty). This service is stateless — it does NOT diff against any
 * previous run, so it never reports cancellations; the caller (which
 * persists results) is the one that knows what it saw last time and can
 * detect a pending challan that has disappeared.
 */
async function getChallanDetails(vehicleNumber) {
  const url = process.env.ULIP_ECHALLAN_DETAILS_URL;

  const response = await callUlipWithRetry(url, { vehicleNumber });

  // A "no challans" response can come back "lean" — missing the nested
  // `.response.data` node entirely — which would throw on a naive access.
  const envelope = response?.data?.response?.[0];
  const ulipData = envelope?.response?.data ?? null;

  // An explicit ERROR envelope (bad credentials, upstream failure, ...) is NOT
  // "no challans" — throw so the caller keeps its stored data and retries later
  // instead of treating every pending challan as cancelled.
  if (!ulipData && String(envelope?.responseStatus || '').toUpperCase() === 'ERROR') {
    const msg = envelope?.message && (envelope.message.text || envelope.message.code || envelope.message);
    const err = new Error(`ULIP returned an error envelope for ${vehicleNumber}: ${typeof msg === 'string' ? msg : JSON.stringify(msg || '')}`);
    err.code = 'ULIP_CHALLAN_ERROR_ENVELOPE';
    throw err;
  }

  const pendingArr = Array.isArray(ulipData?.Pending_data) ? ulipData.Pending_data : [];
  const disposedArr = Array.isArray(ulipData?.Disposed_data) ? ulipData.Disposed_data : [];

  return { Pending_data: pendingArr, Disposed_data: disposedArr };
}

module.exports = { getChallanDetails };
