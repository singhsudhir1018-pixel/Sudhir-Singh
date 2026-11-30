import React, { useState, useEffect, useRef } from 'react';
import { useAppStore } from '../store';
import { translations } from '../lib/translations';
import { GalleryItem, Party } from '../types';
import { db, storage } from '../lib/firebase';
import { collection, onSnapshot, query, where, addDoc, updateDoc, deleteDoc, doc, getDocs } from 'firebase/firestore';
import { ref, deleteObject } from 'firebase/storage';
import {
  Plus, Search, FileText, Image as ImageIcon, Download,
  Trash2, ZoomIn, ZoomOut, RotateCcw, X, UploadCloud, Camera as CameraIcon,
  Eye, CheckCircle2, AlertCircle, ExternalLink, Edit2
} from 'lucide-react';
import NepaliDate from 'nepali-datetime';
import NepaliDatePicker from '../components/NepaliDatePicker';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { uploadReceiptFile } from '../lib/receiptUpload';
import { useFormatters } from '../hooks/useFormatters';
import { sortTransactionsDesc } from '../lib/nepaliDateHelper';

export default function GalleryReceipts() {
  const { language, farmId } = useAppStore();
  const t = translations[language];
  const { formatDate, formatCurrency } = useFormatters();

  // State
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [filterDateBS, setFilterDateBS] = useState('');

  // Modals
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<GalleryItem | null>(null);
  const [previewItem, setPreviewItem] = useState<GalleryItem | null>(null);
  const [deleteConfirmItem, setDeleteConfirmItem] = useState<GalleryItem | null>(null);

  // Upload / Edit Form State
  const [docTitle, setDocTitle] = useState('');
  const [docCategory, setDocCategory] = useState('Feed Purchase');
  const [vendorName, setVendorName] = useState('');
  const [dateBS, setDateBS] = useState(new NepaliDate().format('YYYY MMMM DD'));
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);

  // Upload progress & states
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  // Lightbox Zoom & Rotation State
  const [zoomLevel, setZoomLevel] = useState(1);
  const [rotation, setRotation] = useState(0);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Category definitions
  const CATEGORIES = [
    { id: 'Feed Purchase', label: t.feedPurchase || 'Feed Purchase' },
    { id: 'Medicine Bill', label: t.medicineBill || 'Medicine Bill' },
    { id: 'Equipment Receipt', label: t.equipmentReceipt || 'Equipment Receipt' },
    { id: 'Lease Paper', label: t.leasePaper || 'Lease Paper' },
    { id: 'Seeds & Fertilizers', label: t.seedFertilizerBill || 'Seeds & Fertilizers' },
    { id: 'Utility Bill', label: t.utilityBill || 'Utility Bill' },
    { id: 'General Receipt', label: t.generalReceipt || 'General Receipt' },
  ];

  const getCategoryLabel = (catId: string) => {
    const found = CATEGORIES.find((c) => c.id === catId);
    return found ? found.label : catId;
  };

  // Fetch Gallery Items from Firestore
  useEffect(() => {
    if (!farmId) return;
    setLoading(true);
    const q = query(collection(db, 'gallery'), where('farmId', '==', farmId));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const docsList: GalleryItem[] = [];
        snap.forEach((docSnap) => {
          docsList.push({ id: docSnap.id, ...docSnap.data() } as GalleryItem);
        });
        docsList.sort(sortTransactionsDesc);
        setItems(docsList);
        setLoading(false);
      },
      (error) => {
        console.error('Error subscribing to gallery items:', error);
        setLoading(false);
      }
    );

    return () => unsub();
  }, [farmId]);

  // Fetch Parties for auto-suggestion
  useEffect(() => {
    if (!farmId) return;
    const fetchParties = async () => {
      try {
        const snap = await getDocs(query(collection(db, 'parties'), where('farmId', '==', farmId)));
        const pts: Party[] = [];
        snap.forEach((d) => pts.push({ id: d.id, ...d.data() } as Party));
        setParties(pts);
      } catch (err) {
        console.error('Error loading parties:', err);
      }
    };
    fetchParties();
  }, [farmId]);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      processFile(e.target.files[0]);
    }
  };

  const processFile = (file: File) => {
    setSelectedFile(file);
    setErrorMessage(null);

    if (!docTitle) {
      const nameWithoutExt = file.name.substring(0, file.name.lastIndexOf('.')) || file.name;
      setDocTitle(nameWithoutExt.replace(/[-_]/g, ' '));
    }

    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setFilePreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    } else if (file.type === 'application/pdf') {
      setFilePreview('PDF_PREVIEW');
    } else {
      setFilePreview(null);
    }
  };

  const handleCameraCapture = async () => {
    try {
      const photo = await Camera.getPhoto({
        quality: 90,
        allowEditing: false,
        resultType: CameraResultType.DataUrl,
        source: CameraSource.Prompt,
      });

      if (photo && photo.dataUrl) {
        const fileName = `receipt_${Date.now()}.${photo.format || 'jpg'}`;
        const res = await fetch(photo.dataUrl);
        const blob = await res.blob();
        const file = new File([blob], fileName, { type: `image/${photo.format || 'jpeg'}` });
        processFile(file);
      }
    } catch (err: any) {
      if (err.message && !err.message.includes('User cancelled')) {
        console.warn('Camera error:', err);
      }
    }
  };

  const uploadToStorage = async (file: File): Promise<{ url: string; storagePath?: string }> => {
    const res = await uploadReceiptFile(farmId || 'default', file, (p) => setUploadProgress(p));
    return { url: res.url, storagePath: res.storagePath || undefined };
  };

  const openAddModal = () => {
    resetUploadModal();
    setIsUploadOpen(true);
  };

  const openEditModal = (item: GalleryItem) => {
    setEditingItem(item);
    setDocTitle(item.title || '');
    setDocCategory(item.category || 'General Receipt');
    setVendorName(item.vendorName || '');
    setDateBS(item.dateBS || new NepaliDate().format('YYYY MMMM DD'));
    setAmount(item.amount ? String(item.amount) : '');
    setNotes(item.notes || '');
    setSelectedFile(null);
    setFilePreview(item.fileType === 'pdf' ? 'PDF_PREVIEW' : item.fileUrl || null);
    setUploadProgress(null);
    setErrorMessage(null);
    setIsUploadOpen(true);
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farmId) return;

    if (!editingItem && !selectedFile) {
      setErrorMessage(language === 'ne' ? 'कृपया फाइल चयन गर्नुहोस् वा फोटो खिच्नुहोस्।' : 'Please select a file or take a photo.');
      return;
    }

    if (!docTitle.trim()) {
      setErrorMessage(language === 'ne' ? 'कृपया कागजातको शीर्षक लेख्नुहोस्।' : 'Please enter document title.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      let url = editingItem?.fileUrl || '';
      let storagePath = editingItem?.storagePath || null;
      let fileName = editingItem?.fileName || '';
      let fileType = editingItem?.fileType || 'image';
      let fileSize = editingItem?.fileSize || 0;

      if (selectedFile) {
        setUploadProgress(10);
        const uploaded = await uploadToStorage(selectedFile);
        setUploadProgress(90);
        url = uploaded.url;
        storagePath = uploaded.storagePath || null;
        fileName = selectedFile.name;
        const isPdf = selectedFile.type === 'application/pdf' || selectedFile.name.toLowerCase().endsWith('.pdf');
        fileType = isPdf ? 'pdf' : 'image';
        fileSize = selectedFile.size;
      }

      if (editingItem) {
        await updateDoc(doc(db, 'gallery', editingItem.id), {
          title: docTitle.trim(),
          category: docCategory,
          vendorName: vendorName.trim(),
          dateBS,
          amount: amount ? parseFloat(amount) : 0,
          notes: notes.trim(),
          fileUrl: url,
          fileName,
          fileType,
          fileSize,
          storagePath,
        });
      } else {
        await addDoc(collection(db, 'gallery'), {
          farmId,
          title: docTitle.trim(),
          category: docCategory,
          vendorName: vendorName.trim(),
          dateBS,
          amount: amount ? parseFloat(amount) : 0,
          notes: notes.trim(),
          fileUrl: url,
          fileName,
          fileType,
          fileSize,
          storagePath,
          createdAt: Date.now(),
        });
      }

      setUploadProgress(100);
      setIsSubmitting(false);
      resetUploadModal();
    } catch (err: any) {
      console.error('Error saving document:', err);
      setErrorMessage(err.message || t.uploadError);
      setIsSubmitting(false);
      setUploadProgress(null);
    }
  };

  const resetUploadModal = () => {
    setIsUploadOpen(false);
    setEditingItem(null);
    setDocTitle('');
    setDocCategory('Feed Purchase');
    setVendorName('');
    setDateBS(new NepaliDate().format('YYYY MMMM DD'));
    setAmount('');
    setNotes('');
    setSelectedFile(null);
    setFilePreview(null);
    setUploadProgress(null);
    setErrorMessage(null);
  };

  const handleDelete = async () => {
    if (!deleteConfirmItem) return;
    try {
      if (deleteConfirmItem.storagePath) {
        try {
          const fileRef = ref(storage, deleteConfirmItem.storagePath);
          await deleteObject(fileRef);
        } catch (storageErr) {
          console.warn('Storage deletion warning:', storageErr);
        }
      }
      await deleteDoc(doc(db, 'gallery', deleteConfirmItem.id));
      setDeleteConfirmItem(null);
      if (previewItem?.id === deleteConfirmItem.id) {
        setPreviewItem(null);
      }
    } catch (err) {
      console.error('Error deleting document:', err);
    }
  };

  const downloadFile = (item: GalleryItem) => {
    const link = document.createElement('a');
    link.href = item.fileUrl;
    link.download = item.fileName || `${item.title}.${item.fileType === 'pdf' ? 'pdf' : 'jpg'}`;
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const filteredItems = items.filter((item) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      item.title.toLowerCase().includes(q) ||
      (item.vendorName && item.vendorName.toLowerCase().includes(q)) ||
      (item.notes && item.notes.toLowerCase().includes(q)) ||
      item.category.toLowerCase().includes(q);

    const matchesCategory = selectedCategory === 'ALL' || item.category === selectedCategory;
    const matchesDate = !filterDateBS || (item.dateBS && item.dateBS.includes(filterDateBS));

    return matchesSearch && matchesCategory && matchesDate;
  });

  const totalCount = items.length;
  const totalAmount = items.reduce((sum, item) => sum + (item.amount || 0), 0);

  const formatFileSize = (bytes?: number) => {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const getCategoryColor = (cat: string) => {
    switch (cat) {
      case 'Feed Purchase':
        return 'bg-amber-100 text-amber-800 border-amber-200';
      case 'Medicine Bill':
        return 'bg-rose-100 text-rose-800 border-rose-200';
      case 'Equipment Receipt':
        return 'bg-blue-100 text-blue-800 border-blue-200';
      case 'Lease Paper':
        return 'bg-purple-100 text-purple-800 border-purple-200';
      case 'Seeds & Fertilizers':
        return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      case 'Utility Bill':
        return 'bg-yellow-100 text-yellow-800 border-yellow-200';
      default:
        return 'bg-stone-100 text-stone-800 border-stone-200';
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-800 flex items-center space-x-2.5">
            <span className="p-2 bg-emerald-100 text-emerald-700 rounded-xl">
              <FileText size={22} />
            </span>
            <span>{t.galleryAndReceipts}</span>
          </h1>
          <p className="text-xs text-stone-500 mt-1">{t.gallerySub}</p>
        </div>

        {/* Quick Stats & Upload Button */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="px-3.5 py-1.5 bg-white border border-stone-200 rounded-xl shadow-xs text-xs">
            <span className="text-stone-500">{t.totalReceipts}:</span>{' '}
            <strong className="text-stone-800 font-bold">{totalCount}</strong>
          </div>
          {totalAmount > 0 && (
            <div className="px-3.5 py-1.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl shadow-xs text-xs font-semibold">
              <span className="text-emerald-600 font-normal">{t.totalReceiptAmount}:</span>{' '}
              {formatCurrency(totalAmount)}
            </div>
          )}
          <button
            onClick={openAddModal}
            className="flex items-center space-x-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-sm font-semibold text-sm transition-colors"
          >
            <Plus size={18} />
            <span>{t.uploadBillReceipt}</span>
          </button>
        </div>
      </div>

      {/* Search and Filters Bar */}
      <div className="bg-white rounded-2xl p-4 border border-stone-200 shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-5 relative">
            <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              placeholder={t.searchReceipts}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 text-sm rounded-xl border border-stone-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600">
                <X size={16} />
              </button>
            )}
          </div>

          <div className="lg:col-span-4 relative">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 bg-white text-stone-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            >
              <option value="ALL">📁 {t.allCategories}</option>
              {CATEGORIES.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3 flex items-center gap-2">
            <button
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('ALL');
                setFilterDateBS('');
              }}
              className="px-3 py-2 text-xs font-semibold text-stone-600 hover:text-stone-900 hover:bg-stone-100 rounded-xl transition-colors border border-stone-200 w-full flex items-center justify-center space-x-1.5"
            >
              <RotateCcw size={14} />
              <span>{language === 'ne' ? 'सबै फिल्टर हटाउनुहोस्' : 'Reset Filters'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Gallery Table Format */}
      {loading ? (
        <div className="p-16 text-center bg-white rounded-2xl border border-stone-200">
          <div className="w-10 h-10 border-4 border-emerald-200 border-t-emerald-600 rounded-full animate-spin mx-auto mb-3"></div>
          <p className="text-sm text-stone-500">{language === 'ne' ? 'कागजातहरू लोड हुँदैछन्...' : 'Loading documents...'}</p>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-stone-300 p-12 text-center">
          <div className="w-16 h-16 bg-stone-100 text-stone-400 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <ImageIcon size={32} />
          </div>
          <h3 className="text-base font-bold text-stone-700 mb-1">{t.noReceiptsFound}</h3>
          <p className="text-xs text-stone-400 max-w-md mx-auto mb-5">
            {language === 'ne'
              ? 'तपाईंले खरिद गरेका दाना, औषधि, उपकरण तथा जग्गाका कागजात र बिलहरू यहाँ सुरक्षित राख्न सक्नुहुन्छ।'
              : 'Keep all receipts, bills, purchase vouchers, and land lease papers organized and accessible.'}
          </p>
          <button
            onClick={openAddModal}
            className="inline-flex items-center space-x-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold shadow-sm transition-colors"
          >
            <Plus size={16} />
            <span>{t.uploadBillReceipt}</span>
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm [&_th]:border [&_th]:border-stone-200 [&_td]:border [&_td]:border-stone-200">
              <thead>
                <tr className="bg-stone-50 border-b border-stone-200 text-stone-600 font-semibold">
                  <th className="px-2.5 py-2.5 w-px whitespace-nowrap text-center">
                    {language === 'ne' ? 'क्र.स.' : 'S.N.'}
                  </th>
                  <th className="px-2.5 py-2.5 w-px whitespace-nowrap">
                    {language === 'ne' ? 'मिति' : 'Date'}
                  </th>
                  <th className="px-3 py-2.5 whitespace-nowrap">
                    {language === 'ne' ? 'सम्बन्धित वर्ग' : 'Related Category'}
                  </th>
                  <th className="px-3 py-2.5 whitespace-nowrap">
                    {language === 'ne' ? 'सम्बन्धित पार्टी/बिक्रेताको नाम' : 'Party / Vendor Name'}
                  </th>
                  <th className="px-3 py-2.5 text-right whitespace-nowrap">
                    {language === 'ne' ? 'बिल रकम' : 'Bill Amount'}
                  </th>
                  <th className="px-3 py-2.5">
                    {language === 'ne' ? 'कैफियत' : 'Remarks'}
                  </th>
                  <th className="px-2.5 py-2.5 text-center w-px whitespace-nowrap">
                    {language === 'ne' ? 'बिल प्रिभिउ' : 'Bill Preview'}
                  </th>
                  <th className="px-2.5 py-2.5 text-center w-px whitespace-nowrap">
                    {language === 'ne' ? 'Actions' : 'Actions'}
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((item, idx) => {
                  const isPdf = item.fileType === 'pdf';
                  const remarksText =
                    item.notes && item.title && item.notes !== item.title
                      ? `${item.title} — ${item.notes}`
                      : item.notes || item.title || '-';

                  return (
                    <tr key={item.id} className="hover:bg-stone-50/70 transition-colors">
                      {/* क्र.स. */}
                      <td className="px-2.5 py-2 w-px whitespace-nowrap text-center text-stone-600 tabular-nums">
                        {idx + 1}
                      </td>

                      {/* मिति */}
                      <td className="px-2.5 py-2 w-px whitespace-nowrap text-stone-600 tabular-nums">
                        {formatDate(item.dateBS)}
                      </td>

                      {/* सम्बन्धित वर्ग */}
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded-md border ${getCategoryColor(item.category)}`}>
                          {getCategoryLabel(item.category)}
                        </span>
                      </td>

                      {/* सम्बन्धित पार्टी/बिक्रेताको नाम */}
                      <td className="px-3 py-2 text-stone-800 font-medium whitespace-nowrap">
                        {item.vendorName ? (
                          <span>{item.vendorName}</span>
                        ) : (
                          <span className="text-stone-400 font-normal">-</span>
                        )}
                      </td>

                      {/* बिल रकम */}
                      <td className="px-3 py-2 text-right font-semibold text-stone-900 tabular-nums whitespace-nowrap">
                        {item.amount && item.amount > 0 ? (
                          formatCurrency(item.amount)
                        ) : (
                          <span className="text-stone-400 font-normal">-</span>
                        )}
                      </td>

                      {/* कैफियत */}
                      <td className="px-3 py-2 text-stone-600 min-w-[160px] max-w-xs">
                        <div className="truncate" title={remarksText}>
                          {remarksText}
                        </div>
                        {item.transactionId && (
                          <span className="inline-block text-[10px] text-emerald-700 font-medium">
                            · {t.fromTransactions || 'From Transactions'}
                          </span>
                        )}
                      </td>

                      {/* बिल प्रिभिउ (Small Thumbnail — Click for Large Lightbox Preview) */}
                      <td className="px-2.5 py-1.5 text-center w-px whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setPreviewItem(item)}
                          title={language === 'ne' ? 'ठुलो आकारमा हेर्न क्लिक गर्नुहोस्' : 'Click to view large preview'}
                          className="inline-flex items-center justify-center rounded-lg overflow-hidden border border-stone-200 hover:border-emerald-500 hover:ring-2 hover:ring-emerald-500/20 transition-all bg-stone-50"
                        >
                          {isPdf ? (
                            <div className="w-11 h-11 bg-rose-50 text-rose-600 flex flex-col items-center justify-center">
                              <FileText size={16} />
                              <span className="text-[9px] font-bold leading-none mt-0.5">PDF</span>
                            </div>
                          ) : (
                            <img
                              src={item.fileUrl}
                              alt={item.title}
                              loading="lazy"
                              className="w-11 h-11 object-cover"
                            />
                          )}
                        </button>
                      </td>

                      {/* Actions: Eye, Edit, Delete */}
                      <td className="px-2.5 py-2 text-center w-px whitespace-nowrap">
                        <div className="inline-flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => setPreviewItem(item)}
                            className="p-1.5 rounded-lg text-stone-500 hover:text-emerald-700 hover:bg-emerald-50 transition-colors"
                            title={t.preview || (language === 'ne' ? 'प्रिभिउ हेर्नुहोस्' : 'Preview')}
                          >
                            <Eye size={16} />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="p-1.5 rounded-lg text-stone-500 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                            title={t.edit || (language === 'ne' ? 'सम्पादन गर्नुहोस्' : 'Edit')}
                          >
                            <Edit2 size={16} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteConfirmItem(item)}
                            className="p-1.5 rounded-lg text-stone-500 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                            title={t.delete || (language === 'ne' ? 'मेटाउनुहोस्' : 'Delete')}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* UPLOAD / EDIT BILL / RECEIPT MODAL */}
      {isUploadOpen && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div
            className="bg-white rounded-2xl w-full max-w-2xl max-h-[92dvh] overflow-y-auto shadow-2xl border border-stone-100 my-auto animate-in fade-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-stone-100 bg-stone-50/70">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 bg-emerald-100 text-emerald-700 rounded-xl">
                  {editingItem ? <Edit2 size={20} /> : <UploadCloud size={20} />}
                </div>
                <div>
                  <h2 className="text-lg font-bold text-stone-800">
                    {editingItem
                      ? language === 'ne'
                        ? 'बिल / कागजात सम्पादन गर्नुहोस्'
                        : 'Edit Bill / Receipt'
                      : t.uploadBillReceipt}
                  </h2>
                  <p className="text-xs text-stone-500">
                    {language === 'ne'
                      ? 'कागजात, बिल वा रसिद सुरक्षित भण्डारण गर्नुहोस्'
                      : 'Attach farm bills, vouchers and contracts to database'}
                  </p>
                </div>
              </div>
              <button
                onClick={resetUploadModal}
                disabled={isSubmitting}
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-200/60 transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            {errorMessage && (
              <div className="mx-6 mt-4 p-3 bg-red-50 border border-red-200 rounded-xl flex items-center space-x-2 text-red-700 text-xs">
                <AlertCircle size={16} className="shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleUploadSubmit} className="p-6 space-y-4">
              {/* File Dropzone & Camera Option */}
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                  {t.fileUploadDropzone} {!editingItem && <span className="text-red-500">*</span>}
                </label>

                {!selectedFile && !filePreview ? (
                  <div
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    className={`border-2 border-dashed rounded-2xl p-6 text-center transition-all ${
                      isDragOver ? 'border-emerald-500 bg-emerald-50/40' : 'border-stone-200 hover:border-emerald-400 bg-stone-50/50'
                    }`}
                  >
                    <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-3">
                      <UploadCloud size={24} />
                    </div>
                    <p className="text-sm font-semibold text-stone-700 mb-1">{t.dragDropFile}</p>
                    <p className="text-xs text-stone-400 mb-4">PNG, JPG, WEBP, or PDF (Max 15MB)</p>

                    <div className="flex flex-wrap items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-4 py-2 bg-stone-800 hover:bg-stone-900 text-white rounded-xl text-xs font-semibold shadow-xs transition-colors flex items-center space-x-1.5"
                      >
                        <UploadCloud size={14} />
                        <span>{t.chooseFromDevice}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleCameraCapture}
                        className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold shadow-xs transition-colors flex items-center space-x-1.5"
                      >
                        <CameraIcon size={14} />
                        <span>{t.captureWithCamera}</span>
                      </button>
                    </div>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*,application/pdf"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </div>
                ) : (
                  <div className="p-3.5 bg-emerald-50/50 border border-emerald-200 rounded-2xl flex items-center justify-between">
                    <div className="flex items-center space-x-3 overflow-hidden">
                      {filePreview === 'PDF_PREVIEW' ? (
                        <div className="w-12 h-12 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                          <FileText size={22} />
                        </div>
                      ) : filePreview ? (
                        <img
                          src={filePreview}
                          alt="Selected Preview"
                          className="w-12 h-12 rounded-xl object-cover border border-emerald-200 shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-stone-100 text-stone-600 flex items-center justify-center shrink-0">
                          <FileText size={22} />
                        </div>
                      )}

                      <div className="overflow-hidden">
                        <p className="text-xs font-bold text-stone-800 truncate">
                          {selectedFile ? selectedFile.name : editingItem?.fileName || docTitle}
                        </p>
                        {selectedFile ? (
                          <p className="text-[11px] text-stone-500">{formatFileSize(selectedFile.size)}</p>
                        ) : (
                          <p className="text-[11px] text-emerald-700">
                            {language === 'ne' ? 'अहिलेको फाइल सुरक्षित छ (परिवर्तन गर्न X थिच्नुहोस्)' : 'Current file attached'}
                          </p>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFile(null);
                        setFilePreview(null);
                      }}
                      className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                    >
                      <X size={16} />
                    </button>
                  </div>
                )}
              </div>

              {/* Document Title */}
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                  {t.documentTitle} <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder={language === 'ne' ? 'कागजातको नाम / बिल शीर्षक...' : 'e.g. Broiler Feed Batch #4 Purchase'}
                  required
                  className="w-full px-4 py-2 text-sm rounded-xl border border-stone-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 font-medium"
                />
              </div>

              {/* Category & Associated Party */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                    {t.relatedCategory} <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={docCategory}
                    onChange={(e) => setDocCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                    {t.vendorPartyName}
                  </label>
                  <input
                    type="text"
                    list="parties-list"
                    value={vendorName}
                    onChange={(e) => setVendorName(e.target.value)}
                    placeholder={language === 'ne' ? 'पार्टी वा सप्लायरको नाम...' : 'Supplier or vendor name...'}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                  <datalist id="parties-list">
                    {parties.map((p) => (
                      <option key={p.id} value={p.name} />
                    ))}
                  </datalist>
                </div>
              </div>

              {/* B.S. Date & Amount */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1.5">{t.dateBS}</label>
                  <NepaliDatePicker value={dateBS} onChange={(val) => setDateBS(val)} />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1.5">{t.documentAmount}</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 text-xs font-bold">रु.</span>
                    <input
                      type="number"
                      step="any"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full pl-8 pr-3 py-2 text-sm rounded-xl border border-stone-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">{t.remarksNotes}</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={language === 'ne' ? 'थप कैफियत वा टिप्पणी...' : 'Optional notes or receipt ID...'}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 resize-none"
                />
              </div>

              {/* Progress Indicator */}
              {uploadProgress !== null && (
                <div className="space-y-1.5 pt-2">
                  <div className="flex justify-between text-xs text-stone-500 font-semibold">
                    <span>{t.uploadProgress}</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="w-full h-2 bg-stone-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 transition-all duration-300"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Footer Actions */}
              <div className="flex items-center justify-end space-x-3 pt-4 border-t border-stone-100">
                <button
                  type="button"
                  onClick={resetUploadModal}
                  disabled={isSubmitting}
                  className="px-5 py-2 text-stone-600 font-semibold hover:bg-stone-100 rounded-xl text-sm transition-colors"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || (!editingItem && !selectedFile)}
                  className="flex items-center space-x-2 px-6 py-2 bg-emerald-600 text-white font-semibold hover:bg-emerald-700 active:scale-98 rounded-xl shadow-md shadow-emerald-600/20 text-sm transition-all disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                      <span>{t.saving || 'Saving...'}</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={16} />
                      <span>{t.saveEntry || t.save}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* FULLSCREEN PREVIEW LIGHTBOX MODAL */}
      {previewItem && (
        <div className="fixed inset-0 z-50 bg-stone-950/90 backdrop-blur-md flex flex-col p-4">
          <div className="flex items-center justify-between text-white pb-3 border-b border-stone-800 shrink-0">
            <div className="flex items-center space-x-3">
              <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-md border ${getCategoryColor(previewItem.category)}`}>
                {getCategoryLabel(previewItem.category)}
              </span>
              <div>
                <h2 className="text-base font-bold text-white leading-tight">{previewItem.title}</h2>
                <div className="flex items-center space-x-3 text-xs text-stone-400 mt-0.5">
                  <span>{formatDate(previewItem.dateBS)}</span>
                  {previewItem.vendorName && <span>• {previewItem.vendorName}</span>}
                  {previewItem.amount ? <span>• {formatCurrency(previewItem.amount)}</span> : null}
                </div>
              </div>
            </div>

            <div className="flex items-center space-x-2">
              {previewItem.fileType !== 'pdf' && (
                <>
                  <button
                    onClick={() => setZoomLevel((prev) => Math.min(prev + 0.25, 3))}
                    className="p-2 rounded-xl bg-stone-800 text-stone-200 hover:text-white hover:bg-stone-700 transition-colors"
                    title={t.zoomIn}
                  >
                    <ZoomIn size={18} />
                  </button>
                  <button
                    onClick={() => setZoomLevel((prev) => Math.max(prev - 0.25, 0.5))}
                    className="p-2 rounded-xl bg-stone-800 text-stone-200 hover:text-white hover:bg-stone-700 transition-colors"
                    title={t.zoomOut}
                  >
                    <ZoomOut size={18} />
                  </button>
                  <button
                    onClick={() => {
                      setZoomLevel(1);
                      setRotation(0);
                    }}
                    className="p-2 rounded-xl bg-stone-800 text-stone-200 hover:text-white hover:bg-stone-700 transition-colors"
                    title={t.resetZoom}
                  >
                    <RotateCcw size={18} />
                  </button>
                </>
              )}

              <button
                onClick={() => downloadFile(previewItem)}
                className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
                title={t.download}
              >
                <Download size={18} />
              </button>

              <button
                onClick={() => setDeleteConfirmItem(previewItem)}
                className="p-2 rounded-xl bg-red-600/80 hover:bg-red-600 text-white transition-colors"
                title={t.delete}
              >
                <Trash2 size={18} />
              </button>

              <button
                onClick={() => {
                  setPreviewItem(null);
                  setZoomLevel(1);
                  setRotation(0);
                }}
                className="p-2 rounded-xl bg-stone-800 text-stone-200 hover:text-white hover:bg-stone-700 transition-colors"
              >
                <X size={20} />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-auto flex items-center justify-center p-4">
            {previewItem.fileType === 'pdf' ? (
              <div className="w-full max-w-4xl h-full bg-white rounded-2xl overflow-hidden flex flex-col shadow-2xl">
                <div className="flex-1 bg-stone-100 flex flex-col items-center justify-center p-6 text-center">
                  <div className="w-20 h-20 rounded-3xl bg-rose-100 text-rose-600 flex items-center justify-center mb-4 shadow-sm">
                    <FileText size={42} />
                  </div>
                  <h3 className="text-lg font-bold text-stone-800 mb-1">{previewItem.fileName}</h3>
                  <p className="text-xs text-stone-500 mb-6">
                    {formatFileSize(previewItem.fileSize)} • {getCategoryLabel(previewItem.category)}
                  </p>
                  <div className="flex items-center space-x-3">
                    <a
                      href={previewItem.fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold text-sm shadow-md transition-colors flex items-center space-x-2"
                    >
                      <ExternalLink size={16} />
                      <span>{t.openFullFile}</span>
                    </a>
                    <button
                      onClick={() => downloadFile(previewItem)}
                      className="px-5 py-2.5 bg-stone-800 hover:bg-stone-900 text-white rounded-xl font-semibold text-sm shadow-md transition-colors flex items-center space-x-2"
                    >
                      <Download size={16} />
                      <span>{t.download}</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="relative max-w-full max-h-full flex items-center justify-center overflow-hidden">
                <img
                  src={previewItem.fileUrl}
                  alt={previewItem.title}
                  style={{
                    transform: `scale(${zoomLevel}) rotate(${rotation}deg)`,
                    transition: 'transform 0.15s ease-out',
                  }}
                  className="max-h-[80vh] max-w-[90vw] object-contain rounded-xl shadow-2xl select-none"
                />
              </div>
            )}
          </div>

          {previewItem.notes && (
            <div className="shrink-0 max-w-xl mx-auto bg-stone-900/80 text-stone-300 text-xs px-4 py-2 rounded-xl border border-stone-800 backdrop-blur-sm text-center">
              <span className="font-semibold text-stone-400">{t.remarksNotes}:</span> {previewItem.notes}
            </div>
          )}
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteConfirmItem && (
        <div className="fixed inset-0 z-60 bg-stone-900/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm shadow-2xl p-6 text-center border border-stone-100">
            <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto mb-3">
              <Trash2 size={24} />
            </div>
            <h3 className="text-base font-bold text-stone-800 mb-1">{t.deleteDoc}</h3>
            <p className="text-xs text-stone-500 mb-5">{t.deleteDocConfirm}</p>

            <div className="flex space-x-3">
              <button
                onClick={() => setDeleteConfirmItem(null)}
                className="flex-1 py-2.5 rounded-xl border border-stone-200 text-stone-700 font-semibold hover:bg-stone-50 text-xs transition-colors"
              >
                {t.cancel}
              </button>
              <button
                onClick={handleDelete}
                className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-xs shadow-sm transition-colors"
              >
                {t.delete}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
