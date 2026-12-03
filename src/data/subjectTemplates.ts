import { deriveCoPoPsoFromQuestions } from '../services/attainmentEngine.ts';
import type {
  CourseOutcome,
  PoFramework,
  ProgramOutcomeDef,
  PsoDef,
  QuestionItem,
  QuestionPairChoice,
  QuestionPaper,
  SeeModuleNumber,
  SemesterId,
  SemesterTimetable,
  SubjectConfig,
  ThresholdConfig,
  UserProfile,
} from '../types/academic.ts';

export const SEM7_SUBJECT_IDS = new Set([
  'BAI701',
  'BAD702',
  'BAD703',
  'BAD714B',
  'BCV755A',
  'BAD786',
]);

export function resolveSubjectSemesterId(
  sub: Pick<SubjectConfig, 'id' | 'code' | 'semester' | 'semesterId'>
): SemesterId {
  if (sub.semesterId === 'SEM7' || sub.semesterId === 'SEM3') {
    return sub.semesterId;
  }
  if (
    SEM7_SUBJECT_IDS.has(sub.id) ||
    SEM7_SUBJECT_IDS.has(sub.code) ||
    (sub.semester || '').toLowerCase().includes('7th')
  ) {
    return 'SEM7';
  }
  return 'SEM3';
}

export function resolveUserSemesterId(
  user: Pick<UserProfile, 'uid' | 'username' | 'semesterId' | 'assignedSubjectIds'>
): SemesterId {
  if (user.semesterId === 'SEM7' || user.semesterId === 'SEM3') {
    return user.semesterId;
  }
  if (
    user.uid === 'admin_sem7_class_teacher' ||
    user.username?.toLowerCase() === 'admin_sem7' ||
    (user.assignedSubjectIds ?? []).some((id) => SEM7_SUBJECT_IDS.has(id))
  ) {
    return 'SEM7';
  }
  return 'SEM3';
}

export const SEM7_TIMETABLE: SemesterTimetable = {
  semesterId: 'SEM7',
  semesterLabel: '7th Semester · AI&DS',
  classTeacher: 'Prof. Rajasekaran K',
  hodName: 'Dr. Dhivya Karunya S',
  lectureHall: 'NB001',
  wefDate: '20/07/2026',
  preparedBy: 'Prof. Rajasekaran K',
  periods: [
    { period: 1, time: '8.30–9.30' },
    { period: 2, time: '9.30–10.30' },
    { period: 3, time: '10.55–11.50' },
    { period: 4, time: '11.50–12.45' },
    { period: 5, time: '1.30–2.25' },
    { period: 6, time: '2.25–3.20' },
    { period: 7, time: '3.20–4.15' },
  ],
  rows: [
    {
      day: 'MONDAY',
      cells: [
        { label: 'SML', subjectId: 'BAD702', kind: 'THEORY' },
        { label: 'DSP', subjectId: 'BAD703', kind: 'THEORY' },
        { label: 'BA', subjectId: 'BAD714B', kind: 'THEORY' },
        { label: 'RSE', subjectId: 'BCV755A', kind: 'THEORY' },
        { label: '<--Project Phase II-->', colSpan: 3, subjectId: 'BAD786', kind: 'PROJECT' },
      ],
    },
    {
      day: 'TUESDAY',
      cells: [
        { label: 'RSE', subjectId: 'BCV755A', kind: 'THEORY' },
        { label: 'BA', subjectId: 'BAD714B', kind: 'THEORY' },
        { label: 'DLR', subjectId: 'BAI701', kind: 'THEORY' },
        { label: 'DSP', subjectId: 'BAD703', kind: 'THEORY' },
        { label: '<----DL Lab---->', colSpan: 2, subjectId: 'BAI701', kind: 'LAB' },
        { label: 'TUT', kind: 'OTHER' },
      ],
    },
    {
      day: 'WEDNESDAY',
      cells: [
        { label: 'BA', subjectId: 'BAD714B', kind: 'THEORY' },
        { label: 'DLR', subjectId: 'BAI701', kind: 'THEORY' },
        { label: 'RSE', subjectId: 'BCV755A', kind: 'THEORY' },
        { label: 'DSP', subjectId: 'BAD703', kind: 'THEORY' },
        { label: 'SML', subjectId: 'BAD702', kind: 'THEORY' },
        { label: '<--Project Phase II-->', colSpan: 2, subjectId: 'BAD786', kind: 'PROJECT' },
      ],
    },
    {
      day: 'THURSDAY',
      cells: [
        { label: 'DLR', subjectId: 'BAI701', kind: 'THEORY' },
        { label: 'SML', subjectId: 'BAD702', kind: 'THEORY' },
        { label: '<----SML Lab---->', colSpan: 2, subjectId: 'BAD702', kind: 'LAB' },
        { label: '<--Project Phase II-->', colSpan: 3, subjectId: 'BAD786', kind: 'PROJECT' },
      ],
    },
    {
      day: 'FRIDAY',
      cells: [
        { label: 'DSP', subjectId: 'BAD703', kind: 'THEORY' },
        { label: 'DLR', subjectId: 'BAI701', kind: 'THEORY' },
        { label: 'SML', subjectId: 'BAD702', kind: 'THEORY' },
        { label: 'BA', subjectId: 'BAD714B', kind: 'THEORY' },
        { label: 'LIB', kind: 'OTHER' },
        { label: 'Mentor', kind: 'OTHER' },
        { label: 'TUT', kind: 'OTHER' },
      ],
    },
    {
      day: 'SATURDAY',
      cells: [
        { label: '<--Project Phase II-->', colSpan: 2, subjectId: 'BAD786', kind: 'PROJECT' },
        { label: '<--Project Phase II-->', colSpan: 2, subjectId: 'BAD786', kind: 'PROJECT' },
        { label: '', colSpan: 3, kind: 'EMPTY' },
      ],
    },
  ],
  courseAllocations: [
    {
      code: 'BAI701',
      subjectId: 'BAI701',
      shortCode: 'DLR',
      name: 'Deep Learning & Reinforcement Learning',
      facultyName: 'Dr. Dhivya Karunya S',
      kind: 'THEORY',
    },
    {
      code: 'BAD702',
      subjectId: 'BAD702',
      shortCode: 'SML',
      name: 'Statistical Machine Learning',
      facultyName: 'Dr. Satyapal Singh',
      kind: 'THEORY',
    },
    {
      code: 'BAD703',
      subjectId: 'BAD703',
      shortCode: 'DSP',
      name: 'Data Security & Privacy',
      facultyName: 'Prof. Rajasekaran K',
      kind: 'THEORY',
    },
    {
      code: 'BAD714B',
      subjectId: 'BAD714B',
      shortCode: 'BA',
      name: 'Business Analytics',
      facultyName: 'Prof. Lavanya Vijayan',
      kind: 'THEORY',
    },
    {
      code: 'BCV755A',
      subjectId: 'BCV755A',
      shortCode: 'RSE',
      name: 'Road Safety Engineering',
      facultyName: 'Prof. Jeevitha H',
      kind: 'THEORY',
    },
    {
      code: 'BAD786',
      subjectId: 'BAD786',
      shortCode: 'Project Phase II',
      name: 'Major Project Phase-II',
      facultyName: 'Dr. Dhivya Karunya S',
      kind: 'PROJECT',
    },
    {
      code: 'BAI701',
      subjectId: 'BAI701',
      shortCode: 'DL Lab',
      name: 'Deep Learning & Reinforcement Learning Lab',
      facultyName: 'Prof. Lavanya Vijayan',
      kind: 'LAB',
    },
    {
      code: 'BAD702',
      subjectId: 'BAD702',
      shortCode: 'SML Lab',
      name: 'Statistical Machine Learning Lab',
      facultyName: 'Dr. Satyapal Singh',
      kind: 'LAB',
    },
  ],
};

