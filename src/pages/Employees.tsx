import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  onSnapshot,
  query,
  where,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
} from 'firebase/firestore';
import {
  Plus,
  Search,
  Trash2,
  Edit2,
  Eye,
  User,
  Users,
  UserCheck,
  Clock,
  Wallet,
  Phone,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { useAppStore } from '../store';
import { Employee } from '../types';
import { translations } from '../lib/translations';
import { useFormatters } from '../hooks/useFormatters';
import { sortTransactionsDesc } from '../lib/nepaliDateHelper';
import EmployeeFormModal, {
  EmployeeFormState,
} from '../components/employees/EmployeeFormModal';
import EmployeeProfileModal from '../components/employees/EmployeeProfileModal';

type StatusFilter = 'ALL' | 'ACTIVE' | 'ON_LEAVE' | 'RESIGNED';

function generateNextEmployeeCode(employees: Employee[]): string {
  let maxNum = 0;
  for (const emp of employees) {
    if (!emp.employeeCode) continue;
    const match = emp.employeeCode.match(/(\d+)$/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (!isNaN(n) && n > maxNum) maxNum = n;
    }
  }
  const next = maxNum + 1;
  return `EMP-${String(next).padStart(3, '0')}`;
}

function buildEmployeePayload(
  farmId: string,
  form: EmployeeFormState,
  isNew: boolean
) {
  const cleanNum = (v: string): number => {
    const n = Number(v);
    return isNaN(n) ? 0 : n;
  };

  const payload: Record<string, any> = {
    farmId,
    // 1. Basic & Personal Info
    photoUrl: form.photoUrl || '',
    name: form.name.trim(),
    nameEn: form.nameEn.trim(),
    employeeCode: form.employeeCode.trim(),
    dobBS: form.dobBS || '',
    age: form.age !== '' ? cleanNum(form.age) : null,
    gender: form.gender || '',
    phone: form.phone.trim(),
    whatsapp: form.whatsapp.trim(),
    emergencyContactName: form.emergencyContactName.trim(),
    emergencyContactPhone: form.emergencyContactPhone.trim(),
    permanentAddress: form.permanentAddress.trim(),
    temporaryAddress: form.temporaryAddress.trim(),
    citizenshipNo: form.citizenshipNo.trim(),
    // 2. Role & Farm Assignment
    role: form.role.trim(),
    department: form.department.trim(),
    type: form.type,
    joinDateBS: form.joinDateBS,
    status: form.status,
    reportingSupervisor: form.reportingSupervisor.trim(),
    // 3. Payroll & Attendance
    salaryType: form.salaryType,
    rate: cleanNum(form.rate),
    paymentMethod: form.paymentMethod,
    bankName: form.paymentMethod === 'BANK' ? form.bankName.trim() : '',
    bankBranch: form.paymentMethod === 'BANK' ? form.bankBranch.trim() : '',
    bankAccountNumber:
      form.paymentMethod === 'BANK' ? form.bankAccountNumber.trim() : '',
    walletProvider: form.paymentMethod === 'WALLET' ? form.walletProvider : '',
    walletId: form.paymentMethod === 'WALLET' ? form.walletId.trim() : '',
    ssfEnabled: Boolean(form.ssfEnabled),
    ssfNumber: form.ssfEnabled ? form.ssfNumber.trim() : '',
    pensionAmount: cleanNum(form.pensionAmount),
    bonusAmount: cleanNum(form.bonusAmount),
    advanceBalance: cleanNum(form.advanceBalance),
    shift: form.shift,
    overtimeRate: cleanNum(form.overtimeRate),
    notes: form.notes.trim(),
  };

  if (isNew) {
    payload.createdAt = Date.now();
  }

  return payload;
}

export default function Employees() {
  const { farmId, language } = useAppStore();
  const t = translations[language];
  const { formatCurrency, formatDate } = useFormatters();
  const isNe = language === 'ne';

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [viewingEmployee, setViewingEmployee] = useState<Employee | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!farmId) return;
    const unsub = onSnapshot(
      query(collection(db, 'employees'), where('farmId', '==', farmId)),
      (snap) => {
        const data: Employee[] = [];
        snap.forEach((d) => data.push({ id: d.id, ...d.data() } as Employee));
        setEmployees(data);
      }
    );
    return () => unsub();
  }, [farmId]);

  const sortedEmployees = useMemo(() => {
    return [...employees].sort((a, b) =>
      sortTransactionsDesc(
        { dateBS: a.joinDateBS, createdAt: a.createdAt },
        { dateBS: b.joinDateBS, createdAt: b.createdAt }
      )
    );
  }, [employees]);

  const filteredEmployees = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return sortedEmployees.filter((emp) => {
      const normalizedStatus =
        emp.status === 'INACTIVE' ? 'RESIGNED' : emp.status || 'ACTIVE';
      if (statusFilter !== 'ALL' && normalizedStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (emp.name || '').toLowerCase().includes(q) ||
        (emp.nameEn || '').toLowerCase().includes(q) ||
        (emp.employeeCode || '').toLowerCase().includes(q) ||
        (emp.phone || '').toLowerCase().includes(q) ||
        (emp.role || '').toLowerCase().includes(q) ||
        (emp.department || '').toLowerCase().includes(q)
      );
    });
  }, [sortedEmployees, searchTerm, statusFilter]);

  const stats = useMemo(() => {
    let activeCount = 0;
    let onLeaveCount = 0;
    let monthlyPayroll = 0;
    let totalAdvance = 0;

    for (const emp of employees) {
      const st = emp.status === 'INACTIVE' ? 'RESIGNED' : emp.status || 'ACTIVE';
      if (st === 'ACTIVE') activeCount++;
      if (st === 'ON_LEAVE') onLeaveCount++;
      if (st !== 'RESIGNED') {
        const rate = Number(emp.rate) || 0;
        const salType =
          emp.salaryType || (emp.type === 'DAILY_WAGE' ? 'DAILY' : 'MONTHLY');
        if (salType === 'MONTHLY') monthlyPayroll += rate;
        else if (salType === 'WEEKLY') monthlyPayroll += rate * 4;
        else if (salType === 'DAILY') monthlyPayroll += rate * 26;
      }
      totalAdvance += Number(emp.advanceBalance) || 0;
    }

    return {
      total: employees.length,
      activeCount,
      onLeaveCount,
      monthlyPayroll,
      totalAdvance,
    };
  }, [employees]);

  const suggestedCode = useMemo(
    () => generateNextEmployeeCode(employees),
    [employees]
  );

  const openAddModal = () => {
    setSaveError(null);
    setEditingEmployee(null);
    setIsFormOpen(true);
  };

  const openEditModal = (emp: Employee) => {
    setSaveError(null);
    setViewingEmployee(null);
    setEditingEmployee(emp);
    setIsFormOpen(true);
  };

  const handleSave = async (form: EmployeeFormState) => {
    if (!farmId) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      const payload = buildEmployeePayload(farmId, form, !editingEmployee);
      if (editingEmployee) {
        await updateDoc(doc(db, 'employees', editingEmployee.id), payload);
      } else {
        await addDoc(collection(db, 'employees'), payload);
      }
      setIsFormOpen(false);
      setEditingEmployee(null);
    } catch (err: any) {
      console.error('Failed to save employee:', err);
      setSaveError(
        err?.message ||
          (isNe
            ? 'कर्मचारी विवरण सेभ गर्दा समस्या आयो।'
            : 'Failed to save employee profile.')
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (window.confirm(t.deleteConfirmation)) {
      await deleteDoc(doc(db, 'employees', id));
      if (viewingEmployee?.id === id) setViewingEmployee(null);
    }
  };

  const getTypeBadge = (type?: Employee['type']) => {
    switch (type) {
      case 'CONTRACT':
        return {
          label: isNe ? 'करार' : 'Contract',
          cls: 'bg-indigo-100 text-indigo-800',
        };
      case 'SEASONAL':
        return {
          label: isNe ? 'मौसमी' : 'Seasonal',
          cls: 'bg-amber-100 text-amber-800',
        };
      case 'DAILY_WAGE':
        return {
          label: t.dailyWage,
          cls: 'bg-orange-100 text-orange-800',
        };
      default:
        return {
          label: t.permanent,
          cls: 'bg-blue-100 text-blue-800',
        };
    }
  };

  const getStatusBadge = (status?: Employee['status']) => {
    switch (status) {
      case 'ON_LEAVE':
        return {
          label: isNe ? 'बिदामा' : 'On Leave',
          cls: 'bg-amber-100 text-amber-800',
        };
      case 'RESIGNED':
      case 'INACTIVE':
        return {
          label: isNe ? 'हटेको / राजीनामा' : 'Resigned',
          cls: 'bg-rose-100 text-rose-700',
        };
      default:
        return {
          label: t.activeStatus,
          cls: 'bg-emerald-100 text-emerald-700',
        };
    }
  };

  const getSalarySuffix = (emp: Employee) => {
    const salType =
      emp.salaryType || (emp.type === 'DAILY_WAGE' ? 'DAILY' : 'MONTHLY');
    switch (salType) {
      case 'DAILY':
        return isNe ? '/दिन' : '/day';
      case 'WEEKLY':
        return isNe ? '/हप्ता' : '/wk';
      case 'TASK_BASED':
        return isNe ? '/काम' : '/task';
      default:
        return isNe ? '/महिना' : '/mo';
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-stone-800">{t.employees}</h1>
          <p className="text-xs sm:text-sm text-stone-500 mt-0.5">
            {isNe
              ? 'कर्मचारीको व्यक्तिगत प्रोफाइल, पद/विभाग र पारिश्रमिक व्यवस्थापन (डबल क्लिक गर्दा पूरा प्रोफाइल देखिन्छ)'
              : 'Manage employee profiles, assignments, and payroll (double-click any row to view full profile)'}
          </p>
        </div>
        <button
          onClick={openAddModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 text-white font-semibold rounded-xl hover:bg-emerald-700 shadow-sm transition-colors shrink-0"
        >
          <Plus size={18} />
          <span>{t.addEmployee}</span>
        </button>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl border border-stone-200 p-4 flex items-center gap-3 shadow-sm">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <Users size={20} />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-stone-500 font-medium truncate">
              {isNe ? 'कुल कर्मचारी' : 'Total Employees'}
            </p>
            <p className="text-xl font-bold text-stone-800">{stats.total}</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4 flex items-center gap-3 shadow-sm">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <UserCheck size={20} />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-stone-500 font-medium truncate">
              {isNe ? 'सक्रिय' : 'Active Staff'}
            </p>
            <p className="text-xl font-bold text-emerald-700">{stats.activeCount}</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4 flex items-center gap-3 shadow-sm">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Clock size={20} />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-stone-500 font-medium truncate">
              {isNe ? 'बिदामा' : 'On Leave'}
            </p>
            <p className="text-xl font-bold text-amber-700">{stats.onLeaveCount}</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4 flex items-center gap-3 shadow-sm">
          <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <Wallet size={20} />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-stone-500 font-medium truncate">
              {isNe ? 'कुल पेश्की / अनुमानित तलब' : 'Advance / Est. Monthly'}
            </p>
            <p className="text-base sm:text-lg font-bold text-stone-800 truncate">
              {formatCurrency(stats.totalAdvance)}
            </p>
            <p className="text-[11px] text-stone-400 truncate">
              {isNe ? 'मासिक:' : 'Mo:'} {formatCurrency(stats.monthlyPayroll)}
            </p>
          </div>
        </div>
      </div>

      {/* Search & Status Filters */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between bg-white p-3 rounded-2xl border border-stone-200 shadow-sm">
        <div className="relative flex-1 max-w-md">
          <Search
            size={17}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400"
          />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={
              isNe
                ? 'नाम, कोड, फोन, पद वा विभागले खोज्नुहोस्...'
                : 'Search by name, code, phone, role or dept...'
            }
            className="w-full pl-10 pr-4 py-2 text-sm border border-stone-200 rounded-xl bg-stone-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { key: 'ALL', ne: 'सबै', en: 'All' },
              { key: 'ACTIVE', ne: 'सक्रिय', en: 'Active' },
              { key: 'ON_LEAVE', ne: 'बिदामा', en: 'On Leave' },
              { key: 'RESIGNED', ne: 'हटेको', en: 'Resigned' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                statusFilter === tab.key
                  ? 'bg-emerald-600 text-white'
                  : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
              }`}
            >
              {isNe ? tab.ne : tab.en}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-x-auto">
        <table className="w-full text-left border-collapse [&_th]:border [&_th]:border-stone-200 [&_td]:border [&_td]:border-stone-200">
          <thead>
            <tr className="bg-stone-50 text-stone-600 font-semibold text-xs sm:text-sm">
              <th className="p-3 text-center w-12">{isNe ? 'क्र.सं.' : 'S.N.'}</th>
              <th className="p-3 whitespace-nowrap">{isNe ? 'कोड' : 'Code'}</th>
              <th className="p-3 min-w-[200px]">{t.name}</th>
              <th className="p-3 min-w-[150px]">{isNe ? 'पद / विभाग' : 'Role / Dept'}</th>
              <th className="p-3 whitespace-nowrap">{t.empType}</th>
              <th className="p-3 whitespace-nowrap">{isNe ? 'सम्पर्क' : 'Phone'}</th>
              <th className="p-3 text-right whitespace-nowrap">{t.salaryRate}</th>
              <th className="p-3 text-right whitespace-nowrap">
                {isNe ? 'पेश्की' : 'Advance'}
              </th>
              <th className="p-3 whitespace-nowrap">{isNe ? 'नियुक्ति मिति' : 'Joined'}</th>
              <th className="p-3 text-center whitespace-nowrap">{t.status}</th>
              <th className="p-3 text-center whitespace-nowrap">{t.actions}</th>
            </tr>
          </thead>
          <tbody>
            {filteredEmployees.map((emp, idx) => {
              const typeBadge = getTypeBadge(emp.type);
              const statusBadge = getStatusBadge(emp.status);
              return (
                <tr
                  key={emp.id}
                  onDoubleClick={() => setViewingEmployee(emp)}
                  title={
                    isNe
                      ? 'पूरा प्रोफाइल हेर्न डबल क्लिक गर्नुहोस्'
                      : 'Double-click to view full profile'
                  }
                  className="hover:bg-emerald-50/40 cursor-pointer transition-colors text-sm"
                >
                  <td className="p-3 text-center text-stone-500 font-medium">
                    {idx + 1}
                  </td>
                  <td className="p-3 font-mono text-xs font-semibold text-stone-600 whitespace-nowrap">
                    {emp.employeeCode || '—'}
                  </td>
                  <td className="p-3">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-stone-100 border border-stone-200 overflow-hidden flex items-center justify-center shrink-0">
                        {emp.photoUrl ? (
                          <img
                            src={emp.photoUrl}
                            alt={emp.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <User size={18} className="text-stone-400" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-stone-800 truncate">
                          {emp.name}
                        </div>
                        {emp.nameEn && (
                          <div className="text-[11px] text-stone-400 truncate">
                            {emp.nameEn}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="p-3">
                    <div className="font-medium text-stone-800">{emp.role}</div>
                    {emp.department && (
                      <div className="text-xs text-stone-500">{emp.department}</div>
                    )}
                  </td>
                  <td className="p-3 whitespace-nowrap">
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-semibold ${typeBadge.cls}`}
                    >
                      {typeBadge.label}
                    </span>
                  </td>
                  <td className="p-3 whitespace-nowrap text-stone-600 text-xs">
                    {emp.phone ? (
                      <span className="inline-flex items-center gap-1">
                        <Phone size={12} className="text-stone-400" />
                        {emp.phone}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="p-3 text-right whitespace-nowrap font-semibold text-stone-800">
                    {formatCurrency(emp.rate)}
                    <span className="text-[11px] font-normal text-stone-400 ml-0.5">
                      {getSalarySuffix(emp)}
                    </span>
                  </td>
                  <td
                    className={`p-3 text-right whitespace-nowrap font-medium ${
                      (emp.advanceBalance || 0) > 0
                        ? 'text-rose-600 font-semibold'
                        : 'text-stone-500'
                    }`}
                  >
                    {formatCurrency(emp.advanceBalance || 0)}
                  </td>
                  <td className="p-3 whitespace-nowrap text-xs text-stone-600">
                    {emp.joinDateBS ? formatDate(emp.joinDateBS) : '—'}
                  </td>
                  <td className="p-3 text-center whitespace-nowrap">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${statusBadge.cls}`}
                    >
                      {statusBadge.label}
                    </span>
                  </td>
                  <td
                    className="p-3 text-center whitespace-nowrap"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setViewingEmployee(emp)}
                        title={isNe ? 'प्रोफाइल हेर्नुहोस्' : 'View Profile'}
                        className="p-1.5 text-stone-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors"
                      >
                        <Eye size={16} />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(emp)}
                        title={isNe ? 'सच्याउनुहोस्' : 'Edit'}
                        className="p-1.5 text-stone-500 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors"
                      >
                        <Edit2 size={16} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(emp.id)}
                        title={isNe ? 'मेटाउनुहोस्' : 'Delete'}
                        className="p-1.5 text-stone-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {filteredEmployees.length === 0 && (
              <tr>
                <td colSpan={11} className="p-8 text-center text-stone-500">
                  {employees.length === 0
                    ? t.noEmployees
                    : isNe
                    ? 'खोज अनुसार कुनै कर्मचारी भेटिएन।'
                    : 'No employees match your filter.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Add / Edit Modal */}
      <EmployeeFormModal
        isOpen={isFormOpen}
        editingEmployee={editingEmployee}
        suggestedCode={suggestedCode}
        existingEmployees={employees}
        isSaving={isSaving}
        errorMessage={saveError}
        onClose={() => {
          setIsFormOpen(false);
          setEditingEmployee(null);
          setSaveError(null);
        }}
        onSubmit={handleSave}
      />

      {/* Profile Viewer Modal */}
      <EmployeeProfileModal
        employee={viewingEmployee}
        onClose={() => setViewingEmployee(null)}
        onEdit={openEditModal}
      />
    </div>
  );
}
