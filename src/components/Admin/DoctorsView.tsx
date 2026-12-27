import React, { useState } from 'react';
import { Plus, Pencil, Power, Eye } from 'lucide-react';
import type { Doctor, Specialization } from '../../types.ts';
import { apiClient } from '../../services/apiClient.ts';
import { formatCurrency, formatWorkingDays } from '../../utils/format.ts';
import { DoctorAvatar } from '../Shared/DoctorAvatar.tsx';
import { DoctorAvailabilityText } from '../Shared/StatusText.tsx';
import { Modal } from '../Shared/Modal.tsx';
import { useToast } from '../Layout/ToastProvider.tsx';

const SPECIALIZATIONS: Specialization[] = [
  'General Ophthalmology',
  'Cataract',
  'Retina',
  'Glaucoma',
  'Cornea',
  'Pediatric Ophthalmology',
  'Refractive Surgery',
];

interface DoctorsViewProps {
  doctors: Doctor[];
  canEdit: boolean;
  onRefresh: () => Promise<void>;
  onOpenSchedule: (doctorId: string) => void;
  openAddOnMount?: boolean;
  onConsumeOpenAdd?: () => void;
}

const DEFAULT_FORM = {
  fullName: '',
  specialization: 'General Ophthalmology' as Specialization,
  qualification: 'MBBS, MS (Ophthalmology)',
  experienceYears: 6,
  consultationFee: 800,
  bio: '',
  availabilityStatus: 'Available' as Doctor['availabilityStatus'],
  languages: 'English, Hindi',
  workingDays: [1, 2, 3, 4, 5],
  startTime: '09:30',
  endTime: '17:30',
  appointmentDuration: 30,
};

