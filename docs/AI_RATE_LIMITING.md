# AI rate limiting

Ajde gives each signed-in user one private allowance for deliberate AI actions. It starts at **32 points** and refills continuously at **one point every 105 minutes** (96 per week). Idle time can fill the bucket up to 32. There is no weekly reset. A user starting full can consume at most **128 points in any seven days**: 32 available immediately plus 96 earned during the week.

| User action | Points | Maximum provider calls | Input allowance across calls | Maximum output tokens |
| --- | ---: | ---: | --- | --- |
| Natural-language search | 1 | 3 | 46,000 bytes | 1,800 plus two location fallbacks of 1,500 each |
| Translate ride notes | 1 | 1 | 32,000 bytes | 2,000 |
| Read a screenshot and import one selected post | 3 upfront | 1 image call plus the text import below | One image up to 4 MiB, serialized request up to 6 MiB, plus the text import limits below | 6,000 plus the text import outputs |
| Interpret an offer | 2 | 1 | 80,000 bytes | 8,000 |
| Chat assistance | 3 | 1 | 180,000 bytes | 3,000 |
| Import a text post | 3 | 8 | 80,000 bytes | 4,000 plus two fallbacks of 1,500 and five checker rounds of 3,000 |
| Automatic ride-card explanations | 0 | 0 | Localized templates use authorized ride facts | 0 |

Reading a screenshot, importing the resulting text and refining a search four times costs 7 points. A successful read returns a per-user request ID. Selecting one post and creating its draft redeems that ID once, even if the allowance is empty. Additional drafts use the standalone text import rate. A full bucket covers this session with 25 points left. Someone with two points can search twice immediately. Both import tabs share one retry time. Ten immediate imports leave two points; either import becomes eligible again in 105 minutes if no more points are spent. From completely empty, one import takes 5 hours 15 minutes. When the balance after a debit would cover fewer than two more actions of the same weight, or falls below one quarter of capacity, the active form shows a low-allowance warning. When a successful action leaves too few points to repeat it, its result stays available and the form immediately disables that action until its next eligible time. Displayed estimates add 30 seconds before formatting to the minute in Skopje time, with a tomorrow label when needed. Controls unlock at the actual eligibility time. A denial retains the input and shows when this action can be tried again. At that time the button re-enables and the form announces that a retry is available. The user decides whether to retry. Users can continue using manual features.

## How enforcement works

The included screenshot draft belongs to a one-hour import session measured from screenshot admission (the start of processing), not from browser selection or completion. It is consumed at draft admission, including when parsing fails or times out. At or after one hour, an unused attempt expires: the server returns HTTP 410 with screenshot_expired, does no provider work, and neither debits nor refunds points. A draft admitted before expiry can finish under its usual operation deadline. This applies to existing screenshot operations too.
Responses confirm consumption with `X-AI-Draft-Redeemed`; the browser then removes the included
attempt and explains that another draft uses allowance. After a lost response or cancellation,
the browser retains the screenshot ID and offers a status check. The authenticated, read-only
`/api/parse/screenshot/draft-status` endpoint calls screenshot_draft_status with the user's authenticated client; the database checks only that user's screenshot metadata using its own clock. If the
attempt remains available within the hour, the user's retry can redeem it; otherwise a separate click is required
to start a new paid draft. Expiry preserves the selected text and offers manual entry or an explicitly requested standalone draft. A failed status check preserves the uncertain attempt. No points are
spent by status checks and no failed attempt is refunded.

After authentication, authorization and validation, each paid entry point calls `runAiOperation()` with a server-selected feature. It makes one authenticated `admit_ai_operation` RPC before starting provider work. Authentication, feature data queries and telemetry are separate from that one admission round trip.

Postgres derives the identity from the session and locks admissions for that user in one transaction. It checks the optional request UUID, computes the available points using database time, and either debits the action weight and records the operation or returns its retry time. A repeated admitted UUID returns HTTP 409 during operation retention, including while the original is running. A denial consumes no points and returns HTTP 429 with the rounded-up wait for that feature. A store error prevents paid work. No refill job, lease release or completion write is required for enforcement.

One debit covers all nested model rounds, including fallbacks. An admitted provider failure still consumes the action's points. AJDE-34's rolling allowance already limits daily use without a midnight reset. AJDE-42 does not add a second daily quota or a hard dollar quota: points limit actions, not billed dollars, and actual prices and telemetry coverage can change.

## Access and input limits (AJDE-42)

Search, explanations, pasted-post import, screenshot import and offer interpretation require a session, an approved student email domain and nonblank profile `full_name`, `photo_url` and `university`. These checks run before parsing the request body, loading feature data or admitting paid work. Profile read errors fail closed. Screenshot import returns 404 before auth when its flag is off. The read-only screenshot draft status remains owner-only and does not spend points; the redemption policy and database permissions are unchanged.

