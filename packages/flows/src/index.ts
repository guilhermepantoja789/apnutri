export type FlowOption = {
  label: string;
  next?: string;
  action?: string;
};

export type FlowNode = {
  id: string;
  type: "message" | "buttons" | "list" | "question" | "condition" | "action";
  text?: string;
  options?: FlowOption[];
  field?: string;
  action?: string;
  next?: string;
  condition?: { field: string; equals: string; then: string; else: string };
};

export type FlowDefinition = {
  start: string;
  nodes: FlowNode[];
};

export type OutgoingMessage = {
  type: "text" | "buttons" | "list";
  text: string;
  options?: { id: string; title: string }[];
  action?: string;
};

export type StepResult = {
  node: FlowNode;
  messages: OutgoingMessage[];
  data: Record<string, unknown>;
  currentNodeId: string;
  completed: boolean;
  pendingAction?: string;
  gotoFlow?: string;
};

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const MAX_INPUT_LEN = 2000;
const MAX_DATA_KEYS = 60;

function isSafeFieldKey(key: string | undefined): key is string {
  return Boolean(key && /^[a-zA-Z0-9_]+$/.test(key) && !FORBIDDEN_KEYS.has(key));
}

function interpolate(text: string, data: Record<string, unknown>) {
  return text.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key: string) => {
    if (!isSafeFieldKey(key) || !Object.prototype.hasOwnProperty.call(data, key)) return "";
    return String(data[key] ?? "");
  });
}

export function getNode(def: FlowDefinition, id: string) {
  return def.nodes.find((n) => n.id === id);
}

export function startSession(def: FlowDefinition, extra: Record<string, unknown> = {}): StepResult {
  const node = getNode(def, def.start);
  if (!node) throw new Error("Fluxo sem nó inicial");
  return renderNode(def, node, extra);
}

export function applyInput(
  def: FlowDefinition,
  currentNodeId: string,
  data: Record<string, unknown>,
  input: string,
): StepResult {
  const node = getNode(def, currentNodeId);
  if (!node) throw new Error("Nó atual inexistente");

  const safeInput = input.slice(0, MAX_INPUT_LEN);
  const nextData: Record<string, unknown> = Object.assign(Object.create(null), data);
  let nextId: string | undefined;
  let pendingAction: string | undefined;
  let gotoFlow: string | undefined;

  if (node.type === "buttons" || node.type === "list") {
    const match =
      node.options?.find((o) => o.label.toLowerCase() === safeInput.toLowerCase()) ||
      node.options?.[Number(safeInput) - 1];
    if (!match) {
      return {
        node,
        messages: [
          {
            type: "buttons",
            text: "Não entendi. Escolha uma das opções:",
            options: node.options?.map((o, i) => ({ id: String(i + 1), title: o.label })),
          },
        ],
        data: { ...nextData },
        currentNodeId: node.id,
        completed: false,
      };
    }
    nextData.lastChoice = match.label;
    if (match.action?.startsWith("goto_flow:")) gotoFlow = match.action.slice("goto_flow:".length);
    else if (match.action) pendingAction = match.action;
    nextId = match.next;
  } else if (node.type === "question") {
    if (isSafeFieldKey(node.field) && Object.keys(nextData).length < MAX_DATA_KEYS) {
      nextData[node.field] = safeInput;
    }
    nextData.lastAnswer = safeInput;
    nextId = node.next;
  } else if (node.type === "condition" && node.condition) {
    const condField = node.condition.field;
    const value =
      isSafeFieldKey(condField) && Object.prototype.hasOwnProperty.call(nextData, condField)
        ? String(nextData[condField] ?? "")
        : "";
    nextId = value === node.condition.equals ? node.condition.then : node.condition.else;
  } else if (node.type === "action") {
    nextData.lastChoiceId = safeInput;
    nextData.lastAnswer = safeInput;
    nextId = node.next;
  } else {
    nextId = node.next;
  }

  const plainNextData: Record<string, unknown> = { ...nextData };

  if (gotoFlow) {
    return {
      node,
      messages: [],
      data: plainNextData,
      currentNodeId: node.id,
      completed: false,
      gotoFlow,
      pendingAction,
    };
  }

  if (!nextId) {
    const rendered = renderNode(def, node, plainNextData);
    return { ...rendered, completed: node.type === "message" && !node.next, pendingAction };
  }

  const nextNode = getNode(def, nextId);
  if (!nextNode) {
    return {
      node,
      messages: [{ type: "text", text: "Fluxo encerrado." }],
      data: plainNextData,
      currentNodeId: node.id,
      completed: true,
      pendingAction,
    };
  }

  const rendered = renderNode(def, nextNode, plainNextData);
  return { ...rendered, pendingAction: pendingAction || rendered.pendingAction };
}

export function renderNode(def: FlowDefinition, node: FlowNode, data: Record<string, unknown>): StepResult {
  const text = interpolate(node.text || "", data);
  const messages: OutgoingMessage[] = [];
  let pendingAction: string | undefined;
  let gotoFlow: string | undefined;

  if (node.type === "buttons" || node.type === "list") {
    messages.push({
      type: node.type === "list" ? "list" : "buttons",
      text,
      options: node.options?.map((o, i) => ({ id: String(i + 1), title: o.label })),
    });
  } else if (node.type === "action") {
    pendingAction = node.action;
    if (node.action?.startsWith("goto_flow:")) gotoFlow = node.action.slice("goto_flow:".length);
    messages.push({ type: "text", text, action: node.action });
  } else {
    messages.push({ type: "text", text });
  }

  return {
    node,
    messages,
    data,
    currentNodeId: node.id,
    completed: node.type === "message" && !node.next && !pendingAction,
    pendingAction,
    gotoFlow,
  };
}

export function parseDefinition(raw: unknown): FlowDefinition {
  const def = raw as FlowDefinition;
  if (!def || typeof def.start !== "string" || !def.start || !Array.isArray(def.nodes) || def.nodes.length === 0 || def.nodes.length > 200) {
    throw new Error("Definição de fluxo inválida");
  }
  const seen = new Set<string>();
  for (const n of def.nodes) {
    if (!n || typeof n.id !== "string" || !n.id || seen.has(n.id)) {
      throw new Error("Definição de fluxo inválida");
    }
    seen.add(n.id);
    if (n.field && !isSafeFieldKey(n.field)) {
      throw new Error(`Campo de fluxo não permitido: ${n.field}`);
    }
  }
  if (!seen.has(def.start)) {
    throw new Error("Nó inicial inexistente na definição do fluxo");
  }
  return def;
}
