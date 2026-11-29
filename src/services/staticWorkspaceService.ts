import { buildMasterStudentSeeds } from '../data/masterStudents';
import {
  buildDefaultSubjects,
  buildStandard100MarkSeeQuestions,
  DEFAULT_THRESHOLDS,
} from '../data/subjectTemplates';
import {
  computeSubjectAttainment,
  deriveCoPoPsoFromQuestions,
  isExcludedAssessment,
  normalizeStudentSection,
} from './attainmentEngine';
import { logWarn } from './logger';
import type {
  AuditLogEntry,
  LoginAccountSummary,
  QuestionPaper,
  Student,
  StudentMarkRecord,
  SubjectConfig,
  SystemSettings,
  UserProfile,
} from '../types/academic';

const STORAGE_KEY = 'seacet_obe_workspace_v1';

interface WorkspaceDbSchema {
  settings: SystemSettings;
  accounts: UserProfile[];
  students: Student[];
  subjects: SubjectConfig[];
  questionPapersBySubject: Record<string, QuestionPaper[]>;
  marksBySubject: Record<string, StudentMarkRecord[]>;
  auditLogs: AuditLogEntry[];
}

let memoryFallbackDb: WorkspaceDbSchema | null = null;
let activeStaticUid: string | null = null;

function createInitialDb(): WorkspaceDbSchema {
  const now = new Date().toISOString();
  const students = buildMasterStudentSeeds(now);
  const { subjects, questionPapersBySubject } = buildDefaultSubjects(now);

  const accounts: UserProfile[] = [
    {
      uid: 'admin_class_teacher',
      username: 'admin',
      email: 'admin@seacet.edu.in',
      displayName: 'Admin – Class Teacher',
      role: 'ADMIN',
      department: 'Computer Science & Engineering',
      assignedSubjectIds: [],
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    },
    ...subjects.map((sub) => ({
      uid: `teacher_${sub.id}`,
      username: sub.code.toLowerCase(),
      email: `${sub.code.toLowerCase()}@seacet.edu.in`,
      displayName: `${sub.code} · ${sub.name} Faculty`,
      role: 'TEACHER' as const,
      department: 'Computer Science & Engineering',
      assignedSubjectIds: [sub.id],
      status: 'ACTIVE' as const,
      createdAt: now,
      updatedAt: now,
    })),
  ];

  for (const sub of subjects) {
    const acc = accounts.find((a) => (a.assignedSubjectIds ?? []).includes(sub.id));
    if (acc) {
      sub.assignedTeacherUid = acc.uid;
      sub.assignedTeacherEmail = acc.email;
      sub.assignedTeacherName = acc.displayName;
    }
  }

  return {
    settings: {
      id: 'global',
      collegeName: 'SEA College of Engineering and Technology',
      department: 'Computer Science & Engineering',
      academicYear: '2026-27 (ODD)',
      semesterLabel: '3rd Semester · Section D (Batch 1 & Batch 2)',
      defaultThresholds: { ...DEFAULT_THRESHOLDS },
      updatedByUid: 'admin_class_teacher',
      updatedAt: now,
    },
    accounts,
    students,
    subjects,
    questionPapersBySubject,
    marksBySubject: Object.fromEntries(subjects.map((s) => [s.id, []])),
    auditLogs: [],
  };
}

function recalculateSubjectInDb(
  db: WorkspaceDbSchema,
  subjectId: string
): SubjectConfig | null {
  const idx = (db.subjects ?? []).findIndex((s) => s.id === subjectId);
  if (idx === -1) return null;
  const sub = db.subjects[idx];
  const qps = db.questionPapersBySubject?.[subjectId] ?? [];
  const marks = db.marksBySubject?.[subjectId] ?? [];

  if (sub.autoMapFromQuestions) {
    const derived = deriveCoPoPsoFromQuestions(sub, qps);
    sub.coPoMatrix = derived.coPoMatrix;
    sub.coPsoMatrix = derived.coPsoMatrix;
  }

  const calc = computeSubjectAttainment(sub, db.students ?? [], qps, marks);
  sub.marksStatus = calc.marksStatus;
  sub.coStatus = calc.coStatus;
  sub.poStatus = calc.poStatus;
  sub.psoStatus = calc.psoStatus;
  sub.lastCalculatedAt = calc.calculatedAt;
  sub.updatedAt = new Date().toISOString();
  db.subjects[idx] = sub;
  return sub;
}

