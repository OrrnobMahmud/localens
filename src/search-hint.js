// Localens Google Search hint. Clean-room implementation.
// Shows a small Localens card when a Google Search page has a local business panel,
// and links the query to Google Maps. No third-party assets or code.

(() => {
  'use strict';

  const BRAND = window.LOCALENS || { name: 'Localens', tagline: 'See what Google sees.', site: 'https://orrnobmahmudseo.com/' };
  const HOST_ID = 'localens-search-hint-root';
  const CLOSED_KEY = 'searchHintClosedQueries';
  const CLOSED_LIMIT = 50;
  let enabled = true;
  let master = true;
  let hidden = false;
  let closedQueries = [];
  let currentQuery = '';
  let host = null;

  const clean = (value) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  const normalizeQuery = (value) => clean(value).toLowerCase();

  function readClosedQueries(value) {
    if (!Array.isArray(value)) return [];
    return value.filter((item) => typeof item === 'string' && normalizeQuery(item))
      .map(normalizeQuery)
      .slice(0, CLOSED_LIMIT);
  }

  function isClosed(q) {
    const key = normalizeQuery(q);
    return Boolean(key) && closedQueries.includes(key);
  }

  function rememberClosed(q) {
    const key = normalizeQuery(q);
    if (!key) return;
    closedQueries = [key, ...closedQueries.filter((item) => item !== key)].slice(0, CLOSED_LIMIT);
    chrome.storage.local.set({ [CLOSED_KEY]: closedQueries });
  }
  const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));

  function query() {
    const input = document.querySelector('textarea[name="q"], input[name="q"]');
    return clean(input && input.value);
  }

  function hasLocalPanel() {
    const rhs = document.querySelector('#rhs') || document.querySelector('div[role="complementary"]');
    if (!rhs) return Boolean(document.querySelector('a[href*="/maps/place/"]'));
    const text = clean(rhs.innerText);
    return /directions|website|google reviews|claim this business|call\b/i.test(text)
      || Boolean(rhs.querySelector('a[href*="/maps/"], a[href*="maps.google"]'));
  }

  function mapsUrl(q) {
    return `https://www.google.com/maps/search/${encodeURIComponent(q)}`;
  }

  function cardHtml(q) {
    return `<div class="card">
      <header>
        <span class="brand">${markSvg()}<span>${esc(BRAND.name.toLowerCase())}</span></span>
        <button class="close" type="button" data-action="close" title="Close" aria-label="Close">×</button>
      </header>
      <h2>Localens works on Google Maps</h2>
      <p>Open this business on the map to see the full audit: score, services, reviews, photos and export.</p>
      <div class="actions">
        <a class="primary" href="${esc(mapsUrl(q))}" target="_blank" rel="noopener">Open in Google Maps</a>
        <button class="ghost" type="button" data-action="dismiss">Don't show again</button>
      </div>
    </div>`;
  }

  function markSvg() {
    return `<svg class="mark" viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="#0B0F14"></rect>
      <circle cx="31" cy="30" r="14" stroke="#C8F169" stroke-width="5"></circle>
      <circle cx="31" cy="30" r="4.2" fill="#C8F169"></circle>
      <path d="M42 41L51 50" stroke="#C8F169" stroke-width="5" stroke-linecap="round"></path>
    </svg>`;
  }

  function styles() {
    const font = BRAND.font ? `@font-face{font-family:"Geist";src:url("${BRAND.font}") format("woff2");font-weight:100 900;font-style:normal;font-display:swap;}` : '';
    return `${font}
      :host { all: initial; }
      * { box-sizing: border-box; }
      .card { width: 320px; max-width: calc(100vw - 32px); background: #fff; border: 1px solid #E2E5DE; border-radius: 12px;
        box-shadow: 0 16px 44px rgba(11,15,20,.18); color: #0B0F14; font: 13px/1.45 "Geist", system-ui, -apple-system, "Segoe UI", sans-serif;
        overflow: hidden; }
      header { display: flex; align-items: center; gap: 7px; padding: 11px 13px; border-bottom: 1px solid #E2E5DE; }
      .brand { display: inline-flex; align-items: center; gap: 6px; font-size: 17px; font-weight: 800; letter-spacing: -.6px; }
      .mark { width: 20px; height: 20px; display: block; }
      .close { margin-left: auto; border: 0; background: transparent; color: #98A2B3; font: inherit; font-size: 17px; line-height: 1; cursor: pointer; padding: 2px 4px; border-radius: 4px; }
      .close:hover { background: #F1F3EC; color: #0B0F14; }
      h2 { margin: 12px 13px 4px; font-size: 13.5px; line-height: 1.25; }
      p { margin: 0 13px 12px; color: #667085; font-size: 11.5px; }
      .actions { display: flex; gap: 6px; padding: 0 13px 13px; }
      .primary { flex: 1; display: inline-flex; align-items: center; justify-content: center; min-height: 31px; border-radius: 7px;
        background: #0B0F14; color: #fff; text-decoration: none; font-size: 11.5px; font-weight: 700; }
      .primary:hover { background: #000; }
      .ghost { border: 1px solid #E2E5DE; background: #fff; color: #667085; border-radius: 7px; padding: 0 9px; font: inherit; font-size: 10.5px; cursor: pointer; }
      .ghost:hover { background: #F1F3EC; color: #0B0F14; }
      @media (max-width: 520px) { .card { width: calc(100vw - 24px); } }`;
  }

  function remove() {
    if (host && host.isConnected) host.remove();
    host = null;
  }

  function mount(q) {
    remove();
    host = document.createElement('div');
    host.id = HOST_ID;
    host.style.cssText = 'position:fixed;top:84px;right:20px;z-index:2147483000;';
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>${styles()}</style>${cardHtml(q)}`;
    shadow.addEventListener('click', (event) => {
      const button = event.target.closest && event.target.closest('[data-action]');
      if (!button) return;
      if (button.getAttribute('data-action') === 'dismiss') {
        hidden = true;
        chrome.storage.local.set({ searchHintHidden: true });
        remove();
      } else if (button.getAttribute('data-action') === 'close') {
        rememberClosed(q || currentQuery);
        remove();
      }
    });
    document.documentElement.append(host);
    currentQuery = q;
  }

  function sync() {
    if (!master || !enabled || hidden) {
      remove();
      return;
    }
    const q = query();
    if (!q || !hasLocalPanel() || isClosed(q)) {
      remove();
      return;
    }
    if (!host || !host.isConnected || q !== currentQuery) mount(q);
  }

  chrome.storage.local.get({
    enabled: true,
    searchHint: true,
    searchHintHidden: false,
    searchHintClosedQueries: [],
  }, (settings) => {
    master = settings.enabled !== false;
    enabled = settings.searchHint !== false;
    hidden = settings.searchHintHidden === true;
    closedQueries = readClosedQueries(settings.searchHintClosedQueries);
    sync();
  });

  chrome.storage.onChanged.addListener((changes) => {
    if (changes.enabled) master = changes.enabled.newValue !== false;
    if (changes.searchHint) enabled = changes.searchHint.newValue !== false;
    if (changes.searchHintHidden) hidden = changes.searchHintHidden.newValue === true;
    if (changes[CLOSED_KEY]) closedQueries = readClosedQueries(changes[CLOSED_KEY].newValue);
    sync();
  });

  setInterval(sync, 1200);
  sync();
})();

