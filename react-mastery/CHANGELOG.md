## 2026-12-02 — Handwriting recognition and contextual card listening

- Add explicit AI image transcription through the existing connection while retaining browser-local printed-text OCR. Bound and re-encode image input, negotiate bridge image support, keep cloud image jobs in memory, clean local temporary files and preserve uncertainty and editable drafts.
- Improve local photo preprocessing, layout retries and low-confidence feedback.
- Read the chunk and all saved English examples in every review round; count and advance only after the final example. Add four supported British synthetic voices with optional rotation, without claiming regional dialects.
- Cover image validation, private transient jobs, provider failures, preprocessing, example order and voice rotation.
- Preserve complete sentences and wrapped dialogue, add an explicit whole-passage input mode, and retain contextual vocabulary summaries with each source. Validate vocabulary against the source and allow older source cards to be enriched without replacing their identity or examples.

## 2026-11-26 — Prepare choice answers with the exercise

- Include stored choice feedback and reference explanations in exercise presentation preparation and both language caches before the learner answers or opens a reference.
- Isolate result presentation by exercise kind, preserving drafts and explicit assistance recording while preventing unrelated code review translations from blocking choices.
- Read saved exercises before generation, keep stored text visible during translation, and add a 45-second opening timeout with an in-place retry.
- Verify immediate cached choice results, correct and incorrect grading, language switching, and assistance in isolated regression storage.

## 2026-11-26 — Search Marketing learning paths

- Group all ten supplied marketing modules into six bilingual paths and a Search Marketing category, with 123 topics, shared study order, prerequisites, stage projects and current reference links.
- Add scenario choices and plain-text marketing cases with metric calculations, primary and transfer checks, rubric, correct/incorrect fixtures and dedicated generation, review and tutoring prompts. Preserve existing records and behavioral interview practice.
- Constrain marketing cases to one narrow decision; require explicit funnel comparison scope and checking every candidate drop-off after real Codex regression exposed an inconsistent generated answer. Keep rubric checks within the visible case requirements, accepting equivalent reasoning without demanding unrelated hypothetical defects.
- Cover path completeness, hidden assessment material, transfer failures, assistance, connection failures and cumulative progress; update the catalog version and maintenance docs.

## 2026-11-26 — Independent rejection journal

- Added the standalone `sites/rejection-journal` site for company, position, rejection stage, date and reasons, with a 100-attempt goal.
- Included browser-local persistence, duplicate prevention, editing, filtering, search, undo and JSON backup import/export. No personal records are bundled or sent to the server.

## 2026-11-26 — Paste images into the English notebook and recognize text

- Accept pasted screenshots and image files with local English/Simplified Chinese OCR, editable results, cancellation, progress, and retry. Append confirmed text to the latest draft without generating cards automatically.
- Bundle Tesseract.js 7, a portable LSTM core, and compact language models with the application. Images remain in the browser; no external OCR service or AI provider is enabled.
- Add input and worker lifecycle regression checks, and include OCR assets in local launch and Site builds.

## 2026-11-26 — Show the current English search result

- Rank headword and chunk matches before meanings, historical queries, and examples, so searching `mani` prefers `manifest` over a newer card with an incidental note match.
- Derive the active detail from current candidates and keep manual search selection separate from background generation and speech. Remove the selection effect, keep list highlighting and review entry aligned, and reset the detail when its card changes.
- Cover ranked results, category and number searches, empty results, and stale selections with regression cases.

## 2026-11-25 — Keep the English input editable during generation

- Allow typing, line breaks, and clearing the input while a batch is generating, with the next submission available after it finishes.
- Track draft edits so a completed batch cannot clear a newer draft, even when its text matches the submitted text. Retrying a failed item leaves the input untouched.

## 2026-11-25 — Open the first saved-card search result

