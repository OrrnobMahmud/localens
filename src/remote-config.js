(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LocalensRemoteConfig = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CONFIG_URL = 'https://orrnobmahmudseo.com/localens-config.json';
  var MAX_AGE = 6 * 60 * 60 * 1000;
  var RETRY_AGE = 30 * 60 * 1000;
  var KEY = 'remoteConfig';

  function isPlainObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  function parseVersion(value) {
    return String(value == null ? '' : value).trim().replace(/^v/i, '')
      .split('-')[0].split('.').map(function (part) {
        var n = parseInt(part, 10);
        return Number.isFinite(n) ? n : 0;
      });
  }

  function compareVersions(a, b) {
    var left = parseVersion(a);
    var right = parseVersion(b);
    var length = Math.max(left.length, right.length, 3);
    for (var i = 0; i < length; i++) {
      var x = left[i] || 0;
      var y = right[i] || 0;
      if (x !== y) return x < y ? -1 : 1;
    }
    return 0;
  }

  function validate(config, version) {
    if (!isPlainObject(config) || config.schema !== 1) {
      return { ok: false, fields: {}, reason: 'schema' };
    }
    if (version) {
      if (config.minVersion && compareVersions(version, config.minVersion) < 0) {
        return { ok: false, fields: {}, reason: 'minVersion' };
      }
      if (config.maxVersion && compareVersions(version, config.maxVersion) > 0) {
        return { ok: false, fields: {}, reason: 'maxVersion' };
      }
    }
    if (!isPlainObject(config.fields)) {
      return { ok: false, fields: {}, reason: 'fields' };
    }
    return { ok: true, fields: config.fields, reason: null };
  }

  function defaultStorage() {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      return chrome.storage.local;
    }
    return null;
  }

  function readCache(storage) {
    if (!storage || typeof storage.get !== 'function') return Promise.resolve(null);
    return Promise.resolve(storage.get(KEY)).then(function (result) {
      return result && typeof result === 'object' ? result[KEY] || null : null;
    });
  }

  function writeCache(storage, value) {
    if (!storage || typeof storage.set !== 'function') return Promise.resolve();
    var payload = {};
    payload[KEY] = value;
    return Promise.resolve(storage.set(payload));
  }

  function isFresh(cache, now) {
    return Boolean(cache) && typeof cache.checkedAt === 'number'
      && now - cache.checkedAt < MAX_AGE;
  }

  function isRetryGated(cache, now) {
    return Boolean(cache) && typeof cache.failedAt === 'number'
      && now - cache.failedAt < RETRY_AGE;
  }

  function loadConfig(options) {
    var opts = options || {};
    var url = opts.url || CONFIG_URL;
    var now = typeof opts.now === 'number' ? opts.now : Date.now();
    var version = opts.version;
    var storage = opts.storage || defaultStorage();
    var fetchImpl = opts.fetchImpl || (typeof fetch === 'function' ? fetch : null);

    return readCache(storage).then(function (cached) {
      if (isFresh(cached, now)) return cached;
      if (isRetryGated(cached, now)) return cached;
      if (typeof fetchImpl !== 'function') return cached || { fields: {}, reason: 'fetch' };

      return Promise.resolve()
        .then(function () { return fetchImpl(url, { credentials: 'omit' }); })
        .then(function (response) {
          if (response && response.ok === false) throw new Error('http ' + response.status);
          return response.json();
        })
        .then(function (config) {
          var result = validate(config, version);
          if (!result.ok) throw { reason: result.reason };
          var stored = { fields: result.fields, checkedAt: now, url: url };
          return writeCache(storage, stored).then(function () { return stored; });
        })
        .catch(function (error) {
          if (cached) {
            var failed = Object.assign({}, cached, { failedAt: now });
            return writeCache(storage, failed).then(function () { return failed; });
          }
          return { fields: {}, reason: error && error.reason ? error.reason : 'fetch' };
        });
    });
  }

  function applyFields(fields, target) {
    if (!isPlainObject(fields) || !target || typeof target.configure !== 'function') return 0;
    var applied = target.configure(fields);
    return typeof applied === 'number' ? applied : Object.keys(fields).length;
  }

  return {
    CONFIG_URL: CONFIG_URL,
    MAX_AGE: MAX_AGE,
    RETRY_AGE: RETRY_AGE,
    validate: validate,
    loadConfig: loadConfig,
    applyFields: applyFields,
  };
});
