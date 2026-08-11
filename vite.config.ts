import vinext from "vinext";
import { defineConfig } from "vite";
import hostingConfig from "./.openai/hosting.json" with { type: "json" };
import { sites } from "./build/sites-vite-plugin.js";

const SITE_CREATOR_PLACEHOLDER_DATABASE_ID =
  "00000000-0000-4000-8000-000000000000";

const { d1, r2 } = hostingConfig;

// macOS Seatbelt blocks FSEvents, so Codex previews need polling for HMR.
const isCodexSeatbeltSandbox = process.env.CODEX_SANDBOX === "seatbelt";
const releaseVars: Record<string, string> = {};
if (process.env.HUMANIFY_APP_ORIGIN) releaseVars.APP_ORIGIN = process.env.HUMANIFY_APP_ORIGIN;

const localBindingConfig = {
  main: "./worker/index.ts",
  vars: releaseVars,
  // `nodejs_compat` is declared once, in wrangler.jsonc, which the Cloudflare Vite
  // plugin also reads. Declaring it here too made Miniflare fail with
  // "Compatibility flag specified multiple times" whenever wrangler.jsonc existed.
  // Production binding values come from env at build/deploy time; locally these
  // are unset so the placeholders drive the Miniflare emulation unchanged.
  d1_databases: d1
    ? [
        {
          binding: d1,
          database_name: process.env.HUMANIFY_D1_NAME || "site-creator-d1",
          database_id: process.env.HUMANIFY_D1_ID || SITE_CREATOR_PLACEHOLDER_DATABASE_ID,
        },
      ]
    : [],
  r2_buckets: r2
    ? [
        {
          binding: r2,
          bucket_name: process.env.HUMANIFY_R2_BUCKET || "site-creator-r2",
        },
      ]
    : [],
};

export default defineConfig(async () => {
  // Keep Wrangler and Miniflare state project-local. These are non-secret tool
  // settings; application environment belongs in ignored `.env*` files.
  process.env.WRANGLER_WRITE_LOGS ??= "false";
  process.env.WRANGLER_LOG_PATH ??= ".wrangler/logs";
  process.env.MINIFLARE_REGISTRY_PATH ??= ".wrangler/registry";

  // Wrangler snapshots its log path while the Cloudflare plugin is imported.
  const { cloudflare } = await import("@cloudflare/vite-plugin");

  return {
    server: isCodexSeatbeltSandbox
      ? { watch: { useFsEvents: false, usePolling: true } }
      : undefined,
    plugins: [
      vinext(),
      sites(),
      cloudflare({
        viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
        config: localBindingConfig,
      }),
    ],
  };
});
