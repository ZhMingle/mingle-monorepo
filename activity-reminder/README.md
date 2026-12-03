# Rise - Activity Reminder

A desktop app that tracks active computer time and reminds you to stand up and move. Includes the original Windows application and a native macOS version.

## macOS

Double-click **Start-Mac.command** in Finder. The first launch builds `macos/build/Rise.app` and opens it. Later you can open that app directly, or copy it to Applications. Requires macOS 13 or later and Apple Command Line Tools (`xcode-select --install`) to build. The build targets the current Mac architecture; build separately on Intel and Apple Silicon. No Node.js, Python packages, or .NET runtime are needed.

The native AppKit version includes a dashboard, menu bar timer, draggable floating timer, configurable active-use intervals and idle thresholds, pause/resume, five-minute breaks and snooze, manual confirmation before the next session, daily statistics, and Codex usage. Closing the dashboard keeps Rise running; use **Quit Rise** in the menu bar to exit. The timer excludes idle, locked, inactive login sessions, and sleep. Reading or watching a video without input eventually counts as idle. Reminders require Rise to remain running.

Settings and statistics are stored separately from Windows at `~/Library/Application Support/MingleActivityReminder/macos-v1.json`. The floating position is saved by macOS. Windows data is not automatically imported. Break and snooze countdowns and manual pause are not restored on quit; waiting for session confirmation is restored.

Codex usage uses a private, persistent `codex app-server` connection, refreshing every 15 seconds, with a manual refresh button and executable picker. The Mac version does not watch session files for earlier event-triggered updates. Install and sign into Codex first. Missing/failed usage does not stop the reminder. Last successful readings are labeled when refresh fails. The app does not read login tokens or start model turns.

Build and verify from Terminal:

```sh
./macos/build.sh
./macos/test.sh
# Optional: verify two real usage reads using your existing Codex sign-in
./macos/test.sh --quota-test
# UI smoke test (opens windows briefly, does not save app settings)
./macos/build/Rise.app/Contents/MacOS/Rise --smoke-test
```

The generated app is locally ad-hoc signed, not notarized for distribution. Automatic startup at login and cross-device sync are not included.

## Windows — Run

Open this folder in File Explorer and double-click **ActivityReminder.exe**. No Python, Node.js, or third-party packages are required. The app uses the .NET Framework included with Windows. `Start.bat` also launches it. File links inside Codex may open a preview instead of running the application.

The dashboard shows a countdown, time spent in the current session, active time today, and completed breaks. A draggable floating timer stays above other applications so you can see the countdown while working.

The Windows floating timer follows the macOS compact layout: a 220 × 96 borderless window at 100% scaling, including its compact header (previously a 300 × 244 content area plus system title bar), with remaining Codex quota on the left, countdown on the right, and **Open app** plus **Pause / Resume / Start / Skip break** below. Hover over the countdown for tracking status or over quota for its full details and update time; click quota to open the usage window. Windows display scaling still applies. Quota rows include a live reset countdown beside each percentage (for example, 4h32m or 2d6h). A missing reset time shows --; an elapsed deadline shows due until the service confirms new usage. The quota column uses a compact font to fit these times; the two bottom buttons retain equal 94-unit widths and 12-unit outer margins. The custom header uses the same dark background, supports dragging, and has a muted close button; it replaces the contrasting system title bar.

- Select **Use floating timer**, or close the main window, to keep tracking in the floating window.
- Select **Open app** in the floating window to return to the dashboard.
- Clear **Show floating timer** to hide the floating window.
- Right-click the system tray icon and select **Exit Rise** to quit completely.
- Opening the EXE again brings the existing dashboard forward without starting a second timer.

### Windows automatic startup

Run this command in the `activity-reminder` directory to start Rise automatically whenever the current Windows user signs in after boot or a sign-out:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Set-Startup.ps1
```

This creates **Rise Activity Reminder.lnk** in the user's Windows Startup folder, pointing directly to `ActivityReminder.exe` in this directory. It requires no administrator rights. Running the command again updates the same shortcut. Rise uses its saved floating-timer setting and prevents duplicate timers. Keep this project folder in place; rerun the command if you move it. The command configures the next sign-in; open `ActivityReminder.exe` to start it immediately.

To turn automatic startup off without closing a running instance:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Set-Startup.ps1 -Disable
```

