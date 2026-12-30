import type {
  AppDatabase,
  Appointment,
  ClinicSettings,
  Doctor,
  Patient,
  WhatsAppConversation,
} from './types.ts';

function formatDateOffset(offsetDays: number): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isoOffset(hoursAgo: number): string {
  return new Date(Date.now() - hoursAgo * 3600 * 1000).toISOString();
}

export function createDefaultSettings(): ClinicSettings {
  const nextMonthHoliday = formatDateOffset(19);
  const secondHoliday = formatDateOffset(45);
  return {
    clinicName: 'EyeCare AI Clinic',
    logoText: 'EyeCare AI',
    tagline: 'Comprehensive Ophthalmology & Modern Vision Care',
    address: 'Suite 304, Horizon Medical Plaza, Senapati Bapat Road, Shivajinagar',
    city: 'Pune, Maharashtra 411016',
    phone: '+91 20 5550 1840',
    email: 'care@eyecare-ai-demo.local',
    emergencyContact: '+91 20 5550 1911 (24×7 Emergency Desk)',
    openingHours: {
      weekdays: '9:00 AM – 7:00 PM',
      saturday: '9:00 AM – 5:00 PM',
      sunday: 'Closed (Emergency Referral Only)',
    },
    appointmentPolicies: [
      'Please arrive 15 minutes prior to your scheduled consultation time for registration and initial vision screening.',
      'Bring your existing eyeglasses, contact lens prescription, and any prior eye examination reports.',
      'Dilating eye drops may be used during retina or comprehensive exams; arrange a driver if driving home.',
      'Appointments cancelled at least 4 hours in advance automatically release the slot with no fee.',
      'Walk-in emergencies (sudden vision loss, chemical splash, severe trauma) are prioritized immediately.',
    ],
    services: [
      {
        id: 'SRV-01',
        name: 'Comprehensive Eye Examination',
        durationMinutes: 30,
        baseFee: 700,
        category: 'General Ophthalmology',
        description:
          'Complete visual acuity check, refraction, slit-lamp evaluation, and eye pressure screening.',
      },
      {
        id: 'SRV-02',
        name: 'Cataract Evaluation & Surgery Consultation',
        durationMinutes: 30,
        baseFee: 900,
        category: 'Cataract',
        description:
          'Detailed lens clarity grading, biometry counseling, and monofocal/multifocal IOL planning.',
      },
      {
        id: 'SRV-03',
        name: 'LASIK & Refractive Screening',
        durationMinutes: 30,
        baseFee: 1000,
        category: 'Refractive Surgery',
        description:
          'Corneal thickness mapping and suitability assessment for spectacle-free vision procedures.',
      },
      {
        id: 'SRV-04',
        name: 'Retina & Diabetic Eye Screening',
        durationMinutes: 30,
        baseFee: 1100,
        category: 'Retina',
        description:
          'Dilated fundus evaluation and retinal health monitoring for diabetes and age-related changes.',
      },
      {
        id: 'SRV-05',
        name: 'Glaucoma Pressure & Field Check',
        durationMinutes: 30,
        baseFee: 950,
        category: 'Glaucoma',
        description:
          'Intraocular pressure assessment, optic nerve review, and long-term eye pressure care plan.',
      },
      {
        id: 'SRV-06',
        name: 'Cornea & Dry Eye Assessment',
        durationMinutes: 30,
        baseFee: 850,
        category: 'Cornea',
        description:
          'Tear-film evaluation, ocular surface imaging, and tailored comfort management.',
      },
      {
        id: 'SRV-07',
        name: 'Pediatric Vision Check',
        durationMinutes: 30,
        baseFee: 800,
        category: 'Pediatric Ophthalmology',
        description:
          'Gentle age-appropriate eye exams for children including squint and amblyopia screening.',
      },
    ],
    holidays: [
      { id: 'HOL-01', date: nextMonthHoliday, name: 'Clinic Maintenance Day' },
      { id: 'HOL-02', date: secondHoliday, name: 'Regional Public Holiday' },
    ],
    updatedAt: new Date().toISOString(),
  };
}

