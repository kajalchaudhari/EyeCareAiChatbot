import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  AppDatabase,
  Appointment,
  AppointmentStatus,
  AuditLogEntry,
  AvailableSlotInfo,
  BookingDraft,
  ClinicSettings,
  Doctor,
  DoctorSchedule,
  Patient,
  StaffUser,
  UserRole,
  WhatsAppConversation,
} from './types.ts';
import { createEmptyProductionDatabase, createSeedDatabase } from './seedData.ts';
import {
  deleteStaffUserPg,
  initPostgresSchema,
  isPostgresConfigured,
  loadAppDatabaseFromPostgres,
  persistAppointmentPg,
  persistConversationPg,
  persistDoctorPg,
  persistPatientPg,
  persistSettingsPg,
  persistStaffUserPg,
  replaceAllDataInPostgres,
} from './postgres.ts';

const BASE_DIR = typeof import.meta.dirname === 'string' ? import.meta.dirname : path.resolve(process.cwd(), 'server');
const PRIMARY_DATA_DIR = path.resolve(BASE_DIR, 'data');
const FALLBACK_DATA_DIR = path.resolve('/tmp', 'eyecare-ai-data');

export type StorageMode = 'postgres' | 'json-demo';

let activeDataDir = PRIMARY_DATA_DIR;
let readOnlyMemoryOnly = false;
let warnedPersistence = false;
let memoryDb: AppDatabase | null = null;
let storageMode: StorageMode = 'json-demo';
let initPromise: Promise<void> | null = null;
let pgWriteQueue: Promise<void> = Promise.resolve();
let lastWritePromise: Promise<void> = Promise.resolve();

function enqueuePgWrite(label: string, fn: () => Promise<void>): void {
  if (storageMode !== 'postgres') return;
  const run = pgWriteQueue.then(fn);
  pgWriteQueue = run.catch((err) => {
    console.error(`[PostgreSQL] Write failed (${label}):`, err instanceof Error ? err.message : err);
  });
  lastWritePromise = run;
}

export async function flushDb(): Promise<void> {
  if (storageMode !== 'postgres') return;
  const pending = lastWritePromise;
  try {
    await pending;
  } catch (err) {
    try {
      const fresh = await loadAppDatabaseFromPostgres();
      if (fresh) memoryDb = fresh;
    } catch (reloadErr) {
      console.error(
        '[PostgreSQL] Reload after failed write also failed:',
        reloadErr instanceof Error ? reloadErr.message : reloadErr
      );
    }
    throw err;
  }
}

export function getStorageMode(): StorageMode {
  return storageMode;
}

export function isDemoMode(): boolean {
  return process.env.SEED_DEMO_DATA?.trim().toLowerCase() !== 'false';
}

export function getPersistenceLabel(): string {
  const modeLabel = isDemoMode() ? 'Demo mode (sample records enabled)' : 'Production mode (live clinic data)';
  return storageMode === 'postgres'
    ? `PostgreSQL database — ${modeLabel}.`
    : `Local JSON store (server/data/store.json) — ${modeLabel}.`;
}

function getDataFile(dir = activeDataDir): string {
  return path.join(dir, 'store.json');
}

