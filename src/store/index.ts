import { create } from 'zustand';
import { UserProfile } from '../types';

export interface AppGeneralPreferences {
  language: 'en' | 'ne';
  currency: string;
  currencyPosition: 'START' | 'END';
  calendar: 'BS' | 'AD';
  dateFormat: 'YYYY-MM-DD' | 'DD/MM/YYYY' | 'YYYY Month DD';
  timeFormat: '12H' | '24H';
  numberFormat: 'SOUTH_ASIAN' | 'INTERNATIONAL';
  logoUrl?: string;
}

export const DEFAULT_PREFERENCES: AppGeneralPreferences = {
  language: 'en',
  currency: 'Rs',
  currencyPosition: 'START',
  calendar: 'BS',
  dateFormat: 'YYYY Month DD',
  timeFormat: '12H',
  numberFormat: 'SOUTH_ASIAN',
  logoUrl: '',
};

const loadInitialPreferences = (): AppGeneralPreferences => {
  try {
    const raw = localStorage.getItem('agri_general_preferences');
    if (raw) {
      return { ...DEFAULT_PREFERENCES, ...JSON.parse(raw) };
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_PREFERENCES;
};

interface AppState {
  language: 'en' | 'ne';
  setLanguage: (lang: 'en' | 'ne') => void;
  user: UserProfile | null;
  setUser: (user: UserProfile | null) => void;
  farmId: string | null;
  setFarmId: (id: string | null) => void;
  preferences: AppGeneralPreferences;
  setPreferences: (prefs: Partial<AppGeneralPreferences>) => void;
}

const initialPrefs = loadInitialPreferences();

export const useAppStore = create<AppState>((set) => ({
  language: initialPrefs.language || 'en',
  setLanguage: (lang) =>
    set((state) => {
      const nextPrefs = { ...state.preferences, language: lang };
      try {
        localStorage.setItem('agri_general_preferences', JSON.stringify(nextPrefs));
      } catch {
        // ignore storage errors
      }
      return { language: lang, preferences: nextPrefs };
    }),
  user: null,
  setUser: (user) => set({ user }),
  farmId: null,
  setFarmId: (id) => set({ farmId: id }),
  preferences: initialPrefs,
  setPreferences: (prefs) =>
    set((state) => {
      const nextPrefs: AppGeneralPreferences = { ...state.preferences, ...prefs };
      try {
        localStorage.setItem('agri_general_preferences', JSON.stringify(nextPrefs));
      } catch {
        // ignore storage errors
      }
      return {
        preferences: nextPrefs,
        language: prefs.language || state.language,
      };
    }),
}));
