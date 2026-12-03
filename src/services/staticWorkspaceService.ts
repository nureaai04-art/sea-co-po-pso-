import {
  buildAllStudentSeeds,
  buildMasterStudentSeeds,
  buildSem7StudentSeeds,
  resolveStudentSemesterId,
} from '../data/masterStudents';
import {
  buildDefaultSubjects,
  buildSem7Subjects,
  buildStandard100MarkSeeQuestions,
  DEFAULT_THRESHOLDS,
  resolveSubjectSemesterId,
  resolveUserSemesterId,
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
  SemesterId,
  StorageFileCategory,
  StorageFileRecord,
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
  storageFiles: StorageFileRecord[];
}

let memoryFallbackDb: WorkspaceDbSchema | null = null;
let activeStaticUid: string | null = null;

function buildDefaultAccounts(subjects: SubjectConfig[], now: string): UserProfile[] {
  return [
    {
      uid: 'admin_class_teacher',
      username: 'admin',
      email: 'admin@seacet.edu.in',
      displayName: 'Admin – Class Teacher (3rd Sem)',
      role: 'ADMIN',
      semesterId: 'SEM3',
      department: 'Computer Science & Engineering',
      assignedSubjectIds: [],
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    },
    {
      uid: 'admin_sem7_class_teacher',
      username: 'admin_sem7',
      email: 'rajasekaran.k@seacet.edu.in',
      displayName: 'Prof. Rajasekaran K · Class Teacher (7th Sem)',
      role: 'ADMIN',
      semesterId: 'SEM7',
      department: 'Artificial Intelligence & Data Science',
      assignedSubjectIds: [],
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    },
    ...subjects.map((sub) => {
      const semId = resolveSubjectSemesterId(sub);
      const isSem7 = semId === 'SEM7';
      return {
        uid: `teacher_${sub.id}`,
        username: sub.code.toLowerCase(),
        email: sub.assignedTeacherEmail || `${sub.code.toLowerCase()}@seacet.edu.in`,
        displayName:
          isSem7 && sub.assignedTeacherName
            ? `${sub.code} · ${sub.name} — ${sub.assignedTeacherName}`
            : `${sub.code} · ${sub.name} Faculty`,
        role: 'TEACHER' as const,
        semesterId: semId,
        department: isSem7
          ? 'Artificial Intelligence & Data Science'
          : 'Computer Science & Engineering',
        assignedSubjectIds: [sub.id],
        status: 'ACTIVE' as const,
        createdAt: now,
        updatedAt: now,
      };
    }),
  ];
}

