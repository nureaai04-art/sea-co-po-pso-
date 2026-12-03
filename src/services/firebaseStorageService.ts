import { collection, deleteDoc, doc, setDoc } from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, db, handleFirestoreError, OperationType, storage } from './firebase';
import { toValidFirestoreId } from './firestoreWorkspaceService';
import { logError, logInfo } from './logger';
import type { StorageFileCategory, StorageFileRecord, UserProfile } from '../types/academic';

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB limit aligned with storage.rules

function sanitizeFileName(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  return cleaned || `file_${Date.now()}`;
}

export async function uploadFileToFirebaseStorage(params: {
  file: Blob | File;
  fileName: string;
  contentType: string;
  category: StorageFileCategory;
  user: UserProfile;
  subjectId?: string | null;
  assessmentId?: string | null;
}): Promise<StorageFileRecord> {
  const { file, fileName, contentType, category, user, subjectId, assessmentId } = params;

  if (!storage || !db || !auth?.currentUser) {
    throw new Error(
      'Sign in with Google on the login screen to upload files to Firebase Cloud Storage.'
    );
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('File exceeds the 25 MB Firebase Storage upload limit.');
  }

  const safeName = sanitizeFileName(fileName);
  const scopeId = subjectId ? toValidFirestoreId(subjectId, 'sub') : 'institutional';
  const storagePath = `seacet-obe/${category}/${scopeId}/${Date.now()}_${safeName}`;
  const storageRef = ref(storage, storagePath);

  let downloadUrl = '';
  try {
    const snap = await uploadBytes(storageRef, file, {
      contentType: contentType || 'application/octet-stream',
      customMetadata: {
        uploadedByUid: auth.currentUser.uid,
        category,
        subjectId: scopeId,
      },
    });
    downloadUrl = await getDownloadURL(snap.ref);
  } catch (err) {
    logError('FirebaseStorage', 'Cloud Storage upload failed.', err, {
      storagePath,
      category,
      sizeBytes: file.size,
    });
    const code = (err as { code?: string })?.code || '';
    if (code === 'storage/unauthorized') {
      throw new Error(
        'Firebase Storage access denied by bucket rules. Deploy storage.rules in Firebase Console for this bucket and retry.'
      );
    }
    throw new Error(
      err instanceof Error ? err.message : 'Unable to upload file to Firebase Storage.'
    );
  }

  const fileId = toValidFirestoreId(
    `file_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    'file'
  );
  const now = new Date().toISOString();

  const recordWithoutId = {
    name: fileName.trim().slice(0, 180) || safeName,
    category,
    subjectId: subjectId ? toValidFirestoreId(subjectId, 'sub') : null,
    assessmentId: assessmentId ? toValidFirestoreId(assessmentId, 'asm') : null,
    storagePath: storagePath.slice(0, 400),
    downloadUrl: downloadUrl.slice(0, 1500),
    contentType: (contentType || 'application/octet-stream').slice(0, 120),
    sizeBytes: file.size,
    uploadedByUid: auth.currentUser.uid,
    uploadedByName: (user.displayName || auth.currentUser.email || 'Faculty').slice(0, 120),
    createdAt: now,
  };

  try {
    await setDoc(doc(collection(db, 'storageFiles'), fileId), recordWithoutId);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `storageFiles/${fileId}`);
  }

  logInfo('FirebaseStorage', 'File archived to Firebase Cloud Storage and indexed in Firestore.', {
    fileId,
    category,
    sizeBytes: file.size,
  });

  return { id: fileId, ...recordWithoutId };
}

export async function deleteFirebaseStorageFile(record: StorageFileRecord): Promise<void> {
  if (!db || !auth?.currentUser) {
    throw new Error('Firebase authentication required to delete cloud files.');
  }

  if (storage && record.storagePath && !record.storagePath.startsWith('local://')) {
    try {
      await deleteObject(ref(storage, record.storagePath));
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code !== 'storage/object-not-found') {
        logError('FirebaseStorage', 'Failed deleting Storage object.', err, {
          storagePath: record.storagePath,
        });
        throw new Error(
          err instanceof Error ? err.message : 'Failed to remove object from Firebase Storage.'
        );
      }
    }
  }

  const safeId = toValidFirestoreId(record.id, 'file');
  try {
    await deleteDoc(doc(db, 'storageFiles', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `storageFiles/${safeId}`);
  }
}
