import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Unsubscribe,
  type User as FirebaseAuthUser,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import {
  buildAllStudentSeeds,
  buildSem7StudentSeeds,
  resolveStudentSemesterId,
} from '../data/masterStudents';
import {
  buildDefaultSubjects,
  buildSem7Subjects,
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
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import { logInfo, logWarn } from './logger';
import type {
  AuditLogEntry,
  QuestionPaper,
  StorageFileRecord,
  Student,
  StudentMarkRecord,
  SubjectConfig,
  SystemSettings,
  UserProfile,
} from '../types/academic';

export function toValidFirestoreId(raw: string, prefix = 'doc'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_');
  const trimmed = cleaned.slice(0, 120);
  if (trimmed.length > 0) return trimmed;
  return `${prefix}_${Date.now()}`;
}

function isRemovedCourse(sub: { id?: string; code?: string } | null | undefined): boolean {
  return sub?.id === '1BAIL307A' || sub?.code === '1BAIL307A';
}

function sanitizeLoadedSubject(sub: SubjectConfig): SubjectConfig {
  return {
    ...sub,
    semesterId: resolveSubjectSemesterId(sub),
    autoMapFromQuestions: sub.autoMapFromQuestions !== false,
    assessments: (Array.isArray(sub.assessments) ? sub.assessments : []).filter(
      (a) => !isExcludedAssessment(a)
    ),
  };
}

function hydrateLoadedStudent(id: string, data: Omit<Student, 'id'>): Student {
  const base: Student = {
    ...data,
    id,
    section: normalizeStudentSection(data.section, data.serialNo),
  };
  return {
    ...base,
    semesterId: resolveStudentSemesterId(base),
  };
}

function clipOptStr(val: string | null | undefined, maxLen: number): string | null {
  if (val === undefined || val === null) return null;
  const s = String(val).trim();
  return s ? s.slice(0, maxLen) : null;
}

function clipReqStr(val: string | null | undefined, fallback: string, maxLen: number): string {
  const s = (val ?? '').trim() || fallback;
  return s.slice(0, maxLen);
}

function stripUndefinedDeep<T>(value: T): T {
  if (value === undefined) return null as unknown as T;
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v !== undefined) {
      out[k] = stripUndefinedDeep(v);
    }
  }
  return out as T;
}

// --- Blueprint-Aligned Firestore Serializers ---

function serializeUserDoc(u: UserProfile, inviteId?: string | null): DocumentData {
  const base: DocumentData = {
    uid: toValidFirestoreId(u.uid, 'uid'),
    username: clipOptStr(u.username, 64),
    email: clipReqStr(u.email.toLowerCase(), 'unknown@seacet.edu.in', 200),
    displayName: clipReqStr(u.displayName, 'Faculty Member', 120),
    role: u.role === 'ADMIN' ? 'ADMIN' : 'TEACHER',
    department: clipOptStr(u.department ?? 'Computer Science & Engineering', 120),
    assignedSubjectIds: Array.isArray(u.assignedSubjectIds)
      ? u.assignedSubjectIds.slice(0, 20)
      : [],
    status: u.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
    createdAt: clipReqStr(u.createdAt, new Date().toISOString(), 64),
    updatedAt: clipReqStr(u.updatedAt, new Date().toISOString(), 64),
  };
  if (inviteId) {
    base.inviteId = toValidFirestoreId(inviteId, 'inv');
  }
  return base;
}

function serializeStudentDoc(s: Student): DocumentData {
  return {
    serialNo: Number(s.serialNo) || 1,
    usn: clipOptStr(s.usn ? s.usn.toUpperCase() : null, 32),
    name: clipReqStr(s.name, 'Student', 160),
    section: normalizeStudentSection(s.section, s.serialNo),
    quota: clipOptStr(s.quota, 40),
    contact: clipOptStr(s.contact, 30),
    status: s.status === 'INACTIVE' || s.status === 'ARCHIVED' ? s.status : 'ACTIVE',
    sourceNote: clipOptStr(s.sourceNote, 200),
    createdAt: clipReqStr(s.createdAt, new Date().toISOString(), 64),
    updatedAt: clipReqStr(s.updatedAt, new Date().toISOString(), 64),
  };
}

function serializeSubjectDoc(sub: SubjectConfig): DocumentData {
  return stripUndefinedDeep({
    id: toValidFirestoreId(sub.id, 'sub'),
    code: clipReqStr(sub.code, sub.id, 24),
    name: clipReqStr(sub.name, sub.code, 180),
    semester: clipReqStr(sub.semester, '3rd Semester', 20),
    academicYear: clipReqStr(sub.academicYear, '2026-27 (ODD)', 24),
    credits: Number(sub.credits ?? 3),
    type: sub.type ?? 'THEORY',
    poFramework: sub.poFramework ?? 'GAPC_V4_11',
    studentGroup: clipOptStr(sub.studentGroup, 40),
    assignedTeacherUid: clipOptStr(sub.assignedTeacherUid, 128),
    assignedTeacherEmail: clipOptStr(sub.assignedTeacherEmail?.toLowerCase(), 200),
    assignedTeacherName: clipOptStr(sub.assignedTeacherName, 120),
    autoMapFromQuestions: Boolean(sub.autoMapFromQuestions ?? true),
    cos: Array.isArray(sub.cos) ? sub.cos.slice(0, 12) : [],
    assessments: Array.isArray(sub.assessments) ? sub.assessments.slice(0, 16) : [],
    psos: Array.isArray(sub.psos) ? sub.psos.slice(0, 8) : [],
    coPoMatrix: sub.coPoMatrix ?? {},
    coPsoMatrix: sub.coPsoMatrix ?? {},
    indirectSurveyScores: sub.indirectSurveyScores ?? {},
    weights: sub.weights,
    thresholds: sub.thresholds,
    configWarnings: Array.isArray(sub.configWarnings) ? sub.configWarnings : [],
    mappingApproved: Boolean(sub.mappingApproved),
    configVersion: Math.max(1, Number(sub.configVersion || 1)),
    marksStatus: sub.marksStatus ?? 'Not Started',
    coStatus: sub.coStatus ?? 'Not Started',
    poStatus: sub.poStatus ?? 'Mapping Pending',
    psoStatus: sub.psoStatus ?? 'Mapping Pending',
    lastCalculatedAt: clipOptStr(sub.lastCalculatedAt, 64),
    updatedAt: clipReqStr(sub.updatedAt, new Date().toISOString(), 64),
  });
}

