import fs from 'fs';
import path from 'path';
import { Pool } from 'pg';
import type { PoolClient, PoolConfig } from 'pg';
import type {
  AppDatabase,
  Appointment,
  AuditLogEntry,
  ClinicSettings,
  ConversationMessage,
  Doctor,
  Patient,
  StaffUser,
  WhatsAppConversation,
} from './types.ts';

let pool: Pool | null = null;

export function isPostgresConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

function buildPoolConfig(): PoolConfig {
  const connectionString = process.env.DATABASE_URL!.trim();
  const sslEnv = process.env.PGSSL?.trim().toLowerCase();

  let useSsl = false;
  if (sslEnv === 'true' || sslEnv === '1' || sslEnv === 'require') {
    useSsl = true;
  } else if (sslEnv === 'false' || sslEnv === '0' || sslEnv === 'disable') {
    useSsl = false;
  } else {
    try {
      const parsed = new URL(connectionString);
      const host = parsed.hostname.toLowerCase();
      const sslMode = parsed.searchParams.get('sslmode')?.toLowerCase();
      const isLocal =
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '::1' ||
        host.startsWith('/');
      useSsl = sslMode === 'disable' ? false : !isLocal;
    } catch {
      useSsl = true;
    }
  }

  return {
    connectionString,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
    max: Number(process.env.PG_POOL_MAX || 10),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  };
}

export function getPool(): Pool {
  if (!isPostgresConfigured()) {
    throw new Error('DATABASE_URL is not configured.');
  }
  if (!pool) {
    pool = new Pool(buildPoolConfig());
    pool.on('error', (err) => {
      console.error('[PostgreSQL] Unexpected idle client error:', err.message);
    });
  }
  return pool;
}

function getSchemaSql(): string {
  const baseDir =
    typeof import.meta.dirname === 'string'
      ? import.meta.dirname
      : path.resolve(process.cwd(), 'server');
  const schemaPath = path.resolve(baseDir, 'schema.sql');
  if (fs.existsSync(schemaPath)) {
    return fs.readFileSync(schemaPath, 'utf-8');
  }
  return fs.readFileSync(path.resolve(process.cwd(), 'server', 'schema.sql'), 'utf-8');
}

export async function initPostgresSchema(): Promise<void> {
  const db = getPool();
  const sql = getSchemaSql();
  await db.query(sql);
}

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string' && value.trim()) return value;
  return new Date().toISOString();
}

