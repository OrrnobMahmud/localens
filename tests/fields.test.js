const test = require('node:test');
const assert = require('node:assert');
const F = require('../src/fields.js');
test('googleSummary present and missing', () => {
  const p = []; p[32] = [[null, 'Short'], [null, 'Long']];
  assert.deepStrictEqual(F.googleSummary(p), { short: 'Short', long: 'Long' });
  assert.strictEqual(F.googleSummary([]), null);
});
test('priceRange, profileId, kgId, timezone', () => {
  const p = [];
  p[4] = [0, 0, '$$']; p[181] = [0, 0, 0, 0, 0, 'prof-1']; p[89] = '/g/abc'; p[30] = 'America/New_York';
  assert.strictEqual(F.priceRange(p), '$$'); assert.strictEqual(F.profileId(p), 'prof-1');
  assert.strictEqual(F.kgId(p), '/g/abc'); assert.strictEqual(F.timezone(p), 'America/New_York');
  const e = [];
  assert.strictEqual(F.priceRange(e), null); assert.strictEqual(F.profileId(e), null);
  assert.strictEqual(F.kgId(e), null); assert.strictEqual(F.timezone(e), null);
});
test('status present and missing', () => {
  assert.deepStrictEqual(F.status([['x', 'Permanently closed']]), { label: 'Permanently closed', tone: 'closed' });
  assert.deepStrictEqual(F.status([[], ['Temporarily closed']]), { label: 'Temporarily closed', tone: 'temporary' });
  assert.strictEqual(F.status([['Open now']]), null);
  assert.strictEqual(F.status([]), null);
});
test('editLink in place[49], nested and missing', () => {
  const p = []; p[49] = [[null, 'https://www.google.com/local/place/rap/editv2?x=1']];
  assert.strictEqual(F.editLink(p), 'https://www.google.com/local/place/rap/editv2?x=1');
  const q = []; q[3] = [['https://www.google.com/local/place/rap/edit?y=2']];
  assert.strictEqual(F.editLink(q), 'https://www.google.com/local/place/rap/edit?y=2');
  assert.strictEqual(F.editLink([]), null);
});
test('bookingLinks keeps https only', () => {
  const p = []; p[75] = [['Book now', 'https://book.example/x'], ['Insecure', 'http://no.example'], ['Ref', 'https://ref.example/y']];
  assert.deepStrictEqual(F.bookingLinks(p), [{ label: 'Book now', url: 'https://book.example/x' }, { label: 'Ref', url: 'https://ref.example/y' }]);
  assert.deepStrictEqual(F.bookingLinks([]), []);
});
test('highlights present and missing', () => {
  const p = []; p[120] = []; p[120][4] = [['Mexican', [[0, 0, 0, 0, 'Tacos', 0, ['https://thumb1']]]]];
  assert.deepStrictEqual(F.highlights(p), [{ group: 'Mexican', items: [{ name: 'Tacos', thumb: 'https://thumb1' }] }]);
  assert.deepStrictEqual(F.highlights([]), []);
});
test('moreHours present and missing', () => {
  const p = []; p[118] = [['Delivery', 0, 0, [['Mon', 1]]]];
  assert.deepStrictEqual(F.moreHours(p), [{ label: 'Delivery', days: [['Mon', 1]] }]);
  assert.deepStrictEqual(F.moreHours([]), []);
});
test('holidayHours present and missing', () => {
  const day = []; day[2] = [2026, 12, 25]; day[4] = 1; day[6] = ['Special hours', 'Christmas', 1];
  const p = []; p[203] = [[day]];
  assert.deepStrictEqual(F.holidayHours(p), [{ date: [2026, 12, 25], note: 'Special hours', source: 'business' }]);
  assert.deepStrictEqual(F.holidayHours([]), []);
});
test('locationAreas present and missing', () => {
  const p = [];
  p[245] = [[[[1, 2], 0.9, [['Austin']]], [[3, 4], 0.99, [['Downtown']]]]];
  p[134] = [[['Barton Creek Mall']]];
  const q = []; q[0] = ['0x1:0x2']; q[1] = 'Store';
  p[204] = [[[null, q]]];
  assert.deepStrictEqual(F.locationAreas(p), {
    locatedIn: { name: 'Barton Creek Mall' },
    atThisPlace: [{ name: 'Store', featureId: '0x1:0x2' }],
    areas: [{ name: 'Austin', kind: 'city' }, { name: 'Downtown', kind: 'neighborhood' }]
  });
  assert.deepStrictEqual(F.locationAreas([]), { locatedIn: null, atThisPlace: [], areas: [] });
});
test('postDates recent vs old and missing', () => {
  const now = Date.UTC(2026, 11, 4);
  const mk = (pub) => { const p = []; p[2] = [pub, 0]; return p; };
  const p = []; p[122] = [null, [mk(now / 1000 - 5 * 86400), mk(now / 1000 - 100 * 86400)]];
  const r = F.postDates(p, now);
  assert.strictEqual(r.length, 2);
  assert.strictEqual(r[0].recent, true);
  assert.strictEqual(r[1].recent, false);
  assert.deepStrictEqual(F.postDates([]), []);
});
test('latestMedia tab, thumb, dates and missing', () => {
  const item = (thumb, date) => { const it = []; it[6] = [thumb]; it[21] = []; it[21][6] = []; it[21][6][8] = date; return it; };
  const latest = ['tok', null, 'Latest', [item('https://thumbA', [2026, 11, 1, 0]), item('https://thumbB', [2026, 11, 20, 0])]];
  const other = ['tok2', null, 'Videos', [item('https://thumbC', [2026, 12, 1, 0])]];
  const p = []; p[171] = [[other, latest]];
  const r = F.latestMedia(p);
  assert.strictEqual(r.thumb, 'https://thumbA');
  assert.strictEqual(r.time, Date.UTC(2026, 10, 1, 0));
  assert.strictEqual(r.newest, Date.UTC(2026, 10, 20, 0));
  assert.strictEqual(F.latestMedia([]), null);
});
test('ratingCounts valid and invalid', () => {
  const p = []; p[175] = [0, 0, 0, [1, 2, 3, 4, 5]];
  assert.deepStrictEqual(F.ratingCounts(p), [1, 2, 3, 4, 5]);
  const bad = []; bad[175] = [0, 0, 0, [1, 2, 3]];
  assert.strictEqual(F.ratingCounts(bad), null);
  assert.strictEqual(F.ratingCounts([]), null);
});
test('categoryIds reads id strings from place[76]', () => {
  const p = []; p[76] = [['/g/11a', 'Plumber'], ['/g/11b'], ['', 'skip']];
  assert.deepStrictEqual(F.categoryIds(p), ['/g/11a', '/g/11b']);
  assert.deepStrictEqual(F.categoryIds([]), []);
});
test('reviewsUrl reads place[4][3][0] or scans', () => {
  const p = []; p[4] = [0, 0, 0, ['https://search.google.com/local/reviews?placeid=ChIJ1']];
  assert.strictEqual(F.reviewsUrl(p), 'https://search.google.com/local/reviews?placeid=ChIJ1');
  assert.strictEqual(F.reviewsUrl([[], ['https://search.google.com/local/reviews?placeid=ChIJ2']]), 'https://search.google.com/local/reviews?placeid=ChIJ2');
  assert.strictEqual(F.reviewsUrl([]), null);
});
test('utmParams reads utm_* params case-insensitively', () => {
  const p = []; p[7] = ['https://acme.example/landing?utm_source=gbp&UTM_Medium=organic&ref=abc&utm_campaign=Spring%20Sale'];
  assert.deepStrictEqual(F.utmParams(p), [
    { key: 'utm_source', value: 'gbp' },
    { key: 'UTM_Medium', value: 'organic' },
    { key: 'utm_campaign', value: 'Spring Sale' }
  ]);
});
test('utmParams returns [] without utm params or URL', () => {
  const none = []; none[7] = ['https://acme.example/path?a=1&b=2'];
  assert.deepStrictEqual(F.utmParams(none), []);
  assert.deepStrictEqual(F.utmParams([]), []);
  const blank = []; blank[7] = ['   '];
  assert.deepStrictEqual(F.utmParams(blank), []);
});
test('claimLink finds claim URL in place[49] or nested', () => {
  const p = []; p[49] = [[null, 'https://www.google.com/local/place/rap/claim?placeid=ChIJ1']];
  assert.strictEqual(F.claimLink(p), 'https://www.google.com/local/place/rap/claim?placeid=ChIJ1');
  const q = []; q[3] = [['https://business.google.com/claim/abc']];
  assert.strictEqual(F.claimLink(q), 'https://business.google.com/claim/abc');
});
test('claimLink returns null for label-only or missing', () => {
  const label = []; label[49] = [['Claim this business']];
  assert.strictEqual(F.claimLink(label), null);
  assert.strictEqual(F.claimLink([]), null);
  assert.strictEqual(F.claimLink(null), null);
});
