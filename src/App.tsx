/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { apiClient, setApiDemoRole, type BootstrapPayload } from './services/apiClient.ts';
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

function EyeCareApp() {
  const { showToast } = useToast();
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // App mode: 'admin' console or 'portal' patient-facing site
  const [mode, setMode] = useState<'admin' | 'portal'>('admin');
  const [role, setRole] = useState<UserRole>('Admin');
  const [activePage, setActivePage] = useState<AdminPageId>('dashboard');
  const [activeDoctorId, setActiveDoctorId] = useState('DOC-101');
  const [scheduleDoctorId, setScheduleDoctorId] = useState<string | undefined>(undefined);

  // Quick action triggers from Dashboard
  const [openCreateApt, setOpenCreateApt] = useState(false);
  const [openAddPatient, setOpenAddPatient] = useState(false);
  const [openAddDoctor, setOpenAddDoctor] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const payload = await apiClient.bootstrap();
      setData(payload);
      setLoadError('');
      if (payload.doctors.length > 0) {
        setActiveDoctorId((curr) =>
          payload.doctors.some((d) => d.id === curr) ? curr : payload.doctors[0].id
        );
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load EyeCare AI backend data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleRoleChange = (nextRole: UserRole) => {
    setRole(nextRole);
    setApiDemoRole(nextRole);
    if (nextRole === 'Patient') {
      setMode('portal');
      showToast('Switched to Patient Portal (Demo View).', 'info');
      return;
    }
    setMode('admin');
    const allowed = ROLE_ALLOWED_PAGES[nextRole];
    if (!allowed.includes(activePage)) {
      setActivePage(allowed[0]);
    }
    showToast(`Switched to ${nextRole} demo role.`, 'info');
  };

  const handleResetDemo = async () => {
    try {
      const res = await apiClient.resetDemo();
      setData(res.data);
      showToast('Demo data reset to initial fictional records.');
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

  if (loadError || !data) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-xl border border-slate-200 p-6 text-center space-y-3">
          <h1 className="text-lg font-semibold text-slate-900">Unable to load clinic data</h1>
          <p className="text-sm text-slate-600">{loadError}</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadData();
            }}
            className="px-4 py-2 rounded-lg bg-[#2563EB] text-white text-xs font-medium"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (mode === 'portal') {
    return (
      <PatientPortal
        settings={data.settings}
        doctors={data.doctors}
        patients={data.patients}
        appointments={data.appointments}
        onRefresh={loadData}
        onOpenAdmin={() => {
          if (role === 'Patient') {
            setRole('Admin');
            setApiDemoRole('Admin');
          }
          setMode('admin');
        }}
      />
    );
  }

  const allowedPages = ROLE_ALLOWED_PAGES[role];
  const currentPage = allowedPages.includes(activePage) ? activePage : allowedPages[0];

  return (
    <AdminShell
      activePage={currentPage}
      onNavigate={setActivePage}
      role={role}
      onRoleChange={handleRoleChange}
      activeDoctorId={activeDoctorId}
      onActiveDoctorChange={setActiveDoctorId}
      onSwitchToPortal={() => setMode('portal')}
      onLogout={() => {
        setMode('portal');
        showToast('Exited Admin Console to Patient Portal.', 'info');
      }}
      settings={data.settings}
      doctors={data.doctors}
      patients={data.patients}
      appointments={data.appointments}
      conversations={data.conversations}
    >
      {currentPage === 'dashboard' && (
        <DashboardView
          role={role}
          activeDoctorId={activeDoctorId}
          doctors={data.doctors}
          patients={data.patients}
          appointments={data.appointments}
          conversations={data.conversations}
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
          activeDoctorId={activeDoctorId}
          settings={data.settings}
          doctors={data.doctors}
          patients={data.patients}
          appointments={data.appointments}
          onRefresh={loadData}
          openCreateOnMount={openCreateApt}
          onConsumeOpenCreate={() => setOpenCreateApt(false)}
        />
      )}

      {currentPage === 'patients' && (
        <PatientsView
          patients={data.patients}
          appointments={data.appointments}
          doctors={data.doctors}
          onRefresh={loadData}
          openAddOnMount={openAddPatient}
          onConsumeOpenAdd={() => setOpenAddPatient(false)}
        />
      )}

      {currentPage === 'doctors' && (
        <DoctorsView
          doctors={data.doctors}
          canEdit={role === 'Admin'}
          onRefresh={loadData}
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
          activeDoctorId={activeDoctorId}
          initialDoctorId={scheduleDoctorId}
          doctors={data.doctors}
          settings={data.settings}
          onRefresh={loadData}
        />
      )}

      {currentPage === 'chatbot' && (
        <ChatbotView settings={data.settings} onRefreshData={loadData} />
      )}

      {currentPage === 'whatsapp' && (
        <WhatsAppInboxView
          conversations={data.conversations}
          whatsappStatus={data.whatsappStatus}
          onRefresh={loadData}
        />
      )}

      {currentPage === 'reports' && (
        <ReportsView
          doctors={data.doctors}
          patients={data.patients}
          appointments={data.appointments}
        />
      )}

      {currentPage === 'settings' && (
        <SettingsView
          settings={data.settings}
          persistenceLabel={data.persistenceLabel}
          onRefresh={loadData}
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
