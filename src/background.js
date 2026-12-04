// Localens service worker: hands a generated report to its own tab and serves the
// optional remote field-config so parsing can be corrected without a new build.

importScripts('remote-config.js');

const REMOTE_CONFIG_VERSION = '0.10.0';

function loadRemoteConfig() {
  const config = typeof self !== 'undefined' ? self.LocalensRemoteConfig : null;
  if (!config || typeof config.loadConfig !== 'function') {
    return Promise.resolve({ fields: {}, reason: 'unavailable' });
  }
  return config.loadConfig({ version: REMOTE_CONFIG_VERSION })
    .then((result) => ({ fields: (result && result.fields) || {}, reason: result && result.reason ? result.reason : null }))
    .catch((error) => ({ fields: {}, reason: (error && error.reason) || 'error' }));
}

loadRemoteConfig().catch(() => {});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message && message.type === 'localens-get-config') {
    loadRemoteConfig().then(sendResponse);
    return true;
  }
  if (!message || message.type !== 'localens-open-report' || typeof message.html !== 'string') return;

  const id = `report-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const title = typeof message.title === 'string' ? message.title.slice(0, 200) : 'Localens audit';

  chrome.storage.session
    .get(null)
    .then((all) => chrome.storage.session.remove(Object.keys(all).filter((key) => {
      const match = /^report-(\d+)-/.exec(key);
      return match && Date.now() - Number(match[1]) > 10 * 60 * 1000;
    })))
    .catch(() => {})
    .then(() => chrome.storage.session.set({
      [id]: { html: message.html, title, print: message.print === true },
    }))
    .then(() => chrome.tabs.create({
      url: chrome.runtime.getURL(`src/report.html?id=${encodeURIComponent(id)}`),
    }))
    .catch((error) => console.warn('Localens: could not open the report', error));
});
