const test = require('node:test');
const assert = require('node:assert');
const P = require('../src/parser.js');

function basePlace() {
  const p = [];
  p[11] = 'Acme Plumbing';
  p[4] = [0, 0, 0, 0, 0, 0, 0, 4.5, 120];
  p[7] = ['https://acme.example'];
  p[10] = '0x1:0x2';
  p[78] = 'ChIJ123';
  p[13] = ['Plumber', 'Appliance repair service'];
  return p;
}

test('configure overrides core field paths and reports the count', () => {
  const applied = P.configure({ rating: [4, 7], reviewCount: [4, 8] });
  assert.strictEqual(applied, 2);
  const place = P.parsePlace(basePlace());
  assert.strictEqual(place.rating, 4.5);
  assert.strictEqual(place.reviewCount, 120);
  P.configure({});
});

test('configure can repoint a field to a different payload slot', () => {
  P.configure({ website: [999] });
  const p = basePlace();
  p[999] = 'https://moved.example';
  const place = P.parsePlace(p);
  assert.strictEqual(place.website, 'https://moved.example');
  P.configure({});
});

test('configure ignores unknown keys and empty paths', () => {
  assert.strictEqual(P.configure({ nope: [1, 2], website: [], rating: 'x' }), 0);
  const place = P.parsePlace(basePlace());
  assert.strictEqual(place.website, 'https://acme.example');
  assert.strictEqual(place.rating, 4.5);
  P.configure({});
});

test('parsePlace exposes categoryIds and reviewsUrl', () => {
  const p = basePlace();
  p[76] = [['/g/11a'], ['/g/11b']];
  p[4][3] = ['https://search.google.com/local/reviews?placeid=ChIJ123'];
  const place = P.parsePlace(p);
  assert.deepStrictEqual(place.categoryIds, ['/g/11a', '/g/11b']);
  assert.strictEqual(place.reviewsUrl, 'https://search.google.com/local/reviews?placeid=ChIJ123');
});

test('parsePlace exposes utmParams and claimLink', () => {
  const p = basePlace();
  p[7] = ['https://acme.example/?utm_source=gbp&utm_medium=cpc'];
  p[49] = [[null, 'https://www.google.com/local/place/rap/claim?placeid=ChIJ123']];
  const place = P.parsePlace(p);
  assert.deepStrictEqual(place.utmParams, [
    { key: 'utm_source', value: 'gbp' },
    { key: 'utm_medium', value: 'cpc' }
  ]);
  assert.strictEqual(place.claimLink, 'https://www.google.com/local/place/rap/claim?placeid=ChIJ123');
});

test('parsePlace defaults utmParams and claimLink when absent', () => {
  const place = P.parsePlace(basePlace());
  assert.deepStrictEqual(place.utmParams, []);
  assert.strictEqual(place.claimLink, null);
});
