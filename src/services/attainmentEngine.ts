import { getProgramOutcomes } from '../data/subjectTemplates.ts';
import type {
  AssessmentCategory,
  AssessmentComponent,
  AssessmentGateInfo,
  AttainmentCalculationResult,
  CoAttainmentResult,
  MappingLevel,
  PoFramework,
  PoPsoAttainmentResult,
  QuestionAttainmentResult,
  QuestionItem,
  QuestionPairChoice,
  QuestionPaper,
  SeeModuleChoices,
  SeeModuleNumber,
  Student,
  StudentAttainmentResult,
  StudentCoScore,
  StudentMarkRecord,
  StudentSection,
  SubjectConfig,
  ThresholdConfig,
  WorkflowStatus,
} from '../types/academic.ts';

export function normalizeStudentSection(
  raw: unknown,
  fallbackSerial?: number
): StudentSection {
  const s = String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
  if (s === 'BATCH2' || s === 'D2' || s === '2') return 'Batch 2';
  if (s === 'BATCH1' || s === 'D1' || s === '1') return 'Batch 1';
  if (fallbackSerial !== undefined && fallbackSerial > 30) return 'Batch 2';
  return 'Batch 1';
}

/**
 * Strictly parses a numeric mark/score.
 * Returns null for null, undefined, empty string, NaN, or non-finite values.
 * Never coerces blank/NULL into 0; explicit numeric 0 returns 0.
 */
export function parseValidMark(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'string' && val.trim() === '') return null;
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num) || Number.isNaN(num)) return null;
  return num;
}

export function isExcludedAssessment(
  asm: Pick<AssessmentComponent, 'id' | 'category' | 'name'>
): boolean {
  const cat = String(asm.category ?? '').trim().toUpperCase();
  const id = String(asm.id ?? '').trim().toUpperCase();
  const name = String(asm.name ?? '').trim().toUpperCase();
  return cat === 'IA3' || id === 'IA3' || /^IA\s*3\b/.test(name) || cat === 'CCA';
}

const INTERNAL_CATEGORIES = new Set<AssessmentCategory>([
  'IA1',
  'IA2',
  'LAB',
  'PROJECT',
]);

export function getQuestionMainGroup(
  q: Pick<QuestionItem, 'questionNo' | 'mainQuestionGroup'>,
  maxGroup = 4
): number | null {
  if (
    typeof q.mainQuestionGroup === 'number' &&
    q.mainQuestionGroup >= 1 &&
    q.mainQuestionGroup <= maxGroup
  ) {
    return q.mainQuestionGroup;
  }
  const m = q.questionNo.trim().match(/^Q?\s*(\d{1,2})\s*(?:\(?[a-z]\)?)?/i);
  if (!m) return null;
  const num = Number(m[1]);
  if (num >= 1 && num <= maxGroup) return num;
  return null;
}

export function getSeeModuleForGroup(group: number | null): SeeModuleNumber | null {
  if (!group || group < 1 || group > 10) return null;
  return Math.ceil(group / 2) as SeeModuleNumber;
}

export function pairIncludesGroup(
  pair: QuestionPairChoice | null | undefined,
  group: number | null
): boolean {
  if (!pair || !group) return false;
  return pair.split('&').some((part) => Number(part) === group);
}

export function normalizeQuestionPairChoice(raw: unknown): QuestionPairChoice | null {
  if (!raw) return null;
  const digits = String(raw)
    .replace(/[^1-4]/g, '')
    .split('')
    .filter((d, i, arr) => arr.indexOf(d) === i)
    .sort()
    .join('');
  if (digits.length !== 2) return null;
  const candidate = `${digits[0]}&${digits[1]}` as QuestionPairChoice;
  const valid: QuestionPairChoice[] = ['1&2', '1&3', '1&4', '2&3', '2&4', '3&4'];
  return valid.includes(candidate) ? candidate : null;
}

export function detectPairFromQuestionMarks(
  questions: QuestionItem[],
  questionMarks: Record<string, number | null> | undefined
): QuestionPairChoice | null {
  if (!questionMarks) return null;
  const groups = new Set<number>();
  for (const q of questions) {
    const val = parseValidMark(questionMarks[q.id]);
    if (val !== null) {
      const g = getQuestionMainGroup(q, 4);
      if (g) groups.add(g);
    }
  }
  if (groups.size === 2) {
    const sorted = Array.from(groups).sort((a, b) => a - b);
    return `${sorted[0]}&${sorted[1]}` as QuestionPairChoice;
  }
  return null;
}

export function detectSeeChoicesFromQuestionMarks(
  questions: QuestionItem[],
  questionMarks: Record<string, number | null> | undefined
): SeeModuleChoices {
  const choices: SeeModuleChoices = {};
  if (!questionMarks) return choices;

  const groupsByMod: Record<number, Set<number>> = {
    1: new Set(),
    2: new Set(),
    3: new Set(),
    4: new Set(),
    5: new Set(),
  };

  for (const q of questions) {
    const val = parseValidMark(questionMarks[q.id]);
    if (val !== null) {
      const g = getQuestionMainGroup(q, 10);
      const mod = getSeeModuleForGroup(g);
      if (g && mod) {
        groupsByMod[mod].add(g);
      }
    }
  }

  for (const mod of [1, 2, 3, 4, 5] as const) {
    if (groupsByMod[mod].size === 1) {
      choices[mod] = Array.from(groupsByMod[mod])[0];
    }
  }
  return choices;
}

export function computeScaledMark(
  rawMark: number | null,
  rawMax: number,
  scaledMax: number
): number | null {
  const valid = parseValidMark(rawMark);
  if (valid === null) return null;
  if (rawMax <= 0) return 0;
  const scaled = (valid / rawMax) * scaledMax;
  return Number(scaled.toFixed(2));
}

function round2(n: number): number {
  return Number((n + (n >= 0 ? 1e-12 : -1e-12)).toFixed(2));
}

export function pctToAttainmentLevel(
  pct: number,
  thresholds: Pick<ThresholdConfig, 'level3MinPct' | 'level2MinPct' | 'level1MinPct'>
): number {
  const l3 = Number.isFinite(thresholds.level3MinPct) ? thresholds.level3MinPct : 60;
  const l2 = Number.isFinite(thresholds.level2MinPct) ? thresholds.level2MinPct : 50;
  const l1 = Number.isFinite(thresholds.level1MinPct) ? thresholds.level1MinPct : 40;
  if (pct >= l3) return 3;
  if (pct >= l2) return 2;
  if (pct >= l1) return 1;
  return 0;
}

export interface MatrixDerivationCell {
  coCode: string;
  targetCode: string;
  coTotalMarks: number;
  sharedMarks: number;
  ratio: number;
  level: MappingLevel;
}

