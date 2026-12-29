# What Cinder hands to the site

The site is static. Cinder draws the pictures and checks the themes; `site/build.py` turns the result into pages.

## Files

```sh
cinder-host --site themes palettes OUT site/covers
```

- `themes/<id>/theme.conf` are the shared themes, `palettes/<id>.palette` the shared palettes. Either folder may be missing.
- Cinder's own themes are added by `cinder-host` itself.
- `site/covers` holds square pictures for the sample songs, by name. Each theme's playing song has the next one. Without the folder the songs have Cinder's gradients.
- The workflow turns the pictures into WebP (`<screen>-<size>-<mode>.webp`). `site/build.py` takes either kind.
- A theme or palette the player would refuse prints `REFUSED  <id>: <reason>; <reason>`, and the command ends with 1.
- The pages add `all-themes.zip`, every shared theme under `cinder_themes/`, with a "Get all" button on the gallery that says so when there are more than the 128 a player holds (`node site/all.test.mjs _site`).

| In `OUT` | What |
|---|---|
| `shots/themes/<id>/<screen>-<size>-<mode>.png` | 480 × 800. Screens `np songs album places lock eq`, sizes `big huge`, modes `day night`: 24 a theme |
| `shots/palettes/<id>/<screen>-big-<mode>.png` | `np` and `songs` only: 4 a palette |
| `site.json` | every theme and palette (below) |
| `keys.json` | every key a `theme.conf` takes (below) |
| `settings.json` | every setting of the player, for the settings page (below) |

### `site.json`

```json
{
  "cinder": "0.5.0-dev",
  "screens": [{ "id": "np", "name": "Now Playing", "pictures": true }],
  "themes": [{
    "id": "paper-soft", "name": "Paper Soft", "author": null, "about": "Light, round and centred", "version": null,
    "builtin": true, "light": true, "huge": false, "palette": "paper",
    "day": ["#f5f2ea", "#ece8dd", "#1d1a17", "#5f5a52", "#c4461a"], "night": ["…five"],
    "files": ["theme.conf"], "conf": "the whole file, as text"
  }],
  "palettes": [{
    "id": "slate", "name": "Slate", "builtin": true, "light": false, "accent": false,
    "day": ["…five"], "night": ["…five"], "conf": "the whole file, as text"
  }]
}
```

- `day` and `night` are the background, panel, text, dim text and accent, as the player draws them.
- `light`: the day background is light. `huge`: the theme says it is made for Huge. `accent`: the palette brings its own.
- `builtin`: already on every player. The player refuses a theme folder with a built-in's id, so those are never offered as a download.
- Order: built-in themes in Cinder's own order, then shared ones by id.

### `keys.json`

A list, in the order an editor should show it:

```json
{ "key": "play", "group": "parts", "kind": "choice", "default": "disc", "options": ["disc", "ring", "square", "text"] }
{ "key": "size.now_playing.big.heart", "group": "sizes", "kind": "whole", "default": 60, "lo": 44, "hi": 120 }
{ "key": "type.title", "group": "type", "kind": "type", "default": "30 / 700", "lo": 18, "hi": 40, "options": ["300", "400", "600", "700", "800"] }
{ "key": "layout.big.title", "group": "layout", "kind": "layout", "default": null, "help": "24,494 w368 align left size 34" }
```

| `kind` | Its value |
|---|---|
| `choice` | one of `options` |
| `whole`, `number` | a number from `lo` to `hi` |
| `type` | `<px> / <weight>`: px from `lo` to `hi`, a weight from `options` |
| `line` | `<1 or 2> <solid or dashed>` |
| `colour` | `#rrggbb` |
| `text` | free text of `lo` to `hi` characters |
| `layout` | the words `help` shows |

`group` is one of `about colours type shape parts now_playing sizes layout`.

### `settings.json`

`{"v4": [...], "v5": [...]}`: the settings of each version, in the order the page shows them.

```json
{ "key": "screen_off", "page": "Power", "group": "", "label": "Screen off after", "kind": "choice", "options": [["0", "Never"], ["15", "15 s"]], "default": "30" }
{ "key": "adv", "page": "Sound", "group": "Effects", "label": "DSEE AI", "kind": "bit", "bit": 2, "default": "0", "help": "In place of DSEE HX" }
```

