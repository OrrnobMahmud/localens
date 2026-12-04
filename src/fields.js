// Independent extractors for Google Maps place fields the main parser skips.
// Browser: window.LocalensFields. Node: module.exports.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LocalensFields = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var DAY = 86400000, WINDOW = 30, URL_RE = /^https:\/\/\S+$/;
  // Trailing fields of long place arrays live in an object keyed by (index + 1).
  function step(v, i) {
    if (v == null) return undefined;
    if (Array.isArray(v)) return v[i];
    if (typeof v === 'object') return v[i] != null ? v[i] : v[String(i + 1)];
    return undefined;
  }
  function at(v) {
    var cur = v;
    for (var k = 1; k < arguments.length; k++) { cur = step(cur, arguments[k]); if (cur == null) return undefined; }
    return cur;
  }
  function str(v) { return typeof v === 'string' && v.trim() ? v.trim() : null; }
  function fin(v) { return typeof v === 'number' && isFinite(v) ? v : null; }
  function list(v) { return Array.isArray(v) ? v : []; }
  function findString(node, test, depth) {
    depth = depth || 0;
    if (depth > 12 || node == null) return null;
    if (typeof node === 'string') return test(node) ? node : null;
    var vals = Array.isArray(node) ? node : typeof node === 'object' ? Object.keys(node).map(function (k) { return node[k]; }) : [];
    for (var i = 0; i < vals.length; i++) { var hit = findString(vals[i], test, depth + 1); if (hit) return hit; }
    return null;
  }
  function findUrl(node) { return findString(node, function (s) { return URL_RE.test(s); }); }
  var CLOSED = [{ label: 'Permanently closed', tone: 'closed', re: /^permanently closed$/i },
    { label: 'Temporarily closed', tone: 'temporary', re: /^temporarily closed$/i }];
  function googleSummary(place) {
    var v = at(place, 32);
    if (!Array.isArray(v)) return null;
    var short = str(at(v, 0, 1)), long = str(at(v, 1, 1));
    return short || long ? { short: short, long: long } : null;
  }
  function priceRange(place) { return str(at(place, 4, 2)); }
  function profileId(place) { return str(at(place, 181, 5)); }
  function kgId(place) { return str(at(place, 89)); }
  function timezone(place) { return str(at(place, 30)); }
  function status(place) {
    var hit = findString(place, function (s) { return CLOSED.some(function (c) { return c.re.test(s.trim()); }); });
    if (!hit) return null;
    for (var i = 0; i < CLOSED.length; i++) if (CLOSED[i].re.test(hit.trim())) return { label: CLOSED[i].label, tone: CLOSED[i].tone };
    return null;
  }
  function editLink(place) {
    var re = /^https:\/\/www\.google\.com\/local\/place\/rap\/edit/;
    return findString(at(place, 49), function (s) { return re.test(s); }) || findString(place, function (s) { return re.test(s); });
  }
  function decode(v) { try { return decodeURIComponent(v); } catch (e) { return v; } }
  function utmParams(place) {
    var url = str(at(place, 7, 0));
    if (!url) return [];
    var q = url.indexOf('?');
    if (q < 0) return [];
    var query = url.slice(q + 1), hash = query.indexOf('#');
    if (hash >= 0) query = query.slice(0, hash);
    if (!query) return [];
    var parts = query.split('&'), out = [];
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i];
      if (!part) continue;
      var eq = part.indexOf('=');
      var key = decode(eq < 0 ? part : part.slice(0, eq));
      if (!/^utm_/i.test(key)) continue;
      out.push({ key: key, value: eq < 0 ? '' : decode(part.slice(eq + 1).replace(/\+/g, ' ')) });
    }
    return out;
  }
  function isClaimUrl(s) {
    return URL_RE.test(s) && /claim|business\.google\.com|\/local\/place\/rap\//i.test(s);
  }
  function claimLink(place) {
    return findString(at(place, 49), isClaimUrl) || findString(place, isClaimUrl) || null;
  }
  function labelOf(entry, url) {
    var direct = str(at(entry, 0));
    if (direct && direct !== url) return direct;
    return str(findString(entry, function (s) { return s.trim() !== url && !URL_RE.test(s); }));
  }
  function bookingLinks(place) {
    var v = at(place, 75), out = [];
    if (!Array.isArray(v)) return out;
    for (var i = 0; i < v.length; i++) { var url = findUrl(v[i]); if (url) out.push({ label: labelOf(v[i], url), url: url }); }
    return out;
  }
  function highlights(place) {
    var v = at(place, 120, 4), out = [];
    if (!Array.isArray(v)) return out;
    for (var i = 0; i < v.length; i++) {
      var g = v[i];
      if (!Array.isArray(g)) continue;
      var items = [], raw = list(g[1]);
      for (var j = 0; j < raw.length; j++) {
        var it = raw[j], name = Array.isArray(it) ? str(it[4]) : null;
        if (name) items.push({ name: name, thumb: str(at(it, 6, 0)) });
      }
      if (items.length) out.push({ group: str(g[0]), items: items });
    }
    return out;
  }
  function moreHours(place) {
    var v = at(place, 118), out = [];
    if (!Array.isArray(v)) return out;
    for (var i = 0; i < v.length; i++) { var e = v[i], label = Array.isArray(e) ? str(e[0]) : null; if (label) out.push({ label: label, days: list(e[3]) }); }
    return out;
  }
  function holidayHours(place) {
    var days = list(at(place, 203, 0)), out = [];
    for (var i = 0; i < days.length; i++) {
      var d = days[i];
      if (!Array.isArray(d)) continue;
      var special = d[4] === 1, h = Array.isArray(d[6]) ? d[6] : null;
      if (!special && !h) continue;
      out.push({ date: Array.isArray(d[2]) ? d[2].slice(0, 3) : null, note: str(h && h[0]) || str(h && h[1]), source: h ? (h[2] === 1 ? 'business' : 'google') : 'special' });
    }
    return out;
  }
  function areaKind(k) {
    return k >= 0.99 ? 'neighborhood' : k === 0.9 ? 'city' : k === 0.82 ? 'county' : k === 0.83 ? 'district' : k === 0.81 ? 'state' : k === 0.5 ? 'country' : null;
  }
  function locationAreas(place) {
    var raw = list(at(place, 245, 0)), areas = [], here = [], rows = list(at(place, 204, 0));
    for (var i = 0; i < raw.length; i++) {
      var a = raw[i], nm = Array.isArray(a) ? str(at(a, 2, 0, 0)) : null;
      if (nm) areas.push({ name: nm, kind: areaKind(fin(a[1])) });
    }
    for (var j = 0; j < rows.length; j++) {
      var q = Array.isArray(rows[j]) ? rows[j][1] : null, name = Array.isArray(q) ? str(q[1]) : null;
      if (name) here.push({ name: name, featureId: str(at(q, 0, 0)) });
    }
    var located = str(at(place, 134, 0, 0, 0));
    return { locatedIn: located ? { name: located } : null, atThisPlace: here, areas: areas };
  }
  function postDates(place, now) {
    var posts = at(place, 122, 1), out = [];
    if (!Array.isArray(posts)) return out;
    var t = typeof now === 'number' ? now : Date.now();
    for (var i = 0; i < posts.length; i++) {
      var p = posts[i];
      if (!Array.isArray(p) || !Array.isArray(p[2])) continue;
      var published = fin(p[2][0]);
      if (published == null) continue;
      out.push({ published: published, expires: fin(p[2][1]), recent: published * 1000 >= t - WINDOW * DAY });
    }
    return out;
  }
  function latestMedia(place) {
    var tabs = at(place, 171, 0), tab = null;
    if (!Array.isArray(tabs)) return null;
    for (var i = 0; i < tabs.length; i++) if (Array.isArray(tabs[i]) && str(tabs[i][2]) === 'Latest') { tab = tabs[i]; break; }
    if (!tab) return null;
    var items = list(tab[3]);
    if (!items.length) return null;
    var dateOf = function (it) {
      var d = at(it, 21, 6, 8);
      if (!Array.isArray(d) || d.length < 3 || !d.slice(0, 3).every(Number.isInteger)) return null;
      return Date.UTC(d[0], d[1] - 1, d[2], Number.isInteger(d[3]) ? d[3] : 0);
    };
    var newest = null;
    for (var j = 0; j < items.length; j++) { var t = dateOf(items[j]); if (t != null && (newest == null || t > newest)) newest = t; }
    return { thumb: str(at(items[0], 6, 0)), time: dateOf(items[0]), newest: newest };
  }
  function ratingCounts(place) {
    var v = at(place, 175, 3);
    if (!Array.isArray(v) || v.length !== 5) return null;
    for (var i = 0; i < v.length; i++) if (!Number.isInteger(v[i]) || v[i] < 0) return null;
    return v.slice();
  }
  function categoryIds(place) {
    var rows = at(place, 76);
    if (!Array.isArray(rows)) return [];
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      var id = str(Array.isArray(rows[i]) ? rows[i][0] : rows[i]);
      if (id) out.push(id);
    }
    return out;
  }
  function reviewsUrl(place) {
    return str(at(place, 4, 3, 0)) || findString(place, function (s) { return /search\.google\.com\/local\/reviews/i.test(s); });
  }
  return {
    googleSummary: googleSummary, priceRange: priceRange, profileId: profileId, kgId: kgId, timezone: timezone, status: status, editLink: editLink, utmParams: utmParams, claimLink: claimLink, bookingLinks: bookingLinks, highlights: highlights, moreHours: moreHours, holidayHours: holidayHours, locationAreas: locationAreas, postDates: postDates, latestMedia: latestMedia, ratingCounts: ratingCounts, categoryIds: categoryIds, reviewsUrl: reviewsUrl
  };
});