/**
 * NBA Revised SAR 2025 (GAPC v4.0) Step A — Auto-Derived Correlation Level:
 *   correlation_pct[i][j] = (sum_max_marks(questions mapped to CO_i AND PO_j/PSO_j) / sum_max_marks(all questions mapped to CO_i)) * 100
 *   >= 60%        -> 3 (High)
 *   30% - 59.99%  -> 2 (Medium)
 *   1%  - 29.99%  -> 1 (Low)
 *   < 1%          -> null (0 / Not Mapped)
 */
export function deriveCoPoPsoFromQuestions(
  subject: Pick<SubjectConfig, 'cos' | 'psos'> & {
    poFramework?: PoFramework;
    assessments?: AssessmentComponent[];
  },
  questionPapers: QuestionPaper[]
): {
  coPoMatrix: Record<string, Record<string, MappingLevel>>;
  coPsoMatrix: Record<string, Record<string, MappingLevel>>;
  poDerivations: MatrixDerivationCell[];
  psoDerivations: MatrixDerivationCell[];
} {
  const coCodes = subject.cos.map((c) => c.code);
  const poCodes = getProgramOutcomes(subject.poFramework).map((p) => p.code);
  const psoCodes = subject.psos.map((p) => p.code);

  const excludedAsmIds = new Set(
    (subject.assessments ?? [])
      .filter((a) => isExcludedAssessment(a))
      .map((a) => a.id)
  );

  const coTotalMarks: Record<string, number> = {};
  const coPoMarks: Record<string, Record<string, number>> = {};
  const coPsoMarks: Record<string, Record<string, number>> = {};

  for (const co of coCodes) {
    coTotalMarks[co] = 0;
    coPoMarks[co] = {};
    coPsoMarks[co] = {};
  }

  for (const qp of questionPapers) {
    if (
      excludedAsmIds.has(qp.assessmentId) ||
      qp.assessmentId.trim().toUpperCase() === 'IA3' ||
      /^IA\s*3\b/i.test(qp.assessmentName ?? '')
    ) {
      continue;
    }

    for (const q of qp.questions) {
      if (Number(q.maxMarks || 0) <= 0) continue;
      const pos = q.poMappings ?? [];
      const psos = q.psoMappings ?? [];
      for (const alloc of q.coAllocations) {
        if (!coTotalMarks[alloc.coCode] && coTotalMarks[alloc.coCode] !== 0) {
          coTotalMarks[alloc.coCode] = 0;
          coPoMarks[alloc.coCode] = {};
          coPsoMarks[alloc.coCode] = {};
        }
        const marks = Number(alloc.allocatedMax || 0);
        if (marks <= 0) continue;
        coTotalMarks[alloc.coCode] += marks;

        for (const po of pos) {
          coPoMarks[alloc.coCode][po] = (coPoMarks[alloc.coCode][po] || 0) + marks;
        }
        for (const pso of psos) {
          coPsoMarks[alloc.coCode][pso] = (coPsoMarks[alloc.coCode][pso] || 0) + marks;
        }
      }
    }
  }

  const pctToCorrLevel = (pct: number): MappingLevel => {
    if (pct >= 60) return 3;
    if (pct >= 30) return 2;
    if (pct >= 1) return 1;
    return null;
  };

  const coPoMatrix: Record<string, Record<string, MappingLevel>> = {};
  const coPsoMatrix: Record<string, Record<string, MappingLevel>> = {};
  const poDerivations: MatrixDerivationCell[] = [];
  const psoDerivations: MatrixDerivationCell[] = [];

  for (const co of coCodes) {
    coPoMatrix[co] = {};
    coPsoMatrix[co] = {};
    const total = coTotalMarks[co] || 0;

    for (const po of poCodes) {
      const shared = coPoMarks[co]?.[po] || 0;
      const pct = total > 0 ? (shared / total) * 100 : 0;
      const level = pctToCorrLevel(pct);
      coPoMatrix[co][po] = level;
      if (level !== null) {
        poDerivations.push({
          coCode: co,
          targetCode: po,
          coTotalMarks: round2(total),
          sharedMarks: round2(shared),
          ratio: round2(shared / total),
          level,
        });
      }
    }

    for (const pso of psoCodes) {
      const shared = coPsoMarks[co]?.[pso] || 0;
      const pct = total > 0 ? (shared / total) * 100 : 0;
      const level = pctToCorrLevel(pct);
      coPsoMatrix[co][pso] = level;
      if (level !== null) {
        psoDerivations.push({
          coCode: co,
          targetCode: pso,
          coTotalMarks: round2(total),
          sharedMarks: round2(shared),
          ratio: round2(shared / total),
          level,
        });
      }
    }
  }

  return { coPoMatrix, coPsoMatrix, poDerivations, psoDerivations };
}

function getEffectiveQuestionMark(
  rec: StudentMarkRecord,
  qId: string,
  preferRubric: boolean
): number | null {
  if (preferRubric && rec.rubricScores) {
    const rVal = parseValidMark(rec.rubricScores[qId]);
    if (rVal !== null) return rVal;
  }
  if (rec.questionMarks) {
    const qVal = parseValidMark(rec.questionMarks[qId]);
    if (qVal !== null) return qVal;
  }
  if (!preferRubric && rec.rubricScores) {
    const rVal = parseValidMark(rec.rubricScores[qId]);
    if (rVal !== null) return rVal;
  }
  return null;
}

function isStudentOptionalUnchosen(
  q: QuestionItem,
  rec: StudentMarkRecord,
  qpQuestions: QuestionItem[],
  isChoiceIa: boolean,
  isChoiceSee: boolean
): boolean {
  if (isChoiceIa) {
    const qGroup = getQuestionMainGroup(q, 4);
    const effectivePair =
      rec.chosenPair || detectPairFromQuestionMarks(qpQuestions, rec.questionMarks);
    if (qGroup !== null && effectivePair && !pairIncludesGroup(effectivePair, qGroup)) {
      return true;
    }
  } else if (isChoiceSee) {
    const qGroup = getQuestionMainGroup(q, 10);
    const qSeeMod = getSeeModuleForGroup(qGroup);
    if (qGroup !== null && qSeeMod !== null) {
      const detectedSee = detectSeeChoicesFromQuestionMarks(qpQuestions, rec.questionMarks);
      const effectiveSee: SeeModuleChoices = {
        ...detectedSee,
        ...(rec.seeModuleChoices ?? {}),
      };
      const chosenQForMod = effectiveSee[qSeeMod];
      if (chosenQForMod !== undefined && chosenQForMod !== qGroup) {
        return true;
      }
    }
  }
  return false;
}

