# Working on Clarity

- This is a long-term local React learning platform. Keep curriculum, pure mastery rules, persistence, AI providers, and browser execution separate.
- After each completed coding task, run the checks appropriate to that change, create a Git commit, and push it to the tracked remote branch. The user has requested remote pushes after every task. Stage only relevant files.
- The user has explicitly authorized publishing this and future routine Clarity UI fixes to the existing production Site after validation. Publish these frontend updates without asking again, preserving the current Site and access settings. This standing authorization does not include unrelated backend, account, billing, or access changes.
- After each project update, run `Start.bat -Background` yourself to check the bridge or local server. Keep validation and publication in the background. Do not open, activate, navigate, or refresh the user's existing browser tabs, and do not switch their current page or window focus. A normal user-initiated `Start.bat` still opens/reuses the app.
- Preserve learner data under `data/`. Never commit personal learning records, generated AI output, tokens, or API keys.
- Use genuine AI output or explicit connection errors. Never substitute static feedback while labeling it as an AI assessment.
- Mastery requires independent evidence; hints, incomplete transfer, or model reassurance alone cannot grant a pass. Preserve provisional versus delayed-retention states.
- Execute learner JSX only in the browser sandbox. Do not move it into the Node API or claim the current sandbox is suitable for hostile public code execution.
- Keep the server bound to loopback. Internet deployment requires a separately reviewed identity, data-isolation, AI, and runner design.
- New lessons need source references, rubric, primary and transfer exercises, correct and incorrect regression fixtures, and a content version update.
- Use the official React documentation for React behavior and official OpenAI documentation for Codex integration. Keep the readable setup and architecture documents current.