function tryPersistToDir(dir: string, db: AppDatabase): boolean {
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const targetFile = getDataFile(dir);
    const tmpFile = `${targetFile}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
    fs.renameSync(tmpFile, targetFile);
    activeDataDir = dir;
    return true;
  } catch {
    return false;
  }
}

function persist(db: AppDatabase): void {
  if (readOnlyMemoryOnly) return;
  if (tryPersistToDir(activeDataDir, db)) return;
  if (activeDataDir !== FALLBACK_DATA_DIR && tryPersistToDir(FALLBACK_DATA_DIR, db)) {
    if (!warnedPersistence) {
      warnedPersistence = true;
      console.warn(`Primary data dir is not writable; using fallback ${FALLBACK_DATA_DIR}.`);
    }
    return;
  }
  readOnlyMemoryOnly = true;
  if (!warnedPersistence) {
    warnedPersistence = true;
    console.warn('Filesystem is read-only; running demo store in memory only.');
  }
}

function loadJsonDb(): AppDatabase {
  for (const dir of [PRIMARY_DATA_DIR, FALLBACK_DATA_DIR]) {
    const file = getDataFile(dir);
    if (fs.existsSync(file)) {
      try {
        const raw = fs.readFileSync(file, 'utf-8');
        const parsed = JSON.parse(raw) as AppDatabase;
        if (parsed && Array.isArray(parsed.doctors) && Array.isArray(parsed.patients)) {
          activeDataDir = dir;
          memoryDb = parsed;
          return memoryDb;
        }
      } catch {
        // Corrupt file -> regenerate seed below
      }
    }
  }

  memoryDb = isDemoMode() ? createSeedDatabase() : createEmptyProductionDatabase();
  persist(memoryDb);
  return memoryDb;
}

export async function initDb(): Promise<void> {
  if (memoryDb) return;
  if (initPromise) {
    await initPromise;
    return;
  }

  initPromise = (async () => {
    if (isPostgresConfigured()) {
      await initPostgresSchema();
      const loaded = await loadAppDatabaseFromPostgres();
      if (loaded) {
        memoryDb = loaded;
      } else {
        const initial = isDemoMode() ? createSeedDatabase() : createEmptyProductionDatabase();
        await replaceAllDataInPostgres(initial);
        memoryDb = initial;
      }
      storageMode = 'postgres';
      console.log(
        `[DB] PostgreSQL connected (${isDemoMode() ? 'demo' : 'production'} mode: ${memoryDb.doctors.length} doctors, ${memoryDb.patients.length} patients, ${memoryDb.appointments.length} appointments).`
      );
      return;
    }

    storageMode = 'json-demo';
    loadJsonDb();
    console.log('[DB] DATABASE_URL not set; using local JSON store (server/data/store.json).');
  })();

  try {
    await initPromise;
  } catch (err) {
    initPromise = null;
    throw err;
  }
}

export function getDb(): AppDatabase {
  if (memoryDb) return memoryDb;
  return loadJsonDb();
}

export function saveDb(db: AppDatabase): void {
  memoryDb = db;
  if (storageMode === 'json-demo') {
    persist(db);
  }
}

export function resetDemoData(actorRole: UserRole = 'Admin'): AppDatabase {
  const existingStaff = memoryDb?.staffUsers ?? [];
  const fresh = createSeedDatabase();
  fresh.staffUsers = existingStaff;
  fresh.auditLogs.push({
    id: `AUD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    timestamp: new Date().toISOString(),
    actorRole,
    action: 'RESET_DEMO_DATA',
    entityType: 'system',
    entityId: 'DEMO',
    summary: 'Demo dataset reset to initial fictional records (staff accounts preserved).',
  });
  saveDb(fresh);
  enqueuePgWrite('resetDemoData', () => replaceAllDataInPostgres(fresh));
  return fresh;
}

