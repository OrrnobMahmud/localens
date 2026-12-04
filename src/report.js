// Report tab: renders the generated Localens audit and adds the export bar.

(async () => {
  const id = new URLSearchParams(location.search).get('id');
  const stored = id ? await chrome.storage.session.get(id) : {};
  const report = stored && stored[id];

  if (!report) {
    document.body.textContent = 'This report is no longer available. Open it again from the Localens panel on Google Maps.';
    return;
  }

  await chrome.storage.session.remove(id);

  document.open();
  document.write(report.html);
  document.close();
  document.title = report.title || 'Localens audit';

  for (const img of [...document.images]) {
    if (img.complete && !img.naturalWidth) img.remove();
    else img.addEventListener('error', () => img.remove(), { once: true });
  }

  if (window.GBPExport) window.GBPExport.installToolbar({ title: report.title });

  if (!report.print) return;

  const images = [...document.images].filter((img) => !img.complete);
  await Promise.race([
    Promise.all(images.map((img) => new Promise((done) => { img.onload = img.onerror = done; }))),
    new Promise((done) => setTimeout(done, 2500)),
  ]);
  if (window.GBPExport) window.GBPExport.printPage(report.title);
  else window.print();
})();
