const test = require('node:test');
const assert = require('node:assert');
const C = require('../src/competitors.js');

const place = (o = {}) => Object.assign({ name: 'Mine', categories: ['Pizza'], services: [{ name: 'Delivery', description: '' }], attributes: [{ title: 'Highlights', items: ['Outdoor seating'] }], hoursTable: [], rating: 4.0, reviewCount: 10, photoCount: 20 }, o);
const comp = (o = {}) => Object.assign({ categories: [], services: [], attributes: [], hoursTable: [], rating: null, photoCount: null }, o);
const names = (l) => l.map((e) => e.name);
const week = (h) => Array.from({ length: 7 }, (_, i) => ({ day: `Day${i}`, hours: h }));

test('categoryGap uses the >=2 threshold, place membership and using list', () => {
  const competitors = [comp({ categories: ['Mexican', 'Tacos'] }), comp({ categories: ['Mexican', 'Tacos'] }), comp({ categories: ['Sushi'] })];
  const gap = C.categoryGap(place({ categories: ['Mexican', 'Pizza'] }), competitors);
  assert.deepStrictEqual(names(gap.missing), ['Tacos']);
  assert.deepStrictEqual(gap.using, [{ name: 'Mexican', count: 2 }, { name: 'Pizza', count: 0 }]);
  const single = C.categoryGap(place({ categories: [] }), [comp({ categories: ['Sushi'] })]);
  assert.deepStrictEqual(single.missing, []);
});

test('serviceGap applies the threshold and place membership', () => {
  const competitors = [
    comp({ services: [{ name: 'Delivery' }, { name: 'Takeout' }] }),
    comp({ services: [{ name: 'Delivery' }] }),
    comp({ services: [{ name: 'Takeout' }, { name: 'Catering' }] }),
  ];
  const gap = C.serviceGap(place({ services: [{ name: 'Delivery' }] }), competitors);
  assert.deepStrictEqual(names(gap.missing), ['Takeout']);
  assert.deepStrictEqual(gap.using, [{ name: 'Delivery', count: 2 }]);
});

test('attributeGap groups by title and applies threshold', () => {
  const competitors = [
    comp({ attributes: [{ title: 'Amenities', items: ['Wi-Fi', 'Parking', 'Valet'] }] }),
    comp({ attributes: [{ title: 'Amenities', items: ['Wi-Fi'] }] }),
  ];
  const gap = C.attributeGap(place({ attributes: [{ title: 'Amenities', items: ['Parking'] }] }), competitors);
  assert.deepStrictEqual(gap.missing, [{ group: 'Amenities', name: 'Wi-Fi', count: 2 }]);
});

test('parseHoursString and weeklyHours parse hoursTable', () => {
  assert.strictEqual(C.parseHoursString('Open 24 hours'), 24);
  assert.strictEqual(C.parseHoursString('Closed'), 0);
  assert.strictEqual(C.parseHoursString('9 AM-5 PM'), 8);
  assert.strictEqual(C.parseHoursString('9:30 AM-5:00 PM'), 7.5);
  assert.strictEqual(C.parseHoursString(''), null);
  assert.strictEqual(C.weeklyHours({ hoursTable: week('9 AM-5 PM') }), 56);
  assert.strictEqual(C.weeklyHours({ hoursTable: [] }), null);
});

test('hoursGap averages with the built-in parser and a custom weeklyHours', () => {
  const gap = C.hoursGap(place({ hoursTable: week('9 AM-5 PM') }), [comp({ hoursTable: week('9 AM-5 PM') }), comp({ hoursTable: week('Open 24 hours') })]);
  assert.deepStrictEqual(gap, { average: 112, own: 56, diff: -56, longer: false, shorter: true });
  const custom = C.hoursGap(place({ weekly: 50 }), [comp({ weekly: 40 }), comp({ weekly: 50 }), comp({ hoursTable: [] })], (p) => p.weekly);
  assert.deepStrictEqual(custom, { average: 45, own: 50, diff: 5, longer: true, shorter: false });
});

test('ratingGap computes reviewsNeeded or null', () => {
  const gap = C.ratingGap(place({ rating: 4.0, reviewCount: 10 }), [comp({ rating: 4.5 }), comp({ rating: 4.5 })]);
  assert.deepStrictEqual(gap, { average: 4.5, own: 4.0, diff: -0.5, reviewsNeeded: 10 });
  const ok = C.ratingGap(place({ rating: 4.6, reviewCount: 10 }), [comp({ rating: 4.5 })]);
  assert.strictEqual(ok.reviewsNeeded, null);
});

test('photoGap averages competitor photoCounts', () => {
  const gap = C.photoGap(place({ photoCount: 50 }), [comp({ photoCount: 100 }), comp({ photoCount: 200 })]);
  assert.deepStrictEqual(gap, { average: 150, own: 50, diff: -100 });
});

test('summary tolerates missing fields and functions never throw', () => {
  const result = C.summary(place({ categories: [], services: [], attributes: [], rating: null, photoCount: null }), [{}, {}]);
  assert.deepStrictEqual(Object.keys(result).sort(), ['attributes', 'categories', 'hours', 'photos', 'rating', 'services']);
  assert.deepStrictEqual(result.categories.missing, []);
  assert.strictEqual(result.hours.average, null);
  assert.strictEqual(result.rating.average, null);
  assert.deepStrictEqual(C.categoryGap(null, null), { missing: [], using: [] });
  assert.deepStrictEqual(C.serviceGap(undefined, []), { missing: [], using: [] });
  assert.deepStrictEqual(C.attributeGap(null, [null, undefined]), { missing: [] });
  assert.strictEqual(C.hoursGap(null, null).average, null);
  assert.strictEqual(C.ratingGap(null, [{}]).average, null);
  assert.strictEqual(C.photoGap({}, null).average, null);
  assert.doesNotThrow(() => C.summary(null, null));
});