function serializeQuestionPaperDoc(qp: QuestionPaper): DocumentData {
  return stripUndefinedDeep({
    assessmentId: toValidFirestoreId(qp.assessmentId, 'asm'),
    assessmentName: clipReqStr(qp.assessmentName, qp.assessmentId, 120),
    questions: Array.isArray(qp.questions) ? qp.questions.slice(0, 60) : [],
    updatedByUid: clipOptStr(qp.updatedByUid, 128),
    updatedByName: clipOptStr(qp.updatedByName, 120),
    updatedAt: clipReqStr(qp.updatedAt, new Date().toISOString(), 64),
  });
}

function serializeStudentMarkDoc(rec: StudentMarkRecord): DocumentData {
  return stripUndefinedDeep({
    studentId: toValidFirestoreId(rec.studentId, 'stu'),
    assessmentId: toValidFirestoreId(rec.assessmentId, 'asm'),
    status: rec.status === 'ABSENT' || rec.status === 'ENTERED' ? rec.status : 'NOT_ENTERED',
    chosenPair: clipOptStr(rec.chosenPair, 16),
    seeModuleChoices: rec.seeModuleChoices ?? null,
    rawTotal:
      rec.rawTotal === null || rec.rawTotal === undefined ? null : Number(rec.rawTotal),
    scaledTotal:
      rec.scaledTotal === null || rec.scaledTotal === undefined ? null : Number(rec.scaledTotal),
    questionMarks: rec.questionMarks ?? {},
    rubricScores: rec.rubricScores ?? {},
    updatedByUid: clipOptStr(rec.updatedByUid, 128),
    updatedByName: clipOptStr(rec.updatedByName, 120),
    updatedAt: clipReqStr(rec.updatedAt, new Date().toISOString(), 64),
  });
}

function serializeSettingsDoc(s: Omit<SystemSettings, 'id'>): DocumentData {
  return stripUndefinedDeep({
    collegeName: clipReqStr(s.collegeName, 'SEA College of Engineering and Technology', 160),
    department: clipReqStr(s.department, 'Computer Science & Engineering', 160),
    academicYear: clipReqStr(s.academicYear, '2026-27 (ODD)', 40),
    semesterLabel: clipOptStr(s.semesterLabel, 120),
    defaultThresholds: s.defaultThresholds ?? { ...DEFAULT_THRESHOLDS },
    updatedByUid: clipOptStr(s.updatedByUid, 128),
    updatedAt: clipReqStr(s.updatedAt, new Date().toISOString(), 64),
  });
}

function serializeAuditLogDoc(entry: Omit<AuditLogEntry, 'id'>): DocumentData {
  return {
    actorUid: toValidFirestoreId(entry.actorUid, 'uid'),
    actorEmail: clipReqStr(entry.actorEmail, 'unknown@seacet.edu.in', 200),
    actorName: clipReqStr(entry.actorName, 'User', 120),
    action: clipReqStr(entry.action, 'ACTION', 80),
    entityType: clipReqStr(entry.entityType, 'Entity', 60),
    entityId: clipReqStr(entry.entityId, 'doc', 128),
    subjectId: clipOptStr(entry.subjectId, 64),
    studentId: clipOptStr(entry.studentId, 64),
    details: clipReqStr(entry.details, 'Updated record.', 1000),
    createdAt: clipReqStr(entry.createdAt, new Date().toISOString(), 64),
  };
}

async function commitBatchChunks(
  ops: Array<{ ref: ReturnType<typeof doc>; data: DocumentData }>
): Promise<void> {
  if (!db) throw new Error('Firestore is not initialized.');
  const CHUNK = 350;
  for (let i = 0; i < ops.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + CHUNK)) {
      batch.set(op.ref, op.data);
    }
    await batch.commit();
  }
}

