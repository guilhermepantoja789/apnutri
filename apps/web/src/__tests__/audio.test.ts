import { describe, expect, it } from "vitest";
import { encodeMonoPcmWav, extensionForAudioMime, isUniversalIosAudioMime } from "../lib/audio";

describe("audio cross-platform helpers", () => {
  it("recognizes iOS-universal audio MIME types and rejects WebM/Ogg/Opus", () => {
    expect(isUniversalIosAudioMime("audio/mp4")).toBe(true);
    expect(isUniversalIosAudioMime("audio/mp4;codecs=mp4a.40.2")).toBe(true);
    expect(isUniversalIosAudioMime("video/mp4")).toBe(true);
    expect(isUniversalIosAudioMime("audio/wav")).toBe(true);
    expect(isUniversalIosAudioMime("audio/mpeg")).toBe(true);

    expect(isUniversalIosAudioMime("audio/webm")).toBe(false);
    expect(isUniversalIosAudioMime("audio/webm;codecs=opus")).toBe(false);
    expect(isUniversalIosAudioMime("audio/ogg;codecs=opus")).toBe(false);
    expect(isUniversalIosAudioMime("audio/mp4;codecs=opus")).toBe(false);
    expect(isUniversalIosAudioMime("")).toBe(false);
  });

  it("maps audio MIME types to accurate extensions and normalized MIME", () => {
    expect(extensionForAudioMime("audio/mp4;codecs=mp4a.40.2")).toEqual({
      ext: "m4a",
      normalizedMime: "audio/mp4",
    });
    expect(extensionForAudioMime("video/mp4")).toEqual({
      ext: "m4a",
      normalizedMime: "audio/mp4",
    });
    expect(extensionForAudioMime("audio/wav")).toEqual({
      ext: "wav",
      normalizedMime: "audio/wav",
    });
    expect(extensionForAudioMime("audio/webm;codecs=opus")).toEqual({
      ext: "webm",
      normalizedMime: "audio/webm",
    });
    expect(extensionForAudioMime("audio/ogg;codecs=opus")).toEqual({
      ext: "ogg",
      normalizedMime: "audio/ogg",
    });
  });

  it("encodes a valid RIFF/WAVE 16-bit mono PCM blob", async () => {
    const samples = new Float32Array([0, 0.5, -0.5, 1, -1]);
    const wav = encodeMonoPcmWav(samples, 16000);
    expect(wav.type).toBe("audio/wav");
    expect(wav.size).toBe(44 + samples.length * 2);

    const buf = Buffer.from(await wav.arrayBuffer());
    expect(buf.toString("ascii", 0, 4)).toBe("RIFF");
    expect(buf.toString("ascii", 8, 12)).toBe("WAVE");
    expect(buf.toString("ascii", 12, 16)).toBe("fmt ");
    expect(buf.readUInt16LE(20)).toBe(1); // PCM
    expect(buf.readUInt16LE(22)).toBe(1); // mono
    expect(buf.readUInt32LE(24)).toBe(16000); // sampleRate
    expect(buf.readUInt16LE(34)).toBe(16); // bitsPerSample
    expect(buf.toString("ascii", 36, 40)).toBe("data");
    expect(buf.readUInt32LE(40)).toBe(samples.length * 2);
  });
});
