const { callUlipWithRetry } = require('../utils/callUlip');

/** FASTag lookup. Returns the RAW ULIP response body (shape callers already parse). */
async function getFastagDetails(vehicleNumber) {
  const url = process.env.ULIP_FASTAG_DATA_URL || 'https://www.ulip.dpiit.gov.in/ulip/v1.0.0/FASTAG/01';
  const response = await callUlipWithRetry(url, { vehiclenumber: vehicleNumber });
  return response.data;
}

module.exports = { getFastagDetails };
