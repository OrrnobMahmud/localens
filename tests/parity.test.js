const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../src/parity.js');

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAY_MS = 24 * 60 * 60 * 1000;

test('weeklyHours totals seven 24-hour days', () => {
  const place = {
    hoursTable: DAYS.map((day) => ({ day, hours: 'Open 24 hours' })),
  };
  assert.deepEqual(P.weeklyHours(place), { total: 168, days: 7 });
});

test('weeklyHours parses ranges, multiple slots and closed days', () => {
  const place = {
    hoursTable: [
      { day: 'Mon', hours: '9 AM–5 PM' },
      { day: 'Tue', hours: '9:00 AM – 5:30 PM' },
      { day: 'Wed', hours: '9 AM–12 PM, 1 PM–5 PM' },
      { day: 'Thu', hours: 'Closed' },
      { day: 'Fri', hours: '10 AM–2 PM · 4 PM–8 PM' },
    ],
  };
  assert.deepEqual(P.weeklyHours(place), { total: 31.5, days: 5 });
});

test('weeklyHours returns zero for an all-closed week and null without usable data', () => {
  const closed = {
    hoursTable: DAYS.map((day) => ({ day, hours: 'Closed' })),
  };
  assert.deepEqual(P.weeklyHours(closed), { total: 0, days: 7 });

  assert.equal(P.weeklyHours({ hoursTable: [] }), null);
  assert.equal(P.weeklyHours({}), null);
  assert.equal(P.weeklyHours({ hoursTable: [{ day: 'Mon', hours: 'Call for hours' }] }), null);
});

test('weeklyHours handles overnight and inferred meridiem ranges', () => {
  const place = {
    hoursTable: [
      { day: 'Fri', hours: '9 PM–2 AM' },
      { day: 'Sat', hours: '9–5 PM' },
    ],
  };
  assert.deepEqual(P.weeklyHours(place), { total: 13, days: 2 });
});

test('ratingSteps builds 0.1 targets and review counts', () => {
  const steps = P.ratingSteps({ rating: 4.3, reviewCount: 100 });
  assert.deepEqual(steps.map((step) => step.target), [4.4, 4.5, 4.6, 4.7, 4.8]);
  assert.deepEqual(steps.map((step) => step.needed), [17, 40, 75, 134, 250]);
});

test('ratingSteps respects the count limit and skips targets at or above 5', () => {
  assert.deepEqual(P.ratingSteps({ rating: 4.3, reviewCount: 100 }, 2), [
    { target: 4.4, needed: 17 },
    { target: 4.5, needed: 40 },
  ]);
  assert.deepEqual(P.ratingSteps({ rating: 4.9, reviewCount: 100 }), []);
  assert.deepEqual(P.ratingSteps({ rating: 4.3, reviewCount: 100 }, 0), []);
});

test('ratingSteps returns an empty array for unusable input', () => {
  assert.deepEqual(P.ratingSteps({ rating: 4.3, reviewCount: 0 }), []);
  assert.deepEqual(P.ratingSteps({ rating: null, reviewCount: 20 }), []);
  assert.deepEqual(P.ratingSteps({}), []);
});

test('distanceKm computes haversine distance and rejects bad coordinates', () => {
  const distance = P.distanceKm({ lat: 0, lng: 0 }, { lat: 0, lng: 1 });
  assert.ok(distance > 111 && distance < 112);

  assert.equal(P.distanceKm({ lat: 1, lng: 1 }, { lat: 1, lng: 1 }), 0);
  assert.equal(P.distanceKm(null, { lat: 0, lng: 0 }), null);
  assert.equal(P.distanceKm({ lat: 'x', lng: 0 }, { lat: 0, lng: 0 }), null);
  assert.equal(P.distanceKm({ lat: 95, lng: 0 }, { lat: 0, lng: 0 }), null);
});

test('searchCenter reads @ and !3d!4d map coordinates', () => {
  assert.deepEqual(
    P.searchCenter('https://www.google.com/maps/search/coffee/@51.5074,-0.1278,14z'),
    { lat: 51.5074, lng: -0.1278 },
  );
  assert.deepEqual(
    P.searchCenter('https://www.google.com/maps/place/X/data=!4m2!3d48.8566!4d2.3522'),
    { lat: 48.8566, lng: 2.3522 },
  );
  assert.deepEqual(
    P.searchCenter('https://www.google.com/maps/place/X/@1,2,3z/data=!3d4!4d5'),
    { lat: 1, lng: 2 },
  );
  assert.equal(P.searchCenter('https://example.com/no-coordinates'), null);
  assert.equal(P.searchCenter('@999,999,12z'), null);
  assert.equal(P.searchCenter(''), null);
});

