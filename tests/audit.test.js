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