export async function loadAppDatabaseFromPostgres(): Promise<AppDatabase | null> {
  const db = getPool();
  const settingsRes = await db.query('SELECT * FROM clinic_settings WHERE id = 1');
  if (settingsRes.rows.length === 0) {
    return null;
  }

  const [metaRes, doctorsRes, patientsRes, appointmentsRes, convsRes, msgsRes, auditRes, staffRes] =
    await Promise.all([
      db.query('SELECT * FROM app_meta WHERE id = 1'),
      db.query('SELECT * FROM doctors ORDER BY id ASC'),
      db.query('SELECT * FROM patients ORDER BY registration_date DESC, id DESC'),
      db.query('SELECT * FROM appointments ORDER BY created_at DESC, id DESC'),
      db.query('SELECT * FROM whatsapp_conversations ORDER BY last_message_at DESC, id DESC'),
      db.query('SELECT * FROM whatsapp_messages ORDER BY timestamp ASC, id ASC'),
      db.query('SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT 200'),
      db.query('SELECT * FROM staff_users ORDER BY created_at ASC'),
    ]);

  const s = settingsRes.rows[0];
  const meta = metaRes.rows[0];

  const settings: ClinicSettings = {
    clinicName: s.clinic_name,
    logoText: s.logo_text,
    tagline: s.tagline,
    address: s.address,
    city: s.city,
    phone: s.phone,
    email: s.email,
    emergencyContact: s.emergency_contact,
    openingHours: s.opening_hours,
    appointmentPolicies: Array.isArray(s.appointment_policies) ? s.appointment_policies : [],
    services: Array.isArray(s.services) ? s.services : [],
    holidays: Array.isArray(s.holidays) ? s.holidays : [],
    updatedAt: toIso(s.updated_at),
  };

  const doctors: Doctor[] = doctorsRes.rows.map((r) => ({
    id: r.id,
    fullName: r.full_name,
    specialization: r.specialization,
    secondarySpecializations: Array.isArray(r.secondary_specializations)
      ? r.secondary_specializations
      : [],
    qualification: r.qualification,
    experienceYears: Number(r.experience_years || 0),
    consultationFee: Number(r.consultation_fee || 0),
    bio: r.bio || '',
    avatarUrl: r.avatar_url || '',
    availabilityStatus: r.availability_status,
    active: Boolean(r.active),
    languages: Array.isArray(r.languages) ? r.languages : ['English'],
    schedule: r.schedule,
  }));

  const patients: Patient[] = patientsRes.rows.map((r) => ({
    id: r.id,
    fullName: r.full_name,
    phone: r.phone,
    email: r.email,
    dateOfBirth: r.date_of_birth,
    registrationDate: r.registration_date,
    notes: r.notes || undefined,
    preferredLanguage: r.preferred_language || 'en',
  }));

  const appointments: Appointment[] = appointmentsRes.rows.map((r) => ({
    id: r.id,
    patientId: r.patient_id,
    doctorId: r.doctor_id,
    consultationType: r.consultation_type,
    date: r.date,
    time: r.time,
    durationMinutes: Number(r.duration_minutes || 30),
    fee: Number(r.fee || 0),
    status: r.status,
    bookingSource: r.booking_source,
    notes: r.notes || undefined,
    createdAt: toIso(r.created_at),
    updatedAt: toIso(r.updated_at),
  }));

  const msgsByConv = new Map<string, ConversationMessage[]>();
  for (const m of msgsRes.rows) {
    const list = msgsByConv.get(m.conversation_id) || [];
    list.push({
      id: m.id,
      sender: m.sender,
      senderName: m.sender_name,
      text: m.text,
      timestamp: toIso(m.timestamp),
    });
    msgsByConv.set(m.conversation_id, list);
  }

  const conversations: WhatsAppConversation[] = convsRes.rows.map((r) => ({
    id: r.id,
    patientId: r.patient_id || undefined,
    contactName: r.contact_name,
    phone: r.phone,
    email: r.email || undefined,
    status: r.status,
    assignedTo: r.assigned_to,
    humanTakeover: Boolean(r.human_takeover),
    unreadCount: Number(r.unread_count || 0),
    lastMessageAt: toIso(r.last_message_at),
    tags: Array.isArray(r.tags) ? r.tags : [],
    messages: msgsByConv.get(r.id) || [],
    pendingBookingDraft: r.pending_booking_draft || null,
  }));

  const auditLogs: AuditLogEntry[] = auditRes.rows.map((r) => ({
    id: r.id,
    timestamp: toIso(r.timestamp),
    actorRole: r.actor_role,
    action: r.action,
    entityType: r.entity_type,
    entityId: r.entity_id,
    summary: r.summary,
  }));

  const staffUsers: StaffUser[] = staffRes.rows.map((r) => ({
    id: r.id,
    email: r.email,
    fullName: r.full_name,
    role: r.role,
    passwordHash: r.password_hash,
    doctorId: r.doctor_id || undefined,
    active: Boolean(r.active),
    createdAt: toIso(r.created_at),
  }));

  return {
    isDemoData: true,
    version: meta ? Number(meta.version || 1) : 1,
    lastResetAt: meta ? toIso(meta.last_reset_at) : new Date().toISOString(),
    settings,
    doctors,
    patients,
    appointments,
    conversations,
    auditLogs,
    staffUsers,
  };
}

async function execUpsertMeta(client: PoolClient | Pool, db: AppDatabase): Promise<void> {
  await client.query(
    `INSERT INTO app_meta (id, version, is_demo_data, last_reset_at, updated_at)
     VALUES (1, $1, $2, $3, NOW())
     ON CONFLICT (id) DO UPDATE SET
       version = EXCLUDED.version,
       is_demo_data = EXCLUDED.is_demo_data,
       last_reset_at = EXCLUDED.last_reset_at,
       updated_at = NOW()`,
    [db.version || 1, true, db.lastResetAt]
  );
}

async function execUpsertSettings(client: PoolClient | Pool, s: ClinicSettings): Promise<void> {
  await client.query(
    `INSERT INTO clinic_settings (
       id, clinic_name, logo_text, tagline, address, city, phone, email,
       emergency_contact, opening_hours, appointment_policies, services, holidays, updated_at
     ) VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11::jsonb, $12::jsonb, $13)
     ON CONFLICT (id) DO UPDATE SET
       clinic_name = EXCLUDED.clinic_name,
       logo_text = EXCLUDED.logo_text,
       tagline = EXCLUDED.tagline,
       address = EXCLUDED.address,
       city = EXCLUDED.city,
       phone = EXCLUDED.phone,
       email = EXCLUDED.email,
       emergency_contact = EXCLUDED.emergency_contact,
       opening_hours = EXCLUDED.opening_hours,
       appointment_policies = EXCLUDED.appointment_policies,
       services = EXCLUDED.services,
       holidays = EXCLUDED.holidays,
       updated_at = EXCLUDED.updated_at`,
    [
      s.clinicName,
      s.logoText,
      s.tagline,
      s.address,
      s.city,
      s.phone,
      s.email,
      s.emergencyContact,
      JSON.stringify(s.openingHours),
      JSON.stringify(s.appointmentPolicies),
      JSON.stringify(s.services),
      JSON.stringify(s.holidays),
      s.updatedAt || new Date().toISOString(),
    ]
  );
}

