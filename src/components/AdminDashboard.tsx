import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowUpRight,
  BookCheck,
  CheckCircle2,
  ClipboardList,
  Search,
  UserCheck,
  Users,
} from 'lucide-react';
import { Student, SubjectConfig, UserProfile } from '../types/academic';

interface AdminDashboardProps {
  user: UserProfile;
  students: Student[];
  subjects: SubjectConfig[];
  teachers: UserProfile[];
  onOpenSubject: (subjectId: string) => void;
  onNavigateTab: (tab: 'students' | 'teachers' | 'reports') => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  user,
  students,
  subjects,
  teachers,
  onOpenSubject,
  onNavigateTab,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const isAdmin = user.role === 'ADMIN';

  const activeStudents = useMemo(
    () => students.filter((s) => s.status === 'ACTIVE'),
    [students]
  );

  const uniqueTeacherCount = useMemo(() => {
    const activeTeachers = teachers.filter((t) => t.role === 'TEACHER' && t.status === 'ACTIVE');
    return activeTeachers.length > 0
      ? activeTeachers.length
      : new Set(subjects.map((s) => s.assignedTeacherEmail).filter(Boolean)).size;
  }, [teachers, subjects]);

  const summary = useMemo(() => {
    const withMarks = subjects.filter(
      (s) => s.marksStatus === 'Marks In Progress' || s.marksStatus === 'Marks Completed'
    ).length;
    const pendingMarks = subjects.filter(
      (s) => s.marksStatus === 'Not Started' || s.marksStatus === 'Marks In Progress'
    ).length;
    const coCompleted = subjects.filter((s) => s.coStatus === 'Calculation Completed').length;
    const poCompleted = subjects.filter((s) => s.poStatus === 'Calculation Completed').length;
    const psoCompleted = subjects.filter((s) => s.psoStatus === 'Calculation Completed').length;

    return {
      totalStudents: activeStudents.length,
      totalSubjects: subjects.length,
      subjectTeachers: uniqueTeacherCount,
      withMarks,
      pendingMarks,
      coCompleted,
      poCompleted,
      psoCompleted,
    };
  }, [activeStudents.length, subjects, uniqueTeacherCount]);

  const filteredSubjects = useMemo(() => {
    return subjects.filter((s) => {
      const q = search.trim().toLowerCase();
      const matchSearch =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        (s.assignedTeacherName || '').toLowerCase().includes(q);
      const matchFilter =
        statusFilter === 'ALL' ||
        s.marksStatus === statusFilter ||
        s.coStatus === statusFilter ||
        s.poStatus === statusFilter;
      return matchSearch && matchFilter;
    });
  }, [subjects, search, statusFilter]);

  const kpiCards = [
    {
      label: 'Active Students',
      value: summary.totalStudents,
      sub: `${students.filter((s) => s.section === 'Batch 1' && s.status === 'ACTIVE').length} Batch 1 · ${students.filter((s) => s.section === 'Batch 2' && s.status === 'ACTIVE').length} Batch 2`,
      gradient: 'from-[#0F2952] to-[#1D4ED8]',
      icon: Users,
    },
    {
      label: 'Configured Subjects',
      value: summary.totalSubjects,
      sub: 'IA3 excluded · Syllabus aligned',
      gradient: 'from-[#1D4ED8] to-[#0284C7]',
      icon: BookCheck,
    },
    {
      label: 'Subject Teachers',
      value: summary.subjectTeachers,
      sub: `${subjects.filter((s) => s.assignedTeacherEmail).length} subjects assigned`,
      gradient: 'from-[#0284C7] to-[#0D9488]',
      icon: UserCheck,
    },
    {
      label: 'Subjects With Marks',
      value: summary.withMarks,
      sub: `${summary.pendingMarks} pending completion`,
      gradient: 'from-[#0D9488] to-[#059669]',
      icon: ClipboardList,
    },
    {
      label: 'Marks Pending',
      value: summary.pendingMarks,
      sub: 'NULL marks remain unfinalized',
      gradient: 'from-[#D97706] to-[#EA580C]',
      icon: AlertCircle,
    },
    {
      label: 'CO Completed',
      value: `${summary.coCompleted}/${summary.totalSubjects}`,
      sub: 'Direct & Final CO engine',
      gradient: 'from-[#1E3A8A] to-[#4338CA]',
      icon: CheckCircle2,
    },
    {
      label: 'PO Completed',
      value: `${summary.poCompleted}/${summary.totalSubjects}`,
      sub: 'NBA GAPC v4.0 (PO1–PO11)',
      gradient: 'from-[#0F766E] to-[#0E7490]',
      icon: CheckCircle2,
    },
    {
      label: 'PSO Completed',
      value: `${summary.psoCompleted}/${summary.totalSubjects}`,
      sub: 'Department PSO engine',
      gradient: 'from-[#0369A1] to-[#1D4ED8]',
      icon: CheckCircle2,
    },
  ];

