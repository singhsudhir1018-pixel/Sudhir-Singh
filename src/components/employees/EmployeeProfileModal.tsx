import React from 'react';
import {
  X,
  Edit2,
  User,
  Phone,
  MapPin,
  CreditCard,
  Briefcase,
  Calendar,
  ShieldCheck,
  Wallet,
  Clock,
  FileText,
} from 'lucide-react';
import { Employee } from '../../types';
import { useAppStore } from '../../store';
import { useFormatters } from '../../hooks/useFormatters';

interface EmployeeProfileModalProps {
  employee: Employee | null;
  onClose: () => void;
  onEdit: (emp: Employee) => void;
}

export default function EmployeeProfileModal({
  employee,
  onClose,
  onEdit,
}: EmployeeProfileModalProps) {
  const { language } = useAppStore();
  const { formatCurrency, formatDate } = useFormatters();
  const isNe = language === 'ne';

  if (!employee) return null;

  const statusMeta = (() => {
    switch (employee.status) {
      case 'ON_LEAVE':
        return {
          label: isNe ? 'बिदामा' : 'On Leave',
          cls: 'bg-amber-100 text-amber-800 border-amber-200',
        };
      case 'RESIGNED':
      case 'INACTIVE':
        return {
          label: isNe ? 'राजीनामा / हटेको' : 'Resigned',
          cls: 'bg-rose-100 text-rose-800 border-rose-200',
        };
      default:
        return {
          label: isNe ? 'सक्रिय' : 'Active',
          cls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        };
    }
  })();

  const empTypeLabel = (() => {
    switch (employee.type) {
      case 'CONTRACT':
        return isNe ? 'करार' : 'Contract';
      case 'SEASONAL':
        return isNe ? 'मौसमी' : 'Seasonal';
      case 'DAILY_WAGE':
        return isNe ? 'दैनिक ज्यालादारी' : 'Daily Wage';
      default:
        return isNe ? 'स्थायी' : 'Permanent';
    }
  })();

  const salaryTypeLabel = (() => {
    switch (employee.salaryType) {
      case 'WEEKLY':
        return isNe ? 'साप्ताहिक' : 'Weekly';
      case 'DAILY':
        return isNe ? 'दैनिक' : 'Daily';
      case 'TASK_BASED':
        return isNe ? 'काम अनुसार' : 'Task-based';
      default:
        return isNe ? 'मासिक' : 'Monthly';
    }
  })();

  const shiftLabel = (() => {
    switch (employee.shift) {
      case 'MORNING':
        return isNe ? 'बिहानी' : 'Morning';
      case 'NIGHT':
        return isNe ? 'रात्री' : 'Night';
      case 'FLEXIBLE':
        return isNe ? 'लचकदार' : 'Flexible';
      case 'DAY':
        return isNe ? 'दिवा' : 'Day';
      default:
        return '—';
    }
  })();

  const genderLabel = (() => {
    switch (employee.gender) {
      case 'MALE':
        return isNe ? 'पुरुष' : 'Male';
      case 'FEMALE':
        return isNe ? 'महिला' : 'Female';
      case 'OTHER':
        return isNe ? 'अन्य' : 'Other';
      default:
        return '—';
    }
  })();

  const paymentMethodLabel = (() => {
    switch (employee.paymentMethod) {
      case 'BANK':
        return isNe ? 'बैंक खाता' : 'Bank Transfer';
      case 'WALLET':
        return isNe ? 'डिजिटल वालेट' : 'Digital Wallet';
      default:
        return isNe ? 'नगद' : 'Cash';
    }
  })();

  const InfoRow = ({ label, value }: { label: string; value?: string | number | null }) => (
    <div className="space-y-0.5">
      <div className="text-[11px] font-medium text-stone-500">{label}</div>
      <div className="text-sm font-semibold text-stone-800 break-words">
        {value !== undefined && value !== null && String(value).trim() !== ''
          ? value
          : '—'}
      </div>
    </div>
  );

  return (
    <div
      className="fixed inset-0 bg-stone-900/55 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4 z-50"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl border border-stone-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ID Card Style Header */}
        <div className="bg-gradient-to-r from-emerald-900 to-emerald-700 text-white p-5 sm:p-6 shrink-0">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-white/15 border-2 border-white/40 overflow-hidden flex items-center justify-center shrink-0">
                {employee.photoUrl ? (
                  <img
                    src={employee.photoUrl}
                    alt={employee.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <User size={40} className="text-white/80" />
                )}
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  {employee.employeeCode && (
                    <span className="px-2 py-0.5 rounded-md bg-white/20 text-white text-xs font-mono font-bold">
                      {employee.employeeCode}
                    </span>
                  )}
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${statusMeta.cls}`}
                  >
                    {statusMeta.label}
                  </span>
                </div>
                <h2 className="text-xl sm:text-2xl font-bold truncate">{employee.name}</h2>
                {employee.nameEn && (
                  <p className="text-xs sm:text-sm text-emerald-100 truncate">
                    {employee.nameEn}
                  </p>
                )}
                <p className="text-xs sm:text-sm font-medium text-emerald-50 flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
                  <span className="inline-flex items-center gap-1">
                    <Briefcase size={13} />
                    {employee.role}
                  </span>
                  {employee.department && (
                    <span className="opacity-90">• {employee.department}</span>
                  )}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-white/15 text-white transition-colors shrink-0"
              aria-label="Close"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Scrollable Details Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-stone-50/70">
          {/* Quick Highlights Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white rounded-xl border border-stone-200 p-3">
              <div className="text-[11px] text-stone-500 font-medium">
                {isNe ? 'तलब / ज्याला' : 'Salary / Rate'}
              </div>
              <div className="text-base font-bold text-emerald-700 mt-0.5">
                {formatCurrency(employee.rate)}
              </div>
              <div className="text-[10px] text-stone-400">{salaryTypeLabel}</div>
            </div>
            <div className="bg-white rounded-xl border border-stone-200 p-3">
              <div className="text-[11px] text-stone-500 font-medium">
                {isNe ? 'पेश्की बाँकी' : 'Advance Balance'}
              </div>
              <div
                className={`text-base font-bold mt-0.5 ${
                  (employee.advanceBalance || 0) > 0 ? 'text-rose-600' : 'text-stone-700'
                }`}
              >
                {formatCurrency(employee.advanceBalance || 0)}
              </div>
              <div className="text-[10px] text-stone-400">
                {isNe ? 'एडभान्स हिसाब' : 'Outstanding'}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-stone-200 p-3">
              <div className="text-[11px] text-stone-500 font-medium">
                {isNe ? 'नियुक्ति मिति' : 'Joining Date'}
              </div>
              <div className="text-sm font-bold text-stone-800 mt-0.5">
                {employee.joinDateBS ? formatDate(employee.joinDateBS) : '—'}
              </div>
              <div className="text-[10px] text-stone-400">{empTypeLabel}</div>
            </div>
            <div className="bg-white rounded-xl border border-stone-200 p-3">
              <div className="text-[11px] text-stone-500 font-medium">
                {isNe ? 'सिफ्ट' : 'Shift'}
              </div>
              <div className="text-sm font-bold text-stone-800 mt-0.5">{shiftLabel}</div>
              <div className="text-[10px] text-stone-400">
                {employee.overtimeRate
                  ? `OT: ${formatCurrency(employee.overtimeRate)}/hr`
                  : isNe
                  ? 'ओभरटाइम तोकिएको छैन'
                  : 'No OT rate'}
              </div>
            </div>
          </div>

          {/* Section 1 */}
          <div className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-bold text-stone-800 flex items-center gap-2 pb-2 border-b border-stone-100">
              <Phone size={15} className="text-emerald-600" />
              {isNe ? '१. आधारभूत तथा व्यक्तिगत विवरण' : '1. Basic & Personal Info'}
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              <InfoRow
                label={isNe ? 'जन्म मिति (वि.सं.)' : 'Date of Birth (B.S.)'}
                value={employee.dobBS ? formatDate(employee.dobBS) : undefined}
              />
              <InfoRow
                label={isNe ? 'उमेर' : 'Age'}
                value={
                  employee.age
                    ? `${employee.age} ${isNe ? 'वर्ष' : 'yrs'}`
                    : undefined
                }
              />
              <InfoRow label={isNe ? 'लिङ्ग' : 'Gender'} value={genderLabel} />
              <InfoRow label={isNe ? 'सम्पर्क नम्बर' : 'Phone'} value={employee.phone} />
              <InfoRow label="WhatsApp" value={employee.whatsapp} />
              <InfoRow
                label={isNe ? 'नागरिकता / परिचयपत्र नं.' : 'Citizenship / ID No.'}
                value={employee.citizenshipNo}
              />
              <InfoRow
                label={isNe ? 'आपत्कालीन सम्पर्क व्यक्ति' : 'Emergency Contact'}
                value={employee.emergencyContactName}
              />
              <InfoRow
                label={isNe ? 'आपत्कालीन फोन नं.' : 'Emergency Phone'}
                value={employee.emergencyContactPhone}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-stone-100">
              <div className="flex items-start gap-2">
                <MapPin size={15} className="text-stone-400 shrink-0 mt-0.5" />
                <InfoRow
                  label={isNe ? 'स्थायी ठेगाना' : 'Permanent Address'}
                  value={employee.permanentAddress}
                />
              </div>
              <div className="flex items-start gap-2">
                <MapPin size={15} className="text-stone-400 shrink-0 mt-0.5" />
                <InfoRow
                  label={isNe ? 'अस्थायी ठेगाना' : 'Temporary Address'}
                  value={employee.temporaryAddress}
                />
              </div>
            </div>
          </div>

          {/* Section 2 */}
          <div className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-bold text-stone-800 flex items-center gap-2 pb-2 border-b border-stone-100">
              <Briefcase size={15} className="text-blue-600" />
              {isNe ? '२. पद, विभाग र कार्यक्षेत्र' : '2. Role & Farm Assignment'}
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              <InfoRow label={isNe ? 'पद' : 'Designation'} value={employee.role} />
              <InfoRow
                label={isNe ? 'विभाग / युनिट' : 'Department / Unit'}
                value={employee.department}
              />
              <InfoRow
                label={isNe ? 'रोजगारीको प्रकार' : 'Employment Type'}
                value={empTypeLabel}
              />
              <InfoRow
                label={isNe ? 'नियुक्ति मिति' : 'Joining Date'}
                value={employee.joinDateBS ? formatDate(employee.joinDateBS) : undefined}
              />
              <InfoRow label={isNe ? 'अवस्था' : 'Status'} value={statusMeta.label} />
              <InfoRow
                label={isNe ? 'रिपोर्टिङ सुपरभाइजर' : 'Reporting Supervisor'}
                value={employee.reportingSupervisor}
              />
            </div>
          </div>

          {/* Section 3 */}
          <div className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-bold text-stone-800 flex items-center gap-2 pb-2 border-b border-stone-100">
              <Wallet size={15} className="text-amber-600" />
              {isNe ? '३. पारिश्रमिक, हाजिरी र हिसाब' : '3. Payroll & Attendance'}
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              <InfoRow
                label={isNe ? 'पारिश्रमिक प्रकार' : 'Salary Type'}
                value={salaryTypeLabel}
              />
              <InfoRow
                label={isNe ? 'मूल तलब / ज्याला दर' : 'Basic Rate'}
                value={formatCurrency(employee.rate)}
              />
              <InfoRow
                label={isNe ? 'भुक्तानी माध्यम' : 'Payment Method'}
                value={paymentMethodLabel}
              />

              {employee.paymentMethod === 'BANK' && (
                <>
                  <InfoRow label={isNe ? 'बैंकको नाम' : 'Bank Name'} value={employee.bankName} />
                  <InfoRow label={isNe ? 'शाखा' : 'Branch'} value={employee.bankBranch} />
                  <InfoRow
                    label={isNe ? 'खाता नम्बर' : 'Account No.'}
                    value={employee.bankAccountNumber}
                  />
                </>
              )}

              {employee.paymentMethod === 'WALLET' && (
                <>
                  <InfoRow
                    label={isNe ? 'वालेट सेवा' : 'Wallet Provider'}
                    value={employee.walletProvider}
                  />
                  <InfoRow
                    label={isNe ? 'वालेट ID / मोबाइल' : 'Wallet ID'}
                    value={employee.walletId}
                  />
                </>
              )}

              <InfoRow
                label={isNe ? 'SSF / पेन्सन आबद्धता' : 'SSF / Pension'}
                value={
                  employee.ssfEnabled
                    ? `${isNe ? 'आबद्ध' : 'Enrolled'}${
                        employee.ssfNumber ? ` (${employee.ssfNumber})` : ''
                      }`
                    : isNe
                    ? 'आबद्ध छैन'
                    : 'Not enrolled'
                }
              />
              <InfoRow
                label={isNe ? 'पेन्सन / संचय कोष' : 'Pension / PF'}
                value={
                  employee.pensionAmount
                    ? formatCurrency(employee.pensionAmount)
                    : undefined
                }
              />
              <InfoRow
                label={isNe ? 'बोनस / भत्ता' : 'Bonus / Allowance'}
                value={
                  employee.bonusAmount ? formatCurrency(employee.bonusAmount) : undefined
                }
              />
              <InfoRow
                label={isNe ? 'पेश्की बाँकी' : 'Advance Balance'}
                value={formatCurrency(employee.advanceBalance || 0)}
              />
              <InfoRow label={isNe ? 'सिफ्ट' : 'Shift'} value={shiftLabel} />
              <InfoRow
                label={isNe ? 'ओभरटाइम दर' : 'Overtime Rate'}
                value={
                  employee.overtimeRate
                    ? `${formatCurrency(employee.overtimeRate)} / ${isNe ? 'घण्टा' : 'hr'}`
                    : undefined
                }
              />
            </div>

            {employee.notes && (
              <div className="pt-2 border-t border-stone-100 flex items-start gap-2">
                <FileText size={15} className="text-stone-400 shrink-0 mt-0.5" />
                <InfoRow label={isNe ? 'कैफियत / नोट्स' : 'Notes'} value={employee.notes} />
              </div>
            )}
          </div>

          {/* Unused icons avoided cleanly via subtle footer note */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-400 px-1">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck size={13} />
              {isNe ? 'आधिकारिक कर्मचारी प्रोफाइल' : 'Official Employee Profile'}
            </span>
            <span className="inline-flex items-center gap-3">
              {employee.citizenshipNo && (
                <span className="inline-flex items-center gap-1">
                  <CreditCard size={12} /> {employee.citizenshipNo}
                </span>
              )}
              {employee.joinDateBS && (
                <span className="inline-flex items-center gap-1">
                  <Calendar size={12} /> {formatDate(employee.joinDateBS)}
                </span>
              )}
              {employee.shift && (
                <span className="inline-flex items-center gap-1">
                  <Clock size={12} /> {shiftLabel}
                </span>
              )}
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-5 py-3.5 border-t border-stone-200 bg-white shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-semibold text-stone-600 hover:bg-stone-100 rounded-xl transition-colors"
          >
            {isNe ? 'बन्द गर्नुहोस्' : 'Close'}
          </button>
          <button
            type="button"
            onClick={() => onEdit(employee)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 transition-colors"
          >
            <Edit2 size={15} />
            <span>{isNe ? 'प्रोफाइल सच्याउनुहोस्' : 'Edit Profile'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