export function createSeedDoctors(): Doctor[] {
  const leaveDate = formatDateOffset(4);
  const blockedDate = formatDateOffset(1);
  return [
    {
      id: 'DOC-101',
      fullName: 'Dr. Priya Sharma',
      specialization: 'Cataract',
      secondarySpecializations: ['Refractive Surgery', 'General Ophthalmology'],
      qualification: 'MBBS, MS (Ophthalmology), Fellowship in Cataract & LASIK',
      experienceYears: 14,
      consultationFee: 900,
      bio: 'Senior cataract and refractive surgeon known for calm patient counseling and phacoemulsification care.',
      avatarUrl: '/src/assets/images/doc_ananya_deshmukh_1798356548316.jpg',
      availabilityStatus: 'Available',
      active: true,
      languages: ['English', 'Hindi', 'Marathi'],
      schedule: {
        workingDays: [1, 2, 3, 4, 5, 6],
        startTime: '09:30',
        endTime: '17:30',
        lunchBreakStart: '13:00',
        lunchBreakEnd: '14:00',
        appointmentDuration: 30,
        blockedSlots: [
          { id: 'BLK-1', date: blockedDate, time: '16:00', reason: 'Pre-op case review' },
        ],
        leaveDates: [],
      },
    },
    {
      id: 'DOC-102',
      fullName: 'Dr. Rahul Kulkarni',
      specialization: 'Retina',
      secondarySpecializations: ['General Ophthalmology'],
      qualification: 'MBBS, MD, DNB, Vitreoretinal Fellowship',
      experienceYears: 12,
      consultationFee: 1100,
      bio: 'Retina specialist focused on diabetic eye screenings, macular care, and preventive retinal imaging.',
      avatarUrl: '/src/assets/images/doc_rohan_kulkarni_1798356550116.jpg',
      availabilityStatus: 'Available',
      active: true,
      languages: ['English', 'Hindi', 'Marathi'],
      schedule: {
        workingDays: [1, 2, 3, 4, 5],
        startTime: '10:00',
        endTime: '18:00',
        lunchBreakStart: '13:30',
        lunchBreakEnd: '14:30',
        appointmentDuration: 30,
        blockedSlots: [],
        leaveDates: [leaveDate],
      },
    },
    {
      id: 'DOC-103',
      fullName: 'Dr. Meera Nair',
      specialization: 'Glaucoma',
      secondarySpecializations: ['General Ophthalmology'],
      qualification: 'MBBS, MS (Ophthalmology), Glaucoma Fellowship',
      experienceYears: 17,
      consultationFee: 950,
      bio: 'Experienced glaucoma consultant guiding long-term optic nerve health and intraocular pressure monitoring.',
      avatarUrl: '/src/assets/images/doc_meera_nair_1798356548933.jpg',
      availabilityStatus: 'Available',
      active: true,
      languages: ['English', 'Hindi'],
      schedule: {
        workingDays: [1, 2, 3, 5, 6],
        startTime: '09:00',
        endTime: '17:00',
        lunchBreakStart: '13:00',
        lunchBreakEnd: '14:00',
        appointmentDuration: 30,
        blockedSlots: [],
        leaveDates: [],
      },
    },
    {
      id: 'DOC-104',
      fullName: 'Dr. Rohan Deshmukh',
      specialization: 'Cornea',
      secondarySpecializations: ['Refractive Surgery'],
      qualification: 'MBBS, MS, Cornea & Ocular Surface Fellowship',
      experienceYears: 10,
      consultationFee: 850,
      bio: 'Cornea specialist dedicated to dry eye evaluation, contact lens safety, and ocular surface disorders.',
      avatarUrl: '/src/assets/images/doc_vikram_joshi_1798356550735.jpg',
      availabilityStatus: 'In Surgery',
      active: true,
      languages: ['English', 'Marathi', 'Hindi'],
      schedule: {
        workingDays: [1, 2, 3, 4, 5, 6],
        startTime: '10:30',
        endTime: '18:30',
        lunchBreakStart: '14:00',
        lunchBreakEnd: '15:00',
        appointmentDuration: 30,
        blockedSlots: [
          { id: 'BLK-2', date: formatDateOffset(0), time: '11:00', reason: 'Morning procedure block' },
        ],
        leaveDates: [],
      },
    },
    {
      id: 'DOC-105',
      fullName: 'Dr. Aditi Joshi',
      specialization: 'Pediatric Ophthalmology',
      secondarySpecializations: ['General Ophthalmology'],
      qualification: 'MBBS, MS, Pediatric Ophthalmology & Strabismus Fellowship',
      experienceYears: 9,
      consultationFee: 800,
      bio: 'Child-friendly ophthalmologist specializing in school-age vision screening, squint care, and myopia guidance.',
      avatarUrl: '/src/assets/images/doc_priya_sharma_1798356550886.jpg',
      availabilityStatus: 'Available',
      active: true,
      languages: ['English', 'Hindi', 'Marathi'],
      schedule: {
        workingDays: [2, 3, 4, 5, 6],
        startTime: '09:30',
        endTime: '16:30',
        lunchBreakStart: '13:00',
        lunchBreakEnd: '13:30',
        appointmentDuration: 30,
        blockedSlots: [],
        leaveDates: [],
      },
    },
  ];
}

