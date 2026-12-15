const { callUlipWithRetry } = require('../utils/callUlip');

/**
 * Driving-licence lookup (SARATHI). Returns the RAW ULIP response body so
 * callers (SmartChallan's DL verification screen) keep the exact shape they
 * already parse.
 */
async function getDriverDetails(dlNumber, dob) {
  const url = process.env.ULIP_DRIVER_DATA_URL || 'https://www.ulip.dpiit.gov.in/ulip/v1.0.0/SARATHI/01';
  const response = await callUlipWithRetry(url, { dlnumber: dlNumber, dob });
  return response.data;
}

module.exports = { getDriverDetails };
