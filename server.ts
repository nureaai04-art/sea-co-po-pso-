import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { buildMasterStudentSeeds } from './src/data/masterStudents.ts';
import {
  buildDefaultSubjects,
  buildStandard100MarkSeeQuestions,
  DEFAULT_THRESHOLDS,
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

function createInitialDb(): DatabaseSchema {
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

  // Sync subject assignedTeacher fields with accounts
  for (const sub of subjects) {
    const acc = accounts.find((a) => a.assignedSubjectIds.includes(sub.id));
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

function migrateLegacyDb(db: DatabaseSchema): boolean {
  let changed = false;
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
  const qps = db.questionPapersBySubject[subjectId] ?? [];
  const marks = db.marksBySubject[subjectId] ?? [];

  if (sub.autoMapFromQuestions) {
    const derived = deriveCoPoPsoFromQuestions(sub, qps);
    sub.coPoMatrix = derived.coPoMatrix;
    sub.coPsoMatrix = derived.coPsoMatrix;
  }

  const calc = computeSubjectAttainment(sub, db.students, qps, marks);
  sub.marksStatus = calc.marksStatus;
  sub.coStatus = calc.coStatus;
  sub.poStatus = calc.poStatus;
  sub.psoStatus = calc.psoStatus;
  sub.lastCalculatedAt = calc.calculatedAt;
  sub.updatedAt = new Date().toISOString();
  db.subjects[idx] = sub;
  return sub;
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

  // --- Workspace Bootstrap (Viewable by Admin and All Teachers) ---
  app.get('/api/bootstrap', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    res.json({
      user: sanitizeUser(user),
      settings: db.settings,
      students: db.students,
      subjects: db.subjects,
      questionPapersBySubject: db.questionPapersBySubject,
      marksBySubject: db.marksBySubject,
      users: user.role === 'ADMIN' ? db.accounts.map(sanitizeUser) : [],
      auditLogs: user.role === 'ADMIN' ? db.auditLogs.slice(0, 200) : [],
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

    const { studentId } = req.params;
    const { student, isNew } = req.body as { student: Student; isNew: boolean };
    const now = new Date().toISOString();
    const clean: Student = {
      ...student,
      id: studentId,
      usn: student.usn?.trim() ? student.usn.trim().toUpperCase() : null,
      quota: student.quota?.trim() ? student.quota.trim() : null,
      contact: student.contact?.trim() ? student.contact.trim() : null,
      createdAt: isNew ? now : student.createdAt || now,
      updatedAt: now,
    };

    const idx = db.students.findIndex((s) => s.id === studentId);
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
      studentId,
      `${isNew ? 'Added' : 'Updated'} #${clean.serialNo} ${clean.name} (${clean.status}).`,
      null,
      studentId
    );
    saveDb(db);
    res.json({ students: db.students, subjects: db.subjects });
  });

  app.post('/api/students/import', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (user.role !== 'ADMIN') {
      res.status(403).json({ error: 'Only Admin can import student lists.' });
      return;
    }
    const { students } = req.body as { students: Student[] };
    if (!Array.isArray(students)) {
      res.status(400).json({ error: 'Invalid students array.' });
      return;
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
    saveDb(db);
    res.json({ students: db.students });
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

    res.json({
      users: db.accounts.map(sanitizeUser),
      subjects: db.subjects,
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
