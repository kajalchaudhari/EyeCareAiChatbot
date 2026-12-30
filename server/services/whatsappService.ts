import crypto from 'crypto';
import type { WhatsAppIntegrationStatus } from '../types.ts';

/**
 * Modular Meta WhatsApp Cloud API adapter.
 * Credentials are read exclusively from server-side environment variables.
 * Runs transparently in DEMO mode until real tokens are configured and verified.
 */
export function getWhatsAppTemplateConfig() {
  return {
    languageCode: process.env.WHATSAPP_TEMPLATE_LANG?.trim() || 'en',
    confirmed: process.env.WHATSAPP_TEMPLATE_CONFIRMED?.trim() || '',
    rescheduled: process.env.WHATSAPP_TEMPLATE_RESCHEDULED?.trim() || '',
    cancelled: process.env.WHATSAPP_TEMPLATE_CANCELLED?.trim() || '',
    reminder: process.env.WHATSAPP_TEMPLATE_REMINDER?.trim() || '',
  };
}

export function getWhatsAppStatus(): WhatsAppIntegrationStatus {
  const accessTokenConfigured = Boolean(process.env.WHATSAPP_ACCESS_TOKEN?.trim());
  const phoneNumberIdConfigured = Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID?.trim());
  const verifyTokenConfigured = Boolean(process.env.WHATSAPP_VERIFY_TOKEN?.trim());
  const appSecretConfigured = Boolean(process.env.WHATSAPP_APP_SECRET?.trim());
  const templates = getWhatsAppTemplateConfig();
  const apiVersion = process.env.WHATSAPP_API_VERSION?.trim() || 'v25.0';
  const configured = accessTokenConfigured && phoneNumberIdConfigured;

  return {
    connected: false,
    mode: configured ? 'LIVE' : 'DEMO',
    provider: 'Meta WhatsApp Cloud API',
    phoneNumberIdConfigured,
    accessTokenConfigured,
    verifyTokenConfigured,
    appSecretConfigured,
    templatesConfigured: {
      confirmed: Boolean(templates.confirmed),
      rescheduled: Boolean(templates.rescheduled),
      cancelled: Boolean(templates.cancelled),
      reminder: Boolean(templates.reminder),
    },
    apiVersion,
    message: configured
      ? 'Credentials detected on server. Use "Test Live Connection" to verify with Meta Graph API.'
      : 'Simulated DEMO inbox active. Add WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, and WHATSAPP_VERIFY_TOKEN in Settings > Secrets to connect Meta WhatsApp Cloud API.',
  };
}

export async function checkWhatsAppLiveConnection(): Promise<{
  connected: boolean;
  displayPhoneNumber?: string;
  verifiedName?: string;
  apiVersion: string;
  error?: string;
}> {
  const status = getWhatsAppStatus();
  if (!status.accessTokenConfigured || !status.phoneNumberIdConfigured) {
    return {
      connected: false,
      apiVersion: status.apiVersion,
      error: 'WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID must be configured in Settings > Secrets first.',
    };
  }

  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID!.trim();
  const token = process.env.WHATSAPP_ACCESS_TOKEN!.trim();
  const url = `https://graph.facebook.com/${status.apiVersion}/${encodeURIComponent(
    phoneNumberId
  )}?fields=display_phone_number,verified_name`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) {
    const errText = await res.text();
    return {
      connected: false,
      apiVersion: status.apiVersion,
      error: `Meta Graph API returned ${res.status}: ${errText.slice(0, 220)}`,
    };
  }

  const data = (await res.json()) as { display_phone_number?: string; verified_name?: string };
  return {
    connected: true,
    apiVersion: status.apiVersion,
    displayPhoneNumber: data.display_phone_number,
    verifiedName: data.verified_name,
  };
}

export async function sendWhatsAppTextMessage(toPhone: string, text: string): Promise<{
  mode: 'DEMO' | 'LIVE';
  delivered: boolean;
  providerMessageId?: string;
  note: string;
}> {
  const status = getWhatsAppStatus();
  if (!status.accessTokenConfigured || !status.phoneNumberIdConfigured) {
    return {
      mode: 'DEMO',
      delivered: false,
      note: 'Stored locally in DEMO inbox. No external WhatsApp message was sent.',
    };
  }

  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID!.trim();
  const token = process.env.WHATSAPP_ACCESS_TOKEN!.trim();
  const url = `https://graph.facebook.com/${status.apiVersion}/${encodeURIComponent(
    phoneNumberId
  )}/messages`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: toPhone.replace(/[^\d]/g, ''),
      type: 'text',
      text: { body: text },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`WhatsApp Cloud API error (${res.status}): ${errText.slice(0, 220)}`);
  }

  const data = (await res.json()) as { messages?: Array<{ id?: string }> };
  return {
    mode: 'LIVE',
    delivered: true,
    providerMessageId: data.messages?.[0]?.id,
    note: 'Message dispatched via Meta WhatsApp Cloud API.',
  };
}

