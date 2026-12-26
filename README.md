# Cinder themes

Palettes and themes for [Cinder](https://github.com/superwilso/Cinder), the replacement firmware UI
for Sony's NW-A50 series Walkmans. Anyone can share them here, and anyone can download them.

**[Open the site](https://superwilso.github.io/cinder-themes/)** to see every one drawn on the real
screens, by day and by night, and to download it or share your own. Nothing there needs Flint.

- A **theme** changes the look of the screens: layout, type, shapes and colours. It is a folder with a
  `theme.conf` in it. Themes need Cinder v0.5, which is not out yet.
- A **palette** changes the colours and nothing else. It is one `.palette` file, and works on
  Cinder v0.4 today.

A palette is a small text file that recolours Cinder. It sets six neutral colours for day and six
for night, and optionally an accent of its own. Layout, type and icons stay the same. Every
palette here passed the same readability rules the player applies when it loads one, so anything
you download will load.

The palettes are also listed, drawn, in [`GALLERY.md`](GALLERY.md).

## Get palettes

**From the site:** open a palette's page and press Download. The page says where it goes.

**With [Flint](https://github.com/superwilso/flint):**

1. Open Flint and go to the **Palettes** page.
2. Click **Choose…** and pick a folder for your palettes.
3. Connect the player and choose its internal memory on the **Sync** page.
4. Click **Shared palettes**. Every palette here is listed, drawn by day and by night. Type in the
   search box to narrow it: part of a name, *light*, *dark* or *accent*.
5. Click **Install** on the one you want. It goes into your folder and onto the player. Flint never
   replaces a file of the same name that you already have.
6. On the player, open **Settings ▸ Display ▸ Palette** and pick it.

**Get all** downloads every palette here into your folder instead.

**By hand:**

1. Open [`palettes/`](palettes) and download the `.palette` file you want. Click the file, then
   *Download raw file*.
2. Connect the player over USB.
3. In the root of its internal memory, make a folder called `cinder_palettes` if there isn't one.
4. Copy the file into it and unplug.
5. On the player, open **Settings ▸ Display ▸ Palette** and pick it.

## Get themes

**From the site:** open a theme's page, press Download (zip), unzip it, and copy the folder into
`cinder_themes` in the root of the player's internal memory. The page has the steps. Cinder's own
themes are already on the player: their pages say where to pick them.

**With Flint:** the **Themes** page lists every shared theme, and **Install** puts one on the player.
Flint reads [`themes/index.txt`](themes/index.txt).

## Make a palette

**With Flint:** click **Palettes ▸ New palette**. Pick a starting point (Cinder, Slate, Paper or
Sony), name it and change the colours. The preview and the player's verdict update as you type.
Then click **Save to folder**.

**By hand:**

1. Copy [`template/cinder.palette`](template/cinder.palette), which is Cinder's own colours written
   out.
2. Rename the copy. The file name is the palette's id, and `cinder` is taken.
3. Edit the colours.

The rules, and what each key colours, are in Cinder's
[`docs/PALETTES.md`](https://github.com/superwilso/Cinder/blob/main/docs/PALETTES.md). In short:

- Text has to stay readable on the background, by day and by night.
- Night colours must be dark enough for a bedside table.
- A light palette needs an accent of its own, because Cinder's six accents are made for dark
  backgrounds.

## Share a theme

- **From the site:** open the [share page](https://superwilso.github.io/cinder-themes/share/), paste
  your `theme.conf` or drop the file on it, tick the licence box and press Continue on GitHub. It
  opens this repository's form with the file filled in. Submit it.
- **Without the site:** [open a "Share a theme" issue](../../issues/new?template=theme.yml) and
  paste the file.
- **With git:** open a pull request that adds `themes/<id>/theme.conf` (and any other files the theme
  needs). A theme's id is its folder name, and Cinder's own theme ids are taken.

Once a maintainer accepts it, it is checked with Cinder itself, the same way the player checks a
theme at boot, and added.

## Share a palette

- **From Flint:** click **Share…** in the palette editor. It opens this repository's form with
  your palette already filled in. Submit it.
- **Without Flint:** [open a "Share a palette" issue](../../issues/new?template=palette.yml) and
  paste the file.
- **With git:** open a pull request that adds `palettes/<id>.palette`. CI checks it with the
  player's rules and prints the player's reason if it would be refused.

The gallery, the previews, `palettes/index.txt` and `themes/index.txt` (the lists Flint downloads
from) are rebuilt by CI. Don't edit them by hand.

### For maintainers

The issue forms add the label `palette` or `theme`. To accept one, add the label **`accepted`**.
Your own (the repository owner's) are taken as soon as you submit the form.

- If it passes, a bot adds it to main, rebuilds the site and the lists, and closes the issue.
- If it would be refused, or has no usable name or file, or its id is built in or taken, the bot
  comments with the reason and removes the label.

`site/take.py` reads the issue (its text is never put into a shell command) and writes the file;
`python3 site/take.py --self-test` tests it. Palettes are checked by `checker/`, themes by
`cinder-host --check-theme`.

**`cinder.ref`** is the version of Cinder the workflows build, one line. It is `main` for now. When
Cinder v0.5 is out, put its release tag there, so a theme is judged by the rules of the version it
is for.

**The site** is built by `.github/workflows/site.yml` on every pull request and push to main: Cinder
draws the pictures (`cinder-host --site themes palettes out`) and `python3 site/build.py out _site`
makes the pages. On main it is published with GitHub Pages: in Settings, Pages, set the source to
GitHub Actions. What Cinder hands to the site is in [`site/FORMAT.md`](site/FORMAT.md).
The theme editor is `site/make/` plus `site/cinder.js`, the glue over Cinder's own `cinder.wasm`; the build also writes
`cinder-theme-editor.html`, the same editor in one file that works without internet (Flint downloads it).

To check the palettes locally:

```sh
cargo run --manifest-path checker/Cargo.toml             # check, change nothing
cargo run --manifest-path checker/Cargo.toml -- --write  # also rebuild the index, previews and gallery
```

## Designing for Cinder

A palette changes colours. A **style** changes the layout, type and the shape of controls. Cinder
has three Now Playing styles: Cinder, Nocturne and Terminal. Every palette here works with every
style.

To design a palette, a screen or a whole style, start with Cinder's
[design guide](https://github.com/superwilso/Cinder/blob/main/docs/DESIGN_GUIDE.md). It covers the
colour tokens, type sizes, touch targets and what Now Playing must keep. Mockups made to it can be
proposed as an issue on [Cinder](https://github.com/superwilso/Cinder/issues).

## Licence

MIT. By sharing a palette or theme here, you agree it can be shared under the same licence. Cinder's
own themes and the code that draws the pictures are part of Cinder, which has its own licence.
