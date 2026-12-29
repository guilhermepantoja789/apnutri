import { describe, expect, it } from "vitest";
import {
  LAB_EXAM_PRESETS,
  classifyBiomarkerValue,
  computeHomaIr,
  formatBiomarkerRange,
  getLabExamPreset,
  resolveBiomarkerRanges,
  type BiomarkerRangeSpec,
} from "../lab-exams";

describe("Lab Exams — Biomarker Classification & Presets (APN-19)", () => {
  const vitaminD: BiomarkerRangeSpec = {
    refMinMale: 20,
    refMaxMale: 100,
    refMinFemale: 20,
    refMaxFemale: 100,
    optMinMale: 40,
    optMaxMale: 70,
    optMinFemale: 40,
    optMaxFemale: 70,
  };

  const ferritin: BiomarkerRangeSpec = {
    refMinMale: 30,
    refMaxMale: 400,
    refMinFemale: 15,
    refMaxFemale: 200,
    optMinMale: 80,
    optMaxMale: 200,
    optMinFemale: 60,
    optMaxFemale: 150,
  };

  const hdl: BiomarkerRangeSpec = {
    refMinMale: 40,
    refMaxMale: null,
    refMinFemale: 50,
    refMaxFemale: null,
    optMinMale: 55,
    optMaxMale: null,
    optMinFemale: 60,
    optMaxFemale: null,
  };

  const pcrUs: BiomarkerRangeSpec = {
    refMinMale: null,
    refMaxMale: 5.0,
    refMinFemale: null,
    refMaxFemale: 5.0,
    optMinMale: null,
    optMaxMale: 1.0,
    optMinFemale: null,
    optMaxFemale: 1.0,
  };

  it("classifies two-sided biomarker ranges accurately across LOW, NORMAL, OPTIMAL, and HIGH", () => {
    expect(classifyBiomarkerValue(18, vitaminD, "FEMALE")).toBe("LOW");
    expect(classifyBiomarkerValue(20, vitaminD, "FEMALE")).toBe("NORMAL");
    expect(classifyBiomarkerValue(35, vitaminD, "FEMALE")).toBe("NORMAL");
    expect(classifyBiomarkerValue(40, vitaminD, "FEMALE")).toBe("OPTIMAL");
    expect(classifyBiomarkerValue(55, vitaminD, "FEMALE")).toBe("OPTIMAL");
    expect(classifyBiomarkerValue(70, vitaminD, "FEMALE")).toBe("OPTIMAL");
    expect(classifyBiomarkerValue(85, vitaminD, "FEMALE")).toBe("NORMAL");
    expect(classifyBiomarkerValue(100, vitaminD, "FEMALE")).toBe("NORMAL");
    expect(classifyBiomarkerValue(105, vitaminD, "FEMALE")).toBe("HIGH");
  });

  it("respects biological sex differences in reference and optimal ranges", () => {
    // Ferritin 25 ng/mL: LOW for male (< 30), NORMAL for female (15..200)
    expect(classifyBiomarkerValue(25, ferritin, "MALE")).toBe("LOW");
    expect(classifyBiomarkerValue(25, ferritin, "FEMALE")).toBe("NORMAL");

    // Ferritin 70 ng/mL: NORMAL for male (opt 80..200), OPTIMAL for female (opt 60..150)
    expect(classifyBiomarkerValue(70, ferritin, "MALE")).toBe("NORMAL");
    expect(classifyBiomarkerValue(70, ferritin, "FEMALE")).toBe("OPTIMAL");

    // Ferritin 220 ng/mL: NORMAL for male (ref <= 400), HIGH for female (> 200)
    expect(classifyBiomarkerValue(220, ferritin, "MALE")).toBe("NORMAL");
    expect(classifyBiomarkerValue(220, ferritin, "FEMALE")).toBe("HIGH");
  });

  it("handles lower-bounded (HDL) and upper-bounded (PCR-us) markers cleanly", () => {
    // HDL
    expect(classifyBiomarkerValue(38, hdl, "MALE")).toBe("LOW");
    expect(classifyBiomarkerValue(45, hdl, "MALE")).toBe("NORMAL");
    expect(classifyBiomarkerValue(60, hdl, "MALE")).toBe("OPTIMAL");

    expect(classifyBiomarkerValue(45, hdl, "FEMALE")).toBe("LOW");
    expect(classifyBiomarkerValue(55, hdl, "FEMALE")).toBe("NORMAL");
    expect(classifyBiomarkerValue(65, hdl, "FEMALE")).toBe("OPTIMAL");

    // PCR-us
    expect(classifyBiomarkerValue(0.6, pcrUs, "MALE")).toBe("OPTIMAL");
    expect(classifyBiomarkerValue(1.0, pcrUs, "MALE")).toBe("OPTIMAL");
    expect(classifyBiomarkerValue(2.4, pcrUs, "MALE")).toBe("NORMAL");
    expect(classifyBiomarkerValue(5.0, pcrUs, "MALE")).toBe("NORMAL");
    expect(classifyBiomarkerValue(6.2, pcrUs, "MALE")).toBe("HIGH");
  });

  it("falls back safely when sex is omitted or only one sex range is populated", () => {
    const partialSpec: BiomarkerRangeSpec = {
      refMinMale: 10,
      refMaxMale: 50,
      optMinMale: 20,
      optMaxMale: 40,
    };
    expect(resolveBiomarkerRanges(partialSpec, null)).toEqual({
      refMin: 10,
      refMax: 50,
      optMin: 20,
      optMax: 40,
    });
    expect(classifyBiomarkerValue(30, partialSpec, null)).toBe("OPTIMAL");
    expect(() => classifyBiomarkerValue(Number.NaN, vitaminD, "FEMALE")).toThrow();
  });

  it("computes HOMA-IR and formats range labels cleanly", () => {
    expect(computeHomaIr(90, 6)).toBe(1.33);
    expect(computeHomaIr(0, 6)).toBeNull();
    expect(formatBiomarkerRange(40, 70, "ng/mL")).toBe("40 – 70 ng/mL");
    expect(formatBiomarkerRange(55, null, "mg/dL")).toBe("≥ 55 mg/dL");
    expect(formatBiomarkerRange(null, 1.0, "mg/L")).toBe("≤ 1 mg/L");
    expect(formatBiomarkerRange(null, null)).toBe("—");
  });

  it("exposes all four clinical exam order presets", () => {
    const keys = LAB_EXAM_PRESETS.map((p) => p.key);
    expect(keys).toEqual(["rotina_metabolica", "esportiva", "gestante", "vegetariano"]);
    for (const preset of LAB_EXAM_PRESETS) {
      expect(preset.biomarkerSlugs.length).toBeGreaterThanOrEqual(10);
      expect(getLabExamPreset(preset.key)).toEqual(preset);
    }
    expect(getLabExamPreset("unknown")).toBeUndefined();
  });
});
