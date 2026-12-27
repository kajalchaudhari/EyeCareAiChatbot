import React, { useEffect, useRef, useState } from 'react';
import {
  Send,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  Globe,
  CalendarCheck,
} from 'lucide-react';
import type {
  BookingDraft,
  ChatLanguage,
  ChatMessagePayload,
  ClinicSettings,
} from '../../types.ts';
import { apiClient } from '../../services/apiClient.ts';
import { formatCurrency, formatReadableDate, formatTime12h, formatTimestamp } from '../../utils/format.ts';
import { useToast } from '../Layout/ToastProvider.tsx';

interface ChatbotViewProps {
  settings: ClinicSettings;
  onRefreshData: () => Promise<void>;
  compact?: boolean;
  onCloseCompact?: () => void;
}

const WELCOME_MESSAGES: Record<ChatLanguage, string> = {
  en: `Hello! Welcome to EyeCare AI.

I'm your virtual eye clinic assistant.

How can I help you today?

1. Book Appointment
2. Doctor Availability
3. Eye Care Services
4. Clinic Location
5. Talk to Receptionist`,
  hi: `नमस्ते! EyeCare AI में आपका स्वागत है।

मैं आपका वर्चुअल नेत्र क्लिनिक सहायक हूँ।

आज मैं आपकी क्या मदद कर सकता हूँ?

1. अपॉइंटमेंट बुक करें
2. डॉक्टर की उपलब्धता
3. नेत्र देखभाल सेवाएं
4. क्लिनिक का पता
5. रिसेप्शनिस्ट से बात करें`,
  mr: `नमस्कार! EyeCare AI मध्ये आपले स्वागत आहे.

मी तुमचा व्हर्च्युअल नेत्र क्लिनिक सहाय्यक आहे.

आज मी तुम्हाला कशी मदत करू शकतो?

1. अपॉइंटमेंट बुक करा
2. डॉक्टरांची उपलब्धता
3. नेत्र तपासणी सेवा
4. क्लिनिकचा पत्ता
5. रिसेप्शनिस्टशी बोला`,
};

const QUICK_REPLIES: Record<ChatLanguage, string[]> = {
  en: [
    'Book an appointment',
    'Doctor availability tomorrow',
    'Eye care services & fees',
    'Clinic location & hours',
    'Talk to receptionist',
  ],
  hi: [
    'अपॉइंटमेंट बुक करना है',
    'कल डॉक्टर की उपलब्धता',
    'सेवाएं और फीस',
    'क्लिनिक का समय और पता',
    'रिसेप्शनिस्ट से बात करें',
  ],
  mr: [
    'अपॉइंटमेंट बुक करायची आहे',
    'उद्या डॉक्टरांची उपलब्धता',
    'सेवा आणि शुल्क माहिती',
    'क्लिनिकची वेळ आणि पत्ता',
    'रिसेप्शनिस्टशी बोला',
  ],
};

function makeWelcome(lang: ChatLanguage): ChatMessagePayload {
  return {
    id: `welcome-${lang}-${Date.now()}`,
    role: 'assistant',
    content: WELCOME_MESSAGES[lang],
    timestamp: new Date().toISOString(),
    language: lang,
  };
}