test('placeDistance uses coords or URL on both sides', () => {
  const fromCoords = P.placeDistance(
    { coords: { lat: 0, lng: 0 } },
    { center: { lat: 0, lng: 1 } },
  );
  assert.ok(fromCoords > 111 && fromCoords < 112);

  const fromUrls = P.placeDistance(
    { url: 'https://www.google.com/maps/place/X/data=!3d0!4d0' },
    { url: 'https://www.google.com/maps/search/X/@0,1,10z' },
  );
  assert.ok(fromUrls > 111 && fromUrls < 112);

  assert.equal(P.placeDistance({}, { center: { lat: 0, lng: 1 } }), null);
  assert.equal(P.placeDistance({ coords: { lat: 0, lng: 0 } }, {}), null);
});

test('adRank matches names in string and object ad lists', () => {
  assert.equal(
    P.adRank({ name: 'Test Business' }, { ads: ['Other', 'Test Business', 'Third'] }),
    2,
  );
  assert.equal(
    P.adRank({ name: '  test business ' }, {
      ads: [
        { name: 'Someone', rank: 3 },
        { name: 'Test Business', rank: 7 },
      ],
    }),
    7,
  );
  assert.equal(
    P.adRank({ name: 'Test Business' }, { ads: [{ name: 'Test Business' }] }),
    1,
  );
  assert.equal(P.adRank({ name: 'Test Business' }, { ads: ['Other'] }), null);
  assert.equal(P.adRank({ name: 'Test Business' }, {}), null);
  assert.equal(P.adRank({}, { ads: ['Test Business'] }), null);
});

test('businessType classifies service-area and storefront listings', () => {
  assert.equal(
    P.businessType({ serviceArea: true, address: '1 Main Street' }),
    'Service-area business',
  );
  assert.equal(P.businessType({ address: '1 Main Street' }), 'Storefront');
  assert.equal(P.businessType({ address: '   ' }), 'Service-area business');
  assert.equal(P.businessType({}), 'Service-area business');
  assert.equal(P.businessType(null), 'Service-area business');
});

test('popularDays validates, filters and sorts days', () => {
  const place = {
    popularTimes: [
      { day: 3, hours: [{ hour: 18, busy: 70, text: 'Busy' }, { hour: 19, busy: 40, text: 'Steady' }] },
      { day: 1, hours: [{ hour: 9, busy: 20, text: 'Quiet' }, { hour: 'x', busy: 10 }] },
      { day: 2, hours: [{ hour: 12, busy: 80, text: 'Lunch' }] },
      { day: 9, hours: [{ hour: 10, busy: 50, text: 'Invalid day' }] },
      { day: 1, hours: [{ hour: 10, busy: 99, text: 'Duplicate' }] },
      { day: 4, hours: [{ hour: 10, busy: 'n/a' }] },
    ],
  };

  const days = P.popularDays(place);
  assert.deepEqual(days.map((day) => day.day), [1, 2, 3]);
  assert.deepEqual(days[0].hours, [{ hour: 9, busy: 20, text: 'Quiet' }]);
  assert.deepEqual(P.popularDays({}), []);
  assert.deepEqual(P.popularDays({ popularTimes: 'nope' }), []);
  assert.deepEqual(P.popularDays({ popularTimes: [{ day: 8, hours: [] }] }), []);
});

test('popularPeak returns the busiest hour entry', () => {
  const day = {
    day: 2,
    hours: [
      { hour: 9, busy: 20, text: 'Quiet' },
      { hour: 12, busy: 80, text: 'Lunch' },
      { hour: 18, busy: 80, text: 'Dinner' },
    ],
  };
  assert.deepEqual(P.popularPeak(day), { hour: 12, busy: 80, text: 'Lunch' });
  assert.equal(P.popularPeak({ day: 2, hours: [] }), null);
  assert.equal(P.popularPeak({ day: 2, hours: [{ busy: 'x' }] }), null);
  assert.equal(P.popularPeak(null), null);
});