export const QUESTION_PAIR_CHOICES: Array<{
  value: QuestionPairChoice;
  label: string;
  groups: [1 | 2 | 3 | 4, 1 | 2 | 3 | 4];
}> = [
  { value: '1&2', label: 'Q1 & Q2 (1a–1c, 2a–2c)', groups: [1, 2] },
  { value: '1&3', label: 'Q1 & Q3 (1a–1c, 3a–3c)', groups: [1, 3] },
  { value: '1&4', label: 'Q1 & Q4 (1a–1c, 4a–4c)', groups: [1, 4] },
  { value: '2&3', label: 'Q2 & Q3 (2a–2c, 3a–3c)', groups: [2, 3] },
  { value: '2&4', label: 'Q2 & Q4 (2a–2c, 4a–4c)', groups: [2, 4] },
  { value: '3&4', label: 'Q3 & Q4 (3a–3c, 4a–4c)', groups: [3, 4] },
];

export const SEE_MODULE_PAIRS: Array<{
  module: SeeModuleNumber;
  label: string;
  odd: number;
  even: number;
}> = [
  { module: 1, label: 'Module 1 (Q1 or Q2)', odd: 1, even: 2 },
  { module: 2, label: 'Module 2 (Q3 or Q4)', odd: 3, even: 4 },
  { module: 3, label: 'Module 3 (Q5 or Q6)', odd: 5, even: 6 },
  { module: 4, label: 'Module 4 (Q7 or Q8)', odd: 7, even: 8 },
  { module: 5, label: 'Module 5 (Q9 or Q10)', odd: 9, even: 10 },
];

export const GAPC_V4_POS: ProgramOutcomeDef[] = [
  { code: 'PO1', title: 'Engineering Knowledge' },
  { code: 'PO2', title: 'Problem Analysis' },
  { code: 'PO3', title: 'Design/Development of Solutions' },
  { code: 'PO4', title: 'Conduct Investigations of Complex Problems' },
  { code: 'PO5', title: 'Engineering Tool Usage' },
  { code: 'PO6', title: 'The Engineer and the World' },
  { code: 'PO7', title: 'Ethics' },
  { code: 'PO8', title: 'Individual and Collaborative Team Work' },
  { code: 'PO9', title: 'Communication' },
  { code: 'PO10', title: 'Project Management and Finance' },
  { code: 'PO11', title: 'Life-Long Learning' },
];

export const LEGACY_12_POS: ProgramOutcomeDef[] = [
  { code: 'PO1', title: 'Engineering Knowledge' },
  { code: 'PO2', title: 'Problem Analysis' },
  { code: 'PO3', title: 'Design / Development of Solutions' },
  { code: 'PO4', title: 'Conduct Investigations of Complex Problems' },
  { code: 'PO5', title: 'Modern Tool Usage' },
  { code: 'PO6', title: 'The Engineer and Society' },
  { code: 'PO7', title: 'Environment and Sustainability' },
  { code: 'PO8', title: 'Ethics' },
  { code: 'PO9', title: 'Individual and Team Work' },
  { code: 'PO10', title: 'Communication' },
  { code: 'PO11', title: 'Project Management and Finance' },
  { code: 'PO12', title: 'Life-long Learning' },
];

export const STANDARD_POS: ProgramOutcomeDef[] = GAPC_V4_POS;

export function getProgramOutcomes(framework?: PoFramework): ProgramOutcomeDef[] {
  return framework === 'GAPC_V3_12' ? LEGACY_12_POS : GAPC_V4_POS;
}

export const DEFAULT_PSOS: PsoDef[] = [
  {
    code: 'PSO1',
    description: 'Apply algorithmic, mathematical, and CS fundamentals to build reliable software.',
  },
  {
    code: 'PSO2',
    description: 'Use modern tools, system architectures, and engineering practices effectively.',
  },
];

export const DEFAULT_THRESHOLDS: ThresholdConfig = {
  questionQualifyingPct: 50,
  seeQualifyingPct: 35,
  level3MinPct: 60,
  level2MinPct: 50,
  level1MinPct: 40,
  absentCountsInDenominator: false,
  allowFinalizeWithMissing: false,
};

function makePlaceholderCOs(count: number, subjectHint: string): CourseOutcome[] {
  return Array.from({ length: count }, (_, idx) => ({
    code: `CO${idx + 1}`,
    description: `CO${idx + 1} (${subjectHint}) — Verify syllabus CO statement as needed.`,
    bloomLevel: 'L2/L3',
    isVerifiedFromSource: false,
  }));
}