export function logAudit(
  db: AppDatabase,
  actorRole: UserRole,
  action: string,
  entityType: AuditLogEntry['entityType'],
  entityId: string,
  summary: string
): AuditLogEntry {
  const entry: AuditLogEntry = {
    id: `AUD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    timestamp: new Date().toISOString(),
    actorRole,
    action,
    entityType,
    entityId,
    summary,
  };
  db.auditLogs.unshift(entry);
  if (db.auditLogs.length > 200) {
    db.auditLogs = db.auditLogs.slice(0, 200);
  }
  return entry;
}

function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

function minutesToTime(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function getDayOfWeek(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1).getDay();
}

export function calculateDoctorSlots(
  db: AppDatabase,
  doctorId: string,
  dateStr: string,
  excludeAppointmentId?: string
): {
  doctor: Doctor | null;
  date: string;
  isHoliday: boolean;
  holidayName?: string;
  isOnLeave: boolean;
  isDayOff: boolean;
  slots: AvailableSlotInfo[];
} {
  const doctor = db.doctors.find((d) => d.id === doctorId) ?? null;
  if (!doctor || !doctor.active) {
    return {
      doctor,
      date: dateStr,
      isHoliday: false,
      isOnLeave: false,
      isDayOff: true,
      slots: [],
    };
  }

  const holiday = db.settings.holidays.find((h) => h.date === dateStr);
  if (holiday) {
    return {
      doctor,
      date: dateStr,
      isHoliday: true,
      holidayName: holiday.name,
      isOnLeave: false,
      isDayOff: false,
      slots: [],
    };
  }

  if (doctor.schedule.leaveDates.includes(dateStr)) {
    return {
      doctor,
      date: dateStr,
      isHoliday: false,
      isOnLeave: true,
      isDayOff: false,
      slots: [],
    };
  }

  const dow = getDayOfWeek(dateStr);
  if (!doctor.schedule.workingDays.includes(dow)) {
    return {
      doctor,
      date: dateStr,
      isHoliday: false,
      isOnLeave: false,
      isDayOff: true,
      slots: [],
    };
  }

  const start = timeToMinutes(doctor.schedule.startTime);
  const end = timeToMinutes(doctor.schedule.endTime);
  const lunchStart = timeToMinutes(doctor.schedule.lunchBreakStart);
  const lunchEnd = timeToMinutes(doctor.schedule.lunchBreakEnd);
  const step = Math.max(15, doctor.schedule.appointmentDuration || 30);

  const activeBookings = new Set(
    db.appointments
      .filter(
        (a) =>
          a.doctorId === doctorId &&
          a.date === dateStr &&
          a.id !== excludeAppointmentId &&
          a.status !== 'Cancelled'
      )
      .map((a) => a.time)
  );

  const blockedSet = new Set(
    doctor.schedule.blockedSlots
      .filter((b) => b.date === dateStr)
      .map((b) => b.time)
  );

  const slots: AvailableSlotInfo[] = [];
  for (let mins = start; mins + step <= end; mins += step) {
    const time = minutesToTime(mins);
    const slotEnd = mins + step;
    const overlapsLunch = lunchEnd > lunchStart && mins < lunchEnd && slotEnd > lunchStart;

    if (overlapsLunch) {
      slots.push({ time, available: false, reason: 'Lunch Break' });
    } else if (blockedSet.has(time)) {
      slots.push({ time, available: false, reason: 'Blocked' });
    } else if (activeBookings.has(time)) {
      slots.push({ time, available: false, reason: 'Booked' });
    } else {
      slots.push({ time, available: true });
    }
  }

  return {
    doctor,
    date: dateStr,
    isHoliday: false,
    isOnLeave: false,
    isDayOff: false,
    slots,
  };
}

export function validateAppointmentSlot(
  db: AppDatabase,
  doctorId: string,
  dateStr: string,
  timeStr: string,
  excludeAppointmentId?: string
): { valid: boolean; reason?: string } {
  const result = calculateDoctorSlots(db, doctorId, dateStr, excludeAppointmentId);
  if (!result.doctor || !result.doctor.active) {
    return { valid: false, reason: 'Selected doctor is inactive or not found.' };
  }
  if (result.isHoliday) {
    return { valid: false, reason: `Clinic is closed for ${result.holidayName || 'holiday'} on ${dateStr}.` };
  }
  if (result.isOnLeave) {
    return { valid: false, reason: `${result.doctor.fullName} is on leave on ${dateStr}.` };
  }
  if (result.isDayOff) {
    return { valid: false, reason: `${result.doctor.fullName} does not practice on that day of the week.` };
  }
  const slot = result.slots.find((s) => s.time === timeStr);
  if (!slot) {
    return { valid: false, reason: `${timeStr} is outside ${result.doctor.fullName}'s consultation hours.` };
  }
  if (!slot.available) {
    return {
      valid: false,
      reason: `Slot ${timeStr} on ${dateStr} is unavailable (${slot.reason || 'Reserved'}). Please choose another time.`,
    };
  }
  return { valid: true };
}

