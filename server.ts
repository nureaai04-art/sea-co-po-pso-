import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  buildAllStudentSeeds,
  buildMasterStudentSeeds,
  buildSem7StudentSeeds,
  resolveStudentSemesterId,
} from './src/data/masterStudents.ts';
import {
  buildDefaultSubjects,
  buildSem7Subjects,
  buildStandard100MarkSeeQuestions,
  DEFAULT_THRESHOLDS,
  resolveSubjectSemesterId,
  resolveUserSemesterId,
} from './src/data/subjectTemplates.ts';
import {
  computeSubjectAttainment,
  deriveCoPoPsoFromQuestions,
  isExcludedAssessment,
  normalizeStudentSection,
} from './src/services/attainmentEngine.ts';
import type {
  AuditLogEntry,
  LoginAccountSummary,
  QuestionPaper,
  SemesterId,
  Student,
  StudentMarkRecord,
  SubjectConfig,
  SystemSettings,
  UserProfile,
} from './src/types/academic.ts';

dotenv.config();

interface DatabaseSchema {
  settings: SystemSettings;
  accounts: UserProfile[];
  students: Student[];
  subjects: SubjectConfig[];
  questionPapersBySubject: Record<string, QuestionPaper[]>;
  marksBySubject: Record<string, StudentMarkRecord[]>;
  auditLogs: AuditLogEntry[];
}

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'obe-db.json');
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim() !== ''
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

function signToken(uid: string): string {
  const payload = Buffer.from(
    JSON.stringify({ uid, exp: Date.now() + 1000 * 60 * 60 * 24 }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string): { uid: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid: string;
      exp: number;
    };
    if (!parsed.uid || Date.now() > parsed.exp) return null;
    return { uid: parsed.uid };
  } catch {
    return null;
  }
}

