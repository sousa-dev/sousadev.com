# Sousa Dev

Sousa Dev is a software engineering company founded by Henrique Sousa in Ponta Delgada, Azores, working globally. We deliver development, deployment, hosting and management with direct access to the lead engineer.

This repository holds the rebuilt company website: an Astro static site in `src/` and `public/`, rendered in English at `/` and Portuguese at `/pt/`. The legacy site (`index.html`, `assets/`, `vendor/`) is still in the repository root but is no longer served. The new site is live at <https://sousadev.com> on the self-hosted machine described under [Deployment](#deployment), and every push to `main` deploys automatically.

## Start here

1. [AGENTS.md](AGENTS.md) for project rules and source precedence.
2. The [handoff audit](docs/brand-revamp/AUDIT.md) for the brand direction, the asset map, the conflicts found in the supplied package and how each one was resolved in the build.
3. The [implementation plan](docs/brand-revamp/IMPLEMENTATION.md) for task status, component contracts and acceptance checks.
4. The [launch checklist](docs/brand-revamp/LAUNCH.md) for what is still missing before this can go live.

## Commands

Node 22.23.4+ (required by Astro 7.4.6 and later; the `astro` CLI refuses to run on older Node 22 releases). Install once with `npm install`.

| Command | What it does |
| --- | --- |
| `npm run dev` | Astro dev server on <http://localhost:4321> |
| `npm run build` | Copies fonts, builds to `dist/`, preserves the legacy legal URLs |
| `npm run preview` | Serves the built `dist/` |
| `npm run check` | `astro check`: types, props and content collections |
| `npm run check:tokens` | Regenerates `src/styles/tokens.json` from the CSS sheet, enforces the 12px text floor and catches undefined custom properties |
| `npm run check:content` | EN/PT dictionary parity, service and product contracts, product data against the handoff |
| `npm run check:copy` | Copy rules: no em dashes, no response-time or team-size claims, no placeholder identity or media |
| `npm run logos` | Normalises `assets/companies/` into the Paper silhouettes in `src/assets/companies/` used by the logo strip |
| `npm run check:output` | Post-build: routes, one h1, canonical/hreflang, JSON-LD, CTA on every page, preserved legal URLs, social images, byte budgets |
| `npm run check:handoff` | `python3 scripts/audit_handoff.py`, validates the original package in `lda/` |
| `npm run test:server` | Unit tests for the proposal endpoint: validation, honeypot, rate limit, unconfigured provider, no-JS HTML answer, escaping |
| `npm run verify` | Tokens, content, copy, types, endpoint tests, build, output and blog hub checks in one pass |
| `npm run test:hub` | Builds the site with posts from a mock blog hub into `reports/hub-dist` and checks the result (part of `verify`). `DIST_DIR=reports/hub-dist npm run test:a11y` scans that build |
| `npm run blog:sync` | Copies the posts from the blog hub by hand (see "Posts from the blog hub") |
| `npm run test:browser` | Functional checks in Chromium: mobile nav, language switch, ProjectFlow, filters, form states, no-JS behaviour, responsive overflow |
| `npm run test:a11y` | axe-core across every route, both languages, at 1440 and 390, plus interaction states. Writes `reports/axe.json` |
| `npm run test:lighthouse` | Lighthouse mobile on four pages against the built output. Writes `reports/lighthouse-*.json` |
| `npm run fonts` | Copies the licensed WOFF2 files into `public/fonts/` and regenerates `src/styles/fonts.css` (also runs as part of `build`) |
| `npm run og` | Regenerates the social images in `public/og/` |
| `npm run shots` | Re-captures each product's landing page into `public/images/products/` |

The browser-based commands need Chromium. `npx playwright install chromium` provides it; on a machine without the system libraries, point `EXTRA_LIB_PATH` at a directory containing them.

## Editing content

No component changes are needed for routine content work.