function migrateLegacyDb(db: WorkspaceDbSchema): boolean {
  let changed = false;

  if (!Array.isArray(db.accounts) || db.accounts.length === 0) {
    const fresh = createInitialDb();
    db.accounts = fresh.accounts;
    changed = true;
  }
  if (!Array.isArray(db.students) || db.students.length === 0) {
    db.students = buildMasterStudentSeeds(new Date().toISOString());
    changed = true;
  }
  if (!Array.isArray(db.subjects) || db.subjects.length === 0) {
    const fresh = buildDefaultSubjects(new Date().toISOString());
    db.subjects = fresh.subjects;
    db.questionPapersBySubject = fresh.questionPapersBySubject;
    changed = true;
  }
  if (!db.questionPapersBySubject || typeof db.questionPapersBySubject !== 'object') {
    db.questionPapersBySubject = {};
    changed = true;
  }
  if (!db.marksBySubject || typeof db.marksBySubject !== 'object') {
    db.marksBySubject = {};
    changed = true;
  }
  if (!Array.isArray(db.auditLogs)) {
    db.auditLogs = [];
    changed = true;
  }

  if (db.settings?.semesterLabel?.includes('D1')) {
    db.settings.semesterLabel = db.settings.semesterLabel
      .replace(/D1/g, 'Batch 1')
      .replace(/D2/g, 'Batch 2');
    changed = true;
  }

  const hasLegacyRoster = db.students.some(
    (s) =>
      s.name === 'A DEEPASHRI' ||
      s.name === 'Y RITHEESH REDDY' ||
      (!s.usn && db.students.length === 59)
  );
  if (hasLegacyRoster) {
    db.students = buildMasterStudentSeeds(new Date().toISOString());
    db.marksBySubject = Object.fromEntries(db.subjects.map((s) => [s.id, []]));
    for (const sub of db.subjects) {
      recalculateSubjectInDb(db, sub.id);
    }
    changed = true;
  }

  for (const stu of db.students) {
    const norm = normalizeStudentSection(stu.section, stu.serialNo);
    if (stu.section !== norm) {
      stu.section = norm;
      changed = true;
    }
  }

  if (db.settings?.academicYear === '2025-26 (ODD)') {
    db.settings.academicYear = '2026-27 (ODD)';
    changed = true;
  }
  if (db.settings?.defaultThresholds) {
    if (db.settings.defaultThresholds.seeQualifyingPct === undefined) {
      db.settings.defaultThresholds.seeQualifyingPct = 35;
      changed = true;
    }
    if (db.settings.defaultThresholds.absentCountsInDenominator) {
      db.settings.defaultThresholds.absentCountsInDenominator = false;
      changed = true;
    }
  }

  for (const sub of db.subjects) {
    let subDirty = false;
    if (sub.academicYear === '2025-26 (ODD)') {
      sub.academicYear = '2026-27 (ODD)';
      subDirty = true;
    }
    if (!sub.poFramework) {
      sub.poFramework = 'GAPC_V4_11';
      subDirty = true;
    }
    if (sub.thresholds.seeQualifyingPct === undefined) {
      sub.thresholds.seeQualifyingPct = 35;
      subDirty = true;
    }
    if (sub.thresholds.absentCountsInDenominator) {
      sub.thresholds.absentCountsInDenominator = false;
      subDirty = true;
    }
    if (!sub.indirectSurveyScores) {
      sub.indirectSurveyScores = {};
      subDirty = true;
    }
    if (sub.weights.indirectEnabled === undefined) {
      sub.weights.indirectEnabled = sub.weights.mode === 'DIRECT_INDIRECT';
      subDirty = true;
    }
    const filteredAsms = (sub.assessments ?? []).filter((a) => !isExcludedAssessment(a));
    if (filteredAsms.length !== (sub.assessments ?? []).length) {
      sub.assessments = filteredAsms;
      subDirty = true;
    }
    if (sub.studentGroup?.includes('D1')) {
      sub.studentGroup = sub.studentGroup.replace(/D1/g, 'Batch 1').replace(/D2/g, 'Batch 2');
      subDirty = true;
    }
    const seeAsm = (sub.assessments ?? []).find(
      (a) => a.category === 'SEE' && a.rawMax === 100 && a.choiceScheme !== 'VTU_5_MODULES_OR'
    );
    if (seeAsm) {
      const hasSeeMarks = (db.marksBySubject[sub.id] ?? []).some(
        (m) => m.assessmentId === seeAsm.id && m.status === 'ENTERED'
      );
      if (!hasSeeMarks) {
        seeAsm.choiceScheme = 'VTU_5_MODULES_OR';
        seeAsm.name = 'Semester End Examination (SEE · 1a–10c OR)';
        const qps = db.questionPapersBySubject[sub.id] ?? [];
        const newSeeQp: QuestionPaper = {
          assessmentId: seeAsm.id,
          assessmentName: seeAsm.name,
          questions: buildStandard100MarkSeeQuestions(seeAsm.id, sub.id, sub.cos ?? []),
          updatedAt: new Date().toISOString(),
        };
        const idx = qps.findIndex((q) => q.assessmentId === seeAsm.id);
        if (idx === -1) qps.push(newSeeQp);
        else qps[idx] = newSeeQp;
        db.questionPapersBySubject[sub.id] = qps;
        subDirty = true;
      }
    }
    if (subDirty) {
      recalculateSubjectInDb(db, sub.id);
      changed = true;
    }
  }

  return changed;
}

