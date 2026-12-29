import { Router } from 'express';
import { z } from 'zod';
import {
  appendConversationMessage,
  calculateDoctorSlots,
  createAppointment,
  createDoctor,
  createEnquiryConversation,
  createPatient,
  findOrCreateWhatsAppPatient,
  flushDb,
  getDb,
  getPersistenceLabel,
  resetDemoData,
  setConversationPendingDraft,
  updateAppointment,
  updateConversation,
  updateDoctor,
  updateDoctorSchedule,
  updatePatient,
  updateSettings,
  upsertWhatsAppIncomingMessage,
  upsertWhatsAppOutboundMessage,
} from '../db.ts';
import { runClinicChat } from '../services/geminiService.ts';
import {
  checkWhatsAppLiveConnection,
  getWhatsAppStatus,
  sendWhatsAppInteractiveButtons,
  sendWhatsAppTemplateMessage,
  sendWhatsAppTextMessage,
  verifyMetaPayloadSignature,
  verifyWebhookSignature,
} from '../services/whatsappService.ts';
import type { UserRole } from '../types.ts';

const router = Router();

const ROLE_VALUES: readonly UserRole[] = ['Admin', 'Receptionist', 'Doctor', 'Patient'];

function parseRole(headerValue: unknown): UserRole {
  const val = typeof headerValue === 'string' ? headerValue : '';
  return (ROLE_VALUES as readonly string[]).includes(val) ? (val as UserRole) : 'Admin';
}

async function commitDb(res: import('express').Response): Promise<boolean> {
  try {
    await flushDb();
    return true;
  } catch (err) {
    console.error('[DB] Commit failed:', err instanceof Error ? err.message : err);
    res.status(500).json({ error: 'Database write failed. Please check the PostgreSQL connection and try again.' });
    return false;
  }
}

const patientSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(120),
  phone: z.string().trim().min(7, 'Valid phone number is required').max(30),
  email: z.string().trim().email('Valid email address is required').max(160),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
  notes: z.string().max(500).optional(),
  preferredLanguage: z.enum(['en', 'hi', 'mr']).optional(),
});

