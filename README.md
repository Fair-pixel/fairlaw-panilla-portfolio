# Fairlaw Panilla — Portfolio

Personal portfolio site for Fairlaw Panilla (General Back Office VA).

A static, self-contained site — no build step, no dependencies. Built from a
Claude Design prototype using the Arca design system (Anton / Hanken Grotesk /
Space Mono, flame + cobalt on warm cream).

## Structure

- `index.html` — main portfolio page (bio, experience, highlights, projects, skills, tools, education)
- `project-1.html` … `project-5.html` — project detail pages with a duyvenvoorde-style
  scroll: vertical → pinned horizontal pan → vertical, plus a continuous connector line
- `styles.css` — Arca design-system tokens and components
- `project.css` / `project-scroll.js` — project-page layout and scroll choreography
- `image-slot.js` — drag-and-drop image placeholder web component
- `assets/` — résumé PDF, profile photo, logo

## Run locally

It's plain static files — serve the folder with any static server, e.g.:

```bash
npx serve .
# or
python -m http.server 8000
```

Then open the printed URL.

## Deploy

Works as-is on GitHub Pages, Netlify, Vercel, or any static host — point it at
this folder's root (`index.html`).
