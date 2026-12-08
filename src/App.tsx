import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, CSSProperties, FormEvent } from "react";
import MarkdownContent from "./MarkdownContent";
import { buildInputProtocol, generateWithGemini, makeDemoResponse, parseEngineResponse } from "./engine";
import { ancestorsOf, loadGraph, nextId, sampleGraph, STORAGE_KEY, validateGraph } from "./graph";
import { CATEGORIES, OUTPUT_FORMATS, type Category, type GraphDocument, type InputModules, type WikiNode } from "./types";

const GraphSphere = lazy(() => import("./GraphSphere"));

const emptyModules = (): InputModules => ({
  freeText: "",
  sourceText: "",
  pins: [],
  bridgeCategory: "",
  targetNodeId: "",
  outputFormat: "Essential Summary",
});

const categoryColors: Record<Category, string> = {
  ECONOMICS: "#f3bd74",
  LAW: "#f58b8b",
  "FORMAL SCIENCE": "#9b9bff",
  "NATURAL SCIENCE": "#74d9c2",
  "SYSTEM SCIENCE": "#79b9ff",
  HUMANITIES: "#f0a9ce",
  SOCIAL: "#f5a678",
  CULTURAL: "#c49bff",
  BEHAVIORAL: "#ade18d",
  ESOTERIC: "#e7d28a",
  PHILOSOPHY: "#9bd5ed",
};

function categoryColor(category: Category) {
  return categoryColors[category];
}

