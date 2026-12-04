// Localens clean-room competitor comparison helpers.
// Compares a place against competitor places parsed by src/parser.js.
// Defensive: tolerates null/partial input and never throws.

(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.LocalensCompetitors = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const arr = (v) => (Array.isArray(v) ? v : []);
  const txt = (v) => (typeof v === 'string' ? v.trim() : '');
  const num = (v) => {
    if (typeof v === 'number' && isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '') { const n = Number(v.replace(/,/g, '').trim()); return isFinite(n) ? n : null; }
    return null;
  };
  const uniq = (a) => Array.from(new Set(a));
  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const clean = (list) => arr(list).map(txt).filter(Boolean);

  const categories = (p) => {
    const c = clean(p && p.categories);
    const single = txt(p && p.category);
    return c.length ? c : (single ? [single] : []);
  };
  const services = (p) => arr(p && p.services).map((s) => txt(s && s.name)).filter(Boolean);
  const attributes = (p) => {
    const out = [];
    for (const s of arr(p && p.attributes)) {
      const g = txt(s && s.title);
      for (const i of arr(s && s.items)) { const n = txt(i); if (n) out.push({ group: g, name: n }); }
    }
    return out;
  };

  const tally = (competitors, pick) => {
    const counts = new Map();
    for (const c of arr(competitors)) {
      const seen = new Set();
      for (const n of pick(c)) { if (!n || seen.has(n)) continue; seen.add(n); counts.set(n, (counts.get(n) || 0) + 1); }
    }
    return counts;
  };
  const order = (a, b) => (b.count - a.count)
    || String(a.group || a.name).localeCompare(String(b.group || b.name))
    || String(a.name).localeCompare(String(b.name));

  function nameGap(competitors, own, pick) {
    const counts = tally(competitors, pick);
    const ownList = uniq(own);
    const ownSet = new Set(ownList);
    const missing = [];
    const using = [];
    for (const [name, count] of counts) if (count >= 2 && !ownSet.has(name)) missing.push({ name, count });
    for (const name of ownList) using.push({ name, count: counts.get(name) || 0 });
    missing.sort(order);
    using.sort(order);
    return { missing, using };
  }
  const categoryGap = (place, competitors) => nameGap(competitors, categories(place), categories);
  const serviceGap = (place, competitors) => nameGap(competitors, services(place), services);

  function attributeGap(place, competitors) {
    const counts = new Map();
    for (const c of arr(competitors)) {
      const seen = new Set();
      for (const a of attributes(c)) {
        const k = a.group + '\u0000' + a.name;
        if (seen.has(k)) continue;
        seen.add(k);
        const e = counts.get(k) || { group: a.group, name: a.name, count: 0 };
        e.count += 1;
        counts.set(k, e);
      }
    }
    const ownSet = new Set(attributes(place).map((a) => a.group + '\u0000' + a.name));
    const missing = [];
    for (const [k, e] of counts) if (e.count >= 2 && !ownSet.has(k)) missing.push(e);
    missing.sort(order);
    return { missing };
  }

  const clock = (h, m, p) => {
    const b = h % 12;
    if (/pm/i.test(p || '')) return b + 12 + m / 60;
    if (/am/i.test(p || '')) return b + m / 60;
    return h + m / 60;
  };
  function parseHoursString(value) {
    const text = txt(value);
    if (!text) return null;
    if (/24\s*hours?|open\s*24|24\s*\/\s*7/i.test(text)) return 24;
    if (/^closed\b/i.test(text)) return 0;
    const re = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:[-–—]|to)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/gi;
    let total = 0;
    let matched = false;
    let m;
    while ((m = re.exec(text)) !== null) {
      matched = true;
      const s = clock(Number(m[1]), m[2] ? Number(m[2]) : 0, m[3]);
      let e = clock(Number(m[4]), m[5] ? Number(m[5]) : 0, m[6] || m[3]);
      if (e <= s) e += 24;
      total += Math.max(0, e - s);
    }
    return matched ? total : 0;
  }
  function weeklyHours(place) {
    const rows = arr(place && place.hoursTable);
    if (!rows.length) return null;
    let total = 0;
    let any = false;
    for (const row of rows) { const v = parseHoursString(row && row.hours); if (v != null) { total += v; any = true; } }
    return any ? total : null;
  }
  function hoursGap(place, competitors, fn) {
    const calc = typeof fn === 'function' ? fn : weeklyHours;
    const compute = (p) => { try { return num(calc(p)); } catch (e) { return null; } };
    const own = compute(place);
    const average = mean(arr(competitors).map(compute).filter((v) => v != null));
    const diff = own != null && average != null ? own - average : null;
    return { average, own, diff, longer: diff != null && diff > 0, shorter: diff != null && diff < 0 };
  }
  function ratingGap(place, competitors) {
    const average = mean(arr(competitors).map((c) => num(c && c.rating)).filter((v) => v != null));
    const own = num(place && place.rating);
    const diff = own != null && average != null ? own - average : null;
    const reviews = num(place && place.reviewCount);
    let reviewsNeeded = null;
    if (own != null && average != null && reviews != null && average > own && average < 5) {
      reviewsNeeded = Math.ceil((reviews * (average - own)) / (5 - average));
    }
    return { average, own, diff, reviewsNeeded };
  }
  function photoGap(place, competitors) {
    const average = mean(arr(competitors).map((c) => num(c && c.photoCount)).filter((v) => v != null));
    const own = num(place && place.photoCount);
    return { average, own, diff: own != null && average != null ? own - average : null };
  }

  const raw = { categoryGap, serviceGap, attributeGap, hoursGap, ratingGap, photoGap };
  const fallback = {
    categoryGap: { missing: [], using: [] },
    serviceGap: { missing: [], using: [] },
    attributeGap: { missing: [] },
    hoursGap: { average: null, own: null, diff: null, longer: false, shorter: false },
    ratingGap: { average: null, own: null, diff: null, reviewsNeeded: null },
    photoGap: { average: null, own: null, diff: null },
  };
  const api = {};
  for (const key of Object.keys(raw)) {
    api[key] = (...args) => { try { return raw[key](...args); } catch (e) { return fallback[key]; } };
  }
  api.summary = (place, competitors) => ({
    categories: api.categoryGap(place, competitors),
    services: api.serviceGap(place, competitors),
    attributes: api.attributeGap(place, competitors),
    hours: api.hoursGap(place, competitors),
    rating: api.ratingGap(place, competitors),
    photos: api.photoGap(place, competitors),
  });
  api.weeklyHours = weeklyHours;
  api.parseHoursString = parseHoursString;
  return api;
});
