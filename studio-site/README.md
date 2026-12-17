# kr0 Game Studio site

> **Moved here from `kr0-llc/blackletter-chronos` on 2026-12-17** (its history stays there, under `studio-site/`). Before the first deploy from this repo: set the repo variables `GCP_WIF_PROVIDER`, `GCP_DEPLOY_SA` (and `RUNNER_LABEL` for a self-hosted runner), and let the Workload Identity provider accept `kr0-llc/kr0-game-studio` (its attribute condition names the old repo).

The studio website: a home page, one design brief per game (Metr0niks, Dropfront, Dual Tech, Blackletter) and the Ways of Working page.

Live: https://storage.googleapis.com/kr0-game-studio-site/index.html

## How it deploys

Any push to `main` that touches `studio-site/` runs `.github/workflows/deploy-studio-site.yml` on the same runner as CI (the self-hosted runner when `RUNNER_LABEL` is set):

1. `npm run build` wraps `src/index.html` into `dist/index.html`, copies `src/ways-of-working.md` and `static/`, and renders a PDF of each game page into `dist/pdf/`. If Chromium can't start on the runner, the committed PDFs in `static/pdf/` ship instead.
2. The job signs in to Google Cloud with the deploy's Workload Identity Federation (`GCP_WIF_PROVIDER`, `GCP_DEPLOY_SA`).
3. `gcloud storage rsync` uploads `dist/` to `gs://kr0-game-studio-site` in project `kr0-home`.

Pull requests build the site and keep it as a workflow artifact, but don't deploy.

### One-time setup

The deploy service account lives in `blackletter-kr0nos-dev`, and the bucket is in `kr0-home`. Grant it write access to that one bucket:

```
gcloud storage buckets add-iam-policy-binding gs://kr0-game-studio-site \
  --member=serviceAccount:github-deployer@blackletter-kr0nos-dev.iam.gserviceaccount.com \
  --role=roles/storage.objectAdmin \
  --project=kr0-home --account=kelvin.jro@gmail.com
```

## Editing

- Page content, styles and diagrams: `src/index.html`. Views are `#home`, `#metr0niks`, `#dropfront`, `#dual-tech`, `#blackletter` and `#ways`.
- Ways of Working document: `src/ways-of-working.md`.
- After changing a game page, run `npm run build` locally and copy `dist/pdf/*.pdf` to `static/pdf/` so the fallback PDFs stay current.

## Local build

```
cd studio-site
npm ci
npx playwright install chromium
npm run build        # or: npm run build:fast  (skips PDF rendering)
npm run serve        # http://localhost:8080
```
