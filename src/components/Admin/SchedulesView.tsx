import { useEffect, useState } from 'react';
import { Save, Plus, Trash2, CalendarOff } from 'lucide-react';
import type {
  AvailableSlotInfo,
  ClinicSettings,
  Doctor,
  DoctorSchedule,
  UserRole,
} from '../../types.ts';
import { apiClient } from '../../services/apiClient.ts';
import { DAY_NAMES_SHORT, formatReadableDate, formatTime12h, getTodayISO } from '../../utils/format.ts';
import { DoctorAvatar } from '../Shared/DoctorAvatar.tsx';
import { useToast } from '../Layout/ToastProvider.tsx';

interface SchedulesViewProps {
  role: UserRole;
  activeDoctorId: string;
  initialDoctorId?: string;
  doctors: Doctor[];
  settings: ClinicSettings;
  onRefresh: () => Promise<void>;
}

export function SchedulesView({
  role,
  activeDoctorId,
  initialDoctorId,
  doctors,
  settings,
  onRefresh,
}: SchedulesViewProps) {
  const { showToast } = useToast();
  const today = getTodayISO();

  const [selectedDoctorId, setSelectedDoctorId] = useState(
    role === 'Doctor'
      ? activeDoctorId
      : initialDoctorId || doctors[0]?.id || ''
  );

  useEffect(() => {
    if (role === 'Doctor') setSelectedDoctorId(activeDoctorId);
    else if (initialDoctorId) setSelectedDoctorId(initialDoctorId);
  }, [role, activeDoctorId, initialDoctorId]);

  const doctor = doctors.find((d) => d.id === selectedDoctorId) || doctors[0];

  const [draft, setDraft] = useState<DoctorSchedule | null>(doctor ? { ...doctor.schedule } : null);
  const [previewDate, setPreviewDate] = useState(today);
  const [previewSlots, setPreviewSlots] = useState<AvailableSlotInfo[]>([]);
  const [previewMessage, setPreviewMessage] = useState('');

  // Block slot inputs
  const [blockDate, setBlockDate] = useState(today);
  const [blockTime, setBlockTime] = useState('11:00');
  const [blockReason, setBlockReason] = useState('');

  // Leave date input
  const [leaveDate, setLeaveDate] = useState('');

  // Clinic holiday inputs (Admin)
  const [holidayDate, setHolidayDate] = useState('');
  const [holidayName, setHolidayName] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (doctor) {
      setDraft({
        ...doctor.schedule,
        workingDays: [...doctor.schedule.workingDays],
        blockedSlots: [...doctor.schedule.blockedSlots],
        leaveDates: [...doctor.schedule.leaveDates],
      });
    }
  }, [doctor?.id, doctor?.schedule]);

  useEffect(() => {
    if (!doctor || !previewDate) return;
    apiClient
      .getSlots(doctor.id, previewDate)
      .then((res) => {
        setPreviewSlots(res.slots);
        if (res.isHoliday) setPreviewMessage(`Clinic Holiday: ${res.holidayName}`);
        else if (res.isOnLeave) setPreviewMessage(`${doctor.fullName} is on leave on this date.`);
        else if (res.isDayOff) setPreviewMessage('Configured as a non-working day.');
        else setPreviewMessage('');
      })
      .catch(() => setPreviewMessage('Unable to preview slots.'));
  }, [doctor, previewDate, doctors, settings.holidays]);

  if (!doctor || !draft) {
    return <p className="text-sm text-slate-500">No doctors available to schedule.</p>;
  }

  const toggleDay = (d: number) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        workingDays: prev.workingDays.includes(d)
          ? prev.workingDays.filter((x) => x !== d)
          : [...prev.workingDays, d].sort((a, b) => a - b),
      };
    });
  };

  const addBlockedSlot = () => {
    if (!blockDate || !blockTime) return;
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            blockedSlots: [
              ...prev.blockedSlots,
              {
                id: `BLK-${Date.now()}`,
                date: blockDate,
                time: blockTime,
                reason: blockReason.trim() || 'Unavailable',
              },
            ],
          }
        : prev
    );
    setBlockReason('');
  };

  const removeBlockedSlot = (id: string) => {
    setDraft((prev) =>
      prev ? { ...prev, blockedSlots: prev.blockedSlots.filter((b) => b.id !== id) } : prev
    );
  };

  const addLeaveDate = () => {
    if (!leaveDate || draft.leaveDates.includes(leaveDate)) return;
    setDraft((prev) =>
      prev ? { ...prev, leaveDates: [...prev.leaveDates, leaveDate].sort() } : prev
    );
    setLeaveDate('');
  };

  const removeLeaveDate = (date: string) => {
    setDraft((prev) =>
      prev ? { ...prev, leaveDates: prev.leaveDates.filter((d) => d !== date) } : prev
    );
  };

  const saveSchedule = async () => {
    if (draft.workingDays.length === 0) {
      showToast('Select at least one working day.', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiClient.updateDoctorSchedule(doctor.id, draft);
      await onRefresh();
      showToast(`Saved schedule for ${doctor.fullName}. Available slots updated.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save schedule.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const addHoliday = async () => {
    if (!holidayDate || !holidayName.trim()) return;
    try {
      const nextHolidays = [
        ...settings.holidays,
        { id: `HOL-${Date.now()}`, date: holidayDate, name: holidayName.trim() },
      ].sort((a, b) => a.date.localeCompare(b.date));
      await apiClient.updateSettings({ holidays: nextHolidays });
      await onRefresh();
      setHolidayDate('');
      setHolidayName('');
      showToast('Added clinic holiday.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to add holiday.', 'error');
    }
  };

  const removeHoliday = async (id: string) => {
    try {
      await apiClient.updateSettings({
        holidays: settings.holidays.filter((h) => h.id !== id),
      });
      await onRefresh();
      showToast('Removed clinic holiday.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to remove holiday.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Doctor Schedules</h1>
          <p className="text-sm text-slate-500 mt-1">
            Configure hours, lunch breaks, blocked slots, leave dates, and clinic holidays
          </p>
        </div>
        <button
          type="button"
          onClick={saveSchedule}
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium disabled:opacity-60 self-start sm:self-auto whitespace-nowrap"
        >
          <Save className="w-3.5 h-3.5" />
          {saving ? 'Saving...' : 'Save Schedule'}
        </button>
      </div>

      {/* Doctor Picker */}
      {role !== 'Doctor' && (
        <div className="flex flex-wrap gap-2">
          {doctors.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setSelectedDoctorId(d.id)}
              className={`inline-flex items-center gap-2.5 px-3 py-2 rounded-lg border text-left transition-colors ${
                d.id === doctor.id
                  ? 'border-[#2563EB] bg-[#2563EB]/5 text-slate-900'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <DoctorAvatar src={d.avatarUrl} name={d.fullName} size="sm" />
              <div>
                <p className="text-xs font-semibold whitespace-nowrap">{d.fullName}</p>
                <p className="text-[11px] text-slate-500 whitespace-nowrap">{d.specialization}</p>
              </div>
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Config */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-5">
            <h2 className="text-sm font-semibold text-slate-900">
              Working Hours & Slot Duration · {doctor.fullName}
            </h2>
            <div>
              <p className="text-xs font-medium text-slate-600 mb-2">Working Days</p>
              <div className="flex flex-wrap gap-2">
                {DAY_NAMES_SHORT.map((label, idx) => {
                  const selected = draft.workingDays.includes(idx);
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => toggleDay(idx)}
                      className={`px-3.5 py-2 rounded-md text-xs font-medium border transition-colors ${
                        selected
                          ? 'bg-[#2563EB] border-[#2563EB] text-white'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Start Time</label>
                <input
                  type="time"
                  value={draft.startTime}
                  onChange={(e) => setDraft({ ...draft, startTime: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">End Time</label>
                <input
                  type="time"
                  value={draft.endTime}
                  onChange={(e) => setDraft({ ...draft, endTime: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
                />
              </div>
              <div className="col-span-2 sm:col-span-1">
                <label className="block text-xs font-medium text-slate-600 mb-1">Slot Duration</label>
                <select
                  value={draft.appointmentDuration}
                  onChange={(e) =>
                    setDraft({ ...draft, appointmentDuration: Number(e.target.value) })
                  }
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm bg-white"
                >
                  <option value={15}>15 minutes</option>
                  <option value={20}>20 minutes</option>
                  <option value={30}>30 minutes</option>
                  <option value={45}>45 minutes</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Lunch Start</label>
                <input
                  type="time"
                  value={draft.lunchBreakStart}
                  onChange={(e) => setDraft({ ...draft, lunchBreakStart: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Lunch End</label>
                <input
                  type="time"
                  value={draft.lunchBreakEnd}
                  onChange={(e) => setDraft({ ...draft, lunchBreakEnd: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
                />
              </div>
            </div>
          </div>

          {/* Blocked Slots & Leave Dates */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <h2 className="text-sm font-semibold text-slate-900">Blocked Slots</h2>
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={blockDate}
                    onChange={(e) => setBlockDate(e.target.value)}
                    className="h-9 px-2.5 rounded-lg border border-slate-200 text-xs"
                  />
                  <input
                    type="time"
                    value={blockTime}
                    onChange={(e) => setBlockTime(e.target.value)}
                    className="h-9 px-2.5 rounded-lg border border-slate-200 text-xs"
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={blockReason}
                    onChange={(e) => setBlockReason(e.target.value)}
                    placeholder="Reason (e.g., Surgery prep)"
                    className="flex-1 h-9 px-2.5 rounded-lg border border-slate-200 text-xs"
                  />
                  <button
                    type="button"
                    onClick={addBlockedSlot}
                    className="px-3 h-9 rounded-lg bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Block
                  </button>
                </div>
              </div>
              <div className="divide-y divide-slate-100 max-h-44 overflow-y-auto">
                {draft.blockedSlots.length === 0 ? (
                  <p className="text-xs text-slate-400 py-2">No blocked slots configured.</p>
                ) : (
                  draft.blockedSlots.map((b) => (
                    <div key={b.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-mono text-slate-800 tabular-nums">
                          {formatReadableDate(b.date)} · {formatTime12h(b.time)}
                        </p>
                        <p className="text-slate-500 truncate">{b.reason}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeBlockedSlot(b.id)}
                        aria-label="Remove blocked slot"
                        className="p-1 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <h2 className="text-sm font-semibold text-slate-900">Doctor Leave Dates</h2>
              <div className="flex gap-2">
                <input
                  type="date"
                  value={leaveDate}
                  onChange={(e) => setLeaveDate(e.target.value)}
                  className="flex-1 h-9 px-2.5 rounded-lg border border-slate-200 text-xs"
                />
                <button
                  type="button"
                  onClick={addLeaveDate}
                  className="px-3 h-9 rounded-lg bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Leave
                </button>
              </div>
              <div className="divide-y divide-slate-100 max-h-44 overflow-y-auto">
                {draft.leaveDates.length === 0 ? (
                  <p className="text-xs text-slate-400 py-2">No upcoming leave marked.</p>
                ) : (
                  draft.leaveDates.map((d) => (
                    <div key={d} className="py-2 flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 text-amber-800 font-medium tabular-nums">
                        <CalendarOff className="w-3.5 h-3.5" />
                        {formatReadableDate(d)}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeLeaveDate(d)}
                        aria-label="Remove leave date"
                        className="p-1 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Live Slot Preview + Clinic Holidays */}
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Live Slot Calculator</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Reflects saved schedule, bookings, breaks, leave & holidays
              </p>
            </div>
            <input
              type="date"
              value={previewDate}
              onChange={(e) => setPreviewDate(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
            />
            {previewMessage ? (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                {previewMessage}
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {previewSlots.map((slot) => (
                  <span
                    key={slot.time}
                    title={slot.available ? 'Open' : slot.reason}
                    className={`px-2 py-1 rounded text-[11px] font-mono tabular-nums border ${
                      slot.available
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-slate-100 bg-slate-50 text-slate-400 line-through'
                    }`}
                  >
                    {formatTime12h(slot.time)}
                  </span>
                ))}
              </div>
            )}
            <p className="text-[11px] text-slate-400">
              {previewSlots.filter((s) => s.available).length} open ·{' '}
              {previewSlots.filter((s) => !s.available).length} unavailable
            </p>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Clinic Holidays</h2>
            {role === 'Admin' && (
              <div className="space-y-2">
                <input
                  type="date"
                  value={holidayDate}
                  onChange={(e) => setHolidayDate(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={holidayName}
                    onChange={(e) => setHolidayName(e.target.value)}
                    placeholder="Holiday name"
                    className="flex-1 h-9 px-2.5 rounded-lg border border-slate-200 text-xs"
                  />
                  <button
                    type="button"
                    onClick={addHoliday}
                    className="px-3 h-9 rounded-lg bg-[#14B8A6] hover:bg-[#0D9488] text-white text-xs font-medium shrink-0"
                  >
                    Add
                  </button>
                </div>
              </div>
            )}
            <div className="divide-y divide-slate-100">
              {settings.holidays.map((h) => (
                <div key={h.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-medium text-slate-800">{h.name}</p>
                    <p className="text-slate-500 font-mono tabular-nums">{formatReadableDate(h.date)}</p>
                  </div>
                  {role === 'Admin' && (
                    <button
                      type="button"
                      onClick={() => removeHoliday(h.id)}
                      aria-label={`Remove ${h.name}`}
                      className="p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
