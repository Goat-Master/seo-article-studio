// DeFi Article Studio → Google Sheet publication log (v4).
//
// Paste this into Apps Script, save, then deploy it as a Web app
// (Execute as: Me, Who has access: Anyone). Put the .../exec URL in the app's .env
// as SHEET_WEBHOOK_URL.
// After editing this script later: Deploy → Manage deployments → edit (pencil) →
// Version: "New version" → Deploy. The URL stays the same. Saving alone does NOT
// update a live deployment.
//
// The app tells the script which spreadsheet and tab to write to (SHEET_SPREADSHEET_ID
// and SHEET_TAB in .env), so switching sheets or tabs later needs no redeploy. A tab
// that doesn't exist yet is created on the first publish. The account that deployed
// this script must have edit access to that sheet.

const VERSION = 4; // v4: "Links to" column (added to the header automatically) + action:'update' to rewrite rows already logged
const TOKEN = '44e80935f5cc50fea089a83403851c86'; // must match SHEET_WEBHOOK_TOKEN in .env
// Fallbacks, used only if the app doesn't send a sheet:
const SPREADSHEET_ID = '178RwNTKWoPbMSOpgefnA2idRY8awUeP9B-jobqA5WMk';
const SHEET_NAME = 'Bot progress';

// Header names (any case) each value can go under. The script uses the LAST row that
// looks like a header row (3+ recognised names), so a sheet split into batches gets
// rows added to its latest batch. Columns it doesn't recognise are left blank.
const FIELDS = {
  sno: ['s.no', 's. no', 's no', 'no', 'no.', '#', 'number'],
  publishedAt: ['published at', 'published', 'date', 'date published', 'timestamp', 'time'],
  title: ['title', 'article', 'article title', 'headline'],
  platform: ['platform', 'platform / website', 'platform/website', 'website', 'site', 'published to', 'channel'],
  platformUrl: ['url', 'platform url', 'website url', 'site url'],
  link: ['link', 'live link', 'live url', 'published link', 'article link', 'post link'],
  category: ['category'],
  description: ['placement description', 'description', 'notes'],
  cost: ['free / paid', 'free/paid', 'cost', 'pricing'],
  contact: ['contact method', 'contact'],
  destination: ['rec. destination url', 'rec destination url', 'destination url', 'destination', 'target url'],
  type: ['type', 'article type', 'content type'],
  keyword: ['keyword', 'primary keyword', 'keywords', 'seo keyword', 'target keyword'],
  words: ['words', 'word count', 'length'],
  author: ['written by', 'author', 'by', 'writer'],
  trigger: ['trigger', 'source', 'mode'],
  linksTo: ['links to', 'links to (backlinks)', 'backlinks', 'links', 'backlinks to'],
};
// Used for an empty tab (written as its header row) or a tab with no recognisable header.
const DEFAULT_HEADERS = ['Published at', 'Title', 'Platform', 'Live Link', 'Type', 'Keyword', 'Words', 'Written by', 'Trigger', 'Rec. Destination URL', 'Links to'];

// Opening the /exec URL in a browser shows this, so you can check the deployment is live.
function doGet() {
  return json({ ok: true, version: VERSION, note: 'Deployed correctly. The app sends logs here with POST.' });
}

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    // Unauthenticated ping: proves this version is deployed, reveals nothing else.
    if (data.action === 'ping' && !data.token) return json({ ok: true, version: VERSION });
    if (data.token !== TOKEN) return json({ ok: false, error: 'bad token' });

    const isPing = data.action === 'ping';
    const target = openSheet(data, !isPing);

    // Authenticated ping: report where a row would go, without writing anything.
    if (isPing) {
      const base = { ok: true, version: VERSION, spreadsheet: target.ss.getName() };
      if (!target.sheet) {
        return json({ ...base, tab: target.missing, exists: false, note: 'tab will be created on the first publish' });
      }
      const plan = planRow(target.sheet.getDataRange().getValues(), data);
      return json({ ...base, tab: target.sheet.getName(), exists: true, headerRow: plan.headerRow, nextSNo: plan.nextSNo, columns: plan.columns });
    }

    const sheet = target.sheet;

    // Update rows already logged (matched by title + platform): rewrites the "Links to"
    // and description cells, and the live link when one is sent. Nothing is appended.
    if (data.action === 'update') {
      const values = sheet.getDataRange().getValues();
      let headerIdx = -1;
      values.forEach((r, i) => { if (r.filter((c) => keyFor(c)).length >= 3) headerIdx = i; });
      if (headerIdx < 0) return json({ ok: false, error: 'no header row found' });
      const keys = ensureLinksColumn(sheet, values, headerIdx, values[headerIdx].map(keyFor));
      const col = (k) => keys.indexOf(k);
      const norm = (s) => String(s || '').trim().toLowerCase();
      let updated = 0;
      for (let i = headerIdx + 1; i < values.length; i++) {
        const row = values[i];
        if (col('title') < 0 || norm(row[col('title')]) !== norm(data.title)) continue;
        if (col('platform') >= 0 && data.platform && norm(row[col('platform')]) !== norm(data.platform)) continue;
        if (col('linksTo') >= 0 && data.linksTo != null) sheet.getRange(i + 1, col('linksTo') + 1).setValue(data.linksTo);
        if (col('description') >= 0 && data.description != null) sheet.getRange(i + 1, col('description') + 1).setValue(data.description);
        if (col('link') >= 0 && data.link) sheet.getRange(i + 1, col('link') + 1).setValue(data.link);
        if (col('destination') >= 0 && data.destination) sheet.getRange(i + 1, col('destination') + 1).setValue(data.destination);
        updated++;
      }
      return json({ ok: true, updated, hasLinksColumn: col('linksTo') >= 0 });
    }

    const plan = planRow(sheet.getDataRange().getValues(), data, sheet);

    if (plan.writeHeaders) {
      sheet.getRange(1, 1, 1, DEFAULT_HEADERS.length).setValues([DEFAULT_HEADERS]).setFontWeight('bold');
      sheet.setFrozenRows(1);
    }
    sheet.appendRow(plan.row);
    return json({ ok: true });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  }
}

