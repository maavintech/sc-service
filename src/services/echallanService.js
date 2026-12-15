const { callUlipWithRetry } = require('../utils/callUlip');

/**
 * Fetch challan details for one vehicle number.
 * Resolves to { Pending_data: [...], Disposed_data: [...] } (either array
 * may be empty). An empty array does not mean a challan was withdrawn, and
 * nothing is cancelled on the strength of one (see challanMapper.js).
 */
async function getChallanDetails(vehicleNumber) {
  const url = process.env.ULIP_ECHALLAN_DETAILS_URL;

  const response = await callUlipWithRetry(url, { vehicleNumber });

  // A "no challans" response can come back "lean" — missing the nested
  // `.response.data` node entirely — which would throw on a naive access.
  const envelope = response?.data?.response?.[0];
  const ulipData = envelope?.response?.data ?? null;

  // An explicit ERROR envelope (bad credentials, upstream failure, ...) is NOT
  // "no challans" — throw so the vehicle is recorded as failed and retried.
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