function defaultPoTagsForSubject(subjectId: string, coIndex: number): string[] {
  if (subjectId === '1BMATCS301') {
    return coIndex % 2 === 0 ? ['PO1', 'PO2'] : ['PO1', 'PO2', 'PO4'];
  }
  if (subjectId === '1BCS302' || subjectId === '1BCS305') {
    return coIndex <= 2 ? ['PO1', 'PO2', 'PO3'] : ['PO2', 'PO3', 'PO5'];
  }
  if (subjectId === '1BCS303' || subjectId === '1BCS304') {
    return coIndex <= 2 ? ['PO1', 'PO2', 'PO3'] : ['PO3', 'PO4', 'PO5'];
  }
  if (subjectId === '1BCSL306') {
    return ['PO1', 'PO2', 'PO3', 'PO5', 'PO8', 'PO9'];
  }
  if (subjectId === '1BCSL307A') {
    return ['PO5', 'PO8', 'PO9', 'PO10', 'PO11'];
  }
  if (subjectId === 'BAI701') {
    return coIndex <= 3 ? ['PO1', 'PO2', 'PO3', 'PO5'] : ['PO3', 'PO4', 'PO5', 'PO11'];
  }
  if (subjectId === 'BAD702') {
    return coIndex <= 3 ? ['PO1', 'PO2', 'PO4', 'PO5'] : ['PO2', 'PO3', 'PO4', 'PO5'];
  }
  if (subjectId === 'BAD703') {
    return coIndex <= 2 ? ['PO1', 'PO2', 'PO7'] : ['PO3', 'PO5', 'PO6', 'PO7'];
  }
  if (subjectId === 'BAD714B') {
    return coIndex <= 3 ? ['PO1', 'PO2', 'PO5', 'PO10'] : ['PO4', 'PO5', 'PO10', 'PO11'];
  }
  if (subjectId === 'BCV755A') {
    return ['PO1', 'PO2', 'PO6', 'PO7', 'PO11'];
  }
  if (subjectId === 'BAD786') {
    return ['PO1', 'PO2', 'PO3', 'PO4', 'PO5', 'PO6', 'PO7', 'PO8', 'PO9', 'PO10', 'PO11'];
  }
  // 1BCP308 Community/Societal Project (GAPC v4.0 11 POs)
  return ['PO6', 'PO7', 'PO8', 'PO9', 'PO10', 'PO11'];
}

function defaultPsoTagsForSubject(subjectId: string, coIndex: number): string[] {
  if (subjectId === '1BCSL307A' || subjectId === '1BCP308') {
    return ['PSO2'];
  }
  if (subjectId === 'BAD786') {
    return ['PSO1', 'PSO2'];
  }
  if (subjectId === 'BCV755A') {
    return ['PSO2'];
  }
  return coIndex % 2 === 0 ? ['PSO1', 'PSO2'] : ['PSO1'];
}

export function buildStandard50MarkIaQuestions(
  asmId: string,
  asmCategory: 'IA1' | 'IA2',
  subjectId: string,
  cos: CourseOutcome[]
): QuestionItem[] {
  const safeCos = cos.length > 0 ? cos : [{ code: 'CO1', description: 'CO1', isVerifiedFromSource: false }];
  const splitMarks = [10, 10, 5] as const;
  const subLetters = ['a', 'b', 'c'] as const;
  const items: QuestionItem[] = [];

  for (let group = 1 as 1 | 2 | 3 | 4; group <= 4; group = (group + 1) as 1 | 2 | 3 | 4) {
    for (let sIdx = 0; sIdx < 3; sIdx++) {
      const sub = subLetters[sIdx];
      const maxMarks = splitMarks[sIdx];
      const overallIdx = (group - 1) * 3 + sIdx;
      const offset = asmCategory === 'IA1' ? 0 : Math.floor(safeCos.length / 2);
      const coIdx = (overallIdx + offset) % safeCos.length;
      const coCode = safeCos[coIdx].code;

      items.push({
        id: `${asmId}_${group}${sub}`,
        questionNo: `${group}${sub}`,
        mainQuestionGroup: group,
        label: `${asmCategory} Question ${group}(${sub})`,
        maxMarks,
        questionType: 'THEORY',
        coAllocations: [{ coCode, allocatedMax: maxMarks }],
        poMappings: defaultPoTagsForSubject(subjectId, coIdx + 1),
        psoMappings: defaultPsoTagsForSubject(subjectId, coIdx + 1),
      });
    }
  }

  return items;
}

export function buildStandard100MarkSeeQuestions(
  asmId: string,
  subjectId: string,
  cos: CourseOutcome[]
): QuestionItem[] {
  const safeCos = cos.length > 0 ? cos : [{ code: 'CO1', description: 'CO1', isVerifiedFromSource: false }];
  const splitMarks = [8, 7, 5] as const; // 8 + 7 + 5 = 20 marks per main question
  const subLetters = ['a', 'b', 'c'] as const;
  const items: QuestionItem[] = [];

  for (let group = 1; group <= 10; group++) {
    const modIndex = Math.floor((group - 1) / 2); // 0..4 across 5 modules
    for (let sIdx = 0; sIdx < 3; sIdx++) {
      const sub = subLetters[sIdx];
      const maxMarks = splitMarks[sIdx];
      const coIdx = (modIndex + (sIdx === 2 && safeCos.length > 5 ? 5 : 0)) % safeCos.length;
      const coCode = safeCos[coIdx].code;

      items.push({
        id: `${asmId}_${group}${sub}`,
        questionNo: `${group}${sub}`,
        mainQuestionGroup: group,
        label: `SEE Module ${modIndex + 1} · Q${group}(${sub})`,
        maxMarks,
        questionType: 'THEORY',
        coAllocations: [{ coCode, allocatedMax: maxMarks }],
        poMappings: defaultPoTagsForSubject(subjectId, coIdx + 1),
        psoMappings: defaultPsoTagsForSubject(subjectId, coIdx + 1),
      });
    }
  }

  return items;
}

interface RawSubjectDef {
  id: string;
  code: string;
  name: string;
  semester: string;
  semesterId: SemesterId;
  studentGroup: string;
  teacherName?: string;
  teacherEmail?: string;
  credits: number;
  type: SubjectConfig['type'];
  coCount: number;
  coHint: string;
  warnings: string[];
  assessments: SubjectConfig['assessments'];
}