export async function sendWhatsAppTemplateMessage(
  toPhone: string,
  templateName = 'hello_world',
  languageCode = 'en_US',
  bodyParameters?: string[]
): Promise<{
  mode: 'DEMO' | 'LIVE';
  delivered: boolean;
  providerMessageId?: string;
  note: string;
}> {
  const status = getWhatsAppStatus();
  if (!status.accessTokenConfigured || !status.phoneNumberIdConfigured) {
    return {
      mode: 'DEMO',
      delivered: false,
      note: 'Stored locally in DEMO inbox. Add WhatsApp secrets in Settings > Secrets to send live templates.',
    };
  }

  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID!.trim();
  const token = process.env.WHATSAPP_ACCESS_TOKEN!.trim();
  const url = `https://graph.facebook.com/${status.apiVersion}/${encodeURIComponent(
    phoneNumberId
  )}/messages`;

  const templatePayload: Record<string, unknown> = {
    name: templateName,
    language: { code: languageCode },
  };
  if (bodyParameters && bodyParameters.length > 0) {
    templatePayload.components = [
      {
        type: 'body',
        parameters: bodyParameters.map((val) => ({
          type: 'text',
          text: String(val).slice(0, 120),
        })),
      },
    ];
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: toPhone.replace(/[^\d]/g, ''),
      type: 'template',
      template: templatePayload,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`WhatsApp Cloud API error (${res.status}): ${errText.slice(0, 260)}`);
  }

  const data = (await res.json()) as { messages?: Array<{ id?: string }> };
  return {
    mode: 'LIVE',
    delivered: true,
    providerMessageId: data.messages?.[0]?.id,
    note: `Template "${templateName}" sent via Meta WhatsApp Cloud API.`,
  };
}

export type AppointmentNotificationKind = 'confirmed' | 'rescheduled' | 'cancelled' | 'reminder';

/**
 * Dispatches an appointment alert using an approved Meta Utility template when configured
 * (required outside the 24-hour customer service window), falling back to free-form text
 * when no template env var is set or template delivery fails inside a test window.
 */
export async function sendAppointmentWhatsAppNotification(params: {
  kind: AppointmentNotificationKind;
  toPhone: string;
  patientName: string;
  appointmentId: string;
  doctorName: string;
  date: string;
  time: string;
  clinicName: string;
  fallbackText: string;
}): Promise<{
  mode: 'DEMO' | 'LIVE';
  delivered: boolean;
  usedTemplate: boolean;
  providerMessageId?: string;
  note: string;
}> {
  const status = getWhatsAppStatus();
  if (status.mode !== 'LIVE') {
    return {
      mode: 'DEMO',
      delivered: false,
      usedTemplate: false,
      note: 'Notification logged in DEMO WhatsApp Inbox.',
    };
  }

  const templates = getWhatsAppTemplateConfig();
  const templateName = templates[params.kind];
  const bodyParams = [
    params.patientName,
    params.appointmentId,
    params.doctorName,
    params.date,
    params.time,
    params.clinicName,
  ];

  if (templateName) {
    try {
      const sent = await sendWhatsAppTemplateMessage(
        params.toPhone,
        templateName,
        templates.languageCode,
        bodyParams
      );
      return {
        ...sent,
        usedTemplate: true,
      };
    } catch (err) {
      console.warn(
        `[WhatsApp template] "${templateName}" failed, falling back to text:`,
        err instanceof Error ? err.message : err
      );
    }
  }

  const textResult = await sendWhatsAppTextMessage(params.toPhone, params.fallbackText);
  return {
    ...textResult,
    usedTemplate: false,
  };
}

export async function sendWhatsAppInteractiveButtons(params: {
  toPhone: string;
  headerText?: string;
  bodyText: string;
  footerText?: string;
  buttons: Array<{ id: string; title: string }>;
}): Promise<{
  mode: 'DEMO' | 'LIVE';
  delivered: boolean;
  providerMessageId?: string;
  note: string;
}> {
  const status = getWhatsAppStatus();
  if (!status.accessTokenConfigured || !status.phoneNumberIdConfigured) {
    return {
      mode: 'DEMO',
      delivered: false,
      note: 'Stored locally in DEMO inbox. Add WhatsApp secrets to send interactive buttons.',
    };
  }

  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID!.trim();
  const token = process.env.WHATSAPP_ACCESS_TOKEN!.trim();
  const url = `https://graph.facebook.com/${status.apiVersion}/${encodeURIComponent(
    phoneNumberId
  )}/messages`;

  const interactive: Record<string, unknown> = {
    type: 'button',
    body: { text: params.bodyText.slice(0, 1024) },
    action: {
      buttons: params.buttons.slice(0, 3).map((b) => ({
        type: 'reply',
        reply: {
          id: b.id,
          title: b.title.slice(0, 20),
        },
      })),
    },
  };
  if (params.headerText) {
    interactive.header = { type: 'text', text: params.headerText.slice(0, 60) };
  }
  if (params.footerText) {
    interactive.footer = { text: params.footerText.slice(0, 60) };
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: params.toPhone.replace(/[^\d]/g, ''),
      type: 'interactive',
      interactive,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`WhatsApp interactive error (${res.status}): ${errText.slice(0, 260)}`);
  }

  const data = (await res.json()) as { messages?: Array<{ id?: string }> };
  return {
    mode: 'LIVE',
    delivered: true,
    providerMessageId: data.messages?.[0]?.id,
    note: 'Interactive confirmation card sent via Meta WhatsApp Cloud API.',
  };
}

export function verifyWebhookSignature(mode?: string, token?: string, challenge?: string): string | null {
  const expected = process.env.WHATSAPP_VERIFY_TOKEN?.trim();
  if (!expected) return null;
  if (mode === 'subscribe' && token === expected && challenge) {
    return challenge;
  }
  return null;
}

/**
 * Verifies Meta's X-Hub-Signature-256 header when WHATSAPP_APP_SECRET is set.
 * Returns true if the signature matches (or if app secret is not configured yet).
 */
export function verifyMetaPayloadSignature(rawBody?: Buffer, signatureHeader?: string): boolean {
  const appSecret = process.env.WHATSAPP_APP_SECRET?.trim();
  if (!appSecret) return true;
  if (!rawBody || !signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return false;
  }
  const expectedHex = crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  const providedHex = signatureHeader.slice('sha256='.length);
  const a = Buffer.from(expectedHex, 'hex');
  const b = Buffer.from(providedHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
