import { GoogleGenAI } from '@google/genai';
import type { BookingDraft, ChatLanguage } from '../types.ts';
import { calculateDoctorSlots, getDb } from '../db.ts';

let sharedClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  if (!sharedClient) {
    sharedClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return sharedClient;
}

const EMERGENCY_PATTERNS = [
  /sudden\s+(vision\s+loss|blindness|loss\s+of\s+vision)/i,
  /chemical\s+(splash|burn|exposure|in\s+my\s+eye|acid|alkali)/i,
  /severe\s+eye\s+pain/i,
  /eye\s+(injury|trauma|bleeding|puncture|cut)/i,
  /metal\s+(in\s+eye|shard)/i,
  /glass\s+(in\s+eye)/i,
  /curtain\s+(over|across)\s+(my\s+)?vision/i,
  /अचानक\s*(दृष्टी|दिसणे)\s*(गेले|बंद)/,
  /अचानक\s*(नज़र|दिखना|रोशनी)\s*(बंद|चली)/,
  /डोळ्यात\s*(रसायन|अॅसिड|जखम)/,
  /आंख\s*में\s*(केमिकल|तेजाब|चोट|खून)/,
  /तीव्र\s*(डोळेदुखी|आंख\s*दर्द)/,
];

export function detectEmergency(text: string): boolean {
  return EMERGENCY_PATTERNS.some((rx) => rx.test(text));
}

function getEmergencyMessage(language: ChatLanguage, emergencyPhone: string): string {
  if (language === 'hi') {
    return `तत्काल आपातकालीन चिकित्सा सलाह:\n\nआपने जो लक्षण बताए हैं (जैसे अचानक दृष्टि हानि, गंभीर आंख दर्द, रासायनिक छींटा, या गंभीर चोट), उसके लिए तुरंत नजदीकी आपातकालीन अस्पताल या नेत्र आपातकालीन विभाग जाएं।\n\n• कृपया बुकिंग की प्रतीक्षा न करें।\n• यदि रसायन आंख में गया हो, तो तुरंत साफ बहते पानी से कम से कम 15 मिनट तक धोते रहें और आपातकालीन चिकित्सा सहायता लें।\n• आंख को रगड़ें या दबाएं नहीं।\n• क्लिनिक आपातकालीन संपर्क: ${emergencyPhone}`;
  }
  if (language === 'mr') {
    return `तातडीचा वैद्यकीय सल्ला:\n\nतुम्ही सांगितलेली लक्षणे (अचानक दृष्टी जाणे, तीव्र डोळेदुखी, रासायनिक द्रव्य डोळ्यात जाणे किंवा गंभीर इजा) अत्यंत तातडीची आहेत. कृपया लगेच जवळच्या आपत्कालीन रुग्णालयात किंवा नेत्र आपत्कालीन विभागात जा.\n\n• कृपया अपॉइंटमेंट बुकिंगची वाट पाहू नका.\n• रसायन डोळ्यात गेल्यास, ताबडतोब स्वच्छ वाहत्या पाण्याने किमान १५ मिनिटे डोळा धुवा.\n• डोळा चोळू किंवा दाबू नका.\n• क्लिनिक आपत्कालीन संपर्क: ${emergencyPhone}`;
  }
  return `Immediate Emergency Medical Guidance:\n\nBased on what you described (such as sudden vision loss, severe eye pain, chemical exposure, or serious eye injury), please seek emergency medical care immediately at the nearest hospital emergency department or emergency eye center.\n\n• Do not wait to book a routine clinic appointment.\n• For chemical splashes, immediately flush the eye gently with clean running water for at least 15 minutes while arranging emergency care.\n• Do not rub or apply pressure to the eye.\n• Clinic Emergency Desk: ${emergencyPhone}`;
}

