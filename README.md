# Linzhi Zhou — personal homepage

A small static personal homepage built with plain HTML and CSS for GitHub Pages.

## Pages

- `index.html` — redirects the site root to the About page
- `about.html` — About me and education
- `ai.html` — my views on AI
- `notes.html` — mathematics notes split into Courses, Seminars, and Summer/Winter Schools
- `note-*.html` — one page per mathematics course, with a blank course-information and notes template
- `talk.html` — invited talks
- `talk-*.html` — talk and seminar detail pages
- `research.html` — intentionally empty
- `links.html` — contact information and external links
- `zh/` — Chinese version of the site, linked from the language button

## Files

- `styles.css` — layout, typography, responsive design and dark theme
- `script.js` — theme switching with localized labels
- `profile.jpg` — profile image
- `files/` — PDFs used by notes and talks
- `assets/logos/` — school emblems
- `.nojekyll` — publishes the files directly without Jekyll processing

## Preview locally

Open `index.html` in a browser, or run a local web server from this folder:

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
