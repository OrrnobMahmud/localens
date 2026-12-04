// Localens clean-room parser for the data Google Maps already sends to the page.
// It reads the payload structure directly; it does not call Google or any API.

(function (root) {
  'use strict';

  const fields = root.LocalensFields || (typeof require === 'function'
    ? (() => { try { return require('./fields.js'); } catch { return null; } })()
    : null);

  const clean = (value) => String(value == null ? '' : value)
    .replace(/[\uE000-\uF8FF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const str = (value) => (typeof value === 'string' ? clean(value) : '');
  const num = (value) => {
    const match = String(value == null ? '' : value).replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
    return match ? Number(match[0]) : null;
  };
  const list = (value) => (Array.isArray(value) ? value : []);

  // Remote-config overrides. A config maps a core field name to an explicit payload path
  // (array of indices), letting field locations be corrected without shipping a new build.
  const CORE_OVERRIDABLE = ['name', 'address', 'website', 'phone', 'rating', 'reviewCount', 'cid', 'placeId'];

  let overrides = Object.create(null);

  function pathValue(place, path) {
    let current = place;
    const keys = Array.isArray(path) ? path : String(path).split('.');
    for (const key of keys) {
      if (current == null) return undefined;
      current = current[typeof key === 'number' ? key : key];
    }
    return current;
  }

  function configure(map) {
    if (!map || typeof map !== 'object' || Array.isArray(map)) return 0;
    const next = Object.create(null);
    let count = 0;
    for (const key of Object.keys(map)) {
      if (!CORE_OVERRIDABLE.includes(key)) continue;
      const spec = map[key];
      const path = Array.isArray(spec) ? spec : (spec && Array.isArray(spec.path) ? spec.path : null);
      if (!path || !path.length) continue;
      next[key] = path;
      count += 1;
    }
    overrides = count ? next : Object.create(null);
    return count;
  }

  function coreRaw(place, name) {
    const path = overrides[name];
    return path ? pathValue(place, path) : undefined;
  }

  function parseAttributes(value) {
    const sections = [];
    const seen = new Set();
    const walk = (node) => {
      if (!Array.isArray(node)) return;
      if (node.length >= 3 && typeof node[0] === 'string' && typeof node[1] === 'string'
        && Array.isArray(node[2]) && Array.isArray(node[2][0])) {
        const items = node[2]
          .filter((item) => Array.isArray(item) && typeof item[1] === 'string')
          .map((item) => clean(item[1]))
          .filter((item) => item && item.length < 80);
        if (items.length) {
          const key = `${node[1]}|${items.join('|')}`;
          if (!seen.has(key)) {
            seen.add(key);
            sections.push({ title: clean(node[1]), items });
          }
        }
      }
      node.forEach(walk);
    };
    walk(value);
    return sections;
  }

  function parseServices(value) {
    const services = [];
    const seen = new Set();
    const walk = (node) => {
      if (!Array.isArray(node)) return;
      if (node.length === 2 && typeof node[0] === 'string' && typeof node[1] === 'string') {
        const name = clean(node[0]);
        if (name && name.length < 100 && !seen.has(name)) {
          seen.add(name);
          services.push({ name, description: clean(node[1]) });
        }
      }
      node.forEach(walk);
    };
    walk(value);
    return services.slice(0, 300);
  }

  function parseTopics(value) {
    const items = Array.isArray(value) && Array.isArray(value[0]) && Array.isArray(value[0][0])
      && typeof value[0][0][1] === 'string' ? value[0] : list(value);
    return items.map((item) => {
      if (!Array.isArray(item) || typeof item[1] !== 'string') return null;
      const count = Array.isArray(item[3]) ? num(item[3][4]) : null;
      return { label: clean(item[1]), count: count == null ? 0 : count };
    }).filter(Boolean);
  }

  function parseDistribution(value) {
    const counts = list(value).map((item) => num(item) || 0);
    if (counts.length < 5) return [];
    return counts.slice(0, 5).map((count, index) => ({ stars: index + 1, count })).reverse();
  }

  function parsePosts(value) {
    const posts = [];
    const seen = new Set();
    const walk = (node) => {
      if (!Array.isArray(node)) return;
      for (const item of node) {
        if (typeof item === 'string') {
          const text = clean(item);
          if (text.length > 60 && text.length < 900 && !/^https?:/i.test(text) && !seen.has(text)) {
            seen.add(text);
            posts.push({ text });
          }
        } else {
          walk(item);
        }
      }
    };
    walk(value);
    return posts.slice(0, 3);
  }

  function parseHours(value) {
    return list(value).map((row) => {
      if (!Array.isArray(row) || typeof row[0] !== 'string') return null;
      const slots = list(row[3]).map((slot) => (Array.isArray(slot) ? str(slot[0]) : '')).filter(Boolean);
      return { day: clean(row[0]), hours: slots.join(', ') };
    }).filter(Boolean);
  }

  function parsePopularTimes(value) {
    if (!Array.isArray(value)) return [];
    const days = value
      .filter((entry) => Array.isArray(entry) && Number.isInteger(entry[0]) && entry[0] >= 1 && entry[0] <= 7)
      .map((entry) => ({
        day: entry[0],
        hours: list(entry[1])
          .filter((item) => Array.isArray(item) && Number.isInteger(item[0]) && Number.isFinite(item[1]))
          .map((item) => ({
            hour: item[0],
            busy: Math.max(0, Math.min(100, item[1])),
            text: typeof item[2] === 'string' ? clean(item[2]) : '',
          })),
        peak: Array.isArray(entry[3]) && typeof entry[3][0] === 'string' ? clean(entry[3][0]) : '',
      }))
      .filter((entry) => entry.hours.some((hour) => hour.busy > 0));
    return days.sort((a, b) => a.day - b.day);
  }

  function parseHeaderImages(value) {
    if (!Array.isArray(value)) return [];
    const urls = [];
    for (const item of value) {
      const url = Array.isArray(item) && Array.isArray(item[6]) ? item[6][0] : null;
      if (typeof url === 'string' && /^https:\/\/lh\d\.googleusercontent\.com\//.test(url) && !urls.includes(url)) {
        urls.push(url);
      }
    }
    return urls.slice(0, 10);
  }

  function parseGallery(tabs, headerImages) {
    const images = Array.isArray(headerImages) ? [...headerImages] : [];
    const videos = [];
    let hasVideo = false;
    for (const tab of list(tabs)) {
      if (!Array.isArray(tab)) continue;
      const name = str(tab[2]);
      const isVideo = num(tab[12]) === 4 || /video/i.test(name);
      if (isVideo) hasVideo = true;
      for (const item of list(tab[3])) {
        if (!Array.isArray(item)) continue;
        const url = Array.isArray(item[6]) ? item[6][0] : null;
        if (typeof url === 'string' && /^https:\/\/lh\d\.googleusercontent\.com\//.test(url) && !images.includes(url)) {
          images.push(url);
        }
        if (!isVideo) continue;
        const thumb = typeof url === 'string' ? url : '';
        const streams = list(item[26] && item[26][1])
          .filter((stream) => Array.isArray(stream) && typeof stream[3] === 'string' && /^https:\/\/(lh\d\.googleusercontent\.com|.*googlevideo\.com)\//.test(stream[3]))
          .sort((a, b) => (num(a[1]) || 0) - (num(b[1]) || 0));
        if (streams.length || thumb) {
          videos.push({ thumb, src: streams.length ? streams[0][3] : '' });
        }
      }
    }
    return { images: images.slice(0, 12), hasVideo, videos: videos.slice(0, 4) };
  }

  function findString(value, pattern, depth = 0) {
    if (depth > 12) return '';
    if (typeof value === 'string') return pattern.test(value) ? value : '';
    if (Array.isArray(value)) {
      for (const item of value) {
        const found = findString(item, pattern, depth + 1);
        if (found) return found;
      }
    }
    return '';
  }

  function parsePlace(place) {
    if (!Array.isArray(place)) return null;
    const ov = (name, fallback) => {
      const raw = coreRaw(place, name);
      return raw === undefined ? fallback : raw;
    };
    const name = str(ov('name', place[11]));
    if (!name) return null;

    const photoLabel = findString(place[37], /\d[\d,]*\s+photos?/i);
    const photoCount = num(photoLabel);
    const peopleTypicallySpend = str(place[117] && place[117][0]);
    const owner = place[57];
    const headerImages = parseHeaderImages(place[37] && place[37][0]);
    const gallery = parseGallery(place[171] && place[171][0], headerImages);

    return {
      name,
      logo: str(place[157]) || str(place[122] && place[122][0] && place[122][0][1]),
      categories: list(place[13]).map(str).filter(Boolean),
      category: list(place[13]).map(str).filter(Boolean)[0] || '',
      address: str(ov('address', place[18])) || list(place[2]).map(str).filter(Boolean).join(', '),
      website: str(ov('website', place[7] && place[7][0])),
      phone: str(ov('phone', place[178] && place[178][0] && place[178][0][0])),
      rating: num(ov('rating', place[4] && place[4][7])),
      reviewCount: num(ov('reviewCount', place[4] && place[4][8])),
      cid: str(ov('cid', place[10])),
      placeId: str(ov('placeId', place[78])),
      kgId: fields ? fields.kgId(place) || str(place[181] && place[181][5]) : str(place[181] && place[181][5]),
      profileId: fields ? fields.profileId(place) : null,
      featureId: str(place[10]) || str(place[181] && place[181][6]),
      coords: Array.isArray(place[9]) ? { lat: num(place[9][2]), lng: num(place[9][3]) } : null,
      photoCount: Number.isFinite(photoCount) ? photoCount : null,
      attributes: parseAttributes(place[100]),
      services: parseServices(place[125]),
      reviewDistribution: parseDistribution(place[175] && place[175][3]),
      reviewTopics: parseTopics(place[153]),
      ownerPosts: parsePosts(place[122]),
      description: str(place[154] && place[154][0] && place[154][0][0])
        || str(place[154] && place[154][0]),
      hoursTable: parseHours(place[203] && place[203][0]),
      popularDays: parsePopularTimes(place[84] && place[84][0]),
      headerImages,
      gallery: gallery.images,
      hasVideo: gallery.hasVideo,
      videos: gallery.videos,
      peopleTypicallySpend,
      googleSummary: fields ? fields.googleSummary(place) : null,
      priceRange: fields ? fields.priceRange(place) : null,
      timezone: fields ? fields.timezone(place) : null,
      status: fields ? fields.status(place) : null,
      editLink: fields ? fields.editLink(place) : null,
      utmParams: fields ? fields.utmParams(place) : [],
      claimLink: fields ? fields.claimLink(place) : null,
      bookingLinks: fields ? fields.bookingLinks(place) : [],
      highlights: fields ? fields.highlights(place) : [],
      moreHours: fields ? fields.moreHours(place) : [],
      holidayHours: fields ? fields.holidayHours(place) : [],
      locationAreas: fields ? fields.locationAreas(place) : null,
      postDates: fields ? fields.postDates(place) : [],
      latestMedia: fields ? fields.latestMedia(place) : null,
      ratingCounts: fields ? fields.ratingCounts(place) : null,
      categoryIds: fields ? fields.categoryIds(place) : [],
      reviewsUrl: fields ? fields.reviewsUrl(place) : null,
      claimed: Boolean(owner && owner[1]),
      source: 'payload',
    };
  }

  function parseSearch(data) {
    if (!Array.isArray(data)) return null;
    const query = str(data[0]) || (Array.isArray(data[0]) ? str(data[0][0]) : '');
    const results = list(data[64]).map((entry) => parsePlace(entry && entry[1])).filter(Boolean);
    if (!results.length) return null;
    return { query, places: results };
  }

  function findPlaces(value, out = [], depth = 0) {
    if (depth > 14) return out;
    if (Array.isArray(value)) {
      if (value.length >= 100 && typeof value[11] === 'string' && typeof value[10] === 'string'
        && typeof value[78] === 'string' && value[10].startsWith('0x')) {
        const parsed = parsePlace(value);
        if (parsed && !out.some((place) => (place.cid && place.cid === parsed.cid) || place.name === parsed.name)) {
          out.push(parsed);
        }
        return out;
      }
      for (const item of value) findPlaces(item, out, depth + 1);
    }
    return out;
  }

  const api = { parsePlace, parseSearch, findPlaces, configure };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LocalensParser = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