export function DoctorsView({
  doctors,
  canEdit,
  onRefresh,
  onOpenSchedule,
  openAddOnMount,
  onConsumeOpenAdd,
}: DoctorsViewProps) {
  const { showToast } = useToast();
  const [formOpen, setFormOpen] = useState(Boolean(openAddOnMount));
  const [editingDoctor, setEditingDoctor] = useState<Doctor | null>(null);
  const [viewingDoctor, setViewingDoctor] = useState<Doctor | null>(null);
  const [form, setForm] = useState(DEFAULT_FORM);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    if (openAddOnMount && canEdit) {
      setEditingDoctor(null);
      setForm(DEFAULT_FORM);
      setError('');
      setFormOpen(true);
      onConsumeOpenAdd?.();
    }
  }, [openAddOnMount, canEdit, onConsumeOpenAdd]);

  const openAdd = () => {
    setEditingDoctor(null);
    setForm(DEFAULT_FORM);
    setError('');
    setFormOpen(true);
  };

  const openEdit = (doc: Doctor) => {
    setEditingDoctor(doc);
    setForm({
      fullName: doc.fullName,
      specialization: doc.specialization,
      qualification: doc.qualification,
      experienceYears: doc.experienceYears,
      consultationFee: doc.consultationFee,
      bio: doc.bio,
      availabilityStatus: doc.availabilityStatus,
      languages: doc.languages.join(', '),
      workingDays: doc.schedule.workingDays,
      startTime: doc.schedule.startTime,
      endTime: doc.schedule.endTime,
      appointmentDuration: doc.schedule.appointmentDuration,
    });
    setError('');
    setFormOpen(true);
  };

  const toggleActive = async (doc: Doctor) => {
    try {
      const nextActive = !doc.active;
      await apiClient.updateDoctor(doc.id, {
        active: nextActive,
        availabilityStatus: nextActive ? 'Available' : 'Inactive',
      });
      await onRefresh();
      showToast(`${doc.fullName} marked ${nextActive ? 'active' : 'inactive'}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update doctor status.', 'error');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (form.fullName.trim().length < 3) {
      setError('Enter the doctor’s full name.');
      return;
    }
    if (form.workingDays.length === 0) {
      setError('Select at least one working day.');
      return;
    }
    setSaving(true);
    try {
      const languages = form.languages
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const schedule = editingDoctor
        ? {
            ...editingDoctor.schedule,
            workingDays: form.workingDays,
            startTime: form.startTime,
            endTime: form.endTime,
            appointmentDuration: Number(form.appointmentDuration),
          }
        : {
            workingDays: form.workingDays,
            startTime: form.startTime,
            endTime: form.endTime,
            lunchBreakStart: '13:00',
            lunchBreakEnd: '14:00',
            appointmentDuration: Number(form.appointmentDuration),
            blockedSlots: [],
            leaveDates: [],
          };

      if (editingDoctor) {
        await apiClient.updateDoctor(editingDoctor.id, {
          fullName: form.fullName.trim(),
          specialization: form.specialization,
          qualification: form.qualification.trim(),
          experienceYears: Number(form.experienceYears),
          consultationFee: Number(form.consultationFee),
          bio: form.bio.trim(),
          availabilityStatus: form.availabilityStatus,
          languages: languages.length ? languages : ['English'],
          schedule,
        });
        showToast(`Updated ${form.fullName.trim()}.`);
      } else {
        await apiClient.createDoctor({
          fullName: form.fullName.trim(),
          specialization: form.specialization,
          secondarySpecializations: [],
          qualification: form.qualification.trim(),
          experienceYears: Number(form.experienceYears),
          consultationFee: Number(form.consultationFee),
          bio: form.bio.trim() || `${form.specialization} consultant at EyeCare AI Clinic.`,
          avatarUrl: '',
          availabilityStatus: form.availabilityStatus,
          active: true,
          languages: languages.length ? languages : ['English'],
          schedule,
        });
        showToast(`Added ${form.fullName.trim()}.`);
      }
      await onRefresh();
      setFormOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save doctor.');
    } finally {
      setSaving(false);
    }
  };

  const toggleDay = (day: number) => {
    setForm((prev) => ({
      ...prev,
      workingDays: prev.workingDays.includes(day)
        ? prev.workingDays.filter((d) => d !== day)
        : [...prev.workingDays, day].sort((a, b) => a - b),
    }));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Doctors</h1>
          <p className="text-sm text-slate-500 mt-1">
            {doctors.filter((d) => d.active).length} active specialists · Single eye clinic roster
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium transition-colors whitespace-nowrap self-start sm:self-auto"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Doctor
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {doctors.map((doc) => (
          <div
            key={doc.id}
            className={`bg-white rounded-xl border border-slate-200 p-5 flex flex-col gap-4 transition-opacity ${
              doc.active ? '' : 'opacity-65'
            }`}
          >
            <div className="flex items-start gap-3.5">
              <DoctorAvatar src={doc.avatarUrl} name={doc.fullName} size="lg" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono text-slate-400">{doc.id}</span>
                  <DoctorAvailabilityText status={doc.availabilityStatus} active={doc.active} />
                </div>
                <h2 className="text-base font-semibold text-slate-900 truncate mt-0.5">
                  {doc.fullName}
                </h2>
                <p className="text-xs text-[#2563EB] font-medium truncate">{doc.specialization}</p>
                <p className="text-xs text-slate-500 truncate mt-0.5">{doc.qualification}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs border-t border-slate-100 pt-3">
              <div>
                <p className="text-slate-400">Consultation Fee</p>
                <p className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                  {formatCurrency(doc.consultationFee)}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Slot Duration</p>
                <p className="font-mono text-slate-800 tabular-nums mt-0.5">
                  {doc.schedule.appointmentDuration} min
                </p>
              </div>
              <div className="col-span-2">
                <p className="text-slate-400">Schedule</p>
                <p className="text-slate-700 mt-0.5 tabular-nums">
                  {formatWorkingDays(doc.schedule.workingDays)} · {doc.schedule.startTime}–{doc.schedule.endTime}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 mt-auto">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setViewingDoctor(doc)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Profile
                </button>
                <button
                  type="button"
                  onClick={() => onOpenSchedule(doc.id)}
                  className="px-2.5 py-1.5 rounded-md text-xs font-medium text-[#2563EB] hover:bg-[#2563EB]/10 transition-colors"
                >
                  Schedule
                </button>
              </div>
              {canEdit && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEdit(doc)}
                    aria-label={`Edit ${doc.fullName}`}
                    className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleActive(doc)}
                    aria-label={doc.active ? `Deactivate ${doc.fullName}` : `Activate ${doc.fullName}`}
                    title={doc.active ? 'Deactivate doctor' : 'Activate doctor'}
                    className={`p-1.5 rounded-md transition-colors ${
                      doc.active
                        ? 'text-slate-500 hover:text-rose-600 hover:bg-rose-50'
                        : 'text-emerald-600 hover:bg-emerald-50'
                    }`}
                  >
                    <Power className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Add/Edit Doctor Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingDoctor ? `Edit ${editingDoctor.fullName}` : 'Add Eye Doctor'}
        subtitle="Configure specialization, fee, and base schedule hours."
        maxWidth="xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                placeholder="Dr. Kavita Rao"
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Specialization</label>
              <select
                value={form.specialization}
                onChange={(e) => setForm({ ...form, specialization: e.target.value as Specialization })}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm bg-white"
              >
                {SPECIALIZATIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Qualification</label>
              <input
                type="text"
                required
                value={form.qualification}
                onChange={(e) => setForm({ ...form, qualification: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Fee (INR)</label>
              <input
                type="number"
                min={0}
                required
                value={form.consultationFee}
                onChange={(e) => setForm({ ...form, consultationFee: Number(e.target.value) })}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm tabular-nums"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Experience (Years)</label>
              <input
                type="number"
                min={0}
                max={65}
                value={form.experienceYears}
                onChange={(e) => setForm({ ...form, experienceYears: Number(e.target.value) })}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={form.availabilityStatus}
                onChange={(e) =>
                  setForm({ ...form, availabilityStatus: e.target.value as Doctor['availabilityStatus'] })
                }
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm bg-white"
              >
                <option value="Available">Available</option>
                <option value="In Surgery">In Surgery</option>
                <option value="On Leave">On Leave</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Slot Duration (min)</label>
              <select
                value={form.appointmentDuration}
                onChange={(e) => setForm({ ...form, appointmentDuration: Number(e.target.value) })}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm bg-white"
              >
                <option value={15}>15 min</option>
                <option value={20}>20 min</option>
                <option value={30}>30 min</option>
                <option value={45}>45 min</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Working Days</label>
            <div className="flex flex-wrap gap-1.5">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, idx) => {
                const selected = form.workingDays.includes(idx);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => toggleDay(idx)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                      selected
                        ? 'bg-[#2563EB] text-white border-[#2563EB]'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Start Time</label>
              <input
                type="time"
                value={form.startTime}
                onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">End Time</label>
              <input
                type="time"
                value={form.endTime}
                onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
              />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className="block text-xs font-medium text-slate-700 mb-1">Languages</label>
              <input
                type="text"
                value={form.languages}
                onChange={(e) => setForm({ ...form, languages: e.target.value })}
                placeholder="English, Hindi"
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Profile Summary</label>
            <textarea
              rows={2}
              value={form.bio}
              onChange={(e) => setForm({ ...form, bio: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingDoctor ? 'Save Changes' : 'Add Doctor'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Doctor Profile View Modal */}
      <Modal
        open={Boolean(viewingDoctor)}
        onClose={() => setViewingDoctor(null)}
        title={viewingDoctor?.fullName || 'Doctor Profile'}
        subtitle={viewingDoctor ? `${viewingDoctor.id} · ${viewingDoctor.specialization}` : undefined}
      >
        {viewingDoctor && (
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <DoctorAvatar src={viewingDoctor.avatarUrl} name={viewingDoctor.fullName} size="xl" />
              <div className="min-w-0">
                <DoctorAvailabilityText status={viewingDoctor.availabilityStatus} active={viewingDoctor.active} />
                <p className="text-sm text-slate-700 mt-1">{viewingDoctor.qualification}</p>
                <p className="text-xs text-slate-500 mt-1">
                  {viewingDoctor.experienceYears} years experience · {viewingDoctor.languages.join(', ')}
                </p>
              </div>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">{viewingDoctor.bio}</p>
            <div className="grid grid-cols-2 gap-4 pt-3 border-t border-slate-100 text-sm">
              <div>
                <p className="text-xs text-slate-400">Consultation Fee</p>
                <p className="font-mono font-semibold text-slate-900 mt-0.5">
                  {formatCurrency(viewingDoctor.consultationFee)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Working Hours</p>
                <p className="text-slate-900 mt-0.5 tabular-nums">
                  {viewingDoctor.schedule.startTime}–{viewingDoctor.schedule.endTime}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Working Days</p>
                <p className="text-slate-900 mt-0.5">{formatWorkingDays(viewingDoctor.schedule.workingDays)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Lunch Break</p>
                <p className="text-slate-900 mt-0.5 tabular-nums">
                  {viewingDoctor.schedule.lunchBreakStart}–{viewingDoctor.schedule.lunchBreakEnd}
                </p>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