async function writeAuditEntry(
  actor: UserProfile,
  action: string,
  entityType: string,
  entityId: string,
  details: string,
  subjectId?: string | null,
  studentId?: string | null
): Promise<void> {
  if (!db || !auth?.currentUser) return;
  const logId = toValidFirestoreId(
    `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    'log'
  );
  const path = `auditLogs/${logId}`;
  try {
    await setDoc(
      doc(db, 'auditLogs', logId),
      serializeAuditLogDoc({
        actorUid: auth.currentUser.uid,
        actorEmail: actor.email || auth.currentUser.email || 'unknown@seacet.edu.in',
        actorName: actor.displayName,
        action,
        entityType,
        entityId,
        subjectId: subjectId ?? null,
        studentId: studentId ?? null,
        details,
        createdAt: new Date().toISOString(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// --- Auth & Admin Bootstrap ---

export async function signInWithGoogleFirebase(): Promise<UserProfile> {
  if (!auth || !db) {
    throw new Error('Firebase Auth or Firestore is not initialized in this environment.');
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  return resolveFirebaseUserProfile(cred.user);
}

export async function signOutFirebase(): Promise<void> {
  if (!auth) return;
  await signOut(auth);
}

export function listenFirebaseAuthState(
  cb: (user: FirebaseAuthUser | null) => void
): Unsubscribe {
  if (!auth) return () => {};
  return onAuthStateChanged(auth, cb);
}

export async function resolveFirebaseUserProfile(
  fbUser: FirebaseAuthUser
): Promise<UserProfile> {
  if (!db) throw new Error('Firestore is not initialized.');
  if (!fbUser.email || !fbUser.emailVerified) {
    await signOut(auth!).catch(() => {});
    throw new Error('A verified Google email account is required to access Firebase Database & Storage.');
  }

  const email = fbUser.email.toLowerCase();
  const uid = toValidFirestoreId(fbUser.uid, 'uid');
  const now = new Date().toISOString();

  // 1. Check Admin privileges
  let isAdminUser = email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
  if (!isAdminUser) {
    try {
      const adminSnap = await getDoc(doc(db, 'admins', uid));
      isAdminUser = adminSnap.exists();
    } catch (err) {
      // Non-admin teachers won't necessarily trigger an error on their own /admins/{uid},
      // unless rules deny; handle cleanly
      logWarn('FirebaseAuth', 'Admin marker lookup check returned non-admin.', {
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  if (isAdminUser) {
    try {
      const adminRef = doc(db, 'admins', uid);
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, { uid, email, createdAt: now });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `admins/${uid}`);
    }

    let profile: UserProfile = {
      uid,
      username: email.split('@')[0],
      email,
      displayName: fbUser.displayName || 'Admin – Class Teacher',
      role: 'ADMIN',
      department: 'Computer Science & Engineering',
      assignedSubjectIds: [],
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    };

    try {
      const userRef = doc(db, 'users', uid);
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        const existing = userSnap.data() as Partial<UserProfile>;
        profile = {
          ...profile,
          ...existing,
          uid,
          role: 'ADMIN',
          status: 'ACTIVE',
          createdAt: existing.createdAt || now,
          updatedAt: now,
        };
      }
      await setDoc(userRef, serializeUserDoc(profile));
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
    }

    await ensureInitialFirestoreSeed(profile);
    return profile;
  }

  // 2. Check existing Teacher /users/{uid}
  try {
    const userSnap = await getDoc(doc(db, 'users', uid));
    if (userSnap.exists()) {
      const data = userSnap.data() as UserProfile;
      if (data.status !== 'ACTIVE') {
        await signOut(auth!).catch(() => {});
        throw new Error(`Account ${email} is currently marked ${data.status}. Contact Admin.`);
      }
      return {
        ...data,
        uid,
        assignedSubjectIds: Array.isArray(data.assignedSubjectIds)
          ? data.assignedSubjectIds
          : [],
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }

  // 3. Claim Teacher Invite by verified Google email
  try {
    const inviteQuery = query(
      collection(db, 'teacherInvites'),
      where('email', '==', email),
      limit(1)
    );
    const inviteSnaps = await getDocs(inviteQuery);
    if (!inviteSnaps.empty) {
      const inviteDoc = inviteSnaps.docs[0];
      const inv = inviteDoc.data() as {
        email: string;
        username?: string;
        displayName: string;
        department?: string;
        assignedSubjectIds?: string[];
        status: 'INVITED' | 'ACTIVE' | 'INACTIVE';
        createdAt: string;
      };
      if (inv.status === 'INACTIVE') {
        await signOut(auth!).catch(() => {});
        throw new Error(`Your faculty invite for ${email} is inactive.`);
      }

      const assignedIds = Array.isArray(inv.assignedSubjectIds) ? inv.assignedSubjectIds : [];
      const teacherProfile: UserProfile = {
        uid,
        username: inv.username || email.split('@')[0],
        email,
        displayName: inv.displayName || fbUser.displayName || email,
        role: 'TEACHER',
        department: inv.department || 'Computer Science & Engineering',
        assignedSubjectIds: assignedIds,
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      };

      await setDoc(doc(db, 'users', uid), serializeUserDoc(teacherProfile, inviteDoc.id));
      await updateDoc(doc(db, 'teacherInvites', inviteDoc.id), {
        claimedByUid: uid,
        status: 'ACTIVE',
        updatedAt: now,
      });

      return teacherProfile;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'teacherInvites');
  }

  await signOut(auth!).catch(() => {});
  throw new Error(
    `Google account ${email} is not yet authorized in Firestore. Ask the Admin (${BOOTSTRAPPED_ADMIN_EMAIL}) to add your email under Faculty & Assignments.`
  );
}

// --- One-time Database Seeding on Empty Firestore ---

async function ensureInitialFirestoreSeed(adminUser: UserProfile): Promise<void> {
  if (!db) return;
  try {
    const [settingsSnap, subjectsSnap, studentsSnap, sem7StuSnap, sem7SubSnap] = await Promise.all([
      getDoc(doc(db, 'settings', 'global')),
      getDocs(query(collection(db, 'subjects'), limit(1))),
      getDocs(query(collection(db, 'students'), limit(1))),
      getDoc(doc(db, 'students', 'sem7_stu_01')),
      getDoc(doc(db, 'subjects', 'BAI701')),
    ]);

    const now = new Date().toISOString();
    const ops: Array<{ ref: ReturnType<typeof doc>; data: DocumentData }> = [];

    if (!settingsSnap.exists()) {
      ops.push({
        ref: doc(db, 'settings', 'global'),
        data: serializeSettingsDoc({
          collegeName: 'SEA College of Engineering and Technology',
          department: 'Computer Science & Engineering (AI&DS)',
          academicYear: '2026-27 (ODD)',
          semesterLabel: '3rd Semester · Section D (Batch 1 & Batch 2)',
          defaultThresholds: { ...DEFAULT_THRESHOLDS },
          updatedByUid: adminUser.uid,
          updatedAt: now,
        }),
      });
    }

    if (studentsSnap.empty) {
      const seeds = buildAllStudentSeeds(now);
      for (const stu of seeds) {
        ops.push({
          ref: doc(db, 'students', toValidFirestoreId(stu.id, 'stu')),
          data: serializeStudentDoc(stu),
        });
      }
    } else if (!sem7StuSnap.exists()) {
      const sem7Seeds = buildSem7StudentSeeds(now);
      for (const stu of sem7Seeds) {
        ops.push({
          ref: doc(db, 'students', toValidFirestoreId(stu.id, 'stu')),
          data: serializeStudentDoc(stu),
        });
      }
    }

    if (subjectsSnap.empty) {
      const { subjects, questionPapersBySubject } = buildDefaultSubjects(now);
      for (const sub of subjects) {
        const subId = toValidFirestoreId(sub.id, 'sub');
        ops.push({
          ref: doc(db, 'subjects', subId),
          data: serializeSubjectDoc(sub),
        });
        for (const qp of questionPapersBySubject[sub.id] ?? []) {
          ops.push({
            ref: doc(db, 'subjects', subId, 'questionPapers', toValidFirestoreId(qp.assessmentId, 'asm')),
            data: serializeQuestionPaperDoc(qp),
          });
        }
      }
    } else if (!sem7SubSnap.exists()) {
      const { subjects, questionPapersBySubject } = buildSem7Subjects(now);
      for (const sub of subjects) {
        const subId = toValidFirestoreId(sub.id, 'sub');
        ops.push({
          ref: doc(db, 'subjects', subId),
          data: serializeSubjectDoc(sub),
        });
        for (const qp of questionPapersBySubject[sub.id] ?? []) {
          ops.push({
            ref: doc(db, 'subjects', subId, 'questionPapers', toValidFirestoreId(qp.assessmentId, 'asm')),
            data: serializeQuestionPaperDoc(qp),
          });
        }
      }
    }

    if (ops.length > 0) {
      logInfo('FirestoreSeed', 'Seeding initial institutional roster, subjects, and question papers to Firestore.', {
        documentsCount: ops.length,
      });
      await commitBatchChunks(ops);
      await writeAuditEntry(
        adminUser,
        'INITIALIZE_FIRESTORE_DB',
        'System',
        'global',
        `Seeded ${ops.length} initial institutional documents to Firestore database.`
      );
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'initial_seed');
  }
}

// --- Firestore Bootstrap & Queries ---

export async function firestoreFetchBootstrapData(user: UserProfile) {
  if (!db) throw new Error('Firestore is not initialized.');
  const firestore = db;

  let settings: SystemSettings = {
    id: 'global',
    collegeName: 'SEA College of Engineering and Technology',
    department: 'Computer Science & Engineering',
    academicYear: '2026-27 (ODD)',
    semesterLabel: '3rd Semester · Section D (Batch 1 & Batch 2)',
    defaultThresholds: { ...DEFAULT_THRESHOLDS },
    updatedByUid: user.uid,
    updatedAt: new Date().toISOString(),
  };

  try {
    const sSnap = await getDoc(doc(firestore, 'settings', 'global'));
    if (sSnap.exists()) {
      settings = { id: 'global', ...(sSnap.data() as Omit<SystemSettings, 'id'>) };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'settings/global');
  }

  const activeSemId = resolveUserSemesterId(user);

  let students: Student[] = [];
  try {
    const stuSnaps = await getDocs(collection(firestore, 'students'));
    students = stuSnaps.docs
      .map((d) => hydrateLoadedStudent(d.id, d.data() as Omit<Student, 'id'>))
      .filter((s) => resolveStudentSemesterId(s) === activeSemId)
      .sort((a, b) => a.serialNo - b.serialNo);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'students');
  }

  let subjects: SubjectConfig[] = [];
  try {
    const subSnaps = await getDocs(collection(firestore, 'subjects'));
    subjects = subSnaps.docs
      .map((d) => d.data() as SubjectConfig)
      .filter((s) => !isRemovedCourse(s))
      .map(sanitizeLoadedSubject)
      .filter((s) => resolveSubjectSemesterId(s) === activeSemId);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'subjects');
  }

  const questionPapersBySubject: Record<string, QuestionPaper[]> = {};
  const marksBySubject: Record<string, StudentMarkRecord[]> = {};

  await Promise.all(
    subjects.map(async (sub) => {
      try {
        const [qpSnaps, markSnaps] = await Promise.all([
          getDocs(collection(firestore, 'subjects', sub.id, 'questionPapers')),
          getDocs(collection(firestore, 'subjects', sub.id, 'marks')),
        ]);
        questionPapersBySubject[sub.id] = qpSnaps.docs.map((d) => d.data() as QuestionPaper);
        marksBySubject[sub.id] = markSnaps.docs.map((d) => ({
          ...(d.data() as Omit<StudentMarkRecord, 'id'>),
          id: d.id,
        }));
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, `subjects/${sub.id}/questionPapers|marks`);
      }
    })
  );

  let users: UserProfile[] = [];
  let auditLogs: AuditLogEntry[] = [];

  if (user.role === 'ADMIN') {
    try {
      const [userSnaps, inviteSnaps, logSnaps] = await Promise.all([
        getDocs(collection(db, 'users')),
        getDocs(collection(db, 'teacherInvites')),
        getDocs(query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(200))),
      ]);

      const activeUsers = userSnaps.docs.map((d) => d.data() as UserProfile);
      const userByEmail = new Map(activeUsers.map((u) => [u.email.toLowerCase(), u]));

      for (const invDoc of inviteSnaps.docs) {
        const inv = invDoc.data() as {
          email: string;
          username?: string;
          displayName: string;
          department?: string;
          assignedSubjectIds?: string[];
          status: 'INVITED' | 'ACTIVE' | 'INACTIVE';
          createdAt: string;
          updatedAt: string;
        };
        const em = inv.email.toLowerCase();
        if (!userByEmail.has(em)) {
          activeUsers.push({
            uid: `invite_${invDoc.id}`,
            username: inv.username || em.split('@')[0],
            email: em,
            displayName: inv.displayName,
            role: 'TEACHER',
            department: inv.department || 'Computer Science & Engineering',
            assignedSubjectIds: Array.isArray(inv.assignedSubjectIds)
              ? inv.assignedSubjectIds
              : [],
            status: inv.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
            createdAt: inv.createdAt,
            updatedAt: inv.updatedAt,
          });
        }
      }
      users = activeUsers;

      auditLogs = logSnaps.docs.map((d) => ({
        ...(d.data() as Omit<AuditLogEntry, 'id'>),
        id: d.id,
      }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'users|teacherInvites|auditLogs');
    }
  }

  let storageFiles: StorageFileRecord[] = [];
  try {
    const fileSnaps = await getDocs(
      query(collection(db, 'storageFiles'), orderBy('createdAt', 'desc'), limit(200))
    );
    storageFiles = fileSnaps.docs.map((d) => ({
      ...(d.data() as Omit<StorageFileRecord, 'id'>),
      id: d.id,
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'storageFiles');
  }

  return {
    user,
    settings,
    students,
    subjects,
    questionPapersBySubject,
    marksBySubject,
    users,
    auditLogs,
    storageFiles,
  };
}

// --- Real-time Subscriptions ---

export interface FirestoreLiveHandlers {
  onSettings: (settings: SystemSettings) => void;
  onStudents: (students: Student[]) => void;
  onSubjects: (subjects: SubjectConfig[]) => void;
  onStorageFiles: (files: StorageFileRecord[]) => void;
  onAuditLogs?: (logs: AuditLogEntry[]) => void;
}

export function subscribeFirestoreCore(
  user: UserProfile,
  handlers: FirestoreLiveHandlers
): () => void {
  if (!db) return () => {};
  const unsubs: Unsubscribe[] = [];

  unsubs.push(
    onSnapshot(
      doc(db, 'settings', 'global'),
      (snap) => {
        if (snap.exists()) {
          handlers.onSettings({
            id: 'global',
            ...(snap.data() as Omit<SystemSettings, 'id'>),
          });
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'settings/global')
    )
  );

  const activeSemId = resolveUserSemesterId(user);

  unsubs.push(
    onSnapshot(
      collection(db, 'students'),
      (snap) => {
        const list = snap.docs
          .map((d) => hydrateLoadedStudent(d.id, d.data() as Omit<Student, 'id'>))
          .filter((s) => resolveStudentSemesterId(s) === activeSemId)
          .sort((a, b) => a.serialNo - b.serialNo);
        handlers.onStudents(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'students')
    )
  );

  unsubs.push(
    onSnapshot(
      collection(db, 'subjects'),
      (snap) => {
        handlers.onSubjects(
          snap.docs
            .map((d) => d.data() as SubjectConfig)
            .filter((s) => !isRemovedCourse(s))
            .map(sanitizeLoadedSubject)
            .filter((s) => resolveSubjectSemesterId(s) === activeSemId)
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'subjects')
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'storageFiles'), orderBy('createdAt', 'desc'), limit(200)),
      (snap) => {
        handlers.onStorageFiles(
          snap.docs.map((d) => ({
            ...(d.data() as Omit<StorageFileRecord, 'id'>),
            id: d.id,
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'storageFiles')
    )
  );

  if (user.role === 'ADMIN' && handlers.onAuditLogs) {
    const onLogs = handlers.onAuditLogs;
    unsubs.push(
      onSnapshot(
        query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(200)),
        (snap) => {
          onLogs(
            snap.docs.map((d) => ({
              ...(d.data() as Omit<AuditLogEntry, 'id'>),
              id: d.id,
            }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'auditLogs')
      )
    );
  }

  return () => {
    for (const u of unsubs) u();
  };
}

export function subscribeFirestoreSubjectDetails(
  subjectId: string,
  onQuestionPapers: (qps: QuestionPaper[]) => void,
  onMarks: (marks: StudentMarkRecord[]) => void
): () => void {
  if (!db || !subjectId) return () => {};
  const safeSubId = toValidFirestoreId(subjectId, 'sub');
  const unsubQps = onSnapshot(
    collection(db, 'subjects', safeSubId, 'questionPapers'),
    (snap) => {
      onQuestionPapers(snap.docs.map((d) => d.data() as QuestionPaper));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `subjects/${safeSubId}/questionPapers`)
  );
  const unsubMarks = onSnapshot(
    collection(db, 'subjects', safeSubId, 'marks'),
    (snap) => {
      onMarks(
        snap.docs.map((d) => ({
          ...(d.data() as Omit<StudentMarkRecord, 'id'>),
          id: d.id,
        }))
      );
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `subjects/${safeSubId}/marks`)
  );
  return () => {
    unsubQps();
    unsubMarks();
  };
}

// --- Firestore Mutations & Attainment Snapshot Persistence ---

async function recalculateAndPersistSubject(
  user: UserProfile,
  subject: SubjectConfig,
  students: Student[],
  qps: QuestionPaper[],
  marks: StudentMarkRecord[],
  existingSubject?: SubjectConfig
): Promise<SubjectConfig> {
  if (!db) throw new Error('Firestore is not initialized.');
  const sub = sanitizeLoadedSubject(subject);
  if (sub.autoMapFromQuestions !== false) {
    const derived = deriveCoPoPsoFromQuestions(sub, qps);
    sub.coPoMatrix = derived.coPoMatrix;
    sub.coPsoMatrix = derived.coPsoMatrix;
  }

  const calc = computeSubjectAttainment(sub, students, qps, marks);
  sub.marksStatus = calc.marksStatus;
  sub.coStatus = calc.coStatus;
  sub.poStatus = calc.poStatus;
  sub.psoStatus = calc.psoStatus;
  sub.lastCalculatedAt = calc.calculatedAt;
  sub.updatedAt = new Date().toISOString();

  const safeSubId = toValidFirestoreId(sub.id, 'sub');
  const subRef = doc(db, 'subjects', safeSubId);

  try {
    if (user.role === 'ADMIN' || !existingSubject) {
      await setDoc(subRef, serializeSubjectDoc(sub));
    } else {
      // Strictly honor Tier 2 allowed update keys in firestore.rules
      await updateDoc(
        subRef,
        stripUndefinedDeep({
          cos: sub.cos,
          assessments: sub.assessments,
          poFramework: sub.poFramework ?? 'GAPC_V4_11',
          autoMapFromQuestions: Boolean(sub.autoMapFromQuestions ?? true),
          coPoMatrix: sub.coPoMatrix,
          coPsoMatrix: sub.coPsoMatrix,
          indirectSurveyScores: sub.indirectSurveyScores ?? {},
          thresholds: sub.thresholds,
          configWarnings: sub.configWarnings ?? [],
          mappingApproved: Boolean(sub.mappingApproved),
          configVersion: sub.configVersion,
          marksStatus: sub.marksStatus,
          coStatus: sub.coStatus,
          poStatus: sub.poStatus,
          psoStatus: sub.psoStatus,
          lastCalculatedAt: sub.lastCalculatedAt ?? null,
          updatedAt: sub.updatedAt,
        })
      );
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `subjects/${safeSubId}`);
  }

  try {
    await setDoc(
      doc(db, 'subjects', safeSubId, 'attainment', 'latest'),
      stripUndefinedDeep({
        subjectId: safeSubId,
        configVersion: Math.max(1, Number(sub.configVersion || 1)),
        questionResults: calc.questionResults,
        coResults: calc.coResults,
        finalCoResults: calc.coResults.map((c) => ({
          coCode: c.coCode,
          finalCoLevel: c.finalCoLevel,
        })),
        poResults: calc.poResults,
        psoResults: calc.psoResults,
        calculatedByUid: user.uid,
        calculatedByName: clipReqStr(user.displayName, 'Faculty', 120),
        calculatedAt: calc.calculatedAt,
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `subjects/${safeSubId}/attainment/latest`);
  }

  return sub;
}

async function fetchStudentsAndSubjectContext(subjectId: string) {
  if (!db) throw new Error('Firestore is not initialized.');
  const safeSubId = toValidFirestoreId(subjectId, 'sub');
  const [stuSnaps, subSnap, qpSnaps, markSnaps] = await Promise.all([
    getDocs(collection(db, 'students')),
    getDoc(doc(db, 'subjects', safeSubId)),
    getDocs(collection(db, 'subjects', safeSubId, 'questionPapers')),
    getDocs(collection(db, 'subjects', safeSubId, 'marks')),
  ]);
  if (!subSnap.exists()) {
    throw new Error(`Subject ${subjectId} not found in Firestore.`);
  }
  const subject = sanitizeLoadedSubject(subSnap.data() as SubjectConfig);
  const subSemId = resolveSubjectSemesterId(subject);
  const students: Student[] = stuSnaps.docs
    .map((d) => hydrateLoadedStudent(d.id, d.data() as Omit<Student, 'id'>))
    .filter((s) => resolveStudentSemesterId(s) === subSemId)
    .sort((a, b) => a.serialNo - b.serialNo);
  const qps = qpSnaps.docs.map((d) => d.data() as QuestionPaper);
  const marks: StudentMarkRecord[] = markSnaps.docs.map((d) => ({
    ...(d.data() as Omit<StudentMarkRecord, 'id'>),
    id: d.id,
  }));
  return { students, subject, qps, marks, safeSubId };
}

export async function firestoreSaveMarks(
  user: UserProfile,
  subjectId: string,
  records: StudentMarkRecord[],
  summaryDetail: string
): Promise<{ marks: StudentMarkRecord[]; subject: SubjectConfig }> {
  if (!db) throw new Error('Firestore is not initialized.');
  const safeSubId = toValidFirestoreId(subjectId, 'sub');
  const now = new Date().toISOString();

  const ops = records.map((rec) => {
    const docId = toValidFirestoreId(rec.id || `${rec.studentId}__${rec.assessmentId}`, 'mark');
    return {
      ref: doc(db!, 'subjects', safeSubId, 'marks', docId),
      data: serializeStudentMarkDoc({
        ...rec,
        updatedByUid: user.uid,
        updatedByName: user.displayName,
        updatedAt: now,
      }),
    };
  });

  try {
    await commitBatchChunks(ops);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `subjects/${safeSubId}/marks`);
  }

  const ctx = await fetchStudentsAndSubjectContext(safeSubId);
  const updatedSubject = await recalculateAndPersistSubject(
    user,
    ctx.subject,
    ctx.students,
    ctx.qps,
    ctx.marks,
    ctx.subject
  );

  await writeAuditEntry(
    user,
    'UPDATE_MARKS',
    'StudentMark',
    safeSubId,
    summaryDetail || `Updated ${records.length} student mark(s) in ${ctx.subject.code}.`,
    safeSubId
  );

  return { marks: ctx.marks, subject: updatedSubject };
}

export async function firestoreSaveQuestionPaper(
  user: UserProfile,
  subjectId: string,
  qp: QuestionPaper
): Promise<{ questionPapers: QuestionPaper[]; subject: SubjectConfig }> {
  if (!db) throw new Error('Firestore is not initialized.');
  const safeSubId = toValidFirestoreId(subjectId, 'sub');
  const safeAsmId = toValidFirestoreId(qp.assessmentId, 'asm');
  const now = new Date().toISOString();

  const updatedQp: QuestionPaper = {
    ...qp,
    updatedByUid: user.uid,
    updatedByName: user.displayName,
    updatedAt: now,
  };

  try {
    await setDoc(
      doc(db, 'subjects', safeSubId, 'questionPapers', safeAsmId),
      serializeQuestionPaperDoc(updatedQp)
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `subjects/${safeSubId}/questionPapers/${safeAsmId}`);
  }

  const ctx = await fetchStudentsAndSubjectContext(safeSubId);
  const nextSub = {
    ...ctx.subject,
    autoMapFromQuestions: true,
    assessments: [...ctx.subject.assessments],
  };
  const asmTarget = nextSub.assessments.find((a) => a.id === qp.assessmentId);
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

  const updatedSubject = await recalculateAndPersistSubject(
    user,
    nextSub,
    ctx.students,
    ctx.qps,
    ctx.marks,
    ctx.subject
  );

  await writeAuditEntry(
    user,
    'UPDATE_QUESTION_PAPER',
    'QuestionPaper',
    `${safeSubId}_${safeAsmId}`,
    `Updated question paper & CO–PO/PSO mapping for ${updatedQp.assessmentName}.`,
    safeSubId
  );

  return { questionPapers: ctx.qps, subject: updatedSubject };
}

export async function firestoreSaveSubjectConfig(
  user: UserProfile,
  incoming: SubjectConfig,
  summary: string
): Promise<{ subject: SubjectConfig }> {
  if (!db) throw new Error('Firestore is not initialized.');
  const ctx = await fetchStudentsAndSubjectContext(incoming.id);
  const now = new Date().toISOString();

  const merged: SubjectConfig =
    user.role === 'ADMIN'
      ? {
          ...incoming,
          configVersion: (ctx.subject.configVersion || 1) + 1,
          updatedAt: now,
        }
      : {
          ...ctx.subject,
          cos: incoming.cos,
          assessments: incoming.assessments,
          poFramework: incoming.poFramework ?? ctx.subject.poFramework,
          indirectSurveyScores: incoming.indirectSurveyScores ?? ctx.subject.indirectSurveyScores,
          coPoMatrix: incoming.coPoMatrix,
          coPsoMatrix: incoming.coPsoMatrix,
          thresholds: incoming.thresholds,
          autoMapFromQuestions: incoming.autoMapFromQuestions,
          mappingApproved: incoming.mappingApproved,
          configVersion: (ctx.subject.configVersion || 1) + 1,
          updatedAt: now,
        };

  const updatedSubject = await recalculateAndPersistSubject(
    user,
    merged,
    ctx.students,
    ctx.qps,
    ctx.marks,
    ctx.subject
  );

  await writeAuditEntry(
    user,
    'UPDATE_SUBJECT_CONFIG',
    'Subject',
    ctx.safeSubId,
    `${summary || `Updated configuration for ${ctx.safeSubId}.`} (v${merged.configVersion})`,
    ctx.safeSubId
  );

  return { subject: updatedSubject };
}

export async function firestoreSaveStudent(
  user: UserProfile,
  student: Student,
  isNew: boolean
): Promise<{ students: Student[]; subjects: SubjectConfig[] }> {
  if (!db) throw new Error('Firestore is not initialized.');
  const safeStuId = toValidFirestoreId(student.id, 'stu');
  const now = new Date().toISOString();
  const clean: Student = {
    ...student,
    id: safeStuId,
    usn: student.usn?.trim() ? student.usn.trim().toUpperCase() : null,
    quota: student.quota?.trim() ? student.quota.trim() : null,
    contact: student.contact?.trim() ? student.contact.trim() : null,
    createdAt: isNew ? now : student.createdAt || now,
    updatedAt: now,
  };

  try {
    await setDoc(doc(db, 'students', safeStuId), serializeStudentDoc(clean));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `students/${safeStuId}`);
  }

  await writeAuditEntry(
    user,
    isNew ? 'CREATE_STUDENT' : 'UPDATE_STUDENT',
    'Student',
    safeStuId,
    `${isNew ? 'Added' : 'Updated'} #${clean.serialNo} ${clean.name} (${clean.status}).`,
    null,
    safeStuId
  );

  const boot = await firestoreFetchBootstrapData(user);
  return { students: boot.students, subjects: boot.subjects };
}

