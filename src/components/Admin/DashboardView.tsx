import { useMemo } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  CalendarPlus,
  UserPlus,
  Stethoscope,
  Clock,
  ArrowRight,
  MessageCircle,
} from 'lucide-react';
import type {
  Appointment,
  Doctor,
  Patient,
  UserRole,
  WhatsAppConversation,
} from '../../types.ts';
import type { AdminPageId } from '../Layout/AdminShell.tsx';
import {
  addDaysISO,
  formatShortDate,
  formatTime12h,
  formatRelativeTime,
  getTodayISO,
} from '../../utils/format.ts';
import { DoctorAvatar } from '../Shared/DoctorAvatar.tsx';
import { AppointmentStatusText, DoctorAvailabilityText } from '../Shared/StatusText.tsx';

interface DashboardViewProps {
  role: UserRole;
  activeDoctorId: string;
  doctors: Doctor[];
  patients: Patient[];
  appointments: Appointment[];
  conversations: WhatsAppConversation[];
  onNavigate: (page: AdminPageId) => void;
  onQuickBook: () => void;
  onQuickAddPatient: () => void;
  onQuickAddDoctor: () => void;
}

export function DashboardView({
  role,
  activeDoctorId,
  doctors,
  patients,
  appointments,
  conversations,
  onNavigate,
  onQuickBook,
  onQuickAddPatient,
  onQuickAddDoctor,
}: DashboardViewProps) {
  const today = getTodayISO();

  const scopedAppointments = useMemo(() => {
    if (role === 'Doctor') {
      return appointments.filter((a) => a.doctorId === activeDoctorId);
    }
    return appointments;
  }, [appointments, role, activeDoctorId]);

  const metrics = useMemo(() => {
    const todays = scopedAppointments.filter((a) => a.date === today && a.status !== 'Cancelled').length;
    const upcoming = scopedAppointments.filter((a) => a.date > today && a.status !== 'Cancelled').length;
    const pending = scopedAppointments.filter((a) => a.status === 'Pending').length;
    const cancelled = scopedAppointments.filter((a) => a.status === 'Cancelled').length;
    const availableDoctors = doctors.filter((d) => d.active && d.availabilityStatus === 'Available').length;
    return {
      totalPatients: patients.length,
      todays,
      upcoming,
      availableDoctors,
      pending,
      cancelled,
    };
  }, [scopedAppointments, patients.length, doctors, today]);

  const weeklyTrend = useMemo(() => {
    const days = [];
    for (let i = -6; i <= 0; i++) {
      const dateStr = addDaysISO(today, i);
      const dayApts = scopedAppointments.filter((a) => a.date === dateStr);
      days.push({
        label: formatShortDate(dateStr),
        total: dayApts.length,
        confirmed: dayApts.filter((a) => a.status === 'Confirmed' || a.status === 'Completed').length,
      });
    }
    return days;
  }, [scopedAppointments, today]);

  const statusBreakdown = useMemo(() => {
    const statuses: Appointment['status'][] = ['Confirmed', 'Completed', 'Pending', 'Cancelled', 'No Show'];
    return statuses.map((s) => ({
      name: s,
      count: scopedAppointments.filter((a) => a.status === s).length,
    }));
  }, [scopedAppointments]);

  const recentAppointments = useMemo(() => {
    return [...scopedAppointments]
      .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
      .slice(0, 6);
  }, [scopedAppointments]);

  const recentEnquiries = useMemo(() => {
    return [...conversations]
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
      .slice(0, 4);
  }, [conversations]);

  const kpiCards = [
    { label: 'Total Patients', value: metrics.totalPatients, note: 'Fictional demo registry' },
    { label: "Today's Appointments", value: metrics.todays, note: 'Excludes cancelled' },
    { label: 'Upcoming Appointments', value: metrics.upcoming, note: 'Scheduled after today' },
    { label: 'Available Doctors', value: metrics.availableDoctors, note: `of ${doctors.filter((d) => d.active).length} active` },
    { label: 'Pending Appointments', value: metrics.pending, note: 'Awaiting confirmation' },
    { label: 'Cancelled Appointments', value: metrics.cancelled, note: 'Slots released' },
  ];

  return (
    <div className="space-y-6">
      {/* Header + Quick Actions */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {role === 'Doctor' ? 'Doctor Overview' : 'Clinic Dashboard'}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Live metrics calculated from clinic appointments, patients, and doctor schedules · Fictional demo dataset
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onQuickBook}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <CalendarPlus className="w-3.5 h-3.5" />
            Book Appointment
          </button>
          {(role === 'Admin' || role === 'Receptionist') && (
            <button
              type="button"
              onClick={onQuickAddPatient}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Add Patient
            </button>
          )}
          {role === 'Admin' && (
            <button
              type="button"
              onClick={onQuickAddDoctor}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <Stethoscope className="w-3.5 h-3.5" />
              Add Doctor
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('schedules')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <Clock className="w-3.5 h-3.5" />
            View Schedule
          </button>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {kpiCards.map((kpi) => (
          <div key={kpi.label} className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-medium text-slate-500 truncate">{kpi.label}</p>
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-2">
              {kpi.value}
            </p>
            <p className="text-[11px] text-slate-400 mt-1 truncate">{kpi.note}</p>
          </div>
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Weekly Appointment Trends</h2>
              <p className="text-xs text-slate-500">Total bookings vs confirmed/completed over the last 7 days</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate(role === 'Admin' ? 'reports' : 'appointments')}
              className="text-xs font-medium text-[#2563EB] hover:underline whitespace-nowrap shrink-0"
            >
              View details
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={weeklyTrend} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E2E8F0',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="total"
                  name="Total Appointments"
                  stroke="#2563EB"
                  strokeWidth={2.2}
                  dot={{ r: 3.5, fill: '#2563EB' }}
                  activeDot={{ r: 5 }}
                />
                <Line
                  type="monotone"
                  dataKey="confirmed"
                  name="Confirmed / Completed"
                  stroke="#14B8A6"
                  strokeWidth={2}
                  dot={{ r: 3, fill: '#14B8A6' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900">Appointment Status</h2>
            <p className="text-xs text-slate-500">Current distribution across all records</p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={statusBreakdown} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E2E8F0',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" name="Appointments" fill="#2563EB" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Grid: Recent Appointments + Doctors + Enquiries */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-sm font-semibold text-slate-900">Recent Appointments</h2>
            <button
              type="button"
              onClick={() => onNavigate('appointments')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline whitespace-nowrap"
            >
              All appointments
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-medium text-slate-500">
                  <th className="pb-2.5 pr-4">Patient</th>
                  <th className="pb-2.5 pr-4">Doctor</th>
                  <th className="pb-2.5 pr-4">Date & Time</th>
                  <th className="pb-2.5 pr-4">Source</th>
                  <th className="pb-2.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {recentAppointments.map((apt) => {
                  const patient = patients.find((p) => p.id === apt.patientId);
                  const doctor = doctors.find((d) => d.id === apt.doctorId);
                  return (
                    <tr key={apt.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 pr-4">
                        <p className="font-medium text-slate-900 whitespace-nowrap">
                          {patient?.fullName || apt.patientId}
                        </p>
                        <p className="text-xs text-slate-500 truncate max-w-[180px]">{apt.consultationType}</p>
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-700 whitespace-nowrap">
                        {doctor?.fullName || apt.doctorId}
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-600 font-mono tabular-nums whitespace-nowrap">
                        {formatShortDate(apt.date)} · {formatTime12h(apt.time)}
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-500 whitespace-nowrap">
                        {apt.bookingSource}
                      </td>
                      <td className="py-3 text-right">
                        <AppointmentStatusText status={apt.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-6">
          {/* Doctor Availability Overview */}
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="text-sm font-semibold text-slate-900">Doctor Availability</h2>
              <button
                type="button"
                onClick={() => onNavigate('schedules')}
                className="text-xs font-medium text-[#2563EB] hover:underline whitespace-nowrap"
              >
                Schedules
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {doctors.map((doc) => (
                <div key={doc.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <DoctorAvatar src={doc.avatarUrl} name={doc.fullName} size="sm" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">{doc.fullName}</p>
                      <p className="text-[11px] text-slate-500 truncate">{doc.specialization}</p>
                    </div>
                  </div>
                  <DoctorAvailabilityText status={doc.availabilityStatus} active={doc.active} />
                </div>
              ))}
            </div>
          </div>

          {/* Recent Enquiries */}
          {(role === 'Admin' || role === 'Receptionist') && (
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="text-sm font-semibold text-slate-900">Recent Patient Enquiries</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('whatsapp')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline whitespace-nowrap"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  Inbox
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {recentEnquiries.map((conv) => {
                  const last = conv.messages[conv.messages.length - 1];
                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => onNavigate('whatsapp')}
                      className="w-full py-2.5 text-left hover:bg-slate-50/70 transition-colors rounded px-1 -mx-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {conv.contactName}
                        </span>
                        <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                          {formatRelativeTime(conv.lastMessageAt)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 truncate mt-0.5">{last?.text || ''}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
