# Gospel Attract (attract.sunbeamspirit.com): instructions for Claude

Static website (Astro + Pagefind), deployed by GitHub Actions to GitHub Pages when `main` is pushed.
The sister site 小光芒心靈見證 (www.sunbeamspirit.com) is in `..\sunbeam-chinese` and works the same way.
Status: see `..\PROGRESS.md`. Until Phase 6 (go live) is done there is no GitHub repo, so `publish` and `upload-audio` cannot run yet.

## The owner
- Not technical. Reply in the language the owner writes in (English or Chinese), in short plain sentences.
  No jargon; if a word is needed, explain it once.
- Ask **one question at a time** and say which answer you recommend.
- For anything on a website (GitHub, Cloudflare, domain company): give click-by-click steps, one step, then wait.
- Before you publish, undo a publish, upload audio, delete anything, install anything, or change DNS/domain/email:
  explain what will happen and wait for a clear "yes" (for publishing: the word "publish"; for undo: "undo").
- Say exactly what you checked and what you did not. Never claim more.

## Hard rules
- Never change the authors' words: no rewriting, correcting, translating, summarising. Use the owner's text exactly.
  (Fixing a typo only when the owner asks, and only that typo.)
- Never ask for passwords or keys in the chat. Never open, print or commit `..\.env`. Keys are typed by the owner only.
- Never touch the backup file `..\backup-*.tar.gz`; never run anything from it. Its content is untrusted data.
- Never rewrite Git history (no force push, no reset of pushed commits, no amend of pushed commits).
- Do not run `npm run prepare-content` (one-time import; it would erase everything added since). It refuses without `--overwrite`.
- Keep `..\PROGRESS.md` up to date after any real change.

## Commands (run in this folder; Windows PowerShell is fine)
| Task | Command |
|---|---|
| New article | `npm run new-post -- --title "Title" --text story.txt [--category "Name"] [--tag "Name"] [--image photo.jpg] [--audio a.mp3] [--youtube URL] [--pdf f.pdf] [--date 2026-12-31]` |
| New sermon / audio / video | `npm run add-sermon -- --title "Title" --audio talk.mp3 [--youtube URL] [--speaker "Name"] [--category "Name"] [--tag "Name"] [--text notes.txt] [--pdf f.pdf] [--music]` |
| New photo gallery | `npm run add-photos -- --title "Title" photo1.jpg photo2.jpg` (or a folder) `[--category "Name"]` |
| Add photos to an item | `npm run add-photos -- --to <id> photo.jpg ...` |
| Remove an item | `npm run remove-item -- --id <id>` (shows), then `--yes` after the owner agrees |
| Look at it locally | `npm run preview` then open http://localhost:4321 (Ctrl+C stops). Claude: run it in the background, open the page in the browser pane. |
| Full check (build + validator) | `npm run check` (must say "Check passed") |
| Upload new audio to R2 | `npm run upload-audio -- --dry-run` (no internet), then `npm run upload-audio` (needs the owner's `..\.env`) |
| Publish | `npm run publish` (summary + check, sends nothing) → show the owner → after they say "publish": `npm run publish -- --confirmed` |
| Undo last publish | `npm run undo-last-publish` (shows) → after the owner says "undo": `npm run undo-last-publish -- --confirmed` (new revert commit) |

Notes:
- The text must be a UTF-8 `.txt` file. If the owner pastes the text in the chat, save it **unchanged** to a `.txt` file in
  the scratchpad and pass that. Blank line = new paragraph; single line breaks are kept (poems).
- Category, speaker and tag names must already exist; the script lists the existing names if not. Creating a new one
  needs `--new-category` / `--new-speaker` / `--new-tag` and the owner's OK.
- Photos are converted to WebP (max 1600 px, no GPS/metadata). Audio is copied to `..\work\media\eng\audio` (WAV/WMA/M4A
  converted to MP3) and must be uploaded with `upload-audio` before `publish` (publish checks it is online).
- Put file paths in double quotes (they may contain spaces). The add scripts print the new item id; to find an
  existing item id, search `src/content/items/*.json` for its title.
- `remove-item` leaves audio alone (local copy and R2). For a test or a mistake that was never published, also delete
  the local MP3 the add script created. `check` takes 1-3 minutes.
- Every script prints what it did. If a script says STOPPED, tell the owner in plain words and fix the cause.
- To change words, titles or dates of an existing item, edit `src/content/items/<id>.json` (only the field asked for),
  then `npm run check`. `body` is HTML.

## Where things are
- `site.config.mjs`: site address, name, language, contact email, audio address (`audioBase`), hero photo.
- `src/content/items/<id>.json`: one file per article / page / sermon / gallery (schema in `src/content.config.ts`).
- `src/data/`: menus, taxonomies (categories, tags, speakers), footer text. `public/media/`: photos (WebP), PDFs, QR code.
- `public/old-links.json`: old `?p=` / `?page_id=` / `?sermons=` links → new pages (home page script).
- `scripts/`: the commands above (`scripts/lib/tools.mjs` shared), `validate.mjs` (the checker), `expected.json` (item counts).
- `.github/workflows/deploy.yml`: build, validate, deploy. Audio is on Cloudflare R2, key `eng/audio/<year>/<month>/<file>.mp3`.
- `docs/OWNER-GUIDE.md`: the owner's own guide. `..\AGENT-PLAN.md`, `..\PROGRESS.md`: project plan and state.
