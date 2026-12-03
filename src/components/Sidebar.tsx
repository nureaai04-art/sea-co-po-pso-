import React from 'react';
import {
  BookOpen,
  Eye,
  FileBarChart2,
  GraduationCap,
  History,
  LayoutDashboard,
  LogOut,
  Settings,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { SubjectConfig, UserProfile } from '../types/academic';

export type AdminRoute =
  | 'overview'
  | 'students'
  | 'teachers'
  | 'reports'
  | 'audit'
  | 'settings'
  | 'subject';

interface SidebarProps {
  user: UserProfile;
  subjects: SubjectConfig[];
  activeRoute: AdminRoute;
  activeSubjectId: string | null;
  onNavigate: (route: AdminRoute, subjectId?: string) => void;
  onSignOut: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  user,
  subjects,
  activeRoute,
  activeSubjectId,
  onNavigate,
  onSignOut,
  mobileOpen,
  onCloseMobile,
}) => {
  const isAdmin = user.role === 'ADMIN';

  const editableSubjects = isAdmin
    ? subjects
    : subjects.filter((s) => user.assignedSubjectIds.includes(s.id));
  const viewOnlySubjects = isAdmin
    ? []
    : subjects.filter((s) => !user.assignedSubjectIds.includes(s.id));

  const navItems: Array<{
    id: AdminRoute;
    label: string;
    icon: React.FC<{ className?: string }>;
    adminOnly?: boolean;
  }> = [
    { id: 'overview', label: isAdmin ? 'Admin Dashboard' : 'All Subjects Overview', icon: LayoutDashboard },
    { id: 'students', label: 'Master Students', icon: Users, adminOnly: true },
    { id: 'teachers', label: 'Faculty & Assignments', icon: UserCheck, adminOnly: true },
    { id: 'reports', label: 'Consolidated Reports', icon: FileBarChart2 },
    { id: 'audit', label: 'Audit History', icon: History, adminOnly: true },
    { id: 'settings', label: 'System Settings', icon: Settings },
  ];

  const visibleItems = navItems.filter((item) => !item.adminOnly || isAdmin);

  const renderSubjectButton = (sub: SubjectConfig, readOnly: boolean) => {
    const active = activeRoute === 'subject' && activeSubjectId === sub.id;
    return (
      <button
        key={sub.id}
        type="button"
        onClick={() => {
          onNavigate('subject', sub.id);
          onCloseMobile();
        }}
        className={`w-full flex items-start gap-2.5 px-3 py-2 rounded-xl text-left transition-all cursor-pointer ${
          active
            ? 'bg-white/15 text-white ring-1 ring-cyan-400/40'
            : 'text-slate-300 hover:bg-white/8 hover:text-white'
        }`}
      >
        {readOnly ? (
          <Eye className="w-3.5 h-3.5 shrink-0 mt-1 text-slate-400" />
        ) : (
          <BookOpen className="w-3.5 h-3.5 shrink-0 mt-1 text-cyan-300" />
        )}
        <div className="min-w-0">
          <div className="text-xs font-mono font-semibold text-cyan-200 truncate">
            {sub.code}
          </div>
          <div className="text-xs text-slate-200/90 truncate">{sub.name}</div>
        </div>
      </button>
    );
  };

  const isSem7 =
    user.semesterId === 'SEM7' ||
    user.username?.toLowerCase() === 'admin_sem7' ||
    subjects.some((s) => s.semesterId === 'SEM7' || (s.semester || '').toLowerCase().includes('7th'));

  const sidebarContent = (
    <div className="h-full flex flex-col bg-[#0B1F44] text-slate-100 w-72 shrink-0">
      {/* Brand Block */}
      <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center shrink-0 shadow-sm">
            <GraduationCap className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-white truncate">SEA College OBE</div>
            <div className="text-xs text-cyan-200/80 truncate">
              {isSem7 ? '7th Sem · AI&DS' : '3rd Sem · Section D'}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-lg text-slate-300 hover:bg-white/10 cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary Navigation */}
      <div className="flex-1 overflow-y-auto erp-scroll px-3 py-4 space-y-6">
        <div className="space-y-1">
          <div className="px-3 pb-1.5 text-[11px] font-semibold tracking-wider text-slate-400">
            Workspace
          </div>
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id);
                  onCloseMobile();
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-gradient-to-r from-blue-600 to-cyan-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-white/8 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Editable / Assigned Subjects */}
        <div className="space-y-1">
          <div className="px-3 pb-1.5 text-[11px] font-semibold tracking-wider text-slate-400">
            {isAdmin
              ? `All Subjects (${editableSubjects.length})`
              : `My Subject · Editable (${editableSubjects.length})`}
          </div>
          {editableSubjects.length === 0 ? (
            <div className="px-3 py-2 text-xs text-slate-400">No subjects assigned.</div>
          ) : (
            editableSubjects.map((sub) => renderSubjectButton(sub, false))
          )}
        </div>

        {/* Other Subjects (View Only for Subject Teachers) */}
        {viewOnlySubjects.length > 0 && (
          <div className="space-y-1">
            <div className="px-3 pb-1.5 text-[11px] font-semibold tracking-wider text-slate-400">
              Other Subjects · View Only ({viewOnlySubjects.length})
            </div>
            {viewOnlySubjects.map((sub) => renderSubjectButton(sub, true))}
          </div>
        )}
      </div>

      {/* User Account Footer */}
      <div className="p-4 border-t border-white/10 bg-black/15">
        <div className="mb-3 min-w-0">
          <div className="text-xs font-semibold text-white truncate">{user.displayName}</div>
          <div className="text-[11px] text-slate-300 truncate">
            {user.role === 'ADMIN' ? 'Admin – Class Teacher' : 'Subject Teacher'} · {user.username}
          </div>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block h-screen sticky top-0 shrink-0">{sidebarContent}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/50" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
};