- **Products**: `src/content/products.json`. Name, URL, domain, `status` (`live`, `coming-soon` or `in-development`) and a description per language. Every product count on the site is derived from this file. The `image` and `alt` fields point at the card screenshot; `npm run shots` re-captures every product from the live URLs in this file.
- **Services**: `src/content/services.json`. One record per service, used by both the homepage cards and the expanded `/services` sections.
- **Blog articles**: copy `src/content/blog/_example.md` to `src/content/blog/en/<slug>.md` (or `pt/`), fill in the frontmatter and write. Two files sharing a `translationKey` become translations of each other; an article with no translation does not advertise a language it does not have. The blog lives at `/blog` and `/pt/blog`, linked from the footer, and shows an empty state until the first article exists. **After adding an article, run `npm run build && npm run og`, then rebuild, and commit the new image in `public/og/`.** The generator draws a branded card from the article title; `npm run check:output` fails while that card is missing. Only set `ogImage` in the frontmatter to use a real image of your own, already in `public/`.
- **Vibe code audit page**: `/vibe-code-audit` and `/pt/vibe-code-audit`. The copy is under `audit` in both dictionaries. The founder photo is the first image in `src/assets/founder/` (see the README there); with none, the section is text only. To add online booking, set `AUDIT_BOOKING_URL` in `src/lib/audit.ts` to the booking page and a "Book a call" button appears in the pricing section.
- **Free guide**: `/vibe-code/before-you-launch`, English only. `src/content/guide.json`, `before-you-launch.pdf` and `ai-agent.md` (both in `public/vibe-code/before-you-launch/`) are generated in the private `vibe-code-audit-showcase` repository (`node report/build/build.mjs`, output in `report/dist/`). Change the text there, build, and copy the three files here together, so the page, the PDF and the agent file always say the same.
- **Issuing a certificate**: add a record to `src/content/certifications.json` and push. `{ "id": "SD-2026-7K3F", "system": "Product name", "domain": "example.com", "issued": "2026-12-01", "status": "valid" }`. The ID is `SD-<year>-<four letters or digits>`, upper case; pick the last four at random and never reuse one. The build then creates the certificate page at `/verify/sd-2026-7k3f` (and `/pt/verify/...`) and the badge at `/verify/sd-2026-7k3f/badge.svg` (`/pt/...` for the Portuguese badge). Give the client the badge wrapped in a link to the certificate page: `<a href="https://sousadev.com/verify/sd-2026-7k3f"><img src="https://sousadev.com/verify/sd-2026-7k3f/badge.svg" alt="Sousa Dev Certified, certificate SD-2026-7K3F" width="480" height="160"></a>`. To withdraw a certificate, set `status` to `revoked`: its page stays and says so, and its badge file disappears. Never delete a record or issue one for a system that has not passed the audit.
- **UI strings**: `src/i18n/en.json` and `src/i18n/pt.json`. Both files must keep the same key shape, which `npm run check:content` enforces.
- **Language detection**: EN lives at `/`, PT at `/pt/`. A browser that prefers Portuguese is redirected from an EN page to its PT equivalent by a small inline script in `src/layouts/Base.astro`; a choice made with the language switch is remembered in `localStorage` (`sd-lang`) and overrides it. PT pages never redirect, and nothing redirects without JavaScript.
- **Company logos**: drop the original artwork into `assets/companies/` and it appears in the strip under the hero; delete it and it goes. The build regenerates the strip, so no extra command is needed, though `npm run logos` refreshes it without a full build. The strip follows the directory's own alphabetical order, so prefix file names with a number to control it (`1-acme.png` before `2-globex.png`) and unprefixed files sort after the numbered ones. That is a string sort, so past nine logos pad the prefix (`01-`, `02-`), or `10-` lands between `1-` and `2-`. Give each file a display name in `src/content/client-logos.json`, keyed by the generated name, which is the original file name slugified (`My Logo.JPG` becomes `my-logo.png`). The script reduces each logo to a single Paper-coloured silhouette in `src/assets/companies/`, which is what makes a set of mixed transparent and white-backed artwork read as one row on the dark background, and Astro then converts those to WebP at the size the strip renders. Both directories are committed. `src/content/client-logos.json` maps a file name to the company name and to what the relationship actually is, and a file with no entry falls back to a name derived from its file name. The row is hidden entirely below four logos, and its label says "partners and collaborations", not "trusted by", because the set is a mix of research partners, conferences, a hosting supplier and client work.

## Repository map

| Path | Purpose |
| --- | --- |
| `src/` | Astro application: pages, components, layouts, content, i18n, styles, route helpers |
| `public/` | Production assets: logos, favicons, loader, social images, fonts (generated) |
| `server/`, `functions/`, `api/` | Proposal form endpoint, its plain Node server (used by the self-hosted deploy) and Cloudflare Pages and Vercel adapters. Not part of the static build |
| `deploy/` | Caddy and systemd config for the self-hosted deploy, installed by `scripts/deploy.sh` |
| `scripts/` | Build helpers and the repeatable checks listed above |
| `index.html`, `assets/`, `vendor/` | Existing legacy site, still in place until cutover |
| `*-policy.html`, `terms-and-conditions.html`, `cloud-identifier-*.html` | Existing public legal documents, copied into `dist/` at the same URLs |
| `lda/` | Original company design handoff, unchanged |
| `docs/brand-revamp/` | Audit, implementation plan, launch dependencies, asset inventory |

## The proposal form

The site is static; delivery is a separate function in `server/proposal-handler.mjs`, served by a plain Node server (`server/node-server.mjs`) on the self-hosted machine, with unused adapters kept for Cloudflare Pages (`functions/api/proposal.js`) and Vercel (`api/proposal.mjs`). It validates the same contract the browser validates, checks a honeypot, rate limits per client, optionally verifies a Cloudflare Turnstile token (`PUBLIC_TURNSTILE_SITE_KEY` at build time, `TURNSTILE_SECRET_KEY` on the server), and sends through Resend when `RESEND_API_KEY`, `PROPOSAL_TO` and `PROPOSAL_FROM` are set. With no provider configured it answers 503 and the form says nothing was sent. It never reports a delivery it cannot prove, and it never logs message bodies. See `.env.example`.

