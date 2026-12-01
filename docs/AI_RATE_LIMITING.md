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

One debit covers all nested model rounds, including fallbacks. An admitted provider failure still consumes the action's points. Each operation has a 120-second deadline. SDK retries are disabled. The shared transport enforces the round count and counts serialized UTF-8 request bytes across all text calls, including prompts, schemas, catalogs and tool history. Screenshots use their own image upload and payload limits. `AI_KILL_SWITCH=true` disables paid calls.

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

Provider usage and request outcomes are content-free telemetry. Unknown costs stay unknown. From `ride-share-app/`, run `npm run report:ai -- --days 7` to generate the local aggregate report. Inspect denials, measured costs and missing usage when tuning. Daily cleanup uses the server-only `CRON_SECRET` and retains 35 days of operation history.

Use a migrated local Supabase project and matching local credentials for development. Run `npm run test:db`, `npm run test:db:ai-concurrency` and the mocked application suite. Apply production migrations after merge, coordinate the application deployment with the admission RPC change, and enable the kill switch during the transition.