export function createSeedPatients(): Patient[] {
  const sample: Array<Omit<Patient, 'id'>> = [
    { fullName: 'Aarav Patel', phone: '+91 98200 10001', email: 'aarav.patel@demo.local', dateOfBirth: '1988-04-12', registrationDate: formatDateOffset(-120), preferredLanguage: 'en' },
    { fullName: 'Sneha Kulkarni', phone: '+91 98200 10002', email: 'sneha.k@demo.local', dateOfBirth: '1992-09-25', registrationDate: formatDateOffset(-108), preferredLanguage: 'mr' },
    { fullName: 'Rajesh Verma', phone: '+91 98200 10003', email: 'rajesh.v@demo.local', dateOfBirth: '1964-01-19', registrationDate: formatDateOffset(-95), preferredLanguage: 'hi' },
    { fullName: 'Anjali Deshpande', phone: '+91 98200 10004', email: 'anjali.d@demo.local', dateOfBirth: '1979-11-03', registrationDate: formatDateOffset(-88), preferredLanguage: 'mr' },
    { fullName: 'Siddharth Rao', phone: '+91 98200 10005', email: 'siddharth.r@demo.local', dateOfBirth: '1995-07-15', registrationDate: formatDateOffset(-76), preferredLanguage: 'en' },
    { fullName: 'Kavita Menon', phone: '+91 98200 10006', email: 'kavita.m@demo.local', dateOfBirth: '1971-03-28', registrationDate: formatDateOffset(-64), preferredLanguage: 'en' },
    { fullName: 'Nikhil Sawant', phone: '+91 98200 10007', email: 'nikhil.s@demo.local', dateOfBirth: '1990-12-09', registrationDate: formatDateOffset(-58), preferredLanguage: 'mr' },
    { fullName: 'Pooja Bhatia', phone: '+91 98200 10008', email: 'pooja.b@demo.local', dateOfBirth: '1986-06-21', registrationDate: formatDateOffset(-49), preferredLanguage: 'hi' },
    { fullName: 'Suresh Jadhav', phone: '+91 98200 10009', email: 'suresh.j@demo.local', dateOfBirth: '1958-08-14', registrationDate: formatDateOffset(-42), preferredLanguage: 'mr' },
    { fullName: 'Neha Agarwal', phone: '+91 98200 10010', email: 'neha.a@demo.local', dateOfBirth: '1997-02-02', registrationDate: formatDateOffset(-35), preferredLanguage: 'hi' },
    { fullName: 'Omkar Gokhale', phone: '+91 98200 10011', email: 'omkar.g@demo.local', dateOfBirth: '1984-10-17', registrationDate: formatDateOffset(-28), preferredLanguage: 'mr' },
    { fullName: 'Divya Iyer', phone: '+91 98200 10012', email: 'divya.i@demo.local', dateOfBirth: '1993-05-06', registrationDate: formatDateOffset(-24), preferredLanguage: 'en' },
    { fullName: 'Manish Tiwari', phone: '+91 98200 10013', email: 'manish.t@demo.local', dateOfBirth: '1976-09-11', registrationDate: formatDateOffset(-19), preferredLanguage: 'hi' },
    { fullName: 'Rutuja Pawar', phone: '+91 98200 10014', email: 'rutuja.p@demo.local', dateOfBirth: '2016-01-23', registrationDate: formatDateOffset(-14), preferredLanguage: 'mr' },
    { fullName: 'Arjun Malhotra', phone: '+91 98200 10015', email: 'arjun.m@demo.local', dateOfBirth: '1989-11-29', registrationDate: formatDateOffset(-11), preferredLanguage: 'en' },
    { fullName: 'Sunita Shinde', phone: '+91 98200 10016', email: 'sunita.s@demo.local', dateOfBirth: '1962-04-04', registrationDate: formatDateOffset(-9), preferredLanguage: 'mr' },
    { fullName: 'Karan Kapoor', phone: '+91 98200 10017', email: 'karan.k@demo.local', dateOfBirth: '1994-08-30', registrationDate: formatDateOffset(-6), preferredLanguage: 'hi' },
    { fullName: 'Tanvi Bhosale', phone: '+91 98200 10018', email: 'tanvi.b@demo.local', dateOfBirth: '2018-06-18', registrationDate: formatDateOffset(-4), preferredLanguage: 'mr' },
    { fullName: 'Deepak Nair', phone: '+91 98200 10019', email: 'deepak.n@demo.local', dateOfBirth: '1981-07-08', registrationDate: formatDateOffset(-2), preferredLanguage: 'en' },
    { fullName: 'Shraddha More', phone: '+91 98200 10020', email: 'shraddha.m@demo.local', dateOfBirth: '1991-03-14', registrationDate: formatDateOffset(-1), preferredLanguage: 'mr' },
  ];

  return sample.map((p, idx) => ({
    ...p,
    id: `PAT-${String(1001 + idx)}`,
  }));
}

