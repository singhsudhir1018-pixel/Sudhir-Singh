import React, { useEffect, useRef, useState } from 'react';
import NepaliDate from 'nepali-datetime';
import {
  X,
  Camera,
  Trash2,
  User,
  Briefcase,
  Wallet,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { Employee } from '../../types';
import { useAppStore } from '../../store';
import { compressImage } from '../../lib/imageUtils';
import NepaliDatePicker from '../NepaliDatePicker';

export interface EmployeeFormState {
  // 1. Basic & Personal Info
  photoUrl: string;
  name: string;
  nameEn: string;
  employeeCode: string;
  dobBS: string;
  age: string;
  gender: 'MALE' | 'FEMALE' | 'OTHER' | '';
  phone: string;
  whatsapp: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  permanentAddress: string;
  temporaryAddress: string;
  citizenshipNo: string;
  // 2. Role & Farm Assignment
  role: string;
  department: string;
  type: 'PERMANENT' | 'CONTRACT' | 'SEASONAL' | 'DAILY_WAGE';
  joinDateBS: string;
  status: 'ACTIVE' | 'ON_LEAVE' | 'RESIGNED';
  reportingSupervisor: string;
  // 3. Payroll & Attendance
  salaryType: 'MONTHLY' | 'WEEKLY' | 'DAILY' | 'TASK_BASED';
  rate: string;
  paymentMethod: 'CASH' | 'BANK' | 'WALLET';
  bankName: string;
  bankBranch: string;
  bankAccountNumber: string;
  walletProvider: string;
  walletId: string;
  ssfEnabled: boolean;
  ssfNumber: string;
  pensionAmount: string;
  bonusAmount: string;
  advanceBalance: string;
  shift: 'MORNING' | 'DAY' | 'NIGHT' | 'FLEXIBLE';
  overtimeRate: string;
  notes: string;
}

export function createEmptyEmployeeForm(suggestedCode = 'EMP-001'): EmployeeFormState {
  let todayBS = '';
  try {
    todayBS = new NepaliDate().format('YYYY MMMM DD');
  } catch {
    todayBS = '2083 Baisakh 01';
  }
  return {
    photoUrl: '',
    name: '',
    nameEn: '',
    employeeCode: suggestedCode,
    dobBS: '',
    age: '',
    gender: '',
    phone: '',
    whatsapp: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
    permanentAddress: '',
    temporaryAddress: '',
    citizenshipNo: '',
    role: '',
    department: '',
    type: 'PERMANENT',
    joinDateBS: todayBS,
    status: 'ACTIVE',
    reportingSupervisor: '',
    salaryType: 'MONTHLY',
    rate: '',
    paymentMethod: 'CASH',
    bankName: '',
    bankBranch: '',
    bankAccountNumber: '',
    walletProvider: 'eSewa',
    walletId: '',
    ssfEnabled: false,
    ssfNumber: '',
    pensionAmount: '',
    bonusAmount: '',
    advanceBalance: '',
    shift: 'DAY',
    overtimeRate: '',
    notes: '',
  };
}

export function employeeToFormState(emp: Employee): EmployeeFormState {
  const base = createEmptyEmployeeForm(emp.employeeCode || 'EMP-001');
  const normalizedStatus =
    emp.status === 'INACTIVE' ? 'RESIGNED' : emp.status || 'ACTIVE';

  return {
    ...base,
    photoUrl: emp.photoUrl || '',
    name: emp.name || '',
    nameEn: emp.nameEn || '',
    employeeCode: emp.employeeCode || '',
    dobBS: emp.dobBS || '',
    age: emp.age !== undefined && emp.age !== null ? String(emp.age) : '',
    gender: emp.gender || '',
    phone: emp.phone || '',
    whatsapp: emp.whatsapp || '',
    emergencyContactName: emp.emergencyContactName || '',
    emergencyContactPhone: emp.emergencyContactPhone || '',
    permanentAddress: emp.permanentAddress || '',
    temporaryAddress: emp.temporaryAddress || '',
    citizenshipNo: emp.citizenshipNo || '',
    role: emp.role || '',
    department: emp.department || '',
    type: emp.type || 'PERMANENT',
    joinDateBS: emp.joinDateBS || base.joinDateBS,
    status: normalizedStatus,
    reportingSupervisor: emp.reportingSupervisor || '',
    salaryType:
      emp.salaryType || (emp.type === 'DAILY_WAGE' ? 'DAILY' : 'MONTHLY'),
    rate: emp.rate !== undefined && emp.rate !== null ? String(emp.rate) : '',
    paymentMethod: emp.paymentMethod || 'CASH',
    bankName: emp.bankName || '',
    bankBranch: emp.bankBranch || '',
    bankAccountNumber: emp.bankAccountNumber || '',
    walletProvider: emp.walletProvider || 'eSewa',
    walletId: emp.walletId || '',
    ssfEnabled: Boolean(emp.ssfEnabled),
    ssfNumber: emp.ssfNumber || '',
    pensionAmount:
      emp.pensionAmount !== undefined && emp.pensionAmount !== null
        ? String(emp.pensionAmount)
        : '',
    bonusAmount:
      emp.bonusAmount !== undefined && emp.bonusAmount !== null
        ? String(emp.bonusAmount)
        : '',
    advanceBalance:
      emp.advanceBalance !== undefined && emp.advanceBalance !== null
        ? String(emp.advanceBalance)
        : '',
    shift: emp.shift || 'DAY',
    overtimeRate:
      emp.overtimeRate !== undefined && emp.overtimeRate !== null
        ? String(emp.overtimeRate)
        : '',
    notes: emp.notes || '',
  };
}

const ROLE_PRESETS = [
  { ne: 'फार्म म्यानेजर', en: 'Farm Manager' },
  { ne: 'सुपरभाइजर', en: 'Supervisor' },
  { ne: 'प्राविधिक / भेटेरिनरी सहयोगी', en: 'Vet / Tech Assistant' },
  { ne: 'केयरटेकर', en: 'Caretaker' },
  { ne: 'ट्र्याक्टर / मेसिन अपरेटर', en: 'Tractor / Machine Operator' },
  { ne: 'दैनिक ज्यालादारी मजदुर', en: 'Daily Wage Worker' },
];

const DEPARTMENT_PRESETS = [
  { ne: 'हाँस / पोल्ट्री', en: 'Duck / Poultry' },
  { ne: 'माछा पोखरी', en: 'Fish Pond' },
  { ne: 'तरकारी / बाली', en: 'Vegetables / Crops' },
  { ne: 'स्टोर / फिड', en: 'Store / Feed' },
  { ne: 'सुरक्षा', en: 'Security' },
];

const WALLET_PROVIDERS = ['eSewa', 'Khalti', 'IME Pay', 'ConnectIPS'];

function calculateAgeFromBS(dobBS: string): string {
  if (!dobBS) return '';
  try {
    const match = dobBS.trim().match(/^(\d{4})/);
    if (!match) return '';
    const birthYear = parseInt(match[1], 10);
    const currentYear = new NepaliDate().getYear();
    const diff = currentYear - birthYear;
    if (diff >= 10 && diff <= 100) return String(diff);
    return '';
  } catch {
    return '';
  }
}

interface EmployeeFormModalProps {
  isOpen: boolean;
  editingEmployee: Employee | null;
  suggestedCode: string;
  existingEmployees: Employee[];
  isSaving: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onSubmit: (form: EmployeeFormState) => Promise<void>;
}

export default function EmployeeFormModal({
  isOpen,
  editingEmployee,
  suggestedCode,
  existingEmployees,
  isSaving,
  errorMessage,
  onClose,
  onSubmit,
}: EmployeeFormModalProps) {
  const { language } = useAppStore();
  const isNe = language === 'ne';

  const [form, setForm] = useState<EmployeeFormState>(() =>
    createEmptyEmployeeForm(suggestedCode)
  );
  const [localError, setLocalError] = useState<string | null>(null);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setLocalError(null);
    if (editingEmployee) {
      setForm(employeeToFormState(editingEmployee));
    } else {
      setForm(createEmptyEmployeeForm(suggestedCode));
    }
  }, [isOpen, editingEmployee, suggestedCode]);

  if (!isOpen) return null;

  const currentBSYear = (() => {
    try {
      return new NepaliDate().getYear();
    } catch {
      return 2083;
    }
  })();

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setLocalError(
        isNe ? 'कृपया फोटो फाइल (JPG/PNG) छान्नुहोस्।' : 'Please select an image file.'
      );
      return;
    }
    setIsUploadingPhoto(true);
    setLocalError(null);
    try {
      const compressed = await compressImage(file, 300, 300, 0.85);
      setForm((prev) => ({ ...prev, photoUrl: compressed }));
    } catch {
      setLocalError(
        isNe ? 'फोटो प्रोसेस गर्न सकिएन।' : 'Failed to process photo.'
      );
    } finally {
      setIsUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDobChange = (val: string) => {
    const computedAge = calculateAgeFromBS(val);
    setForm((prev) => ({
      ...prev,
      dobBS: val,
      age: computedAge || prev.age,
    }));
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!form.name.trim()) {
      setLocalError(
        isNe ? 'कृपया कर्मचारीको पूरा नाम लेख्नुहोस्।' : 'Please enter employee full name.'
      );
      return;
    }
    if (!form.role.trim()) {
      setLocalError(
        isNe ? 'कृपया पद (Designation) छान्नुहोस् वा लेख्नुहोस्।' : 'Please enter employee designation.'
      );
      return;
    }
    if (form.rate === '' || isNaN(Number(form.rate)) || Number(form.rate) < 0) {
      setLocalError(
        isNe ? 'कृपया मान्य तलब / ज्याला रकम लेख्नुहोस्।' : 'Please enter a valid salary/wage rate.'
      );
      return;
    }
    await onSubmit(form);
  };

  const displayError = localError || errorMessage;
  const supervisorNames = Array.from(
    new Set(
      existingEmployees
        .filter((e) => e.id !== editingEmployee?.id && e.name)
        .map((e) => e.name)
    )
  );

  const inputClass =
    'w-full px-3.5 py-2 text-sm border border-stone-200 rounded-xl bg-white text-stone-800 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-colors';
  const labelClass = 'block text-xs font-semibold text-stone-600 mb-1';

  return (
    <div
      className="fixed inset-0 bg-stone-900/55 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4 z-50"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl border border-stone-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200 bg-emerald-900 text-white shrink-0">
          <div>
            <h2 className="text-lg sm:text-xl font-bold leading-tight">
              {editingEmployee
                ? isNe
                  ? 'कर्मचारी प्रोफाइल सच्याउनुहोस्'
                  : 'Edit Employee Profile'
                : isNe
                ? 'नयाँ कर्मचारी / मजदुर थप्नुहोस्'
                : 'Add New Employee / Worker'}
            </h2>
            <p className="text-xs text-emerald-100 mt-0.5">
              {isNe
                ? 'व्यक्तिगत विवरण, पद/विभाग तथा पारिश्रमिक हिसाबको पूर्ण प्रोफाइल'
                : 'Complete personal info, role assignment, and payroll profile'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-white/10 text-white/90 hover:text-white transition-colors"
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleFormSubmit} className="flex-1 flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-6 bg-stone-50/70">
            {displayError && (
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
                <AlertCircle size={18} className="shrink-0 mt-0.5" />
                <span>{displayError}</span>
              </div>
            )}

            {/* SECTION 1: BASIC & PERSONAL INFO */}
            <section className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 space-y-4">
              <div className="flex items-center gap-2.5 pb-3 border-b border-stone-100">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                  <User size={18} />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-stone-800">
                    {isNe
                      ? '१. आधारभूत तथा व्यक्तिगत विवरण'
                      : '1. Basic & Personal Info'}
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    {isNe
                      ? 'फोटो, नाम, कोड, जन्म मिति, सम्पर्क, ठेगाना र नागरिकता विवरण'
                      : 'Photo, name, ID code, DOB, contact, address & citizenship'}
                  </p>
                </div>
              </div>

              {/* Photo Upload Row */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-3 rounded-xl bg-stone-50 border border-stone-200/80">
                <div className="w-20 h-20 rounded-2xl bg-stone-200 border border-stone-300 overflow-hidden flex items-center justify-center shrink-0">
                  {form.photoUrl ? (
                    <img
                      src={form.photoUrl}
                      alt={form.name || 'Employee'}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User size={34} className="text-stone-400" />
                  )}
                </div>
                <div className="space-y-1.5 flex-1">
                  <p className="text-sm font-semibold text-stone-700">
                    {isNe ? 'फोटो (पहिचान र आईडी कार्डका लागि)' : 'Photo (For ID Card & Profile)'}
                  </p>
                  <p className="text-xs text-stone-500">
                    {isNe
                      ? 'सादा पृष्ठभूमि भएको फोटो अपलोड गर्दा राम्रो देखिन्छ।'
                      : 'A clear portrait photo with a plain background works best.'}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploadingPhoto}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition-colors disabled:opacity-60"
                    >
                      {isUploadingPhoto ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <Camera size={14} />
                      )}
                      <span>
                        {form.photoUrl
                          ? isNe
                            ? 'फोटो फेर्नुहोस्'
                            : 'Change Photo'
                          : isNe
                          ? 'फोटो अपलोड गर्नुहोस्'
                          : 'Upload Photo'}
                      </span>
                    </button>
                    {form.photoUrl && (
                      <button
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, photoUrl: '' }))}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg text-red-600 hover:bg-red-50 border border-red-200 transition-colors"
                      >
                        <Trash2 size={13} />
                        <span>{isNe ? 'हटाउनुहोस्' : 'Remove'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className={labelClass}>
                    {isNe ? 'पूरा नाम (नेपाली / नागरिकता अनुसार) *' : 'Full Name (Nepali / Official) *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder={isNe ? 'जस्तै: राम बहादुर थारु' : 'e.g. Ram Bahadur Tharu'}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>
                    {isNe ? 'पूरा नाम (अङ्ग्रेजीमा - ऐच्छिक)' : 'Full Name (English - Optional)'}
                  </label>
                  <input
                    type="text"
                    value={form.nameEn}
                    onChange={(e) => setForm({ ...form, nameEn: e.target.value })}
                    placeholder="e.g. Ram Bahadur Tharu"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>
                    {isNe ? 'कर्मचारी कोड / ID' : 'Employee Code / ID'}
                  </label>
                  <input
                    type="text"
                    value={form.employeeCode}
                    onChange={(e) => setForm({ ...form, employeeCode: e.target.value })}
                    placeholder="EMP-001"
                    className={`${inputClass} font-mono`}
                  />
                </div>

                <div>
                  <label className={labelClass}>
                    {isNe ? 'जन्म मिति (वि.सं.)' : 'Date of Birth (B.S.)'}
                  </label>
                  <NepaliDatePicker
                    value={form.dobBS}
                    onChange={handleDobChange}
                    allowEmpty
                    minYear={1995}
                    maxYear={currentBSYear}
                    placeholder={isNe ? 'जन्म मिति छान्नुहोस्' : 'Select DOB (B.S.)'}
                  />
                </div>
                <div>
                  <label className={labelClass}>{isNe ? 'उमेर (वर्ष)' : 'Age (Years)'}</label>
                  <input
                    type="number"
                    min={10}
                    max={100}
                    value={form.age}
                    onChange={(e) => setForm({ ...form, age: e.target.value })}
                    placeholder={isNe ? 'जस्तै: २८' : 'e.g. 28'}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>{isNe ? 'लिङ्ग' : 'Gender'}</label>
                  <select
                    value={form.gender}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        gender: e.target.value as EmployeeFormState['gender'],
                      })
                    }
                    className={inputClass}
                  >
                    <option value="">{isNe ? '-- छान्नुहोस् --' : '-- Select --'}</option>
                    <option value="MALE">{isNe ? 'पुरुष' : 'Male'}</option>
                    <option value="FEMALE">{isNe ? 'महिला' : 'Female'}</option>
                    <option value="OTHER">{isNe ? 'अन्य' : 'Other'}</option>
                  </select>
                </div>

                <div>
                  <label className={labelClass}>
                    {isNe ? 'सम्पर्क नम्बर (Phone)' : 'Phone Number'}
                  </label>
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="98XXXXXXXX"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>
                    {isNe ? 'WhatsApp नम्बर' : 'WhatsApp Number'}
                  </label>
                  <input
                    type="tel"
                    value={form.whatsapp}
                    onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                    placeholder="98XXXXXXXX"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>
                    {isNe ? 'नागरिकता / परिचयपत्र नम्बर' : 'Citizenship / ID No.'}
                  </label>
                  <input
                    type="text"
                    value={form.citizenshipNo}
                    onChange={(e) => setForm({ ...form, citizenshipNo: e.target.value })}
                    placeholder={isNe ? 'जस्तै: २७-०१-७५-१२३४५' : 'e.g. 27-01-75-12345'}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className={labelClass}>
                    {isNe ? 'आपत्कालीन सम्पर्क व्यक्ति' : 'Emergency Contact Name'}
                  </label>
                  <input
                    type="text"
                    value={form.emergencyContactName}
                    onChange={(e) =>
                      setForm({ ...form, emergencyContactName: e.target.value })
                    }
                    placeholder={isNe ? 'अभिभावक / परिवारको नाम' : 'Family member / guardian'}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>
                    {isNe ? 'आपत्कालीन सम्पर्क नम्बर' : 'Emergency Contact Phone'}
                  </label>
                  <input
                    type="tel"
                    value={form.emergencyContactPhone}
                    onChange={(e) =>
                      setForm({ ...form, emergencyContactPhone: e.target.value })
                    }
                    placeholder="98XXXXXXXX"
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>
                    {isNe
                      ? 'स्थायी ठेगाना (जिल्ला, पालिका, वडा, टोल)'
                      : 'Permanent Address (District, Municipality, Ward, Tole)'}
                  </label>
                  <input
                    type="text"
                    value={form.permanentAddress}
                    onChange={(e) => setForm({ ...form, permanentAddress: e.target.value })}
                    placeholder={
                      isNe
                        ? 'जस्तै: चितवन, भरतपुर-१०, रामनगर'
                        : 'e.g. Chitwan, Bharatpur-10, Ramnagar'
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>
                    {isNe
                      ? 'अस्थायी ठेगाना (हाल बसोबास)'
                      : 'Temporary Address (Current Residence)'}
                  </label>
                  <input
                    type="text"
                    value={form.temporaryAddress}
                    onChange={(e) => setForm({ ...form, temporaryAddress: e.target.value })}
                    placeholder={isNe ? 'फार्म आवास वा हालको ठेगाना' : 'Farm quarter or current address'}
                    className={inputClass}
                  />
                </div>
              </div>
            </section>

            {/* SECTION 2: ROLE & FARM ASSIGNMENT */}
            <section className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 space-y-4">
              <div className="flex items-center gap-2.5 pb-3 border-b border-stone-100">
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                  <Briefcase size={18} />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-stone-800">
                    {isNe
                      ? '२. पद, विभाग र कार्यक्षेत्र'
                      : '2. Role & Farm Assignment'}
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    {isNe
                      ? 'पद, विभाग/युनिट, रोजगारीको प्रकार, नियुक्ति मिति, अवस्था र सुपरभाइजर'
                      : 'Designation, department/unit, employment type, joining date & status'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className={labelClass}>
                    {isNe ? 'पद (Designation) *' : 'Designation (Role) *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value })}
                    placeholder={
                      isNe
                        ? 'जस्तै: केयरटेकर, सुपरभाइजर...'
                        : 'e.g. Caretaker, Supervisor...'
                    }
                    className={inputClass}
                  />
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {ROLE_PRESETS.map((preset) => {
                      const label = isNe ? preset.ne : preset.en;
                      const active = form.role === label;
                      return (
                        <button
                          key={preset.en}
                          type="button"
                          onClick={() => setForm({ ...form, role: label })}
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-medium border transition-colors ${
                            active
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-stone-50 text-stone-600 border-stone-200 hover:border-emerald-300 hover:text-emerald-700'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className={labelClass}>
                    {isNe ? 'विभाग / युनिट (Department / Unit)' : 'Department / Unit'}
                  </label>
                  <input
                    type="text"
                    value={form.department}
                    onChange={(e) => setForm({ ...form, department: e.target.value })}
                    placeholder={
                      isNe
                        ? 'जस्तै: पेकिङ हाँस सेड, माछा पोखरी...'
                        : 'e.g. Duck Shed, Fish Pond...'
                    }
                    className={inputClass}
                  />
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {DEPARTMENT_PRESETS.map((preset) => {
                      const label = isNe ? preset.ne : preset.en;
                      const active = form.department === label;
                      return (
                        <button
                          key={preset.en}
                          type="button"
                          onClick={() => setForm({ ...form, department: label })}
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-medium border transition-colors ${
                            active
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-stone-50 text-stone-600 border-stone-200 hover:border-blue-300 hover:text-blue-700'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className={labelClass}>
                    {isNe ? 'रोजगारीको प्रकार *' : 'Employment Type *'}
                  </label>
                  <select
                    required
                    value={form.type}
                    onChange={(e) => {
                      const nextType = e.target.value as EmployeeFormState['type'];
                      setForm((prev) => ({
                        ...prev,
                        type: nextType,
                        salaryType:
                          nextType === 'DAILY_WAGE' ? 'DAILY' : prev.salaryType,
                      }));
                    }}
                    className={inputClass}
                  >
                    <option value="PERMANENT">{isNe ? 'स्थायी (Permanent)' : 'Permanent'}</option>
                    <option value="CONTRACT">{isNe ? 'करार (Contract)' : 'Contract'}</option>
                    <option value="SEASONAL">{isNe ? 'मौसमी (Seasonal)' : 'Seasonal'}</option>
                    <option value="DAILY_WAGE">
                      {isNe ? 'दैनिक ज्यालादारी (Daily Wage)' : 'Daily Wage'}
                    </option>
                  </select>
                </div>

                <div>
                  <label className={labelClass}>
                    {isNe ? 'नियुक्ति मिति (वि.सं.) *' : 'Joining Date (B.S.) *'}
                  </label>
                  <NepaliDatePicker
                    value={form.joinDateBS}
                    onChange={(val) => setForm({ ...form, joinDateBS: val })}
                  />
                </div>

                <div>
                  <label className={labelClass}>
                    {isNe ? 'कार्य अवस्था (Status) *' : 'Work Status *'}
                  </label>
                  <select
                    required
                    value={form.status}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        status: e.target.value as EmployeeFormState['status'],
                      })
                    }
                    className={inputClass}
                  >
                    <option value="ACTIVE">{isNe ? 'सक्रिय (Active)' : 'Active'}</option>
                    <option value="ON_LEAVE">{isNe ? 'बिदामा (On Leave)' : 'On Leave'}</option>
                    <option value="RESIGNED">
                      {isNe ? 'राजीनामा / हटेको (Resigned)' : 'Resigned'}
                    </option>
                  </select>
                </div>

                <div>
                  <label className={labelClass}>
                    {isNe ? 'रिपोर्टिङ सुपरभाइजर' : 'Reporting Supervisor'}
                  </label>
                  <input
                    type="text"
                    list="supervisor-options"
                    value={form.reportingSupervisor}
                    onChange={(e) =>
                      setForm({ ...form, reportingSupervisor: e.target.value })
                    }
                    placeholder={isNe ? 'सुपरभाइजरको नाम' : 'Supervisor name'}
                    className={inputClass}
                  />
                  <datalist id="supervisor-options">
                    {supervisorNames.map((n) => (
                      <option key={n} value={n} />
                    ))}
                  </datalist>
                </div>
              </div>
            </section>

            {/* SECTION 3: PAYROLL & ATTENDANCE */}
            <section className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 space-y-4">
              <div className="flex items-center gap-2.5 pb-3 border-b border-stone-100">
                <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                  <Wallet size={18} />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-stone-800">
                    {isNe
                      ? '३. पारिश्रमिक, हाजिरी र हिसाब'
                      : '3. Payroll & Attendance'}
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    {isNe
                      ? 'तलब/ज्याला दर, भुक्तानी माध्यम (बैंक/वालेट), SSF/पेन्सन, बोनस, पेश्की र सिफ्ट'
                      : 'Salary rate, payment method, bank/wallet details, SSF, bonus, advance & shift'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className={labelClass}>
                    {isNe ? 'पारिश्रमिक प्रकार' : 'Salary / Wage Type'}
                  </label>
                  <select
                    value={form.salaryType}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        salaryType: e.target.value as EmployeeFormState['salaryType'],
                      })
                    }
                    className={inputClass}
                  >
                    <option value="MONTHLY">{isNe ? 'मासिक तलब (Monthly)' : 'Monthly'}</option>
                    <option value="WEEKLY">{isNe ? 'साप्ताहिक (Weekly)' : 'Weekly'}</option>
                    <option value="DAILY">{isNe ? 'दैनिक ज्याला (Daily)' : 'Daily'}</option>
                    <option value="TASK_BASED">
                      {isNe ? 'काम अनुसार / ठेक्का (Task-based)' : 'Task-based'}
                    </option>
                  </select>
                </div>

                <div>
                  <label className={labelClass}>
                    {isNe ? 'मूल तलब / ज्याला दर (Rs.) *' : 'Basic Salary / Rate (Rs.) *'}
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    step="any"
                    value={form.rate}
                    onChange={(e) => setForm({ ...form, rate: e.target.value })}
                    placeholder="0"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className={labelClass}>
                    {isNe ? 'कामको सिफ्ट (Shift)' : 'Work Shift'}
                  </label>
                  <select
                    value={form.shift}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        shift: e.target.value as EmployeeFormState['shift'],
                      })
                    }
                    className={inputClass}
                  >
                    <option value="MORNING">{isNe ? 'बिहानी (Morning)' : 'Morning'}</option>
                    <option value="DAY">{isNe ? 'दिवा (Day)' : 'Day'}</option>
                    <option value="NIGHT">{isNe ? 'रात्री (Night)' : 'Night'}</option>
                    <option value="FLEXIBLE">{isNe ? 'लचकदार (Flexible)' : 'Flexible'}</option>
                  </select>
                </div>

                <div>
                  <label className={labelClass}>
                    {isNe ? 'ओभरटाइम दर (Rs./घण्टा)' : 'Overtime Rate (Rs./hr)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={form.overtimeRate}
                    onChange={(e) => setForm({ ...form, overtimeRate: e.target.value })}
                    placeholder="0"
                    className={inputClass}
                  />
                </div>
              </div>

              {/* Payment Method */}
              <div className="space-y-3 p-3.5 rounded-xl bg-stone-50 border border-stone-200/80">
                <label className={labelClass}>
                  {isNe ? 'भुक्तानी माध्यम (Payment Method)' : 'Payment Method'}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { key: 'CASH', ne: 'नगद (Cash)', en: 'Cash' },
                      { key: 'BANK', ne: 'बैंक खाता (Bank)', en: 'Bank Transfer' },
                      { key: 'WALLET', ne: 'डिजिटल वालेट', en: 'Digital Wallet' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => setForm({ ...form, paymentMethod: m.key })}
                      className={`py-2 px-3 rounded-xl text-xs sm:text-sm font-semibold border transition-colors ${
                        form.paymentMethod === m.key
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : 'bg-white text-stone-700 border-stone-200 hover:border-emerald-300'
                      }`}
                    >
                      {isNe ? m.ne : m.en}
                    </button>
                  ))}
                </div>

                {form.paymentMethod === 'BANK' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                    <div>
                      <label className={labelClass}>{isNe ? 'बैंकको नाम' : 'Bank Name'}</label>
                      <input
                        type="text"
                        value={form.bankName}
                        onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                        placeholder={isNe ? 'जस्तै: नबिल बैंक' : 'e.g. Nabil Bank'}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>{isNe ? 'शाखा (Branch)' : 'Branch'}</label>
                      <input
                        type="text"
                        value={form.bankBranch}
                        onChange={(e) => setForm({ ...form, bankBranch: e.target.value })}
                        placeholder={isNe ? 'जस्तै: भरतपुर शाखा' : 'e.g. Bharatpur'}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>
                        {isNe ? 'खाता नम्बर (A/C No.)' : 'Account Number'}
                      </label>
                      <input
                        type="text"
                        value={form.bankAccountNumber}
                        onChange={(e) =>
                          setForm({ ...form, bankAccountNumber: e.target.value })
                        }
                        placeholder="0123456789"
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                  </div>
                )}

                {form.paymentMethod === 'WALLET' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                    <div>
                      <label className={labelClass}>
                        {isNe ? 'वालेट सेवा (Provider)' : 'Wallet Provider'}
                      </label>
                      <select
                        value={form.walletProvider}
                        onChange={(e) =>
                          setForm({ ...form, walletProvider: e.target.value })
                        }
                        className={inputClass}
                      >
                        {WALLET_PROVIDERS.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={labelClass}>
                        {isNe ? 'वालेट ID / मोबाइल नं.' : 'Wallet ID / Mobile No.'}
                      </label>
                      <input
                        type="text"
                        value={form.walletId}
                        onChange={(e) => setForm({ ...form, walletId: e.target.value })}
                        placeholder="98XXXXXXXX"
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* SSF, Pension, Bonus, Advance */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="flex items-center gap-2.5 sm:pt-5">
                  <input
                    id="ssfEnabled"
                    type="checkbox"
                    checked={form.ssfEnabled}
                    onChange={(e) => setForm({ ...form, ssfEnabled: e.target.checked })}
                    className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-stone-300"
                  />
                  <label
                    htmlFor="ssfEnabled"
                    className="text-xs sm:text-sm font-semibold text-stone-700 cursor-pointer"
                  >
                    {isNe ? 'SSF / पेन्सनमा आबद्ध' : 'SSF / Pension Enrolled'}
                  </label>
                </div>

                <div>
                  <label className={labelClass}>
                    {isNe ? 'SSF / कोष नम्बर' : 'SSF / Fund No.'}
                  </label>
                  <input
                    type="text"
                    disabled={!form.ssfEnabled}
                    value={form.ssfNumber}
                    onChange={(e) => setForm({ ...form, ssfNumber: e.target.value })}
                    placeholder="SSF-XXXXXX"
                    className={`${inputClass} font-mono disabled:bg-stone-100 disabled:text-stone-400`}
                  />
                </div>

                <div>
                  <label className={labelClass}>
                    {isNe ? 'पेन्सन / संचय कोष (Rs.)' : 'Pension / PF Amount (Rs.)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={form.pensionAmount}
                    onChange={(e) => setForm({ ...form, pensionAmount: e.target.value })}
                    placeholder="0"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className={labelClass}>
                    {isNe ? 'बोनस / भत्ता (Rs.)' : 'Bonus / Allowance (Rs.)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={form.bonusAmount}
                    onChange={(e) => setForm({ ...form, bonusAmount: e.target.value })}
                    placeholder="0"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className={labelClass}>
                    {isNe ? 'पेश्की / एडभान्स बाँकी (Rs.)' : 'Advance Balance (Rs.)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={form.advanceBalance}
                    onChange={(e) => setForm({ ...form, advanceBalance: e.target.value })}
                    placeholder="0"
                    className={inputClass}
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-3">
                  <label className={labelClass}>
                    {isNe ? 'थप टिप्पणी / कैफियत (Notes)' : 'Notes / Remarks'}
                  </label>
                  <input
                    type="text"
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    placeholder={
                      isNe
                        ? 'सम्झौता सर्त, विशेष जिम्मेवारी वा अन्य जानकारी...'
                        : 'Contract terms, special responsibilities or other remarks...'
                    }
                    className={inputClass}
                  />
                </div>
              </div>
            </section>
          </div>

          {/* Sticky Footer */}
          <div className="flex items-center justify-end gap-3 px-5 py-3.5 border-t border-stone-200 bg-white shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 text-sm font-semibold text-stone-600 hover:bg-stone-100 rounded-xl transition-colors disabled:opacity-60"
            >
              {isNe ? 'रद्द गर्नुहोस्' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={isSaving || isUploadingPhoto}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 shadow-sm transition-colors disabled:opacity-60"
            >
              {isSaving && <Loader2 size={16} className="animate-spin" />}
              <span>
                {editingEmployee
                  ? isNe
                    ? 'परिवर्तन सेभ गर्नुहोस्'
                    : 'Save Changes'
                  : isNe
                  ? 'कर्मचारी सेभ गर्नुहोस्'
                  : 'Save Employee'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
