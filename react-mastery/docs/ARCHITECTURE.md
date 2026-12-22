# Architecture and maintenance

The hosted entry page is built from the original `index.html` and `src/main.tsx` by `hosting/build.mjs`. Owners and visitors receive byte-identical app assets, including App, LearningPaths and the original styles. There is no separate display frontend or exported catalog UI. `hosting/gateway.mjs` checks verified identity for data APIs: owner requests proxy to private storage; visitors receive the authored curriculum with empty personal records from `shared/visitor-workspace.ts`. Topic browsing uses the existing MixedPractice component. No learner data, generated AI output or credentials enter the app build. The launcher signs in and returns to the same `/` application. Frontend publication does not redeploy the private Railway service.

## Floating card window

On Windows the default for every account is the standalone player. The build runs `scripts/build-floating-app.mjs` with the Windows .NET Framework compiler. It embeds the fixed WPF markup and compiles `scripts/FloatingApp.cs` with the shared renderer in `scripts/DesktopLyrics.cs`. The PORTABLE build excludes the web listener. The Site serves one identical, currently unsigned `Clarity-Float.exe` attachment to all accounts. The executable contains no credentials or cards. Local builds on other platforms link to the Windows release on the production Site.

Dragging the preview transfers a versioned plain-text JSON snapshot directly to the player. The user can also explicitly copy the same snapshot or save it as a UTF-8 file. Only display text, selection, language, translation visibility and starting transparency are included. The player validates the deck before replacing the current session, limits input to 16 MiB and never imports click-through. It needs no network, protocol registration, startup task or clipboard polling. Playback runs entirely on the player's dispatcher and does not update review progress.

After a Windows build, run `powershell.exe -NoProfile -STA -File scripts/verify-floating-app.ps1` to exercise the packaged player without showing a window. Site rebuilds on other platforms reuse the Windows release in the Site checkout. Changes to the native renderer require a new Windows build.

Member accounts default to browser speech when following the web audio queue. No launcher, local files or model setup are required for browser review. Setup instructions belong in operator documentation. The gateway translates legacy speech outages into a localized 503 response for existing tabs. The player displays localized messages by failure type and lets the learner retry or explicitly switch speech engines without losing the rest of the review queue.