const scheduleSchema = z.object({
  workingDays: z.array(z.number().int().min(0).max(6)).min(1, 'Select at least one working day'),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  lunchBreakStart: z.string().regex(/^\d{2}:\d{2}$/),
  lunchBreakEnd: z.string().regex(/^\d{2}:\d{2}$/),
  appointmentDuration: z.number().int().min(15).max(90),
  blockedSlots: z.array(
    z.object({
      id: z.string(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      time: z.string().regex(/^\d{2}:\d{2}$/),
      reason: z.string().max(120),
    })
  ),
  leaveDates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
});

const specializationEnum = z.enum([
  'General Ophthalmology',
  'Cataract',
  'Retina',
  'Glaucoma',
  'Cornea',
  'Pediatric Ophthalmology',
  'Refractive Surgery',
]);

const doctorSchema = z.object({
  fullName: z.string().trim().min(3).max(120),
  specialization: specializationEnum,
  secondarySpecializations: z.array(specializationEnum).default([]),
  qualification: z.string().trim().min(2).max(180),
  experienceYears: z.number().int().min(0).max(70).default(5),
  consultationFee: z.number().min(0).max(50000),
  bio: z.string().trim().max(600).default('Ophthalmology specialist.'),
  avatarUrl: z.string().max(400).default(''),
  availabilityStatus: z.enum(['Available', 'On Leave', 'In Surgery', 'Inactive']).default('Available'),
  active: z.boolean().default(true),
  languages: z.array(z.string()).default(['English']),
  schedule: scheduleSchema,
});

const appointmentCreateSchema = z.object({
  patientId: z.string().min(1),
  doctorId: z.string().min(1),
  consultationType: z.string().trim().min(2).max(120),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  bookingSource: z.enum(['Website', 'WhatsApp', 'Receptionist']).default('Receptionist'),
  status: z.enum(['Pending', 'Confirmed', 'Completed', 'Cancelled', 'No Show']).optional(),
  notes: z.string().max(500).optional(),
});

const publicBookingSchema = z.object({
  doctorId: z.string().min(1),
  consultationType: z.string().trim().min(2).max(120),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(7).max(30),
  email: z.string().trim().email().max(160),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().max(500).optional(),
  bookingSource: z.enum(['Website', 'WhatsApp', 'Receptionist']).optional(),
});

// Bootstrap entire demo state for fast synchronized UI
router.get('/bootstrap', (_req, res) => {
  const db = getDb();
  res.json({
    isDemoData: true,
    persistenceLabel: getPersistenceLabel(),
    lastResetAt: db.lastResetAt,
    settings: db.settings,
    doctors: db.doctors,
    patients: db.patients,
    appointments: db.appointments,
    conversations: db.conversations,
    auditLogs: db.auditLogs.slice(0, 40),
    whatsappStatus: getWhatsAppStatus(),
  });
});

// Reset demo data
router.post('/demo/reset', async (req, res) => {
  const role = parseRole(req.header('x-demo-role'));
  const db = resetDemoData(role);
  if (!(await commitDb(res))) return;
  res.json({
    ok: true,
    message: 'Demo dataset reset to initial fictional records.',
    data: {
      isDemoData: true,
      lastResetAt: db.lastResetAt,
      settings: db.settings,
      doctors: db.doctors,
      patients: db.patients,
      appointments: db.appointments,
      conversations: db.conversations,
      auditLogs: db.auditLogs.slice(0, 40),
      whatsappStatus: getWhatsAppStatus(),
    },
  });
});

// Patients CRUD
router.get('/patients', (req, res) => {
  const db = getDb();
  const q = String(req.query.q || '').trim().toLowerCase();
  const items = q
    ? db.patients.filter(
        (p) =>
          p.fullName.toLowerCase().includes(q) ||
          p.id.toLowerCase().includes(q) ||
          p.phone.toLowerCase().includes(q) ||
          p.email.toLowerCase().includes(q)
      )
    : db.patients;
  res.json({ patients: items });
});

router.post('/patients', async (req, res) => {
  const parsed = patientSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid patient details.' });
    return;
  }
  const role = parseRole(req.header('x-demo-role'));
  const patient = createPatient(parsed.data, role);
  if (!(await commitDb(res))) return;
  res.status(201).json({ patient });
});

router.put('/patients/:id', async (req, res) => {
  const parsed = patientSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update payload.' });
    return;
  }
  const role = parseRole(req.header('x-demo-role'));
  const patient = updatePatient(req.params.id, parsed.data, role);
  if (!patient) {
    res.status(404).json({ error: 'Patient not found.' });
    return;
  }
  if (!(await commitDb(res))) return;
  res.json({ patient });
});

// Doctors CRUD
router.get('/doctors', (_req, res) => {
  res.json({ doctors: getDb().doctors });
});

router.post('/doctors', async (req, res) => {
  const parsed = doctorSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid doctor details.' });
    return;
  }
  const role = parseRole(req.header('x-demo-role'));
  const doctor = createDoctor(parsed.data, role);
  if (!(await commitDb(res))) return;
  res.status(201).json({ doctor });
});

router.put('/doctors/:id', async (req, res) => {
  const parsed = doctorSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid doctor update.' });
    return;
  }
  const role = parseRole(req.header('x-demo-role'));
  const doctor = updateDoctor(req.params.id, parsed.data, role);
  if (!doctor) {
    res.status(404).json({ error: 'Doctor not found.' });
    return;
  }
  if (!(await commitDb(res))) return;
  res.json({ doctor });
});