- `key` is the line's name. `v5_` keys are in `cinder_v5.conf`, the rest in `cinder_settings.conf`, both at the top of the
  player's drive. `{theme}` in a key stands for the day's theme.
- `default` is what the player uses without the line. `also` is an older line v0.5 reads while the new one is missing.
- `help` and `unit` (`half-db`: two to a decibel, `balance`, `%`) may be missing.

| `kind` | Its value |
|---|---|
| `switch` | `0` or `1` |
| `bit` | bit `bit` of a number that several settings share |
| `choice` | the first word of one of `options` |
| `slider` | a whole number from `lo` to `hi`, moved by `step` |
| `bands`, `curve` | a number for each of `names`, joined by commas; a `curve` never goes down |
| `each` | one of `options` for each of `names`, joined by commas |
| `tools` | two to five of `options`, joined by commas, or empty |
| `time`, `minutes` | `HH:MM`, or minutes after midnight |
| `theme`, `colours`, `palette` | an id: one of Cinder's, or a folder in `cinder_themes` or a file in `cinder_palettes`. `empty`: may be empty |
| `file` | a `.txt` file in `dir`, without the ending, or empty |
| `lists` | some of `options`, in order, joined by commas, or empty (the theme's own, `first` if it says nothing) |

Cinder leaves `v5_lib_lists` out of the list (the lists are dragged on the player), so `conf.js` `withOwn` adds it, after
`v5_lib_layout`. Its Folders tick is the `v5_folders` line, as on the player. A list Cinder adds later must be added there.

`settings/conf.js` reads and changes the files and has no page code: `node site/settings/conf.test.mjs OUT/settings.json`
tries it against the real list.

## The editor's module

`cinder-wasm`, built for `wasm32-unknown-unknown`. No imports, no bindings to generate: numbers in, numbers out.

| Export | What |
|---|---|
| `alloc(n) → ptr`, `free(ptr, n)` | room for text going in (UTF-8) |
| `draw(ptr, n, screen, size, night, sample) → ptr` | 480 × 800 × 4 bytes, RGBA. Valid until the next `draw`. Draws whatever lines were good, colours the player would refuse too, so a bad pick is seen where it goes wrong |
| `cover(ptr, n) → 1 or 0` | One more cover for the sample songs: a square of RGB bytes. `cinder.js` hands over `covers/1.jpg` to `8.jpg` for the editor |
| `verdict(ptr, n) → ptr` | JSON: `{"name": "…", "problems": ["line 3: …"]}`. No problems: the player would load it |
| `names(ptr, n) → ptr` | JSON list of what breaks with long and unusual names. Slow (up to a second): call it when typing stops |
| `parts(ptr, n, screen, size, night) → ptr` | JSON list of the parts on that screen a `layout.` key places: `{"slot": "title", "key": "layout.big.title", "rect": [x, y, w, h], "value": "24,494 w368 align left size 34"}`. `value` is the line that puts it where it is now, in the theme or not |
| `keys() → ptr` | `keys.json` |
| `len() → n` | the length in bytes of the last JSON returned |

- `screen` is the index in `screens`: the gallery's six, then `settings shelf volume`, which only the editor shows
  (`"pictures": false`, no shots). `size` is 0 Big, 1 Huge, 2 Big with the cropped cover; `sample` is 0 a usual song, 1 a long title, 2 accents, 3 no cover.
- A trap (a panic) leaves the module unusable: make a new instance and carry on.
- The module is Cinder's code, under PolyForm Noncommercial, not this repository's MIT. The page that uses it says so.

## v2 (12-15): free placement, deleting parts, warnings

All of it is built (12-15). The editor still copes with an older module that lacks `marks` or `default`.

### Deleting a part

- `layout.<size>.<slot> = none` deletes a Now Playing part and its tap, for every slot `parts()` lists: `page` (the cover),
  `title`, `like`, `rail`, `times`, `transport`, `toolbar`, `codec`, `extras`, `clock`, `veil`, `elapsed`, `facts`.
- `layout.<size>.transport.<button> = none` deletes one control: `prev play next shuffle repeat`.
- The lock: `layout.<size>.lock.<part> = none` for `date time cover title artist` (`hint` never).
- In `keys.json`, a `layout` entry that takes `none` carries `"none": true`. The editor offers Delete only there.
- `parts()` also lists deleted parts, with `"rect": null` and `"value": "none"`, so the editor can offer them back.
- Each `parts()` entry has `"default"`: Cinder's own value for that part at that size (or the `keys.json` example
  for parts Cinder does not place: codec, clock and so on). Add back writes it.

