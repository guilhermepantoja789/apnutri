import { describe, expect, it } from "vitest";
import {
  CLINICAL_QUESTIONNAIRE_KEYS,
  CLINICAL_QUESTIONNAIRE_LIBRARY,
  compareQuestionnaireScores,
  getClinicalQuestionnaireTemplate,
  scoreClinicalQuestionnaire,
} from "../questionnaires";

function buildAnswersWithExactTotal(
  questionIds: string[],
  targetTotal: number,
  maxPerItem: number,
): Record<string, string> {
  let remaining = targetTotal;
  const answers: Record<string, string> = {};
  for (const id of questionIds) {
    const val = Math.min(maxPerItem, remaining);
    answers[id] = String(val);
    remaining -= val;
  }
  return answers;
}

describe("Clinical Questionnaires Engine (@apnutri/nutrition) — APN-28", () => {
  it("exposes all 4 clinical questionnaire templates with keys and metadata", () => {
    expect(CLINICAL_QUESTIONNAIRE_KEYS).toEqual(["qrm", "dysbiosis", "bristol", "qfa"]);
    expect(CLINICAL_QUESTIONNAIRE_LIBRARY).toHaveLength(4);

    for (const key of CLINICAL_QUESTIONNAIRE_KEYS) {
      const tpl = getClinicalQuestionnaireTemplate(key);
      expect(tpl).toBeDefined();
      expect(tpl?.key).toBe(key);
      expect(tpl?.questions.length).toBeGreaterThan(0);
      expect(tpl?.scoringConfig.bands.length).toBeGreaterThanOrEqual(3);
    }

    expect(getClinicalQuestionnaireTemplate("invalid")).toBeUndefined();
    expect(getClinicalQuestionnaireTemplate(null)).toBeUndefined();
  });

  describe("QRM — Questionário de Rastreamento Metabólico", () => {
    const qrm = getClinicalQuestionnaireTemplate("qrm")!;
    const qIds = qrm.questions.map((q) => q.id);

    it("computes deterministic total score, all 6 domain subscores, and every band boundary", () => {
      const boundaries: Array<[number, string]> = [
        [0, "low"],
        [20, "low"],
        [21, "mild"],
        [40, "mild"],
        [41, "moderate"],
        [70, "moderate"],
        [71, "high"],
        [96, "high"],
      ];

      for (const [target, expectedBand] of boundaries) {
        const answers = buildAnswersWithExactTotal(qIds, target, 4);
        const result = scoreClinicalQuestionnaire("qrm", answers);

        expect(result.templateKey).toBe("qrm");
        expect(result.totalScore).toBe(target);
        expect(result.maxScore).toBe(96);
        expect(result.answeredCount).toBe(qIds.length);
        expect(result.classification.band).toBe(expectedBand);
        expect(result.subscores).toHaveLength(6);

        const sumSubscores = result.subscores.reduce((acc, s) => acc + s.score, 0);
        expect(sumSubscores).toBe(target);
      }
    });

    it("isolates domain subscores accurately across systems", () => {
      const answers: Record<string, string> = {};
      for (const q of qrm.questions) {
        answers[q.id] = q.domain === "digestivo" ? "4" : q.domain === "energia" ? "2" : "0";
      }
      const res = scoreClinicalQuestionnaire("qrm", answers);
      expect(res.totalScore).toBe(24);
      expect(res.classification.band).toBe("mild");

      const dig = res.subscores.find((s) => s.domain === "digestivo")!;
      const ene = res.subscores.find((s) => s.domain === "energia")!;
      const pele = res.subscores.find((s) => s.domain === "pele")!;
      expect(dig.score).toBe(16);
      expect(dig.percentage).toBe(100);
      expect(ene.score).toBe(8);
      expect(ene.percentage).toBe(50);
      expect(pele.score).toBe(0);
    });
  });

  describe("Disbiose — Avaliação de Risco de Disbiose Intestinal", () => {
    const dys = getClinicalQuestionnaireTemplate("dysbiosis")!;
    const qIds = dys.questions.map((q) => q.id);

    it("classifies all risk band boundaries deterministically (low / moderate / high)", () => {
      const boundaries: Array<[number, string, string]> = [
        [0, "low", "Baixo Risco"],
        [10, "low", "Baixo Risco"],
        [11, "moderate", "Risco Moderado"],
        [20, "moderate", "Risco Moderado"],
        [21, "high", "Alto Risco"],
        [30, "high", "Alto Risco"],
      ];

      for (const [target, expectedBand, expectedLabel] of boundaries) {
        const answers = buildAnswersWithExactTotal(qIds, target, 3);
        const result = scoreClinicalQuestionnaire("dysbiosis", answers);

        expect(result.totalScore).toBe(target);
        expect(result.maxScore).toBe(30);
        expect(result.classification.band).toBe(expectedBand);
        expect(result.classification.label).toBe(expectedLabel);
        expect(result.subscores).toHaveLength(5);
        expect(result.subscores.reduce((acc, s) => acc + s.score, 0)).toBe(target);
      }
    });
  });

  describe("Bristol — Escala de Consistência Fecal de Bristol", () => {
    it("classifies every Bristol type from 1 to 7 into constipation, ideal, or accelerated", () => {
      const expectedByType: Record<number, string> = {
        1: "constipation",
        2: "constipation",
        3: "ideal",
        4: "ideal",
        5: "accelerated",
        6: "accelerated",
        7: "accelerated",
      };

      for (let t = 1; t <= 7; t++) {
        const result = scoreClinicalQuestionnaire("bristol", {
          bristol_tipo: String(t),
          bristol_frequencia: "1_a_2_dia",
          bristol_esforco: "1",
          bristol_conforto: "2",
        });

        expect(result.totalScore).toBe(t);
        expect(result.maxScore).toBe(7);
        expect(result.classification.band).toBe(expectedByType[t]);
        expect(result.metadata?.bristolType).toBe(t);
        expect(result.metadata?.bristolFrequency).toBe("1_a_2_dia");
        expect(result.metadata?.contextScore).toBe(3);

        const contextSub = result.subscores.find((s) => s.domain === "contexto_evacuatorio");
        expect(contextSub?.score).toBe(3);
      }
    });
  });

  describe("QFA — Questionário de Frequência Alimentar Simplificado", () => {
    const qfa = getClinicalQuestionnaireTemplate("qfa")!;
    const qIds = qfa.questions.map((q) => q.id);

    it("scores all 7 food groups and classifies all dietary quality bands", () => {
      const boundaries: Array<[number, string]> = [
        [0, "inadequate"],
        [10, "inadequate"],
        [11, "attention"],
        [17, "attention"],
        [18, "good"],
        [22, "good"],
        [23, "excellent"],
        [28, "excellent"],
      ];

      for (const [target, expectedBand] of boundaries) {
        const answers = buildAnswersWithExactTotal(qIds, target, 4);
        const result = scoreClinicalQuestionnaire("qfa", answers);

        expect(result.totalScore).toBe(target);
        expect(result.maxScore).toBe(28);
        expect(result.higherIsBetter).toBe(true);
        expect(result.classification.band).toBe(expectedBand);
        expect(result.subscores).toHaveLength(7);
      }
    });

    it("rewards low intake of ultraprocessados and sugars while rewarding high intake of produce", () => {
      const healthy = scoreClinicalQuestionnaire("qfa", {
        qfa_frutas_hortalicas: "4",
        qfa_cereais_leguminosas: "4",
        qfa_proteinas: "4",
        qfa_lacteos: "3",
        qfa_ultraprocessados: "4", // Raramente / nunca -> 4 pts
        qfa_acucares_bebidas: "4", // Raramente / nunca -> 4 pts
        qfa_hidratacao_fibras: "4",
      });
      expect(healthy.totalScore).toBe(27);
      expect(healthy.classification.band).toBe("excellent");

      const poor = scoreClinicalQuestionnaire("qfa", {
        qfa_frutas_hortalicas: "0",
        qfa_cereais_leguminosas: "1",
        qfa_proteinas: "2",
        qfa_lacteos: "1",
        qfa_ultraprocessados: "0", // Todos os dias -> 0 pts
        qfa_acucares_bebidas: "0", // Todos os dias -> 0 pts
        qfa_hidratacao_fibras: "0",
      });
      expect(poor.totalScore).toBe(4);
      expect(poor.classification.band).toBe("inadequate");
    });
  });

  describe("compareQuestionnaireScores — longitudinal evolution", () => {
    const qrm = getClinicalQuestionnaireTemplate("qrm")!;
    const qrmIds = qrm.questions.map((q) => q.id);

    it("computes QRM improvement delta (68 -> 24 pts = -44 pts) even when input is unsorted", () => {
      const firstScore = scoreClinicalQuestionnaire(
        "qrm",
        buildAnswersWithExactTotal(qrmIds, 68, 4),
      );
      const secondScore = scoreClinicalQuestionnaire(
        "qrm",
        buildAnswersWithExactTotal(qrmIds, 24, 4),
      );

      // Intentionally pass out of chronological order
      const evolution = compareQuestionnaireScores([
        { id: "r2", submittedAt: "2026-12-20T12:00:00.000Z", scoreSummary: secondScore },
        { id: "r1", submittedAt: "2026-10-15T12:00:00.000Z", scoreSummary: firstScore },
      ]);

      expect(evolution.count).toBe(2);
      expect(evolution.firstScore).toBe(68);
      expect(evolution.previousScore).toBe(68);
      expect(evolution.latestScore).toBe(24);
      expect(evolution.deltaFromFirst).toBe(-44);
      expect(evolution.deltaFromPrevious).toBe(-44);
      expect(evolution.trend).toBe("improved");
      expect(evolution.points.map((p) => p.id)).toEqual(["r1", "r2"]);
      expect(evolution.domainDeltas.length).toBe(6);
    });

    it("detects QFA dietary quality improvement when score rises", () => {
      const qfa = getClinicalQuestionnaireTemplate("qfa")!;
      const qfaIds = qfa.questions.map((q) => q.id);
      const s1 = scoreClinicalQuestionnaire("qfa", buildAnswersWithExactTotal(qfaIds, 12, 4));
      const s2 = scoreClinicalQuestionnaire("qfa", buildAnswersWithExactTotal(qfaIds, 24, 4));

      const evo = compareQuestionnaireScores([
        { id: "q1", submittedAt: "2026-11-01T10:00:00.000Z", scoreSummary: s1 },
        { id: "q2", submittedAt: "2026-12-01T10:00:00.000Z", scoreSummary: s2 },
      ]);

      expect(evo.deltaFromPrevious).toBe(12);
      expect(evo.trend).toBe("improved");
    });

    it("evaluates Bristol movement toward ideal zone (Types 3-4) as improved", () => {
      const b1 = scoreClinicalQuestionnaire("bristol", { bristol_tipo: "1" });
      const b2 = scoreClinicalQuestionnaire("bristol", { bristol_tipo: "4" });
      const b3 = scoreClinicalQuestionnaire("bristol", { bristol_tipo: "7" });

      const improvedFromConstipation = compareQuestionnaireScores([
        { id: "b1", submittedAt: "2026-11-01T10:00:00.000Z", scoreSummary: b1 },
        { id: "b2", submittedAt: "2026-12-01T10:00:00.000Z", scoreSummary: b2 },
      ]);
      expect(improvedFromConstipation.trend).toBe("improved");

      const worsenedToAccelerated = compareQuestionnaireScores([
        { id: "b2", submittedAt: "2026-12-01T10:00:00.000Z", scoreSummary: b2 },
        { id: "b3", submittedAt: "2026-12-15T10:00:00.000Z", scoreSummary: b3 },
      ]);
      expect(worsenedToAccelerated.trend).toBe("worsened");
    });

    it("returns insufficient trend for 0 or 1 responses", () => {
      expect(compareQuestionnaireScores([]).trend).toBe("insufficient");

      const single = scoreClinicalQuestionnaire("dysbiosis", { dys_antibiotico: "2" });
      const evo = compareQuestionnaireScores([
        { id: "d1", submittedAt: "2026-12-01T10:00:00.000Z", scoreSummary: single },
      ]);
      expect(evo.count).toBe(1);
      expect(evo.trend).toBe("insufficient");
      expect(evo.deltaFromPrevious).toBeNull();
    });
  });
});