export function generateNextId(prefix: string, items: Array<{ id: string }>, startNum: number): string {
  let max = startNum - 1;
  for (const item of items) {
    const match = item.id.match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (n > max) max = n;
    }
  }
  return `${prefix}-${max + 1}`;
}

export function createPatient(
  payload: Omit<Patient, 'id' | 'registrationDate'> & { registrationDate?: string },
  actorRole: UserRole = 'Admin'
): Patient {
  const db = getDb();
  const patient: Patient = {
    id: generateNextId('PAT', db.patients, 1001),
    fullName: payload.fullName.trim(),
    phone: payload.phone.trim(),
    email: payload.email.trim().toLowerCase(),
    dateOfBirth: payload.dateOfBirth,
    registrationDate: payload.registrationDate || new Date().toISOString().slice(0, 10),
    notes: payload.notes?.trim() || undefined,
    preferredLanguage: payload.preferredLanguage || 'en',
  };
  db.patients.unshift(patient);
  const audit = logAudit(db, actorRole, 'CREATE_PATIENT', 'patient', patient.id, `Registered patient ${patient.fullName}.`);
  saveDb(db);
  enqueuePgWrite('createPatient', () => persistPatientPg(patient, audit));
  return patient;
}

export function updatePatient(
  id: string,
  updates: Partial<Omit<Patient, 'id'>>,
  actorRole: UserRole = 'Admin'
): Patient | null {
  const db = getDb();
  const idx = db.patients.findIndex((p) => p.id === id);
  if (idx === -1) return null;
  db.patients[idx] = {
    ...db.patients[idx],
    ...updates,
    id: db.patients[idx].id,
  };
  const patient = db.patients[idx];
  const audit = logAudit(db, actorRole, 'UPDATE_PATIENT', 'patient', id, `Updated patient record ${patient.fullName}.`);
  saveDb(db);
  enqueuePgWrite('updatePatient', () => persistPatientPg(patient, audit));
  return patient;
}

export function createDoctor(
  payload: Omit<Doctor, 'id'>,
  actorRole: UserRole = 'Admin'
): Doctor {
  const db = getDb();
  const doctor: Doctor = {
    ...payload,
    id: generateNextId('DOC', db.doctors, 101),
  };
  db.doctors.push(doctor);
  const audit = logAudit(db, actorRole, 'CREATE_DOCTOR', 'doctor', doctor.id, `Added doctor ${doctor.fullName} (${doctor.specialization}).`);
  saveDb(db);
  enqueuePgWrite('createDoctor', () => persistDoctorPg(doctor, audit));
  return doctor;
}

export function updateDoctor(
  id: string,
  updates: Partial<Omit<Doctor, 'id'>>,
  actorRole: UserRole = 'Admin'
): Doctor | null {
  const db = getDb();
  const idx = db.doctors.findIndex((d) => d.id === id);
  if (idx === -1) return null;
  db.doctors[idx] = {
    ...db.doctors[idx],
    ...updates,
    id: db.doctors[idx].id,
  };
  const doctor = db.doctors[idx];
  const audit = logAudit(db, actorRole, 'UPDATE_DOCTOR', 'doctor', id, `Updated doctor ${doctor.fullName}.`);
  saveDb(db);
  enqueuePgWrite('updateDoctor', () => persistDoctorPg(doctor, audit));
  return doctor;
}

export function updateDoctorSchedule(
  id: string,
  schedule: DoctorSchedule,
  actorRole: UserRole = 'Admin'
): Doctor | null {
  const db = getDb();
  const doc = db.doctors.find((d) => d.id === id);
  if (!doc) return null;
  doc.schedule = schedule;
  const audit = logAudit(db, actorRole, 'UPDATE_SCHEDULE', 'schedule', id, `Updated schedule for ${doc.fullName}.`);
  saveDb(db);
  enqueuePgWrite('updateDoctorSchedule', () => persistDoctorPg(doc, audit));
  return doc;
}

