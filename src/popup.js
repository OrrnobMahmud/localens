const enabled = document.getElementById('enabled');
const autoOpen = document.getElementById('autoOpen');
const searchHint = document.getElementById('searchHint');
const showPanel = document.getElementById('showPanel');

chrome.storage.local.get({ enabled: true, autoOpen: true, searchHint: true }, (settings) => {
  enabled.checked = settings.enabled !== false;
  autoOpen.checked = settings.autoOpen !== false;
  searchHint.checked = settings.searchHint !== false;
});

enabled.addEventListener('change', () => {
  chrome.storage.local.set({ enabled: enabled.checked });
});

autoOpen.addEventListener('change', () => {
  chrome.storage.local.set({ autoOpen: autoOpen.checked });
});

searchHint.addEventListener('change', () => {
  chrome.storage.local.set({ searchHint: searchHint.checked });
});

showPanel.addEventListener('click', () => {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs && tabs[0];
    if (tab && tab.id != null) {
      chrome.tabs.sendMessage(tab.id, { type: 'localens-show-panel' }).catch(() => {});
    }
  });
});
