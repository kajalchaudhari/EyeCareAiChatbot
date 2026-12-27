import {
  CheckCircle2,
  Clock,
  XCircle,
  UserX,
  CalendarCheck,
  AlertCircle,
  PauseCircle,
} from 'lucide-react';
import type { AppointmentStatus, ConversationStatus, Doctor } from '../../types.ts';

export function AppointmentStatusText({ status }: { status: AppointmentStatus }) {
  switch (status) {
    case 'Confirmed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2563EB] whitespace-nowrap">
          <CalendarCheck className="w-3.5 h-3.5 shrink-0" />
          Confirmed
        </span>
      );
    case 'Completed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          Completed
        </span>
      );
    case 'Pending':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          Pending
        </span>
      );
    case 'Cancelled':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0" />
          Cancelled
        </span>
      );
    case 'No Show':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
          <UserX className="w-3.5 h-3.5 shrink-0" />
          No Show
        </span>
      );
  }
}

export function DoctorAvailabilityText({
  status,
  active,
}: {
  status: Doctor['availabilityStatus'];
  active: boolean;
}) {
  if (!active || status === 'Inactive') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 whitespace-nowrap">
        <PauseCircle className="w-3.5 h-3.5 shrink-0" />
        Inactive
      </span>
    );
  }
  if (status === 'On Leave') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        On Leave
      </span>
    );
  }
  if (status === 'In Surgery') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2563EB] whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        In Surgery
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
      Available
    </span>
  );
}

export function ConversationStatusText({ status }: { status: ConversationStatus }) {
  const map: Record<ConversationStatus, string> = {
    Open: 'text-[#2563EB]',
    Pending: 'text-amber-700',
    Assigned: 'text-[#0D9488]',
    Resolved: 'text-emerald-700',
  };
  return <span className={`text-xs font-medium whitespace-nowrap ${map[status]}`}>{status}</span>;
}