export function createAppointment(
  payload: {
    patientId: string;
    doctorId: string;
    consultationType: string;
    date: string;
    time: string;
    bookingSource: Appointment['bookingSource'];
    status?: AppointmentStatus;
    notes?: string;
  },
  actorRole: UserRole = 'Receptionist'
): { appointment?: Appointment; error?: string } {
  const db = getDb();
  const patient = db.patients.find((p) => p.id === payload.patientId);
  if (!patient) {
    return { error: 'Patient record not found.' };
  }
  const doctor = db.doctors.find((d) => d.id === payload.doctorId);
  if (!doctor) {
    return { error: 'Doctor record not found.' };
  }
  const validation = validateAppointmentSlot(db, payload.doctorId, payload.date, payload.time);
  if (!validation.valid) {
    return { error: validation.reason };
  }

  const now = new Date().toISOString();
  const appointment: Appointment = {
    id: generateNextId('APT', db.appointments, 2001),
    patientId: patient.id,
    doctorId: doctor.id,
    consultationType: payload.consultationType,
    date: payload.date,
    time: payload.time,
    durationMinutes: doctor.schedule.appointmentDuration || 30,
    fee: doctor.consultationFee,
    status: payload.status || 'Confirmed',
    bookingSource: payload.bookingSource,
    notes: payload.notes?.trim() || undefined,
    createdAt: now,
    updatedAt: now,
  };

  db.appointments.unshift(appointment);
  const audit = logAudit(
    db,
    actorRole,
    'CREATE_APPOINTMENT',
    'appointment',
    appointment.id,
    `Booked ${patient.fullName} with ${doctor.fullName} on ${appointment.date} at ${appointment.time} (${appointment.bookingSource}).`
  );
  saveDb(db);
  enqueuePgWrite('createAppointment', () => persistAppointmentPg(appointment, audit));
  return { appointment };
}

export function updateAppointment(
  id: string,
  updates: Partial<Pick<Appointment, 'doctorId' | 'consultationType' | 'date' | 'time' | 'status' | 'notes'>>,
  actorRole: UserRole = 'Receptionist'
): { appointment?: Appointment; error?: string } {
  const db = getDb();
  const idx = db.appointments.findIndex((a) => a.id === id);
  if (idx === -1) return { error: 'Appointment not found.' };

  const current = db.appointments[idx];
  const nextDoctorId = updates.doctorId ?? current.doctorId;
  const nextDate = updates.date ?? current.date;
  const nextTime = updates.time ?? current.time;
  const nextStatus = updates.status ?? current.status;

  // Validate slot when changing doctor, date, time, or un-cancelling an appointment
  const slotChanged =
    nextDoctorId !== current.doctorId ||
    nextDate !== current.date ||
    nextTime !== current.time ||
    (current.status === 'Cancelled' && nextStatus !== 'Cancelled');

  if (slotChanged && nextStatus !== 'Cancelled') {
    const validation = validateAppointmentSlot(db, nextDoctorId, nextDate, nextTime, id);
    if (!validation.valid) {
      return { error: validation.reason };
    }
  }

  const doctor = db.doctors.find((d) => d.id === nextDoctorId);
  db.appointments[idx] = {
    ...current,
    doctorId: nextDoctorId,
    consultationType: updates.consultationType ?? current.consultationType,
    date: nextDate,
    time: nextTime,
    status: nextStatus,
    notes: updates.notes !== undefined ? updates.notes : current.notes,
    fee: doctor ? doctor.consultationFee : current.fee,
    durationMinutes: doctor ? doctor.schedule.appointmentDuration : current.durationMinutes,
    updatedAt: new Date().toISOString(),
  };

  const updatedAppointment = db.appointments[idx];
  const audit = logAudit(
    db,
    actorRole,
    'UPDATE_APPOINTMENT',
    'appointment',
    id,
    `Updated appointment ${id}: ${nextStatus} (${nextDate} ${nextTime}).`
  );
  saveDb(db);
  enqueuePgWrite('updateAppointment', () => persistAppointmentPg(updatedAppointment, audit));
  return { appointment: updatedAppointment };
}