  const statusTextStyle = (status: string) => {
    switch (status) {
      case 'Calculation Completed':
      case 'Marks Completed':
      case 'Report Generated':
        return 'text-emerald-700 font-semibold';
      case 'Marks In Progress':
        return 'text-blue-700 font-semibold';
      case 'Mapping Pending':
        return 'text-amber-700 font-semibold';
      default:
        return 'text-slate-500 font-medium';
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="space-y-6"
    >
      {/* Hero Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-[#0B1F44] via-[#153E82] to-[#0D9488] text-white p-6 lg:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div>
          <div className="text-xs font-medium text-cyan-200 mb-1.5">
            SEA College of Engineering and Technology · 3rd Semester Section D
          </div>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-balance">
            {isAdmin
              ? 'Class Teacher & Institutional OBE Command Center'
              : 'All Subjects & Auto-Derived Mapping Overview'}
          </h1>
          <p className="text-sm text-blue-100/90 mt-1.5 max-w-2xl">
            {isAdmin
              ? 'Monitor subject completion, assign faculty, manage the 60-student master register, and open any subject workspace in full administrative read/write mode.'
              : `Signed in as ${user.displayName}. Edit marks and question–CO allocations in your assigned subject (${
                  user.assignedSubjectIds.join(', ') || 'None'
                }), and view all other subjects & CO–PO–PSO mappings in read-only mode.`}
          </p>
        </div>
        {isAdmin ? (
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateTab('students')}
              className="px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              Manage Students
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('teachers')}
              className="px-4 py-2.5 rounded-xl bg-white text-[#0B1F44] hover:bg-cyan-50 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              Assign Teachers
            </button>
          </div>
        ) : (
          user.assignedSubjectIds[0] && (
            <button
              type="button"
              onClick={() => onOpenSubject(user.assignedSubjectIds[0])}
              className="px-4 py-2.5 rounded-xl bg-white text-[#0B1F44] hover:bg-cyan-50 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer shrink-0"
            >
              Open My Subject ({user.assignedSubjectIds[0]})
            </button>
          )
        )}
      </div>

      {/* 8 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white rounded-2xl border border-slate-200 p-5 flex items-start justify-between gap-4 hover:border-blue-300 transition-colors"
            >
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-500 mb-1">{card.label}</div>
                <div className="text-2xl font-bold text-slate-900 tabular-nums font-mono">
                  {card.value}
                </div>
                <div className="text-xs text-slate-500 mt-1.5 truncate">{card.sub}</div>
              </div>
              <div
                className={`w-10 h-10 rounded-xl bg-gradient-to-br ${card.gradient} text-white flex items-center justify-center shrink-0`}
              >
                <Icon className="w-5 h-5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Subject Overview Table Card */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              All Subjects & Attainment Status
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Click any subject row to inspect or edit marks, question papers, mappings, and reports.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search code, subject, faculty..."
                className="pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 w-60"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            >
              <option value="ALL">All Statuses</option>
              <option value="Not Started">Not Started</option>
              <option value="Marks In Progress">Marks In Progress</option>
              <option value="Marks Completed">Marks Completed</option>
              <option value="Mapping Pending">Mapping Pending</option>
              <option value="Calculation Completed">Calculation Completed</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto erp-scroll">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-3 px-4">Subject</th>
                <th className="py-3 px-4">Course Code</th>
                <th className="py-3 px-4">Assigned Teacher</th>
                <th className="py-3 px-4 text-right">Students</th>
                <th className="py-3 px-4">Marks Status</th>
                <th className="py-3 px-4">CO Status</th>
                <th className="py-3 px-4">PO Status</th>
                <th className="py-3 px-4">PSO Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredSubjects.map((sub) => {
                const canEditSub = isAdmin || user.assignedSubjectIds.includes(sub.id);
                return (
                  <tr
                    key={sub.id}
                    onClick={() => onOpenSubject(sub.id)}
                    className={`hover:bg-blue-50/40 transition-colors cursor-pointer ${
                      !isAdmin && canEditSub ? 'bg-blue-50/25' : ''
                    }`}
                  >
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900">{sub.name}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {sub.type} · {sub.cos.length} COs · {sub.credits} Credits
                        {!isAdmin && (
                          <span
                            className={`ml-2 font-semibold ${
                              canEditSub ? 'text-blue-700' : 'text-slate-400'
                            }`}
                          >
                            · {canEditSub ? 'My Subject (Editable)' : 'View Only'}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono font-semibold text-[#0F2952] tabular-nums">
                      {sub.code}
                    </td>
                    <td className="py-3.5 px-4">
                      {sub.assignedTeacherName ? (
                        <div>
                          <div className="font-medium text-slate-800">{sub.assignedTeacherName}</div>
                          <div className="text-[11px] text-slate-500">
                            {sub.assignedTeacherEmail}
                          </div>
                        </div>
                      ) : (
                        <span className="text-amber-700 font-medium">Unassigned</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {activeStudents.length}
                    </td>
                    <td className={`py-3.5 px-4 ${statusTextStyle(sub.marksStatus)}`}>
                      {sub.marksStatus}
                    </td>
                    <td className={`py-3.5 px-4 ${statusTextStyle(sub.coStatus)}`}>{sub.coStatus}</td>
                    <td className={`py-3.5 px-4 ${statusTextStyle(sub.poStatus)}`}>{sub.poStatus}</td>
                    <td className={`py-3.5 px-4 ${statusTextStyle(sub.psoStatus)}`}>
                      {sub.psoStatus}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenSubject(sub.id);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-700 font-semibold transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <span>{canEditSub ? 'Open & Edit' : 'View'}</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filteredSubjects.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-sm text-slate-500">
                    No subjects match your current search or filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </motion.div>
  );
};