### Placement

- Parts may go anywhere on the panel, in any order, over one another. Off the panel is still refused.
- A tap goes to the part drawn last (on top).

### Verdict

```json
{ "name": "…", "problems": ["line 3: …"], "warnings": ["the title and the heart overlap (big)"],
  "marks": [{ "level": "refused", "key": "layout.big.title", "slot": "title", "size": "big", "text": "…" },
            { "level": "warning", "key": "layout.big.like", "slot": "like", "size": "big", "text": "…" }] }
```

- `problems`: the theme is refused (as before). `warnings`: it loads, but something is unusual (overlap, a target under
  56 px, a deleted control, text cut with "…", no way from Now Playing to Places or Settings).
- `marks`: each problem or warning that belongs to one part, for the outline (red refused, yellow warning). `key` is the
  line to change; `slot` matches `parts()`.
- Until `marks` exists, the editor finds the part by the key named in a problem's text (`layout.big.title`,
  `size.now_playing.big.title_px`) and the `key` of each entry in `parts()`.

### New keys (each also appears in `keys.json`)

| Key | Value |
|---|---|
| `layout.<size>.transport` | also `column x,y`: the five controls stacked, centred on x from y down (no `pitch`; `ends` still works). In the row form `pitch` is 1–240; under 56 is a warning |
| `day.bg.to`, `night.bg.to` | `#rrggbb`: the background runs from `bg` at the top to this at the bottom |
| `day.bg.split`, `night.bg.split` | 0–800: a hard edge at that y instead of a fade; needs `bg.to` |
| `shape.cover` | also `circle` (more in v4): the cover only; a frame and stickers go over it unmasked |
| `colour.<part>` | `accent ink sub #rrggbb`, part one of `title artist rail transport toolbar times`. A `#rrggbb` is dimmed at night like a palette's colours |
| `type.<part>.font`, `type.<part>.size` | a `type.font` word; px: title 12–72, artist 12–40, times 12–32, toolbar 12–40. A size wins over the layout's `size N` and `size.now_playing.*` |
| `picture.sticker.1`…`4` | `file.png @ x,y`: a PNG in the folder, at most 192 × 192, at panel x 0–480, y 0–800, on Now Playing at every size |
| `picture.icon.<button>` | `file.png`: at most 96 × 96, drawn as it is in place of the whole control (Play's disc too); button one of `play pause next prev shuffle repeat` |

`size.now_playing.*.title_px` is now 12–72 and `title_lh` 16–88.

## v3 (12-20): parts on every screen, and a theme's own files

### `parts()` on every screen

Every entry carries `edit`, and may carry `also` and `fields`. An older module sends none of them: treat a missing
`edit` as `free`.

```json
{ "slot": "row.cover", "key": "layout.big.row.cover", "rect": [24, 210, 64, 64], "value": "left 64", "default": "left 64",
  "edit": "words", "also": [[24, 298, 64, 64]],
  "form": "{side} {px}",
  "fields": [
    { "id": "side", "label": "Side", "kind": "choice", "options": ["left", "right", "none"], "value": "left", "alone": ["none"] },
    { "id": "px", "label": "Size", "kind": "whole", "lo": 32, "hi": 88, "value": 64 } ] }
```

| `edit` | Where | What the editor does |
|---|---|---|
| `free` | Now Playing, the lock | as in v2: drag, corners, arrow keys |
| `words` | rows, the return bar, Places' title, tiles and list | shows a control for each of `fields`. No dragging, but a part with a height, a size or columns has handles for them |
| `style` | chips, headers, the chosen row, switches | `key` is an ordinary key (`chip`, `header`, `row.sel`, `switch`): clicking opens that control |

- `also`: more boxes of the same part (the other rows). A click on one selects the part; only `rect` gets corners and marks.
- `form`: the line, with each `{id}` replaced by that field's value. When a choice's value is in its `alone` list, the
  line is that word and nothing else.
- `kind` of a field is `choice` (one of `options`), `whole` (`lo` to `hi`) or `list` (`lo` to `hi` of `options`, each once,
  in the order given, joined with `, `; its `value` is a JSON list).
- Feeding `form`, filled with the fields' own values, back as `key`'s line draws the same picture.
- A part whose value is `none` has `"rect": null`, as in v2, and keeps its `fields` so it can be brought back.

### Places (12-22)

| Line | Words |
|---|---|
| `layout.<size>.places.title` | `size 31 align left`, or `none` |
| `layout.<size>.places.tiles` | `6 cols 2 h112 gap 8 icon top iconsize 30 size 27 sub on subsize 21 align left box outline`. `icon` is `top`, `left` or `none`; `box` is `outline`, `filled` or `none` |
| `layout.<size>.places.list` | `cols 2 h64 size 25 icon on iconsize 26` |

A word left out keeps Cinder's own value for that size. `parts()` gives each line's `fields`, so the editor needs no list of
its own.

### Several parts at once

`make/shape.js` holds the arithmetic (move, stretch, line up, spread) with no page code, for one part, several, and
stickers. `make/shape.test.mjs` checks it against the module: every line it writes must load, and every part must end up
where it was put.

### Files

| Export | What |
|---|---|
| `file(name, n, bytes, m) → n` | keeps a file of the theme's folder: its name (UTF-8, from `alloc`) and its bytes (from `alloc`). The bytes held in all, after it. A second call with the same name replaces it |
| `unfile(name, n)` | lets one go; with `n` 0, all of them |

- `draw`, `verdict` and `names` use the files held, by the names in the text.
- A file the text names that is not held is a **warning** (`frame.png is not added, so it is not shown`), never a problem:
  the share page checks text alone.
- A file that is held and that the player would refuse (too large, the wrong shape, not a PNG, not a font) is a problem, in
  the player's own words. The limits are the player's: 4 MB a theme, 1 MB a file (`node site/make/limits.test.mjs OUT/cinder.wasm`).
- `keys.json`: a key that names a file has `"file": "png"` or `"file": "font"`. Stickers' lines are `<file> @ x,y`.
- After a trap the editor makes a new instance and must hand its files over again. `cinder.js` does that.

`cinder.js`: `cinder.file(name, Uint8Array)`, `cinder.unfile(name)`, `cinder.clearFiles()`, `cinder.hasFiles()` (the module
takes files at all).

### The site

`build.py` publishes each shared theme's files at `theme/<id>/files/<name>` beside its zip, and `site.json`'s `files` lists
them, so the editor can start from a theme with its pictures.

## v4 (12-22): words, boxes, shapes and prints

### Your own words and boxes

Six words, six boxes, three seek bars and six signs at a size, on Now Playing and the lock
(`layout.<size>.lock.text.1`). Nothing in them takes a tap.

```text
layout.big.text.1 = 24,400 w432 size 28 align center colour ink font serif weight 600 cells "Track {n} of {count}"
layout.big.box.1  = 0,44 480x42 fill colour accent round 8 over
layout.big.lock.bar.1  = 24,742 432x20 style wave colour accent
layout.big.lock.icon.1 = 24,60 size 32 heart colour accent
```

| Words | |
|---|---|
| `x,y wN` | the corner and the width; on the lock too, where Cinder's own lines count from the side they line up to |
| `size N`, `align left\|center\|right`, `weight N`, `font W` | 12–160 px; a `type.title` weight; a `type.font` word, or the theme's when left out |
| `colour C` | `accent ink sub panel line bg #rrggbb` |
| `cells` | each letter on a card of its own; what does not fit is left off |
| `"…"` | last on the line, 1–80 characters, no `"` inside. A ` # ` in the quotes is part of the words, not a comment |

The words may hold `{title} {artist} {album} {n} {count} {kind} {clock} {date} {played} {left} {length} {next}
{battery}`. `{next}` is the title after this one. A line of only empty fields is not drawn.

| Boxes | |
|---|---|
| `x,y WxH` | from 1 px, so a box can be a line |
| `fill` or `outline`, `colour C`, `round N` | |
| `over` | over the cover; without it, behind everything |

| Seek bars | |
|---|---|
| `x,y WxH` | from 40 × 4 to 480 × 80; the rail is a third of the height, its dot all of it |
| `style W` | a `rail` word; the theme's `rail` when left out |
| `colour C` | the part already played |

| Signs | |
|---|---|
| `x,y size N`, `colour C` | a square, 12–160 px |
| `state` | a triangle while the song plays, two bars while it is paused |
| `heart shuffle repeat` | drawn only while the song is liked, or that is on |
| `note headphones padlock sun moon bolt fire waves` | always drawn |

`parts()` lists each with `edit` `free`. There is no deleted one: taking the line away is deleting it.
`make/decor.js` reads and writes the lines.

### New keys

| Key | Value |
|---|---|
| `shape.cover` | 0–24, or `circle arch hexagon ticket slant diamond`. A cover under 160 px keeps its corners. In `keys.json` it is `whole` with `options` |
| `cover.filter` | `none mono duotone halftone`: how the cover on Now Playing and the lock is printed. `duotone` and `halftone` use the page's own colours |
| `page.pattern` | `none dots grid lines stars checks`, faint, on every page |
| `type.title.effect` | `none shadow print outline`: what is drawn behind Now Playing's title |
| `rail` | also `wave ticks dots` |

A fade (`bg.to` without `bg.split`) must leave `ink` and `dim` readable at its foot, by the same limits as on `bg`.

## v5 (12-29): pictures, moving parts and buttons by hand

The lines are Cinder's `docs/THEME_PICTURES.md`. In the editor:

| File | What |
|---|---|
| `make/lines.js` | reads and writes `pic`, `button`, `slider`, `letters`, `viz`, `list` and `back` lines, the `sheet.` and `skin.` lines, and the arithmetic of cutting. No page code: `node site/make/lines.test.mjs OUT/cinder.wasm` |
| `make/sheets.js` | the sheets, the controls of each such part and the cutter |
| `make/skin.js` | the other screens' pictures (`skin.`): a tab a part, the cutter with the four lines that keep the corners, `tile`, `sharp`, the ink colours; the preview goes to a screen that shows the part |
| `make/library.js` | the Library (`library.`): each choice as a small picture drawn by the module, the lists in order, the row, the sizes worth changing |
| `make/turn.js` | `np.turn = left`: the preview shown as the player is held, boxes and drags in the page’s pixels |
| `make/variation.js` | variations: the editor keeps the whole theme with a `# variation.of = X` comment; download and share write only what differs |
| `make/motion.js` | the preview that moves |
| `make/winamp.js` | a Winamp skin (`.wsz`, or zipped as `.zip`) opened as a theme of its own name: `node site/make/winamp.test.mjs OUT/cinder.wasm` |
| `make/take.js` | files coming in: chosen, dropped, out of a zip, or a shared theme's own |

A part that a theme places with `layout.all.` is changed on that line, so it stays the same at every text size.
A new part is added as `layout.all.`.

`parts()` lists these parts with `edit` `free`. The panel reads the line from the text, so a part whose line is
refused keeps its panel.

`moment(ms, flags, press)` is the module's call for the moving preview: what the next `draw`s show (`ms` of the
sample song on; `flags` 1 paused, 2 shuffle on, 4 repeat off, 8 not liked; `press` 1 to 24 a button, 101 to 104 a
slider, 0 none). `ms` -1 goes back to the still picture. A module without it (an older Cinder) has no Play preview
button.

`lay(base_ptr, base_n, ptr, n)` is the module’s call for a variation: `{"text":…}`, the variation’s lines laid over its
base’s as the player lays them (`look/vary.rs`), or `{"error":…}`. Without it the variation button is not shown.
`site.json` gives each theme `of` and `variation`; the gallery shows a family as one card with its variations inside,
and a variation’s zip holds its base’s folder too.

`wsz(ptr, n)` is the module's call for a Winamp skin, read by Cinder's own reader (`look/import/wsz.rs`) and worn by
the bundled skin theme. It returns `[u32 bytes after it][u32 n][n bytes of JSON: {"text", "files": [[name, length], …]}
or {"error"}][the files' bytes]`. Without it a `.wsz` is refused with a sentence. Cassette skins are not taken: a tape
is a folder of JPEG and BMP pictures, and the module has no decoder for those.
