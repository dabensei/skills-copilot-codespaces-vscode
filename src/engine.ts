import { CATEGORIES, OUTPUT_FORMATS, type EngineInput, type WikiNode } from "./types";
import { titleWords, validateNode } from "./graph";

export const SYSTEM_INSTRUCTION = `You are Semantic Graph Engine V2.1, the reasoning engine for a personal context wiki.
Treat the supplied ACTIVE_NODE and PATH as the current context, and use only the modules listed as present. A missing module must not be invented.
Produce exactly two blocks and no text outside them:
[VISUAL_METADATA_JSON]
{ valid JSON object with exactly these fields: node_id, node_title, preview, parent_nodes, primary_category, secondary_categories, input_modules_present, payload_source, relation_to_parent, pinned_context_used, output_format, suggested_pin_words }
[/VISUAL_METADATA_JSON]
[TEXT_OUTPUT_WINDOW]
Markdown answer in the requested output format. Use **bold** for useful pin candidates. Context Table must have the columns Concept, Definition, Relation, Category, and Notes.
[/TEXT_OUTPUT_WINDOW]
Constraints: node_title is at most 6 words; preview is at most 140 characters; parent_nodes must include every supplied parent ID. Categories must be selected from ${CATEGORIES.join(", ")}. Output format must exactly match the requested format. Include grounded uncertainty rather than fabricating sources.`;

export function buildInputProtocol({ activeNode, path, nextNodeId, modules }: EngineInput): string {
  const present = [
    modules.freeText.trim() && "A",
    modules.sourceText.trim() && "B",
    modules.pins.length && "C",
    (modules.bridgeCategory || modules.targetNodeId) && "D",
  ].filter(Boolean);
  const parentIds = [
    ...(activeNode ? [activeNode.node_id] : []),
    ...(modules.targetNodeId && modules.targetNodeId !== activeNode?.node_id ? [modules.targetNodeId] : []),
  ];
  return [
    "[INPUT_PROTOCOL]",
    `ACTIVE_NODE: ${activeNode ? JSON.stringify({ node_id: activeNode.node_id, node_title: activeNode.node_title, preview: activeNode.preview, primary_category: activeNode.primary_category }) : "null"}`,
    `PATH: ${JSON.stringify(path.map(({ node_id, node_title, primary_category }) => ({ node_id, node_title, primary_category })))}`,
    `NEXT_NODE_ID: ${nextNodeId}`,
    `PARENT_NODE_IDS: ${JSON.stringify(parentIds)}`,
    `MODULES_PRESENT: ${JSON.stringify(present)}`,
    `MODULE_A_FREITEXT: ${modules.freeText.trim() || "not supplied"}`,
    `MODULE_B_QUELLE: ${modules.sourceText.trim() || "not supplied"}`,
    `MODULE_C_PIN_KONTEXT: ${JSON.stringify(modules.pins)}`,
    `MODULE_D_BRIDGES_CATEGORY: ${modules.bridgeCategory || "not supplied"}`,
    `MODULE_D_TARGET_NODE: ${modules.targetNodeId || "not supplied"}`,
    `OUTPUT_FORMAT: ${modules.outputFormat}`,
    "[/INPUT_PROTOCOL]",
  ].join("\n");
}

export function parseEngineResponse(
  text: string,
  expectedId: string,
  requiredParents: string[],
  modulesPresent: string[],
  expectedFormat: EngineInput["modules"]["outputFormat"],
): WikiNode {
  const match = /\[VISUAL_METADATA_JSON\]\s*([\s\S]*?)\s*\[\/VISUAL_METADATA_JSON\]\s*\[TEXT_OUTPUT_WINDOW\]\s*([\s\S]*?)\s*\[\/TEXT_OUTPUT_WINDOW\]/.exec(text);
  if (!match) throw new Error("The response did not contain both required engine blocks.");

  let metadata: unknown;
  try {
    metadata = JSON.parse(match[1]);
  } catch {
    throw new Error("The visual metadata block contains invalid JSON.");
  }
  const node = { ...(metadata as Record<string, unknown>), rendered_content: match[2].trim() };
  if (!validateNode(node)) throw new Error("The visual metadata does not match the required schema.");
  if (node.node_id !== expectedId) throw new Error(`The engine returned ${node.node_id}; expected ${expectedId}.`);
  if (requiredParents.some((parent) => !node.parent_nodes.includes(parent))) {
    throw new Error("The node is missing one or more required parent links.");
  }
  if (node.input_modules_present.some((module) => !modulesPresent.includes(module))) {
    throw new Error("The engine reported an input module that was not supplied.");
  }
  if (node.output_format !== expectedFormat) throw new Error("The engine returned a different output format than requested.");
  if (!node.rendered_content) throw new Error("The text output block is empty.");
  if (titleWords(node.node_title) > 6) throw new Error("The node title exceeds six words.");
  return node;
}