- Automatically select the first candidate when the notebook search or category changes, while preserving manual selection until the search results change. Clear stale details when there are no matches, and select the first card again when the search is cleared.
- Keep focus in the search field and leave saved cards and learning records unchanged.

## 2026-11-25 — Add Redis, Elasticsearch, and Spring / Spring Boot

- Add three bilingual learning paths with 24 topics each, three project stages, prerequisites, learning goals, self-checks, and official references. The catalog now contains 30 paths, 714 topics, and 1,428 practice checks; existing topic IDs and learning records are preserved.
- Add versioned, topic-specific AI generation contracts for Redis commands, Elasticsearch REST/JSON, and Spring Java/configuration. Require primary and transfer cases, rubrics, and correct/incorrect fixtures. These paths use AI review without host or browser code execution.
- Verify catalog, progress, visitor access, editor selection, and generation boundaries. Add `verify-study.ts --data-services` for real Codex generation and correct/incorrect sample reviews in isolated storage.

## 2026-11-19 — Use the original application for everyone

- Remove the independent display frontend. Build the hosted Site from the original index.html, src/main.tsx, App, LearningPaths and styles.
- Serve identical app assets to owners and visitors. Verified identity controls personal records and AI; visitor bootstrap and progress responses contain no owner data.
- Keep visitor topic browsing in the existing practice workspace, with authored goals, understanding checks and references. Sign-in returns to the same application.

## 2026-11-18 — Open shared learning routes directly

- Make the shared homepage the complete 27-path catalog, with search, direct route links, stage goals, all 642 topics and official references. Remove the separate edition introduction.
- Add a copy-route-link action to the shared catalog. Shared links contain no workspace query or learner session identifiers; sharing updates deploy independently of the private backend.
- Keep personal learning APIs, drafts, cards and progress owner-only. Start.bat opens the personal workspace; visitor reading markers remain browser-local.

## 2026-11-17 — Deliver prepared lessons with ready display text

- Include cached display-language maps in study responses and seed the browser synchronously, removing the second translation round trip when opening a prepared topic.
- Cache unchanged prose separately, reuse old complete lesson caches after feedback is added, and translate only new text. Cache freshly generated native-language prose directly; opening Chinese does not wait for unfinished English preparation.
- Join overlapping visible and background translation requests so a partially cached browser cannot trigger duplicate preparation for the same prose.
- Keep next-topic preparation active across stage boundaries, show its actual ready/failure status and allow retry. Preserve drafts, answers and progress; preparation alone does not start a topic.
- Use an arrow pointer and hide insertion carets on read-only question headings while keeping text selection, code editing and answer inputs available.

## 2026-11-17 — Clear successful notebook input

- Clear the submitted input once every item has been saved or reopened successfully. Keep failed submissions and any unrelated draft intact for retry.

## 2026-11-17 — Chunk learning, memory cues and card review

- Present everyday reusable chunks as card titles, retain the core lookup term and its contextual part of speech, and generate picture associations plus optional sound/morpheme cues. Link to a dictionary for etymology instead of inventing historical claims.
- Enrich older cards in validated batches without replacing learner examples, favorites or numbering. Preserve newer edits while AI work is pending and allow retry after explicit failures.
- Add full-screen card review with a default of three readings, configurable 1–20 repetitions, manual/automatic advance, pause/resume, previous/next, replay and meaning reveal. Advance only on actual speech endings and stop at the last card.
- Correct redundant vocabulary headings and grammar in learner-written sentences before saving examples, preserve the raw query, explain edits, and deduplicate punctuation variants. Repair the reported old malformed sentence with a private original-payload backup.

## 2026-11-17 — Duplicate-word reminders and stable playback feedback

- Re-entering a saved word opens the original card and reads a varied playful English reminder followed by its meaning. Cache a genuine AI translation of the saved sense; avoid consecutive repeated openings and retain bounded private message IDs.
- Read batch reminders serially, allow cancellation, and reuse the selected local neural or browser voice. Preserve cards, favorites, numbering and learning progress; prevent arbitrary client-supplied reminder speech.

