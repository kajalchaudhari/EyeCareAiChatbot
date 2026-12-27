import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { Download } from 'lucide-react';
import type { Appointment, Doctor, Patient } from '../../types.ts';
import { addDaysISO, exportToCsv, formatCurrency, formatShortDate, getTodayISO } from '../../utils/format.ts';
import { useToast } from '../Layout/ToastProvider.tsx';

interface ReportsViewProps {
  doctors: Doctor[];
  patients: Patient[];
  appointments: Appointment[];
}

const PIE_COLORS = ['#2563EB', '#14B8A6', '#64748B', '#F59E0B'];

export function ReportsView({ doctors, patients, appointments }: ReportsViewProps) {
  const { showToast } = useToast();
  const [range, setRange] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const today = getTodayISO();

  const summary = useMemo(() => {
    const total = appointments.length;
    const completed = appointments.filter((a) => a.status === 'Completed').length;
    const cancelled = appointments.filter((a) => a.status === 'Cancelled').length;
    const estRevenue = appointments
      .filter((a) => a.status === 'Completed' || a.status === 'Confirmed')
      .reduce((sum, a) => sum + a.fee, 0);
    const cancelRate = total > 0 ? ((cancelled / total) * 100).toFixed(1) : '0.0';
    return { total, completed, cancelled, cancelRate, estRevenue };
  }, [appointments]);

  const timeSeriesData = useMemo(() => {
    if (range === 'daily') {
      return Array.from({ length: 7 }, (_, i) => {
        const d = addDaysISO(today, i - 6);
        const list = appointments.filter((a) => a.date === d);
        return {
          label: formatShortDate(d),
          appointments: list.length,
          cancellations: list.filter((a) => a.status === 'Cancelled').length,
        };
      });
    }
    if (range === 'weekly') {
      return [3, 2, 1, 0].map((wAgo) => {
        const start = addDaysISO(today, -(wAgo * 7 + 6));
        const end = addDaysISO(today, -wAgo * 7);
        const list = appointments.filter((a) => a.date >= start && a.date <= end);
        return {
          label: wAgo === 0 ? 'This Week' : `${wAgo}w ago`,
          appointments: list.length,
          cancellations: list.filter((a) => a.status === 'Cancelled').length,
        };
      });
    }
    // monthly buckets by YYYY-MM
    const map = new Map<string, { label: string; appointments: number; cancellations: number }>();
    for (const a of appointments) {
      const ym = a.date.slice(0, 7);
      const curr = map.get(ym) || { label: ym, appointments: 0, cancellations: 0 };
      curr.appointments += 1;
      if (a.status === 'Cancelled') curr.cancellations += 1;
      map.set(ym, curr);
    }
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [appointments, range, today]);

  const doctorWise = useMemo(() => {
    return doctors.map((d) => ({
      name: d.fullName.replace(/^Dr\.\s*/, ''),
      total: appointments.filter((a) => a.doctorId === d.id).length,
      cancelled: appointments.filter((a) => a.doctorId === d.id && a.status === 'Cancelled').length,
    }));
  }, [doctors, appointments]);

  const sourceData = useMemo(() => {
    const sources: Appointment['bookingSource'][] = ['Website', 'WhatsApp', 'Receptionist'];
    return sources.map((s) => ({
      name: s,
      value: appointments.filter((a) => a.bookingSource === s).length,
    }));
  }, [appointments]);

  const registrationSeries = useMemo(() => {
    const buckets = [3, 2, 1, 0].map((idx) => {
      const end = addDaysISO(today, -idx * 30);
      const start = addDaysISO(end, -29);
      return {
        label: formatShortDate(end),
        registrations: patients.filter((p) => p.registrationDate >= start && p.registrationDate <= end).length,
      };
    });
    return buckets;
  }, [patients, today]);

  const handleExport = () => {
    exportToCsv(
      'eyecare-ai-appointments-report.csv',
      appointments.map((a) => ({
        'Appointment ID': a.id,
        Date: a.date,
        Time: a.time,
        Doctor: doctors.find((d) => d.id === a.doctorId)?.fullName || a.doctorId,
        Patient: patients.find((p) => p.id === a.patientId)?.fullName || a.patientId,
        Service: a.consultationType,
        Source: a.bookingSource,
        Status: a.status,
        'Fee (INR)': a.fee,
      }))
    );
    showToast('Exported clinic report as CSV.', 'info');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Reports & Analytics</h1>
          <p className="text-sm text-slate-500 mt-1">
            Live charts dynamically calculated from demo clinic records
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['daily', 'weekly', 'monthly'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors ${
                  range === r ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500">Total Appointments</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">{summary.total}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500">Completed Consultations</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">{summary.completed}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500">Cancellation Rate</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-rose-700 mt-1">{summary.cancelRate}%</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500">Est. Consultation Value</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#2563EB] mt-1">
            {formatCurrency(summary.estRevenue)}
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-1 capitalize">
            {range} Appointments & Cancellations
          </h2>
          <p className="text-xs text-slate-500 mb-4">Updated immediately when bookings change</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={timeSeriesData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line type="monotone" dataKey="appointments" name="Appointments" stroke="#2563EB" strokeWidth={2.2} />
                <Line type="monotone" dataKey="cancellations" name="Cancellations" stroke="#E11D48" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-1">Doctor-wise Appointments</h2>
          <p className="text-xs text-slate-500 mb-4">Total bookings vs cancellations per specialist</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={doctorWise} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="total" name="Total" fill="#2563EB" radius={[4, 4, 0, 0]} />
                <Bar dataKey="cancelled" name="Cancelled" fill="#F43F5E" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-1">Booking Source Analysis</h2>
          <p className="text-xs text-slate-500 mb-4">Distribution across Website, WhatsApp, and Receptionist</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={sourceData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={56}
                  outerRadius={88}
                  paddingAngle={3}
                >
                  {sourceData.map((entry, idx) => (
                    <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-1">Patient Registrations (30-Day Buckets)</h2>
          <p className="text-xs text-slate-500 mb-4">New patient records registered over the last 4 months</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={registrationSeries} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Bar dataKey="registrations" name="New Patients" fill="#14B8A6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
