// Localens content script: reads the visible Google Maps listing and renders the audit panel.
// Clean-room implementation. No third-party extension code, no paid API, no remote service.

(function () {
  'use strict';

  const A = window.LocalensAudit;
  const BRAND = window.LOCALENS || {
    name: 'Localens',
    tagline: 'See what Google sees.',
    site: 'https://orrnobmahmudseo.com/',
  };

  const HOST_ID = 'localens-root';
  const state = { place: null, result: null, signature: '', minimized: false, dismissedFor: '' };
  let host = null;
  let shadow = null;
  let autoOpen = true;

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

  const labelled = (prefix) => {
    const el = document.querySelector(`[aria-label^="${prefix}"]`);
    return el ? clean((el.getAttribute('aria-label') || '').slice(prefix.length)) : '';
  };

  function isPlacePage() {
    return /\/maps\/place\//.test(location.pathname + location.search) || /\/maps\/place\//.test(location.href);
  }

  function scrape() {
    if (!isPlacePage()) return null;
    const nameEl = document.querySelector('main h1, h1');
    const name = text(nameEl);
    if (!name) return null;

    const addressEl = document.querySelector('button[aria-label^="Address:"]');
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

    return {
      name,
      category: text(categoryEl),
      address: addressEl ? clean((addressEl.getAttribute('aria-label') || '').replace(/^Address:\s*/i, '')) : '',
      website: websiteEl ? websiteEl.href : '',
      phone: phoneEl ? clean((phoneEl.getAttribute('aria-label') || '').replace(/^Phone:\s*/i, '')) : '',
      hours,
      rating,
      reviewCount,
      hasPhotos,
      claimed,
      cid: cidMatch ? cidMatch[0] : null,
      url: location.href,
      scrapedAt: new Date().toISOString(),
    };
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
      #panel { position: fixed; top: 16px; right: 16px; width: 360px; max-height: calc(100vh - 32px); overflow: auto;
        background: #fff; border: 1px solid #E2E5DE; border-radius: 12px; box-shadow: 0 18px 50px rgba(11,15,20,.18); z-index: 2147483000; }
      #panel[hidden], #chip[hidden] { display: none; }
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
      .section h2 { margin: 0 0 9px; font-size: 10px; text-transform: uppercase; letter-spacing: .12em; color: #667085; }
      .finding { display: grid; grid-template-columns: 46px 1fr; gap: 7px; padding: 8px 0; border-top: 1px solid #E2E5DE; }
      .finding:first-of-type { border-top: 0; padding-top: 0; }
      .sev { justify-self: start; border-radius: 5px; padding: 1px 5px; font-size: 8px; font-weight: 800; text-transform: uppercase; letter-spacing: .05em; color: #fff; height: 16px; }
      .sev.high { background: #C62828; } .sev.medium { background: #EF6C1A; } .sev.low { background: #E0A800; } .sev.note { background: #17733A; }
      .finding h3 { margin: 0 0 2px; font-size: 12.5px; }
      .finding p { margin: 0; color: #667085; font-size: 11.5px; }
      table { width: 100%; border-collapse: collapse; }
      td { padding: 5px 0; border-top: 1px solid #E2E5DE; vertical-align: top; font-size: 11.5px; }
      tr:first-child td { border-top: 0; }
      td:first-child { color: #667085; width: 33%; }
      td:last-child { overflow-wrap: anywhere; }
      a { color: #4D6B12; }
      .actions { position: sticky; bottom: 0; display: flex; gap: 6px; padding: 10px 14px; background: #fff; border-top: 1px solid #E2E5DE; }
      .actions button { flex: 1; min-height: 32px; border-radius: 7px; border: 1px solid #E2E5DE; background: #fff; color: #0B0F14; font: inherit; font-size: 11.5px; font-weight: 700; cursor: pointer; }
      .actions button:hover { background: #F1F3EC; }
      .actions button.primary { background: #0B0F14; border-color: #0B0F14; color: #fff; }
      .actions button.primary:hover { background: #000; }
      .actions button.lime { background: #C8F169; border-color: #C8F169; }
      .actions button.lime:hover { background: #B6E24A; }
      footer { padding: 0 14px 12px; color: #98A2B3; font-size: 10px; }
      #chip { position: fixed; right: 16px; bottom: 16px; z-index: 2147483000; display: inline-flex; align-items: center; gap: 7px;
        background: #0B0F14; color: #fff; border: 0; border-radius: 99px; padding: 8px 13px; font: inherit; font-size: 12px; font-weight: 700; cursor: pointer; box-shadow: 0 8px 24px rgba(11,15,20,.22); }
      #chip .dot { width: 8px; height: 8px; border-radius: 50%; background: #C8F169; }
      #chip:hover { background: #000; }
      @media (max-width: 480px) {
        #panel { top: 8px; right: 8px; width: calc(100vw - 16px); max-height: calc(100vh - 16px); }
        #chip { right: 8px; bottom: 8px; }
      }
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

  function panelHtml(place, result) {
    const findings = result.findings.map((finding) => `<div class="finding">
      <span class="sev ${esc(finding.severity)}">${esc(finding.severity)}</span>
      <div><h3>${esc(finding.title)}</h3><p>${esc(finding.detail)}</p></div>
    </div>`).join('');

    const rows = [
      ['Website', place.website ? `<a href="${esc(place.website)}" target="_blank" rel="noopener">${esc(place.website.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a>` : '—'],
      ['Phone', place.phone || '—'],
      ['Hours', place.hours || '—'],
      ['Category', place.category || '—'],
      ['Address', place.address || '—'],
      ['Reviews', place.reviewCount == null ? '—' : `${place.reviewCount}`],
    ];

    return `<div id="panel">
      <header>
        <span class="brand">${markSvg()}<span>${esc(BRAND.name.toLowerCase())}</span></span>
        <span class="spacer"></span>
        <button class="icon" type="button" data-action="minimise" title="Minimise to the Localens chip" aria-label="Minimise">–</button>
      </header>
      <div class="hero">
        ${ring(result.score, result.label)}
        <div class="who">
          <h1>${esc(place.name)}</h1>
          <p>${esc([place.category, place.address].filter(Boolean).join(' · ') || 'Google Business Profile')}</p>
          <div class="meta">
            ${place.rating != null ? `<span class="chip"><b>${esc(place.rating)}</b> stars</span>` : ''}
            ${place.reviewCount != null ? `<span class="chip"><b>${esc(place.reviewCount)}</b> reviews</span>` : ''}
            <span class="chip"><b>${result.findings.filter((f) => f.severity !== 'note').length}</b> issues</span>
          </div>
        </div>
      </div>
      <div class="section"><h2>What to improve</h2>${findings}</div>
      <div class="section"><h2>Profile details</h2><table>${rows.map(([label, value]) => `<tr><td>${esc(label)}</td><td>${value}</td></tr>`).join('')}</table></div>
      <div class="actions">
        <button class="primary" type="button" data-action="report">Report</button>
        <button class="lime" type="button" data-action="html">HTML</button>
        <button type="button" data-action="pdf">PDF</button>
        <button type="button" data-action="csv">CSV</button>
      </div>
      <footer>${esc(BRAND.tagline)} · <a href="${esc(BRAND.site)}" target="_blank" rel="noopener">orrnobmahmudseo.com</a></footer>
    </div>
    <button id="chip" type="button" data-action="open" title="Open the Localens audit"><span class="dot"></span>Localens${result.score != null ? ` · ${result.score}%` : ''}</button>`;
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
    if (!state.place || !state.result) {
      shadow.innerHTML = '';
      return;
    }
    shadow.innerHTML = `<style>${styles()}</style>${panelHtml(state.place, state.result)}`;
    const panel = shadow.getElementById('panel');
    const chip = shadow.getElementById('chip');
    if (panel) panel.hidden = state.minimized;
    if (chip) chip.hidden = !state.minimized;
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
        html: A.reportHtml(state.place, state.result),
        title: A.reportTitle(state.place),
        print: print === true,
      });
    } catch {
      // The extension was reloaded; the next page load will restore the script.
    }
  }

  function action(name) {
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
    if (name === 'report') return openReport(false);
    if (name === 'pdf') return openReport(true);
    if (name === 'html') {
      return download(A.reportFilename(state.place), A.reportHtml(state.place, state.result), 'text/html;charset=utf-8');
    }
    if (name === 'csv') {
      return download(A.reportFilename(state.place).replace(/\.html$/, '.csv'), A.csv(state.place, state.result), 'text/csv;charset=utf-8');
    }
  }

  function bind() {
    ensureHost();
    if (shadow.__localensBound) return;
    shadow.__localensBound = true;
    shadow.addEventListener('click', (event) => {
      const button = event.target.closest && event.target.closest('[data-action]');
      if (button) action(button.getAttribute('data-action'));
    });
  }

  function signature(place) {
    return place ? [place.name, place.category, place.address, place.website, place.phone,
      place.hours, place.rating, place.reviewCount, place.hasPhotos, place.claimed, place.url].join('|') : '';
  }

  function tick() {
    const place = scrape();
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
    if (previousUrl && previousUrl !== place.url) state.dismissedFor = '';
    bind();
    state.minimized = !autoOpen || state.dismissedFor === place.url;
    render();
  }

  chrome.storage.local.get({ autoOpen: true }, (settings) => {
    autoOpen = settings.autoOpen !== false;
    tick();
  });
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.autoOpen) autoOpen = changes.autoOpen.newValue !== false;
  });

  setInterval(tick, 1200);
  tick();
})();