// Finds the tab by name (any case). If it's missing, creates it when `create` is true;
// otherwise returns { sheet: null, missing: name }.
function openSheet(data, create) {
  const ss = SpreadsheetApp.openById(data.spreadsheetId || SPREADSHEET_ID);
  const name = String(data.sheetName || SHEET_NAME).trim();
  const found = ss.getSheets().find((s) => s.getName().trim().toLowerCase() === name.toLowerCase());
  if (found) return { ss, sheet: found };
  if (!create) return { ss, sheet: null, missing: name };
  return { ss, sheet: ss.insertSheet(name) };
}

function keyFor(cell) {
  const name = String(cell).trim().toLowerCase().replace(/\s+/g, ' ');
  if (!name) return null;
  return Object.keys(FIELDS).find((k) => FIELDS[k].includes(name)) || null;
}

// Pass the sheet to let it add a missing "Links to" header; without it nothing is written.
function planRow(values, data, sheet) {
  const isEmpty = !values.some((r) => r.some((c) => String(c).trim() !== ''));
  let headerIdx = -1;
  values.forEach((r, i) => {
    if (r.filter((c) => keyFor(c)).length >= 3) headerIdx = i;
  });

  const writeHeaders = headerIdx < 0 && isEmpty;
  const headers = headerIdx >= 0 ? values[headerIdx] : DEFAULT_HEADERS;
  const keys = sheet && headerIdx >= 0 ? ensureLinksColumn(sheet, values, headerIdx, headers.map(keyFor)) : headers.map(keyFor);

  // Continue the S.No count of the current batch.
  let nextSNo = '';
  const sIdx = keys.indexOf('sno');
  if (sIdx >= 0) {
    let max = 0;
    for (let i = headerIdx + 1; i < values.length; i++) {
      const n = Number(values[i][sIdx]);
      if (Number.isFinite(n) && n > max) max = n;
    }
    nextSNo = max + 1;
  }

  const row = keys.map((k) => (!k ? '' : k === 'sno' ? nextSNo : valueFor(k, data)));
  return {
    row,
    writeHeaders,
    headerRow: headerIdx >= 0 ? headerIdx + 1 : writeHeaders ? 1 : null,
    nextSNo,
    columns: headers.map((h, i) => (keys[i] ? String(h).trim() : null)).filter(Boolean),
  };
}

// Adds a "Links to" header right after the last header cell when the tab lacks one, so
// link lists land in the sheet without anyone editing the header by hand.
function ensureLinksColumn(sheet, values, headerIdx, keys) {
  if (keys.indexOf('linksTo') >= 0) return keys;
  const h = values[headerIdx];
  let c = h.length;
  while (c > 0 && String(h[c - 1]).trim() === '') c--;
  sheet.getRange(headerIdx + 1, c + 1).setValue('Links to').setFontWeight('bold');
  const next = keys.slice();
  while (next.length < c) next.push(null);
  next[c] = 'linksTo';
  return next;
}

function valueFor(key, d) {
  if (key === 'publishedAt') return d.publishedAt ? new Date(d.publishedAt) : new Date();
  return d[key] ?? '';
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
