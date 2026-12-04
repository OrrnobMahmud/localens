const test = require('node:test');
const assert = require('node:assert');
const RC = require('../src/remote-config.js');

function makeStorage(initial) {
  const store = Object.assign({}, initial);
  return {
    store,
    get(key) { const out = {}; out[key] = store[key]; return Promise.resolve(out); },
    set(obj) { Object.assign(store, obj); return Promise.resolve(); },
  };
}

function fetchOnce(config, calls) {
  return (url, init) => {
    if (calls) calls.push({ url, init });
    return Promise.resolve({ ok: true, json: () => Promise.resolve(config) });
  };
}

const VALID = { schema: 1, fields: { nameIndex: 11, ratingIndex: 4 } };
const NOW = Date.UTC(2026, 11, 4, 12, 0, 0);

test('exposes constants', () => {
  assert.strictEqual(RC.CONFIG_URL, 'https://orrnobmahmudseo.com/localens-config.json');
  assert.strictEqual(RC.MAX_AGE, 6 * 60 * 60 * 1000);
  assert.strictEqual(RC.RETRY_AGE, 30 * 60 * 1000);
});

test('success fetches, validates and caches with credentials omit', async () => {
  const storage = makeStorage();
  const calls = [];
  const result = await RC.loadConfig({ storage, fetchImpl: fetchOnce(VALID, calls), now: NOW });
  assert.deepStrictEqual(result.fields, VALID.fields);
  assert.strictEqual(result.checkedAt, NOW);
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].init.credentials, 'omit');
  assert.deepStrictEqual(storage.store.remoteConfig.fields, VALID.fields);
  assert.strictEqual(storage.store.remoteConfig.checkedAt, NOW);
});

test('schema mismatch yields empty fields and reason', async () => {
  const storage = makeStorage();
  const result = await RC.loadConfig({ storage, fetchImpl: fetchOnce({ schema: 2, fields: {} }), now: NOW });
  assert.deepStrictEqual(result.fields, {});
  assert.strictEqual(result.reason, 'schema');
  assert.strictEqual(storage.store.remoteConfig, undefined);
});

test('version gates compare semver-lite', () => {
  const base = { schema: 1, fields: { a: 1 } };
  assert.strictEqual(RC.validate(base, '1.2.0').ok, true);
  assert.strictEqual(RC.validate(Object.assign({}, base, { minVersion: '1.3.0' }), '1.2.9').reason, 'minVersion');
  assert.strictEqual(RC.validate(Object.assign({}, base, { maxVersion: '1.2.0' }), '1.3.0').reason, 'maxVersion');
  assert.strictEqual(RC.validate(Object.assign({}, base, { minVersion: '1.2.0', maxVersion: '1.2.9' }), '1.2.5').ok, true);
  assert.strictEqual(RC.validate(Object.assign({}, base, { maxVersion: '2.0.0' }), '2.0.0').ok, true);
});

test('non-object fields rejected', () => {
  assert.strictEqual(RC.validate({ schema: 1, fields: [] }, '1.0.0').reason, 'fields');
  assert.strictEqual(RC.validate({ schema: 1 }, '1.0.0').reason, 'fields');
});

test('fresh cache returned without fetching', async () => {
  const cached = { fields: { a: 1 }, checkedAt: NOW - 60 * 1000, url: RC.CONFIG_URL };
  const storage = makeStorage({ remoteConfig: cached });
  const result = await RC.loadConfig({
    storage,
    fetchImpl: () => { throw new Error('should not fetch'); },
    now: NOW,
  });
  assert.deepStrictEqual(result.fields, { a: 1 });
  assert.strictEqual(result.checkedAt, cached.checkedAt);
});

test('stale cache refetches and updates', async () => {
  const cached = { fields: { old: 1 }, checkedAt: NOW - RC.MAX_AGE - 1, url: RC.CONFIG_URL };
  const storage = makeStorage({ remoteConfig: cached });
  const result = await RC.loadConfig({ storage, fetchImpl: fetchOnce(VALID), now: NOW });
  assert.deepStrictEqual(result.fields, VALID.fields);
  assert.strictEqual(result.checkedAt, NOW);
  assert.deepStrictEqual(storage.store.remoteConfig.fields, VALID.fields);
});

