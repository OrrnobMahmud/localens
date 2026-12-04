// Localens audit rules and report builder.
// Clean-room implementation: it consumes a normalised place object and has no dependency on any
// third-party extension code.

(function (root) {
  'use strict';

  const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));

  const slug = (value) => String(value || 'listing')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'listing';

  const fmt = (value) => (value == null || value === '' ? '—' : String(value));

  const has = (value) => Boolean(value && String(value).trim());

  function utmPair(item) {
    if (item == null) return null;
    if (typeof item === 'string') {
      const text = item.trim();
      if (!text) return null;
      const split = text.indexOf('=');
      return split === -1
        ? { key: text, value: '' }
        : { key: text.slice(0, split), value: text.slice(split + 1) };
    }
    if (Array.isArray(item)) {
      if (!item.length) return null;
      return { key: item[0], value: item.length > 1 ? item[1] : '' };
    }
    if (typeof item === 'object') {
      let key = null;
      if (item.key != null) key = item.key;
      else if (item.name != null) key = item.name;
      else if (item.label != null) key = item.label;
      else if (item.param != null) key = item.param;
      if (!has(key)) return null;
      let value = '';
      if (item.value != null) value = item.value;
      else if (item.val != null) value = item.val;
      return { key: String(key), value: String(value) };
    }
    return null;
  }

  function ratingRows(place) {
    const counts = place && place.ratingCounts;
    if (Array.isArray(counts) && counts.length === 5
      && counts.every((count) => Number.isInteger(count) && count >= 0)) {
      return counts.map((count, index) => ({ stars: 5 - index, count }));
    }
    const distribution = place && Array.isArray(place.reviewDistribution) ? place.reviewDistribution : [];
    if (!distribution.length) return [];
    return [5, 4, 3, 2, 1].map((stars) => {
      const row = distribution.find((entry) => entry && entry.stars === stars);
      const count = row && Number.isFinite(row.count) ? row.count : 0;
      return { stars, count };
    });
  }

  function scoreWording(result) {
    const parity = root.LocalensParity;
    if (parity && typeof parity.scoreLabel === 'function') {
      const mapped = parity.scoreLabel(result && result.score, result);
      if (mapped && typeof mapped === 'object') {
        return {
          label: mapped.label != null ? mapped.label : result.label,
          tone: mapped.tone != null ? mapped.tone : result.tone,
        };
      }
    }
    return { label: result.label, tone: result.tone };
  }

  function audit(place) {
    const findings = [];
    const add = (severity, area, title, detail, points) => {
      findings.push({ severity, area, title, detail, points });
    };

    if (!has(place.website)) {
      add('high', 'Profile', 'No website on the profile',
        'Add the business website so customers can check services and book directly from Maps.', 15);
    }
    if (!has(place.phone)) {
      add('high', 'Profile', 'No phone number',
        'Add a local phone number. Calls are one of the highest-intent actions on a Maps listing.', 10);
    }
    if (!has(place.hours)) {
      add('medium', 'Profile', 'No opening hours',
        'Add regular opening hours. Listings without hours are less useful and look less complete.', 8);
    }
    if (!has(place.category)) {
      add('medium', 'Profile', 'No primary category',
        'Choose the most specific primary category. It is the strongest relevance signal on the listing.', 8);
    }
    if (Number.isFinite(place.reviewCount) && place.reviewCount < 25) {
      add('medium', 'Reviews', 'Fewer than 25 reviews',
        `This profile shows ${fmt(place.reviewCount)} reviews. A steady review request habit builds trust and recency.`, 8);
    }
    if (Number.isFinite(place.rating) && place.rating > 0 && place.rating < 4) {
      add('medium', 'Reviews', 'Rating below 4.0',
        `The rating is ${fmt(place.rating)}. Reply to recent reviews and fix the recurring complaint before asking for more.`, 8);
    }
    if (place.hasPhotos === false) {
      add('medium', 'Photos', 'No photos on the profile',
        'Add recent exterior, interior and team photos. Photos are one of the first things a customer checks.', 8);
    }
    if (Number.isFinite(place.photoCount) && place.photoCount > 0 && place.photoCount < 10) {
      add('medium', 'Photos', 'Fewer than 10 photos',
        `The payload shows ${place.photoCount} photos. Add recent exterior, interior and team photos.`, 8);
    }
    if (place.aboutScanned && Array.isArray(place.services) && place.services.length === 0) {
      add('low', 'Services', 'No services listed',
        'Add the services customers can book. Service names are indexed and help relevance.', 4);
    }
    if (place.aboutScanned && !has(place.description)) {
      add('low', 'Profile', 'No description',
        'Write a short description with the service, area and what makes the business different.', 4);
    }
    if (place.aboutScanned && Array.isArray(place.aboutSections) && place.aboutSections.length === 0
      && Array.isArray(place.services) && place.services.length === 0) {
      add('low', 'Profile', 'No About details',
        'Add service options, offerings and attributes in the About tab so the profile answers common questions.', 2);
    }
    if (place.googleSummary && !has(place.googleSummary.short) && !has(place.googleSummary.long)) {
      add('low', 'Profile', 'No Google summary',
        'Google has no business summary to show. Add a description so a short summary can be generated.', 2);
    }
    if (typeof place.priceRange === 'string' && !has(place.priceRange)) {
      add('low', 'Profile', 'No price range',
        'Add a price range if the business has a typical spend per person.', 2);
    }
    if (Array.isArray(place.postDates) && place.postDates.length && !place.postDates.some((post) => post.recent)) {
      add('low', 'Posts', 'No recent owner post',
        'The latest owner post is over 30 days old. A recent update keeps the profile active.', 3);
    }
    if (Array.isArray(place.bookingLinks) && place.bookingLinks.length === 0 && !place.bookingUrl) {
      add('low', 'Profile', 'No booking link',
        'Add a booking link if customers can book or order directly.', 2);
    }
    if (has(place.website) && place.utm === false) {
      add('low', 'Website', 'No UTM tracking on the website link',
        'Add UTM parameters to the profile website link so Maps and Search traffic can be separated in analytics.', 4);
    }
    const distribution = Array.isArray(place.reviewDistribution) ? place.reviewDistribution : [];
    const totalReviews = distribution.reduce((total, row) => total + row.count, 0);
    const oneStar = distribution.find((row) => row.stars === 1);
    if (totalReviews >= 10 && oneStar && oneStar.count / totalReviews > 0.2) {
      add('medium', 'Reviews', 'Negative reviews are a large share',
        `${Math.round(oneStar.count / totalReviews * 100)}% of the visible reviews are one star. Reply to them and fix the recurring cause.`, 8);
    }
    if (place.claimed === false) {
      add('low', 'Trust', 'Not claimed by the owner',
        'Claim the profile. An unclaimed listing cannot be fully managed and can look less trustworthy.', 6);
    }

    const score = Math.max(0, 100 - findings.reduce((total, finding) => total + finding.points, 0));
    const tone = score >= 80 ? 'good' : score >= 60 ? 'medium' : 'high';
    const label = score >= 80 ? 'Strong' : score >= 60 ? 'Needs work' : 'Weak';

    if (!findings.length) {
      findings.push({
        severity: 'note',
        area: 'Profile',
        title: 'No major issues found',
        detail: 'The core profile fields this audit checks are present. Keep hours, photos and reviews fresh.',
        points: 0,
      });
    }

    return { score, tone, label, findings };
  }

  function checklist(place) {
    const servicesKnown = Array.isArray(place.services);
    const aboutKnown = Array.isArray(place.aboutSections);
    const postKnown = Array.isArray(place.postDates);
    const bookingKnown = Array.isArray(place.bookingLinks);
    return [
      { label: 'Website', ok: has(place.website) },
      { label: 'Phone', ok: has(place.phone) },
      { label: 'Opening hours', ok: has(place.hours) },
      { label: 'Primary category', ok: has(place.category) },
      { label: 'Photos 10+', ok: Number.isFinite(place.photoCount) ? place.photoCount >= 10 : place.hasPhotos !== false },
      { label: '25+ reviews', ok: Number.isFinite(place.reviewCount) ? place.reviewCount >= 25 : true },
      { label: '4.0+ rating', ok: Number.isFinite(place.rating) ? place.rating >= 4 : true },
      { label: 'Claimed', ok: place.claimed !== false },
      { label: 'Description', ok: !place.aboutScanned || has(place.description) },
      { label: 'UTM tracking', ok: !has(place.website) || place.utm !== false },
      { label: 'Services listed', ok: !servicesKnown || place.services.length > 0 || !place.aboutScanned },
      { label: 'About details', ok: !place.aboutScanned || (aboutKnown && place.aboutSections.length > 0) },
      { label: 'Owner summary', ok: place.googleSummary == null || has(place.googleSummary.short || place.googleSummary.long) },
      { label: 'Price range', ok: place.priceRange == null || has(place.priceRange) },
      { label: 'Recent post', ok: !postKnown || place.postDates.some((post) => post.recent) },
      { label: 'Booking link', ok: !bookingKnown || place.bookingLinks.length > 0 || has(place.bookingUrl) },
    ];
  }

  function csvCell(value) {
    const text = String(value == null ? '' : value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  function csv(place, result, search, options = {}) {
    const parity = root.LocalensParity;
    const wording = scoreWording(result);
    const summary = place.googleSummary ? (place.googleSummary.short || place.googleSummary.long || '') : '';
    const weekly = parity ? parity.weeklyHours(place) : null;
    const steps = parity ? parity.ratingSteps(place) : [];
    const ownDistance = parity && search ? parity.placeDistance(place, search) : null;
    const averagePhotos = search
      ? (search.averagePhotos != null
        ? search.averagePhotos
        : (() => {
          const values = search.rows.map((row) => row.photoCount).filter((value) => Number.isFinite(value));
          return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
        })())
      : null;
    const rows = [
      ['Section', 'Type', 'Field', 'Value'],
      ['Summary', 'field', 'Business', place.name],
      ['Summary', 'field', 'Score', `${result.score}%`],
      ['Summary', 'field', 'Label', wording.label],
      ['Summary', 'field', 'Category', place.category],
      ['Summary', 'field', 'Address', place.address],
      ['Summary', 'field', 'Rating', place.rating],
      ['Summary', 'field', 'Reviews', place.reviewCount],
    ];

    result.findings.forEach((finding) => {
      rows.push(['What to improve', 'finding', finding.title,
        [finding.severity, finding.area, finding.detail].filter(Boolean).join(' | ')]);
    });

    checklist(place).forEach((item) => {
      rows.push(['Checklist', 'check', item.label, item.ok ? 'yes' : 'no']);
    });

    [
      ['Website', place.website],
      ['Phone', place.phone],
      ['Opening hours', place.hours],
      ['Primary category', place.category],
      ['Address', place.address],
      ['Photos', place.photoCount],
      ['Weekly hours', weekly ? weekly.total : null],
      ['Price range', place.priceRange],
      ['Timezone', place.timezone],
      ['Status', place.status ? place.status.label : null],
    ].forEach(([label, value]) => rows.push(['Profile details', 'field', label, value]));

    (place.reviewDistribution || []).forEach((row) => {
      rows.push(['Review breakdown', 'rating', `${row.stars} stars`, row.count]);
    });
    if (Array.isArray(place.ratingCounts)) {
      place.ratingCounts.forEach((count, index) => rows.push(['Review breakdown', 'ratingCounts', `${5 - index} stars`, count]));
    }
    if (place.latestMedia && place.latestMedia.newest != null) {
      rows.push(['Latest media', 'date', 'Newest upload', new Date(place.latestMedia.newest).toISOString().slice(0, 10)]);
    }
    (place.reviewTopics || []).forEach((topic) => {
      rows.push(['Review topics', 'topic', topic.label, topic.count]);
    });
    if (place.ownerPost) {
      rows.push(['Latest from the owner', 'post', place.ownerPost.when, place.ownerPost.text]);
    }
    if (place.popularTimes) {
      rows.push(['Popular times', 'text', 'Busy times', place.popularTimes]);
    }
    (place.aboutSections || []).forEach((section) => {
      rows.push(['Details', 'attribute', section.title, section.items.join(' | ')]);
    });
    (place.services || []).forEach((service) => {
      rows.push(['Services', 'service', service.name, service.description]);
    });
    (Array.isArray(place.gallery) && place.gallery.length ? place.gallery : (place.headerImages || [])).forEach((url, index) => {
      rows.push(['Photos', 'image', `#${index + 1}`, url]);
    });
    (place.videos || []).forEach((video, index) => {
      rows.push(['Photos', 'video', `#${index + 1}`, video.src || video.thumb || '']);
    });
    (place.popularDays || []).forEach((day) => {
      (day.hours || []).forEach((hour) => {
        rows.push(['Popular times', 'hour', `Day ${day.day} ${hour.hour}:00`, `${hour.busy}%${hour.text ? ` · ${hour.text}` : ''}`]);
      });
    });
    (place.hoursTable || []).forEach((row) => {
      rows.push(['Opening hours', 'hours', row.day, row.hours]);
    });
    [
      ['Booking', place.bookingUrl || (place.bookingLinks && place.bookingLinks[0] && place.bookingLinks[0].url)],
      ['UTM tracking', place.utm ? 'present' : 'none'],
      ['Plus code', place.plusCode],
      ['Place ID', place.placeId],
      ['KG ID', place.kgId],
      ['Profile ID', place.profileId],
      ['Feature ID', place.featureId],
      ['Coordinates', place.coords ? `${place.coords.lat},${place.coords.lng}` : null],
      ['Edit link', place.editLink],
      ['Category IDs', Array.isArray(place.categoryIds) ? place.categoryIds.join(' ') : null],
      ['Reviews URL', place.reviewsUrl],
      ['Claim link', place.claimLink],
      ['Service area', place.serviceArea ? 'yes' : 'no'],
      ['CID', place.cid],
    ].forEach(([label, value]) => rows.push(['IDs', 'field', label, value]));

    if (Array.isArray(place.utmParams) && place.utmParams.length) {
      place.utmParams.map(utmPair).filter(Boolean).forEach((pair) => {
        rows.push(['UTM params', 'param', pair.key, pair.value]);
      });
    }

    if (summary) rows.push(['Summary', 'summary', 'Google summary', summary]);
    (place.highlights || []).forEach((group) => {
      (group.items || []).forEach((item) => rows.push(['Highlights', 'highlight', `${group.group || 'Highlights'} - ${item.name}`, item.thumb]));
    });
    (place.moreHours || []).forEach((item) => rows.push(['Opening hours', 'additional', item.label, (item.days || []).join(', ')]));
    (place.holidayHours || []).forEach((item) => rows.push(['Opening hours', 'holiday', item.date ? item.date.join('-') : 'holiday', item.note || item.source]));
    if (place.locationAreas) {
      const areas = place.locationAreas;
      if (areas.locatedIn && areas.locatedIn.name) rows.push(['Location', 'area', 'Located in', areas.locatedIn.name]);
      (areas.areas || []).forEach((area) => rows.push(['Location', 'area', area.kind || 'area', area.name]));
      (areas.atThisPlace || []).forEach((area) => rows.push(['Location', 'atThisPlace', area.name, area.featureId]));
    }
    (place.postDates || []).forEach((post, index) => rows.push(['Posts', 'date', `#${index + 1}`, `${new Date(post.published * 1000).toISOString().slice(0, 10)}${post.recent ? ' (recent)' : ''}`]));

    if (search && Array.isArray(search.rows) && search.rows.length) {
      const match = search.rows.find((row) => (place.cid && row.cid === place.cid) || row.name === place.name);
      rows.push(['vs. search', 'metric', 'Query', search.query]);
      rows.push(['vs. search', 'metric', 'Rating', `${fmt(place.rating)} | avg ${fmt(search.averageRating)}`]);
      rows.push(['vs. search', 'metric', 'Reviews', `${fmt(place.reviewCount)} | avg ${fmt(search.averageReviews)}`]);
      rows.push(['vs. search', 'metric', 'Photos', `${fmt(place.photoCount)} | avg ${fmt(averagePhotos)}`]);
      rows.push(['vs. search', 'metric', 'Distance', `${(match && Number.isFinite(match.distance) ? match.distance : ownDistance) == null ? '' : (match && Number.isFinite(match.distance) ? match.distance : ownDistance).toFixed(2)} | avg ${search.averageDistance == null ? '' : search.averageDistance.toFixed(2)}`]);
      rows.push(['vs. search', 'metric', 'Weekly hours', `${weekly == null ? '' : weekly.total} | avg ${fmt(search.averageWeeklyHours)}`]);
      rows.push(['vs. search', 'metric', 'Position', match ? `#${match.rank} of ${search.rows.length}` : `not in top ${search.rows.length}`]);
      const needed = search.averageRating != null && place.rating != null && place.reviewCount > 0
        && search.averageRating > place.rating && search.averageRating < 5
        ? Math.ceil(place.reviewCount * (search.averageRating - place.rating) / (5 - search.averageRating))
        : null;
      rows.push(['vs. search', 'metric', '5★ reviews to average', needed == null ? '' : needed]);
      search.rows.forEach((row) => rows.push(['Search results', 'result', `#${row.rank} ${row.name}`, `${fmt(row.rating)} | ${fmt(row.reviewCount)} reviews`]));
      (search.categories || []).forEach((item) => rows.push(['Categories competitors use', 'category', item.label, item.count]));
    }

    const competitors = root.LocalensCompetitors && typeof root.LocalensCompetitors.summary === 'function' && Array.isArray(options.competitors)
      ? root.LocalensCompetitors.summary(place, options.competitors)
      : null;
    if (competitors) {
      if (competitors.categories) {
        competitors.categories.missing.forEach((item) => rows.push(['Competitor gaps', 'category', item.name, `${item.count} of ${options.competitors.length}`]));
      }
      if (competitors.services) {
        competitors.services.missing.forEach((item) => rows.push(['Competitor gaps', 'service', item.name, `${item.count} of ${options.competitors.length}`]));
      }
      if (competitors.attributes) {
        competitors.attributes.missing.forEach((item) => rows.push(['Competitor gaps', 'attribute', item.group ? `${item.group}: ${item.name}` : item.name, `${item.count} of ${options.competitors.length}`]));
      }
      if (competitors.hours && (competitors.hours.own != null || competitors.hours.average != null)) {
        rows.push(['Competitor gaps', 'hours', 'Own weekly hours', competitors.hours.own == null ? '' : Math.round(competitors.hours.own)]);
        rows.push(['Competitor gaps', 'hours', 'Competitor average', competitors.hours.average == null ? '' : Math.round(competitors.hours.average)]);
      }
    }

    steps.forEach((step) => rows.push(['Rating steps', 'step', step.target.toFixed(1), step.needed]));
    return rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }

  function csvSearch(search) {
    const rows = [['Rank', 'Name', 'Rating', 'Reviews', 'Category', 'Address', 'Distance (km)']];
    search.rows.forEach((row) => rows.push([
      row.rank, row.name, row.rating, row.reviewCount, row.category, row.address,
      row.distance == null ? '' : row.distance.toFixed(2),
    ]));
    return rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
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

  function photoGridHtml(place) {
    const videos = Array.isArray(place.videos) ? place.videos : [];
    const images = Array.isArray(place.gallery) && place.gallery.length
      ? place.gallery.slice(0, 9)
      : (Array.isArray(place.headerImages) ? place.headerImages.slice(0, 9) : []);
    const video = videos.find((item) => item && item.src) || null;
    const poster = video ? video.thumb : (videos[0] ? videos[0].thumb : '');
    if (!images.length && !video && !poster) return '';
    return `${place.hasVideo ? '<p class="muted">Includes video</p>' : ''}${video ? `<video class="photo-video" controls preload="metadata" ${poster ? `poster="${esc(poster)}"` : ''} src="${esc(video.src)}"></video>` : ''}<div class="photo-grid">${images.map((src) => `<a href="${esc(src)}" target="_blank" rel="noopener"><img src="${esc(src)}" alt="Listing photo"></a>`).join('')}</div>`;
  }

  function highlightsBlock(place) {
    const groups = Array.isArray(place.highlights) ? place.highlights : [];
    if (!groups.length) return '';
    return groups.map((group) => `<div class="about-group"><h3>${esc(group.group || 'Highlights')}</h3>
      ${group.items && group.items.length ? `<div class="topics">${group.items.map((item) => `<span class="topic">${esc(item.name)}</span>`).join('')}</div>` : ''}
      ${group.items && group.items.some((item) => item.thumb) ? `<div class="photo-grid">${group.items.filter((item) => item.thumb).slice(0, 9).map((item) => `<a href="${esc(item.thumb)}" target="_blank" rel="noopener"><img src="${esc(item.thumb)}" alt="${esc(item.name)}"></a>`).join('')}</div>` : ''}
    </div>`).join('');
  }

  function locationBlock(place) {
    const location = place.locationAreas;
    if (!location) return '';
    const parts = [];
    if (location.locatedIn && location.locatedIn.name) parts.push(`Located in ${esc(location.locatedIn.name)}`);
    if (location.areas && location.areas.length) parts.push(location.areas.map((area) => esc(area.name)).join(' · '));
    if (location.atThisPlace && location.atThisPlace.length) parts.push(`At this place: ${location.atThisPlace.map((area) => esc(area.name)).join(', ')}`);
    return parts.length ? `<div class="post">${parts.join('<br>')}</div>` : '';
  }

  function hoursExtraRows(place) {
    const rows = [];
    (place.moreHours || []).forEach((item) => rows.push([item.label, (item.days || []).join(', ')]));
    (place.holidayHours || []).forEach((item) => rows.push([`Holiday${item.date ? ` ${item.date.join('-')}` : ''}`, item.note || item.source]));
    return rows;
  }


  function reportTitle(place) {
    return `${place.name || 'Listing'} | Localens audit`;
  }

  function reportFilename(place) {
    return `localens-${slug(place.name)}-${new Date().toISOString().slice(0, 10)}.html`;
  }

  function ring(score, label, tone) {
    const radius = 44;
    const circumference = 2 * Math.PI * radius;
    const filled = Math.max(0, Math.min(100, score)) / 100 * circumference;
    return `<div class="ring" data-tone="${esc(tone || 'neutral')}" aria-label="Score ${score} out of 100">
      <svg viewBox="0 0 110 110" aria-hidden="true">
        <circle cx="55" cy="55" r="${radius}" class="ring-track"></circle>
        <circle cx="55" cy="55" r="${radius}" class="ring-value"
          stroke-dasharray="${filled.toFixed(2)} ${circumference.toFixed(2)}"></circle>
      </svg>
      <div class="ring-text"><b>${score}%</b><span>${esc(label)}</span></div>
    </div>`;
  }

  function reportHtml(place, result, options = {}) {
    const parity = root.LocalensParity;
    const wording = scoreWording(result);
    const font = root.LOCALENS && root.LOCALENS.font;
    const weekly = parity ? parity.weeklyHours(place) : null;
    const steps = parity ? parity.ratingSteps(place) : [];
    const ownDistance = parity && options.search ? parity.placeDistance(place, options.search) : null;
    const fontFace = font
      ? `@font-face{font-family:"Geist";src:url("${font}") format("woff2");font-weight:100 900;font-style:normal;font-display:swap;}`
      : '';
    const when = new Date(place.scrapedAt || Date.now()).toLocaleDateString('en-GB', {
      day: 'numeric', month: 'long', year: 'numeric',
    });
    const summary = place.googleSummary ? (place.googleSummary.short || place.googleSummary.long || '') : '';
    const statusLabel = place.status ? place.status.label : '';
    const categories = Array.isArray(place.categories) && place.categories.length ? place.categories : (place.category ? [place.category] : []);
    const categoryPills = categories.length ? `<section class="card">
      <div class="card-head"><span class="label">Categories</span></div>
      <div class="topics">${categories.map((category, index) => `<span class="topic ${index ? '' : 'primary'}">${esc(category)}</span>`).join('')}</div>
    </section>` : '';
    const howtoHtml = `<section class="card">
      <div class="card-head"><span class="label">How to read this score</span></div>
      <div class="post">100% means every core field this audit checks is present. High findings cost the most points, then medium, then low. Treat the list as opportunities, not a grade.</div>
    </section>`;
    const profile = [
      ['Website', place.website],
      ['Phone', place.phone],
      ['Opening hours', place.hours],
      ['Primary category', place.category],
      ['Address', place.address],
      ['Rating', place.rating == null ? null : `${place.rating} stars`],
      ['Reviews', place.reviewCount == null ? null : `${place.reviewCount}`],
      ['Photos', place.photoCount == null ? null : `${place.photoCount}`],
      ['Weekly hours', weekly ? `${weekly.total} h/week` : null],
      ['Price range', place.priceRange],
      ['Timezone', place.timezone],
      ['Status', statusLabel],
    ];
    const checks = checklist(place);
    const reviewRows = ratingRows(place);
    const reviewTotal = reviewRows.reduce((total, row) => total + row.count, 0);
    const topics = Array.isArray(place.reviewTopics) ? place.reviewTopics : [];
    const owner = place.ownerPost;
    const about = Array.isArray(place.aboutSections) ? place.aboutSections : [];
    const highlights = highlightsBlock(place);
    const locationBlockHtml = locationBlock(place);
    const hoursExtra = hoursExtraRows(place);
    const ids = [
      ['Booking', place.bookingUrl || (place.bookingLinks && place.bookingLinks[0] && place.bookingLinks[0].url)],
      ['UTM tracking', place.utm ? 'Present on the website link' : 'None on the website link'],
      ['Plus code', place.plusCode],
      ['Place ID', place.placeId],
      ['KG ID', place.kgId],
      ['Profile ID', place.profileId],
      ['Feature ID', place.featureId],
      ['Category IDs', Array.isArray(place.categoryIds) && place.categoryIds.length ? place.categoryIds.join(', ') : null],
      ['Reviews URL', place.reviewsUrl],
      ['Claim link', place.claimLink],
      ['Coordinates', place.coords && Number.isFinite(place.coords.lat) ? `${place.coords.lat.toFixed(5)}, ${place.coords.lng.toFixed(5)}` : null],
      ['Edit link', place.editLink],
      ['Service area', place.serviceArea ? 'Yes' : 'No'],
      ['CID', place.cid],
    ];
    const reviewShares = reviewRows.map((row) => (reviewTotal ? Math.round(row.count / reviewTotal * 100) : 0));
    const reviewBreakdownHtml = reviewRows.length ? `<section class="card">
      <div class="card-head"><span class="label">Review breakdown</span></div>
      <div class="rbars">${reviewRows.map((row, index) => {
        const share = reviewShares[index];
        return `<div class="rbar-row"><span class="rbar-label">${row.stars}★</span><div class="rbar-track"><i style="width:${share}%"></i></div><span class="rbar-share">${share}%</span><span class="rbar-count">${row.count}</span></div>`;
      }).join('')}</div>
      <table class="stars">
        <thead><tr><th>Rating</th><th>Reviews</th><th>Share</th></tr></thead>
        <tbody>${reviewRows.map((row, index) => `<tr><td>${row.stars} stars</td><td>${row.count}</td><td>${reviewShares[index]}%</td></tr>`).join('')}</tbody>
      </table>
    </section>` : '';
    const topicsHtml = topics.length ? `<section class="card">
      <div class="card-head"><span class="label">Review topics</span></div>
      <table class="kv">${topics.map((topic) => `<tr><td>${esc(topic.label)}</td><td>${topic.count} mentions</td></tr>`).join('')}</table>
    </section>` : '';
    const ownerHtml = owner ? `<section class="card">
      <div class="card-head"><span class="label">Latest from the owner</span></div>
      <div class="post">${esc(owner.text)}<span>${esc(owner.when)}</span></div>
    </section>` : '';
    const aboutHtml = about.length || place.description ? `<section class="card">
      <div class="card-head"><span class="label">Details &amp; attributes</span></div>
      ${place.description ? `<p class="about-desc">${esc(place.description)}</p>` : ''}
      ${about.map((section) => `<div class="about-group"><h3>${esc(section.title)}</h3><ul>${section.items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul></div>`).join('')}
    </section>` : '';
    const idsHtml = `<section class="card">
      <div class="card-head"><span class="label">IDs &amp; links</span></div>
      <table class="kv">${ids.map(([label, value]) => `<tr><td>${esc(label)}</td><td>${esc(fmt(value))}</td></tr>`).join('')}</table>
    </section>`;
    const popularText = [place.peopleTypicallySpend, place.popularTimes].filter(Boolean).join(' · ');
    const popularChart = popularChartHtml(place);
    const photoHtml = photoGridHtml(place) ? `<section class="card">
      <div class="card-head"><span class="label">Photos</span></div>
      ${photoGridHtml(place)}
    </section>` : '';
    const latest = place.latestMedia;
    const latestCard = latest && (latest.thumb || latest.newest != null) ? `<section class="card">
      <div class="card-head"><span class="label">Latest media</span></div>
      ${latest.thumb ? `<div class="photo-grid"><a href="${esc(latest.thumb)}" target="_blank" rel="noopener"><img src="${esc(latest.thumb)}" alt="Latest media"></a></div>` : ''}
      ${latest.newest != null ? `<div class="post">Newest upload: ${esc(new Date(latest.newest).toISOString().slice(0, 10))}</div>` : ''}
    </section>` : '';
    const popularHtml = popularChart || popularText ? `<section class="card">
      <div class="card-head"><span class="label">Popular times</span></div>
      ${popularChart}${popularText ? `<div class="post">${esc(popularText)}</div>` : ''}
    </section>` : '';
    const services = Array.isArray(place.services) ? place.services : [];
    const servicesHtml = services.length ? `<section class="card">
      <div class="card-head"><span class="label">Services (${services.length})</span></div>
      <ul class="svc">${services.map((service) => `<li><b>${esc(service.name)}</b>${service.description ? `<span>${esc(service.description)}</span>` : ''}</li>`).join('')}</ul>
    </section>` : '';
    const hoursHtml = (Array.isArray(place.hoursTable) && place.hoursTable.length) || hoursExtra.length ? `<section class="card">
      <div class="card-head"><span class="label">Opening hours</span></div>
      <table class="kv">${(place.hoursTable || []).map((row) => `<tr><td>${esc(row.day)}</td><td>${esc(row.hours || '—')}</td></tr>`).join('')}${hoursExtra.map(([label, value]) => `<tr><td>${esc(label)}</td><td>${esc(value || '—')}</td></tr>`).join('')}</table>
    </section>` : '';
    const search = options.search;
    const match = search && Array.isArray(search.rows)
      ? search.rows.find((row) => (place.cid && row.cid === place.cid) || row.name === place.name)
      : null;
    const displayDistance = match && Number.isFinite(match.distance) ? match.distance : ownDistance;
    const targetRating = search && search.averageRating;
    const reviewsToAverage = targetRating != null && place.rating != null && place.reviewCount > 0 && targetRating > place.rating && targetRating < 5
      ? Math.ceil(place.reviewCount * (targetRating - place.rating) / (5 - targetRating))
      : null;
    const averagePhotos = search
      ? (search.averagePhotos != null
        ? search.averagePhotos
        : (() => {
          const values = search.rows.map((row) => row.photoCount).filter((value) => Number.isFinite(value));
          return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
        })())
      : null;
    const versusHtml = search && Array.isArray(search.rows) && search.rows.length ? `<section class="card">
      <div class="card-head"><span class="label">vs. “${esc(search.query)}”</span></div>
      <table class="versus">
        <thead><tr><th>Metric</th><th>You</th><th>Average</th><th>Difference</th></tr></thead>
        <tbody>
          <tr><td>Rating</td><td>${place.rating == null ? '—' : place.rating.toFixed(1)}</td><td>${search.averageRating == null ? '—' : search.averageRating.toFixed(2)}</td><td>${place.rating == null || search.averageRating == null ? '—' : `${(place.rating - search.averageRating).toFixed(2)}`}</td></tr>
          <tr><td>Reviews</td><td>${place.reviewCount == null ? '—' : place.reviewCount}</td><td>${search.averageReviews == null ? '—' : search.averageReviews}</td><td>${place.reviewCount == null || search.averageReviews == null ? '—' : `${place.reviewCount - search.averageReviews}`}</td></tr>
          <tr><td>Photos</td><td>${place.photoCount == null ? '—' : place.photoCount}</td><td>${averagePhotos == null ? '—' : averagePhotos}</td><td>${place.photoCount == null || averagePhotos == null ? '—' : `${place.photoCount - averagePhotos}`}</td></tr>
          <tr><td>Distance</td><td>${displayDistance == null ? '—' : `${displayDistance.toFixed(1)} km`}</td><td>${search.averageDistance == null ? '—' : `${search.averageDistance.toFixed(1)} km`}</td><td>${displayDistance == null || search.averageDistance == null ? '—' : `${(displayDistance - search.averageDistance).toFixed(1)}`}</td></tr>
          <tr><td>Weekly hours</td><td>${weekly == null ? '—' : weekly.total}</td><td>${search.averageWeeklyHours == null ? '—' : search.averageWeeklyHours}</td><td>${weekly == null || search.averageWeeklyHours == null ? '—' : `${weekly.total - search.averageWeeklyHours}`}</td></tr>
          <tr><td>Position</td><td>${match ? `#${match.rank}` : '—'}</td><td>Top ${search.rows.length}</td><td>${match ? `${match.rank - 1} behind #1` : `Not in the top ${search.rows.length}`}</td></tr>
          <tr><td>5★ reviews to average</td><td>—</td><td>${targetRating == null ? '—' : targetRating.toFixed(2)}</td><td>${reviewsToAverage ? `${reviewsToAverage} needed` : (targetRating != null && place.rating >= targetRating ? 'Already above' : '—')}</td></tr>
        </tbody>
      </table>
    </section>` : '';
    const categoriesHtml = search && Array.isArray(search.categories) && search.categories.length ? `<section class="card">
      <div class="card-head"><span class="label">Categories competitors use</span></div>
      <table class="kv">${search.categories.map((item) => `<tr><td>${esc(item.label)}</td><td>${item.count} listings</td></tr>`).join('')}</table>
    </section>` : '';
    const competitorSummary = root.LocalensCompetitors && typeof root.LocalensCompetitors.summary === 'function' && Array.isArray(options.competitors)
      ? root.LocalensCompetitors.summary(place, options.competitors)
      : null;
    const gapBlocks = [];
    if (competitorSummary && competitorSummary.categories && competitorSummary.categories.missing.length) {
      gapBlocks.push(`<div class="about-group"><h3>Categories</h3><div class="topics">${competitorSummary.categories.missing.map((item) => `<span class="topic missing">${esc(item.name)}<b>${item.count}</b></span>`).join('')}</div></div>`);
    }
    if (competitorSummary && competitorSummary.services && competitorSummary.services.missing.length) {
      gapBlocks.push(`<div class="about-group"><h3>Services</h3><ul>${competitorSummary.services.missing.slice(0, 15).map((item) => `<li>${esc(item.name)} (${item.count})</li>`).join('')}</ul></div>`);
    }
    if (competitorSummary && competitorSummary.attributes && competitorSummary.attributes.missing.length) {
      gapBlocks.push(`<div class="about-group"><h3>Attributes</h3><ul>${competitorSummary.attributes.missing.slice(0, 15).map((item) => `<li>${esc(item.group ? `${item.group}: ` : '')}${esc(item.name)} (${item.count})</li>`).join('')}</ul></div>`);
    }
    if (competitorSummary && competitorSummary.hours && (competitorSummary.hours.own != null || competitorSummary.hours.average != null)) {
      const h = competitorSummary.hours;
      const verdict = h.longer ? 'Open longer than average' : h.shorter ? 'Open less than average' : 'On par with the average';
      gapBlocks.push(`<div class="about-group"><h3>Opening hours</h3><ul><li>You: ${h.own == null ? '—' : `${Math.round(h.own)} h/week`}</li><li>Competitors average: ${h.average == null ? '—' : `${Math.round(h.average)} h/week`}</li><li>${esc(verdict)}</li></ul></div>`);
    }
    const competitorGapsHtml = gapBlocks.length ? `<section class="card">
      <div class="card-head"><span class="label">Competitor gaps (${options.competitors.length} nearby)</span></div>
      ${gapBlocks.join('')}
    </section>` : '';
    const summaryHtml = summary ? `<section class="card">
      <div class="card-head"><span class="label">Google summary</span></div>
      <div class="post">${esc(summary)}</div>
    </section>` : '';
    const locationCard = locationBlockHtml ? `<section class="card">
      <div class="card-head"><span class="label">Location</span></div>
      ${locationBlockHtml}
    </section>` : '';
    const highlightsCard = highlights ? `<section class="card">
      <div class="card-head"><span class="label">Highlights</span></div>
      ${highlights}
    </section>` : '';
    const keywordsCard = topics.length ? `<section class="card">
      <div class="card-head"><span class="label">Keywords</span></div>
      <table class="kv">${topics.map((topic) => `<tr><td>${esc(topic.label)}</td><td>${topic.count} mentions</td></tr>`).join('')}</table>
    </section>` : '';
    const averageRating = search && typeof search.averageRating === 'number' ? search.averageRating : null;
    const hitIndex = averageRating == null ? -1 : steps.reduce((best, step, index) => {
      if (best === -1) return index;
      return Math.abs(step.target - averageRating) < Math.abs(steps[best].target - averageRating) ? index : best;
    }, -1);
    const stepsHtml = steps.length ? `<section class="card">
      <div class="card-head"><span class="label">Rating steps</span></div>
      <table class="stars"><thead><tr><th>Target</th><th>5★ reviews needed</th>${averageRating == null ? '' : `<th>Delta to avg (${averageRating.toFixed(2)})</th>`}</tr></thead>
        <tbody>${steps.map((step, index) => {
          const delta = averageRating == null ? null : step.target - averageRating;
          return `<tr${index === hitIndex ? ' class="hit"' : ''}><td>${step.target.toFixed(1)}</td><td>${step.needed}</td>${delta == null ? '' : `<td>${delta >= 0 ? '+' : ''}${delta.toFixed(2)}</td>`}</tr>`;
        }).join('')}</tbody>
      </table>
    </section>` : '';
    const utmParams = Array.isArray(place.utmParams)
      ? place.utmParams.map(utmPair).filter(Boolean)
      : [];
    const utmHtml = utmParams.length ? `<section class="card">
      <div class="card-head"><span class="label">UTM params</span></div>
      <div class="post utm-lines">${utmParams.map((pair) => esc(`${pair.key}=${pair.value}`)).join('<br>')}</div>
    </section>` : '';
    const quickLinks = [];
    const searchQuery = [place.name, place.address].filter(Boolean).join(' ');
    if (searchQuery) quickLinks.push({ label: 'Search on Google', href: `https://www.google.com/search?q=${encodeURIComponent(searchQuery)}` });
    if (place.coords && Number.isFinite(place.coords.lat) && Number.isFinite(place.coords.lng)) {
      quickLinks.push({ label: 'Local finder', href: `https://www.google.com/maps/search/${encodeURIComponent(place.category || place.name || '')}/@${place.coords.lat},${place.coords.lng},14z` });
    }
    if (has(place.url)) quickLinks.push({ label: 'Open in Maps', href: place.url });
    if (has(place.reviewsUrl)) quickLinks.push({ label: 'Reviews', href: place.reviewsUrl });
    const bookingHref = place.bookingLinks && place.bookingLinks[0] && place.bookingLinks[0].url
      ? place.bookingLinks[0].url
      : place.bookingUrl;
    if (has(bookingHref)) quickLinks.push({ label: 'Booking', href: bookingHref });
    const quickLinksHtml = quickLinks.length ? `<section class="card">
      <div class="card-head"><span class="label">Quick links</span></div>
      <div class="quick-links">${quickLinks.map((link) => `<a href="${esc(link.href)}" target="_blank" rel="noopener">${esc(link.label)}</a>`).join('')}</div>
    </section>` : '';

    const findings = result.findings.map((finding) => `<article class="finding">
      <span class="sev ${esc(finding.severity)}">${esc(finding.severity)}</span>
      <span class="area">${esc(finding.area)}</span>
      <div class="what"><h3>${esc(finding.title)}</h3><p>${esc(finding.detail)}</p></div>
    </article>`).join('');

    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="Localens">
<title>Localens audit: ${esc(place.name)}</title>
<style>${fontFace}
  :root { --ink:#0B0F14; --text:#374151; --muted:#667085; --line:#E2E5DE; --paper:#F4F5F2;
    --lime:#C8F169; --lime-deep:#8FBF2A; --red:#C62828; --amber:#EF6C1A; --gold:#E0A800; --green:#17733A; }
  * { box-sizing:border-box; }
  body { margin:0; background:var(--paper); color:var(--ink); font:14px/1.5 "Geist", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; -webkit-font-smoothing:antialiased; }
  a { color:#4D6B12; }
  .brand-bar { max-width:800px; margin:0 auto; padding:20px 24px 12px; display:flex; align-items:center; gap:14px; flex-wrap:wrap; }
  .wordmark { font-size:22px; font-weight:800; letter-spacing:-.8px; color:var(--ink); }
  .wordmark i { display:inline-block; width:9px; height:9px; margin-right:7px; border-radius:50%; background:var(--lime); vertical-align:1px; }
  .tagline { color:var(--muted); font-size:12px; }
  .brand-note { margin-left:auto; color:var(--muted); font-size:11px; }
  main { max-width:800px; margin:0 auto; padding:0 24px 40px; }
  .card { background:#fff; border:1px solid var(--line); border-radius:7px; margin-bottom:16px; overflow:hidden; }
  .hero { display:flex; gap:28px; align-items:center; padding:28px; }
  .hero-copy { flex:1; min-width:0; }
  .date { color:var(--muted); font-size:11px; }
  .hero h1 { margin:7px 0 6px; font-size:32px; line-height:1.08; letter-spacing:-.045em; }
  .hero p { margin:0 0 9px; color:var(--text); }
  .hero-meta { display:flex; flex-wrap:wrap; gap:7px; }
  .chip { border:1px solid var(--line); border-radius:7px; padding:2px 8px; font-size:11.5px; color:var(--text); }
  .chip strong { color:var(--ink); }
  .ring { position:relative; width:110px; height:110px; flex:none; }
  .ring svg { width:110px; height:110px; transform:rotate(-90deg); }
  .ring circle { fill:none; stroke-width:9; }
  .ring-track { stroke:var(--line); }
  .ring-value { stroke:var(--lime-deep); stroke-linecap:round; }
  .ring-text { position:absolute; inset:0; display:grid; place-content:center; text-align:center; }
  .ring-text b { font-size:25px; letter-spacing:-.04em; }
  .ring-text span { font-size:9px; text-transform:uppercase; letter-spacing:.12em; color:var(--muted); }
  .card-head { display:flex; align-items:baseline; gap:10px; padding:14px 18px; border-bottom:1px solid var(--line); }
  .label { font-size:10px; text-transform:uppercase; letter-spacing:.12em; color:var(--muted); font-weight:700; }
  .findings { padding:6px 18px 14px; }
  .finding { display:grid; grid-template-columns:58px 92px 1fr; gap:10px; align-items:start; padding:12px 0; border-bottom:1px solid var(--line); }
  .finding:last-child { border-bottom:0; }
  .sev { justify-self:start; border-radius:5px; padding:2px 6px; font-size:9px; font-weight:800; text-transform:uppercase; letter-spacing:.06em; color:#fff; }
  .sev.high { background:var(--red); } .sev.medium { background:var(--amber); } .sev.low { background:var(--gold); }
  .sev.note { background:var(--green); }
  .area { color:var(--muted); font-size:11px; padding-top:2px; }
  .what h3 { margin:0 0 3px; font-size:14px; }
  .what p { margin:0; color:var(--text); font-size:12.5px; }
  .none { padding:14px 18px; color:var(--text); }
  table { width:100%; border-collapse:collapse; }
  .kv td { padding:9px 18px; border-top:1px solid var(--line); vertical-align:top; }
  .kv tr:first-child td { border-top:0; }
  .kv td:first-child { color:var(--muted); width:34%; }
  .kv td:last-child { color:var(--ink); }
  .checks { list-style:none; margin:0; padding:6px 18px 14px; display:grid; grid-template-columns:1fr 1fr; gap:0 18px; }
  .checks li { padding:8px 0 8px 20px; position:relative; border-top:1px solid var(--line); font-size:12.5px; }
  .checks li:nth-child(-n+2) { border-top:0; }
  .checks li::before { position:absolute; left:0; top:8px; font-weight:800; }
  .checks li.ok::before { content:"✓"; color:var(--green); }
  .checks li.no::before { content:"×"; color:var(--red); }
  .stars th, .stars td { padding:9px 18px; border-top:1px solid var(--line); text-align:left; font-size:12.5px; }
  .stars th { border-top:0; color:var(--muted); font-size:10px; text-transform:uppercase; letter-spacing:.1em; }
  .stars td:first-child { width:30%; }
  .stars td:last-child { text-align:right; color:var(--muted); }
  .stars tr.hit td { background:#F4FAE4; font-weight:600; }
  .rbars { display:grid; gap:8px; padding:12px 18px 6px; }
  .rbar-row { display:grid; grid-template-columns:30px 1fr 42px 42px; gap:8px; align-items:center; font-size:11.5px; color:var(--muted); }
  .rbar-label { font-weight:700; color:var(--ink); }
  .rbar-track { height:10px; border-radius:999px; background:#EEF1E7; overflow:hidden; }
  .rbar-track i { display:block; height:100%; border-radius:999px; background:var(--lime-deep); }
  .rbar-share { text-align:right; color:var(--text); font-variant-numeric:tabular-nums; }
  .rbar-count { text-align:right; font-variant-numeric:tabular-nums; }
  .quick-links { display:flex; flex-wrap:wrap; gap:8px; padding:12px 18px 16px; }
  .quick-links a { border:1px solid var(--line); border-radius:6px; padding:4px 10px; font-size:12px; color:var(--ink); background:#fff; text-decoration:none; }
  .quick-links a:hover { background:var(--lime); }
  .utm-lines { font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:12px; word-break:break-all; }
  .versus th, .versus td { padding:9px 18px; border-top:1px solid var(--line); text-align:left; font-size:12.5px; }
  .versus th { border-top:0; color:var(--muted); font-size:10px; text-transform:uppercase; letter-spacing:.1em; }
  .versus td:first-child { color:var(--muted); }
  .post { padding:14px 18px; color:var(--text); font-size:12.5px; }
  .post span { display:block; margin-top:5px; color:var(--muted); font-size:11px; }
  .pop { padding:10px 18px 14px; }
  .pop-row { display:grid; grid-template-columns:30px 1fr 44px; gap:8px; align-items:end; padding:3px 0; }
  .pop-row span, .pop-row b { font-size:10.5px; color:var(--muted); font-weight:600; }
  .pop-row b { text-align:right; font-variant-numeric:tabular-nums; }
  .pop-bars { display:flex; align-items:flex-end; gap:2px; height:40px; }
  .pop-bars i { flex:1; background:var(--lime-deep); border-radius:2px; opacity:.85; }
  .photo-grid { display:grid; grid-template-columns:repeat(3,1fr); gap:6px; padding:12px 18px 16px; }
  .photo-grid img { width:100%; height:110px; object-fit:cover; border-radius:6px; display:block; }
  .photo-video { width:100%; max-height:240px; border-radius:6px; margin:0 0 8px; display:block; background:#000; }
  .about-desc { margin:14px 18px 0; color:var(--text); font-size:12.5px; }
  .about-group { padding:4px 18px 12px; }
  .about-group h3 { margin:10px 0 4px; font-size:12px; }
  .about-group ul { margin:0; padding-left:16px; color:var(--muted); font-size:12px; }
  .about-group li { padding:1px 0; }
  .topics { display:flex; flex-wrap:wrap; gap:6px; padding:12px 18px 14px; }
  .topic { border:1px solid var(--line); border-radius:6px; padding:2px 8px; font-size:12px; color:var(--text); }
  .topic.primary { background:var(--ink); border-color:var(--ink); color:#fff; }
  .topic.missing { display:inline-flex; align-items:center; gap:5px; background:var(--line-soft,#F1F3EC); color:var(--muted); }
  .topic.missing b { color:var(--ink); font-weight:700; }
  .summary { padding:12px 18px 14px; color:var(--text); font-size:12.5px; }
  .svc { list-style:none; margin:0; padding:8px 18px 14px; }
  .svc li { padding:8px 0; border-top:1px solid var(--line); font-size:12.5px; }
  .svc li:first-child { border-top:0; }
  .svc b { display:block; }
  .svc span { display:block; margin-top:2px; color:var(--muted); font-size:12px; }
  footer { max-width:800px; margin:0 auto; padding:0 24px 36px; color:var(--muted); font-size:11px; }
  @media (max-width:640px) {
    .hero { flex-direction:column; align-items:flex-start; }
    .hero h1 { font-size:26px; }
    .finding { grid-template-columns:58px 1fr; }
    .finding .area { grid-column:2; grid-row:1; justify-self:start; }
    .finding .what { grid-column:2; }
    .checks { grid-template-columns:1fr; }
    .checks li:nth-child(2) { border-top:1px solid var(--line); }
  }
  @media print {
    body { background:#fff; }
    .card { break-inside:avoid; }
  }
</style>
</head>
<body>
<header class="brand-bar">
  <div><span class="wordmark"><i></i>localens</span> <span class="tagline">See what Google sees.</span></div>
  <span class="brand-note">Localens audit · <a href="https://orrnobmahmudseo.com/">orrnobmahmudseo.com</a></span>
</header>
<main>
  <section class="hero card">
    ${ring(result.score, wording.label, wording.tone)}
    <div class="hero-copy">
      <div class="date">${esc(when)}</div>
      <h1>${esc(place.name)}</h1>
      <p>${esc([place.category, place.address].filter(Boolean).join(' · ') || 'Google Business Profile')}</p>
      <div class="hero-meta">
        ${place.rating != null ? `<span class="chip"><strong>${esc(place.rating)}</strong> stars</span>` : ''}
        ${place.reviewCount != null ? `<span class="chip"><strong>${esc(place.reviewCount)}</strong> reviews</span>` : ''}
        <span class="chip"><strong>${result.findings.filter((f) => f.severity !== 'note').length}</strong> issues</span>
      </div>
    </div>
  </section>

  ${categoryPills}
  ${howtoHtml}

  <section class="card findings-card">
    <div class="card-head"><span class="label">What to improve</span></div>
    <div class="findings">${findings}</div>
  </section>

  <section class="card">
    <div class="card-head"><span class="label">Profile details</span></div>
    <table class="kv">
      ${profile.map(([label, value]) => `<tr><td>${esc(label)}</td><td>${esc(fmt(value))}</td></tr>`).join('')}
    </table>
  </section>

  <section class="card">
    <div class="card-head"><span class="label">Checklist</span></div>
    <ul class="checks">
      ${checks.map((item) => `<li class="${item.ok ? 'ok' : 'no'}">${esc(item.label)}</li>`).join('')}
    </ul>
  </section>

  ${versusHtml}
  ${categoriesHtml}
  ${competitorGapsHtml}
  ${stepsHtml}
  ${reviewBreakdownHtml}
  ${topicsHtml}
  ${keywordsCard}
  ${summaryHtml}
  ${ownerHtml}
  ${aboutHtml}
  ${servicesHtml}
  ${highlightsCard}
  ${locationCard}
  ${hoursHtml}
  ${photoHtml}
  ${latestCard}
  ${popularHtml}
  ${utmHtml}
  ${quickLinksHtml}
  ${idsHtml}
</main>
<footer>Generated by <a href="https://orrnobmahmudseo.com/">Localens</a> from the listing visible on Google Maps.</footer>
</body>
</html>`;
  }

  const api = { audit, checklist, csv, csvSearch, esc, slug, reportTitle, reportFilename, reportHtml };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LocalensAudit = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