export function ChatbotView({
  settings,
  onRefreshData,
  compact = false,
}: ChatbotViewProps) {
  const { showToast } = useToast();
  const [language, setLanguage] = useState<ChatLanguage>('en');
  const [messages, setMessages] = useState<ChatMessagePayload[]>([makeWelcome('en')]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [activeDraft, setActiveDraft] = useState<BookingDraft | null>(null);
  const [draftPatient, setDraftPatient] = useState({
    fullName: '',
    phone: '',
    email: '',
    dateOfBirth: '1990-01-01',
  });
  const [confirmingDraft, setConfirmingDraft] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, sending, activeDraft]);

  const handleLanguageChange = (lang: ChatLanguage) => {
    setLanguage(lang);
    if (messages.length === 1 && messages[0].id.startsWith('welcome-')) {
      setMessages([makeWelcome(lang)]);
    }
  };

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setErrorText('');
    setInput('');

    const userMsg: ChatMessagePayload = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
      language,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setSending(true);

    try {
      const apiHistory = messages
        .filter((m) => !m.id.startsWith('welcome-'))
        .map((m) => ({ role: m.role, content: m.content }));
      const res = await apiClient.sendChat({
        message: trimmed,
        language,
        history: apiHistory,
      });

      const botMsg: ChatMessagePayload = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: res.reply,
        timestamp: new Date().toISOString(),
        language,
        toolsUsed: res.toolsUsed,
        bookingDraft: res.bookingDraft,
        emergencyDetected: res.emergencyDetected,
      };
      setMessages((prev) => [...prev, botMsg]);
      if (res.bookingDraft) {
        setActiveDraft(res.bookingDraft);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach EyeCare AI.';
      setErrorText(msg);
    } finally {
      setSending(false);
    }
  };

  const handleConfirmDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDraft) return;
    setConfirmingDraft(true);
    try {
      const { appointment } = await apiClient.portalBook({
        doctorId: activeDraft.doctorId,
        consultationType: activeDraft.consultationType,
        date: activeDraft.date,
        time: activeDraft.time,
        fullName: draftPatient.fullName.trim(),
        phone: draftPatient.phone.trim(),
        email: draftPatient.email.trim(),
        dateOfBirth: draftPatient.dateOfBirth,
        bookingSource: 'Website',
      });
      await onRefreshData();
      setActiveDraft(null);
      setDraftPatient({ fullName: '', phone: '', email: '', dateOfBirth: '1990-01-01' });
      setMessages((prev) => [
        ...prev,
        {
          id: `conf-${Date.now()}`,
          role: 'assistant',
          content: `Your appointment is confirmed!\n\n• Appointment ID: ${appointment.id}\n• Doctor: ${activeDraft.doctorName}\n• Service: ${appointment.consultationType}\n• Date & Time: ${formatReadableDate(appointment.date)} at ${formatTime12h(appointment.time)}\n• Fee: ${formatCurrency(appointment.fee)}`,
          timestamp: new Date().toISOString(),
          language,
        },
      ]);
      showToast(`Booked ${appointment.id} successfully.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Slot could not be confirmed.', 'error');
    } finally {
      setConfirmingDraft(false);
    }
  };

  const clearChat = () => {
    setMessages([makeWelcome(language)]);
    setActiveDraft(null);
    setErrorText('');
  };

  return (
    <div className={compact ? 'flex flex-col h-full' : 'space-y-4 max-w-4xl'}>
      {!compact && (
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">AI Chatbot</h1>
            <p className="text-sm text-slate-500 mt-1">
              Grounded virtual receptionist powered by server-side Gemini API · Live clinic availability
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'en', label: 'EN' },
                  { id: 'hi', label: 'हिन्दी' },
                  { id: 'mr', label: 'मराठी' },
                ] as const
              ).map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => handleLanguageChange(l.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                    language === l.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={clearChat}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Safety Notice */}
      {!compact && (
        <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <p>
            Administrative assistant only — does not diagnose diseases, prescribe medications, or replace an ophthalmologist.
            For sudden vision loss, severe pain, chemical splashes, or serious eye injury, seek immediate emergency care ({settings.emergencyContact}).
          </p>
        </div>
      )}

      {/* Chat Container */}
      <div
        className={`bg-white rounded-xl border border-slate-200 flex flex-col overflow-hidden ${
          compact ? 'flex-1 border-0 rounded-none' : 'h-[600px]'
        }`}
      >
        {compact && (
          <div className="flex items-center justify-between px-4 py-2 border-b border-slate-100 bg-[#F8FAFC]">
            <div className="inline-flex items-center gap-1.5 text-xs text-slate-600">
              <Globe className="w-3.5 h-3.5" />
              <span>Language:</span>
              {(['en', 'hi', 'mr'] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => handleLanguageChange(l)}
                  className={`px-2 py-0.5 rounded text-xs font-medium ${
                    language === l ? 'bg-[#2563EB] text-white' : 'text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  {l === 'en' ? 'EN' : l === 'hi' ? 'HI' : 'MR'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={clearChat}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Reset
            </button>
          </div>
        )}

        {/* Messages */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-[#2563EB] text-white rounded-br-sm'
                    : m.emergencyDetected
                    ? 'bg-rose-50 border border-rose-200 text-rose-950 rounded-bl-sm'
                    : 'bg-[#F8FAFC] border border-slate-200 text-slate-800 rounded-bl-sm'
                }`}
              >
                {m.emergencyDetected && (
                  <p className="text-xs font-semibold text-rose-700 mb-1.5 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" />
                    Urgent Eye Care Advisory
                  </p>
                )}
                {m.content}
              </div>
              <div className="flex items-center gap-2 mt-1 px-1 text-[11px] text-slate-400">
                <span className="tabular-nums">{formatTimestamp(m.timestamp)}</span>
                {m.toolsUsed && m.toolsUsed.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Verified via live clinic data</span>
                  </>
                )}
              </div>
            </div>
          ))}

          {sending && (
            <div className="flex items-start">
              <div className="px-4 py-3 rounded-2xl rounded-bl-sm bg-[#F8FAFC] border border-slate-200 text-xs text-slate-500">
                Checking clinic schedule and preparing reply...
              </div>
            </div>
          )}

          {/* Confirmation Card for AI Booking Draft */}
          {activeDraft && (
            <form
              onSubmit={handleConfirmDraft}
              className="rounded-xl border border-[#2563EB]/30 bg-[#2563EB]/5 p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#1E293B] flex items-center gap-1.5">
                  <CalendarCheck className="w-4 h-4 text-[#2563EB]" />
                  Confirm Appointment Draft (Not Yet Booked)
                </p>
                <button
                  type="button"
                  onClick={() => setActiveDraft(null)}
                  className="text-xs text-slate-500 hover:text-slate-800"
                >
                  Dismiss
                </button>
              </div>
              <p className="text-xs text-slate-700">
                {activeDraft.doctorName} · {activeDraft.consultationType} ·{' '}
                {formatReadableDate(activeDraft.date)} at {formatTime12h(activeDraft.time)} ·{' '}
                {formatCurrency(activeDraft.fee)}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  placeholder="Patient full name"
                  value={draftPatient.fullName}
                  onChange={(e) => setDraftPatient({ ...draftPatient, fullName: e.target.value })}
                  className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs"
                />
                <input
                  type="tel"
                  required
                  placeholder="Phone number"
                  value={draftPatient.phone}
                  onChange={(e) => setDraftPatient({ ...draftPatient, phone: e.target.value })}
                  className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs"
                />
                <input
                  type="email"
                  required
                  placeholder="Email address"
                  value={draftPatient.email}
                  onChange={(e) => setDraftPatient({ ...draftPatient, email: e.target.value })}
                  className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs"
                />
                <input
                  type="date"
                  required
                  value={draftPatient.dateOfBirth}
                  onChange={(e) => setDraftPatient({ ...draftPatient, dateOfBirth: e.target.value })}
                  className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={confirmingDraft}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium disabled:opacity-60"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {confirmingDraft ? 'Booking...' : 'Confirm & Book Slot'}
              </button>
            </form>
          )}

          {errorText && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800">
              {errorText}
            </div>
          )}
        </div>

        {/* Quick Replies */}
        <div className="px-4 py-2.5 border-t border-slate-100 bg-[#F8FAFC] flex gap-1.5 overflow-x-auto">
          {QUICK_REPLIES[language].map((qr) => (
            <button
              key={qr}
              type="button"
              disabled={sending}
              onClick={() => sendMessage(qr)}
              className="px-3 py-1.5 rounded-md bg-white border border-slate-200 hover:border-[#2563EB] text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
            >
              {qr}
            </button>
          ))}
        </div>

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="p-3 border-t border-slate-200 bg-white flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              language === 'hi'
                ? 'डॉक्टर, अपॉइंटमेंट या क्लिनिक के बारे में पूछें...'
                : language === 'mr'
                ? 'डॉक्टर, अपॉइंटमेंट किंवा क्लिनिकबद्दल विचारा...'
                : 'Ask about doctors, open slots, fees, or services...'
            }
            className="flex-1 h-10 px-3.5 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            aria-label="Send message"
            className="h-10 px-4 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50 shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