export function createSeedAppointments(doctors: Doctor[], patients: Patient[]): Appointment[] {
  const feeFor = (docId: string) => doctors.find((d) => d.id === docId)?.consultationFee ?? 800;
  const usedSlots = new Set<string>();

  function resolveWorkingDate(docId: string, desiredOffset: number, time: string): string {
    const doc = doctors.find((d) => d.id === docId);
    const step = desiredOffset < 0 ? -1 : 1;
    let offset = desiredOffset;
    for (let tries = 0; tries < 21; tries++) {
      const candidate = formatDateOffset(offset);
      const [y, m, d] = candidate.split('-').map(Number);
      const dow = new Date(y, m - 1, d).getDay();
      const validDay = !doc || doc.schedule.workingDays.includes(dow);
      const notLeave = !doc || !doc.schedule.leaveDates.includes(candidate);
      const notBlocked = !doc || !doc.schedule.blockedSlots.some((b) => b.date === candidate && b.time === time);
      const key = `${docId}|${candidate}|${time}`;
      if (validDay && notLeave && notBlocked && !usedSlots.has(key)) {
        usedSlots.add(key);
        return candidate;
      }
      offset += step;
    }
    return formatDateOffset(desiredOffset);
  }

  // 30 deterministic fictional appointments across past, today, and upcoming dates (no collisions!)
  const specs: Array<{
    patientIdx: number;
    docId: string;
    type: string;
    offsetDays: number;
    time: string;
    status: Appointment['status'];
    source: Appointment['bookingSource'];
    notes?: string;
  }> = [
    // Past week completed/no-show/cancelled
    { patientIdx: 0, docId: 'DOC-101', type: 'Comprehensive Eye Examination', offsetDays: -12, time: '10:00', status: 'Completed', source: 'Website' },
    { patientIdx: 1, docId: 'DOC-102', type: 'Retina & Diabetic Eye Screening', offsetDays: -11, time: '11:00', status: 'Completed', source: 'Receptionist' },
    { patientIdx: 2, docId: 'DOC-103', type: 'Glaucoma Pressure & Field Check', offsetDays: -10, time: '10:30', status: 'Completed', source: 'WhatsApp' },
    { patientIdx: 3, docId: 'DOC-104', type: 'Cornea & Dry Eye Assessment', offsetDays: -9, time: '15:30', status: 'Cancelled', source: 'Website', notes: 'Patient requested reschedule' },
    { patientIdx: 4, docId: 'DOC-105', type: 'Pediatric Vision Check', offsetDays: -8, time: '11:00', status: 'Completed', source: 'Receptionist' },
    { patientIdx: 5, docId: 'DOC-101', type: 'Cataract Evaluation & Surgery Consultation', offsetDays: -6, time: '10:30', status: 'Completed', source: 'Website' },
    { patientIdx: 6, docId: 'DOC-102', type: 'Retina & Diabetic Eye Screening', offsetDays: -5, time: '15:00', status: 'Completed', source: 'WhatsApp' },
    { patientIdx: 7, docId: 'DOC-103', type: 'Comprehensive Eye Examination', offsetDays: -4, time: '11:30', status: 'No Show', source: 'WhatsApp' },
    { patientIdx: 8, docId: 'DOC-101', type: 'Cataract Evaluation & Surgery Consultation', offsetDays: -3, time: '14:30', status: 'Completed', source: 'Receptionist' },
    { patientIdx: 9, docId: 'DOC-104', type: 'LASIK & Refractive Screening', offsetDays: -2, time: '11:30', status: 'Completed', source: 'Website' },
    { patientIdx: 10, docId: 'DOC-105', type: 'Pediatric Vision Check', offsetDays: -2, time: '14:30', status: 'Cancelled', source: 'WhatsApp' },
    { patientIdx: 11, docId: 'DOC-102', type: 'Retina & Diabetic Eye Screening', offsetDays: -1, time: '10:30', status: 'Completed', source: 'Website' },
    { patientIdx: 12, docId: 'DOC-103', type: 'Glaucoma Pressure & Field Check', offsetDays: -1, time: '15:00', status: 'Completed', source: 'Receptionist' },
    // Today (6 appointments)
    { patientIdx: 13, docId: 'DOC-105', type: 'Pediatric Vision Check', offsetDays: 0, time: '10:00', status: 'Completed', source: 'Website' },
    { patientIdx: 14, docId: 'DOC-101', type: 'LASIK & Refractive Screening', offsetDays: 0, time: '10:30', status: 'Confirmed', source: 'Website' },
    { patientIdx: 15, docId: 'DOC-101', type: 'Cataract Evaluation & Surgery Consultation', offsetDays: 0, time: '11:30', status: 'Pending', source: 'WhatsApp' },
    { patientIdx: 16, docId: 'DOC-102', type: 'Retina & Diabetic Eye Screening', offsetDays: 0, time: '12:00', status: 'Confirmed', source: 'Receptionist' },
    { patientIdx: 17, docId: 'DOC-103', type: 'Comprehensive Eye Examination', offsetDays: 0, time: '14:30', status: 'Confirmed', source: 'WhatsApp' },
    { patientIdx: 18, docId: 'DOC-104', type: 'Cornea & Dry Eye Assessment', offsetDays: 0, time: '16:00', status: 'Pending', source: 'Website' },
    // Upcoming next 2 weeks (11 appointments)
    { patientIdx: 19, docId: 'DOC-101', type: 'Comprehensive Eye Examination', offsetDays: 1, time: '10:00', status: 'Confirmed', source: 'Website' },
    { patientIdx: 0, docId: 'DOC-102', type: 'Retina & Diabetic Eye Screening', offsetDays: 1, time: '11:30', status: 'Pending', source: 'WhatsApp' },
    { patientIdx: 2, docId: 'DOC-103', type: 'Glaucoma Pressure & Field Check', offsetDays: 1, time: '15:00', status: 'Confirmed', source: 'Receptionist' },
    { patientIdx: 3, docId: 'DOC-104', type: 'Cornea & Dry Eye Assessment', offsetDays: 2, time: '11:00', status: 'Confirmed', source: 'Website' },
    { patientIdx: 5, docId: 'DOC-101', type: 'Cataract Evaluation & Surgery Consultation', offsetDays: 2, time: '15:00', status: 'Pending', source: 'Website' },
    { patientIdx: 13, docId: 'DOC-105', type: 'Pediatric Vision Check', offsetDays: 3, time: '10:30', status: 'Confirmed', source: 'Receptionist' },
    { patientIdx: 6, docId: 'DOC-102', type: 'Retina & Diabetic Eye Screening', offsetDays: 5, time: '10:30', status: 'Confirmed', source: 'WhatsApp' },
    { patientIdx: 8, docId: 'DOC-101', type: 'Cataract Evaluation & Surgery Consultation', offsetDays: 6, time: '11:00', status: 'Confirmed', source: 'Receptionist' },
    { patientIdx: 9, docId: 'DOC-104', type: 'LASIK & Refractive Screening', offsetDays: 7, time: '12:00', status: 'Pending', source: 'Website' },
    { patientIdx: 11, docId: 'DOC-103', type: 'Glaucoma Pressure & Field Check', offsetDays: 9, time: '10:00', status: 'Confirmed', source: 'WhatsApp' },
    { patientIdx: 19, docId: 'DOC-105', type: 'Comprehensive Eye Examination', offsetDays: 10, time: '15:00', status: 'Cancelled', source: 'Website', notes: 'Travel conflict' },
  ];

  return specs.map((spec, idx) => {
    const patient = patients[spec.patientIdx % patients.length];
    const date = resolveWorkingDate(spec.docId, spec.offsetDays, spec.time);
    const createdAt = isoOffset(Math.max(2, (15 - spec.offsetDays) * 6));
    return {
      id: `APT-${String(2001 + idx)}`,
      patientId: patient.id,
      doctorId: spec.docId,
      consultationType: spec.type,
      date,
      time: spec.time,
      durationMinutes: 30,
      fee: feeFor(spec.docId),
      status: spec.status,
      bookingSource: spec.source,
      notes: spec.notes,
      createdAt,
      updatedAt: createdAt,
    };
  });
}

