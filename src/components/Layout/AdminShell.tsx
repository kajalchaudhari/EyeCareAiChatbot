import React, { useMemo, useState, useRef, useEffect } from 'react';
import {
  LayoutDashboard,
  CalendarDays,
  Users,
  Stethoscope,
  Clock,
  MessageSquareHeart,
  MessageCircle,
  BarChart3,
  Settings,
  Search,
  Bell,
  LogOut,
  Menu,
  X,
  Eye,
  ExternalLink,
  UserCheck,
  ChevronDown,
} from 'lucide-react';
import type {
  Appointment,
  ClinicSettings,
  Doctor,
  Patient,
  UserRole,
  WhatsAppConversation,
} from '../../types.ts';
import { formatShortDate, formatTime12h } from '../../utils/format.ts';

export type AdminPageId =
  | 'dashboard'
  | 'appointments'
  | 'patients'
  | 'doctors'
  | 'schedules'
  | 'chatbot'
  | 'whatsapp'
  | 'reports'
  | 'settings';

export const ROLE_ALLOWED_PAGES: Record<UserRole, AdminPageId[]> = {
  Admin: [
    'dashboard',
    'appointments',
    'patients',
    'doctors',
    'schedules',
    'chatbot',
    'whatsapp',
    'reports',
    'settings',
  ],
  Receptionist: ['dashboard', 'appointments', 'patients', 'doctors', 'schedules', 'chatbot', 'whatsapp'],
  Doctor: ['dashboard', 'appointments', 'schedules', 'patients', 'chatbot'],
  Patient: ['chatbot'],
};

const NAV_ITEMS: Array<{ id: AdminPageId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'appointments', label: 'Appointments', icon: CalendarDays },
  { id: 'patients', label: 'Patients', icon: Users },
  { id: 'doctors', label: 'Doctors', icon: Stethoscope },
  { id: 'schedules', label: 'Doctor Schedules', icon: Clock },
  { id: 'chatbot', label: 'AI Chatbot', icon: MessageSquareHeart },
  { id: 'whatsapp', label: 'WhatsApp Inbox', icon: MessageCircle },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'settings', label: 'Clinic Settings', icon: Settings },
];

interface AdminShellProps {
  activePage: AdminPageId;
  onNavigate: (page: AdminPageId) => void;
  role: UserRole;
  onRoleChange: (role: UserRole) => void;
  activeDoctorId: string;
  onActiveDoctorChange: (id: string) => void;
  onSwitchToPortal: () => void;
  onLogout: () => void;
  settings: ClinicSettings;
  doctors: Doctor[];
  patients: Patient[];
  appointments: Appointment[];
  conversations: WhatsAppConversation[];
  children: React.ReactNode;
}