- Remove the native player and inserted playback paragraphs/buttons. Keep audio outside the document layout and put preparation, speaking, completion and retry feedback on the original reading button.
- Keep button and card dimensions fixed; use a floating notice only for failures or a required autoplay retry. The same button cancels preparation or stops speech.
- Test real-event feedback, buffering, cancellation, stale responses, switching cards, autoplay retry, timeouts and browser-speech startup. Preserve the existing private audio cache and owner-only routes.

## 2026-11-17 — Reveal meanings on hover

- Hide full-screen card meanings until mouse hover or keyboard focus on desktop; retain visible meanings for touch devices and phone layouts without changing card dimensions.
- Remove the hash prefix from card numbers in the wall, notebook list and details. Keep stored identifiers, numbering and numeric search unchanged.

## 2026-11-17 — Compact full-screen cards

- Match full-screen tiles to the reference list-card size: 253 × 132 CSS pixels on desktop, with more columns on wider screens and fluid width on phones.
- Use compact titles, two-line meanings, dates and icon actions; complete examples and pronunciation remain available in card details.

## 2026-11-17 — Full-screen English card wall

- Add a full-screen cards entry beside the notebook heading, with a responsive grid that fills the browser viewport, shared search/category filters, favorite actions and per-card speech.
- Open complete card details over the grid. Esc closes details first and then exits the wall; native modal focus handling and scroll locks keep the background inactive.
- Preserve the notebook selection, search, filters, reading settings and prior scroll position when returning. Reuse the existing card details and protected audio routes; no learner-data migration is needed.

## 2026-11-17 — Trim notebook supporting copy

- Remove the six highlighted captions from the notebook header, entry panel, library and neural voice settings. Compact the title bar and retain right-aligned card counts.

## 2026-11-17 — Compact notebook entry and source sentences

- Move the notebook title and introduction into the workspace top bar. Keep the input and generate button side by side on desktop, stack them on phones, and remove the separate context field.
- Accept words, expressions and full English sentences in the main input. Generate a useful card term and Chinese source translation, preserve the original as an example, and merge it into an existing card without losing examples, favorites or numbering.
- Retain batch entry and cached lookup, allow 300 characters per item, and preserve semicolons inside sentences with closing punctuation.

## 2026-11-17 — Free local neural speech

- Replace default notebook speech with real Kokoro CPU inference on the owner's computer, with US and British voices, preview, word/example reading, speed and mobile audio controls.
- Add a separate authenticated speech queue and bounded persistent private audio cache. Cached clips replay offline; generation failures remain explicit, with browser speech available as a chosen backup.
- Keep the optional model runtime outside the cloud image and preserve learner records. Verify lease validation, request selection, offline caching, audio format and byte-range playback.

## 2026-11-16 — Continuous notebook numbering and voice recovery

- Close gaps in displayed English-card numbers after deletion, keep insertion order when reopening a saved word, and search by the displayed number. Preserve stored IDs, archival numbers, favorites and learning records.
- Wait for late browser voices and try other natural English voices before system speech. Show the actual voice and fallback, allow longer online startup and provide natural-voice selection and stop controls.

## 2026-11-16 — Performance and behavioral interview paths

- Add 24 bilingual topics each for frontend performance, backend performance and behavioral interviews, with prerequisites, three stage projects, self-checks and official references.
- Add the Interviews & career filter and nontechnical response practice with saved drafts, AI feedback, follow-ups and prose reference answers. Preserve existing records and two-part progress; the catalog now includes 27 paths and 642 topics.
- Require supplied performance evidence and truthful interview scaffolds. Keep learner code execution in the existing React sandbox; interview review cannot certify events or predict hiring outcomes.
- Add an owner-private Sites gateway, keyed Railway backend, persistent SQLite volume and verified one-time progress migration. Connect cloud AI to the owner's existing local Codex without copying sign-in files or enabling paid API usage.
- Add phone bottom navigation, full-width learning and answer layouts, and authenticated loading of the isolated browser runner.

