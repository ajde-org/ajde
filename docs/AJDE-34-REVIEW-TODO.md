# AJDE-34 PR review TODO

PR: [#19 — Enforce a shared, refilling AI allowance](https://github.com/ajde-org/ajde/pull/19)

## Review fixes

- [x] **Keep screenshot-draft redemption state accurate after failures.** Once the server admits the included draft attempt, communicate that it was consumed on failure and timeout responses too. Clear the browser's screenshot request ID when consumption is confirmed, so the next click does not produce a pointless 409. Do not clear it for failures before admission. Account for cancellation or network loss, where a response header may never reach the browser. Add regression coverage for these paths.
  - Current policy: the screenshot payment includes one draft attempt; admitted work consumes that attempt even if it fails. Fixing the stale ID does not restore the attempt or make another attempt free. Make the retry behavior clear to the user.
  - [Review comment](https://github.com/ajde-org/ajde/pull/19#discussion_r4658811946)

- [x] **Allow explanation requests to recover from temporary failures.** Remove failed or invalid results from `requestCache`, while preserving successful caching and in-flight deduplication. Provide a retry trigger for an unchanged request key; removing an entry alone does not rerun the effect. Verify recovery after network errors and non-OK responses.
  - [Review comment](https://github.com/ajde-org/ajde/pull/19#discussion_r4658811947)

- [x] **Record accurate AI event outcomes.** Stop recording `missing_key` and `invalid_request_id` as `disabled`. Reserve `disabled` for the kill switch and choose appropriate failure outcomes for the other cases. Check that usage reporting distinguishes these cases correctly.
  - [Review comment](https://github.com/ajde-org/ajde/pull/19#discussion_r4658811949)

- [x] **Correct the chat allowance-store error message.** Map admission `storage_unavailable` to an AI-unavailable error instead of the chat-history database error. Preserve the history-loading message for actual transcript failures. Add coverage for the distinction.
  - [Review comment](https://github.com/ajde-org/ajde/pull/19#discussion_r4658811952)

- [x] **Update the database documentation.** Replace the obsolete service-role reference to AI operation lease release in `ride-share-app/supabase/DATABASE_MODELS.md` with AI usage/event inserts and metadata cleanup.
  - [Review comment](https://github.com/ajde-org/ajde/pull/19#discussion_r4658811958)

- [x] **Mention manual alternatives in AI errors and limit-hit messages.** Per user preference, omit reminders from low-allowance warnings. Remind users that they can enter ride details manually, use search filters, or keep reading and sending chat messages, as appropriate to the feature. Update English and Macedonian messages and record human review of Macedonian copy before the PR update.
  - Implementation complete: English/Macedonian alternatives and recovery notices added. User wording approval recorded on 2026-11-30 in [I18N-REVIEW.md](I18N-REVIEW.md); no PR update made.
  - [Review comment](https://github.com/ajde-org/ajde/pull/19#issuecomment-7081435590)

- [x] **Screenshot draft should expire after an hour.** Requested on 2026-11-29. The included attempt belongs to a one-hour import session starting at screenshot admission. At or after one hour, the database rejects redemption without spending points or starting provider work. Existing older unused attempts also expire. Selected text stays available; another paid draft requires a separate user action. Already admitted drafts retain their normal execution deadline. This is a session policy, not a refund or a claim that delayed redemption created unpaid attempts.
  - Database migration, authenticated status RPC, regenerated types, application/SQL/concurrency regressions, and documentation are included. User approval of the Macedonian wording recorded on 2026-11-30 in [I18N-REVIEW.md](I18N-REVIEW.md).
  - [Review comment](https://github.com/ajde-org/ajde/pull/19#discussion_r4658811961)

- [x] **Loosen import limits based on realistic input bounds.** Local implementation and verification completed on 2026-12-01: three-point imports, an evidence-based 80,000-byte ceiling, and five checker rounds retained. The proposed 40 KB ceiling was evaluated and rejected; reasons and remaining launch follow-ups are recorded below. Hosted migrations remain unapplied. Publication of the review commits and a PR comment was approved on 2026-12-01.
  - [Detailed proposal](https://github.com/ajde-org/ajde/pull/19#issuecomment-7081640523)
  - [Original limits feedback](https://github.com/ajde-org/ajde/pull/19#issuecomment-7081435590)

### Import-limit implementation checkpoints

- [x] **Confirm the target environment and baseline.** Recheck active database policy before implementation. On 2026-11-30, local Supabase had capacity 16, refill 30 seconds per point, and weights of 8 for search, chat, parse, and screenshot; interpret was 2 and translation was 1. Normal migration defaults are capacity 32, refill 6,300 seconds, search 1, chat 3, parse/screenshot 8, interpret 2, and translation 1. Development configuration points to local Supabase; hosted settings have not been verified.

- [x] **Validate a 40,000-byte cumulative parse budget.** Measure serialized UTF-8 provider requests across the parser, both location fallbacks, and checker rounds, including prompts, schemas, catalogs, and repeated tool history. Cover representative posts, Cyrillic text, longer accepted inputs, and screenshot-selected text. Compare completion and checker quality against the current 262,144-byte ceiling. If normal imports exceed the target, reduce unnecessary payload overhead or choose a justified higher ceiling and recalculate costs. Do not treat a draft returned with an unavailable-check warning as equivalent to a completed check.

- [x] **Implement the validated input ceiling.** Update `ACTION_INPUT_BYTES.parse` in `../ride-share-app/lib/ai/operation-context.ts`; target 40,000 bytes if validation supports it. Apply the same cumulative budget to standalone imports and screenshot-included drafts. Retain the separate 5,000-character pasted-text limit. Add boundary and cumulative-accounting tests proving requests that would exceed the budget are blocked before provider work.

- [x] **Evaluate checker rounds and record the decision.** Initially retain five checker rounds and the eight-call parse cap (one parser, two location fallbacks, five checker calls). Reducing the checker to three rounds is optional. If evaluations justify it, allow two tool-enabled rounds plus finalization, reduce the total parse-call cap to six, and verify distance-to-price dependencies, duplicate checks, final findings, and graceful failure behavior.

- [x] **Recalculate costs before lowering weights.** Calculate text-import and screenshot read-plus-draft bounds separately, including image input and screenshot output. Use the selected byte ceiling, round limits, and model prices. Treat roughly $5/week as a calibration target, not an already established hard bound; the existing search estimate already exceeds it. Inspect measured per-operation `ai_provider_usage` and run `npm run report:ai -- --days 7` with explicitly verified target credentials before launch. The review's figures and the small local sample are insufficient to establish reliable costs on their own.

- [x] **Add a migration for three-point imports.** After validating the bounds, set `parse` and `screenshot` weights from 8 to 3 in a new migration. Preserve existing balances and the normal 32-point capacity and 6,300-second refill. Preserve the screenshot's one included draft, one-hour expiry, consumption on admission, and no second debit for redemption. Coordinate rollout so the tighter application bounds are active before or alongside lower weights; apply production migrations only after merge under the repository workflow.

- [x] **Prepare an explicit local testing profile.** On local Supabase only, use capacity 32 and normal feature weights with the new three-point imports, retaining a 30-second refill for quick checks. Keep testing overrides separate from deployment migrations. Verify ten immediate imports leave two points, another import becomes eligible after 30 seconds, and an import from completely empty takes 90 seconds. Under normal refill, those waits are 105 minutes and 5 hours 15 minutes respectively.

- [x] **Update admission, concurrency, and UI coverage.** Replace eight-point/four-import assumptions in SQL and application tests. Submit more than ten concurrent imports to verify no overspending; update the concurrency test's hardcoded weights and request counts. Cover three-point debits, fractional refill, denial timing, low-allowance warnings, retry unlocking, screenshot redemption at zero balance, and single-use/expiry behavior. Make database test fixtures explicit so local testing overrides do not determine expected results.

- [x] **Run verification and update documentation.** Run application tests, lint, TypeScript, local database smoke and concurrency checks, and the relevant parser/checker evaluations. Record measured payload sizes, quality results, costs, and the checker-round decision. Update `AI_RATE_LIMITING.md`, affected database documentation, and PR examples to show ten imports from full and 5 hours 15 minutes from empty at normal refill. Prepare the PR update for approval under the repository workflow, then mark the parent task complete when the implementation and checks are finished.

### Import-limit evidence and decisions

Recorded 2026-12-01 (Europe/Skopje). Checked checkpoints above mean the evaluation or implementation step is complete, including explicitly rejected targets; they do not mean the original 40 KB proposal was adopted.

| Decision | Result and reasoning |
| --- | --- |
| Cumulative parse input | Reduced from 262,144 to **80,000 bytes**. The 40,000-byte target cannot preserve the exercised full flow: actual SDK serialization with all 34 cities, seven pickup points, both location fallbacks, and five checker rounds measured **61,407 bytes** for a 100-character Cyrillic post and **71,207 bytes** for a 5,000-character post. These controlled tests include synthetic 1,000-byte encrypted continuation items per tool round. 80 KB leaves headroom for these cases; it is not proof that every possible continuation fits. |
| User text length | Kept at **5,000 characters**. The cumulative provider budget includes prompts, schemas, catalogs, and repeated history; it is separate from the text field limit. |
| Import weights | Both `parse` and `screenshot` now cost **3 points**. The new data-only migration changes neither balances nor screenshot redemption. It was applied only to local Supabase. |
| Checker rounds | Kept **five**, with **eight total provider calls**. Three checker rounds might fit a successful distance → price → finalization sequence, but leave no comparable room for recovery or a separate duplicate-tool round. No evidence established equal quality with three, so that optional reduction was not made. |
| Capacity and refill | Normal policy remains **32 points / 6,300 seconds per point**. Local testing is now **32 / 30 seconds**, with normal feature weights (search 1, chat 3, interpretation 2, translation 1, both imports 3). The local profile helper settles old earned points before changing refill and retains balances. |
| Dollar target | The original **roughly $5/week cannot be promised** alongside the retained round/output caps and three-point weights. Using documented standard rates, an 80 KB text import models **$0.1515**, or **$6.363 for 42 imports**. Screenshot plus draft models **$0.18375**, or **$7.7175 for 42 bundles**, with two allowance points still available in either case. These are conservative planning estimates, not typical observed costs or a currency quota. Enforcing a strict $5 ceiling would require revisiting weights, refill, or output/round budgets; do not silently claim that target was preserved. |

The screenshot estimate includes up to about 3,000 image input tokens at the default model's high-detail sizing, 4,000 bytes reserved for the fixed non-image payload, and 6,000 output tokens. The live screenshot's actual non-image payload measured **1,431 bytes**. Model overrides require recalibration. Calculations and source links are in [AI_RATE_LIMITING.md](AI_RATE_LIMITING.md#weekly-cost-calibration).

#### Payload and quality verification

`lib/ai/import-budget.test.ts` uses the actual SDK and shared transport with mocked responses and a public catalog snapshot in `fixtures/posts/catalog.json`. Both fallbacks and all five checker rounds complete under 80 KB. Additional operation tests cover exactly 80,000 cumulative UTF-8 bytes, the next blocked call, a single oversized request, and the same budget for included screenshot drafts. Over-budget calls never reach provider transport.

The opt-in `tests/live/import-budget.live.test.ts` evaluates the real parser/checker against synthetic post fixtures and the existing sample landing screenshot, using deterministic local tool evidence. It makes no database writes. The final run passed **6/6**; replaying the same provider responses without the operation budget preserved the complete parsed/checker results. This comparison validates budget effects for those responses, not general model correctness.

| Final live case | Cumulative parse bytes | Parse/checker calls | Checker result | Estimated API cost |
| --- | ---: | ---: | --- | ---: |
| Mixed-script offer with landmark | 22,548 | 3 | checked | $0.003080 |
| Latin spelling / negotiable price | 26,187 | 4 | checked | $0.003906 |
| Albanian offer | 26,356 | 4 | checked | $0.003633 |
| Whole-car price | 26,294 | 4 | checked | $0.003997 |
| 5,000-character Cyrillic post | 31,829 | 3 | checked | $0.007234 |
| Screenshot-selected post | 26,197 | 4, plus image read | checked | $0.004266 including image read |

Initial live runs deliberately required successful price-tool evidence in every case and exposed existing quality limitations: only one of the five text cases satisfied that stronger assertion in the first run, and the screenshot check was unavailable at just 17,555 bytes under both the old and new ceilings. Neither failure was byte-budget exhaustion. The final evaluator reports price-tool use separately and verifies response replay rather than asserting universal price checking; in the final run only the Albanian case had successful price-tool evidence. The screenshot completed its check in the final run, showing variability rather than a demonstrated fix. An unavailable check remains a warning and must not be counted as equivalent quality.

The seven-day report was generated with explicitly loaded loopback credentials and preserved its existing review log. It contains **17 admissions / 22 provider calls / $0.038588**, including three parse operations totaling **$0.013454**. Coverage is incomplete and local-only; it cannot validate production traffic or a weekly cost guarantee. Live fixture evaluation costs are recorded above, separately from database telemetry.

#### Verification and rollout status

- **Application suite:** 1,208 tests passed across 112 files after synchronizing with PR head de75216 and installing its locked dependencies. Validation used Node 24.22.3 and Vitest 4.1.12; the earlier pre-sync run passed 1,189 tests.
- **Database:** local smoke and concurrency checks passed. SQL coverage verifies ten imports, two points remaining, normal and accelerated retry times, fractional refill, single-use screenshot redemption at zero balance, and expiry. Sixteen concurrent import attempts admit exactly ten. The local development database was migrated in place; it was not reset or wiped.
- **Static checks:** TypeScript passed. ESLint excludes `.scratch/`, which already contains ignored development scripts; tracked source lint passed. No product copy changed.
- **Migration:** `20261130232642_lower_import_allowance_weights.sql` applied to `127.0.0.1:54322` using the compatible CLI in an isolated directory without linked-project metadata. The old globally installed CLI could not parse the current configuration. The import-weight migration changes data only, so it introduces no schema/type changes.
- **Deployment:** activate the 80 KB application bound before or alongside the lower weights. Production migration application remains after merge. No hosted settings were read or changed. The proposed PR description update is prepared below; the user requested a concise review comment and screenshots instead of a description rewrite.

#### Prepared PR update

Replace the PR's four-import description with: "Each user starts with 32 points and earns one point every 105 minutes. Text imports and screenshot reads including one selected draft each cost three points. Ten immediate imports leave two points; the next import becomes available after 105 minutes without other spending. From empty, an import takes 5 hours 15 minutes. Input is bounded to 80,000 cumulative serialized bytes; five checker rounds remain available. The suggested 40 KB ceiling failed full-flow payload checks."

| Action | Points | Consecutive uses from full | Wait from empty |
| --- | ---: | ---: | --- |
| Search / translation | 1 | 32 | 1h 45m |
| Fill ride form | 2 | 16 | 3h 30m |
| Chat assistance | 3 | 10, with 2 points left | 5h 15m |
| Text import | 3 | 10, with 2 points left | 5h 15m |
| Screenshot plus selected draft | 3 upfront | 10, with 2 points left | 5h 15m |

Replacement values for the existing ten PR examples (all actions immediate, waits assume no further spending):

| User | Actions | Points left | Searches / form fills now | Next action and wait | Full again |
| --- | --- | ---: | --- | --- | --- |
| A | 4 screenshots | 20 | 20 / 10 | Screenshot · immediately | 21h |
| B | 4 text imports | 20 | 20 / 10 | Search · immediately | 21h |
| C | 2 screenshots + 2 text imports | 20 | 20 / 10 | Form fill · immediately | 21h |
| D | 3 screenshots + 1 search | 22 | 22 / 11 | Screenshot · immediately | 17h 30m |
| E | 3 text imports + 1 form fill | 21 | 21 / 10 | Text import · immediately | 19h 15m |
| F | 10 chat questions | 2 | 2 / 1 | Chat question · 1h 45m | 52h 30m |
| G | 15 form fills + 1 search | 1 | 1 / 0 | Form fill · 1h 45m | 54h 15m |
| H | 1 screenshot + 1 text import + 2 form fills + 3 chat summaries | 13 | 13 / 6 | Screenshot · immediately | 33h 15m |
| I | 2 text imports + 3 form fills + 2 chat questions + 1 search | 13 | 13 / 6 | Chat question · immediately | 33h 15m |
| J | 24 searches + 8 translations | 0 | 0 / 0 | Translation · 1h 45m | 56h |

Include the verification above and the revised cost estimates in the PR update; do not present ~$5 as a preserved hard limit.

#### Remaining launch follow-ups

Hosted update preparation on 2026-12-01: at the user's request, local Supabase was stopped with data volumes preserved. The configured hosted project is `cwupvedkulajkhgymfng`; read-only inspection confirmed capacity 32, refill 6,300 seconds, and import weights still 8. A hosted dry run selected only `20261129172840_expire_screenshot_draft_after_one_hour.sql` and `20261130232642_lower_import_allowance_weights.sql`. The already-applied `20261122120000_server_only_routing_permit` migration was absent from the earlier checkout; its exact stored statements were copied only into an isolated CLI directory to preserve hosted history, not replayed or removed.

The subsequent apply command was rejected by automatic approval review because the repository describes previews as sharing production's database and prohibits pre-merge migration pushes. Neither pending migration was applied. Explicit approval for this shared-project, pre-merge exception is required before retrying. `.env.development.local` still points to the now-stopped local stack; switching development back to the hosted configuration remains pending.

- [ ] Validate the weights against sufficient real traffic after rollout; the present local sample is too small. Revisit the cost target if the conservative ~$6.36 text / ~$7.72 screenshot weekly scenarios are unacceptable.
- [ ] Investigate inconsistent price-tool use and unavailable screenshot checks independently of the byte budget. Keep manual review and unavailable-check warnings until quality is demonstrated; these were observed before the limit change and were not fixed by it.
- [x] User approved committing, pushing to PR #19, and posting the review recap with the supplied import/chat screenshots on 2026-12-01. Approval of the remaining Macedonian draft-ready message is recorded in I18N-REVIEW.md.
- [ ] Coordinate deployment and the post-merge hosted migrations. Regenerate the old four-import screenshots if they remain in the PR description.


### PR publication preparation

The remote PR branch was synchronized before committing, preserving its routing security, two-trip parsing, dependency, and CI changes. The API privilege-test conflict was resolved by retaining the server-only routing restriction and adding only the authenticated screenshot-status RPC to the allowlist. The routing migration is now present in this branch as well.

The supplied screenshots are stored as [import-limit feedback](images/ai-rate-limiting/import-manual-alternative.png) and [chat-limit feedback](images/ai-rate-limiting/chat-manual-alternative.png). The PR comment embeds these files from the immutable pushed commit.