function buildSubjectsFromDefs(
  rawDefs: RawSubjectDef[],
  timestamp: string
): {
  subjects: SubjectConfig[];
  questionPapersBySubject: Record<string, QuestionPaper[]>;
} {
  const subjects: SubjectConfig[] = [];
  const questionPapersBySubject: Record<string, QuestionPaper[]> = {};

  for (const def of rawDefs) {
    const cos = makePlaceholderCOs(def.coCount, def.coHint);
    const teacherUid = `teacher_${def.id}`;
    const teacherEmail = def.teacherEmail || `${def.id.toLowerCase()}@seacet.edu.in`;
    const teacherName = def.teacherName || `${def.code} Faculty`;

    const qps: QuestionPaper[] = def.assessments.map((asm) => {
      if (asm.choiceScheme === 'ANY_2_OF_4' && (asm.category === 'IA1' || asm.category === 'IA2')) {
        return {
          assessmentId: asm.id,
          assessmentName: asm.name,
          questions: buildStandard50MarkIaQuestions(asm.id, asm.category, def.id, cos),
          updatedByUid: teacherUid,
          updatedByName: teacherName,
          updatedAt: timestamp,
        };
      }

      if (asm.choiceScheme === 'VTU_5_MODULES_OR' && asm.category === 'SEE') {
        return {
          assessmentId: asm.id,
          assessmentName: asm.name,
          questions: buildStandard100MarkSeeQuestions(asm.id, def.id, cos),
          updatedByUid: teacherUid,
          updatedByName: teacherName,
          updatedAt: timestamp,
        };
      }

      if (asm.rubricCriteria && asm.rubricCriteria.length > 0) {
        return {
          assessmentId: asm.id,
          assessmentName: asm.name,
          questions: asm.rubricCriteria.map((rc, rcIdx) => ({
            id: rc.id,
            questionNo: rc.name,
            label: `${rc.name} (Rubric 1–${rc.maxScore})`,
            maxMarks: rc.maxScore,
            questionType: 'RUBRIC' as const,
            coAllocations: rc.mappedCos.map((coCode) => ({
              coCode,
              allocatedMax: Number((rc.maxScore / rc.mappedCos.length).toFixed(2)),
            })),
            poMappings: defaultPoTagsForSubject(def.id, rcIdx + 1),
            psoMappings: defaultPsoTagsForSubject(def.id, rcIdx + 1),
          })),
          updatedByUid: teacherUid,
          updatedByName: teacherName,
          updatedAt: timestamp,
        };
      }

      const perCoMax = Number((asm.rawMax / Math.max(1, asm.mappedCos.length)).toFixed(2));
      return {
        assessmentId: asm.id,
        assessmentName: asm.name,
        questions: asm.mappedCos.map((coCode, idx) => ({
          id: `${asm.id}_q${idx + 1}`,
          questionNo: `Q${idx + 1}`,
          label: `${asm.category} Question ${idx + 1}`,
          maxMarks: perCoMax,
          questionType: asm.category === 'LAB' ? ('LAB_TASK' as const) : ('THEORY' as const),
          coAllocations: [{ coCode, allocatedMax: perCoMax }],
          poMappings: defaultPoTagsForSubject(def.id, idx + 1),
          psoMappings: defaultPsoTagsForSubject(def.id, idx + 1),
        })),
        updatedByUid: teacherUid,
        updatedByName: teacherName,
        updatedAt: timestamp,
      };
    });

    const derived = deriveCoPoPsoFromQuestions(
      { cos, psos: DEFAULT_PSOS, poFramework: 'GAPC_V4_11', assessments: def.assessments },
      qps
    );

    const subject: SubjectConfig = {
      id: def.id,
      code: def.code,
      name: def.name,
      semester: def.semester,
      semesterId: def.semesterId,
      academicYear: '2026-27 (ODD)',
      credits: def.credits,
      type: def.type,
      poFramework: 'GAPC_V4_11',
      studentGroup: def.studentGroup,
      assignedTeacherUid: teacherUid,
      assignedTeacherEmail: teacherEmail,
      assignedTeacherName: teacherName,
      autoMapFromQuestions: true,
      cos,
      assessments: def.assessments,
      psos: DEFAULT_PSOS,
      coPoMatrix: derived.coPoMatrix,
      coPsoMatrix: derived.coPsoMatrix,
      indirectSurveyScores: {},
      weights: {
        mode: 'INTERNAL_EXTERNAL',
        internalWeight: 50,
        externalWeight: 50,
        directWeight: 80,
        indirectWeight: 20,
        indirectEnabled: false,
      },
      thresholds: { ...DEFAULT_THRESHOLDS },
      configWarnings: def.warnings,
      mappingApproved: true,
      configVersion: 1,
      marksStatus: 'Not Started',
      coStatus: 'Not Started',
      poStatus: 'Not Started',
      psoStatus: 'Not Started',
      lastCalculatedAt: null,
      updatedAt: timestamp,
    };

    subjects.push(subject);
    questionPapersBySubject[def.id] = qps;
  }

  return { subjects, questionPapersBySubject };
}