export function createSeedConversations(patients: Patient[]): WhatsAppConversation[] {
  const templates: Array<{
    patientIdx: number;
    status: WhatsAppConversation['status'];
    assignedTo: string;
    humanTakeover: boolean;
    unreadCount: number;
    tags: string[];
    hoursAgo: number;
    msgs: Array<{ sender: 'patient' | 'bot' | 'staff'; text: string }>;
  }> = [
    {
      patientIdx: 15,
      status: 'Pending',
      assignedTo: 'Unassigned',
      humanTakeover: false,
      unreadCount: 1,
      tags: ['Cataract', 'Booking'],
      hoursAgo: 0.6,
      msgs: [
        { sender: 'patient', text: 'Namaste, I want to book a cataract evaluation with Dr. Priya Sharma this week.' },
        { sender: 'bot', text: 'Namaste! I can help check Dr. Priya Sharma’s open slots. Is today at 11:30 AM or tomorrow at 10:00 AM convenient?' },
        { sender: 'patient', text: 'Today at 11:30 AM works, please confirm fees as well.' },
      ],
    },
    {
      patientIdx: 0,
      status: 'Open',
      assignedTo: 'Ananya (Reception)',
      humanTakeover: true,
      unreadCount: 2,
      tags: ['Retina', 'Follow-up'],
      hoursAgo: 1.4,
      msgs: [
        { sender: 'patient', text: 'Hi, will dilating drops be used during my retina screening tomorrow?' },
        { sender: 'staff', text: 'Hello Aarav, yes, dilating drops are typically used so Dr. Rahul can inspect the retina clearly. Please avoid driving right after.' },
        { sender: 'patient', text: 'Got it, thank you! Can I arrive 15 minutes early?' },
      ],
    },
    {
      patientIdx: 7,
      status: 'Pending',
      assignedTo: 'Unassigned',
      humanTakeover: false,
      unreadCount: 1,
      tags: ['Reschedule'],
      hoursAgo: 3,
      msgs: [
        { sender: 'patient', text: 'I missed my appointment on Tuesday. Can I reschedule with Dr. Meera Nair?' },
        { sender: 'bot', text: 'Of course. A receptionist can help rebook you with Dr. Meera Nair. Which day works best for you?' },
      ],
    },
    {
      patientIdx: 1,
      status: 'Resolved',
      assignedTo: 'Ananya (Reception)',
      humanTakeover: false,
      unreadCount: 0,
      tags: ['Timing'],
      hoursAgo: 6,
      msgs: [
        { sender: 'patient', text: 'रविवारी क्लिनिक उघडे असते का?' },
        { sender: 'bot', text: 'नमस्कार! रविवार रोजी नियमित क्लिनिक बंद असते. सोमवार ते शुक्रवार सकाळी ९ ते संध्याकाळी ७ आणि शनिवार सकाळी ९ ते ५ वाजेपर्यंत खुले असते.' },
        { sender: 'patient', text: 'धन्यवाद!' },
      ],
    },
    {
      patientIdx: 2,
      status: 'Assigned',
      assignedTo: 'Rohit (Front Desk)',
      humanTakeover: true,
      unreadCount: 0,
      tags: ['Glaucoma'],
      hoursAgo: 12,
      msgs: [
        { sender: 'patient', text: 'Dr. Meera Nair की फीस कितनी है?' },
        { sender: 'staff', text: 'नमस्ते राजेश जी, डॉ. मीरा नायर (ग्लूकोमा विशेषज्ञ) की परामर्श फीस ₹950 है।' },
      ],
    },
    {
      patientIdx: 13,
      status: 'Resolved',
      assignedTo: 'Ananya (Reception)',
      humanTakeover: false,
      unreadCount: 0,
      tags: ['Pediatric'],
      hoursAgo: 18,
      msgs: [
        { sender: 'patient', text: 'Do you have a pediatric eye specialist for an 8-year-old?' },
        { sender: 'bot', text: 'Yes! Dr. Aditi Joshi specializes in Pediatric Ophthalmology. Her consultation fee is ₹800.' },
      ],
    },
    {
      patientIdx: 9,
      status: 'Open',
      assignedTo: 'Rohit (Front Desk)',
      humanTakeover: false,
      unreadCount: 1,
      tags: ['LASIK'],
      hoursAgo: 22,
      msgs: [
        { sender: 'patient', text: 'I wear contact lenses daily. Should I pause wearing them before LASIK screening?' },
        { sender: 'bot', text: 'Please stop soft contact lenses for a few days prior to screening if comfortable, or speak with our reception desk for doctor-specific preparation guidance.' },
      ],
    },
    {
      patientIdx: 11,
      status: 'Resolved',
      assignedTo: 'Ananya (Reception)',
      humanTakeover: false,
      unreadCount: 0,
      tags: ['Address'],
      hoursAgo: 30,
      msgs: [
        { sender: 'patient', text: 'Please share the clinic address and parking availability.' },
        { sender: 'bot', text: 'We are located at Suite 304, Horizon Medical Plaza, Senapati Bapat Road, Shivajinagar, Pune 411016. Visitor parking is available in Basement B1.' },
      ],
    },
    {
      patientIdx: 16,
      status: 'Assigned',
      assignedTo: 'Rohit (Front Desk)',
      humanTakeover: true,
      unreadCount: 0,
      tags: ['Reports'],
      hoursAgo: 40,
      msgs: [
        { sender: 'patient', text: 'Should I bring my previous blood sugar report for diabetic eye screening?' },
        { sender: 'staff', text: 'Yes Karan, recent HbA1c or sugar reports help Dr. Rahul during your retina consultation.' },
      ],
    },
    {
      patientIdx: 19,
      status: 'Resolved',
      assignedTo: 'Ananya (Reception)',
      humanTakeover: false,
      unreadCount: 0,
      tags: ['Cancel'],
      hoursAgo: 52,
      msgs: [
        { sender: 'patient', text: 'Please cancel my upcoming checkup next week due to travel.' },
        { sender: 'staff', text: 'Your appointment has been marked cancelled and the slot is released. Message us anytime to rebook!' },
      ],
    },
  ];

  return templates.map((t, idx) => {
    const patient = patients[t.patientIdx % patients.length];
    return {
      id: `WA-${String(301 + idx)}`,
      patientId: patient.id,
      contactName: patient.fullName,
      phone: patient.phone,
      email: patient.email,
      status: t.status,
      assignedTo: t.assignedTo,
      humanTakeover: t.humanTakeover,
      unreadCount: t.unreadCount,
      lastMessageAt: isoOffset(t.hoursAgo),
      tags: t.tags,
      messages: t.msgs.map((m, mi) => ({
        id: `MSG-${idx}-${mi}`,
        sender: m.sender,
        senderName:
          m.sender === 'patient'
            ? patient.fullName
            : m.sender === 'bot'
            ? 'EyeCare AI (Demo)'
            : t.assignedTo !== 'Unassigned'
            ? t.assignedTo
            : 'Receptionist',
        text: m.text,
        timestamp: isoOffset(t.hoursAgo + (t.msgs.length - 1 - mi) * 0.15),
      })),
    };
  });
}

