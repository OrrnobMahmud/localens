// Localens content script: reads the visible Google Maps listing and renders the audit panel.
// Clean-room implementation. No third-party extension code, no paid API, no remote service.

(function () {
  'use strict';

  const A = window.LocalensAudit;
  const P = window.LocalensParser;
  const Parity = window.LocalensParity;
  const Competitors = window.LocalensCompetitors;
  const BRAND = window.LOCALENS || {
    name: 'Localens',
    tagline: 'See what Google sees.',
    site: 'https://orrnobmahmudseo.com/',
  };

  const HOST_ID = 'localens-root';
  const BRIDGE_SOURCE = 'localens-page';
  const state = { place: null, result: null, signature: '', minimized: false, dismissedFor: '', search: null, hiddenPlace: null, hiddenSearch: null, scanning: false, tab: 'listing', closed: false, closedFor: '', reviewShow: false, panelPos: null, panelSize: null, searchAll: false };
  let host = null;
  let shadow = null;
  let autoOpen = true;
  let enabled = true;
  let reviewState = null;
  let hintDismissed = false;

  const clean = (value) => String(value == null ? '' : value)
    .replace(/[\uE000-\uF8FF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const text = (el) => clean(el && (el.textContent || el.innerText));
  const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));

  const number = (value) => {
    const match = String(value == null ? '' : value).replace(/,/g, '').match(/\d+(?:\.\d+)?/);
    return match ? Number(match[0]) : null;
  };

  function utmParamsText(value) {
    if (!value) return '';
    if (Array.isArray(value)) {
      return value.map((item) => {
        if (item && typeof item === 'object') {
          if (item.key != null) return `${item.key}=${item.value == null ? '' : item.value}`;
          return Object.entries(item).map(([key, val]) => `${key}=${val == null ? '' : val}`).join('&');
        }
        return String(item);
      }).filter(Boolean).join(', ');
    }
    if (typeof value === 'object') {
      return Object.entries(value).map(([key, val]) => `${key}=${val == null ? '' : val}`).join(', ');
    }
    return String(value);
  }

  const labelled = (prefix) => {
    const el = document.querySelector(`[aria-label^="${prefix}"]`);
    return el ? clean((el.getAttribute('aria-label') || '').slice(prefix.length)) : '';
  };

  function reviewDistribution() {
    const found = new Map();
    for (const el of document.querySelectorAll('[aria-label*="stars,"]')) {
      const match = clean(el.getAttribute('aria-label')).match(/^(\d) stars?, ([\d,]+) reviews?/i);
      if (!match) continue;
      const stars = Number(match[1]);
      const count = number(match[2]) || 0;
      if (!found.has(stars) || found.get(stars) < count) found.set(stars, count);
    }
    return [5, 4, 3, 2, 1]
      .filter((stars) => found.has(stars))
      .map((stars) => ({ stars, count: found.get(stars) }));
  }

  function reviewTopics() {
    const topics = [];
    for (const el of document.querySelectorAll('[role="radio"]')) {
      const label = clean(el.getAttribute('aria-label') || el.textContent);
      const match = label.match(/^(.+?), mentioned in ([\d,]+) reviews?$/i);
      if (!match) continue;
      const topic = { label: clean(match[1]), count: number(match[2]) || 0 };
      if (!topics.some((item) => item.label === topic.label)) topics.push(topic);
    }
    return topics.slice(0, 12);
  }

  function reviewQuotes() {
    const quotes = [];
    for (const el of document.querySelectorAll('button, div')) {
      const value = text(el);
      if (value.length < 18 || value.length > 220) continue;
      if (!/^".+"$/.test(value)) continue;
      if (!quotes.includes(value)) quotes.push(value);
      if (quotes.length >= 3) break;
    }
    return quotes;
  }

  function ownerPost() {
    for (const button of document.querySelectorAll('button')) {
      const value = text(button);
      if (value.length < 50 || !/Learn more/i.test(value)) continue;
      const match = value.match(/^(.*?)\s+(\d+\s+(?:hour|day|week|month)s?\s+ago)\s+Learn more$/i);
      if (match) return { text: clean(match[1]), when: match[2] };
    }
    return null;
  }

  function photoInfo() {
    const heading = [...document.querySelectorAll('h2')]
      .find((el) => /photos\s*&\s*videos/i.test(text(el)));
    if (!heading) return { tabs: [], hasVideos: false };
    const allowed = /^(all|latest|videos?|exterior|inside|bathroom|by owner|street view)/i;
    let node = heading.parentElement;
    for (let i = 0; i < 4 && node; i += 1) {
      const tabs = [...new Set([...node.querySelectorAll('button')].map(text))]
        .filter((value) => value && value.length < 40 && allowed.test(value));
      if (tabs.length) return { tabs: tabs.slice(0, 8), hasVideos: tabs.some((value) => /^videos?/i.test(value)) };
      node = node.parentElement;
    }
    return { tabs: [], hasVideos: false };
  }

  function popularTimes() {
    const heading = [...document.querySelectorAll('h2')].find((el) => /popular times/i.test(text(el)));
    if (!heading) return '';
    let node = heading.parentElement;
    for (let i = 0; i < 4 && node; i += 1) {
      const value = text(node).replace(/^Popular times\s*/i, '').trim();
      if (value.length > 15 && value.length < 500) return value;
      node = node.parentElement;
    }
    return '';
  }

  function aboutSections() {
    const region = document.querySelector('[role="region"][aria-label^="About"]')
      || document.querySelector('[aria-label^="About"]');
    if (!region) return null;
    const sections = [];
    for (const heading of region.querySelectorAll('h2')) {
      const title = text(heading);
      if (!title) continue;
      const container = heading.parentElement || heading;
      const items = [];
      const lis = [...container.querySelectorAll('li')];
      const candidates = lis.length ? lis : [...container.querySelectorAll('[aria-label]')];
      for (const el of candidates) {
        const value = clean(el.querySelector('[aria-label]')?.getAttribute('aria-label')
          || el.getAttribute('aria-label') || text(el));
        if (value && value.length < 80 && !items.includes(value) && value !== title) items.push(value);
      }
      if (items.length) sections.push({ title, items: items.slice(0, 30) });
    }
    const paragraphs = [...region.querySelectorAll('p')].map(text)
      .filter((value) => value.length > 35);
    return { sections, description: paragraphs[0] || '' };
  }

  let aboutCache = { key: '', data: null };

  async function scanAbout() {
    if (state.scanning || !state.place || !state.result) return;
    const place = state.place;
    state.scanning = true;
    try {
      const aboutTab = [...document.querySelectorAll('[role="tab"]')]
        .find((tab) => /about/i.test(text(tab)));
      const overviewTab = [...document.querySelectorAll('[role="tab"]')]
        .find((tab) => /overview/i.test(text(tab)) && tab !== aboutTab);
      if (!aboutTab) return;
      const wasOnAbout = aboutTab.getAttribute('aria-selected') === 'true';
      if (!wasOnAbout) {
        aboutTab.click();
        await new Promise((done) => setTimeout(done, 1300));
      }
      const data = aboutSections();
      if (!wasOnAbout && overviewTab) overviewTab.click();
      if (data) {
        place.aboutSections = data.sections;
        place.description = data.description;
        place.aboutScanned = true;
        aboutCache = { key: place.cid || place.name, data };
        state.place = place;
        state.result = A.audit(place);
        state.signature = signature(place);
        render();
      }
    } finally {
      state.scanning = false;
    }
  }

  function isPlacePage() {
    return /\/maps\/place\//.test(location.pathname + location.search) || /\/maps\/place\//.test(location.href);
  }

  function isSearchPage() {
    return /\/maps\/search\//.test(location.pathname + location.href) && !isPlacePage();
  }

  function coordsFromUrl(url) {
    const match = String(url || '').match(/!3d(-?[\d.]+)!4d(-?[\d.]+)/);
    if (match) return { lat: Number(match[1]), lng: Number(match[2]) };
    const at = String(url || '').match(/@(-?[\d.]+),(-?[\d.]+)/);
    return at ? { lat: Number(at[1]), lng: Number(at[2]) } : null;
  }

  function distanceKm(a, b) {
    if (!a || !b) return null;
    const rad = (value) => value * Math.PI / 180;
    const dLat = rad(b.lat - a.lat);
    const dLng = rad(b.lng - a.lng);
    const value = Math.sin(dLat / 2) ** 2
      + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(value));
  }

  function scrapeSearch() {
    if (!isSearchPage()) return null;
    const query = clean(document.querySelector('input#searchboxinput')?.value
      || decodeURIComponent((location.pathname.split('/maps/search/')[1] || '').split('/')[0]).replace(/\+/g, ' '));
    const center = coordsFromUrl(location.href);
    const articles = [...new Set([...document.querySelectorAll('article, [role="article"]')])];
    const rows = [];
    const adNames = [];
    const ads = articles.filter((article) => /Sponsored/i.test(article.textContent || '')).length;

    for (const article of articles) {
      const link = article.querySelector('a[href*="/maps/place/"]');
      if (!link) continue;
      const name = clean(link.getAttribute('aria-label') || text(link));
      if (!name) continue;
      if (/Sponsored/i.test(article.innerText || '')) { adNames.push(name); continue; }

      const labelEl = article.querySelector('[aria-label*="stars"], img[alt*="stars"]');
      const label = clean((labelEl && (labelEl.getAttribute('aria-label') || labelEl.getAttribute('alt'))) || '');
      let rating = null;
      let reviewCount = null;
      let match = label.match(/([\d.]+) stars?\s*([\d,]+)?\s*reviews?/i);
      if (match) {
        rating = Number(match[1]);
        reviewCount = match[2] ? number(match[2]) : null;
      } else {
        match = label.match(/([\d.]+) stars?/i);
        rating = match ? Number(match[1]) : null;
      }
      if (reviewCount == null) {
        const reviewEl = article.querySelector('[aria-label*="reviews"], img[alt*="reviews"]');
        const reviewLabel = clean((reviewEl && (reviewEl.getAttribute('aria-label') || reviewEl.getAttribute('alt'))) || '');
        reviewCount = number(reviewLabel);
      }

      const placeLine = [...article.querySelectorAll('div, span')]
        .map((el) => clean(el.textContent))
        .filter((value) => /^[^·]+\s·\s/.test(value)
          && value.length < 70
          && !value.includes(name)
          && !/(open|closed|closes|opens|website|directions|book online|sponsored|reviews?)/i.test(value))
        .sort((a, b) => a.length - b.length)[0] || '';
      const parts = placeLine.split('·').map(clean);
      const category = parts[0] || '';
      const address = parts.slice(1).join(' · ');
      const quote = [...article.querySelectorAll('div, span')]
        .map((el) => clean(el.textContent))
        .find((value) => /^".+"$/.test(value) && value.length < 220) || '';
      const coords = coordsFromUrl(link.href);
      rows.push({
        rank: rows.length + 1,
        name,
        rating,
        reviewCount,
        category,
        address,
        distance: distanceKm(center, coords),
        cid: (link.href.match(/0x[0-9a-f]+:0x[0-9a-f]+/i) || [])[0] || null,
        placeId: (link.href.match(/!19s([A-Za-z0-9_-]+)/) || [])[1] || '',
        quote,
        serviceArea: /service area/i.test(article.innerText || ''),
      });
    }

    if (!rows.length) return null;
    const rated = rows.filter((row) => Number.isFinite(row.rating));
    const reviewed = rows.filter((row) => Number.isFinite(row.reviewCount));
    const distances = rows.filter((row) => Number.isFinite(row.distance));
    const counts = new Map();
    rows.forEach((row) => {
      if (!row.category) return;
      counts.set(row.category, (counts.get(row.category) || 0) + 1);
    });

    return {
      query,
      url: location.href,
      center,
      rows,
      ads,
      adNames,
      averageRating: rated.length ? rated.reduce((sum, row) => sum + row.rating, 0) / rated.length : null,
      averageReviews: reviewed.length ? Math.round(reviewed.reduce((sum, row) => sum + row.reviewCount, 0) / reviewed.length) : null,
      averageDistance: distances.length ? distances.reduce((sum, row) => sum + row.distance, 0) / distances.length : null,
      serviceArea: rows.filter((row) => row.serviceArea).length,
      categories: [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([label, count]) => ({ label, count })),
      scrapedAt: new Date().toISOString(),
    };
  }

  function scrape() {
    if (!isPlacePage()) return null;
    const addressEl = document.querySelector('button[aria-label^="Address:"]');
    const nameEl = (() => {
      if (addressEl) {
        let node = addressEl;
        for (let i = 0; i < 10 && node; i += 1) {
          const heading = [...node.querySelectorAll('h1')]
            .find((el) => text(el) && !/^Results$/i.test(text(el)));
          if (heading) return heading;
          node = node.parentElement;
        }
      }
      return [...document.querySelectorAll('h1')]
        .find((el) => text(el) && !/^Results$/i.test(text(el))) || null;
    })();
    const name = text(nameEl);
    if (!name) return null;

    const websiteEl = document.querySelector('a[aria-label^="Website:"]');
    const phoneEl = document.querySelector('button[aria-label^="Phone:"]');
    const categoryEl = document.querySelector('button[jsaction*=".category"]');
    const ratingEl = [...document.querySelectorAll('[aria-label]')]
      .find((el) => /^[\d.]+ stars?$/i.test(clean(el.getAttribute('aria-label'))));
    const reviewsEl = [...document.querySelectorAll('[aria-label]')]
      .find((el) => /^[\d,]+ reviews?$/i.test(clean(el.getAttribute('aria-label'))));
    const hoursIcon = document.querySelector('[aria-label="Hours"]');
    const hoursEl = hoursIcon && hoursIcon.closest('button');
    const hoursCell = document.querySelector('td[aria-label*="Open 24"], td[aria-label*="Closed"], td[aria-label*="Opens"]');

    const rating = ratingEl ? number(ratingEl.getAttribute('aria-label')) : null;
    const reviewCount = reviewsEl ? number(reviewsEl.getAttribute('aria-label')) : null;
    const hours = hoursEl
      ? text(hoursEl).replace(/Show open hours.*$/i, '').replace(/^Hours\s*/i, '').trim()
      : (hoursCell ? clean(hoursCell.getAttribute('aria-label')) : '');

    const hasPhotos = [...document.querySelectorAll('button')]
      .some((button) => /see photos/i.test(button.textContent || ''));

    const body = document.body ? document.body.innerText : '';
    const claimed = /claim this business/i.test(body) ? false : (/claimed/i.test(body) ? true : null);

    const cidMatch = location.href.match(/0x[0-9a-f]+:0x[0-9a-f]+/i);
    const placeIdMatch = location.href.match(/!19s([A-Za-z0-9_-]+)/)
      || (document.querySelector('a[href*="placeid="]')?.href.match(/[?&]placeid=([^&]+)/) || null);
    const cidValue = cidMatch ? cidMatch[0] : null;
    const searchRow = state.search && Array.isArray(state.search.rows)
      ? state.search.rows.find((row) => (cidValue && row.cid === cidValue) || row.name === name)
      : null;
    const placeIdValue = placeIdMatch ? placeIdMatch[1] : (searchRow ? searchRow.placeId : '');
    const website = websiteEl ? websiteEl.href : '';
    const bookingEl = [...document.querySelectorAll('a')]
      .find((el) => /book online|open booking link/i.test(`${text(el)} ${el.getAttribute('aria-label') || ''}`));
    const plusEl = document.querySelector('button[aria-label^="Plus code:"]');
    const photos = photoInfo();
    const aboutKey = cidMatch ? cidMatch[0] : name;
    const cachedAbout = aboutCache.key === aboutKey ? aboutCache.data : null;

    return {
      name,
      category: text(categoryEl),
      address: addressEl ? clean((addressEl.getAttribute('aria-label') || '').replace(/^Address:\s*/i, '')) : '',
      website,
      phone: phoneEl ? clean((phoneEl.getAttribute('aria-label') || '').replace(/^Phone:\s*/i, '')) : '',
      hours,
      rating,
      reviewCount,
      hasPhotos,
      claimed,
      cid: cidValue,
      placeId: placeIdValue,
      serviceArea: /Service area/i.test(body),
      bookingUrl: bookingEl ? bookingEl.href : '',
      plusCode: plusEl ? clean((plusEl.getAttribute('aria-label') || '').replace(/^Plus code:\s*/i, '')) : '',
      utm: /[?&]utm_/i.test(website),
      reviewDistribution: reviewDistribution(),
      reviewTopics: reviewTopics(),
      reviewQuotes: reviewQuotes(),
      ownerPost: ownerPost(),
      photoTabs: photos.tabs,
      hasVideos: photos.hasVideos,
      popularTimes: popularTimes(),
      aboutSections: cachedAbout ? cachedAbout.sections : [],
      description: cachedAbout ? cachedAbout.description : '',
      aboutScanned: Boolean(cachedAbout),
      url: location.href,
      scrapedAt: new Date().toISOString(),
    };
  }

  function mergePlace(dom, hidden) {
    if (!hidden) return dom;
    const attributes = (hidden.attributes && hidden.attributes.length) ? hidden.attributes : (dom.aboutSections || []);
    const services = hidden.services || [];
    const distribution = (hidden.reviewDistribution && hidden.reviewDistribution.length)
      ? hidden.reviewDistribution : (dom.reviewDistribution || []);
    const topics = (hidden.reviewTopics && hidden.reviewTopics.length)
      ? hidden.reviewTopics : (dom.reviewTopics || []);
    const hoursTable = hidden.hoursTable || [];
    const ownerPost = hidden.ownerPosts && hidden.ownerPosts.length
      ? { text: hidden.ownerPosts[0].text, when: dom.ownerPost ? dom.ownerPost.when : '' }
      : dom.ownerPost;
    return {
      ...dom,
      name: hidden.name || dom.name,
      logo: hidden.logo || dom.logo || '',
      category: hidden.category || dom.category,
      categories: hidden.categories && hidden.categories.length ? hidden.categories : dom.categories,
      address: hidden.address || dom.address,
      website: hidden.website || dom.website,
      phone: hidden.phone || dom.phone,
      hours: dom.hours || (hoursTable[0] && hoursTable[0].hours) || '',
      hoursTable,
      rating: hidden.rating == null ? dom.rating : hidden.rating,
      reviewCount: hidden.reviewCount == null ? dom.reviewCount : hidden.reviewCount,
      cid: hidden.cid || dom.cid,
      placeId: hidden.placeId || dom.placeId,
      kgId: hidden.kgId || '',
      featureId: hidden.featureId || '',
      photoCount: hidden.photoCount == null ? dom.photoCount : hidden.photoCount,
      hasPhotos: hidden.photoCount ? true : dom.hasPhotos,
      services,
      attributes,
      aboutSections: attributes,
      description: hidden.description || dom.description,
      aboutScanned: attributes.length > 0 || services.length > 0 || Boolean(hidden.description) || dom.aboutScanned,
      reviewDistribution: distribution,
      reviewTopics: topics,
      ownerPost,
      ownerPosts: hidden.ownerPosts || [],
      peopleTypicallySpend: hidden.peopleTypicallySpend || dom.peopleTypicallySpend || '',
      popularDays: hidden.popularDays || dom.popularDays || [],
      headerImages: hidden.headerImages || dom.headerImages || [],
      gallery: hidden.gallery || dom.gallery || [],
      hasVideo: hidden.hasVideo || dom.hasVideo || false,
      videos: hidden.videos || dom.videos || [],
      googleSummary: hidden.googleSummary || dom.googleSummary || null,
      priceRange: hidden.priceRange || dom.priceRange || '',
      timezone: hidden.timezone || dom.timezone || '',
      status: hidden.status || dom.status || null,
      editLink: hidden.editLink || dom.editLink || '',
      bookingLinks: hidden.bookingLinks && hidden.bookingLinks.length ? hidden.bookingLinks : (dom.bookingLinks || []),
      highlights: hidden.highlights && hidden.highlights.length ? hidden.highlights : (dom.highlights || []),
      moreHours: hidden.moreHours && hidden.moreHours.length ? hidden.moreHours : (dom.moreHours || []),
      holidayHours: hidden.holidayHours && hidden.holidayHours.length ? hidden.holidayHours : (dom.holidayHours || []),
      locationAreas: hidden.locationAreas || dom.locationAreas || null,
      postDates: hidden.postDates && hidden.postDates.length ? hidden.postDates : (dom.postDates || []),
      latestMedia: hidden.latestMedia || dom.latestMedia || null,
      ratingCounts: hidden.ratingCounts || dom.ratingCounts || null,
      claimed: hidden.claimed == null ? dom.claimed : hidden.claimed,
      utm: hidden.website ? /[?&]utm_/i.test(hidden.website) : dom.utm,
      source: 'payload',
    };
  }

  function searchFromHidden(hidden) {
    const rows = (hidden.places || []).map((place, index) => ({
      rank: index + 1,
      name: place.name,
      rating: place.rating,
      reviewCount: place.reviewCount,
      category: place.category,
      categoryCount: Array.isArray(place.categories) ? place.categories.length : (place.category ? 1 : 0),
      address: place.address,
      distance: null,
      cid: place.cid,
      placeId: place.placeId,
      photoCount: place.photoCount,
      services: place.services ? place.services.length : 0,
      hoursTable: place.hoursTable || [],
      weeklyHours: Parity && Array.isArray(place.hoursTable)
        ? (Parity.weeklyHours({ hoursTable: place.hoursTable }) || {}).total ?? null
        : null,
      coords: place.coords || null,
    }));
    if (!rows.length) return null;
    const rated = rows.filter((row) => Number.isFinite(row.rating));
    const reviewed = rows.filter((row) => Number.isFinite(row.reviewCount));
    const hoursValues = rows.map((row) => row.weeklyHours).filter((value) => Number.isFinite(value));
    const counts = new Map();
    rows.forEach((row) => {
      if (!row.category) return;
      counts.set(row.category, (counts.get(row.category) || 0) + 1);
    });
    return {
      query: hidden.query || '',
      url: location.href,
      center: null,
      rows,
      ads: 0,
      adNames: [],
      averageRating: rated.length ? rated.reduce((sum, row) => sum + row.rating, 0) / rated.length : null,
      averageReviews: reviewed.length ? Math.round(reviewed.reduce((sum, row) => sum + row.reviewCount, 0) / reviewed.length) : null,
      averagePhotos: (() => {
        const values = rows.map((row) => row.photoCount).filter((value) => Number.isFinite(value));
        return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
      })(),
      averageDistance: null,
      averageWeeklyHours: hoursValues.length ? Math.round(hoursValues.reduce((sum, value) => sum + value, 0) / hoursValues.length) : null,
      averageCategories: (() => {
        const values = rows.map((row) => row.categoryCount).filter((value) => Number.isFinite(value));
        return values.length ? Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10 : null;
      })(),
      maxCategories: (() => {
        const values = rows.map((row) => row.categoryCount).filter((value) => Number.isFinite(value));
        return values.length ? Math.max(...values) : null;
      })(),
      serviceArea: rows.filter((row) => !row.address).length,
      categories: [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([label, count]) => ({ label, count })),
      scrapedAt: new Date().toISOString(),
    };
  }

  function mergeSearch(dom, hidden) {
    if (!dom) return hidden;
    if (!hidden) return dom;
    const rows = dom.rows.map((row) => {
      const match = hidden.rows.find((candidate) => (row.cid && candidate.cid === row.cid) || candidate.name === row.name);
      return {
        ...row,
        placeId: (match && match.placeId) || row.placeId,
        photoCount: match && match.photoCount != null ? match.photoCount : row.photoCount,
        services: match ? match.services : row.services,
        weeklyHours: match && match.weeklyHours != null ? match.weeklyHours : row.weeklyHours,
        hoursTable: match ? match.hoursTable : row.hoursTable,
      };
    });
    const photoValues = [...rows, ...(hidden.rows || [])].map((row) => row.photoCount).filter((value) => Number.isFinite(value));
    const hourValues = [...rows, ...(hidden.rows || [])].map((row) => row.weeklyHours).filter((value) => Number.isFinite(value));
    return {
      ...dom,
      rows,
      hiddenRows: hidden.rows,
      averagePhotos: hidden.averagePhotos != null ? hidden.averagePhotos
        : (photoValues.length ? Math.round(photoValues.reduce((sum, value) => sum + value, 0) / photoValues.length) : dom.averagePhotos),
      averageWeeklyHours: hidden.averageWeeklyHours != null ? hidden.averageWeeklyHours
        : (hourValues.length ? Math.round(hourValues.reduce((sum, value) => sum + value, 0) / hourValues.length) : dom.averageWeeklyHours),
    };
  }

  function hiddenSearchStats(search) {
    if (!state.hiddenSearch) return null;
    if (search && search.query && state.hiddenSearch.query && search.query !== state.hiddenSearch.query) return null;
    return searchFromHidden(state.hiddenSearch);
  }

  function competitorPlacesFor() {
    return state.hiddenSearch && Array.isArray(state.hiddenSearch.places) ? state.hiddenSearch.places : [];
  }

  function competitorSummaryFor(place) {
    if (!Competitors || !place) return null;
    const places = competitorPlacesFor();
    return places.length ? Competitors.summary(place, places) : null;
  }

  function applyHiddenPlace(place) {
    state.hiddenPlace = place;
    const dom = state.place;
    if (!dom) return;
    const match = (place.cid && dom.cid === place.cid) || place.name === dom.name;
    if (!match) return;
    state.place = mergePlace(dom, place);
    state.result = A.audit(state.place);
    state.signature = signature(state.place);
    render();
  }

  function applyHiddenSearch(hidden) {
    state.hiddenSearch = hidden;
    const search = searchFromHidden(hidden);
    if (!search) return;
    if (isSearchPage()) {
      state.search = mergeSearch(state.search, search);
      renderSearch();
      return;
    }
    if (state.place) {
      state.search = mergeSearch(state.search, search);
      const full = (hidden.places || []).find((candidate) => (state.place.cid && candidate.cid === state.place.cid) || candidate.name === state.place.name);
      if (full) {
        state.place = mergePlace(state.place, full);
        state.result = A.audit(state.place);
        state.signature = signature(state.place);
      }
      render();
    }
  }


  function ensureHost() {
    if (host && host.isConnected) return;
    host = document.getElementById(HOST_ID);
    if (!host) {
      host = document.createElement('div');
      host.id = HOST_ID;
      document.documentElement.append(host);
    }
    shadow = host.shadowRoot || host.attachShadow({ mode: 'open' });
  }

  function fontFace() {
    if (!BRAND.font) return '';
    return `@font-face{font-family:"Geist";src:url("${BRAND.font}") format("woff2");font-weight:100 900;font-style:normal;font-display:swap;}`;
  }

  function styles() {
    return `${fontFace()}
      :host { all: initial; }
      * { box-sizing: border-box; }
      #panel, #chip { font: 13px/1.45 "Geist", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #0B0F14; -webkit-font-smoothing: antialiased; }
      #panel { position: fixed; top: 16px; right: 16px; width: 360px; max-height: calc(100vh - 32px); overflow: auto; resize: both; min-width: 300px; min-height: 240px;
        background: #fff; border: 1px solid #E2E5DE; border-radius: 12px; box-shadow: 0 18px 50px rgba(11,15,20,.18); z-index: 2147483000; }
      #panel[hidden], #chip[hidden] { display: none; }
      #tip { position: fixed; z-index: 2147483001; max-width: 240px; background: #0B0F14; color: #fff; padding: 6px 8px; border-radius: 6px; font-size: 10.5px; line-height: 1.35; box-shadow: 0 8px 24px rgba(11,15,20,.25); pointer-events: none; }
      header { display: flex; align-items: center; gap: 8px; padding: 12px 14px; border-bottom: 1px solid #E2E5DE; }
      .brand { display: inline-flex; align-items: center; gap: 7px; font-size: 18px; font-weight: 800; letter-spacing: -.6px; }
      .mark { width: 22px; height: 22px; display: block; }
      .spacer { flex: 1; }
      .icon { border: 0; background: transparent; color: #667085; font: inherit; font-size: 16px; cursor: pointer; padding: 2px 6px; border-radius: 6px; }
      .icon:hover { background: #F1F3EC; color: #0B0F14; }
      .hero { display: flex; gap: 14px; padding: 16px 14px 12px; align-items: center; }
      .ring { position: relative; width: 78px; height: 78px; flex: none; }
      .ring svg { width: 78px; height: 78px; transform: rotate(-90deg); }
      .ring circle { fill: none; stroke-width: 8; }
      .ring .track { stroke: #E2E5DE; }
      .ring .value { stroke: #8FBF2A; stroke-linecap: round; }
      .ring-text { position: absolute; inset: 0; display: grid; place-content: center; text-align: center; }
      .ring-text b { font-size: 18px; letter-spacing: -.04em; }
      .ring-text span { font-size: 7px; text-transform: uppercase; letter-spacing: .1em; color: #667085; }
      .who { min-width: 0; }
      .who h1 { margin: 0 0 3px; font-size: 15px; line-height: 1.2; letter-spacing: -.02em; overflow-wrap: anywhere; }
      .who p { margin: 0; color: #667085; font-size: 11.5px; overflow-wrap: anywhere; }
      .meta { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 7px; }
      .chip { border: 1px solid #E2E5DE; border-radius: 6px; padding: 1px 6px; font-size: 10.5px; color: #374151; }
      .chip b { color: #0B0F14; }
      .section { border-top: 1px solid #E2E5DE; padding: 12px 14px; }
      .section h2 { margin: 0 0 9px; font-size: 10px; text-transform: uppercase; letter-spacing: .12em; color: #667085; display: flex; justify-content: space-between; align-items: center; }
      .section h2 button { border: 1px solid #E2E5DE; background: #fff; border-radius: 6px; color: #374151; font: inherit; font-size: 9px; text-transform: none; letter-spacing: 0; padding: 2px 6px; cursor: pointer; }
      .section h2 button:hover { background: #F4F5F2; }
      .finding { display: grid; grid-template-columns: 46px 1fr; gap: 7px; padding: 8px 0; border-top: 1px solid #E2E5DE; }
      .finding:first-of-type { border-top: 0; padding-top: 0; }
      .sev { justify-self: start; border-radius: 5px; padding: 1px 5px; font-size: 8px; font-weight: 800; text-transform: uppercase; letter-spacing: .05em; color: #fff; height: 16px; }
      .sev.high { background: #C62828; } .sev.medium { background: #EF6C1A; } .sev.low { background: #E0A800; } .sev.note { background: #17733A; }
      .finding h3 { margin: 0 0 2px; font-size: 12.5px; }
      .finding p { margin: 0; color: #667085; font-size: 11.5px; }
      details.fold { border-top: 1px solid #E2E5DE; padding: 10px 14px; }
      details.fold summary { cursor: pointer; list-style: none; font-size: 10px; text-transform: uppercase; letter-spacing: .12em; color: #667085; font-weight: 700; }
      details.fold summary::-webkit-details-marker { display: none; }
      details.fold summary::after { content: "+"; float: right; font-size: 13px; line-height: 10px; color: #98A2B3; }
      details.fold[open] summary::after { content: "–"; }
      details.fold > *:not(summary) { margin-top: 9px; }
      .dist-row { display: grid; grid-template-columns: 24px 1fr 42px; gap: 7px; align-items: center; font-size: 10.5px; color: #667085; padding: 2px 0; }
      .dist-row b { text-align: right; color: #0B0F14; font-weight: 600; }
      .bar { height: 6px; background: #F1F3EC; border-radius: 99px; overflow: hidden; }
      .bar i { display: block; height: 6px; background: #C8F169; border-radius: 99px; }
      .topics { display: flex; flex-wrap: wrap; gap: 5px; }
      .topic { display: inline-flex; align-items: center; gap: 5px; border: 1px solid #E2E5DE; background: #F4F5F2; border-radius: 6px; padding: 2px 6px; font-size: 10.5px; color: #374151; }
      .topic b { color: #0B0F14; font-weight: 700; }
      .topic-copy { border: 0; background: transparent; color: #98A2B3; font: inherit; font-size: 9px; cursor: pointer; padding: 0 1px; }
      .topic-copy:hover { color: #0B0F14; }
      .quotes p { margin: 7px 0 0; color: #667085; font-size: 11px; font-style: italic; }
      .post { color: #374151; font-size: 11.5px; }
      .post span { display: block; margin-top: 4px; color: #98A2B3; font-size: 10px; }
      .pop-row { display: grid; grid-template-columns: 24px 1fr 34px; gap: 6px; align-items: end; padding: 2px 0; }
      .pop-row span, .pop-row b { font-size: 9px; color: #667085; font-weight: 600; }
      .pop-row b { text-align: right; font-variant-numeric: tabular-nums; }
      .pop-bars { display: flex; align-items: flex-end; gap: 1px; height: 36px; }
      .pop-bars i { flex: 1; background: #C8F169; border-radius: 1px; opacity: .85; }
      .photo-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; margin-bottom: 8px; }
      .photo-grid img { width: 100%; height: 62px; object-fit: cover; border-radius: 5px; display: block; }
      .photo-video { width: 100%; border-radius: 6px; margin-bottom: 7px; display: block; background: #000; }
      .about-desc { margin: 0 0 8px; color: #374151; font-size: 11.5px; }
      .about-group h3 { margin: 8px 0 4px; font-size: 11px; }
      .about-group ul { margin: 0; padding-left: 15px; color: #667085; font-size: 11px; }
      .about-group li { padding: 1px 0; }
      .svc { list-style: none; margin: 0; padding: 0; max-height: 300px; overflow: auto; }
      .svc li { padding: 6px 0; border-top: 1px solid #E2E5DE; font-size: 11.5px; }
      .svc li:first-child { border-top: 0; }
      .svc b { display: block; font-weight: 600; }
      .svc span { display: block; margin-top: 2px; color: #667085; font-size: 11px; }
      .muted { margin: 0; color: #98A2B3; font-size: 11px; }
      .scan { margin-top: 8px; border: 1px solid #C8F169; background: #C8F169; color: #0B0F14; border-radius: 6px; padding: 5px 9px; font: inherit; font-size: 11px; font-weight: 700; cursor: pointer; }
      table { width: 100%; border-collapse: collapse; }
      td { padding: 5px 0; border-top: 1px solid #E2E5DE; vertical-align: top; font-size: 11.5px; }
      tr:first-child td { border-top: 0; }
      td:first-child { color: #667085; width: 33%; }
      td:last-child { overflow-wrap: anywhere; }
      .query { margin: 0 0 8px; font-size: 13px; font-weight: 700; }
      .results td { font-size: 11px; }
      .results-head th { text-align: left; color: #98A2B3; font-size: 9px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; padding-bottom: 3px; }
      .results td:first-child { width: 18px; color: #98A2B3; }
      .results td span { display: block; color: #98A2B3; font-size: 10px; }
      a { color: #4D6B12; }
      .actions { position: sticky; bottom: 0; display: flex; gap: 6px; padding: 10px 14px; background: #fff; border-top: 1px solid #E2E5DE; }
      .actions button { flex: 1; min-height: 32px; border-radius: 7px; border: 1px solid #E2E5DE; background: #fff; color: #0B0F14; font: inherit; font-size: 11.5px; font-weight: 700; cursor: pointer; }
      .actions button:hover { background: #F1F3EC; }
      .actions button.primary { background: #0B0F14; border-color: #0B0F14; color: #fff; }
      .actions button.primary:hover { background: #000; }
      .actions button.lime { background: #C8F169; border-color: #C8F169; }
      .actions button.lime:hover { background: #B6E24A; }
      .review-prompt { margin: 12px 14px 0; padding: 12px; border: 1px solid #E2E5DE; border-radius: 10px; background: #F7FBEC; }
      .review-prompt b { display: block; font-size: 12px; margin-bottom: 3px; }
      .review-prompt p { margin: 0 0 9px; color: #667085; font-size: 11px; }
      .review-actions { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
      .review-actions .primary { display: inline-flex; align-items: center; min-height: 29px; padding: 0 9px; border-radius: 6px; background: #0B0F14; color: #fff; text-decoration: none; font-size: 11px; font-weight: 700; }
      .review-actions button { min-height: 29px; border: 1px solid #E2E5DE; border-radius: 6px; background: #fff; color: #667085; font: inherit; font-size: 10.5px; cursor: pointer; padding: 0 8px; }
      .review-actions button:hover { background: #F1F3EC; color: #0B0F14; }
      footer { padding: 0 14px 12px; color: #98A2B3; font-size: 10px; }
      #chip { position: fixed; right: 16px; bottom: 16px; z-index: 2147483000; display: inline-flex; align-items: center; gap: 7px;
        background: #0B0F14; color: #fff; border: 0; border-radius: 99px; padding: 8px 13px; font: inherit; font-size: 12px; font-weight: 700; cursor: pointer; box-shadow: 0 8px 24px rgba(11,15,20,.22); }
      #chip .dot { width: 8px; height: 8px; border-radius: 50%; background: #C8F169; }
      #chip:hover { background: #000; }
      @media (max-width: 480px) {
        #panel { top: 8px; right: 8px; width: calc(100vw - 16px); max-height: calc(100vh - 16px); }
        #chip { right: 8px; bottom: 8px; }
      }
      .top { position: sticky; top: 0; z-index: 5; background: #fff; border-bottom: 1px solid #E2E5DE; }
      .top header { border-bottom: 1px solid #E2E5DE; cursor: grab; user-select: none; }
      .auto { display: inline-flex; align-items: center; gap: 4px; font-size: 9.5px; color: #667085; cursor: pointer; }
      .auto input { accent-color: #0B0F14; width: 13px; height: 13px; }
      .actions { position: static; border-top: 0; background: #F4F5F2; border-bottom: 1px solid #E2E5DE; padding: 7px 14px; }
      .actions button { min-height: 30px; font-size: 11px; }
      .tabs { display: flex; gap: 2px; padding: 0 14px; background: #fff; }
      .tabs button { border: 0; background: transparent; font: inherit; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .1em; color: #667085; padding: 8px 6px; border-bottom: 2px solid transparent; cursor: pointer; }
      .tabs button.active { color: #0B0F14; border-bottom-color: #C8F169; }
      .biz { display: flex; gap: 9px; align-items: flex-start; padding: 12px 14px; border-bottom: 1px solid #E2E5DE; }
      .biz-logo { width: 44px; height: 44px; border-radius: 8px; object-fit: cover; flex: none; background: #F1F3EC; display: flex; align-items: center; justify-content: center; font-weight: 800; color: #667085; }
      .biz-main { flex: 1; min-width: 0; }
      .biz-main h1 { margin: 0 0 3px; font-size: 15px; line-height: 1.2; letter-spacing: -.02em; overflow-wrap: anywhere; }
      .badges { display: flex; flex-wrap: wrap; gap: 4px; margin: 0 0 4px; }
      .badge { border-radius: 4px; padding: 1px 5px; font-size: 9px; font-weight: 700; background: #F1F3EC; color: #667085; }
      .badge.ok { background: #E8F5E9; color: #17733A; }
      .badge.warn { background: #FFF4E5; color: #B54708; }
      .badge.info { background: #F1F5E6; color: #4D6B12; }
      .biz .meta { display: flex; flex-wrap: wrap; gap: 7px; color: #667085; font-size: 10.5px; }
      .biz .meta b { color: #0B0F14; }
      .copy { border: 1px solid #E2E5DE; background: #fff; border-radius: 5px; padding: 3px 6px; font: inherit; font-size: 9.5px; color: #667085; cursor: pointer; flex: none; }
      .copy:hover { background: #F1F3EC; color: #0B0F14; }
      .search-term { padding: 7px 14px; border-bottom: 1px solid #E2E5DE; color: #667085; font-size: 11px; }
      .search-term b { color: #0B0F14; font-weight: 700; margin-right: 4px; }
      .summary { padding: 7px 14px; border-bottom: 1px solid #E2E5DE; color: #374151; font-size: 11px; }
      .hint { display: flex; align-items: center; gap: 8px; padding: 7px 14px; border-bottom: 1px solid #E2E5DE; background: #F4F7EA; color: #4D6B12; font-size: 10.5px; }
      .hint span { flex: 1; }
      .hint button { border: 1px solid #DFE8C9; background: #fff; border-radius: 5px; padding: 2px 7px; font: inherit; font-size: 9.5px; color: #4D6B12; cursor: pointer; }
      .hint button:hover { background: #F1F3EC; }
      .topics a.topic { text-decoration: none; }
      .problem { padding: 7px 14px; border-bottom: 1px solid #F5D9BD; background: #FFF7ED; color: #B54708; font-size: 10.5px; }
      .check-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
      .check-head h2 { margin: 0; }
      .check-head .ring { width: 64px; height: 64px; }
      .check-head .ring svg { width: 64px; height: 64px; }
      .check-head .ring-text b { font-size: 15px; }
      .checks-list { list-style: none; margin: 9px 0 0; padding: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; }
      .checks-list li { position: relative; padding: 4px 0 4px 16px; font-size: 10.5px; border-top: 1px solid #E2E5DE; }
      .checks-list li:nth-child(-n+2) { border-top: 0; }
      .checks-list li::before { position: absolute; left: 0; top: 3px; font-weight: 800; }
      .checks-list li.ok::before { content: "✓"; color: #17733A; }
      .checks-list li.no::before { content: "×"; color: #C62828; }
      .topic.primary { background: #0B0F14; color: #fff; }
      .topic.secondary { background: #C8F169; color: #0B0F14; }
      .topic.missing { background: #F1F3EC; color: #98A2B3; border-color: #E2E5DE; }
      .versus { font-size: 10.5px; }
      .versus th { text-align: left; color: #98A2B3; font-weight: 700; font-size: 9px; text-transform: uppercase; letter-spacing: .08em; padding: 0 0 4px; }
      .versus td { padding: 4px 0; border-top: 1px solid #E2E5DE; }
      .versus td:first-child { color: #667085; width: 30%; }
      .versus td:last-child { text-align: right; }
      .vs-note { margin: 8px 0 0; color: #667085; font-size: 10.5px; }
      .biz { padding: 12px 14px; align-items: center; }
      .biz-logo { width: 56px; height: 56px; border-radius: 10px; }
      .biz-main h1 { font-size: 17px; letter-spacing: -.03em; }
      .biz .meta { gap: 9px; margin-top: 5px; }
      .badge { background: #F4F5F2; border: 1px solid #E2E5DE; color: #667085; }
      .badge.ok { background: #F2FAF4; border-color: #D6EBDC; color: #17733A; }
      .badge.warn { background: #FFF7ED; border-color: #F5D9BD; color: #B54708; }
      .badge.info { background: #F4F7EA; border-color: #DFE8C9; color: #4D6B12; }
      .copy { padding: 4px 7px; }
      .contact { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; padding: 8px 14px; border-bottom: 1px solid #E2E5DE; color: #667085; font-size: 10.5px; }
      .contact a { color: #4D6B12; text-decoration: none; font-weight: 600; }
      .contact a:hover { text-decoration: underline; }
      .contact i { color: #D0D5DD; font-style: normal; }
      .score-rail { padding: 11px 14px 12px; border-bottom: 1px solid #E2E5DE; background: #fff; }
      .score-line { display: flex; align-items: baseline; gap: 7px; }
      .score-line b { font-size: 25px; letter-spacing: -.05em; line-height: 1; }
      .score-label { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; color: #4D6B12; }
      .score-label.medium { color: #B54708; }
      .score-label.high { color: #C62828; }
      .score-meta { margin-left: auto; color: #98A2B3; font-size: 10px; }
      .score-track { height: 4px; margin-top: 8px; border-radius: 99px; background: #F1F3EC; overflow: hidden; }
      .score-track i { display: block; height: 4px; background: #C8F169; border-radius: 99px; }
      .miss-list { list-style: none; margin: 0 0 4px; padding: 0; }
      .miss-list li { position: relative; padding: 3px 0 3px 15px; color: #374151; font-size: 11.5px; }
      .miss-list li::before { content: "×"; position: absolute; left: 0; color: #C62828; font-weight: 800; }
      .all-pass { margin: 0 0 4px; color: #17733A; font-size: 11.5px; }
      .topic.more { background: #fff; border-color: #E2E5DE; color: #98A2B3; }
      .cat-link { display: inline-block; margin-top: 6px; color: #4D6B12; font-size: 10.5px; font-weight: 600; text-decoration: none; }
      .cat-link:hover { text-decoration: underline; }
      .delta { font-variant-numeric: tabular-nums; }
      .delta.up { color: #17733A; }
      .delta.down { color: #C62828; }
      .actions { padding: 6px 14px; }
      .actions button { min-height: 29px; font-size: 11px; }
      .actions button.primary { flex: 1.3; }
      @media print { #panel, #chip { display: none !important; } }`;
  }

  function ring(score, label) {
    const radius = 30;
    const circumference = 2 * Math.PI * radius;
    const filled = Math.max(0, Math.min(100, score)) / 100 * circumference;
    return `<div class="ring"><svg viewBox="0 0 78 78" aria-hidden="true">
      <circle cx="39" cy="39" r="${radius}" class="track"></circle>
      <circle cx="39" cy="39" r="${radius}" class="value" stroke-dasharray="${filled.toFixed(2)} ${circumference.toFixed(2)}"></circle>
    </svg><div class="ring-text"><b>${score}%</b><span>${esc(label)}</span></div></div>`;
  }

  function maybeCountReviewView() {
    if (!reviewState || reviewState.done || reviewState.never) return;
    if (reviewState.laterUntil && reviewState.laterUntil > Date.now()) return;
    reviewState.views = (reviewState.views || 0) + 1;
    if (reviewState.views >= 3) state.reviewShow = true;
    chrome.storage.local.set({ reviewPrompt: reviewState });
  }

  function reviewPromptHtml() {
    return `<div class="review-prompt">
      <div><b>Enjoying Localens?</b><p>Send feedback and tell me what to improve next.</p></div>
      <div class="review-actions">
        <a class="primary" href="${esc(BRAND.site)}" target="_blank" rel="noopener" data-action="review-open">Send feedback</a>
        <button type="button" data-action="review-later">Later</button>
        <button type="button" data-action="review-never">Never</button>
      </div>
    </div>`;
  }

  function popularChartHtml(place) {
    const days = Array.isArray(place.popularDays) ? place.popularDays : [];
    if (!days.length) return '';
    const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    return `<div class="pop">${days.map((day) => {
      const peak = (day.hours || []).reduce((best, item) => (!best || item.busy > best.busy ? item : best), null);
      const bars = Array.from({ length: 24 }, (_, hour) => {
        const item = (day.hours || []).find((entry) => entry.hour === hour);
        const busy = item ? item.busy : 0;
        return `<i style="height:${Math.max(2, Math.round(busy * 0.34))}px" title="${hour}:00 · ${item ? `${busy}%` : 'no data'}"></i>`;
      }).join('');
      return `<div class="pop-row"><span>${labels[(day.day || 1) - 1]}</span><div class="pop-bars">${bars}</div><b>${peak ? `${peak.hour}:00` : '—'}</b></div>`;
    }).join('')}</div>`;
  }

  function photoGalleryHtml(place) {
    const videos = Array.isArray(place.videos) ? place.videos : [];
    const images = Array.isArray(place.gallery) && place.gallery.length
      ? place.gallery.slice(0, 6)
      : (Array.isArray(place.headerImages) ? place.headerImages.slice(0, 6) : []);
    const video = videos.find((item) => item && item.src) || null;
    const poster = video ? video.thumb : (videos[0] ? videos[0].thumb : '');
    if (!images.length && !video && !poster) return '';
    return `${place.hasVideo ? '<p class="muted">Includes video</p>' : ''}${video ? `<video class="photo-video" controls preload="metadata" ${poster ? `poster="${esc(poster)}"` : ''} src="${esc(video.src)}"></video>` : ''}<div class="photo-grid">${images.map((src) => `<a href="${esc(src)}" target="_blank" rel="noopener"><img src="${esc(src)}" alt="Listing photo"></a>`).join('')}</div>`;
  }


  function highlightsHtml(place) {
    const groups = Array.isArray(place.highlights) ? place.highlights : [];
    if (!groups.length) return '';
    return groups.map((group) => `<div class="about-group"><h3>${esc(group.group || 'Highlights')}</h3>
      ${group.items && group.items.length ? `<div class="topics">${group.items.map((item) => `<span class="topic">${esc(item.name)}</span>`).join('')}</div>` : ''}
      ${group.items && group.items.some((item) => item.thumb) ? `<div class="photo-grid">${group.items.filter((item) => item.thumb).slice(0, 6).map((item) => `<a href="${esc(item.thumb)}" target="_blank" rel="noopener"><img src="${esc(item.thumb)}" alt="${esc(item.name)}"></a>`).join('')}</div>` : ''}
    </div>`).join('');
  }

  function locationHtml(place) {
    const location = place.locationAreas;
    if (!location) return '';
    const parts = [];
    if (location.locatedIn && location.locatedIn.name) parts.push(`Located in ${esc(location.locatedIn.name)}`);
    if (location.areas && location.areas.length) parts.push(location.areas.map((area) => esc(area.name)).join(' · '));
    if (location.atThisPlace && location.atThisPlace.length) parts.push(`At this place: ${location.atThisPlace.map((area) => esc(area.name)).join(', ')}`);
    return parts.length ? `<p class="post">${parts.join('<br>')}</p>` : '';
  }

  function hoursTableHtml(place) {
    const rows = [];
    (Array.isArray(place.hoursTable) ? place.hoursTable : []).forEach((row) => {
      if (row && row.day) rows.push([row.day, row.hours || '—']);
    });
    (Array.isArray(place.moreHours) ? place.moreHours : []).forEach((item) => {
      rows.push([item.label || '', (item.days || []).join(', ') || '—']);
    });
    (Array.isArray(place.holidayHours) ? place.holidayHours : []).forEach((item) => {
      rows.push([`Holiday${item.date ? ` ${item.date.join('-')}` : ''}`, item.note || item.source || '—']);
    });
    if (!rows.length) return '';
    return `<table class="hours">${rows.map(([day, hours]) => `<tr><td>${esc(day)}</td><td>${esc(hours || '—')}</td></tr>`).join('')}</table>`;
  }

  function hoursExtraHtml(place) {
    const rows = [];
    (place.moreHours || []).forEach((item) => rows.push([item.label, (item.days || []).join(', ')]));
    (place.holidayHours || []).forEach((item) => rows.push([`Holiday${item.date ? ` ${item.date.join('-')}` : ''}`, item.note || item.source]));
    if (!rows.length) return '';
    return `<table class="kv">${rows.map(([label, value]) => `<tr><td>${esc(label)}</td><td>${esc(value || '—')}</td></tr>`).join('')}</table>`;
  }


  function topBar(active, actions) {
    const tabs = state.place && state.search ? `<nav class="tabs">
      <button type="button" class="${active === 'listing' ? 'active' : ''}" data-action="tab" data-tab="listing">Listing</button>
      <button type="button" class="${active === 'search' ? 'active' : ''}" data-action="tab" data-tab="search">Search overview</button>
    </nav>` : '';
    return `<div class="top">
      <header>
        <span class="brand">${markSvg()}<span>${esc(BRAND.name.toLowerCase())}</span></span>
        <span class="spacer"></span>
        <button class="auto" type="button" data-action="auto" title="Open the panel automatically on listings"><span class="switch ${autoOpen ? 'on' : ''}"></span></button>
        <button class="icon" type="button" data-action="minimise" title="Minimise to the Localens chip" aria-label="Minimise">–</button>
        <button class="icon" type="button" data-action="close" title="Close the panel" aria-label="Close">×</button>
      </header>
      <div class="actions">${actions}</div>
      ${tabs}
    </div>`;
  }

  function panelHtml(place, result) {
    const findings = result.findings.map((finding) => `<div class="finding">
      <span class="sev ${esc(finding.severity)}">${esc(finding.severity)}</span>
      <div><h3>${esc(finding.title)}</h3><p>${esc(finding.detail)}</p></div>
    </div>`).join('');

    const weekly = Parity ? Parity.weeklyHours(place) : null;
    const steps = Parity ? Parity.ratingSteps(place) : [];
    const rows = [
      ['Website', place.website ? `<a href="${esc(place.website)}" target="_blank" rel="noopener">${esc(place.website.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a>` : '—'],
      ['Phone', place.phone || '—'],
      ['Hours', place.hours || '—'],
      ['Category', place.category || '—'],
      ['Address', place.address || '—'],
      ['Reviews', place.reviewCount == null ? '—' : `${place.reviewCount}`],
      ['Weekly hours', weekly ? `${weekly.total} h/week` : '—'],
    ];

    const profileBooking = place.bookingUrl || (place.bookingLinks && place.bookingLinks[0] && place.bookingLinks[0].url) || '';
    if (profileBooking) rows.push(['Booking', `<a href="${esc(profileBooking)}" target="_blank" rel="noopener">Book online</a>`]);
    if (place.utm != null || place.website) rows.push(['UTM tracking', place.utm ? 'Yes' : 'None']);
    if (place.reviewsUrl) rows.push(['Reviews URL', `<a href="${esc(place.reviewsUrl)}" target="_blank" rel="noopener">Reviews</a>`]);
    if (Array.isArray(place.categoryIds) && place.categoryIds.length) rows.push(['Category IDs', esc(place.categoryIds.join(', '))]);
    if (place.claimLink) rows.push(['Claim link', `<a href="${esc(place.claimLink)}" target="_blank" rel="noopener">Claim this business</a>`]);
    const utmParams = utmParamsText(place.utmParams);
    if (utmParams) rows.push(['UTM params', esc(utmParams)]);

    const dist = place.reviewDistribution || [];
    const distTotal = dist.reduce((total, row) => total + row.count, 0);
    const topics = place.reviewTopics || [];
    const quotes = place.reviewQuotes || [];
    const about = place.aboutSections || [];
    const photos = place.photoTabs || [];
    const owner = place.ownerPost;
    const postRecent = Array.isArray(place.postDates) && place.postDates.length ? place.postDates.some((post) => post.recent) : null;

    const distribution = dist.length ? `<div class="dist">${dist.map((row) => {
      const share = distTotal ? Math.round(row.count / distTotal * 100) : 0;
      return `<div class="dist-row"><span>${row.stars}★</span><span class="bar"><i style="width:${share}%"></i></span><b>${row.count}</b></div>`;
    }).join('')}</div>` : '';

    const topicHtml = topics.length ? `<div class="topics">${topics.map((topic) => `<span class="topic">${esc(topic.label)}<b>${topic.count}</b><button class="topic-copy" type="button" data-action="copy-topic" data-topic="${esc(topic.label)}" title="Copy keyword">⧉</button></span>`).join('')}</div>` : '';
    const quoteHtml = quotes.length ? `<div class="quotes">${quotes.map((quote) => `<p>${esc(quote)}</p>`).join('')}</div>` : '';
    const keywordHtml = topics.length ? `<details class="fold"><summary>Keywords</summary>${topicHtml}</details>` : '';

    const ownerPosts = Array.isArray(place.ownerPosts) ? place.ownerPosts.filter((post) => post && post.text) : [];
    const ownerPostsHtml = ownerPosts.length > 1
      ? `<details class="fold"><summary>Latest from the owner</summary>${ownerPosts.map((post, index) => {
        const when = post.when || '';
        const dated = post.recent != null
          ? post.recent
          : (Array.isArray(place.postDates) && place.postDates[index] ? place.postDates[index].recent : null);
        const note = dated === false ? ' · over 30 days old' : dated ? ' · recent' : '';
        return `<div class="post">${esc(post.text)}<span>${esc(when)}${note}</span></div>`;
      }).join('')}</details>`
      : '';

    const aboutHtml = place.aboutScanned
      ? `${place.description ? `<p class="about-desc">${esc(place.description)}</p>` : ''}${about.length
        ? about.map((section) => `<div class="about-group"><h3>${esc(section.title)}</h3><ul>${section.items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul></div>`).join('')
        : '<p class="muted">No extra details found in the About tab.</p>'}`
      : `<p class="muted">Scan the About tab to load services, attributes and the description.</p><button class="scan" type="button" data-action="scan">Scan details</button>`;

    const ids = [
      ['Booking', (place.bookingUrl || (place.bookingLinks && place.bookingLinks[0] && place.bookingLinks[0].url))
        ? `<a href="${esc(place.bookingUrl || place.bookingLinks[0].url)}" target="_blank" rel="noopener">Book online</a>` : '—'],
      ['UTM tracking', place.utm ? 'Present on the website link' : 'None on the website link'],
      ['Plus code', place.plusCode || '—'],
      ['Place ID', place.placeId || '—'],
      ['KG ID', place.kgId || '—'],
      ['Profile ID', place.profileId || '—'],
      ['Feature ID', place.featureId || '—'],
      ['Coordinates', place.coords && Number.isFinite(place.coords.lat) ? `${place.coords.lat.toFixed(5)}, ${place.coords.lng.toFixed(5)}` : '—'],
      ['Edit link', place.editLink ? `<a href="${esc(place.editLink)}" target="_blank" rel="noopener">Suggest edit</a>` : '—'],
      ['Service area', place.serviceArea ? 'Yes' : 'No'],
      ['CID', place.cid || '—'],
    ];

    const localFinder = place.coords && Number.isFinite(place.coords.lat) && Number.isFinite(place.coords.lng)
      ? `https://www.google.com/maps/search/${encodeURIComponent(place.category || place.name || '')}/@${place.coords.lat},${place.coords.lng},14z`
      : '';
    const quickLinks = [
      ['Search on Google', `https://www.google.com/search?q=${encodeURIComponent(`${place.name || ''} ${place.address || ''}`)}`],
      ['Local finder', localFinder],
      ['Open in Maps', place.url || ''],
      ['Reviews', place.reviewsUrl || ''],
      ['Booking', (place.bookingLinks && place.bookingLinks[0] && place.bookingLinks[0].url) || place.bookingUrl || ''],
    ].filter(([, href]) => href);
    const quickLinksHtml = quickLinks.length
      ? `<div class="topics">${quickLinks.map(([label, href]) => `<a class="topic" href="${esc(href)}" target="_blank" rel="noopener">${esc(label)}</a>`).join('')}</div>`
      : '';

    const photosHtml = `${place.latestMedia && place.latestMedia.thumb ? `<a href="${esc(place.latestMedia.thumb)}" target="_blank" rel="noopener" title="Latest upload"><img class="latest-thumb" src="${esc(place.latestMedia.thumb)}" alt="Latest upload"></a>` : ''}${photoGalleryHtml(place)}${place.photoCount ? `<p class="muted">${place.photoCount} photos</p>` : ''}${photos.length
      ? `<div class="topics">${photos.map((tab) => `<span class="topic">${esc(tab)}</span>`).join('')}</div>`
      : '<p class="muted">No photo categories detected.</p>'}`;
    const popular = [place.peopleTypicallySpend, place.popularTimes].filter(Boolean).join(' · ');
    const popularChart = popularChartHtml(place);
    const services = Array.isArray(place.services) ? place.services : [];
    const servicesHtml = services.length ? `<ul class="svc">${services.map((service) => `<li><b>${esc(service.name)}</b>${service.description ? `<span>${esc(service.description.slice(0, 180))}</span>` : ''}</li>`).join('')}</ul>` : '<p class="muted">No services list in the payload.</p>';
    const highlights = highlightsHtml(place);
    const locationBlockHtml = locationHtml(place);
    const hoursExtra = hoursExtraHtml(place);
    const hoursBlock = hoursTableHtml(place);

    const search = state.search;
    const match = search && search.rows.length
      ? search.rows.find((row) => (place.cid && row.cid === place.cid) || row.name === place.name)
      : null;
    const hiddenStats = hiddenSearchStats(search);
    const competitorSummary = competitorSummaryFor(place);
    const ownDistance = match && Number.isFinite(match.distance)
      ? match.distance
      : (search && Parity ? Parity.placeDistance(place, search) : null);
    const averageWeekly = search && search.averageWeeklyHours != null
      ? search.averageWeeklyHours
      : (hiddenStats ? hiddenStats.averageWeeklyHours : null);
    const targetRating = search && search.averageRating;
    const reviewsToAverage = targetRating != null && place.rating != null && place.reviewCount > 0 && targetRating > place.rating && targetRating < 5
      ? Math.ceil(place.reviewCount * (targetRating - place.rating) / (5 - targetRating))
      : null;
    const comparisonHtml = search && search.rows.length ? `<details class="fold"><summary>vs. “${esc(search.query)}”</summary>
      <table>
        <tr><td>Rating</td><td>${place.rating == null ? '—' : place.rating.toFixed(1)} · avg ${search.averageRating == null ? '—' : search.averageRating.toFixed(1)}</td></tr>
        <tr><td>Reviews</td><td>${place.reviewCount == null ? '—' : place.reviewCount} · avg ${search.averageReviews == null ? '—' : search.averageReviews}</td></tr>
        <tr><td>Position</td><td>${match ? `#${match.rank} of ${search.rows.length}` : `Not in the top ${search.rows.length}`}</td></tr>
        <tr><td>To reach average</td><td>${reviewsToAverage ? `${reviewsToAverage} five-star reviews` : (targetRating != null && place.rating >= targetRating ? 'Already above average' : '—')}</td></tr>
      </table>
    </details>` : '';
    const categoriesHtml = search && search.categories && search.categories.length ? `<details class="fold"><summary>Categories competitors use</summary>
      <div class="topics">${search.categories.map((item) => `<span class="topic">${esc(item.label)}<b>${item.count}</b></span>`).join('')}</div>
    </details>` : '';

    const checks = A.checklist(place);
    const primary = (place.categories && place.categories[0]) || place.category || '';
    const secondary = (place.categories || []).slice(1);
    const missing = search && search.categories
      ? search.categories.map((item) => item.label).filter((label) => label && label !== primary && !secondary.includes(label))
      : [];
    const rank = match ? match.rank : null;
    const adRank = search && Array.isArray(search.adNames) ? search.adNames.indexOf(place.name) + 1 : 0;
    const businessType = place.serviceArea || !place.address ? 'Service area' : 'Storefront';
    const legacyOpen = /^(open|24 hours)/i.test(place.hours || '');
    const parityOpen = Parity && typeof Parity.openNow === 'function'
      ? (() => { try { return Parity.openNow(place); } catch { return null; } })()
      : null;
    const openLabel = parityOpen && parityOpen.label ? parityOpen.label : (legacyOpen ? 'Open' : 'Closed');
    const openTone = parityOpen && parityOpen.state === 'open' ? 'ok'
      : parityOpen && parityOpen.state === 'closed' ? 'muted'
        : (legacyOpen ? 'ok' : 'muted');
    const photoAvg = search
      ? (search.averagePhotos != null
        ? search.averagePhotos
        : (hiddenStats && hiddenStats.averagePhotos != null
          ? hiddenStats.averagePhotos
          : (() => {
            const values = [...search.rows, ...(search.hiddenRows || [])].map((row) => row.photoCount).filter((value) => Number.isFinite(value));
            return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
          })()))
      : null;
    const badges = [
      { label: result.score >= 90 ? 'Complete profile' : 'Incomplete profile', tone: result.score >= 90 ? 'ok' : 'warn' },
      place.claimed === false ? { label: 'Unclaimed', tone: 'warn' } : place.claimed ? { label: 'Claimed', tone: 'ok' } : null,
      place.hours ? { label: openLabel, tone: openTone } : null,
      place.status ? { label: place.status.label, tone: 'warn' } : null,
      rank ? { label: `#${rank} in search`, tone: 'info' } : null,
      adRank ? { label: `Ad #${adRank}`, tone: 'warn' } : { label: businessType, tone: 'muted' },
    ].filter(Boolean).slice(0, 6);
    const domain = place.website
      ? (() => {
        try { return new URL(place.website).hostname.replace(/^www\./, ''); } catch { return ''; }
      })()
      : '';
    const contactParts = [
      domain ? `<a href="${esc(place.website)}" target="_blank" rel="noopener">${esc(domain)}</a>` : '',
      place.phone ? `<span>${esc(place.phone)}</span>` : '',
      place.hours ? `<span>${esc(place.hours)}</span>` : '',
    ].filter(Boolean);
    const contactHtml = contactParts.length ? `<div class="contact">${contactParts.join('<i>·</i>')}</div>` : '';
    const passCount = checks.filter((item) => item.ok).length;
    const realIssues = result.findings.filter((finding) => finding.severity !== 'note').length;
    const missed = checks.filter((item) => !item.ok);
    const scoreRail = `<div class="score-rail">
      <div class="score-line"><b>${result.score}%</b><span class="score-label ${esc(result.tone)}">${esc(result.label)}</span><span class="score-meta">${realIssues} issue${realIssues === 1 ? '' : 's'} · ${passCount}/${checks.length} checks</span></div>
      <div class="score-track"><i style="width:${Math.max(0, Math.min(100, result.score))}%"></i></div>
    </div>`;
    const checklistSection = `<div class="section"><h2>Checklist</h2>
      ${missed.length
        ? `<ul class="miss-list">${missed.map((item) => `<li>${esc(item.label)}</li>`).join('')}</ul>`
        : '<p class="all-pass">All core checks pass.</p>'}
      <details class="fold"><summary>All ${checks.length} checks</summary><ul class="checks-list">${checks.map((item) => `<li class="${item.ok ? 'ok' : 'no'}">${esc(item.label)}</li>`).join('')}</ul></details>
    </div>`;
    const secondaryShown = secondary.slice(0, 4);
    const secondaryMore = secondary.length - secondaryShown.length;
    const missingShown = missing.slice(0, 3);
    const missingMore = missing.length - missingShown.length;
    const categoryBlock = `<div class="section"><h2>Categories</h2>
      <div class="topics">
        ${primary ? `<span class="topic primary">${esc(primary)}</span>` : ''}
        ${secondaryShown.map((category) => `<span class="topic secondary">${esc(category)}</span>`).join('')}
        ${secondaryMore > 0 ? `<span class="topic more">+${secondaryMore}</span>` : ''}
        ${missingShown.map((category) => `<span class="topic missing">${esc(category)}</span>`).join('')}
        ${missingMore > 0 ? `<span class="topic more">+${missingMore} missing</span>` : ''}
      </div>
      ${missing.length ? '<p class="muted">Grey chips are categories competitors use that this listing does not.</p>' : ''}
      <a class="cat-link" href="https://orrnobmahmudseo.com/google-business-profile-categories/" target="_blank" rel="noopener">Browse all categories →</a>
    </div>`;
    const delta = (value, digits = 0) => {
      if (value == null || !Number.isFinite(value)) return '<span class="delta">—</span>';
      const rounded = digits ? Number(value).toFixed(digits) : Math.round(value);
      if (Number(rounded) > 0) return `<span class="delta up">+${rounded}</span>`;
      if (Number(rounded) < 0) return `<span class="delta down">${rounded}</span>`;
      return '<span class="delta">0</span>';
    };
    const versusBlock = search ? `<div class="section"><h2>vs. “${esc(search.query)}”</h2>
      <table class="versus">
        <tr><th></th><th>You</th><th>Avg</th><th>Diff</th></tr>
        <tr><td>Rating</td><td>${place.rating == null ? '—' : place.rating.toFixed(1)}</td><td>${search.averageRating == null ? '—' : search.averageRating.toFixed(2)}</td><td>${delta(place.rating == null || search.averageRating == null ? null : place.rating - search.averageRating, 2)}</td></tr>
        <tr><td>Reviews</td><td>${place.reviewCount == null ? '—' : place.reviewCount}</td><td>${search.averageReviews == null ? '—' : search.averageReviews}</td><td>${delta(place.reviewCount == null || search.averageReviews == null ? null : place.reviewCount - search.averageReviews)}</td></tr>
        <tr><td>Photos</td><td>${place.photoCount == null ? '—' : place.photoCount}</td><td>${photoAvg == null ? '—' : photoAvg}</td><td>${delta(place.photoCount == null || photoAvg == null ? null : place.photoCount - photoAvg)}</td></tr>
        <tr><td>Distance</td><td>${ownDistance == null ? '—' : `${ownDistance.toFixed(1)} km`}</td><td>${search.averageDistance == null ? '—' : `${search.averageDistance.toFixed(1)} km`}</td><td>${delta(ownDistance == null || search.averageDistance == null ? null : ownDistance - search.averageDistance, 1)}</td></tr>
        <tr><td>Weekly hours</td><td>${weekly == null ? '—' : weekly.total}</td><td>${averageWeekly == null ? '—' : averageWeekly}</td><td>${delta(weekly == null || averageWeekly == null ? null : weekly.total - averageWeekly)}</td></tr>
        <tr><td>Position</td><td>${rank ? `<span class="delta ${rank === 1 ? 'up' : 'down'}">#${rank}</span>` : '—'}</td><td>Top ${search.rows.length}</td><td>${rank ? `${rank - 1} behind #1` : '—'}</td></tr>
      </table>
      ${reviewsToAverage ? `<p class="vs-note">${reviewsToAverage} five-star reviews would take this listing to the search average.</p>` : (targetRating != null && place.rating >= targetRating ? '<p class="vs-note">Already above the search average.</p>' : '')}
    </div>` : '';
    const gapParts = [];
    if (competitorSummary && competitorSummary.categories && competitorSummary.categories.missing.length) {
      gapParts.push(`<div class="about-group"><h3>Categories competitors use</h3><div class="topics">${competitorSummary.categories.missing.map((item) => `<span class="topic missing">${esc(item.name)}<b>${item.count}</b></span>`).join('')}</div></div>`);
    }
    if (competitorSummary && competitorSummary.services && competitorSummary.services.missing.length) {
      gapParts.push(`<div class="about-group"><h3>Services competitors offer</h3><div class="topics">${competitorSummary.services.missing.slice(0, 12).map((item) => `<span class="topic missing">${esc(item.name)}<b>${item.count}</b></span>`).join('')}</div></div>`);
    }
    if (competitorSummary && competitorSummary.attributes && competitorSummary.attributes.missing.length) {
      gapParts.push(`<div class="about-group"><h3>Attributes competitors use</h3><ul>${competitorSummary.attributes.missing.slice(0, 12).map((item) => `<li>${esc(item.group ? `${item.group}: ` : '')}${esc(item.name)} (${item.count})</li>`).join('')}</ul></div>`);
    }
    if (competitorSummary && competitorSummary.hours && (competitorSummary.hours.own != null || competitorSummary.hours.average != null)) {
      const h = competitorSummary.hours;
      const verdict = h.longer ? 'You are open longer than average' : h.shorter ? 'You are open less than average' : 'On par with the average';
      gapParts.push(`<div class="about-group"><h3>Opening hours vs competitors</h3><ul><li>You: ${h.own == null ? '—' : `${Math.round(h.own)} h/week`}</li><li>Competitors average: ${h.average == null ? '—' : `${Math.round(h.average)} h/week`}</li><li>${esc(verdict)}</li></ul></div>`);
    }
    const competitorGapsHtml = gapParts.length ? `<details class="fold"><summary>Competitor gaps</summary>${gapParts.join('')}</details>` : '';
    const stepsHtml = steps.length ? `<details class="fold"><summary>Rating steps</summary>
      <table class="versus"><tr><th>Target</th><th>5★ needed</th></tr>${steps.map((step) => `<tr><td>${step.target.toFixed(1)}</td><td>${step.needed}</td></tr>`).join('')}</table>
    </details>` : '';
    const checklistHtml = `<div class="section checklist"><div class="check-head"><h2>Checklist</h2>${ring(result.score, result.label)}</div>
      <ul class="checks-list">${checks.map((item) => `<li class="${item.ok ? 'ok' : 'no'}">${esc(item.label)}</li>`).join('')}</ul>
    </div>`;


    return `<div id="panel">
      ${topBar('listing', `<button class="primary" type="button" data-action="report">View</button><button type="button" data-action="html">Export</button><button type="button" data-action="pdf">PDF</button>`)}
      <div class="biz">
        ${place.logo ? `<img class="biz-logo" src="${esc(place.logo)}" alt="">` : `<span class="biz-logo fallback">${esc((place.name || '?').charAt(0).toUpperCase())}</span>`}
        <div class="biz-main">
          <h1>${esc(place.name)}</h1>
          <div class="badges">${badges.map((badge) => `<span class="badge ${esc(badge.tone)}">${esc(badge.label)}</span>`).join('')}</div>
          <div class="meta">
            ${place.rating != null ? `<span><b>${esc(place.rating)}</b> stars</span>` : ''}
            ${place.reviewCount != null ? `<span><b>${esc(place.reviewCount)}</b> reviews</span>` : ''}
            ${place.photoCount != null ? `<span><b>${esc(place.photoCount)}</b> photos</span>` : ''}
            ${place.latestMedia && place.latestMedia.newest != null ? `<span>latest ${esc(new Date(place.latestMedia.newest).toISOString().slice(0, 10))}</span>` : ''}
            ${place.priceRange ? `<span>${esc(place.priceRange)}</span>` : ''}
          </div>
        </div>
        <button class="copy" type="button" data-action="copy" title="Copy the Maps URL">Copy</button>
      </div>
      ${contactHtml}
      ${place.googleSummary && (place.googleSummary.short || place.googleSummary.long) ? `<div class="summary">${esc(place.googleSummary.short || place.googleSummary.long)}</div>` : ''}
      ${place.source !== 'payload' ? '<div class="problem">Using visible page data only. Google did not expose the full payload for this listing.</div>' : ''}
      ${search ? `<div class="search-term"><b>Search</b> ${esc(search.query)}</div>` : ''}
      ${hintDismissed ? '' : `<div class="hint"><span>Hover over metrics to see tooltips.</span><button type="button" data-action="dismiss-hint">Dismiss</button></div>`}
      ${scoreRail}
      ${checklistSection}
      ${realIssues ? `<div class="section"><h2>What to improve</h2>${findings}</div>` : ''}
      ${categoryBlock}
      ${versusBlock}
      ${competitorGapsHtml}
      ${stepsHtml}
      <details class="fold"><summary>Profile details</summary><table>${rows.map(([label, value]) => `<tr><td>${esc(label)}</td><td>${value}</td></tr>`).join('')}</table></details>
      ${distribution || topicHtml ? `<details class="fold" open><summary>Reviews${distTotal ? ` · ${distTotal}` : ''}</summary>${distribution}${topicHtml}${quoteHtml}</details>` : ''}
      ${keywordHtml}
      ${ownerPostsHtml || (owner ? `<details class="fold"><summary>Latest from the owner</summary><div class="post">${esc(owner.text)}<span>${esc(owner.when)}${postRecent === false ? ' · over 30 days old' : postRecent ? ' · recent' : ''}</span></div></details>` : '')}
      <details class="fold" ${place.aboutScanned ? '' : 'open'}><summary>Details &amp; attributes${place.aboutScanned ? '' : ' · not scanned'}</summary>${aboutHtml}</details>
      <details class="fold"><summary>Services${services.length ? ` · ${services.length}` : ''}</summary>${servicesHtml}</details>
      ${highlights ? `<details class="fold"><summary>Highlights</summary>${highlights}</details>` : ''}
      ${locationBlockHtml ? `<details class="fold"><summary>Location</summary>${locationBlockHtml}</details>` : ''}
      ${hoursBlock ? `<details class="fold"><summary>Opening hours</summary>${hoursBlock}</details>` : ''}
      ${hoursExtra ? `<details class="fold"><summary>More hours</summary>${hoursExtra}</details>` : ''}
      <details class="fold"><summary>Photos &amp; videos${place.photoCount ? ` · ${place.photoCount}` : ''}</summary>${photosHtml}</details>
      ${popularChart || popular ? `<details class="fold"><summary>Popular times</summary>${popularChart}${popular ? `<p class="post">${esc(popular)}</p>` : ''}</details>` : ''}
      <details class="fold"><summary>IDs &amp; links</summary><table>${ids.map(([label, value]) => `<tr><td>${esc(label)}</td><td>${value}</td></tr>`).join('')}</table>${quickLinksHtml}</details>
      ${state.reviewShow ? reviewPromptHtml() : ''}
      <footer>${esc(BRAND.tagline)} · <a href="${esc(BRAND.site)}" target="_blank" rel="noopener">orrnobmahmudseo.com</a> · <a href="${esc(BRAND.site)}#feedback" target="_blank" rel="noopener">Send feedback</a></footer>
    </div>
    <button id="chip" type="button" data-action="open" title="Open the Localens audit"><span class="dot"></span>Localens${result.score != null ? ` · ${result.score}%` : ''}</button>`;
  }

  function searchPanelHtml(search) {
    const metric = (label, value) => `<tr><td>${esc(label)}</td><td>${value == null ? '—' : value}</td></tr>`;
    const rows = state.searchAll ? search.rows.slice(0, 100) : search.rows.slice(0, 20);
    const hiddenStats = hiddenSearchStats(search);
    const photoValues = [...rows, ...(search.hiddenRows || [])].map((row) => row.photoCount).filter((value) => Number.isFinite(value));
    const computedPhotos = photoValues.length ? Math.round(photoValues.reduce((sum, value) => sum + value, 0) / photoValues.length) : null;
    const averagePhotos = search.averagePhotos != null
      ? search.averagePhotos
      : (hiddenStats && hiddenStats.averagePhotos != null ? hiddenStats.averagePhotos : computedPhotos);
    const averageWeekly = search.averageWeeklyHours != null
      ? search.averageWeeklyHours
      : (hiddenStats ? hiddenStats.averageWeeklyHours : null);
    const categoryCounts = [...rows, ...(search.hiddenRows || [])].map((row) => row.categoryCount).filter((value) => Number.isFinite(value));
    const averageCategories = search.averageCategories != null
      ? search.averageCategories
      : (categoryCounts.length ? Math.round((categoryCounts.reduce((sum, value) => sum + value, 0) / categoryCounts.length) * 10) / 10 : null);
    return `<div id="panel" class="search">
      ${topBar('search', '<button type="button" data-action="csv">Export CSV</button>')}
      <div class="section">
        <h2>Search overview</h2>
        <p class="query">${esc(search.query || 'Google Maps search')}</p>
        <table>
          ${metric('Results analysed', rows.length)}
          ${metric('Average rating', search.averageRating == null ? null : search.averageRating.toFixed(2))}
          ${metric('Average reviews', search.averageReviews)}
          ${metric('Average photos', averagePhotos)}
          ${metric('Average weekly hours', averageWeekly == null ? null : `${averageWeekly} h`)}
          ${metric('Categories used', search.categories.length)}
          ${metric('Average categories per listing', averageCategories)}
          ${metric('Service-area businesses', search.serviceArea)}
          ${metric('Storefront businesses', Math.max(0, rows.length - (search.serviceArea || 0)))}
          ${metric('Paid ads', search.adNames ? search.adNames.length : search.ads)}
          ${metric('Search centre', search.center ? `${search.center.lat.toFixed(3)}, ${search.center.lng.toFixed(3)}` : null)}
          ${metric('Average distance', search.averageDistance == null ? null : `${search.averageDistance.toFixed(1)} km`)}
        </table>
      </div>
      <div class="section">
        <h2>Top results${search.rows.length > 20 ? ` <button type="button" data-action="toggle-rows">${state.searchAll ? 'Show top 20' : `Show all ${search.rows.length}`}</button>` : ''}</h2>
        <table class="results">
          <tr class="results-head"><th></th><th>Name</th><th>Rating</th><th>Reviews</th><th>km</th><th>Cats</th></tr>
          ${rows.map((row) => `<tr>
            <td>${row.rank}</td>
            <td><b>${esc(row.name)}</b>${row.category ? `<span>${esc(row.category)}</span>` : ''}</td>
            <td>${row.rating == null ? '—' : row.rating.toFixed(1)}</td>
            <td>${row.reviewCount == null ? '—' : row.reviewCount}</td>
            <td>${row.distance == null ? '—' : row.distance.toFixed(1)}</td>
            <td>${row.categoryCount == null ? '—' : row.categoryCount}</td>
          </tr>`).join('')}
        </table>
      </div>
      ${search.categories.length ? `<div class="section">
        <h2>Categories used</h2>
        <table>
          <tr class="results-head"><th>Category</th><th>Listings</th><th>As primary</th></tr>
          ${search.categories.map((item) => {
            const asPrimary = rows.filter((row) => row.category === item.label).length;
            return `<tr><td>${esc(item.label)}</td><td>${item.count}</td><td>${asPrimary}</td></tr>`;
          }).join('')}
        </table>
      </div>` : ''}
      <footer>${esc(BRAND.tagline)} · <a href="${esc(BRAND.site)}" target="_blank" rel="noopener">orrnobmahmudseo.com</a> · <a href="${esc(BRAND.site)}#feedback" target="_blank" rel="noopener">Send feedback</a></footer>
    </div>
    <button id="chip" type="button" data-action="open" title="Open the Localens search overview"><span class="dot"></span>Localens${rows.length ? ` · ${rows.length} results` : ''}</button>`;
  }

  function applyPanelPos(panel) {
    if (!panel) return;
    if (state.panelPos) {
      panel.style.right = 'auto';
      panel.style.left = `${state.panelPos.left}px`;
      panel.style.top = `${state.panelPos.top}px`;
    }
    if (state.panelSize) {
      panel.style.width = `${state.panelSize.width}px`;
      panel.style.height = `${state.panelSize.height}px`;
    }
  }

  function renderSearch() {
    ensureHost();
    if (!enabled) {
      shadow.innerHTML = '';
      return;
    }
    if (state.closed && state.closedFor === ((state.place && state.place.url) || (state.search && state.search.url))) {
      shadow.innerHTML = '';
      return;
    }
    if (!state.search) {
      shadow.innerHTML = '';
      return;
    }
    shadow.innerHTML = `<style>${styles()}</style>${searchPanelHtml(state.search)}`;
    const panel = shadow.getElementById('panel');
    const chip = shadow.getElementById('chip');
    if (panel) panel.hidden = state.minimized;
    if (chip) chip.hidden = !state.minimized;
    applyPanelPos(panel);
  }

  function markSvg() {
    return `<svg class="mark" viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="#0B0F14"></rect>
      <circle cx="31" cy="30" r="14" stroke="#C8F169" stroke-width="5"></circle>
      <circle cx="31" cy="30" r="4.2" fill="#C8F169"></circle>
      <path d="M42 41L51 50" stroke="#C8F169" stroke-width="5" stroke-linecap="round"></path>
    </svg>`;
  }

  function render() {
    ensureHost();
    if (!enabled) {
      shadow.innerHTML = '';
      return;
    }
    if (state.closed && state.closedFor === ((state.place && state.place.url) || (state.search && state.search.url))) {
      shadow.innerHTML = '';
      return;
    }
    if (state.tab === 'search' && state.search) {
      renderSearch();
      return;
    }
    if (!state.place || !state.result) {
      shadow.innerHTML = '';
      return;
    }
    shadow.innerHTML = `<style>${styles()}</style>${panelHtml(state.place, state.result)}`;
    const panel = shadow.getElementById('panel');
    const chip = shadow.getElementById('chip');
    if (panel) panel.hidden = state.minimized;
    if (chip) chip.hidden = !state.minimized;
    applyPanelPos(panel);
  }

  function download(filename, content, type) {
    const blob = new Blob([content], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.rel = 'noopener';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }

  function openReport(print) {
    try {
      chrome.runtime.sendMessage({
        type: 'localens-open-report',
        html: A.reportHtml(state.place, state.result, { search: state.search, competitors: competitorPlacesFor() }),
        title: A.reportTitle(state.place),
        print: print === true,
      });
    } catch {
      // The extension was reloaded; the next page load will restore the script.
    }
  }

  function action(name, button) {
    if (name === 'auto') {
      autoOpen = !autoOpen;
      chrome.storage.local.set({ autoOpen });
      if (state.place && state.result) render();
      else if (state.search) renderSearch();
      return;
    }
    if (name === 'tab') {
      const tab = button && button.getAttribute('data-tab');
      if (tab === 'search' && state.search) {
        state.tab = 'search';
        renderSearch();
      } else if (tab === 'listing' && state.place) {
        state.tab = 'listing';
        render();
      }
      return;
    }
    if (name === 'dismiss-hint') {
      hintDismissed = true;
      chrome.storage.local.set({ hintDismissed: true });
      if (state.place && state.result) render();
      else if (state.search) renderSearch();
      return;
    }
    if (name === 'close') {
      state.closed = true;
      state.closedFor = (state.place && state.place.url) || (state.search && state.search.url) || '';
      if (shadow) shadow.innerHTML = '';
      return;
    }
    if (name === 'review-later' || name === 'review-never' || name === 'review-open') {
      if (reviewState) {
        if (name === 'review-later') reviewState.laterUntil = Date.now() + 3 * 24 * 60 * 60 * 1000;
        if (name === 'review-never') reviewState.never = true;
        if (name === 'review-open') reviewState.done = true;
        chrome.storage.local.set({ reviewPrompt: reviewState });
      }
      state.reviewShow = false;
      render();
      return;
    }
    if (name === 'copy-topic' && button) {
      const keyword = button.getAttribute('data-topic') || '';
      if (keyword && navigator.clipboard) {
        navigator.clipboard.writeText(keyword).then(() => {
          const previous = button.textContent;
          button.textContent = '✓';
          setTimeout(() => { button.textContent = previous; }, 1000);
        }).catch(() => {});
      }
      return;
    }
    if (name === 'copy' && state.place) {
      const url = state.place.url;
      if (navigator.clipboard) {
        navigator.clipboard.writeText(url).then(() => {
          if (button) {
            const copy = button.textContent;
            button.textContent = 'Copied';
            setTimeout(() => { button.textContent = copy; }, 1200);
          }
        }).catch(() => {});
      }
      return;
    }
    if (state.search && !state.place) {
      if (name === 'minimise') {
        state.minimized = true;
        state.dismissedFor = state.search.url;
        renderSearch();
        return;
      }
      if (name === 'open') {
        state.minimized = false;
        renderSearch();
        return;
      }
      if (name === 'csv' && A.csvSearch) {
        return download(`localens-search-${A.slug(state.search.query)}-${new Date().toISOString().slice(0, 10)}.csv`,
          A.csvSearch(state.search), 'text/csv;charset=utf-8');
      }
      if (name === 'toggle-rows') {
        state.searchAll = !state.searchAll;
        renderSearch();
        return;
      }
      return;
    }
    if (!state.place || !state.result) return;
    if (name === 'minimise') {
      state.minimized = true;
      state.dismissedFor = state.place.url;
      render();
      return;
    }
    if (name === 'open') {
      state.minimized = false;
      render();
      return;
    }
    if (name === 'scan') {
      scanAbout();
      return;
    }
    if (name === 'report') return openReport(false);
    if (name === 'pdf') return openReport(true);
    if (name === 'html') {
      return download(A.reportFilename(state.place), A.reportHtml(state.place, state.result, { search: state.search, competitors: competitorPlacesFor() }), 'text/html;charset=utf-8');
    }
    if (name === 'csv') {
      return download(A.reportFilename(state.place).replace(/\.html$/, '.csv'), A.csv(state.place, state.result, state.search, { competitors: competitorPlacesFor() }), 'text/csv;charset=utf-8');
    }
  }

  function showTip(el, text) {
    let tip = shadow.getElementById('tip');
    if (!tip) {
      tip = document.createElement('div');
      tip.id = 'tip';
      shadow.append(tip);
    }
    tip.textContent = text;
    tip.hidden = false;
    const rect = el.getBoundingClientRect();
    tip.style.left = `${Math.max(8, Math.min(window.innerWidth - 250, rect.left))}px`;
    tip.style.top = `${Math.min(window.innerHeight - 44, rect.bottom + 6)}px`;
  }

  function hideTip() {
    const tip = shadow.getElementById('tip');
    if (tip) tip.hidden = true;
  }

  function bind() {
    ensureHost();
    if (shadow.__localensBound) return;
    shadow.__localensBound = true;
    shadow.addEventListener('click', (event) => {
      const button = event.target.closest && event.target.closest('[data-action]');
      if (button) action(button.getAttribute('data-action'), button);
    });
    shadow.addEventListener('change', (event) => {
      const input = event.target.closest && event.target.closest('[data-action="auto"]');
      if (!input) return;
      autoOpen = input.checked;
      chrome.storage.local.set({ autoOpen });
    });
    shadow.addEventListener('pointerdown', (event) => {
      const header = event.target.closest && event.target.closest('header');
      if (!header || event.target.closest('button, input, label, a')) return;
      const panel = shadow.getElementById('panel');
      if (!panel) return;
      event.preventDefault();
      if (header.setPointerCapture) header.setPointerCapture(event.pointerId);
      const rect = panel.getBoundingClientRect();
      const startX = event.clientX;
      const startY = event.clientY;
      const move = (moveEvent) => {
        panel.style.right = 'auto';
        panel.style.left = `${Math.max(0, rect.left + moveEvent.clientX - startX)}px`;
        panel.style.top = `${Math.max(0, rect.top + moveEvent.clientY - startY)}px`;
      };
      const done = () => {
        header.removeEventListener('pointermove', move);
        state.panelPos = { left: panel.offsetLeft, top: panel.offsetTop };
        chrome.storage.local.set({ panelPos: state.panelPos });
      };
      header.addEventListener('pointermove', move);
      header.addEventListener('pointerup', done, { once: true });
    });
    shadow.addEventListener('dblclick', (event) => {
      if (!event.target.closest || !event.target.closest('header')) return;
      const panel = shadow.getElementById('panel');
      if (panel) { panel.style.left = ''; panel.style.top = ''; panel.style.right = ''; panel.style.width = ''; panel.style.height = ''; }
      state.panelPos = null;
      state.panelSize = null;
      chrome.storage.local.set({ panelPos: null, panelSize: null });
    });
    shadow.addEventListener('mouseover', (event) => {
      const el = event.target.closest && event.target.closest('[title]');
      if (!el || el.id === 'tip') return;
      const text = el.getAttribute('title');
      if (!text) return;
      el.setAttribute('data-tip', text);
      el.removeAttribute('title');
      showTip(el, text);
    });
    shadow.addEventListener('mouseout', (event) => {
      const el = event.target.closest && event.target.closest('[data-tip]');
      if (!el) return;
      if (event.relatedTarget && el.contains(event.relatedTarget)) return;
      el.setAttribute('title', el.getAttribute('data-tip'));
      el.removeAttribute('data-tip');
      hideTip();
    });
  }

  function signature(place) {
    if (!place) return '';
    return [
      place.name, place.category, place.address, place.website, place.phone,
      place.hours, place.rating, place.reviewCount, place.hasPhotos, place.claimed,
      place.bookingUrl, place.plusCode, place.utm, place.placeId, place.serviceArea,
      place.reviewDistribution.map((row) => `${row.stars}:${row.count}`).join(','),
      place.reviewTopics.map((topic) => `${topic.label}:${topic.count}`).join(','),
      place.ownerPost ? `${place.ownerPost.text}:${place.ownerPost.when}` : '',
      place.photoTabs.join(','), place.hasVideos, place.popularTimes,
      place.photoCount, place.services ? place.services.length : 0,
      place.ownerPosts ? place.ownerPosts.length : 0,
      place.hoursTable ? place.hoursTable.length : 0,
      place.placeId, place.kgId, place.profileId, place.featureId, place.peopleTypicallySpend,
      place.status ? place.status.label : '', place.priceRange, place.googleSummary ? place.googleSummary.short : '',
      place.highlights ? place.highlights.length : 0, place.moreHours ? place.moreHours.length : 0,
      place.holidayHours ? place.holidayHours.length : 0, place.postDates ? place.postDates.length : 0,
      place.ratingCounts ? place.ratingCounts.join(',') : '',
      place.popularDays ? place.popularDays.length : 0, place.headerImages ? place.headerImages.length : 0,
      place.gallery ? place.gallery.length : 0, place.hasVideo, place.videos ? place.videos.length : 0,
      place.aboutScanned ? place.aboutSections.map((section) => section.title).join(',') : '',
      place.url,
    ].join('|');
  }

  function tick() {
    if (state.scanning) return;
    if (!enabled) {
      if (shadow) shadow.innerHTML = '';
      return;
    }
    if (isSearchPage()) {
      const search = scrapeSearch();
      if (!search) return;
      const next = `search|${search.query}|${search.rows.length}|${search.averageRating}|${search.averageReviews}|${search.categories.map((item) => `${item.label}:${item.count}`).join(',')}|${search.url}`;
      if (next === state.signature) return;
      const previousUrl = state.search && state.search.url;
      const hiddenSearch = state.hiddenSearch
        && (!state.hiddenSearch.query || !search.query || state.hiddenSearch.query === search.query)
        ? searchFromHidden(state.hiddenSearch)
        : null;
      state.search = mergeSearch(search, hiddenSearch);
      state.place = null;
      state.result = null;
      state.signature = next;
      if (previousUrl && previousUrl !== search.url) {
        state.dismissedFor = '';
        state.closed = false;
        state.closedFor = '';
      }
      state.tab = 'search';
      bind();
      state.minimized = !autoOpen || state.dismissedFor === search.url;
      renderSearch();
      return;
    }

    let place = scrape();
    if (place) {
      let hidden = null;
      if (state.hiddenPlace) {
        const match = (state.hiddenPlace.cid && state.hiddenPlace.cid === place.cid) || state.hiddenPlace.name === place.name;
        if (match) hidden = state.hiddenPlace;
      }
      if (!hidden && state.hiddenSearch && Array.isArray(state.hiddenSearch.places)) {
        hidden = state.hiddenSearch.places.find((candidate) => (place.cid && candidate.cid === place.cid) || candidate.name === place.name) || null;
      }
      if (hidden) place = mergePlace(place, hidden);
    }
    const next = signature(place);
    if (next === state.signature) return;
    const previousUrl = state.place && state.place.url;
    state.signature = next;
    state.place = place;
    state.result = place ? A.audit(place) : null;
    if (!place) {
      state.minimized = false;
      state.dismissedFor = '';
      if (shadow) shadow.innerHTML = '';
      return;
    }
    if (!previousUrl || previousUrl !== place.url) {
      state.dismissedFor = '';
      state.closed = false;
      state.closedFor = '';
      state.tab = 'listing';
      maybeCountReviewView();
    }
    bind();
    state.minimized = !autoOpen || state.dismissedFor === place.url;
    render();
  }

  window.addEventListener('message', (event) => {
    if (!event.data || event.data.source !== BRIDGE_SOURCE) return;
    if (event.origin && event.origin !== location.origin) return;
    const { url, text } = event.data;
    if (!text) return;
    try {
      const body = text.replace(/^\)\]\}'\s*/, '');
      const data = JSON.parse(body);
      if (/\/maps\/preview\/place/.test(url)) {
        let place = data[6] ? P.parsePlace(data[6]) : null;
        if (!place) {
          const found = P.findPlaces(data);
          place = found[0] || null;
        }
        if (place) applyHiddenPlace(place);
      } else if (/\/search\?tbm=map/.test(url)) {
        const search = P.parseSearch(data);
        if (search) applyHiddenSearch(search);
      } else if (url === 'app-state') {
        const places = P.findPlaces(data);
        const heading = clean(document.querySelector('h1')?.textContent);
        const match = places.find((place) => place.name === heading
          || (state.place && place.cid === state.place.cid));
        if (match) applyHiddenPlace(match);
        else if (isSearchPage() && places.length > 1) applyHiddenSearch({ query: '', places });
      }
    } catch { /* payload was not a complete JSON document */ }
  });

  try { document.dispatchEvent(new CustomEvent('localens-ready')); } catch { /* ignore */ }
  try { window.postMessage({ source: 'localens-page-ready' }, location.origin); } catch { /* ignore */ }

  chrome.storage.local.get({ enabled: true, autoOpen: true, panelPos: null, panelSize: null, hintDismissed: false, reviewPrompt: { views: 0, done: false, never: false, laterUntil: 0 } }, (settings) => {
    enabled = settings.enabled !== false;
    autoOpen = settings.autoOpen !== false;
    state.panelPos = settings.panelPos || null;
    state.panelSize = settings.panelSize || null;
    hintDismissed = settings.hintDismissed === true;
    reviewState = settings.reviewPrompt || { views: 0, done: false, never: false, laterUntil: 0 };
    if (state.place) {
      if (reviewState.views === 0) maybeCountReviewView();
      else if (!reviewState.done && !reviewState.never && (!reviewState.laterUntil || reviewState.laterUntil <= Date.now())) {
        state.reviewShow = reviewState.views >= 3;
      }
      render();
    }
    tick();
  });

  if (P && typeof P.configure === 'function' && chrome.runtime && typeof chrome.runtime.sendMessage === 'function') {
    try {
      chrome.runtime.sendMessage({ type: 'localens-get-config' }, (response) => {
        if (chrome.runtime.lastError || !response || !response.fields) return;
        P.configure(response.fields);
      });
    } catch { /* background not available */ }
  }
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.autoOpen) autoOpen = changes.autoOpen.newValue !== false;
    if (changes.hintDismissed) {
      hintDismissed = changes.hintDismissed.newValue === true;
      if (state.place && state.result) render();
    }
    if (changes.enabled) {
      enabled = changes.enabled.newValue !== false;
      if (!enabled) {
        if (shadow) shadow.innerHTML = '';
      } else if (state.place && state.result) {
        render();
      } else if (state.search) {
        renderSearch();
      } else {
        tick();
      }
    }
  });

  chrome.runtime.onMessage.addListener((message) => {
    if (!message || message.type !== 'localens-show-panel') return;
    enabled = true;
    state.closed = false;
    state.minimized = false;
    if (state.place && state.result) render();
    else if (state.search) renderSearch();
    else tick();
  });

  setInterval(tick, 1200);
  tick();
})();


