import { Partner, Party, Transaction } from '../types';

export interface PartyOrPartnerInfo {
  id: string;
  name: string;
  badgeLabel: string;
  badgeColor: string;
  isPartner: boolean;
}

export function getPartyOrPartnerInfo(
  tx: Transaction,
  parties: Party[],
  partners: Partner[],
  language: 'en' | 'ne'
): PartyOrPartnerInfo | null {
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
    const matchedPartner = partners.find((p) =>
      tx.notes?.toLowerCase().includes(p.name.toLowerCase())
    );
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
    const matchedParty = parties.find(
      (p) => p.name && tx.notes?.toLowerCase().includes(p.name.toLowerCase())
    );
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
}

export function getPartyOrPartnerName(
  id: string | undefined,
  parties: Party[],
  partners: Partner[]
): string {
  if (!id) return '-';
  const party = parties.find((p) => p.id === id);
  if (party) return party.name;
  const partner = partners.find((p) => p.id === id);
  if (partner) return partner.name;
  return '-';
}

export function getTransactionDisplayCategory(tx: Transaction, parties: Party[]): string {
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
}

export function getTransactionDisplayNotes(tx: Transaction, parties: Party[]): string {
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
}
