import React, { useState, useEffect, useRef } from 'react';
import UserManagement from '../components/UserManagement';
import FarmProfile from '../components/FarmProfile';
import CategoryManagement from '../components/CategoryManagement';
import { useAppStore, AppGeneralPreferences, DEFAULT_PREFERENCES } from '../store';
import { translations } from '../lib/translations';
import { Save, Upload, Tags, CheckCircle, AlertTriangle, Loader2, Smartphone } from 'lucide-react';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db, storage } from '../lib/firebase';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { compressImage } from '../lib/imageUtils';
import { formatAppDate, formatAppTime } from '../lib/nepaliDateHelper';
import { formatAppCurrency } from '../lib/formatters';
import NepaliDate from 'nepali-datetime';

type SettingsTab = 'PROFILE' | 'GENERAL' | 'CATEGORIES' | 'USERS';

export default function Settings() {
  const { language, setLanguage, user, farmId: storeFarmId, preferences, setPreferences } = useAppStore();
  const farmId = storeFarmId || user?.farmId || 'farm-1';
  const t = translations[language];
  const [activeTab, setActiveTab] = useState<SettingsTab>('PROFILE');

  const [general, setGeneral] = useState<AppGeneralPreferences>({
    ...DEFAULT_PREFERENCES,
    ...preferences,
    language: language,
  });
  const [isSavingGeneral, setIsSavingGeneral] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [generalFeedback, setGeneralFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!farmId) return;
    let isMounted = true;
    const fetchSettings = async () => {
      try {
        const [settingsSnap, farmSnap] = await Promise.all([
          getDoc(doc(db, 'settings', farmId)),
          getDoc(doc(db, 'farms', farmId)),
        ]);
        if (!isMounted) return;

        const farmLogoUrl = farmSnap.exists() ? farmSnap.data()?.logoUrl || '' : '';
        if (settingsSnap.exists()) {
          const data = settingsSnap.data();
          if (data.general) {
            const loaded: AppGeneralPreferences = {
              ...DEFAULT_PREFERENCES,
              ...data.general,
              logoUrl: data.general.logoUrl || data.profile?.logoUrl || farmLogoUrl || '',
            };
            setGeneral(loaded);
            setPreferences(loaded);
          } else if (farmLogoUrl) {
            setGeneral((prev) => ({ ...prev, logoUrl: farmLogoUrl }));
          }
        } else if (farmLogoUrl) {
          setGeneral((prev) => ({ ...prev, logoUrl: farmLogoUrl }));
        }
      } catch (err) {
        console.error('Failed to load settings:', err);
      }
    };
    fetchSettings();
    return () => {
      isMounted = false;
    };
  }, [farmId, setPreferences]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !farmId) return;

    setIsUploadingLogo(true);
    setGeneralFeedback(null);
    try {
      const dataUrl = await compressImage(file, 400, 400, 0.85);
      setGeneral((prev) => ({ ...prev, logoUrl: dataUrl }));

      await Promise.all([
        setDoc(doc(db, 'farms', farmId), { logoUrl: dataUrl, updatedAt: serverTimestamp() }, { merge: true }),
        setDoc(
          doc(db, 'settings', farmId),
          {
            farmId,
            general: { ...general, logoUrl: dataUrl },
            profile: { logoUrl: dataUrl },
          },
          { merge: true }
        ),
      ]);

      try {
        const safeName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9.-]/g, '_')}`;
        const storageRef = ref(storage, `farm-logos/${farmId}/${safeName}`);
        await Promise.race([
          uploadBytes(storageRef, file),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Storage timeout')), 4000)),
        ]);
        const downloadUrl = await getDownloadURL(storageRef);
        if (downloadUrl) {
          setGeneral((prev) => ({ ...prev, logoUrl: downloadUrl }));
          await Promise.all([
            setDoc(doc(db, 'farms', farmId), { logoUrl: downloadUrl, updatedAt: serverTimestamp() }, { merge: true }),
            setDoc(
              doc(db, 'settings', farmId),
              {
                farmId,
                general: { ...general, logoUrl: downloadUrl },
                profile: { logoUrl: downloadUrl },
              },
              { merge: true }
            ),
          ]);
        }
      } catch {
        // Keep compressed dataUrl if Storage upload times out
      }

      setPreferences({ logoUrl: dataUrl });
      setGeneralFeedback({
        type: 'success',
        message: language === 'ne' ? 'लोगो सफलतापूर्वक अपलोड र सेभ भयो!' : 'Logo uploaded and saved successfully!',
      });
      setTimeout(() => setGeneralFeedback(null), 3000);
    } catch (error: any) {
      console.error('Logo upload failed:', error);
      setGeneralFeedback({
        type: 'error',
        message: error?.message || (language === 'ne' ? 'लोगो अपलोड गर्न सकिएन।' : 'Failed to upload logo.'),
      });
    } finally {
      setIsUploadingLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = '';
    }
  };

  const handleResetLogo = async () => {
    setGeneral((prev) => ({ ...prev, logoUrl: '' }));
    if (!farmId) return;
    try {
      await Promise.all([
        setDoc(doc(db, 'farms', farmId), { logoUrl: '', updatedAt: serverTimestamp() }, { merge: true }),
        setDoc(
          doc(db, 'settings', farmId),
          {
            farmId,
            general: { ...general, logoUrl: '' },
            profile: { logoUrl: '' },
          },
          { merge: true }
        ),
      ]);
      setPreferences({ logoUrl: '' });
      setGeneralFeedback({
        type: 'success',
        message: language === 'ne' ? 'लोगो हटाइयो!' : 'Logo removed successfully!',
      });
      setTimeout(() => setGeneralFeedback(null), 3000);
    } catch (err) {
      console.error('Failed to remove logo:', err);
    }
  };

  const handleGeneralSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farmId) return;
    setIsSavingGeneral(true);
    setGeneralFeedback(null);
    try {
      const cleanGeneral: AppGeneralPreferences = {
        language: general.language || 'en',
        currency: (general.currency || 'Rs').trim(),
        currencyPosition: general.currencyPosition || 'START',
        calendar: general.calendar || 'BS',
        dateFormat: general.dateFormat || 'YYYY Month DD',
        timeFormat: general.timeFormat || '12H',
        numberFormat: general.numberFormat || 'SOUTH_ASIAN',
        logoUrl: general.logoUrl || '',
      };

      await setDoc(
        doc(db, 'settings', farmId),
        { general: cleanGeneral, farmId },
        { merge: true }
      );

      if (user?.uid) {
        await setDoc(
          doc(db, 'users', user.uid),
          { languagePref: cleanGeneral.language },
          { merge: true }
        ).catch(() => {});
      }

      setPreferences(cleanGeneral);
      setLanguage(cleanGeneral.language);

      setGeneralFeedback({
        type: 'success',
        message:
          cleanGeneral.language === 'ne'
            ? 'सामान्य सेटिङहरू सफलतापूर्वक सेभ गरियो!'
            : 'General preferences saved and applied across all tables!',
      });
      setTimeout(() => setGeneralFeedback(null), 3500);
    } catch (error: any) {
      console.error(error);
      setGeneralFeedback({
        type: 'error',
        message: error?.message || 'Failed to save preferences.',
      });
    } finally {
      setIsSavingGeneral(false);
    }
  };

  const sampleBSDate = new NepaliDate().format('YYYY MMMM DD');
  const previewDate = formatAppDate(sampleBSDate, general.calendar, general.dateFormat);
  const previewTime = formatAppTime('22:04', general.timeFormat);
  const previewAmount = formatAppCurrency(125450, general);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h1 className="text-2xl font-bold text-stone-800">{t.settings}</h1>
      </div>

      <div className="flex border-b border-stone-200 space-x-6 overflow-x-auto">
        <button
          onClick={() => setActiveTab('PROFILE')}
          className={`pb-3 text-sm font-medium transition-colors border-b-2 whitespace-nowrap ${
            activeTab === 'PROFILE' ? 'border-green-600 text-green-700' : 'border-transparent text-stone-500 hover:text-stone-700'
          }`}
        >
          {t.farmProfile}
        </button>
        <button
          onClick={() => setActiveTab('GENERAL')}
          className={`pb-3 text-sm font-medium transition-colors border-b-2 whitespace-nowrap ${
            activeTab === 'GENERAL' ? 'border-green-600 text-green-700' : 'border-transparent text-stone-500 hover:text-stone-700'
          }`}
        >
          {t.generalPreferences}
        </button>
        <button
          onClick={() => setActiveTab('CATEGORIES')}
          className={`pb-3 text-sm font-medium transition-colors border-b-2 flex items-center space-x-1 whitespace-nowrap ${
            activeTab === 'CATEGORIES' ? 'border-green-600 text-green-700' : 'border-transparent text-stone-500 hover:text-stone-700'
          }`}
        >
          <Tags size={16} />
          <span>{t.categoryManagement || 'Categories'}</span>
        </button>
        <button
          onClick={() => setActiveTab('USERS')}
          className={`pb-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
            activeTab === 'USERS'
              ? 'border-green-600 text-green-700'
              : 'border-transparent text-stone-500 hover:text-stone-700'
          }`}
        >
          {t.userManagement || 'User Management'}
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-stone-200 shadow-sm p-6">
        {activeTab === 'PROFILE' && <FarmProfile />}

        {activeTab === 'GENERAL' && (
          <div className="space-y-8">
            {generalFeedback && (
              <div
                className={`p-4 rounded-xl flex items-center space-x-2 border ${
                  generalFeedback.type === 'success'
                    ? 'bg-green-50 border-green-200 text-green-700'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                {generalFeedback.type === 'success' ? <CheckCircle size={20} /> : <AlertTriangle size={20} />}
                <span className="font-medium text-sm">{generalFeedback.message}</span>
              </div>
            )}

            <form onSubmit={handleGeneralSave} className="space-y-6">
              {/* App Branding */}
              <h2 className="text-lg font-bold text-stone-800 border-b border-stone-100 pb-2">
                {language === 'ne' ? 'ब्रान्डिङ र लोगो (Branding & Logo)' : 'Branding & Logo'}
              </h2>
              <div className="flex items-center space-x-6">
                <div className="w-20 h-20 rounded-xl bg-stone-100 border border-stone-200 flex items-center justify-center overflow-hidden relative shrink-0">
                  {general.logoUrl ? (
                    <img src={general.logoUrl} alt="Logo" className="w-full h-full object-contain" />
                  ) : (
                    <Upload className="text-stone-400" size={24} />
                  )}
                  {isUploadingLogo && (
                    <div className="absolute inset-0 bg-white/80 flex items-center justify-center">
                      <Loader2 className="w-5 h-5 animate-spin text-green-600" />
                    </div>
                  )}
                </div>
                <div className="space-x-3">
                  <input type="file" ref={logoInputRef} onChange={handleLogoUpload} accept="image/*" className="hidden" />
                  <button
                    type="button"
                    disabled={isUploadingLogo}
                    onClick={() => logoInputRef.current?.click()}
                    className="px-4 py-2 bg-stone-100 text-stone-700 rounded-lg hover:bg-stone-200 text-sm font-medium disabled:opacity-60"
                  >
                    {t.uploadLogo}
                  </button>
                  <button
                    type="button"
                    onClick={handleResetLogo}
                    className="px-4 py-2 text-red-600 hover:bg-red-50 rounded-lg text-sm font-medium"
                  >
                    {t.resetLogo}
                  </button>
                </div>
              </div>

              {/* Currency & Language */}
              <h2 className="text-lg font-bold text-stone-800 border-b border-stone-100 pb-2 mt-8">
                {t.currencyFormatting} & {language === 'ne' ? 'भाषा' : 'Language'}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">
                    {language === 'ne' ? 'भाषा (Language)' : 'Language'}
                  </label>
                  <select
                    value={general.language}
                    onChange={(e) => setGeneral({ ...general, language: e.target.value as 'en' | 'ne' })}
                    className="w-full px-4 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500"
                  >
                    <option value="en">English</option>
                    <option value="ne">नेपाली (Nepali)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">{t.currencySymbol}</label>
                  <input
                    type="text"
                    value={general.currency}
                    onChange={(e) => setGeneral({ ...general, currency: e.target.value })}
                    className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">{t.currencyPosition}</label>
                  <select
                    value={general.currencyPosition}
                    onChange={(e) => setGeneral({ ...general, currencyPosition: e.target.value as 'START' | 'END' })}
                    className="w-full px-4 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500"
                  >
                    <option value="START">{t.start} (Rs. 100)</option>
                    <option value="END">{t.end} (100 Rs.)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">{t.numberFormat}</label>
                  <select
                    value={general.numberFormat}
                    onChange={(e) => setGeneral({ ...general, numberFormat: e.target.value as 'SOUTH_ASIAN' | 'INTERNATIONAL' })}
                    className="w-full px-4 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500"
                  >
                    <option value="SOUTH_ASIAN">{t.southAsian}</option>
                    <option value="INTERNATIONAL">{t.international}</option>
                  </select>
                </div>
              </div>

              {/* Date & Time */}
              <h2 className="text-lg font-bold text-stone-800 border-b border-stone-100 pb-2 mt-8">{t.dateAndTime}</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">{t.calendarType}</label>
                  <select
                    value={general.calendar}
                    onChange={(e) => setGeneral({ ...general, calendar: e.target.value as 'BS' | 'AD' })}
                    className="w-full px-4 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500"
                  >
                    <option value="BS">Bikram Sambat (B.S.)</option>
                    <option value="AD">Gregorian (A.D.)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">{t.dateFormat}</label>
                  <select
                    value={general.dateFormat}
                    onChange={(e) => setGeneral({ ...general, dateFormat: e.target.value as AppGeneralPreferences['dateFormat'] })}
                    className="w-full px-4 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500"
                  >
                    <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                    <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                    <option value="YYYY Month DD">YYYY Month DD</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">{t.timeFormat}</label>
                  <select
                    value={general.timeFormat}
                    onChange={(e) => setGeneral({ ...general, timeFormat: e.target.value as '12H' | '24H' })}
                    className="w-full px-4 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500"
                  >
                    <option value="12H">12-Hour (10:04 PM)</option>
                    <option value="24H">24-Hour (22:04)</option>
                  </select>
                </div>

                {/* Live Format Preview Card */}
                <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-4 flex flex-col justify-center space-y-1.5 text-xs">
                  <span className="font-bold text-emerald-800 uppercase tracking-wider text-[11px]">
                    {language === 'ne' ? 'प्रिभ्यु (सबै तालिकामा देखिने ढाँचा)' : 'Live Preview (All Tables)'}
                  </span>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-stone-700">
                    <span>
                      {language === 'ne' ? 'मिति' : 'Date'}: <strong className="text-stone-900">{previewDate}</strong>
                    </span>
                    <span>
                      {language === 'ne' ? 'समय' : 'Time'}: <strong className="text-stone-900">{previewTime}</strong>
                    </span>
                    <span>
                      {language === 'ne' ? 'रकम' : 'Amount'}: <strong className="text-stone-900">{previewAmount}</strong>
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-4 border-t border-stone-100">
                <button
                  type="submit"
                  disabled={isSavingGeneral}
                  className="flex items-center space-x-2 px-6 py-2.5 bg-green-600 text-white font-medium hover:bg-green-700 rounded-xl transition-colors disabled:opacity-60"
                >
                  {isSavingGeneral ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
                  <span>{isSavingGeneral ? (t.saving || 'Saving...') : t.save}</span>
                </button>
              </div>
            </form>

            {/* Mobile & Android App Install Section */}
            <div className="mt-8 pt-6 border-t border-stone-200">
              <div className="bg-gradient-to-br from-emerald-50 to-stone-50 border border-emerald-200 rounded-2xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="p-2.5 bg-emerald-600 text-white rounded-xl shrink-0">
                      <Smartphone size={22} />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-stone-900">
                        {language === 'ne' ? 'Android र मोबाइल एप इन्स्टल (Easy Install)' : 'Android & Mobile App Installation'}
                      </h3>
                      <p className="text-xs sm:text-sm text-stone-600 mt-0.5">
                        {language === 'ne'
                          ? 'यो एपलाई Android मोबाइलमा बिना झन्झट सिधै App जस्तै इन्स्टल गर्न वा APK बनाउन तलको विकल्प प्रयोग गर्नुहोस्।'
                          : 'Install directly on Android/iOS as a standalone app with offline sync, or build a native APK.'}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0">
                    <PWAInstallButton variant="settings" />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-stone-700">
                  <div className="bg-white p-3.5 rounded-xl border border-stone-200 space-y-1">
                    <p className="font-bold text-emerald-800">
                      {language === 'ne' ? '१. सोझै मोबाइलमा इन्स्टल (सबैभन्दा सजिलो - PWA)' : '1. Direct Mobile Install (Fastest - PWA)'}
                    </p>
                    <p className="leading-relaxed">
                      {language === 'ne'
                        ? 'Android Chrome बाट एप खोल्दा माथि देखिने "एप इन्स्टल" बटन वा Chrome को ⋮ मेनु → "Install app / Add to Home screen" थिच्नुहोस्। अफलाइनमा पनि चल्छ।'
                        : 'Open in Android Chrome and tap "Install App" in the top bar (or Chrome ⋮ menu → Install app). Works full-screen with offline sync.'}
                    </p>
                  </div>
                  <div className="bg-white p-3.5 rounded-xl border border-stone-200 space-y-1">
                    <p className="font-bold text-stone-800">
                      {language === 'ne' ? '२. APK / Play Store फाइल बनाउने (Capacitor)' : '2. Native APK / Play Store Build (Capacitor)'}
                    </p>
                    <p className="leading-relaxed">
                      {language === 'ne'
                        ? 'APK बनाउन प्रोजेक्टमा Capacitor तयार छ: npm run build → npx cap add android → npx cap sync android → npx cap open android बाट Android Studio मा Build APK गर्नुहोस्।'
                        : 'Capacitor Android is pre-configured: run npm run build, npx cap add android, npx cap sync android, then npx cap open android to generate APK/AAB.'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'CATEGORIES' && <CategoryManagement />}
        {activeTab === 'USERS' && <UserManagement />}
      </div>
    </div>
  );
}
