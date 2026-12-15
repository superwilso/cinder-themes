# What Cinder hands to the site

The site is static. Cinder draws the pictures and checks the themes; `site/build.py` turns the result into pages.

## Files

```sh
cinder-host --site themes palettes OUT
```

- `themes/<id>/theme.conf` are the shared themes, `palettes/<id>.palette` the shared palettes. Either folder may be missing.
- Cinder's own themes are added by `cinder-host` itself.
- A theme or palette the player would refuse prints `REFUSED  <id>: <reason>; <reason>`, and the command ends with 1.

| In `OUT` | What |
|---|---|
| `shots/themes/<id>/<screen>-<size>-<mode>.png` | 480 × 800. Screens `np songs album places lock eq`, sizes `big huge`, modes `day night`: 24 a theme |
| `shots/palettes/<id>/<screen>-big-<mode>.png` | `np` and `songs` only: 4 a palette |
| `site.json` | every theme and palette (below) |
| `keys.json` | every key a `theme.conf` takes (below) |

### `site.json`

```json
{
  "cinder": "0.5.0-dev",
  "screens": [{ "id": "np", "name": "Now Playing" }],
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

## The editor's module

`cinder-wasm`, built for `wasm32-unknown-unknown`. No imports, no bindings to generate: numbers in, numbers out.

| Export | What |
|---|---|
| `alloc(n) → ptr`, `free(ptr, n)` | room for text going in (UTF-8) |
| `draw(ptr, n, screen, huge, night, sample) → ptr` | 480 × 800 × 4 bytes, RGBA. Valid until the next `draw`. Draws whatever lines were good, even when the theme would be refused |
| `verdict(ptr, n) → ptr` | JSON: `{"name": "…", "problems": ["line 3: …"]}`. No problems: the player would load it |
| `names(ptr, n) → ptr` | JSON list of what breaks with long and unusual names. Slow (up to a second): call it when typing stops |
| `parts(ptr, n, screen, huge, night) → ptr` | JSON list of the parts on that screen a `layout.` key places: `{"slot": "title", "key": "layout.big.title", "rect": [x, y, w, h], "value": "24,494 w368 align left size 34"}`. `value` is the line that puts it where it is now, in the theme or not |
| `keys() → ptr` | `keys.json` |
| `len() → n` | the length in bytes of the last JSON returned |

- `screen` is the index in `screens`; `sample` is 0 a usual song, 1 a long title, 2 accents, 3 no cover.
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
{ "name": "…", "problems": ["line 3: …"], "warnings": ["two parts overlap: title and like (big)"],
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
| `shape.cover` | also `circle`: the cover only; a frame and stickers go over it unmasked |
| `colour.<part>` | `accent ink sub #rrggbb`, part one of `title artist rail transport toolbar times`. A `#rrggbb` is dimmed at night like a palette's colours |
| `type.<part>.font`, `type.<part>.size` | a `type.font` word; px: title 12–72, artist 12–40, times 12–32, toolbar 12–40. A size wins over the layout's `size N` and `size.now_playing.*` |
| `picture.sticker.1`…`4` | `file.png @ x,y`: a PNG in the folder, at most 192 × 192, at panel x 0–480, y 0–800, on Now Playing at every size |
| `picture.icon.<button>` | `file.png`: at most 96 × 96, drawn as it is in place of the whole control (Play's disc too); button one of `play pause next prev shuffle repeat` |

`size.now_playing.*.title_px` is now 12–72 and `title_lh` 16–88.
