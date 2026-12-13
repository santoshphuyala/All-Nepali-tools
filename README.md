# All Nepali Tools

A collection of Nepali-language and Nepal-focused calculators, converters, trackers,
and a BS/AD calendar. The dashboard links the individual tools, including finance,
expense, typing, and personal-organizer utilities.

## Use the web edition

Serve the repository root with a local static server, then open `index.html`:

```sh
python3 -m http.server 8000
# Open http://localhost:8000/
```

A service worker caches the dashboard and its registered tools for offline use after
installation. `Nepali_Tools_All_in_One.html` is the generated portable single-file
edition. It can be opened separately; browser storage and file-URL restrictions can
vary. Native Android and Windows packaging, downloads, and migration are described
in [NATIVE.md](NATIVE.md). The optional self-hosted font-conversion API is described
in [api/README.md](api/README.md); it is not required to run the web dashboard.

Data is stored locally in browser or app storage, not automatically synchronized.
Storage may be cleared with site data or when an app is uninstalled. Use the
in-app backup/restore tools and verify backups before changing devices or removing
an app. Some attachments require separate backup; see [NATIVE.md](NATIVE.md).
Treat backups as sensitive personal data.

## Development

Use Node 22. From the root:

```sh
npm ci --ignore-scripts
npm test
node build_all_in_one.js  # regenerate the portable edition after web changes
node cache-version.js     # update the offline cache after precached changes
npm test                  # verifies both generated outputs are current
```

Edit `index.html`, the registered standalone tool HTML files, and their shared
scripts/styles rather than editing the generated single-file edition directly.
`_sync.js` lists files used by native packaging. CI checks the web and API on
pushes and pull requests. For native build prerequisites and release signing, see
[NATIVE.md](NATIVE.md); for API setup and tests see [api/README.md](api/README.md).
