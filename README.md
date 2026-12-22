# Linzhi Zhou — personal homepage

A small static personal homepage built for GitHub Pages, in the layout style of
[Jon Barron's academic website](https://jonbarron.info/) as adapted by
[Boshi An](https://boshi-an.github.io/). The four main navigation entries point
to separate pages, following the multi-page structure of the Google Sites
homepage of Jin Woo Jang.

## Pages

- `index.html` — redirects the site root to the About page
- `about.html` — About me and views on AI
- `notes.html` — course list, one linked line per course
- `research.html` — intentionally empty
- `links.html` — links collected from Yijie Miao's Links page
- `note-*.html` — one page per course; each provides course information and
  links to the original notes on 73Dsi's site

## Files

- `styles.css` — layout, typography, responsive design and dark theme
- `script.js` — theme switching
- `profile.jpg` — profile image
- `.nojekyll` — publishes the files directly without Jekyll processing

## Content sources

- About text and the AI viewpoint are adapted from
  [73Dsi](https://73dsi.github.io/).
- Course information and notes links are adapted from
  [73Dsi's course page](https://73dsi.github.io/notes.html). Full notes open on
  73Dsi's site and are credited there.
- Links on `links.html` come from
  [Yijie Miao's Links section](https://yijiemiao.github.io/profile.html#links).
- The multi-page navigation follows the example of
  [Jin Woo Jang](https://sites.google.com/view/jangjinw/about?authuser=0).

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