async function execUpsertDoctor(client: PoolClient | Pool, d: Doctor): Promise<void> {
  await client.query(
    `INSERT INTO doctors (
       id, full_name, specialization, secondary_specializations, qualification,
       experience_years, consultation_fee, bio, avatar_url, availability_status,
       active, languages, schedule, updated_at
     ) VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13::jsonb, NOW())
     ON CONFLICT (id) DO UPDATE SET
       full_name = EXCLUDED.full_name,
       specialization = EXCLUDED.specialization,
       secondary_specializations = EXCLUDED.secondary_specializations,
       qualification = EXCLUDED.qualification,
       experience_years = EXCLUDED.experience_years,
       consultation_fee = EXCLUDED.consultation_fee,
       bio = EXCLUDED.bio,
       avatar_url = EXCLUDED.avatar_url,
       availability_status = EXCLUDED.availability_status,
       active = EXCLUDED.active,
       languages = EXCLUDED.languages,
       schedule = EXCLUDED.schedule,
       updated_at = NOW()`,
    [
      d.id,
      d.fullName,
      d.specialization,
      JSON.stringify(d.secondarySpecializations || []),
      d.qualification,
      d.experienceYears,
      d.consultationFee,
      d.bio,
      d.avatarUrl,
      d.availabilityStatus,
      d.active,
      JSON.stringify(d.languages || ['English']),
      JSON.stringify(d.schedule),
    ]
  );
}

async function execUpsertPatient(client: PoolClient | Pool, p: Patient): Promise<void> {
  await client.query(
    `INSERT INTO patients (
       id, full_name, phone, email, date_of_birth, registration_date,
       notes, preferred_language, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
     ON CONFLICT (id) DO UPDATE SET
       full_name = EXCLUDED.full_name,
       phone = EXCLUDED.phone,
       email = EXCLUDED.email,
       date_of_birth = EXCLUDED.date_of_birth,
       registration_date = EXCLUDED.registration_date,
       notes = EXCLUDED.notes,
       preferred_language = EXCLUDED.preferred_language,
       updated_at = NOW()`,
    [
      p.id,
      p.fullName,
      p.phone,
      p.email,
      p.dateOfBirth,
      p.registrationDate,
      p.notes ?? null,
      p.preferredLanguage || 'en',
    ]
  );
}

async function execUpsertAppointment(client: PoolClient | Pool, a: Appointment): Promise<void> {
  await client.query(
    `INSERT INTO appointments (
       id, patient_id, doctor_id, consultation_type, date, time,
       duration_minutes, fee, status, booking_source, notes, created_at, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     ON CONFLICT (id) DO UPDATE SET
       patient_id = EXCLUDED.patient_id,
       doctor_id = EXCLUDED.doctor_id,
       consultation_type = EXCLUDED.consultation_type,
       date = EXCLUDED.date,
       time = EXCLUDED.time,
       duration_minutes = EXCLUDED.duration_minutes,
       fee = EXCLUDED.fee,
       status = EXCLUDED.status,
       booking_source = EXCLUDED.booking_source,
       notes = EXCLUDED.notes,
       updated_at = EXCLUDED.updated_at`,
    [
      a.id,
      a.patientId,
      a.doctorId,
      a.consultationType,
      a.date,
      a.time,
      a.durationMinutes,
      a.fee,
      a.status,
      a.bookingSource,
      a.notes ?? null,
      a.createdAt,
      a.updatedAt,
    ]
  );
}

