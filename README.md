<div align="center">

<img src=".github/screenshots/logo.jpeg" alt="PixelSprint" width="560">

Anonymous sprint retrospectives in the browser. No account, no application server, and a Windows 95 desktop.

[**Open the app**](https://atacanymc.com.tr/PixelSprint/) · [Project page](https://atacanymc.com.tr/PixelSprint/about.html) · [Facilitator guide](docs/facilitator-guide.md) · [Developer docs](docs/README.md)

[![Version](https://img.shields.io/badge/version-v1.3.0-blue.svg)](https://github.com/AtaCanYmc/PixelSprint/releases) <!-- x-release-please-version -->
[![CI](https://github.com/AtaCanYmc/PixelSprint/actions/workflows/ci.yml/badge.svg)](https://github.com/AtaCanYmc/PixelSprint/actions/workflows/ci.yml)
[![Deploy](https://github.com/AtaCanYmc/PixelSprint/actions/workflows/deploy.yml/badge.svg)](https://github.com/AtaCanYmc/PixelSprint/actions/workflows/deploy.yml)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/screenshots/board-dark.webp">
  <img src=".github/screenshots/board-light.webp" alt="Retro board with three columns of anonymous cards, vote counts and a timer">
</picture>

## Overview

PixelSprint is a retro board for software teams. One person creates a session and shares the link. Everyone else opens it and adds cards. Each card gets a random codename such as `FloppyDisk-95#404`, and the app never asks who wrote it.

Cards, sessions, votes and timer state live in `localStorage`. Browsers exchange events through `BroadcastChannel` for local tabs and PeerJS WebRTC data channels for other devices.

## Table of Contents

- [Run a Retro](#run-a-retro)
- [Known Limitations](#known-limitations)
- [Quick Start](#quick-start)
- [Scripts](#scripts)
- [Features](#features)
- [Architecture](#architecture)
- [Project Layout](#project-layout)
- [Documentation](#documentation)
- [FAQ](#faq)
- [Contributing](#contributing)
- [License](#license)

## Run a Retro

1. [Open the app](https://atacanymc.com.tr/PixelSprint/) and create a session.
2. Share the link or QR code, so others can join at any time.
3. Start the timer and write cards. They stay masked until the host reveals them.
4. Reveal, vote and agree on action items.
5. Export the board from the host browser.

|                    Session dashboard                     |                  Export report                   |
| :------------------------------------------------------: | :----------------------------------------------: |
| ![Session dashboard](.github/screenshots/dashboard.webp) | ![Export modal](.github/screenshots/export.webp) |

The [facilitator guide](docs/facilitator-guide.md) covers each step and common problems.

## Known Limitations

These apply to sessions that span more than one browser.

- **Sync can pause when a device leaves.** The first device online connects the others. If it closes, another one takes over within seconds. If it crashes or goes to sleep, that takes about 16 seconds.
- **Votes can be lost.** This can happen when two people vote on the same card at the same moment, or when someone votes during such a pause.
- **Access control is the link.** Anyone who has it can join, and host checks run client-side.

Details are in [docs/sync-protocol.md](docs/sync-protocol.md#known-limitations) and [SECURITY.md](SECURITY.md).

## Quick Start

Requires Node.js 20 or later. CI runs on Node 20.

```bash
git clone https://github.com/AtaCanYmc/PixelSprint.git
cd PixelSprint
npm ci
npm run dev
```

Vite prints the local URL, `http://localhost:5173` by default. Open it in two tabs to see live sync.

No environment variables are required.

## Scripts

| Command               | Action                                                                                |
| :-------------------- | :------------------------------------------------------------------------------------ |
| `npm run dev`         | Start the Vite dev server with HMR.                                                   |
| `npm run build`       | Type-check with `tsc`, then emit the production bundle and service worker to `dist/`. |
| `npm run preview`     | Serve `dist/` locally to test the PWA build.                                          |
| `npm run check-types` | Run `tsc --noEmit`.                                                                   |
| `npm run format`      | Run Prettier across the repository.                                                   |

A Husky `pre-commit` hook runs `lint-staged`, which formats staged files with Prettier.

## Features

| Area         | Behavior                                                                                                                                 |
| :----------- | :--------------------------------------------------------------------------------------------------------------------------------------- |
| Columns      | Went Well, Needs Improvement, Action Items.                                                                                              |
| Voting       | One upvote or downvote per device per card.                                                                                              |
| Session host | The device that creates a session can move, delete and clear cards, mask or reveal cards, and run the timer.                             |
| Card masking | Sessions start masked for silent writing. The host reveals or hides card text for everyone.                                              |
| Timer        | Host sets 3, 5, 10 or 15 minutes, can pause, resume, extend by 2 or 5 minutes, or reset. When it expires, participants cannot add cards. |
| Sharing      | QR code and direct link built from `#session=<id>`.                                                                                      |
| Export       | `.txt`, `.csv` with UTF-8 BOM, `.xlsx` as SpreadsheetML, `.docx`, `.pdf` via print, clipboard copy, and email through `mailto:`.         |
| AI prompt    | Builds a prompt from the board for ChatGPT, Claude or Gemini. Nothing is sent automatically.                                             |
| UI           | Light and dark themes, emoji-only or labeled buttons, Web Audio sound effects.                                                           |
| Languages    | Turkish, English, French.                                                                                                                |
| Offline      | Workbox service worker precaches the app shell.                                                                                          |

Details are in [docs/features.md](docs/features.md).

## Architecture

```mermaid
flowchart LR
    UI["Components<br/>src/components"] -->|actions| Store["RetroStore<br/>src/core/store.ts"]
    Store -->|subscribe| UI
    Store <--> LS[("localStorage")]
    Store <-->|RealtimeMessage| Sync["RealtimeSyncEngine<br/>src/core/sync.ts"]
    Sync <--> BC["BroadcastChannel<br/>same browser"]
    Sync <--> P2P["PeerJS WebRTC<br/>other devices"]
```

See [docs/architecture.md](docs/architecture.md) and [docs/sync-protocol.md](docs/sync-protocol.md).

## Project Layout

```text
PixelSprint/
├── index.html              # App shell, native <dialog> modals, Start Menu markup
├── about.html              # Project page published next to the app
├── vite.config.ts          # Vite and vite-plugin-pwa config
├── Makefile                # Make targets for install, dev, build, check, format
├── DESIGN.md               # Locked OKLCH design system and accessibility tokens
├── public/                 # Icons and social preview image
├── docs/                   # Facilitator guide and developer documentation
└── src/
    ├── main.ts             # Bootstraps core services and components
    ├── components/         # UI controllers: board, dashboard, modal, export, share, timer, aiPrompt, taskbar
    ├── core/               # store, sync, theme, audio, pwa
    ├── i18n/               # Translator and TR/EN/FR locale tables
    ├── types/              # Shared TypeScript interfaces
    ├── utils/              # Constants and helpers
    └── css/                # Win95, board, responsive, theme variables and project page
```

## Documentation

| Document                                               | Content                                           |
| :----------------------------------------------------- | :------------------------------------------------ |
| [docs/facilitator-guide.md](docs/facilitator-guide.md) | Running a retro and troubleshooting.              |
| [docs/architecture.md](docs/architecture.md)           | Module responsibilities and data flow.            |
| [docs/sync-protocol.md](docs/sync-protocol.md)         | Realtime transports and event types.              |
| [docs/features.md](docs/features.md)                   | Host permissions, timer, masking, export formats. |
| [docs/i18n.md](docs/i18n.md)                           | Adding or changing translations.                  |
| [docs/storage.md](docs/storage.md)                     | `localStorage` keys and data shapes.              |
| [docs/deployment.md](docs/deployment.md)               | GitHub Pages pipeline and release flow.           |
| [DESIGN.md](DESIGN.md)                                 | OKLCH token palette, spacing, and dialog spec.    |

## FAQ

**Does any data leave the browser?**
Card events travel peer to peer over WebRTC. PeerJS uses its public broker at `0.peerjs.com` to exchange connection offers, so the broker sees peer IDs derived from the session ID. Card content does not pass through it.

**Is the host role secure?**
No. Host status is a list of session IDs stored in the creating browser. It prevents accidental edits, not a determined participant. See [SECURITY.md](SECURITY.md).

**Why does a new device show an empty board?**
It has not connected to the other devices. Check that the session ID matches and that another device has the board open. The app keeps retrying by itself. Some networks block WebRTC.

**Can I use my own signaling or relay server?**
The sync engine reads an optional WebSocket URL from the `pixelsprint_ws_server_url` key in `localStorage`. There is no bundled server.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md). Commits follow Conventional Commits, and releases are cut by release-please.

## License

[Apache License 2.0](LICENSE).
