import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Send,
  UserCheck,
  ShieldAlert,
  Phone,
  Mail,
  Info,
  MessageSquarePlus,
  RefreshCw,
} from 'lucide-react';
import type {
  ConversationStatus,
  WhatsAppConversation,
  WhatsAppIntegrationStatus,
} from '../../types.ts';
import { apiClient } from '../../services/apiClient.ts';
import { formatRelativeTime, formatTimestamp } from '../../utils/format.ts';
import { ConversationStatusText } from '../Shared/StatusText.tsx';
import { Modal } from '../Shared/Modal.tsx';
import { useToast } from '../Layout/ToastProvider.tsx';

interface WhatsAppInboxViewProps {
  conversations: WhatsAppConversation[];
  whatsappStatus: WhatsAppIntegrationStatus;
  onRefresh: () => Promise<void>;
}

const STAFF_OPTIONS = ['Unassigned', 'Ananya (Reception)', 'Rohit (Front Desk)', 'Dr. On Duty'];

export function WhatsAppInboxView({
  conversations,
  whatsappStatus,
  onRefresh,
}: WhatsAppInboxViewProps) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ConversationStatus>('all');
  const [selectedId, setSelectedId] = useState<string>(conversations[0]?.id || '');
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [checkingLive, setCheckingLive] = useState(false);
  const [liveResult, setLiveResult] = useState<{
    connected: boolean;
    displayPhoneNumber?: string;
    verifiedName?: string;
    error?: string;
  } | null>(null);
  const [testModalOpen, setTestModalOpen] = useState(false);
  const [testPhone, setTestPhone] = useState('');
  const [testName, setTestName] = useState('');
  const [testMode, setTestMode] = useState<'template' | 'text'>('template');
  const [testText, setTestText] = useState('Hello from EyeCare AI Clinic! This is a test message.');
  const [sendingTest, setSendingTest] = useState(false);
  const [testError, setTestError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  // Poll every 8s while inbox is open so incoming webhook messages appear automatically
  useEffect(() => {
    const timer = window.setInterval(() => {
      void onRefresh();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [onRefresh]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...conversations]
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
      .filter((c) => {
        const matchesStatus = statusFilter === 'all' || c.status === statusFilter;
        const matchesQ =
          !q ||
          c.contactName.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.messages.some((m) => m.text.toLowerCase().includes(q));
        return matchesStatus && matchesQ;
      });
  }, [conversations, search, statusFilter]);

  const active =
    conversations.find((c) => c.id === selectedId) || filtered[0] || conversations[0] || null;

  const updateField = async (
    id: string,
    payload: Partial<Pick<WhatsAppConversation, 'status' | 'assignedTo' | 'humanTakeover' | 'unreadCount'>>,
    toastMsg?: string
  ) => {
    try {
      await apiClient.updateConversation(id, payload);
      await onRefresh();
      if (toastMsg) showToast(toastMsg);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update conversation.', 'error');
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active || !replyText.trim() || sending) return;
    setSending(true);
    try {
      const res = await apiClient.sendConversationMessage(active.id, {
        text: replyText.trim(),
        sender: 'staff',
        senderName: active.assignedTo !== 'Unassigned' ? active.assignedTo : 'Receptionist',
      });
      await onRefresh();
      setReplyText('');
      showToast(res.deliveryNote, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to send reply.', 'error');
    } finally {
      setSending(false);
    }
  };

  const simulateIncoming = async () => {
    if (!active) return;
    try {
      await apiClient.sendConversationMessage(active.id, {
        text: 'Thank you! Please share the parking directions and confirm if I should bring old glasses.',
        sender: 'patient',
        senderName: active.contactName,
      });
      await onRefresh();
      showToast('Simulated incoming patient message (DEMO).', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Simulation failed.', 'error');
    }
  };

  const handleVerifyLive = async () => {
    setCheckingLive(true);
    setLiveResult(null);
    try {
      const res = await apiClient.verifyWhatsAppLive();
      setLiveResult(res);
      showToast(
        res.connected
          ? `Verified with Meta Cloud API (${res.displayPhoneNumber || res.verifiedName || 'Connected'})!`
          : res.error || 'Could not verify Meta connection.',
        res.connected ? 'success' : 'error'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach Meta Graph API.';
      setLiveResult({ connected: false, error: msg });
      showToast(msg, 'error');
    } finally {
      setCheckingLive(false);
    }
  };

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setTestError('');
    if (!testPhone.trim()) {
      setTestError('Enter a WhatsApp number with country code (e.g. +9198XXXXXXXX).');
      return;
    }
    setSendingTest(true);
    try {
      const res = await apiClient.sendWhatsAppTest({
        phone: testPhone.trim(),
        contactName: testName.trim() || undefined,
        mode: testMode,
        text: testMode === 'text' ? testText.trim() : undefined,
      });
      await onRefresh();
      setSelectedId(res.conversation.id);
      setTestModalOpen(false);
      showToast(res.note, res.delivered ? 'success' : 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to send test message.';
      setTestError(msg);
      showToast(msg, 'error');
    } finally {
      setSendingTest(false);
    }
  };

  const isLiveVerified = Boolean(liveResult?.connected || whatsappStatus.connected);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">WhatsApp Inbox</h1>
          <p className="text-sm text-slate-500 mt-1">
            {isLiveVerified
              ? 'Meta WhatsApp Cloud API verified · Incoming webhook ready'
              : 'DEMO mode · Simulated conversations prepared for Meta WhatsApp Cloud API'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            disabled={checkingLive}
            onClick={handleVerifyLive}
            className="px-3.5 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium whitespace-nowrap disabled:opacity-50"
          >
            {checkingLive ? 'Checking...' : 'Test Live Connection'}
          </button>
          <button
            type="button"
            onClick={() => {
              setTestError('');
              setTestModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-medium whitespace-nowrap"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            Send Test Message
          </button>
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={simulateIncoming}
            disabled={!active}
            className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap disabled:opacity-50"
          >
            Simulate Incoming Reply (Demo)
          </button>
        </div>
      </div>

      {/* Honest Integration Banner */}
      <div
        className={`flex items-start gap-2.5 px-4 py-3 rounded-xl border text-xs ${
          isLiveVerified
            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
            : 'bg-slate-100 border-slate-200 text-slate-700'
        }`}
      >
        <Info className={`w-4 h-4 shrink-0 mt-0.5 ${isLiveVerified ? 'text-emerald-600' : 'text-[#2563EB]'}`} />
        <div>
          <span className="font-semibold text-slate-900">
            Status:{' '}
            {isLiveVerified
              ? `Connected (${liveResult?.displayPhoneNumber || liveResult?.verifiedName || 'Meta Cloud API'})`
              : whatsappStatus.mode === 'LIVE'
              ? 'Credentials Detected — Click "Test Live Connection"'
              : 'Not Connected (DEMO Simulation Active)'}
          </span>{' '}
          — {liveResult?.error ? liveResult.error : whatsappStatus.message}
        </div>
      </div>

      {/* 3-pane Inbox */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[580px]">
        {/* Left: Conversation List */}
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col max-h-[580px]">
          <div className="p-3 border-b border-slate-200 space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search conversations..."
                className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#F8FAFC] border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
              />
            </div>
            <div className="flex gap-1 overflow-x-auto">
              {(['all', 'Open', 'Pending', 'Assigned', 'Resolved'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(s)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap ${
                    statusFilter === s
                      ? 'bg-[#2563EB]/10 text-[#2563EB]'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {s === 'all' ? 'All' : s}
                </button>
              ))}
            </div>
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <p className="p-6 text-xs text-slate-500 text-center">No matching conversations.</p>
            ) : (
              filtered.map((conv) => {
                const last = conv.messages[conv.messages.length - 1];
                const isSelected = active?.id === conv.id;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(conv.id);
                      if (conv.unreadCount > 0) {
                        void updateField(conv.id, { unreadCount: 0 });
                      }
                    }}
                    className={`w-full p-3.5 text-left transition-colors ${
                      isSelected ? 'bg-[#2563EB]/5' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 truncate">
                        {conv.contactName}
                      </span>
                      <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                        {formatRelativeTime(conv.lastMessageAt)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 truncate mt-1">{last?.text || ''}</p>
                    <div className="flex items-center justify-between gap-2 mt-1.5 text-[11px]">
                      <div className="flex items-center gap-1.5 text-slate-500">
                        <ConversationStatusText status={conv.status} />
                        {conv.humanTakeover && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-slate-700 font-medium">Human active</span>
                          </>
                        )}
                      </div>
                      {conv.unreadCount > 0 && (
                        <span className="font-mono font-semibold text-[#2563EB] tabular-nums">
                          {conv.unreadCount} new
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Middle: Messages */}
        <div className="lg:col-span-5 flex flex-col border-b lg:border-b-0 lg:border-r border-slate-200 max-h-[580px]">
          {active ? (
            <>
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {active.contactName}
                  </p>
                  <p className="text-[11px] text-slate-500 font-mono truncate">
                    {active.phone} · {active.tags.includes('Live WhatsApp') ? 'Live WhatsApp' : 'DEMO Thread'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateField(
                      active.id,
                      {
                        humanTakeover: !active.humanTakeover,
                        status: !active.humanTakeover ? 'Assigned' : 'Open',
                      },
                      !active.humanTakeover
                        ? 'Human takeover enabled — automated replies paused.'
                        : 'Returned thread to automated assistant preview.'
                    )
                  }
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                    active.humanTakeover
                      ? 'bg-[#14B8A6]/10 border-[#14B8A6]/40 text-[#0D9488]'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  {active.humanTakeover ? 'Human Active' : 'Take Over'}
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F8FAFC]">
                {active.messages.map((m) => {
                  const isInbound = m.sender === 'patient';
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${isInbound ? 'items-start' : 'items-end'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                          isInbound
                            ? 'bg-white border border-slate-200 text-slate-800 rounded-bl-sm'
                            : m.sender === 'bot'
                            ? 'bg-[#14B8A6]/15 border border-[#14B8A6]/30 text-slate-900 rounded-br-sm'
                            : 'bg-[#2563EB] text-white rounded-br-sm'
                        }`}
                      >
                        <p className="whitespace-pre-wrap">{m.text}</p>
                      </div>
                      <span className="text-[10px] text-slate-400 mt-1 px-1 tabular-nums">
                        {m.senderName} · {formatTimestamp(m.timestamp)}
                      </span>
                    </div>
                  );
                })}
              </div>

              <form onSubmit={handleSend} className="p-3 border-t border-slate-200 bg-white flex gap-2">
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={
                    whatsappStatus.mode === 'LIVE' && active.tags.includes('Live WhatsApp')
                      ? 'Reply via Meta WhatsApp Cloud API...'
                      : 'Write a receptionist reply...'
                  }
                  className="flex-1 h-9 px-3 rounded-lg bg-[#F8FAFC] border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
                />
                <button
                  type="submit"
                  disabled={sending || !replyText.trim()}
                  className="h-9 px-3.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-500 p-6">
              Select a conversation to view messages.
            </div>
          )}
        </div>

        {/* Right: Contact Details & Controls */}
        <div className="lg:col-span-3 p-4 space-y-5 bg-white">
          {active ? (
            <>
              <div>
                <h2 className="text-xs font-semibold text-slate-900 mb-2">Contact Details</h2>
                <p className="text-sm font-semibold text-slate-900">{active.contactName}</p>
                <div className="mt-2 space-y-1.5 text-xs text-slate-600">
                  <p className="flex items-center gap-2 font-mono">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    {active.phone}
                  </p>
                  {active.email && (
                    <p className="flex items-center gap-2 truncate">
                      <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{active.email}</span>
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-3 pt-4 border-t border-slate-100">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Conversation Status
                  </label>
                  <select
                    value={active.status}
                    onChange={(e) =>
                      updateField(active.id, { status: e.target.value as ConversationStatus }, 'Status updated.')
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
                  >
                    <option value="Open">Open</option>
                    <option value="Pending">Pending</option>
                    <option value="Assigned">Assigned</option>
                    <option value="Resolved">Resolved</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Assign to Receptionist
                  </label>
                  <select
                    value={active.assignedTo}
                    onChange={(e) =>
                      updateField(
                        active.id,
                        { assignedTo: e.target.value, status: e.target.value === 'Unassigned' ? 'Pending' : 'Assigned' },
                        `Assigned to ${e.target.value}.`
                      )
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
                  >
                    {STAFF_OPTIONS.map((staff) => (
                      <option key={staff} value={staff}>
                        {staff}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 space-y-2 text-[11px] text-slate-500">
                <p className="font-semibold text-slate-800 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-slate-400" />
                  Cloud API Readiness
                </p>
                <p>Access token: {whatsappStatus.accessTokenConfigured ? 'Configured' : 'Missing'}</p>
                <p>Phone number ID: {whatsappStatus.phoneNumberIdConfigured ? 'Configured' : 'Missing'}</p>
                <p>Webhook verify token: {whatsappStatus.verifyTokenConfigured ? 'Configured' : 'Missing'}</p>
                <p>Webhook signature secret: {whatsappStatus.appSecretConfigured ? 'Configured' : 'Not set'}</p>
                {whatsappStatus.templatesConfigured && (
                  <p>
                    Utility templates:{' '}
                    {Object.values(whatsappStatus.templatesConfigured).filter(Boolean).length}/4 configured
                  </p>
                )}
                <p>Topics: {active.tags.join(' · ')}</p>
              </div>
            </>
          ) : null}
        </div>
      </div>

      <Modal
        open={testModalOpen}
        onClose={() => setTestModalOpen(false)}
        title="Send Test WhatsApp Message"
        subtitle="Send to a recipient number added in Meta's Step 1. Try it out screen."
        maxWidth="md"
      >
        <form onSubmit={handleSendTest} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Recipient WhatsApp Number (with country code)
            </label>
            <input
              type="tel"
              required
              value={testPhone}
              onChange={(e) => setTestPhone(e.target.value)}
              placeholder="+9198XXXXXXXX"
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Contact Name (optional)
            </label>
            <input
              type="text"
              value={testName}
              onChange={(e) => setTestName(e.target.value)}
              placeholder="My Test Phone"
              className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700">Message Type</label>
            <div className="grid grid-cols-1 gap-2">
              <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
                <input
                  type="radio"
                  name="testMode"
                  checked={testMode === 'template'}
                  onChange={() => setTestMode('template')}
                  className="mt-0.5"
                />
                <div className="text-xs">
                  <p className="font-semibold text-slate-900">Meta &quot;hello_world&quot; template (Recommended)</p>
                  <p className="text-slate-500 mt-0.5">
                    Works immediately even before you reply to the test number.
                  </p>
                </div>
              </label>
              <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
                <input
                  type="radio"
                  name="testMode"
                  checked={testMode === 'text'}
                  onChange={() => setTestMode('text')}
                  className="mt-0.5"
                />
                <div className="text-xs">
                  <p className="font-semibold text-slate-900">Custom text message</p>
                  <p className="text-slate-500 mt-0.5">
                    Requires an open 24-hour window (send a WhatsApp message to the test number first).
                  </p>
                </div>
              </label>
            </div>
          </div>

          {testMode === 'text' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Message Text</label>
              <textarea
                rows={3}
                value={testText}
                onChange={(e) => setTestText(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
              />
            </div>
          )}

          {testError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {testError}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setTestModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sendingTest}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-medium disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {sendingTest ? 'Sending...' : 'Send via WhatsApp'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
