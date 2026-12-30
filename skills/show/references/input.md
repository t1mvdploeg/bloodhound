# Input of show.mjs

One JSON object: `lang`, `slides` (2 to 12), and optional `title` (of the browser tab) and `theme`. Texts are plain text. A text over its limit is refused, and so is one that does not fit in the browser.

```json
{
  "lang": "en",
  "theme": { "accent": "#2f7d57", "dark": "#123527" },
  "slides": [
    { "kind": "title", "title": "Members can now renew online", "sub": "What changed and what comes next", "for": "Alder Street Library, for the board", "by": "R. Ellison", "date": "December 2026" },
    { "kind": "statement", "lead": "Renewing a book took a phone call.", "text": "Now it takes 20 seconds.", "mark": "20 seconds" },
    { "kind": "compare", "before": { "title": "Before", "points": ["Call during opening hours"] }, "after": { "title": "After", "points": ["Open the page any time"] } },
    { "kind": "numbers", "items": [{ "value": "20 s", "caption": "to renew a book" }, { "value": "24/7", "caption": "open" }], "note": "Measured with five members." },
    { "kind": "steps", "title": "What happens next", "items": [{ "name": "January", "text": "try it with 20 members" }, { "name": "February", "text": "open it to everyone" }] },
    { "kind": "statement", "ask": true, "lead": "What we need from you:", "text": "a yes to the January trial." },
    { "kind": "close", "title": "Questions?", "contact": "info@library.example" }
  ]
}
```

| `kind` | Fields (most characters) |
| --- | --- |
| `title` | `title` 60; optional `sub` 90, `for` 60, `by` 60, `date` 40 |
| `statement` | `text` 110; optional `lead` 70 (what is known already), `mark` 40 (a part of `text` that gets the accent line), `ask: true` (dark: what you want from them) |
| `compare` | `before` and `after`: `title` 22, `points` up to 4 of 44, optional `image` (both or neither) |
| `screen` | `image`, `caption` 90 |
| `numbers` | `items` up to 3: `value` 8, as text, the first is the largest; `caption` 44. Optional `note` 110 |
| `steps` | `title` 40, `items` 2 to 5: `name` 18, `text` 60 |
| `close` | `title` 24; optional `contact` 60 |

An `image` is `{ "file", "alt" }`: png, jpg, webp or svg up to 8 MB, the path from the JSON file; `alt` says what is on it. It is put into the HTML file.

`theme`, all optional: `accent`, `dark`, `ink`, `paper` as `#rrggbb`; `headFont`, `bodyFont` (woff2, woff, ttf, otf); `logoDark` (the logo for the dark first and last slide). `ink` on `paper` needs a contrast of 4.5:1. An accent that is too bright for text is used for lines only, and a `note:` says so.