router.put('/doctors/:id/schedule', async (req, res) => {
  const parsed = scheduleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid schedule configuration.' });
    return;
  }
  const role = parseRole(req.header('x-demo-role'));
  const doctor = updateDoctorSchedule(req.params.id, parsed.data, role);
  if (!doctor) {
    res.status(404).json({ error: 'Doctor not found.' });
    return;
  }
  if (!(await commitDb(res))) return;
  res.json({ doctor });
});

// Live available slots endpoint
router.get('/slots', (req, res) => {
  const doctorId = String(req.query.doctorId || '');
  const date = String(req.query.date || '');
  const excludeAppointmentId = typeof req.query.excludeId === 'string' ? req.query.excludeId : undefined;
  if (!doctorId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: 'doctorId and date (YYYY-MM-DD) are required.' });
    return;
  }
  const result = calculateDoctorSlots(getDb(), doctorId, date, excludeAppointmentId);
  res.json(result);
});

// Appointments CRUD
router.get('/appointments', (_req, res) => {
  res.json({ appointments: getDb().appointments });
});

router.post('/appointments', async (req, res) => {
  const parsed = appointmentCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid appointment fields.' });
    return;
  }
  const role = parseRole(req.header('x-demo-role'));
  const result = createAppointment(parsed.data, role);
  if (result.error || !result.appointment) {
    res.status(409).json({ error: result.error || 'Could not create appointment.' });
    return;
  }
  if (!(await commitDb(res))) return;
  res.status(201).json({ appointment: result.appointment });
});

// Public / Portal booking endpoint (reuses or registers patient atomically + prevents double booking)
router.post('/portal/book', async (req, res) => {
  const parsed = publicBookingSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid booking details.' });
    return;
  }
  const db = getDb();
  const data = parsed.data;
  const normalizedEmail = data.email.toLowerCase();
  const normalizedPhone = data.phone.replace(/\s+/g, '');

  let patient = db.patients.find(
    (p) =>
      p.email.toLowerCase() === normalizedEmail ||
      p.phone.replace(/\s+/g, '') === normalizedPhone
  );

  if (!patient) {
    patient = createPatient(
      {
        fullName: data.fullName,
        phone: data.phone,
        email: data.email,
        dateOfBirth: data.dateOfBirth,
        notes: data.notes,
      },
      'Patient'
    );
  }

  const result = createAppointment(
    {
      patientId: patient.id,
      doctorId: data.doctorId,
      consultationType: data.consultationType,
      date: data.date,
      time: data.time,
      bookingSource: data.bookingSource || 'Website',
      status: 'Confirmed',
      notes: data.notes,
    },
    'Patient'
  );

  if (result.error || !result.appointment) {
    res.status(409).json({ error: result.error || 'Selected time slot is no longer available.' });
    return;
  }

  if (!(await commitDb(res))) return;
  res.status(201).json({
    appointment: result.appointment,
    patient,
  });
});

