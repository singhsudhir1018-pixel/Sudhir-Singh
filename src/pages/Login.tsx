import React from 'react';
import { useState } from 'react';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth, isFirebaseConfigured } from '../lib/firebase';
import { useAppStore } from '../store';
import { translations } from '../lib/translations';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const { language } = useAppStore();
  const t = translations[language];

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!isFirebaseConfigured) {
      setError(
        language === 'ne'
          ? 'Firebase कन्फिगर गरिएको छैन। कृपया होस्टिङ (Vercel / Firebase Build) मा VITE_FIREBASE_* environment variables सेट गरी पुन: build/deploy गर्नुहोस्।'
          : 'Firebase is not configured. Please set VITE_FIREBASE_* environment variables in your build/hosting settings and rebuild.'
      );
      return;
    }
    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err: any) {
      setError(err.message || 'Failed to login');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-stone-100 flex items-center justify-center p-4">
      <div className="bg-white p-8 rounded-2xl shadow-sm border border-stone-200 w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-green-700 mb-2">{t.appTitle}</h1>
          <p className="text-stone-500">{t.login}</p>
        </div>

        {!isFirebaseConfigured && (
          <div className="mb-6 text-sm text-red-700 bg-red-50 p-4 rounded-xl border border-red-200 space-y-1">
            <p className="font-bold">
              {language === 'ne' ? 'Firebase कनेक्ट भएको छैन' : 'Firebase Not Configured'}
            </p>
            <p className="text-xs leading-relaxed">
              {language === 'ne'
                ? 'यो build मा VITE_FIREBASE_* environment variables भेटिएनन्। Demo मोड बन्द गरिएको छ — वास्तविक डेटा देखाउन environment variables सेट गरी पुन: build र deploy गर्नुहोस्।'
                : 'VITE_FIREBASE_* environment variables are missing from this build. Demo mode is disabled. Please configure Firebase environment variables and rebuild/redeploy.'}
            </p>
          </div>
        )}

        {error && (
          <div className="bg-red-50 text-red-600 p-3 rounded-xl text-sm mb-6 border border-red-100">
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-stone-700 mb-1">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              disabled={!isFirebaseConfigured}
              className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500 disabled:bg-stone-100 disabled:text-stone-400"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-stone-700 mb-1">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              disabled={!isFirebaseConfigured}
              className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500 disabled:bg-stone-100 disabled:text-stone-400"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !isFirebaseConfigured}
            className="w-full bg-green-600 hover:bg-green-700 text-white font-medium py-2.5 rounded-xl transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {loading ? '...' : t.login}
          </button>
        </form>
      </div>
    </div>
  );
}