function saveStaticDb(db: WorkspaceDbSchema): void {
  memoryFallbackDb = db;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    }
  } catch (err) {
    logWarn('StaticStore', 'Unable to persist workspace in localStorage; continuing with in-memory store.', {
      reason: err instanceof Error ? err.message : String(err),
    });
  }
}

function loadStaticDb(): WorkspaceDbSchema {
  if (memoryFallbackDb) {
    return memoryFallbackDb;
  }

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as WorkspaceDbSchema;
        if (migrateLegacyDb(parsed)) {
          saveStaticDb(parsed);
        } else {
          memoryFallbackDb = parsed;
        }
        return parsed;
      }
    }
  } catch (err) {
    logWarn('StaticStore', 'Stored localStorage workspace was invalid; reinitializing clean seed data.', {
      reason: err instanceof Error ? err.message : String(err),
    });
  }

  const initial = createInitialDb();
  saveStaticDb(initial);
  return initial;
}

function sanitizeUser(acc: UserProfile): UserProfile {
  return {
    uid: acc.uid,
    username: acc.username,
    email: acc.email,
    displayName: acc.displayName,
    role: acc.role,
    department: acc.department ?? null,
    assignedSubjectIds: Array.isArray(acc.assignedSubjectIds) ? acc.assignedSubjectIds : [],
    status: acc.status,
    createdAt: acc.createdAt,
    updatedAt: acc.updatedAt,
  };
}

function appendAudit(
  db: WorkspaceDbSchema,
  actor: UserProfile,
  action: string,
  entityType: string,
  entityId: string,
  details: string,
  subjectId?: string | null,
  studentId?: string | null
) {
  db.auditLogs.unshift({
    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorName: actor.displayName,
    action,
    entityType,
    entityId,
    subjectId: subjectId ?? null,
    studentId: studentId ?? null,
    details: details.slice(0, 990),
    createdAt: new Date().toISOString(),
  });
  if (db.auditLogs.length > 1000) {
    db.auditLogs = db.auditLogs.slice(0, 1000);
  }
}

function requireActiveStaticUser(db: WorkspaceDbSchema): UserProfile {
  if (!activeStaticUid) {
    throw new Error('Authentication required.');
  }
  const account = (db.accounts ?? []).find((a) => a.uid === activeStaticUid);
  if (!account || account.status !== 'ACTIVE') {
    throw new Error('Account inactive or not found.');
  }
  return account;
}

export function clearStaticSession(): void {
  activeStaticUid = null;
}

export function staticFetchLoginAccounts(): LoginAccountSummary[] {
  const db = loadStaticDb();
  return (db.accounts ?? [])
    .filter((a) => a.status === 'ACTIVE')
    .map((a) => ({
      uid: a.uid,
      username: a.username,
      email: a.email,
      displayName: a.displayName,
      role: a.role,
      assignedSubjectIds: Array.isArray(a.assignedSubjectIds) ? a.assignedSubjectIds : [],
      status: a.status,
    }));
}