const SEM3_SUBJECT_DEFS: Omit<RawSubjectDef, 'semester' | 'semesterId' | 'studentGroup'>[] = [
    {
      id: '1BMATCS301',
      code: '1BMATCS301',
      name: 'Probability, Distributions and Statistics',
      credits: 4,
      type: 'THEORY',
      coCount: 5,
      coHint: 'Probability, Distributions & Statistics',
      warnings: [
        'IA3 excluded per institutional rule.',
        'CO–PO/PSO matrix is auto-derived from selected questions and CO mark allocations.',
      ],
      assessments: [
        {
          id: 'ia1',
          name: 'Internal Assessment 1 (IA1 · Any 2 of Q1–Q4)',
          category: 'IA1',
          rawMax: 50,
          scaledMax: 12.5,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5'],
          rubricScale: 'DIRECT_MARKS',
          choiceScheme: 'ANY_2_OF_4',
        },
        {
          id: 'ia2',
          name: 'Internal Assessment 2 (IA2 · Any 2 of Q1–Q4)',
          category: 'IA2',
          rawMax: 50,
          scaledMax: 12.5,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5'],
          rubricScale: 'DIRECT_MARKS',
          choiceScheme: 'ANY_2_OF_4',
        },
        {
          id: 'see',
          name: 'Semester End Examination (SEE · 1a–10c OR)',
          category: 'SEE',
          rawMax: 100,
          scaledMax: 50,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5'],
          rubricScale: 'DIRECT_MARKS',
          choiceScheme: 'VTU_5_MODULES_OR',
        },
      ],
    },
    {
      id: '1BCS302',
      code: '1BCS302',
      name: 'Object Oriented Programming with Java',
      credits: 4,
      type: 'INTEGRATED',
      coCount: 6,
      coHint: 'OOP with Java',
      warnings: [
        'IA3 excluded per institutional rule.',
        'Preserves theory/practical CIE separation and syllabus 1–5 rubric scale.',
      ],
      assessments: [
        {
          id: 'ia1',
          name: 'Internal Assessment 1 (IA1 · Any 2 of Q1–Q4)',
          category: 'IA1',
          rawMax: 50,
          scaledMax: 12.5,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5', 'CO6'],
          rubricScale: 'DIRECT_MARKS',
          choiceScheme: 'ANY_2_OF_4',
        },
        {
          id: 'ia2',
          name: 'Internal Assessment 2 (IA2 · Any 2 of Q1–Q4)',
          category: 'IA2',
          rawMax: 50,
          scaledMax: 12.5,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5', 'CO6'],
          rubricScale: 'DIRECT_MARKS',
          choiceScheme: 'ANY_2_OF_4',
        },
        {
          id: 'lab',
          name: 'Java Practical CIE & Rubric Evaluation',
          category: 'LAB',
          rawMax: 25,
          scaledMax: 15,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5', 'CO6'],
          rubricScale: 'SYLLABUS_1_5',
          rubricCriteria: [
            { id: 'prog_design', name: 'Class Design & OOP Implementation', maxScore: 5, mappedCos: ['CO2', 'CO3'] },
            { id: 'execution', name: 'Execution & Exception Handling', maxScore: 5, mappedCos: ['CO4', 'CO5'] },
            { id: 'viva_doc', name: 'Record & Viva Voce', maxScore: 5, mappedCos: ['CO6'] },
          ],
        },
        {
          id: 'see',
          name: 'Semester End Examination (SEE · 1a–10c OR)',
          category: 'SEE',
          rawMax: 100,
          scaledMax: 50,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5', 'CO6'],
          rubricScale: 'DIRECT_MARKS',
          choiceScheme: 'VTU_5_MODULES_OR',
        },
      ],
    },
    {
      id: '1BCS303',
      code: '1BCS303',
      name: 'Digital Design and Computer Organization',
      credits: 4,
      type: 'INTEGRATED',
      coCount: 6,
      coHint: 'Digital Design & Computer Organization',
      warnings: [
        'IA3 excluded per institutional rule.',
        'Verilog HDL activity rubric criteria auto-sync to CO–PO matrix.',
      ],
      assessments: [
        {
          id: 'ia1',
          name: 'Internal Assessment 1 (IA1 · Any 2 of Q1–Q4)',
          category: 'IA1',
          rawMax: 50,
          scaledMax: 12.5,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5', 'CO6'],
          rubricScale: 'DIRECT_MARKS',
          choiceScheme: 'ANY_2_OF_4',
        },
        {
          id: 'ia2',
          name: 'Internal Assessment 2 (IA2 · Any 2 of Q1–Q4)',
          category: 'IA2',
          rawMax: 50,
          scaledMax: 12.5,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5', 'CO6'],
          rubricScale: 'DIRECT_MARKS',
          choiceScheme: 'ANY_2_OF_4',
        },
        {
          id: 'lab',
          name: 'Verilog HDL Activity & Practical Rubric',
          category: 'LAB',
          rawMax: 25,
          scaledMax: 15,
          isRequired: true,
          mappedCos: ['CO2', 'CO3', 'CO4'],
          rubricScale: 'SYLLABUS_1_5',
          rubricCriteria: [
            { id: 'verilog_code', name: 'Verilog HDL Modeling & Synthesis', maxScore: 5, mappedCos: ['CO2', 'CO3'] },
            { id: 'simulation', name: 'Testbench & Waveform Verification', maxScore: 5, mappedCos: ['CO3', 'CO4'] },
            { id: 'report', name: 'Observation & Record', maxScore: 5, mappedCos: ['CO2'] },
          ],
        },
        {
          id: 'see',
          name: 'Semester End Examination (SEE · 1a–10c OR)',
          category: 'SEE',
          rawMax: 100,
          scaledMax: 50,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5', 'CO6'],
          rubricScale: 'DIRECT_MARKS',
          choiceScheme: 'VTU_5_MODULES_OR',
        },
      ],
    },
    {
      id: '1BCS304',
      code: '1BCS304',
      name: 'Operating Systems',
      credits: 4,
      type: 'INTEGRATED',
      coCount: 6,
      coHint: 'Operating Systems',
      warnings: [
        'IA3 excluded per institutional rule.',
        'C programming activities and rubric mappings auto-sync to CO–PO matrix.',
      ],
      assessments: [
        {
          id: 'ia1',
          name: 'Internal Assessment 1 (IA1 · Any 2 of Q1–Q4)',
          category: 'IA1',
          rawMax: 50,
          scaledMax: 12.5,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5', 'CO6'],
          rubricScale: 'DIRECT_MARKS',
          choiceScheme: 'ANY_2_OF_4',
        },
        {
          id: 'ia2',
          name: 'Internal Assessment 2 (IA2 · Any 2 of Q1–Q4)',
          category: 'IA2',
          rawMax: 50,
          scaledMax: 12.5,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5', 'CO6'],
          rubricScale: 'DIRECT_MARKS',
          choiceScheme: 'ANY_2_OF_4',
        },
        {
          id: 'lab',
          name: 'C Programming OS Activities & Lab Rubric',
          category: 'LAB',
          rawMax: 25,
          scaledMax: 15,
          isRequired: true,
          mappedCos: ['CO2', 'CO3', 'CO4', 'CO5'],
          rubricScale: 'SYLLABUS_1_5',
          rubricCriteria: [
            { id: 'c_impl', name: 'C System Programming Implementation', maxScore: 5, mappedCos: ['CO2', 'CO3'] },
            { id: 'scheduling_sync', name: 'Algorithm / Synchronization Analysis', maxScore: 5, mappedCos: ['CO4', 'CO5'] },
            { id: 'viva', name: 'Viva & Documentation', maxScore: 5, mappedCos: ['CO6'] },
          ],
        },
        {
          id: 'see',
          name: 'Semester End Examination (SEE · 1a–10c OR)',
          category: 'SEE',
          rawMax: 100,
          scaledMax: 50,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5', 'CO6'],
          rubricScale: 'DIRECT_MARKS',
          choiceScheme: 'VTU_5_MODULES_OR',
        },
      ],
    },
    {
      id: '1BCS305',
      code: '1BCS305',
      name: 'Data Structures and Applications',
      credits: 3,
      type: 'THEORY',
      coCount: 5,
      coHint: 'Data Structures & Applications',
      warnings: [
        'IA3 excluded per institutional rule.',
        'Competitive programming & advanced DS activities preserve raw and scaled marks.',
      ],
      assessments: [
        {
          id: 'ia1',
          name: 'Internal Assessment 1 (IA1 · Any 2 of Q1–Q4)',
          category: 'IA1',
          rawMax: 50,
          scaledMax: 12.5,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5'],
          rubricScale: 'DIRECT_MARKS',
          choiceScheme: 'ANY_2_OF_4',
        },
        {
          id: 'ia2',
          name: 'Internal Assessment 2 (IA2 · Any 2 of Q1–Q4)',
          category: 'IA2',
          rawMax: 50,
          scaledMax: 12.5,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5'],
          rubricScale: 'DIRECT_MARKS',
          choiceScheme: 'ANY_2_OF_4',
        },
        {
          id: 'see',
          name: 'Semester End Examination (SEE · 1a–10c OR)',
          category: 'SEE',
          rawMax: 100,
          scaledMax: 50,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5'],
          rubricScale: 'DIRECT_MARKS',
          choiceScheme: 'VTU_5_MODULES_OR',
        },
      ],
    },
    {
      id: '1BCSL306',
      code: '1BCSL306',
      name: 'Data Structures Laboratory',
      credits: 1,
      type: 'LAB',
      coCount: 4,
      coHint: 'Data Structures Laboratory',
      warnings: [
        'ACTION REQUIRED: Flagged duplicate PO5 source entry in syllabus PDF — verify CO–PO5 matrix.',
      ],
      assessments: [
        {
          id: 'lab',
          name: 'Continuous Lab Evaluation (Reports, Implementation, Debugging, Demo, Doc)',
          category: 'LAB',
          rawMax: 30,
          scaledMax: 30,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4'],
          rubricScale: 'SYLLABUS_1_5',
          rubricCriteria: [
            { id: 'implementation', name: 'Implementation & Logic', maxScore: 5, mappedCos: ['CO1', 'CO2'] },
            { id: 'debugging', name: 'Debugging & Test Cases', maxScore: 5, mappedCos: ['CO2', 'CO3'] },
            { id: 'results_demo', name: 'Results & Demonstration', maxScore: 5, mappedCos: ['CO3', 'CO4'] },
            { id: 'report_doc', name: 'Lab Reports & Documentation', maxScore: 5, mappedCos: ['CO4'] },
          ],
        },
        {
          id: 'ia1',
          name: 'Internal Lab Test',
          category: 'IA1',
          rawMax: 20,
          scaledMax: 20,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4'],
          rubricScale: 'DIRECT_MARKS',
        },
        {
          id: 'see',
          name: 'SEE Practical Examination',
          category: 'SEE',
          rawMax: 50,
          scaledMax: 50,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4'],
          rubricScale: 'DIRECT_MARKS',
        },
      ],
    },
    {
      id: '1BCSL307A',
      code: '1BCSL307A',
      name: 'Project Management (with Git)',
      credits: 1,
      type: 'LAB',
      coCount: 5,
      coHint: 'Project Management with Git',
      warnings: [
        'Rubric covers Git fundamentals, branching, collaboration, tags/releases, history, and documentation.',
      ],
      assessments: [
        {
          id: 'lab',
          name: 'CIE Practical Assessment (Git Fundamentals, Branching, Collaboration, Releases, Doc)',
          category: 'LAB',
          rawMax: 50,
          scaledMax: 50,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5'],
          rubricScale: 'SYLLABUS_1_5',
          rubricCriteria: [
            { id: 'git_basics', name: 'Git Fundamentals & Commit History', maxScore: 5, mappedCos: ['CO1', 'CO4'] },
            { id: 'branching', name: 'Branching, Merging & Collaboration', maxScore: 5, mappedCos: ['CO2', 'CO3'] },
            { id: 'releases_doc', name: 'Tags/Releases & Documentation', maxScore: 5, mappedCos: ['CO5'] },
          ],
        },
        {
          id: 'see',
          name: 'SEE Practical Examination',
          category: 'SEE',
          rawMax: 50,
          scaledMax: 50,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5'],
          rubricScale: 'DIRECT_MARKS',
        },
      ],
    },
    {
      id: '1BCP308',
      code: '1BCP308',
      name: 'Community/Societal Project',
      credits: 2,
      type: 'PROJECT',
      coCount: 6,
      coHint: 'Community/Societal Project',
      warnings: [
        'Project-specific PO & SDG associations: customize question PO tags per project batch if needed.',
      ],
      assessments: [
        {
          id: 'cca',
          name: 'CIE Project Reviews & Societal Impact Criteria',
          category: 'PROJECT',
          rawMax: 50,
          scaledMax: 50,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5', 'CO6'],
          rubricScale: 'SYLLABUS_1_5',
          rubricCriteria: [
            { id: 'problem_sdg', name: 'Community Need & SDG Alignment', maxScore: 5, mappedCos: ['CO1', 'CO2'] },
            { id: 'execution', name: 'Field Execution & Solution', maxScore: 5, mappedCos: ['CO3', 'CO4'] },
            { id: 'report_pres', name: 'Report & Presentation', maxScore: 5, mappedCos: ['CO5', 'CO6'] },
          ],
        },
        {
          id: 'see',
          name: 'SEE Project Evaluation & Viva',
          category: 'SEE',
          rawMax: 50,
          scaledMax: 50,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5', 'CO6'],
          rubricScale: 'DIRECT_MARKS',
        },
      ],
    },
  ];

