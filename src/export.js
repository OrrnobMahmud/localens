(() => {
  'use strict';

  const clean = (v) => String(v == null ? '' : v).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  const text = (el) => clean(el ? (el.textContent != null ? el.textContent : el.innerText) : '');
  const slug = (s) => clean(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'audit';
  const today = () => new Date().toISOString().slice(0, 10);

  function firstText(el) {
    if (!el) return '';
    for (const node of el.childNodes) {
      if (node.nodeType === 3 && node.textContent.trim()) return clean(node.textContent);
    }
    return text(el);
  }

  function reportName(doc) {
    return firstText(doc.querySelector('.hero h1'))
      || clean((doc.title || '').replace(/^Localens audit:\s*/i, '').replace(/^Local Lens audit:\s*/i, '').replace(/^GBP audit:\s*/i, ''))
      || 'audit';
  }

  function baseName(doc, title) {
    const given = clean(title || '').replace(/\.(html?|pdf|csv)$/i, '');
    if (given && /^[a-z0-9._-]+$/i.test(given)) return given;
    return `localens-${slug(reportName(doc))}-${today()}`;
  }

  function download(filename, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.rel = 'noopener';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }

  function csvCell(v) {
    const s = String(v == null ? '' : v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function sectionTitle(sec) {
    const head = sec.querySelector('.card-head .label');
    if (head) return text(head);
    const th = sec.querySelector('table tr th');
    if (th) return text(th);
    const heading = sec.querySelector('h1, h2, h3');
    return heading ? text(heading) : 'Report';
  }

  function addTable(rows, sec, table) {
    const title = sectionTitle(sec);
    const cls = ` ${table.className} `;
    const headRow = [...table.querySelectorAll('tr')].find((tr) => tr.querySelector('th'));
    const heads = headRow ? [...headRow.children].map(text) : [];

    for (const tr of table.querySelectorAll('tr')) {
      if (tr === headRow) continue;
      const cells = [...tr.children];
      if (!cells.length) continue;

      if (cls.includes(' kv ')) {
        rows.push([title, 'field', text(cells[0]), cells.slice(1).map(text).join(' | ')]);
      } else if (cls.includes(' versus ')) {
        const values = cells.slice(1).map((cell, i) => `${heads[i + 1] || 'Value'}=${text(cell)}`);
        rows.push([title, 'metric', text(cells[0]), values.join(' | ')]);
      } else if (cls.includes(' stars ')) {
        rows.push([title, 'rating', text(cells[0]), cells.slice(1).map(text).join(' | ')]);
      } else {
        rows.push([title, 'table', text(cells[0]), cells.slice(1).map(text).join(' | ')]);
      }
    }
  }

  function csvFromDocument(doc) {
    const rows = [['Section', 'Type', 'Field', 'Value']];
    const hero = doc.querySelector('.hero');

    if (hero) {
      const name = firstText(hero.querySelector('h1'));
      const score = text(hero.querySelector('.ring-text b'));
      const date = text(hero.querySelector('.date'));
      const address = text(hero.querySelector('p'));
      if (name) rows.push(['Summary', 'field', 'Business', name]);
      if (score) rows.push(['Summary', 'field', 'Score', score]);
      if (date) rows.push(['Summary', 'field', 'Date', date]);
      if (address) rows.push(['Summary', 'field', 'Address', address]);
    }

    doc.querySelectorAll('section.card').forEach((sec) => {
      sec.querySelectorAll('.finding').forEach((finding) => {
        const severity = text(finding.querySelector('.sev'));
        const area = text(finding.querySelector('.area'));
        const title = text(finding.querySelector('.what h3'));
        const detail = [...finding.querySelectorAll('.what p, .what li, .what .chip')]
          .map(text).filter(Boolean).join(' | ');
        rows.push([sectionTitle(sec), 'finding', title, [severity, area, detail].filter(Boolean).join(' | ')]);
      });

      sec.querySelectorAll('ul.checks li').forEach((li) => {
        rows.push([sectionTitle(sec), 'checklist', text(li), li.className]);
      });

      sec.querySelectorAll('.svc-group').forEach((group) => {
        const groupName = text(group.querySelector('h4'));
        group.querySelectorAll('.svc-list li').forEach((li) => {
          const name = text(li.querySelector('b'));
          const description = text(li.querySelector('p'));
          rows.push([sectionTitle(sec), 'service', [groupName, name].filter(Boolean).join(' - '), description]);
        });
      });

      sec.querySelectorAll('table').forEach((table) => addTable(rows, sec, table));
    });

    const empty = doc.querySelector('.findings-card .none');
    if (empty) rows.push(['What to improve', 'finding', text(empty), 'none']);

    return rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }

  async function inlineImages(doc, timeout = 6000) {
    const images = [...doc.querySelectorAll('img[src^="http"]')];
    await Promise.all(images.map(async (img) => {
      const src = img.getAttribute('src');
      if (!src) return;
      const control = new AbortController();
      const timer = setTimeout(() => control.abort(), timeout);
      try {
        const res = await fetch(src, { signal: control.signal, mode: 'cors', credentials: 'omit', cache: 'force-cache' });
        if (!res.ok) return;
        const blob = await res.blob();
        if (!/^image\//.test(blob.type)) return;
        const data = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
        if (typeof data === 'string') img.setAttribute('src', data);
      } catch {
        // Keep the original URL when the image cannot be fetched.
      } finally {
        clearTimeout(timer);
      }
    }));
  }

  async function buildHtml(doc) {
    const clone = doc.documentElement.cloneNode(true);
    clone.querySelectorAll('#ll-exportbar, #ll-export-style, script').forEach((node) => node.remove());
    clone.querySelectorAll('*').forEach((el) => {
      for (const attr of [...el.attributes]) {
        if (/^on/i.test(attr.name)) el.removeAttribute(attr.name);
      }
    });
    await inlineImages(clone);
    return `<!doctype html>\n${clone.outerHTML}`;
  }

  function printPage(title) {
    const previous = document.title;
    document.title = baseName(document, title);
    const restore = () => {
      document.title = previous;
      window.removeEventListener('afterprint', restore);
    };
    window.addEventListener('afterprint', restore);
    window.print();
    setTimeout(restore, 60000);
  }

  function installToolbar({ title } = {}) {
    if (document.getElementById('ll-exportbar')) return document.getElementById('ll-exportbar');

    const style = document.createElement('style');
    style.id = 'll-export-style';
    style.textContent = `
      #ll-exportbar { display: flex; align-items: center; gap: 6px; margin-left: auto;
        padding: 5px 6px 5px 10px; border-radius: 10px; background: #0B0F14; color: #fff;
        box-shadow: 0 4px 14px rgba(11, 15, 20, .18);
        font: 12px/1.2 "Geist", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
      #ll-exportbar .lbl { font-size: 10px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: rgba(255, 255, 255, .68); margin: 0 2px; }
      #ll-exportbar button { border: 0; border-radius: 6px; padding: 6px 9px; background: #C8F169;
        color: #0B0F14; font: inherit; font-weight: 700; cursor: pointer; min-width: 46px; }
      #ll-exportbar button:hover { background: #B6E24A; }
      #ll-exportbar button:disabled { opacity: .65; cursor: default; }
      @media print { #ll-exportbar, #ll-export-style { display: none !important; } }
    `;
    document.head.append(style);

    const bar = document.createElement('div');
    bar.id = 'll-exportbar';
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Export report');
    bar.innerHTML = '<span class="lbl">Export</span>';

    const add = (label, tip, run) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.title = tip;
      button.addEventListener('click', async () => {
        const previous = button.textContent;
        button.disabled = true;
        button.textContent = '…';
        try {
          await run();
          button.textContent = 'Saved';
        } catch {
          button.textContent = 'Failed';
        }
        setTimeout(() => { button.textContent = previous; button.disabled = false; }, 1400);
      });
      bar.append(button);
    };

    add('PDF', 'Print this report or save it as a PDF', () => printPage(title));
    add('HTML', 'Download the full report as one self-contained HTML file', async () => {
      const html = await buildHtml(document);
      download(`${baseName(document, title)}.html`, new Blob([html], { type: 'text/html;charset=utf-8' }));
    });
    add('CSV', 'Download the report tables and issues as CSV', () => {
      download(`${baseName(document, title)}.csv`, new Blob([csvFromDocument(document)], { type: 'text/csv;charset=utf-8' }));
    });

    const brandBar = document.querySelector('.brand-bar');
    if (brandBar) {
      brandBar.append(bar);
    } else {
      const main = document.querySelector('main');
      if (main) main.prepend(bar);
      else document.body.prepend(bar);
    }
    return bar;
  }

  window.GBPExport = {
    download, buildHtml, csvFromDocument, installToolbar, printPage, baseName, reportName, slug,
  };
})();
