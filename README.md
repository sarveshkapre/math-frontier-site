# Math Frontier Atlas

An interactive map of open math problems, documented connections, and proof histories. [See the live atlas](https://math-frontier-atlas.sarvesh-kapre.chatgpt.site).

## Run it locally

```sh
git clone https://github.com/sarveshkapre/math-frontier-site.git
cd math-frontier-site
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000). No install, build, API key, or ChatGPT Sites account needed. Serve the directory over HTTP; opening `index.html` directly won’t load the data.

## Integrate with Left to Solve

**Use the whole UI:** Serve [`dist/`](dist/) from any static host. Keep the directory structure, images, fonts, and compressed data shards together.

**Bring the graph into your own UI:** Start with [`graph.js`](dist/graph.js) for the renderer and interactions, [`app.js`](dist/app.js) for how it’s wired, and [`style.css`](dist/style.css) for the visual design.

| What you need | Where to start |
| --- | --- |
| Problem nodes and layout | [`catalog.json`](dist/data/catalog.json) and [`semantic.json`](dist/data/semantic.json) |
| Cited relationships | [`connections.json`](dist/data/connections.json). Nearby nodes aren’t necessarily related by a proof. |
| Left to Solve IDs, aliases, and proof records | [`left-to-solve.js`](dist/left-to-solve.js), [snapshot manifest](dist/data/left-to-solve/manifest.json), and [adapter tests](tests/left-to-solve.test.mjs). To refresh the snapshot, see [the importer](scripts/import-left-to-solve.py). |

## Verify

```sh
node --test tests/*.test.mjs
python3 -m unittest discover -s tests -p 'test_*.py'
```

This is a snapshot of ChatGPT Sites v33 (source `5a4af777d143e`), not a live sync. Bundled material retains its own terms: [Left to Solve notices](dist/data/left-to-solve/NOTICE.txt) and [KaTeX license](dist/vendor/katex/LICENSE). No separate license has been granted for the atlas code.
