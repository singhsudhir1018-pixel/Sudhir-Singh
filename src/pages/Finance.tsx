import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useAppStore } from '../store';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { deleteTransactionAtomically } from '../lib/firestoreAtomic';
import { Transaction, Partner, Party, BankAccount } from '../types';
import {
  PieChart,
  TrendingUp,
  TrendingDown,
  DollarSign,
  Download,
  Printer,
  FileDown,
  Loader2,
  Search,
  ArrowUpDown,
  RotateCcw,
  BarChart3,
  List,
  ChevronDown,
  Check,
  X,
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
import { jsPDF } from 'jspdf';
import {
  getPartyOrPartnerInfo as resolvePartyOrPartnerInfo,
  getPartyOrPartnerName,
  getTransactionDisplayCategory,
  getTransactionDisplayNotes,
} from '../lib/transactionDisplay';
import {
  useFinanceTablePrefs,
  DEFAULT_COL_WIDTHS,
  LedgerColKey,
  SummaryColKey,
} from '../hooks/useFinanceTablePrefs';
import {
  LedgerTransaction,
  SortOption,
  ReportViewMode,
  SummarySortOption,
  CategorySummaryRow,
  csvEscape,
  loadSafeLogoDataUrl,
  renderNodeToPng,
} from '../lib/financeExport';
import FinanceTableCustomizePopover from '../components/finance/FinanceTableCustomizePopover';
import FinanceLedgerTable from '../components/finance/FinanceLedgerTable';
import FinanceSummaryTable from '../components/finance/FinanceSummaryTable';
import FinancePdfPrintSheets from '../components/finance/FinancePdfPrintSheets';
import FinanceReceiptModal from '../components/finance/FinanceReceiptModal';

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
  const {
    visibleLedgerCols,
    setVisibleLedgerCols,
    visibleSummaryCols,
    setVisibleSummaryCols,
    colWidths,
    setColWidths,
    rowHeightPx,
    setRowHeightPx,
    isCustomizeOpen,
    setIsCustomizeOpen,
    customizeRef,
    startColResize,
    startRowResize,
    resetTableCustomization,
  } = useFinanceTablePrefs();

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

  const totalIncome = transactions.filter((tx) => tx.type === 'INCOME' && tx.paymentMethod !== 'CREDIT' && tx.paymentMethod !== 'ADVANCE').reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
  const totalExpense = transactions.filter((tx) => tx.type === 'EXPENSE' && tx.paymentMethod !== 'CREDIT' && tx.paymentMethod !== 'ADVANCE').reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
  const netProfit = totalIncome - totalExpense;
  const totalCapital = partners.reduce((sum, p) => sum + (Number(p.investmentAmount) || 0), 0);

  const getPartyOrPartnerInfo = (tx: Transaction) =>
    resolvePartyOrPartnerInfo(tx, parties, partners, language);

  const getPartyName = (id?: string) => getPartyOrPartnerName(id, parties, partners);

  const getDisplayCategory = (tx: Transaction) => getTransactionDisplayCategory(tx, parties);

  const getDisplayNotes = (tx: Transaction) => getTransactionDisplayNotes(tx, parties);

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
    if (!deleteTargetTx || !farmId || isDeletingTx) return;
    setIsDeletingTx(true);

    try {
      await deleteTransactionAtomically(farmId, deleteTargetTx.id);
      setDeleteTargetTx(null);
    } catch (err: any) {
      console.error('Delete failed: ', err);
      alert(err?.message || t.error || 'Delete failed. Please try again.');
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
            <FinanceTableCustomizePopover
              language={language}
              viewMode={viewMode}
              customizeRef={customizeRef}
              isCustomizeOpen={isCustomizeOpen}
              setIsCustomizeOpen={setIsCustomizeOpen}
              hiddenColsCount={hiddenColsCount}
              summaryColumnOptions={summaryColumnOptions}
              ledgerColumnOptions={ledgerColumnOptions}
              visibleSummaryCols={visibleSummaryCols}
              visibleLedgerCols={visibleLedgerCols}
              toggleSummaryCol={toggleSummaryCol}
              toggleLedgerCol={toggleLedgerCol}
              rowHeightPx={rowHeightPx}
              setRowHeightPx={setRowHeightPx}
              resetTableCustomization={resetTableCustomization}
            />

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
            <FinanceLedgerTable
              language={language}
              t={t}
              activeTab={activeTab}
              filteredTx={filteredTx}
              visibleLedgerCols={visibleLedgerCols}
              activeLedgerPrintableKeys={activeLedgerPrintableKeys}
              colWidths={colWidths}
              setColWidths={setColWidths}
              rowHeightPx={rowHeightPx}
              setRowHeightPx={setRowHeightPx}
              ledgerPrintableTotalWidth={ledgerPrintableTotalWidth}
              ledgerLeadingColSpan={ledgerLeadingColSpan}
              filteredDebitTotal={filteredDebitTotal}
              filteredCreditTotal={filteredCreditTotal}
              filteredAmountTotal={filteredAmountTotal}
              startColResize={startColResize}
              startRowResize={startRowResize}
              formatDate={formatDate}
              formatCurrency={formatCurrency}
              getDisplayCategory={getDisplayCategory}
              getDisplayNotes={getDisplayNotes}
              getPartyOrPartnerInfo={getPartyOrPartnerInfo}
              getAccountName={getAccountName}
              onPreview={setPreviewTx}
              onEdit={handleEdit}
              onDelete={setDeleteTargetTx}
              onNavigateParties={() => navigate('/parties')}
            />
          )}

          {/* VIEW 2: One-Click Item / Category Expense Breakdown Summary Table */}
          {viewMode === 'SUMMARY' && (
            <FinanceSummaryTable
              language={language}
              t={t}
              categorySummaryRows={categorySummaryRows}
              visibleSummaryCols={visibleSummaryCols}
              activeSummaryPrintableKeys={activeSummaryPrintableKeys}
              colWidths={colWidths}
              setColWidths={setColWidths}
              rowHeightPx={rowHeightPx}
              setRowHeightPx={setRowHeightPx}
              summaryPrintableTotalWidth={summaryPrintableTotalWidth}
              summaryLeadingColSpan={summaryLeadingColSpan}
              summaryGrandCount={summaryGrandCount}
              summaryGrandExpense={summaryGrandExpense}
              summaryGrandIncome={summaryGrandIncome}
              startColResize={startColResize}
              startRowResize={startRowResize}
              formatCurrency={formatCurrency}
              formatNumber={formatNumber}
              onSelectCategory={(label) => {
                setSelectedCategory(label);
                setViewMode('LEDGER');
              }}
            />
          )}
        </div>
      </div>

      {/* Offscreen Paginated A4 Sheets for Direct PDF Export */}
      <FinancePdfPrintSheets
        pdfContainerRef={pdfContainerRef}
        pdfPages={pdfPages}
        pdfSummaryPages={pdfSummaryPages}
        printOrientation={printOrientation}
        pdfLogoDataUrl={pdfLogoDataUrl}
        farmProfile={farmProfile}
        language={language}
        t={t}
        todayBS={todayBS}
        activeTab={activeTab}
        activeTabLabel={activeTabLabel}
        activeFilterDescription={activeFilterDescription}
        rowHeightPx={rowHeightPx}
        colWidths={colWidths}
        visibleSummaryCols={visibleSummaryCols}
        activeSummaryPrintableKeys={activeSummaryPrintableKeys}
        summaryPrintableTotalWidth={summaryPrintableTotalWidth}
        summaryLeadingColSpan={summaryLeadingColSpan}
        categorySummaryRows={categorySummaryRows}
        summaryGrandCount={summaryGrandCount}
        summaryGrandExpense={summaryGrandExpense}
        summaryGrandIncome={summaryGrandIncome}
        visibleLedgerCols={visibleLedgerCols}
        activeLedgerPrintableKeys={activeLedgerPrintableKeys}
        ledgerPrintableTotalWidth={ledgerPrintableTotalWidth}
        ledgerLeadingColSpan={ledgerLeadingColSpan}
        filteredTx={filteredTx}
        filteredDebitTotal={filteredDebitTotal}
        filteredCreditTotal={filteredCreditTotal}
        filteredAmountTotal={filteredAmountTotal}
        formatDate={formatDate}
        formatCurrency={formatCurrency}
        formatNumber={formatNumber}
        getPartyOrPartnerInfo={getPartyOrPartnerInfo}
        getDisplayCategory={getDisplayCategory}
        getDisplayNotes={getDisplayNotes}
        getAccountName={getAccountName}
      />

      {/* Preview Modal & Delete Transaction Confirmation Modal */}
      <FinanceReceiptModal
        language={language}
        t={t}
        farmProfile={farmProfile}
        previewTx={previewTx}
        setPreviewTx={setPreviewTx}
        receiptCardRef={receiptCardRef}
        isExportingReceiptPdf={isExportingReceiptPdf}
        handleDownloadReceiptPDF={handleDownloadReceiptPDF}
        deleteTargetTx={deleteTargetTx}
        setDeleteTargetTx={setDeleteTargetTx}
        isDeletingTx={isDeletingTx}
        handleConfirmDeleteTx={handleConfirmDeleteTx}
        formatDate={formatDate}
        formatCurrency={formatCurrency}
        getDisplayCategory={getDisplayCategory}
        getDisplayNotes={getDisplayNotes}
        getAccountName={getAccountName}
        getPartyOrPartnerInfo={getPartyOrPartnerInfo}
        getPartyName={getPartyName}
      />
    </div>
  );
}
