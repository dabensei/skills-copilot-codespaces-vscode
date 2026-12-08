# Context Wiki

A local-first semantic research graph with a Three.js category sphere, a synchronized node-history carousel, Markdown reader, and modular A/B/C/D input console.

## Run locally

```sh
npm install
npm run dev
```

The app starts with a small demo graph and can generate local demo responses without credentials. For live generation, open **Settings**, enter a Gemini API key, and turn off local demo mode. The key stays in the current browser tab's session storage; it is not included in graph exports.

## Graph data

Graph state is saved in browser local storage. Use **Export** and **Import** for JSON backups. Imported graphs are checked for schema errors, missing parents, duplicate IDs, and cycles before they replace the current graph. **Reset graph** restores the demo starting point.

The Gemini client sends the engine instructions and the structured `[INPUT_PROTOCOL]` with `ACTIVE_NODE`, `PATH`, `NEXT_NODE_ID`, available modules, and output format. Replies must contain `[VISUAL_METADATA_JSON]` and `[TEXT_OUTPUT_WINDOW]` blocks; malformed replies are rejected without changing the graph.

## Build

```sh
npm run build
```
