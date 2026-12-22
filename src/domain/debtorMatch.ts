import {debtorGroupOf} from './debtType';
import {stripVietnameseDiacritics} from './voice/normalizeText';

interface DebtorCandidate {
  id: string;
  title: string;
  type: string;
  debtorStatus: boolean;
}

interface MatchedDebtor {
  id: string;
  title: string;
}

const DIACRITIC_RE = /[\u00C0-\u024F\u1E00-\u1EFF]/;
const EDGE_PUNCT_RE = /^[\s,.;:!?–—-]+|[\s,.;:!?–—-]+$/g;
const HONORIFIC_RE = /^(anh|chi|em|ban|chu|co|bac|ong|ba)\s+(.+)$/;

const cleanWhitespaceAndPunct = (raw: string): string =>
  raw.normalize('NFC').replace(EDGE_PUNCT_RE, '').replace(/\s+/g, ' ').trim();

const titleCaseWord = (word: string): string =>
  word
    .split('-')
    .map(part => (part ? part.charAt(0).toUpperCase() + part.slice(1).toLowerCase() : ''))
    .join('-');

/**
 * Formats a spoken or typed person name into clean NFC title case
 * (e.g. `"  anh   HÙNG "` → `"Anh Hùng"`, `"tú"` → `"Tú"`).
 */
export const formatDebtorName = (rawName: string): string => {
  const cleaned = cleanWhitespaceAndPunct(rawName);
  if (!cleaned) {
    return '';
  }
  return cleaned.split(' ').map(titleCaseWord).join(' ');
};

interface HonorificSplit {
  honorific: string | null;
  coreNorm: string;
  coreExact: string;
}

const splitHonorific = (text: string): HonorificSplit => {
  const cleaned = cleanWhitespaceAndPunct(text);
  const exactLower = cleaned.toLowerCase();
  const norm = stripVietnameseDiacritics(cleaned);
  const match = HONORIFIC_RE.exec(norm);
  if (!match) {
    return {honorific: null, coreNorm: norm, coreExact: exactLower};
  }
  const honorific = String(match[1]);
  const coreNorm = String(match[2]).trim();
  const coreExact = exactLower.slice(exactLower.indexOf(' ') + 1).trim();
  return {honorific, coreNorm, coreExact};
};

const pickPass1 = (
  exactQuery: string,
  normQuery: string,
  candidates: readonly DebtorCandidate[],
): MatchedDebtor | null => {
  // Prefer exact NFC case-folded match first (distinguishes "Hùng" vs "Hưng", "Ba" vs "Bà").
  for (const debtor of candidates) {
    if (cleanWhitespaceAndPunct(debtor.title).toLowerCase() === exactQuery) {
      return {id: debtor.id, title: debtor.title};
    }
  }
  const normMatches = candidates.filter(d => stripVietnameseDiacritics(cleanWhitespaceAndPunct(d.title)) === normQuery);
  if (normMatches.length === 1 && normMatches[0]) {
    return {id: normMatches[0].id, title: normMatches[0].title};
  }
  return null;
};

const pickPass2 = (
  querySplit: HonorificSplit,
  queryHasDiacritics: boolean,
  candidates: readonly DebtorCandidate[],
): {matched: MatchedDebtor | null; ambiguous: boolean} => {
  // Never match two candidates with explicit, conflicting honorifics (e.g. "Chú Hùng" vs "Anh Hùng").
  const compatible = candidates
    .map(debtor => ({debtor, split: splitHonorific(debtor.title)}))
    .filter(({split}) => {
      if (split.coreNorm !== querySplit.coreNorm) {
        return false;
      }
      if (querySplit.honorific && split.honorific && querySplit.honorific !== split.honorific) {
        return false;
      }
      return true;
    });

  if (compatible.length === 0) {
    return {matched: null, ambiguous: false};
  }

  if (queryHasDiacritics) {
    const exactCoreMatches = compatible.filter(({split}) => split.coreExact === querySplit.coreExact);
    if (exactCoreMatches.length === 1 && exactCoreMatches[0]) {
      return {
        matched: {id: exactCoreMatches[0].debtor.id, title: exactCoreMatches[0].debtor.title},
        ambiguous: false,
      };
    }
    if (exactCoreMatches.length > 1) {
      return {matched: null, ambiguous: true};
    }
  }

  if (compatible.length === 1 && compatible[0]) {
    return {matched: {id: compatible[0].debtor.id, title: compatible[0].debtor.title}, ambiguous: false};
  }
  return {matched: null, ambiguous: true};
};

/**
 * Matches a spoken/typed person name against existing debtors in 2 passes:
 * - Active debtors only (`debtorStatus === true`), prioritizing `people` (`type === 'Person'`).
 * - Pass 1: exact normalized match (diacritic-exact preferred, then accent-insensitive).
 * - Pass 2: honorific-stripped match ONLY when uniquely 1 debtor matches and
 *   honorifics do not conflict (prevents silently merging `"Anh Hùng"` vs `"Chú Hùng"`).
 */
export const matchDebtorByName = (rawName: string, debtors: readonly DebtorCandidate[]): MatchedDebtor | null => {
  const cleaned = cleanWhitespaceAndPunct(rawName);
  if (!cleaned || debtors.length === 0) {
    return null;
  }

  const exactQuery = cleaned.toLowerCase();
  const normQuery = stripVietnameseDiacritics(cleaned);
  if (!normQuery) {
    return null;
  }

  const active = debtors.filter(d => d.debtorStatus);
  if (active.length === 0) {
    return null;
  }

  const people = active.filter(d => debtorGroupOf(d.type) === 'people');
  const accounts = active.filter(d => debtorGroupOf(d.type) !== 'people');

  // Pass 1: exact normalized match (people first, then accounts).
  const pass1People = pickPass1(exactQuery, normQuery, people);
  if (pass1People) {
    return pass1People;
  }
  const pass1Accounts = pickPass1(exactQuery, normQuery, accounts);
  if (pass1Accounts) {
    return pass1Accounts;
  }

  // Pass 2: unique honorific-stripped match (people first; do not fall through if people is ambiguous).
  const querySplit = splitHonorific(cleaned);
  const queryHasDiacritics = DIACRITIC_RE.test(cleaned);
  const pass2People = pickPass2(querySplit, queryHasDiacritics, people);
  if (pass2People.matched) {
    return pass2People.matched;
  }
  if (pass2People.ambiguous) {
    return null;
  }

  const pass2Accounts = pickPass2(querySplit, queryHasDiacritics, accounts);
  return pass2Accounts.matched;
};
