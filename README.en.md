<p align="center">
  <img src="docs/images/banner.jpg" alt="Glimnote — Light up your ideas, one note at a time." width="100%" />
</p>

<p align="center">
  <a href="./README.md">简体中文</a> · <strong>English</strong>
</p>

<p align="center">
  <a href="https://gitcode.com/jewey/glimnote/releases">Download latest release</a> ·
  <a href="https://gitcode.com/jewey/glimnote">Source on GitCode</a> ·
  <a href="https://gitee.com/jewey/glimnote">Gitee</a> ·
  <a href="https://github.com/jeweya/glimnote">GitHub</a>
</p>

# Glimnote

> A glimmer of light for every small inspiration.

A local-first notebook: your notes live as plain Markdown on your own computer and sync across devices through a private GitHub / Gitee / GitCode repository. **No self-hosted server, no subscription, and fully usable offline.**

One codebase ships both a web app (installable as a PWA) and a Windows desktop client (Electron). The Chinese name is 萤光笔记; the English name is **Glimnote** (glimmer + note).

![Glimnote home screen](docs/images/index.png)

## Highlights

### AI mini-apps: build your own tools in plain words

Describe what you need in a chat, and the AI generates a working mini-app right away: a calculator, Pomodoro timer, habit tracker, expense log, countdown, and more. Each app is saved as an ordinary HTML file in your repository and syncs along with your notes.

- Chat on the left, live preview on the right. If something is off, just say "make the buttons bigger".
- To change only part of the page, click **Annotate** in the preview's top-right corner, mark the area with a brush, circle, box, or arrow, add a short note, and send both together. The AI prioritizes the annotated region and leaves the rest as untouched as possible.
- Every app runs in a sandbox with no access to your notes, tokens, or local files. On desktop you can open multiple independent windows side by side, or launch apps directly from the floating panel.
- Import existing single-file HTML, multi-file, or zip apps. 36 ready-to-use templates are included (Pomodoro timer, expense tracker, flashcards, loan calculator, scientific calculator, JSON formatter, regex tester, and more).
- Generation, edits, and version history (up to 10 versions) all happen locally. You supply your own model key; nothing passes through a relay service.

![AI mini-apps: chat generation, live preview, and page annotation](docs/images/app_ui.png)

### Quick Access: a launchpad that opens what you need

The lower half of the home screen holds grouped shortcuts that put everyday targets on one screen: a note or journal entry, a whole notebook, frequently used websites, installed desktop apps, and mini-apps you built or installed from the marketplace. All five types can be added.

- Drag to reorder, or move items between groups. Groups can be created, renamed, and recolored; the third tab of the desktop floating panel shows the same shortcuts.
- On desktop, search the Start menu and installed applications and add them with their real icons. These entries record local paths, stay on the current computer, and do not sync through the repository.
- A new repository starts with three groups — **Frequently Used / AI Mini-apps / Websites** — plus three preinstalled mini-apps: a multi-timezone clock, a random picker, and a class schedule.
- Deleting a shortcut does not delete the app itself; you can add it back from the marketplace. Deletions also offer an undo prompt, so a mistaken click is easy to recover.

### Paper-like editor: no markers, just writing

The editor is TipTap rich text by default — Markdown markers are hidden, so what you see looks close to the final page; switch to the CodeMirror 6 source view when you want raw Markdown. Font, size, line spacing, and paper tint are all adjustable.

- Resize images, insert tables and code blocks, create wiki links, and use slash commands and templates right in the editor; headings and lists continue automatically.
- An outline panel, global search, and a command palette stay within reach, so even long documents are easy to navigate.
- Export Markdown, self-contained HTML, or PDF, and package an entire notebook as a ZIP file.

![Note editor](docs/images/home.png)

### AI writing chat: select, rewrite, keep asking

The AI writing button in the editor's bottom-right corner opens a chat panel. Selected text is quoted automatically, and you can keep asking follow-up questions. Replies can be copied, inserted at the cursor, used to replace the quoted text, or retried.

