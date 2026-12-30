import React, { useEffect, useState } from 'react';
import { Save, RotateCcw, Plus, Trash2 } from 'lucide-react';
import type { ClinicSettings, ConsultationService, Doctor, Specialization } from '../../types.ts';
import { apiClient } from '../../services/apiClient.ts';
import { useToast } from '../Layout/ToastProvider.tsx';
import { StaffAccountsCard } from './StaffAccountsCard.tsx';

interface SettingsViewProps {
  settings: ClinicSettings;
  doctors: Doctor[];
  currentUserId: string;
  isDemoData: boolean;
  persistenceLabel: string;
  onRefresh: () => Promise<void>;
  onResetDemo: () => Promise<void>;
}

export function SettingsView({
  settings,
  doctors,
  currentUserId,
  isDemoData,
  persistenceLabel,
  onRefresh,
  onResetDemo,
}: SettingsViewProps) {
  const { showToast } = useToast();
  const [form, setForm] = useState<ClinicSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [newPolicy, setNewPolicy] = useState('');
  const [newService, setNewService] = useState<{
    name: string;
    baseFee: number;
    category: Specialization;
    description: string;
  }>({
    name: '',
    baseFee: 850,
    category: 'General Ophthalmology',
    description: '',
  });

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiClient.updateSettings({
        clinicName: form.clinicName,
        logoText: form.logoText,
        tagline: form.tagline,
        address: form.address,
        city: form.city,
        phone: form.phone,
        email: form.email,
        emergencyContact: form.emergencyContact,
        openingHours: form.openingHours,
        appointmentPolicies: form.appointmentPolicies,
        services: form.services,
        holidays: form.holidays,
      });
      await onRefresh();
      showToast('Clinic settings saved and synced across Admin & Patient Portal.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddService = () => {
    if (!newService.name.trim()) return;
    const item: ConsultationService = {
      id: `SRV-${Date.now()}`,
      name: newService.name.trim(),
      durationMinutes: 30,
      baseFee: Number(newService.baseFee) || 0,
      category: newService.category,
      description: newService.description.trim() || 'Ophthalmology consultation service.',
    };
    setForm((prev) => ({ ...prev, services: [...prev.services, item] }));
    setNewService({ name: '', baseFee: 850, category: 'General Ophthalmology', description: '' });
  };

  const handleReset = async () => {
    setResetting(true);
    try {
      await onResetDemo();
      setConfirmReset(false);
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6">
    <form onSubmit={handleSave} className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Clinic Settings</h1>
          <p className="text-sm text-slate-500 mt-1">
            Changes update the Admin Console, Patient Portal, and AI Chatbot immediately
          </p>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium disabled:opacity-60 self-start sm:self-auto whitespace-nowrap"
        >
          <Save className="w-3.5 h-3.5" />
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>

      {/* General Profile */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">Clinic Identity & Contact</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Clinic Name</label>
            <input
              type="text"
              required
              value={form.clinicName}
              onChange={(e) => setForm({ ...form, clinicName: e.target.value })}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Logo Wordmark</label>
            <input
              type="text"
              required
              value={form.logoText}
              onChange={(e) => setForm({ ...form, logoText: e.target.value })}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Tagline</label>
            <input
              type="text"
              value={form.tagline}
              onChange={(e) => setForm({ ...form, tagline: e.target.value })}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Phone Number</label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Email Address</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Emergency Contact</label>
            <input
              type="text"
              value={form.emergencyContact}
              onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Street Address</label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">City & Postal Code</label>
            <input
              type="text"
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
            />
          </div>
        </div>
      </div>

      {/* Opening Hours */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">Opening Hours</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Mon – Fri</label>
            <input
              type="text"
              value={form.openingHours.weekdays}
              onChange={(e) =>
                setForm({ ...form, openingHours: { ...form.openingHours, weekdays: e.target.value } })
              }
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Saturday</label>
            <input
              type="text"
              value={form.openingHours.saturday}
              onChange={(e) =>
                setForm({ ...form, openingHours: { ...form.openingHours, saturday: e.target.value } })
              }
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Sunday</label>
            <input
              type="text"
              value={form.openingHours.sunday}
              onChange={(e) =>
                setForm({ ...form, openingHours: { ...form.openingHours, sunday: e.target.value } })
              }
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
            />
          </div>
        </div>
      </div>

      {/* Consultation Services */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">Consultation Services</h2>
        <div className="divide-y divide-slate-100">
          {form.services.map((srv) => (
            <div key={srv.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
              <div className="min-w-0">
                <p className="font-medium text-slate-900 truncate">{srv.name}</p>
                <p className="text-slate-500">
                  {srv.category} · ₹{srv.baseFee} · {srv.durationMinutes} min
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    services: prev.services.filter((s) => s.id !== srv.id),
                  }))
                }
                aria-label={`Remove ${srv.name}`}
                className="p-1.5 text-slate-400 hover:text-rose-600"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-3 border-t border-slate-100">
          <input
            type="text"
            placeholder="New service name"
            value={newService.name}
            onChange={(e) => setNewService({ ...newService, name: e.target.value })}
            className="sm:col-span-2 h-9 px-3 rounded-lg border border-slate-200 text-xs"
          />
          <input
            type="number"
            min={0}
            placeholder="Fee (INR)"
            value={newService.baseFee}
            onChange={(e) => setNewService({ ...newService, baseFee: Number(e.target.value) })}
            className="h-9 px-3 rounded-lg border border-slate-200 text-xs tabular-nums"
          />
          <button
            type="button"
            onClick={handleAddService}
            className="h-9 px-3 rounded-lg bg-slate-900 text-white text-xs font-medium inline-flex items-center justify-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Service
          </button>
        </div>
      </div>

      {/* Appointment Policies */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">Appointment Policies</h2>
        <div className="space-y-2">
          {form.appointmentPolicies.map((pol, idx) => (
            <div key={idx} className="flex items-start justify-between gap-2 text-xs text-slate-700 py-1 border-b border-slate-50">
              <span>{pol}</span>
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    appointmentPolicies: prev.appointmentPolicies.filter((_, i) => i !== idx),
                  }))
                }
                aria-label="Remove policy"
                className="text-slate-400 hover:text-rose-600 shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
        <div className="flex gap-2 pt-2">
          <input
            type="text"
            value={newPolicy}
            onChange={(e) => setNewPolicy(e.target.value)}
            placeholder="Add an appointment policy line..."
            className="flex-1 h-9 px-3 rounded-lg border border-slate-200 text-xs"
          />
          <button
            type="button"
            onClick={() => {
              if (!newPolicy.trim()) return;
              setForm((prev) => ({
                ...prev,
                appointmentPolicies: [...prev.appointmentPolicies, newPolicy.trim()],
              }));
              setNewPolicy('');
            }}
            className="h-9 px-3 rounded-lg bg-slate-900 text-white text-xs font-medium"
          >
            Add
          </button>
        </div>
      </div>

      {/* Data Storage & Optional Demo Reset */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">
          {isDemoData ? 'Demo Data Layer' : 'Clinic Data Storage'}
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed">{persistenceLabel}</p>
        {isDemoData ? (
          <div className="pt-2 flex flex-wrap items-center gap-3">
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-medium"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Demo Data
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-xs text-rose-700 font-medium">
                  Restore initial 5 doctors, 20 patients, 30 appointments & 10 conversations?
                </span>
                <button
                  type="button"
                  disabled={resetting}
                  onClick={handleReset}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium disabled:opacity-60"
                >
                  {resetting ? 'Resetting...' : 'Yes, Reset'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-700"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-emerald-700">
            Demo reset is locked in production mode to protect live patient records.
          </p>
        )}
      </div>
    </form>
    <StaffAccountsCard doctors={doctors} currentUserId={currentUserId} />
    </div>
  );
}