export function staticLoginWithAccount(identifier: string): {
  token: string;
  user: UserProfile;
} {
  const db = loadStaticDb();
  const trimmed = identifier.trim().toLowerCase();
  if (!trimmed) {
    throw new Error('Account username, subject code, or email is required.');
  }
  const acc = (db.accounts ?? []).find(
    (a) =>
      a.uid.toLowerCase() === trimmed ||
      a.username.toLowerCase() === trimmed ||
      a.email.toLowerCase() === trimmed ||
      (a.assignedSubjectIds ?? []).some((sid) => sid.toLowerCase() === trimmed)
  );
  if (!acc || acc.status !== 'ACTIVE') {
    throw new Error('Account not found or inactive.');
  }
  activeStaticUid = acc.uid;
  return {
    token: `static_session_${acc.uid}`,
    user: sanitizeUser(acc),
  };
}

export function staticFetchBootstrapData() {
  const db = loadStaticDb();
  const user = requireActiveStaticUser(db);
  return {
    user: sanitizeUser(user),
    settings: db.settings,
    students: db.students ?? [],
    subjects: db.subjects ?? [],
    questionPapersBySubject: db.questionPapersBySubject ?? {},
    marksBySubject: db.marksBySubject ?? {},
    users: user.role === 'ADMIN' ? (db.accounts ?? []).map(sanitizeUser) : [],
    auditLogs: user.role === 'ADMIN' ? (db.auditLogs ?? []).slice(0, 200) : [],
  };
}

export function staticSaveMarks(
  subjectId: string,
  records: StudentMarkRecord[],
  summaryDetail: string
): { marks: StudentMarkRecord[]; subject: SubjectConfig } {
  const db = loadStaticDb();
  const user = requireActiveStaticUser(db);
  const canEdit =
    user.role === 'ADMIN' || (user.assignedSubjectIds ?? []).includes(subjectId);
  if (!canEdit) {
    throw new Error(
      `Permission denied: ${user.displayName} can view ${subjectId}, but may only edit marks for assigned subject(s).`
    );
  }
  const subject = (db.subjects ?? []).find((s) => s.id === subjectId);
  if (!subject) {
    throw new Error('Subject not found.');
  }

  const existing = db.marksBySubject[subjectId] ?? [];
  const map = new Map(existing.map((m) => [m.id, m]));
  const now = new Date().toISOString();

  for (const rec of records) {
    map.set(rec.id, {
      ...rec,
      updatedByUid: user.uid,
      updatedByName: user.displayName,
      updatedAt: now,
    });
  }

  db.marksBySubject[subjectId] = Array.from(map.values());
  const updatedSubject = recalculateSubjectInDb(db, subjectId) || subject;
  appendAudit(
    db,
    user,
    'UPDATE_MARKS',
    'StudentMark',
    subjectId,
    summaryDetail || `Updated ${records.length} student mark(s) in ${subject.code}.`,
    subjectId
  );
  saveStaticDb(db);

  return {
    marks: db.marksBySubject[subjectId],
    subject: updatedSubject,
  };
}

export function staticSaveQuestionPaper(
  subjectId: string,
  qp: QuestionPaper
): { questionPapers: QuestionPaper[]; subject: SubjectConfig } {
  const db = loadStaticDb();
  const user = requireActiveStaticUser(db);
  const canEdit =
    user.role === 'ADMIN' || (user.assignedSubjectIds ?? []).includes(subjectId);
  if (!canEdit) {
    throw new Error(
      `Permission denied: only the assigned subject teacher or Admin can modify ${subjectId} question papers.`
    );
  }

  const now = new Date().toISOString();
  const updatedQp: QuestionPaper = {
    ...qp,
    updatedByUid: user.uid,
    updatedByName: user.displayName,
    updatedAt: now,
  };

  const prevList = db.questionPapersBySubject[subjectId] ?? [];
  const exists = prevList.some((item) => item.assessmentId === qp.assessmentId);
  db.questionPapersBySubject[subjectId] = exists
    ? prevList.map((item) => (item.assessmentId === qp.assessmentId ? updatedQp : item))
    : [...prevList, updatedQp];

  const subTarget = (db.subjects ?? []).find((s) => s.id === subjectId);
  const asmTarget = subTarget?.assessments.find((a) => a.id === qp.assessmentId);
  if (asmTarget) {
    const distinctCos = Array.from(
      new Set(
        updatedQp.questions.flatMap((q) =>
          (q.coAllocations ?? [])
            .filter((a) => Number(a.allocatedMax || 0) > 0)
            .map((a) => a.coCode)
        )
      )
    );
    if (distinctCos.length > 0) {
      asmTarget.mappedCos = distinctCos;
    }
  }

  const updatedSubject = recalculateSubjectInDb(db, subjectId);
  if (!updatedSubject) {
    throw new Error('Subject not found.');
  }

  appendAudit(
    db,
    user,
    'UPDATE_QUESTION_PAPER',
    'QuestionPaper',
    `${subjectId}/${qp.assessmentId}`,
    `Updated question paper & auto-derived CO–PO/PSO mapping for ${updatedQp.assessmentName}.`,
    subjectId
  );
  saveStaticDb(db);

  return {
    questionPapers: db.questionPapersBySubject[subjectId],
    subject: updatedSubject,
  };
}

