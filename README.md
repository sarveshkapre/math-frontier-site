# Math Frontier Atlas

Source snapshot of the [Math Frontier site](https://math-frontier-atlas.sarvesh-kapre.chatgpt.site), ChatGPT Sites version 33 (source commit `5a4af777d143e05c85cdcba7bd74b535c7fdf0a6`). The website is a static app; the editable HTML, CSS, JavaScript, and bundled datasets are already in `dist/`. No install or build is required to serve the snapshot.

## Run locally

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open http://127.0.0.1:8000. Use an HTTP server rather than opening the HTML as a file, so the browser can fetch the data shards.

## Verify

```sh
node --test tests/*.test.mjs
python3 -m unittest discover -s tests -p 'test_*.py'
```

The snapshot passed 45 Node tests and 15 Python tests. `scripts/` has the data import and review tooling; `review/` contains the connection review records.

This export leaves out the original Site hosting binding so it cannot deploy over the live site by accident. It does not export accounts, settings, or credentials. Bundled third-party notices remain in place; no new license is granted by this export.
