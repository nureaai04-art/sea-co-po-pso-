import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Save,
  Search,
  SlidersHorizontal,
  Sparkles,
  Upload,
  UserX,
  X,
} from 'lucide-react';
import { QUESTION_PAIR_CHOICES, SEE_MODULE_PAIRS } from '../data/subjectTemplates';
import {
  computeScaledMark,
  detectPairFromQuestionMarks,
  detectSeeChoicesFromQuestionMarks,
  getQuestionMainGroup,
  getSeeModuleForGroup,
  normalizeQuestionPairChoice,
  normalizeStudentSection,
  pairIncludesGroup,
  parseValidMark,
  pctToAttainmentLevel,
} from '../services/attainmentEngine';
import {
  exportRowsToCsv,
  exportWorkbookToXlsx,
  parseSpreadsheetFile,
} from '../services/exportService';
import {
  AssessmentComponent,
  CoAllocation,
  CourseOutcome,
  MarkEntryStatus,
  QuestionItem,
  QuestionPairChoice,
  QuestionPaper,
  SeeModuleChoices,
  SeeModuleNumber,
  Student,
  StudentMarkRecord,
  ThresholdConfig,
  UserProfile,
} from '../types/academic';

interface MarksEntrySheetProps {
  subjectCode: string;
  assessment: AssessmentComponent;
  questionPaper: QuestionPaper | undefined;
  subjectCos?: CourseOutcome[];
  thresholds?: ThresholdConfig;
  students: Student[];
  existingMarks: StudentMarkRecord[];
  actor: UserProfile;
  readOnly?: boolean;
  onSaveMarks: (records: StudentMarkRecord[], summaryDetail: string) => Promise<void>;
  onSaveQuestionPaper?: (qp: QuestionPaper) => Promise<void>;
}

const DEFAULT_THRESHOLDS: ThresholdConfig = {
  questionQualifyingPct: 50,
  seeQualifyingPct: 35,
  level3MinPct: 60,
  level2MinPct: 50,
  level1MinPct: 40,
  absentCountsInDenominator: false,
  allowFinalizeWithMissing: false,
};

function rescaleCoAllocations(allocs: CoAllocation[], newMax: number): CoAllocation[] {
  if (allocs.length === 0) return allocs;
  if (allocs.length === 1) {
    return [{ ...allocs[0], allocatedMax: newMax }];
  }
  const oldSum = allocs.reduce((s, a) => s + Number(a.allocatedMax || 0), 0);
  if (oldSum <= 0) {
    const share = Number((newMax / allocs.length).toFixed(2));
    return allocs.map((a, i) => ({
      ...a,
      allocatedMax:
        i === allocs.length - 1
          ? Number((newMax - share * (allocs.length - 1)).toFixed(2))
          : share,
    }));
  }
  let running = 0;
  return allocs.map((a, i) => {
    if (i === allocs.length - 1) {
      return { ...a, allocatedMax: Number(Math.max(0, newMax - running).toFixed(2)) };
    }
    const scaled = Number(((Number(a.allocatedMax || 0) / oldSum) * newMax).toFixed(2));
    running += scaled;
    return { ...a, allocatedMax: scaled };
  });
}

interface DraftRow {
  studentId: string;
  status: MarkEntryStatus;
  chosenPair: QuestionPairChoice | null;
  seeModuleChoices: SeeModuleChoices;
  rawTotal: number | null;
  questionMarks: Record<string, number | null>;
  rubricScores: Record<string, number | null>;
  updatedByName?: string | null;
  updatedAt?: string | null;
  dirty: boolean;
}

function parseSeeModuleChoicesString(raw: unknown): SeeModuleChoices {
  const result: SeeModuleChoices = {};
  if (!raw) return result;
  const nums = String(raw)
    .split(/[^0-9]+/)
    .map((x) => Number(x))
    .filter((n) => n >= 1 && n <= 10);
  for (const n of nums) {
    const mod = getSeeModuleForGroup(n);
    if (mod && result[mod] === undefined) {
      result[mod] = n;
    }
  }
  return result;
}

function formatSeeModuleChoices(choices: SeeModuleChoices | undefined): string {
  if (!choices) return '';
  return [1, 2, 3, 4, 5]
    .map((m) => choices[m as SeeModuleNumber])
    .filter((v): v is number => v !== undefined)
    .join(',');
}