export function updateSettings(
  updates: Partial<ClinicSettings>,
  actorRole: UserRole = 'Admin'
): ClinicSettings {
  const db = getDb();
  db.settings = {
    ...db.settings,
    ...updates,
    updatedAt: new Date().toISOString(),
  };
  const settings = db.settings;
  const audit = logAudit(db, actorRole, 'UPDATE_SETTINGS', 'settings', 'CLINIC', 'Updated clinic settings and policies.');
  saveDb(db);
  enqueuePgWrite('updateSettings', () => persistSettingsPg(settings, audit));
  return settings;
}

export function updateConversation(
  id: string,
  updates: Partial<Pick<WhatsAppConversation, 'status' | 'assignedTo' | 'humanTakeover' | 'unreadCount'>>,
  actorRole: UserRole = 'Receptionist'
): WhatsAppConversation | null {
  const db = getDb();
  const conv = db.conversations.find((c) => c.id === id);
  if (!conv) return null;
  Object.assign(conv, updates);
  const audit = logAudit(db, actorRole, 'UPDATE_CONVERSATION', 'conversation', id, `Updated WhatsApp conversation ${id} (${conv.status}).`);
  saveDb(db);
  enqueuePgWrite('updateConversation', () => persistConversationPg(conv, undefined, audit));
  return conv;
}

export function appendConversationMessage(
  id: string,
  sender: 'patient' | 'bot' | 'staff',
  senderName: string,
  text: string,
  actorRole: UserRole = 'Receptionist'
): WhatsAppConversation | null {
  const db = getDb();
  const conv = db.conversations.find((c) => c.id === id);
  if (!conv) return null;
  const now = new Date().toISOString();
  const message = {
    id: `MSG-${crypto.randomBytes(3).toString('hex')}`,
    sender,
    senderName,
    text,
    timestamp: now,
  };
  conv.messages.push(message);
  conv.lastMessageAt = now;
  if (sender === 'staff') {
    conv.unreadCount = 0;
  }
  const audit = logAudit(db, actorRole, 'MESSAGE_SENT', 'conversation', id, `${senderName} replied in ${conv.contactName}'s thread.`);
  saveDb(db);
  enqueuePgWrite('appendConversationMessage', () => persistConversationPg(conv, message, audit));
  return conv;
}

export function createEnquiryConversation(payload: {
  name: string;
  phone: string;
  email?: string;
  message: string;
}): WhatsAppConversation {
  const db = getDb();
  const now = new Date().toISOString();
  const message = {
    id: `MSG-${crypto.randomBytes(3).toString('hex')}`,
    sender: 'patient' as const,
    senderName: payload.name.trim(),
    text: payload.message.trim(),
    timestamp: now,
  };
  const conv: WhatsAppConversation = {
    id: generateNextId('WA', db.conversations, 301),
    contactName: payload.name.trim(),
    phone: payload.phone.trim(),
    email: payload.email?.trim() || undefined,
    status: 'Pending',
    assignedTo: 'Unassigned',
    humanTakeover: false,
    unreadCount: 1,
    lastMessageAt: now,
    tags: ['Website Enquiry'],
    messages: [message],
  };
  db.conversations.unshift(conv);
  const audit = logAudit(db, 'Patient', 'CREATE_ENQUIRY', 'conversation', conv.id, `New contact enquiry from ${conv.contactName}.`);
  saveDb(db);
  enqueuePgWrite('createEnquiryConversation', () => persistConversationPg(conv, message, audit));
  return conv;
}