function createInitialDb(): WorkspaceDbSchema {
  const now = new Date().toISOString();
  const students = buildAllStudentSeeds(now);
  const { subjects, questionPapersBySubject } = buildDefaultSubjects(now);
  const accounts = buildDefaultAccounts(subjects, now);

  for (const sub of subjects) {
    const acc = accounts.find((a) => (a.assignedSubjectIds ?? []).includes(sub.id));
    if (acc) {
      sub.assignedTeacherUid = acc.uid;
      sub.assignedTeacherEmail = acc.email;
      if (!sub.assignedTeacherName || sub.assignedTeacherName.endsWith('Faculty')) {
        sub.assignedTeacherName = acc.displayName;
      }
    }
  }

  return {
    settings: {
      id: 'global',
      collegeName: 'SEA College of Engineering and Technology',
      department: 'Computer Science & Engineering (AI&DS)',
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
    storageFiles: [],
  };
}

function recalculateSubjectInDb(
  db: WorkspaceDbSchema,
  subjectId: string
): SubjectConfig | null {
  const idx = (db.subjects ?? []).findIndex((s) => s.id === subjectId);
  if (idx === -1) return null;
  const sub = db.subjects[idx];
  const semId = resolveSubjectSemesterId(sub);
  const semStudents = (db.students ?? []).filter(
    (stu) => resolveStudentSemesterId(stu) === semId
  );
  const qps = db.questionPapersBySubject?.[subjectId] ?? [];
  const marks = db.marksBySubject?.[subjectId] ?? [];

  if (sub.autoMapFromQuestions !== false) {
    const derived = deriveCoPoPsoFromQuestions(sub, qps);
    sub.coPoMatrix = derived.coPoMatrix;
    sub.coPsoMatrix = derived.coPsoMatrix;
  }

  const calc = computeSubjectAttainment(sub, semStudents, qps, marks);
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
  const now = new Date().toISOString();

  if (!Array.isArray(db.accounts) || db.accounts.length === 0) {
    const fresh = createInitialDb();
    db.accounts = fresh.accounts;
    changed = true;
  }
  if (!Array.isArray(db.students) || db.students.length === 0) {
    db.students = buildAllStudentSeeds(now);
    changed = true;
  }
  if (!Array.isArray(db.subjects) || db.subjects.length === 0) {
    const fresh = buildDefaultSubjects(now);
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
  if (!Array.isArray(db.storageFiles)) {
    db.storageFiles = [];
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
    const existingSem7 = db.students.filter((s) => resolveStudentSemesterId(s) === 'SEM7');
    db.students = [
      ...buildMasterStudentSeeds(now),
      ...(existingSem7.length > 0 ? existingSem7 : buildSem7StudentSeeds(now)),
    ];
    for (const sub of db.subjects) {
      if (resolveSubjectSemesterId(sub) === 'SEM3') {
        db.marksBySubject[sub.id] = [];
        recalculateSubjectInDb(db, sub.id);
      }
    }
    changed = true;
  }

  if (!db.students.some((s) => resolveStudentSemesterId(s) === 'SEM7')) {
    db.students.push(...buildSem7StudentSeeds(now));
    changed = true;
  }

  for (const stu of db.students) {
    const semId = resolveStudentSemesterId(stu);
    if (stu.semesterId !== semId) {
      stu.semesterId = semId;
      changed = true;
    }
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

  const beforeSubLen = db.subjects.length;
  db.subjects = db.subjects.filter((s) => s.id !== '1BAIL307A' && s.code !== '1BAIL307A');
  if (db.subjects.length !== beforeSubLen) {
    changed = true;
  }
  const beforeAccLen = db.accounts.length;
  db.accounts = db.accounts
    .filter(
      (a) =>
        a.uid !== 'teacher_1BAIL307A' &&
        a.username.toLowerCase() !== '1bail307a' &&
        !((a.assignedSubjectIds ?? []).length === 1 && a.assignedSubjectIds[0] === '1BAIL307A')
    )
    .map((a) => {
      if ((a.assignedSubjectIds ?? []).includes('1BAIL307A')) {
        changed = true;
        return {
          ...a,
          assignedSubjectIds: a.assignedSubjectIds.filter((id) => id !== '1BAIL307A'),
        };
      }
      return a;
    });
  if (db.accounts.length !== beforeAccLen) {
    changed = true;
  }
  if ('1BAIL307A' in db.questionPapersBySubject) {
    delete db.questionPapersBySubject['1BAIL307A'];
    changed = true;
  }
  if ('1BAIL307A' in db.marksBySubject) {
    delete db.marksBySubject['1BAIL307A'];
    changed = true;
  }

  // Ensure 7th-Sem subjects, question papers, and accounts exist without erasing 3rd-Sem marks
  const sem7Seed = buildSem7Subjects(now);
  for (const s7 of sem7Seed.subjects) {
    if (!db.subjects.some((s) => s.id === s7.id)) {
      db.subjects.push(s7);
      db.questionPapersBySubject[s7.id] = sem7Seed.questionPapersBySubject[s7.id] ?? [];
      if (!db.marksBySubject[s7.id]) {
        db.marksBySubject[s7.id] = [];
      }
      changed = true;
    }
  }

  if (!db.accounts.some((a) => a.uid === 'admin_sem7_class_teacher' || a.username.toLowerCase() === 'admin_sem7')) {
    db.accounts.push({
      uid: 'admin_sem7_class_teacher',
      username: 'admin_sem7',
      email: 'rajasekaran.k@seacet.edu.in',
      displayName: 'Prof. Rajasekaran K · Class Teacher (7th Sem)',
      role: 'ADMIN',
      semesterId: 'SEM7',
      department: 'Artificial Intelligence & Data Science',
      assignedSubjectIds: [],
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    });
    changed = true;
  }
  for (const acc of db.accounts) {
    const semId = resolveUserSemesterId(acc);
    if (acc.semesterId !== semId) {
      acc.semesterId = semId;
      changed = true;
    }
    if (acc.uid === 'admin_class_teacher' && acc.displayName === 'Admin – Class Teacher') {
      acc.displayName = 'Admin – Class Teacher (3rd Sem)';
      changed = true;
    }
  }
  for (const s7 of sem7Seed.subjects) {
    const expectedUid = `teacher_${s7.id}`;
    if (!db.accounts.some((a) => a.uid === expectedUid || (a.assignedSubjectIds ?? []).includes(s7.id))) {
      db.accounts.push({
        uid: expectedUid,
        username: s7.code.toLowerCase(),
        email: s7.assignedTeacherEmail || `${s7.code.toLowerCase()}@seacet.edu.in`,
        displayName: s7.assignedTeacherName
          ? `${s7.code} · ${s7.name} — ${s7.assignedTeacherName}`
          : `${s7.code} · ${s7.name} Faculty`,
        role: 'TEACHER',
        semesterId: 'SEM7',
        department: 'Artificial Intelligence & Data Science',
        assignedSubjectIds: [s7.id],
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      });
      changed = true;
    }
  }

  for (const sub of db.subjects) {
    let subDirty = false;
    const semId = resolveSubjectSemesterId(sub);
    if (sub.semesterId !== semId) {
      sub.semesterId = semId;
      subDirty = true;
    }
    if (sub.autoMapFromQuestions === undefined) {
      sub.autoMapFromQuestions = true;
      subDirty = true;
    }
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
    semesterId: resolveUserSemesterId(acc),
    department: acc.department ?? null,
    assignedSubjectIds: Array.isArray(acc.assignedSubjectIds) ? acc.assignedSubjectIds : [],
    status: acc.status,
    createdAt: acc.createdAt,
    updatedAt: acc.updatedAt,
  };
}

function getSemesterScopedWorkspace(db: WorkspaceDbSchema, semId: SemesterId) {
  const students = (db.students ?? [])
    .filter((s) => resolveStudentSemesterId(s) === semId)
    .sort((a, b) => a.serialNo - b.serialNo);
  const subjects = (db.subjects ?? []).filter((s) => resolveSubjectSemesterId(s) === semId);
  const subjectIds = new Set(subjects.map((s) => s.id));
  const questionPapersBySubject: Record<string, QuestionPaper[]> = {};
  const marksBySubject: Record<string, StudentMarkRecord[]> = {};
  for (const sid of subjectIds) {
    questionPapersBySubject[sid] = db.questionPapersBySubject?.[sid] ?? [];
    marksBySubject[sid] = db.marksBySubject?.[sid] ?? [];
  }
  const users = (db.accounts ?? [])
    .filter((a) => resolveUserSemesterId(a) === semId)
    .map(sanitizeUser);
  const settings: SystemSettings =
    semId === 'SEM7'
      ? {
          ...db.settings,
          department: 'Artificial Intelligence & Data Science',
          semesterLabel: '7th Semester · AI&DS (Hall NB001 · Class Teacher: Prof. Rajasekaran K)',
        }
      : db.settings;

  return {
    settings,
    students,
    subjects,
    questionPapersBySubject,
    marksBySubject,
    users,
    subjectIds,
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
      semesterId: resolveUserSemesterId(a),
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
  const semId = resolveUserSemesterId(user);
  const scoped = getSemesterScopedWorkspace(db, semId);
  return {
    user: sanitizeUser(user),
    settings: scoped.settings,
    students: scoped.students,
    subjects: scoped.subjects,
    questionPapersBySubject: scoped.questionPapersBySubject,
    marksBySubject: scoped.marksBySubject,
    users: user.role === 'ADMIN' ? scoped.users : [],
    auditLogs:
      user.role === 'ADMIN'
        ? (db.auditLogs ?? [])
            .filter((l) => !l.subjectId || scoped.subjectIds.has(l.subjectId))
            .slice(0, 200)
        : [],
    storageFiles: db.storageFiles ?? [],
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
  if (subTarget) {
    subTarget.autoMapFromQuestions = true;
  }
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

  const semId = resolveUserSemesterId(user);
  const now = new Date().toISOString();
  const finalId =
    isNew && semId === 'SEM7' && !student.id.startsWith('sem7_')
      ? `sem7_${student.id}`
      : student.id;
  const clean: Student = {
    ...student,
    id: finalId,
    semesterId: semId,
    usn: student.usn?.trim() ? student.usn.trim().toUpperCase() : null,
    quota: student.quota?.trim() ? student.quota.trim() : null,
    contact: student.contact?.trim() ? student.contact.trim() : null,
    sourceNote:
      student.sourceNote?.trim() ||
      (semId === 'SEM7' ? '7th Sem · Branch: AI&DS' : 'Branch: AI&DS'),
    createdAt: isNew ? now : student.createdAt || now,
    updatedAt: now,
  };

  const idx = db.students.findIndex((s) => s.id === finalId);
  if (idx === -1) {
    db.students.push(clean);
  } else {
    db.students[idx] = clean;
  }
  db.students.sort((a, b) => a.serialNo - b.serialNo);

  for (const s of db.subjects) {
    if (resolveSubjectSemesterId(s) === semId) {
      recalculateSubjectInDb(db, s.id);
    }
  }

  appendAudit(
    db,
    user,
    isNew ? 'CREATE_STUDENT' : 'UPDATE_STUDENT',
    'Student',
    finalId,
    `${isNew ? 'Added' : 'Updated'} #${clean.serialNo} ${clean.name} (${clean.status}).`,
    null,
    finalId
  );
  saveStaticDb(db);

  const scoped = getSemesterScopedWorkspace(db, semId);
  return { students: scoped.students, subjects: scoped.subjects };
}

export function staticImportStudents(students: Student[]): { students: Student[] } {
  const db = loadStaticDb();
  const user = requireActiveStaticUser(db);
  if (user.role !== 'ADMIN') {
    throw new Error('Only Admin can import student lists.');
  }

  const semId = resolveUserSemesterId(user);
  const map = new Map(db.students.map((s) => [s.id, s]));
  const now = new Date().toISOString();
  for (const s of students) {
    const sid = semId === 'SEM7' && !s.id.startsWith('sem7_') ? `sem7_${s.id}` : s.id;
    map.set(sid, {
      ...s,
      id: sid,
      semesterId: semId,
      sourceNote: s.sourceNote || (semId === 'SEM7' ? '7th Sem · Branch: AI&DS' : 'Branch: AI&DS'),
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

  const scoped = getSemesterScopedWorkspace(db, semId);
  return { students: scoped.students };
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

  const semId = resolveUserSemesterId(user);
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
      semesterId: semId,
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
    acc.semesterId = acc.semesterId ?? semId;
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

  const scoped = getSemesterScopedWorkspace(db, semId);
  return {
    users: scoped.users,
    subjects: scoped.subjects,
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

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    if (typeof FileReader === 'undefined') {
      resolve('');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error || new Error('Unable to read file content.'));
    reader.readAsDataURL(blob);
  });
}

export async function staticSaveStorageFile(params: {
  file: Blob | File;
  fileName: string;
  contentType: string;
  category: StorageFileCategory;
  subjectId?: string | null;
  assessmentId?: string | null;
}): Promise<StorageFileRecord> {
  const db = loadStaticDb();
  const user = requireActiveStaticUser(db);
  const canUpload =
    user.role === 'ADMIN' ||
    (params.subjectId && (user.assignedSubjectIds ?? []).includes(params.subjectId));
  if (!canUpload) {
    throw new Error('Permission denied: only Admin or assigned Subject Teacher can archive files.');
  }

  let downloadUrl = '';
  if (params.file.size <= 1.5 * 1024 * 1024) {
    downloadUrl = await readBlobAsDataUrl(params.file);
  }
  const id = `file_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const record: StorageFileRecord = {
    id,
    name: params.fileName.trim().slice(0, 180) || id,
    category: params.category,
    subjectId: params.subjectId ?? null,
    assessmentId: params.assessmentId ?? null,
    storagePath: `local://${params.category}/${params.subjectId || 'institutional'}/${id}`,
    downloadUrl: downloadUrl || 'local://unavailable-over-1.5mb',
    contentType: params.contentType || 'application/octet-stream',
    sizeBytes: params.file.size,
    uploadedByUid: user.uid,
    uploadedByName: user.displayName,
    createdAt: new Date().toISOString(),
  };

  db.storageFiles = [record, ...(db.storageFiles ?? [])].slice(0, 200);
  appendAudit(
    db,
    user,
    'UPLOAD_ARCHIVE_FILE',
    'StorageFile',
    id,
    `Archived ${record.name} (${record.category}).`,
    record.subjectId
  );
  saveStaticDb(db);
  return record;
}

export function staticDeleteStorageFile(record: StorageFileRecord): void {
  const db = loadStaticDb();
  const user = requireActiveStaticUser(db);
  const canDelete =
    user.role === 'ADMIN' ||
    (record.subjectId && (user.assignedSubjectIds ?? []).includes(record.subjectId));
  if (!canDelete) {
    throw new Error('Permission denied: cannot delete archived file.');
  }
  db.storageFiles = (db.storageFiles ?? []).filter((f) => f.id !== record.id);
  appendAudit(
    db,
    user,
    'DELETE_ARCHIVE_FILE',
    'StorageFile',
    record.id,
    `Deleted archived file ${record.name}.`,
    record.subjectId
  );
  saveStaticDb(db);
}
