import { CATEGORIES, OUTPUT_FORMATS, type Category, type GraphDocument, type WikiNode } from "./types";

export const STORAGE_KEY = "context-wiki-graph-v1";

export function titleWords(title: string): number {
  return title.trim().split(/\s+/).filter(Boolean).length;
}

export function validateNode(value: unknown): value is WikiNode {
  if (!value || typeof value !== "object") return false;
  const node = value as Record<string, unknown>;
  return (
    typeof node.node_id === "string" &&
    node.node_id.length > 0 &&
    typeof node.node_title === "string" &&
    titleWords(node.node_title) <= 6 &&
    typeof node.preview === "string" &&
    node.preview.length <= 140 &&
    Array.isArray(node.parent_nodes) &&
    node.parent_nodes.every((id) => typeof id === "string") &&
    CATEGORIES.includes(node.primary_category as Category) &&
    Array.isArray(node.secondary_categories) &&
    node.secondary_categories.every((category) => CATEGORIES.includes(category as Category)) &&
    Array.isArray(node.input_modules_present) &&
    node.input_modules_present.every((module) => typeof module === "string") &&
    typeof node.payload_source === "string" &&
    typeof node.relation_to_parent === "string" &&
    Array.isArray(node.pinned_context_used) &&
    node.pinned_context_used.every((pin) => typeof pin === "string") &&
    OUTPUT_FORMATS.includes(node.output_format as (typeof OUTPUT_FORMATS)[number]) &&
    Array.isArray(node.suggested_pin_words) &&
    node.suggested_pin_words.every((word) => typeof word === "string") &&
    typeof node.rendered_content === "string"
  );
}

export function validateGraph(value: unknown): GraphDocument {
  if (!value || typeof value !== "object") throw new Error("The file is not a valid Context Wiki graph.");
  const graph = value as Partial<GraphDocument>;
  if (graph.version !== 1 || !Array.isArray(graph.nodes) || !graph.nodes.every(validateNode)) {
    throw new Error("The graph file has invalid nodes or an unsupported version.");
  }
  const ids = new Set(graph.nodes.map((node) => node.node_id));
  if (ids.size !== graph.nodes.length) throw new Error("The graph contains duplicate node IDs.");
  for (const node of graph.nodes) {
    if (node.parent_nodes.some((parent) => !ids.has(parent) || parent === node.node_id)) {
      throw new Error(`Node ${node.node_id} refers to an invalid parent.`);
    }
  }
  if (graph.activeNodeId !== null && (typeof graph.activeNodeId !== "string" || !ids.has(graph.activeNodeId))) {
    throw new Error("The active node is missing from this graph.");
  }
  assertAcyclic(graph.nodes);
  return { version: 1, nodes: graph.nodes, activeNodeId: graph.activeNodeId ?? null };
}

function assertAcyclic(nodes: WikiNode[]) {
  const byId = new Map(nodes.map((node) => [node.node_id, node]));
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const visit = (id: string) => {
    if (visiting.has(id)) throw new Error("The graph contains a cycle.");
    if (visited.has(id)) return;
    visiting.add(id);
    for (const parent of byId.get(id)?.parent_nodes ?? []) visit(parent);
    visiting.delete(id);
    visited.add(id);
  };
  for (const node of nodes) visit(node.node_id);
}

export function ancestorsOf(nodeId: string | null, nodes: WikiNode[]): WikiNode[] {
  const byId = new Map(nodes.map((node) => [node.node_id, node]));
  const path: WikiNode[] = [];
  const seen = new Set<string>();
  let node = nodeId ? byId.get(nodeId) : undefined;
  while (node && !seen.has(node.node_id)) {
    seen.add(node.node_id);
    path.unshift(node);
    node = node.parent_nodes.length ? byId.get(node.parent_nodes[0]) : undefined;
  }
  return path;
}

export function nextId(nodes: WikiNode[]): string {
  const largest = nodes.reduce((max, node) => {
    const match = /^N-(\d+)$/.exec(node.node_id);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  return `N-${String(largest + 1).padStart(3, "0")}`;
}

export function loadGraph(): GraphDocument {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? validateGraph(JSON.parse(raw)) : { version: 1, nodes: [], activeNodeId: null };
  } catch {
    return { version: 1, nodes: [], activeNodeId: null };
  }
}

export function sampleGraph(): GraphDocument {
  const first: WikiNode = {
    node_id: "N-001",
    node_title: "Ideas as Living Systems",
    preview: "A knowledge graph turns isolated notes into a map of evolving relationships.",
    parent_nodes: [],
    primary_category: "SYSTEM SCIENCE",
    secondary_categories: ["PHILOSOPHY"],
    input_modules_present: ["A"],
    payload_source: "Demo seed",
    relation_to_parent: "root",
    pinned_context_used: [],
    output_format: "Essential Summary",
    suggested_pin_words: ["Emergence", "Feedback loop", "Knowledge graph"],
    rendered_content:
      "A **knowledge graph** makes the relationships between ideas visible. Rather than treating a note as an endpoint, it becomes a point in a system that can grow and branch.\n\n### Why connections matter\n\n- **Emergence**: larger patterns arise from simple relationships.\n- **Feedback loop**: ideas can refine the context that shaped them.\n- **Knowledge graph**: a navigable map of concepts and their connections.\n\nThe graph can be read as a living system: each new question can extend a path or open a fresh branch.",
  };
  return { version: 1, nodes: [first], activeNodeId: first.node_id };
}
