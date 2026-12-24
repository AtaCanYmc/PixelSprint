# Changelog

## [1.4.1](https://github.com/AtaCanYmc/PixelSprint/compare/v1.4.0...v1.4.1) (2026-12-24)


### Bug Fixes

* **sync:** hand over at once when the first device closes its tab ([#79](https://github.com/AtaCanYmc/PixelSprint/issues/79)) ([513f0aa](https://github.com/AtaCanYmc/PixelSprint/commit/513f0aa0d828aab1d426b2589309225fb1f9bde6))

## [1.4.0](https://github.com/AtaCanYmc/PixelSprint/compare/v1.3.0...v1.4.0) (2026-12-24)


### Features

* **site:** add project page and refresh documentation ([#75](https://github.com/AtaCanYmc/PixelSprint/issues/75)) ([a5291d5](https://github.com/AtaCanYmc/PixelSprint/commit/a5291d56e6e98094938d70f297b26f953342100f))
* **ui:** modernize web platform primitives, OKLCH tokens, and docs ([383c049](https://github.com/AtaCanYmc/PixelSprint/commit/383c04933041262cdf4d01be0bd71afd792adc4c))


### Bug Fixes

* **security:** sanitize export outputs, validate P2P payloads, and patch dependencies ([23ca413](https://github.com/AtaCanYmc/PixelSprint/commit/23ca413d51be9aedfc5872eeb071473e2fd8cddd))
* **session:** give every visitor their own demo session ([466c0b0](https://github.com/AtaCanYmc/PixelSprint/commit/466c0b05daea50f54a843bd1d0f132a120db3318))
* **sync:** deliver the full board to late joiners and relay guest events ([#76](https://github.com/AtaCanYmc/PixelSprint/issues/76)) ([466c0b0](https://github.com/AtaCanYmc/PixelSprint/commit/466c0b05daea50f54a843bd1d0f132a120db3318))
* **sync:** recover when the hub closes, reloads or crashes ([#77](https://github.com/AtaCanYmc/PixelSprint/issues/77)) ([f5da367](https://github.com/AtaCanYmc/PixelSprint/commit/f5da36791c9aed4f98bf194f3549d1c5e3f1fc5b))

## [1.3.0](https://github.com/AtaCanYmc/PixelSprint/compare/v1.2.0...v1.3.0) (2026-08-26)

### Features

- add button labels toggle functionality for improved UI accessibility ([fa76c60](https://github.com/AtaCanYmc/PixelSprint/commit/fa76c60cff5c77db457f47d00365980b7a88eb7f))
- add card reveal/mask functionality for session host with UI updates ([d2ca113](https://github.com/AtaCanYmc/PixelSprint/commit/d2ca1134ec1774c691626d7537706cbb241dab7b))
- add email report functionality with localization support ([b5c4800](https://github.com/AtaCanYmc/PixelSprint/commit/b5c4800866ad8da89f17d3c6289317df98a7b8e0))
- implement retro timer functionality with UI controls and localization support ([8b1a495](https://github.com/AtaCanYmc/PixelSprint/commit/8b1a495039d3033d0b395e4f871a7ed6862d262f))
- improve XML export formatting and streamline email report generation ([62b111e](https://github.com/AtaCanYmc/PixelSprint/commit/62b111eac597dde7fdc243558d966636ec8e68ce))
- remove emoji from button labels for consistency in localization ([53b9472](https://github.com/AtaCanYmc/PixelSprint/commit/53b94729fb7ef919d7455cc09c79664a9bfce72c))
- remove emoji from email button label for localization consistency ([f5eff15](https://github.com/AtaCanYmc/PixelSprint/commit/f5eff150c69a487bbc2ced35ceced539263f4865))
- remove unused close button elements from modals for cleaner UI ([9fcd113](https://github.com/AtaCanYmc/PixelSprint/commit/9fcd11311acd9fdd89647a4c8dc4daf1c5a88b96))
- restrict card and session management actions to session host only ([b0cd926](https://github.com/AtaCanYmc/PixelSprint/commit/b0cd926062a8d832bd7ef37ec9e76b467cd322c2))

## [1.2.0](https://github.com/AtaCanYmc/PixelSprint/compare/v1.1.0...v1.2.0) (2026-08-24)

### Features

- add AI Prompt Generator component for retrospective analysis with localization support ([5b9043d](https://github.com/AtaCanYmc/PixelSprint/commit/5b9043dce76d2f12e0cce4d18b42b80115d69937))
- implement mobile PWA installation guide modal and enhance dashboard responsiveness ([8d5b167](https://github.com/AtaCanYmc/PixelSprint/commit/8d5b1674379be093800031e62a6f6fcca978b0d9))

### Bug Fixes

- update repository URL in README for accurate cloning instructions ([d1fe0b3](https://github.com/AtaCanYmc/PixelSprint/commit/d1fe0b32f01b092a181e1b956e8d30de4c14af99))

## [1.1.0](https://github.com/AtaCanYmc/PixelSprint/compare/v1.0.0...v1.1.0) (2026-08-22)

### Features

- add support for downloading reports in DOCX and PDF formats, update UI elements accordingly ([c17df55](https://github.com/AtaCanYmc/PixelSprint/commit/c17df55613e9ef643c2bd294fcbe2bed475ca797))
- enhance i18n support in modals and update UI elements for better accessibility ([10a36bc](https://github.com/AtaCanYmc/PixelSprint/commit/10a36bc977758fd4400d783a7184975ee8b29fa0))

### Bug Fixes

- update logo file extension from PNG to JPEG in README ([ff2bc2d](https://github.com/AtaCanYmc/PixelSprint/commit/ff2bc2d5fc53b597b037dc978dbbc3ed7240d9ca))

## 1.0.0 (2026-08-22)

### Features

- add initial project structure with CI configuration, code of conduct, and documentation ([28e5020](https://github.com/AtaCanYmc/PixelSprint/commit/28e5020d148c853d04c8a404705eaccba075a16f))
- add Prettier configuration and lint-staged setup for code formatting ([3b88d41](https://github.com/AtaCanYmc/PixelSprint/commit/3b88d41195c2a9557a4cc1c6288a0299350ac8db))
- add theme toggle functionality and update UI for light/dark mode ([ff71902](https://github.com/AtaCanYmc/PixelSprint/commit/ff719024cf0fe8ac350525082d6b114604fd1b33))
- enhance mobile responsiveness with improved layout and styling adjustments ([a58ece7](https://github.com/AtaCanYmc/PixelSprint/commit/a58ece7936c6f05387d4369e5d7a146a32f4180d))
- implement internationalization (i18n) support across components and update UI texts ([e4acc94](https://github.com/AtaCanYmc/PixelSprint/commit/e4acc942fccffc91963ed5f7527601d6e5c5245c))
- implement real-time synchronization and network status indicator ([2f32119](https://github.com/AtaCanYmc/PixelSprint/commit/2f32119e8bdd8f317ee6aa35d0fe3f57479a4b41))
- implement user voting system with persistent state and UI updates ([c59d841](https://github.com/AtaCanYmc/PixelSprint/commit/c59d8413ac491bdfce39be7cb787dcfa0d3828a2))
- integrate PeerJS for WebRTC-based real-time synchronization ([19cc007](https://github.com/AtaCanYmc/PixelSprint/commit/19cc0074800a9804d35f288fa49c8d772dfc3130))
- update CI and deployment configurations, upgrade TypeScript and related dependencies ([538a101](https://github.com/AtaCanYmc/PixelSprint/commit/538a1011b70f5f538d349ebed2960d3993ae18a7))
- upgrade TypeScript to version 5.9.3 and update related dependencies ([0da58ac](https://github.com/AtaCanYmc/PixelSprint/commit/0da58ace9e4788676e6fddd5d3482513d4b60b45))
