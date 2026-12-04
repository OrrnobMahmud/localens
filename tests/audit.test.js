const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../src/audit.js');

const full = {
  name: 'Test Business',
  category: 'Plumber',
  address: '1 Test Street, London',
  website: 'https://example.com/',
  phone: '+44 20 0000 0000',
  hours: 'Open 24 hours',
  rating: 4.8,
  reviewCount: 120,
  hasPhotos: true,
  claimed: true,
  scrapedAt: '2026-12-04T12:00:00.000Z',
};

test('full profile scores 100 and only shows the note', () => {
  const result = A.audit(full);
  assert.equal(result.score, 100);
  assert.equal(result.findings.length, 1);
  assert.equal(result.findings[0].severity, 'note');
});

test('empty profile finds the core gaps', () => {
  const result = A.audit({ name: 'Empty Co' });
  const titles = result.findings.map((finding) => finding.title);
  assert.ok(titles.includes('No website on the profile'));
  assert.ok(titles.includes('No phone number'));
  assert.ok(titles.includes('No opening hours'));
  assert.ok(titles.includes('No primary category'));
  assert.ok(result.score < 100);
});

test('report is self-contained and branded', () => {
  const place = { ...full };
  const result = A.audit(place);
  const html = A.reportHtml(place, result);
  assert.match(html, /<title>Localens audit: Test Business<\/title>/);
  assert.match(html, /localens/);
  assert.match(html, /class="finding"/);
  assert.doesNotMatch(html, /<script/i);
  assert.doesNotMatch(html, /chrome-extension:\/\//);
});

test('csv contains summary, findings and checklist rows', () => {
  const place = { ...full, website: '' };
  const result = A.audit(place);
  const csv = A.csv(place, result);
  assert.match(csv, /Summary,field,Business,Test Business/);
  assert.match(csv, /What to improve,finding,No website on the profile/);
  assert.match(csv, /Checklist,check,Website,no/);
});

test('title and filename are Localens', () => {
  assert.equal(A.reportTitle(full), 'Test Business | Localens audit');
  assert.match(A.reportFilename(full), /^localens-test-business-\d{4}-\d{2}-\d{2}\.html$/);
});

test('review distribution, about and comparison appear in the report', () => {
  const place = {
    ...full,
    utm: true,
    aboutScanned: true,
    description: 'A test business.',
    bookingUrl: 'https://example.com/book',
    plusCode: 'TEST+CODE',
    placeId: 'ChIJtest',
    serviceArea: false,
    popularTimes: 'Monday 9 AM busy',
    reviewDistribution: [{ stars: 5, count: 80 }, { stars: 1, count: 25 }],
    reviewTopics: [{ label: 'boiler repair', count: 12 }],
    ownerPost: { text: 'A recent update.', when: '2 days ago' },
  };
  const result = A.audit(place);
  const search = {
    query: 'plumber london',
    rows: [{ rank: 1, name: 'Test Business', rating: 4.8, reviewCount: 120, cid: null }],
    averageRating: 4.5,
    averageReviews: 100,
    categories: [{ label: 'Plumber', count: 12 }],
  };
  const html = A.reportHtml(place, result, { search });
  assert.match(html, /Review breakdown/);
  assert.match(html, /Review topics/);
  assert.match(html, /Latest from the owner/);
  assert.match(html, /vs\. “plumber london”/);
  assert.match(html, /Categories competitors use/);
  assert.match(html, /Popular times/);
  assert.match(html, /Place ID/);
  assert.ok(result.findings.some((finding) => finding.title === 'Negative reviews are a large share'));
});

test('search csv lists results', () => {
  const csv = A.csvSearch({
    rows: [{ rank: 1, name: 'Test Business', rating: 4.8, reviewCount: 120, category: 'Plumber', address: '1 Test St', distance: 1.23 }],
  });
  assert.match(csv, /^Rank,Name,Rating,Reviews,Category,Address,Distance \(km\)/);
  assert.match(csv, /1,Test Business,4.8,120,Plumber,1 Test St,1.23/);
});

test('new payload fields appear in report and csv', () => {
  const place = {
    ...full,
    googleSummary: { short: 'Short summary', long: 'Long summary' },
    priceRange: '$$',
    timezone: 'Europe/London',
    status: { label: 'Temporarily closed', tone: 'temporary' },
    profileId: '123',
    coords: { lat: 51.5, lng: -0.1 },
    editLink: 'https://www.google.com/local/place/rap/edit?x',
    bookingLinks: [{ label: 'Book', url: 'https://example.com/book' }],
    highlights: [{ group: 'Menu', items: [{ name: 'Pasta', thumb: 'https://lh3.googleusercontent.com/x' }] }],
    moreHours: [{ label: 'Delivery', days: ['Mon'] }],
    holidayHours: [{ date: [2026, 12, 25], note: 'Closed', source: 'google' }],
    locationAreas: { locatedIn: { name: 'Soho' }, areas: [{ name: 'London', kind: 'city' }], atThisPlace: [] },
    postDates: [{ published: Math.floor(Date.now() / 1000) - 86400, recent: true }],
    ratingCounts: [10, 5, 3, 2, 80],
    reviewTopics: [{ label: 'pasta', count: 3 }],
  };
  const result = A.audit(place);
  assert.equal(A.checklist(place).length, 16);
  const html = A.reportHtml(place, result);
  assert.match(html, /Google summary/);
  assert.match(html, /Highlights/);
  assert.match(html, /Location/);
  assert.match(html, /Keywords/);
  assert.match(html, /Profile ID/);
  assert.match(html, /Price range/);
  assert.match(html, /Coordinates/);
  assert.match(html, /Edit link/);
  const csv = A.csv(place, result);
  assert.match(csv, /Profile details,field,Price range,\$\$/);
  assert.match(csv, /Highlights,highlight,Menu - Pasta/);
  assert.match(csv, /IDs,field,Profile ID,123/);
});

test('review breakdown renders bars from ratingCounts and keeps a numeric table', () => {
  const place = { ...full, ratingCounts: [10, 5, 3, 2, 80] };
  const result = A.audit(place);
  const html = A.reportHtml(place, result);
  assert.match(html, /Review breakdown/);
  assert.match(html, /rbar-row/);
  assert.match(html, /5★/);
  assert.match(html, /1★/);
  assert.match(html, /width:80%/);
  assert.match(html, /<table class="stars">/);
  assert.match(html, /<td>5 stars<\/td><td>10<\/td><td>10%<\/td>/);
});

test('review breakdown derives bars from reviewDistribution when ratingCounts is invalid', () => {
  const place = {
    ...full,
    ratingCounts: [1, 2],
    reviewDistribution: [{ stars: 5, count: 60 }, { stars: 1, count: 40 }],
  };
  const html = A.reportHtml(place, A.audit(place));
  assert.match(html, /width:60%/);
  assert.match(html, /width:40%/);
  assert.match(html, /<td>4 stars<\/td><td>0<\/td><td>0%<\/td>/);
});

test('rating steps add an average column and mark the closest target', () => {
  globalThis.LocalensParity = require('../src/parity.js');
  try {
    const place = { ...full };
    const result = A.audit(place);
    const search = {
      query: 'plumber',
      rows: [{ rank: 1, name: 'Test Business', rating: 4.8, reviewCount: 120 }],
      averageRating: 4.5,
    };
    const html = A.reportHtml(place, result, { search });
    assert.match(html, /Rating steps/);
    assert.match(html, /Delta to avg \(4\.50\)/);
    assert.match(html, /<tr class="hit">/);
    const plain = A.reportHtml(place, result, { search: { query: 'plumber', rows: search.rows } });
    assert.doesNotMatch(plain, /Delta to avg/);
  } finally {
    delete globalThis.LocalensParity;
  }
});

test('UTM params are listed in the report and csv', () => {
  const place = {
    ...full,
    utm: true,
    utmParams: [{ key: 'utm_source', value: 'google' }, 'utm_medium=maps'],
  };
  const result = A.audit(place);
  const html = A.reportHtml(place, result);
  assert.match(html, /UTM params/);
  assert.match(html, /utm_source=google/);
  assert.match(html, /utm_medium=maps/);
  assert.match(html, /UTM tracking/);
  const csv = A.csv(place, result);
  assert.match(csv, /UTM params,param,utm_source,google/);
});

test('quick links render only for available destinations', () => {
  const place = {
    ...full,
    url: 'https://maps.google.com/?cid=1',
    reviewsUrl: 'https://example.com/reviews',
    bookingLinks: [{ label: 'Book', url: 'https://example.com/book' }],
  };
  const html = A.reportHtml(place, A.audit(place));
  assert.match(html, /Quick links/);
  assert.match(html, /Search on Google/);
  assert.match(html, /https:\/\/www\.google\.com\/search\?q=Test%20Business%201%20Test%20Street%2C%20London/);
  assert.match(html, /Open in Maps/);
  assert.match(html, /Reviews/);
  assert.match(html, /Booking/);
  assert.match(html, /target="_blank" rel="noopener"/);
  const bare = { name: 'Bare Co', address: '2 Road' };
  const bareHtml = A.reportHtml(bare, A.audit(bare));
  assert.match(bareHtml, /Search on Google/);
  assert.doesNotMatch(bareHtml, /Open in Maps/);
  assert.doesNotMatch(bareHtml, /rel="noopener">Booking</);
});

test('category ids, reviews url and claim link appear in the ids card and csv', () => {
  const place = {
    ...full,
    categoryIds: ['gcid:plumber', 'gcid:emergency_plumber'],
    reviewsUrl: 'https://example.com/reviews',
    claimLink: 'https://example.com/claim',
  };
  const html = A.reportHtml(place, A.audit(place));
  assert.match(html, /Category IDs/);
  assert.match(html, /gcid:plumber, gcid:emergency_plumber/);
  assert.match(html, /Reviews URL/);
  assert.match(html, /https:\/\/example\.com\/reviews/);
  assert.match(html, /Claim link/);
  assert.match(html, /https:\/\/example\.com\/claim/);
  const csv = A.csv(place, A.audit(place));
  assert.match(csv, /IDs,field,Category IDs,gcid:plumber gcid:emergency_plumber/);
  assert.match(csv, /IDs,field,Reviews URL,https:\/\/example\.com\/reviews/);
  assert.match(csv, /IDs,field,Claim link,https:\/\/example\.com\/claim/);
});

test('score wording uses LocalensParity.scoreLabel when available', () => {
  const place = { ...full, website: '', phone: '' };
  const result = A.audit(place);
  const fallback = A.reportHtml(place, result);
  assert.match(fallback, new RegExp(`<b>${result.score}%</b><span>${result.label}</span>`));
  globalThis.LocalensParity = require('../src/parity.js');
  globalThis.LocalensParity.scoreLabel = () => ({ label: 'Parity mapped', tone: 'parity-good' });
  try {
    const html = A.reportHtml(place, result);
    assert.match(html, /Parity mapped/);
    assert.match(html, /data-tone="parity-good"/);
    const csv = A.csv(place, result);
    assert.match(csv, /Summary,field,Label,Parity mapped/);
  } finally {
    delete globalThis.LocalensParity.scoreLabel;
    delete globalThis.LocalensParity;
  }
});

test('competitor gaps appear in the report and csv when competitors are supplied', () => {
  globalThis.LocalensCompetitors = require('../src/competitors.js');
  const place = {
    name: 'Own Co', category: 'Plumber', rating: 4.2, reviewCount: 30,
    categories: ['Plumber'],
    services: [{ name: 'Drain cleaning' }],
    attributes: [{ title: 'Accessibility', items: ['Wheelchair accessible entrance'] }],
  };
  const competitors = [
    { name: 'A', categories: ['Plumber', 'Emergency plumber'], services: [{ name: 'Boiler repair' }], attributes: [{ title: 'Accessibility', items: ['Wheelchair accessible entrance'] }] },
    { name: 'B', categories: ['Plumber', 'Emergency plumber'], services: [{ name: 'Boiler repair' }], attributes: [{ title: 'Accessibility', items: ['Wheelchair accessible entrance'] }] },
  ];
  const result = A.audit(place);
  const html = A.reportHtml(place, result, { competitors });
  assert.match(html, /Competitor gaps/);
  assert.match(html, /Emergency plumber/);
  assert.match(html, /Boiler repair/);
  const csv = A.csv(place, result, null, { competitors });
  assert.match(csv, /Competitor gaps,category,Emergency plumber,2 of 2/);
  assert.match(csv, /Competitor gaps,service,Boiler repair,2 of 2/);
  delete globalThis.LocalensCompetitors;
});
