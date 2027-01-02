# Linzhi Zhou — personal homepage

A small bilingual static academic homepage built with plain HTML, CSS, and JavaScript for GitHub Pages. There is no build step; edit the files directly.

## Repository layout

- `index.html` / `zh/index.html` — entry redirects to the About page
- `about/`, `notes/`, `talk/`, `research/`, `links/`, `ai/` — the six sections of the site, each with an `index.html`
- `notes/note-*.html` — individual course, seminar, and summer-school pages
- `talk/talk-*.html` — individual talk pages
- `ai/hot-spots.html` — the Hot Spots Lab
- `zh/` — Chinese mirror, with the same six section folders
- `files/` — PDFs used by notes and talks
- `assets/logos/` — school emblems used on the About page
- `styles.css`, `script.js` — shared styling and theme switching
- `hot-spots.css`, `hot-spots.js` — assets for the Hot Spots Lab
- `profile.jpg` — profile image and favicon
- `.nojekyll` — publishes the repository directly with GitHub Pages

`notes/index.html` and `zh/notes/index.html` control which note pages are linked from the site. Each English note has a matching page under `zh/notes/`, and the language toggle links the pair.

## Preview locally

Run a local web server from this folder:

```powershell
python -m http.server 8000
```

Then visit `http://localhost:8000/`.

## Publish with GitHub Pages

The site is published at <https://linzhi-zhou.github.io>.

GitHub serves a user site at `<username>.github.io` when the public repository
is named after the account's username. For the account `linzhi-zhou`, the
repository must therefore be named `linzhi-zhou.github.io`.

To publish from the account that owns the repository:

1. Create a public repository named `linzhi-zhou.github.io`.
2. Push the contents of this folder to the `main` branch.
3. In the repository, open **Settings → Pages**.
4. Choose **Deploy from a branch**, branch `main`, folder `/ (root)`, and save.
5. Wait for the Pages deployment to finish, then visit the site URL.