## 2026-11-12 — Prepare complete next topics

- Prepare the next topic's lesson and selected-language presentation together; cached lessons no longer wait for a separate wording/translation AI call on first display.
- Start adjacent preparation when opening a topic, reuse concurrent jobs and persisted translations, and retry transient background failures without marking the next topic started.
- Reuse saved exercises and drafts when preparing another display language.

## 2026-10-27 — Node.js learning path

- Add 12 bilingual Node.js topics across foundations, practice, and advanced service engineering, with official references and phase projects.
- Connect choice/code practice, JavaScript highlighting/formatting, continuous navigation, completion states, and cumulative progress.
- State Node.js 24 assumptions and use injected/in-memory I/O in generated exercises; Node.js code remains AI-reviewed rather than host-executed.

## 2026-10-27 — Clear topic completion states

- Distinguish completed, in-progress, and not-started topics with separate icons, colored row backgrounds/borders, and fixed-position status badges.
- Track whether practice has started even before the first passing answer; preserve existing completion calculations and records.
- Show choice/code pass details and contextual Start, Continue, or Review actions when a topic opens.

## 2026-10-27 — Code editor

- Replace plain code textareas in current tasks and original React labs with CodeMirror syntax highlighting, line numbers, bracket matching, completions, and indentation.
- Add local manual/automatic formatting, per-language parsers, error preservation, and protection against stale async results. C# supports indentation cleanup.
- Add restore-to-starter and undo, with formatting/reset isolated in history and normal draft persistence.

## 2026-10-26 — Continuous learning and cumulative progress

- Add previous/next topic controls, a topic picker, and direct choice-to-code continuation, saving drafts before navigation.
- Add overall and current-path completion bars on catalog/path/practice pages; count distinct successful choice/code results across variations and original React labs.
- Explain React curriculum gaps explicitly; progress measures available practice, not complete React coverage or mastery.

## 2026-10-26 — Choice and code only

- Remove keyword blanks from all active learning routes and new lesson generation. Normalize older sessions to start at choice; count only choice/code results out of two. Preserve historical keyword records and drafts.
- Connect new React coding tasks to the existing isolated browser runner with authored checks and matching-code result validation. Other languages remain clearly labeled AI code review.
- Version new sessions as choice-code-v2 and retain existing lesson content and prior results.

## 2026-10-26 — English keyword blanks, choices, and coding

- Make all 78 topics across seven paths, including React, available in three question formats without long explanations.
- Accept equivalent English terminology and noun/adjective forms using local aliases and explicit AI semantic fallback.
- Add practical choice checks, editable coding tasks, visible cases, AI code review, per-format completion, and persisted drafts/history.
- Preserve original React browser labs and prior reasoning sessions; do not equate vocabulary recall or model-reviewed code with mastery.

## 2026-10-26 — Interactive practice across learning paths

- Add on-demand AI lessons, outcome-and-reasoning tasks, changed-condition transfer, targeted feedback, references, and resumable topic progress across all 72 new topics.
- Keep task keys and reference mechanisms on the server; validate quoted evidence and distinguish independent first evidence from supported completion.
- Persist topic records and draft history in SQLite/export without changing existing React records. Code in these tasks is for reasoning, not execution.
- Add structural, privacy, persistence, concurrency, evidence, and live-model regression checks.

# Changelog

## 0.3.0

- Added an Understanding Lab for experienced React learners: predict, compare a changed condition, and select a repair with a valid boundary case.
- Combined deterministic result checks with genuine Codex evaluation of task-specific causal reasoning. Generic recall, wrong outputs, and unsupported evidence cannot verify a probe.
- Added one targeted clarification per probe, preserved original answers, recorded help separately, and allowed continuing with a visible gap.
- Added opt-in browser voice dictation, editable transcripts, optional question read-out, and clear unsupported/permission/error states.
- Persisted sessions, drafts, evidence and delayed-review eligibility separately from the existing learning labs; included them in data export.