- Three context options: quoted text only, near the cursor, or the whole note. Quoted text is the default, so the full note is never uploaded silently.
- An empty conversation offers four quick actions: polish, continue writing, summarize the note, and translate. Right-clicking **AI polish selected text** opens the chat and starts polishing immediately.
- Conversations are remembered per note, so you can switch away and pick up where you left off. System prompts are editable, and you provide your own model key.

### Serverless: your Git repository is the backend

No cloud host to buy, no database to deploy, and no account to register with this project. Sync goes directly through your own private Git repository, so your data always stays in your hands.

- Notes, to-dos, ideas, and AI mini-apps are all ordinary files in the repository. Open them in a file manager, back them up, or edit them with another editor at any time.
- On desktop, tokens are encrypted with the system keychain; on the web they live only in the current session. If the repository is public, the app asks you to make it private first.
- When the network drops, the app switches to offline mode and resumes uploading when connectivity returns. If both devices edit the same note, a **conflict copy** is kept — changes are never silently overwritten.
- Before every commit, pending changes are checked first: if the notebook map or another important config file looks abnormal, or a large batch of notes / files is deleted or edited at once, the upload pauses and a dialog asks you to choose between keeping changes local or committing and uploading anyway — so abnormal changes never overwrite your online repository by surprise.
- Commits are merged automatically, images are compressed automatically, and storage usage and history compaction are built in, so the Git repository does not grow out of control.
- Locked notes and notebooks sync through the repository too: after syncing on another device, the same privacy password unlocks them without re-locking. The repository stores only a salt and hash, and note bodies remain plaintext.

### MCP integration: let AI clients read and write your notes

The desktop app includes an MCP server. Turn it on in **Settings → MCP**, and MCP-capable clients such as Claude Desktop and WorkBuddy can read and write your notes, to-dos, and ideas, and read or append to today's journal.

- 56 tools covering notes, notebooks, to-dos, ideas, journal entries, AI mini-apps, home shortcuts, and writing statistics.
- AI clients can follow the built-in specification to generate complete HTML, create, modify, or delete AI mini-apps, and read or write app data.
- HTTP and stdio transports are both supported. HTTP listens only on the loopback address, and the settings page can copy a ready-to-use client configuration or hand a setup prompt to a computer-operating AI client such as WorkBuddy (restart the client afterwards).
- Changes land directly in local Markdown files and are committed by the next Git sync — no extra cloud service is required.
- The UI password lock only guards the interface, not MCP. Use a separate OS account or another machine when you need stronger isolation.

## Core features

- **Local-first Markdown**: one note per file; folders are notebooks. Export Markdown, self-contained HTML, or PDF, and archive an entire notebook as ZIP.
- **WYSIWYG editor**: TipTap rich text by default, with a CodeMirror 6 source mode; the rich view hides Markdown markers and lays content out cleanly. Supports image resizing, tables, code blocks, wiki links, slash commands, and templates.
- **Organize and search**: nested notebooks, tags, pinning, smart views, calendar and timeline, global search, and a command palette with `tag:`, `in:`, and `before:` query syntax.
- **Quick Access**: grouped shortcuts for notes, websites, local apps, and mini-apps on the home screen, with drag-and-drop ordering; the desktop floating panel shows the same set.
- **To-dos**: a standalone task library with four states, categories, priorities, and due reminders. Ask AI to summarize completed items for today / the last 7 days / the last 30 days and write the summary into your journal.
- **Quick ideas**: no notebook or title needed — press Enter to save. Merge ideas into a note or split them into tasks while keeping the original text for traceability.
- **Multi-device sync**: private GitHub / Gitee / GitCode repositories, automatic and manual sync, an offline queue, backoff retries, conflict copies, and local version history.
- **Desktop experience**: tray residency, `Alt+Space` quick capture, a `Ctrl+Alt+D` to-do panel, independent mini-app windows with a shared bottom dock, and auto-update via GitCode Releases.
- **AI writing chat**: conversational writing from the editor's bottom-right corner. Selected text becomes a quote, with multi-turn follow-ups, copy / insert / replace, and per-note conversation memory. Choose quoted text only / near the cursor / the whole note; quoted text is the default.
- **UI password lock**: a local password required on launch, refresh, and reopen. The password itself never leaves your machine; the repository stores only a salt and hash, and lock records sync through the private repository. A one-time recovery code resets it if forgotten.
- **Web PWA**: installs to the desktop and runs in its own window; works offline after the first load and updates when back online.

