import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, Trash2, UserPlus, Users } from 'lucide-react';
import type { Doctor, UserRole } from '../../types.ts';
import { apiClient, setAuthToken, type StaffUserSummary } from '../../services/apiClient.ts';
import { useToast } from '../Layout/ToastProvider.tsx';

interface StaffAccountsCardProps {
  doctors: Doctor[];
  currentUserId: string;
}

type StaffRoleOption = Extract<UserRole, 'Admin' | 'Receptionist' | 'Doctor'>;

export function StaffAccountsCard({ doctors, currentUserId }: StaffAccountsCardProps) {
  const { showToast } = useToast();
  const [users, setUsers] = useState<StaffUserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<StaffRoleOption>('Receptionist');
  const [doctorId, setDoctorId] = useState(doctors[0]?.id || '');
  const [resetUserId, setResetUserId] = useState<string | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetting, setResetting] = useState(false);

  const loadUsers = useCallback(async () => {
    try {
      const res = await apiClient.listStaffUsers();
      setUsers(res.users);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load staff accounts.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await apiClient.createStaffUser({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        role,
        doctorId: role === 'Doctor' ? doctorId : undefined,
      });
      setFullName('');
      setEmail('');
      setPassword('');
      setRole('Receptionist');
      await loadUsers();
      showToast('Staff account created successfully.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create staff account.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (user: StaffUserSummary) => {
    try {
      await apiClient.deleteStaffUser(user.id);
      await loadUsers();
      showToast(`Removed account for ${user.fullName}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to remove staff account.', 'error');
    }
  };

  const handleResetPassword = async (e: React.FormEvent, user: StaffUserSummary) => {
    e.preventDefault();
    if (resetPassword.length < 8) {
      showToast('New password must be at least 8 characters.', 'error');
      return;
    }
    setResetting(true);
    try {
      const res = await apiClient.resetStaffPassword(user.id, resetPassword);
      if (res.token) setAuthToken(res.token);
      setResetUserId(null);
      setResetPassword('');
      showToast(`Password reset for ${user.fullName}. Old sessions signed out.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to reset password.', 'error');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 max-w-4xl">
      <div className="flex items-center gap-2">
        <Users className="w-4 h-4 text-[#2563EB]" />
        <h2 className="text-sm font-semibold text-slate-900">Staff Accounts & Access Roles</h2>
      </div>
      <p className="text-xs text-slate-500">
        Create individual logins for clinic Admins, Receptionists, and Doctors. Passwords are stored salted and hashed on the server.
      </p>

      {loading ? (
        <p className="text-xs text-slate-500 py-2">Loading staff accounts...</p>
      ) : (
        <div className="divide-y divide-slate-100 border border-slate-100 rounded-lg">
          {users.length === 0 ? (
            <p className="px-4 py-3 text-xs text-slate-500">
              No database staff accounts yet. Add Receptionist or Doctor logins below.
            </p>
          ) : (
            users.map((u) => {
              const linkedDoc = u.doctorId ? doctors.find((d) => d.id === u.doctorId) : undefined;
              const isSelf = u.id === currentUserId;
              const isResetOpen = resetUserId === u.id;
              return (
                <div key={u.id} className="px-4 py-2.5 text-xs space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">
                        {u.fullName} {isSelf && <span className="text-slate-400">(You)</span>}
                      </p>
                      <p className="text-slate-500 truncate">
                        {u.email} · {u.role}
                        {linkedDoc ? ` (${linkedDoc.fullName})` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setResetUserId(isResetOpen ? null : u.id);
                          setResetPassword('');
                        }}
                        aria-label={`Reset password for ${u.fullName}`}
                        title="Reset password"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 text-slate-600 hover:text-[#2563EB] hover:border-[#2563EB]/40"
                      >
                        <KeyRound className="w-3 h-3" />
                        <span className="hidden sm:inline">Reset</span>
                      </button>
                      {!isSelf && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(u)}
                          aria-label={`Remove ${u.fullName}`}
                          className="p-1.5 text-slate-400 hover:text-rose-600 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  {isResetOpen && (
                    <form
                      onSubmit={(e) => void handleResetPassword(e, u)}
                      className="flex flex-wrap items-center gap-2 pt-1"
                    >
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={resetPassword}
                        onChange={(e) => setResetPassword(e.target.value)}
                        placeholder="New password (8+ chars)"
                        className="flex-1 min-w-[180px] h-8 px-2.5 rounded-lg border border-slate-200 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={resetting}
                        className="h-8 px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium disabled:opacity-60"
                      >
                        {resetting ? 'Saving...' : 'Save Password'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setResetUserId(null);
                          setResetPassword('');
                        }}
                        className="h-8 px-2.5 rounded-lg border border-slate-200 text-slate-600 text-xs hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                    </form>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100">
        <input
          type="text"
          required
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="Full name"
          className="h-9 px-3 rounded-lg border border-slate-200 text-xs"
        />
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email address"
          className="h-9 px-3 rounded-lg border border-slate-200 text-xs"
        />
        <input
          type="password"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password (8+ chars)"
          className="h-9 px-3 rounded-lg border border-slate-200 text-xs"
        />
        <select
          value={role}
          onChange={(e) => setRole(e.target.value as StaffRoleOption)}
          className="h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white"
        >
          <option value="Receptionist">Receptionist</option>
          <option value="Doctor">Doctor</option>
          <option value="Admin">Admin</option>
        </select>

        {role === 'Doctor' && doctors.length > 0 && (
          <select
            value={doctorId}
            onChange={(e) => setDoctorId(e.target.value)}
            className="sm:col-span-2 h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white"
          >
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                Link to {d.fullName} ({d.specialization})
              </option>
            ))}
          </select>
        )}

        <button
          type="submit"
          disabled={creating}
          className="h-9 px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-60 sm:col-span-2 lg:col-span-1"
        >
          <UserPlus className="w-3.5 h-3.5" />
          {creating ? 'Adding...' : 'Add Staff'}
        </button>
      </form>
    </div>
  );
}
