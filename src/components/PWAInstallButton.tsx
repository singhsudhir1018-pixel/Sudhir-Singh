import React, { useState } from 'react';
import { Smartphone, Download, CheckCircle2, X, Share2, MoreVertical } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useAppStore } from '../store';

interface PWAInstallButtonProps {
  variant?: 'header' | 'settings';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const { language } = useAppStore();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    if (variant === 'settings') {
      return (
        <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold">
          <CheckCircle2 size={16} className="text-emerald-600" />
          <span>
            {language === 'ne'
              ? 'यो एप पहिले नै डिभाइसमा इन्स्टल भइसकेको छ'
              : 'App is already installed on this device'}
          </span>
        </div>
      );
    }
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) return;
    } else {
      setShowGuideModal(true);
    }
  };

  // In header: always show when installable or on mobile (iOS/Android), and also allow compact button on desktop
  const shouldRenderHeader = variant === 'header' && (isInstallable || isIOS || isAndroid);

  if (variant === 'header' && !shouldRenderHeader) {
    return null;
  }

  return (
    <>
      {variant === 'header' ? (
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold shadow-xs transition-colors"
          title={language === 'ne' ? 'मोबाइलमा एप इन्स्टल गर्नुहोस्' : 'Install App'}
        >
          <Download size={15} />
          <span className="hidden sm:inline">
            {language === 'ne' ? 'एप इन्स्टल' : 'Install App'}
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition-colors"
        >
          <Smartphone size={18} />
          <span>
            {isInstallable
              ? language === 'ne'
                ? 'मोबाइल / Android मा सोझै Install गर्नुहोस्'
                : 'Install App Directly on Device'
              : language === 'ne'
              ? 'मोबाइलमा App Install गर्ने तरिका हेर्नुहोस्'
              : 'Install App on Mobile / Android'}
          </span>
        </button>
      )}

      {showGuideModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-stone-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-stone-200 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-100 text-emerald-700">
                  <Smartphone size={20} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-stone-900">
                    {isIOS
                      ? language === 'ne'
                        ? 'iPhone / iPad मा इन्स्टल गर्ने तरिका'
                        : 'Install on iPhone / iPad'
                      : language === 'ne'
                      ? 'Android मोबाइलमा एप इन्स्टल गर्ने तरिका'
                      : 'Install on Android Phone'}
                  </h3>
                  <p className="text-xs text-stone-500">
                    {language === 'ne'
                      ? 'Play Store वा APK बिना सोझै मोबाइलमा एप राख्नुहोस्'
                      : 'Install directly onto your home screen'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="p-1.5 text-stone-400 hover:text-stone-600 hover:bg-stone-100 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-sm text-stone-700 bg-stone-50 p-4 rounded-xl border border-stone-200">
                <li className="flex items-start gap-2">
                  <span className="font-bold text-emerald-700">1.</span>
                  <span>
                    {language === 'ne' ? (
                      <>
                        Safari ब्राउजरको तल रहेको <strong>Share</strong> (<Share2 size={14} className="inline" />) आइकनमा थिच्नुहोस्।
                      </>
                    ) : (
                      <>
                        Tap the <strong>Share</strong> (<Share2 size={14} className="inline" />) button in Safari.
                      </>
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-emerald-700">2.</span>
                  <span>
                    {language === 'ne' ? (
                      <>
                        तल स्क्रोल गरी <strong>Add to Home Screen</strong> मा थिचेर <strong>Add</strong> गर्नुहोस्।
                      </>
                    ) : (
                      <>
                        Scroll down and tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.
                      </>
                    )}
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-sm text-stone-700 bg-stone-50 p-4 rounded-xl border border-stone-200">
                <li className="flex items-start gap-2">
                  <span className="font-bold text-emerald-700">1.</span>
                  <span>
                    {language === 'ne'
                      ? 'Android मोबाइलको Google Chrome ब्राउजरमा यो एपको लिंक सोझै खोल्नुहोस्।'
                      : 'Open this app URL directly in Google Chrome on your Android phone.'}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-emerald-700">2.</span>
                  <span>
                    {language === 'ne' ? (
                      <>
                        दायाँ माथि रहेको <strong>३ थोप्ला</strong> (<MoreVertical size={14} className="inline" />) मेनुमा थिच्नुहोस्।
                      </>
                    ) : (
                      <>
                        Tap the <strong>3-dot menu</strong> (<MoreVertical size={14} className="inline" />) in the top-right corner.
                      </>
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-emerald-700">3.</span>
                  <span>
                    {language === 'ne' ? (
                      <>
                        <strong>Install app</strong> वा <strong>Add to Home screen</strong> छानेर <strong>Install</strong> थिच्नुहोस् — केही सेकेन्डमै Android App तयार हुन्छ।
                      </>
                    ) : (
                      <>
                        Select <strong>Install app</strong> (or <strong>Add to Home screen</strong>) and tap <strong>Install</strong>.
                      </>
                    )}
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="w-full py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-sm font-semibold transition-colors"
            >
              {language === 'ne' ? 'बुझें / बन्द गर्नुहोस्' : 'Got it'}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
