import React, { useMemo, useState } from 'react';
import {
  MapPin,
  Phone,
  Clock,
  MessageSquareHeart,
  X,
  ArrowRight,
  ShieldCheck,
  Search,
  Mail,
} from 'lucide-react';
import type { Appointment, ClinicSettings, Doctor, Patient } from '../../types.ts';
import { apiClient } from '../../services/apiClient.ts';
import { formatCurrency, formatReadableDate, formatTime12h, formatWorkingDays } from '../../utils/format.ts';
import { DoctorAvatar } from '../Shared/DoctorAvatar.tsx';
import { AppointmentStatusText, DoctorAvailabilityText } from '../Shared/StatusText.tsx';
import { BookingWizard } from './BookingWizard.tsx';
import { ChatbotView } from '../Admin/ChatbotView.tsx';
import { useToast } from '../Layout/ToastProvider.tsx';

type PortalTab = 'home' | 'doctors' | 'services' | 'book' | 'my-appointments' | 'contact';

interface PatientPortalProps {
  settings: ClinicSettings;
  doctors: Doctor[];
  patients: Patient[];
  appointments: Appointment[];
  onRefresh: () => Promise<void>;
  onOpenAdmin: () => void;
}

export function PatientPortal({
  settings,
  doctors,
  patients,
  appointments,
  onRefresh,
  onOpenAdmin,
}: PatientPortalProps) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<PortalTab>('home');
  const [bookingService, setBookingService] = useState<string | undefined>(undefined);
  const [bookingDoctorId, setBookingDoctorId] = useState<string | undefined>(undefined);
  const [chatOpen, setChatOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [lookupQuery, setLookupQuery] = useState('');
  const [recentBookingIds, setRecentBookingIds] = useState<string[]>([]);

  const [contactForm, setContactForm] = useState({
    name: '',
    phone: '',
    email: '',
    message: '',
  });
  const [contactSent, setContactSent] = useState(false);
  const [contactSending, setContactSending] = useState(false);

  const activeDoctors = doctors.filter((d) => d.active);

  const startBooking = (serviceName?: string, doctorId?: string) => {
    setBookingService(serviceName);
    setBookingDoctorId(doctorId);
    setTab('book');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const myAppointments = useMemo(() => {
    const q = lookupQuery.trim().toLowerCase();
    if (!q && recentBookingIds.length > 0) {
      return appointments.filter((a) => recentBookingIds.includes(a.id));
    }
    if (!q) {
      // Show a small demo preview of recent appointments so the tab is immediately informative
      return appointments.slice(0, 6);
    }
    return appointments.filter((a) => {
      const p = patients.find((x) => x.id === a.patientId);
      return (
        a.id.toLowerCase().includes(q) ||
        (p?.fullName.toLowerCase().includes(q) ?? false) ||
        (p?.email.toLowerCase().includes(q) ?? false) ||
        (p?.phone.toLowerCase().includes(q) ?? false)
      );
    });
  }, [lookupQuery, appointments, patients, recentBookingIds]);

  const handleCancelMyApt = async (apt: Appointment) => {
    try {
      await apiClient.updateAppointment(apt.id, { status: 'Cancelled' });
      await onRefresh();
      showToast(`Appointment ${apt.id} cancelled and slot released.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to cancel appointment.', 'error');
    }
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactSending(true);
    try {
      await apiClient.submitEnquiry(contactForm);
      await onRefresh();
      setContactSent(true);
      setContactForm({ name: '', phone: '', email: '', message: '' });
      showToast('Enquiry received! Our front desk team will reach out shortly.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Please check your enquiry details.', 'error');
    } finally {
      setContactSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#1E293B] flex flex-col">
      {/* Top Bar Contract: strictly 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-7xl mx-auto h-16 px-4 sm:px-6 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setTab('home')}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            {settings.logoText}
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600" aria-label="Portal navigation">
            {(
              [
                { id: 'home', label: 'Home' },
                { id: 'doctors', label: 'Doctors' },
                { id: 'services', label: 'Services' },
                { id: 'my-appointments', label: 'My Visits' },
                { id: 'contact', label: 'Contact' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 pb-0.5 border-b-2 ${
                  tab === item.id ? 'text-[#2563EB] border-[#2563EB]' : 'border-transparent'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#2563EB]" />
              <span className="hidden sm:inline">Staff Login</span>
              <span className="sm:hidden">Staff</span>
            </button>
            <button
              type="button"
              onClick={() => startBooking()}
              className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Book Appointment
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Compact Nav */}
      <div className="md:hidden bg-white border-b border-slate-200 px-4 py-2 flex gap-4 overflow-x-auto text-xs font-medium text-slate-600">
        {(
          [
            { id: 'home', label: 'Home' },
            { id: 'doctors', label: 'Doctors' },
            { id: 'services', label: 'Services' },
            { id: 'my-appointments', label: 'My Visits' },
            { id: 'contact', label: 'Contact' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`whitespace-nowrap shrink-0 ${
              tab === item.id ? 'text-[#2563EB] font-semibold' : ''
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Main Content */}
      <main className="flex-1">
        {/* HOME TAB */}
        {tab === 'home' && (
          <div>
            {/* Hero Split */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-12 pb-10 lg:pt-16 lg:pb-14">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
                <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
                  <p className="text-xs font-semibold text-[#0D9488]">
                    {settings.clinicName} · {settings.city}
                  </p>
                  <h1 className="text-[clamp(2.25rem,4vw,3.5rem)] leading-[1.08] font-bold tracking-tight text-slate-900 text-balance">
                    Your Vision, Our Priority
                  </h1>
                  <p className="text-base sm:text-lg text-slate-600 max-w-xl leading-relaxed">
                    Experience convenient eye care with easy online appointment booking. Choose your specialist, check live available slots, and confirm your visit in minutes.
                  </p>
                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    <button
                      type="button"
                      onClick={() => startBooking()}
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors whitespace-nowrap"
                    >
                      Book Appointment
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setChatOpen(true)}
                      className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-sm font-medium transition-colors whitespace-nowrap"
                    >
                      <MessageSquareHeart className="w-4 h-4 text-[#14B8A6]" />
                      Ask EyeCare AI
                    </button>
                  </div>
                </div>
                <div className="lg:col-span-6 min-h-[280px] lg:min-h-[380px]">
                  <img
                    src="/src/assets/images/hero_eye_clinic_1798356548006.jpg"
                    alt="EyeCare AI sunlit modern eye clinic reception and diagnostic suite"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover rounded-2xl border border-slate-200 bg-slate-100"
                  />
                </div>
              </div>

              {/* 4-column proof strip directly below hero */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 pt-10 mt-10 border-t border-slate-200">
                <div>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                    {activeDoctors.length}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">Eye specialists under one roof</p>
                </div>
                <div>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                    {settings.services.length}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">Dedicated eye care services</p>
                </div>
                <div>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">3</p>
                  <p className="text-xs text-slate-500 mt-1">Languages supported (EN · HI · MR)</p>
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900">{settings.openingHours.weekdays}</p>
                  <p className="text-xs text-slate-500 mt-1">Mon – Fri consultation hours</p>
                </div>
              </div>
            </section>

            {/* About Clinic & Services */}
            <section className="bg-white border-y border-slate-200 py-14">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-10">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                  <div>
                    <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                      About Our Clinic & Services
                    </h2>
                    <p className="text-sm text-slate-600 mt-2 max-w-2xl">
                      {settings.tagline}. Every specialist shares a unified scheduling calendar so online bookings, WhatsApp requests, and front-desk visits never double-book.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('services')}
                    className="text-sm font-medium text-[#2563EB] hover:underline whitespace-nowrap"
                  >
                    View all services
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {settings.services.slice(0, 6).map((srv, idx) => (
                    <div
                      key={srv.id}
                      className="rounded-xl border border-slate-200 bg-[#F8FAFC]/50 p-5 flex flex-col justify-between gap-4"
                    >
                      <div>
                        <p className="text-xs font-mono text-slate-400">0{idx + 1}. {srv.category}</p>
                        <h3 className="text-base font-semibold text-slate-900 mt-1.5">{srv.name}</h3>
                        <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                          {srv.description}
                        </p>
                      </div>
                      <div className="flex items-center justify-between pt-3 border-t border-slate-200/70">
                        <span className="text-xs font-mono font-semibold text-slate-800 tabular-nums">
                          {formatCurrency(srv.baseFee)} · {srv.durationMinutes} min
                        </span>
                        <button
                          type="button"
                          onClick={() => startBooking(srv.name)}
                          className="text-xs font-semibold text-[#2563EB] hover:underline"
                        >
                          Book
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Our Doctors */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 py-14 space-y-8">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                    Our Ophthalmologists
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    Book directly with the specialist matching your eye care need.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('doctors')}
                  className="text-sm font-medium text-[#2563EB] hover:underline whitespace-nowrap"
                >
                  All doctors
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                {activeDoctors.map((doc) => (
                  <div key={doc.id} className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col gap-3">
                    <DoctorAvatar src={doc.avatarUrl} name={doc.fullName} size="lg" />
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900 truncate">{doc.fullName}</h3>
                      <p className="text-xs text-[#2563EB] font-medium truncate">{doc.specialization}</p>
                      <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                        {formatCurrency(doc.consultationFee)} · {doc.experienceYears} yrs
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => startBooking(undefined, doc.id)}
                      className="mt-auto w-full py-2 rounded-lg border border-slate-200 hover:border-[#2563EB] hover:text-[#2563EB] text-xs font-medium text-slate-700 transition-colors"
                    >
                      Book Visit
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* DOCTORS TAB */}
        {tab === 'doctors' && (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-6">
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-slate-900">Our Doctors</h1>
              <p className="text-sm text-slate-600 mt-1">
                Experienced specialists practicing at {settings.clinicName}.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {activeDoctors.map((doc) => (
                <div key={doc.id} className="bg-white rounded-xl border border-slate-200 p-6 flex flex-col sm:flex-row gap-5">
                  <DoctorAvatar src={doc.avatarUrl} name={doc.fullName} size="xl" />
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-lg font-semibold text-slate-900">{doc.fullName}</h2>
                      <DoctorAvailabilityText status={doc.availabilityStatus} active={doc.active} />
                    </div>
                    <p className="text-xs font-semibold text-[#2563EB]">{doc.specialization}</p>
                    <p className="text-xs text-slate-500">{doc.qualification}</p>
                    <p className="text-sm text-slate-600 leading-relaxed">{doc.bio}</p>
                    <p className="text-xs text-slate-500 pt-1 tabular-nums">
                      {formatWorkingDays(doc.schedule.workingDays)} · {doc.schedule.startTime}–{doc.schedule.endTime} · Languages: {doc.languages.join(', ')}
                    </p>
                    <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                      <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                        {formatCurrency(doc.consultationFee)}
                      </span>
                      <button
                        type="button"
                        onClick={() => startBooking(undefined, doc.id)}
                        className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium"
                      >
                        Book Appointment
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* SERVICES TAB */}
        {tab === 'services' && (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-6">
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-slate-900">Eye Care Services</h1>
              <p className="text-sm text-slate-600 mt-1">
                Transparent consultation durations and base fees managed directly from Clinic Settings.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {settings.services.map((srv, idx) => (
                <div key={srv.id} className="bg-white rounded-xl border border-slate-200 p-6 flex flex-col justify-between gap-4">
                  <div>
                    <p className="text-xs font-mono text-slate-400">0{idx + 1}. {srv.category}</p>
                    <h2 className="text-lg font-semibold text-slate-900 mt-1">{srv.name}</h2>
                    <p className="text-sm text-slate-600 mt-2 leading-relaxed">{srv.description}</p>
                  </div>
                  <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                    <span className="text-sm font-mono font-semibold text-slate-900 tabular-nums">
                      {formatCurrency(srv.baseFee)} · {srv.durationMinutes} min
                    </span>
                    <button
                      type="button"
                      onClick={() => startBooking(srv.name)}
                      className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium"
                    >
                      Book This Service
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* BOOK APPOINTMENT (7-STEP WIZARD) */}
        {tab === 'book' && (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-6">
            <div className="text-center max-w-2xl mx-auto">
              <h1 className="text-3xl font-bold tracking-tight text-slate-900">Book Appointment</h1>
              <p className="text-sm text-slate-600 mt-1">
                Synced directly with the EyeCare AI Admin Dashboard and doctor availability schedules.
              </p>
            </div>
            <BookingWizard
              settings={settings}
              doctors={doctors}
              initialService={bookingService}
              initialDoctorId={bookingDoctorId}
              onSuccess={async (apt) => {
                setRecentBookingIds((prev) => [apt.id, ...prev]);
                await onRefresh();
              }}
              onViewMyAppointments={() => setTab('my-appointments')}
              onOpenPrivacy={() => setPrivacyOpen(true)}
            />
          </section>
        )}

        {/* MY APPOINTMENTS */}
        {tab === 'my-appointments' && (
          <section className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6">
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-slate-900">My Appointments</h1>
              <p className="text-sm text-slate-600 mt-1">
                Search by Appointment ID, phone, email, or name to view or cancel a booking.
              </p>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={lookupQuery}
                onChange={(e) => setLookupQuery(e.target.value)}
                placeholder="e.g., APT-2015 or your email / phone"
                className="w-full h-11 pl-10 pr-4 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              />
            </div>
            <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
              {myAppointments.length === 0 ? (
                <p className="p-8 text-center text-sm text-slate-500">
                  No appointments found matching your search.
                </p>
              ) : (
                myAppointments.map((apt) => {
                  const doc = doctors.find((d) => d.id === apt.doctorId);
                  const pat = patients.find((p) => p.id === apt.patientId);
                  return (
                    <div key={apt.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <p className="text-xs font-mono text-slate-400">
                          {apt.id} · {pat?.fullName || apt.patientId}
                        </p>
                        <p className="text-base font-semibold text-slate-900 mt-0.5">
                          {doc?.fullName || apt.doctorId}
                        </p>
                        <p className="text-xs text-slate-600 mt-0.5">
                          {apt.consultationType} · {formatReadableDate(apt.date)} at {formatTime12h(apt.time)} · {formatCurrency(apt.fee)}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <AppointmentStatusText status={apt.status} />
                        {apt.status !== 'Cancelled' && apt.status !== 'Completed' && (
                          <button
                            type="button"
                            onClick={() => handleCancelMyApt(apt)}
                            className="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-medium"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        )}

        {/* CONTACT */}
        {tab === 'contact' && (
          <section className="max-w-5xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="space-y-6">
              <div>
                <h1 className="text-3xl font-bold tracking-tight text-slate-900">Contact Us</h1>
                <p className="text-sm text-slate-600 mt-1">
                  Send an enquiry directly to our clinic front desk or call for emergencies.
                </p>
              </div>
              <div className="space-y-4 text-sm text-slate-700">
                <p className="flex items-start gap-3">
                  <MapPin className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
                  <span>{settings.address}, {settings.city}</span>
                </p>
                <p className="flex items-center gap-3 font-mono">
                  <Phone className="w-4 h-4 text-[#2563EB] shrink-0" />
                  {settings.phone}
                </p>
                <p className="flex items-center gap-3">
                  <Mail className="w-4 h-4 text-[#2563EB] shrink-0" />
                  {settings.email}
                </p>
                <div className="flex items-start gap-3">
                  <Clock className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
                  <div className="space-y-0.5 text-xs">
                    <p>Mon–Fri: {settings.openingHours.weekdays}</p>
                    <p>Saturday: {settings.openingHours.saturday}</p>
                    <p>Sunday: {settings.openingHours.sunday}</p>
                  </div>
                </div>
                <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">
                  Emergency Care: {settings.emergencyContact}
                </p>
              </div>
            </div>

            <form
              onSubmit={handleContactSubmit}
              className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4"
            >
              <h2 className="text-lg font-semibold text-slate-900">Send an Enquiry</h2>
              {contactSent && (
                <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                  Thank you! Your message has been sent to our clinic front desk.
                </p>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={contactForm.name}
                  onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                  <input
                    type="tel"
                    required
                    value={contactForm.phone}
                    onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email (Optional)</label>
                  <input
                    type="email"
                    value={contactForm.email}
                    onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Message</label>
                <textarea
                  rows={4}
                  required
                  value={contactForm.message}
                  onChange={(e) => setContactForm({ ...contactForm, message: e.target.value })}
                  placeholder="How can our clinic team help you?"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={contactSending}
                className="w-full py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-medium disabled:opacity-60"
              >
                {contactSending ? 'Sending...' : 'Submit Enquiry'}
              </button>
            </form>
          </section>
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="bg-white border-t border-slate-200 py-8 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
          <div>
            <p className="font-semibold text-slate-900">{settings.clinicName}</p>
            <p className="mt-0.5">
              {settings.address}, {settings.city}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => setPrivacyOpen(true)}
              className="hover:text-slate-900 transition-colors"
            >
              Privacy &amp; Terms
            </button>
            <button
              type="button"
              onClick={() => setChatOpen(true)}
              className="hover:text-slate-900 transition-colors"
            >
              AI Assistant
            </button>
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex items-center gap-1.5 font-medium text-[#2563EB] hover:underline"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Staff & Admin Console
            </button>
          </div>
        </div>
      </footer>

      {/* Floating EyeCare AI Launcher */}
      {!chatOpen && (
        <button
          type="button"
          onClick={() => setChatOpen(true)}
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 px-4 py-3 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold shadow-lg transition-transform hover:scale-[1.02]"
        >
          <MessageSquareHeart className="w-4 h-4" />
          EyeCare AI
        </button>
      )}

      {/* Slide-over Chatbot Drawer */}
      {chatOpen && (
        <div className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] sm:w-[420px] h-[580px] max-h-[82vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
          <div className="h-12 px-4 bg-[#2563EB] text-white flex items-center justify-between shrink-0">
            <span className="text-sm font-semibold">EyeCare AI Virtual Receptionist</span>
            <button
              type="button"
              onClick={() => setChatOpen(false)}
              aria-label="Close chatbot"
              className="p-1 rounded hover:bg-white/15"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="px-4 py-1.5 bg-amber-50 border-b border-amber-200/70 text-[11px] text-amber-900 shrink-0">
            For clinic info &amp; scheduling only — not medical advice. For emergencies call {settings.emergencyContact}.
          </p>
          <div className="flex-1 min-h-0 flex flex-col">
            <ChatbotView settings={settings} onRefreshData={onRefresh} compact />
          </div>
        </div>
      )}

      {/* Privacy Policy & Terms Modal */}
      {privacyOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="privacy-modal-title"
          onClick={() => setPrivacyOpen(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-lg w-full max-h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h2 id="privacy-modal-title" className="text-lg font-bold text-slate-900">
                Privacy Policy &amp; Terms
              </h2>
              <button
                type="button"
                onClick={() => setPrivacyOpen(false)}
                aria-label="Close privacy policy"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4 text-sm text-slate-600 leading-relaxed">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">1. Information We Collect</h3>
                <p className="mt-1">
                  When you book an appointment or submit an enquiry at {settings.clinicName}, we collect your name, phone number, email address, date of birth, selected service/doctor, and any optional notes you choose to share.
                </p>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">2. How We Use Your Data</h3>
                <p className="mt-1">
                  Your details are used strictly to schedule, manage, and confirm appointments and respond to front-desk enquiries. We do not sell or share your personal information with third-party advertisers.
                </p>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">3. WhatsApp Notifications &amp; Consent</h3>
                <p className="mt-1">
                  Appointment confirmations, reschedule updates, cancellations, and reminders are sent on WhatsApp only if you opt in during booking or message the clinic directly on WhatsApp. Reply <span className="font-mono font-semibold text-slate-800">STOP</span> anytime to unsubscribe.
                </p>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">4. AI Assistant Disclaimer</h3>
                <p className="mt-1">
                  EyeCare AI is an automated scheduling and clinic information assistant. It does not provide medical advice, diagnosis, or prescriptions. For urgent symptoms such as sudden vision loss, severe pain, or eye injury, contact our emergency line ({settings.emergencyContact}) or visit the nearest hospital immediately.
                </p>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">5. Your Privacy Rights</h3>
                <p className="mt-1">
                  In accordance with applicable data protection laws (including India&apos;s DPDP Act, 2023), you may request access, correction, or deletion of your personal details by contacting {settings.clinicName} at{' '}
                  <span className="font-medium text-slate-800">{settings.email}</span> or{' '}
                  <span className="font-mono text-slate-800">{settings.phone}</span>.
                </p>
              </div>
            </div>
            <div className="px-6 py-3.5 border-t border-slate-100 bg-slate-50 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setPrivacyOpen(false)}
                className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