export function staticSaveSubjectConfig(
  incoming: SubjectConfig,
  summary: string
): { subject: SubjectConfig } {
  const db = loadStaticDb();
  const user = requireActiveStaticUser(db);
  const canEdit =
    user.role === 'ADMIN' || (user.assignedSubjectIds ?? []).includes(incoming.id);
  if (!canEdit) {
    throw new Error(`Permission denied: ${incoming.id} is read-only for your account.`);
  }

  const idx = (db.subjects ?? []).findIndex((s) => s.id === incoming.id);
  if (idx === -1) {
    throw new Error('Subject not found.');
  }
  const current = db.subjects[idx];

  const merged: SubjectConfig =
    user.role === 'ADMIN'
      ? {
          ...incoming,
          configVersion: (current.configVersion || 1) + 1,
          updatedAt: new Date().toISOString(),
        }
      : {
          ...current,
          cos: incoming.cos,
          assessments: incoming.assessments,
          poFramework: incoming.poFramework ?? current.poFramework,
          indirectSurveyScores: incoming.indirectSurveyScores ?? current.indirectSurveyScores,
          coPoMatrix: incoming.coPoMatrix,
          coPsoMatrix: incoming.coPsoMatrix,
          thresholds: incoming.thresholds,
          autoMapFromQuestions: incoming.autoMapFromQuestions,
          mappingApproved: incoming.mappingApproved,
          configVersion: (current.configVersion || 1) + 1,
          updatedAt: new Date().toISOString(),
        };

  db.subjects[idx] = merged;
  const updatedSubject = recalculateSubjectInDb(db, incoming.id) || merged;
  appendAudit(
    db,
    user,
    'UPDATE_SUBJECT_CONFIG',
    'Subject',
    incoming.id,
    `${summary || `Updated configuration for ${incoming.id}.`} (v${merged.configVersion})`,
    incoming.id
  );
  saveStaticDb(db);

  return { subject: updatedSubject };
}

export function staticSaveStudent(
  student: Student,
  isNew: boolean
): { students: Student[]; subjects: SubjectConfig[] } {
  const db = loadStaticDb();
  const user = requireActiveStaticUser(db);
  if (user.role !== 'ADMIN') {
    throw new Error('Only Admin – Class Teacher can edit student records.');
  }

  const now = new Date().toISOString();
  const clean: Student = {
    ...student,
    usn: student.usn?.trim() ? student.usn.trim().toUpperCase() : null,
    quota: student.quota?.trim() ? student.quota.trim() : null,
    contact: student.contact?.trim() ? student.contact.trim() : null,
    createdAt: isNew ? now : student.createdAt || now,
    updatedAt: now,
  };

  const idx = db.students.findIndex((s) => s.id === student.id);
  if (idx === -1) {
    db.students.push(clean);
  } else {
    db.students[idx] = clean;
  }
  db.students.sort((a, b) => a.serialNo - b.serialNo);

  for (const s of db.subjects) {
    recalculateSubjectInDb(db, s.id);
  }

  appendAudit(
    db,
    user,
    isNew ? 'CREATE_STUDENT' : 'UPDATE_STUDENT',
    'Student',
    student.id,
    `${isNew ? 'Added' : 'Updated'} #${clean.serialNo} ${clean.name} (${clean.status}).`,
    null,
    student.id
  );
  saveStaticDb(db);

  return { students: db.students, subjects: db.subjects };
}

