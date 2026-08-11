import { runtimeEnv } from "../../../lib/runtime";

export const dynamic = "force-dynamic";

/**
 * API-032: public, unauthenticated health check. Returns only non-sensitive
 * version and binding booleans — never account/database/bucket IDs, model
 * keys, or stack traces (backend-specs 12 §5, INV-010).
 */
export async function GET() {
  const env = runtimeEnv();
  const checks = {
    d1: false,
    r2Binding: Boolean(env.FILES),
    liveModel: Boolean(env.DEEPSEEK_API_KEY),
  };
  try {
    await env.DB.prepare("SELECT 1").first();
    checks.d1 = true;
  } catch {
    checks.d1 = false;
  }
  const ok = checks.d1 && checks.r2Binding;
  return Response.json(
    { status: ok ? "ok" : "degraded", version: env.APP_ORIGIN ? "configured" : "unconfigured", checks },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
