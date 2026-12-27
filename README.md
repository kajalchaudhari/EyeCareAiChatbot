# EyeCare AI — Eye Clinic Management System

EyeCare AI is a modern, single-clinic ophthalmology management platform built with React, TypeScript, Tailwind CSS, Express (Node.js), and the Google Gemini API. It includes a unified Admin Console, Doctor Schedule Engine, 7-step Patient Appointment Portal, Gemini-powered Multilingual Chatbot (English, Hindi, Marathi), and a simulated DEMO WhatsApp Inbox prepared for Meta WhatsApp Cloud API integration.

> **Demo Notice:** All seeded records (5 doctors, 20 patients, 30 appointments, 10 conversations) are **fictional**. Role switching is strictly for previewing role-based UI flows and is **not** production authentication. Do not enter real patient medical records into the demo environment.

## 1. Project Structure

```text
├── server.ts                         # Express entry point (API + Vite dev middleware / static dist)
├── server/
│   ├── types.ts                      # Shared domain DTOs (clean migration boundary for Spring Boot)
│   ├── seedData.ts                   # Deterministic fictional demo dataset
│   ├── db.ts                         # Repository layer (server JSON store + slot engine + double-booking guard)
│   ├── data/store.json               # Auto-created demo persistence file across refreshes
│   ├── routes/api.ts                 # RESTful Express API with Zod validation
│   └── services/
│       ├── geminiService.ts          # Server-side @google/genai Interactions API + function calling
│       └── whatsappService.ts        # Modular Meta WhatsApp Cloud API adapter (DEMO mode by default)
├── src/
│   ├── App.tsx                       # Root state, RBAC demo role switcher & Admin/Portal toggle
│   ├── types.ts                      # Re-exported frontend DTOs
│   ├── services/apiClient.ts         # Typed HTTP API client (replaceable with Angular HttpClient)
│   ├── utils/format.ts               # Date, time, INR currency, working days, and CSV export helpers
│   └── components/
│       ├── Layout/                   # AdminShell (collapsible sidebar, search, notifications) & ToastProvider
│       ├── Shared/                   # DoctorAvatar, StatusText, Modal, Pagination
│       ├── Admin/                    # Dashboard, Patients, Doctors, Appointments, Schedules, Chatbot, WhatsApp Inbox, Reports, Settings
│       └── PatientPortal/            # Patient-facing website + 7-step BookingWizard + floating AI drawer
└── .env.example                      # Environment variable template (no real secrets)
```

## 2. Core Features

- **Admin Dashboard**: Live KPIs, weekly trend line chart, status bar chart, doctor availability list, recent appointments, recent enquiries, and quick actions.
- **Patient Management**: Search, language filter, pagination, add/edit/view history modal, validation, and CSV export.
- **Doctor Management**: 5 specialist cards, add/edit/profile modals, active/inactive toggle, and direct schedule jump.
- **Appointment Management**: List, Daily, Weekly, and Monthly calendar views; live slot validation preventing double-booking; rescheduling; status updates; cancellations immediately release time slots.
- **Doctor Schedules**: Configure working days, consultation hours, slot durations, lunch breaks, blocked slots, leave dates, and clinic holidays with a live slot calculator.
- **Patient Appointment Portal**: Hero landing page (`"Your Vision, Our Priority"`), Doctors, Services, 7-step online booking wizard, My Visits lookup/cancel, Contact enquiry form, and floating EyeCare AI drawer.
- **EyeCare AI Chatbot**: Server-side Gemini (`gemini-3.5-flash-lite`) via `@google/genai` Interactions API with live function calling against clinic data, English/Hindi/Marathi support, immediate emergency medical safety advisories, and explicit confirmation card before booking.
- **WhatsApp Inbox (DEMO)**: Simulated 3-pane inbox with search, status filtering, receptionist assignment, human takeover toggle, and honest Meta Cloud API readiness checklist.
- **Reports & Analytics**: Recharts Bar, Line, and Pie charts for daily/weekly/monthly trends, doctor-wise load, cancellations, registrations, booking source breakdown, and CSV export.
- **Clinic Settings**: Synchronizes clinic name, branding, address, hours, emergency contact, services, holidays, and appointment policies across all modules, plus a **Reset Demo Data** button.

## 3. Local Setup

```bash
npm install
cp .env.example .env
# Add your GEMINI_API_KEY in .env
npm run dev
```

The app runs on `http://localhost:3000`.

## 4. Environment Variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes (for AI chat) | Server-side Gemini API key (never exposed to browser) |
| `APP_URL` | Optional | Public URL of the hosted application |
| `WHATSAPP_ACCESS_TOKEN` | Future | Meta WhatsApp Cloud API permanent access token |
| `WHATSAPP_PHONE_NUMBER_ID` | Future | Meta WhatsApp Business phone number ID |
| `WHATSAPP_VERIFY_TOKEN` | Future | Webhook verification challenge token |
| `WHATSAPP_API_VERSION` | Optional | Meta Graph API version (defaults to `v21.0`) |
| `DATABASE_URL` / `MYSQL_*` | Future | Future MySQL connection configuration |

## 5. Migrating to MySQL / Angular + Spring Boot

1. **Database (MySQL)**: Replace `server/db.ts` implementations with parameterized MySQL queries (`mysql2/promise` or Drizzle/Prisma) using tables matching `server/types.ts`: `clinic_settings`, `consultation_services`, `clinic_holidays`, `doctors`, `doctor_blocked_slots`, `doctor_leave_dates`, `patients`, `appointments`, `conversations`, `conversation_messages`, and `audit_logs`. Add a unique index on `(doctor_id, appointment_date, appointment_time)` for active (non-cancelled) appointments.
2. **Backend (Spring Boot)**: Port each route in `server/routes/api.ts` directly to Spring Boot `@RestController` endpoints with Bean Validation (`@Valid`) and Spring Security JWT/OIDC authentication replacing the demo `x-demo-role` header.
3. **Frontend (Angular)**: Port `src/services/apiClient.ts` to an Angular injectable service (`HttpClient`) using the DTOs in `server/types.ts`, and map each module under `src/components/` to standalone Angular components.

## 6. Meta WhatsApp Cloud API Integration Requirements

- Meta Business Manager account and WhatsApp Cloud API app.
- Configured HTTPS webhook endpoint pointing to `/api/whatsapp/webhook` (GET verification handler already scaffolded).
- Server-side `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, and `WHATSAPP_VERIFY_TOKEN`.
- Approved WhatsApp message templates for appointment reminders outside the 24-hour customer care window.

## 7. Production Deployment Prerequisites

- Replace the demo role switcher with real authentication (e.g., Firebase Auth, OAuth/OIDC, or Spring Security) and server-side RBAC enforcement.
- Migrate persistence from `server/data/store.json` to MySQL or PostgreSQL with encrypted backups.
- Enforce HTTPS, CORS allowlists, rate limiting, and audit logging.
- Complete clinical compliance review for your jurisdiction before storing any real patient data.
