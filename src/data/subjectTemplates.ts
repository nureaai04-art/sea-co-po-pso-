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
  SubjectConfig,
  ThresholdConfig,
} from '../types/academic.ts';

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
  if (subjectId === '1BAIL307A') {
    return ['PO1', 'PO2', 'PO4', 'PO5', 'PO9'];
  }
  // 1BCP308 Community/Societal Project (GAPC v4.0 11 POs)
  return ['PO6', 'PO7', 'PO8', 'PO9', 'PO10', 'PO11'];
}

function defaultPsoTagsForSubject(subjectId: string, coIndex: number): string[] {
  if (subjectId === '1BCSL307A' || subjectId === '1BAIL307A' || subjectId === '1BCP308') {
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

export function buildDefaultSubjects(timestamp: string): {
  subjects: SubjectConfig[];
  questionPapersBySubject: Record<string, QuestionPaper[]>;
} {
  const rawDefs: Array<{
    id: string;
    code: string;
    name: string;
    credits: number;
    type: SubjectConfig['type'];
    coCount: number;
    coHint: string;
    warnings: string[];
    assessments: SubjectConfig['assessments'];
  }> = [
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
          id: 'cca',
          name: 'CCA: Problem-Solving Assignment & GATE Questions',
          category: 'CCA',
          rawMax: 25,
          scaledMax: 25,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5'],
          rubricScale: 'DIRECT_MARKS',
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
          id: 'cca',
          name: 'Theory Assignment / CCA',
          category: 'CCA',
          rawMax: 10,
          scaledMax: 10,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5', 'CO6'],
          rubricScale: 'DIRECT_MARKS',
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
          id: 'cca',
          name: 'Theory CCA / Problem Set',
          category: 'CCA',
          rawMax: 10,
          scaledMax: 10,
          isRequired: true,
          mappedCos: ['CO1', 'CO4', 'CO5', 'CO6'],
          rubricScale: 'DIRECT_MARKS',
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
          id: 'cca',
          name: 'OS Case Study / Assignment (CCA)',
          category: 'CCA',
          rawMax: 10,
          scaledMax: 10,
          isRequired: true,
          mappedCos: ['CO1', 'CO5', 'CO6'],
          rubricScale: 'DIRECT_MARKS',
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
          id: 'cca',
          name: 'CCA: Competitive Programming & Advanced DS Activities',
          category: 'CCA',
          rawMax: 25,
          scaledMax: 25,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5'],
          rubricScale: 'DIRECT_MARKS',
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
      id: '1BAIL307A',
      code: '1BAIL307A',
      name: 'Exploratory Data Analysis',
      credits: 1,
      type: 'LAB',
      coCount: 6,
      coHint: 'Exploratory Data Analysis',
      warnings: [
        'Preserves CIE vs Practical mapping differences across dataset understanding, preprocessing, filtering, visualization, and viva.',
      ],
      assessments: [
        {
          id: 'lab',
          name: 'CIE Practical Evaluation (Dataset, Preprocessing, Filtering, Visualization, Viva)',
          category: 'LAB',
          rawMax: 30,
          scaledMax: 30,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5', 'CO6'],
          rubricScale: 'SYLLABUS_1_5',
          rubricCriteria: [
            { id: 'dataset_prep', name: 'Dataset Understanding & Preprocessing', maxScore: 5, mappedCos: ['CO1', 'CO2'] },
            { id: 'analysis_filter', name: 'Analysis, Filtering & Visualization', maxScore: 5, mappedCos: ['CO3', 'CO4'] },
            { id: 'impl_doc_viva', name: 'Implementation, Documentation & Viva', maxScore: 5, mappedCos: ['CO5', 'CO6'] },
          ],
        },
        {
          id: 'ia1',
          name: 'CIE Practical Test',
          category: 'IA1',
          rawMax: 20,
          scaledMax: 20,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5', 'CO6'],
          rubricScale: 'DIRECT_MARKS',
        },
        {
          id: 'see',
          name: 'SEE Practical Examination',
          category: 'SEE',
          rawMax: 50,
          scaledMax: 50,
          isRequired: true,
          mappedCos: ['CO1', 'CO2', 'CO3', 'CO4', 'CO5', 'CO6'],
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

  const subjects: SubjectConfig[] = [];
  const questionPapersBySubject: Record<string, QuestionPaper[]> = {};

  for (const def of rawDefs) {
    const cos = makePlaceholderCOs(def.coCount, def.coHint);
    const teacherUid = `teacher_${def.id}`;
    const teacherEmail = `${def.id.toLowerCase()}@seacet.edu.in`;
    const teacherName = `${def.code} Faculty`;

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
      { cos, psos: DEFAULT_PSOS, poFramework: 'GAPC_V4_11' },
      qps
    );

    const subject: SubjectConfig = {
      id: def.id,
      code: def.code,
      name: def.name,
      semester: '3rd Semester',
      academicYear: '2026-27 (ODD)',
      credits: def.credits,
      type: def.type,
      poFramework: 'GAPC_V4_11',
      studentGroup: 'Section D (Batch 1 & Batch 2)',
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
