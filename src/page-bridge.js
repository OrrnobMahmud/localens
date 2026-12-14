// Localens page bridge. Runs in the page's own JavaScript world so it can copy the data Google Maps
// already fetched for the page. It does not make extra requests and does not use an API key.

(() => {
  'use strict';

  const SOURCE = 'localens-page';
  const WANTED = /\/search\?tbm=map|\/maps\/preview\/place/;
  const cache = [];

  const deliver = (url, text) => {
    if (!text) return;
    try { window.postMessage({ source: SOURCE, url: String(url || ''), text }, location.origin); } catch { /* ignore */ }
  };

  const post = (url, text) => {
    if (!text) return;
    cache.push({ url: String(url || ''), text });
    if (cache.length > 3) cache.shift();
    deliver(url, text);
  };

  const replay = () => {
    for (const entry of cache) deliver(entry.url, entry.text);
  };

  document.addEventListener('localens-ready', replay);

  // Firefox does not deliver a CustomEvent from the isolated world to the page world,
  // so the content script also asks for a replay with a window message.
  window.addEventListener('message', (event) => {
    const data = event.data;
    if (!data || data.source !== 'localens-page-ready') return;
    if (event.origin && event.origin !== location.origin) return;
    replay();
  });

  const nativeFetch = window.fetch;
  if (typeof nativeFetch === 'function') {
    window.fetch = function (...args) {
      const input = args[0];
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      const promise = nativeFetch.apply(this, args);
      if (WANTED.test(url)) {
        promise.then((response) => {
          try {
            response.clone().text().then((text) => post(url, text)).catch(() => {});
          } catch { /* ignore */ }
        }).catch(() => {});
      }
      return promise;
    };
  }

  const nativeOpen = XMLHttpRequest.prototype.open;
  const nativeSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url) {
    this.__localensUrl = String(url || '');
    return nativeOpen.apply(this, arguments);
  };

  XMLHttpRequest.prototype.send = function () {
    const url = this.__localensUrl || '';
    if (WANTED.test(url)) {
      let last = -1;
      let sent = false;
      let timer = null;

      const finish = () => {
        try {
          if (sent) return;
          const text = this.responseText;
          if (text && text.length !== last) {
            sent = true;
            post(url, text);
          }
        } catch { /* ignore */ }
      };

      this.addEventListener('loadend', finish, { once: true });

      timer = setInterval(() => {
        try {
          const text = this.responseText;
          if (!text || text.length === last) return;
          last = text.length;
          const body = text.replace(/^\)\]\}'\s*/, '');
          try {
            JSON.parse(body);
            finish();
            clearInterval(timer);
          } catch { /* still streaming */ }
          if (this.readyState === 4) {
            finish();
            clearInterval(timer);
          }
        } catch { /* ignore */ }
      }, 700);

      setTimeout(() => {
        if (timer) clearInterval(timer);
        finish();
      }, 20000);
    }
    return nativeSend.apply(this, arguments);
  };

  try {
    if (window.APP_INITIALIZATION_STATE) {
      post('app-state', JSON.stringify(window.APP_INITIALIZATION_STATE));
    }
  } catch { /* ignore */ }
})();