export function upsertWhatsAppIncomingMessage(payload: {
  phone: string;
  contactName: string;
  text: string;
}): WhatsAppConversation {
  const db = getDb();
  const normalized = payload.phone.replace(/[^\d]/g, '');
  let conv = db.conversations.find((c) => c.phone.replace(/[^\d]/g, '') === normalized);
  const now = new Date().toISOString();

  if (!conv) {
    conv = {
      id: generateNextId('WA', db.conversations, 301),
      contactName: payload.contactName.trim() || payload.phone,
      phone: payload.phone.startsWith('+') ? payload.phone : `+${normalized}`,
      status: 'Open',
      assignedTo: 'Unassigned',
      humanTakeover: false,
      unreadCount: 1,
      lastMessageAt: now,
      tags: ['Live WhatsApp'],
      messages: [],
    };
    db.conversations.unshift(conv);
  } else {
    conv.unreadCount = (conv.unreadCount || 0) + 1;
    conv.lastMessageAt = now;
    if (!conv.tags.includes('Live WhatsApp')) {
      conv.tags.push('Live WhatsApp');
    }
    if (conv.status === 'Resolved') {
      conv.status = 'Open';
    }
  }

  const message = {
    id: `MSG-${crypto.randomBytes(3).toString('hex')}`,
    sender: 'patient' as const,
    senderName: conv.contactName,
    text: payload.text.trim(),
    timestamp: now,
  };
  conv.messages.push(message);

  const audit = logAudit(db, 'Patient', 'WHATSAPP_INBOUND', 'conversation', conv.id, `Incoming WhatsApp message from ${conv.contactName}.`);
  saveDb(db);
  enqueuePgWrite('upsertWhatsAppIncomingMessage', () => persistConversationPg(conv!, message, audit));
  return conv;
}

export function upsertWhatsAppOutboundMessage(payload: {
  phone: string;
  contactName?: string;
  text: string;
  role: UserRole;
  senderName: string;
}): WhatsAppConversation {
  const db = getDb();
  const normalized = payload.phone.replace(/[^\d]/g, '');
  let conv = db.conversations.find((c) => c.phone.replace(/[^\d]/g, '') === normalized);
  const now = new Date().toISOString();

  if (!conv) {
    conv = {
      id: generateNextId('WA', db.conversations, 301),
      contactName: payload.contactName?.trim() || `+${normalized}`,
      phone: `+${normalized}`,
      status: 'Open',
      assignedTo: 'Unassigned',
      humanTakeover: false,
      unreadCount: 0,
      lastMessageAt: now,
      tags: ['Live WhatsApp'],
      messages: [],
    };
    db.conversations.unshift(conv);
  } else {
    conv.lastMessageAt = now;
    if (!conv.tags.includes('Live WhatsApp')) {
      conv.tags.push('Live WhatsApp');
    }
  }

  const message = {
    id: `MSG-${crypto.randomBytes(3).toString('hex')}`,
    sender: 'staff' as const,
    senderName: payload.senderName,
    text: payload.text.trim(),
    timestamp: now,
  };
  conv.messages.push(message);

  const audit = logAudit(db, payload.role, 'WHATSAPP_OUTBOUND', 'conversation', conv.id, `Sent live WhatsApp message to ${conv.phone}.`);
  saveDb(db);
  enqueuePgWrite('upsertWhatsAppOutboundMessage', () => persistConversationPg(conv!, message, audit));
  return conv;
}

export function setConversationPendingDraft(
  id: string,
  draft: BookingDraft | null
): WhatsAppConversation | null {
  const db = getDb();
  const conv = db.conversations.find((c) => c.id === id);
  if (!conv) return null;
  conv.pendingBookingDraft = draft;
  saveDb(db);
  enqueuePgWrite('setConversationPendingDraft', () => persistConversationPg(conv));
  return conv;
}