function formatTime(date: Date) {
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function App() {
  const [graph, setGraph] = useState<GraphDocument>(() => {
    const stored = loadGraph();
    return stored.nodes.length ? stored : sampleGraph();
  });
  const [modules, setModules] = useState<InputModules>(emptyModules);
  const [apiKey, setApiKey] = useState(() => sessionStorage.getItem("context-wiki-gemini-key") || "");
  const [demoMode, setDemoMode] = useState(() => !sessionStorage.getItem("context-wiki-gemini-key"));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const sourceRef = useRef<HTMLInputElement>(null);

  const selectedNode = graph.nodes.find((node) => node.node_id === graph.activeNodeId) || null;
  const path = useMemo(() => ancestorsOf(graph.activeNodeId, graph.nodes), [graph.activeNodeId, graph.nodes]);
  const pathIds = useMemo(() => new Set(path.map((node) => node.node_id)), [path]);
  const history = graph.nodes;
  const activeIndex = history.findIndex((node) => node.node_id === graph.activeNodeId);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(graph));
    setSavedAt(new Date());
  }, [graph]);

  const updateModules = (patch: Partial<InputModules>) => setModules((current) => ({ ...current, ...patch }));

  const addPin = (raw: string) => {
    const pin = raw.trim().replace(/^#/, "");
    if (!pin) return;
    setModules((current) => current.pins.some((item) => item.toLowerCase() === pin.toLowerCase())
      ? current
      : { ...current, pins: [...current.pins, pin] });
  };

  const removePin = (pin: string) => updateModules({ pins: modules.pins.filter((item) => item !== pin) });

  const handleSourceFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!/\.(txt|md|json|csv)$/i.test(file.name)) {
      setError("Choose a .txt, .md, .json, or .csv file.");
      event.target.value = "";
      return;
    }
    if (file.size > 1_000_000) {
      setError("Source files must be 1 MB or smaller.");
      event.target.value = "";
      return;
    }
    updateModules({ sourceText: await file.text() });
    setNotice(`${file.name} loaded into Source.`);
    setError("");
    event.target.value = "";
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!modules.freeText.trim() && !modules.sourceText.trim() && !modules.pins.length && !modules.bridgeCategory && !modules.targetNodeId) {
      setError("Add at least one input module before generating a node.");
      return;
    }
    if (!demoMode && !apiKey.trim()) {
      setError("Add a Gemini API key in Settings or switch to demo mode.");
      setSettingsOpen(true);
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");
    const id = nextId(graph.nodes);
    const parents = [
      ...(selectedNode ? [selectedNode.node_id] : []),
      ...(modules.targetNodeId && modules.targetNodeId !== selectedNode?.node_id ? [modules.targetNodeId] : []),
    ];
    const present = [
      modules.freeText.trim() && "A",
      modules.sourceText.trim() && "B",
      modules.pins.length > 0 && "C",
      (modules.bridgeCategory || modules.targetNodeId) && "D",
    ].filter((value): value is string => typeof value === "string");
    const input = { activeNode: selectedNode, path, nextNodeId: id, modules };
    try {
      const protocol = buildInputProtocol(input);
      const response = demoMode
        ? makeDemoResponse(input)
        : await generateWithGemini(apiKey.trim(), protocol);
      const node = parseEngineResponse(response, id, parents, present, modules.outputFormat);
      setGraph((current) => ({
        ...current,
        nodes: [...current.nodes, node],
        activeNodeId: node.node_id,
      }));
      setModules((current) => ({ ...emptyModules(), pins: current.pins }));
      setNotice(`Created ${node.node_id} · ${node.node_title}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The response could not be processed.");
    } finally {
      setBusy(false);
    }
  };

  const exportGraph = () => {
    const blob = new Blob([JSON.stringify(graph, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "context-wiki-graph.json";
    link.click();
    URL.revokeObjectURL(url);
    setNotice("Graph exported as JSON.");
  };

  const importGraph = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const parsed = validateGraph(JSON.parse(await file.text()));
      setGraph(parsed);
      setNotice(`Imported ${parsed.nodes.length} nodes.`);
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not import this graph.");
    }
    event.target.value = "";
  };

  const resetGraph = () => {
    if (!window.confirm("Reset the knowledge graph to its demo starting point? This replaces the saved graph.")) return;
    const fresh = sampleGraph();
    setGraph(fresh);
    setModules(emptyModules());
    setNotice("Graph reset to the demo starting point.");
    setError("");
  };

  const updateKey = (value: string) => {
    setApiKey(value);
    if (value) {
      sessionStorage.setItem("context-wiki-gemini-key", value);
      setDemoMode(false);
    } else {
      sessionStorage.removeItem("context-wiki-gemini-key");
    }
  };

  const toggleDemo = (enabled: boolean) => {
    setDemoMode(enabled);
    if (enabled) setNotice("Demo mode enabled. Responses are generated locally.");
  };

  const showNode = (node: WikiNode) => {
    setGraph((current) => ({ ...current, activeNodeId: node.node_id }));
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="Context Wiki home">
          <span className="brand-mark"><span /></span>
          <span className="brand-name">context<span>wiki</span></span>
          <span className="brand-divider" />
          <span className="brand-edition">KNOWLEDGE OBSERVATORY</span>
        </a>
        <div className="top-actions">
          <span className="save-status"><i /> {savedAt ? `Saved ${formatTime(savedAt)}` : "Saving locally"}</span>
          <button className="icon-button" aria-label="Open settings" title="Settings" onClick={() => setSettingsOpen(true)}>⚙</button>
          <button className="button button-secondary export-button" onClick={exportGraph}><span>↥</span> Export</button>
          <button className="button button-primary" onClick={() => importRef.current?.click()}><span>↧</span> Import</button>
          <input ref={importRef} className="visually-hidden" type="file" accept=".json,application/json" onChange={importGraph} />
        </div>
      </header>

      <main>
        <section className="hero-row">
          <div>
            <div className="eyebrow"><span className="eyebrow-line" /> YOUR IDEAS, IN ORBIT</div>
            <h1>Explore your <em>context.</em></h1>
            <p className="hero-subtitle">A living map of the questions, sources, and connections that shape your thinking.</p>
          </div>
          <div className="hero-metrics">
            <div><strong>{graph.nodes.length.toString().padStart(2, "0")}</strong><span>GRAPH NODES</span></div>
            <div className="metric-rule" />
            <div><strong>{path.length.toString().padStart(2, "0")}</strong><span>PATH DEPTH</span></div>
          </div>
        </section>

        <section className="observatory-grid">
          <div className="panel graph-panel">
            <div className="panel-heading">
              <div><span className="section-index">01</span><h2>Semantic sphere</h2></div>
              <span className="live-label"><i /> LIVE GRAPH</span>
            </div>
            <Suspense fallback={<div className="sphere-host sphere-loading">Loading semantic sphere…</div>}>
              <GraphSphere nodes={graph.nodes} activeId={graph.activeNodeId} pathIds={pathIds} onSelect={(id) => {
                const found = graph.nodes.find((node) => node.node_id === id);
                if (found) showNode(found);
              }} />
            </Suspense>
            <div className="sphere-footer">
              <span>11 semantic territories</span><span className="sphere-legend"><b /> active path</span>
            </div>
          </div>

          <div className="panel history-panel">
            <div className="panel-heading">
              <div><span className="section-index">02</span><h2>Node history</h2></div>
              <span className="history-count">{history.length} NODES</span>
            </div>
            {history.length ? (
              <div className="rolodex" aria-label="Rotating node history">
                {history.map((node, index) => {
                  const offset = index - activeIndex;
                  const style = {
                    "--offset": offset,
                    "--distance": Math.abs(offset),
                    "--tilt": `${offset * -15}deg`,
                    "--node-color": categoryColor(node.primary_category),
                  } as CSSProperties;
                  return (
                    <button
                      type="button"
                      key={node.node_id}
                      className={`history-card ${node.node_id === graph.activeNodeId ? "is-current" : ""} ${Math.abs(offset) > 2 ? "is-distant" : ""}`}
                      style={style}
                      onClick={() => showNode(node)}
                      aria-pressed={node.node_id === graph.activeNodeId}
                      tabIndex={Math.abs(offset) > 2 ? -1 : 0}
                    >
                      <span className="history-card-top"><span>{node.node_id}</span><span>{node.relation_to_parent}</span></span>
                      <strong>{node.node_title}</strong>
                      <span className="history-preview">{node.preview}</span>
                      <span className="category-badge">{node.primary_category}</span>
                    </button>
                  );
                })}
                <div className="rolodex-line" />
              </div>
            ) : <div className="empty-history">Your first idea will appear here.</div>}
            <div className="history-foot"><span>SELECT A CARD TO TRAVEL</span><span>↕</span></div>
          </div>
        </section>

        <section className="panel reader-panel">
          <div className="panel-heading reader-heading">
            <div><span className="section-index">03</span><h2>Text output</h2></div>
            {selectedNode && <span className="category-badge reader-badge">{selectedNode.primary_category}</span>}
          </div>
          <div className="lineage">
            <span className="lineage-label">PATH</span>
            {path.length ? path.map((node, index) => (
              <span className="lineage-segment" key={node.node_id}>
                {index > 0 && <span className="lineage-arrow">/</span>}
                <button onClick={() => showNode(node)} className={node.node_id === graph.activeNodeId ? "lineage-current" : ""}>{node.node_title}</button>
              </span>
            )) : <span className="lineage-empty">No active node</span>}
            <span className="lineage-spacer" />
            <span className="active-node">ACTIVE <b>{selectedNode?.node_id || "—"}</b></span>
          </div>
          {selectedNode ? (
            <div className="reader-content">
              <div className="reader-meta"><span>{selectedNode.output_format}</span><span>·</span><span>{selectedNode.payload_source}</span></div>
              <MarkdownContent content={selectedNode.rendered_content} onPin={addPin} />
              {!!selectedNode.suggested_pin_words.length && (
                <div className="suggested-pins">
                  <span>SUGGESTED PINS</span>
                  {selectedNode.suggested_pin_words.map((word) => (
                    <button type="button" key={word} onClick={() => addPin(word)}>+ {word}</button>
                  ))}
                </div>
              )}
            </div>
          ) : <div className="reader-empty">Generate an idea to begin your graph.</div>}
        </section>

        <section className="panel input-panel">
          <div className="panel-heading input-heading">
            <div><span className="section-index">04</span><h2>Research console</h2></div>
            <span className={`mode-badge ${demoMode ? "demo" : "live"}`}><i /> {demoMode ? "LOCAL DEMO" : "GEMINI LIVE"}</span>
          </div>
          <div className="input-context">
            <span>ACTIVE NODE <b>{selectedNode ? `${selectedNode.node_id} · ${selectedNode.node_title}` : "New root node"}</b></span>
            <span className="context-path">PATH <b>{path.length ? path.map((node) => node.node_title).join(" / ") : "No ancestors yet"}</b></span>
            <button type="button" onClick={() => setSettingsOpen(true)}>API settings ↗</button>
          </div>
          <form onSubmit={submit}>
            <div className="input-modules">
              <div className="module-card module-a">
                <label className="module-title" htmlFor="question"><span className="module-letter">A</span> FREITEXT <span className="optional">OPTIONAL</span></label>
                <textarea id="question" value={modules.freeText} onChange={(event) => updateModules({ freeText: event.target.value })} placeholder="Ask a question, explore a thought, or steer the context…" rows={4} />
              </div>
              <div className="module-card module-b">
                <div className="module-title"><span className="module-letter">B</span> QUELLE <span className="optional">OPTIONAL</span><button type="button" className="file-pick" onClick={() => sourceRef.current?.click()}>＋ Add file</button></div>
                <textarea value={modules.sourceText} onChange={(event) => updateModules({ sourceText: event.target.value })} placeholder="Paste text, a URL, a citation, or upload a file…" rows={4} aria-label="Source text or URL" />
                <input ref={sourceRef} className="visually-hidden" type="file" accept=".txt,.md,.json,.csv,text/plain,text/markdown,application/json,text/csv" onChange={handleSourceFile} />
              </div>
              <div className="module-card module-c">
                <div className="module-title"><span className="module-letter">C</span> PIN-KONTEXT <span className="optional">OPTIONAL</span></div>
                <div className="pin-chips">
                  {modules.pins.map((pin) => <button type="button" className="pin-chip" key={pin} onClick={() => removePin(pin)} title="Remove pin">{pin}<span>×</span></button>)}
                  <input aria-label="Add a pin" placeholder={modules.pins.length ? "Add another…" : "Click bold output or add a term…"} onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addPin(event.currentTarget.value);
                      event.currentTarget.value = "";
                    }
                  }} />
                </div>
                <span className="module-help">Click bold terms in the output to pin them.</span>
              </div>
              <div className="module-card module-d">
                <div className="module-title"><span className="module-letter">D</span> VERKNÜPFUNG <span className="optional">OPTIONAL</span></div>
                <label className="select-label">Bridge category
                  <select value={modules.bridgeCategory} onChange={(event) => updateModules({ bridgeCategory: event.target.value as Category | "" })}>
                    <option value="">No category bridge</option>
                    {CATEGORIES.map((category) => <option value={category} key={category}>{category}</option>)}
                  </select>
                </label>
                <label className="select-label">Synthesize with node
                  <select value={modules.targetNodeId} onChange={(event) => updateModules({ targetNodeId: event.target.value })}>
                    <option value="">No target node</option>
                    {graph.nodes.map((node) => <option value={node.node_id} key={node.node_id}>{node.node_id} · {node.node_title}</option>)}
                  </select>
                </label>
              </div>
            </div>
            <div className="format-row">
              <label htmlFor="format">OUTPUT FORMAT</label>
              <select id="format" value={modules.outputFormat} onChange={(event) => updateModules({ outputFormat: event.target.value as InputModules["outputFormat"] })}>
                {OUTPUT_FORMATS.map((format) => <option key={format}>{format}</option>)}
              </select>
              <span className="format-note">{modules.outputFormat === "Context Table" ? "Includes Concept, Definition, Relation, Category, and Notes." : "Use the selected active node as the starting context."}</span>
              <button type="submit" className="button button-primary generate-button" disabled={busy}>
                {busy ? <><span className="spinner" /> Thinking…</> : <>Generate node <span>↗</span></>}
              </button>
            </div>
          </form>
          {(error || notice) && <div className={`feedback ${error ? "feedback-error" : "feedback-notice"}`} role={error ? "alert" : "status"}>{error || notice}</div>}
        </section>
      </main>

      <footer className="site-footer">
        <span>CONTEXT WIKI <b>·</b> SEMANTIC GRAPH ENGINE</span>
        <span>{savedAt ? "LOCAL GRAPH PERSISTED" : "LOCAL-FIRST WORKSPACE"} <b>·</b> V2.1</span>
        <button onClick={resetGraph}>Reset graph</button>
      </footer>

      {settingsOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSettingsOpen(false);
        }}>
          <section className="settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
            <div className="modal-heading"><div><span className="eyebrow">CONNECTION</span><h2 id="settings-title">Engine settings</h2></div><button className="icon-button" aria-label="Close settings" onClick={() => setSettingsOpen(false)}>×</button></div>
            <label htmlFor="api-key">Gemini API key</label>
            <input id="api-key" type="password" autoComplete="off" value={apiKey} onChange={(event) => updateKey(event.target.value)} placeholder="Paste your Gemini API key" />
            <p>Your key is kept in this tab’s session storage and sent directly from your browser to Google’s Gemini API.</p>
            <label className="demo-toggle"><input type="checkbox" checked={demoMode} onChange={(event) => toggleDemo(event.target.checked)} /><span>Use local demo responses</span></label>
            <p className="settings-note">Demo mode works without a key. Live requests use Gemini 2.5 Flash. The API key is never included in the exported graph.</p>
            <button className="button button-primary settings-done" onClick={() => setSettingsOpen(false)}>Done</button>
          </section>
        </div>
      )}
    </div>
  );
}