export function AdminShell({
  activePage,
  onNavigate,
  role,
  onRoleChange,
  activeDoctorId,
  onActiveDoctorChange,
  onSwitchToPortal,
  onLogout,
  settings,
  doctors,
  patients,
  appointments,
  conversations,
  children,
}: AdminShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (searchRef.current && !searchRef.current.contains(target)) setSearchOpen(false);
      if (notifRef.current && !notifRef.current.contains(target)) setNotifOpen(false);
      if (profileRef.current && !profileRef.current.contains(target)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const allowedPages = ROLE_ALLOWED_PAGES[role];
  const visibleNav = NAV_ITEMS.filter((item) => allowedPages.includes(item.id));

  const notifications = useMemo(() => {
    const pendingApts = appointments
      .filter((a) => a.status === 'Pending')
      .slice(0, 4)
      .map((a) => {
        const patient = patients.find((p) => p.id === a.patientId);
        return {
          id: a.id,
          title: `Pending confirmation: ${patient?.fullName || a.patientId}`,
          meta: `${formatShortDate(a.date)} · ${formatTime12h(a.time)}`,
          page: 'appointments' as AdminPageId,
        };
      });
    const pendingMsgs = conversations
      .filter((c) => c.unreadCount > 0 || c.assignedTo === 'Unassigned')
      .slice(0, 3)
      .map((c) => ({
        id: c.id,
        title: `Enquiry from ${c.contactName}`,
        meta: `${c.status} · DEMO Inbox`,
        page: 'whatsapp' as AdminPageId,
      }));
    return [...pendingApts, ...pendingMsgs];
  }, [appointments, patients, conversations]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return { patients: [], doctors: [], appointments: [] };
    return {
      patients: patients
        .filter(
          (p) =>
            p.fullName.toLowerCase().includes(q) ||
            p.id.toLowerCase().includes(q) ||
            p.phone.toLowerCase().includes(q)
        )
        .slice(0, 4),
      doctors: doctors
        .filter(
          (d) =>
            d.fullName.toLowerCase().includes(q) || d.specialization.toLowerCase().includes(q)
        )
        .slice(0, 3),
      appointments: appointments
        .filter((a) => a.id.toLowerCase().includes(q) || a.consultationType.toLowerCase().includes(q))
        .slice(0, 3),
    };
  }, [searchQuery, patients, doctors, appointments]);

  const hasSearchResults =
    searchResults.patients.length > 0 ||
    searchResults.doctors.length > 0 ||
    searchResults.appointments.length > 0;

  const currentDoctor = doctors.find((d) => d.id === activeDoctorId) || doctors[0];

  const handleNavClick = (id: AdminPageId) => {
    onNavigate(id);
    setSidebarOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#1E293B] flex">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/35 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 ease-out lg:translate-x-0 lg:static lg:z-auto ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={() => handleNavClick('dashboard')}
            className="flex items-center gap-2.5 text-left min-w-0"
          >
            <div className="w-8 h-8 rounded-lg bg-[#2563EB] text-white flex items-center justify-center shrink-0">
              <Eye className="w-4 h-4" />
            </div>
            <span className="font-semibold text-base text-slate-900 truncate">
              {settings.logoText}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
            className="p-1.5 text-slate-500 hover:text-slate-800 lg:hidden"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Clinic navigation">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            const unreadTotal =
              item.id === 'whatsapp'
                ? conversations.reduce((sum, c) => sum + c.unreadCount, 0)
                : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#2563EB]/10 text-[#2563EB]'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="flex-1 text-left truncate">{item.label}</span>
                {unreadTotal > 0 && (
                  <span className="text-xs font-mono tabular-nums text-[#2563EB] font-semibold">
                    {unreadTotal}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 space-y-2 shrink-0">
          <button
            type="button"
            onClick={onSwitchToPortal}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm font-medium text-[#0D9488] bg-[#14B8A6]/10 hover:bg-[#14B8A6]/15 transition-colors whitespace-nowrap"
          >
            <span className="truncate">Patient Portal</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          </button>
          <p className="px-2 text-[11px] leading-snug text-slate-500">
            Demo Mode · Fictional clinic records stored locally on server
          </p>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
              className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 lg:hidden shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0 hidden sm:block">
              <p className="text-sm font-semibold text-slate-900 truncate">
                {settings.clinicName}
              </p>
              <p className="text-xs text-slate-500 truncate">
                {role === 'Doctor' && currentDoctor
                  ? `${currentDoctor.fullName} · ${currentDoctor.specialization}`
                  : `${role} View · Demo Role Switcher`}
              </p>
            </div>
          </div>

          {/* Search */}
          <div ref={searchRef} className="relative flex-1 max-w-md hidden md:block">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="Search patients, doctors, or appointment ID..."
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
            />
            {searchOpen && searchQuery.trim().length > 0 && (
              <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-lg shadow-lg py-2 z-50 max-h-80 overflow-y-auto">
                {!hasSearchResults ? (
                  <p className="px-4 py-3 text-xs text-slate-500">No matching records found.</p>
                ) : (
                  <>
                    {searchResults.patients.length > 0 && (
                      <div className="px-3 py-1">
                        <p className="text-[11px] font-medium text-slate-400 px-1 mb-1">Patients</p>
                        {searchResults.patients.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setSearchOpen(false);
                              setSearchQuery('');
                              if (allowedPages.includes('patients')) onNavigate('patients');
                            }}
                            className="w-full flex items-center justify-between px-2 py-1.5 rounded-md hover:bg-slate-50 text-left text-sm"
                          >
                            <span className="font-medium text-slate-800 truncate">{p.fullName}</span>
                            <span className="text-xs font-mono text-slate-400 shrink-0 ml-2">{p.id}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {searchResults.doctors.length > 0 && (
                      <div className="px-3 py-1 border-t border-slate-100 mt-1">
                        <p className="text-[11px] font-medium text-slate-400 px-1 mb-1">Doctors</p>
                        {searchResults.doctors.map((d) => (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => {
                              setSearchOpen(false);
                              setSearchQuery('');
                              if (allowedPages.includes('doctors')) onNavigate('doctors');
                            }}
                            className="w-full flex items-center justify-between px-2 py-1.5 rounded-md hover:bg-slate-50 text-left text-sm"
                          >
                            <span className="font-medium text-slate-800 truncate">{d.fullName}</span>
                            <span className="text-xs text-slate-500 shrink-0 ml-2">{d.specialization}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {searchResults.appointments.length > 0 && (
                      <div className="px-3 py-1 border-t border-slate-100 mt-1">
                        <p className="text-[11px] font-medium text-slate-400 px-1 mb-1">Appointments</p>
                        {searchResults.appointments.map((a) => (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => {
                              setSearchOpen(false);
                              setSearchQuery('');
                              if (allowedPages.includes('appointments')) onNavigate('appointments');
                            }}
                            className="w-full flex items-center justify-between px-2 py-1.5 rounded-md hover:bg-slate-50 text-left text-sm"
                          >
                            <span className="text-slate-800 truncate">{a.consultationType}</span>
                            <span className="text-xs font-mono text-slate-400 shrink-0 ml-2">{a.id}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {/* Right controls */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Notifications */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setProfileOpen(false);
                }}
                aria-label="Notifications"
                className="relative p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors"
              >
                <Bell className="w-4 h-4" />
                {notifications.length > 0 && (
                  <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#2563EB] text-white text-[10px] font-mono leading-4 text-center">
                    {notifications.length}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-lg shadow-lg py-2 z-50">
                  <div className="px-4 py-2 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">Action Queue</span>
                    <span className="text-[11px] text-slate-500 tabular-nums">{notifications.length} items</span>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <p className="px-4 py-5 text-xs text-slate-500 text-center">All caught up.</p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            if (allowedPages.includes(n.page)) onNavigate(n.page);
                          }}
                          className="w-full px-4 py-2.5 text-left hover:bg-slate-50 transition-colors"
                        >
                          <p className="text-xs font-medium text-slate-800 truncate">{n.title}</p>
                          <p className="text-[11px] text-slate-500 mt-0.5">{n.meta}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile & Demo Role Switcher */}
            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
              >
                <div className="w-7 h-7 rounded-lg bg-slate-900 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                  {role[0]}
                </div>
                <span className="text-xs font-medium text-slate-800 hidden sm:inline">{role}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>
              {profileOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-white border border-slate-200 rounded-lg shadow-lg p-2 z-50">
                  <div className="px-2.5 py-2 border-b border-slate-100 mb-1.5">
                    <p className="text-xs font-semibold text-slate-900">Demo Role Switcher</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      For preview only — not production authentication.
                    </p>
                  </div>
                  <div className="space-y-0.5">
                    {(['Admin', 'Receptionist', 'Doctor', 'Patient'] as UserRole[]).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => {
                          onRoleChange(r);
                          setProfileOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-xs font-medium transition-colors ${
                          role === r
                            ? 'bg-[#2563EB]/10 text-[#2563EB]'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <UserCheck className="w-3.5 h-3.5" />
                          {r}
                        </span>
                        {role === r && <span className="text-[11px]">Active</span>}
                      </button>
                    ))}
                  </div>
                  {role === 'Doctor' && (
                    <div className="mt-2 pt-2 border-t border-slate-100 px-2">
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Preview Doctor Profile
                      </label>
                      <select
                        value={activeDoctorId}
                        onChange={(e) => onActiveDoctorChange(e.target.value)}
                        className="w-full h-8 px-2 rounded-md border border-slate-200 text-xs text-slate-800 bg-white"
                      >
                        {doctors.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.fullName}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="mt-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        onLogout();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-xs font-medium text-rose-700 hover:bg-rose-50 transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Exit Admin Console
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onLogout}
              title="Exit to Patient Portal"
              aria-label="Logout"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Logout
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1400px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