test('reviewPromptState shows on the third open and starts a three-day snooze', () => {
  const before = Date.now();
  const result = P.reviewPromptState({ views: 0 }, 3);
  const after = Date.now();

  assert.equal(result.show, true);
  assert.equal(result.next.views, 3);
  assert.equal(result.next.done, false);
  assert.equal(result.next.never, false);

  const until = Date.parse(result.next.laterUntil);
  assert.ok(until >= before + 3 * DAY_MS - 5000);
  assert.ok(until <= after + 3 * DAY_MS + 5000);

  const again = P.reviewPromptState(result.next, 1);
  assert.equal(again.show, false);
  assert.equal(again.next.views, 4);
});

test('reviewPromptState increments views below the threshold', () => {
  const result = P.reviewPromptState({ views: 0 }, 1);
  assert.equal(result.show, false);
  assert.equal(result.next.views, 1);
  assert.equal(result.next.laterUntil, null);

  const implicit = P.reviewPromptState({ views: 1 });
  assert.equal(implicit.show, false);
  assert.equal(implicit.next.views, 2);
});

test('reviewPromptState respects done, never and a future snooze', () => {
  const done = P.reviewPromptState({ views: 2, done: true }, 1);
  assert.equal(done.show, false);
  assert.equal(done.next.views, 3);
  assert.equal(done.next.done, true);

  const never = P.reviewPromptState({ views: 2, never: true }, 1);
  assert.equal(never.show, false);
  assert.equal(never.next.never, true);

  const future = new Date(Date.now() + DAY_MS).toISOString();
  const snoozed = P.reviewPromptState({ views: 5, laterUntil: future }, 1);
  assert.equal(snoozed.show, false);
  assert.equal(snoozed.next.laterUntil, future);
});

test('scoreLabel maps score bands and unknown values', () => {
  const cases = [
    [90, { label: 'Perfect', tone: 'ok' }],
    [89, { label: 'Great', tone: 'ok' }],
    [75, { label: 'Great', tone: 'ok' }],
    [74, { label: 'Good', tone: 'warn' }],
    [60, { label: 'Good', tone: 'warn' }],
    [59, { label: 'Fair', tone: 'warn' }],
    [45, { label: 'Fair', tone: 'warn' }],
    [44, { label: 'Poor', tone: 'bad' }],
  ];

  for (const [score, expected] of cases) {
    assert.deepEqual(P.scoreLabel(score), expected);
  }

  const muted = { label: '—', tone: 'muted' };
  assert.deepEqual(P.scoreLabel(null), muted);
  assert.deepEqual(P.scoreLabel(undefined), muted);
  assert.deepEqual(P.scoreLabel(NaN), muted);
});

test('openNow detects open and closed states in a timezone', () => {
  const place = {
    timezone: 'UTC',
    hoursTable: [
      { day: 'Monday', hours: '9 AM–5 PM' },
      { day: 'Tue', hours: '09:00–17:00' },
    ],
  };

  assert.deepEqual(
    P.openNow(place, Date.parse('2026-06-01T12:00:00Z')),
    { state: 'open', label: 'Open until 5 PM' },
  );
  assert.deepEqual(
    P.openNow(place, Date.parse('2026-06-01T18:00:00Z')),
    { state: 'closed', label: 'Closed now' },
  );
  assert.deepEqual(
    P.openNow(place, Date.parse('2026-06-02T13:00:00Z')),
    { state: 'open', label: 'Open until 5 PM' },
  );
});

test('openNow falls back gracefully when hours are unknown', () => {
  const unknown = { state: null, label: 'Hours unknown' };

  assert.deepEqual(P.openNow({ timezone: 'UTC' }, Date.parse('2026-06-01T12:00:00Z')), unknown);
  assert.deepEqual(
    P.openNow(
      { timezone: 'UTC', hoursTable: [{ day: 'Monday', hours: 'Call us' }] },
      Date.parse('2026-06-01T12:00:00Z'),
    ),
    unknown,
  );
  assert.deepEqual(P.openNow(null, Date.parse('2026-06-01T12:00:00Z')), unknown);
});

test('reviewPromptState shows again after a past snooze', () => {
  const past = new Date(Date.now() - DAY_MS).toISOString();
  const result = P.reviewPromptState({ views: 5, laterUntil: past }, 1);

  assert.equal(result.show, true);
  assert.equal(result.next.views, 6);
  assert.notEqual(result.next.laterUntil, past);
  assert.ok(Date.parse(result.next.laterUntil) > Date.now());
});
