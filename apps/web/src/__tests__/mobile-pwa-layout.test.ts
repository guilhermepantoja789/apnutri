import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const WEB_SRC = path.resolve(__dirname, "..");

function readWebFile(relPath: string): string {
  return fs.readFileSync(path.join(WEB_SRC, relPath), "utf8");
}

describe("Mobile PWA layout, padding & long-text overflow safeguards (APN-9)", () => {
  it("guards global CSS primitives against horizontal blowout and staging banner viewport clipping", () => {
    const css = readWebFile("app/globals.css");

    // Cards & soft cards must shrink inside CSS Grid/Flex tracks so overflow-x: clip never cuts right-side padding
    expect(css).toMatch(/\.card\s*\{[^}]*min-width:\s*0;[^}]*max-width:\s*100%;/s);
    expect(css).toMatch(/\.card-soft\s*\{[^}]*min-width:\s*0;[^}]*max-width:\s*100%;/s);

    // PWA frame must share viewport cleanly when preceded by a top banner (e.g. staging bar)
    expect(css).toContain("body:has(> .pwa-frame)");
    expect(css).toMatch(/\.pwa-scroll\s*\{[^}]*min-width:\s*0;/s);

    // Inputs, buttons, segmented controls & chat bubbles must stay contained on narrow screens
    expect(css).toMatch(/\.input\s*\{[^}]*min-width:\s*0;[^}]*max-width:\s*100%;/s);
    expect(css).toMatch(/\.btn\s*\{[^}]*max-width:\s*100%;[^}]*white-space:\s*normal;/s);
    expect(css).toMatch(/\.segmented-item\s*\{[^}]*min-width:\s*0;/s);
    expect(css).toMatch(/\.chat-bubble-in\s*\{[^}]*overflow-wrap:\s*anywhere;/s);
    expect(css).toMatch(/\.chat-bubble-out\s*\{[^}]*overflow-wrap:\s*anywhere;/s);
  });

  it("keeps DirectChat and ChatPanel bubbles, media, and composer bars safe on narrow mobile viewports", () => {
    const directChat = readWebFile("components/direct-chat.tsx");
    const chatPanel = readWebFile("components/chat-panel.tsx");

    // Composer inputs must have min-w-0 flex-1 so send/mic/camera buttons never get pushed out
    expect(directChat).toMatch(/className="input[^"]*min-w-0 flex-1/);
    expect(chatPanel).toMatch(/className="input[^"]*min-w-0 flex-1/);

    // Chat text bubbles must force safe wrapping for long tokens/URLs
    expect(directChat).toContain("[overflow-wrap:anywhere]");
    expect(chatPanel).toContain("[overflow-wrap:anywhere]");

    // DirectChat media must never exceed bubble width (no hardcoded min-w-[200px] or fixed w-56 without cap)
    expect(directChat).not.toContain('min-w-[200px]');
    expect(directChat).not.toContain('w-56 max-w-full');
    expect(directChat).toContain("min-w-[min(200px,100%)]");

    // ChatPanel quick-reply options bar must cap height and scroll internally
    expect(chatPanel).toContain("max-h-36");
    expect(chatPanel).toContain("overflow-y-auto");
  });

  it("applies safe-area and min-w-0 containment in PatientAppChrome, AdminNav and ResponsiveDialog", () => {
    const patientChrome = readWebFile("components/patient-app-chrome.tsx");
    const adminNav = readWebFile("components/admin/admin-nav.tsx");
    const dialog = readWebFile("components/ui/responsive-dialog.tsx");

    expect(patientChrome).toContain("px-safe flex min-h-0 min-w-0");
    expect(patientChrome).toContain("pwa-scroll px-safe min-w-0");
    expect(patientChrome).toContain("w-full min-w-0 max-w-5xl");

    expect(adminNav).toContain("pwa-scroll px-safe min-w-0");
    expect(adminNav).toContain("w-full min-w-0 max-w-6xl");

    expect(dialog).toContain("min-w-0 w-full flex-col overflow-hidden");
    expect(dialog).toContain("[overflow-wrap:anywhere]");
    expect(dialog).toContain("pwa-scroll min-w-0 flex-1");
  });

  it("ensures long text in patient cards (Plano, Diário, Feed, Comunidade, Acompanhamento) wraps cleanly", () => {
    const plano = readWebFile("app/conta/plano/ui.tsx");
    const diario = readWebFile("app/conta/diario/ui.tsx");
    const feed = readWebFile("app/conta/feed/ui.tsx");
    const comunidadeUi = readWebFile("app/conta/comunidade/ui.tsx");
    const acompanhamento = readWebFile("app/conta/acompanhamento/page.tsx");

    // Meal plan items wrap gracefully when Trocas button is present & <pre> wraps long unbroken strings
    expect(plano).toContain("basis-[210px]");
    expect(plano).toContain("whitespace-pre-wrap break-words [overflow-wrap:anywhere]");

    // Diary 3-column quick-action bar uses compact mobile horizontal padding and min-w-0
    expect(diario).toContain("btn btn-primary btn-sm min-w-0 !px-2 sm:!px-3.5");

    // Feed comments & long post bodies wrap safely and comment input does not clip send button
    expect(feed).toMatch(/className="input[^"]*min-w-0 flex-1/);
    expect(feed).toContain("whitespace-pre-wrap break-words [overflow-wrap:anywhere]");

    // Community posts and follow-up answers preserve line breaks and wrap long words
    expect(comunidadeUi).toContain("whitespace-pre-wrap break-words [overflow-wrap:anywhere]");
    expect(acompanhamento).toContain("whitespace-pre-wrap break-words [overflow-wrap:anywhere]");
  });
});
