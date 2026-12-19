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

function interpolate(text: string, data: Record<string, unknown>) {
  return text.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key) => String(data[key] ?? ""));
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

  const nextData = { ...data };
  let nextId: string | undefined;
  let pendingAction: string | undefined;
  let gotoFlow: string | undefined;

  if (node.type === "buttons" || node.type === "list") {
    const match =
      node.options?.find((o) => o.label.toLowerCase() === input.toLowerCase()) ||
      node.options?.[Number(input) - 1];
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
        data: nextData,
        currentNodeId: node.id,
        completed: false,
      };
    }
    nextData.lastChoice = match.label;
    if (match.action?.startsWith("goto_flow:")) gotoFlow = match.action.slice("goto_flow:".length);
    else if (match.action) pendingAction = match.action;
    nextId = match.next;
  } else if (node.type === "question") {
    if (node.field) nextData[node.field] = input;
    nextData.lastAnswer = input;
    nextId = node.next;
  } else if (node.type === "condition" && node.condition) {
    const value = String(nextData[node.condition.field] ?? "");
    nextId = value === node.condition.equals ? node.condition.then : node.condition.else;
  } else if (node.type === "action") {
    nextData.lastChoiceId = input;
    nextData.lastAnswer = input;
    nextId = node.next;
  } else {
    nextId = node.next;
  }

  if (gotoFlow) {
    return {
      node,
      messages: [],
      data: nextData,
      currentNodeId: node.id,
      completed: false,
      gotoFlow,
      pendingAction,
    };
  }

  if (!nextId) {
    const rendered = renderNode(def, node, nextData);
    return { ...rendered, completed: node.type === "message" && !node.next, pendingAction };
  }

  const nextNode = getNode(def, nextId);
  if (!nextNode) {
    return {
      node,
      messages: [{ type: "text", text: "Fluxo encerrado." }],
      data: nextData,
      currentNodeId: node.id,
      completed: true,
      pendingAction,
    };
  }

  const rendered = renderNode(def, nextNode, nextData);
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
  if (!def?.start || !Array.isArray(def.nodes)) throw new Error("Definição de fluxo inválida");
  return def;
}
