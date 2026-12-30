/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import {
  apiClient,
  hasAuthToken,
  setAuthToken,
  type BootstrapPayload,
  type PublicBootstrapPayload,
  type StaffUserSummary,
} from './services/apiClient.ts';
import type { UserRole } from './types.ts';
import { AdminShell, ROLE_ALLOWED_PAGES, type AdminPageId } from './components/Layout/AdminShell.tsx';
import { ToastProvider, useToast } from './components/Layout/ToastProvider.tsx';
import { DashboardView } from './components/Admin/DashboardView.tsx';
import { PatientsView } from './components/Admin/PatientsView.tsx';
import { DoctorsView } from './components/Admin/DoctorsView.tsx';
import { AppointmentsView } from './components/Admin/AppointmentsView.tsx';
import { SchedulesView } from './components/Admin/SchedulesView.tsx';
import { ChatbotView } from './components/Admin/ChatbotView.tsx';
import { WhatsAppInboxView } from './components/Admin/WhatsAppInboxView.tsx';
import { ReportsView } from './components/Admin/ReportsView.tsx';
import { SettingsView } from './components/Admin/SettingsView.tsx';
import { PatientPortal } from './components/PatientPortal/PatientPortal.tsx';
import { StaffLoginView } from './components/Auth/StaffLoginView.tsx';

