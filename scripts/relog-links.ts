// Re-send the "Links to" details of every published article to the Google Sheet, updating
// the rows already there (matched by title + platform). Run after the link list changes,
// or once after upgrading the sheet script to v4:  npm run relog-links
import "dotenv/config";
import { store } from "../src/store.js";
import { updatePublicationLinks } from "../src/tracker.js";

let rows = 0;
for (const a of store.list()) {
  for (const rec of a.published) {
    const r = await updatePublicationLinks(a, rec);
    const label = `${a.title.slice(0, 50)} → ${rec.targetName}`;
    if (!r.ok) console.log(`✗ ${label}: ${r.error}`);
    else {
      rows += r.updated ?? 0;
      console.log(`${r.updated ? "✓" : "·"} ${label}: ${r.updated ?? 0} row(s) updated`);
    }
  }
}
console.log(`done, ${rows} sheet row(s) updated`);
