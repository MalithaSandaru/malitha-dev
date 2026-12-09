# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Personal portfolio site for malitha.dev. Astro 7 (static output) + Tailwind CSS v4. Requires Node >= 22.12. The build output (`dist/`) is served by Nginx on a self-hosted VPS; there is no deploy script or CI in this repo.

## Development

`astro` is not installed globally, so run it through `npx`. On a fresh checkout, run `npm install` first; without `node_modules`, scripts fail with `astro: command not found`.

When starting the dev server, use background mode:

```
npx astro dev --background
```

Manage the background server with `npx astro dev stop`, `npx astro dev status`, and `npx astro dev logs`.

- `npm run build`: production static build to `dist/`. There is no linter, type-check script, or test suite, so a clean build is the main check.
- `npm run preview`: serve the built `dist/` locally.

## Architecture

- **Pages** (`src/pages/`): `index.astro` (home) and `shelf.astro` (served at `/shelf`, but titled "Inputs" in the UI). Content is hardcoded: the shelf lists are plain arrays in the page frontmatter, not content collections. To add or remove an item, edit those arrays.
- **Layout** (`src/layouts/Layout.astro`): the only layout. It owns all `<head>` metadata: canonical URL, OpenGraph/Twitter tags (built from `site` in `astro.config.mjs` plus `title`/`description`/`image` props), and favicons. The favicon links use a `?v=N` cache-busting query, so bump it when you replace `public/favicon.*`. The OG image is the square `favicon.png`, and the declared 1060×1060 size must match it.
- **Dark mode**: class-based. `global.css` defines `@custom-variant dark (&:where(.dark, .dark *))`. The inline script in `Layout.astro` sets `.dark` on `<html>` before paint from `localStorage.theme`, falling back to `prefers-color-scheme`, and follows live device changes when no override is stored. `src/components/ThemeToggle.astro` flips the theme. It clears the override when the choice matches the device and fires a `themechange` event on `document`.
- **Styling**: Tailwind v4 through `@tailwindcss/vite`. There is no `tailwind.config`; tokens live in the `@theme` block in `src/styles/global.css`:
  - Colours: `canvas`/`canvas-2`/`ink` for light and `obsidian`/`obsidian-2`/`ink-dark` for dark. Use these instead of pure black/white or `zinc-50`/`zinc-950` extremes.
  - Motion: the `ease-calm` curve and a 180ms default transition, so don't add per-element `duration-*`/`ease-*`.
  - The `animate-breathe` keyframe.
  - The base layer also defines the global `:focus-visible` ring and the reduced-motion rules.
  - Known issue: the Google Fonts `@import url(...)` comes after `@import "tailwindcss"`. PostCSS warns about it and the build drops it, so Inter and JetBrains Mono never load and the site renders in the system font. Moving that line above the Tailwind import fixes it, but it changes the visible typography, so only do it when asked.
- **Visual language**: inline utility classes throughout. A zinc palette for muted text, a `max-w-2xl` centred column, small uppercase `font-mono` labels, and 1px hairline borders (`border-black/[0.07] dark:border-white/[0.07]`, `0.14` on hover). External links use `target="_blank" rel="noopener noreferrer"` and a `↗` suffix.
- **Unused starter files**: `src/components/Welcome.astro`, `src/assets/astro.svg`, and `src/assets/background.svg` are leftovers from the Astro template and nothing imports them. `AGENTS.md` is a stale copy of the original Astro starter notes; this file is the source of truth.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)