const CLINIC_TOOLS = [
  {
    type: 'function' as const,
    name: 'getClinicInfo',
    description: 'Returns official clinic name, address, phone, opening hours, emergency contact, and appointment policies.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'listDoctors',
    description: 'Returns active eye doctors at the clinic with specialization, qualifications, consultation fee, working days, hours, and languages.',
    parameters: {
      type: 'object',
      properties: {
        specialization: {
          type: 'string',
          description: 'Optional filter such as Cataract, Retina, Glaucoma, Cornea, Pediatric Ophthalmology, Refractive Surgery, or General Ophthalmology.',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'getServicesAndFees',
    description: 'Returns the official list of consultation services, durations, and base fees.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'checkDoctorAvailability',
    description: 'Checks real available appointment time slots for a specific doctorId on a YYYY-MM-DD date, accounting for clinic holidays, leave, lunch breaks, blocked slots, and existing bookings.',
    parameters: {
      type: 'object',
      properties: {
        doctorId: { type: 'string', description: 'Exact doctor ID like DOC-101.' },
        date: { type: 'string', description: 'Date in YYYY-MM-DD format.' },
      },
      required: ['doctorId', 'date'],
    },
  },
  {
    type: 'function' as const,
    name: 'prepareBookingDraft',
    description: 'Validates a real open slot and creates a booking confirmation draft for the patient to review and confirm manually. Never commits a booking automatically.',
    parameters: {
      type: 'object',
      properties: {
        doctorId: { type: 'string', description: 'Doctor ID like DOC-101.' },
        consultationType: { type: 'string', description: 'Exact consultation service name.' },
        date: { type: 'string', description: 'Date in YYYY-MM-DD format.' },
        time: { type: 'string', description: '24-hour time slot HH:mm verified as available.' },
      },
      required: ['doctorId', 'consultationType', 'date', 'time'],
    },
  },
  {
    type: 'function' as const,
    name: 'lookupAppointment',
    description: 'Looks up a single appointment status by exact Appointment ID (e.g. APT-2015) without disclosing other patients personal data.',
    parameters: {
      type: 'object',
      properties: {
        appointmentId: { type: 'string', description: 'Appointment ID like APT-2015.' },
      },
      required: ['appointmentId'],
    },
  },
];

function buildSystemInstruction(language: ChatLanguage, channel: 'web' | 'whatsapp' = 'web'): string {
  const db = getDb();
  const today = new Date().toISOString().slice(0, 10);
  const langName = language === 'hi' ? 'Hindi (हिन्दी)' : language === 'mr' ? 'Marathi (मराठी)' : 'English';
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const doctorLines = db.doctors
    .filter((d) => d.active)
    .map(
      (d) =>
        `- ${d.id}: ${d.fullName} | ${d.specialization} | ${d.qualification} (${d.experienceYears} yrs) | Fee: INR ${d.consultationFee} | Status: ${d.availabilityStatus} | Days: ${d.schedule.workingDays
          .map((x) => dayNames[x])
          .join(', ')} | Hours: ${d.schedule.startTime}-${d.schedule.endTime} (Lunch: ${d.schedule.lunchBreakStart}-${d.schedule.lunchBreakEnd}) | Languages: ${d.languages.join(', ')}${
          d.schedule.leaveDates.length ? ` | Leave: ${d.schedule.leaveDates.join(', ')}` : ''
        }`
    )
    .join('\n');

  const serviceLines = db.settings.services
    .map((s) => `- ${s.name} (${s.category}) | ${s.durationMinutes} min | Base fee: INR ${s.baseFee}`)
    .join('\n');

  const holidayLines = db.settings.holidays.length
    ? db.settings.holidays.map((h) => `${h.date} (${h.name})`).join(', ')
    : 'None scheduled';

  return `You are EyeCare AI, the polite, concise virtual receptionist for ${db.settings.clinicName} (today's date is ${today}).
Reply in ${langName} unless the user explicitly writes in another supported language (English, Hindi, or Marathi), in which case match the user's language.

LIVE CLINIC DATA (authoritative snapshot — use directly without calling redundant tools):
- Clinic: ${db.settings.clinicName}
- Address: ${db.settings.address}, ${db.settings.city}
- Phone: ${db.settings.phone}
- Email: ${db.settings.email}
- Emergency Desk: ${db.settings.emergencyContact}
- Opening Hours: Mon-Fri ${db.settings.openingHours.weekdays}; Saturday ${db.settings.openingHours.saturday}; Sunday ${db.settings.openingHours.sunday}
- Holidays: ${holidayLines}

ACTIVE DOCTORS:
${doctorLines}

CONSULTATION SERVICES:
${serviceLines}

Strict rules you MUST follow:
1. GROUNDING: Answer clinic info, doctors, fees, services, and hours directly from the LIVE CLINIC DATA above. ALWAYS call checkDoctorAvailability before naming specific open/free time slots on a date. NEVER invent doctors, schedules, fees, phone numbers, addresses, or booking confirmations.
2. ACTIONS & CONFIRMATION: Never claim an appointment is booked or confirmed by yourself. When a user wants to book a specific verified slot, call prepareBookingDraft. ${
    channel === 'whatsapp'
      ? 'You are replying on WhatsApp — do NOT say "on your screen" or "in the chat interface". When you call prepareBookingDraft, the system automatically sends an interactive WhatsApp Confirm/Cancel card right below your message, so keep your text brief and ask the patient to tap Confirm (or reply YES / CONFIRM).'
      : 'The web UI presents a confirmation card the patient must approve.'
  }
3. MEDICAL SAFETY: You are an administrative assistant, NOT a doctor. Never diagnose eye diseases, prescribe medications, suggest dosages, interpret scans/reports, or replace a qualified ophthalmologist. You may share brief general eye-health education with a reminder to consult an ophthalmologist.
4. EMERGENCIES: If the user mentions sudden vision loss, severe eye pain, chemical exposure, or serious eye injury, advise immediate emergency medical care FIRST before mentioning anything else.
5. PRIVACY: Never reveal other patients' names, phone numbers, or emails. When looking up an appointment, return only date, time, doctor, consultation type, and status.
6. STYLE: Keep answers clear, warm, concise, and structured with short bullet points. Offer a receptionist escalation option when helpful.`;
}

export async function runClinicChat(params: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  language: ChatLanguage;
  channel?: 'web' | 'whatsapp';
}): Promise<{
  reply: string;
  toolsUsed: string[];
  bookingDraft: BookingDraft | null;
  emergencyDetected: boolean;
}> {
  const db = getDb();

  // Immediate emergency safety check without delaying behind booking flows
  if (detectEmergency(params.message)) {
    return {
      reply: getEmergencyMessage(params.language, db.settings.emergencyContact),
      toolsUsed: ['emergencySafetyGuard'],
      bookingDraft: null,
      emergencyDetected: true,
    };
  }

  const ai = getGeminiClient();
  const systemInstruction = buildSystemInstruction(params.language, params.channel || 'web');
  const toolsUsed: string[] = [];
  let bookingDraft: BookingDraft | null = null;

  const historyInput = params.history.slice(-6).map((m) => ({
    type: (m.role === 'user' ? 'user_input' : 'model_output') as 'user_input' | 'model_output',
    content: [{ type: 'text' as const, text: m.content }],
  }));

  const currentUserTurn = {
    type: 'user_input' as const,
    content: [{ type: 'text' as const, text: params.message }],
  };

  let conversationInput: Array<Record<string, unknown>> = [...historyInput, currentUserTurn];

  // Execute up to 3 tool-calling rounds statelessly (store: false)
  for (let round = 0; round < 3; round++) {
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: conversationInput as never,
      system_instruction: systemInstruction,
      tools: CLINIC_TOOLS as never,
      generation_config: { thinking_level: 'minimal' },
      store: false,
    });

    const functionCalls = (interaction.steps ?? []).filter(
      (step): step is Extract<typeof step, { type: 'function_call' }> => step.type === 'function_call'
    );

    if (functionCalls.length === 0) {
      const replyText =
        interaction.output_text?.trim() ||
        'I am here to help with appointments, doctor availability, fees, and clinic details. Could you please rephrase your request?';
      return {
        reply: replyText,
        toolsUsed: Array.from(new Set(toolsUsed)),
        bookingDraft,
        emergencyDetected: false,
      };
    }

    const resultSteps = functionCalls.map((call) => {
      toolsUsed.push(call.name);
      const args = (call.arguments ?? {}) as Record<string, unknown>;
      let output: unknown = { error: `Unknown tool ${call.name}` };

      if (call.name === 'getClinicInfo') {
        output = {
          clinicName: db.settings.clinicName,
          address: `${db.settings.address}, ${db.settings.city}`,
          phone: db.settings.phone,
          email: db.settings.email,
          emergencyContact: db.settings.emergencyContact,
          openingHours: db.settings.openingHours,
          holidays: db.settings.holidays,
          policies: db.settings.appointmentPolicies,
        };
      } else if (call.name === 'listDoctors') {
        const specFilter = typeof args.specialization === 'string' ? args.specialization.toLowerCase() : '';
        const list = db.doctors
          .filter((d) => d.active)
          .filter(
            (d) =>
              !specFilter ||
              d.specialization.toLowerCase().includes(specFilter) ||
              d.secondarySpecializations.some((s) => s.toLowerCase().includes(specFilter))
          )
          .map((d) => ({
            id: d.id,
            fullName: d.fullName,
            specialization: d.specialization,
            qualification: d.qualification,
            experienceYears: d.experienceYears,
            consultationFee: d.consultationFee,
            currency: 'INR',
            availabilityStatus: d.availabilityStatus,
            workingDays: d.schedule.workingDays,
            workingHours: `${d.schedule.startTime} - ${d.schedule.endTime}`,
            lunchBreak: `${d.schedule.lunchBreakStart} - ${d.schedule.lunchBreakEnd}`,
            appointmentDuration: d.schedule.appointmentDuration,
            languages: d.languages,
            leaveDates: d.schedule.leaveDates,
          }));
        output = { doctors: list, note: 'workingDays uses 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat' };
      } else if (call.name === 'getServicesAndFees') {
        output = {
          services: db.settings.services.map((s) => ({
            id: s.id,
            name: s.name,
            durationMinutes: s.durationMinutes,
            baseFee: s.baseFee,
            currency: 'INR',
            category: s.category,
            description: s.description,
          })),
        };
      } else if (call.name === 'checkDoctorAvailability') {
        const doctorId = String(args.doctorId || '');
        const date = String(args.date || new Date().toISOString().slice(0, 10));
        const res = calculateDoctorSlots(db, doctorId, date);
        output = {
          doctorId,
          doctorName: res.doctor?.fullName || null,
          date: res.date,
          isHoliday: res.isHoliday,
          holidayName: res.holidayName,
          isOnLeave: res.isOnLeave,
          isDayOff: res.isDayOff,
          availableSlots: res.slots.filter((s) => s.available).map((s) => s.time),
          unavailableCount: res.slots.filter((s) => !s.available).length,
          consultationFee: res.doctor?.consultationFee ?? null,
        };
      } else if (call.name === 'prepareBookingDraft') {
        const doctorId = String(args.doctorId || '');
        const date = String(args.date || '');
        const time = String(args.time || '');
        const consultationType = String(args.consultationType || 'Comprehensive Eye Examination');
        const res = calculateDoctorSlots(db, doctorId, date);
        const slot = res.slots.find((s) => s.time === time);
        if (!res.doctor || !slot || !slot.available) {
          output = {
            ok: false,
            error: 'Requested slot is not available. Check doctor availability again and offer open slots.',
          };
        } else {
          bookingDraft = {
            doctorId: res.doctor.id,
            doctorName: res.doctor.fullName,
            consultationType,
            date,
            time,
            fee: res.doctor.consultationFee,
            durationMinutes: res.doctor.schedule.appointmentDuration,
          };
          output = {
            ok: true,
            draftCreated: true,
            message: 'A confirmation card has been displayed to the patient. Remind them it is NOT booked until they review details and click Confirm.',
            draft: bookingDraft,
          };
        }
      } else if (call.name === 'lookupAppointment') {
        const appointmentId = String(args.appointmentId || '').trim().toUpperCase();
        const apt = db.appointments.find((a) => a.id.toUpperCase() === appointmentId);
        if (!apt) {
          output = { found: false, message: 'No appointment found with that ID.' };
        } else {
          const doc = db.doctors.find((d) => d.id === apt.doctorId);
          output = {
            found: true,
            id: apt.id,
            doctorName: doc?.fullName || apt.doctorId,
            consultationType: apt.consultationType,
            date: apt.date,
            time: apt.time,
            status: apt.status,
            fee: apt.fee,
          };
        }
      }

      return {
        type: 'function_result' as const,
        call_id: call.id,
        name: call.name,
        result: JSON.stringify(output),
      };
    });

    conversationInput = [
      ...conversationInput,
      ...(interaction.steps ?? []),
      ...resultSteps,
    ] as Array<Record<string, unknown>>;
  }

  return {
    reply: 'I gathered the clinic details, though I needed an extra step to finalize my response. Please try asking again or connect with our reception desk.',
    toolsUsed: Array.from(new Set(toolsUsed)),
    bookingDraft,
    emergencyDetected: false,
  };
}
