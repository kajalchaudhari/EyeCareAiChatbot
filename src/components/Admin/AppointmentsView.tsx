import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Search,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  List,
  XCircle,
  RefreshCw,
  BellRing,
} from 'lucide-react';
import type {
  Appointment,
  AppointmentStatus,
  AvailableSlotInfo,
  BookingSource,
  ClinicSettings,
  Doctor,
  Patient,
  UserRole,
} from '../../types.ts';
import { apiClient } from '../../services/apiClient.ts';
import {
  addDaysISO,
  formatCurrency,
  formatReadableDate,
  formatShortDate,
  formatTime12h,
  getTodayISO,
} from '../../utils/format.ts';
import { AppointmentStatusText } from '../Shared/StatusText.tsx';
import { Modal } from '../Shared/Modal.tsx';
import { useToast } from '../Layout/ToastProvider.tsx';

interface AppointmentsViewProps {
  role: UserRole;
  activeDoctorId: string;
  settings: ClinicSettings;
  doctors: Doctor[];
  patients: Patient[];
  appointments: Appointment[];
  onRefresh: () => Promise<void>;
  openCreateOnMount?: boolean;
  onConsumeOpenCreate?: () => void;
}

type ViewMode = 'list' | 'day' | 'week' | 'month';

const ALL_STATUSES: AppointmentStatus[] = [
  'Pending',
  'Confirmed',
  'Completed',
  'Cancelled',
  'No Show',
];

function getWeekDates(anchor: string): string[] {
  const [y, m, d] = anchor.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const diff = (dt.getDay() + 6) % 7; // Monday start
  const mon = addDaysISO(anchor, -diff);
  return Array.from({ length: 7 }, (_, i) => addDaysISO(mon, i));
}

function getMonthGrid(anchor: string): Array<{ date: string; inMonth: boolean }> {
  const [y, m] = anchor.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const startDow = first.getDay();
  const startDate = new Date(y, m - 1, 1 - startDow);
  const cells: Array<{ date: string; inMonth: boolean }> = [];
  for (let i = 0; i < 42; i++) {
    const dt = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
    const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    cells.push({ date: iso, inMonth: dt.getMonth() === m - 1 });
  }
  return cells;
}