export function findOrCreateWhatsAppPatient(phone: string, contactName?: string): Patient {
  const db = getDb();
  const normalized = phone.replace(/[^\d]/g, '');
  const existing = db.patients.find((p) => p.phone.replace(/[^\d]/g, '') === normalized);
  if (existing) return existing;

  const displayPhone = phone.startsWith('+') ? phone : `+${normalized}`;
  const cleanName =
    contactName && contactName.trim() && !/^\+?\d+$/.test(contactName.trim())
      ? contactName.trim()
      : `WhatsApp Patient (${displayPhone.slice(-4)})`;

  return createPatient(
    {
      fullName: cleanName,
      phone: displayPhone,
      email: `wa-${normalized}@demo.eyecare.local`,
      dateOfBirth: '1990-01-01',
      notes: 'Auto-created from WhatsApp Cloud API booking confirmation.',
      preferredLanguage: 'en',
    },
    'Patient'
  );
}

export function listStaffUsers(): StaffUser[] {
  const db = getDb();
  if (!Array.isArray(db.staffUsers)) db.staffUsers = [];
  return db.staffUsers;
}

export function findStaffUserById(id: string): StaffUser | undefined {
  return listStaffUsers().find((u) => u.id === id);
}

export function findStaffUserByEmail(email: string): StaffUser | undefined {
  const normalized = email.trim().toLowerCase();
  return listStaffUsers().find((u) => u.email.toLowerCase() === normalized);
}

export function hasAdminStaffUser(): boolean {
  return listStaffUsers().some((u) => u.role === 'Admin' && u.active);
}

export function createStaffUser(
  payload: {
    email: string;
    fullName: string;
    role: Extract<UserRole, 'Admin' | 'Receptionist' | 'Doctor'>;
    passwordHash: string;
    doctorId?: string;
  },
  actorRole: UserRole = 'Admin'
): { user?: StaffUser; error?: string } {
  const db = getDb();
  if (!Array.isArray(db.staffUsers)) db.staffUsers = [];
  const normalizedEmail = payload.email.trim().toLowerCase();
  if (db.staffUsers.some((u) => u.email.toLowerCase() === normalizedEmail)) {
    return { error: 'An account with this email already exists.' };
  }
  const user: StaffUser = {
    id: `USR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    email: normalizedEmail,
    fullName: payload.fullName.trim(),
    role: payload.role,
    passwordHash: payload.passwordHash,
    doctorId: payload.role === 'Doctor' ? payload.doctorId : undefined,
    active: true,
    createdAt: new Date().toISOString(),
  };
  db.staffUsers.push(user);
  const audit = logAudit(
    db,
    actorRole,
    'CREATE_STAFF_USER',
    'system',
    user.id,
    `Created ${user.role} account for ${user.fullName} (${user.email}).`
  );
  saveDb(db);
  enqueuePgWrite('createStaffUser', () => persistStaffUserPg(user, audit));
  return { user };
}

export function deleteStaffUser(id: string, actorRole: UserRole = 'Admin'): boolean {
  const db = getDb();
  if (!Array.isArray(db.staffUsers)) return false;
  const idx = db.staffUsers.findIndex((u) => u.id === id);
  if (idx === -1) return false;
  const [removed] = db.staffUsers.splice(idx, 1);
  const audit = logAudit(
    db,
    actorRole,
    'DELETE_STAFF_USER',
    'system',
    id,
    `Removed ${removed.role} account (${removed.email}).`
  );
  saveDb(db);
  enqueuePgWrite('deleteStaffUser', () => deleteStaffUserPg(id, audit));
  return true;
}

export function updateStaffUserPassword(
  id: string,
  newPasswordHash: string,
  actorRole: UserRole,
  action: 'CHANGE_OWN_PASSWORD' | 'RESET_STAFF_PASSWORD'
): StaffUser | null {
  const db = getDb();
  if (!Array.isArray(db.staffUsers)) return null;
  const user = db.staffUsers.find((u) => u.id === id);
  if (!user) return null;
  user.passwordHash = newPasswordHash;
  const detail =
    action === 'CHANGE_OWN_PASSWORD'
      ? `Updated own password for ${user.role} account (${user.email}).`
      : `Reset password for ${user.role} account (${user.email}).`;
  const audit = logAudit(db, actorRole, action, 'system', user.id, detail);
  saveDb(db);
  enqueuePgWrite(action, () => persistStaffUserPg(user, audit));
  return user;
}
