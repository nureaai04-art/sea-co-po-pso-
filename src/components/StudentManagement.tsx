import React, { useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Archive,
  Download,
  Edit3,
  Eye,
  Plus,
  RotateCcw,
  Search,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { normalizeStudentSection } from '../services/attainmentEngine';
import {
  exportRowsToCsv,
  exportWorkbookToXlsx,
  parseSpreadsheetFile,
} from '../services/exportService';
import { resolveStudentSemesterId } from '../data/masterStudents';
import {
  SemesterId,
  StorageFileCategory,
  StorageFileRecord,
  Student,
  StudentSection,
  StudentStatus,
} from '../types/academic';

interface StudentManagementProps {
  students: Student[];
  semesterId?: SemesterId;
  isAdmin: boolean;
  onSaveStudent: (student: Student, isNew: boolean) => Promise<void>;
  onImportStudents: (students: Student[]) => Promise<void>;
  onUploadCloudFile?: (params: {
    file: Blob | File;
    fileName: string;
    contentType: string;
    category: StorageFileCategory;
    subjectId?: string | null;
    assessmentId?: string | null;
  }) => Promise<StorageFileRecord>;
}

export const StudentManagement: React.FC<StudentManagementProps> = ({
  students,
  semesterId,
  isAdmin,
  onSaveStudent,
  onImportStudents,
  onUploadCloudFile,
}) => {
  const isSem7 =
    semesterId === 'SEM7' ||
    (students.length > 0 && students.every((s) => resolveStudentSemesterId(s) === 'SEM7'));
  const hasBatch2 = useMemo(() => students.some((s) => s.section === 'Batch 2'), [students]);
  const [search, setSearch] = useState('');
  const [sectionFilter, setSectionFilter] = useState<'ALL' | StudentSection>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | StudentStatus>('ACTIVE');
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [editing, setEditing] = useState<{ student: Student; isNew: boolean } | null>(null);
  const [profileStudent, setProfileStudent] = useState<Student | null>(null);
  const [confirmArchive, setConfirmArchive] = useState<Student | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      const matchSection = sectionFilter === 'ALL' || s.section === sectionFilter;
      const matchStatus = statusFilter === 'ALL' || s.status === statusFilter;
      const matchSearch =
        !q ||
        s.name.toLowerCase().includes(q) ||
        (s.usn || '').toLowerCase().includes(q) ||
        String(s.serialNo).includes(q);
      return matchSection && matchStatus && matchSearch;
    });
  }, [students, search, sectionFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const openNewModal = () => {
    const maxSerial = students.reduce((m, s) => Math.max(m, s.serialNo), 0);
    const now = new Date().toISOString();
    setEditing({
      isNew: true,
      student: {
        id: isSem7 ? `sem7_stu_${Date.now()}` : `stu_${Date.now()}`,
        serialNo: maxSerial + 1,
        usn: null,
        name: '',
        section: 'Batch 1',
        semesterId: isSem7 ? 'SEM7' : 'SEM3',
        quota: null,
        contact: null,
        status: 'ACTIVE',
        sourceNote: isSem7 ? '7th Sem · Branch: AI&DS' : 'Branch: AI&DS',
        createdAt: now,
        updatedAt: now,
      },
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await onSaveStudent(editing.student, editing.isNew);
      setFeedback(
        `${editing.isNew ? 'Added' : 'Updated'} student ${editing.student.name}.`
      );
      setEditing(null);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmStatusChange = async (stu: Student, targetStatus: StudentStatus) => {
    setSaving(true);
    try {
      await onSaveStudent({ ...stu, status: targetStatus }, false);
      setFeedback(`Student ${stu.name} marked as ${targetStatus}.`);
      setConfirmArchive(null);
    } finally {
      setSaving(false);
    }
  };

  const handleExportExcel = () => {
    const filePrefix = isSem7
      ? 'SEA_College_7th_Sem_Students'
      : 'SEA_College_Section_D_Students';
    exportWorkbookToXlsx(`${filePrefix}.xlsx`, [
      {
        name: 'Students',
        rows: filtered.map((s) => ({
          'Serial No': s.serialNo,
          USN: s.usn ?? '',
          Name: s.name,
          Batch: normalizeStudentSection(s.section, s.serialNo),
          Quota: s.quota ?? '',
          Contact: s.contact ?? '',
          Status: s.status,
          Note: s.sourceNote ?? '',
        })),
      },
    ]);
  };

  const handleExportCsv = () => {
    const filePrefix = isSem7
      ? 'SEA_College_7th_Sem_Students'
      : 'SEA_College_Section_D_Students';
    exportRowsToCsv(
      `${filePrefix}.csv`,
      ['Serial No', 'USN', 'Name', 'Batch', 'Quota', 'Contact', 'Status'],
      filtered.map((s) => [
        s.serialNo,
        s.usn ?? '',
        s.name,
        normalizeStudentSection(s.section, s.serialNo),
        s.quota ?? '',
        s.contact ?? '',
        s.status,
      ])
    );
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSaving(true);
    try {
      const rows = await parseSpreadsheetFile(file);
      const now = new Date().toISOString();
      const existingBySerial = new Map(students.map((s) => [s.serialNo, s]));
      const toSave: Student[] = [];

      for (const row of rows) {
        const serialRaw = row['Serial No'] ?? row['serialNo'] ?? row['No'] ?? row['Sl No'];
        const nameRaw = row['Name'] ?? row['Student'] ?? row['name'];
        if (!nameRaw || String(nameRaw).trim() === '') continue;

        const serialNo = Number(serialRaw) || students.length + toSave.length + 1;
        const existing = existingBySerial.get(serialNo);
        const section: StudentSection = normalizeStudentSection(
          row['Batch'] ?? row['batch'] ?? row['Section'] ?? row['section'],
          serialNo
        );

        toSave.push({
          id: existing?.id ?? `stu_${String(serialNo).padStart(2, '0')}_${Date.now().toString(36)}`,
          serialNo,
          usn: row['USN'] ? String(row['USN']).trim().toUpperCase() : existing?.usn ?? null,
          name: String(nameRaw).trim(),
          section,
          quota: row['Quota'] ? String(row['Quota']).trim() : existing?.quota ?? null,
          contact: row['Contact'] ? String(row['Contact']).trim() : existing?.contact ?? null,
          status: existing?.status ?? 'ACTIVE',
          sourceNote: existing?.sourceNote ?? null,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        });
      }

      if (toSave.length > 0) {
        await onImportStudents(toSave);
        let archivedNote = '';
        if (onUploadCloudFile) {
          try {
            await onUploadCloudFile({
              file,
              fileName: `Student_Import_${new Date().toISOString().slice(0, 10)}_${file.name}`,
              contentType: file.type || 'application/octet-stream',
              category: 'STUDENT_IMPORT',
            });
            archivedNote = ' Source file archived to Storage.';
          } catch {
            // Keep roster import successful even in local/Express mode without Google Auth
          }
        }
        setFeedback(`Imported ${toSave.length} student record(s) cleanly.${archivedNote}`);
      } else {
        setFeedback('No valid student rows found in the selected file.');
      }
    } finally {
      setSaving(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="space-y-5"
    >
      {/* Header Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {isSem7
              ? 'Master Student Register · VII Semester AI&DS'
              : 'Master Student Register · Section D (Batch 1 & Batch 2)'}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {students.filter((s) => s.status === 'ACTIVE').length} Active ·{' '}
            {students.filter((s) => s.status === 'INACTIVE').length} Inactive ·{' '}
            {students.filter((s) => s.status === 'ARCHIVED').length} Archived · Branch: AI&amp;DS (
            {isSem7 ? 'USN 1SP23AD001–1SP23AD032' : 'USN 1SP25AD001–1SP25AD060'})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          {isAdmin && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleImportFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Import Excel/CSV
              </button>
              <button
                type="button"
                onClick={openNewModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#0F2952] to-[#1D4ED8] text-white text-xs font-semibold hover:opacity-95 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Student
              </button>
            </>
          )}
        </div>
      </div>

      {feedback && (
        <div className="px-4 py-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-800 flex items-center justify-between">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-blue-600 hover:text-blue-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filters & Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {hasBatch2 && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                {(['ALL', 'Batch 1', 'Batch 2'] as const).map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => {
                      setSectionFilter(sec);
                      setPage(1);
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      sectionFilter === sec
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {sec === 'ALL' ? 'All Batches' : sec}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              {(['ACTIVE', 'INACTIVE', 'ARCHIVED', 'ALL'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    setStatusFilter(st);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    statusFilter === st
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'ALL' ? 'All Status' : st.charAt(0) + st.slice(1).toLowerCase()}
                </button>
              ))}
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, USN, serial..."
              className="pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600/20 w-64"
            />
          </div>
        </div>

        <div className="overflow-x-auto erp-scroll">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-3 px-4 w-16">Sl. No</th>
                <th className="py-3 px-4">USN</th>
                <th className="py-3 px-4">Student Name</th>
                <th className="py-3 px-4">Batch</th>
                <th className="py-3 px-4">Quota</th>
                <th className="py-3 px-4">Contact</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {paged.map((stu) => (
                <tr key={stu.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                    {stu.serialNo}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums">
                    {stu.usn ? (
                      <span className="text-slate-900 font-semibold">{stu.usn}</span>
                    ) : (
                      <span className="text-slate-400 italic">NULL</span>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">{stu.name}</div>
                    {stu.sourceNote && (
                      <div className="text-[11px] text-slate-500 mt-0.5">{stu.sourceNote}</div>
                    )}
                  </td>
                  <td className="py-3 px-4 font-semibold text-slate-700">{stu.section}</td>
                  <td className="py-3 px-4 text-slate-600">
                    {stu.quota ?? <span className="text-slate-400 italic">NULL</span>}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                    {stu.contact ?? <span className="text-slate-400 italic">NULL</span>}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={
                        stu.status === 'ACTIVE'
                          ? 'text-emerald-700 font-semibold'
                          : stu.status === 'INACTIVE'
                          ? 'text-amber-700 font-semibold'
                          : 'text-slate-500 font-semibold'
                      }
                    >
                      {stu.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setProfileStudent(stu)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-blue-700 hover:bg-blue-50 cursor-pointer"
                        title="View Student Profile"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      {isAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => setEditing({ student: { ...stu }, isNew: false })}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-blue-700 hover:bg-blue-50 cursor-pointer"
                            title="Edit Student"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {stu.status === 'ARCHIVED' ? (
                            <button
                              type="button"
                              onClick={() => handleConfirmStatusChange(stu, 'ACTIVE')}
                              className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 cursor-pointer"
                              title="Restore Student"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmArchive(stu)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-amber-700 hover:bg-amber-50 cursor-pointer"
                              title="Archive Student (Soft Delete)"
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {paged.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                    No student records match the selected filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <div>
            Showing <span className="font-mono font-semibold">{paged.length}</span> of{' '}
            <span className="font-mono font-semibold">{filtered.length}</span> students
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 cursor-pointer"
            >
              Previous
            </button>
            <span className="font-mono">
              Page {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Add/Edit Student Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold text-slate-900">
                {editing.isNew ? 'Add Student Record' : `Edit Student #${editing.student.serialNo}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Serial No</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={editing.student.serialNo}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        student: { ...editing.student, serialNo: Number(e.target.value) },
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Batch</label>
                  <select
                    value={editing.student.section}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        student: {
                          ...editing.student,
                          section: e.target.value as StudentSection,
                        },
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                  >
                    <option value="Batch 1">Batch 1</option>
                    <option value="Batch 2">Batch 2</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={editing.student.name}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      student: { ...editing.student, name: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">USN (Nullable)</label>
                  <input
                    type="text"
                    value={editing.student.usn ?? ''}
                    placeholder="Leave blank for NULL"
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        student: {
                          ...editing.student,
                          usn: e.target.value.trim() ? e.target.value : null,
                        },
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Quota (Nullable)</label>
                  <input
                    type="text"
                    value={editing.student.quota ?? ''}
                    placeholder="CET / COMEDK / MGMT"
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        student: {
                          ...editing.student,
                          quota: e.target.value.trim() ? e.target.value : null,
                        },
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Contact Number (Nullable)
                  </label>
                  <input
                    type="text"
                    value={editing.student.contact ?? ''}
                    placeholder="Leave blank for NULL"
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        student: {
                          ...editing.student,
                          contact: e.target.value.trim() ? e.target.value : null,
                        },
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={editing.student.status}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        student: {
                          ...editing.student,
                          status: e.target.value as StudentStatus,
                        },
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="INACTIVE">INACTIVE</option>
                    <option value="ARCHIVED">ARCHIVED</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#0F2952] to-[#1D4ED8] text-white font-semibold cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Student'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Archive Confirmation Modal */}
      {confirmArchive && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900 mb-2">
              Archive Student Record?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed mb-5">
              Archiving <strong>{confirmArchive.name}</strong> (Serial #{confirmArchive.serialNo})
              removes them from active attainment denominators while preserving all historical marks
              safely. You can restore this student at any time.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmArchive(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleConfirmStatusChange(confirmArchive, 'ARCHIVED')}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
              >
                Confirm Archive
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Student Profile Drawer/Modal */}
      {profileStudent && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">{profileStudent.name}</h3>
                  <div className="text-xs text-slate-500">
                    Serial #{profileStudent.serialNo} · Section {profileStudent.section}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setProfileStudent(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              <div className="py-2.5 flex justify-between">
                <span className="text-slate-500">USN</span>
                <span className="font-mono font-semibold text-slate-900">
                  {profileStudent.usn ?? 'NULL (Not Entered)'}
                </span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-slate-500">Quota</span>
                <span className="font-semibold text-slate-900">
                  {profileStudent.quota ?? 'NULL'}
                </span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-slate-500">Contact</span>
                <span className="font-mono text-slate-900">
                  {profileStudent.contact ?? 'NULL'}
                </span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-slate-500">Academic Status</span>
                <span className="font-semibold text-emerald-700">{profileStudent.status}</span>
              </div>
              {profileStudent.sourceNote && (
                <div className="py-2.5 text-slate-600">{profileStudent.sourceNote}</div>
              )}
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
};
