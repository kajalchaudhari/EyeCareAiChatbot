import React, { useEffect, useState } from 'react';
import { Check, CheckCircle2, ChevronLeft, ChevronRight, Calendar } from 'lucide-react';
import type {
  Appointment,
  AvailableSlotInfo,
  ClinicSettings,
  Doctor,
  Patient,
} from '../../types.ts';
import { apiClient } from '../../services/apiClient.ts';
import {
  formatCurrency,
  formatReadableDate,
  formatTime12h,
  formatWorkingDays,
  getTodayISO,
} from '../../utils/format.ts';
import { DoctorAvatar } from '../Shared/DoctorAvatar.tsx';
import { useToast } from '../Layout/ToastProvider.tsx';

interface BookingWizardProps {
  settings: ClinicSettings;
  doctors: Doctor[];
  initialService?: string;
  initialDoctorId?: string;
  onSuccess: (appointment: Appointment, patient: Patient) => Promise<void>;
  onViewMyAppointments: () => void;
  onOpenPrivacy?: () => void;
}

const STEP_LABELS = [
  'Service',
  'Doctor',
  'Date',
  'Time',
  'Details',
  'Review',
  'Confirmed',
];

export function BookingWizard({
  settings,
  doctors,
  initialService,
  initialDoctorId,
  onSuccess,
  onViewMyAppointments,
  onOpenPrivacy,
}: BookingWizardProps) {
  const { showToast } = useToast();
  const today = getTodayISO();
  const activeDoctors = doctors.filter((d) => d.active);

  const [step, setStep] = useState(1);
  const [selectedService, setSelectedService] = useState(
    initialService || settings.services[0]?.name || ''
  );
  const [selectedDoctorId, setSelectedDoctorId] = useState(
    initialDoctorId || activeDoctors[0]?.id || ''
  );
  const [selectedDate, setSelectedDate] = useState(today);
  const [selectedTime, setSelectedTime] = useState('');
  const [slots, setSlots] = useState<AvailableSlotInfo[]>([]);
  const [slotNotice, setSlotNotice] = useState('');
  const [loadingSlots, setLoadingSlots] = useState(false);

  const [patientForm, setPatientForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    dateOfBirth: '1990-05-15',
    notes: '',
  });
  const [whatsappConsent, setWhatsappConsent] = useState(false);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmed, setConfirmed] = useState<{ appointment: Appointment; patient: Patient } | null>(
    null
  );

  useEffect(() => {
    if (initialService) setSelectedService(initialService);
  }, [initialService]);

  useEffect(() => {
    if (initialDoctorId) setSelectedDoctorId(initialDoctorId);
  }, [initialDoctorId]);

  useEffect(() => {
    if (!selectedDoctorId || !selectedDate) return;
    let cancelled = false;
    setLoadingSlots(true);
    setSlotNotice('');
    apiClient
      .getSlots(selectedDoctorId, selectedDate)
      .then((res) => {
        if (cancelled) return;
        setSlots(res.slots);
        if (res.isHoliday) setSlotNotice(`Clinic closed for ${res.holidayName}. Please choose another date.`);
        else if (res.isOnLeave) setSlotNotice('Doctor is on leave on this date. Please pick another day.');
        else if (res.isDayOff) setSlotNotice('Doctor does not consult on this day of the week.');
        setSelectedTime((prev) =>
          res.slots.some((s) => s.time === prev && s.available) ? prev : ''
        );
      })
      .catch(() => {
        if (!cancelled) setSlotNotice('Unable to fetch available slots right now.');
      })
      .finally(() => {
        if (!cancelled) setLoadingSlots(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedDoctorId, selectedDate]);

  const selectedDoctor = doctors.find((d) => d.id === selectedDoctorId) || activeDoctors[0];
  const openSlots = slots.filter((s) => s.available);

  const validatePatientStep = () => {
    if (patientForm.fullName.trim().length < 2) {
      setFormError('Please enter your full name.');
      return false;
    }
    if (patientForm.phone.trim().length < 7) {
      setFormError('Please enter a valid phone number.');
      return false;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(patientForm.email.trim())) {
      setFormError('Please enter a valid email address.');
      return false;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(patientForm.dateOfBirth)) {
      setFormError('Please enter your date of birth.');
      return false;
    }
    setFormError('');
    return true;
  };

  const handleConfirm = async () => {
    if (!selectedDoctor) return;
    setSubmitting(true);
    setFormError('');
    try {
      const res = await apiClient.portalBook({
        doctorId: selectedDoctor.id,
        consultationType: selectedService,
        date: selectedDate,
        time: selectedTime,
        fullName: patientForm.fullName.trim(),
        phone: patientForm.phone.trim(),
        email: patientForm.email.trim(),
        dateOfBirth: patientForm.dateOfBirth,
        notes:
          [
            patientForm.notes.trim(),
            whatsappConsent ? '[WhatsApp updates opted in]' : '',
          ]
            .filter(Boolean)
            .join(' · ') || undefined,
        bookingSource: 'Website',
      });
      setConfirmed(res);
      setStep(7);
      await onSuccess(res.appointment, res.patient);
      showToast(`Appointment ${res.appointment.id} confirmed!`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to confirm booking. Please try again.');
      setStep(4);
    } finally {
      setSubmitting(false);
    }
  };

  const startOver = () => {
    setConfirmed(null);
    setSelectedTime('');
    setWhatsappConsent(false);
    setStep(1);
  };

  return (
    <div className="max-w-3xl mx-auto">
      {/* Step Progress */}
      <ol className="grid grid-cols-7 gap-1 mb-8" aria-label="Booking progress">
        {STEP_LABELS.map((label, idx) => {
          const num = idx + 1;
          const active = num === step;
          const done = num < step || step === 7;
          return (
            <li key={label} className="flex flex-col items-center gap-1.5 text-center">
              <div
                className={`w-7 h-7 rounded-full text-xs font-mono font-semibold flex items-center justify-center transition-colors ${
                  done
                    ? 'bg-[#14B8A6] text-white'
                    : active
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-slate-200 text-slate-600'
                }`}
              >
                {done && num !== 7 ? <Check className="w-3.5 h-3.5" /> : num}
              </div>
              <span
                className={`text-[11px] hidden sm:block truncate ${
                  active ? 'font-semibold text-[#2563EB]' : 'text-slate-500'
                }`}
              >
                {label}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 space-y-6">
        {formError && (
          <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2.5">
            {formError}
          </div>
        )}

        {/* Step 1: Consultation Type */}
        {step === 1 && (
          <div className="space-y-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900">1. Select Consultation Type</h2>
              <p className="text-sm text-slate-500 mt-1">Choose the eye care service you need.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {settings.services.map((srv) => {
                const active = selectedService === srv.name;
                return (
                  <button
                    key={srv.id}
                    type="button"
                    onClick={() => setSelectedService(srv.name)}
                    className={`p-4 rounded-xl border text-left transition-colors ${
                      active
                        ? 'border-[#2563EB] bg-[#2563EB]/5'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <p className="text-sm font-semibold text-slate-900">{srv.name}</p>
                    <p className="text-xs text-slate-500 mt-1 line-clamp-2">{srv.description}</p>
                    <p className="text-xs font-mono text-slate-700 tabular-nums mt-2">
                      {srv.durationMinutes} min · Base fee {formatCurrency(srv.baseFee)}
                    </p>
                  </button>
                );
              })}
            </div>
            <div className="flex justify-end pt-3 border-t border-slate-100">
              <button
                type="button"
                disabled={!selectedService}
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-medium"
              >
                Continue
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Doctor */}
        {step === 2 && (
          <div className="space-y-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900">2. Select Your Doctor</h2>
              <p className="text-sm text-slate-500 mt-1">All specialists practice inside our single clinic.</p>
            </div>
            <div className="space-y-3">
              {activeDoctors.map((doc) => {
                const active = selectedDoctorId === doc.id;
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => setSelectedDoctorId(doc.id)}
                    className={`w-full p-4 rounded-xl border text-left flex items-center gap-4 transition-colors ${
                      active
                        ? 'border-[#2563EB] bg-[#2563EB]/5'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <DoctorAvatar src={doc.avatarUrl} name={doc.fullName} size="lg" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-slate-900">{doc.fullName}</p>
                      <p className="text-xs text-[#2563EB] font-medium">{doc.specialization}</p>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">
                        {formatWorkingDays(doc.schedule.workingDays)} · {doc.schedule.startTime}–{doc.schedule.endTime}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-mono font-semibold text-slate-900 tabular-nums">
                        {formatCurrency(doc.consultationFee)}
                      </p>
                      <p className="text-[11px] text-slate-500">{doc.schedule.appointmentDuration} min</p>
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-1 px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700"
              >
                <ChevronLeft className="w-4 h-4" />
                Back
              </button>
              <button
                type="button"
                disabled={!selectedDoctorId}
                onClick={() => setStep(3)}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-medium"
              >
                Continue
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Date */}
        {step === 3 && (
          <div className="space-y-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900">3. Choose Appointment Date</h2>
              <p className="text-sm text-slate-500 mt-1">
                {selectedDoctor?.fullName} consults on {selectedDoctor ? formatWorkingDays(selectedDoctor.schedule.workingDays) : ''}.
              </p>
            </div>
            <div className="max-w-xs">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Preferred Date</label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="date"
                  min={today}
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="w-full h-11 pl-10 pr-3 rounded-lg border border-slate-200 text-sm"
                />
              </div>
            </div>
            {slotNotice ? (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5">
                {slotNotice}
              </p>
            ) : (
              <p className="text-xs text-emerald-700">
                {loadingSlots
                  ? 'Checking available times...'
                  : `${openSlots.length} open appointment slots found on ${formatReadableDate(selectedDate)}.`}
              </p>
            )}
            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-1 px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700"
              >
                <ChevronLeft className="w-4 h-4" />
                Back
              </button>
              <button
                type="button"
                disabled={!selectedDate || openSlots.length === 0 || loadingSlots}
                onClick={() => setStep(4)}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-medium disabled:opacity-50"
              >
                Select Time
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Step 4: Time */}
        {step === 4 && (
          <div className="space-y-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900">4. Select Available Time</h2>
              <p className="text-sm text-slate-500 mt-1">
                Live openings for {selectedDoctor?.fullName} on {formatReadableDate(selectedDate)}
              </p>
            </div>
            {loadingSlots ? (
              <p className="text-sm text-slate-500 py-6">Loading live schedule...</p>
            ) : openSlots.length === 0 ? (
              <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-4">
                {slotNotice || 'All slots are unavailable on this date. Please select another day.'}
              </p>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                {openSlots.map((slot) => (
                  <button
                    key={slot.time}
                    type="button"
                    onClick={() => setSelectedTime(slot.time)}
                    className={`h-11 rounded-lg border text-xs font-mono font-medium tabular-nums transition-colors ${
                      selectedTime === slot.time
                        ? 'bg-[#2563EB] border-[#2563EB] text-white'
                        : 'bg-white border-slate-200 text-slate-800 hover:border-[#2563EB]'
                    }`}
                  >
                    {formatTime12h(slot.time)}
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setStep(3)}
                className="inline-flex items-center gap-1 px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700"
              >
                <ChevronLeft className="w-4 h-4" />
                Back
              </button>
              <button
                type="button"
                disabled={!selectedTime}
                onClick={() => setStep(5)}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-medium disabled:opacity-50"
              >
                Enter Details
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Step 5: Patient Info */}
        {step === 5 && (
          <div className="space-y-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900">5. Patient Information</h2>
              <p className="text-sm text-slate-500 mt-1">
                Minimal contact details used solely to schedule and confirm your visit.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={patientForm.fullName}
                  onChange={(e) => setPatientForm({ ...patientForm, fullName: e.target.value })}
                  placeholder="Enter full name"
                  className="w-full h-11 px-3 rounded-lg border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number</label>
                <input
                  type="tel"
                  required
                  value={patientForm.phone}
                  onChange={(e) => setPatientForm({ ...patientForm, phone: e.target.value })}
                  placeholder="+91 98200 10000"
                  className="w-full h-11 px-3 rounded-lg border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={patientForm.email}
                  onChange={(e) => setPatientForm({ ...patientForm, email: e.target.value })}
                  placeholder="name@example.com"
                  className="w-full h-11 px-3 rounded-lg border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Date of Birth</label>
                <input
                  type="date"
                  required
                  value={patientForm.dateOfBirth}
                  onChange={(e) => setPatientForm({ ...patientForm, dateOfBirth: e.target.value })}
                  className="w-full h-11 px-3 rounded-lg border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Notes (Optional)</label>
                <input
                  type="text"
                  value={patientForm.notes}
                  onChange={(e) => setPatientForm({ ...patientForm, notes: e.target.value })}
                  placeholder="e.g., First visit"
                  className="w-full h-11 px-3 rounded-lg border border-slate-200 text-sm"
                />
              </div>
            </div>
            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setStep(4)}
                className="inline-flex items-center gap-1 px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700"
              >
                <ChevronLeft className="w-4 h-4" />
                Back
              </button>
              <button
                type="button"
                onClick={() => {
                  if (validatePatientStep()) setStep(6);
                }}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-medium"
              >
                Review Booking
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Step 6: Review */}
        {step === 6 && selectedDoctor && (
          <div className="space-y-5">
            <div>
              <h2 className="text-xl font-bold text-slate-900">6. Review Appointment</h2>
              <p className="text-sm text-slate-500 mt-1">Verify your details before confirming the slot.</p>
            </div>
            <div className="divide-y divide-slate-100 text-sm">
              <div className="py-3 flex justify-between gap-4">
                <span className="text-slate-500">Consultation</span>
                <span className="font-medium text-slate-900 text-right">{selectedService}</span>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <span className="text-slate-500">Doctor</span>
                <span className="font-medium text-slate-900 text-right">
                  {selectedDoctor.fullName} · {selectedDoctor.specialization}
                </span>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <span className="text-slate-500">Date & Time</span>
                <span className="font-mono font-medium text-slate-900 tabular-nums">
                  {formatReadableDate(selectedDate)} · {formatTime12h(selectedTime)}
                </span>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <span className="text-slate-500">Patient</span>
                <span className="font-medium text-slate-900 text-right">{patientForm.fullName}</span>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <span className="text-slate-500">Contact</span>
                <span className="text-slate-700 text-right">
                  {patientForm.phone} · {patientForm.email}
                </span>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <span className="text-slate-500">Consultation Fee</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {formatCurrency(selectedDoctor.consultationFee)}
                </span>
              </div>
            </div>
            <div className="space-y-3 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
              <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-700 leading-relaxed">
                <input
                  type="checkbox"
                  checked={whatsappConsent}
                  onChange={(e) => setWhatsappConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
                />
                <span>
                  I agree to receive appointment confirmations, reschedules, and reminders via WhatsApp (reply STOP anytime to opt out).
                </span>
              </label>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                By confirming, you acknowledge our{' '}
                {onOpenPrivacy ? (
                  <button
                    type="button"
                    onClick={onOpenPrivacy}
                    className="font-medium text-[#2563EB] hover:underline"
                  >
                    Privacy Policy &amp; Terms
                  </button>
                ) : (
                  'Privacy Policy & Terms'
                )}
                . Our online assistant supports scheduling only and does not provide medical advice or diagnosis.
              </p>
            </div>
            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setStep(5)}
                className="inline-flex items-center gap-1 px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700"
              >
                <ChevronLeft className="w-4 h-4" />
                Back
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirm}
                className="px-6 py-2.5 rounded-lg bg-[#14B8A6] hover:bg-[#0D9488] text-white text-sm font-semibold disabled:opacity-60"
              >
                {submitting ? 'Confirming Slot...' : 'Confirm Booking'}
              </button>
            </div>
          </div>
        )}

        {/* Step 7: Confirmed */}
        {step === 7 && confirmed && (
          <div className="text-center space-y-5 py-4">
            <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div>
              <h2 className="text-2xl font-bold text-slate-900">Appointment Confirmed</h2>
              <p className="text-sm text-slate-500 mt-1">
                Reference ID:{' '}
                <span className="font-mono font-semibold text-slate-900">
                  {confirmed.appointment.id}
                </span>
              </p>
            </div>
            <div className="max-w-md mx-auto text-left bg-[#F8FAFC] border border-slate-200 rounded-xl p-4 space-y-1.5 text-sm">
              <p className="font-semibold text-slate-900">
                {doctors.find((d) => d.id === confirmed.appointment.doctorId)?.fullName}
              </p>
              <p className="text-xs text-slate-600">{confirmed.appointment.consultationType}</p>
              <p className="text-xs font-mono text-slate-800 tabular-nums pt-1">
                {formatReadableDate(confirmed.appointment.date)} ·{' '}
                {formatTime12h(confirmed.appointment.time)} ·{' '}
                {formatCurrency(confirmed.appointment.fee)}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={onViewMyAppointments}
                className="px-5 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-medium"
              >
                View My Appointments
              </button>
              <button
                type="button"
                onClick={startOver}
                className="px-5 py-2.5 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Book Another Visit
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