async function execUpsertConversation(
  client: PoolClient | Pool,
  c: WhatsAppConversation
): Promise<void> {
  await client.query(
    `INSERT INTO whatsapp_conversations (
       id, patient_id, contact_name, phone, email, status, assigned_to,
       human_takeover, unread_count, last_message_at, tags, pending_booking_draft
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12::jsonb)
     ON CONFLICT (id) DO UPDATE SET
       patient_id = EXCLUDED.patient_id,
       contact_name = EXCLUDED.contact_name,
       phone = EXCLUDED.phone,
       email = EXCLUDED.email,
       status = EXCLUDED.status,
       assigned_to = EXCLUDED.assigned_to,
       human_takeover = EXCLUDED.human_takeover,
       unread_count = EXCLUDED.unread_count,
       last_message_at = EXCLUDED.last_message_at,
       tags = EXCLUDED.tags,
       pending_booking_draft = EXCLUDED.pending_booking_draft`,
    [
      c.id,
      c.patientId ?? null,
      c.contactName,
      c.phone,
      c.email ?? null,
      c.status,
      c.assignedTo,
      c.humanTakeover,
      c.unreadCount,
      c.lastMessageAt,
      JSON.stringify(c.tags || []),
      c.pendingBookingDraft ? JSON.stringify(c.pendingBookingDraft) : null,
    ]
  );
}

async function execInsertMessage(
  client: PoolClient | Pool,
  conversationId: string,
  m: ConversationMessage
): Promise<void> {
  await client.query(
    `INSERT INTO whatsapp_messages (id, conversation_id, sender, sender_name, text, timestamp)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (id) DO NOTHING`,
    [m.id, conversationId, m.sender, m.senderName, m.text, m.timestamp]
  );
}

async function execInsertAudit(client: PoolClient | Pool, entry: AuditLogEntry): Promise<void> {
  await client.query(
    `INSERT INTO audit_logs (id, timestamp, actor_role, action, entity_type, entity_id, summary)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (id) DO NOTHING`,
    [
      entry.id,
      entry.timestamp,
      entry.actorRole,
      entry.action,
      entry.entityType,
      entry.entityId,
      entry.summary,
    ]
  );
}

export async function replaceAllDataInPostgres(db: AppDatabase): Promise<void> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await client.query(
      'TRUNCATE TABLE whatsapp_messages, whatsapp_conversations, appointments, patients, doctors, clinic_settings, audit_logs, app_meta'
    );
    await execUpsertMeta(client, db);
    await execUpsertSettings(client, db.settings);
    for (const d of db.doctors) await execUpsertDoctor(client, d);
    for (const p of db.patients) await execUpsertPatient(client, p);
    for (const a of db.appointments) await execUpsertAppointment(client, a);
    for (const c of db.conversations) {
      await execUpsertConversation(client, c);
      for (const m of c.messages) {
        await execInsertMessage(client, c.id, m);
      }
    }
    for (const entry of db.auditLogs) {
      await execInsertAudit(client, entry);
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function persistSettingsPg(
  settings: ClinicSettings,
  audit?: AuditLogEntry
): Promise<void> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await execUpsertSettings(client, settings);
    if (audit) await execInsertAudit(client, audit);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function persistDoctorPg(doctor: Doctor, audit?: AuditLogEntry): Promise<void> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await execUpsertDoctor(client, doctor);
    if (audit) await execInsertAudit(client, audit);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function persistPatientPg(patient: Patient, audit?: AuditLogEntry): Promise<void> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await execUpsertPatient(client, patient);
    if (audit) await execInsertAudit(client, audit);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function persistAppointmentPg(
  appointment: Appointment,
  audit?: AuditLogEntry
): Promise<void> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await execUpsertAppointment(client, appointment);
    if (audit) await execInsertAudit(client, audit);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function persistConversationPg(
  conversation: WhatsAppConversation,
  newMessage?: ConversationMessage,
  audit?: AuditLogEntry
): Promise<void> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await execUpsertConversation(client, conversation);
    if (newMessage) await execInsertMessage(client, conversation.id, newMessage);
    if (audit) await execInsertAudit(client, audit);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function persistStaffUserPg(
  user: StaffUser,
  audit?: AuditLogEntry
): Promise<void> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO staff_users (id, email, full_name, role, password_hash, doctor_id, active, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO UPDATE SET
         email = EXCLUDED.email,
         full_name = EXCLUDED.full_name,
         role = EXCLUDED.role,
         password_hash = EXCLUDED.password_hash,
         doctor_id = EXCLUDED.doctor_id,
         active = EXCLUDED.active`,
      [
        user.id,
        user.email.toLowerCase(),
        user.fullName,
        user.role,
        user.passwordHash,
        user.doctorId ?? null,
        user.active,
        user.createdAt,
      ]
    );
    if (audit) await execInsertAudit(client, audit);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function deleteStaffUserPg(id: string, audit?: AuditLogEntry): Promise<void> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM staff_users WHERE id = $1', [id]);
    if (audit) await execInsertAudit(client, audit);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function closePostgresPool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