const SEM7_SUBJECT_DEFS: Omit<RawSubjectDef, 'semester' | 'semesterId' | 'studentGroup'>[] = [
  {
    id: 'BAI701',
    code: 'BAI701',
    name: 'Deep Learning & Reinforcement Learning',
    teacherName: 'Dr. Dhivya Karunya S (Lab: Prof. Lavanya Vijayan)',
    teacherEmail: 'bai701@seacet.edu.in',
    credits: 4,
    type: 'INTEGRATED',
    coCount: 5,
    coHint: 'Deep Learning & Reinforcement Learning',
    warnings: [
      'IA3 & CCA excluded per institutional rule.',
      'Theory handled by Dr. Dhivya Karunya S; DL Lab handled by Prof. Lavanya Vijayan.',
    ],
    assessments: [
      {
        id: 'ia1',
        name: 'Internal Assessment 1 (IA1 · Any 2 of Q1–Q4)',
        category: 'IA1',
        rawMax: 50,
        scaledMax: 12.5,
        isRequired: true,
        mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5'],
        rubricScale: 'DIRECT_MARKS',
        choiceScheme: 'ANY_2_OF_4',
      },
      {
        id: 'ia2',
        name: 'Internal Assessment 2 (IA2 · Any 2 of Q1–Q4)',
        category: 'IA2',
        rawMax: 50,
        scaledMax: 12.5,
        isRequired: true,
        mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5'],
        rubricScale: 'DIRECT_MARKS',
        choiceScheme: 'ANY_2_OF_4',
      },
      {
        id: 'lab',
        name: 'DL & RL Practical CIE & Rubric Evaluation',
        category: 'LAB',
        rawMax: 25,
        scaledMax: 25,
        isRequired: true,
        mappedCos: ['CO2', 'CO3', 'CO4', 'CO5'],
        rubricScale: 'SYLLABUS_1_5',
        rubricCriteria: [
          { id: 'dl_model', name: 'Neural Network / RL Model Implementation', maxScore: 5, mappedCos: ['CO2', 'CO3'] },
          { id: 'dl_eval', name: 'Training, Tuning & Experimental Analysis', maxScore: 5, mappedCos: ['CO4', 'CO5'] },
          { id: 'dl_viva', name: 'Lab Record & Viva Voce', maxScore: 5, mappedCos: ['CO5'] },
        ],
      },
      {
        id: 'see',
        name: 'Semester End Examination (SEE · 1a–10c OR)',
        category: 'SEE',
        rawMax: 100,
        scaledMax: 50,
        isRequired: true,
        mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5'],
        rubricScale: 'DIRECT_MARKS',
        choiceScheme: 'VTU_5_MODULES_OR',
      },
    ],
  },
  {
    id: 'BAD702',
    code: 'BAD702',
    name: 'Statistical Machine Learning',
    teacherName: 'Dr. Satyapal Singh',
    teacherEmail: 'bad702@seacet.edu.in',
    credits: 4,
    type: 'INTEGRATED',
    coCount: 5,
    coHint: 'Statistical Machine Learning',
    warnings: [
      'IA3 & CCA excluded per institutional rule.',
      'Integrated Theory & SML Lab handled by Dr. Satyapal Singh.',
    ],
    assessments: [
      {
        id: 'ia1',
        name: 'Internal Assessment 1 (IA1 · Any 2 of Q1–Q4)',
        category: 'IA1',
        rawMax: 50,
        scaledMax: 12.5,
        isRequired: true,
        mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5'],
        rubricScale: 'DIRECT_MARKS',
        choiceScheme: 'ANY_2_OF_4',
      },
      {
        id: 'ia2',
        name: 'Internal Assessment 2 (IA2 · Any 2 of Q1–Q4)',
        category: 'IA2',
        rawMax: 50,
        scaledMax: 12.5,
        isRequired: true,
        mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5'],
        rubricScale: 'DIRECT_MARKS',
        choiceScheme: 'ANY_2_OF_4',
      },
      {
        id: 'lab',
        name: 'Statistical Machine Learning Lab CIE & Rubric',
        category: 'LAB',
        rawMax: 25,
        scaledMax: 25,
        isRequired: true,
        mappedCos: ['CO2', 'CO3', 'CO4', 'CO5'],
        rubricScale: 'SYLLABUS_1_5',
        rubricCriteria: [
          { id: 'sml_algo', name: 'Statistical Modeling & Algorithm Design', maxScore: 5, mappedCos: ['CO2', 'CO3'] },
          { id: 'sml_eval', name: 'Cross-Validation & Model Evaluation', maxScore: 5, mappedCos: ['CO4', 'CO5'] },
          { id: 'sml_viva', name: 'Lab Record & Viva Voce', maxScore: 5, mappedCos: ['CO5'] },
        ],
      },
      {
        id: 'see',
        name: 'Semester End Examination (SEE · 1a–10c OR)',
        category: 'SEE',
        rawMax: 100,
        scaledMax: 50,
        isRequired: true,
        mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5'],
        rubricScale: 'DIRECT_MARKS',
        choiceScheme: 'VTU_5_MODULES_OR',
      },
    ],
  },
  {
    id: 'BAD703',
    code: 'BAD703',
    name: 'Data Security & Privacy',
    teacherName: 'Prof. Rajasekaran K',
    teacherEmail: 'bad703@seacet.edu.in',
    credits: 4,
    type: 'THEORY',
    coCount: 5,
    coHint: 'Data Security & Privacy',
    warnings: [
      'IA3 & CCA excluded per institutional rule.',
      'CO–PO/PSO matrix is auto-derived from selected questions and CO mark allocations.',
    ],
    assessments: [
      {
        id: 'ia1',
        name: 'Internal Assessment 1 (IA1 · Any 2 of Q1–Q4)',
        category: 'IA1',
        rawMax: 50,
        scaledMax: 25,
        isRequired: true,
        mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5'],
        rubricScale: 'DIRECT_MARKS',
        choiceScheme: 'ANY_2_OF_4',
      },
      {
        id: 'ia2',
        name: 'Internal Assessment 2 (IA2 · Any 2 of Q1–Q4)',
        category: 'IA2',
        rawMax: 50,
        scaledMax: 25,
        isRequired: true,
        mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5'],
        rubricScale: 'DIRECT_MARKS',
        choiceScheme: 'ANY_2_OF_4',
      },
      {
        id: 'see',
        name: 'Semester End Examination (SEE · 1a–10c OR)',
        category: 'SEE',
        rawMax: 100,
        scaledMax: 50,
        isRequired: true,
        mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5'],
        rubricScale: 'DIRECT_MARKS',
        choiceScheme: 'VTU_5_MODULES_OR',
      },
    ],
  },
  {
    id: 'BAD714B',
    code: 'BAD714B',
    name: 'Business Analytics',
    teacherName: 'Prof. Lavanya Vijayan',
    teacherEmail: 'bad714b@seacet.edu.in',
    credits: 3,
    type: 'THEORY',
    coCount: 5,
    coHint: 'Business Analytics',
    warnings: [
      'IA3 & CCA excluded per institutional rule.',
      'CO–PO/PSO matrix is auto-derived from selected questions and CO mark allocations.',
    ],
    assessments: [
      {
        id: 'ia1',
        name: 'Internal Assessment 1 (IA1 · Any 2 of Q1–Q4)',
        category: 'IA1',
        rawMax: 50,
        scaledMax: 25,
        isRequired: true,
        mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5'],
        rubricScale: 'DIRECT_MARKS',
        choiceScheme: 'ANY_2_OF_4',
      },
      {
        id: 'ia2',
        name: 'Internal Assessment 2 (IA2 · Any 2 of Q1–Q4)',
        category: 'IA2',
        rawMax: 50,
        scaledMax: 25,
        isRequired: true,
        mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5'],
        rubricScale: 'DIRECT_MARKS',
        choiceScheme: 'ANY_2_OF_4',
      },
      {
        id: 'see',
        name: 'Semester End Examination (SEE · 1a–10c OR)',
        category: 'SEE',
        rawMax: 100,
        scaledMax: 50,
        isRequired: true,
        mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5'],
        rubricScale: 'DIRECT_MARKS',
        choiceScheme: 'VTU_5_MODULES_OR',
      },
    ],
  },
  {
    id: 'BCV755A',
    code: 'BCV755A',
    name: 'Road Safety Engineering',
    teacherName: 'Prof. Jeevitha H',
    teacherEmail: 'bcv755a@seacet.edu.in',
    credits: 3,
    type: 'THEORY',
    coCount: 5,
    coHint: 'Road Safety Engineering',
    warnings: [
      'IA3 & CCA excluded per institutional rule.',
      'Open Elective course handled by Prof. Jeevitha H.',
    ],
    assessments: [
      {
        id: 'ia1',
        name: 'Internal Assessment 1 (IA1 · Any 2 of Q1–Q4)',
        category: 'IA1',
        rawMax: 50,
        scaledMax: 25,
        isRequired: true,
        mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5'],
        rubricScale: 'DIRECT_MARKS',
        choiceScheme: 'ANY_2_OF_4',
      },
      {
        id: 'ia2',
        name: 'Internal Assessment 2 (IA2 · Any 2 of Q1–Q4)',
        category: 'IA2',
        rawMax: 50,
        scaledMax: 25,
        isRequired: true,
        mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5'],
        rubricScale: 'DIRECT_MARKS',
        choiceScheme: 'ANY_2_OF_4',
      },
      {
        id: 'see',
        name: 'Semester End Examination (SEE · 1a–10c OR)',
        category: 'SEE',
        rawMax: 100,
        scaledMax: 50,
        isRequired: true,
        mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5'],
        rubricScale: 'DIRECT_MARKS',
        choiceScheme: 'VTU_5_MODULES_OR',
      },
    ],
  },
  {
    id: 'BAD786',
    code: 'BAD786',
    name: 'Major Project Phase-II',
    teacherName: 'Dr. Dhivya Karunya S',
    teacherEmail: 'bad786@seacet.edu.in',
    credits: 6,
    type: 'PROJECT',
    coCount: 6,
    coHint: 'Major Project Phase-II',
    warnings: [
      'Project Phase-II covers problem formulation, implementation, societal/ethical impact, report & viva.',
    ],
    assessments: [
      {
        id: 'project_cie',
        name: 'CIE Project Phase-II Reviews & Rubric Evaluation',
        category: 'PROJECT',
        rawMax: 50,
        scaledMax: 50,
        isRequired: true,
        mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5', 'CO6'],
        rubricScale: 'SYLLABUS_1_5',
        rubricCriteria: [
          { id: 'proj_design', name: 'Literature, Architecture & Problem Formulation', maxScore: 5, mappedCos: ['CO1', 'CO2'] },
          { id: 'proj_impl', name: 'Implementation, Testing & Results', maxScore: 5, mappedCos: ['CO3', 'CO4'] },
          { id: 'proj_viva', name: 'Documentation, Ethics & Presentation', maxScore: 5, mappedCos: ['CO5', 'CO6'] },
        ],
      },
      {
        id: 'see',
        name: 'SEE Major Project Evaluation & Viva',
        category: 'SEE',
        rawMax: 50,
        scaledMax: 50,
        isRequired: true,
        mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5', 'CO6'],
        rubricScale: 'DIRECT_MARKS',
      },
    ],
  },
];