`useEnglishReview` in the notebook owns the filtered deck, playback and card navigation. The full review and the floating window can each start the session and close independently. While connected, `useFloatingWindow` follows the current chunk or saved example index, including the paused line. Browser preferences for translation and whole-window transparency persist. Transparency is bounded to 10–75% in the browser and on the WPF slider. The native window applies opacity at its root. [Document Picture-in-Picture](https://developer.mozilla.org/en-US/docs/Web/API/Document_Picture-in-Picture_API/Using) is an opaque browser-only alternative.

On Windows, `Start.ps1` registers the existing per-user `clarity-lyrics` URI scheme. An explicit click launches `scripts/DesktopLyrics.ps1` with a random 32-hex ticket. The script validates the entire argument and loads local WPF code and fixed XAML. The helper accepts one WebSocket session at `127.0.0.1:43179/clarity-review/<channel>/` for the exact production origin or local Clarity on port 4317. The first half of the ticket selects the channel. The helper returns the protocol version and second half before receiving batches of display text followed by position and settings updates. No account identifiers, source notes, credentials or recordings are sent. An unused listener expires after 25 seconds.

Explicit dismissal closes the window. Standalone mode, notebook unmount or a lost browser connection releases the socket and listener, restores mouse input and leaves the in-memory text available until the user closes the window. The independent timer displays one line every five seconds, skipping blank examples. It never advances audio counters or learning progress. The helper does not contact the cloud or persist the deck.

## Keep one deployable, separate responsibilities

This is a modular monolith: a React/TypeScript client and a local Node HTTP server. Node's built-in SQLite module stores durable learning records. Vite handles development and production assets. Browser execution is separated from persistence and AI evaluation.

- `shared/curriculum.ts`: lesson content, prerequisites, sources, practice/transfer tasks. Bump `curriculumVersion` when meaning or task behavior changes.
- `shared/mastery.ts`: pure mastery and review policy, independently testable. It must remain free of model/network/filesystem calls.
- `server/store.ts`: sessions, append-only evidence, derived progress, transactions, and schema version.
- `server/coach.ts`: Codex discovery and evaluation adapter. Keep provider-specific code here so an authenticated API adapter can replace it later.
- `src/CodexConnection.tsx`, `src/codex-connection.ts`: explicit connection UI and cancellable, bounded status polling. `Start.ps1` registers a current-user Windows protocol handler for the fixed `Connect-Codex.ps1` action, which checks official CLI sign-in and starts/reuses the configured bridge. No URI arguments or credentials cross this boundary. Local `/api/codex/status` checks sign-in; the hosted UI uses the existing owner-authorized bootstrap heartbeat, without exposing bridge control APIs or opening another port.
- The connection control is a native anchor, preserving the browser's user gesture. `public/Connect-Clarity-Codex.cmd` is a credential-free downloadable fallback: it reads only the current user's registered launcher path and invokes the existing local script without evaluating registry command text. The gateway serves it as an attachment. Ignored phase logs and server-acknowledged heartbeat messages distinguish a launched process from a live cloud connection.
- `server/index.ts`: request validation and stage boundaries. Re-read sessions after long AI work so concurrent hint/draft changes are not overwritten; reject an assessment against superseded code.
- `src/sandbox/runner.tsx`: actual React rendering, behavior tests, and error/loop reporting.
- `shared/paths.ts`: the versioned catalog of 36 learning paths, including mappings from original React topics to the common topic model. Performance and career topics are authored in `paths-performance.ts` and `paths-career.ts`.
- `shared/study.ts`, `server/study.ts`: current choice/code practice. The shared layer owns semantic alias rules, result validation, public projections, and per-format completion. The server owns generated content, answer keys, Codex calls, and durable sessions. Choices use stored keys without a model call. New React code tasks carry an authored challenge descriptor and run in the existing browser sandbox; matching-code reports are validated before saving. Other languages use AI code review. Old keyword grading remains only for compatibility and does not contribute to current progress.
- `shared/topic-practice.ts`, `server/topic-practice.ts`: version-one reasoning sessions, kept readable for existing history. New practice uses `/api/study/*` and a separate table rather than rewriting historical records.

## Durable evidence

`shared/paths-marketing.ts` groups all ten supplied Search Marketing modules into six response-mode paths with 123 topics and a dedicated `marketing` category. These paths are appended without expanding them into generic engineering exercises; stage sizes follow the subject. `server/marketing-prompts.ts` handles generation, review and tutoring with supplied business datasets, explicit metric definitions, primary and changed-constraint cases, rubric and correct/incorrect fixtures. It uses the existing plain-text response format and second progress slot, without migrations or changing behavioral interview prompts. No advertising, analytics, SEO-tool or tag execution is performed. `scripts/verify-study.ts --marketing` optionally checks real generated fixtures in separate smoke-test storage.

`shared/paths-data-services.ts` adds Redis, Elasticsearch, and Spring / Spring Boot as three bilingual, 24-topic paths. Their metadata uses stable IDs and the shared choice/code flow; no learner-data migration is needed. `dataServiceGuidance` in `server/study-prompts.ts` constrains generation to topic-specific commands, REST/JSON, Java, or configuration with explicit teaching versions, supplied dependency contracts, primary/transfer cases, rubric, and correct/incorrect fixtures. None receives a browser execution contract or host runner. Java source uses the existing Java editor; command sequences, REST blocks, and configuration retain plain-text editing. `scripts/verify-study.ts --data-services` optionally reviews real generated samples in isolated smoke-test storage.

Store the original code, test results, learner explanation, hints, AI rubric version, curriculum version, and evaluation time. Update the session and evidence/progress transactionally. Do not change historical grades when an authored rubric changes; create a fresh assessment under the new version.

The original schema used `PRAGMA user_version=1`. Additive migrations now create understanding sessions (v2), topic-v1 sessions (v3), and mixed-format study sessions (v4), without rewriting original records. Export includes all four record families. Future destructive schema changes need ordered migrations with backup and restore verification. Avoid replacing the database with ad hoc JSON overwrites. Never commit user work or credentials.

Generated study content stores its version, language, source topic, keys, rubric, and correct/incorrect fixtures. The public projection omits grading indices, aliases, fixtures, and reference code until explicitly requested. Choice feedback and the complete reference explanation travel separately in `preparedChoice` so the exercise presentation prepares their wording before interaction. The UI reveals them only after a submission or an explicit reference request; preloading does not record assistance or completion. The server still grades against its stored key and records reference assistance. Result presentation includes only the current exercise kind, so an unrelated code review cannot delay a prepared choice result. Drafts and attempts are saved before model calls; a per-session lock prevents concurrent mutations from overwriting assistance or answers. Model errors remain errors. Generated keys and fixtures are not an independently verified oracle, so AI-reviewed tasks report practice completion, not mastery or runtime test success. Browser execution reports are personal-local evidence, not hardened server-verified certification.

Behavioral interview paths declare `practiceMode: 'response'`. Their generated task carries `coding.format: 'response'` and is validated as plain text without an execution contract. The existing `code` slot in saved drafts, attempts, references and progress is reused as the second practice slot; no historical data or schema migration is required. The UI renders a normal text answer, response labels and prose references. Generation, review and follow-up coaching use dedicated nontechnical prompts; they assess evidence in the response without verifying biography or promising hiring success. Authored response scaffolds, follow-up cases and revealed references can be translated, while learner drafts, submission input and evidence quotes remain unchanged. Performance prompts require supplied measurements or mocks and never represent an AI review as actual profiling or load-test execution.

Opening a study topic starts background preparation of its immediate successor. Preparation includes both lesson generation and the exact presentation/translation batches for the selected language, including choice answers and when the next topic already has a saved session. Saved exercises open immediately without awaiting AI wording or historical reviews; the browser reads `/study/latest` first and displays original stored text while the selected display language prepares. Opening requests abort after 45 seconds and expose a retry that reads saved work again. Prepared lessons remain outside learner progress until opened; concurrent preparation/open requests share generation and durable presentation caches. The browser retries transient preparation failures while the current topic stays open and prepares again after a language change. Background AI work stays in the background queue; it cannot reserve the learner-action slot. A learner who navigates before generation finishes can still wait for that same in-flight job.

## Code execution boundary

Learner JSX runs in a sandboxed iframe with only scripts allowed, an opaque origin, no parent DOM access, a restrictive CSP, no fetch connections, and a short watchdog. Babel instruments loops/functions with execution guards. The host accepts results only from its current frame and matching random run ID.

This is a personal learning sandbox, **not a hardened hostile-code execution service**. Browser memory exhaustion, unusual native operations, and determined client-side report tampering are not fully prevented. Never execute submitted JSX inside the Node API. Before public multi-user operation, replace this boundary with isolated, resource-limited remote runners and server-verified results.

## AI boundary

Image text recognition offers explicit local and AI actions. `EnglishImageInput` owns previews, cancellation and editable output; `english-ocr.ts` validates images and appends confirmed text to the latest draft. Local Tesseract runs in a dedicated browser worker with shadow normalization, bounded upscaling, automatic rotation and a sparse-layout retry. Low confidence is shown as uncertainty, not an accuracy percentage. `scripts/build-ocr.mjs` bundles same-origin workers, a portable LSTM core and English/Simplified Chinese models. Local images never leave the browser.

AI transcription sends a browser-reencoded JPEG only after the learner clicks the disclosed AI action. `/api/english/ocr` retains the existing origin and owner authorization, limits the body, validates JPEG signatures and dimensions, and passes actual image bytes to the configured provider. `cloud-ai.ts` keeps image jobs in a bounded in-memory queue, separate from SQLite; bridge capability negotiation prevents old workers from claiming image jobs as text-only prompts. Codex uses `--image` with a temporary file deleted in `finally`, ephemeral sessions and disabled tools. API providers use Responses `input_image` and `store:false`. No image enters learning records, exports or source control. Transcription preserves uncertainty and never falls back to fabricated text. Confirmed text enters card generation only on the learner's later submission.

Review sequences contain each chunk followed by every nonempty saved English example, preserving example indexes for server-selected speech. A round completes only on its final media ending. Optional British voice rotation uses supported Kokoro voice IDs per round and labels them as synthetic voices, without claiming regional dialects.

Saving an owner card also queues missing Kokoro recordings in the same SQLite transaction. Manual lookup, daily delivery and chunk enrichment use the same write path. The speech worker claims explicit playback requests before background preparation. Leases bound interrupted attempts. The authenticated browser can fetch a prepared WAV by its model/text/voice hash in one request, then reuse its memory or encrypted device cache. Member libraries continue to use browser speech.

Assessments use ephemeral Codex CLI invocations, shell tools off, web search disabled, empty MCP configuration, and a read-only sandbox. Student text is untrusted data. Schema validation, evidence quote verification, and application-owned gate calculations are required even if the AI says a learner passed. The adapter fails closed on authentication, quota, invalid output, or timeout errors.

## Before public hosting

The private owner-only online deployment is documented in [CLOUD.md](CLOUD.md). Sites supplies the owner sign-in boundary; the backend requires separate server keys, retains one durable SQLite account, and exposes only a minimal unauthenticated health probe. Local mode remains loopback-only. This reviewed deployment does not enable anonymous access or multi-user sharing.

Add identity and per-user authorization, account data isolation, a managed secret/AI provider boundary, external durable storage, anti-abuse and request budgets, isolated code runners, cancellation, and a complete accessibility/security review. A server with local Codex access must not be exposed to the internet or bound to `0.0.0.0`.

## Maintenance checklist for a new lesson

1. Author a narrow concept with an official source and explicit prerequisites.
2. Add retrieval variants, primary and transfer tasks, rubric, and graded hints.
3. Add correct and intentionally wrong code fixtures.
4. Verify behavior and edge cases in the browser harness.
5. Check that assistance and partial evidence cannot award mastery.
6. Update the content version and changelog; commit and push only the completed task to the tracked remote branch.

## Next milestones

1. Add richer history filters and compare evidence across attempts; session-specific URLs already restore current work.
2. Add substantive per-lesson alternate problem families, generated only within reviewed task schemas.
3. Add a real delayed-review browser test using a controlled test clock and disposable database.
4. Improve editor diagnostics and provide a visible isolated preview alongside behavior checks.
5. Add advanced hooks/effect lessons and a project-level capstone with explicit acceptance tests.

PresentationCache preloads both languages into browser memory and deduplicates requests. Next-topic server preparation warms both durable language caches; speculative presentation requests use background priority.

## Daily English

The owner's subscription generates interview expressions through the existing background AI provider in batches of five. Each write checks the subscription, local date and daily allowance. A failed batch preserves prior successes and retries after 15 minutes while the server is running. When the AI bridge reconnects after an offline failure or a cold start, unfinished delivery can resume immediately. Overdue subscriptions resume on wake. Optional deployment setting `CLARITY_ENABLE_OWNER_INTERVIEW=1` enables the owner's requested subscription once; turning it off in account settings persists across redeploys. Other learners keep their independent catalog-based subscriptions. Speaking prompts are optional fields on English cards, so older cards remain readable.

The gateway derives the library identity from Sites authentication. The original owner retains the existing card table and numbers. Other learners use account-keyed tables in `member-english.sqlite` on the same persistent volume. Back up both SQLite databases. The Site MCP route accepts the verified Site user, while the separate Streamable HTTP route authenticates each tool call with a revocable, hashed Clarity token. Neither route grants access to the owner's AI or other accounts.

Enabling delivery persists the account's timezone and wake time. The server arms one timer for the first due subscription and resumes overdue work on startup. Prepared chat cards take priority over common expressions and existing bilingual technical interview material. A per-account ledger makes retries idempotent and limits admissions to 30 per local day. A shortage remains visible in the daily brief until new material is available. FSRS state and revision are stored per card and account. Only a submitted recall rating advances the schedule.
