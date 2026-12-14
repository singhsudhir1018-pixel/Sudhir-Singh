import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useAppStore } from '../store';
import { collection, onSnapshot, query, where, doc, runTransaction } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Transaction, Partner, Party, BankAccount } from '../types';
import {
  PieChart,
  TrendingUp,
  TrendingDown,
  DollarSign,
  Download,
  Printer,
  Eye,
  Edit2,
  Trash2,
  FileText,
  X,
  FileDown,
  Loader2,
  Search,
  ArrowUpDown,
  RotateCcw,
  BarChart3,
  List,
  ChevronDown,
  Check,
  SlidersHorizontal,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { translations } from '../lib/translations';
import {
  sortTransactionsDesc,
  sortTransactionsAsc,
  getNepaliDateSortValue,
} from '../lib/nepaliDateHelper';
import NepaliDate from 'nepali-datetime';
import NepaliDatePicker from '../components/NepaliDatePicker';
import { useFarmProfile } from '../hooks/useFarmProfile';
import { useFormatters } from '../hooks/useFormatters';
import { useOnClickOutside } from '../hooks/useOnClickOutside';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';

type LedgerTransaction = Transaction & { isPartnerOpening?: boolean };

type SortOption = 'DATE_DESC' | 'DATE_ASC' | 'AMOUNT_DESC' | 'AMOUNT_ASC' | 'CATEGORY_ASC';
type ReportViewMode = 'LEDGER' | 'SUMMARY';
type SummarySortOption = 'EXPENSE_DESC' | 'INCOME_DESC' | 'COUNT_DESC' | 'NAME_ASC';

type LedgerColKey = 'sn' | 'date' | 'category' | 'party' | 'account' | 'debit' | 'credit' | 'amount' | 'notes';
type SummaryColKey = 'sn' | 'category' | 'parentCategory' | 'count' | 'expense' | 'income' | 'share';

const TABLE_PREFS_STORAGE_KEY = 'agri_finance_table_prefs_v1';

const DEFAULT_LEDGER_VISIBLE: Record<LedgerColKey, boolean> = {
  sn: true,
  date: true,
  category: true,
  party: true,
  account: true,
  debit: true,
  credit: true,
  amount: true,
  notes: true,
};

const DEFAULT_SUMMARY_VISIBLE: Record<SummaryColKey, boolean> = {
  sn: true,
  category: true,
  parentCategory: true,
  count: true,
  expense: true,
  income: true,
  share: true,
};

const DEFAULT_COL_WIDTHS: Record<string, number> = {
  ledger_sn: 48,
  ledger_date: 108,
  ledger_category: 145,
  ledger_party: 170,
  ledger_account: 112,
  ledger_debit: 108,
  ledger_credit: 122,
  ledger_amount: 118,
  ledger_notes: 270,
  ledger_actions: 96,
  summary_sn: 48,
  summary_category: 195,
  summary_parentCategory: 150,
  summary_count: 85,
  summary_expense: 135,
  summary_income: 135,
  summary_share: 85,
  summary_details: 96,
};

const DEFAULT_ROW_HEIGHT = 34;

interface CategorySummaryRow {
  key: string;
  label: string;
  parentCategory: string;
  count: number;
  expenseTotal: number;
  incomeTotal: number;
  expenseSharePct: number;
}

export default function Finance() {
  const { farmId, language } = useAppStore();
  const t = translations[language];
  const navigate = useNavigate();
  const farmProfile = useFarmProfile();
  const { formatDate, formatCurrency, formatNumber } = useFormatters();

  const [previewTx, setPreviewTx] = useState<LedgerTransaction | null>(null);
  const [deleteTargetTx, setDeleteTargetTx] = useState<LedgerTransaction | null>(null);
  const [isDeletingTx, setIsDeletingTx] = useState(false);

  const [viewMode, setViewMode] = useState<ReportViewMode>('LEDGER');
  const [activeTab, setActiveTab] = useState<'ALL' | 'INCOME' | 'EXPENSE' | 'CAPITAL_INFLOW'>('ALL');
  const [printOrientation, setPrintOrientation] = useState<'auto' | 'landscape' | 'portrait'>('auto');

  // Sort & Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [isCatDropdownOpen, setIsCatDropdownOpen] = useState(false);
  const [catDropdownSearch, setCatDropdownSearch] = useState('');
  const catDropdownRef = useRef<HTMLDivElement>(null);
  useOnClickOutside(catDropdownRef, () => setIsCatDropdownOpen(false));
  const [selectedPartyId, setSelectedPartyId] = useState('ALL');
  const [selectedAccountKey, setSelectedAccountKey] = useState('ALL');
  const [dateFromBS, setDateFromBS] = useState('');
  const [dateToBS, setDateToBS] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('DATE_DESC');
  const [summarySortBy, setSummarySortBy] = useState<SummarySortOption>('EXPENSE_DESC');

  // Table Column Visibility, Column Widths & Row Height Customization
  const [visibleLedgerCols, setVisibleLedgerCols] = useState<Record<LedgerColKey, boolean>>(() => {
    try {
      const raw = localStorage.getItem(TABLE_PREFS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.visibleLedgerCols) return { ...DEFAULT_LEDGER_VISIBLE, ...parsed.visibleLedgerCols };
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_LEDGER_VISIBLE;
  });
  const [visibleSummaryCols, setVisibleSummaryCols] = useState<Record<SummaryColKey, boolean>>(() => {
    try {
      const raw = localStorage.getItem(TABLE_PREFS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.visibleSummaryCols) return { ...DEFAULT_SUMMARY_VISIBLE, ...parsed.visibleSummaryCols };
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_SUMMARY_VISIBLE;
  });
  const [colWidths, setColWidths] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem(TABLE_PREFS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.colWidths) return { ...DEFAULT_COL_WIDTHS, ...parsed.colWidths };
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_COL_WIDTHS;
  });
  const [rowHeightPx, setRowHeightPx] = useState<number>(() => {
    try {
      const raw = localStorage.getItem(TABLE_PREFS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.rowHeightPx === 'number') {
          return Math.max(24, Math.min(110, parsed.rowHeightPx));
        }
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_ROW_HEIGHT;
  });
  const [isCustomizeOpen, setIsCustomizeOpen] = useState(false);
  const customizeRef = useRef<HTMLDivElement>(null);
  useOnClickOutside(customizeRef, () => setIsCustomizeOpen(false));

  useEffect(() => {
    try {
      localStorage.setItem(
        TABLE_PREFS_STORAGE_KEY,
        JSON.stringify({ visibleLedgerCols, visibleSummaryCols, colWidths, rowHeightPx })
      );
    } catch {
      // ignore storage errors
    }
  }, [visibleLedgerCols, visibleSummaryCols, colWidths, rowHeightPx]);

  const startColResize = (e: React.MouseEvent, colKey: string) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startWidth = colWidths[colKey] ?? DEFAULT_COL_WIDTHS[colKey] ?? 120;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const delta = moveEvent.clientX - startX;
      const nextWidth = Math.max(42, Math.min(720, Math.round(startWidth + delta)));
      setColWidths((prev) => ({ ...prev, [colKey]: nextWidth }));
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const startRowResize = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startY = e.clientY;
    const startHeight = rowHeightPx;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const delta = moveEvent.clientY - startY;
      const nextHeight = Math.max(24, Math.min(110, Math.round(startHeight + delta)));
      setRowHeightPx(nextHeight);
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const resetTableCustomization = () => {
    setVisibleLedgerCols(DEFAULT_LEDGER_VISIBLE);
    setVisibleSummaryCols(DEFAULT_SUMMARY_VISIBLE);
    setColWidths(DEFAULT_COL_WIDTHS);
    setRowHeightPx(DEFAULT_ROW_HEIGHT);
  };

  // PDF generation states
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingReceiptPdf, setIsExportingReceiptPdf] = useState(false);
  const [pdfPages, setPdfPages] = useState<LedgerTransaction[][] | null>(null);
  const [pdfSummaryPages, setPdfSummaryPages] = useState<CategorySummaryRow[][] | null>(null);
  const [pdfLogoDataUrl, setPdfLogoDataUrl] = useState<string>('');
  const pdfContainerRef = useRef<HTMLDivElement>(null);
  const receiptCardRef = useRef<HTMLDivElement>(null);

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);

  useEffect(() => {
    if (!farmId) return;
    const unsubTxs = onSnapshot(query(collection(db, 'transactions'), where('farmId', '==', farmId)), (snap) => {
      const data: Transaction[] = [];
      snap.forEach((d) => data.push({ id: d.id, ...d.data() } as Transaction));
      data.sort(sortTransactionsDesc);
      setTransactions(data);
    });

    const unsubPartners = onSnapshot(query(collection(db, 'partners'), where('farmId', '==', farmId)), (snap) => {
      const data: Partner[] = [];
      snap.forEach((d) => data.push({ id: d.id, ...d.data() } as Partner));
      setPartners(data);
    });

    const unsubParties = onSnapshot(query(collection(db, 'parties'), where('farmId', '==', farmId)), (snap) => {
      const data: Party[] = [];
      snap.forEach((d) => data.push({ id: d.id, ...d.data() } as Party));
      setParties(data);
    });

    const unsubAccounts = onSnapshot(query(collection(db, 'bankAccounts'), where('farmId', '==', farmId)), (snap) => {
      const data: BankAccount[] = [];
      snap.forEach((d) => data.push({ id: d.id, ...d.data() } as BankAccount));
      setAccounts(data);
    });

    return () => {
      unsubTxs();
      unsubPartners();
      unsubParties();
      unsubAccounts();
    };
  }, [farmId]);

  const totalIncome = transactions.filter((tx) => tx.type === 'INCOME').reduce((sum, tx) => sum + tx.amount, 0);
  const totalExpense = transactions.filter((tx) => tx.type === 'EXPENSE').reduce((sum, tx) => sum + tx.amount, 0);
  const netProfit = totalIncome - totalExpense;
  const totalCapital = partners.reduce((sum, p) => sum + p.investmentAmount, 0);

  const getPartyOrPartnerInfo = (tx: Transaction) => {
    if (tx.partyId) {
      const party = parties.find((p) => p.id === tx.partyId);
      if (party) {
        return {
          id: party.id,
          name: party.name,
          badgeLabel:
            party.type === 'BUYER'
              ? language === 'ne'
                ? 'क्रेता'
                : 'Buyer'
              : language === 'ne'
              ? 'आपूर्तिकर्ता'
              : 'Supplier',
          badgeColor:
            party.type === 'BUYER'
              ? 'bg-blue-50 text-blue-700 border-blue-200'
              : 'bg-amber-50 text-amber-700 border-amber-200',
          isPartner: false,
        };
      }
      const partner = partners.find((p) => p.id === tx.partyId);
      if (partner) {
        return {
          id: partner.id,
          name: partner.name,
          badgeLabel: language === 'ne' ? 'साझेदार' : 'Partner',
          badgeColor: 'bg-indigo-50 text-indigo-700 border-indigo-200',
          isPartner: true,
        };
      }
    }
    if (
      tx.type === 'CAPITAL_INFLOW' ||
      tx.category?.toLowerCase().includes('partner') ||
      tx.category?.toLowerCase().includes('capital')
    ) {
      const matchedPartner = partners.find((p) => tx.notes?.toLowerCase().includes(p.name.toLowerCase()));
      if (matchedPartner) {
        return {
          id: matchedPartner.id,
          name: matchedPartner.name,
          badgeLabel: language === 'ne' ? 'साझेदार' : 'Partner',
          badgeColor: 'bg-indigo-50 text-indigo-700 border-indigo-200',
          isPartner: true,
        };
      }
    }
    if (tx.notes) {
      const matchedParty = parties.find((p) => p.name && tx.notes?.toLowerCase().includes(p.name.toLowerCase()));
      if (matchedParty) {
        return {
          id: matchedParty.id,
          name: matchedParty.name,
          badgeLabel:
            matchedParty.type === 'BUYER'
              ? language === 'ne'
                ? 'क्रेता'
                : 'Buyer'
              : language === 'ne'
              ? 'आपूर्तिकर्ता'
              : 'Supplier',
          badgeColor:
            matchedParty.type === 'BUYER'
              ? 'bg-blue-50 text-blue-700 border-blue-200'
              : 'bg-amber-50 text-amber-700 border-amber-200',
          isPartner: false,
        };
      }
    }
    return null;
  };

  const getPartyName = (id?: string) => {
    if (!id) return '-';
    const party = parties.find((p) => p.id === id);
    if (party) return party.name;
    const partner = partners.find((p) => p.id === id);
    if (partner) return partner.name;
    return '-';
  };

  const getDisplayCategory = (tx: Transaction) => {
    const sub = (tx.subCategory || '').trim();
    const cat = (tx.category || '').trim();
    const linkedParty = tx.partyId ? parties.find((p) => p.id === tx.partyId) : undefined;
    const isPartySettlementOrNamed =
      sub.toLowerCase() === 'khata settlement' ||
      (linkedParty && sub.toLowerCase() === linkedParty.name.toLowerCase()) ||
      (!sub && cat.toLowerCase().includes('khata settlement'));
    if (isPartySettlementOrNamed) {
      if (linkedParty?.balanceSubCategory || linkedParty?.balanceCategory) {
        return linkedParty.balanceSubCategory || linkedParty.balanceCategory || '';
      }
      const cleanCat = cat.replace(/\s*\/\s*Khata Settlement/gi, '').trim();
      if (cleanCat) return cleanCat;
    }
    return sub || cat;
  };

  const getDisplayNotes = (tx: Transaction) => {
    const raw = (tx.notes || '').trim();
    const isGenericLegacy =
      raw === 'Payment received from party' || raw === 'Payment made to supplier';
    const linkedParty = tx.partyId ? parties.find((p) => p.id === tx.partyId) : undefined;
    if (linkedParty?.balanceReason) {
      if (!raw || isGenericLegacy) {
        return linkedParty.balanceReason;
      }
      if (!raw.toLowerCase().includes(linkedParty.balanceReason.toLowerCase())) {
        return `${raw} • ${linkedParty.balanceReason}`;
      }
    }
    return raw;
  };

  const getAccountName = (id?: string, method?: string) => {
    const acc = accounts.find((a) => a.id === id);
    if (acc) return acc.name;
    if (method) return method;
    return '-';
  };

  const todayBS = new NepaliDate().format('YYYY MMMM DD');

  // Reconcile Partner Investments so initial / unrecorded partner capital appears in Ledger & matches Total Capital
  const ledgerTransactions: LedgerTransaction[] = useMemo(() => {
    const recordedByPartnerId: Record<string, number> = {};
    let unmatchedCapitalInflow = 0;

    transactions.forEach((tx) => {
      if (tx.type !== 'CAPITAL_INFLOW') return;
      const amt = Number(tx.amount) || 0;
      let matchedPartner = tx.partyId ? partners.find((p) => p.id === tx.partyId) : undefined;
      if (!matchedPartner && tx.notes) {
        matchedPartner = partners.find((p) => p.name && tx.notes!.toLowerCase().includes(p.name.toLowerCase()));
      }
      if (matchedPartner) {
        recordedByPartnerId[matchedPartner.id] = (recordedByPartnerId[matchedPartner.id] || 0) + amt;
      } else {
        unmatchedCapitalInflow += amt;
      }
    });

    const openingEntries: LedgerTransaction[] = [];
    let remainingUnmatched = unmatchedCapitalInflow;

    partners.forEach((p) => {
      const totalInv = Number(p.investmentAmount) || 0;
      const recorded = recordedByPartnerId[p.id] || 0;
      let missing = totalInv - recorded;
      if (missing > 0 && remainingUnmatched > 0) {
        const deduct = Math.min(missing, remainingUnmatched);
        missing -= deduct;
        remainingUnmatched -= deduct;
      }
      if (missing > 0) {
        openingEntries.push({
          id: `partner-initial-${p.id}`,
          farmId: p.farmId,
          type: 'CAPITAL_INFLOW',
          amount: missing,
          category: 'Partner Capital',
          subCategory: language === 'ne' ? 'सुरुवाती साझेदार पूँजी' : 'Initial Partner Capital',
          partyId: p.id,
          accountId: '',
          paymentMethod: language === 'ne' ? 'साझेदार पूँजी' : 'Partner Capital',
          dateBS: p.joiningDateBS || todayBS,
          notes:
            language === 'ne'
              ? `${p.name} को सुरुवाती पूँजी लगानी`
              : `Initial Capital Investment by ${p.name}`,
          createdAt: 0,
          isPartnerOpening: true,
        });
      }
    });

    return [...transactions, ...openingEntries].sort(sortTransactionsDesc);
  }, [transactions, partners, language, todayBS]);

  // Unique Category / Item labels available for dropdown filter
  const categoryFilterOptions = useMemo(() => {
    const map = new Map<string, { label: string; count: number; expenseSum: number }>();
    ledgerTransactions.forEach((tx) => {
      const label = getDisplayCategory(tx).trim();
      if (!label) return;
      const prev = map.get(label) || { label, count: 0, expenseSum: 0 };
      prev.count += 1;
      if (tx.type === 'EXPENSE') prev.expenseSum += Number(tx.amount) || 0;
      map.set(label, prev);
    });
    return Array.from(map.values()).sort((a, b) => b.expenseSum - a.expenseSum || a.label.localeCompare(b.label));
  }, [ledgerTransactions, parties, partners]);

  const filteredCategoryDropdownOptions = useMemo(() => {
    const q = catDropdownSearch.trim().toLowerCase();
    if (!q) return categoryFilterOptions;
    return categoryFilterOptions.filter((opt) => opt.label.toLowerCase().includes(q));
  }, [categoryFilterOptions, catDropdownSearch]);

  // Transactions filtered by Tab + Party + Account + Date Range + Search (before Category filter, used for Summary & Quick Expense Chips)
  const preCategoryFilteredTx = useMemo(() => {
    const fromVal = dateFromBS ? getNepaliDateSortValue(dateFromBS) : 0;
    const toVal = dateToBS ? getNepaliDateSortValue(dateToBS) : 0;
    const q = searchQuery.trim().toLowerCase();

    return ledgerTransactions.filter((tx) => {
      if (activeTab !== 'ALL' && tx.type !== activeTab) return false;

      if (fromVal > 0 || toVal > 0) {
        const txDateVal = getNepaliDateSortValue(tx.dateBS);
        if (fromVal > 0 && txDateVal < fromVal) return false;
        if (toVal > 0 && txDateVal > toVal) return false;
      }

      if (selectedPartyId !== 'ALL') {
        const info = getPartyOrPartnerInfo(tx);
        const resolvedId = tx.partyId || info?.id || '';
        if (resolvedId !== selectedPartyId) return false;
      }

      if (selectedAccountKey !== 'ALL') {
        if (selectedAccountKey === 'CREDIT') {
          if (tx.paymentMethod !== 'CREDIT') return false;
        } else {
          if (tx.accountId !== selectedAccountKey && tx.paymentMethod !== selectedAccountKey) return false;
        }
      }

      if (q) {
        const displayCat = getDisplayCategory(tx).toLowerCase();
        const cat = (tx.category || '').toLowerCase();
        const notes = getDisplayNotes(tx).toLowerCase();
        const partyName = (getPartyOrPartnerInfo(tx)?.name || getPartyName(tx.partyId)).toLowerCase();
        const accName = getAccountName(tx.accountId, tx.paymentMethod).toLowerCase();
        if (
          !displayCat.includes(q) &&
          !cat.includes(q) &&
          !notes.includes(q) &&
          !partyName.includes(q) &&
          !accName.includes(q)
        ) {
          return false;
        }
      }

      return true;
    });
  }, [ledgerTransactions, activeTab, dateFromBS, dateToBS, selectedPartyId, selectedAccountKey, searchQuery, parties, partners, accounts]);

  // Final filtered + sorted transactions for Detailed Ledger
  const filteredTx = useMemo(() => {
    const categoryMatched =
      selectedCategory === 'ALL'
        ? preCategoryFilteredTx
        : preCategoryFilteredTx.filter((tx) => {
            const label = getDisplayCategory(tx).trim();
            return label === selectedCategory || (tx.category || '').trim() === selectedCategory;
          });

    const list = [...categoryMatched];
    switch (sortBy) {
      case 'DATE_ASC':
        list.sort(sortTransactionsAsc);
        break;
      case 'AMOUNT_DESC':
        list.sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0));
        break;
      case 'AMOUNT_ASC':
        list.sort((a, b) => (Number(a.amount) || 0) - (Number(b.amount) || 0));
        break;
      case 'CATEGORY_ASC':
        list.sort((a, b) =>
          getDisplayCategory(a).localeCompare(getDisplayCategory(b))
        );
        break;
      case 'DATE_DESC':
      default:
        list.sort(sortTransactionsDesc);
        break;
    }
    return list;
  }, [preCategoryFilteredTx, selectedCategory, sortBy, parties, partners]);

  // Grouped Item/Category Summary Rows (for One-Click Item Expense Breakdown)
  const categorySummaryRows: CategorySummaryRow[] = useMemo(() => {
    const sourceTx =
      selectedCategory === 'ALL'
        ? preCategoryFilteredTx
        : filteredTx;

    const map = new Map<string, CategorySummaryRow>();
    let grandExpense = 0;

    sourceTx.forEach((tx) => {
      const label = (getDisplayCategory(tx) || 'Uncategorized').trim();
      const parentCat = (tx.category || '').replace(/\s*\/\s*Khata Settlement/gi, '').trim();
      const existing = map.get(label) || {
        key: label,
        label,
        parentCategory: parentCat !== label ? parentCat : '',
        count: 0,
        expenseTotal: 0,
        incomeTotal: 0,
        expenseSharePct: 0,
      };
      existing.count += 1;
      const amt = Number(tx.amount) || 0;
      if (tx.type === 'EXPENSE') {
        existing.expenseTotal += amt;
        grandExpense += amt;
      } else {
        existing.incomeTotal += amt;
      }
      map.set(label, existing);
    });

    const rows = Array.from(map.values()).map((r) => ({
      ...r,
      expenseSharePct: grandExpense > 0 ? Math.round((r.expenseTotal / grandExpense) * 1000) / 10 : 0,
    }));

    switch (summarySortBy) {
      case 'INCOME_DESC':
        rows.sort((a, b) => b.incomeTotal - a.incomeTotal || b.expenseTotal - a.expenseTotal);
        break;
      case 'COUNT_DESC':
        rows.sort((a, b) => b.count - a.count || b.expenseTotal - a.expenseTotal);
        break;
      case 'NAME_ASC':
        rows.sort((a, b) => a.label.localeCompare(b.label));
        break;
      case 'EXPENSE_DESC':
      default:
        rows.sort((a, b) => b.expenseTotal - a.expenseTotal || b.incomeTotal - a.incomeTotal);
        break;
    }

    return rows;
  }, [preCategoryFilteredTx, filteredTx, selectedCategory, summarySortBy]);

  const summaryGrandExpense = categorySummaryRows.reduce((s, r) => s + r.expenseTotal, 0);
  const summaryGrandIncome = categorySummaryRows.reduce((s, r) => s + r.incomeTotal, 0);
  const summaryGrandCount = categorySummaryRows.reduce((s, r) => s + r.count, 0);

  const filteredDebitTotal = filteredTx
    .filter((tx) => tx.type === 'EXPENSE')
    .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
  const filteredCreditTotal = filteredTx
    .filter((tx) => tx.type === 'INCOME' || tx.type === 'CAPITAL_INFLOW')
    .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
  const filteredAmountTotal = filteredTx.reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    selectedCategory !== 'ALL' ||
    selectedPartyId !== 'ALL' ||
    selectedAccountKey !== 'ALL' ||
    Boolean(dateFromBS) ||
    Boolean(dateToBS) ||
    sortBy !== 'DATE_DESC';

  const resetAllFilters = () => {
    setSearchQuery('');
    setSelectedCategory('ALL');
    setCatDropdownSearch('');
    setIsCatDropdownOpen(false);
    setSelectedPartyId('ALL');
    setSelectedAccountKey('ALL');
    setDateFromBS('');
    setDateToBS('');
    setSortBy('DATE_DESC');
  };

  // Human-readable active filters description (included in Print, CSV, PDF headers)
  const activeFilterDescription = useMemo(() => {
    const parts: string[] = [];
    if (selectedCategory !== 'ALL') {
      parts.push(`${language === 'ne' ? 'सामग्री/शीर्षक' : 'Item/Category'}: ${selectedCategory}`);
    }
    if (selectedPartyId !== 'ALL') {
      parts.push(`${language === 'ne' ? 'पार्टी' : 'Party'}: ${getPartyName(selectedPartyId)}`);
    }
    if (selectedAccountKey !== 'ALL') {
      const accLabel =
        selectedAccountKey === 'CREDIT'
          ? t.creditUdharo || 'Credit'
          : accounts.find((a) => a.id === selectedAccountKey)?.name || selectedAccountKey;
      parts.push(`${language === 'ne' ? 'खाता' : 'Account'}: ${accLabel}`);
    }
    if (dateFromBS || dateToBS) {
      parts.push(
        `${language === 'ne' ? 'अवधि' : 'Period'}: ${dateFromBS ? formatDate(dateFromBS) : '...'} – ${
          dateToBS ? formatDate(dateToBS) : '...'
        }`
      );
    }
    if (searchQuery.trim()) {
      parts.push(`${language === 'ne' ? 'खोज' : 'Search'}: "${searchQuery.trim()}"`);
    }
    return parts.join('  |  ');
  }, [selectedCategory, selectedPartyId, selectedAccountKey, dateFromBS, dateToBS, searchQuery, language, accounts, parties, partners]);

  const csvEscape = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;

  const handleExportCSV = () => {
    const rows: string[] = [];

    if (viewMode === 'SUMMARY') {
      const headers =
        language === 'ne'
          ? ['क्र.सं.', 'सामग्री / शीर्षक', 'मुख्य वर्ग', 'कारोबार संख्या', 'जम्मा खर्च (डेबिट)', 'जम्मा आम्दानी/पूँजी (क्रेडिट)', 'खर्च हिस्सा (%)']
          : ['S.N.', 'Item / Sub-Category', 'Parent Category', 'Tx Count', 'Total Expense (Dr.)', 'Total Income/Capital (Cr.)', 'Expense Share (%)'];
      rows.push(headers.map(csvEscape).join(','));

      categorySummaryRows.forEach((r, idx) => {
        rows.push(
          [
            idx + 1,
            r.label,
            r.parentCategory || '-',
            r.count,
            r.expenseTotal || 0,
            r.incomeTotal || 0,
            `${r.expenseSharePct}%`,
          ]
            .map(csvEscape)
            .join(',')
        );
      });

      if (categorySummaryRows.length > 0) {
        const totalLabel = language === 'ne' ? 'जम्मा रकम (Total)' : 'Total';
        rows.push(['', totalLabel, '', summaryGrandCount, summaryGrandExpense, summaryGrandIncome, '100%'].map(csvEscape).join(','));
      }
    } else {
      const isAllTab = activeTab === 'ALL';
      const headers = isAllTab
        ? language === 'ne'
          ? ['क्र.सं.', 'मिति (वि.सं.)', 'प्रकार', 'सामग्री / उप-वर्ग', 'पार्टी / साझेदार', 'खाता', 'डेबिट (खर्च)', 'क्रेडिट (आम्दानी/पूँजी)', 'कैफियत']
          : ['S.N.', 'Date (B.S.)', 'Type', 'Item / Sub Category', 'Party/Partner', 'Payment Account', 'Debit (Dr.)', 'Credit (Cr.)', 'Notes']
        : language === 'ne'
          ? ['क्र.सं.', 'मिति (वि.सं.)', 'प्रकार', 'सामग्री / उप-वर्ग', 'पार्टी / साझेदार', 'खाता', 'रकम (रु.)', 'कैफियत']
          : ['S.N.', 'Date (B.S.)', 'Type', 'Item / Sub Category', 'Party/Partner', 'Payment Account', 'Amount (Rs.)', 'Notes'];

      rows.push(headers.map(csvEscape).join(','));

      filteredTx.forEach((tx, idx) => {
        const subCat = getDisplayCategory(tx);
        const displayNotes = getDisplayNotes(tx);
        const party = getPartyOrPartnerInfo(tx)?.name || getPartyName(tx.partyId);
        const acc = getAccountName(tx.accountId, tx.paymentMethod);
        const typeLabel =
          tx.type === 'INCOME'
            ? t.income || 'Income'
            : tx.type === 'EXPENSE'
            ? t.expense || 'Expense'
            : t.capitalInflow || 'Capital';

        if (isAllTab) {
          const debitVal = tx.type === 'EXPENSE' ? tx.amount : 0;
          const creditVal = tx.type === 'INCOME' || tx.type === 'CAPITAL_INFLOW' ? tx.amount : 0;
          rows.push(
            [
              idx + 1,
              formatDate(tx.dateBS),
              typeLabel,
              subCat,
              party,
              acc,
              debitVal || '',
              creditVal || '',
              displayNotes,
            ]
              .map(csvEscape)
              .join(',')
          );
        } else {
          rows.push(
            [
              idx + 1,
              formatDate(tx.dateBS),
              typeLabel,
              subCat,
              party,
              acc,
              tx.amount,
              displayNotes,
            ]
              .map(csvEscape)
              .join(',')
          );
        }
      });

      if (filteredTx.length > 0) {
        const totalLabel = language === 'ne' ? 'जम्मा रकम (Total)' : 'Total';
        if (isAllTab) {
          rows.push(['', '', '', '', '', totalLabel, filteredDebitTotal, filteredCreditTotal, ''].map(csvEscape).join(','));
        } else {
          rows.push(['', '', '', '', '', totalLabel, filteredAmountTotal, ''].map(csvEscape).join(','));
        }
      }
    }

    const csvContent = '\uFEFF' + rows.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const catSlug = selectedCategory !== 'ALL' ? `_${selectedCategory.replace(/\s+/g, '_')}` : '';
    const modeSlug = viewMode === 'SUMMARY' ? 'Item_Summary' : `Ledger_${activeTab}`;
    a.download = `Farm_${modeSlug}${catSlug}_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleEdit = (tx: Transaction) => {
    navigate('/transactions', { state: { editTransaction: tx } });
  };

  const handleConfirmDeleteTx = async () => {
    if (!deleteTargetTx || isDeletingTx) return;
    setIsDeletingTx(true);

    try {
      await runTransaction(db, async (transaction) => {
        const txRef = doc(db, 'transactions', deleteTargetTx.id);
        const txDoc = await transaction.get(txRef);
        if (!txDoc.exists()) throw new Error('Transaction does not exist!');

        const txData = txDoc.data() as Transaction;
        let accountRef = null;
        let accountDoc = null;
        if (txData.accountId && txData.paymentMethod !== 'CREDIT') {
          accountRef = doc(db, 'bankAccounts', txData.accountId);
          accountDoc = await transaction.get(accountRef);
        }

        let partyRef = null;
        let partyDoc = null;
        if (txData.partyId) {
          partyRef = doc(db, 'parties', txData.partyId);
          partyDoc = await transaction.get(partyRef);
        }

        if (accountRef && accountDoc && accountDoc.exists()) {
          const accData = accountDoc.data();
          let newBalance = Number(accData.currentBalance ?? accData.balance ?? 0);
          if (txData.type === 'INCOME' || txData.type === 'CAPITAL_INFLOW') newBalance -= Number(txData.amount) || 0;
          else if (txData.type === 'EXPENSE') newBalance += Number(txData.amount) || 0;
          transaction.update(accountRef, { currentBalance: newBalance });
        }

        if (partyRef && partyDoc && partyDoc.exists()) {
          const amt = Number(txData.amount) || 0;
          const effect = txData.partyBalanceEffect;
          let delta = 0;
          if (effect === 'ADD_DUE') delta = amt;
          else if (effect === 'REDUCE_DUE') delta = -amt;
          else if (effect !== 'NONE') delta = txData.paymentMethod === 'CREDIT' ? amt : -amt;

          const curPending = Number(partyDoc.data().pendingBalance) || 0;
          transaction.update(partyRef, { pendingBalance: curPending - delta });
        }

        transaction.delete(txRef);
      });
      setDeleteTargetTx(null);
    } catch (err) {
      console.error('Delete failed: ', err);
    } finally {
      setIsDeletingTx(false);
    }
  };

  const handlePrint = () => {
    const prevTitle = document.title;
    if (farmProfile.name) {
      document.title = `${farmProfile.name} - ${language === 'ne' ? 'वित्तीय प्रतिवेदन' : 'Financial Report'}`;
    }
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
    }, 500);
  };

  const loadSafeLogoDataUrl = async (url?: string): Promise<string> => {
    if (!url) return '';
    if (url.startsWith('data:')) return url;
    try {
      const resp = await fetch(url, { mode: 'cors' });
      if (!resp.ok) return '';
      const blob = await resp.blob();
      return await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => resolve('');
        reader.readAsDataURL(blob);
      });
    } catch {
      return '';
    }
  };

  const renderNodeToPng = async (node: HTMLElement, excludeFilter?: (n: HTMLElement) => boolean) => {
    const baseOpts = {
      pixelRatio: 2,
      backgroundColor: '#ffffff',
      cacheBust: true,
      filter: excludeFilter,
    };
    try {
      return await toPng(node, baseOpts);
    } catch {
      return await toPng(node, { ...baseOpts, skipFonts: true });
    }
  };

  const handleDownloadPDF = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const orientation: 'landscape' | 'portrait' =
        printOrientation === 'landscape' ? 'landscape' : 'portrait';

      const firstPageCapacity = orientation === 'landscape' ? 15 : 24;
      const nextPageCapacity = orientation === 'landscape' ? 19 : 29;

      const safeLogo = await loadSafeLogoDataUrl(farmProfile.logoUrl);
      setPdfLogoDataUrl(safeLogo);

      if (viewMode === 'SUMMARY') {
        const pages: CategorySummaryRow[][] = [];
        if (categorySummaryRows.length === 0) {
          pages.push([]);
        } else {
          pages.push(categorySummaryRows.slice(0, firstPageCapacity));
          let idx = firstPageCapacity;
          while (idx < categorySummaryRows.length) {
            pages.push(categorySummaryRows.slice(idx, idx + nextPageCapacity));
            idx += nextPageCapacity;
          }
        }
        setPdfPages(null);
        setPdfSummaryPages(pages);
      } else {
        const pages: LedgerTransaction[][] = [];
        if (filteredTx.length === 0) {
          pages.push([]);
        } else {
          pages.push(filteredTx.slice(0, firstPageCapacity));
          let idx = firstPageCapacity;
          while (idx < filteredTx.length) {
            pages.push(filteredTx.slice(idx, idx + nextPageCapacity));
            idx += nextPageCapacity;
          }
        }
        setPdfSummaryPages(null);
        setPdfPages(pages);
      }

      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 120)))
      );

      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }

      const container = pdfContainerRef.current;
      if (!container) throw new Error('PDF container not mounted');
      const sheetNodes = Array.from(container.querySelectorAll('.pdf-page-sheet')) as HTMLElement[];
      if (sheetNodes.length === 0) throw new Error('No PDF pages rendered');

      const pdf = new jsPDF({
        orientation,
        unit: 'mm',
        format: 'a4',
      });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();

      for (let i = 0; i < sheetNodes.length; i++) {
        if (i > 0) pdf.addPage();
        const imgData = await renderNodeToPng(sheetNodes[i]);
        pdf.addImage(imgData, 'PNG', 0, 0, pageWidth, pageHeight, undefined, 'FAST');
      }

      const safeName = (farmProfile.name || 'Farm').replace(/[\\/:*?"<>|]/g, '_');
      const catSlug = selectedCategory !== 'ALL' ? `_${selectedCategory.replace(/[\\/:*?"<>|\s]+/g, '_')}` : '';
      const modeSlug = viewMode === 'SUMMARY' ? 'Item_Summary' : `Ledger_${activeTab}`;
      pdf.save(`${safeName}_${modeSlug}${catSlug}_${new Date().toISOString().slice(0, 10)}.pdf`);
    } catch (err) {
      console.error('Failed to generate PDF:', err);
    } finally {
      setPdfPages(null);
      setPdfSummaryPages(null);
      setIsExportingPdf(false);
    }
  };

  const handleDownloadReceiptPDF = async () => {
    if (!previewTx || !receiptCardRef.current || isExportingReceiptPdf) return;
    setIsExportingReceiptPdf(true);
    try {
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }
      const imgData = await renderNodeToPng(
        receiptCardRef.current,
        (node) => !(node instanceof HTMLElement && node.dataset.pdfExclude === 'true')
      );
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pw = pdf.internal.pageSize.getWidth();
      const rect = receiptCardRef.current.getBoundingClientRect();
      const renderW = Math.min(130, pw - 30);
      const renderH = (rect.height / Math.max(rect.width, 1)) * renderW;
      const x = (pw - renderW) / 2;
      pdf.addImage(imgData, 'PNG', x, 18, renderW, renderH, undefined, 'FAST');
      pdf.save(`Receipt_${(previewTx.dateBS || 'tx').replace(/\s+/g, '_')}.pdf`);
    } catch (err) {
      console.error('Receipt PDF export error:', err);
    } finally {
      setIsExportingReceiptPdf(false);
    }
  };

  const activeTabLabel =
    viewMode === 'SUMMARY'
      ? language === 'ne'
        ? 'सामग्री / शीर्षक अनुसार खर्च सारांश'
        : 'Item & Category Expense Summary'
      : activeTab === 'ALL'
      ? language === 'ne'
        ? 'सबै कारोबार (Debit & Credit)'
        : 'All Transactions (Debit & Credit)'
      : activeTab === 'INCOME'
      ? t.income || 'Income'
      : activeTab === 'EXPENSE'
      ? t.expense || 'Expense'
      : t.capitalInflow || 'Capital / Equity';

  // Active visible column keys & proportional print/PDF width calculations
  const activeLedgerPrintableKeys: LedgerColKey[] = useMemo(() => {
    const base: LedgerColKey[] =
      activeTab === 'ALL'
        ? ['sn', 'date', 'category', 'party', 'account', 'debit', 'credit', 'notes']
        : ['sn', 'date', 'category', 'party', 'account', 'amount', 'notes'];
    const filtered = base.filter((k) => visibleLedgerCols[k]);
    return filtered.length > 0 ? filtered : ['sn'];
  }, [activeTab, visibleLedgerCols]);

  const activeSummaryPrintableKeys: SummaryColKey[] = useMemo(() => {
    const base: SummaryColKey[] = ['sn', 'category', 'parentCategory', 'count', 'expense', 'income', 'share'];
    const filtered = base.filter((k) => visibleSummaryCols[k]);
    return filtered.length > 0 ? filtered : ['sn'];
  }, [visibleSummaryCols]);

  const ledgerPrintableTotalWidth = useMemo(
    () =>
      activeLedgerPrintableKeys.reduce(
        (sum, k) => sum + (colWidths[`ledger_${k}`] ?? DEFAULT_COL_WIDTHS[`ledger_${k}`] ?? 120),
        0
      ),
    [activeLedgerPrintableKeys, colWidths]
  );

  const summaryPrintableTotalWidth = useMemo(
    () =>
      activeSummaryPrintableKeys.reduce(
        (sum, k) => sum + (colWidths[`summary_${k}`] ?? DEFAULT_COL_WIDTHS[`summary_${k}`] ?? 120),
        0
      ),
    [activeSummaryPrintableKeys, colWidths]
  );

  const ledgerLeadingColSpan = useMemo(
    () => (['sn', 'date', 'category', 'party', 'account'] as LedgerColKey[]).filter((k) => visibleLedgerCols[k]).length,
    [visibleLedgerCols]
  );

  const summaryLeadingColSpan = useMemo(
    () => (['sn', 'category', 'parentCategory'] as SummaryColKey[]).filter((k) => visibleSummaryCols[k]).length,
    [visibleSummaryCols]
  );

  const ledgerColumnOptions: { key: LedgerColKey; label: string }[] = useMemo(
    () => [
      { key: 'sn', label: t.sn || 'S.N.' },
      { key: 'date', label: t.dateBS || 'Date (B.S.)' },
      { key: 'category', label: language === 'ne' ? 'सामग्री / उप-वर्ग' : 'Item / Sub-Category' },
      { key: 'party', label: t.partyOrPartner || 'Party / Partner' },
      { key: 'account', label: language === 'ne' ? 'खाता' : 'Account' },
      ...(activeTab === 'ALL'
        ? [
            { key: 'debit' as LedgerColKey, label: language === 'ne' ? 'डेबिट (खर्च)' : 'Debit (Dr.)' },
            { key: 'credit' as LedgerColKey, label: language === 'ne' ? 'क्रेडिट (आम्दानी/पूँजी)' : 'Credit (Cr.)' },
          ]
        : [{ key: 'amount' as LedgerColKey, label: t.amount || 'Amount' }]),
      { key: 'notes', label: language === 'ne' ? 'कैफियत' : 'Remarks / Notes' },
    ],
    [activeTab, language, t]
  );

  const summaryColumnOptions: { key: SummaryColKey; label: string }[] = useMemo(
    () => [
      { key: 'sn', label: t.sn || 'S.N.' },
      { key: 'category', label: language === 'ne' ? 'सामग्री / शीर्षक' : 'Item / Sub-Category' },
      { key: 'parentCategory', label: language === 'ne' ? 'मुख्य वर्ग' : 'Parent Category' },
      { key: 'count', label: language === 'ne' ? 'संख्या' : 'Count' },
      { key: 'expense', label: language === 'ne' ? 'जम्मा खर्च (डेबिट)' : 'Total Expense (Dr.)' },
      { key: 'income', label: language === 'ne' ? 'जम्मा क्रेडिट' : 'Total Credit (Cr.)' },
      { key: 'share', label: language === 'ne' ? 'खर्च %' : 'Share %' },
    ],
    [language, t]
  );

  const hiddenColsCount =
    viewMode === 'SUMMARY'
      ? summaryColumnOptions.filter((c) => !visibleSummaryCols[c.key]).length
      : ledgerColumnOptions.filter((c) => !visibleLedgerCols[c.key]).length;

  const toggleLedgerCol = (key: LedgerColKey) => {
    setVisibleLedgerCols((prev) => {
      if (prev[key] && activeLedgerPrintableKeys.length <= 1) return prev;
      return { ...prev, [key]: !prev[key] };
    });
  };

  const toggleSummaryCol = (key: SummaryColKey) => {
    setVisibleSummaryCols((prev) => {
      if (prev[key] && activeSummaryPrintableKeys.length <= 1) return prev;
      return { ...prev, [key]: !prev[key] };
    });
  };

  return (
    <div className="space-y-6 print:space-y-4">
      <div className={previewTx ? 'print:hidden space-y-6 print:space-y-4' : 'space-y-6 print:space-y-4'}>
        <style>{`
          .finance-custom-table {
            table-layout: fixed;
          }
          .finance-custom-col {
            width: var(--col-px);
          }
          .finance-custom-row td {
            height: var(--row-h);
          }
          @media print {
            ${printOrientation !== 'auto' ? `@page { size: A4 ${printOrientation}; margin: 8mm; }` : ''}
            .finance-custom-table {
              width: 100% !important;
              min-width: 0 !important;
              table-layout: fixed !important;
            }
            .finance-custom-col {
              width: var(--col-pct) !important;
            }
            .finance-custom-row td {
              height: var(--row-h) !important;
            }
          }
        `}</style>

        {/* Top Page Title & Export Actions */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 print:hidden">
          <h1 className="text-2xl font-bold text-stone-800">{t.finance}</h1>
          <div className="flex flex-wrap items-center gap-2">
            {/* Customize Table Columns & Size Popover */}
            <div className="relative" ref={customizeRef}>
              <button
                type="button"
                onClick={() => setIsCustomizeOpen((prev) => !prev)}
                className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl border text-sm font-medium transition-colors ${
                  isCustomizeOpen || hiddenColsCount > 0
                    ? 'bg-amber-50 border-amber-300 text-amber-900'
                    : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
                }`}
              >
                <SlidersHorizontal size={16} />
                <span>{language === 'ne' ? 'टेबल / कोलम मिलाउनुहोस्' : 'Customize Table'}</span>
                {hiddenColsCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[11px] font-bold rounded-full bg-amber-600 text-white leading-none">
                    -{hiddenColsCount}
                  </span>
                )}
              </button>

              {isCustomizeOpen && (
                <div className="absolute right-0 sm:left-0 sm:right-auto mt-2 w-80 bg-white border border-stone-200 rounded-2xl shadow-2xl z-50 p-4 space-y-4">
                  <div className="flex items-center justify-between border-b border-stone-100 pb-2.5">
                    <div>
                      <h3 className="text-sm font-bold text-stone-800">
                        {language === 'ne' ? 'कोलम र Row साइज मिलाउनुहोस्' : 'Customize Columns & Rows'}
                      </h3>
                      <p className="text-[11px] text-stone-500">
                        {language === 'ne'
                          ? 'प्रिन्ट, PDF र स्क्रिन सबैमा लागू हुन्छ'
                          : 'Applies to Screen, Print & PDF'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsCustomizeOpen(false)}
                      className="p-1 text-stone-400 hover:text-stone-600 rounded-lg"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  {/* Column Toggles */}
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold text-stone-600">
                      {language === 'ne' ? 'देखाउने कोलमहरू छान्नुहोस्:' : 'Show / Hide Columns:'}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 max-h-52 overflow-y-auto pr-1">
                      {(viewMode === 'SUMMARY' ? summaryColumnOptions : ledgerColumnOptions).map((col) => {
                        const checked =
                          viewMode === 'SUMMARY'
                            ? visibleSummaryCols[col.key as SummaryColKey]
                            : visibleLedgerCols[col.key as LedgerColKey];
                        return (
                          <label
                            key={col.key}
                            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                              checked
                                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900 font-semibold'
                                : 'bg-stone-50 border-stone-200 text-stone-500'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                viewMode === 'SUMMARY'
                                  ? toggleSummaryCol(col.key as SummaryColKey)
                                  : toggleLedgerCol(col.key as LedgerColKey)
                              }
                              className="rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                            />
                            <span className="truncate">{col.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {/* Row Height Slider */}
                  <div className="space-y-1.5 pt-2 border-t border-stone-100">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-stone-600">
                        {language === 'ne' ? 'Row उचाइ (Row Height)' : 'Row Height'}
                      </span>
                      <span className="font-semibold text-emerald-700 tabular-nums">{rowHeightPx}px</span>
                    </div>
                    <input
                      type="range"
                      min={24}
                      max={90}
                      value={rowHeightPx}
                      onChange={(e) => setRowHeightPx(Number(e.target.value))}
                      className="w-full accent-emerald-600 cursor-pointer"
                    />
                    <p className="text-[11px] text-stone-500 leading-snug">
                      {language === 'ne'
                        ? 'सुझाव: माउसले टेबलको कोलम लाइन दायाँ-बायाँ वा Row को तल्लो लाइन तल-माथि तानेर पनि साइज मिलाउन सकिन्छ।'
                        : 'Tip: You can also drag any column right border or row bottom border directly with your mouse.'}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-stone-100 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={resetTableCustomization}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 transition-colors"
                    >
                      <RotateCcw size={13} />
                      <span>{language === 'ne' ? 'डिफल्ट रिसेट' : 'Reset Default'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsCustomizeOpen(false)}
                      className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
                    >
                      {language === 'ne' ? 'ठीक छ' : 'Done'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={handleExportCSV}
              className="flex items-center space-x-2 px-3.5 py-2 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 transition-colors text-sm font-medium"
            >
              <Download size={17} />
              <span>{language === 'ne' ? 'एक्सेल (Excel/CSV)' : 'Export Excel / CSV'}</span>
            </button>
            <select
              value={printOrientation}
              onChange={(e) => setPrintOrientation(e.target.value as 'auto' | 'landscape' | 'portrait')}
              title={language === 'ne' ? 'प्रिन्ट / PDF पेज ओरिएन्टेसन' : 'Print / PDF Page Orientation'}
              className="px-3 py-2 bg-white border border-stone-200 rounded-xl text-sm font-medium text-stone-700 focus:outline-none focus:ring-2 focus:ring-stone-400"
            >
              <option value="auto">{language === 'ne' ? 'ओरिएन्टेसन: स्वतः' : 'Orientation: Auto'}</option>
              <option value="landscape">{language === 'ne' ? 'तेर्सो (Landscape)' : 'Landscape'}</option>
              <option value="portrait">{language === 'ne' ? 'ठाडो (Portrait)' : 'Portrait'}</option>
            </select>
            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center space-x-2 px-3.5 py-2 bg-stone-800 text-white rounded-xl hover:bg-stone-900 transition-colors text-sm font-medium"
            >
              <Printer size={17} />
              <span>{language === 'ne' ? 'प्रिन्ट' : 'Print'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPDF}
              disabled={isExportingPdf}
              className="flex items-center space-x-2 px-3.5 py-2 bg-rose-600 text-white rounded-xl hover:bg-rose-700 transition-colors text-sm font-medium disabled:opacity-60"
            >
              {isExportingPdf ? <Loader2 size={17} className="animate-spin" /> : <FileDown size={17} />}
              <span>
                {isExportingPdf
                  ? language === 'ne'
                    ? 'बन्दैछ...'
                    : 'Generating...'
                  : language === 'ne'
                  ? 'PDF डाउनलोड'
                  : 'Download PDF'}
              </span>
            </button>
          </div>
        </div>

        {/* Print-only Farm Letterhead Header */}
        <div className="hidden print:block mb-4 pb-3 border-b-2 border-stone-300">
          <div className="flex items-center justify-center gap-4 text-center">
            {farmProfile.logoUrl && (
              <img
                src={farmProfile.logoUrl}
                alt={farmProfile.name || 'Farm Logo'}
                className="w-14 h-14 object-contain rounded-lg border border-stone-200"
              />
            )}
            <div>
              {farmProfile.name && (
                <h1 className="text-2xl font-extrabold text-stone-900 tracking-tight">{farmProfile.name}</h1>
              )}
              {farmProfile.address && (
                <p className="text-sm font-semibold text-stone-700 mt-0.5">{farmProfile.address}</p>
              )}
              {(farmProfile.panNumber || farmProfile.regNumber || farmProfile.phone || farmProfile.email) && (
                <p className="text-xs text-stone-600 mt-1 flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5">
                  {farmProfile.panNumber && (
                    <span>
                      {language === 'ne' ? 'प्यान / भ्याट नं.' : 'PAN/VAT'}: <strong>{farmProfile.panNumber}</strong>
                    </span>
                  )}
                  {farmProfile.regNumber && (
                    <span>
                      {language === 'ne' ? 'दर्ता नं.' : 'Reg. No.'}: <strong>{farmProfile.regNumber}</strong>
                    </span>
                  )}
                  {farmProfile.phone && (
                    <span>
                      {language === 'ne' ? 'मोबाइल नं.' : 'Phone'}: <strong>{farmProfile.phone}</strong>
                    </span>
                  )}
                  {farmProfile.email && (
                    <span>
                      {language === 'ne' ? 'इमेल' : 'Email'}: <strong>{farmProfile.email}</strong>
                    </span>
                  )}
                </p>
              )}
            </div>
          </div>
          <div className="mt-2.5 pt-2 border-t border-stone-200 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-700">
            <span className="font-bold">
              {language === 'ne' ? 'वित्तीय प्रतिवेदन' : 'Financial Report'} — {activeTabLabel}
            </span>
            <span>{language === 'ne' ? `मिति: ${formatDate(todayBS)}` : `Date: ${formatDate(todayBS)}`}</span>
          </div>
          {activeFilterDescription && (
            <div className="mt-1 text-[11px] text-stone-600 font-medium">{activeFilterDescription}</div>
          )}
        </div>

        {/* Top 4 KPI Cards (Screen only) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 print:hidden">
          <div className="bg-white p-6 rounded-2xl border border-stone-200 shadow-sm">
            <div className="flex items-center space-x-3 mb-2">
              <div className="p-2 bg-blue-100 text-blue-700 rounded-lg">
                <DollarSign size={20} />
              </div>
              <h3 className="text-stone-500 font-medium">{t.totalCapital}</h3>
            </div>
            <p className="text-2xl font-bold text-stone-800">{formatCurrency(totalCapital)}</p>
          </div>
          <div className="bg-white p-6 rounded-2xl border border-stone-200 shadow-sm">
            <div className="flex items-center space-x-3 mb-2">
              <div className="p-2 bg-emerald-100 text-emerald-700 rounded-lg">
                <TrendingUp size={20} />
              </div>
              <h3 className="text-stone-500 font-medium">{t.totalIncome}</h3>
            </div>
            <p className="text-2xl font-bold text-stone-800">{formatCurrency(totalIncome)}</p>
          </div>
          <div className="bg-white p-6 rounded-2xl border border-stone-200 shadow-sm">
            <div className="flex items-center space-x-3 mb-2">
              <div className="p-2 bg-rose-100 text-rose-700 rounded-lg">
                <TrendingDown size={20} />
              </div>
              <h3 className="text-stone-500 font-medium">{t.totalExpense}</h3>
            </div>
            <p className="text-2xl font-bold text-stone-800">{formatCurrency(totalExpense)}</p>
          </div>
          <div className="bg-white p-6 rounded-2xl border border-stone-200 shadow-sm">
            <div className="flex items-center space-x-3 mb-2">
              <div
                className={`p-2 rounded-lg ${
                  netProfit >= 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                }`}
              >
                <PieChart size={20} />
              </div>
              <h3 className="text-stone-500 font-medium">{t.netProfit}</h3>
            </div>
            <p className={`text-2xl font-bold ${netProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
              {formatCurrency(netProfit)}
            </p>
          </div>
        </div>

        {/* Main Report Card */}
        <div className="bg-white rounded-2xl border border-stone-200 shadow-sm print:shadow-none print:border-stone-300 print:rounded-none overflow-visible">
          {/* Card Header: View Mode Switcher + Transaction Type Tabs (Screen only) */}
          <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 p-4 sm:p-5 border-b border-stone-200 bg-stone-50/70 rounded-t-2xl print:hidden">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setViewMode('LEDGER')}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold transition-colors ${
                  viewMode === 'LEDGER'
                    ? 'bg-stone-800 text-white shadow-xs'
                    : 'bg-white text-stone-700 border border-stone-200 hover:bg-stone-100'
                }`}
              >
                <List size={16} />
                <span>{language === 'ne' ? 'कारोबार विवरण (Ledger)' : 'Detailed Ledger'}</span>
              </button>

              <button
                type="button"
                onClick={() => setViewMode('SUMMARY')}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold transition-colors ${
                  viewMode === 'SUMMARY'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100'
                }`}
              >
                <BarChart3 size={16} />
                <span>
                  {language === 'ne'
                    ? 'सामग्री अनुसार खर्च सारांश (1-Click)'
                    : 'Item / Category Summary (1-Click)'}
                </span>
              </button>
            </div>

            <div className="flex space-x-2 print:hidden overflow-x-auto w-full lg:w-auto pb-1 lg:pb-0">
              <button
                onClick={() => setActiveTab('ALL')}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'ALL'
                    ? 'bg-stone-800 text-white'
                    : 'bg-white text-stone-600 hover:bg-stone-100 border border-stone-200'
                }`}
              >
                {t.all || 'All'}
              </button>
              <button
                onClick={() => setActiveTab('INCOME')}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'INCOME'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white text-stone-600 hover:bg-stone-100 border border-stone-200'
                }`}
              >
                {t.income || 'Income'}
              </button>
              <button
                onClick={() => setActiveTab('EXPENSE')}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'EXPENSE'
                    ? 'bg-rose-600 text-white'
                    : 'bg-white text-stone-600 hover:bg-stone-100 border border-stone-200'
                }`}
              >
                {t.expense || 'Expense'}
              </button>
              <button
                onClick={() => setActiveTab('CAPITAL_INFLOW')}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'CAPITAL_INFLOW'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white text-stone-600 hover:bg-stone-100 border border-stone-200'
                }`}
              >
                {t.capitalInflow || 'Capital / Equity'}
              </button>
            </div>
          </div>

          {/* Sort & Filter Controls Bar (Screen only) */}
          <div className="p-4 border-b border-stone-200 bg-white space-y-3 print:hidden">
            {/* Search + Sort + Searchable Category Dropdown + Party + Account Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
              {/* Search */}
              <div className="relative lg:col-span-2">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    language === 'ne'
                      ? 'सामग्री, वर्ग, पार्टी वा कैफियत खोज्नुहोस्...'
                      : 'Search item, category, party or notes...'
                  }
                  className="w-full pl-9 pr-8 py-2 bg-stone-50 border border-stone-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label={language === 'ne' ? 'खोज खाली गर्नुहोस्' : 'Clear search'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 p-0.5"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {/* Sort Dropdown */}
              <div className="relative">
                <ArrowUpDown size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none" />
                {viewMode === 'LEDGER' ? (
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    className="w-full pl-8 pr-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-sm font-medium text-stone-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  >
                    <option value="DATE_DESC">{t.latestFirst || 'Latest Date First'}</option>
                    <option value="DATE_ASC">{t.oldestFirst || 'Oldest Date First'}</option>
                    <option value="AMOUNT_DESC">{t.amountHighLow || 'Amount: High to Low'}</option>
                    <option value="AMOUNT_ASC">{t.amountLowHigh || 'Amount: Low to High'}</option>
                    <option value="CATEGORY_ASC">
                      {language === 'ne' ? 'सामग्री / शीर्षक (A-Z)' : 'Item / Category (A-Z)'}
                    </option>
                  </select>
                ) : (
                  <select
                    value={summarySortBy}
                    onChange={(e) => setSummarySortBy(e.target.value as SummarySortOption)}
                    className="w-full pl-8 pr-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-sm font-medium text-stone-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    <option value="EXPENSE_DESC">
                      {language === 'ne' ? 'खर्च: धेरैबाट थोरै' : 'Expense: High to Low'}
                    </option>
                    <option value="INCOME_DESC">
                      {language === 'ne' ? 'आम्दानी: धेरैबाट थोरै' : 'Income: High to Low'}
                    </option>
                    <option value="COUNT_DESC">
                      {language === 'ne' ? 'कारोबार संख्या: धेरै पहिले' : 'Count: High to Low'}
                    </option>
                    <option value="NAME_ASC">
                      {language === 'ne' ? 'नाम (A-Z)' : 'Name (A-Z)'}
                    </option>
                  </select>
                )}
              </div>

              {/* Searchable Category / Item Filter Dropdown */}
              <div className="relative" ref={catDropdownRef}>
                <button
                  type="button"
                  onClick={() => setIsCatDropdownOpen((prev) => !prev)}
                  className={`w-full px-3 py-2 border rounded-xl text-sm font-medium flex items-center justify-between gap-1.5 transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-500/20 ${
                    selectedCategory !== 'ALL'
                      ? 'bg-emerald-50/70 border-emerald-300 text-emerald-900 pr-8'
                      : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  <span className="truncate text-left">
                    {selectedCategory === 'ALL'
                      ? language === 'ne'
                        ? 'सबै सामग्री / वर्ग'
                        : 'All Items / Categories'
                      : selectedCategory}
                  </span>
                  {selectedCategory === 'ALL' && (
                    <ChevronDown
                      size={15}
                      className={`text-stone-400 shrink-0 transition-transform ${
                        isCatDropdownOpen ? 'rotate-180' : ''
                      }`}
                    />
                  )}
                </button>
                {selectedCategory !== 'ALL' && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedCategory('ALL');
                    }}
                    aria-label={language === 'ne' ? 'फिल्टर हटाउनुहोस्' : 'Clear category filter'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-emerald-700 hover:text-rose-600 p-0.5"
                  >
                    <X size={14} />
                  </button>
                )}

                {isCatDropdownOpen && (
                  <div className="absolute z-40 left-0 sm:w-80 w-full mt-1.5 bg-white border border-stone-200 rounded-xl shadow-xl overflow-hidden">
                    <div className="p-2 border-b border-stone-100 bg-stone-50">
                      <div className="relative">
                        <Search
                          size={14}
                          className="absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400"
                        />
                        <input
                          type="text"
                          autoFocus
                          value={catDropdownSearch}
                          onChange={(e) => setCatDropdownSearch(e.target.value)}
                          placeholder={
                            language === 'ne'
                              ? 'सामग्री / शीर्षक खोज्नुहोस्...'
                              : 'Search item / category...'
                          }
                          className="w-full pl-8 pr-7 py-1.5 bg-white border border-stone-200 rounded-lg text-xs text-stone-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                        />
                        {catDropdownSearch && (
                          <button
                            type="button"
                            onClick={() => setCatDropdownSearch('')}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600"
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="max-h-64 overflow-y-auto divide-y divide-stone-100">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCategory('ALL');
                          setCatDropdownSearch('');
                          setIsCatDropdownOpen(false);
                        }}
                        className={`w-full px-3 py-2 text-left text-xs font-semibold flex items-center justify-between transition-colors ${
                          selectedCategory === 'ALL'
                            ? 'bg-emerald-50 text-emerald-800'
                            : 'text-stone-700 hover:bg-stone-50'
                        }`}
                      >
                        <span>
                          {language === 'ne' ? 'सबै सामग्री / वर्ग' : 'All Items / Categories'}
                        </span>
                        {selectedCategory === 'ALL' && (
                          <Check size={14} className="text-emerald-600 shrink-0" />
                        )}
                      </button>

                      {filteredCategoryDropdownOptions.length === 0 ? (
                        <div className="px-3 py-4 text-center text-xs text-stone-400">
                          {language === 'ne'
                            ? 'मिल्दो सामग्री / शीर्षक भेटिएन'
                            : 'No matching item or category'}
                        </div>
                      ) : (
                        filteredCategoryDropdownOptions.map((opt) => {
                          const isSelected = selectedCategory === opt.label;
                          return (
                            <button
                              key={opt.label}
                              type="button"
                              onClick={() => {
                                setSelectedCategory(opt.label);
                                setCatDropdownSearch('');
                                setIsCatDropdownOpen(false);
                              }}
                              className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                                isSelected
                                  ? 'bg-emerald-50 text-emerald-900 font-semibold'
                                  : 'text-stone-700 hover:bg-stone-50'
                              }`}
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="truncate">{opt.label}</span>
                                <span className="text-stone-400 shrink-0 tabular-nums">
                                  ({formatNumber(opt.count)})
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {opt.expenseSum > 0 && (
                                  <span className="text-rose-600 font-semibold tabular-nums">
                                    {formatCurrency(opt.expenseSum)}
                                  </span>
                                )}
                                {isSelected && (
                                  <Check size={14} className="text-emerald-600 shrink-0" />
                                )}
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Party / Partner Filter */}
              <select
                value={selectedPartyId}
                onChange={(e) => setSelectedPartyId(e.target.value)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-sm font-medium text-stone-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              >
                <option value="ALL">{language === 'ne' ? 'सबै पार्टी / साझेदार' : 'All Parties / Partners'}</option>
                {parties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
                {partners.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({language === 'ne' ? 'साझेदार' : 'Partner'})
                  </option>
                ))}
              </select>

              {/* Account Filter */}
              <select
                value={selectedAccountKey}
                onChange={(e) => setSelectedAccountKey(e.target.value)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-sm font-medium text-stone-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              >
                <option value="ALL">{language === 'ne' ? 'सबै खाता / माध्यम' : 'All Accounts'}</option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
                <option value="CREDIT">{t.creditUdharo || 'Credit (Udharo)'}</option>
              </select>
            </div>

            {/* Date From / Date To + Reset + Filtered Results Summary */}
            <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 pt-1">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1 max-w-xl">
                <div className="flex-1">
                  <NepaliDatePicker
                    value={dateFromBS}
                    onChange={setDateFromBS}
                    allowEmpty
                    placeholder={language === 'ne' ? 'सुरु मिति (देखि)' : 'From Date (B.S.)'}
                  />
                </div>
                <span className="text-stone-400 text-xs font-semibold text-center hidden sm:inline">–</span>
                <div className="flex-1">
                  <NepaliDatePicker
                    value={dateToBS}
                    onChange={setDateToBS}
                    allowEmpty
                    placeholder={language === 'ne' ? 'अन्त्य मिति (सम्म)' : 'To Date (B.S.)'}
                  />
                </div>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-stone-100 hover:bg-stone-200 text-stone-700 transition-colors whitespace-nowrap"
                  >
                    <RotateCcw size={13} />
                    <span>{language === 'ne' ? 'रिसेट' : 'Reset'}</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs font-semibold bg-stone-50 px-3.5 py-2 rounded-xl border border-stone-200">
                <span className="text-stone-600 tabular-nums">
                  {viewMode === 'SUMMARY'
                    ? `${formatNumber(categorySummaryRows.length)} ${language === 'ne' ? 'शीर्षक' : 'categories'}`
                    : `${formatNumber(filteredTx.length)} ${language === 'ne' ? 'कारोबार' : 'records'}`}
                </span>
                <span className="text-rose-600 tabular-nums">
                  {language === 'ne' ? 'खर्च:' : 'Dr:'} {formatCurrency(viewMode === 'SUMMARY' ? summaryGrandExpense : filteredDebitTotal)}
                </span>
                <span className="text-emerald-700 tabular-nums">
                  {language === 'ne' ? 'क्रेडिट:' : 'Cr:'} {formatCurrency(viewMode === 'SUMMARY' ? summaryGrandIncome : filteredCreditTotal)}
                </span>
              </div>
            </div>
          </div>

          {/* VIEW 1: Detailed Ledger Table */}
          {viewMode === 'LEDGER' && (
            <div className="overflow-x-auto print:overflow-visible">
              <table
                style={{
                  minWidth: `${ledgerPrintableTotalWidth + (colWidths.ledger_actions ?? 96)}px`,
                  ['--row-h' as string]: `${rowHeightPx}px`,
                }}
                className="finance-custom-table w-full text-left border-collapse text-xs sm:text-sm print:text-[11px] [&_th]:border [&_th]:border-stone-200 [&_td]:border [&_td]:border-stone-200"
              >
                <colgroup>
                  {activeLedgerPrintableKeys.map((k) => {
                    const w = colWidths[`ledger_${k}`] ?? DEFAULT_COL_WIDTHS[`ledger_${k}`] ?? 120;
                    const pct = (w / Math.max(ledgerPrintableTotalWidth, 1)) * 100;
                    return (
                      <col
                        key={k}
                        className="finance-custom-col"
                        style={
                          {
                            '--col-px': `${w}px`,
                            '--col-pct': `${pct.toFixed(2)}%`,
                          } as React.CSSProperties
                        }
                      />
                    );
                  })}
                  <col
                    className="print:hidden"
                    style={{ width: `${colWidths.ledger_actions ?? 96}px` }}
                  />
                </colgroup>
                <thead>
                  <tr className="bg-stone-50 border-b border-stone-200 text-stone-600 font-semibold text-xs sm:text-sm print:text-[11px]">
                    {visibleLedgerCols.sn && (
                      <th className="relative px-2 py-2 print:px-1.5 print:py-1 text-center select-none overflow-hidden">
                        <span className="block truncate">{t.sn}</span>
                        <div
                          onMouseDown={(e) => startColResize(e, 'ledger_sn')}
                          onDoubleClick={() => setColWidths((p) => ({ ...p, ledger_sn: DEFAULT_COL_WIDTHS.ledger_sn }))}
                          title={language === 'ne' ? 'कोलम चौडाइ तान्नुहोस्' : 'Drag to resize column'}
                          className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                        />
                      </th>
                    )}
                    {visibleLedgerCols.date && (
                      <th className="relative px-2.5 py-2 print:px-2 print:py-1 select-none overflow-hidden">
                        <span className="block truncate">{t.dateBS}</span>
                        <div
                          onMouseDown={(e) => startColResize(e, 'ledger_date')}
                          onDoubleClick={() => setColWidths((p) => ({ ...p, ledger_date: DEFAULT_COL_WIDTHS.ledger_date }))}
                          title={language === 'ne' ? 'कोलम चौडाइ तान्नुहोस्' : 'Drag to resize column'}
                          className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                        />
                      </th>
                    )}
                    {visibleLedgerCols.category && (
                      <th className="relative px-2.5 py-2 print:px-2 print:py-1 select-none overflow-hidden">
                        <span className="block truncate">
                          {language === 'ne' ? 'सामग्री / उप-वर्ग' : 'Item / Sub-Category'}
                        </span>
                        <div
                          onMouseDown={(e) => startColResize(e, 'ledger_category')}
                          onDoubleClick={() => setColWidths((p) => ({ ...p, ledger_category: DEFAULT_COL_WIDTHS.ledger_category }))}
                          title={language === 'ne' ? 'कोलम चौडाइ तान्नुहोस्' : 'Drag to resize column'}
                          className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                        />
                      </th>
                    )}
                    {visibleLedgerCols.party && (
                      <th className="relative px-2.5 py-2 print:px-2 print:py-1 select-none overflow-hidden">
                        <span className="block truncate">{t.partyOrPartner || 'Party / Partner'}</span>
                        <div
                          onMouseDown={(e) => startColResize(e, 'ledger_party')}
                          onDoubleClick={() => setColWidths((p) => ({ ...p, ledger_party: DEFAULT_COL_WIDTHS.ledger_party }))}
                          title={language === 'ne' ? 'कोलम चौडाइ तान्नुहोस्' : 'Drag to resize column'}
                          className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                        />
                      </th>
                    )}
                    {visibleLedgerCols.account && (
                      <th className="relative px-2.5 py-2 print:px-2 print:py-1 select-none overflow-hidden">
                        <span className="block truncate">{language === 'ne' ? 'खाता' : 'Account'}</span>
                        <div
                          onMouseDown={(e) => startColResize(e, 'ledger_account')}
                          onDoubleClick={() => setColWidths((p) => ({ ...p, ledger_account: DEFAULT_COL_WIDTHS.ledger_account }))}
                          title={language === 'ne' ? 'कोलम चौडाइ तान्नुहोस्' : 'Drag to resize column'}
                          className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                        />
                      </th>
                    )}
                    {activeTab === 'ALL' ? (
                      <>
                        {visibleLedgerCols.debit && (
                          <th className="relative px-2.5 py-2 print:px-2 print:py-1 text-right text-rose-700 select-none overflow-hidden">
                            <span className="block truncate">{language === 'ne' ? 'डेबिट (खर्च)' : 'Debit (Dr.)'}</span>
                            <div
                              onMouseDown={(e) => startColResize(e, 'ledger_debit')}
                              onDoubleClick={() => setColWidths((p) => ({ ...p, ledger_debit: DEFAULT_COL_WIDTHS.ledger_debit }))}
                              title={language === 'ne' ? 'कोलम चौडाइ तान्नुहोस्' : 'Drag to resize column'}
                              className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                            />
                          </th>
                        )}
                        {visibleLedgerCols.credit && (
                          <th className="relative px-2.5 py-2 print:px-2 print:py-1 text-right text-emerald-700 select-none overflow-hidden">
                            <span className="block truncate">
                              {language === 'ne' ? 'क्रेडिट (आम्दानी/पूँजी)' : 'Credit (Cr.)'}
                            </span>
                            <div
                              onMouseDown={(e) => startColResize(e, 'ledger_credit')}
                              onDoubleClick={() => setColWidths((p) => ({ ...p, ledger_credit: DEFAULT_COL_WIDTHS.ledger_credit }))}
                              title={language === 'ne' ? 'कोलम चौडाइ तान्नुहोस्' : 'Drag to resize column'}
                              className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                            />
                          </th>
                        )}
                      </>
                    ) : (
                      visibleLedgerCols.amount && (
                        <th className="relative px-2.5 py-2 print:px-2 print:py-1 text-right select-none overflow-hidden">
                          <span className="block truncate">{t.amount}</span>
                          <div
                            onMouseDown={(e) => startColResize(e, 'ledger_amount')}
                            onDoubleClick={() => setColWidths((p) => ({ ...p, ledger_amount: DEFAULT_COL_WIDTHS.ledger_amount }))}
                            title={language === 'ne' ? 'कोलम चौडाइ तान्नुहोस्' : 'Drag to resize column'}
                            className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                          />
                        </th>
                      )
                    )}
                    {visibleLedgerCols.notes && (
                      <th className="relative px-2.5 py-2 print:px-2 print:py-1 select-none overflow-hidden">
                        <span className="block truncate">{language === 'ne' ? 'कैफियत' : 'Remarks / Notes'}</span>
                        <div
                          onMouseDown={(e) => startColResize(e, 'ledger_notes')}
                          onDoubleClick={() => setColWidths((p) => ({ ...p, ledger_notes: DEFAULT_COL_WIDTHS.ledger_notes }))}
                          title={language === 'ne' ? 'कोलम चौडाइ तान्नुहोस्' : 'Drag to resize column'}
                          className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                        />
                      </th>
                    )}
                    <th className="relative px-2.5 py-2 text-center select-none print:hidden">
                      <span className="block truncate">{t.actions || 'Actions'}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTx.map((tx, idx) => {
                    const isDebit = tx.type === 'EXPENSE';
                    const isCredit = tx.type === 'INCOME' || tx.type === 'CAPITAL_INFLOW';
                    const rowDragHandle = (
                      <div
                        onMouseDown={startRowResize}
                        onClick={(e) => e.stopPropagation()}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setRowHeightPx(DEFAULT_ROW_HEIGHT);
                        }}
                        title={
                          language === 'ne'
                            ? 'Row उचाइ घटाउन/बढाउन तल-माथि तान्नुहोस् (डबल-क्लिक: डिफल्ट)'
                            : 'Drag to resize row height (double-click to reset)'
                        }
                        className="print:hidden absolute left-0 right-0 bottom-0 h-1.5 cursor-row-resize hover:bg-emerald-500/45 transition-colors z-10"
                      />
                    );
                    return (
                      <tr
                        key={tx.id || idx}
                        className="finance-custom-row border-b border-stone-100 hover:bg-stone-50 print:border-stone-200"
                      >
                        {visibleLedgerCols.sn && (
                          <td className="relative px-2 py-1 print:px-1.5 print:py-1 text-center text-stone-600 tabular-nums">
                            {idx + 1}
                            {rowDragHandle}
                          </td>
                        )}
                        {visibleLedgerCols.date && (
                          <td className="relative px-2.5 py-1 print:px-2 print:py-1 whitespace-nowrap overflow-hidden text-ellipsis text-stone-600 tabular-nums">
                            {formatDate(tx.dateBS)}
                            {rowDragHandle}
                          </td>
                        )}
                        {visibleLedgerCols.category && (
                          <td className="relative px-2.5 py-1 print:px-2 print:py-1 break-words whitespace-normal leading-snug text-stone-800 font-medium">
                            {getDisplayCategory(tx)}
                            {rowDragHandle}
                          </td>
                        )}
                        {visibleLedgerCols.party && (
                          <td className="relative px-2.5 py-1 print:px-2 print:py-1 break-words whitespace-normal leading-snug text-stone-700">
                            {(() => {
                              const info = getPartyOrPartnerInfo(tx);
                              if (!info) return <span className="text-stone-400 font-normal">-</span>;
                              return (
                                <div className="flex flex-wrap items-center gap-1">
                                  <span className="font-semibold text-stone-900">{info.name}</span>
                                  <span
                                    className={`text-[10px] px-1.5 py-0.5 leading-none rounded border font-medium whitespace-nowrap ${info.badgeColor}`}
                                  >
                                    {info.badgeLabel}
                                  </span>
                                </div>
                              );
                            })()}
                            {rowDragHandle}
                          </td>
                        )}
                        {visibleLedgerCols.account && (
                          <td className="relative px-2.5 py-1 print:px-2 print:py-1 break-words whitespace-normal leading-snug text-stone-600">
                            {getAccountName(tx.accountId, tx.paymentMethod)}
                            {rowDragHandle}
                          </td>
                        )}
                        {activeTab === 'ALL' ? (
                          <>
                            {visibleLedgerCols.debit && (
                              <td className="relative px-2.5 py-1 print:px-2 print:py-1 text-right font-semibold tabular-nums whitespace-nowrap overflow-hidden text-rose-600">
                                {isDebit ? formatCurrency(tx.amount) : <span className="text-stone-300 font-normal">-</span>}
                                {rowDragHandle}
                              </td>
                            )}
                            {visibleLedgerCols.credit && (
                              <td
                                className={`relative px-2.5 py-1 print:px-2 print:py-1 text-right font-semibold tabular-nums whitespace-nowrap overflow-hidden ${
                                  tx.type === 'CAPITAL_INFLOW' ? 'text-indigo-600' : 'text-emerald-600'
                                }`}
                              >
                                {isCredit ? formatCurrency(tx.amount) : <span className="text-stone-300 font-normal">-</span>}
                                {rowDragHandle}
                              </td>
                            )}
                          </>
                        ) : (
                          visibleLedgerCols.amount && (
                            <td
                              className={`relative px-2.5 py-1 print:px-2 print:py-1 text-right font-medium tabular-nums whitespace-nowrap overflow-hidden ${
                                tx.type === 'INCOME'
                                  ? 'text-emerald-600'
                                  : tx.type === 'CAPITAL_INFLOW'
                                  ? 'text-indigo-600'
                                  : 'text-rose-600'
                              }`}
                            >
                              {formatCurrency(tx.amount)}
                              {rowDragHandle}
                            </td>
                          )
                        )}
                        {visibleLedgerCols.notes && (
                          <td
                            className="relative px-2.5 py-1 print:px-2 print:py-1 text-stone-700 whitespace-normal break-words leading-snug"
                            title={getDisplayNotes(tx)}
                          >
                            {getDisplayNotes(tx) ? getDisplayNotes(tx) : <span className="text-stone-300">-</span>}
                            {rowDragHandle}
                          </td>
                        )}
                        <td className="relative px-2 py-1 text-center whitespace-nowrap print:hidden">
                          <div className="inline-flex justify-center items-center space-x-1">
                            <button
                              onClick={() => setPreviewTx(tx)}
                              className="text-stone-400 hover:text-emerald-600 p-1 rounded-lg hover:bg-emerald-50 transition-colors"
                              title="Preview Receipt"
                            >
                              <Eye size={15} />
                            </button>
                            {tx.isPartnerOpening ? (
                              <button
                                onClick={() => navigate('/parties')}
                                className="text-stone-400 hover:text-blue-600 p-1 rounded-lg hover:bg-blue-50 transition-colors"
                                title={language === 'ne' ? 'साझेदार मेनुबाट सम्पादन गर्नुहोस्' : 'Manage in Parties'}
                              >
                                <Edit2 size={15} />
                              </button>
                            ) : (
                              <>
                                <button
                                  onClick={() => handleEdit(tx)}
                                  className="text-stone-400 hover:text-blue-600 p-1 rounded-lg hover:bg-blue-50 transition-colors"
                                  title="Edit"
                                >
                                  <Edit2 size={15} />
                                </button>
                                <button
                                  onClick={() => setDeleteTargetTx(tx)}
                                  className="text-stone-400 hover:text-rose-600 p-1 rounded-lg hover:bg-rose-50 transition-colors"
                                  title="Delete"
                                >
                                  <Trash2 size={15} />
                                </button>
                              </>
                            )}
                          </div>
                          {rowDragHandle}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredTx.length === 0 && (
                    <tr>
                      <td colSpan={activeLedgerPrintableKeys.length + 1} className="p-8 text-center text-stone-500">
                        {t.noData}
                      </td>
                    </tr>
                  )}
                </tbody>
                {filteredTx.length > 0 && (
                  <tfoot>
                    <tr className="bg-stone-100 font-bold text-stone-900 border-t-2 border-stone-300 text-xs sm:text-sm print:text-[11px]">
                      {ledgerLeadingColSpan > 0 && (
                        <td colSpan={ledgerLeadingColSpan} className="px-2.5 py-2 print:px-2 print:py-1 text-right whitespace-nowrap">
                          {language === 'ne' ? 'जम्मा रकम (Total)' : 'Total'}
                        </td>
                      )}
                      {activeTab === 'ALL' ? (
                        <>
                          {visibleLedgerCols.debit && (
                            <td className="px-2.5 py-2 print:px-2 print:py-1 text-right text-rose-700 tabular-nums whitespace-nowrap">
                              {formatCurrency(filteredDebitTotal)}
                            </td>
                          )}
                          {visibleLedgerCols.credit && (
                            <td className="px-2.5 py-2 print:px-2 print:py-1 text-right text-emerald-700 tabular-nums whitespace-nowrap">
                              {formatCurrency(filteredCreditTotal)}
                            </td>
                          )}
                        </>
                      ) : (
                        visibleLedgerCols.amount && (
                          <td
                            className={`px-2.5 py-2 print:px-2 print:py-1 text-right tabular-nums whitespace-nowrap ${
                              activeTab === 'INCOME'
                                ? 'text-emerald-700'
                                : activeTab === 'EXPENSE'
                                ? 'text-rose-700'
                                : 'text-indigo-700'
                            }`}
                          >
                            {formatCurrency(filteredAmountTotal)}
                          </td>
                        )
                      )}
                      {visibleLedgerCols.notes && (
                        <td className="px-2.5 py-2 print:px-2 print:py-1 text-xs text-stone-500 font-medium">
                          {ledgerLeadingColSpan === 0 ? (language === 'ne' ? 'जम्मा' : 'Total') : ''}
                        </td>
                      )}
                      <td className="px-2.5 py-2 print:hidden"></td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}

          {/* VIEW 2: One-Click Item / Category Expense Breakdown Summary Table */}
          {viewMode === 'SUMMARY' && (
            <div className="overflow-x-auto print:overflow-visible">
              <table
                style={{
                  minWidth: `${summaryPrintableTotalWidth + (colWidths.summary_details ?? 96)}px`,
                  ['--row-h' as string]: `${rowHeightPx}px`,
                }}
                className="finance-custom-table w-full text-left border-collapse text-xs sm:text-sm print:text-[11px] [&_th]:border [&_th]:border-stone-200 [&_td]:border [&_td]:border-stone-200"
              >
                <colgroup>
                  {activeSummaryPrintableKeys.map((k) => {
                    const w = colWidths[`summary_${k}`] ?? DEFAULT_COL_WIDTHS[`summary_${k}`] ?? 120;
                    const pct = (w / Math.max(summaryPrintableTotalWidth, 1)) * 100;
                    return (
                      <col
                        key={k}
                        className="finance-custom-col"
                        style={
                          {
                            '--col-px': `${w}px`,
                            '--col-pct': `${pct.toFixed(2)}%`,
                          } as React.CSSProperties
                        }
                      />
                    );
                  })}
                  <col
                    className="print:hidden"
                    style={{ width: `${colWidths.summary_details ?? 96}px` }}
                  />
                </colgroup>
                <thead>
                  <tr className="bg-stone-50 border-b border-stone-200 text-stone-600 font-semibold text-xs sm:text-sm print:text-[11px]">
                    {visibleSummaryCols.sn && (
                      <th className="relative px-2 py-2 print:px-1.5 print:py-1 text-center select-none overflow-hidden">
                        <span className="block truncate">{t.sn}</span>
                        <div
                          onMouseDown={(e) => startColResize(e, 'summary_sn')}
                          onDoubleClick={() => setColWidths((p) => ({ ...p, summary_sn: DEFAULT_COL_WIDTHS.summary_sn }))}
                          className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                        />
                      </th>
                    )}
                    {visibleSummaryCols.category && (
                      <th className="relative px-2.5 py-2 print:px-2 print:py-1 select-none overflow-hidden">
                        <span className="block truncate">{language === 'ne' ? 'सामग्री / शीर्षक' : 'Item / Sub-Category'}</span>
                        <div
                          onMouseDown={(e) => startColResize(e, 'summary_category')}
                          onDoubleClick={() => setColWidths((p) => ({ ...p, summary_category: DEFAULT_COL_WIDTHS.summary_category }))}
                          className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                        />
                      </th>
                    )}
                    {visibleSummaryCols.parentCategory && (
                      <th className="relative px-2.5 py-2 print:px-2 print:py-1 select-none overflow-hidden">
                        <span className="block truncate">{language === 'ne' ? 'मुख्य वर्ग' : 'Parent Category'}</span>
                        <div
                          onMouseDown={(e) => startColResize(e, 'summary_parentCategory')}
                          onDoubleClick={() => setColWidths((p) => ({ ...p, summary_parentCategory: DEFAULT_COL_WIDTHS.summary_parentCategory }))}
                          className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                        />
                      </th>
                    )}
                    {visibleSummaryCols.count && (
                      <th className="relative px-2.5 py-2 print:px-2 print:py-1 text-center select-none overflow-hidden">
                        <span className="block truncate">{language === 'ne' ? 'संख्या' : 'Count'}</span>
                        <div
                          onMouseDown={(e) => startColResize(e, 'summary_count')}
                          onDoubleClick={() => setColWidths((p) => ({ ...p, summary_count: DEFAULT_COL_WIDTHS.summary_count }))}
                          className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                        />
                      </th>
                    )}
                    {visibleSummaryCols.expense && (
                      <th className="relative px-2.5 py-2 print:px-2 print:py-1 text-right text-rose-700 select-none overflow-hidden">
                        <span className="block truncate">{language === 'ne' ? 'जम्मा खर्च (डेबिट)' : 'Total Expense (Dr.)'}</span>
                        <div
                          onMouseDown={(e) => startColResize(e, 'summary_expense')}
                          onDoubleClick={() => setColWidths((p) => ({ ...p, summary_expense: DEFAULT_COL_WIDTHS.summary_expense }))}
                          className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                        />
                      </th>
                    )}
                    {visibleSummaryCols.income && (
                      <th className="relative px-2.5 py-2 print:px-2 print:py-1 text-right text-emerald-700 select-none overflow-hidden">
                        <span className="block truncate">{language === 'ne' ? 'जम्मा आम्दानी/पूँजी (क्रेडिट)' : 'Total Credit (Cr.)'}</span>
                        <div
                          onMouseDown={(e) => startColResize(e, 'summary_income')}
                          onDoubleClick={() => setColWidths((p) => ({ ...p, summary_income: DEFAULT_COL_WIDTHS.summary_income }))}
                          className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                        />
                      </th>
                    )}
                    {visibleSummaryCols.share && (
                      <th className="relative px-2.5 py-2 print:px-2 print:py-1 text-right select-none overflow-hidden">
                        <span className="block truncate">{language === 'ne' ? 'खर्च %' : 'Share %'}</span>
                        <div
                          onMouseDown={(e) => startColResize(e, 'summary_share')}
                          onDoubleClick={() => setColWidths((p) => ({ ...p, summary_share: DEFAULT_COL_WIDTHS.summary_share }))}
                          className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                        />
                      </th>
                    )}
                    <th className="px-2.5 py-2 text-center select-none print:hidden">
                      <span className="block truncate">{language === 'ne' ? 'विवरण' : 'Details'}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {categorySummaryRows.map((row, idx) => {
                    const rowDragHandle = (
                      <div
                        onMouseDown={startRowResize}
                        onClick={(e) => e.stopPropagation()}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setRowHeightPx(DEFAULT_ROW_HEIGHT);
                        }}
                        title={
                          language === 'ne'
                            ? 'Row उचाइ घटाउन/बढाउन तल-माथि तान्नुहोस्'
                            : 'Drag to resize row height'
                        }
                        className="print:hidden absolute left-0 right-0 bottom-0 h-1.5 cursor-row-resize hover:bg-emerald-500/45 transition-colors z-10"
                      />
                    );
                    return (
                      <tr
                        key={row.key}
                        onClick={() => {
                          setSelectedCategory(row.label);
                          setViewMode('LEDGER');
                        }}
                        className="finance-custom-row border-b border-stone-100 hover:bg-indigo-50/40 cursor-pointer print:border-stone-200 transition-colors"
                      >
                        {visibleSummaryCols.sn && (
                          <td className="relative px-2 py-1 print:px-1.5 print:py-1 text-center text-stone-600 tabular-nums">
                            {idx + 1}
                            {rowDragHandle}
                          </td>
                        )}
                        {visibleSummaryCols.category && (
                          <td className="relative px-2.5 py-1 print:px-2 print:py-1 font-semibold text-stone-800 break-words whitespace-normal leading-snug">
                            {row.label}
                            {rowDragHandle}
                          </td>
                        )}
                        {visibleSummaryCols.parentCategory && (
                          <td className="relative px-2.5 py-1 print:px-2 print:py-1 text-stone-500 break-words whitespace-normal leading-snug">
                            {row.parentCategory || '-'}
                            {rowDragHandle}
                          </td>
                        )}
                        {visibleSummaryCols.count && (
                          <td className="relative px-2.5 py-1 print:px-2 print:py-1 text-center text-stone-700 tabular-nums whitespace-nowrap">
                            {formatNumber(row.count)}
                            {rowDragHandle}
                          </td>
                        )}
                        {visibleSummaryCols.expense && (
                          <td className="relative px-2.5 py-1 print:px-2 print:py-1 text-right font-bold text-rose-600 tabular-nums whitespace-nowrap">
                            {row.expenseTotal > 0 ? formatCurrency(row.expenseTotal) : '-'}
                            {rowDragHandle}
                          </td>
                        )}
                        {visibleSummaryCols.income && (
                          <td className="relative px-2.5 py-1 print:px-2 print:py-1 text-right font-bold text-emerald-600 tabular-nums whitespace-nowrap">
                            {row.incomeTotal > 0 ? formatCurrency(row.incomeTotal) : '-'}
                            {rowDragHandle}
                          </td>
                        )}
                        {visibleSummaryCols.share && (
                          <td className="relative px-2.5 py-1 print:px-2 print:py-1 text-right text-stone-600 tabular-nums whitespace-nowrap">
                            {row.expenseTotal > 0 ? `${row.expenseSharePct}%` : '-'}
                            {rowDragHandle}
                          </td>
                        )}
                        <td className="relative px-2.5 py-1 text-center whitespace-nowrap print:hidden">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-xs font-semibold">
                            <Eye size={13} />
                            <span>{language === 'ne' ? 'हेर्नुहोस्' : 'View'}</span>
                          </span>
                          {rowDragHandle}
                        </td>
                      </tr>
                    );
                  })}
                  {categorySummaryRows.length === 0 && (
                    <tr>
                      <td colSpan={activeSummaryPrintableKeys.length + 1} className="p-8 text-center text-stone-500">
                        {t.noData}
                      </td>
                    </tr>
                  )}
                </tbody>
                {categorySummaryRows.length > 0 && (
                  <tfoot>
                    <tr className="bg-stone-100 font-bold text-stone-900 border-t-2 border-stone-300 text-xs sm:text-sm print:text-[11px]">
                      {summaryLeadingColSpan > 0 && (
                        <td colSpan={summaryLeadingColSpan} className="px-2.5 py-2 print:px-2 print:py-1 text-right whitespace-nowrap">
                          {language === 'ne' ? 'जम्मा रकम (Total)' : 'Total'}
                        </td>
                      )}
                      {visibleSummaryCols.count && (
                        <td className="px-2.5 py-2 print:px-2 print:py-1 text-center tabular-nums whitespace-nowrap">
                          {formatNumber(summaryGrandCount)}
                        </td>
                      )}
                      {visibleSummaryCols.expense && (
                        <td className="px-2.5 py-2 print:px-2 print:py-1 text-right text-rose-700 tabular-nums whitespace-nowrap">
                          {formatCurrency(summaryGrandExpense)}
                        </td>
                      )}
                      {visibleSummaryCols.income && (
                        <td className="px-2.5 py-2 print:px-2 print:py-1 text-right text-emerald-700 tabular-nums whitespace-nowrap">
                          {formatCurrency(summaryGrandIncome)}
                        </td>
                      )}
                      {visibleSummaryCols.share && (
                        <td className="px-2.5 py-2 print:px-2 print:py-1 text-right tabular-nums whitespace-nowrap">100%</td>
                      )}
                      <td className="px-2.5 py-2 print:hidden"></td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Offscreen Paginated A4 Sheets for Direct PDF Export (Supports BOTH Detailed Ledger and Item Summary) */}
      {(pdfPages || pdfSummaryPages) && (
        <div
          ref={pdfContainerRef}
          aria-hidden="true"
          className="fixed left-[-10000px] top-0 pointer-events-none z-[-1] bg-white"
        >
          {(() => {
            const isLandscape = printOrientation === 'landscape';
            const firstPageSize = isLandscape ? 15 : 24;
            const nextPageSize = isLandscape ? 19 : 29;
            const totalPages = pdfSummaryPages ? pdfSummaryPages.length : pdfPages?.length || 1;
            const pagesArr = pdfSummaryPages || pdfPages || [];

            return pagesArr.map((pageRows, pageIndex) => {
              const isFirst = pageIndex === 0;
              const isLast = pageIndex === totalPages - 1;
              const startIndex = isFirst ? 0 : firstPageSize + (pageIndex - 1) * nextPageSize;

              return (
                <div
                  key={pageIndex}
                  style={{
                    width: isLandscape ? '1122px' : '794px',
                    height: isLandscape ? '793px' : '1122px',
                    padding: '28px',
                  }}
                  className="pdf-page-sheet bg-white text-stone-900 flex flex-col justify-between box-border"
                >
                  <div>
                    {isFirst ? (
                      <div className="mb-3 pb-2.5 border-b-2 border-stone-300">
                        <div className="flex items-center justify-center gap-3 text-center">
                          {pdfLogoDataUrl && (
                            <img
                              src={pdfLogoDataUrl}
                              alt="Farm Logo"
                              className="w-12 h-12 object-contain rounded-lg border border-stone-200"
                            />
                          )}
                          <div>
                            {farmProfile.name && (
                              <h1 className="text-xl font-extrabold text-stone-900">{farmProfile.name}</h1>
                            )}
                            {farmProfile.address && (
                              <p className="text-xs font-semibold text-stone-700 mt-0.5">{farmProfile.address}</p>
                            )}
                            {(farmProfile.panNumber || farmProfile.regNumber || farmProfile.phone || farmProfile.email) && (
                              <p className="text-[11px] text-stone-600 mt-0.5 flex flex-wrap items-center justify-center gap-x-3">
                                {farmProfile.panNumber && (
                                  <span>
                                    {language === 'ne' ? 'प्यान/भ्याट नं.' : 'PAN/VAT'}: <strong>{farmProfile.panNumber}</strong>
                                  </span>
                                )}
                                {farmProfile.regNumber && (
                                  <span>
                                    {language === 'ne' ? 'दर्ता नं.' : 'Reg. No.'}: <strong>{farmProfile.regNumber}</strong>
                                  </span>
                                )}
                                {farmProfile.phone && (
                                  <span>
                                    {language === 'ne' ? 'मोबाइल नं.' : 'Phone'}: <strong>{farmProfile.phone}</strong>
                                  </span>
                                )}
                                {farmProfile.email && (
                                  <span>
                                    {language === 'ne' ? 'इमेल' : 'Email'}: <strong>{farmProfile.email}</strong>
                                  </span>
                                )}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="mt-2 pt-1.5 border-t border-stone-200 flex items-center justify-between text-[11px] text-stone-700">
                          <span className="font-bold">
                            {language === 'ne' ? 'वित्तीय प्रतिवेदन' : 'Financial Report'} — {activeTabLabel}
                          </span>
                          <span>{language === 'ne' ? `मिति: ${formatDate(todayBS)}` : `Date: ${formatDate(todayBS)}`}</span>
                        </div>
                        {activeFilterDescription && (
                          <div className="mt-1 text-[10px] text-stone-600 font-medium">{activeFilterDescription}</div>
                        )}
                      </div>
                    ) : (
                      <div className="mb-2 pb-1.5 border-b border-stone-300 flex items-center justify-between text-[11px] text-stone-600">
                        <span className="font-bold text-stone-800">
                          {farmProfile.name || t.finance} — {activeTabLabel}
                        </span>
                        <span>{language === 'ne' ? `मिति: ${formatDate(todayBS)}` : `Date: ${formatDate(todayBS)}`}</span>
                      </div>
                    )}

                    {pdfSummaryPages ? (
                      <table
                        style={{ tableLayout: 'fixed' }}
                        className="w-full text-left border-collapse text-[11px] [&_th]:border [&_th]:border-stone-300 [&_td]:border [&_td]:border-stone-300"
                      >
                        <colgroup>
                          {activeSummaryPrintableKeys.map((k) => {
                            const w = colWidths[`summary_${k}`] ?? DEFAULT_COL_WIDTHS[`summary_${k}`] ?? 120;
                            const pct = (w / Math.max(summaryPrintableTotalWidth, 1)) * 100;
                            return <col key={k} style={{ width: `${pct.toFixed(2)}%` }} />;
                          })}
                        </colgroup>
                        <thead>
                          <tr className="bg-stone-100 text-stone-700 font-semibold">
                            {visibleSummaryCols.sn && <th className="px-1.5 py-1.5 text-center">{t.sn}</th>}
                            {visibleSummaryCols.category && (
                              <th className="px-2 py-1.5">
                                {language === 'ne' ? 'सामग्री / शीर्षक' : 'Item / Sub-Category'}
                              </th>
                            )}
                            {visibleSummaryCols.parentCategory && (
                              <th className="px-2 py-1.5">
                                {language === 'ne' ? 'मुख्य वर्ग' : 'Parent Category'}
                              </th>
                            )}
                            {visibleSummaryCols.count && (
                              <th className="px-2 py-1.5 text-center">{language === 'ne' ? 'संख्या' : 'Count'}</th>
                            )}
                            {visibleSummaryCols.expense && (
                              <th className="px-2 py-1.5 text-right text-rose-700">
                                {language === 'ne' ? 'जम्मा खर्च (डेबिट)' : 'Total Expense (Dr.)'}
                              </th>
                            )}
                            {visibleSummaryCols.income && (
                              <th className="px-2 py-1.5 text-right text-emerald-700">
                                {language === 'ne' ? 'जम्मा क्रेडिट' : 'Total Credit (Cr.)'}
                              </th>
                            )}
                            {visibleSummaryCols.share && (
                              <th className="px-2 py-1.5 text-right">{language === 'ne' ? 'खर्च %' : 'Share %'}</th>
                            )}
                          </tr>
                        </thead>
                        <tbody>
                          {(pageRows as CategorySummaryRow[]).map((row, rowIdx) => {
                            const globalIdx = startIndex + rowIdx;
                            return (
                              <tr key={row.key} style={{ height: `${rowHeightPx}px` }} className="bg-white">
                                {visibleSummaryCols.sn && (
                                  <td className="px-1.5 py-1 text-center text-stone-600 tabular-nums">{globalIdx + 1}</td>
                                )}
                                {visibleSummaryCols.category && (
                                  <td className="px-2 py-1 font-semibold text-stone-800 break-words leading-snug">{row.label}</td>
                                )}
                                {visibleSummaryCols.parentCategory && (
                                  <td className="px-2 py-1 text-stone-600 break-words leading-snug">{row.parentCategory || '-'}</td>
                                )}
                                {visibleSummaryCols.count && (
                                  <td className="px-2 py-1 text-center text-stone-700 tabular-nums">{formatNumber(row.count)}</td>
                                )}
                                {visibleSummaryCols.expense && (
                                  <td className="px-2 py-1 text-right font-semibold text-rose-600 tabular-nums whitespace-nowrap">
                                    {row.expenseTotal > 0 ? formatCurrency(row.expenseTotal) : '-'}
                                  </td>
                                )}
                                {visibleSummaryCols.income && (
                                  <td className="px-2 py-1 text-right font-semibold text-emerald-600 tabular-nums whitespace-nowrap">
                                    {row.incomeTotal > 0 ? formatCurrency(row.incomeTotal) : '-'}
                                  </td>
                                )}
                                {visibleSummaryCols.share && (
                                  <td className="px-2 py-1 text-right text-stone-600 tabular-nums whitespace-nowrap">
                                    {row.expenseTotal > 0 ? `${row.expenseSharePct}%` : '-'}
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                        {isLast && categorySummaryRows.length > 0 && (
                          <tfoot>
                            <tr className="bg-stone-100 font-bold text-stone-900">
                              {summaryLeadingColSpan > 0 && (
                                <td colSpan={summaryLeadingColSpan} className="px-2 py-1.5 text-right whitespace-nowrap">
                                  {language === 'ne' ? 'जम्मा रकम (Total)' : 'Total'}
                                </td>
                              )}
                              {visibleSummaryCols.count && (
                                <td className="px-2 py-1.5 text-center tabular-nums">{formatNumber(summaryGrandCount)}</td>
                              )}
                              {visibleSummaryCols.expense && (
                                <td className="px-2 py-1.5 text-right text-rose-700 tabular-nums whitespace-nowrap">
                                  {formatCurrency(summaryGrandExpense)}
                                </td>
                              )}
                              {visibleSummaryCols.income && (
                                <td className="px-2 py-1.5 text-right text-emerald-700 tabular-nums whitespace-nowrap">
                                  {formatCurrency(summaryGrandIncome)}
                                </td>
                              )}
                              {visibleSummaryCols.share && (
                                <td className="px-2 py-1.5 text-right tabular-nums">100%</td>
                              )}
                            </tr>
                          </tfoot>
                        )}
                      </table>
                    ) : (
                      <table
                        style={{ tableLayout: 'fixed' }}
                        className="w-full text-left border-collapse text-[11px] [&_th]:border [&_th]:border-stone-300 [&_td]:border [&_td]:border-stone-300"
                      >
                        <colgroup>
                          {activeLedgerPrintableKeys.map((k) => {
                            const w = colWidths[`ledger_${k}`] ?? DEFAULT_COL_WIDTHS[`ledger_${k}`] ?? 120;
                            const pct = (w / Math.max(ledgerPrintableTotalWidth, 1)) * 100;
                            return <col key={k} style={{ width: `${pct.toFixed(2)}%` }} />;
                          })}
                        </colgroup>
                        <thead>
                          <tr className="bg-stone-100 text-stone-700 font-semibold">
                            {visibleLedgerCols.sn && <th className="px-1.5 py-1.5 text-center">{t.sn}</th>}
                            {visibleLedgerCols.date && <th className="px-2 py-1.5">{t.dateBS}</th>}
                            {visibleLedgerCols.category && (
                              <th className="px-2 py-1.5">
                                {language === 'ne' ? 'सामग्री / उप-वर्ग' : 'Item / Sub-Category'}
                              </th>
                            )}
                            {visibleLedgerCols.party && <th className="px-2 py-1.5">{t.partyOrPartner || 'Party / Partner'}</th>}
                            {visibleLedgerCols.account && <th className="px-2 py-1.5">{language === 'ne' ? 'खाता' : 'Account'}</th>}
                            {activeTab === 'ALL' ? (
                              <>
                                {visibleLedgerCols.debit && (
                                  <th className="px-2 py-1.5 text-right text-rose-700">
                                    {language === 'ne' ? 'डेबिट (खर्च)' : 'Debit (Dr.)'}
                                  </th>
                                )}
                                {visibleLedgerCols.credit && (
                                  <th className="px-2 py-1.5 text-right text-emerald-700">
                                    {language === 'ne' ? 'क्रेडिट (आम्दानी/पूँजी)' : 'Credit (Cr.)'}
                                  </th>
                                )}
                              </>
                            ) : (
                              visibleLedgerCols.amount && <th className="px-2 py-1.5 text-right">{t.amount}</th>
                            )}
                            {visibleLedgerCols.notes && (
                              <th className="px-2 py-1.5">{language === 'ne' ? 'कैफियत' : 'Remarks / Notes'}</th>
                            )}
                          </tr>
                        </thead>
                        <tbody>
                          {(pageRows as LedgerTransaction[]).map((tx, rowIdx) => {
                            const globalIdx = startIndex + rowIdx;
                            const isDebit = tx.type === 'EXPENSE';
                            const isCredit = tx.type === 'INCOME' || tx.type === 'CAPITAL_INFLOW';
                            const info = getPartyOrPartnerInfo(tx);
                            return (
                              <tr key={tx.id || globalIdx} style={{ height: `${rowHeightPx}px` }} className="bg-white">
                                {visibleLedgerCols.sn && (
                                  <td className="px-1.5 py-1 text-center text-stone-600 tabular-nums">
                                    {globalIdx + 1}
                                  </td>
                                )}
                                {visibleLedgerCols.date && (
                                  <td className="px-2 py-1 whitespace-nowrap text-stone-600 tabular-nums">
                                    {formatDate(tx.dateBS)}
                                  </td>
                                )}
                                {visibleLedgerCols.category && (
                                  <td className="px-2 py-1 break-words leading-snug text-stone-800 font-medium">
                                    {getDisplayCategory(tx)}
                                  </td>
                                )}
                                {visibleLedgerCols.party && (
                                  <td className="px-2 py-1 break-words leading-snug text-stone-700">
                                    {info ? (
                                      <span className="inline-flex flex-wrap items-center gap-1">
                                        <span className="font-semibold text-stone-900">{info.name}</span>
                                        <span
                                          className={`text-[9px] px-1 py-0.5 leading-none rounded border font-medium ${info.badgeColor}`}
                                        >
                                          {info.badgeLabel}
                                        </span>
                                      </span>
                                    ) : (
                                      <span className="text-stone-400">-</span>
                                    )}
                                  </td>
                                )}
                                {visibleLedgerCols.account && (
                                  <td className="px-2 py-1 break-words leading-snug text-stone-600">
                                    {getAccountName(tx.accountId, tx.paymentMethod)}
                                  </td>
                                )}
                                {activeTab === 'ALL' ? (
                                  <>
                                    {visibleLedgerCols.debit && (
                                      <td className="px-2 py-1 text-right font-semibold tabular-nums whitespace-nowrap text-rose-600">
                                        {isDebit ? formatCurrency(tx.amount) : '-'}
                                      </td>
                                    )}
                                    {visibleLedgerCols.credit && (
                                      <td
                                        className={`px-2 py-1 text-right font-semibold tabular-nums whitespace-nowrap ${
                                          tx.type === 'CAPITAL_INFLOW' ? 'text-indigo-600' : 'text-emerald-600'
                                        }`}
                                      >
                                        {isCredit ? formatCurrency(tx.amount) : '-'}
                                      </td>
                                    )}
                                  </>
                                ) : (
                                  visibleLedgerCols.amount && (
                                    <td
                                      className={`px-2 py-1 text-right font-semibold tabular-nums whitespace-nowrap ${
                                        tx.type === 'INCOME'
                                          ? 'text-emerald-600'
                                          : tx.type === 'CAPITAL_INFLOW'
                                          ? 'text-indigo-600'
                                          : 'text-rose-600'
                                      }`}
                                    >
                                      {formatCurrency(tx.amount)}
                                    </td>
                                  )
                                )}
                                {visibleLedgerCols.notes && (
                                  <td className="px-2 py-1 text-stone-700 break-words leading-snug">
                                    {getDisplayNotes(tx) || '-'}
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                          {pageRows.length === 0 && (
                            <tr>
                              <td colSpan={activeLedgerPrintableKeys.length} className="p-6 text-center text-stone-500">
                                {t.noData}
                              </td>
                            </tr>
                          )}
                        </tbody>
                        {isLast && filteredTx.length > 0 && (
                          <tfoot>
                            <tr className="bg-stone-100 font-bold text-stone-900">
                              {ledgerLeadingColSpan > 0 && (
                                <td colSpan={ledgerLeadingColSpan} className="px-2 py-1.5 text-right whitespace-nowrap">
                                  {language === 'ne' ? 'जम्मा रकम (Total)' : 'Total'}
                                </td>
                              )}
                              {activeTab === 'ALL' ? (
                                <>
                                  {visibleLedgerCols.debit && (
                                    <td className="px-2 py-1.5 text-right text-rose-700 tabular-nums whitespace-nowrap">
                                      {formatCurrency(filteredDebitTotal)}
                                    </td>
                                  )}
                                  {visibleLedgerCols.credit && (
                                    <td className="px-2 py-1.5 text-right text-emerald-700 tabular-nums whitespace-nowrap">
                                      {formatCurrency(filteredCreditTotal)}
                                    </td>
                                  )}
                                </>
                              ) : (
                                visibleLedgerCols.amount && (
                                  <td
                                    className={`px-2 py-1.5 text-right tabular-nums whitespace-nowrap ${
                                      activeTab === 'INCOME'
                                        ? 'text-emerald-700'
                                        : activeTab === 'EXPENSE'
                                        ? 'text-rose-700'
                                        : 'text-indigo-700'
                                    }`}
                                  >
                                    {formatCurrency(filteredAmountTotal)}
                                  </td>
                                )
                              )}
                              {visibleLedgerCols.notes && <td className="px-2 py-1.5"></td>}
                            </tr>
                          </tfoot>
                        )}
                      </table>
                    )}
                  </div>

                  <div className="pt-2 border-t border-stone-200 flex items-center justify-between text-[10px] text-stone-500">
                    <span>{farmProfile.name || t.appTitle}</span>
                    <span>
                      {language === 'ne'
                        ? `पाना ${pageIndex + 1} / ${totalPages}`
                        : `Page ${pageIndex + 1} of ${totalPages}`}
                    </span>
                  </div>
                </div>
              );
            });
          })()}
        </div>
      )}

      {/* Preview Modal */}
      {previewTx && (
        <div className="fixed inset-0 bg-stone-900/50 flex items-center justify-center p-4 z-50 print:static print:bg-white print:p-0 print:block">
          <div
            ref={receiptCardRef}
            className="bg-white rounded-2xl w-full max-w-md p-6 shadow-xl relative print:shadow-none print:border print:border-stone-300 print:mx-auto"
          >
            <button
              data-pdf-exclude="true"
              onClick={() => setPreviewTx(null)}
              className="absolute top-4 right-4 text-stone-400 hover:text-stone-600 print:hidden"
            >
              <X size={20} />
            </button>
            {(farmProfile.name || farmProfile.address || farmProfile.panNumber || farmProfile.phone) && (
              <div className="hidden print:block text-center pb-3 mb-4 border-b border-stone-300">
                {farmProfile.name && <h2 className="text-lg font-extrabold text-stone-900">{farmProfile.name}</h2>}
                {farmProfile.address && <p className="text-xs font-medium text-stone-700">{farmProfile.address}</p>}
                {(farmProfile.panNumber || farmProfile.phone) && (
                  <p className="text-[11px] text-stone-600 mt-0.5">
                    {farmProfile.panNumber ? `${language === 'ne' ? 'प्यान नं.' : 'PAN'}: ${farmProfile.panNumber}` : ''}
                    {farmProfile.panNumber && farmProfile.phone ? ' · ' : ''}
                    {farmProfile.phone ? `${language === 'ne' ? 'फोन' : 'Phone'}: ${farmProfile.phone}` : ''}
                  </p>
                )}
              </div>
            )}
            <div className="text-center mb-6">
              <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-3 print:hidden">
                <FileText size={24} />
              </div>
              <h2 className="text-xl font-bold text-stone-800">
                {language === 'ne' ? 'कारोबार रसिद' : 'Transaction Receipt'}
              </h2>
              <p className="text-stone-500 text-sm">{formatDate(previewTx.dateBS)}</p>
            </div>

            <div className="space-y-4">
              <div className="flex justify-between pb-3 border-b border-stone-100">
                <span className="text-stone-500">{t.type || 'Type'}</span>
                <span
                  className={`font-medium ${
                    previewTx.type === 'INCOME'
                      ? 'text-emerald-600'
                      : previewTx.type === 'CAPITAL_INFLOW'
                      ? 'text-indigo-600'
                      : 'text-rose-600'
                  }`}
                >
                  {previewTx.type === 'INCOME'
                    ? t.income
                    : previewTx.type === 'CAPITAL_INFLOW'
                    ? t.capitalInflow || 'Capital'
                    : t.expense}
                </span>
              </div>
              <div className="flex justify-between pb-3 border-b border-stone-100">
                <span className="text-stone-500">Category</span>
                <span className="font-medium text-stone-800">
                  {getDisplayCategory(previewTx)}
                </span>
              </div>
              <div className="flex justify-between pb-3 border-b border-stone-100">
                <span className="text-stone-500">Amount</span>
                <span className="font-bold text-stone-900">{formatCurrency(previewTx.amount)}</span>
              </div>
              <div className="flex justify-between pb-3 border-b border-stone-100">
                <span className="text-stone-500">Payment Account</span>
                <span className="font-medium text-stone-800">
                  {getAccountName(previewTx.accountId, previewTx.paymentMethod)}
                </span>
              </div>
              {(() => {
                const info = getPartyOrPartnerInfo(previewTx);
                if (!info && !previewTx.partyId) return null;
                return (
                  <div className="flex justify-between items-center pb-3 border-b border-stone-100">
                    <span className="text-stone-500">{t.partyOrPartner || 'Party / Partner'}</span>
                    <div className="flex items-center space-x-2">
                      <span className="font-semibold text-stone-900">
                        {info ? info.name : getPartyName(previewTx.partyId)}
                      </span>
                      {info && (
                        <span className={`text-[11px] px-2 py-0.5 rounded-md border font-medium ${info.badgeColor}`}>
                          {info.badgeLabel}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}
              {getDisplayNotes(previewTx) && (
                <div className="pt-2">
                  <span className="block text-stone-500 text-sm mb-1">Remarks/Notes</span>
                  <p className="text-stone-800 bg-stone-50 p-3 rounded-xl text-sm">{getDisplayNotes(previewTx)}</p>
                </div>
              )}
            </div>

            <div data-pdf-exclude="true" className="mt-8 flex space-x-2 print:hidden">
              <button
                onClick={() => window.print()}
                className="flex-1 py-2.5 bg-stone-800 hover:bg-stone-900 text-white font-medium rounded-xl transition-colors flex items-center justify-center gap-1.5 text-sm"
              >
                <Printer size={16} />
                <span>{language === 'ne' ? 'प्रिन्ट' : 'Print'}</span>
              </button>
              <button
                onClick={handleDownloadReceiptPDF}
                disabled={isExportingReceiptPdf}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-medium rounded-xl transition-colors flex items-center justify-center gap-1.5 text-sm disabled:opacity-60"
              >
                {isExportingReceiptPdf ? <Loader2 size={16} className="animate-spin" /> : <FileDown size={16} />}
                <span>PDF</span>
              </button>
              <button
                onClick={() => setPreviewTx(null)}
                className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-medium rounded-xl transition-colors text-sm"
              >
                {t.close || 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Transaction Confirmation Modal */}
      {deleteTargetTx && (
        <div className="fixed inset-0 bg-stone-900/60 flex items-center justify-center p-4 z-50 print:hidden">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-3 text-rose-700">
              <div className="p-2.5 rounded-xl bg-rose-100">
                <Trash2 size={20} />
              </div>
              <h3 className="text-lg font-bold text-stone-800">{t.delete}</h3>
            </div>
            <p className="text-sm text-stone-600 leading-relaxed">
              {language === 'ne'
                ? 'के तपाईं यो कारोबार मेटाउन चाहनुहुन्छ? यसले सम्बन्धित खाता र पार्टीको बाँकी रकम स्वतः सच्याउनेछ।'
                : 'Are you sure you want to delete this transaction? This will automatically reverse the linked account and party balance.'}
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTargetTx(null)}
                disabled={isDeletingTx}
                className="px-4 py-2 rounded-xl text-sm font-medium text-stone-600 hover:bg-stone-100"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteTx}
                disabled={isDeletingTx}
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-60"
              >
                {isDeletingTx
                  ? language === 'ne'
                    ? 'मेटाउँदैछ...'
                    : 'Deleting...'
                  : t.delete}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