Chat assistance still requires access to the specific private ride room before loading the transcript, again before inference, and again before returning an answer. The retained ride-note translation action (no current UI caller) requires the approved account and profile plus access to that specific ride before and after inference.

| Entry point | Accepted input |
| --- | --- |
| Search | 2–300 characters after trimming the query |
| Pasted post | 10–5,000 characters after trimming the post |
| Screenshot | One nonempty PNG, JPEG or WebP file up to 4 MiB in multipart; checked after form parsing and before reading file bytes or starting provider work. The reader yields at most ten posts, up to 5,000 characters each. |
| Offer interpretation | 2–6,000 characters after trimming the description |
| Chat assistance | Question up to 1,000 characters after trimming; HTTP request body up to 8,192 bytes. The server accepts transcripts of at most 1,000 authorized messages and 100,000 characters of serialized transcript JSON; oversize transcripts are rejected, not silently trimmed. |
| Ride-note translation | Up to 2,000 characters of saved notes from the authorized ride |
| Ride explanations | Up to 24 ride IDs with validated search context; the route reloads matching upcoming rides and formats locally. |

Character limits above use JavaScript string length, not UTF-8 bytes. JSON field limits are not HTTP body-size limits. Separately, the shared provider transport enforces the call counts and cumulative serialized UTF-8 byte ceilings in the action table, including prompts, schemas, catalogs and tool history. It requires an admitted operation in production. Non-image requests also have a 256 KiB per-request guard, including standalone calls in development/evaluation; the screenshot provider payload is capped at 6 MiB.

### Provider call inventory

Model selection uses the first configured value in each row; timeouts and `max_output_tokens` are per call. All provider calls already have output caps, so neither the caps nor the prompts were changed.

| Call | Model environment and fallback | Timeout | Output tokens |
| --- | --- | ---: | ---: |
| Search parser | `OPENAI_SEARCH_MODEL` → `OPENAI_MODEL` → `gpt-5.4-mini` | 10 s | 1,800 |
| Ride-post parser | `OPENAI_MODEL` → `gpt-5.4-mini` | 20 s | 4,000 |
| Location fallback (search/import) | `OPENAI_LOCATION_MODEL` → `gpt-5-mini` (no `OPENAI_MODEL` fallback) | 10 s | 1,500 |
| Screenshot reader | `OPENAI_MODEL` → `gpt-5.4-mini` | 15 s | 6,000 |
| Ride-draft checker | `OPENAI_CHECK_MODEL` → `OPENAI_MODEL` → `gpt-5.4-mini` | 15 s | 3,000 |
| Offer interpretation | `OPENAI_MODEL` → `gpt-5.4-mini` | 20 s | 8,000 |
| Chat assistant | `OPENAI_CHAT_MODEL` → `OPENAI_MODEL` → `gpt-5.4-mini` | 30 s | 3,000 |
| Retained ride-note translator | `OPENAI_MODEL` → `gpt-5.4-mini` | 15 s | 2,000 |
| Standalone explanation helper (tests/evaluation, not `/api/explain`) | `OPENAI_EXPLAIN_MODEL` → `OPENAI_MODEL` → `gpt-5.4-mini` | 10 s | 4,000 |

The SDK uses zero automatic retries and provider logging is off. The direct location fallback likewise makes one HTTP attempt per call. All requests set `store: false`. Admitted operations share a 120-second deadline across all rounds; the chat route additionally declares a 60-second hosting duration. The existing model overrides are sufficient; no new model, timeout or retry settings were added. The fixed timeouts and zero retries preserve tested latency and avoid unplanned extra paid attempts. Revalidate latency, output quality and pricing before changing models or these limits.

## Weekly cost calibration

The original calibration target was roughly **$5 of heavy use over seven days**, not a hard dollar cap. The three-point imports prioritize usable import frequency; their conservative planning estimates exceed that target. Dollars are used to tune the weights offline. Admission reads no prices or accumulated spend. Points are units of action allowance, distinct from model tokens.

The planning estimate uses $0.75 per million uncached text input tokens and $4.50 per million output tokens for GPT-5.4 mini. Location fallbacks use GPT-5 mini at $0.25 and $2.00 respectively. For a conservative text estimate, allow one input token per serialized UTF-8 byte and assume each allowed round uses its full output cap. For example, a search uses at most 46,000 serialized bytes across its rounds. Pricing all that input at the more expensive rate gives $0.0345, plus $0.0081 for the main output and $0.006 for the fallbacks: about $0.049 per point, or about $6.27 for 128 search points.

At 80,000 input bytes, a text import models $0.060 input + $0.018 parser output + $0.006 fallback output + $0.0675 checker output = **$0.1515**. Forty-two three-point imports consume 126 points and model **$6.363**, with two points left for other actions. This is lower per import than the previous $0.288 estimate but permits more imports.

