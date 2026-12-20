import { describe, expect, it } from "vitest";
import { applyInput, parseDefinition, startSession, type FlowDefinition } from "../index";

describe("@apnutri/flows security & state machine", () => {
  const sampleFlow: FlowDefinition = {
    start: "welcome",
    nodes: [
      { id: "welcome", type: "question", text: "Olá {name}! Qual seu objetivo?", field: "goal", next: "done" },
      { id: "done", type: "message", text: "Objetivo registrado: {goal} {constructor}" },
    ],
  };

  it("does not leak Object.prototype properties during interpolation", () => {
    const started = startSession(sampleFlow, { name: "Ana" });
    expect(started.messages[0].text).toBe("Olá Ana! Qual seu objetivo?");

    const next = applyInput(sampleFlow, "welcome", started.data, "Hipertrofia");
    expect(next.messages[0].text).toBe("Objetivo registrado: Hipertrofia ");
    expect(next.messages[0].text).not.toContain("function Object");
  });

  it("rejects __proto__/constructor fields in parseDefinition", () => {
    expect(() =>
      parseDefinition({
        start: "a",
        nodes: [{ id: "a", type: "question", field: "__proto__" }],
      }),
    ).toThrow(/não permitido/);
  });

  it("truncates oversized user inputs to prevent session bloat", () => {
    const started = startSession(sampleFlow, { name: "Ana" });
    const next = applyInput(sampleFlow, "welcome", started.data, "A".repeat(5000));
    expect(String(next.data.goal).length).toBe(2000);
  });
});
