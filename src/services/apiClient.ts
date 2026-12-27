import type {
  Appointment,
  AppointmentStatus,
  AuditLogEntry,
  AvailableSlotInfo,
  BookingDraft,
  BookingSource,
  ChatLanguage,
  ClinicSettings,
  Doctor,
  DoctorSchedule,
  Patient,
  UserRole,
  WhatsAppConversation,
  WhatsAppIntegrationStatus,
} from '../types.ts';

export interface BootstrapPayload {
  isDemoData: boolean;
  persistenceLabel: string;
  lastResetAt: string;
  settings: ClinicSettings;
  doctors: Doctor[];
  patients: Patient[];
  appointments: Appointment[];
  conversations: WhatsAppConversation[];
  auditLogs: AuditLogEntry[];
  whatsappStatus: WhatsAppIntegrationStatus;
}

let activeDemoRole: UserRole = 'Admin';

export function setApiDemoRole(role: UserRole) {
  activeDemoRole = role;
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'x-demo-role': activeDemoRole,
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  let parsedOk = false;
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
      parsedOk = true;
    } catch {
      data = {};
    }
  }
  if (!res.ok) {
    const serverMsg = typeof data.error === 'string' ? data.error : '';
    if (serverMsg) {
      throw new Error(serverMsg);
    }
    if (res.status === 504) {
      throw new Error('The request timed out (504). Please try again.');
    }
    if (res.status === 502 || res.status === 503) {
      throw new Error(`The server is temporarily unavailable (${res.status}). Please retry in a moment.`);
    }
    if (res.status === 404) {
      throw new Error('Backend API endpoint not found (404). Make sure the server is running.');
    }
    throw new Error(`Request failed (${res.status})`);
  }
  if (text && !parsedOk) {
    throw new Error('Backend API returned HTML instead of JSON. Ensure the full-stack Express server is running.');
  }
  return data as T;
}

export const apiClient = {
  bootstrap: () => request<BootstrapPayload>('/api/bootstrap'),

  resetDemo: () =>
    request<{ ok: boolean; message: string; data: BootstrapPayload }>('/api/demo/reset', {
      method: 'POST',
    }),

  createPatient: (payload: {
    fullName: string;
    phone: string;
    email: string;
    dateOfBirth: string;
    notes?: string;
    preferredLanguage?: ChatLanguage;
  }) => request<{ patient: Patient }>('/api/patients', { method: 'POST', body: JSON.stringify(payload) }),

  updatePatient: (id: string, payload: Partial<Omit<Patient, 'id'>>) =>
    request<{ patient: Patient }>(`/api/patients/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  createDoctor: (payload: Omit<Doctor, 'id'>) =>
    request<{ doctor: Doctor }>('/api/doctors', { method: 'POST', body: JSON.stringify(payload) }),

  updateDoctor: (id: string, payload: Partial<Omit<Doctor, 'id'>>) =>
    request<{ doctor: Doctor }>(`/api/doctors/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  updateDoctorSchedule: (id: string, schedule: DoctorSchedule) =>
    request<{ doctor: Doctor }>(`/api/doctors/${encodeURIComponent(id)}/schedule`, {
      method: 'PUT',
      body: JSON.stringify(schedule),
    }),

  getSlots: (doctorId: string, date: string, excludeId?: string) => {
    const qs = new URLSearchParams({ doctorId, date });
    if (excludeId) qs.set('excludeId', excludeId);
    return request<{
      doctor: Doctor | null;
      date: string;
      isHoliday: boolean;
      holidayName?: string;
      isOnLeave: boolean;
      isDayOff: boolean;
      slots: AvailableSlotInfo[];
    }>(`/api/slots?${qs.toString()}`);
  },

  createAppointment: (payload: {
    patientId: string;
    doctorId: string;
    consultationType: string;
    date: string;
    time: string;
    bookingSource: BookingSource;
    status?: AppointmentStatus;
    notes?: string;
  }) =>
    request<{ appointment: Appointment }>('/api/appointments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  portalBook: (payload: {
    doctorId: string;
    consultationType: string;
    date: string;
    time: string;
    fullName: string;
    phone: string;
    email: string;
    dateOfBirth: string;
    notes?: string;
    bookingSource?: BookingSource;
  }) =>
    request<{ appointment: Appointment; patient: Patient }>('/api/portal/book', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateAppointment: (
    id: string,
    payload: Partial<Pick<Appointment, 'doctorId' | 'consultationType' | 'date' | 'time' | 'status' | 'notes'>>
  ) =>
    request<{
      appointment: Appointment;
      whatsappNotification?: { attempted: boolean; delivered: boolean; note: string };
    }>(`/api/appointments/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  updateSettings: (payload: Partial<ClinicSettings>) =>
    request<{ settings: ClinicSettings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  submitEnquiry: (payload: { name: string; phone: string; email?: string; message: string }) =>
    request<{ conversation: WhatsAppConversation }>('/api/enquiries', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateConversation: (
    id: string,
    payload: Partial<Pick<WhatsAppConversation, 'status' | 'assignedTo' | 'humanTakeover' | 'unreadCount'>>
  ) =>
    request<{ conversation: WhatsAppConversation }>(`/api/conversations/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  sendConversationMessage: (
    id: string,
    payload: { text: string; sender: 'staff' | 'patient'; senderName?: string }
  ) =>
    request<{ conversation: WhatsAppConversation; deliveryNote: string }>(
      `/api/conversations/${encodeURIComponent(id)}/messages`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  sendChat: (payload: {
    message: string;
    language: ChatLanguage;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
  }) =>
    request<{
      reply: string;
      toolsUsed: string[];
      bookingDraft: BookingDraft | null;
      emergencyDetected: boolean;
    }>('/api/chat', { method: 'POST', body: JSON.stringify(payload) }),

  verifyWhatsAppLive: () =>
    request<{
      connected: boolean;
      displayPhoneNumber?: string;
      verifiedName?: string;
      apiVersion: string;
      error?: string;
    }>('/api/whatsapp/verify-live'),

  sendWhatsAppTest: (payload: {
    phone: string;
    contactName?: string;
    mode: 'template' | 'text';
    text?: string;
  }) =>
    request<{
      ok: boolean;
      mode: 'DEMO' | 'LIVE';
      delivered: boolean;
      providerMessageId?: string;
      note: string;
      conversation: WhatsAppConversation;
    }>('/api/whatsapp/send-test', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