For the default GPT-5.4 mini image call with `detail: high`, the documented 2,500-patch budget and 1.2 multiplier give up to about 3,000 image tokens ($0.00225). Allowing 4,000 bytes for the fixed non-image request ($0.003) and 6,000 output tokens ($0.027) adds $0.03225. A screenshot plus draft therefore models **$0.18375**, or **$7.7175 for 42 bundles**, before spending the remaining two points. The sample image evaluation checks the non-image request size; base64 bytes are not image token counts. These estimates assume the current default models, standard rates, and request shapes. Sources: [model rates](https://developers.openai.com/api/docs/models/gpt-5.4-mini), [image sizing and billing](https://developers.openai.com/api/docs/guides/images-vision).

The proposed 40,000-byte ceiling was rejected after full-catalog regression tests used 61,407 bytes for a short Cyrillic post and 71,207 for a 5,000-character post, including both fallbacks and five checker rounds with synthetic continuation history. The chosen 80,000-byte ceiling preserves those cases with headroom. Five checker rounds remain available: reducing them would remove recovery/finalization room without demonstrated quality equivalence. See [implementation evidence and limitations](AJDE-34-REVIEW-TODO.md#import-limit-evidence-and-decisions).

These are launch estimates. Actual invoices depend on tokenization, model, tier, caching and prices. A model override or new paid feature warrants recalibration. Use recorded per-action costs, including all nested rounds, to check the mix of real traffic before tuning weights. See the [versioned pricing table](../ride-share-app/lib/ai/pricing.ts).

## Local UI testing

From `ride-share-app/`, run `node scripts/configure-local-ai.mjs --fast` against the loopback database (set `PSQL_BIN` if needed). It sets capacity 32, refill 30 seconds per point, import/chat weights 3, search/translation 1, and interpretation 2. Existing balances are settled at the previous refill rate and retained; the script does not refill everyone's allowance. From full, the first eight immediate imports succeed quietly, the ninth warns, and the tenth leaves two points and shows a retry time 30 seconds later. From empty, an import takes 90 seconds. Each screenshot still includes one review draft. Use `--standard` to restore the 6,300-second refill with the same weights. These local-only overrides are separate from deployment migrations.

## Maintenance

Change deployed policy values and weights through reviewed Supabase migrations. The active values live in `ai_admission_policies` and `ai_admission_features`. Deploy the 80,000-byte transport ceiling before or alongside the three-point import migration. This migration changes only the two import weights, preserving balances, capacity, refill, and screenshot redemption. Existing users received a full bucket when the original weighted policy was first applied; lowering the weights does not reset it.

Daily cleanup uses the server-only `CRON_SECRET` and retains 35 days of operation history. Use a migrated local Supabase project and matching local credentials for development. Run `npm run test:db`, `npm run test:db:ai-concurrency` and the mocked application suite. Apply production migrations after merge, coordinate the application deployment with the admission RPC change, and enable the kill switch during the transition.

## Spend and error monitoring runbook

1. **Set up spend notifications.** The OpenAI project owner should verify which project the deployment's key belongs to, then set a monthly budget and notification thresholds in that project's **Limits** settings. Choose thresholds from the approved budget and verify the intended owners receive the notifications. These are soft alerts; crossing them does not stop provider requests. No app alert delivery service is configured.
2. **Review trends regularly and after an alert.** Verify the target Supabase project before running `npm run report:ai -- --days 7` from `ride-share-app/`. Compare the equal periods in `.reports/ai-usage.md` and check provider-dashboard spend against measured costs. Review reliability rates, timeout and cancellation counts, feature volumes, denials, missing usage and unknown pricing. Provider error rate uses recorded `provider_error` attempts over all recorded attempts; operation failure rate uses recorded `failed` events over admitted terminal events with an operation ID. The latter denominator includes completed, failed, timed-out and cancelled operations. Lower coverage is not lower spend or fewer errors: check the recorded counts, verified collection start and accounting failure logs before interpreting trends. Set `AI_TELEMETRY_ENABLED_AT` only to a verified collection start. Preserve the report's review log with findings, decisions and the next review date.
3. **Respond to an incident.** If spend or errors warrant stopping paid work, set server-side `AI_KILL_SWITCH=true` in the affected environment and roll out the configuration using the normal deployment process. This blocks new paid admissions and provider calls after it takes effect; it does not undo calls already sent or debits already taken. Users can continue with manual features. Check provider usage, recent model/config changes and accounting gaps; remove the switch only after mitigation is verified, then review the next reporting period.

Telemetry and reports contain no raw prompts, posts, chat, images, generated text or credentials. Operation and user IDs needed for accounting remain in restricted database metadata; the report emits aggregates, not IDs. Accounting failure logs include only feature/outcome metadata, not IDs or raw errors. Keep reviews and incident notes content-free. Unknown costs stay unknown and estimates are not invoices.