export function staticImportStudents(students: Student[]): { students: Student[] } {
  const db = loadStaticDb();
  const user = requireActiveStaticUser(db);
  if (user.role !== 'ADMIN') {
    throw new Error('Only Admin can import student lists.');
  }

  const map = new Map(db.students.map((s) => [s.id, s]));
  const now = new Date().toISOString();
  for (const s of students) {
    map.set(s.id, {
      ...s,
      createdAt: s.createdAt || now,
      updatedAt: now,
    });
  }
  db.students = Array.from(map.values()).sort((a, b) => a.serialNo - b.serialNo);
  appendAudit(
    db,
    user,
    'IMPORT_STUDENTS_BATCH',
    'Student',
    'batch',
    `Imported/updated ${students.length} student record(s).`
  );
  saveStaticDb(db);

  return { students: db.students };
}

export function staticSaveTeacher(params: {
  uid?: string;
  email: string;
  username?: string;
  displayName: string;
  department: string;
  assignedSubjectIds: string[];
  status: 'ACTIVE' | 'INACTIVE';
}): { users: UserProfile[]; subjects: SubjectConfig[] } {
  const db = loadStaticDb();
  const user = requireActiveStaticUser(db);
  if (user.role !== 'ADMIN') {
    throw new Error('Only Admin can manage teacher accounts.');
  }

  const normalizedEmail = params.email.trim().toLowerCase();
  const normUsername =
    (params.username || normalizedEmail.split('@')[0]).trim().toLowerCase();
  const now = new Date().toISOString();

  let acc = db.accounts.find(
    (a) =>
      (params.uid && a.uid === params.uid) ||
      a.email.toLowerCase() === normalizedEmail
  );

  if (!acc) {
    acc = {
      uid: `teacher_${Date.now().toString(36)}`,
      username: normUsername,
      email: normalizedEmail,
      displayName: params.displayName.trim(),
      role: 'TEACHER',
      department: params.department?.trim() || 'Computer Science & Engineering',
      assignedSubjectIds: params.assignedSubjectIds,
      status: params.status,
      createdAt: now,
      updatedAt: now,
    };
    db.accounts.push(acc);
  } else {
    acc.username = normUsername;
    acc.email = normalizedEmail;
    acc.displayName = params.displayName.trim();
    acc.department = params.department?.trim() || acc.department;
    acc.assignedSubjectIds = params.assignedSubjectIds;
    acc.status = params.status;
    acc.updatedAt = now;
  }

  for (const sub of db.subjects) {
    if (params.assignedSubjectIds.includes(sub.id)) {
      sub.assignedTeacherUid = acc.uid;
      sub.assignedTeacherEmail = acc.email;
      sub.assignedTeacherName = acc.displayName;
      sub.updatedAt = now;
    } else if (sub.assignedTeacherUid === acc.uid) {
      sub.assignedTeacherUid = null;
      sub.assignedTeacherEmail = null;
      sub.assignedTeacherName = null;
      sub.updatedAt = now;
    }
  }

  appendAudit(
    db,
    user,
    'ASSIGN_TEACHER_SUBJECTS',
    'User',
    acc.uid,
    `Updated faculty ${acc.displayName} (${acc.email}) assigned to: ${params.assignedSubjectIds.join(', ') || 'None'}.`
  );
  saveStaticDb(db);

  return {
    users: db.accounts.map(sanitizeUser),
    subjects: db.subjects,
  };
}

export function staticSaveSettings(
  next: Omit<SystemSettings, 'id'>
): { settings: SystemSettings } {
  const db = loadStaticDb();
  const user = requireActiveStaticUser(db);
  if (user.role !== 'ADMIN') {
    throw new Error('Only Admin can update institutional settings.');
  }
  db.settings = {
    id: 'global',
    ...next,
    updatedByUid: user.uid,
    updatedAt: new Date().toISOString(),
  };
  appendAudit(
    db,
    user,
    'UPDATE_SYSTEM_SETTINGS',
    'SystemSettings',
    'global',
    `Updated institutional settings (${next.academicYear}, ${next.department}).`
  );
  saveStaticDb(db);
  return { settings: db.settings };
}
