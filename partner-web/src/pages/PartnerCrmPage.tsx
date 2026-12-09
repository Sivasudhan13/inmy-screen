import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Users,
  Search,
  Phone,
  Mail,
  Pencil,
  Check,
  X,
  ShieldCheck,
  Building2,
  IndianRupee,
  Calendar,
} from 'lucide-react';
import { api } from '../lib/api';

interface TheatreOption {
  _id: string;
  name: string;
  theatreCode: string;
}

interface StaffMember {
  _id: string;
  staffCode?: string;
  name: string;
  email: string;
  phone: string;
  staffRole: 'manager' | 'kitchen' | 'delivery' | 'cashier';
  monthlySalary?: number;
  lastSalaryPaidAt?: string;
  lastSalaryAmount?: number;
  isActive: boolean;
  theatreId?: { _id: string; name: string; theatreCode: string } | string;
}

type AttendanceStatus = 'present' | 'absent' | 'half_day' | 'leave';

export function PartnerCrmPage() {
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [theatres, setTheatres] = useState<TheatreOption[]>([]);
  const [attendanceDate, setAttendanceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [attendanceMap, setAttendanceMap] = useState<Record<string, AttendanceStatus>>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [theatreFilter, setTheatreFilter] = useState<string>('all');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<{
    name: string;
    phone: string;
    staffRole: 'manager' | 'kitchen' | 'delivery' | 'cashier';
    monthlySalary: string;
  }>({ name: '', phone: '', staffRole: 'delivery', monthlySalary: '0' });
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [thRes, stRes, attRes] = await Promise.all([
        api.get('/partner/theatres'),
        api.get('/partner/staff'),
        api.get('/partner/staff/attendance', { params: { date: attendanceDate } }),
      ]);
      const rawTheatres = thRes.data?.data;
      const ths: TheatreOption[] = Array.isArray(rawTheatres)
        ? rawTheatres
        : Array.isArray(rawTheatres?.theatres)
        ? rawTheatres.theatres
        : [];
      setTheatres(ths);
      setStaffList(Array.isArray(stRes.data?.data) ? stRes.data.data : []);
      const attRecords = Array.isArray(attRes.data?.data) ? attRes.data.data : [];
      const map: Record<string, AttendanceStatus> = {};
      for (const r of attRecords) {
        map[String(r.staffId)] = r.status;
      }
      setAttendanceMap(map);
    } finally {
      setLoading(false);
    }
  }, [attendanceDate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    return staffList.filter((s) => {
      const tid = typeof s.theatreId === 'object' ? s.theatreId?._id : s.theatreId;
      if (theatreFilter !== 'all' && tid !== theatreFilter) return false;
      if (roleFilter !== 'all' && s.staffRole !== roleFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const match =
          s.name.toLowerCase().includes(q) ||
          s.email.toLowerCase().includes(q) ||
          s.phone.toLowerCase().includes(q) ||
          (s.staffCode || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [staffList, search, roleFilter, theatreFilter]);

  const stats = useMemo(() => {
    const active = staffList.filter((s) => s.isActive).length;
    const totalPayroll = staffList.reduce((sum, s) => sum + Number(s.monthlySalary || 0), 0);
    const presentToday = Object.values(attendanceMap).filter((st) => st === 'present' || st === 'half_day').length;
    return { total: staffList.length, active, totalPayroll, presentToday };
  }, [staffList, attendanceMap]);

  const startEdit = (s: StaffMember) => {
    setEditingId(s._id);
    setEditForm({
      name: s.name,
      phone: s.phone,
      staffRole: s.staffRole,
      monthlySalary: String(s.monthlySalary ?? 0),
    });
  };

  const saveEdit = async (id: string) => {
    setSaving(true);
    try {
      await api.patch(`/partner/staff/${id}`, {
        name: editForm.name,
        phone: editForm.phone,
        staffRole: editForm.staffRole,
        monthlySalary: Number(editForm.monthlySalary) || 0,
      });
      setEditingId(null);
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const paySalary = async (s: StaffMember) => {
    await api.post(`/partner/staff/${s._id}/pay-salary`, { amount: s.monthlySalary || 0 });
    await loadData();
  };

  const markAttendance = async (staffId: string, status: AttendanceStatus) => {
    setAttendanceMap((m) => ({ ...m, [staffId]: status }));
    await api.post('/partner/staff/attendance', { staffId, date: attendanceDate, status });
  };

  const toggleStatus = async (s: StaffMember) => {
    await api.patch(`/partner/staff/${s._id}`, { isActive: !s.isActive });
    await loadData();
  };

  if (loading) return <div className="text-sm text-[#8B909A]">Loading CRM Employees, Salary &amp; Attendance...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold flex items-center gap-2">
            <Users className="w-6 h-6 text-[#C81E2B]" /> CRM — Role, Salary &amp; Attendance
          </h1>
          <p className="text-xs sm:text-sm text-[#8B909A]">
            Maintain role-based employees (Manager, Kitchen, Delivery, Cashier), monthly salaries, and daily attendance.
          </p>
        </div>
        <div className="flex items-center gap-2 bg-[#14161A] border border-white/10 rounded-xl px-3 py-2 text-xs">
          <Calendar className="w-4 h-4 text-[#C81E2B]" />
          <input
            type="date"
            value={attendanceDate}
            onChange={(e) => setAttendanceDate(e.target.value)}
            className="bg-transparent text-[#F7F3EB] focus:outline-none"
          />
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-[#14161A] border border-white/10 rounded-xl p-4">
          <div className="text-xs text-[#8B909A]">Total Employees</div>
          <div className="text-2xl font-black mt-1">{stats.total}</div>
          <div className="text-[11px] text-emerald-400 mt-0.5">{stats.active} active</div>
        </div>
        <div className="bg-[#14161A] border border-white/10 rounded-xl p-4">
          <div className="text-xs text-[#8B909A]">Present ({attendanceDate})</div>
          <div className="text-2xl font-black text-emerald-400 mt-1">{stats.presentToday}</div>
          <div className="text-[11px] text-[#8B909A] mt-0.5">of {stats.total} staff</div>
        </div>
        <div className="bg-[#14161A] border border-white/10 rounded-xl p-4">
          <div className="text-xs text-[#8B909A] flex items-center gap-1">
            <IndianRupee className="w-3.5 h-3.5 text-amber-400" /> Monthly Payroll
          </div>
          <div className="text-2xl font-black text-amber-400 mt-1">
            ₹{stats.totalPayroll.toLocaleString('en-IN')}
          </div>
        </div>
        <div className="bg-[#14161A] border border-white/10 rounded-xl p-4">
          <div className="text-xs text-[#8B909A]">Role Filter</div>
          <div className="text-sm font-bold mt-2 uppercase text-[#F7F3EB]">
            {roleFilter === 'all' ? 'All Roles' : roleFilter}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-[#14161A] border border-white/10 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#8B909A] absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, code, phone, email..."
            className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <select
          value={theatreFilter}
          onChange={(e) => setTheatreFilter(e.target.value)}
          className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-xs"
        >
          <option value="all">All Theatres</option>
          {theatres.map((t) => (
            <option key={t._id} value={t._id}>{t.name}</option>
          ))}
        </select>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-xs"
        >
          <option value="all">All Roles</option>
          <option value="manager">Manager (SOS &amp; Full Ops)</option>
          <option value="kitchen">Kitchen (Prep &amp; Stock)</option>
          <option value="delivery">Delivery (Seat Delivery)</option>
          <option value="cashier">Cashier (COD &amp; Billing)</option>
        </select>
      </div>

      {/* Employee Cards */}
      {filtered.length === 0 ? (
        <div className="bg-[#14161A] border border-white/10 rounded-xl p-8 text-center text-sm text-[#8B909A]">
          No staff members found. Create role-based accounts in <strong>Staff Accounts</strong>.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((s) => {
            const thName = typeof s.theatreId === 'object' ? s.theatreId?.name : '';
            const isEditing = editingId === s._id;
            const currentAtt = attendanceMap[s._id];
            return (
              <div key={s._id} className="bg-[#14161A] border border-white/10 rounded-xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm">{s.name}</span>
                      {s.staffCode && (
                        <span className="text-[10px] px-2 py-0.5 rounded bg-white/10 font-mono">{s.staffCode}</span>
                      )}
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#C81E2B]/20 text-[#C81E2B] font-bold uppercase">
                        {s.staffRole}
                      </span>
                    </div>
                    {thName && (
                      <div className="text-[11px] text-[#8B909A] flex items-center gap-1 mt-1">
                        <Building2 className="w-3 h-3" /> {thName}
                      </div>
                    )}
                  </div>
                  <button
                    onClick={() => toggleStatus(s)}
                    className={`text-[10px] px-2.5 py-1 rounded-full font-bold flex items-center gap-1 ${
                      s.isActive ? 'bg-emerald-500/20 text-emerald-400' : 'bg-white/10 text-[#8B909A]'
                    }`}
                  >
                    <ShieldCheck className="w-3 h-3" /> {s.isActive ? 'ACTIVE' : 'INACTIVE'}
                  </button>
                </div>

                {/* Attendance Row */}
                <div className="bg-[#0B0C0E] border border-white/10 rounded-lg p-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-[#8B909A] font-semibold">Attendance ({attendanceDate}):</span>
                  <div className="flex gap-1.5">
                    {(['present', 'half_day', 'absent', 'leave'] as AttendanceStatus[]).map((st) => (
                      <button
                        key={st}
                        onClick={() => markAttendance(s._id, st)}
                        className={`px-2 py-1 rounded text-[10px] font-bold uppercase ${
                          currentAtt === st
                            ? st === 'present'
                              ? 'bg-emerald-600 text-white'
                              : st === 'half_day'
                              ? 'bg-amber-600 text-white'
                              : 'bg-[#C81E2B] text-white'
                            : 'bg-[#14161A] text-[#8B909A] border border-white/10'
                        }`}
                      >
                        {st.replace('_', ' ')}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Salary Row */}
                <div className="bg-[#0B0C0E] border border-white/10 rounded-lg p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="text-[#8B909A]">Monthly Salary: </span>
                    <strong className="text-amber-400">₹{Number(s.monthlySalary || 0).toLocaleString('en-IN')}</strong>
                    {s.lastSalaryPaidAt && (
                      <div className="text-[10px] text-emerald-400 mt-0.5">
                        Last paid ₹{Number(s.lastSalaryAmount || 0).toLocaleString('en-IN')} on{' '}
                        {new Date(s.lastSalaryPaidAt).toLocaleDateString()}
                      </div>
                    )}
                  </div>
                  <button
                    onClick={() => paySalary(s)}
                    className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold"
                  >
                    Mark Salary Paid
                  </button>
                </div>

                {isEditing ? (
                  <div className="space-y-2 pt-2 border-t border-white/10">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={editForm.name}
                        onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                        placeholder="Employee Name"
                        className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-1.5 text-xs"
                      />
                      <input
                        type="number"
                        min={0}
                        value={editForm.monthlySalary}
                        onChange={(e) => setEditForm((f) => ({ ...f, monthlySalary: e.target.value }))}
                        placeholder="Salary ₹"
                        className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-1.5 text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={editForm.phone}
                        onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
                        placeholder="Phone"
                        className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-1.5 text-xs"
                      />
                      <select
                        value={editForm.staffRole}
                        onChange={(e) => setEditForm((f) => ({ ...f, staffRole: e.target.value as StaffMember['staffRole'] }))}
                        className="bg-[#0B0C0E] border border-white/10 rounded-lg px-2 py-1.5 text-xs"
                      >
                        <option value="manager">Manager</option>
                        <option value="kitchen">Kitchen</option>
                        <option value="delivery">Delivery</option>
                        <option value="cashier">Cashier</option>
                      </select>
                    </div>
                    <div className="flex gap-2 justify-end">
                      <button onClick={() => setEditingId(null)} className="px-3 py-1.5 rounded-lg bg-[#0B0C0E] text-xs flex items-center gap-1">
                        <X className="w-3 h-3" /> Cancel
                      </button>
                      <button onClick={() => saveEdit(s._id)} disabled={saving} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold flex items-center gap-1">
                        <Check className="w-3 h-3" /> Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-xs text-[#8B909A]">
                    <div className="space-y-1">
                      <a href={`tel:${s.phone}`} className="flex items-center gap-1.5 hover:text-[#F7F3EB]">
                        <Phone className="w-3.5 h-3.5 text-[#C81E2B]" /> {s.phone}
                      </a>
                      <div className="flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5" /> {s.email}
                      </div>
                    </div>
                    <button
                      onClick={() => startEdit(s)}
                      className="px-3 py-1.5 rounded-lg bg-[#0B0C0E] border border-white/10 hover:border-white/25 text-[#F7F3EB] text-xs font-semibold flex items-center gap-1"
                    >
                      <Pencil className="w-3 h-3" /> Edit
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
