import React, { useMemo, useState } from 'react';
import { Search, Plus, Eye, Pencil, Download } from 'lucide-react';
import type { Appointment, ChatLanguage, Doctor, Patient } from '../../types.ts';
import { apiClient } from '../../services/apiClient.ts';
import { exportToCsv, formatReadableDate, formatTime12h } from '../../utils/format.ts';
import { Modal } from '../Shared/Modal.tsx';
import { Pagination } from '../Shared/Pagination.tsx';
import { AppointmentStatusText } from '../Shared/StatusText.tsx';
import { useToast } from '../Layout/ToastProvider.tsx';

interface PatientsViewProps {
  patients: Patient[];
  appointments: Appointment[];
  doctors: Doctor[];
  onRefresh: () => Promise<void>;
  openAddOnMount?: boolean;
  onConsumeOpenAdd?: () => void;
}

const EMPTY_FORM = {
  fullName: '',
  phone: '',
  email: '',
  dateOfBirth: '',
  preferredLanguage: 'en' as ChatLanguage,
  notes: '',
};

export function PatientsView({
  patients,
  appointments,
  doctors,
  onRefresh,
  openAddOnMount,
  onConsumeOpenAdd,
}: PatientsViewProps) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [langFilter, setLangFilter] = useState<'all' | ChatLanguage>('all');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [formOpen, setFormOpen] = useState(Boolean(openAddOnMount));
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  const [viewingPatient, setViewingPatient] = useState<Patient | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  React.useEffect(() => {
    if (openAddOnMount) {
      setEditingPatient(null);
      setForm(EMPTY_FORM);
      setFormError('');
      setFormOpen(true);
      onConsumeOpenAdd?.();
    }
  }, [openAddOnMount, onConsumeOpenAdd]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return patients.filter((p) => {
      const matchesLang = langFilter === 'all' || (p.preferredLanguage || 'en') === langFilter;
      const matchesSearch =
        !q ||
        p.fullName.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q);
      return matchesLang && matchesSearch;
    });
  }, [patients, search, langFilter]);

  const pageItems = filtered.slice((page - 1) * pageSize, page * pageSize);

  const openAdd = () => {
    setEditingPatient(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (p: Patient) => {
    setEditingPatient(p);
    setForm({
      fullName: p.fullName,
      phone: p.phone,
      email: p.email,
      dateOfBirth: p.dateOfBirth,
      preferredLanguage: p.preferredLanguage || 'en',
      notes: p.notes || '',
    });
    setFormError('');
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (form.fullName.trim().length < 2) {
      setFormError('Please enter the patient’s full name.');
      return;
    }
    if (form.phone.trim().length < 7) {
      setFormError('Please enter a valid phone number.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.dateOfBirth)) {
      setFormError('Please select a valid date of birth.');
      return;
    }

    setSubmitting(true);
    try {
      if (editingPatient) {
        await apiClient.updatePatient(editingPatient.id, form);
        showToast(`Updated patient record for ${form.fullName.trim()}.`);
      } else {
        await apiClient.createPatient(form);
        showToast(`Registered ${form.fullName.trim()}.`);
      }
      await onRefresh();
      setFormOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save patient record.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExport = () => {
    exportToCsv(
      'eyecare-ai-patients-demo.csv',
      filtered.map((p) => ({
        'Patient ID': p.id,
        'Full Name': p.fullName,
        Phone: p.phone,
        Email: p.email,
        'Date of Birth': p.dateOfBirth,
        'Registration Date': p.registrationDate,
      }))
    );
    showToast('Exported filtered patient list as CSV.', 'info');
  };

  const visitCountFor = (patientId: string) =>
    appointments.filter((a) => a.patientId === patientId && a.status !== 'Cancelled').length;

  const viewingHistory = viewingPatient
    ? appointments.filter((a) => a.patientId === viewingPatient.id)
    : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Patients</h1>
          <p className="text-sm text-slate-500 mt-1">
            {patients.length} synthetic patient records · Data minimized for clinic administration
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Patient
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by name, ID, phone, or email..."
            className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          {(
            [
              { id: 'all', label: 'All Languages' },
              { id: 'en', label: 'English' },
              { id: 'hi', label: 'Hindi' },
              { id: 'mr', label: 'Marathi' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setLangFilter(tab.id);
                setPage(1);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                langFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-medium text-slate-500">
                <th className="pb-3 pr-4">Patient ID</th>
                <th className="pb-3 pr-4">Full Name</th>
                <th className="pb-3 pr-4">Contact</th>
                <th className="pb-3 pr-4">Date of Birth</th>
                <th className="pb-3 pr-4">Registered</th>
                <th className="pb-3 pr-4 text-right">Visits</th>
                <th className="pb-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {pageItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                    No patients match your search filter.
                  </td>
                </tr>
              ) : (
                pageItems.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 pr-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {p.id}
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-slate-900 whitespace-nowrap">{p.fullName}</p>
                      <p className="text-xs text-slate-400">
                        {(p.preferredLanguage || 'en').toUpperCase()}
                      </p>
                    </td>
                    <td className="py-3 pr-4">
                      <p className="text-xs text-slate-700 font-mono tabular-nums whitespace-nowrap">
                        {p.phone}
                      </p>
                      <p className="text-xs text-slate-500 truncate max-w-[200px]">{p.email}</p>
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {formatReadableDate(p.dateOfBirth)}
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {formatReadableDate(p.registrationDate)}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono text-xs tabular-nums text-slate-800">
                      {visitCountFor(p.id)}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setViewingPatient(p)}
                          aria-label={`View ${p.fullName}`}
                          className="p-1.5 rounded-md text-slate-500 hover:text-[#2563EB] hover:bg-slate-100 transition-colors"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          aria-label={`Edit ${p.fullName}`}
                          className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination page={page} totalItems={filtered.length} pageSize={pageSize} onPageChange={setPage} />
      </div>

      {/* Add / Edit Patient Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingPatient ? `Edit Patient · ${editingPatient.id}` : 'Register New Patient'}
        subtitle="Fictional demo records only — do not enter real patient health data."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {formError}
            </p>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              placeholder="e.g., Rohan Mehta"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number</label>
              <input
                type="tel"
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                placeholder="+91 98200 10099"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                placeholder="name@demo.local"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Date of Birth</label>
              <input
                type="date"
                required
                value={form.dateOfBirth}
                onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Preferred Language</label>
              <select
                value={form.preferredLanguage}
                onChange={(e) =>
                  setForm({ ...form, preferredLanguage: e.target.value as ChatLanguage })
                }
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              >
                <option value="en">English</option>
                <option value="hi">Hindi (हिन्दी)</option>
                <option value="mr">Marathi (मराठी)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Administrative Notes (Optional)
            </label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Scheduling preferences or accessibility requests only (avoid sensitive medical history)"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
            />
          </div>
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium disabled:opacity-60"
            >
              {submitting ? 'Saving...' : editingPatient ? 'Save Changes' : 'Register Patient'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Patient Detail Modal */}
      <Modal
        open={Boolean(viewingPatient)}
        onClose={() => setViewingPatient(null)}
        title={viewingPatient?.fullName || 'Patient Details'}
        subtitle={viewingPatient ? `${viewingPatient.id} · Registered ${formatReadableDate(viewingPatient.registrationDate)}` : undefined}
        maxWidth="xl"
      >
        {viewingPatient && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm pb-4 border-b border-slate-200">
              <div>
                <p className="text-xs text-slate-500">Phone</p>
                <p className="font-mono text-slate-900 mt-0.5">{viewingPatient.phone}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Email</p>
                <p className="text-slate-900 mt-0.5">{viewingPatient.email}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Date of Birth</p>
                <p className="text-slate-900 mt-0.5 tabular-nums">
                  {formatReadableDate(viewingPatient.dateOfBirth)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Preferred Language</p>
                <p className="text-slate-900 mt-0.5">
                  {viewingPatient.preferredLanguage === 'hi'
                    ? 'Hindi'
                    : viewingPatient.preferredLanguage === 'mr'
                    ? 'Marathi'
                    : 'English'}
                </p>
              </div>
            </div>
            <div>
              <h3 className="text-xs font-semibold text-slate-900 mb-2">
                Appointment History ({viewingHistory.length})
              </h3>
              {viewingHistory.length === 0 ? (
                <p className="text-xs text-slate-500">No appointments booked yet.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {viewingHistory.map((a) => {
                    const doc = doctors.find((d) => d.id === a.doctorId);
                    return (
                      <div key={a.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-900 truncate">
                            {a.consultationType} · {doc?.fullName || a.doctorId}
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                            {a.id} · {formatReadableDate(a.date)} · {formatTime12h(a.time)} · {a.bookingSource}
                          </p>
                        </div>
                        <AppointmentStatusText status={a.status} />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
