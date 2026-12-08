export const CATEGORIES = [
  "ECONOMICS",
  "LAW",
  "FORMAL SCIENCE",
  "NATURAL SCIENCE",
  "SYSTEM SCIENCE",
  "HUMANITIES",
  "SOCIAL",
  "CULTURAL",
  "BEHAVIORAL",
  "ESOTERIC",
  "PHILOSOPHY",
] as const;

export type Category = (typeof CATEGORIES)[number];

export const OUTPUT_FORMATS = [
  "Essential Summary",
  "Scientific Article",
  "Process / Flowchart",
  "EL15",
  "Free Context (Adaptive)",
  "Data & Sources",
  "Context Table",
  "Multiple Perspectives",
] as const;

export type OutputFormat = (typeof OUTPUT_FORMATS)[number];
export type Relation = "extends" | "bridges_category" | "synthesizes" | "contrasts" | "reframes" | string;

export interface WikiNode {
  node_id: string;
  node_title: string;
  preview: string;
  parent_nodes: string[];
  primary_category: Category;
  secondary_categories: Category[];
  input_modules_present: string[];
  payload_source: string;
  relation_to_parent: Relation;
  pinned_context_used: string[];
  output_format: OutputFormat;
  suggested_pin_words: string[];
  rendered_content: string;
}

export type NodeDraft = Omit<WikiNode, "node_id" | "parent_nodes" | "rendered_content"> & {
  node_id: string;
  parent_nodes: string[];
  rendered_content: string;
};

export interface InputModules {
  freeText: string;
  sourceText: string;
  pins: string[];
  bridgeCategory: Category | "";
  targetNodeId: string;
  outputFormat: OutputFormat;
}

export interface EngineInput {
  activeNode: WikiNode | null;
  path: WikiNode[];
  nextNodeId: string;
  modules: InputModules;
}

export interface GraphDocument {
  version: 1;
  nodes: WikiNode[];
  activeNodeId: string | null;
}