## 0.2.0

- Simplified explanation pages to four short requirements; moved passing rules into a disclosure and removed repeated coaching copy.
- Added a persistent English/Chinese switch for navigation, all six lessons, exercises, hints, and reference answers.
- New AI assessments follow the selected language. Existing drafts, code, evidence quotes, and historical feedback keep their original text.

## 0.1.6

- Added visible hint and reference-code controls above both coding editors, including transfer tasks before code checks pass.
- Added three progressive transfer hints per lab and kept hint progression separate for each learning area.
- Recorded code-reference views as assistance without replacing drafts or awarding automatic passes.

## 0.1.5

- Added reference explanations and worked examples for all six labs, available in Explain and transfer explanations without a model call.
- Added specific answer requirements and visible passing criteria, shared with the AI evaluator.
- Persisted reference views as assistance without overwriting drafts or awarding independent mastery.
- Restored light code, caret, line numbers, and metadata inside the dark editor; reference examples retain a light reading surface.

## 0.1.4

- Darkened reading text, metadata, code examples, and inactive step labels to improve contrast.
- Switched interface and body text to the system font, keeping the established branding and heading sizes.
- Limited reading paragraphs to 72 characters per line and kept comfortable line spacing, independently of the text-size control.

## 0.1.3

- Added a persistent top-bar control to increase small text by 0–8px from its current baseline, with a reset action.
- Adjusted only text sized 12–16px; branding and larger headings retain their original sizes.
- Allowed controls and supporting content to wrap, with matching code and line-number spacing.

## 0.1.2

- Raised supporting text to a minimum of 12px across desktop and mobile layouts.
- Allowed labels, controls, and footer content to wrap as needed for readability.

## 0.1.1

- Translated the interface and all six labs, predictions, exercise instructions, hints, and rubrics into English.
- Switched new AI feedback and error messages to English while preserving verbatim learner evidence in its original language.
- Updated document language and date formatting. Existing learning records are preserved.

## 0.1.0

- Established the React learning loop and six playable labs.
- Added real browser React checks and schema-constrained Codex feedback.
- Added independent evidence gates, assisted-practice tracking, and delayed review.
- Added SQLite evidence history, autosaved drafts, and full data export.
- Added domain regression tests and a disposable browser code harness.
# 2026-10-25 — Learning path catalog

- Add TypeScript, HTML/CSS, C#/.NET, MySQL, SQL Server, and PostgreSQL guides: 72 bilingual topics, self-check questions, project milestones, and official references.
- Add searchable, filterable learning paths with direct route links; retain existing React labs and progress.
- Label study guides separately from assessed labs; reading does not change mastery.

- Add independent ASP.NET Core and EF Core paths with 48 bilingual topics, staged projects, official references, C# editor support and explicit AI exercise assumptions. Preserve C#/.NET topic IDs and bump catalog version.

- Prepare and cache both display languages for current and upcoming lessons; language toggles reuse browser memory without another request. Background failures retry without changing drafts.

- English notebook accepts up to 50 unique words/phrases per batch, separated by newlines or semicolons. Each card saves independently with progress, saved-card reuse and per-item retry.

- Reuse English cards by normalized query or title before generation. Backfill stable, non-recycled card numbers. Prefer natural English browser voices, with a shared voice picker and normal-speed playback for words and examples.
- Fix the batch textarea's nested focus border and spacing, keeping one accessible outer focus ring.

- Simplify the English batch input placeholder, move generation below the textarea, and add an accessible clear-input icon that returns focus to the field.

- Retain speech utterances through playback, separate cancellation from enqueueing, resume the engine and fall back once to its default voice on failure/start timeout. Show playback state and errors for words and examples.