test('fetch failure falls back to cached config', async () => {
  const cached = { fields: { a: 1 }, checkedAt: NOW - RC.MAX_AGE - 1, url: RC.CONFIG_URL };
  const storage = makeStorage({ remoteConfig: cached });
  const result = await RC.loadConfig({
    storage,
    fetchImpl: () => Promise.reject(new Error('offline')),
    now: NOW,
  });
  assert.deepStrictEqual(result.fields, { a: 1 });
  assert.strictEqual(result.checkedAt, cached.checkedAt);
});

test('fetch failure without cache returns empty fields and reason', async () => {
  const storage = makeStorage();
  const result = await RC.loadConfig({
    storage,
    fetchImpl: () => Promise.reject(new Error('offline')),
    now: NOW,
  });
  assert.deepStrictEqual(result.fields, {});
  assert.strictEqual(result.reason, 'fetch');
});

test('fetch failure with cache sets failedAt', async () => {
  const cached = { fields: { a: 1 }, checkedAt: NOW - RC.MAX_AGE - 1, url: RC.CONFIG_URL };
  const storage = makeStorage({ remoteConfig: cached });
  const result = await RC.loadConfig({
    storage,
    fetchImpl: () => Promise.reject(new Error('offline')),
    now: NOW,
  });
  assert.deepStrictEqual(result.fields, { a: 1 });
  assert.strictEqual(result.checkedAt, cached.checkedAt);
  assert.strictEqual(storage.store.remoteConfig.failedAt, NOW);
});

test('second load within RETRY_AGE does not fetch again', async () => {
  const cached = { fields: { a: 1 }, checkedAt: NOW - RC.MAX_AGE - 1, url: RC.CONFIG_URL };
  const storage = makeStorage({ remoteConfig: cached });
  await RC.loadConfig({
    storage,
    fetchImpl: () => Promise.reject(new Error('offline')),
    now: NOW,
  });
  const calls = [];
  const result = await RC.loadConfig({
    storage,
    fetchImpl: fetchOnce(VALID, calls),
    now: NOW + RC.RETRY_AGE - 1,
  });
  assert.deepStrictEqual(result.fields, { a: 1 });
  assert.strictEqual(calls.length, 0);
  assert.strictEqual(storage.store.remoteConfig.failedAt, NOW);
});

test('load after RETRY_AGE fetches again', async () => {
  const cached = { fields: { a: 1 }, checkedAt: NOW - RC.MAX_AGE - 1, url: RC.CONFIG_URL };
  const storage = makeStorage({ remoteConfig: cached });
  await RC.loadConfig({
    storage,
    fetchImpl: () => Promise.reject(new Error('offline')),
    now: NOW,
  });
  const calls = [];
  const later = NOW + RC.RETRY_AGE;
  const result = await RC.loadConfig({
    storage,
    fetchImpl: fetchOnce(VALID, calls),
    now: later,
  });
  assert.strictEqual(calls.length, 1);
  assert.deepStrictEqual(result.fields, VALID.fields);
  assert.strictEqual(result.checkedAt, later);
  assert.strictEqual(storage.store.remoteConfig.failedAt, undefined);
});

test('applyFields calls configure and counts keys', () => {
  let received = null;
  const target = { configure(fields) { received = fields; return Object.keys(fields).length; } };
  assert.strictEqual(RC.applyFields({ a: 1, b: 2 }, target), 2);
  assert.deepStrictEqual(received, { a: 1, b: 2 });
});

test('applyFields is a no-op without configure', () => {
  assert.strictEqual(RC.applyFields({ a: 1 }, {}), 0);
  assert.strictEqual(RC.applyFields({ a: 1 }, null), 0);
  assert.strictEqual(RC.applyFields(null, { configure() {} }), 0);
});
