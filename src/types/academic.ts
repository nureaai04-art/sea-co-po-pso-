export type UserRole = 'ADMIN' | 'TEACHER';

export type SemesterId = 'SEM3' | 'SEM7';

export type AccountStatus = 'ACTIVE' | 'INACTIVE';

export interface UserProfile {
  uid: string;
  username: string;
  email: string;
  displayName: string;
  role: UserRole;
  semesterId?: SemesterId;
  department?: string | null;
  assignedSubjectIds: string[];
  status: AccountStatus;
  createdAt: string;
  updatedAt: string;
}

export interface LoginAccountSummary {
  uid: string;
  username: string;
  email: string;
  displayName: string;
  role: UserRole;
  semesterId?: SemesterId;
  assignedSubjectIds: string[];
  status: AccountStatus;
}

export interface TeacherInvite {
  id: string;
  username?: string;
  email: string;
  displayName: string;
  department?: string | null;
  assignedSubjectIds: string[];
  status: 'INVITED' | 'ACTIVE' | 'INACTIVE';
  claimedByUid?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type StudentSection = 'Batch 1' | 'Batch 2';
export type StudentStatus = 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';

export interface Student {
  id: string;
  serialNo: number;
  usn: string | null;
  name: string;
  section: StudentSection;
  semesterId?: SemesterId;
  quota: string | null;
  contact: string | null;
  status: StudentStatus;
  sourceNote?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type SubjectType = 'THEORY' | 'INTEGRATED' | 'LAB' | 'PROJECT';

export type WorkflowStatus =
  | 'Not Started'
  | 'Marks In Progress'
  | 'Marks Completed'
  | 'Mapping Pending'
  | 'Calculation Completed'
  | 'Report Generated';

export interface CourseOutcome {
  code: string;
  description: string;
  bloomLevel?: string;
  isVerifiedFromSource: boolean;
}

export type AssessmentCategory = 'IA1' | 'IA2' | 'CCA' | 'LAB' | 'SEE' | 'PROJECT' | 'INDIRECT';

export interface RubricCriterion {
  id: string;
  name: string;
  maxScore: number; // e.g., 5 for syllabus 1-5 rubric scale
  mappedCos: string[];
}

export type QuestionPairChoice = '1&2' | '1&3' | '1&4' | '2&3' | '2&4' | '3&4';
export type SeeModuleNumber = 1 | 2 | 3 | 4 | 5;
export type SeeModuleChoices = Partial<Record<SeeModuleNumber, number>>;

export interface AssessmentComponent {
  id: string;
  name: string;
  category: AssessmentCategory;
  rawMax: number;
  scaledMax: number;
  date?: string | null;
  weight?: number;
  isRequired: boolean;
  mappedCos: string[];
  rubricScale?: 'SYLLABUS_1_5' | 'DIRECT_MARKS';
  choiceScheme?: 'ANY_2_OF_4' | 'VTU_5_MODULES_OR' | 'ALL_REQUIRED';
  rubricCriteria?: RubricCriterion[];
  notes?: string;
}

export interface CoAllocation {
  coCode: string;
  allocatedMax: number;
}

export interface QuestionItem {
  id: string;
  questionNo: string;
  mainQuestionGroup?: number;
  label: string;
  maxMarks: number;
  questionType: 'THEORY' | 'PROBLEM' | 'GATE' | 'LAB_TASK' | 'VIVA' | 'RUBRIC';
  coAllocations: CoAllocation[];
  poMappings?: string[];
  psoMappings?: string[];
}

export interface QuestionPaper {
  assessmentId: string;
  assessmentName: string;
  questions: QuestionItem[];
  updatedByUid?: string | null;
  updatedByName?: string | null;
  updatedAt: string;
}

export type MarkEntryStatus = 'NOT_ENTERED' | 'ENTERED' | 'ABSENT';

export interface StudentMarkRecord {
  id: string; // `${studentId}__${assessmentId}`
  studentId: string;
  assessmentId: string;
  status: MarkEntryStatus;
  chosenPair?: QuestionPairChoice | null;
  seeModuleChoices?: SeeModuleChoices | null;
  rawTotal: number | null;
  scaledTotal: number | null;
  questionMarks: Record<string, number | null>;
  rubricScores: Record<string, number | null>;
  updatedByUid?: string | null;
  updatedByName?: string | null;
  updatedAt: string;
}

export type MappingLevel = 1 | 2 | 3 | null;
export type PoFramework = 'GAPC_V4_11' | 'GAPC_V3_12';

export interface ProgramOutcomeDef {
  code: string; // PO1..PO11 (GAPC v4.0) or PO1..PO12 (GAPC v3)
  title: string;
}

export interface PsoDef {
  code: string; // PSO1, PSO2...
  description: string;
}

export interface WeightConfig {
  mode: 'INTERNAL_EXTERNAL' | 'DIRECT_INDIRECT';
  internalWeight: number;   // CIE weight % in Direct CO (default 50, or 100 for CIE-only)
  externalWeight: number;   // SEE weight % in Direct CO (default 50, or 0 for CIE-only)
  directWeight: number;     // Direct weight % in Final CO (default 80)
  indirectWeight: number;   // Indirect Survey weight % in Final CO (default 20)
  indirectEnabled?: boolean;
}

export interface ThresholdConfig {
  questionQualifyingPct: number; // default 50%
  seeQualifyingPct?: number;     // VTU 2025 SEE passing threshold, default 35%
  level3MinPct: number;          // default 60%
  level2MinPct: number;          // default 50%
  level1MinPct: number;          // default 40%
  absentCountsInDenominator: boolean; // default false (absent & NULL excluded)
  allowFinalizeWithMissing: boolean;
}

export interface SubjectConfig {
  id: string;
  code: string;
  name: string;
  semester: string;
  semesterId?: SemesterId;
  academicYear: string;
  credits: number;
  type: SubjectType;
  poFramework?: PoFramework;
  studentGroup?: string | null;
  assignedTeacherUid?: string | null;
  assignedTeacherEmail?: string | null;
  assignedTeacherName?: string | null;
  autoMapFromQuestions?: boolean;
  cos: CourseOutcome[];
  assessments: AssessmentComponent[];
  psos: PsoDef[];
  coPoMatrix: Record<string, Record<string, MappingLevel>>;
  coPsoMatrix: Record<string, Record<string, MappingLevel>>;
  indirectSurveyScores?: Record<string, number | null>;
  weights: WeightConfig;
  thresholds: ThresholdConfig;
  configWarnings: string[];
  mappingApproved: boolean;
  configVersion: number;
  marksStatus: WorkflowStatus;
  coStatus: WorkflowStatus;
  poStatus: WorkflowStatus;
  psoStatus: WorkflowStatus;
  lastCalculatedAt?: string | null;
  updatedAt: string;
}

export interface TimetableCell {
  label: string;
  colSpan?: number;
  subjectId?: string;
  kind?: 'THEORY' | 'LAB' | 'PROJECT' | 'OTHER' | 'EMPTY';
}

export interface TimetableRow {
  day: string;
  cells: TimetableCell[]; // covers periods 1..7 (with colSpan summing to 7)
}

export interface SemesterTimetable {
  semesterId: SemesterId;
  semesterLabel: string;
  classTeacher: string;
  hodName: string;
  lectureHall: string;
  wefDate: string;
  preparedBy: string;
  periods: Array<{ period: number; time: string }>;
  rows: TimetableRow[];
  courseAllocations: Array<{
    code: string;
    subjectId: string;
    shortCode: string;
    name: string;
    facultyName: string;
    kind: 'THEORY' | 'LAB' | 'PROJECT';
  }>;
}

// --- Calculation Output Types ---
export interface QuestionAttainmentResult {
  assessmentId: string;
  assessmentName: string;
  assessmentCategory: AssessmentCategory;
  questionId: string;
  questionNo: string;
  maxMarks: number;
  coAllocations: CoAllocation[];
  eligibleCount: number;
  enteredCount: number;
  absentCount: number;
  pendingCount: number;
  meetingThresholdCount: number;
  qualifyingThresholdMarks: number;
  attainmentPct: number | null;
  level: number | null; // 0..3
}

export interface CoAttainmentResult {
  coCode: string;
  description: string;
  mappedQuestionsCount: number;
  assessedQuestionsCount: number;
  internalQuestionsCount: number;
  externalQuestionsCount: number;
  internalLevel: number | null;
  externalLevel: number | null;
  directLevel: number | null;
  indirectLevel: number | null;
  finalCoLevel: number | null;
  completionStatus: 'Pending' | 'Incomplete Marks' | 'Calculated';
  questionBreakdown: QuestionAttainmentResult[];
}

export interface PoPsoAttainmentResult {
  code: string; // PO1..PO11/12 or PSO1..PSOn
  title: string;
  mappedCos: {
    coCode: string;
    mappingLevel: number;
    finalCoLevel: number | null;
  }[];
  averageMapping: number | null;
  relevantCoAverage: number | null;
  weightedSum?: number | null;
  mappingWeightSum?: number | null;
  attainmentValue: number | null;
  status: 'Not Mapped' | 'Mapping Pending' | 'Incomplete CO' | 'Calculated';
}

export interface AssessmentGateInfo {
  isMet: boolean;
  requiredLabels: string[];
  enteredLabels: string[];
  missingLabels: string[];
  eligibleStudentsCount: number;
  totalActiveStudents: number;
  message: string;
}

export interface StudentCoScore {
  coCode: string;
  internalPct: number | null;
  externalPct: number | null;
  internalLevel: number | null;
  externalLevel: number | null;
  directLevel: number | null;
  finalCoLevel: number | null;
}

export interface StudentAttainmentResult {
  studentId: string;
  serialNo: number;
  usn: string | null;
  name: string;
  section: StudentSection;
  eligible: boolean;
  missingAssessments: string[];
  coScores: Record<string, StudentCoScore>;
  poScores: Record<string, number | null>;
  psoScores: Record<string, number | null>;
  averageCo: number | null;
  averagePo: number | null;
  averagePso: number | null;
}

export interface AttainmentCalculationResult {
  subjectId: string;
  configVersion: number;
  poFramework: PoFramework;
  formulaUsed: string;
  directFormulaUsed: string;
  finalFormulaUsed: string;
  weightMode: 'INTERNAL_EXTERNAL' | 'DIRECT_INDIRECT';
  questionResults: QuestionAttainmentResult[];
  coResults: CoAttainmentResult[];
  poResults: PoPsoAttainmentResult[];
  psoResults: PoPsoAttainmentResult[];
  prerequisiteGate: AssessmentGateInfo;
  studentResults: StudentAttainmentResult[];
  assessmentStats: {
    assessmentId: string;
    name: string;
    category: AssessmentCategory;
    enteredCount: number;
    absentCount: number;
    pendingCount: number;
    totalEligible: number;
  }[];
  marksStatus: WorkflowStatus;
  coStatus: WorkflowStatus;
  poStatus: WorkflowStatus;
  psoStatus: WorkflowStatus;
  blockers: string[];
  calculatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  subjectId?: string | null;
  studentId?: string | null;
  details: string;
  previousSummary?: string | null;
  newSummary?: string | null;
  createdAt: string;
}

export interface SystemSettings {
  id: string;
  collegeName: string;
  department: string;
  academicYear: string;
  semesterLabel?: string | null;
  defaultThresholds: ThresholdConfig;
  updatedByUid?: string | null;
  updatedAt: string;
}

export type StorageFileCategory =
  | 'REPORT_PDF'
  | 'REPORT_XLSX'
  | 'QUESTION_PAPER'
  | 'STUDENT_IMPORT'
  | 'BACKUP_JSON'
  | 'OTHER';

export interface StorageFileRecord {
  id: string;
  name: string;
  category: StorageFileCategory;
  subjectId?: string | null;
  assessmentId?: string | null;
  storagePath: string;
  downloadUrl: string;
  contentType: string;
  sizeBytes: number;
  uploadedByUid: string;
  uploadedByName: string;
  createdAt: string;
}