export async function firestoreImportStudents(
  user: UserProfile,
  imported: Student[]
): Promise<{ students: Student[] }> {
  if (!db) throw new Error('Firestore is not initialized.');
  const now = new Date().toISOString();
  const ops = imported.map((s) => {
    const safeId = toValidFirestoreId(s.id, 'stu');
    return {
      ref: doc(db!, 'students', safeId),
      data: serializeStudentDoc({
        ...s,
        id: safeId,
        createdAt: s.createdAt || now,
        updatedAt: now,
      }),
    };
  });

  try {
    await commitBatchChunks(ops);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'students');
  }

  await writeAuditEntry(
    user,
    'IMPORT_STUDENTS_BATCH',
    'Student',
    'batch',
    `Imported/updated ${imported.length} student record(s) in Firestore.`
  );

  const stuSnaps = await getDocs(collection(db, 'students'));
  const students = stuSnaps.docs
    .map((d) => {
      const data = d.data() as Omit<Student, 'id'>;
      return {
        ...data,
        id: d.id,
        section: normalizeStudentSection(data.section, data.serialNo),
      };
    })
    .sort((a, b) => a.serialNo - b.serialNo);
  return { students };
}

export async function firestoreSaveTeacher(
  adminUser: UserProfile,
  params: {
    uid?: string;
    email: string;
    username?: string;
    displayName: string;
    department: string;
    assignedSubjectIds: string[];
    status: 'ACTIVE' | 'INACTIVE';
  }
): Promise<{ users: UserProfile[]; subjects: SubjectConfig[] }> {
  if (!db) throw new Error('Firestore is not initialized.');
  const normalizedEmail = params.email.trim().toLowerCase();
  const normUsername = (params.username || normalizedEmail.split('@')[0]).trim().toLowerCase();
  const inviteId = toValidFirestoreId(normalizedEmail, 'inv');
  const now = new Date().toISOString();

  // Check if user already claimed an account
  let matchedUserDoc: UserProfile | null = null;
  try {
    const existingUsers = await getDocs(collection(db, 'users'));
    for (const d of existingUsers.docs) {
      const u = d.data() as UserProfile;
      if ((params.uid && u.uid === params.uid) || u.email.toLowerCase() === normalizedEmail) {
        matchedUserDoc = u;
        break;
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }

  try {
    await setDoc(doc(db, 'teacherInvites', inviteId), {
      email: clipReqStr(normalizedEmail, 'faculty@seacet.edu.in', 200),
      username: clipOptStr(normUsername, 64),
      displayName: clipReqStr(params.displayName, normalizedEmail, 120),
      department: clipOptStr(params.department || 'Computer Science & Engineering', 120),
      assignedSubjectIds: params.assignedSubjectIds.slice(0, 20),
      status: matchedUserDoc
        ? params.status
        : params.status === 'INACTIVE'
        ? 'INACTIVE'
        : 'INVITED',
      claimedByUid: matchedUserDoc ? matchedUserDoc.uid : null,
      createdAt: matchedUserDoc?.createdAt || now,
      updatedAt: now,
    });

    if (matchedUserDoc) {
      await setDoc(
        doc(db, 'users', matchedUserDoc.uid),
        serializeUserDoc(
          {
            ...matchedUserDoc,
            username: normUsername,
            email: normalizedEmail,
            displayName: params.displayName.trim(),
            department: params.department.trim() || matchedUserDoc.department,
            assignedSubjectIds: params.assignedSubjectIds,
            status: params.status,
            updatedAt: now,
          },
          inviteId
        )
      );
    }

    // Update subject teacher assignments
    const subSnaps = await getDocs(collection(db, 'subjects'));
    const batch = writeBatch(db);
    for (const subDoc of subSnaps.docs) {
      const sub = subDoc.data() as SubjectConfig;
      if (params.assignedSubjectIds.includes(sub.id)) {
        batch.set(
          doc(db, 'subjects', subDoc.id),
          serializeSubjectDoc({
            ...sub,
            assignedTeacherUid: matchedUserDoc ? matchedUserDoc.uid : sub.assignedTeacherUid,
            assignedTeacherEmail: normalizedEmail,
            assignedTeacherName: params.displayName.trim(),
            updatedAt: now,
          })
        );
      } else if (
        sub.assignedTeacherEmail?.toLowerCase() === normalizedEmail ||
        (matchedUserDoc && sub.assignedTeacherUid === matchedUserDoc.uid)
      ) {
        batch.set(
          doc(db, 'subjects', subDoc.id),
          serializeSubjectDoc({
            ...sub,
            assignedTeacherUid: null,
            assignedTeacherEmail: null,
            assignedTeacherName: null,
            updatedAt: now,
          })
        );
      }
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `teacherInvites/${inviteId}`);
  }

  await writeAuditEntry(
    adminUser,
    'ASSIGN_TEACHER_SUBJECTS',
    'TeacherInvite',
    inviteId,
    `Updated faculty ${params.displayName} (${normalizedEmail}) assigned to: ${params.assignedSubjectIds.join(', ') || 'None'}.`
  );

  const boot = await firestoreFetchBootstrapData(adminUser);
  return { users: boot.users, subjects: boot.subjects };
}

export async function firestoreSaveSettings(
  adminUser: UserProfile,
  next: Omit<SystemSettings, 'id'>
): Promise<{ settings: SystemSettings }> {
  if (!db) throw new Error('Firestore is not initialized.');
  const now = new Date().toISOString();
  const payload: Omit<SystemSettings, 'id'> = {
    ...next,
    updatedByUid: adminUser.uid,
    updatedAt: now,
  };
  try {
    await setDoc(doc(db, 'settings', 'global'), serializeSettingsDoc(payload));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/global');
  }

  await writeAuditEntry(
    adminUser,
    'UPDATE_SYSTEM_SETTINGS',
    'SystemSettings',
    'global',
    `Updated institutional settings (${next.academicYear}, ${next.department}).`
  );

  return { settings: { id: 'global', ...payload } };
}