Automatic startup applies to Windows only. The macOS app still needs to be opened manually or added to Login Items separately.

## Timing and reminders

The default reminder interval is 30 minutes of active use. Choose 15, 30, 45, or 60 minutes. Tracking pauses when the screen is locked or when there has been no keyboard or mouse input for the idle threshold: 1, 2, or 5 minutes. Sleep and long timer interruptions do not count as active use. You can also pause and resume manually.

When a break is due, the app plays a system sound and opens a reminder above other windows. Start a five-minute break or snooze for five more minutes of active use. Closing the reminder also snoozes it. **Preview reminder** opens the reminder immediately.

Breaks use an actual five-minute deadline, independent of keyboard/mouse activity and the work timer's paused state. You can leave the computer, lock the screen, or let it sleep. After waking, the countdown catches up to elapsed time. A completed break increases the daily break count exactly once and prepares a new learning session of the selected length. **The next session does not count down until you explicitly choose Start next session.** Break time and time waiting for confirmation never count as active computer use.

Select **Skip break** in the main window, floating timer, or reminder to end or skip the break and prepare the next session. Skipped breaks do not increase completed-break statistics. A skipped countdown is canceled, so its former deadline cannot interrupt your new session. Skipping also waits for your Start confirmation.

On Windows, **Click anywhere to start session** is enabled by default, including for existing installations. After a break or skipped break, the next mouse-button click (including touch-screen taps delivered as mouse clicks by Windows) starts the waiting session within the next 250 ms timer tick. A click also resumes a manually paused session, preserving the existing cycle and snooze countdown without counting the paused interval. Movement and keyboard activity do not trigger it. The five-minute break is not interrupted; ordinary idle auto-pause still resumes through the existing active-use rules. Clicks on Rise buttons, checkboxes, menus and dropdowns keep their explicit action, so **Later** and **Pause** do not accidentally start a session. Clicks during a break or lock are discarded, and waiting time is never backfilled. Disable this option in Settings to require explicit start/resume, including after a manual pause. The setting is saved locally; the passive click monitor stores no coordinates or input history and is released on exit. If the Windows hook cannot be installed, the option is disabled and manual start remains available. Rise must remain running. This option currently applies to Windows; macOS retains manual confirmation.

After a break, the ready window still offers **Start next session** and **Later**. With click-start enabled, closing it or choosing Later waits until a subsequent eligible click. When disabled, closing it keeps the timer stopped until you explicitly start from the dashboard or floating timer. The waiting state survives restart.

Each confirmed learning session starts with a fresh idle window: time spent away during the previous break or waiting for confirmation does not immediately pause it. Learning still pauses when locked, manually paused, or when there is no input for the configured idle threshold measured from the confirmed start.

The application must remain running to send reminders. It does not run while the computer is shut down.

## Local data

Settings, floating window position, and daily statistics are saved every 15 seconds and when exiting:

```text
%LOCALAPPDATA%\MingleActivityReminder\desktop-v2.json
```

The first run can import settings and statistics from an older `settings.json` in the same directory. Daily statistics reset at midnight; the current session continues. Manual pause, break countdown, and snooze state are not restored after quitting.

Activity statistics stay on this computer. The application does not record typed content, screenshots, or which applications you use. The Codex usage feature connects to OpenAI through your installed Codex CLI, as described below.

## Codex usage remaining

The dashboard header and floating timer display your Codex subscription allowance, including the five-hour and weekly windows when the service returns them. Select **Codex usage**, or click the usage text, for all available usage buckets, reset times, and **Refresh now**. Reset times use your computer's local timezone.

