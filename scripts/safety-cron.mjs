const secret = process.env.NIRAPOTTA_CRON_SECRET || process.env.CRON_SECRET;
const target = process.env.NIRAPOTTA_CRON_URL || "http://app:3000/api/cron/safety-sweep";
const intervalMs = Number(process.env.NIRAPOTTA_CRON_INTERVAL_MS || 60_000);

if (!secret) {
  console.error("NIRAPOTTA_CRON_SECRET (or CRON_SECRET) is required.");
  process.exit(1);
}

async function runSweep() {
  try {
    const response = await fetch(target, {
      method: "GET",
      headers: { Authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(20_000),
    });
    const body = await response.text();
    if (!response.ok) {
      console.error(`[safety-cron] HTTP ${response.status}: ${body.slice(0, 500)}`);
      return;
    }
    console.log(`[safety-cron] ${body}`);
  } catch (error) {
    console.error("[safety-cron] request failed:", error instanceof Error ? error.message : error);
  }
}

console.log(`[safety-cron] polling ${target} every ${intervalMs}ms`);
await runSweep();
setInterval(runSweep, intervalMs);