export function AppointmentsView({
  role,
  activeDoctorId,
  settings,
  doctors,
  patients,
  appointments,
  onRefresh,
  openCreateOnMount,
  onConsumeOpenCreate,
}: AppointmentsViewProps) {
  const { showToast } = useToast();
  const today = getTodayISO();

  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [anchorDate, setAnchorDate] = useState(today);
  const [search, setSearch] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [filterDoctor, setFilterDoctor] = useState(role === 'Doctor' ? activeDoctorId : 'all');
  const [filterStatus, setFilterStatus] = useState<'all' | AppointmentStatus>('all');

  useEffect(() => {
    if (role === 'Doctor') setFilterDoctor(activeDoctorId);
  }, [role, activeDoctorId]);

  // Create modal state
  const [createOpen, setCreateOpen] = useState(Boolean(openCreateOnMount));
  const [patientId, setPatientId] = useState(patients[0]?.id || '');
  const [doctorId, setDoctorId] = useState(
    role === 'Doctor' ? activeDoctorId : doctors.find((d) => d.active)?.id || ''
  );
  const [consultationType, setConsultationType] = useState(
    settings.services[0]?.name || 'Comprehensive Eye Examination'
  );
  const [date, setDate] = useState(today);
  const [time, setTime] = useState('');
  const [bookingSource, setBookingSource] = useState<BookingSource>('Receptionist');
  const [notes, setNotes] = useState('');
  const [slots, setSlots] = useState<AvailableSlotInfo[]>([]);
  const [slotNotice, setSlotNotice] = useState('');
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // Reschedule modal
  const [rescheduleTarget, setRescheduleTarget] = useState<Appointment | null>(null);
  const [resDate, setResDate] = useState(today);
  const [resTime, setResTime] = useState('');
  const [resSlots, setResSlots] = useState<AvailableSlotInfo[]>([]);
  const [resNotice, setResNotice] = useState('');
  const [resLoading, setResLoading] = useState(false);

  // Detail modal
  const [selectedApt, setSelectedApt] = useState<Appointment | null>(null);

  useEffect(() => {
    if (openCreateOnMount) {
      setCreateOpen(true);
      onConsumeOpenCreate?.();
    }
  }, [openCreateOnMount, onConsumeOpenCreate]);

  useEffect(() => {
    if (!createOpen || !doctorId || !date) return;
    let cancelled = false;
    setLoadingSlots(true);
    setSlotNotice('');
    apiClient
      .getSlots(doctorId, date)
      .then((res) => {
        if (cancelled) return;
        setSlots(res.slots);
        if (res.isHoliday) setSlotNotice(`Clinic holiday: ${res.holidayName}`);
        else if (res.isOnLeave) setSlotNotice('Doctor is marked on leave on this date.');
        else if (res.isDayOff) setSlotNotice('Doctor does not have consulting hours on this day.');
        const firstOpen = res.slots.find((s) => s.available)?.time || '';
        setTime((prev) => (res.slots.some((s) => s.time === prev && s.available) ? prev : firstOpen));
      })
      .catch(() => {
        if (!cancelled) setSlotNotice('Unable to load slots.');
      })
      .finally(() => {
        if (!cancelled) setLoadingSlots(false);
      });
    return () => {
      cancelled = true;
    };
  }, [createOpen, doctorId, date]);

  useEffect(() => {
    if (!rescheduleTarget || !resDate) return;
    let cancelled = false;
    setResLoading(true);
    setResNotice('');
    apiClient
      .getSlots(rescheduleTarget.doctorId, resDate, rescheduleTarget.id)
      .then((res) => {
        if (cancelled) return;
        setResSlots(res.slots);
        if (res.isHoliday) setResNotice(`Clinic holiday: ${res.holidayName}`);
        else if (res.isOnLeave) setResNotice('Doctor is on leave on this date.');
        else if (res.isDayOff) setResNotice('Doctor is not available on this weekday.');
        const firstOpen = res.slots.find((s) => s.available)?.time || '';
        setResTime(firstOpen);
      })
      .catch(() => {
        if (!cancelled) setResNotice('Unable to load slots.');
      })
      .finally(() => {
        if (!cancelled) setResLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [rescheduleTarget, resDate]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return appointments
      .filter((a) => {
        if (role === 'Doctor' && a.doctorId !== activeDoctorId) return false;
        if (filterDoctor !== 'all' && a.doctorId !== filterDoctor) return false;
        if (filterStatus !== 'all' && a.status !== filterStatus) return false;
        if (filterDate && a.date !== filterDate) return false;
        if (q) {
          const patient = patients.find((p) => p.id === a.patientId);
          const doctor = doctors.find((d) => d.id === a.doctorId);
          const matches =
            a.id.toLowerCase().includes(q) ||
            a.consultationType.toLowerCase().includes(q) ||
            (patient?.fullName.toLowerCase().includes(q) ?? false) ||
            (doctor?.fullName.toLowerCase().includes(q) ?? false);
          if (!matches) return false;
        }
        return true;
      })
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  }, [appointments, patients, doctors, role, activeDoctorId, filterDoctor, filterStatus, filterDate, search]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!patientId || !doctorId || !date || !time) {
      setFormError('Please select a patient, doctor, date, and available time slot.');
      return;
    }
    setSaving(true);
    try {
      const { appointment } = await apiClient.createAppointment({
        patientId,
        doctorId,
        consultationType,
        date,
        time,
        bookingSource,
        status: 'Confirmed',
        notes,
      });
      await onRefresh();
      showToast(`Appointment ${appointment.id} confirmed for ${formatTime12h(time)}.`);
      setCreateOpen(false);
      setNotes('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to book slot.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (apt: Appointment, status: AppointmentStatus) => {
    try {
      const res = await apiClient.updateAppointment(apt.id, { status });
      await onRefresh();
      const notifyNote = res.whatsappNotification ? ` ${res.whatsappNotification.note}` : '';
      showToast(
        status === 'Cancelled'
          ? `Appointment ${apt.id} cancelled — slot ${formatTime12h(apt.time)} released.${notifyNote}`
          : `Updated ${apt.id} to ${status}.${notifyNote}`,
        res.whatsappNotification?.attempted && !res.whatsappNotification.delivered ? 'info' : 'success'
      );
      if (selectedApt?.id === apt.id) {
        setSelectedApt({ ...apt, status });
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Status update failed.', 'error');
    }
  };

  const handleReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget || !resDate || !resTime) return;
    setSaving(true);
    try {
      const res = await apiClient.updateAppointment(rescheduleTarget.id, {
        date: resDate,
        time: resTime,
        status: 'Confirmed',
      });
      await onRefresh();
      const notifyNote = res.whatsappNotification ? ` ${res.whatsappNotification.note}` : '';
      showToast(
        `Rescheduled ${rescheduleTarget.id} to ${formatShortDate(resDate)} at ${formatTime12h(resTime)}.${notifyNote}`,
        res.whatsappNotification?.attempted && !res.whatsappNotification.delivered ? 'info' : 'success'
      );
      setRescheduleTarget(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Reschedule failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const shiftAnchor = (dir: -1 | 1) => {
    if (viewMode === 'day') setAnchorDate(addDaysISO(anchorDate, dir));
    else if (viewMode === 'week') setAnchorDate(addDaysISO(anchorDate, dir * 7));
    else if (viewMode === 'month') {
      const [y, m] = anchorDate.split('-').map(Number);
      const dt = new Date(y, m - 1 + dir, 1);
      setAnchorDate(
        `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-01`
      );
    }
  };

  const weekDates = useMemo(() => getWeekDates(anchorDate), [anchorDate]);
  const monthGrid = useMemo(() => getMonthGrid(anchorDate), [anchorDate]);

  const calendarTitle = useMemo(() => {
    if (viewMode === 'day') return formatReadableDate(anchorDate);
    if (viewMode === 'week') return `${formatShortDate(weekDates[0])} – ${formatShortDate(weekDates[6])}`;
    const [y, m] = anchorDate.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  }, [viewMode, anchorDate, weekDates]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Appointments</h1>
          <p className="text-sm text-slate-500 mt-1">
            {filtered.length} matching records · Double-booking prevented and cancelled slots auto-released
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {(role === 'Admin' || role === 'Receptionist') && (
            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await apiClient.sendReminders();
                  await onRefresh();
                  showToast(
                    `Reminders for ${res.targetDate}: ${res.sent} sent, ${res.skippedOptOut} skipped (no opt-in), ${res.skippedAlreadySent} already sent${res.failed ? `, ${res.failed} failed` : ''}.`
                  );
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Unable to send reminders.', 'error');
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors whitespace-nowrap"
            >
              <BellRing className="w-3.5 h-3.5 text-[#14B8A6]" />
              Send Reminders
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setFormError('');
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New Appointment
          </button>
        </div>
      </div>

      {/* Toolbar: View Switch + Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'list', label: 'List', icon: List },
                { id: 'day', label: 'Daily', icon: CalendarDays },
                { id: 'week', label: 'Weekly', icon: CalendarDays },
                { id: 'month', label: 'Monthly', icon: CalendarDays },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setViewMode(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    viewMode === tab.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {viewMode !== 'list' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => shiftAnchor(-1)}
                aria-label="Previous period"
                className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-50"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs font-semibold text-slate-900 min-w-[140px] text-center tabular-nums">
                {calendarTitle}
              </span>
              <button
                type="button"
                onClick={() => shiftAnchor(1)}
                aria-label="Next period"
                className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-50"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setAnchorDate(today)}
                className="px-2.5 py-1.5 rounded-md border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Today
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search patient, doctor, or ID..."
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#F8FAFC] border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
            />
          </div>
          <input
            type="date"
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
            aria-label="Filter by date"
            className="w-full h-9 px-3 rounded-lg bg-[#F8FAFC] border border-slate-200 text-xs"
          />
          <select
            value={filterDoctor}
            disabled={role === 'Doctor'}
            onChange={(e) => setFilterDoctor(e.target.value)}
            className="w-full h-9 px-3 rounded-lg bg-[#F8FAFC] border border-slate-200 text-xs disabled:opacity-60"
          >
            <option value="all">All Doctors</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.fullName}
              </option>
            ))}
          </select>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as 'all' | AppointmentStatus)}
            className="w-full h-9 px-3 rounded-lg bg-[#F8FAFC] border border-slate-200 text-xs"
          >
            <option value="all">All Statuses</option>
            {ALL_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* LIST VIEW */}
      {viewMode === 'list' && (
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-medium text-slate-500">
                  <th className="pb-3 pr-4">ID</th>
                  <th className="pb-3 pr-4">Patient</th>
                  <th className="pb-3 pr-4">Doctor</th>
                  <th className="pb-3 pr-4">Consultation</th>
                  <th className="pb-3 pr-4">Date & Time</th>
                  <th className="pb-3 pr-4">Source</th>
                  <th className="pb-3 pr-4">Status</th>
                  <th className="pb-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                      No appointments match your current filters.
                    </td>
                  </tr>
                ) : (
                  filtered.map((apt) => {
                    const patient = patients.find((p) => p.id === apt.patientId);
                    const doctor = doctors.find((d) => d.id === apt.doctorId);
                    return (
                      <tr key={apt.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 pr-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                          {apt.id}
                        </td>
                        <td className="py-3 pr-4">
                          <button
                            type="button"
                            onClick={() => setSelectedApt(apt)}
                            className="font-medium text-slate-900 hover:text-[#2563EB] text-left whitespace-nowrap"
                          >
                            {patient?.fullName || apt.patientId}
                          </button>
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-700 whitespace-nowrap">
                          {doctor?.fullName || apt.doctorId}
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-600 max-w-[190px] truncate">
                          {apt.consultationType}
                        </td>
                        <td className="py-3 pr-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                          {formatShortDate(apt.date)} · {formatTime12h(apt.time)}
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-500 whitespace-nowrap">
                          {apt.bookingSource}
                        </td>
                        <td className="py-3 pr-4">
                          <select
                            aria-label={`Change status for ${apt.id}`}
                            value={apt.status}
                            onChange={(e) => handleStatusChange(apt, e.target.value as AppointmentStatus)}
                            className="h-7 px-2 rounded-md border border-slate-200 bg-white text-xs text-slate-800"
                          >
                            {ALL_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {apt.status !== 'Cancelled' && (
                              <>
                                <button
                                  type="button"
                                  title="Reschedule appointment"
                                  onClick={() => {
                                    setRescheduleTarget(apt);
                                    setResDate(apt.date >= today ? apt.date : today);
                                  }}
                                  className="p-1.5 rounded-md text-slate-500 hover:text-[#2563EB] hover:bg-slate-100"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title="Cancel and release slot"
                                  onClick={() => handleStatusChange(apt, 'Cancelled')}
                                  className="p-1.5 rounded-md text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* DAILY VIEW */}
      {viewMode === 'day' && (
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">
            Schedule for {formatReadableDate(anchorDate)}
          </h2>
          {(() => {
            const dayApts = filtered
              .filter((a) => a.date === anchorDate)
              .sort((a, b) => a.time.localeCompare(b.time));
            if (dayApts.length === 0) {
              return (
                <p className="py-8 text-center text-sm text-slate-500">
                  No appointments scheduled for this day.
                </p>
              );
            }
            return (
              <div className="divide-y divide-slate-100">
                {dayApts.map((apt) => {
                  const patient = patients.find((p) => p.id === apt.patientId);
                  const doctor = doctors.find((d) => d.id === apt.doctorId);
                  return (
                    <button
                      key={apt.id}
                      type="button"
                      onClick={() => setSelectedApt(apt)}
                      className="w-full py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left hover:bg-slate-50/80 px-2 rounded-lg transition-colors"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums w-20 shrink-0">
                          {formatTime12h(apt.time)}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {patient?.fullName || apt.patientId}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {doctor?.fullName || apt.doctorId} · {apt.consultationType} · {apt.bookingSource}
                          </p>
                        </div>
                      </div>
                      <AppointmentStatusText status={apt.status} />
                    </button>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}

      {/* WEEKLY VIEW */}
      {viewMode === 'week' && (
        <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
          {weekDates.map((d) => {
            const dayApts = filtered
              .filter((a) => a.date === d)
              .sort((a, b) => a.time.localeCompare(b.time));
            const isToday = d === today;
            return (
              <div
                key={d}
                className={`bg-white rounded-xl border p-3 min-h-[180px] flex flex-col gap-2 ${
                  isToday ? 'border-[#2563EB]' : 'border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <span className={`text-xs font-semibold tabular-nums ${isToday ? 'text-[#2563EB]' : 'text-slate-900'}`}>
                    {formatShortDate(d)}
                  </span>
                  <span className="text-[11px] font-mono text-slate-400 tabular-nums">{dayApts.length}</span>
                </div>
                <div className="space-y-1.5 flex-1">
                  {dayApts.length === 0 ? (
                    <p className="text-[11px] text-slate-400 pt-2">Open</p>
                  ) : (
                    dayApts.map((apt) => {
                      const patient = patients.find((p) => p.id === apt.patientId);
                      return (
                        <button
                          key={apt.id}
                          type="button"
                          onClick={() => setSelectedApt(apt)}
                          className={`w-full text-left p-2 rounded-md border text-[11px] transition-colors ${
                            apt.status === 'Cancelled'
                              ? 'border-slate-100 bg-slate-50 text-slate-400 line-through'
                              : 'border-slate-200 bg-[#F8FAFC] hover:border-[#2563EB]/40 text-slate-800'
                          }`}
                        >
                          <p className="font-mono font-medium tabular-nums">{formatTime12h(apt.time)}</p>
                          <p className="truncate font-medium">{patient?.fullName || apt.patientId}</p>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MONTHLY VIEW */}
      {viewMode === 'month' && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 overflow-x-auto">
          <div className="min-w-[680px]">
            <div className="grid grid-cols-7 gap-1 text-[11px] font-medium text-slate-500 pb-2 text-center">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {monthGrid.map((cell) => {
                const count = filtered.filter((a) => a.date === cell.date).length;
                const activeCount = filtered.filter(
                  (a) => a.date === cell.date && a.status !== 'Cancelled'
                ).length;
                const isToday = cell.date === today;
                const holiday = settings.holidays.find((h) => h.date === cell.date);
                return (
                  <button
                    key={cell.date}
                    type="button"
                    onClick={() => {
                      setAnchorDate(cell.date);
                      setViewMode('day');
                    }}
                    className={`min-h-[78px] p-2 rounded-lg border text-left flex flex-col justify-between transition-colors ${
                      isToday
                        ? 'border-[#2563EB] bg-[#2563EB]/5'
                        : holiday
                        ? 'border-amber-200 bg-amber-50/50'
                        : cell.inMonth
                        ? 'border-slate-100 hover:border-slate-300 bg-white'
                        : 'border-transparent bg-slate-50/60 text-slate-400'
                    }`}
                  >
                    <span className="text-xs font-mono tabular-nums">{Number(cell.date.slice(8))}</span>
                    {holiday ? (
                      <span className="text-[10px] font-medium text-amber-800 truncate">{holiday.name}</span>
                    ) : count > 0 ? (
                      <span className="text-[11px] font-medium text-[#2563EB] tabular-nums">
                        {activeCount} active
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Create Appointment Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Book Appointment"
        subtitle="Only open slots from the doctor's schedule are selectable."
        maxWidth="xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {formError && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {formError}
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Patient</label>
              <select
                required
                value={patientId}
                onChange={(e) => setPatientId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm bg-white"
              >
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName} ({p.id})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Doctor</label>
              <select
                required
                value={doctorId}
                onChange={(e) => setDoctorId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm bg-white"
              >
                {doctors
                  .filter((d) => d.active)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.fullName} · {d.specialization}
                    </option>
                  ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Consultation Type</label>
              <select
                value={consultationType}
                onChange={(e) => setConsultationType(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm bg-white"
              >
                {settings.services.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Booking Source</label>
              <select
                value={bookingSource}
                onChange={(e) => setBookingSource(e.target.value as BookingSource)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm bg-white"
              >
                <option value="Receptionist">Receptionist</option>
                <option value="Website">Website</option>
                <option value="WhatsApp">WhatsApp</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Appointment Date</label>
            <input
              type="date"
              required
              min={today}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full sm:w-56 h-10 px-3 rounded-lg border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Available Time Slots</label>
            {loadingSlots ? (
              <p className="text-xs text-slate-500">Checking live doctor schedule...</p>
            ) : slotNotice ? (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                {slotNotice}
              </p>
            ) : slots.filter((s) => s.available).length === 0 ? (
              <p className="text-xs text-slate-500">No open slots on this date.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {slots.map((slot) => (
                  <button
                    key={slot.time}
                    type="button"
                    disabled={!slot.available}
                    title={slot.available ? 'Available' : slot.reason}
                    onClick={() => setTime(slot.time)}
                    className={`px-3 py-1.5 rounded-md text-xs font-mono tabular-nums border transition-colors ${
                      !slot.available
                        ? 'bg-slate-50 border-slate-100 text-slate-300 line-through cursor-not-allowed'
                        : time === slot.time
                        ? 'bg-[#2563EB] border-[#2563EB] text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-[#2563EB]'
                    }`}
                  >
                    {formatTime12h(slot.time)}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes (Optional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Follow-up check, wheelchair access"
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !time}
              className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium disabled:opacity-50"
            >
              {saving ? 'Confirming...' : 'Confirm Appointment'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reschedule Modal */}
      <Modal
        open={Boolean(rescheduleTarget)}
        onClose={() => setRescheduleTarget(null)}
        title={`Reschedule · ${rescheduleTarget?.id || ''}`}
        subtitle="Select a verified open time slot. The previous slot will automatically be released."
      >
        {rescheduleTarget && (
          <form onSubmit={handleReschedule} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">New Date</label>
              <input
                type="date"
                min={today}
                value={resDate}
                onChange={(e) => setResDate(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Available Slots</label>
              {resLoading ? (
                <p className="text-xs text-slate-500">Loading slots...</p>
              ) : resNotice ? (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  {resNotice}
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {resSlots
                    .filter((s) => s.available)
                    .map((slot) => (
                      <button
                        key={slot.time}
                        type="button"
                        onClick={() => setResTime(slot.time)}
                        className={`px-3 py-1.5 rounded-md text-xs font-mono tabular-nums border ${
                          resTime === slot.time
                            ? 'bg-[#2563EB] border-[#2563EB] text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-[#2563EB]'
                        }`}
                      >
                        {formatTime12h(slot.time)}
                      </button>
                    ))}
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setRescheduleTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !resTime}
                className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium disabled:opacity-50"
              >
                {saving ? 'Updating...' : 'Save New Time'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Appointment Detail Modal */}
      <Modal
        open={Boolean(selectedApt)}
        onClose={() => setSelectedApt(null)}
        title={`Appointment ${selectedApt?.id || ''}`}
      >
        {selectedApt && (() => {
          const p = patients.find((x) => x.id === selectedApt.patientId);
          const d = doctors.find((x) => x.id === selectedApt.doctorId);
          return (
            <div className="space-y-4 text-sm">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <p className="font-semibold text-slate-900">{p?.fullName || selectedApt.patientId}</p>
                  <p className="text-xs text-slate-500">{p?.phone} · {p?.email}</p>
                </div>
                <AppointmentStatusText status={selectedApt.status} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-xs text-slate-400">Doctor</p>
                  <p className="font-medium text-slate-900 mt-0.5">{d?.fullName || selectedApt.doctorId}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Consultation</p>
                  <p className="text-slate-900 mt-0.5">{selectedApt.consultationType}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Date & Time</p>
                  <p className="font-mono text-slate-900 mt-0.5 tabular-nums">
                    {formatReadableDate(selectedApt.date)} · {formatTime12h(selectedApt.time)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Fee & Source</p>
                  <p className="text-slate-900 mt-0.5 tabular-nums">
                    {formatCurrency(selectedApt.fee)} · {selectedApt.bookingSource}
                  </p>
                </div>
              </div>
              {selectedApt.notes && (
                <div className="pt-2 border-t border-slate-100">
                  <p className="text-xs text-slate-400">Notes</p>
                  <p className="text-xs text-slate-700 mt-1">{selectedApt.notes}</p>
                </div>
              )}
              {selectedApt.status !== 'Cancelled' && (
                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      const apt = selectedApt;
                      setSelectedApt(null);
                      setRescheduleTarget(apt);
                      setResDate(apt.date >= today ? apt.date : today);
                    }}
                    className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Reschedule
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStatusChange(selectedApt, 'Cancelled')}
                    className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium"
                  >
                    Cancel Appointment
                  </button>
                </div>
              )}
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}