Usage refreshes during tasks when appended token_count records contain rate_limits, as well as after root task_complete or turn_aborted events. Rise watches new records under CODEX_HOME/sessions (or your profile's .codex/sessions). Plain token counts and tool completions do not trigger queries.

Rise records existing file lengths at startup so old completed tasks are not replayed. It incrementally parses only new records, checks the lifecycle type and turn ID, handles partially written lines, and deduplicates completions. It discards other record data and never saves or uploads conversation contents. Simultaneous completions are combined with a short debounce; a completion received during an in-flight request is retained for the next read. One task means one Codex turn, including all its thinking and tool calls.

The app reads usage on startup and every 15 seconds, including during long tasks and idle time. Live usage events also schedule an earlier query, with a short debounce and a minimum three-second gap between request starts. Failed queries retry automatically. Refresh now remains available. Rise reuses its private Codex connection and reconnects if it exits.

Remaining percentage is calculated as `100 - usedPercent`; a missing value is shown as unavailable. Readings include a timestamp. The app retains the last successful reading in memory and labels it as last known if refreshing fails. Passing a reset time does not assume that your allowance has refilled. Updates depend on service accounting and network response time; they are not a per-token meter. Other-device and cloud usage is included in the periodic service reads. The desktop app and Rise may briefly differ because their refresh times differ.

Install Codex and sign in with your ChatGPT account first. Rise finds `codex.exe` on PATH or in the desktop app's local installation directory. If needed, select **Choose Codex CLI** in the usage window. Rise runs one hidden `codex app-server` process over private standard input/output and uses the documented read-only `account/rateLimits/read` method. The private process runs no model turns; Rise uses local usage events and periodic service queries to update during tasks. It does not open a listening port, start an AI conversation, consume reset credits, purchase credits, or read/copy login tokens. Only the selected CLI path is saved; usage readings remain in memory. The child process closes when Rise exits.

This displays Codex subscription limits. It is not a counter for ordinary ChatGPT Chat messages or OpenAI API billing. ChatGPT Work and Codex share usage according to the [official pricing documentation](https://learn.chatgpt.com/docs/pricing). The protocol and fields are documented in the [official App Server reference](https://learn.chatgpt.com/docs/app-server#6-rate-limits-chatgpt).

To verify the connection separately:

```powershell
Start-Process .\ActivityReminder.exe -ArgumentList '--quota-test' -Wait
Get-Content .\quota-test-result.txt
```

This check verifies two reads through the same persistent connection and prints only usage percentages and window names, not login credentials. Network or sign-in failures appear in the usage window; the next automatic refresh triggers another attempt.

## Detection limits

This version monitors only the Windows computer running it. Keyboard and mouse activity provide an estimate: watching a video or reading without input eventually triggers the idle pause. Short periods away may count until the idle threshold is reached. Break completion is based on a countdown; the app cannot verify that you stood up.

Phone monitoring requires a separate Android or iOS application. This project does not include a phone app or cross-device synchronization.

## Build and verify

Run these commands in this directory:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\build.ps1
Start-Process .\ActivityReminder.exe -ArgumentList '--self-test' -Wait
Get-Content .\test-result.txt
```

The build uses the system C# compiler and generates the application icon and EXE. Self-tests cover timer rules, native Windows APIs, usage parsing, idle behavior, live usage and periodic scheduling, partial records, duplicate completions, child tasks, and real filesystem notifications from a synthetic session. They verify that token records without rate limits and tool completions do not refresh usage, historical completions are skipped, and later file changes do not replay a completed task. Tests do not require a network connection.

## Files

| File | Purpose |
| --- | --- |
| `ActivityReminder.exe` | Compiled Windows application |
| `ActivityReminder.cs` | Application source code |
| `CodexUsage.cs` | Codex usage client, quota parser, and usage window |
| `UsageUpdates.cs` | Persistent connection, task completion detection, update scheduling, and tests |
| `app.ico` | Application icon |
| `build.ps1` | Build script |
| `Start.bat` | Optional launcher |
| `Set-Startup.ps1` | Enable Windows startup at sign-in; use `-Disable` to remove it |


### Windows text clarity

Floating quota and action buttons both use 10pt Segoe UI, with higher-contrast quota text and a regular-weight countdown. The build embeds a system-DPI-aware manifest and lays out forms from a 96-DPI baseline, avoiding DPI-unaware whole-window bitmap enlargement on the startup display. Restart Rise after installing or changing system scaling. This uses system DPI awareness, not per-monitor-v2: moving between displays with different scale factors may still need an app restart on the destination display. See [Microsoft DPI awareness documentation](https://learn.microsoft.com/en-us/windows/win32/hidpi/setting-the-default-dpi-awareness-for-a-process).