export function computeSubjectAttainment(
  subject: SubjectConfig,
  students: Student[],
  questionPapers: QuestionPaper[],
  marks: StudentMarkRecord[]
): AttainmentCalculationResult {
  const poFramework: PoFramework = subject.poFramework ?? 'GAPC_V4_11';
  const programOutcomes = getProgramOutcomes(poFramework);
  const qualifyingPct = subject.thresholds?.questionQualifyingPct ?? 50;
  const seeQualifyingPct = subject.thresholds?.seeQualifyingPct ?? 35;

  const activeStudents = students.filter((s) => s.status === 'ACTIVE');
  const activeIds = new Set(activeStudents.map((s) => s.id));
  const markMap = new Map<string, StudentMarkRecord>();

  for (const m of marks) {
    if (activeIds.has(m.studentId)) {
      markMap.set(`${m.studentId}__${m.assessmentId}`, m);
    }
  }

  const qpMap = new Map<string, QuestionPaper>();
  for (const qp of questionPapers) {
    qpMap.set(qp.assessmentId, qp);
  }

  // Strictly exclude IA3 and CCA from all CIE calculations, question lists, and averages
  const activeAssessments = subject.assessments.filter((asm) => !isExcludedAssessment(asm));

  // Automatically derive and apply CO–PO & CO–PSO matrices from Question–CO–PO/PSO mappings unless explicitly overridden
  const useAutoMap = subject.autoMapFromQuestions !== false;
  const derived = useAutoMap
    ? deriveCoPoPsoFromQuestions({ ...subject, assessments: activeAssessments }, questionPapers)
    : null;
  const effectiveCoPoMatrix = derived ? derived.coPoMatrix : subject.coPoMatrix;
  const effectiveCoPsoMatrix = derived ? derived.coPsoMatrix : subject.coPsoMatrix;

  const assessmentStats: AttainmentCalculationResult['assessmentStats'] = [];
  const questionResults: QuestionAttainmentResult[] = [];
  const blockers: string[] = [];

  // Track whether SEE uses Mode A (question-wise marks entered) vs Mode B (total-only fallback)
  let seeModeUsed: 'MODE_A' | 'MODE_B' | 'NONE' = 'NONE';
  let seeModeBLevel: number | null = null;
  let seeModeBPending = 0;

  for (const asm of activeAssessments) {
    let enteredCount = 0;
    let absentCount = 0;
    let pendingCount = 0;

    const hasValidRecordContent = (rec: StudentMarkRecord | undefined): boolean => {
      if (!rec || rec.status !== 'ENTERED') return false;
      const hasRaw = parseValidMark(rec.rawTotal) !== null;
      const hasQ =
        rec.questionMarks &&
        Object.values(rec.questionMarks).some((v) => parseValidMark(v) !== null);
      const hasR =
        rec.rubricScores &&
        Object.values(rec.rubricScores).some((v) => parseValidMark(v) !== null);
      return Boolean(hasRaw || hasQ || hasR);
    };

    for (const stu of activeStudents) {
      const rec = markMap.get(`${stu.id}__${asm.id}`);
      if (!rec || rec.status === 'NOT_ENTERED') {
        pendingCount++;
      } else if (rec.status === 'ABSENT') {
        absentCount++;
      } else if (hasValidRecordContent(rec)) {
        enteredCount++;
      } else {
        pendingCount++;
      }
    }

    assessmentStats.push({
      assessmentId: asm.id,
      name: asm.name,
      category: asm.category,
      enteredCount,
      absentCount,
      pendingCount,
      totalEligible: activeStudents.length,
    });

    if (asm.isRequired && pendingCount > 0 && enteredCount === 0 && absentCount === 0) {
      blockers.push(`${asm.name}: No marks entered yet (${pendingCount} pending).`);
    } else if (asm.isRequired && pendingCount > 0) {
      blockers.push(`${asm.name}: ${pendingCount} student mark(s) still NULL / Not Entered.`);
    }

    const qp = qpMap.get(asm.id);
    const qpQuestions = (qp?.questions ?? []).filter((q) => Number(q.maxMarks || 0) > 0);

    // --- SEE Special Handling (Mode A vs Mode B) ---
    if (asm.category === 'SEE') {
      const hasQuestionWiseSeeMarks =
        qpQuestions.length > 0 &&
        activeStudents.some((stu) => {
          const rec = markMap.get(`${stu.id}__${asm.id}`);
          if (!rec || rec.status !== 'ENTERED' || !rec.questionMarks) return false;
          return qpQuestions.some((q) => parseValidMark(rec.questionMarks[q.id]) !== null);
        });

      if (!hasQuestionWiseSeeMarks) {
        // Mode B: Overall University SEE Marks Only (VTU Result Sheet Fallback)
        let appeared = 0;
        let qualified = 0;
        let absentSee = 0;
        let pendingSee = 0;
        const seePassMarks = (seeQualifyingPct / 100) * asm.rawMax;

        for (const stu of activeStudents) {
          const rec = markMap.get(`${stu.id}__${asm.id}`);
          if (!rec || rec.status === 'NOT_ENTERED') {
            pendingSee++;
            continue;
          }
          if (rec.status === 'ABSENT') {
            absentSee++;
            continue;
          }
          const rawTotal = parseValidMark(rec.rawTotal);
          if (rawTotal === null) {
            pendingSee++;
            continue;
          }
          appeared++;
          if (rawTotal >= seePassMarks) {
            qualified++;
          }
        }

        if (appeared > 0 && asm.rawMax > 0) {
          seeModeUsed = 'MODE_B';
          const rawPct = (qualified / appeared) * 100;
          seeModeBLevel = pctToAttainmentLevel(rawPct, subject.thresholds);
          seeModeBPending = pendingSee;

          questionResults.push({
            assessmentId: asm.id,
            assessmentName: asm.name,
            assessmentCategory: 'SEE',
            questionId: `${asm.id}_overall_mode_b`,
            questionNo: `SEE Total (≥${seeQualifyingPct}%)`,
            maxMarks: asm.rawMax,
            coAllocations: subject.cos.map((c) => ({
              coCode: c.code,
              allocatedMax: Number((asm.rawMax / Math.max(1, subject.cos.length)).toFixed(2)),
            })),
            eligibleCount: activeStudents.length,
            enteredCount: appeared,
            absentCount: absentSee,
            pendingCount: pendingSee,
            meetingThresholdCount: qualified,
            qualifyingThresholdMarks: round2(seePassMarks),
            attainmentPct: round2(rawPct),
            level: seeModeBLevel,
          });
        }
        continue;
      }
      seeModeUsed = 'MODE_A';
    }

    if (qpQuestions.length === 0) {
      continue;
    }

    // --- Project / Lab / Activity Rubrics (1–5 Entry Scale to 0–3 Attainment) ---
    if (asm.rubricScale === 'SYLLABUS_1_5') {
      let rubricAttempted = 0;
      let rubricQualified = 0;
      let rubricAbsent = 0;
      let rubricPending = 0;

      const criterionAttempted: Record<string, number> = {};
      for (const q of qpQuestions) criterionAttempted[q.id] = 0;

      for (const stu of activeStudents) {
        const rec = markMap.get(`${stu.id}__${asm.id}`);
        if (!rec || rec.status === 'NOT_ENTERED') {
          rubricPending++;
          continue;
        }
        if (rec.status === 'ABSENT') {
          rubricAbsent++;
          continue;
        }

        let sumCriterionScores = 0;
        let maxPossibleRubricScore = 0;
        let hasAnyCriterion = false;

        for (const q of qpQuestions) {
          const score = getEffectiveQuestionMark(rec, q.id, true);
          if (score !== null) {
            hasAnyCriterion = true;
            sumCriterionScores += score;
            maxPossibleRubricScore += Number(q.maxMarks);
            criterionAttempted[q.id] = (criterionAttempted[q.id] || 0) + 1;
          }
        }

        if (hasAnyCriterion && maxPossibleRubricScore > 0) {
          rubricAttempted++;
          const studentRubricPct = (sumCriterionScores / maxPossibleRubricScore) * 100;
          if (studentRubricPct >= qualifyingPct) {
            rubricQualified++;
          }
        } else {
          const rawTotal = parseValidMark(rec.rawTotal);
          if (rawTotal !== null && asm.rawMax > 0) {
            rubricAttempted++;
            const studentPct = (rawTotal / asm.rawMax) * 100;
            if (studentPct >= qualifyingPct) {
              rubricQualified++;
            }
          } else {
            rubricPending++;
          }
        }
      }

      const rawAttainmentPct =
        rubricAttempted > 0 ? (rubricQualified / rubricAttempted) * 100 : null;
      const rubricLevel =
        rawAttainmentPct !== null
          ? pctToAttainmentLevel(rawAttainmentPct, subject.thresholds)
          : null;

      const anyCriterionScored = Object.values(criterionAttempted).some((c) => c > 0);

      for (const q of qpQuestions) {
        const critHasScores = !anyCriterionScored
          ? rubricAttempted > 0
          : criterionAttempted[q.id] > 0;
        const effectiveLevel = critHasScores ? rubricLevel : null;
        const effectivePct =
          critHasScores && rawAttainmentPct !== null ? round2(rawAttainmentPct) : null;

        questionResults.push({
          assessmentId: asm.id,
          assessmentName: asm.name,
          assessmentCategory: asm.category,
          questionId: q.id,
          questionNo: q.questionNo,
          maxMarks: q.maxMarks,
          coAllocations: q.coAllocations,
          eligibleCount: activeStudents.length,
          enteredCount: anyCriterionScored ? criterionAttempted[q.id] : rubricAttempted,
          absentCount: rubricAbsent,
          pendingCount: rubricPending,
          meetingThresholdCount: critHasScores ? rubricQualified : 0,
          qualifyingThresholdMarks: round2((qualifyingPct / 100) * q.maxMarks),
          attainmentPct: effectivePct,
          level: effectiveLevel,
        });
      }
      continue;
    }

    // --- Standard Sub-Question Direct Marks Evaluation ---
    const isChoiceIa = asm.choiceScheme === 'ANY_2_OF_4';
    const isChoiceSee = asm.choiceScheme === 'VTU_5_MODULES_OR';

    for (const q of qpQuestions) {
      let qEntered = 0;
      let qAbsent = 0;
      let qPending = 0;
      let qSkippedByChoice = 0;
      let meetingThresholdCount = 0;

      const rawQualifyingMarks = (qualifyingPct / 100) * q.maxMarks;

      for (const stu of activeStudents) {
        const rec = markMap.get(`${stu.id}__${asm.id}`);
        if (!rec || rec.status === 'NOT_ENTERED') {
          qPending++;
          continue;
        }
        if (rec.status === 'ABSENT') {
          qAbsent++;
          continue;
        }

        if (isStudentOptionalUnchosen(q, rec, qpQuestions, isChoiceIa, isChoiceSee)) {
          qSkippedByChoice++;
          continue;
        }

        const hasSpecificQMarks =
          (rec.questionMarks &&
            Object.values(rec.questionMarks).some((v) => parseValidMark(v) !== null)) ||
          (rec.rubricScores &&
            Object.values(rec.rubricScores).some((v) => parseValidMark(v) !== null));

        let score: number | null = null;
        if (hasSpecificQMarks) {
          score = getEffectiveQuestionMark(rec, q.id, false);
        } else {
          // Non-SEE fallback when only total marks were entered without question-wise marks
          const rawTotal = parseValidMark(rec.rawTotal);
          if (rawTotal !== null && asm.rawMax > 0) {
            score = (rawTotal / asm.rawMax) * q.maxMarks;
          }
        }

        // Strict NULL exclusion: blank/NULL is excluded from numerator AND denominator
        if (score === null) {
          qPending++;
          continue;
        }

        qEntered++;
        if (score >= rawQualifyingMarks) {
          meetingThresholdCount++;
        }
      }

      // Strictly exclude absent & NULL from denominator per VTU 2025 & NBA GAPC v4.0 rules
      const denominator = qEntered;
      const rawAttainmentPct =
        denominator > 0 ? (meetingThresholdCount / denominator) * 100 : null;
      const level =
        rawAttainmentPct !== null
          ? pctToAttainmentLevel(rawAttainmentPct, subject.thresholds)
          : null;

      questionResults.push({
        assessmentId: asm.id,
        assessmentName: asm.name,
        assessmentCategory: asm.category,
        questionId: q.id,
        questionNo: q.questionNo,
        maxMarks: q.maxMarks,
        coAllocations: q.coAllocations,
        eligibleCount: Math.max(0, activeStudents.length - qSkippedByChoice),
        enteredCount: qEntered,
        absentCount: qAbsent,
        pendingCount: qPending,
        meetingThresholdCount,
        qualifyingThresholdMarks: round2(rawQualifyingMarks),
        attainmentPct: rawAttainmentPct !== null ? round2(rawAttainmentPct) : null,
        level,
      });
    }
  }

  // --- Stage 1 & 2 Weight Validation ---
  const cieWeight = Number(subject.weights.internalWeight ?? 50);
  const seeWeight = Number(subject.weights.externalWeight ?? 50);
  const cieSeeTotal = cieWeight + seeWeight;

  const indirectEnabled = Boolean(
    subject.weights.indirectEnabled || subject.weights.mode === 'DIRECT_INDIRECT'
  );
  const directWeight = Number(subject.weights.directWeight ?? 80);
  const indirectWeight = Number(subject.weights.indirectWeight ?? 20);
  const directIndirectTotal = directWeight + indirectWeight;

  if (Math.abs(cieSeeTotal - 100) > 0.01) {
    blockers.push(`CIE + SEE weights total ${cieSeeTotal}% (must equal 100%).`);
  }
  if (indirectEnabled && Math.abs(directIndirectTotal - 100) > 0.01) {
    blockers.push(`Direct + Indirect weights total ${directIndirectTotal}% (must equal 100%).`);
  }

  const directFormulaUsed =
    seeWeight === 0
      ? `Direct CO = 100% Internal (CIE) [CIE-Only Course]`
      : `Direct CO = (${cieWeight}% × CIE) + (${seeWeight}% × SEE)`;

  const hasAnyIndirectData =
    subject.cos.some((c) => parseValidMark(subject.indirectSurveyScores?.[c.code]) !== null) ||
    questionResults.some((q) => q.assessmentCategory === 'INDIRECT' && q.level !== null);

  const finalFormulaUsed =
    indirectEnabled && hasAnyIndirectData
      ? `Final CO = (${directWeight}% × Direct CO) + (${indirectWeight}% × Indirect Survey)`
      : `Final CO = Direct CO (100% Direct)`;

  const formulaUsed = `${directFormulaUsed} · ${finalFormulaUsed}`;

  // --- Prerequisite Gate: Require Two IAs (IA1 & IA2) + SEE (or all required CIE + SEE for Labs/Project) ---
  const iaAssessments = activeAssessments.filter(
    (a) => a.category === 'IA1' || a.category === 'IA2'
  );
  const seeAssessments = activeAssessments.filter((a) => a.category === 'SEE');
  const gateAssessments: AssessmentComponent[] =
    iaAssessments.length >= 2
      ? [...iaAssessments, ...seeAssessments]
      : activeAssessments.filter(
          (a) =>
            a.category !== 'INDIRECT' &&
            (a.category === 'SEE' ||
              a.category === 'IA1' ||
              a.category === 'IA2' ||
              a.category === 'LAB' ||
              a.category === 'PROJECT' ||
              a.isRequired)
        );

  const labelForAsm = (asm: AssessmentComponent) =>
    asm.category === 'PROJECT' ? 'Project CIE' : asm.category;

  const isRecordValidForStudent = (
    stuId: string,
    asm: AssessmentComponent
  ): { valid: boolean; reason?: string } => {
    const rec = markMap.get(`${stuId}__${asm.id}`);
    if (!rec || rec.status === 'NOT_ENTERED') {
      return { valid: false, reason: labelForAsm(asm) };
    }
    if (rec.status === 'ABSENT') {
      return { valid: false, reason: `${labelForAsm(asm)} (AB)` };
    }
    const hasRaw = parseValidMark(rec.rawTotal) !== null;
    const hasQ =
      rec.questionMarks &&
      Object.values(rec.questionMarks).some((v) => parseValidMark(v) !== null);
    const hasR =
      rec.rubricScores &&
      Object.values(rec.rubricScores).some((v) => parseValidMark(v) !== null);
    if (asm.category === 'SEE' && seeModeUsed === 'MODE_B') {
      return hasRaw ? { valid: true } : { valid: false, reason: labelForAsm(asm) };
    }
    return hasRaw || hasQ || hasR
      ? { valid: true }
      : { valid: false, reason: labelForAsm(asm) };
  };

  const requiredLabels = gateAssessments.map(labelForAsm);
  const needsSecondIaMissing =
    (subject.type === 'THEORY' || subject.type === 'INTEGRATED') && iaAssessments.length < 2;
  if (needsSecondIaMissing && !requiredLabels.includes('IA2')) {
    requiredLabels.push('IA2');
  }

  const statById = new Map(assessmentStats.map((s) => [s.assessmentId, s]));
  const enteredLabels: string[] = [];
  const missingLabels: string[] = [];

  for (const asm of gateAssessments) {
    const lbl = labelForAsm(asm);
    const stat = statById.get(asm.id);
    if (stat && stat.enteredCount > 0) {
      enteredLabels.push(lbl);
    } else {
      missingLabels.push(lbl);
    }
  }
  if (needsSecondIaMissing && !missingLabels.includes('IA2')) {
    missingLabels.push('IA2');
  }

  const studentEligibilityMap = new Map<
    string,
    { eligible: boolean; missingAssessments: string[] }
  >();
  let eligibleStudentsCount = 0;

  for (const stu of activeStudents) {
    const stuMissing: string[] = [];
    for (const asm of gateAssessments) {
      const check = isRecordValidForStudent(stu.id, asm);
      if (!check.valid && check.reason) {
        stuMissing.push(check.reason);
      }
    }
    if (needsSecondIaMissing) {
      stuMissing.push('IA2');
    }
    const isStuEligible =
      gateAssessments.length > 0 && !needsSecondIaMissing && stuMissing.length === 0;
    if (isStuEligible) {
      eligibleStudentsCount++;
    }
    studentEligibilityMap.set(stu.id, {
      eligible: isStuEligible,
      missingAssessments: stuMissing,
    });
  }

  const gateMet =
    gateAssessments.length > 0 &&
    !needsSecondIaMissing &&
    missingLabels.length === 0 &&
    eligibleStudentsCount > 0;

  const prerequisiteGate: AssessmentGateInfo = {
    isMet: gateMet,
    requiredLabels,
    enteredLabels,
    missingLabels,
    eligibleStudentsCount,
    totalActiveStudents: activeStudents.length,
    message: gateMet
      ? `Prerequisite satisfied (${requiredLabels.join(' + ')} entered). Calculated for ${eligibleStudentsCount} of ${activeStudents.length} active students.`
      : missingLabels.length > 0
      ? `CO, PO, and PSO attainment locked until marks are entered for ${requiredLabels.join(', ')}. Missing: ${missingLabels.join(', ')}.`
      : `CO, PO, and PSO attainment locked until at least one student has entered marks across all required assessments (${requiredLabels.join(', ')}).`,
  };

  if (!gateMet) {
    blockers.unshift(prerequisiteGate.message);
  }

  // Maintain full floating-point precision for intermediate COs before PO/PSO weighting
  const coRawFinalMap = new Map<string, number | null>();

  const coResults: CoAttainmentResult[] = subject.cos.map((co) => {
    const mappedQuestions = questionResults.filter((qr) =>
      qr.coAllocations.some((alloc) => alloc.coCode === co.code && Number(alloc.allocatedMax) > 0)
    );

    if (!gateMet) {
      coRawFinalMap.set(co.code, null);
      return {
        coCode: co.code,
        description: co.description,
        mappedQuestionsCount: mappedQuestions.length,
        assessedQuestionsCount: 0,
        internalQuestionsCount: 0,
        externalQuestionsCount: 0,
        internalLevel: null,
        externalLevel: null,
        directLevel: null,
        indirectLevel: null,
        finalCoLevel: null,
        completionStatus: 'Pending',
        questionBreakdown: mappedQuestions,
      };
    }

    const internalValid = mappedQuestions.filter(
      (q) =>
        INTERNAL_CATEGORIES.has(q.assessmentCategory) && q.level !== null
    );
    const externalValid = mappedQuestions.filter(
      (q) => q.assessmentCategory === 'SEE' && q.level !== null
    );
    const indirectAssessmentValid = mappedQuestions.filter(
      (q) => q.assessmentCategory === 'INDIRECT' && q.level !== null
    );

    const internalRaw =
      internalValid.length > 0
        ? internalValid.reduce((acc, q) => acc + (q.level ?? 0), 0) / internalValid.length
        : null;

    let externalRaw: number | null = null;
    if (seeModeUsed === 'MODE_B' && seeModeBLevel !== null) {
      externalRaw = seeModeBLevel;
    } else if (externalValid.length > 0) {
      externalRaw =
        externalValid.reduce((acc, q) => acc + (q.level ?? 0), 0) / externalValid.length;
    }

    // Stage 1: Direct CO = (cieWeight * internal + seeWeight * external) / 100
    let directRaw: number | null = null;
    if (Math.abs(cieSeeTotal - 100) <= 0.01) {
      const needCie = cieWeight > 0;
      const needSee = seeWeight > 0;
      const hasCie = !needCie || internalRaw !== null;
      const hasSee = !needSee || externalRaw !== null;

      if (hasCie && hasSee) {
        directRaw =
          ((internalRaw ?? 0) * cieWeight) / 100 +
          ((externalRaw ?? 0) * seeWeight) / 100;
      }
    }

    // Stage 2: Indirect CO (Course Exit Survey 0.00–3.00 scale or INDIRECT assessment)
    const surveyScore = parseValidMark(subject.indirectSurveyScores?.[co.code]);
    let indirectRaw: number | null = null;
    if (surveyScore !== null && surveyScore >= 0 && surveyScore <= 3) {
      indirectRaw = surveyScore;
    } else if (indirectAssessmentValid.length > 0) {
      indirectRaw =
        indirectAssessmentValid.reduce((acc, q) => acc + (q.level ?? 0), 0) /
        indirectAssessmentValid.length;
    }

    // Stage 3: Final CO = (directWeight * direct + indirectWeight * indirect) or direct
    let finalRaw: number | null = null;
    if (directRaw !== null) {
      if (
        indirectEnabled &&
        indirectRaw !== null &&
        Math.abs(directIndirectTotal - 100) <= 0.01
      ) {
        finalRaw =
          (directRaw * directWeight) / 100 + (indirectRaw * indirectWeight) / 100;
      } else {
        finalRaw = directRaw;
      }
    }

    coRawFinalMap.set(co.code, finalRaw);

    let completionStatus: CoAttainmentResult['completionStatus'] = 'Pending';
    const anyPending =
      mappedQuestions.some((q) => q.pendingCount > 0) ||
      (seeModeUsed === 'MODE_B' && seeModeBPending > 0);

    if (finalRaw !== null) {
      completionStatus =
        anyPending && !subject.thresholds.allowFinalizeWithMissing
          ? 'Incomplete Marks'
          : 'Calculated';
    } else if (internalRaw !== null || externalRaw !== null) {
      completionStatus = 'Incomplete Marks';
    }

    return {
      coCode: co.code,
      description: co.description,
      mappedQuestionsCount: mappedQuestions.length,
      assessedQuestionsCount: internalValid.length + externalValid.length,
      internalQuestionsCount: internalValid.length,
      externalQuestionsCount: externalValid.length,
      internalLevel: internalRaw !== null ? round2(internalRaw) : null,
      externalLevel: externalRaw !== null ? round2(externalRaw) : null,
      directLevel: directRaw !== null ? round2(directRaw) : null,
      indirectLevel: indirectRaw !== null ? round2(indirectRaw) : null,
      finalCoLevel: finalRaw !== null ? round2(finalRaw) : null,
      completionStatus,
      questionBreakdown: mappedQuestions,
    };
  });

  const coDisplayMap = new Map(coResults.map((c) => [c.coCode, c]));
  const cohortIndirectMap = new Map(coResults.map((c) => [c.coCode, c.indirectLevel]));

  // NBA Revised SAR 2025 (GAPC v4.0) Step B — Weighted PO & PSO Attainment:
  // outcome_attainment[j] = sum(M[i][j] * final_co_raw[i]) / sum(M[i][j])
  // computed across all CO_i where M[i][j] > 0 and final_co[i] is non-null.
  const computeWeightedOutcomeList = (
    outcomes: Array<{ code: string; title: string }>,
    matrix: Record<string, Record<string, MappingLevel>> | undefined
  ): PoPsoAttainmentResult[] => {
    return outcomes.map((outcome) => {
      const mappedCos: PoPsoAttainmentResult['mappedCos'] = [];
      for (const co of subject.cos) {
        const level = matrix?.[co.code]?.[outcome.code] ?? null;
        if (level === 1 || level === 2 || level === 3) {
          mappedCos.push({
            coCode: co.code,
            mappingLevel: level,
            finalCoLevel: coDisplayMap.get(co.code)?.finalCoLevel ?? null,
          });
        }
      }

      if (mappedCos.length === 0) {
        return {
          code: outcome.code,
          title: outcome.title,
          mappedCos: [],
          averageMapping: null,
          relevantCoAverage: null,
          weightedSum: null,
          mappingWeightSum: null,
          attainmentValue: null,
          status: 'Not Mapped',
        };
      }

      const averageMapping = round2(
        mappedCos.reduce((sum, item) => sum + item.mappingLevel, 0) / mappedCos.length
      );

      if (!gateMet) {
        return {
          code: outcome.code,
          title: outcome.title,
          mappedCos,
          averageMapping,
          relevantCoAverage: null,
          weightedSum: null,
          mappingWeightSum: null,
          attainmentValue: null,
          status: 'Incomplete CO',
        };
      }

      const validEntries = mappedCos
        .map((m) => ({
          mappingLevel: m.mappingLevel,
          rawCo: coRawFinalMap.get(m.coCode) ?? null,
        }))
        .filter((e): e is { mappingLevel: number; rawCo: number } => e.rawCo !== null);

      if (validEntries.length === 0) {
        return {
          code: outcome.code,
          title: outcome.title,
          mappedCos,
          averageMapping,
          relevantCoAverage: null,
          weightedSum: null,
          mappingWeightSum: null,
          attainmentValue: null,
          status: 'Incomplete CO',
        };
      }

      const weightedSumRaw = validEntries.reduce(
        (acc, e) => acc + e.mappingLevel * e.rawCo,
        0
      );
      const mappingWeightSumRaw = validEntries.reduce(
        (acc, e) => acc + e.mappingLevel,
        0
      );
      const relevantCoAverageRaw =
        validEntries.reduce((acc, e) => acc + e.rawCo, 0) / validEntries.length;

      const attainmentValue =
        mappingWeightSumRaw > 0 ? round2(weightedSumRaw / mappingWeightSumRaw) : null;

      return {
        code: outcome.code,
        title: outcome.title,
        mappedCos,
        averageMapping,
        relevantCoAverage: round2(relevantCoAverageRaw),
        weightedSum: round2(weightedSumRaw),
        mappingWeightSum: mappingWeightSumRaw,
        attainmentValue,
        status: validEntries.length === mappedCos.length ? 'Calculated' : 'Incomplete CO',
      };
    });
  };

  const poResults = computeWeightedOutcomeList(programOutcomes, effectiveCoPoMatrix);
  const psoResults = computeWeightedOutcomeList(
    subject.psos.map((p) => ({ code: p.code, title: p.description })),
    effectiveCoPsoMatrix
  );

  // --- Per-Student CO, PO & PSO Attainment (calculated only when student meets prerequisite gate) ---
  const computeStudentAttainment = (stu: Student): StudentAttainmentResult => {
    const eligInfo = studentEligibilityMap.get(stu.id) ?? {
      eligible: false,
      missingAssessments: requiredLabels,
    };

    const emptyCoScores: Record<string, StudentCoScore> = {};
    for (const co of subject.cos) {
      emptyCoScores[co.code] = {
        coCode: co.code,
        internalPct: null,
        externalPct: null,
        internalLevel: null,
        externalLevel: null,
        directLevel: null,
        finalCoLevel: null,
      };
    }

    const emptyPoScores: Record<string, number | null> = {};
    for (const po of programOutcomes) emptyPoScores[po.code] = null;
    const emptyPsoScores: Record<string, number | null> = {};
    for (const pso of subject.psos) emptyPsoScores[pso.code] = null;

    if (!gateMet || !eligInfo.eligible) {
      return {
        studentId: stu.id,
        serialNo: stu.serialNo,
        usn: stu.usn,
        name: stu.name,
        section: stu.section,
        eligible: false,
        missingAssessments: eligInfo.missingAssessments,
        coScores: emptyCoScores,
        poScores: emptyPoScores,
        psoScores: emptyPsoScores,
        averageCo: null,
        averagePo: null,
        averagePso: null,
      };
    }

    const coIntEarned: Record<string, number> = {};
    const coIntPossible: Record<string, number> = {};
    const coExtEarned: Record<string, number> = {};
    const coExtPossible: Record<string, number> = {};

    for (const co of subject.cos) {
      coIntEarned[co.code] = 0;
      coIntPossible[co.code] = 0;
      coExtEarned[co.code] = 0;
      coExtPossible[co.code] = 0;
    }

    for (const asm of activeAssessments) {
      if (asm.category === 'INDIRECT') continue;
      const isSee = asm.category === 'SEE';
      const isCie = INTERNAL_CATEGORIES.has(asm.category);
      if (!isSee && !isCie) continue;

      const rec = markMap.get(`${stu.id}__${asm.id}`);
      if (!rec || rec.status !== 'ENTERED') continue;

      const targetEarned = isSee ? coExtEarned : coIntEarned;
      const targetPossible = isSee ? coExtPossible : coIntPossible;

      const qp = qpMap.get(asm.id);
      const qpQuestions = (qp?.questions ?? []).filter((q) => Number(q.maxMarks || 0) > 0);

      if (isSee && seeModeUsed === 'MODE_B') {
        const rawTotal = parseValidMark(rec.rawTotal);
        if (rawTotal !== null && asm.rawMax > 0) {
          const ratio = Math.max(0, Math.min(1, rawTotal / asm.rawMax));
          for (const co of subject.cos) {
            targetEarned[co.code] += ratio * asm.rawMax;
            targetPossible[co.code] += asm.rawMax;
          }
        }
        continue;
      }

      if (asm.rubricScale === 'SYLLABUS_1_5' && qpQuestions.length > 0) {
        const hasAnyCrit = qpQuestions.some(
          (q) => getEffectiveQuestionMark(rec, q.id, true) !== null
        );
        if (hasAnyCrit) {
          for (const q of qpQuestions) {
            const score = getEffectiveQuestionMark(rec, q.id, true);
            if (score === null) continue;
            const validAllocs = q.coAllocations.filter((a) => Number(a.allocatedMax) > 0);
            const allocSum = validAllocs.reduce((acc, a) => acc + Number(a.allocatedMax), 0);
            if (allocSum <= 0) continue;
            for (const alloc of validAllocs) {
              const factor = Number(alloc.allocatedMax) / allocSum;
              targetEarned[alloc.coCode] =
                (targetEarned[alloc.coCode] || 0) + Math.max(0, score) * factor;
              targetPossible[alloc.coCode] =
                (targetPossible[alloc.coCode] || 0) + Number(q.maxMarks) * factor;
            }
          }
        } else {
          const rawTotal = parseValidMark(rec.rawTotal);
          if (rawTotal !== null && asm.rawMax > 0) {
            const ratio = Math.max(0, Math.min(1, rawTotal / asm.rawMax));
            const targetCos =
              asm.mappedCos.length > 0 ? asm.mappedCos : subject.cos.map((c) => c.code);
            for (const coCode of targetCos) {
              targetEarned[coCode] = (targetEarned[coCode] || 0) + ratio * asm.rawMax;
              targetPossible[coCode] = (targetPossible[coCode] || 0) + asm.rawMax;
            }
          }
        }
        continue;
      }

      if (qpQuestions.length > 0) {
        const isChoiceIa = asm.choiceScheme === 'ANY_2_OF_4';
        const isChoiceSee = asm.choiceScheme === 'VTU_5_MODULES_OR';
        const hasSpecificQMarks =
          (rec.questionMarks &&
            Object.values(rec.questionMarks).some((v) => parseValidMark(v) !== null)) ||
          (rec.rubricScores &&
            Object.values(rec.rubricScores).some((v) => parseValidMark(v) !== null));

        for (const q of qpQuestions) {
          if (isStudentOptionalUnchosen(q, rec, qpQuestions, isChoiceIa, isChoiceSee)) {
            continue;
          }
          let score: number | null = null;
          if (hasSpecificQMarks) {
            score = getEffectiveQuestionMark(rec, q.id, false);
          } else {
            const rawTotal = parseValidMark(rec.rawTotal);
            if (rawTotal !== null && asm.rawMax > 0) {
              score = (rawTotal / asm.rawMax) * q.maxMarks;
            }
          }
          if (score === null) continue;

          const validAllocs = q.coAllocations.filter((a) => Number(a.allocatedMax) > 0);
          const allocSum = validAllocs.reduce((acc, a) => acc + Number(a.allocatedMax), 0);
          if (allocSum <= 0) continue;

          for (const alloc of validAllocs) {
            const factor = Number(alloc.allocatedMax) / allocSum;
            targetEarned[alloc.coCode] =
              (targetEarned[alloc.coCode] || 0) + Math.max(0, score) * factor;
            targetPossible[alloc.coCode] =
              (targetPossible[alloc.coCode] || 0) + Number(q.maxMarks) * factor;
          }
        }
        continue;
      }

      const rawTotal = parseValidMark(rec.rawTotal);
      if (rawTotal !== null && asm.rawMax > 0) {
        const ratio = Math.max(0, Math.min(1, rawTotal / asm.rawMax));
        const targetCos =
          asm.mappedCos.length > 0 ? asm.mappedCos : subject.cos.map((c) => c.code);
        for (const coCode of targetCos) {
          targetEarned[coCode] = (targetEarned[coCode] || 0) + ratio * asm.rawMax;
          targetPossible[coCode] = (targetPossible[coCode] || 0) + asm.rawMax;
        }
      }
    }

    const coScores: Record<string, StudentCoScore> = {};
    const stuCoRawMap = new Map<string, number | null>();

    for (const co of subject.cos) {
      const intPos = coIntPossible[co.code] || 0;
      const intEarn = coIntEarned[co.code] || 0;
      const extPos = coExtPossible[co.code] || 0;
      const extEarn = coExtEarned[co.code] || 0;

      const intPctRaw =
        intPos > 0 ? Math.min(100, Math.max(0, (intEarn / intPos) * 100)) : null;
      const extPctRaw =
        extPos > 0 ? Math.min(100, Math.max(0, (extEarn / extPos) * 100)) : null;

      const internalRaw = intPctRaw !== null ? (intPctRaw / 100) * 3 : null;
      const externalRaw = extPctRaw !== null ? (extPctRaw / 100) * 3 : null;

      let directRaw: number | null = null;
      if (Math.abs(cieSeeTotal - 100) <= 0.01) {
        if (cieWeight === 0) {
          directRaw = externalRaw;
        } else if (seeWeight === 0) {
          directRaw = internalRaw;
        } else if (internalRaw !== null && externalRaw !== null) {
          directRaw = (internalRaw * cieWeight + externalRaw * seeWeight) / 100;
        } else if (internalRaw !== null) {
          directRaw = internalRaw;
        } else if (externalRaw !== null) {
          directRaw = externalRaw;
        }
      }

      const indirectRaw = cohortIndirectMap.get(co.code) ?? null;
      let finalRaw: number | null = null;
      if (directRaw !== null) {
        if (
          indirectEnabled &&
          indirectRaw !== null &&
          Math.abs(directIndirectTotal - 100) <= 0.01
        ) {
          finalRaw = (directRaw * directWeight + indirectRaw * indirectWeight) / 100;
        } else {
          finalRaw = directRaw;
        }
      }

      stuCoRawMap.set(co.code, finalRaw);
      coScores[co.code] = {
        coCode: co.code,
        internalPct: intPctRaw !== null ? round2(intPctRaw) : null,
        externalPct: extPctRaw !== null ? round2(extPctRaw) : null,
        internalLevel: internalRaw !== null ? round2(internalRaw) : null,
        externalLevel: externalRaw !== null ? round2(externalRaw) : null,
        directLevel: directRaw !== null ? round2(directRaw) : null,
        finalCoLevel: finalRaw !== null ? round2(finalRaw) : null,
      };
    }

    const computeStuOutcomeScores = (
      outcomes: Array<{ code: string }>,
      matrix: Record<string, Record<string, MappingLevel>> | undefined
    ): Record<string, number | null> => {
      const out: Record<string, number | null> = {};
      for (const outcome of outcomes) {
        let weightedSum = 0;
        let weightTotal = 0;
        for (const co of subject.cos) {
          const mLevel = matrix?.[co.code]?.[outcome.code] ?? null;
          const coRaw = stuCoRawMap.get(co.code) ?? null;
          if ((mLevel === 1 || mLevel === 2 || mLevel === 3) && coRaw !== null) {
            weightedSum += mLevel * coRaw;
            weightTotal += mLevel;
          }
        }
        out[outcome.code] = weightTotal > 0 ? round2(weightedSum / weightTotal) : null;
      }
      return out;
    };

    const poScores = computeStuOutcomeScores(programOutcomes, effectiveCoPoMatrix);
    const psoScores = computeStuOutcomeScores(subject.psos, effectiveCoPsoMatrix);

    const validCoVals = subject.cos
      .map((c) => coScores[c.code]?.finalCoLevel ?? null)
      .filter((v): v is number => v !== null);
    const validPoVals = Object.values(poScores).filter((v): v is number => v !== null);
    const validPsoVals = Object.values(psoScores).filter((v): v is number => v !== null);

    return {
      studentId: stu.id,
      serialNo: stu.serialNo,
      usn: stu.usn,
      name: stu.name,
      section: stu.section,
      eligible: true,
      missingAssessments: [],
      coScores,
      poScores,
      psoScores,
      averageCo:
        validCoVals.length > 0
          ? round2(validCoVals.reduce((a, b) => a + b, 0) / validCoVals.length)
          : null,
      averagePo:
        validPoVals.length > 0
          ? round2(validPoVals.reduce((a, b) => a + b, 0) / validPoVals.length)
          : null,
      averagePso:
        validPsoVals.length > 0
          ? round2(validPsoVals.reduce((a, b) => a + b, 0) / validPsoVals.length)
          : null,
    };
  };

  const studentResults: StudentAttainmentResult[] = activeStudents.map(computeStudentAttainment);

  const totalEnteredAcross = assessmentStats.reduce(
    (s, a) => s + a.enteredCount + a.absentCount,
    0
  );
  const totalPendingRequired = (assessmentStats ?? [])
    .filter((a) => (activeAssessments ?? []).find((sa) => sa.id === a.assessmentId)?.isRequired)
    .reduce((s, a) => s + a.pendingCount, 0);

  let marksStatus: WorkflowStatus = 'Not Started';
  if (activeStudents.length > 0 && totalEnteredAcross > 0) {
    marksStatus = totalPendingRequired === 0 ? 'Marks Completed' : 'Marks In Progress';
  }

  let coStatus: WorkflowStatus = 'Not Started';
  if (!gateMet) {
    coStatus = totalEnteredAcross > 0 ? 'Marks In Progress' : 'Not Started';
  } else if (coResults.length > 0 && coResults.every((c) => c.completionStatus === 'Calculated')) {
    coStatus = 'Calculation Completed';
  } else if (coResults.some((c) => c.finalCoLevel !== null || c.assessedQuestionsCount > 0)) {
    coStatus = 'Marks In Progress';
  }

  const anyPoMapped = poResults.some((p) => p.mappedCos.length > 0);
  let poStatus: WorkflowStatus = 'Mapping Pending';
  if (anyPoMapped) {
    if (!gateMet) {
      poStatus = totalEnteredAcross > 0 ? 'Marks In Progress' : 'Not Started';
    } else {
      const mappedPos = poResults.filter((p) => p.mappedCos.length > 0);
      poStatus = mappedPos.every((p) => p.status === 'Calculated')
        ? 'Calculation Completed'
        : 'Marks In Progress';
    }
  }

  const anyPsoMapped = psoResults.some((p) => p.mappedCos.length > 0);
  let psoStatus: WorkflowStatus = 'Mapping Pending';
  if (anyPsoMapped) {
    if (!gateMet) {
      psoStatus = totalEnteredAcross > 0 ? 'Marks In Progress' : 'Not Started';
    } else {
      const mappedPsos = psoResults.filter((p) => p.mappedCos.length > 0);
      psoStatus = mappedPsos.every((p) => p.status === 'Calculated')
        ? 'Calculation Completed'
        : 'Marks In Progress';
    }
  }

  return {
    subjectId: subject.id,
    configVersion: subject.configVersion,
    poFramework,
    formulaUsed,
    directFormulaUsed,
    finalFormulaUsed,
    weightMode: indirectEnabled ? 'DIRECT_INDIRECT' : 'INTERNAL_EXTERNAL',
    questionResults,
    coResults,
    poResults,
    psoResults,
    prerequisiteGate,
    studentResults,
    assessmentStats,
    marksStatus,
    coStatus,
    poStatus,
    psoStatus,
    blockers,
    calculatedAt: new Date().toISOString(),
  };
}