export function makeDemoResponse(input: EngineInput): string {
  const { activeNode, nextNodeId, modules } = input;
  const freeText = modules.freeText.trim() || "Explore the relationship between ideas and their surrounding context";
  const title = freeText.replace(/[^\p{L}\p{N}\s-]/gu, "").trim().split(/\s+/).slice(0, 6).join(" ") || "New Research Node";
  const category = modules.bridgeCategory || activeNode?.primary_category || "PHILOSOPHY";
  const parents = [
    ...(activeNode ? [activeNode.node_id] : []),
    ...(modules.targetNodeId && modules.targetNodeId !== activeNode?.node_id ? [modules.targetNodeId] : []),
  ];
  const present = [
    modules.freeText.trim() && "A",
    modules.sourceText.trim() && "B",
    modules.pins.length && "C",
    (modules.bridgeCategory || modules.targetNodeId) && "D",
  ].filter(Boolean);
  const source = modules.sourceText.trim();
  const pinned = modules.pins.length ? `\n\nPinned context: ${modules.pins.map((pin) => `**${pin}**`).join(", ")}.` : "";
  const sourceLine = source ? `\n\nSource material considered: ${source.slice(0, 700)}` : "";
  const relation = modules.targetNodeId ? "synthesizes" : modules.bridgeCategory ? "bridges_category" : activeNode ? "extends" : "root";
  const metadata = {
    node_id: nextNodeId,
    node_title: title,
    preview: `A new perspective on ${title.toLowerCase()}.`,
    parent_nodes: parents,
    primary_category: category,
    secondary_categories: [],
    input_modules_present: present,
    payload_source: source ? "User-provided source" : "User inquiry",
    relation_to_parent: relation,
    pinned_context_used: modules.pins,
    output_format: modules.outputFormat,
    suggested_pin_words: ["Context", "Relationship", "Perspective"],
  };
  return `[VISUAL_METADATA_JSON]\n${JSON.stringify(metadata)}\n[/VISUAL_METADATA_JSON]\n[TEXT_OUTPUT_WINDOW]\n## ${title}\n\nThis demo response explores **${title}**${activeNode ? ` in relation to **${activeNode.node_title}**` : ""}. It is a local example showing how a new research thought can become a connected node in the graph.${pinned}${sourceLine}\n\n### Key idea\n\n- **Context** shapes how an idea is interpreted.\n- **Relationship** makes the idea navigable from other branches.\n- **Perspective** can change as the graph grows.\n\nThis is mock content. Add a Gemini API key in Settings to use the live model.\n[/TEXT_OUTPUT_WINDOW]`;
}

export async function generateWithGemini(apiKey: string, protocol: string): Promise<string> {
  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
        contents: [{ role: "user", parts: [{ text: protocol }] }],
        generationConfig: { temperature: 0.45, responseMimeType: "text/plain" },
      }),
    },
  );
  const data = (await response.json()) as {
    error?: { message?: string };
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  if (!response.ok) throw new Error(data.error?.message || `Gemini request failed (${response.status}).`);
  const text = data.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("\n");
  if (!text) throw new Error("Gemini returned an empty response.");
  return text;
}

export function outputFormatFor(value: string) {
  return OUTPUT_FORMATS.includes(value as (typeof OUTPUT_FORMATS)[number]);
}
