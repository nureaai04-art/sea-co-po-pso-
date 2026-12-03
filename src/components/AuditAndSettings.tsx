import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudUpload,
  Download,
  ExternalLink,
  FolderArchive,
  History,
  Save,
  Search,
  Settings,
  Trash2,
} from 'lucide-react';
import { resolveUserSemesterId } from '../data/subjectTemplates';
import {
  AuditLogEntry,
  StorageFileCategory,
  StorageFileRecord,
  Student,
  SubjectConfig,
  SystemSettings,
  UserProfile,
} from '../types/academic';

interface AuditAndSettingsProps {
  mode: 'audit' | 'settings';
  user: UserProfile;
  settings: SystemSettings | null;
  auditLogs: AuditLogEntry[];
  students: Student[];
  subjects: SubjectConfig[];
  storageFiles?: StorageFileRecord[];
  onSaveSettings: (settings: Omit<SystemSettings, 'id'>) => Promise<void>;
  onUploadCloudFile?: (params: {
    file: Blob | File;
    fileName: string;
    contentType: string;
    category: StorageFileCategory;
    subjectId?: string | null;
    assessmentId?: string | null;
  }) => Promise<StorageFileRecord>;
  onDeleteCloudFile?: (record: StorageFileRecord) => Promise<void>;
}

