import React, { useState } from 'react';
import { motion } from 'motion/react';
import { CheckCircle2, Download, History, Save, Search, Settings } from 'lucide-react';
import {
  AuditLogEntry,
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
  onSaveSettings: (settings: Omit<SystemSettings, 'id'>) => Promise<void>;
}

export const AuditAndSettings: React.FC<AuditAndSettingsProps> = ({
  mode,
  user,
  settings,
  auditLogs,
  students,
  subjects,
  onSaveSettings,
}) => {
  const [search, setSearch] = useState('');
  const [collegeName, setCollegeName] = useState(
    settings?.collegeName || 'SEA College of Engineering and Technology'
  );
  const [department, setDepartment] = useState(
    settings?.department || 'Computer Science & Engineering'
  );
  const [academicYear, setAcademicYear] = useState(settings?.academicYear || '2026-27 (ODD)');
  const [semesterLabel, setSemesterLabel] = useState(
    settings?.semesterLabel || '3rd Semester · Section D (Batch 1 & Batch 2)'
  );
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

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

  const handleBackupJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      exportedBy: user.email,
      settings,
      students,
      subjects,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SEA_College_OBE_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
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
          <button
            type="button"
            onClick={handleBackupJson}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Download Full JSON Backup
          </button>
        )}
      </div>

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

      {user.role !== 'ADMIN' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 text-xs text-slate-600 space-y-1.5">
          <h2 className="text-base font-bold text-slate-900">Faculty Session Information</h2>
          <p>
            Signed in as <strong>{user.displayName}</strong> (
            <span className="font-mono">{user.username}</span>). Passwordless direct login is
            active across all accounts.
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
