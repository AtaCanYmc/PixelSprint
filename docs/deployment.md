[← Back to Docs](README.md)

# Deployment and Releases

## Pipelines

| Workflow                                      | Trigger                 | Steps                                                                                                            |
| :-------------------------------------------- | :---------------------- | :--------------------------------------------------------------------------------------------------------------- |
| `.github/workflows/ci.yml`                    | Pull request to `main`  | `npm ci`, `npm run build`.                                                                                       |
| `.github/workflows/deploy.yml`                | Push to `main`, manual  | Build, upload `dist/`, deploy to GitHub Pages.                                                                   |
| `.github/workflows/release-please.yml`        | Push to `main`          | Opens or updates a release PR from Conventional Commits. Merging it tags the release and updates `CHANGELOG.md`. |
| `.github/workflows/dependabot-auto-merge.yml` | Dependabot pull request | Approves non-major updates and enables auto-merge.                                                               |
| `.github/dependabot.yml`                      | Schedule                | Dependency and action update PRs.                                                                                |

## Published Pages

| Source       | URL                                               | Purpose           |
| :----------- | :------------------------------------------------ | :---------------- |
| `index.html` | <https://atacanymc.com.tr/PixelSprint/>           | The app.          |
| `about.html` | <https://atacanymc.com.tr/PixelSprint/about.html> | The project page. |

The app stays at the root so existing `#session=<id>` links and installed PWAs keep working. Both pages are Vite entry points listed in `vite.config.ts`. `https://atacanymc.github.io/PixelSprint/` redirects to the custom domain.

`vite-plugin-pwa` generates `manifest.webmanifest`. Edit the manifest in `vite.config.ts`, not in `public/`.

Canonical and Open Graph URLs in both HTML files are absolute. Change them if you host a fork.

## Base Path

`vite.config.ts` sets `base: './'`. Asset URLs are relative, so the same build works at a domain root or under `/PixelSprint/` on GitHub Pages.

## Self-Hosting

`dist/` is static. Serve it from any static host over HTTPS. Service workers and WebRTC require a secure context, except on `localhost`.

```bash
npm ci
npm run build
npx vite preview
```

## Release Flow

![A commit on main runs deploy.yml, which publishes GitHub Pages. A feat or fix commit also updates the release-please PR, and merging that creates the tag and changelog entry.](diagrams/release-flow.svg)