router.patch('/appointments/:id', async (req, res) => {
  const updateSchema = z.object({
    doctorId: z.string().min(1).optional(),
    consultationType: z.string().trim().min(2).max(120).optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    status: z.enum(['Pending', 'Confirmed', 'Completed', 'Cancelled', 'No Show']).optional(),
    notes: z.string().max(500).optional(),
  });
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid appointment update.' });
    return;
  }

  const dbBefore = getDb();
  const previous = dbBefore.appointments.find((a) => a.id === req.params.id);
  const role = parseRole(req.header('x-demo-role'));
  const result = updateAppointment(req.params.id, parsed.data, role);
  if (result.error || !result.appointment) {
    res.status(result.error === 'Appointment not found.' ? 404 : 409).json({
      error: result.error || 'Failed to update appointment.',
    });
    return;
  }

  const updated = result.appointment;
  const rescheduled = Boolean(
    previous &&
      (previous.date !== updated.date ||
        previous.time !== updated.time ||
        previous.doctorId !== updated.doctorId)
  );
  const cancelled = Boolean(
    previous && previous.status !== 'Cancelled' && updated.status === 'Cancelled'
  );

  let whatsappNotification: { attempted: boolean; delivered: boolean; note: string } | undefined;

  if (rescheduled || cancelled) {
    const db = getDb();
    const patient = db.patients.find((p) => p.id === updated.patientId);
    const doctor = db.doctors.find((d) => d.id === updated.doctorId);
    const settings = db.settings;

    if (patient && patient.phone) {
      const doctorName = doctor?.fullName || 'our doctor';
      const message = rescheduled
        ? `Hello ${patient.fullName}, your appointment at ${settings.clinicName} has been rescheduled.\n\n- ID: ${updated.id}\n- Doctor: ${doctorName}\n- Service: ${updated.consultationType}\n- New Date: ${updated.date}\n- New Time: ${updated.time}\n- Clinic: ${settings.address}, ${settings.city}\n\nPlease reply or call ${settings.phone} if you need to adjust this time.`
        : `Hello ${patient.fullName}, your appointment (${updated.id}) with ${doctorName} on ${updated.date} at ${updated.time} has been cancelled.\n\nIf you would like to rebook, simply reply here or call ${settings.phone}.`;

      const waStatus = getWhatsAppStatus();
      if (waStatus.mode === 'LIVE') {
        try {
          const dispatch = await sendWhatsAppTextMessage(patient.phone, message);
          upsertWhatsAppOutboundMessage({
            phone: patient.phone,
            contactName: patient.fullName,
            text: message,
            role,
            senderName: 'EyeCare AI (Notification)',
          });
          whatsappNotification = {
            attempted: true,
            delivered: dispatch.delivered,
            note: 'Patient notified on WhatsApp.',
          };
          console.log(
            `[WhatsApp notify] ${rescheduled ? 'Reschedule' : 'Cancel'} alert sent for ${updated.id} to ${patient.phone}`
          );
        } catch (notifyErr) {
          const errMsg = notifyErr instanceof Error ? notifyErr.message : 'WhatsApp delivery failed.';
          console.error('[WhatsApp notify] Failed:', errMsg);
          whatsappNotification = {
            attempted: true,
            delivered: false,
            note: 'Updated, but WhatsApp alert could not be delivered (patient may be outside the 24h chat window or not a verified test recipient).',
          };
        }
      } else {
        upsertWhatsAppOutboundMessage({
          phone: patient.phone,
          contactName: patient.fullName,
          text: `[DEMO Notification] ${message}`,
          role,
          senderName: 'EyeCare AI (DEMO)',
        });
        whatsappNotification = {
          attempted: false,
          delivered: false,
          note: 'Notification logged in DEMO WhatsApp Inbox.',
        };
      }
    }
  }

  if (!(await commitDb(res))) return;
  res.json({ appointment: updated, whatsappNotification });
});

// Settings
router.put('/settings', async (req, res) => {
  const settingsSchema = z.object({
    clinicName: z.string().trim().min(2).max(120).optional(),
    logoText: z.string().trim().min(2).max(40).optional(),
    tagline: z.string().trim().max(180).optional(),
    address: z.string().trim().max(260).optional(),
    city: z.string().trim().max(120).optional(),
    phone: z.string().trim().max(40).optional(),
    email: z.string().trim().email().max(160).optional(),
    emergencyContact: z.string().trim().max(120).optional(),
    openingHours: z
      .object({
        weekdays: z.string().max(80),
        saturday: z.string().max(80),
        sunday: z.string().max(80),
      })
      .optional(),
    appointmentPolicies: z.array(z.string().max(300)).optional(),
    services: z
      .array(
        z.object({
          id: z.string(),
          name: z.string().min(2).max(120),
          durationMinutes: z.number().int().min(10).max(120),
          baseFee: z.number().min(0).max(50000),
          description: z.string().max(300),
          category: specializationEnum,
        })
      )
      .optional(),
    holidays: z
      .array(
        z.object({
          id: z.string(),
          date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          name: z.string().min(2).max(100),
        })
      )
      .optional(),
  });
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid clinic settings.' });
    return;
  }
  const role = parseRole(req.header('x-demo-role'));
  const settings = updateSettings(parsed.data, role);
  if (!(await commitDb(res))) return;
  res.json({ settings });
});