export const AuditAndSettings: React.FC<AuditAndSettingsProps> = ({
  mode,
  user,
  settings,
  auditLogs,
  students,
  subjects,
  storageFiles = [],
  onSaveSettings,
  onUploadCloudFile,
  onDeleteCloudFile,
}) => {
  const activeSem = resolveUserSemesterId(user);
  const defaultSemLabel =
    activeSem === 'SEM7'
      ? '7th Semester · AI&DS (Hall NB001)'
      : '3rd Semester · Section D (Batch 1 & Batch 2)';
  const defaultDept =
    activeSem === 'SEM7'
      ? 'Artificial Intelligence and Data Science'
      : 'Computer Science & Engineering';

  const [search, setSearch] = useState('');
  const [collegeName, setCollegeName] = useState(
    settings?.collegeName || 'SEA College of Engineering and Technology'
  );
  const [department, setDepartment] = useState(settings?.department || defaultDept);
  const [academicYear, setAcademicYear] = useState(settings?.academicYear || '2026-27 (ODD)');
  const [semesterLabel, setSemesterLabel] = useState(settings?.semesterLabel || defaultSemLabel);
  const [saving, setSaving] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [backupErr, setBackupErr] = useState<string | null>(null);

  useEffect(() => {
    if (!settings) return;
    setCollegeName(settings.collegeName || 'SEA College of Engineering and Technology');
    setDepartment(settings.department || defaultDept);
    setAcademicYear(settings.academicYear || '2026-27 (ODD)');
    setSemesterLabel(settings.semesterLabel || defaultSemLabel);
  }, [settings, defaultDept, defaultSemLabel]);

  const cloudBackups = useMemo(
    () => (Array.isArray(storageFiles) ? storageFiles : []).filter((f) => f.category === 'BACKUP_JSON'),
    [storageFiles]
  );

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      await onSaveSettings({
        collegeName,
        department,
        academicYear,
        semesterLabel,
        defaultThresholds: settings?.defaultThresholds ?? {
          questionQualifyingPct: 50,
          level3MinPct: 60,
          level2MinPct: 50,
          level1MinPct: 40,
          absentCountsInDenominator: false,
          allowFinalizeWithMissing: false,
        },
        updatedByUid: user.uid,
        updatedAt: new Date().toISOString(),
      });
      setSavedMsg('Institutional settings saved cleanly.');
    } finally {
      setSaving(false);
    }
  };

  const buildBackupBlob = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      exportedBy: user.email,
      settings,
      students,
      subjects,
    };
    return new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  };

  const handleBackupJson = () => {
    const blob = buildBackupBlob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SEA_College_OBE_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveBackupToCloud = async () => {
    if (!onUploadCloudFile) return;
    setBackupBusy(true);
    setBackupErr(null);
    setSavedMsg(null);
    try {
      const rec = await onUploadCloudFile({
        file: buildBackupBlob(),
        fileName: `SEA_College_OBE_Backup_${new Date().toISOString().slice(0, 10)}.json`,
        contentType: 'application/json',
        category: 'BACKUP_JSON',
      });
      setSavedMsg(`Saved institutional JSON backup "${rec.name}" to Firebase Storage.`);
    } catch (err) {
      setBackupErr(err instanceof Error ? err.message : 'Unable to archive JSON backup to Cloud Storage.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleDeleteCloudBackup = async (rec: StorageFileRecord) => {
    if (!onDeleteCloudFile) return;
    setBackupBusy(true);
    setBackupErr(null);
    try {
      await onDeleteCloudFile(rec);
      setSavedMsg(`Deleted cloud backup "${rec.name}".`);
    } catch (err) {
      setBackupErr(err instanceof Error ? err.message : 'Unable to delete cloud backup.');
    } finally {
      setBackupBusy(false);
    }
  };

  if (mode === 'audit') {
    const q = search.trim().toLowerCase();
    const filtered = auditLogs.filter(
      (log) =>
        !q ||
        log.details.toLowerCase().includes(q) ||
        log.actorName.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        (log.subjectId || '').toLowerCase().includes(q)
    );

    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className="space-y-5"
      >
        <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Immutable Audit History</h1>
              <p className="text-xs text-slate-500">
                Tracks marks entry, configuration changes, mappings, student updates, and teacher
                assignments.
              </p>
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search actor, subject, action..."
              className="pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 w-64"
            />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto erp-scroll">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Subject / Entity</th>
                  <th className="py-3 px-4">Change Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{log.actorName}</div>
                      <div className="text-[11px] text-slate-500">{log.actorEmail}</div>
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold text-[#0F2952]">
                      {log.action}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700">
                      {log.subjectId || log.entityId}
                    </td>
                    <td className="py-3 px-4 text-slate-700 max-w-md">{log.details}</td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-sm text-slate-500">
                      No audit records found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="space-y-6"
    >
      <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
            <Settings className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">System Settings & Data Safety</h1>
            <p className="text-xs text-slate-500">
              Institutional metadata, backup export, and account password management.
            </p>
          </div>
        </div>

        {user.role === 'ADMIN' && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleBackupJson}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Download Full JSON Backup
            </button>
            {onUploadCloudFile && (
              <button
                type="button"
                disabled={backupBusy}
                onClick={handleSaveBackupToCloud}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-xs font-semibold text-blue-900 cursor-pointer disabled:opacity-50"
              >
                <CloudUpload className="w-4 h-4" />
                {backupBusy ? 'Saving...' : 'Save Backup to Firebase Storage'}
              </button>
            )}
          </div>
        )}
      </div>

      {backupErr && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{backupErr}</span>
        </div>
      )}

      {user.role === 'ADMIN' && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 text-xs"
        >
          <h2 className="text-base font-bold text-slate-900">Institutional Header Settings</h2>
          {savedMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              <span>{savedMsg}</span>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">College Name</label>
              <input
                type="text"
                required
                value={collegeName}
                onChange={(e) => setCollegeName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Department</label>
              <input
                type="text"
                required
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Academic Year</label>
              <input
                type="text"
                required
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Semester & Section</label>
              <input
                type="text"
                value={semesterLabel}
                onChange={(e) => setSemesterLabel(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#0F2952] to-[#1D4ED8] text-white font-semibold cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Institutional Settings'}
            </button>
          </div>
        </form>
      )}

      {user.role === 'ADMIN' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2.5">
            <FolderArchive className="w-4 h-4 text-blue-700" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Firebase Storage Institutional Backups ({cloudBackups.length})
              </h2>
              <p className="text-[11px] text-slate-500">
                JSON snapshots archived to Firebase Cloud Storage.
              </p>
            </div>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {cloudBackups.map((b) => (
              <div key={b.id} className="px-5 py-3 flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-slate-900">{b.name}</div>
                  <div className="text-[11px] font-mono text-slate-500">
                    {(b.sizeBytes / 1024).toFixed(1)} KB · {b.uploadedByName} ·{' '}
                    {new Date(b.createdAt).toLocaleString()}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {b.downloadUrl && !b.downloadUrl.startsWith('local://unavailable') && (
                    <a
                      href={b.downloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      download={b.name}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold"
                    >
                      <ExternalLink className="w-3 h-3" />
                      Download
                    </a>
                  )}
                  {onDeleteCloudFile && (
                    <button
                      type="button"
                      disabled={backupBusy}
                      onClick={() => handleDeleteCloudBackup(b)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 cursor-pointer"
                      title="Delete backup"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
            {cloudBackups.length === 0 && (
              <div className="py-8 text-center text-slate-500">
                No institutional cloud backups saved yet.
              </div>
            )}
          </div>
        </div>
      )}

      {user.role !== 'ADMIN' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 text-xs text-slate-600 space-y-1.5">
          <h2 className="text-base font-bold text-slate-900">Faculty Session Information</h2>
          <p>
            Signed in as <strong>{user.displayName}</strong> (
            <span className="font-mono">{user.username}</span>).
          </p>
          <p>
            Editable Subject(s):{' '}
            <strong className="font-mono text-[#0F2952]">
              {user.assignedSubjectIds.join(', ') || 'None'}
            </strong>{' '}
            · All other subjects and CO–PO–PSO mappings are viewable in Read-Only mode.
          </p>
        </div>
      )}
    </motion.div>
  );
};
