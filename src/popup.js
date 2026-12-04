const input = document.getElementById('autoOpen');

chrome.storage.local.get({ autoOpen: true }, (settings) => {
  input.checked = settings.autoOpen !== false;
});

input.addEventListener('change', () => {
  chrome.storage.local.set({ autoOpen: input.checked });
});
