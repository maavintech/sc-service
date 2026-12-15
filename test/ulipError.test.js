'use strict';
// Runs with a stubbed HTTP client: no ULIP calls.
const test = require('node:test');
const assert = require('node:assert');

const stub = (request, exports) => {
  const filename = require.resolve(request);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
};
stub('axios', {
  post: async () => {
    throw Object.assign(new Error('Request failed with status code 400'), {
      response: { status: 400, data: { message: 'Invalid vehicle number' } },
    });
  },
});
stub('../src/utils/ulipTokenManager', { getValidToken: async () => 't', refreshToken: async () => 't' });
stub('../src/utils/ulipRateLimiter', { acquireSlot: async () => {} });
const { callUlipWithRetry } = require('../src/utils/callUlip');

test("a failed call keeps ULIP's reason in the stored message", async () => {
  await assert.rejects(callUlipWithRetry('u', {}), /status code 400: .*Invalid vehicle number/);
});
