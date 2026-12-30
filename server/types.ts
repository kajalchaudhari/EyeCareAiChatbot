export type UserRole = 'Admin' | 'Receptionist' | 'Doctor' | 'Patient';

export type Specialization =
  | 'General Ophthalmology'
  | 'Cataract'
  | 'Retina'
  | 'Glaucoma'
  | 'Cornea'
  | 'Pediatric Ophthalmology'
  | 'Refractive Surgery';

export type AppointmentStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Completed'
  | 'Cancelled'
  | 'No Show';

export type BookingSource = 'Website' | 'WhatsApp' | 'Receptionist';

export type ConversationStatus = 'Open' | 'Pending' | 'Assigned' | 'Resolved';

export type ChatLanguage = 'en' | 'hi' | 'mr';

export interface ConsultationService {
  id: string;
  name: string;
  durationMinutes: number;
  baseFee: number;
  description: string;
  category: Specialization;
}

export interface ClinicHoliday {
  id: string;
  date: string; // YYYY-MM-DD
  name: string;
}

export interface ClinicSettings {
  clinicName: string;
  logoText: string;
  tagline: string;
  address: string;
  city: string;
  phone: string;
  email: string;
  emergencyContact: string;
  openingHours: {
    weekdays: string;
    saturday: string;
    sunday: string;
  };
  appointmentPolicies: string[];
  services: ConsultationService[];
  holidays: ClinicHoliday[];
  updatedAt: string;
}

export interface BlockedSlot {
  id: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  reason: string;
}

export interface DoctorSchedule {
  workingDays: number[]; // 0=Sun, 1=Mon, ..., 6=Sat
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  lunchBreakStart: string; // HH:mm
  lunchBreakEnd: string; // HH:mm
  appointmentDuration: number; // minutes
  blockedSlots: BlockedSlot[];
  leaveDates: string[]; // YYYY-MM-DD
}

export interface Doctor {
  id: string;
  fullName: string;
  specialization: Specialization;
  secondarySpecializations: Specialization[];
  qualification: string;
  experienceYears: number;
  consultationFee: number;
  bio: string;
  avatarUrl: string;
  availabilityStatus: 'Available' | 'On Leave' | 'In Surgery' | 'Inactive';
  active: boolean;
  schedule: DoctorSchedule;
  languages: string[];
}

export interface Patient {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  dateOfBirth: string; // YYYY-MM-DD
  registrationDate: string; // YYYY-MM-DD
  notes?: string;
  preferredLanguage?: ChatLanguage;
}

export interface Appointment {
  id: string;
  patientId: string;
  doctorId: string;
  consultationType: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  durationMinutes: number;
  fee: number;
  status: AppointmentStatus;
  bookingSource: BookingSource;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationMessage {
  id: string;
  sender: 'patient' | 'bot' | 'staff';
  senderName: string;
  text: string;
  timestamp: string; // ISO string
}

export interface WhatsAppConversation {
  id: string;
  patientId?: string;
  contactName: string;
  phone: string;
  email?: string;
  status: ConversationStatus;
  assignedTo: string;
  humanTakeover: boolean;
  unreadCount: number;
  lastMessageAt: string;
  tags: string[];
  messages: ConversationMessage[];
  pendingBookingDraft?: BookingDraft | null;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorRole: UserRole;
  action: string;
  entityType: 'appointment' | 'patient' | 'doctor' | 'schedule' | 'settings' | 'conversation' | 'system';
  entityId: string;
  summary: string;
}

export interface StaffUser {
  id: string;
  email: string;
  fullName: string;
  role: Extract<UserRole, 'Admin' | 'Receptionist' | 'Doctor'>;
  passwordHash: string;
  doctorId?: string;
  active: boolean;
  createdAt: string;
}

export interface AppDatabase {
  isDemoData: true;
  version: number;
  lastResetAt: string;
  settings: ClinicSettings;
  doctors: Doctor[];
  patients: Patient[];
  appointments: Appointment[];
  conversations: WhatsAppConversation[];
  auditLogs: AuditLogEntry[];
  staffUsers?: StaffUser[];
}

export interface ChatMessagePayload {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  language: ChatLanguage;
  toolsUsed?: string[];
  bookingDraft?: BookingDraft | null;
  emergencyDetected?: boolean;
}

export interface BookingDraft {
  doctorId: string;
  doctorName: string;
  consultationType: string;
  date: string;
  time: string;
  fee: number;
  durationMinutes: number;
  patientName?: string;
  patientPhone?: string;
  patientEmail?: string;
}

export interface WhatsAppIntegrationStatus {
  connected: boolean;
  mode: 'DEMO' | 'LIVE';
  provider: 'Meta WhatsApp Cloud API';
  phoneNumberIdConfigured: boolean;
  accessTokenConfigured: boolean;
  verifyTokenConfigured: boolean;
  appSecretConfigured?: boolean;
  templatesConfigured?: {
    confirmed: boolean;
    rescheduled: boolean;
    cancelled: boolean;
    reminder: boolean;
  };
  apiVersion: string;
  message: string;
}

export interface AvailableSlotInfo {
  time: string;
  available: boolean;
  reason?: 'Booked' | 'Blocked' | 'Lunch Break' | 'Doctor Leave' | 'Clinic Holiday' | 'Day Off';
}
