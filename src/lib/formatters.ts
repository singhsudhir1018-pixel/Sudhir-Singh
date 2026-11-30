import { AppGeneralPreferences } from '../store';

export function formatAppNumber(
  value: number | string | undefined | null,
  numberFormat: 'SOUTH_ASIAN' | 'INTERNATIONAL' = 'SOUTH_ASIAN'
): string {
  const num = Number(value) || 0;
  const locale = numberFormat === 'INTERNATIONAL' ? 'en-US' : 'en-IN';
  return num.toLocaleString(locale);
}

export function formatAppCurrency(
  amount: number | string | undefined | null,
  prefs: Pick<AppGeneralPreferences, 'currency' | 'currencyPosition' | 'numberFormat'>
): string {
  const formatted = formatAppNumber(amount, prefs.numberFormat);
  const rawCurrency = (prefs.currency || 'Rs').trim();
  const symbol = rawCurrency === 'Rs' ? 'Rs.' : rawCurrency;

  if (prefs.currencyPosition === 'END') {
    return `${formatted} ${symbol}`;
  }
  return `${symbol} ${formatted}`;
}