## Getting started

End users don't need Node.js: download the latest Windows installer (`Glimnote-Setup-x.y.z.exe`) from [GitCode Releases](https://gitcode.com/jewey/glimnote/releases) and run it.

The commands below are for running from source and require Node.js 20 or later.

```bash
npm install
npm run dev            # web dev server at http://localhost:5174
npm run build          # type-check + production build (dist/)
npm run preview        # preview the production build
```

Desktop:

```bash
npm run electron:dev   # start Vite and Electron together (dev hot reload)
npm run electron:start # run the built app in a desktop window
npm run package:win    # build the Windows installer into release/
npm run release:win    # full release: package + latest.yml + verify + archive to release/v<version>/
```

MCP service (the desktop app can start the HTTP server with one click in Settings; the commands below are for development or stdio-only clients):

```bash
npm run mcp            # stdio
npm run mcp:http       # HTTP: http://127.0.0.1:8765/mcp
```

Checks and tests:

```bash
npm run typecheck      # TypeScript type check
npm run test:mcp       # MCP smoke tests (HTTP / ideas & journal / mini-apps)
npm run test:ui        # settings UI walkthrough (Playwright; run npx playwright install chromium first)
npm run release:verify # check that app.asar ships electron-updater and matches latest.yml (also runs during package:win)
```

### Releasing: bump the version and write release notes

1. Bump the version: edit `version` in `package.json` only (or run `npm version 0.1.28 --no-git-tag-version`, which also updates `package-lock.json`). It is the single source of truth — the installer filename, app version and the version in `latest.yml` all come from it, so `build/installer.nsi` stays untouched.
2. Write release notes: add a `## 0.1.28` section at the top of `CHANGELOG.md`, grouped under headings such as `### 新增` / `### 优化` / `### 修复` / `### 打包`. `npm run release:folder` extracts that section into `release/v0.1.28/更新说明.md` automatically.
3. Package and publish: run `npm run release:win` (package → generate `latest.yml` → verify → archive to `release/v0.1.28/`), then upload the installer, `latest.yml` and `更新说明.md` from that folder to a GitCode Release (tag `v0.1.28`) and publish it. Then overwrite the fixed tag `latest` with the same installer and `latest.yml` (remove the old files and add the new ones) — the client reads this directory first when checking for updates.

See [docs/mydoc/06-桌面端打包与发布.md](docs/mydoc/06-桌面端打包与发布.md) for the full packaging and update-feed details.

On first launch, the desktop app creates a `glimnote` folder under Documents. Every note is a plain file you can back up or open in any editor at any time.

## Repositories

- GitHub: <https://github.com/jeweya/glimnote>
- Gitee: <https://gitee.com/jewey/glimnote>
- GitCode: <https://gitcode.com/jewey/glimnote> — Windows installers and the auto-update manifest are published here, and the app checks for updates against this repository.

Download installers from GitCode [Releases](https://gitcode.com/jewey/glimnote/releases).

## Tech stack

React + TypeScript + Vite, TipTap for rich-text editing (CodeMirror 6 in source mode), Zustand for state, and isomorphic-git for sync; Electron on desktop, with hand-written CSS instead of a UI framework.

## License

[MIT](LICENSE) © 2026 Glimnote contributors

## Project layout

```
src/            UI, editor, state, and local repository logic
  components/   three-column layout, command palette, settings, editor, preview
  lib/          storage adapters, note repository, Git sync, search, import/export
  styles/       design tokens and styles (hand-written CSS)
  store/        Zustand app state and autosave scheduling
electron/       main process and preload (windows, tray, floating panel, updates, filesystem)
mcp/            MCP service (stdio / HTTP)
docs/           screenshots used in the README
scripts/        release helper scripts
```

The Android client (Kotlin + Jetpack Compose) is maintained in its own repository. This repository does not include the `android/` directory, and it is Git-ignored.
