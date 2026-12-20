import { describe, expect, it, vi } from "vitest";
import {
  canShareFiles,
  fetchFileFromUrl,
  isStandalonePwa,
  parseFilenameFromDisposition,
  shareOrDownloadFile,
} from "../lib/device";

describe("PWA standalone detection and PDF file sharing", () => {
  it("detects standalone PWA via matchMedia, iOS navigator.standalone, or html dataset", () => {
    const mkWin = (opts: {
      standaloneQuery?: boolean;
      fullscreenQuery?: boolean;
      iosStandalone?: boolean;
      datasetStandalone?: string;
    }) =>
      ({
        document: {
          documentElement: {
            dataset: opts.datasetStandalone ? { standalone: opts.datasetStandalone } : {},
          },
        },
        navigator: {
          standalone: opts.iosStandalone,
        },
        matchMedia: (query: string) => ({
          matches:
            (query === "(display-mode: standalone)" && Boolean(opts.standaloneQuery)) ||
            (query === "(display-mode: fullscreen)" && Boolean(opts.fullscreenQuery)),
        }),
      }) as unknown as Window;

    expect(isStandalonePwa(mkWin({}))).toBe(false);
    expect(isStandalonePwa(mkWin({ standaloneQuery: true }))).toBe(true);
    expect(isStandalonePwa(mkWin({ fullscreenQuery: true }))).toBe(true);
    expect(isStandalonePwa(mkWin({ iosStandalone: true }))).toBe(true);
    expect(isStandalonePwa(mkWin({ datasetStandalone: "true" }))).toBe(true);
  });

  it("parses Content-Disposition filenames safely including RFC 5987 UTF-8", () => {
    expect(parseFilenameFromDisposition('inline; filename="plano-emagrecimento.pdf"', "fallback.pdf")).toBe(
      "plano-emagrecimento.pdf",
    );
    expect(parseFilenameFromDisposition("attachment; filename=comprovante.pdf", "fallback.pdf")).toBe("comprovante.pdf");
    expect(
      parseFilenameFromDisposition("attachment; filename*=UTF-8''Plano%20Nutricional%20Jo%C3%A3o.pdf", "fallback.pdf"),
    ).toBe("Plano Nutricional João.pdf");
    expect(parseFilenameFromDisposition('inline; filename="../evil/path.pdf"', "fallback.pdf")).toBe("..evilpath.pdf");
    expect(parseFilenameFromDisposition(null, "fallback.pdf")).toBe("fallback.pdf");
  });

  it("fetches authenticated PDF responses as File objects with filename from header", async () => {
    const fakeResponse = new Response(new Uint8Array([0x25, 0x50, 0x44, 0x46]), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'inline; filename="plano-1800-kcal.pdf"',
      },
    });
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(fakeResponse);

    const file = await fetchFileFromUrl("/api/meal-plans/123/pdf", "fallback.pdf", {
      fetchImpl: fetchMock,
    });

    expect(fetchMock).toHaveBeenCalledWith("/api/meal-plans/123/pdf", {
      credentials: "same-origin",
      cache: "no-store",
    });
    expect(file.name).toBe("plano-1800-kcal.pdf");
    expect(file.type).toBe("application/pdf");
    expect(file.size).toBe(4);
  });

  it("surfaces server JSON error messages when fetching a PDF fails", async () => {
    const fakeError = new Response(JSON.stringify({ error: "Muitas gerações de PDF. Aguarde alguns segundos." }), {
      status: 429,
      headers: { "Content-Type": "application/json" },
    });
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(fakeError);

    await expect(
      fetchFileFromUrl("/api/meal-plans/123/pdf", "fallback.pdf", { fetchImpl: fetchMock }),
    ).rejects.toThrow("Muitas gerações de PDF. Aguarde alguns segundos.");
  });

  it("uses native Web Share API with files when supported", async () => {
    const file = new File(["%PDF-1.4"], "plano.pdf", { type: "application/pdf" });
    const shareMock = vi.fn().mockResolvedValue(undefined);
    const canShareMock = vi.fn().mockReturnValue(true);
    const nav = { share: shareMock, canShare: canShareMock } as unknown as Navigator;
    const downloadMock = vi.fn();

    expect(canShareFiles([file], nav)).toBe(true);
    const result = await shareOrDownloadFile(file, {
      title: "Meu Plano",
      nav,
      downloadImpl: downloadMock,
    });

    expect(result).toBe("shared");
    expect(shareMock).toHaveBeenCalledWith({ files: [file], title: "Meu Plano" });
    expect(downloadMock).not.toHaveBeenCalled();
  });

  it("returns cancelled on AbortError without triggering fallback download", async () => {
    const file = new File(["%PDF-1.4"], "plano.pdf", { type: "application/pdf" });
    const abortErr = Object.assign(new Error("User cancelled"), { name: "AbortError" });
    const nav = {
      share: vi.fn().mockRejectedValue(abortErr),
      canShare: vi.fn().mockReturnValue(true),
    } as unknown as Navigator;
    const downloadMock = vi.fn();

    const result = await shareOrDownloadFile(file, { nav, downloadImpl: downloadMock });
    expect(result).toBe("cancelled");
    expect(downloadMock).not.toHaveBeenCalled();
  });

  it("returns needs_gesture on iOS NotAllowedError so UI can offer 1-tap share sheet", async () => {
    const file = new File(["%PDF-1.4"], "plano.pdf", { type: "application/pdf" });
    const notAllowed = Object.assign(new Error("Gesture expired"), { name: "NotAllowedError" });
    const nav = {
      share: vi.fn().mockRejectedValue(notAllowed),
      canShare: vi.fn().mockReturnValue(true),
    } as unknown as Navigator;
    const downloadMock = vi.fn();

    const result = await shareOrDownloadFile(file, { nav, downloadImpl: downloadMock });
    expect(result).toBe("needs_gesture");
    expect(downloadMock).not.toHaveBeenCalled();
  });

  it("falls back to Blob download when Web Share for files is unavailable", async () => {
    const file = new File(["%PDF-1.4"], "plano.pdf", { type: "application/pdf" });
    const nav = {
      share: vi.fn(),
      canShare: vi.fn().mockReturnValue(false),
    } as unknown as Navigator;
    const downloadMock = vi.fn();

    const result = await shareOrDownloadFile(file, { nav, downloadImpl: downloadMock });
    expect(result).toBe("downloaded");
    expect(downloadMock).toHaveBeenCalledWith(file, "plano.pdf");
  });
});
