import { spawnSync } from "node:child_process";

const mode = process.argv[2];
if (process.argv.length !== 3 || !["--fast", "--standard"].includes(mode)) {
  throw new Error("Use configure-local-ai.mjs --fast or --standard");
}
const url = process.env.TEST_DATABASE_URL || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname)) {
  throw new Error("AI testing profiles require a local database");
}
const refill = mode === "--fast" ? 30 : 6300;
const sql = `begin;
  lock table public.ai_admission_policies, public.ai_admission_features, public.ai_admission_buckets in exclusive mode;
  -- Settle earned points at the previous rate before changing the testing clock.
  update public.ai_admission_buckets b set
    permits = least(p.burst_capacity, b.permits + greatest(0, extract(epoch from transaction_timestamp() - b.refilled_at)) / p.burst_refill_seconds),
    refilled_at = transaction_timestamp()
    from public.ai_admission_policies p where b.policy_group = p.policy_group and p.policy_group = 'explicit';
  update public.ai_admission_policies set burst_capacity = 32, burst_refill_seconds = ${refill} where policy_group = 'explicit';
  update public.ai_admission_features set weight = case feature
    when 'search' then 1 when 'translate_notes' then 1 when 'interpret' then 2
    when 'parse' then 3 when 'screenshot' then 3 when 'chat_assist' then 3 end
    where policy_group = 'explicit';
  commit;`;
const result = spawnSync(process.env.PSQL_BIN || "psql", [url, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-c", sql], {
  encoding: "utf8",
  windowsHide: true,
  timeout: 30000,
});
if (result.error || result.status !== 0) {
  console.error("Could not configure the local AI profile. Check PSQL_BIN, local credentials, and migrations.");
  process.exitCode = 1;
} else console.log(`Local AI profile: 32 points, ${refill} seconds/point, imports 3, search 1, chat 3. Existing balances retained.`);
