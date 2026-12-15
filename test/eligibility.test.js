'use strict';
// Runs with stubbed models and ULIP services: no database, no ULIP calls.
const test = require('node:test');
const assert = require('node:assert');

const stub = (request, exports) => {
  const filename = require.resolve(request);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
};

const data = {};
const table = (name) => ({ findAll: async () => data[name] || [], findOne: async () => (data[name] || [])[0] || null });
const models = Object.fromEntries([
  'User', 'PermissionFeature', 'PermissionPackageFeature', 'PermissionPackageModule',
  'UserFeatureGrant', 'UserModuleGrant', 'UserPackageGrant', 'UserPackageFeatureOff',
].map((n) => [n, table(n)]));
stub('../src/models/index.js', models);

const { getAccountIdsWithFeature } = require('../src/services/permissionResolver');

test('an account holding the feature only through a package is eligible', async () => {
  // DL11DC2997's owner: one package grant, the feature listed in that package.
  data.PermissionFeature = [{ id: 128, moduleId: 46 }];
  data.PermissionPackageFeature = [{ packageId: 11, featureId: 128 }];
  data.UserPackageGrant = [{ userId: 178, packageId: 11 }, { userId: 200, packageId: 11 }];
  data.UserPackageFeatureOff = [{ userId: 200, packageId: 11, featureId: 128 }];
  const ids = await getAccountIdsWithFeature('menu.rtoDetails');
  assert.ok(ids.has(178));
  assert.ok(!ids.has(200), 'switched off for this account');
});

test('retry job maps vehicle timestamps to the real columns', () => {
  delete require.cache[require.resolve('../src/models/Vehicle')];
  const Vehicle = require('../src/models/Vehicle');
  const columns = Object.values(Vehicle.rawAttributes).map((a) => a.field);
  assert.ok(columns.includes('registered_at'));
  assert.ok(!columns.includes('created_at'), "di_user_vehicle has no created_at");
});