function EyeCareApp() {
  const { showToast } = useToast();
  const [publicData, setPublicData] = useState<PublicBootstrapPayload | null>(null);
  const [adminData, setAdminData] = useState<BootstrapPayload | null>(null);
  const [currentUser, setCurrentUser] = useState<StaffUserSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Public Patient Portal loads first (no patient PII exposed without staff sign-in)
  const [mode, setMode] = useState<'portal' | 'login' | 'admin'>('portal');
  const [activePage, setActivePage] = useState<AdminPageId>('dashboard');
  const [activeDoctorId, setActiveDoctorId] = useState('DOC-101');
  const [scheduleDoctorId, setScheduleDoctorId] = useState<string | undefined>(undefined);

  // Quick action triggers from Dashboard
  const [openCreateApt, setOpenCreateApt] = useState(false);
  const [openAddPatient, setOpenAddPatient] = useState(false);
  const [openAddDoctor, setOpenAddDoctor] = useState(false);

  const loadPublic = useCallback(async () => {
    try {
      const [payload, authStatus] = await Promise.all([
        apiClient.publicBootstrap(),
        apiClient.authStatus().catch(() => null),
      ]);
      setPublicData(payload);
      setLoadError('');
      if (payload.doctors.length > 0) {
        setActiveDoctorId((curr) =>
          payload.doctors.some((d) => d.id === curr) ? curr : payload.doctors[0].id
        );
      }
      if (authStatus?.currentUser) {
        const user = authStatus.currentUser;
        setCurrentUser(user);
        if (user.doctorId) setActiveDoctorId(user.doctorId);
        const allowed = ROLE_ALLOWED_PAGES[user.role];
        setActivePage((curr) => (allowed.includes(curr) ? curr : allowed[0]));
        try {
          const adminPayload = await apiClient.bootstrap();
          setAdminData(adminPayload);
          setPublicData({
            settings: adminPayload.settings,
            doctors: adminPayload.doctors.filter((d) => d.active),
          });
        } catch {
          setCurrentUser(null);
          setAdminData(null);
        }
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load EyeCare AI clinic portal.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAdminData = useCallback(async () => {
    if (!hasAuthToken() && !currentUser) return;
    try {
      const payload = await apiClient.bootstrap();
      setAdminData(payload);
      setPublicData({
        settings: payload.settings,
        doctors: payload.doctors.filter((d) => d.active),
      });
      setLoadError('');
      if (payload.doctors.length > 0) {
        setActiveDoctorId((curr) =>
          payload.doctors.some((d) => d.id === curr) ? curr : payload.doctors[0].id
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load Admin Console data.';
      if (
        msg.toLowerCase().includes('session') ||
        msg.toLowerCase().includes('authentication') ||
        msg.toLowerCase().includes('password was updated')
      ) {
        setAuthToken(null);
        setCurrentUser(null);
        setAdminData(null);
        setMode('login');
      }
      showToast(msg, 'error');
    }
  }, [currentUser, showToast]);

  useEffect(() => {
    void loadPublic();
  }, [loadPublic]);

  const handleAuthenticated = async (token: string, user: StaffUserSummary) => {
    setAuthToken(token);
    setCurrentUser(user);
    if (user.doctorId) {
      setActiveDoctorId(user.doctorId);
    }
    const allowed = ROLE_ALLOWED_PAGES[user.role];
    setActivePage(allowed[0]);
    setMode('admin');
    await loadAdminData();
    showToast(`Signed in as ${user.fullName} (${user.role}).`);
  };

  const handleLogout = async () => {
    try {
      await apiClient.authLogout();
    } catch {
      // Ignore network errors during sign-out
    }
    setAuthToken(null);
    setCurrentUser(null);
    setAdminData(null);
    setMode('portal');
    showToast('Signed out of Admin Console.', 'info');
  };

  const handleResetDemo = async () => {
    try {
      const res = await apiClient.resetDemo();
      setAdminData(res.data);
      setPublicData({
        settings: res.data.settings,
        doctors: res.data.doctors.filter((d) => d.active),
      });
      showToast('Demo data reset (staff accounts preserved).');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Reset failed.', 'error');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <p className="text-sm font-semibold text-slate-900">Loading EyeCare AI...</p>
          <p className="text-xs text-slate-500">Connecting to clinic workspace</p>
        </div>
      </div>
    );
  }

  if (loadError || !publicData) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-xl border border-slate-200 p-6 text-center space-y-3">
          <h1 className="text-lg font-semibold text-slate-900">Unable to load clinic data</h1>
          <p className="text-sm text-slate-600">{loadError}</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadPublic();
            }}
            className="px-4 py-2 rounded-lg bg-[#2563EB] text-white text-xs font-medium"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (mode === 'login') {
    return (
      <StaffLoginView
        clinicName={publicData.settings.clinicName}
        onAuthenticated={(token, user) => void handleAuthenticated(token, user)}
        onBackToPortal={() => setMode('portal')}
      />
    );
  }

  if (mode === 'portal' || !currentUser || !adminData) {
    return (
      <PatientPortal
        settings={publicData.settings}
        doctors={publicData.doctors}
        patients={currentUser && adminData ? adminData.patients : []}
        appointments={currentUser && adminData ? adminData.appointments : []}
        onRefresh={currentUser ? loadAdminData : loadPublic}
        onOpenAdmin={() => {
          if (currentUser && (hasAuthToken() || adminData)) {
            setMode('admin');
          } else {
            setMode('login');
          }
        }}
      />
    );
  }

  const role: UserRole = currentUser.role;
  const allowedPages = ROLE_ALLOWED_PAGES[role];
  const currentPage = allowedPages.includes(activePage) ? activePage : allowedPages[0];
  const effectiveDoctorId = currentUser.doctorId || activeDoctorId;

  return (
    <AdminShell
      activePage={currentPage}
      onNavigate={setActivePage}
      role={role}
      currentUser={currentUser}
      activeDoctorId={effectiveDoctorId}
      onSwitchToPortal={() => setMode('portal')}
      onLogout={() => void handleLogout()}
      settings={adminData.settings}
      doctors={adminData.doctors}
      patients={adminData.patients}
      appointments={adminData.appointments}
      conversations={adminData.conversations}
    >
      {currentPage === 'dashboard' && (
        <DashboardView
          role={role}
          activeDoctorId={effectiveDoctorId}
          doctors={adminData.doctors}
          patients={adminData.patients}
          appointments={adminData.appointments}
          conversations={adminData.conversations}
          onNavigate={setActivePage}
          onQuickBook={() => {
            setOpenCreateApt(true);
            setActivePage('appointments');
          }}
          onQuickAddPatient={() => {
            setOpenAddPatient(true);
            setActivePage('patients');
          }}
          onQuickAddDoctor={() => {
            setOpenAddDoctor(true);
            setActivePage('doctors');
          }}
        />
      )}

      {currentPage === 'appointments' && (
        <AppointmentsView
          role={role}
          activeDoctorId={effectiveDoctorId}
          settings={adminData.settings}
          doctors={adminData.doctors}
          patients={adminData.patients}
          appointments={adminData.appointments}
          onRefresh={loadAdminData}
          openCreateOnMount={openCreateApt}
          onConsumeOpenCreate={() => setOpenCreateApt(false)}
        />
      )}

      {currentPage === 'patients' && (
        <PatientsView
          patients={adminData.patients}
          appointments={adminData.appointments}
          doctors={adminData.doctors}
          onRefresh={loadAdminData}
          openAddOnMount={openAddPatient}
          onConsumeOpenAdd={() => setOpenAddPatient(false)}
        />
      )}

      {currentPage === 'doctors' && (
        <DoctorsView
          doctors={adminData.doctors}
          canEdit={role === 'Admin'}
          onRefresh={loadAdminData}
          onOpenSchedule={(docId) => {
            setScheduleDoctorId(docId);
            setActivePage('schedules');
          }}
          openAddOnMount={openAddDoctor}
          onConsumeOpenAdd={() => setOpenAddDoctor(false)}
        />
      )}

      {currentPage === 'schedules' && (
        <SchedulesView
          role={role}
          activeDoctorId={effectiveDoctorId}
          initialDoctorId={scheduleDoctorId}
          doctors={adminData.doctors}
          settings={adminData.settings}
          onRefresh={loadAdminData}
        />
      )}

      {currentPage === 'chatbot' && (
        <ChatbotView settings={adminData.settings} onRefreshData={loadAdminData} />
      )}

      {currentPage === 'whatsapp' && (
        <WhatsAppInboxView
          conversations={adminData.conversations}
          whatsappStatus={adminData.whatsappStatus}
          onRefresh={loadAdminData}
        />
      )}

      {currentPage === 'reports' && (
        <ReportsView
          doctors={adminData.doctors}
          patients={adminData.patients}
          appointments={adminData.appointments}
        />
      )}

      {currentPage === 'settings' && (
        <SettingsView
          settings={adminData.settings}
          doctors={adminData.doctors}
          currentUserId={currentUser.id}
          isDemoData={adminData.isDemoData}
          persistenceLabel={adminData.persistenceLabel}
          onRefresh={loadAdminData}
          onResetDemo={handleResetDemo}
        />
      )}
    </AdminShell>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <EyeCareApp />
    </ToastProvider>
  );
}