export const MarksEntrySheet: React.FC<MarksEntrySheetProps> = ({
  subjectCode,
  assessment,
  questionPaper,
  subjectCos = [],
  thresholds,
  students,
  existingMarks,
  actor,
  readOnly = false,
  onSaveMarks,
  onSaveQuestionPaper,
}) => {
  const effectiveThresholds = thresholds ?? DEFAULT_THRESHOLDS;
  const activeStudents = useMemo(
    () => students.filter((s) => s.status === 'ACTIVE'),
    [students]
  );

  const questions = useMemo(() => questionPaper?.questions ?? [], [questionPaper]);
  const isIaChoice =
    assessment.choiceScheme === 'ANY_2_OF_4' && questions.length > 0;
  const isSeeChoice =
    assessment.choiceScheme === 'VTU_5_MODULES_OR' && questions.length > 0;
  const isChoicePaper = isIaChoice || isSeeChoice;
  const isRubricMode =
    assessment.rubricScale === 'SYLLABUS_1_5' &&
    assessment.rubricCriteria &&
    assessment.rubricCriteria.length > 0;

  const [sectionFilter, setSectionFilter] = useState<'ALL' | 'Batch 1' | 'Batch 2'>('ALL');
  const [seeModuleFilter, setSeeModuleFilter] = useState<'ALL' | SeeModuleNumber>('ALL');
  const [search, setSearch] = useState('');
  const [entryMode, setEntryMode] = useState<'QUESTION_WISE' | 'TOTAL_ONLY'>(
    questions.length > 0 ? 'QUESTION_WISE' : 'TOTAL_ONLY'
  );
  const [drafts, setDrafts] = useState<Record<string, DraftRow>>({});
  const [saving, setSaving] = useState(false);
  const [confirmBulkOpen, setConfirmBulkOpen] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [splitEditorOpen, setSplitEditorOpen] = useState(false);
  const [qpDraft, setQpDraft] = useState<QuestionItem[]>([]);
  const [qpSaving, setQpSaving] = useState(false);
  const [qpError, setQpError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setQpDraft(structuredClone(questions));
    setQpError(null);
  }, [questions, assessment.id]);

  const prevResetKeyRef = useRef<{
    asmId: string;
    marksRef: StudentMarkRecord[];
    studentsRef: Student[];
  } | null>(null);

  useEffect(() => {
    const sameContext =
      prevResetKeyRef.current?.asmId === assessment.id &&
      prevResetKeyRef.current?.marksRef === existingMarks &&
      prevResetKeyRef.current?.studentsRef === activeStudents;
    prevResetKeyRef.current = {
      asmId: assessment.id,
      marksRef: existingMarks,
      studentsRef: activeStudents,
    };

    const existingMap = new Map(
      existingMarks
        .filter((m) => m.assessmentId === assessment.id)
        .map((m) => [m.studentId, m])
    );

    setDrafts((prev) => {
      const map: Record<string, DraftRow> = {};
      for (const stu of activeStudents) {
        if (sameContext && prev[stu.id]?.dirty) {
          map[stu.id] = prev[stu.id];
          continue;
        }
        const rec = existingMap.get(stu.id);
        const inferredPair =
          rec?.chosenPair ??
          (isIaChoice
            ? detectPairFromQuestionMarks(questions, rec?.questionMarks)
            : null);
        const inferredSeeChoices: SeeModuleChoices = isSeeChoice
          ? {
              ...detectSeeChoicesFromQuestionMarks(questions, rec?.questionMarks),
              ...(rec?.seeModuleChoices ?? {}),
            }
          : {};
        map[stu.id] = {
          studentId: stu.id,
          status: rec?.status ?? 'NOT_ENTERED',
          chosenPair: inferredPair ?? null,
          seeModuleChoices: inferredSeeChoices,
          rawTotal: rec?.rawTotal ?? null,
          questionMarks: { ...(rec?.questionMarks ?? {}) },
          rubricScores: { ...(rec?.rubricScores ?? {}) },
          updatedByName: rec?.updatedByName ?? null,
          updatedAt: rec?.updatedAt ?? null,
          dirty: false,
        };
      }
      return map;
    });
    if (!sameContext) {
      setValidationError(null);
      setSavedMessage(null);
    }
  }, [activeStudents, existingMarks, assessment.id, isIaChoice, isSeeChoice, questions]);

  const visibleQuestions = useMemo(() => {
    if (!isSeeChoice || seeModuleFilter === 'ALL') return questions;
    return questions.filter((q) => {
      const g = getQuestionMainGroup(q, 10);
      return getSeeModuleForGroup(g) === seeModuleFilter;
    });
  }, [questions, isSeeChoice, seeModuleFilter]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeStudents.filter((s) => {
      const batch = normalizeStudentSection(s.section, s.serialNo);
      const matchSec = sectionFilter === 'ALL' || batch === sectionFilter;
      const matchSearch =
        !q ||
        s.name.toLowerCase().includes(q) ||
        (s.usn || '').toLowerCase().includes(q) ||
        String(s.serialNo).includes(q);
      return matchSec && matchSearch;
    });
  }, [activeStudents, sectionFilter, search]);

  const counts = useMemo(() => {
    let entered = 0;
    let absent = 0;
    let pending = 0;
    let dirtyCount = 0;
    for (const stu of activeStudents) {
      const row = drafts[stu.id];
      if (!row || row.status === 'NOT_ENTERED') pending++;
      else if (row.status === 'ABSENT') absent++;
      else entered++;
      if (row?.dirty) dirtyCount++;
    }
    return { entered, absent, pending, dirtyCount };
  }, [activeStudents, drafts]);

  const overMaxViolations = useMemo(() => {
    const hits: Array<{ studentName: string; questionNo: string; mark: number; maxMarks: number }> = [];
    if (questions.length === 0) return hits;
    for (const stu of activeStudents) {
      const row = drafts[stu.id];
      if (!row || row.status !== 'ENTERED') continue;
      for (const q of questions) {
        const val = row.questionMarks?.[q.id];
        if (val !== null && val !== undefined && val > q.maxMarks) {
          hits.push({ studentName: stu.name, questionNo: q.questionNo, mark: val, maxMarks: q.maxMarks });
        }
      }
    }
    return hits;
  }, [activeStudents, drafts, questions]);

  const availableCoCodes = useMemo(() => {
    if (subjectCos.length > 0) return subjectCos.map((c) => c.code);
    const set = new Set<string>(['CO1', 'CO2', 'CO3', 'CO4', 'CO5']);
    for (const q of questions) {
      for (const a of q.coAllocations) set.add(a.coCode);
    }
    return Array.from(set).sort();
  }, [subjectCos, questions]);

  const qpDraftMaxGroup = isSeeChoice ? 10 : 4;
  const qpDraftTargetPerGroup = isIaChoice
    ? Number((assessment.rawMax / 2).toFixed(2))
    : isSeeChoice
    ? Number((assessment.rawMax / 5).toFixed(2))
    : 0;

  const qpDraftGroupTotals = useMemo(() => {
    const totals: Record<
      number,
      { sum: number; count: number; items: Array<{ q: QuestionItem; idx: number }> }
    > = {};
    for (let g = 1; g <= qpDraftMaxGroup; g++) {
      totals[g] = { sum: 0, count: 0, items: [] };
    }
    qpDraft.forEach((q, idx) => {
      const g = getQuestionMainGroup(q, qpDraftMaxGroup);
      if (g && totals[g]) {
        totals[g].sum = Number((totals[g].sum + Number(q.maxMarks || 0)).toFixed(2));
        totals[g].count += 1;
        totals[g].items.push({ q, idx });
      }
    });
    return totals;
  }, [qpDraft, qpDraftMaxGroup]);

  const liveCoPreview = useMemo(() => {
    if (questions.length === 0) return [];
    const coCodesInPaper = new Set<string>();
    const totalMarksByCo: Record<string, number> = {};
    const subQuestionsByCo: Record<string, string[]> = {};
    const levelSumByCo: Record<string, number> = {};
    const levelCountByCo: Record<string, number> = {};
    const assessedMarksByCo: Record<string, number> = {};
    const qualifyingPct = effectiveThresholds.questionQualifyingPct ?? 50;

    for (const q of questions) {
      if (Number(q.maxMarks || 0) <= 0) continue;
      for (const alloc of q.coAllocations) {
        if (Number(alloc.allocatedMax || 0) <= 0) continue;
        coCodesInPaper.add(alloc.coCode);
        totalMarksByCo[alloc.coCode] = Number(
          ((totalMarksByCo[alloc.coCode] || 0) + alloc.allocatedMax).toFixed(2)
        );
        if (!subQuestionsByCo[alloc.coCode]) subQuestionsByCo[alloc.coCode] = [];
        if (!subQuestionsByCo[alloc.coCode].includes(q.questionNo)) {
          subQuestionsByCo[alloc.coCode].push(q.questionNo);
        }
      }
    }

    if (isRubricMode) {
      let attempted = 0;
      let qualified = 0;
      const critAttempted: Record<string, number> = {};

      for (const stu of activeStudents) {
        const rec = drafts[stu.id];
        if (!rec || rec.status === 'NOT_ENTERED' || rec.status === 'ABSENT') continue;

        let sumScores = 0;
        let maxPossible = 0;
        let hasCrit = false;

        for (const q of questions) {
          if (Number(q.maxMarks || 0) <= 0) continue;
          const v =
            parseValidMark(rec.rubricScores?.[q.id]) ??
            parseValidMark(rec.questionMarks?.[q.id]);
          if (v !== null) {
            hasCrit = true;
            sumScores += v;
            maxPossible += Number(q.maxMarks);
            critAttempted[q.id] = (critAttempted[q.id] || 0) + 1;
          }
        }

        if (hasCrit && maxPossible > 0) {
          attempted++;
          if ((sumScores / maxPossible) * 100 >= qualifyingPct) qualified++;
        } else {
          const rawTot = parseValidMark(rec.rawTotal);
          if (rawTot !== null && assessment.rawMax > 0) {
            attempted++;
            if ((rawTot / assessment.rawMax) * 100 >= qualifyingPct) qualified++;
          }
        }
      }

      if (attempted > 0) {
        const level = pctToAttainmentLevel((qualified / attempted) * 100, effectiveThresholds);
        const anyCrit = Object.values(critAttempted).some((c) => c > 0);
        for (const q of questions) {
          if (Number(q.maxMarks || 0) <= 0) continue;
          if (anyCrit && !(critAttempted[q.id] > 0)) continue;
          for (const alloc of q.coAllocations) {
            if (alloc.allocatedMax <= 0) continue;
            levelSumByCo[alloc.coCode] = (levelSumByCo[alloc.coCode] || 0) + level;
            levelCountByCo[alloc.coCode] = (levelCountByCo[alloc.coCode] || 0) + 1;
            assessedMarksByCo[alloc.coCode] =
              (assessedMarksByCo[alloc.coCode] || 0) + alloc.allocatedMax;
          }
        }
      }
    } else {
      for (const q of questions) {
        if (Number(q.maxMarks || 0) <= 0) continue;
        const qGroup = isIaChoice
          ? getQuestionMainGroup(q, 4)
          : isSeeChoice
          ? getQuestionMainGroup(q, 10)
          : null;
        const qSeeMod = isSeeChoice ? getSeeModuleForGroup(qGroup) : null;
        const qualifyingMarks = (qualifyingPct / 100) * q.maxMarks;

        let qEntered = 0;
        let meeting = 0;

        for (const stu of activeStudents) {
          const rec = drafts[stu.id];
          if (!rec || rec.status === 'NOT_ENTERED' || rec.status === 'ABSENT') continue;

          if (isIaChoice) {
            const effPair =
              rec.chosenPair || detectPairFromQuestionMarks(questions, rec.questionMarks);
            if (qGroup !== null && effPair && !pairIncludesGroup(effPair, qGroup)) {
              continue;
            }
          } else if (isSeeChoice && qGroup !== null && qSeeMod !== null) {
            const detectedSee = detectSeeChoicesFromQuestionMarks(
              questions,
              rec.questionMarks
            );
            const effSee = { ...detectedSee, ...(rec.seeModuleChoices ?? {}) };
            const chosen = effSee[qSeeMod];
            if (chosen !== undefined && chosen !== qGroup) {
              continue;
            }
          }

          let score: number | null = null;
          const hasQMarks =
            rec.questionMarks &&
            Object.values(rec.questionMarks).some((v) => parseValidMark(v) !== null);
          if (hasQMarks) {
            score = parseValidMark(rec.questionMarks[q.id]);
          } else {
            const rawTot = parseValidMark(rec.rawTotal);
            if (rawTot !== null && assessment.rawMax > 0) {
              score = (rawTot / assessment.rawMax) * q.maxMarks;
            }
          }
          if (score === null) continue;
          qEntered++;
          if (score >= qualifyingMarks) meeting++;
        }

        if (qEntered > 0) {
          const pct = (meeting / qEntered) * 100;
          const level = pctToAttainmentLevel(pct, effectiveThresholds);
          for (const alloc of q.coAllocations) {
            if (alloc.allocatedMax <= 0) continue;
            levelSumByCo[alloc.coCode] = (levelSumByCo[alloc.coCode] || 0) + level;
            levelCountByCo[alloc.coCode] = (levelCountByCo[alloc.coCode] || 0) + 1;
            assessedMarksByCo[alloc.coCode] =
              (assessedMarksByCo[alloc.coCode] || 0) + alloc.allocatedMax;
          }
        }
      }
    }

    return Array.from(coCodesInPaper)
      .sort()
      .map((coCode) => {
        const cnt = levelCountByCo[coCode] || 0;
        const level = cnt > 0 ? Number((levelSumByCo[coCode] / cnt).toFixed(2)) : null;
        return {
          coCode,
          totalMarks: totalMarksByCo[coCode] || 0,
          subQuestions: subQuestionsByCo[coCode] || [],
          assessedMarks: Number((assessedMarksByCo[coCode] || 0).toFixed(2)),
          level,
        };
      });
  }, [
    questions,
    isRubricMode,
    isIaChoice,
    isSeeChoice,
    effectiveThresholds,
    activeStudents,
    drafts,
    assessment.rawMax,
  ]);

  const computeRowTotalFromQuestions = (qMarks: Record<string, number | null>): {
    nextRawTotal: number | null;
    nextStatus: MarkEntryStatus;
  } => {
    const vals = Object.values(qMarks).filter(
      (v): v is number => v !== null && v !== undefined
    );
    if (vals.length === 0) {
      return { nextRawTotal: null, nextStatus: 'NOT_ENTERED' };
    }
    const sumQ = vals.reduce((a, b) => a + b, 0);

    if (isChoicePaper) {
      // IA: Any 2 of 4 (max 50); SEE: 1 per module x 5 modules (max 100)
      return {
        nextRawTotal: Number(Math.min(assessment.rawMax, sumQ).toFixed(2)),
        nextStatus: 'ENTERED',
      };
    }

    const totalQMax = questions.reduce((a, q) => a + q.maxMarks, 0);
    const nextRawTotal =
      totalQMax > 0 && Math.abs(totalQMax - assessment.rawMax) > 0.01
        ? Number(((sumQ / totalQMax) * assessment.rawMax).toFixed(2))
        : Number(sumQ.toFixed(2));
    return { nextRawTotal, nextStatus: 'ENTERED' };
  };

  const updateStudentChoicePair = (studentId: string, nextPair: QuestionPairChoice | null) => {
    if (readOnly) return;
    setValidationError(null);
    setSavedMessage(null);

    setDrafts((prev) => {
      const row = prev[studentId];
      if (!row) return prev;

      const nextQ = { ...row.questionMarks };
      if (nextPair) {
        for (const q of questions) {
          const g = getQuestionMainGroup(q, 4);
          if (g && !pairIncludesGroup(nextPair, g)) {
            nextQ[q.id] = null;
          }
        }
      }

      const { nextRawTotal, nextStatus } =
        row.status === 'ABSENT'
          ? { nextRawTotal: null, nextStatus: 'ABSENT' as MarkEntryStatus }
          : computeRowTotalFromQuestions(nextQ);

      return {
        ...prev,
        [studentId]: {
          ...row,
          chosenPair: nextPair,
          questionMarks: nextQ,
          rawTotal: nextRawTotal,
          status: nextStatus,
          dirty: true,
        },
      };
    });
  };

  const updateStudentSeeChoice = (
    studentId: string,
    mod: SeeModuleNumber,
    chosenGroup: number
  ) => {
    if (readOnly) return;
    setValidationError(null);
    setSavedMessage(null);

    setDrafts((prev) => {
      const row = prev[studentId];
      if (!row || row.status === 'ABSENT') return prev;

      const nextSee = { ...row.seeModuleChoices };
      if (nextSee[mod] === chosenGroup) {
        delete nextSee[mod];
      } else {
        nextSee[mod] = chosenGroup;
      }

      const nextQ = { ...row.questionMarks };
      if (nextSee[mod] !== undefined) {
        for (const q of questions) {
          const g = getQuestionMainGroup(q, 10);
          if (g && getSeeModuleForGroup(g) === mod && g !== nextSee[mod]) {
            nextQ[q.id] = null;
          }
        }
      }

      const { nextRawTotal, nextStatus } = computeRowTotalFromQuestions(nextQ);

      return {
        ...prev,
        [studentId]: {
          ...row,
          seeModuleChoices: nextSee,
          questionMarks: nextQ,
          rawTotal: nextRawTotal,
          status: nextStatus,
          dirty: true,
        },
      };
    });
  };

  const applyBulkChoiceToFiltered = (pair: QuestionPairChoice | '') => {
    if (readOnly || !pair) return;
    setValidationError(null);
    setSavedMessage(null);
    const filteredIds = new Set(filteredStudents.map((s) => s.id));

    setDrafts((prev) => {
      const next = { ...prev };
      for (const sid of filteredIds) {
        const row = next[sid];
        if (!row || row.status === 'ABSENT') continue;
        const nextQ = { ...row.questionMarks };
        for (const q of questions) {
          const g = getQuestionMainGroup(q, 4);
          if (g && !pairIncludesGroup(pair, g)) {
            nextQ[q.id] = null;
          }
        }
        const { nextRawTotal, nextStatus } = computeRowTotalFromQuestions(nextQ);
        next[sid] = {
          ...row,
          chosenPair: pair,
          questionMarks: nextQ,
          rawTotal: nextRawTotal,
          status: nextStatus,
          dirty: true,
        };
      }
      return next;
    });
    setSavedMessage(
      `Applied Question Pair ${pair.replace('&', ' & ')} to ${filteredStudents.length} visible student(s). Enter sub-question marks and save.`
    );
  };

  const applyBulkSeeChoicesToFiltered = (preset: 'ODD' | 'EVEN' | '') => {
    if (readOnly || !preset) return;
    setValidationError(null);
    setSavedMessage(null);
    const filteredIds = new Set(filteredStudents.map((s) => s.id));
    const presetMap: SeeModuleChoices =
      preset === 'ODD'
        ? { 1: 1, 2: 3, 3: 5, 4: 7, 5: 9 }
        : { 1: 2, 2: 4, 3: 6, 4: 8, 5: 10 };

    setDrafts((prev) => {
      const next = { ...prev };
      for (const sid of filteredIds) {
        const row = next[sid];
        if (!row || row.status === 'ABSENT') continue;
        const nextQ = { ...row.questionMarks };
        for (const q of questions) {
          const g = getQuestionMainGroup(q, 10);
          const mod = getSeeModuleForGroup(g);
          if (g && mod && presetMap[mod] !== g) {
            nextQ[q.id] = null;
          }
        }
        const { nextRawTotal, nextStatus } = computeRowTotalFromQuestions(nextQ);
        next[sid] = {
          ...row,
          seeModuleChoices: { ...presetMap },
          questionMarks: nextQ,
          rawTotal: nextRawTotal,
          status: nextStatus,
          dirty: true,
        };
      }
      return next;
    });
    setSavedMessage(
      `Applied SEE ${preset === 'ODD' ? 'Q1, Q3, Q5, Q7, Q9' : 'Q2, Q4, Q6, Q8, Q10'} to ${filteredStudents.length} visible student(s).`
    );
  };

  const updateQuestionCell = (
    studentId: string,
    qId: string,
    maxMarks: number,
    rawInput: string
  ) => {
    if (readOnly) return;
    setValidationError(null);
    setSavedMessage(null);
    const trimmed = rawInput.trim();

    setDrafts((prev) => {
      const row = prev[studentId];
      if (!row) return prev;

      const qItem = (Array.isArray(questions) ? questions : []).find((item) => item.id === qId);
      const qGroup = qItem
        ? getQuestionMainGroup(qItem, isSeeChoice ? 10 : 4)
        : null;
      const qSeeMod = isSeeChoice ? getSeeModuleForGroup(qGroup) : null;

      if (
        isIaChoice &&
        qGroup &&
        row.chosenPair &&
        !pairIncludesGroup(row.chosenPair, qGroup)
      ) {
        setValidationError(
          `Student chose pair ${row.chosenPair}. Change the Choice Pair selector to enter marks for Q${qGroup}.`
        );
        return prev;
      }

      if (
        isSeeChoice &&
        qGroup &&
        qSeeMod &&
        row.seeModuleChoices[qSeeMod] !== undefined &&
        row.seeModuleChoices[qSeeMod] !== qGroup
      ) {
        setValidationError(
          `Student selected Q${row.seeModuleChoices[qSeeMod]} for Module ${qSeeMod}. Switch Module ${qSeeMod} toggle to Q${qGroup} to enter marks here.`
        );
        return prev;
      }

      const nextQ = { ...row.questionMarks };
      const nextR = { ...row.rubricScores };

      if (trimmed === '') {
        nextQ[qId] = null;
        if (isRubricMode) nextR[qId] = null;
      } else {
        const num = Number(trimmed);
        if (Number.isNaN(num) || num < 0 || num > maxMarks) {
          setValidationError(
            `Invalid mark "${trimmed}". Must be between 0 and ${maxMarks}.`
          );
          return prev;
        }
        nextQ[qId] = num;
        if (isRubricMode) nextR[qId] = num;
      }

      let nextChosenPair = row.chosenPair;
      if (isIaChoice) {
        const activeGroups = new Set<number>();
        for (const q of questions) {
          const val = nextQ[q.id];
          if (val !== null && val !== undefined) {
            const g = getQuestionMainGroup(q, 4);
            if (g) activeGroups.add(g);
          }
        }
        if (activeGroups.size > 2) {
          setValidationError(
            'A student can only write ANY 2 questions out of Q1–Q4 (e.g. 1&2, 1&3, 1&4, 2&3, 2&4, or 3&4).'
          );
          return prev;
        }
        if (!nextChosenPair && activeGroups.size === 2) {
          nextChosenPair = detectPairFromQuestionMarks(questions, nextQ);
        }
      }

      const nextSeeChoices = { ...row.seeModuleChoices };
      if (isSeeChoice && qGroup && qSeeMod && trimmed !== '') {
        // Ensure sibling OR question does not also have marks
        for (const q of questions) {
          const otherG = getQuestionMainGroup(q, 10);
          if (
            otherG &&
            otherG !== qGroup &&
            getSeeModuleForGroup(otherG) === qSeeMod &&
            nextQ[q.id] !== null &&
            nextQ[q.id] !== undefined
          ) {
            setValidationError(
              `Module ${qSeeMod} allows Q${qSeeMod * 2 - 1} OR Q${qSeeMod * 2}, not both.`
            );
            return prev;
          }
        }
        nextSeeChoices[qSeeMod] = qGroup;
      }

      const { nextRawTotal, nextStatus } = computeRowTotalFromQuestions(nextQ);

      return {
        ...prev,
        [studentId]: {
          ...row,
          chosenPair: nextChosenPair,
          seeModuleChoices: nextSeeChoices,
          status: nextStatus,
          rawTotal: nextRawTotal,
          questionMarks: nextQ,
          rubricScores: nextR,
          dirty: true,
        },
      };
    });
  };

  const updateTotalCell = (studentId: string, rawInput: string) => {
    if (readOnly) return;
    setValidationError(null);
    setSavedMessage(null);
    const trimmed = rawInput.trim();

    setDrafts((prev) => {
      const row = prev[studentId];
      if (!row) return prev;

      if (trimmed === '') {
        return {
          ...prev,
          [studentId]: {
            ...row,
            status: 'NOT_ENTERED',
            rawTotal: null,
            dirty: true,
          },
        };
      }

      const num = Number(trimmed);
      if (Number.isNaN(num) || num < 0 || num > assessment.rawMax) {
        setValidationError(
          `Invalid total "${trimmed}". Must be between 0 and ${assessment.rawMax}.`
        );
        return prev;
      }

      return {
        ...prev,
        [studentId]: {
          ...row,
          status: 'ENTERED',
          rawTotal: Number(num.toFixed(2)),
          dirty: true,
        },
      };
    });
  };

  const toggleAbsent = (studentId: string) => {
    if (readOnly) return;
    setSavedMessage(null);
    setDrafts((prev) => {
      const row = prev[studentId];
      if (!row) return prev;
      const nextStatus: MarkEntryStatus =
        row.status === 'ABSENT' ? 'NOT_ENTERED' : 'ABSENT';
      return {
        ...prev,
        [studentId]: {
          ...row,
          status: nextStatus,
          chosenPair: nextStatus === 'ABSENT' ? null : row.chosenPair,
          seeModuleChoices: nextStatus === 'ABSENT' ? {} : row.seeModuleChoices,
          rawTotal: nextStatus === 'ABSENT' ? null : row.rawTotal,
          questionMarks: nextStatus === 'ABSENT' ? {} : row.questionMarks,
          rubricScores: nextStatus === 'ABSENT' ? {} : row.rubricScores,
          dirty: true,
        },
      };
    });
  };

  const updateQpDraftMarks = (qIdx: number, raw: string) => {
    const maxMarks = raw === '' ? 0 : Math.max(0, Number(raw));
    setQpError(null);
    setQpDraft((prev) => {
      const next = [...prev];
      const q = next[qIdx];
      if (!q) return prev;
      next[qIdx] = {
        ...q,
        maxMarks,
        coAllocations: rescaleCoAllocations(q.coAllocations, maxMarks),
      };
      return next;
    });
  };

  const updateQpDraftCo = (qIdx: number, coCode: string) => {
    setQpError(null);
    setQpDraft((prev) => {
      const next = [...prev];
      const q = next[qIdx];
      if (!q) return prev;
      next[qIdx] = {
        ...q,
        coAllocations: [{ coCode, allocatedMax: q.maxMarks }],
      };
      return next;
    });
  };

  const applyInlineSplitPreset = (group: number, split: number[]) => {
    setQpError(null);
    const items = qpDraftGroupTotals[group]?.items ?? [];
    if (items.length < split.length) return;
    setQpDraft((prev) => {
      const next = [...prev];
      items.forEach(({ q, idx }, i) => {
        const targetMax = i < split.length ? split[i] : 0;
        next[idx] = {
          ...q,
          maxMarks: targetMax,
          coAllocations: rescaleCoAllocations(q.coAllocations, targetMax),
        };
      });
      return next;
    });
  };

  const handleSaveInlineQuestionPaper = async () => {
    if (!onSaveQuestionPaper || readOnly) return;
    setQpError(null);

    for (const q of qpDraft) {
      if (q.coAllocations.length === 0) {
        setQpError(`Sub-question "${q.questionNo}" must have a CO assigned.`);
        return;
      }
      const allocSum = q.coAllocations.reduce((s, a) => s + Number(a.allocatedMax), 0);
      if (Math.abs(allocSum - q.maxMarks) > 0.05) {
        setQpError(
          `Sub-question "${q.questionNo}" CO split sums to ${allocSum}, which must equal its Marks (${q.maxMarks}).`
        );
        return;
      }
    }

    if (isIaChoice) {
      for (let g = 1; g <= 4; g++) {
        const info = qpDraftGroupTotals[g];
        if (!info || info.count === 0) {
          setQpError(`Main Question Q${g} has no sub-questions.`);
          return;
        }
        if (Math.abs(info.sum - qpDraftTargetPerGroup) > 0.05) {
          setQpError(
            `Main Question Q${g} currently totals ${info.sum} marks — must equal ${qpDraftTargetPerGroup} marks.`
          );
          return;
        }
      }
    }

    if (isSeeChoice) {
      for (let g = 1; g <= 10; g++) {
        const info = qpDraftGroupTotals[g];
        if (!info || info.count === 0) {
          setQpError(`SEE Question Q${g} has no sub-questions.`);
          return;
        }
        if (Math.abs(info.sum - qpDraftTargetPerGroup) > 0.05) {
          setQpError(
            `SEE Question Q${g} currently totals ${info.sum} marks — must equal ${qpDraftTargetPerGroup} marks.`
          );
          return;
        }
      }
    }

    setQpSaving(true);
    try {
      await onSaveQuestionPaper({
        assessmentId: assessment.id,
        assessmentName: assessment.name,
        questions: qpDraft,
        updatedAt: new Date().toISOString(),
      });
      setSplitEditorOpen(false);
      setSavedMessage(
        `Updated sub-question marks split & CO mapping for ${assessment.name}. Only the respective assigned COs will be applied.`
      );
    } finally {
      setQpSaving(false);
    }
  };

  const executeSave = async () => {
    if (readOnly) return;
    if (overMaxViolations.length > 0) {
      const first = overMaxViolations[0];
      setValidationError(
        `${first.studentName} has ${first.mark} marks entered in ${first.questionNo}, exceeding the updated max of ${first.maxMarks}. Adjust highlighted cells before saving.`
      );
      setConfirmBulkOpen(false);
      return;
    }
    const dirtyRows = Object.values(drafts).filter((d) => d.dirty);
    if (dirtyRows.length === 0) return;

    setSaving(true);
    try {
      const now = new Date().toISOString();
      const payload: StudentMarkRecord[] = dirtyRows.map((row) => ({
        id: `${row.studentId}__${assessment.id}`,
        studentId: row.studentId,
        assessmentId: assessment.id,
        status: row.status,
        chosenPair: isIaChoice ? row.chosenPair : null,
        seeModuleChoices: isSeeChoice ? row.seeModuleChoices : null,
        rawTotal: row.status === 'ENTERED' ? row.rawTotal : null,
        scaledTotal:
          row.status === 'ENTERED'
            ? computeScaledMark(row.rawTotal, assessment.rawMax, assessment.scaledMax)
            : null,
        questionMarks: row.questionMarks,
        rubricScores: row.rubricScores,
        updatedByUid: actor.uid,
        updatedByName: actor.displayName,
        updatedAt: now,
      }));

      await onSaveMarks(
        payload,
        `Updated ${payload.length} student mark record(s) in ${assessment.name} (${subjectCode}).`
      );
      setConfirmBulkOpen(false);
      setSavedMessage(
        `Saved ${payload.length} mark record(s) and triggered automatic CO–PO–PSO recalculation.`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleExportTemplate = (format: 'xlsx' | 'csv') => {
    const headers = [
      'Serial No',
      'USN',
      'Student Name',
      'Batch',
      'Status',
      ...(isIaChoice ? ['Chosen Pair'] : []),
      ...(isSeeChoice ? ['SEE Module Choices'] : []),
      ...questions.map((q) => `${q.questionNo} (/${q.maxMarks})`),
      `Raw Total (/${assessment.rawMax})`,
      `Scaled (/${assessment.scaledMax})`,
    ];

    const rows = activeStudents.map((stu) => {
      const d = drafts[stu.id];
      const scaled =
        d?.status === 'ENTERED'
          ? computeScaledMark(d.rawTotal, assessment.rawMax, assessment.scaledMax)
          : null;
      return [
        stu.serialNo,
        stu.usn ?? '',
        stu.name,
        normalizeStudentSection(stu.section, stu.serialNo),
        d?.status ?? 'NOT_ENTERED',
        ...(isIaChoice ? [d?.chosenPair ?? ''] : []),
        ...(isSeeChoice ? [formatSeeModuleChoices(d?.seeModuleChoices)] : []),
        ...questions.map((q) => d?.questionMarks?.[q.id] ?? null),
        d?.rawTotal ?? null,
        scaled,
      ];
    });

    if (format === 'csv') {
      exportRowsToCsv(`${subjectCode}_${assessment.id}_marks.csv`, headers, rows);
    } else {
      const jsonRows = rows.map((r) => {
        const obj: Record<string, string | number | null> = {};
        headers.forEach((h, i) => {
          obj[h] = r[i];
        });
        return obj;
      });
      exportWorkbookToXlsx(`${subjectCode}_${assessment.id}_marks.xlsx`, [
        { name: assessment.category, rows: jsonRows },
      ]);
    }
  };

  const handleImportMarks = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (readOnly) return;
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rows = await parseSpreadsheetFile(file);
      const stuBySerial = new Map(activeStudents.map((s) => [s.serialNo, s]));
      const stuByName = new Map(activeStudents.map((s) => [s.name.toUpperCase(), s]));

      let importedCount = 0;
      setDrafts((prev) => {
        const next = { ...prev };
        for (const r of rows) {
          const serial = Number(r['Serial No'] ?? r['Sl. No'] ?? r['No']);
          const nameKey = String(r['Student Name'] ?? r['Name'] ?? '')
            .trim()
            .toUpperCase();
          const stu = stuBySerial.get(serial) || stuByName.get(nameKey);
          if (!stu) continue;

          const statusCell = String(r['Status'] ?? '')
            .trim()
            .toUpperCase();
          if (statusCell === 'ABSENT' || statusCell === 'AB') {
            next[stu.id] = {
              ...next[stu.id],
              status: 'ABSENT',
              chosenPair: null,
              seeModuleChoices: {},
              rawTotal: null,
              questionMarks: {},
              rubricScores: {},
              dirty: true,
            };
            importedCount++;
            continue;
          }

          let chosenPair: QuestionPairChoice | null = isIaChoice
            ? normalizeQuestionPairChoice(
                r['Chosen Pair'] ?? r['Pair'] ?? r['Choice']
              )
            : null;

          let seeChoices: SeeModuleChoices = isSeeChoice
            ? parseSeeModuleChoicesString(r['SEE Module Choices'] ?? r['SEE Choices'])
            : {};

          const qMarks: Record<string, number | null> = {
            ...(next[stu.id]?.questionMarks ?? {}),
          };
          let anyQ = false;
          for (const q of questions) {
            const qGroup = getQuestionMainGroup(q, isSeeChoice ? 10 : 4);
            if (isIaChoice && chosenPair && qGroup && !pairIncludesGroup(chosenPair, qGroup)) {
              qMarks[q.id] = null;
              continue;
            }
            if (isSeeChoice && qGroup) {
              const mod = getSeeModuleForGroup(qGroup);
              if (mod && seeChoices[mod] !== undefined && seeChoices[mod] !== qGroup) {
                qMarks[q.id] = null;
                continue;
              }
            }
            const colKey = `${q.questionNo} (/${q.maxMarks})`;
            const val = r[colKey] ?? r[q.questionNo];
            if (val !== null && val !== undefined && String(val).trim() !== '') {
              const num = Number(val);
              if (!Number.isNaN(num) && num >= 0 && num <= q.maxMarks) {
                qMarks[q.id] = num;
                anyQ = true;
              }
            }
          }

          if (isIaChoice && !chosenPair && anyQ) {
            chosenPair = detectPairFromQuestionMarks(questions, qMarks);
          }
          if (isSeeChoice && anyQ) {
            seeChoices = {
              ...detectSeeChoicesFromQuestionMarks(questions, qMarks),
              ...seeChoices,
            };
          }

          const totalColKey = `Raw Total (/${assessment.rawMax})`;
          const rawVal = r[totalColKey] ?? r['Raw Total'] ?? r['Total'] ?? r['Marks'];

          let rawTotal: number | null = null;
          if (anyQ) {
            const sumQ = Object.values(qMarks)
              .filter((v): v is number => v !== null)
              .reduce((a, b) => a + b, 0);
            if (isChoicePaper) {
              rawTotal = Number(Math.min(assessment.rawMax, sumQ).toFixed(2));
            } else {
              const totalQMax = questions.reduce((a, q) => a + q.maxMarks, 0);
              rawTotal =
                totalQMax > 0 && Math.abs(totalQMax - assessment.rawMax) > 0.01
                  ? Number(((sumQ / totalQMax) * assessment.rawMax).toFixed(2))
                  : Number(sumQ.toFixed(2));
            }
          } else if (
            rawVal !== null &&
            rawVal !== undefined &&
            String(rawVal).trim() !== ''
          ) {
            const num = Number(rawVal);
            if (!Number.isNaN(num) && num >= 0 && num <= assessment.rawMax) {
              rawTotal = Number(num.toFixed(2));
            }
          }

          if (rawTotal !== null || anyQ || chosenPair || Object.keys(seeChoices).length > 0) {
            next[stu.id] = {
              ...next[stu.id],
              status: rawTotal !== null || anyQ ? 'ENTERED' : 'NOT_ENTERED',
              chosenPair,
              seeModuleChoices: seeChoices,
              rawTotal,
              questionMarks: qMarks,
              rubricScores: isRubricMode
                ? qMarks
                : next[stu.id]?.rubricScores ?? {},
              dirty: true,
            };
            importedCount++;
          }
        }
        return next;
      });
      setSavedMessage(
        `Loaded ${importedCount} row(s) from spreadsheet into draft. Review and click Save Changes.`
      );
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="space-y-4">
      {/* Assessment Header & Counters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <div className="text-xs font-mono font-semibold text-blue-700">
            {subjectCode} · {assessment.category} · Raw Max {assessment.rawMax} → Scaled Max{' '}
            {assessment.scaledMax}
            {isIaChoice && ' · Any 2 of Q1–Q4'}
            {isSeeChoice && ' · 5 Modules (1a–10c OR)'}
          </div>
          <h2 className="text-lg font-bold text-slate-900 mt-0.5">{assessment.name}</h2>
          <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              Entered: <strong className="font-mono text-emerald-700">{counts.entered}</strong>
            </span>
            <span>·</span>
            <span>
              Absent: <strong className="font-mono text-amber-700">{counts.absent}</strong>
            </span>
            <span>·</span>
            <span>
              Pending (NULL): <strong className="font-mono text-slate-800">{counts.pending}</strong>
            </span>
            {isRubricMode && (
              <>
                <span>·</span>
                <span className="text-blue-700 font-medium">
                  Rubric Scale: Superior 5 · Good 4 · Fair 3 · Needs Improvement 2 · Marginal 1
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setEntryMode('QUESTION_WISE')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                entryMode === 'QUESTION_WISE'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600'
              }`}
            >
              Question / Rubric
            </button>
            <button
              type="button"
              onClick={() => setEntryMode('TOTAL_ONLY')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                entryMode === 'TOTAL_ONLY'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600'
              }`}
            >
              Total Marks
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleExportTemplate('xlsx')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Excel
          </button>
          {!readOnly && questions.length > 0 && onSaveQuestionPaper && (
            <button
              type="button"
              onClick={() => {
                if (!splitEditorOpen) {
                  setQpDraft(structuredClone(questions));
                  setQpError(null);
                }
                setSplitEditorOpen((v) => !v);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                splitEditorOpen
                  ? 'bg-blue-50 border-blue-400 text-[#0F2952]'
                  : 'border-blue-200 bg-blue-50/50 text-blue-800 hover:bg-blue-100/70'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Edit Marks Split &amp; COs
            </button>
          )}
          {!readOnly && (
            <>
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleImportMarks}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Import
              </button>

              <button
                type="button"
                disabled={counts.dirtyCount === 0 || saving}
                onClick={() => {
                  if (counts.dirtyCount > 5) setConfirmBulkOpen(true);
                  else executeSave();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#0F2952] to-[#1D4ED8] text-white text-xs font-semibold hover:opacity-95 disabled:opacity-45 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {saving
                  ? 'Saving...'
                  : counts.dirtyCount > 0
                  ? `Save (${counts.dirtyCount})`
                  : 'Saved'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Inline Sub-Question Marks Split & CO Assignment Editor */}
      {splitEditorOpen && !readOnly && onSaveQuestionPaper && (
        <div className="bg-white rounded-2xl border-2 border-blue-200 p-5 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-[#0F2952]">
                Customize Sub-Question Marks Split &amp; Assigned CO ({assessment.name})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {isIaChoice
                  ? `Edit marks split (e.g. 7 + 6 + 12 or 6 + 7 + 12) and CO for 1a–4c. Each main question Q1–Q4 must total ${qpDraftTargetPerGroup} marks.`
                  : isSeeChoice
                  ? `Edit marks split (e.g. 7 + 6 + 7 or 8 + 7 + 5) and CO for 1a–10c. Each main question Q1–Q10 must total ${qpDraftTargetPerGroup} marks.`
                  : 'Edit sub-question max marks and assigned COs directly before entering marks.'}{' '}
                Only the respective assigned CO is updated when student marks are entered.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSplitEditorOpen(false)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Cancel
              </button>
              <button
                type="button"
                disabled={qpSaving}
                onClick={handleSaveInlineQuestionPaper}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-gradient-to-r from-[#0F2952] to-[#1D4ED8] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {qpSaving ? 'Applying...' : 'Apply Split & COs'}
              </button>
            </div>
          </div>

          {qpError && (
            <div className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{qpError}</span>
            </div>
          )}

          {isIaChoice || isSeeChoice ? (
            <div className={`grid grid-cols-1 ${isIaChoice ? 'lg:grid-cols-2' : 'lg:grid-cols-2'} gap-4`}>
              {Array.from({ length: qpDraftMaxGroup }, (_, i) => i + 1).map((g) => {
                const info = qpDraftGroupTotals[g];
                const ok =
                  info &&
                  info.count > 0 &&
                  Math.abs(info.sum - qpDraftTargetPerGroup) <= 0.05;
                const presets = isIaChoice
                  ? ([
                      [10, 10, 5],
                      [8, 8, 9],
                      [7, 6, 12],
                    ] as const)
                  : ([
                      [8, 7, 5],
                      [10, 5, 5],
                      [7, 6, 7],
                    ] as const);

                return (
                  <div
                    key={g}
                    className={`rounded-xl border p-3.5 space-y-2.5 text-xs ${
                      ok ? 'border-slate-200 bg-slate-50/50' : 'border-amber-300 bg-amber-50/40'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/70">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-[#0F2952]">
                          {isSeeChoice ? `Mod ${Math.ceil(g / 2)} · Q${g}` : `Main Q${g}`}
                        </span>
                        <span
                          className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded-md ${
                            ok ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {info?.sum ?? 0} / {qpDraftTargetPerGroup}M {ok ? '✓' : 'Must equal ' + qpDraftTargetPerGroup}
                        </span>
                      </div>
                      {(info?.items.length ?? 0) >= 3 && (
                        <div className="flex items-center gap-1">
                          {presets.map((preset) => (
                            <button
                              key={preset.join('+')}
                              type="button"
                              onClick={() => applyInlineSplitPreset(g, [...preset])}
                              className="px-1.5 py-0.5 rounded border border-slate-200 bg-white font-mono text-[10px] text-slate-600 hover:bg-blue-50 hover:text-blue-800 cursor-pointer"
                            >
                              {preset.join('+')}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      {(info?.items ?? []).map(({ q, idx }) => {
                        const singleCo =
                          q.coAllocations.length === 1 ? q.coAllocations[0].coCode : null;
                        return (
                          <div key={q.id} className="grid grid-cols-12 gap-2 items-center">
                            <span className="col-span-2 font-mono font-bold text-slate-800">
                              {q.questionNo}
                            </span>
                            <div className="col-span-4 flex items-center gap-1">
                              <input
                                type="number"
                                step="0.5"
                                min={0}
                                value={Number.isNaN(q.maxMarks) ? '' : q.maxMarks}
                                onChange={(e) => updateQpDraftMarks(idx, e.target.value)}
                                className="w-full px-2 py-1 rounded-lg border border-slate-200 bg-white font-mono text-xs"
                              />
                              <span className="text-[10px] text-slate-400">M</span>
                            </div>
                            <div className="col-span-6">
                              <select
                                value={singleCo ?? '__MULTI__'}
                                onChange={(e) => {
                                  if (e.target.value !== '__MULTI__') {
                                    updateQpDraftCo(idx, e.target.value);
                                  }
                                }}
                                className="w-full px-2 py-1 rounded-lg border border-slate-200 bg-white font-mono text-xs font-semibold text-[#0F2952]"
                              >
                                {availableCoCodes.map((code) => (
                                  <option key={code} value={code}>
                                    {code} ({q.maxMarks}M)
                                  </option>
                                ))}
                                {!singleCo && (
                                  <option value="__MULTI__">
                                    Multi ({q.coAllocations.map((a) => `${a.coCode}:${a.allocatedMax}`).join('+')})
                                  </option>
                                )}
                              </select>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {qpDraft.map((q, idx) => {
                const singleCo =
                  q.coAllocations.length === 1 ? q.coAllocations[0].coCode : null;
                return (
                  <div
                    key={q.id}
                    className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 flex items-center gap-2 text-xs"
                  >
                    <span className="font-mono font-bold text-slate-800 w-12 shrink-0">
                      {q.questionNo}
                    </span>
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      value={Number.isNaN(q.maxMarks) ? '' : q.maxMarks}
                      onChange={(e) => updateQpDraftMarks(idx, e.target.value)}
                      className="w-16 px-2 py-1 rounded-lg border border-slate-200 bg-white font-mono"
                    />
                    <select
                      value={singleCo ?? '__MULTI__'}
                      onChange={(e) => {
                        if (e.target.value !== '__MULTI__') {
                          updateQpDraftCo(idx, e.target.value);
                        }
                      }}
                      className="flex-1 px-2 py-1 rounded-lg border border-slate-200 bg-white font-mono font-semibold text-[#0F2952]"
                    >
                      {availableCoCodes.map((code) => (
                        <option key={code} value={code}>
                          {code}
                        </option>
                      ))}
                      {!singleCo && <option value="__MULTI__">Multi-CO</option>}
                    </select>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Live Respective CO Applied Preview */}
      {liveCoPreview.length > 0 && entryMode === 'QUESTION_WISE' && (
        <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F2952] shrink-0">
            <Sparkles className="w-3.5 h-3.5 text-blue-600" />
            <span>Respective COs Applied:</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {liveCoPreview.map((item) => (
              <div
                key={item.coCode}
                title={`Questions: ${item.subQuestions.join(', ')} (${item.totalMarks} total assigned marks)`}
                className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-[11px]"
              >
                <span className="font-mono font-bold text-[#0F2952]">{item.coCode}</span>
                <span className="text-slate-500 font-mono">
                  {item.subQuestions.join(',')} · {item.totalMarks}M
                </span>
                <span
                  className={`font-mono font-bold ${
                    item.level !== null ? 'text-emerald-700' : 'text-slate-400'
                  }`}
                >
                  {item.level !== null ? `L${item.level}` : 'Pending'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Feedback */}
      {overMaxViolations.length > 0 && (
        <div className="px-4 py-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700" />
          <span>
            {overMaxViolations.length} cell(s) exceed the updated question max marks (first:{' '}
            <strong>
              {overMaxViolations[0].studentName} · {overMaxViolations[0].questionNo} ={' '}
              {overMaxViolations[0].mark} / {overMaxViolations[0].maxMarks}
            </strong>
            ). Highlighted cells must be adjusted before saving.
          </span>
        </div>
      )}
      {validationError && (
        <div className="px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{validationError}</span>
        </div>
      )}
      {savedMessage && (
        <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedMessage}</span>
        </div>
      )}

      {/* Toolbar + Spreadsheet */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {students.some((s) => s.section === 'Batch 2') ? (
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                {(['ALL', 'Batch 1', 'Batch 2'] as const).map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setSectionFilter(sec)}
                    className={`px-3 py-1 text-xs font-semibold rounded-lg cursor-pointer ${
                      sectionFilter === sec ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {sec === 'ALL' ? 'All (Batch 1 & Batch 2)' : sec}
                  </button>
                ))}
              </div>
            ) : (
              <span className="px-3 py-1 text-xs font-semibold rounded-xl bg-slate-100 text-slate-700">
                All Students ({students.filter((s) => s.status === 'ACTIVE').length})
              </span>
            )}

            {isIaChoice && entryMode === 'QUESTION_WISE' && !readOnly && (
              <select
                value=""
                onChange={(e) =>
                  applyBulkChoiceToFiltered(e.target.value as QuestionPairChoice | '')
                }
                className="px-2.5 py-1.5 text-xs font-semibold rounded-xl border border-blue-200 bg-blue-50 text-blue-900 cursor-pointer"
              >
                <option value="">Bulk Apply Pair to Visible...</option>
                {QUESTION_PAIR_CHOICES.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    Set all visible → {opt.label}
                  </option>
                ))}
              </select>
            )}

            {isSeeChoice && entryMode === 'QUESTION_WISE' && (
              <>
                <select
                  value={seeModuleFilter === 'ALL' ? 'ALL' : String(seeModuleFilter)}
                  onChange={(e) =>
                    setSeeModuleFilter(
                      e.target.value === 'ALL' ? 'ALL' : (Number(e.target.value) as SeeModuleNumber)
                    )
                  }
                  className="px-2.5 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 bg-white cursor-pointer"
                >
                  <option value="ALL">All 5 Modules (Q1–Q10)</option>
                  {SEE_MODULE_PAIRS.map((m) => (
                    <option key={m.module} value={m.module}>
                      {m.label}
                    </option>
                  ))}
                </select>
                {!readOnly && (
                  <select
                    value=""
                    onChange={(e) =>
                      applyBulkSeeChoicesToFiltered(e.target.value as 'ODD' | 'EVEN' | '')
                    }
                    className="px-2.5 py-1.5 text-xs font-semibold rounded-xl border border-blue-200 bg-blue-50 text-blue-900 cursor-pointer"
                  >
                    <option value="">Bulk SEE Choices...</option>
                    <option value="ODD">Set all visible → Q1, Q3, Q5, Q7, Q9</option>
                    <option value="EVEN">Set all visible → Q2, Q4, Q6, Q8, Q10</option>
                  </select>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[11px] text-slate-500 hidden xl:inline">
              {isIaChoice
                ? 'Choose any 2 of Q1–Q4 (1&2, 1&3, 1&4, 2&3, 2&4, 3&4) · Unchosen stay N/A'
                : isSeeChoice
                ? 'Pick 1 question per Module (1|2, 3|4, 5|6, 7|8, 9|10) · Unchosen stay N/A'
                : 'Blank = NULL (Not Entered) · Explicit 0 = Zero · Use AB button for Absent'}
            </span>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter student..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 w-48"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto erp-scroll max-h-[600px]">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-20 bg-slate-50 border-b border-slate-200">
              <tr className="text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-3 w-12 sticky left-0 z-30 bg-slate-50">#</th>
                <th className="py-2.5 px-3 min-w-[170px] sticky left-10 z-30 bg-slate-50">Student</th>
                <th className="py-2.5 px-3 min-w-[80px]">Batch</th>
                {isIaChoice && entryMode === 'QUESTION_WISE' && (
                  <th className="py-2.5 px-2.5 min-w-[125px]">Choice (Any 2)</th>
                )}
                {isSeeChoice && entryMode === 'QUESTION_WISE' && (
                  <th className="py-2.5 px-2.5 min-w-[235px]">
                    SEE Module Choices (OR)
                  </th>
                )}
                {entryMode === 'QUESTION_WISE' &&
                  visibleQuestions.map((q) => {
                    const activeAllocs = q.coAllocations.filter((c) => Number(c.allocatedMax) > 0);
                    const coList = (activeAllocs.length > 0 ? activeAllocs : q.coAllocations)
                      .map((c) => c.coCode)
                      .join(',');
                    return (
                      <th key={q.id} className="py-2.5 px-2 min-w-[84px]">
                        <div className="text-slate-900 font-mono">{q.questionNo}</div>
                        <div className="text-[10px] font-mono text-slate-500">
                          /{q.maxMarks} · {coList}
                        </div>
                      </th>
                    );
                  })}
                <th className="py-2.5 px-3 min-w-[100px]">
                  Raw Total <span className="font-mono text-slate-400">/{assessment.rawMax}</span>
                </th>
                <th className="py-2.5 px-3 min-w-[90px]">
                  Scaled <span className="font-mono text-slate-400">/{assessment.scaledMax}</span>
                </th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Absent</th>
                <th className="py-2.5 px-3 min-w-[120px]">Last Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredStudents.map((stu, rowIdx) => {
                const row = drafts[stu.id] || {
                  studentId: stu.id,
                  status: 'NOT_ENTERED' as const,
                  chosenPair: null,
                  seeModuleChoices: {},
                  rawTotal: null,
                  questionMarks: {},
                  rubricScores: {},
                  dirty: false,
                };
                const batchLabel = normalizeStudentSection(stu.section, stu.serialNo);
                const scaled =
                  row.status === 'ENTERED'
                    ? computeScaledMark(row.rawTotal, assessment.rawMax, assessment.scaledMax)
                    : null;

                return (
                  <tr
                    key={stu.id}
                    className={
                      row.dirty
                        ? 'bg-blue-50/40'
                        : row.status === 'ABSENT'
                        ? 'bg-amber-50/35'
                        : 'hover:bg-slate-50/70'
                    }
                  >
                    <td className="py-2 px-3 font-mono tabular-nums text-slate-500 sticky left-0 z-10 bg-white">
                      {stu.serialNo}
                    </td>
                    <td className="py-2 px-3 sticky left-10 z-10 bg-white">
                      <div className="font-semibold text-slate-900 truncate max-w-[180px]">
                        {stu.name}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400">
                        {stu.usn ?? 'USN: NULL'}
                      </div>
                    </td>
                    <td className="py-2 px-3 font-semibold text-slate-600 whitespace-nowrap">
                      {batchLabel}
                    </td>

                    {isIaChoice && entryMode === 'QUESTION_WISE' && (
                      <td className="py-1.5 px-2">
                        <select
                          disabled={readOnly || row.status === 'ABSENT'}
                          value={row.chosenPair ?? ''}
                          onChange={(e) =>
                            updateStudentChoicePair(
                              stu.id,
                              (e.target.value || null) as QuestionPairChoice | null
                            )
                          }
                          className={`w-28 px-2 py-1.5 rounded-lg border font-mono text-xs font-semibold ${
                            row.chosenPair
                              ? 'bg-blue-50 border-blue-300 text-[#0F2952]'
                              : 'bg-white border-slate-200 text-slate-500'
                          } disabled:bg-slate-100 disabled:text-slate-400`}
                        >
                          <option value="">Any 2 Qs...</option>
                          {QUESTION_PAIR_CHOICES.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              Q {opt.value.replace('&', ' & ')}
                            </option>
                          ))}
                        </select>
                      </td>
                    )}

                    {isSeeChoice && entryMode === 'QUESTION_WISE' && (
                      <td className="py-1.5 px-2">
                        <div className="flex items-center gap-1">
                          {SEE_MODULE_PAIRS.map((mod) => {
                            const selected = row.seeModuleChoices[mod.module];
                            return (
                              <div
                                key={mod.module}
                                className="inline-flex rounded-md border border-slate-200 overflow-hidden bg-slate-50"
                                title={mod.label}
                              >
                                {[mod.odd, mod.even].map((qNum) => {
                                  const active = selected === qNum;
                                  return (
                                    <button
                                      key={qNum}
                                      type="button"
                                      disabled={readOnly || row.status === 'ABSENT'}
                                      onClick={() =>
                                        updateStudentSeeChoice(stu.id, mod.module, qNum)
                                      }
                                      className={`px-1.5 py-1 font-mono text-[10px] font-bold transition-colors ${
                                        active
                                          ? 'bg-[#0F2952] text-white'
                                          : 'bg-white text-slate-600 hover:bg-blue-50'
                                      } disabled:opacity-40 cursor-pointer disabled:cursor-default`}
                                    >
                                      {qNum}
                                    </button>
                                  );
                                })}
                              </div>
                            );
                          })}
                        </div>
                      </td>
                    )}

                    {entryMode === 'QUESTION_WISE' &&
                      visibleQuestions.map((q) => {
                        const qGroup = getQuestionMainGroup(q, isSeeChoice ? 10 : 4);
                        const qSeeMod = isSeeChoice ? getSeeModuleForGroup(qGroup) : null;
                        const unchosenIa = Boolean(
                          isIaChoice &&
                            row.chosenPair &&
                            qGroup &&
                            !pairIncludesGroup(row.chosenPair, qGroup)
                        );
                        const unchosenSee = Boolean(
                          isSeeChoice &&
                            qGroup &&
                            qSeeMod &&
                            row.seeModuleChoices[qSeeMod] !== undefined &&
                            row.seeModuleChoices[qSeeMod] !== qGroup
                        );
                        const zeroMax = Number(q.maxMarks || 0) <= 0;
                        const unchosen = unchosenIa || unchosenSee || zeroMax;
                        const val = row.questionMarks?.[q.id];
                        const exceedsMax =
                          !unchosen && val !== null && val !== undefined && val > q.maxMarks;
                        return (
                          <td key={q.id} className="py-1.5 px-1.5">
                            <input
                              type="number"
                              step="0.5"
                              min={0}
                              max={q.maxMarks}
                              disabled={readOnly || row.status === 'ABSENT' || unchosen}
                              data-grid-row={rowIdx}
                              placeholder={zeroMax ? '0M' : unchosen ? 'N/A' : 'NULL'}
                              value={unchosen || val === null || val === undefined ? '' : val}
                              onChange={(e) =>
                                updateQuestionCell(stu.id, q.id, q.maxMarks, e.target.value)
                              }
                              className={`w-[74px] px-2 py-1.5 rounded-lg border font-mono tabular-nums text-xs focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${
                                exceedsMax
                                  ? 'bg-red-50 border-red-400 text-red-700'
                                  : unchosen
                                  ? 'bg-slate-100/90 border-slate-200/70 text-slate-400 placeholder:text-slate-400'
                                  : 'bg-white border-slate-200 disabled:bg-slate-100 disabled:text-slate-400'
                              }`}
                            />
                          </td>
                        );
                      })}

                    <td className="py-1.5 px-3">
                      {entryMode === 'TOTAL_ONLY' || questions.length === 0 ? (
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          max={assessment.rawMax}
                          disabled={readOnly || row.status === 'ABSENT'}
                          placeholder="NULL"
                          value={row.rawTotal === null ? '' : row.rawTotal}
                          onChange={(e) => updateTotalCell(stu.id, e.target.value)}
                          className="w-20 px-2 py-1.5 rounded-lg border border-slate-200 font-mono tabular-nums text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 disabled:bg-slate-100"
                        />
                      ) : (
                        <span className="font-mono tabular-nums font-semibold text-slate-800">
                          {row.rawTotal !== null ? row.rawTotal : 'NULL'}
                        </span>
                      )}
                    </td>

                    <td className="py-2 px-3 font-mono tabular-nums font-semibold text-[#0F2952]">
                      {scaled !== null ? scaled : '—'}
                    </td>

                    <td className="py-2 px-3">
                      <span
                        className={
                          row.status === 'ENTERED'
                            ? 'text-emerald-700 font-semibold'
                            : row.status === 'ABSENT'
                            ? 'text-amber-700 font-semibold'
                            : 'text-slate-400'
                        }
                      >
                        {row.status === 'NOT_ENTERED' ? 'NULL' : row.status}
                      </span>
                    </td>

                    <td className="py-2 px-3">
                      <button
                        type="button"
                        disabled={readOnly}
                        onClick={() => toggleAbsent(stu.id)}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold ${
                          row.status === 'ABSENT'
                            ? 'bg-amber-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-amber-100 hover:text-amber-800'
                        } ${readOnly ? 'opacity-50 cursor-default' : 'cursor-pointer'}`}
                      >
                        <UserX className="w-3 h-3" />
                        AB
                      </button>
                    </td>

                    <td className="py-2 px-3 text-[11px] text-slate-500">
                      {row.updatedAt ? (
                        <div>
                          <div className="truncate max-w-[120px]">{row.updatedByName}</div>
                          <div className="font-mono text-[10px]">
                            {new Date(row.updatedAt).toLocaleDateString()}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bulk Change Confirmation Modal */}
      {confirmBulkOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900 mb-2">
              Confirm Bulk Marks Save
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed mb-5">
              You are about to save changes for <strong>{counts.dirtyCount}</strong> students in{' '}
              <strong>{assessment.name}</strong>. This will record an audit trail entry and
              automatically recalculate Question, CO, Final CO, PO, and PSO attainment.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmBulkOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={executeSave}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#0F2952] to-[#1D4ED8] text-white text-xs font-semibold cursor-pointer"
              >
                {saving ? 'Saving...' : 'Confirm & Recalculate'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
