const autoOpen = document.getElementById('autoOpen');
const searchHint = document.getElementById('searchHint');

chrome.storage.local.get({ autoOpen: true, searchHint: true }, (settings) => {
  autoOpen.checked = settings.autoOpen !== false;
  searchHint.checked = settings.searchHint !== false;
});

autoOpen.addEventListener('change', () => {
  chrome.storage.local.set({ autoOpen: autoOpen.checked });
});

searchHint.addEventListener('change', () => {
  chrome.storage.local.set({ searchHint: searchHint.checked });
});
