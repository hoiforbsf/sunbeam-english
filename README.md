# Gospel Attract — attract.sunbeamspirit.com

Static site built with Astro, search by Pagefind, deployed to GitHub Pages by `.github/workflows/deploy.yml`.
Same code as the Chinese site (`..\sunbeam-chinese`); only `site.config.mjs`, the English UI labels and the content differ.
Day-to-day work: see `CLAUDE.md` (for Claude) and `docs/OWNER-GUIDE.md` (for the owner).

## Commands (Windows PowerShell or any shell)

| Command | What it does |
|---|---|
| `npm ci` | Install the exact tool versions from `package-lock.json`. |
| `npm run new-post` / `add-sermon` / `add-photos` / `remove-item` | Add or remove content (options: see the top of each file in `scripts/`, or `CLAUDE.md`). |
| `npm run preview` | Local preview at http://localhost:4321; audio is served from `..\work\media\eng`. |
| `npm run check` | Build + validator (what GitHub runs before deploying). |
| `npm run upload-audio` | Upload audio that is not on R2 yet (`-- --dry-run` sends nothing). Keys in `..\.env`, never in the repo. |
| `npm run publish` / `undo-last-publish` | Summary + check; commit and push only with `-- --confirmed` after the owner says so. Undo = new revert commit. |
| `npm run build` / `npm run validate` | The two halves of `check` (GitHub Actions runs these). |
| `npm run prepare-content -- --overwrite` | One-time import from `..\work\export\eng` + `..\work\media\eng`. Erases later additions; refuses without `--overwrite`. |

## Where things are

- `site.config.mjs` — address, name, `lang: 'en'`, audio base URL (`https://media.sunbeamspirit.com/eng`, R2 key `eng/audio/...`), contact email, hero photo, old host names.
- `src/content/items/<id>.json` — one file per article/page/sermon/gallery; `body` is clean HTML. Schema: `src/content.config.ts`.
- `src/pages/[...path].astro` — every item at its new path (`/YYYY/MM/slug/`, page paths, `/sermons/slug/`, `/gallery/slug/`).
- `public/old-links.json` — the old plain WordPress links (`?p=`, `?page_id=`, `?sermons=`, `?gallery=`, `?attachment_id=`);
  the home page script redirects only to entries in this map.
- `public/media/` — images (WebP), PDFs, QR code. Audio is NOT in the repo (Cloudflare R2).
- `public/site.css` — design B Morning Light (see `..\DESIGN.md`), Latin system fonts first.

## Rules

Never change the authors' words. No secrets in this repo.
For testing on `<user>.github.io/<repo>/`, set the repository variable `BASE_PATH` to `/<repo>/`; remove it for the real domain.
