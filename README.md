# Aeris One — product site

A self-contained product site with two real Three.js scenes, a scroll-driven story, and no external image dependencies.

## Run

```bash
cd aeris
node serve.js
```

Open <http://127.0.0.1:4173/>.

Use a server rather than opening `index.html` directly: the page uses ES modules, which browsers block on `file://`.

## What's here

- `index.html` — page structure and copy
- `styles.css` — design system, layout, motion and responsive rules
- `app.js` — interactions, scroll story and both Three.js scenes
- `vendor/three.module.js` — local Three.js build (works offline)
- `assets/` — hand-built SVG artwork and favicon
- `serve.js` — local preview server

If WebGL is unavailable, both product visuals fall back to the built-in vector illustration instead of showing an empty canvas.
