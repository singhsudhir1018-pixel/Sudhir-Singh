import { useCallback } from 'react';
import { useAppStore } from '../store';
import { formatAppDate, formatAppTime } from '../lib/nepaliDateHelper';
import { formatAppCurrency, formatAppNumber } from '../lib/formatters';

export function useFormatters() {
  const preferences = useAppStore((state) => state.preferences);

  const formatDate = useCallback(
    (dateInput?: any) => formatAppDate(dateInput, preferences.calendar, preferences.dateFormat),
    [preferences.calendar, preferences.dateFormat]
  );

  const formatTime = useCallback(
    (timeStr?: string) => formatAppTime(timeStr, preferences.timeFormat),
    [preferences.timeFormat]
  );

  const formatNumber = useCallback(
    (value: number | string | undefined | null) =>
      formatAppNumber(value, preferences.numberFormat),
    [preferences.numberFormat]
  );

  const formatCurrency = useCallback(
    (amount: number | string | undefined | null) => formatAppCurrency(amount, preferences),
    [preferences]
  );

  return {
    preferences,
    formatDate,
    formatTime,
    formatNumber,
    formatCurrency,
  };
}
