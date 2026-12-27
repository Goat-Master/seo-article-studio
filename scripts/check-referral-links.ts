// Guards the SEO brief's rule 4: tracking tags must never break referral attribution.
// Run with `npm test`.
import assert from "node:assert/strict";
import { tagBrandLinks } from "../src/publishers/index.js";

const out = tagBrandLinks(
  "[a](https://swap.io/?r=ABC123) [b](https://swap.io/s/SOL-USDC?ref=alphagrowth) [c](https://jup.ag/?r=x)",
  "substack",
  "test"
);
assert.match(out, /swap\.io\/\?r=ABC123&utm_source=substack/, "?r= referral code kept");
assert.match(out, /\?ref=alphagrowth&utm_source=substack/, "?ref= referral code kept");
assert.match(out, /\(https:\/\/jup\.ag\/\?r=x\)/, "links to other sites untouched");
console.log("✓ referral parameters survive link tagging");
