import { Party } from '../types';
import { sortTransactionsAsc } from './nepaliDateHelper';

export function getPartyCodePrefix(type: 'BUYER' | 'SUPPLIER'): string {
  return type === 'BUYER' ? 'CUS' : 'SUP';
}

/**
 * Generates the next sequential Unique ID for a Buyer (`CUS-001`) or Supplier (`SUP-001`)
 * within the farm's parties list.
 */
export function generateNextPartyCode(
  parties: Pick<Party, 'type' | 'partyCode'>[],
  type: 'BUYER' | 'SUPPLIER'
): string {
  const prefix = getPartyCodePrefix(type);
  const regex = new RegExp(`^${prefix}-(\\d+)$`, 'i');
  let maxNum = 0;

  for (const p of parties) {
    if (!p.partyCode) continue;
    const trimmed = p.partyCode.trim();
    const match = trimmed.match(regex);
    if (match) {
      const n = parseInt(match[1], 10);
      if (!isNaN(n) && n > maxNum) maxNum = n;
    } else if (p.type === type) {
      const fallback = trimmed.match(/(\d+)$/);
      if (fallback) {
        const n = parseInt(fallback[1], 10);
        if (!isNaN(n) && n > maxNum) maxNum = n;
      }
    }
  }

  return `${prefix}-${String(maxNum + 1).padStart(3, '0')}`;
}

/**
 * Returns deterministic unique IDs for all existing parties that are missing `partyCode`,
 * sorted oldest-first (by initialBalanceDateBS, then createdAt) so IDs stay stable.
 */
export function computeMissingPartyCodes(parties: Party[]): Map<string, string> {
  const updates = new Map<string, string>();
  const usedByType: Record<'BUYER' | 'SUPPLIER', Set<number>> = {
    BUYER: new Set<number>(),
    SUPPLIER: new Set<number>(),
  };

  for (const p of parties) {
    const t: 'BUYER' | 'SUPPLIER' = p.type === 'SUPPLIER' ? 'SUPPLIER' : 'BUYER';
    const prefix = getPartyCodePrefix(t);
    if (p.partyCode) {
      const m = p.partyCode.trim().match(new RegExp(`^${prefix}-(\\d+)$`, 'i'));
      if (m) usedByType[t].add(parseInt(m[1], 10));
    }
  }

  for (const partyType of ['BUYER', 'SUPPLIER'] as const) {
    const prefix = getPartyCodePrefix(partyType);
    const missing = parties
      .filter((p) => (p.type === 'SUPPLIER' ? 'SUPPLIER' : 'BUYER') === partyType && !p.partyCode?.trim())
      .sort((a, b) => {
        const cmp = sortTransactionsAsc(
          { dateBS: a.initialBalanceDateBS, createdAt: a.createdAt },
          { dateBS: b.initialBalanceDateBS, createdAt: b.createdAt }
        );
        if (cmp !== 0) return cmp;
        return (a.name || '').localeCompare(b.name || '');
      });

    let nextNum = 1;
    for (const p of missing) {
      while (usedByType[partyType].has(nextNum)) {
        nextNum++;
      }
      usedByType[partyType].add(nextNum);
      updates.set(p.id, `${prefix}-${String(nextNum).padStart(3, '0')}`);
      nextNum++;
    }
  }

  return updates;
}

export function formatPartyWithCode(party: Pick<Party, 'name' | 'partyCode'>): string {
  return party.partyCode ? `[${party.partyCode}] ${party.name}` : party.name;
}
