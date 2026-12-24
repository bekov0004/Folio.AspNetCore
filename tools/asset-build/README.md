# asset-build

Rebuilds the offline Tailwind CSS of the UI (`assets/ui/css/tailwind.local.css`).
The UI uses no CDN: all CSS, fonts, marked.js and flatpickr are in `assets/ui/`.
Run this only when the HTML or JS starts using new Tailwind classes:

```bash
npm install
npx tailwindcss -i ./input.css -o ../../assets/ui/css/tailwind.local.css --minify
```

The fonts (`assets/ui/fonts/*.woff2`, `assets/ui/css/fonts.local.css`) and
marked.js/flatpickr (`assets/ui/js/vendor/`, `assets/ui/css/vendor/`) were
taken from their official CDNs and committed as is.
