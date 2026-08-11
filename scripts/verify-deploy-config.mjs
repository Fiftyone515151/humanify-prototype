import { readFile } from "node:fs/promises";

const placeholderId = "00000000-0000-4000-8000-000000000000";
const required = {
  HUMANIFY_D1_NAME: process.env.HUMANIFY_D1_NAME,
  HUMANIFY_D1_ID: process.env.HUMANIFY_D1_ID,
  HUMANIFY_R2_BUCKET: process.env.HUMANIFY_R2_BUCKET,
  HUMANIFY_APP_ORIGIN: process.env.HUMANIFY_APP_ORIGIN,
};

const missing = Object.entries(required).filter(([, value]) => !value?.trim()).map(([name]) => name);
if (missing.length) fail(`Missing release configuration: ${missing.join(", ")}`);
if (required.HUMANIFY_D1_ID === placeholderId || !/^[0-9a-f-]{36}$/i.test(required.HUMANIFY_D1_ID)) {
  fail("HUMANIFY_D1_ID must be a real D1 UUID, not the local placeholder.");
}
if (required.HUMANIFY_D1_NAME === "site-creator-d1" || required.HUMANIFY_R2_BUCKET === "site-creator-r2") {
  fail("Release resources must not use the local site-creator placeholders.");
}
let origin;
try {
  origin = new URL(required.HUMANIFY_APP_ORIGIN);
} catch {
  fail("HUMANIFY_APP_ORIGIN must be a valid URL.");
}
if (origin.protocol !== "https:" || origin.origin !== required.HUMANIFY_APP_ORIGIN) {
  fail("HUMANIFY_APP_ORIGIN must be an exact HTTPS origin with no path or trailing slash.");
}

if (process.argv.includes("--built")) {
  const built = JSON.parse(await readFile(new URL("../dist/server/wrangler.json", import.meta.url), "utf8"));
  const d1 = built.d1_databases?.find((item) => item.binding === "DB");
  const r2 = built.r2_buckets?.find((item) => item.binding === "FILES");
  if (d1?.database_id !== required.HUMANIFY_D1_ID || d1?.database_name !== required.HUMANIFY_D1_NAME) {
    fail("Built Worker does not contain the requested D1 binding.");
  }
  if (r2?.bucket_name !== required.HUMANIFY_R2_BUCKET) fail("Built Worker does not contain the requested R2 binding.");
  if (built.vars?.APP_ORIGIN !== required.HUMANIFY_APP_ORIGIN) fail("Built Worker does not contain APP_ORIGIN.");
}

console.log(process.argv.includes("--built") ? "Built deployment bindings verified." : "Release configuration verified.");

function fail(message) {
  console.error(message);
  process.exit(1);
}