function buildDefaultAccounts(subjects: SubjectConfig[], now: string): UserProfile[] {
  const accounts: UserProfile[] = [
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

  return accounts;
}

function createInitialDb(): DatabaseSchema {
  const now = new Date().toISOString();
  const students = buildAllStudentSeeds(now);
  const { subjects, questionPapersBySubject } = buildDefaultSubjects(now);
  const accounts = buildDefaultAccounts(subjects, now);

  // Sync subject assignedTeacher fields with accounts without clobbering real 7th-Sem faculty names
  for (const sub of subjects) {
    const acc = accounts.find((a) => a.assignedSubjectIds.includes(sub.id));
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
  };
}

function migrateLegacyDb(db: DatabaseSchema): boolean {
  let changed = false;
  const now = new Date().toISOString();

  if (db.settings?.semesterLabel?.includes('D1')) {
    db.settings.semesterLabel = db.settings.semesterLabel
      .replace(/D1/g, 'Batch 1')
      .replace(/D2/g, 'Batch 2');
    changed = true;
  }
  const hasLegacyRoster = db.students.some(
    (s) => s.name === 'A DEEPASHRI' || s.name === 'Y RITHEESH REDDY' || (!s.usn && db.students.length === 59)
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

  // Ensure 7th-Sem students are seeded alongside 3rd-Sem students without touching existing 3rd-Sem records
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
        !(a.assignedSubjectIds.length === 1 && a.assignedSubjectIds[0] === '1BAIL307A')
    )
    .map((a) => {
      if (a.assignedSubjectIds.includes('1BAIL307A')) {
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
  if ('1BAIL307A' in (db.questionPapersBySubject ?? {})) {
    delete db.questionPapersBySubject['1BAIL307A'];
    changed = true;
  }
  if ('1BAIL307A' in (db.marksBySubject ?? {})) {
    delete db.marksBySubject['1BAIL307A'];
    changed = true;
  }
  // Ensure 7th-Sem subjects & question papers are present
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

  // Ensure both Admin accounts and all subject teacher accounts exist with semesterId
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
    if (!db.accounts.some((a) => a.uid === expectedUid || a.assignedSubjectIds.includes(s7.id))) {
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
    const filteredAsms = sub.assessments.filter((a) => !isExcludedAssessment(a));
    if (filteredAsms.length !== sub.assessments.length) {
      sub.assessments = filteredAsms;
      subDirty = true;
    }
    if (sub.studentGroup?.includes('D1')) {
      sub.studentGroup = sub.studentGroup.replace(/D1/g, 'Batch 1').replace(/D2/g, 'Batch 2');
      subDirty = true;
    }
    const seeAsm = sub.assessments.find(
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
          questions: buildStandard100MarkSeeQuestions(seeAsm.id, sub.id, sub.cos),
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

function loadDb(): DatabaseSchema {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialDb();
    saveDb(initial);
    return initial;
  }
  const raw = fs.readFileSync(DB_FILE, 'utf8');
  const parsed = JSON.parse(raw) as DatabaseSchema;
  if (migrateLegacyDb(parsed)) {
    saveDb(parsed);
  }
  return parsed;
}

function saveDb(db: DatabaseSchema): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmp, DB_FILE);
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
    assignedSubjectIds: acc.assignedSubjectIds,
    status: acc.status,
    createdAt: acc.createdAt,
    updatedAt: acc.updatedAt,
  };
}

function appendAudit(
  db: DatabaseSchema,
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

function recalculateSubjectInDb(db: DatabaseSchema, subjectId: string): SubjectConfig | null {
  const idx = db.subjects.findIndex((s) => s.id === subjectId);
  if (idx === -1) return null;
  const sub = db.subjects[idx];
  const semId = resolveSubjectSemesterId(sub);
  const semStudents = db.students.filter((stu) => resolveStudentSemesterId(stu) === semId);
  const qps = db.questionPapersBySubject[subjectId] ?? [];
  const marks = db.marksBySubject[subjectId] ?? [];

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

function getSemesterScopedWorkspace(db: DatabaseSchema, semId: SemesterId) {
  const students = db.students
    .filter((s) => resolveStudentSemesterId(s) === semId)
    .sort((a, b) => a.serialNo - b.serialNo);
  const subjects = db.subjects.filter((s) => resolveSubjectSemesterId(s) === semId);
  const subjectIds = new Set(subjects.map((s) => s.id));
  const questionPapersBySubject: Record<string, QuestionPaper[]> = {};
  const marksBySubject: Record<string, StudentMarkRecord[]> = {};
  for (const sid of subjectIds) {
    questionPapersBySubject[sid] = db.questionPapersBySubject[sid] ?? [];
    marksBySubject[sid] = db.marksBySubject[sid] ?? [];
  }
  const users = db.accounts.filter((a) => resolveUserSemesterId(a) === semId).map(sanitizeUser);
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

interface AuthedRequest extends Request {
  currentUser?: UserProfile;
}

let db = loadDb();

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  const requireAuth = (req: AuthedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verified = token ? verifyToken(token) : null;
    if (!verified) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const account = db.accounts.find((a) => a.uid === verified.uid);
    if (!account || account.status !== 'ACTIVE') {
      res.status(403).json({ error: 'Account inactive or not found.' });
      return;
    }
    req.currentUser = account;
    next();
  };

  // --- Auth Routes ---
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/auth/accounts', (_req, res) => {
    const list: LoginAccountSummary[] = db.accounts
      .filter((a) => a.status === 'ACTIVE')
      .map((a) => ({
        uid: a.uid,
        username: a.username,
        email: a.email,
        displayName: a.displayName,
        role: a.role,
        semesterId: resolveUserSemesterId(a),
        assignedSubjectIds: a.assignedSubjectIds,
        status: a.status,
      }));
    res.json({ accounts: list });
  });

  app.post('/api/auth/login', (req, res) => {
    const { identifier } = req.body as {
      identifier?: string;
    };
    if (!identifier || !identifier.trim()) {
      res.status(400).json({ error: 'Account username, subject code, or email is required.' });
      return;
    }
    const key = identifier.trim().toLowerCase();
    const acc = db.accounts.find(
      (a) =>
        a.uid.toLowerCase() === key ||
        a.username.toLowerCase() === key ||
        a.email.toLowerCase() === key ||
        a.assignedSubjectIds.some((sid) => sid.toLowerCase() === key)
    );
    if (!acc || acc.status !== 'ACTIVE') {
      res.status(404).json({ error: 'Account not found or inactive.' });
      return;
    }

    const token = signToken(acc.uid);
    res.json({ token, user: sanitizeUser(acc) });
  });

  // --- Workspace Bootstrap (Scoped to User's Semester) ---
  app.get('/api/bootstrap', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const semId = resolveUserSemesterId(user);
    const scoped = getSemesterScopedWorkspace(db, semId);
    res.json({
      user: sanitizeUser(user),
      settings: scoped.settings,
      students: scoped.students,
      subjects: scoped.subjects,
      questionPapersBySubject: scoped.questionPapersBySubject,
      marksBySubject: scoped.marksBySubject,
      users: user.role === 'ADMIN' ? scoped.users : [],
      auditLogs:
        user.role === 'ADMIN'
          ? db.auditLogs
              .filter((l) => !l.subjectId || scoped.subjectIds.has(l.subjectId))
              .slice(0, 200)
          : [],
    });
  });

  // --- Marks Update (Only Admin or Assigned Subject Teacher) ---
  app.put(
    '/api/subjects/:subjectId/marks',
    requireAuth,
    (req: AuthedRequest, res) => {
      const user = req.currentUser!;
      const { subjectId } = req.params;
      const canEdit =
        user.role === 'ADMIN' || user.assignedSubjectIds.includes(subjectId);

      if (!canEdit) {
        res.status(403).json({
          error: `Permission denied: ${user.displayName} can view ${subjectId}, but may only edit marks for assigned subject(s).`,
        });
        return;
      }

      const { records, summaryDetail } = req.body as {
        records: StudentMarkRecord[];
        summaryDetail?: string;
      };
      if (!Array.isArray(records)) {
        res.status(400).json({ error: 'Invalid marks payload.' });
        return;
      }

      const subject = db.subjects.find((s) => s.id === subjectId);
      if (!subject) {
        res.status(404).json({ error: 'Subject not found.' });
        return;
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
      const updatedSubject = recalculateSubjectInDb(db, subjectId);
      appendAudit(
        db,
        user,
        'UPDATE_MARKS',
        'StudentMark',
        subjectId,
        summaryDetail || `Updated ${records.length} student mark(s) in ${subject.code}.`,
        subjectId
      );
      saveDb(db);

      res.json({
        marks: db.marksBySubject[subjectId],
        subject: updatedSubject,
      });
    }
  );

  // --- Question Paper & Auto-Derived Mapping Update ---
  app.put(
    '/api/subjects/:subjectId/question-papers/:assessmentId',
    requireAuth,
    (req: AuthedRequest, res) => {
      const user = req.currentUser!;
      const { subjectId, assessmentId } = req.params;
      const canEdit =
        user.role === 'ADMIN' || user.assignedSubjectIds.includes(subjectId);

      if (!canEdit) {
        res.status(403).json({
          error: `Permission denied: only the assigned subject teacher or Admin can modify ${subjectId} question papers.`,
        });
        return;
      }

      const qp = req.body as QuestionPaper;
      if (!qp || qp.assessmentId !== assessmentId || !Array.isArray(qp.questions)) {
        res.status(400).json({ error: 'Invalid question paper payload.' });
        return;
      }

      const now = new Date().toISOString();
      const updatedQp: QuestionPaper = {
        ...qp,
        updatedByUid: user.uid,
        updatedByName: user.displayName,
        updatedAt: now,
      };

      const prevList = db.questionPapersBySubject[subjectId] ?? [];
      const exists = prevList.some((item) => item.assessmentId === assessmentId);
      db.questionPapersBySubject[subjectId] = exists
        ? prevList.map((item) => (item.assessmentId === assessmentId ? updatedQp : item))
        : [...prevList, updatedQp];

      const subTarget = db.subjects.find((s) => s.id === subjectId);
      if (subTarget) {
        subTarget.autoMapFromQuestions = true;
      }
      const asmTarget = subTarget?.assessments.find((a) => a.id === assessmentId);
      if (asmTarget) {
        const distinctCos = Array.from(
          new Set(
            updatedQp.questions.flatMap((q) =>
              q.coAllocations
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
      appendAudit(
        db,
        user,
        'UPDATE_QUESTION_PAPER',
        'QuestionPaper',
        `${subjectId}/${assessmentId}`,
        `Updated question paper & auto-derived CO–PO/PSO mapping for ${updatedQp.assessmentName}.`,
        subjectId
      );
      saveDb(db);

      res.json({
        questionPapers: db.questionPapersBySubject[subjectId],
        subject: updatedSubject,
      });
    }
  );

  // --- Subject Config & Matrix Update ---
  app.put('/api/subjects/:subjectId', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const { subjectId } = req.params;
    const canEdit =
      user.role === 'ADMIN' || user.assignedSubjectIds.includes(subjectId);

    if (!canEdit) {
      res.status(403).json({
        error: `Permission denied: ${subjectId} is read-only for your account.`,
      });
      return;
    }

    const idx = db.subjects.findIndex((s) => s.id === subjectId);
    if (idx === -1) {
      res.status(404).json({ error: 'Subject not found.' });
      return;
    }

    const incoming = req.body.subject as SubjectConfig;
    const summary = (req.body.summary as string) || `Updated configuration for ${subjectId}.`;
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
    const updatedSubject = recalculateSubjectInDb(db, subjectId);
    appendAudit(
      db,
      user,
      'UPDATE_SUBJECT_CONFIG',
      'Subject',
      subjectId,
      `${summary} (v${merged.configVersion})`,
      subjectId
    );
    saveDb(db);

    res.json({ subject: updatedSubject });
  });

  // --- Admin Student Management ---
  app.put('/api/students/:studentId', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (user.role !== 'ADMIN') {
      res.status(403).json({ error: 'Only Admin – Class Teacher can edit student records.' });
      return;
    }

    const semId = resolveUserSemesterId(user);
    const { studentId } = req.params;
    const { student, isNew } = req.body as { student: Student; isNew: boolean };
    const now = new Date().toISOString();
    const finalId =
      isNew && semId === 'SEM7' && !studentId.startsWith('sem7_')
        ? `sem7_${studentId}`
        : studentId;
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
    saveDb(db);
    const scoped = getSemesterScopedWorkspace(db, semId);
    res.json({ students: scoped.students, subjects: scoped.subjects });
  });

  app.post('/api/students/import', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (user.role !== 'ADMIN') {
      res.status(403).json({ error: 'Only Admin can import student lists.' });
      return;
    }
    const semId = resolveUserSemesterId(user);
    const { students } = req.body as { students: Student[] };
    if (!Array.isArray(students)) {
      res.status(400).json({ error: 'Invalid students array.' });
      return;
    }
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
    saveDb(db);
    const scoped = getSemesterScopedWorkspace(db, semId);
    res.json({ students: scoped.students });
  });

  // --- Admin Teacher Assignment Management ---
  app.post('/api/teachers', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (user.role !== 'ADMIN') {
      res.status(403).json({ error: 'Only Admin can manage teacher accounts.' });
      return;
    }
    const {
      uid,
      email,
      username,
      displayName,
      department,
      assignedSubjectIds,
      status,
    } = req.body as {
      uid?: string;
      email: string;
      username?: string;
      displayName: string;
      department?: string;
      assignedSubjectIds: string[];
      status: 'ACTIVE' | 'INACTIVE';
    };

    const semId = resolveUserSemesterId(user);
    const normalizedEmail = email.trim().toLowerCase();
    const normUsername =
      (username || normalizedEmail.split('@')[0]).trim().toLowerCase();
    const now = new Date().toISOString();

    let acc = db.accounts.find(
      (a) =>
        (uid && a.uid === uid) ||
        a.email.toLowerCase() === normalizedEmail
    );

    if (!acc) {
      acc = {
        uid: `teacher_${Date.now().toString(36)}`,
        username: normUsername,
        email: normalizedEmail,
        displayName: displayName.trim(),
        role: 'TEACHER',
        semesterId: semId,
        department: department?.trim() || 'Computer Science & Engineering',
        assignedSubjectIds,
        status,
        createdAt: now,
        updatedAt: now,
      };
      db.accounts.push(acc);
    } else {
      acc.username = normUsername;
      acc.email = normalizedEmail;
      acc.displayName = displayName.trim();
      acc.semesterId = acc.semesterId ?? semId;
      acc.department = department?.trim() || acc.department;
      acc.assignedSubjectIds = assignedSubjectIds;
      acc.status = status;
      acc.updatedAt = now;
    }

    // Update subject assignments
    for (const sub of db.subjects) {
      if (assignedSubjectIds.includes(sub.id)) {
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
      `Updated faculty ${acc.displayName} (${acc.email}) assigned to: ${assignedSubjectIds.join(', ') || 'None'}.`
    );
    saveDb(db);

    const scoped = getSemesterScopedWorkspace(db, semId);
    res.json({
      users: scoped.users,
      subjects: scoped.subjects,
    });
  });

  app.put('/api/settings', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (user.role !== 'ADMIN') {
      res.status(403).json({ error: 'Only Admin can update institutional settings.' });
      return;
    }
    const next = req.body as Omit<SystemSettings, 'id'>;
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
    saveDb(db);
    res.json({ settings: db.settings });
  });

  // Vite or Static Hosting
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SEA College OBE Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