export function createSeedDatabase(): AppDatabase {
  const settings = createDefaultSettings();
  const doctors = createSeedDoctors();
  const patients = createSeedPatients();
  const appointments = createSeedAppointments(doctors, patients);
  const conversations = createSeedConversations(patients);

  return {
    isDemoData: true,
    version: 1,
    lastResetAt: new Date().toISOString(),
    settings,
    doctors,
    patients,
    appointments,
    conversations,
    auditLogs: [
      {
        id: 'AUD-1',
        timestamp: new Date().toISOString(),
        actorRole: 'Admin',
        action: 'SEED_INITIALIZED',
        entityType: 'system',
        entityId: 'DEMO',
        summary: 'Initialized fictional demo dataset (5 doctors, 20 patients, 30 appointments, 10 conversations).',
      },
    ],
  };
}

export function createEmptyProductionDatabase(): AppDatabase {
  const settings = createDefaultSettings();
  return {
    isDemoData: true,
    version: 1,
    lastResetAt: new Date().toISOString(),
    settings: {
      ...settings,
      email: 'contact@yourclinic.com',
      phone: '',
      emergencyContact: '',
      address: '',
      city: '',
      holidays: [],
      updatedAt: new Date().toISOString(),
    },
    doctors: [],
    patients: [],
    appointments: [],
    conversations: [],
    auditLogs: [
      {
        id: 'AUD-1',
        timestamp: new Date().toISOString(),
        actorRole: 'Admin',
        action: 'CLINIC_INITIALIZED',
        entityType: 'system',
        entityId: 'CLINIC',
        summary: 'Initialized clean production workspace (no demo records seeded).',
      },
    ],
    staffUsers: [],
  };
}