// Public contact enquiry -> creates a DEMO conversation in WhatsApp / Enquiries Inbox
router.post('/enquiries', async (req, res) => {
  const enquirySchema = z.object({
    name: z.string().trim().min(2).max(120),
    phone: z.string().trim().min(7).max(30),
    email: z.string().trim().email().max(160).optional().or(z.literal('')),
    message: z.string().trim().min(5).max(800),
  });
  const parsed = enquirySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please complete all required enquiry fields.' });
    return;
  }
  const conversation = createEnquiryConversation(parsed.data);
  if (!(await commitDb(res))) return;
  res.status(201).json({ conversation });
});

// WhatsApp Inbox (DEMO) & Meta Cloud API readiness
router.get('/whatsapp/status', (_req, res) => {
  res.json(getWhatsAppStatus());
});

router.get('/whatsapp/verify-live', async (_req, res) => {
  try {
    const result = await checkWhatsAppLiveConnection();
    res.status(result.connected ? 200 : 400).json(result);
  } catch (err) {
    res.status(502).json({
      connected: false,
      error: err instanceof Error ? err.message : 'Unable to reach Meta Graph API.',
    });
  }
});

router.post('/whatsapp/send-test', async (req, res) => {
  const schema = z.object({
    phone: z
      .string()
      .trim()
      .min(8, 'Enter phone number with country code (e.g. 9198XXXXXXXX).')
      .max(24),
    contactName: z.string().trim().max(80).optional(),
    mode: z.enum(['template', 'text']).default('template'),
    text: z.string().trim().max(1000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid test message request.' });
    return;
  }

  const digits = parsed.data.phone.replace(/[^\d]/g, '');
  if (digits.length < 8 || digits.length > 15) {
    res.status(400).json({ error: 'Phone number must include country code (8–15 digits, e.g. 9198XXXXXXXX).' });
    return;
  }

  if (parsed.data.mode === 'text' && !parsed.data.text) {
    res.status(400).json({ error: 'Enter a message to send.' });
    return;
  }

  try {
    const dispatch =
      parsed.data.mode === 'template'
        ? await sendWhatsAppTemplateMessage(digits, 'hello_world', 'en_US')
        : await sendWhatsAppTextMessage(digits, parsed.data.text!);

    const role = parseRole(req.header('x-demo-role'));
    const recordedText =
      parsed.data.mode === 'template'
        ? '[Template: hello_world] Welcome and congratulations! This message demonstrates your ability to send a WhatsApp message notification from the Cloud API.'
        : parsed.data.text!;

    const conversation = upsertWhatsAppOutboundMessage({
      phone: digits,
      contactName: parsed.data.contactName,
      text: recordedText,
      role,
      senderName: 'EyeCare AI (Cloud API)',
    });
    await flushDb();

    res.json({
      ok: true,
      mode: dispatch.mode,
      delivered: dispatch.delivered,
      providerMessageId: dispatch.providerMessageId,
      note: dispatch.note,
      conversation,
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to send test WhatsApp message.',
    });
  }
});

router.get('/whatsapp/webhook', (req, res) => {
  const mode = typeof req.query['hub.mode'] === 'string' ? req.query['hub.mode'] : undefined;
  const token = typeof req.query['hub.verify_token'] === 'string' ? req.query['hub.verify_token'] : undefined;
  const challenge = typeof req.query['hub.challenge'] === 'string' ? req.query['hub.challenge'] : undefined;
  const result = verifyWebhookSignature(mode, token, challenge);
  if (result) {
    console.log('[WhatsApp webhook] Verification succeeded.');
    res.status(200).send(result);
    return;
  }
  console.warn('[WhatsApp webhook] Verification failed (token mismatch or WHATSAPP_VERIFY_TOKEN unset).');
  res.status(403).json({ error: 'Webhook verification failed or WHATSAPP_VERIFY_TOKEN is not configured.' });
});

router.post('/whatsapp/webhook', async (req, res) => {
  const rawBody = (req as typeof req & { rawBody?: Buffer }).rawBody;
  const sigHeader = req.header('x-hub-signature-256');
  if (!verifyMetaPayloadSignature(rawBody, sigHeader)) {
    console.warn('[WhatsApp webhook] Invalid X-Hub-Signature-256 header.');
    res.status(401).json({ error: 'Invalid Meta webhook signature.' });
    return;
  }

  const isServerless = Boolean(
    process.env.NETLIFY === 'true' || process.env.AWS_LAMBDA_FUNCTION_NAME
  );

  // On persistent servers, acknowledge immediately to avoid retries.
  // On serverless (Netlify/Lambda), finish processing before responding so the runtime does not freeze mid-reply.
  if (!isServerless) {
    res.status(200).send('EVENT_RECEIVED');
  }

  try {
    const body = req.body as {
      object?: string;
      entry?: Array<{
        changes?: Array<{
          value?: {
            contacts?: Array<{ wa_id?: string; profile?: { name?: string } }>;
            messages?: Array<{
              from?: string;
              type?: string;
              text?: { body?: string };
              interactive?: {
                type?: string;
                button_reply?: { id?: string; title?: string };
              };
            }>;
            statuses?: Array<{
              id?: string;
              status?: string;
              recipient_id?: string;
              errors?: Array<{ code?: number; title?: string; message?: string }>;
            }>;
          };
        }>;
      }>;
    };

    const isConfirmText = (t: string) =>
      /^(confirm|confirm it|confirmed|yes|yes please|yes confirm|book it|ok confirm|ok|haan|ha|होय|कन्फर्म)$/i.test(
        t.trim().replace(/[.!]+$/, '')
      );
    const isCancelText = (t: string) =>
      /^(cancel|cancel it|no|no thanks|stop|नको|रद्द)$/i.test(
        t.trim().replace(/[.!]+$/, '')
      );

    if (body?.object === 'whatsapp_business_account') {
      for (const entry of body.entry ?? []) {
        for (const change of entry.changes ?? []) {
          const value = change.value;
          for (const st of value?.statuses ?? []) {
            if (st.status === 'failed' || (st.errors && st.errors.length > 0)) {
              const e = st.errors?.[0];
              console.error(
                `[WhatsApp webhook] Delivery FAILED to ${st.recipient_id || 'unknown'}: code=${e?.code} ${e?.title || e?.message || ''}`
              );
            } else {
              console.log(
                `[WhatsApp webhook] Status update: ${st.status} (${st.recipient_id || 'unknown'})`
              );
            }
          }
          const contacts = value?.contacts ?? [];
          for (const msg of value?.messages ?? []) {
            if (!msg.from) continue;

            const buttonId =
              msg.type === 'interactive' ? msg.interactive?.button_reply?.id : undefined;
            const incomingText =
              msg.type === 'text'
                ? msg.text?.body?.trim()
                : msg.type === 'interactive'
                ? msg.interactive?.button_reply?.title?.trim() || buttonId
                : undefined;

            if (!incomingText) {
              console.log(`[WhatsApp webhook] Ignored message type=${msg.type}`);
              continue;
            }

            console.log(
              `[WhatsApp webhook] Incoming ${msg.type} from ${msg.from}${buttonId ? ` (button=${buttonId})` : ''}`
            );
            const contact = contacts.find((c) => c.wa_id === msg.from);
            const contactName = contact?.profile?.name || msg.from;
            const conv = upsertWhatsAppIncomingMessage({
              phone: msg.from,
              contactName,
              text: incomingText,
            });

            if (conv.humanTakeover) continue;

            // Handle Confirm / Cancel on a pending booking draft
            const pending = conv.pendingBookingDraft;
            if (pending && (buttonId === 'confirm_booking' || isConfirmText(incomingText))) {
              const patient = findOrCreateWhatsAppPatient(msg.from, contactName);
              const result = createAppointment(
                {
                  patientId: patient.id,
                  doctorId: pending.doctorId,
                  consultationType: pending.consultationType,
                  date: pending.date,
                  time: pending.time,
                  bookingSource: 'WhatsApp',
                  status: 'Confirmed',
                  notes: 'Confirmed via WhatsApp interactive card.',
                },
                'Patient'
              );
              setConversationPendingDraft(conv.id, null);

              const settings = getDb().settings;
              const replyText = result.appointment
                ? `Appointment Confirmed!\n\n- ID: ${result.appointment.id}\n- Doctor: ${pending.doctorName}\n- Service: ${pending.consultationType}\n- Date: ${pending.date}\n- Time: ${pending.time}\n- Fee: INR ${pending.fee}\n- Clinic: ${settings.address}, ${settings.city}\n\nPlease arrive 10 minutes early. Call ${settings.phone} for any changes.`
                : `Sorry, that slot could not be booked: ${result.error || 'Slot is no longer available.'}\nPlease reply with another preferred date or time to check open slots.`;

              appendConversationMessage(conv.id, 'bot', 'EyeCare AI', replyText, 'Admin');
              await sendWhatsAppTextMessage(msg.from, replyText);
              console.log(
                `[WhatsApp webhook] Booking ${result.appointment ? `CONFIRMED ${result.appointment.id}` : 'FAILED'} for ${msg.from}`
              );
              continue;
            }

            if (pending && (buttonId === 'cancel_booking' || isCancelText(incomingText))) {
              setConversationPendingDraft(conv.id, null);
              const cancelText =
                'Booking draft cancelled. Let me know if you would like to choose another date, time, or doctor.';
              appendConversationMessage(conv.id, 'bot', 'EyeCare AI', cancelText, 'Admin');
              await sendWhatsAppTextMessage(msg.from, cancelText);
              continue;
            }

            // Auto-reply using EyeCare AI when Gemini key is present
            if (process.env.GEMINI_API_KEY) {
              try {
                const history = conv.messages.slice(-7, -1).map((m) => ({
                  role: (m.sender === 'patient' ? 'user' : 'assistant') as 'user' | 'assistant',
                  content: m.text,
                }));
                const aiRes = await runClinicChat({
                  message: incomingText,
                  language: 'en',
                  history,
                  channel: 'whatsapp',
                });

                if (aiRes.bookingDraft) {
                  const d = aiRes.bookingDraft;
                  setConversationPendingDraft(conv.id, d);
                  const cardBody = `Please confirm your appointment details:\n\nDoctor: ${d.doctorName}\nService: ${d.consultationType}\nDate: ${d.date}\nTime: ${d.time}\nFee: INR ${d.fee}`;
                  try {
                    await sendWhatsAppInteractiveButtons({
                      toPhone: msg.from,
                      headerText: 'Appointment Confirmation',
                      bodyText: cardBody,
                      footerText: 'EyeCare AI Clinic · Tap below to respond',
                      buttons: [
                        { id: 'confirm_booking', title: 'Confirm' },
                        { id: 'cancel_booking', title: 'Cancel' },
                      ],
                    });
                    appendConversationMessage(
                      conv.id,
                      'bot',
                      'EyeCare AI',
                      `[Confirmation Card]\n${cardBody}\n[Buttons: Confirm | Cancel]`,
                      'Admin'
                    );
                    console.log(`[WhatsApp webhook] Interactive booking card sent to ${msg.from}`);
                  } catch (cardErr) {
                    console.error('WhatsApp interactive card failed, falling back to text:', cardErr);
                    const fallback = `${cardBody}\n\nReply YES or CONFIRM to book, or CANCEL to discard.`;
                    appendConversationMessage(conv.id, 'bot', 'EyeCare AI', fallback, 'Admin');
                    await sendWhatsAppTextMessage(msg.from, fallback);
                  }
                } else {
                  appendConversationMessage(conv.id, 'bot', 'EyeCare AI', aiRes.reply, 'Admin');
                  await sendWhatsAppTextMessage(msg.from, aiRes.reply);
                  console.log(`[WhatsApp webhook] AI auto-reply dispatched to ${msg.from}`);
                }
              } catch (aiErr) {
                console.error('WhatsApp AI auto-reply failed:', aiErr);
              }
            }
          }
        }
      }
    }
    await flushDb();
  } catch (err) {
    console.error('WhatsApp webhook processing error:', err);
  } finally {
    if (isServerless && !res.headersSent) {
      res.status(200).send('EVENT_RECEIVED');
    }
  }
});

router.get('/conversations', (_req, res) => {
  res.json({
    conversations: getDb().conversations,
    whatsappStatus: getWhatsAppStatus(),
  });
});

router.patch('/conversations/:id', async (req, res) => {
  const patchSchema = z.object({
    status: z.enum(['Open', 'Pending', 'Assigned', 'Resolved']).optional(),
    assignedTo: z.string().trim().max(80).optional(),
    humanTakeover: z.boolean().optional(),
    unreadCount: z.number().int().min(0).max(999).optional(),
  });
  const parsed = patchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid conversation update.' });
    return;
  }
  const role = parseRole(req.header('x-demo-role'));
  const conversation = updateConversation(req.params.id, parsed.data, role);
  if (!conversation) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  if (!(await commitDb(res))) return;
  res.json({ conversation });
});

router.post('/conversations/:id/messages', async (req, res) => {
  const msgSchema = z.object({
    text: z.string().trim().min(1).max(1000),
    sender: z.enum(['staff', 'patient']).default('staff'),
    senderName: z.string().trim().max(80).optional(),
  });
  const parsed = msgSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Message text is required.' });
    return;
  }
  const db = getDb();
  const existing = db.conversations.find((c) => c.id === req.params.id);
  if (!existing) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }

  let deliveryNote = 'Stored in DEMO inbox.';
  if (parsed.data.sender === 'staff') {
    try {
      const dispatch = await sendWhatsAppTextMessage(existing.phone, parsed.data.text);
      deliveryNote = dispatch.note;
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to dispatch WhatsApp message.',
      });
      return;
    }
  }

  const role = parseRole(req.header('x-demo-role'));
  const name =
    parsed.data.senderName ||
    (parsed.data.sender === 'staff' ? `${role} (Front Desk)` : existing.contactName);
  const conversation = appendConversationMessage(
    req.params.id,
    parsed.data.sender,
    name,
    parsed.data.text,
    role
  );
  if (!(await commitDb(res))) return;
  res.status(201).json({ conversation, deliveryNote });
});

// Gemini EyeCare AI Chatbot route
router.post('/chat', async (req, res) => {
  const chatSchema = z.object({
    message: z.string().trim().min(1).max(1000),
    language: z.enum(['en', 'hi', 'mr']).default('en'),
    history: z
      .array(
        z.object({
          role: z.enum(['user', 'assistant']),
          content: z.string().max(3000),
        })
      )
      .max(20)
      .default([]),
  });
  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid message.' });
    return;
  }

  try {
    const result = await runClinicChat(parsed.data);
    res.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to reach the Gemini assistant service.';
    const isMissingKey = message.includes('GEMINI_API_KEY');
    res.status(isMissingKey ? 503 : 502).json({
      error: isMissingKey
        ? 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.'
        : `EyeCare AI encountered an error: ${message}`,
    });
  }
});

export default router;