## Posts from the blog hub

Posts written in the [SousaDev blog hub](https://api.sousadev.com/api/v1/blog/guide/) appear beside the articles in `src/content/blog/`. The site stays static:

1. The hub sends a signed ping to `POST /api/blog-hub/sync`. `server/blog-server.mjs` (`sousadev-blog`, 127.0.0.1:8790) checks it and copies the posts, scheduled ones included, into `/var/lib/sousadev-blog/`. Nothing from the hub is written to this repository.
2. It leaves a `rebuild` flag there. `sousadev-blog-rebuild.path` sees it and runs `scripts/auto-deploy.sh --force`.
3. The build reads the files from `BLOG_CONTENT_DIR` (`src/lib/hub.ts`) and includes only posts whose time has come. A post therefore appears a few minutes after its time, never before.

Raw HTML in a post is dropped and only http, https, mailto and relative links are kept (`src/lib/hub-markdown.ts`). A post that cannot be used is skipped with a `[blog-hub]` line in the build log. If an article of this repository has the same slug, it wins and the hub is told. `pt-PT` translations appear under `/pt/blog`; a post without one is not listed in Portuguese.

Every article, from the hub or from this repository, is also listed once live in `/sitemap.xml` (with `lastmod`), the RSS feeds `/rss.xml` and `/pt/rss.xml`, `/llms.txt` and the related articles under other posts. All of them read `getArticles()` in `src/lib/blog.ts`, and `isLive` in `src/lib/hub.ts` is the only place that decides whether an article is public yet: never list posts any other way. An article of this repository with a future `pubDate` waits too. The feeds and `/llms.txt` use existing copy from the dictionaries; `src/lib/discovery.ts` holds the shared logic.

The key is in `/etc/sousadev/blog.env` (root-only, `BLOG_HUB_KEY=...`). Without it, pings get 503. After changing it, run `sudo systemctl restart sousadev-blog`. To run a sync by hand on the server:

```bash
sudo systemd-run --pipe --wait --collect --uid=ubuntu -p EnvironmentFile=/etc/sousadev/blog.env -p WorkingDirectory=/home/ubuntu/sousadev.com -E BLOG_CONTENT_DIR=/var/lib/sousadev-blog /usr/bin/node scripts/blog-sync.mjs
```

The hub is not told when a build fails: look at `journalctl -u sousadev-blog-rebuild`. The nightly deploy tries again. Every ping publishes a release, so `scripts/deploy.sh rollback` may go back to the same commit, and the next ping deploys `main` again: to undo a bad commit, revert it on `main`.

## Deployment

The site is self-hosted on one Ubuntu machine. Caddy serves `dist/` with automatic HTTPS, redirects `www` to the apex, enforces the no-trailing-slash policy, serves `/pt/404` for unknown Portuguese paths and proxies `/api/proposal` to `server/node-server.mjs`, which runs as the `sousadev-proposal` systemd service. There is no process manager beyond systemd.

| Command | What it does |
| --- | --- |
| `scripts/deploy.sh` | `git pull --ff-only`, `npm ci`, build, `check:output`, then publish a new release |
| `scripts/deploy.sh --no-pull` | Publish the working tree as it is |
| `scripts/deploy.sh rollback` | Switch back to the previous release and delete the current one |

Deploys are automatic. `sousadev-autodeploy.timer` runs `scripts/auto-deploy.sh` a minute after each check finishes: it fetches `origin/main` and, if it moved, runs `scripts/deploy.sh`, so a push is live within about two minutes plus the build. A commit that fails to deploy leaves the live site unchanged and is not retried until the next push. `sousadev-nightly-deploy.timer` also rebuilds and redeploys every night at 03:00 Azores time, whether or not anything changed. Only one deploy runs at a time. Keep the checkout on the server clean: a local edit there makes the pull fail, and auto-deploy stops until it is removed.

Each release is copied to `/srv/sousadev/releases/<time>-<commit>` and `/srv/sousadev/current` is switched atomically; the last five are kept. If the endpoint does not answer after a switch, the script restores the previous release. `deploy/Caddyfile` and the systemd units in `deploy/` are reinstalled on every run, so edit them in the repository, never on the server.

Secrets live in `/etc/sousadev/proposal.env` (root-only, format as in `.env.example`) and are read by systemd. After changing it, run `sudo systemctl restart sousadev-proposal`.

Useful checks: `systemctl status caddy sousadev-proposal`, `systemctl list-timers 'sousadev*'`, `journalctl -u sousadev-autodeploy -u sousadev-nightly-deploy` for deploy logs, `journalctl -u caddy -f`, `journalctl -u sousadev-proposal -f`.

DNS: the `A` records for `sousadev.com` and `www.sousadev.com` point at this machine. Caddy renews the certificates itself.

## Status

The site is live. Approved photography, client logos, the final privacy text and verified legal identity are still outstanding. [LAUNCH.md](docs/brand-revamp/LAUNCH.md) tracks all of them.