export function buildSem3Subjects(timestamp: string): {
  subjects: SubjectConfig[];
  questionPapersBySubject: Record<string, QuestionPaper[]>;
} {
  return buildSubjectsFromDefs(
    SEM3_SUBJECT_DEFS.map((d) => ({
      ...d,
      semester: '3rd Semester',
      semesterId: 'SEM3' as const,
      studentGroup: 'Section D (Batch 1 & Batch 2)',
    })),
    timestamp
  );
}

export function buildSem7Subjects(timestamp: string): {
  subjects: SubjectConfig[];
  questionPapersBySubject: Record<string, QuestionPaper[]>;
} {
  return buildSubjectsFromDefs(
    SEM7_SUBJECT_DEFS.map((d) => ({
      ...d,
      semester: '7th Semester',
      semesterId: 'SEM7' as const,
      studentGroup: 'VII Sem · Hall NB001',
    })),
    timestamp
  );
}

export function buildDefaultSubjects(timestamp: string): {
  subjects: SubjectConfig[];
  questionPapersBySubject: Record<string, QuestionPaper[]>;
} {
  const sem3 = buildSem3Subjects(timestamp);
  const sem7 = buildSem7Subjects(timestamp);
  return {
    subjects: [...sem3.subjects, ...sem7.subjects],
    questionPapersBySubject: {
      ...sem3.questionPapersBySubject,
      ...sem7.questionPapersBySubject,
    },
  };
}
