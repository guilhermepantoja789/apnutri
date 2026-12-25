import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BLE_SCALE_PROTOCOL_LABELS } from "../lib/ble-scale-protocols";
import { formatScaleDeviceName, readBleBodyScale, type BleReadProgress } from "../lib/device";

const MODEL_SPECIFIC_PATTERN = /\b(b-?max|bm-?a15|okok|yoda\d*|chipsea|qingniu|fitdays|inbody)\b/i;

describe("Model-agnostic Bluetooth scale UI & helpers (APN-5)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("formats BLE scale device names without hardcoding any specific brand or model", () => {
    expect(formatScaleDeviceName(undefined)).toBe("Balança Bluetooth (BLE)");
    expect(formatScaleDeviceName("")).toBe("Balança Bluetooth (BLE)");
    expect(formatScaleDeviceName("   ")).toBe("Balança Bluetooth (BLE)");
    expect(formatScaleDeviceName("Yoda1")).toBe("Yoda1");
    expect(formatScaleDeviceName("MI_SCALE")).toBe("MI_SCALE");
    expect(formatScaleDeviceName("  QN-Scale  ")).toBe("QN-Scale");
  });

  it("uses model- and app-agnostic labels for all BLE scale protocols", () => {
    for (const label of Object.values(BLE_SCALE_PROTOCOL_LABELS)) {
      expect(label.trim().length).toBeGreaterThan(0);
      expect(label).not.toMatch(MODEL_SPECIFIC_PATTERN);
    }
  });

  it("emits model-agnostic error message when Web Bluetooth is unavailable", async () => {
    vi.stubGlobal("navigator", {});
    await expect(readBleBodyScale()).rejects.toThrow(/Web Bluetooth não suportado/i);
    await expect(readBleBodyScale()).rejects.not.toThrow(MODEL_SPECIFIC_PATTERN);
  });

  it("emits model-agnostic progress and reading metadata across any BLE scale", async () => {
    const progressEvents: BleReadProgress[] = [];
    const listeners = new Map<string, Array<(e: { target: { value?: DataView; uuid?: string } }) => void>>();

    const fakeChar = {
      uuid: "00002a9d-0000-1000-8000-00805f9b34fb",
      properties: { notify: true },
      addEventListener: (ev: string, cb: (e: { target: { value?: DataView; uuid?: string } }) => void) => {
        listeners.set(ev, [...(listeners.get(ev) ?? []), cb]);
      },
      startNotifications: async () => {
        // Emit stabilized SIG Weight Scale frame (70.0 kg -> 14000 = 0x36B0 LE)
        setTimeout(() => {
          const bytes = new Uint8Array([0x00, 0xb0, 0x36]);
          const dv = new DataView(bytes.buffer);
          for (const cb of listeners.get("characteristicvaluechanged") ?? []) {
            cb({ target: { value: dv, uuid: fakeChar.uuid } });
          }
        }, 5);
        return fakeChar;
      },
    };

    const fakeService = {
      uuid: "0000181d-0000-1000-8000-00805f9b34fb",
      getCharacteristics: async () => [fakeChar],
      getCharacteristic: async () => fakeChar,
    };

    const fakeDevice = {
      id: "scale-1",
      name: "SmartScale-X",
      gatt: {
        connected: true,
        connect: async () => ({
          connected: true,
          disconnect: () => {},
          getPrimaryService: async (uuid: number | string) => {
            if (uuid === 0x181d) return fakeService;
            throw new Error("not found");
          },
        }),
        disconnect: () => {},
      },
    };

    vi.stubGlobal("navigator", {
      bluetooth: {
        requestDevice: async () => fakeDevice,
      },
    });

    const reading = await readBleBodyScale({
      timeoutMs: 1_000,
      onProgress: (p) => progressEvents.push(p),
    });

    expect(reading.weightKg).toBe(70);
    expect(reading.deviceName).toBe("SmartScale-X");
    expect(reading.protocolLabel).toBe("Bluetooth SIG Balança (0x181D)");
    expect(progressEvents.length).toBeGreaterThanOrEqual(3);
    for (const ev of progressEvents) {
      expect(ev.message).not.toMatch(MODEL_SPECIFIC_PATTERN);
    }
  });

  it("keeps BioimpedanceTools UI and Integracoes BLE card free of model-specific strings", () => {
    const bioToolsPath = path.resolve(__dirname, "../components/bioimpedance-tools.tsx");
    const bioToolsSrc = fs.readFileSync(bioToolsPath, "utf8");
    expect(bioToolsSrc).not.toMatch(MODEL_SPECIFIC_PATTERN);

    const biaPanelPath = path.resolve(__dirname, "../components/bia-composition-panel.tsx");
    const biaPanelSrc = fs.readFileSync(biaPanelPath, "utf8");
    expect(biaPanelSrc).not.toMatch(MODEL_SPECIFIC_PATTERN);

    const integracoesPath = path.resolve(__dirname, "../app/admin/integracoes/page.tsx");
    const integracoesSrc = fs.readFileSync(integracoesPath, "utf8");
    expect(integracoesSrc).not.toMatch(MODEL_SPECIFIC_PATTERN);
  });
});
