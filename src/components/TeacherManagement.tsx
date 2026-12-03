import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Check, Edit3, Plus, UserCheck, X } from 'lucide-react';
import { SubjectConfig, UserProfile } from '../types/academic';

interface TeacherManagementProps {
  subjects: SubjectConfig[];
  users: UserProfile[];
  onSaveTeacher: (params: {
    uid?: string;
    email: string;
    username?: string;
    displayName: string;
    department: string;
    assignedSubjectIds: string[];
    status: 'ACTIVE' | 'INACTIVE';
  }) => Promise<void>;
}

export const TeacherManagement: React.FC<TeacherManagementProps> = ({
  subjects,
  users,
  onSaveTeacher,
}) => {
  const safeSubjects = Array.isArray(subjects) ? subjects : [];
  const safeUsers = Array.isArray(users) ? users : [];
  const teacherAccounts = safeUsers.filter((u) => u?.role === 'TEACHER');
  const isSem7Scope = safeSubjects.some((s) => s.semester?.toLowerCase().includes('7th'));
  const defaultDept = isSem7Scope
    ? 'Artificial Intelligence and Data Science'
    : 'Computer Science & Engineering';
  const sampleId = isSem7Scope ? 'bai701' : '1bcs302';

  const [modalOpen, setModalOpen] = useState(false);
  const [editingUid, setEditingUid] = useState<string | undefined>(undefined);
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [department, setDepartment] = useState(defaultDept);
  const [assignedSubjectIds, setAssignedSubjectIds] = useState<string[]>([]);
  const [status, setStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const openCreate = () => {
    setEditingUid(undefined);
    setEmail('');
    setUsername('');
    setDisplayName('');
    setDepartment(defaultDept);
    setAssignedSubjectIds([]);
    setStatus('ACTIVE');
    setModalOpen(true);
  };

  const openEdit = (u: UserProfile) => {
    setEditingUid(u.uid);
    setEmail(u.email);
    setUsername(u.username);
    setDisplayName(u.displayName);
    setDepartment(u.department || defaultDept);
    setAssignedSubjectIds(u.assignedSubjectIds || []);
    setStatus(u.status);
    setModalOpen(true);
  };

  const toggleSubject = (subjectId: string) => {
    setAssignedSubjectIds((prev) =>
      prev.includes(subjectId) ? prev.filter((id) => id !== subjectId) : [...prev, subjectId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveTeacher({
        uid: editingUid,
        email: email.trim().toLowerCase(),
        username: username.trim().toLowerCase() || undefined,
        displayName: displayName.trim(),
        department: department.trim(),
        assignedSubjectIds,
        status,
      });
      setFeedback(`Saved faculty account & assignments for ${displayName.trim()}.`);
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="space-y-5"
    >
      <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Subject Teachers & Course Assignments
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            All Subject Teachers sign in directly without a password. Teachers can edit marks for
            their assigned subject only and view all other subjects and auto-derived mappings in
            read-only mode.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#0F2952] to-[#1D4ED8] text-white text-xs font-semibold hover:opacity-95 cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Subject Teacher
        </button>
      </div>

      {feedback && (
        <div className="px-4 py-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-800 flex items-center justify-between">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-blue-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto erp-scroll">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-3 px-4">Faculty Name</th>
                <th className="py-3 px-4">Login ID</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Editable Subject(s)</th>
                <th className="py-3 px-4">Account Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {teacherAccounts.map((t) => (
                <tr key={t.uid} className="hover:bg-slate-50/70">
                  <td className="py-3.5 px-4 font-semibold text-slate-900">{t.displayName}</td>
                  <td className="py-3.5 px-4 font-mono font-semibold text-blue-700">
                    {t.username}
                  </td>
                  <td className="py-3.5 px-4 font-mono text-slate-600">{t.email}</td>
                  <td className="py-3.5 px-4">
                    {(t.assignedSubjectIds ?? []).length === 0 ? (
                      <span className="text-slate-400">View-only (no assigned subject)</span>
                    ) : (
                      <div className="space-y-0.5">
                        {(t.assignedSubjectIds ?? []).map((sid) => {
                          const sub = safeSubjects.find((s) => s.id === sid);
                          return (
                            <div key={sid} className="text-slate-700">
                              <span className="font-mono font-semibold text-[#0F2952]">{sid}</span>
                              {sub ? ` · ${sub.name}` : ''}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </td>
                  <td className="py-3.5 px-4">
                    <span
                      className={
                        t.status === 'INACTIVE'
                          ? 'text-slate-500 font-semibold'
                          : 'text-emerald-700 font-semibold'
                      }
                    >
                      {t.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE (Direct Login)'}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => openEdit(t)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-blue-700 hover:bg-blue-50 cursor-pointer"
                      title="Edit Faculty & Subject Assignment"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
              {teacherAccounts.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-sm text-slate-500">
                    <UserCheck className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    No subject teacher accounts configured yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Teacher Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-xl w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto erp-scroll">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold text-slate-900">
                Configure Subject Teacher & Assignments
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Faculty Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Prof. Name"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Login ID / Username
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={sampleId}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Institutional Email
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={`${sampleId}@seacet.edu.in`}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as 'ACTIVE' | 'INACTIVE')}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="INACTIVE">INACTIVE</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Department</label>
                <input
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-2">
                  Assigned Editable Subjects ({assignedSubjectIds.length} selected)
                </label>
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-60 overflow-y-auto erp-scroll">
                  {subjects.map((sub) => {
                    const checked = assignedSubjectIds.includes(sub.id);
                    return (
                      <label
                        key={sub.id}
                        className="flex items-center justify-between px-3 py-2.5 hover:bg-slate-50 cursor-pointer"
                      >
                        <div>
                          <span className="font-mono font-semibold text-[#0F2952] mr-2">
                            {sub.code}
                          </span>
                          <span className="text-slate-800">{sub.name}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleSubject(sub.id)}
                          className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                            checked
                              ? 'bg-blue-600 border-blue-600 text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {checked && <Check className="w-3.5 h-3.5" />}
                        </button>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#0F2952] to-[#1D4ED8] text-white font-semibold cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Faculty Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </motion.div>
  );
};
