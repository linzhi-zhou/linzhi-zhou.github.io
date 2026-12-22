# Linzhi Zhou — personal homepage

A small static personal homepage built for GitHub Pages, in the layout style of
[Jon Barron's academic website](https://jonbarron.info/) as adapted by
[Boshi An](https://boshi-an.github.io/).

## Files

- `index.html` — page content and structure
- `styles.css` — layout, typography, responsive design and dark theme
- `script.js` — theme switching and active section navigation
- `profile.jpg` — profile image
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

## Notes

The introductory text and contact email are based on the public GitHub profile
(<https://github.com/linzhi-zhou>). Edit `index.html` to add pronouns, a CV,
publications, or other details as they become available.
