import {amountToFieldText} from '../amountExpression';
import {formatDebtorName} from '../debtorMatch';
import type {AccountType, IsoDay} from '../types';
import {stripVietnameseDiacritics} from './normalizeText';
import {extractVoiceAmount} from './parseVoiceAmount';
import {extractVoiceDate} from './parseVoiceDate';
import {parseVoiceExpense} from './parseVoiceExpense';
import {extractVoiceReminderDate} from './parseVoiceReminderDate';

export type VoiceEntryKind =
  'expense' | 'income' | 'debt_lend' | 'debt_borrow' | 'debt_collect' | 'debt_repay' | 'balance_set' | 'transfer';

export type TransferDirection = 'bank_to_cash' | 'cash_to_bank';

export interface ParsedVoiceEntry {
  kind: VoiceEntryKind;
  title: string;
  amountText: string;
  amount: number | null;
  date?: string;
  categoryId?: string;
  rawSegment: string;
  personName?: string;
  reminderDate?: IsoDay;
  reminderAtMillis?: number;
  reminderDirection?: 'pay' | 'collect';
  hasReminderCue?: boolean;
  walletHint?: AccountType;
  transferDirection?: TransferDirection;
}

interface ParseVoiceEntriesOptions {
  categories: readonly {id: string; name: string}[];
  maxDecimals: number;
  now?: Date;
}

const MAX_DEBT_TITLE_LENGTH = 25;
const MAX_INCOME_TITLE_LENGTH = 50;
const DIACRITIC_RE = /[\u00C0-\u024F\u1E00-\u1EFF]/;
const EDGE_PUNCT_RE = /^[\s,.;:!?–—-]+|[\s,.;:!?–—-]+$/g;

const hasVietnameseDiacritics = (text: string): boolean => DIACRITIC_RE.test(text);

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const hasPhrase = (haystack: string, phrase: string): boolean =>
  new RegExp(`(?:^|[\\s,;:])${escapeRegExp(phrase)}(?=$|[\\s,;.!?])`).test(haystack);

// ---------------------------------------------------------------------------
// Tone-aware reminder cue detection
// ---------------------------------------------------------------------------
const REMINDER_CUE_ACCENTED_RE =
  /(?:^|[\s,;:])(?:nhắc(?:\s+(?:nhở|lại|lịch))?|hẹn(?!\s+hò)(?:\s+(?:trả|đòi|lịch))?|đến\s+hạn|tới\s+hạn|nhớ\s+(?:trả|đòi))(?=$|[\s,;.!?])/i;

const REMINDER_CUE_UNACCENTED_RE =
  /(?:^|[\s,;:])(?:nhac\s+(?:nho|lai|lich|tra|doi|no)|nhac(?=\s+(?:ngay|thu|cuoi|dau|tuan|thang|sau|luc|\d))|hen\s+(?:tra|doi|lich|ngay|thu|cuoi|dau|tuan|thang|luc|\d)|den\s+han|toi\s+han|nho\s+(?:tra|doi))(?=$|[\s,;.!?])/i;

const detectReminderCue = (text: string): boolean => {
  const lower = text.toLowerCase();
  return hasVietnameseDiacritics(text)
    ? REMINDER_CUE_ACCENTED_RE.test(lower)
    : !hasPhrase(lower, 'nghe nhac') && !hasPhrase(lower, 've nhac') && REMINDER_CUE_UNACCENTED_RE.test(lower);
};

// ---------------------------------------------------------------------------
// Clause splitting with comma-reminder merge pass
// ---------------------------------------------------------------------------
const CONNECTOR_RE = /\s+(?:và|va|với|voi|rồi|roi|thêm|them|sau đó|sau do|cộng|cong)\s+/i;

const hasAmountAfterDateStrip = (text: string, maxDecimals: number, now?: Date): boolean => {
  const hasCue = detectReminderCue(text);
  const rem = extractVoiceReminderDate(text, {now, hasReminderCue: hasCue});
  const afterRem = rem ? rem.cleanedText : text;
  const dt = extractVoiceDate(afterRem, now);
  const afterDate = dt ? dt.cleanedText : afterRem;
  return extractVoiceAmount(afterDate, maxDecimals) !== null;
};

const isPureReminderAttachment = (text: string, maxDecimals: number, now?: Date): boolean => {
  if (hasAmountAfterDateStrip(text, maxDecimals, now)) {
    return false;
  }
  const hasCue = detectReminderCue(text);
  if (hasCue) {
    return true;
  }
  return extractVoiceReminderDate(text, {now, hasReminderCue: false}) !== null;
};

const pushSplitByConnector = (current: string, maxDecimals: number, now: Date | undefined, result: string[]): void => {
  const match = CONNECTOR_RE.exec(current);
  if (!match) {
    result.push(current);
    return;
  }
  const left = current.slice(0, match.index).trim();
  const right = current.slice(match.index + match[0].length).trim();
  if (
    left &&
    right &&
    hasAmountAfterDateStrip(left, maxDecimals, now) &&
    hasAmountAfterDateStrip(right, maxDecimals, now)
  ) {
    pushSplitByConnector(left, maxDecimals, now, result);
    pushSplitByConnector(right, maxDecimals, now, result);
  } else {
    result.push(current);
  }
};

/**
 * Splits a multi-item Vietnamese utterance into independent clauses without
 * breaking inside a single spoken number phrase or detaching a comma-separated
 * reminder tail (e.g. `"Cho Nam vay 500k, nhắc đòi nợ cuối tháng"` stays 1 entry).
 */
const splitClauses = (text: string, maxDecimals: number, now?: Date): string[] => {
  const hardParts = text
    .split(/[,;\n]+/)
    .map(p => p.trim())
    .filter(Boolean);

  // Merge comma-separated reminder tails back onto the preceding clause.
  const merged: string[] = [];
  for (const part of hardParts) {
    if (merged.length > 0 && isPureReminderAttachment(part, maxDecimals, now)) {
      const prev = String(merged[merged.length - 1]);
      merged[merged.length - 1] = `${prev}, ${part}`;
      continue;
    }

    // Handle a reminder tail joined by a connector to a subsequent new entry, e.g.
    // "Cho Nam vay 500k, nhắc đòi nợ cuối tuần và trả nợ Lan 1 triệu".
    if (merged.length > 0) {
      const conn = CONNECTOR_RE.exec(part);
      if (conn) {
        const left = part.slice(0, conn.index).trim();
        const right = part.slice(conn.index + conn[0].length).trim();
        if (
          left &&
          right &&
          isPureReminderAttachment(left, maxDecimals, now) &&
          hasAmountAfterDateStrip(right, maxDecimals, now)
        ) {
          const prev = String(merged[merged.length - 1]);
          merged[merged.length - 1] = `${prev}, ${left}`;
          merged.push(right);
          continue;
        }
      }
    }

    merged.push(part);
  }

  // Split connector-joined clauses only when both sides carry their own amount.
  const result: string[] = [];
  for (const part of merged) {
    pushSplitByConnector(part, maxDecimals, now, result);
  }

  return result;
};

// ---------------------------------------------------------------------------
// Person extraction & lexical sets
// ---------------------------------------------------------------------------
const SELF_PRONOUNS_ACCENTED = new Set(['tôi', 'mình', 'tao', 'tui']);
const SELF_PRONOUNS = new Set(['toi', 'minh', 'tao', 'tui']);
const BARE_AMBIGUOUS_PRONOUNS = new Set(['em', 'anh', 'chi']);

const isSelfPronoun = (word: string, hasDiacritics: boolean): boolean =>
  hasDiacritics ? SELF_PRONOUNS_ACCENTED.has(word.toLowerCase()) : SELF_PRONOUNS.has(stripVietnameseDiacritics(word));

const HONORIFIC_PREFIXES = new Set([
  'anh',
  'chi',
  'em',
  'ban',
  'chu',
  'co',
  'bac',
  'ong',
  'ba',
  'di',
  'cau',
  'mo',
  'thim',
  'sep',
  'khach',
  'thay',
]);

const STANDALONE_RELATIONS = new Set([
  'me',
  'ma',
  'bo',
  'ba',
  'cha',
  'tia',
  'ong',
  'vo',
  'chong',
  'sep',
  'khach',
  'khach hang',
  'cong ty',
  'cty',
  'ban',
  'co',
  'chu',
  'bac',
  'di',
  'cau',
  'mo',
  'thim',
  'thay',
  'gia dinh',
  'bo me',
  'ba me',
  'ong ba',
  'ong noi',
  'ba noi',
  'ong ngoai',
  'ba ngoai',
  'anh trai',
  'chi gai',
  'em trai',
  'em gai',
  'ban trai',
  'ban gai',
  'nguoi yeu',
]);

const EXPENSE_VERBS_ACCENTED = new Set([
  'ăn',
  'uống',
  'mua',
  'đổ',
  'đóng',
  'trả',
  'sửa',
  'gửi',
  'chi',
  'tốn',
  'hết',
  'mất',
  'nạp',
  'thuê',
  'đi',
  'đặt',
  'ship',
  'tặng',
  'biếu',
  'cho',
  'chuyển',
  'cắt',
  'rửa',
  'khám',
  'học',
  'chơi',
  'xem',
  'nộp',
  'rút',
  'góp',
  'vay',
  'mượn',
  'nợ',
  'đòi',
  'thu',
  'nhắc',
  'hẹn',
  'đưa',
  'lại',
]);

const EXPENSE_VERBS_UNACCENTED = new Set([...EXPENSE_VERBS_ACCENTED].map(stripVietnameseDiacritics));

/** Verbs that cannot appear anywhere inside a third-party debt subject ("Nam trả nợ" → not a lend subject). */
const SUBJECT_TRAILING_VERBS_ACCENTED = new Set([
  'trả',
  'đòi',
  'cho',
  'đưa',
  'mua',
  'ăn',
  'uống',
  'đóng',
  'gửi',
  'chuyển',
  'nhắc',
  'hẹn',
  'lại',
  'tặng',
  'biếu',
]);
const SUBJECT_TRAILING_VERBS_UNACCENTED = new Set([...SUBJECT_TRAILING_VERBS_ACCENTED].map(stripVietnameseDiacritics));

const EXPENSE_NOUN_BLOCKLIST_ACCENTED = new Set([
  'tiền',
  'quà',
  'đồ',
  'hàng',
  'xe',
  'nhà',
  'phòng',
  'điện',
  'nước',
  'mạng',
  'wifi',
  'cơm',
  'phở',
  'bún',
  'bánh',
  'trà',
  'cà',
  'phê',
  'cafe',
  'sữa',
  'rau',
  'thịt',
  'thuốc',
  'sách',
  'áo',
  'quần',
  'giày',
  'dép',
  'túi',
  'vé',
  'mèo',
  'pet',
  'bill',
  'phí',
  'cước',
  'thẻ',
  'sim',
  'xăng',
  'gas',
  'grab',
  'taxi',
  'shopee',
  'lazada',
  'tiki',
  'góp',
  'vay',
  'nợ',
  'mượn',
  'lãi',
  'lương',
  'thưởng',
  'chợ',
  'nhạc',
  'hẹn',
  'khoản',
  'suất',
]);

const EXPENSE_NOUN_BLOCKLIST_UNACCENTED = new Set([...EXPENSE_NOUN_BLOCKLIST_ACCENTED].map(stripVietnameseDiacritics));

const isExpenseVerb = (word: string, hasDiacritics: boolean): boolean =>
  hasDiacritics
    ? EXPENSE_VERBS_ACCENTED.has(word.toLowerCase())
    : EXPENSE_VERBS_UNACCENTED.has(stripVietnameseDiacritics(word));

const isExpenseNoun = (word: string, hasDiacritics: boolean): boolean =>
  hasDiacritics
    ? EXPENSE_NOUN_BLOCKLIST_ACCENTED.has(word.toLowerCase())
    : EXPENSE_NOUN_BLOCKLIST_UNACCENTED.has(stripVietnameseDiacritics(word));

const isSubjectTrailingVerb = (word: string, hasDiacritics: boolean): boolean =>
  hasDiacritics
    ? SUBJECT_TRAILING_VERBS_ACCENTED.has(word.toLowerCase())
    : SUBJECT_TRAILING_VERBS_UNACCENTED.has(stripVietnameseDiacritics(word));

const COLLECT_NON_PERSON_SUBJECTS = new Set([
  'khach',
  'khach hang',
  'cong ty',
  'cty',
  'shop',
  'quan',
  'nha hang',
  'ngan hang',
  'san',
  'shopee',
  'lazada',
  'tiki',
  'grab',
  'app',
]);

const PERSON_STOP_WORDS_ACCENTED = new Set([
  'để',
  'mua',
  'ăn',
  'uống',
  'đóng',
  'trả',
  'sửa',
  'đi',
  'đặt',
  'vì',
  'tiền',
  'nhắc',
  'hẹn',
  'hết',
  'tốn',
  'mất',
  'khoảng',
  'tầm',
  'nhé',
  'nha',
  'ạ',
  'nhỉ',
  'rồi',
  'xong',
  'lại',
  'hộ',
  'giúp',
  'với',
  'và',
  'cho',
  'của',
  'từ',
  'bên',
  'nhưng',
  'mà',
  'về',
  'ra',
  'vào',
  'lên',
  'xuống',
  'thêm',
  'nữa',
  'luôn',
  'ngay',
  'nhanh',
  'gấp',
  'chút',
  'ít',
  'nợ',
  'vay',
  'mượn',
  'đòi',
  'vừa',
  'mới',
  'đã',
  'đang',
  'còn',
  'khoản',
  'xăng',
  'cơm',
  'phở',
  'nhà',
  'phòng',
  'điện',
  'nước',
]);

const PERSON_STOP_WORDS_UNACCENTED = new Set([
  'de',
  'mua',
  'an',
  'uong',
  'dong',
  'tra',
  'sua',
  'di',
  'dat',
  'vi',
  'tien',
  'nhac',
  'hen',
  'het',
  'ton',
  'mat',
  'khoang',
  'tam',
  'nhe',
  'nha',
  'a',
  'nhi',
  'roi',
  'xong',
  'lai',
  'ho',
  'giup',
  'voi',
  'va',
  'cho',
  'cua',
  'ben',
  'nhung',
  'ma',
  've',
  'ra',
  'vao',
  'len',
  'xuong',
  'them',
  'nua',
  'luon',
  'ngay',
  'nhanh',
  'gap',
  'chut',
  'it',
  'no',
  'vay',
  'muon',
  'doi',
  'vua',
  'moi',
  'da',
  'dang',
  'con',
  'khoan',
  'xang',
  'com',
  'pho',
  'phong',
  'dien',
  'nuoc',
]);

const LEADING_PERSON_PREP_RE = /^(?:của|cua|cho|từ|tu|bên|ben|với|voi)\s+/i;

const extractPersonName = (raw: string | undefined, hasDiacritics: boolean): string | undefined => {
  if (!raw) {
    return undefined;
  }
  let text = raw.replace(EDGE_PUNCT_RE, '').replace(/\s+/g, ' ').trim();
  for (let pass = 0; pass < 2; pass++) {
    const next = text.replace(LEADING_PERSON_PREP_RE, '').trim();
    if (next === text) {
      break;
    }
    text = next;
  }
  if (!text) {
    return undefined;
  }

  const tokens = text.split(' ');
  const stopWords = hasDiacritics ? PERSON_STOP_WORDS_ACCENTED : PERSON_STOP_WORDS_UNACCENTED;
  const kept: string[] = [];
  const firstNorm = stripVietnameseDiacritics(String(tokens[0]));
  const maxWords = HONORIFIC_PREFIXES.has(firstNorm) ? 4 : 3;

  for (const [idx, rawTok] of tokens.entries()) {
    if (kept.length >= maxWords) {
      break;
    }
    const rawWord = rawTok.replace(EDGE_PUNCT_RE, '');
    if (!rawWord || /^\d+$/.test(rawWord)) {
      break;
    }
    const lowerWord = rawWord.toLowerCase();
    const normWord = stripVietnameseDiacritics(rawWord);

    // Keep "từ"/"tu" ONLY when it's a name following an honorific (e.g. "chú Tư" / "chu tu").
    if (!hasDiacritics && normWord === 'tu' && idx === 0) {
      break;
    }
    const isUnaccentedPersonAn =
      !hasDiacritics &&
      normWord === 'an' &&
      ((idx === 0 && (tokens.length === 1 || rawWord.charAt(0) === 'A')) ||
        (idx === 1 && HONORIFIC_PREFIXES.has(firstNorm)));
    if (!isUnaccentedPersonAn && stopWords.has(hasDiacritics ? lowerWord : normWord)) {
      break;
    }
    // Stop at self-pronoun when following another word ("Huy nợ mình"), except when following an honorific ("em Minh").
    if (idx > 0 && !HONORIFIC_PREFIXES.has(firstNorm) && isSelfPronoun(rawWord, hasDiacritics)) {
      break;
    }
    kept.push(rawWord);
  }

  if (kept.length === 0) {
    return undefined;
  }
  const candidate = formatDebtorName(kept.join(' '));
  const normCandidate = stripVietnameseDiacritics(candidate);
  const firstKept = String(kept[0]);
  if (!normCandidate || (kept.length === 1 && isSelfPronoun(firstKept, hasDiacritics))) {
    return undefined;
  }
  if (kept.length === 1 && isExpenseNoun(firstKept, hasDiacritics)) {
    return undefined;
  }
  return candidate;
};

const isValidThirdPartySubject = (rawSubject: string, hasDiacritics: boolean): string | undefined => {
  const cleaned = rawSubject.replace(EDGE_PUNCT_RE, '').replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return undefined;
  }
  const words = cleaned.split(' ');
  if (words.length > 4) {
    return undefined;
  }
  const norm = stripVietnameseDiacritics(cleaned);
  const firstWord = String(words[0]);
  if ((words.length === 1 && isSelfPronoun(firstWord, hasDiacritics)) || BARE_AMBIGUOUS_PRONOUNS.has(norm)) {
    return undefined;
  }
  // Allow common Vietnamese single-word name "An" before debt verbs when unaccented ("An vay 500k"; "an no" is guarded earlier).
  const isUnaccentedNameAn = !hasDiacritics && words.length === 1 && norm === 'an';
  if (!isUnaccentedNameAn && isExpenseVerb(firstWord, hasDiacritics)) {
    return undefined;
  }
  if (!isUnaccentedNameAn && words.some(w => isSubjectTrailingVerb(w, hasDiacritics))) {
    return undefined;
  }
  if (words.length === 1 && isExpenseNoun(firstWord, hasDiacritics)) {
    return undefined;
  }
  return extractPersonName(cleaned, hasDiacritics);
};

// ---------------------------------------------------------------------------
// Income keywords (accented & unaccented, tone-aware)
// ---------------------------------------------------------------------------
const INCOME_KEYWORDS_ACCENTED: readonly string[] = [
  'nhận lương',
  'lương',
  'thưởng tết',
  'thưởng',
  'thu nhập',
  'phụ cấp',
  'hoa hồng',
  'tiền công',
  'kiếm được',
  'làm thêm',
  'freelance',
  'chuyển khoản vào',
  'nhận chuyển khoản',
  'được chuyển',
  'nhận được',
  'nhận tiền',
  'khách trả',
  'khách chuyển',
  'khách thanh toán',
  'bán được',
  'bán đồ',
  'bán hàng',
  'thanh lý',
  'tiền lãi',
  'lãi suất',
  'lợi nhuận',
  'thu về',
  'tiền vào',
  'cổ tức',
  'hoàn tiền',
  'được hoàn',
  'cashback',
  'chiết khấu',
  'lì xì',
  'mừng tuổi',
  'tiền mừng',
  'được tặng',
  'được cho',
  'được biếu',
  'trợ cấp',
  'học bổng',
  'salary',
  'income',
  'bonus',
  'received',
  'sold',
  'refund',
  'dividend',
  'interest',
  'allowance',
];

const INCOME_KEYWORDS_UNACCENTED: readonly string[] = INCOME_KEYWORDS_ACCENTED.map(stripVietnameseDiacritics);

const matchesIncomeKeyword = (text: string, hasDiacritics: boolean): boolean => {
  const haystack = hasDiacritics ? text.toLowerCase() : stripVietnameseDiacritics(text);
  const norm = stripVietnameseDiacritics(text);

  // Guard obvious expense phrases containing income-like words ("mua hoa hồng", "mua đồ thanh lý", "trả lãi", "mừng cưới").
  if (
    /^(?:mua|di|tra|dong|cho|gui|tang|bieu)\s+/.test(norm) &&
    (hasPhrase(norm, 'hoa hong') ||
      hasPhrase(norm, 'thanh ly') ||
      hasPhrase(norm, 'lai suat') ||
      hasPhrase(norm, 'tien lai') ||
      hasPhrase(norm, 'mung cuoi') ||
      hasPhrase(norm, 'li xi') ||
      hasPhrase(norm, 'mung tuoi') ||
      hasPhrase(norm, 'dang co') ||
      hasPhrase(norm, 'hien co') ||
      hasPhrase(norm, 'so du'))
  ) {
    return false;
  }
  if (hasPhrase(norm, 'mung cuoi')) {
    return false;
  }
  if (hasPhrase(norm, 'li xi cho') || hasPhrase(norm, 'mung tuoi cho')) {
    return false;
  }

  const list = hasDiacritics ? INCOME_KEYWORDS_ACCENTED : INCOME_KEYWORDS_UNACCENTED;
  return list.some(kw => hasPhrase(haystack, kw));
};

// ---------------------------------------------------------------------------
// Wallet hint detection & cue stripping
// ---------------------------------------------------------------------------
const BANK_WALLET_CUES_ACCENTED: readonly string[] = [
  'tài khoản',
  'chuyển khoản',
  'ngân hàng',
  'quét qr',
  'quẹt thẻ',
  'zalopay',
  'momo',
  'bank',
  'ck',
  'qr',
];

const BANK_WALLET_CUES_UNACCENTED: readonly string[] = BANK_WALLET_CUES_ACCENTED.map(stripVietnameseDiacritics);

const CASH_WALLET_CUES_ACCENTED: readonly string[] = ['bằng tiền mặt', 'tiền mặt', 'trong ví'];
const CASH_WALLET_CUES_UNACCENTED: readonly string[] = CASH_WALLET_CUES_ACCENTED.map(stripVietnameseDiacritics);

const WALLET_STRIP_ACCENTED_RE = new RegExp(
  `(?:^|[\\s,;:])(?:(?:bằng|qua|từ|vào|ở)\\s+)?(?:${[...CASH_WALLET_CUES_ACCENTED, ...BANK_WALLET_CUES_ACCENTED]
    .map(escapeRegExp)
    .join('|')})(?=$|[\\s,;.!?])`,
  'gi',
);

const WALLET_STRIP_UNACCENTED_RE = new RegExp(
  `(?:^|[\\s,;:])(?:(?:bang|qua|tu|vao|o)\\s+)?(?:${[...CASH_WALLET_CUES_UNACCENTED, ...BANK_WALLET_CUES_UNACCENTED]
    .map(escapeRegExp)
    .join('|')})(?=$|[\\s,;.!?])`,
  'gi',
);

const LONE_VERB_KEEP_TITLE = new Set(['nhan', 'nhận', 'cho', 'tra', 'trả', 'thu', 'dong', 'đóng', 'gui', 'gửi']);

const detectWalletHint = (text: string, hasDiacritics: boolean): AccountType | undefined => {
  const haystack = hasDiacritics ? text.toLowerCase() : stripVietnameseDiacritics(text);
  const cashCues = hasDiacritics ? CASH_WALLET_CUES_ACCENTED : CASH_WALLET_CUES_UNACCENTED;
  const bankCues = hasDiacritics ? BANK_WALLET_CUES_ACCENTED : BANK_WALLET_CUES_UNACCENTED;
  if (cashCues.some(cue => hasPhrase(haystack, cue))) {
    return 'cash';
  }
  if (bankCues.some(cue => hasPhrase(haystack, cue))) {
    return 'bank';
  }
  return undefined;
};

const stripWalletCues = (text: string, hasDiacritics: boolean): string => {
  const re = hasDiacritics ? WALLET_STRIP_ACCENTED_RE : WALLET_STRIP_UNACCENTED_RE;
  return text.replace(re, ' ').replace(EDGE_PUNCT_RE, '').replace(/\s+/g, ' ').trim();
};

// ---------------------------------------------------------------------------
// Transfer intent detection (bank_to_cash & cash_to_bank)
// ---------------------------------------------------------------------------
const TRANSFER_BANK_TO_CASH_ACCENTED: readonly string[] = [
  'rút tiền mặt',
  'rút tiền atm',
  'rút atm',
  'rút từ tài khoản',
  'chuyển sang tiền mặt',
  'rút tiền ngân hàng',
];
const TRANSFER_BANK_TO_CASH_UNACCENTED: readonly string[] =
  TRANSFER_BANK_TO_CASH_ACCENTED.map(stripVietnameseDiacritics);

const TRANSFER_CASH_TO_BANK_ACCENTED: readonly string[] = [
  'nạp tiền mặt vào tài khoản',
  'nạp tiền vào ngân hàng',
  'nạp vào tài khoản',
  'nạp tài khoản',
  'gửi vào tài khoản',
  'gửi ngân hàng',
  'chuyển sang tài khoản',
];
const TRANSFER_CASH_TO_BANK_UNACCENTED: readonly string[] =
  TRANSFER_CASH_TO_BANK_ACCENTED.map(stripVietnameseDiacritics);

const TRANSFER_PURPOSE_EXPENSE_VERBS = new Set(['mua', 'an', 'uong', 'dong', 'tra', 'di', 'sua', 'thue', 'cho']);

const matchTransferDirection = (
  text: string,
  hasDiacritics: boolean,
  hasAmount: boolean,
): TransferDirection | undefined => {
  const haystack = hasDiacritics ? text.toLowerCase() : stripVietnameseDiacritics(text);
  const cashToBank = hasDiacritics ? TRANSFER_CASH_TO_BANK_ACCENTED : TRANSFER_CASH_TO_BANK_UNACCENTED;
  if (cashToBank.some(phrase => hasPhrase(haystack, phrase))) {
    return 'cash_to_bank';
  }
  const bankToCash = hasDiacritics ? TRANSFER_BANK_TO_CASH_ACCENTED : TRANSFER_BANK_TO_CASH_UNACCENTED;
  if (bankToCash.some(phrase => hasPhrase(haystack, phrase))) {
    return 'bank_to_cash';
  }
  const bareWithdraw = hasDiacritics ? 'rút tiền' : 'rut tien';
  if (hasAmount && hasPhrase(haystack, bareWithdraw)) {
    const normWords = stripVietnameseDiacritics(text).split(/\s+/).filter(Boolean);
    if (!normWords.some(w => TRANSFER_PURPOSE_EXPENSE_VERBS.has(w))) {
      return 'bank_to_cash';
    }
  }
  return undefined;
};

// ---------------------------------------------------------------------------
// Balance-set intent detection (reconciling Cash / Bank / Total balance)
// ---------------------------------------------------------------------------
const BALANCE_SET_KEYWORDS_ACCENTED: readonly string[] = [
  'tiền mặt đang có',
  'tiền mặt hiện có',
  'tiền mặt còn',
  'tài khoản đang có',
  'tài khoản hiện có',
  'tài khoản có',
  'tài khoản còn',
  'ngân hàng đang có',
  'ngân hàng có',
  'ngân hàng còn',
  'trong ví đang có',
  'trong ví còn',
  'trong ví có',
  'ví đang có',
  'ví còn',
  'số dư tài khoản',
  'số dư ngân hàng',
  'số dư tiền mặt',
  'số dư hiện có',
  'số dư',
  'tiền đang có',
  'đang có',
  'hiện có',
];
const BALANCE_SET_KEYWORDS_UNACCENTED: readonly string[] = BALANCE_SET_KEYWORDS_ACCENTED.map(stripVietnameseDiacritics);

const matchBalanceSet = (text: string, hasDiacritics: boolean): {matched: boolean; walletHint?: AccountType} => {
  const words = text.split(/\s+/).filter(Boolean);
  const firstWord = words[0];
  if (firstWord && isExpenseVerb(firstWord, hasDiacritics)) {
    return {matched: false};
  }

  const haystack = hasDiacritics ? text.toLowerCase() : stripVietnameseDiacritics(text);
  const list = hasDiacritics ? BALANCE_SET_KEYWORDS_ACCENTED : BALANCE_SET_KEYWORDS_UNACCENTED;
  if (!list.some(kw => hasPhrase(haystack, kw))) {
    return {matched: false};
  }

  const walletHint =
    detectWalletHint(text, hasDiacritics) ??
    (hasPhrase(stripVietnameseDiacritics(text), 'vi con') || hasPhrase(stripVietnameseDiacritics(text), 'vi dang co')
      ? 'cash'
      : undefined);

  return {matched: true, walletHint};
};

// ---------------------------------------------------------------------------
// Syntactic "<Giver> cho/tặng/biếu/chuyển/gửi/lì xì/mừng tuổi/thưởng" matcher
// ---------------------------------------------------------------------------
const GIVER_INCOME_ACCENTED_RE =
  /^(?:được\s+)?(.+?)\s+(?:(?:vừa|mới|đã)\s+)?(?:cho|tặng|biếu|chuyển|gửi|lì\s+xì|mừng\s+tuổi|thưởng)(?:\s+(.*))?$/i;

const GIVER_INCOME_UNACCENTED_RE =
  /^(?:duoc\s+)?(.+?)\s+(?:(?:vua|moi|da)\s+)?(?:cho|tang|bieu|chuyen|gui|li\s+xi|mung\s+tuoi|thuong)(?:\s+(.*))?$/i;

const SELF_RECIPIENT_TAIL_RE =
  /^(?:(?:tiền|tien|thêm|them|khoản|khoan|lại|lai)\s*)*(?:(?:cho\s+)?(?:mình|minh|tôi|toi|em|con|cháu|chau))?$/i;

const OTHER_RECIPIENT_TAIL_RE = /^(?:(?:tiền|tien|thêm|them|khoản|khoan)\s+)*(?:cho\s+|tới\s+|toi\s+)?([\p{L}]+)/iu;

const matchGiverIncome = (text: string, hasDiacritics: boolean): string | null => {
  const trimmed = text.replace(EDGE_PUNCT_RE, '').replace(/\s+/g, ' ').trim();
  const re = hasDiacritics ? GIVER_INCOME_ACCENTED_RE : GIVER_INCOME_UNACCENTED_RE;
  const m = re.exec(trimmed);
  if (!m) {
    return null;
  }

  const rawGiver = String(m[1]).trim();
  const rawTail = (m[2] ?? '').replace(EDGE_PUNCT_RE, '').trim();

  const rawWords = rawGiver.split(' ').filter(Boolean);
  const normGiver = stripVietnameseDiacritics(rawGiver);
  const words = normGiver.split(' ').filter(Boolean);
  if (words.length === 0 || words.length > 4) {
    return null;
  }

  const firstRawWord = String(rawWords[0]);
  const firstNormWord = String(words[0]);

  // Guard 2: reject self-pronouns as giver.
  if (words.length === 1 && isSelfPronoun(firstRawWord, hasDiacritics)) {
    return null;
  }

  // Guard 3: reject if giver starts with or contains any expense verb ("mua quà cho mẹ", "gửi tiền cho mẹ", "đi chợ").
  if (rawWords.some(w => isExpenseVerb(w, hasDiacritics))) {
    return null;
  }

  // Reject bare "anh/chi/em" when the tail names another recipient ("em cho bạn 100k", "anh chuyển cho Lan 500k").
  if (words.length === 1 && BARE_AMBIGUOUS_PRONOUNS.has(firstNormWord)) {
    if (rawTail && !SELF_RECIPIENT_TAIL_RE.test(rawTail)) {
      return null;
    }
  }

  // If the tail explicitly directs money to another recipient ("cho mẹ", "cho con" when giver is not a parent/relation), reject.
  if (rawTail && /^cho\s+/i.test(rawTail)) {
    const rec = OTHER_RECIPIENT_TAIL_RE.exec(rawTail);
    const recNorm = stripVietnameseDiacritics(rec?.[1] ?? '');
    if (recNorm && !SELF_PRONOUNS.has(recNorm) && recNorm !== 'em' && recNorm !== 'con' && recNorm !== 'chau') {
      return null;
    }
  }

  // Guard 4: validate giver shape (standalone relation, honorific + name, or 1–2 word proper name).
  const isRelation = STANDALONE_RELATIONS.has(normGiver);
  const isHonorificName =
    words.length >= 2 &&
    words.length <= 4 &&
    HONORIFIC_PREFIXES.has(firstNormWord) &&
    !rawWords.slice(1).some(w => isExpenseNoun(w, hasDiacritics));
  const isShortProperName =
    words.length >= 1 &&
    words.length <= 2 &&
    !rawWords.some(w => isExpenseNoun(w, hasDiacritics)) &&
    (!rawTail || SELF_RECIPIENT_TAIL_RE.test(rawTail));

  if (!isRelation && !isHonorificName && !isShortProperName) {
    return null;
  }

  return formatDebtorName(rawGiver);
};

// ---------------------------------------------------------------------------
// Trailing reminder sub-clause split
// ---------------------------------------------------------------------------
const TRAILING_REMINDER_ACCENTED_RE =
  /^(.*?)(?:,\s*|\s+)((?:nhắc(?:\s+(?:nhở|lại|lịch))?|hẹn|nhớ\s+(?:trả|đòi))\b.*)$/i;

const TRAILING_REMINDER_UNACCENTED_RE =
  /^(.*?)(?:,\s*|\s+)((?:nhac(?:\s+(?:nho|lai|lich|tra|doi|no))?|hen(?:\s+(?:tra|doi|lich))?|nho\s+(?:tra|doi))\b.*)$/i;

const splitMainAndReminderTail = (text: string, hasDiacritics: boolean): {mainText: string; reminderTail: string} => {
  const trimmed = text.replace(EDGE_PUNCT_RE, '').replace(/\s+/g, ' ').trim();
  const re = hasDiacritics ? TRAILING_REMINDER_ACCENTED_RE : TRAILING_REMINDER_UNACCENTED_RE;
  const m = re.exec(trimmed);
  if (m) {
    const before = String(m[1]).replace(EDGE_PUNCT_RE, '').trim();
    const tail = String(m[2]).replace(EDGE_PUNCT_RE, '').trim();
    return {mainText: before, reminderTail: tail};
  }
  return {mainText: trimmed, reminderTail: ''};
};

// ---------------------------------------------------------------------------
// Strict Priority-Ordered Intent Classification (Priorities 1–5)
// ---------------------------------------------------------------------------
interface ClassificationResult {
  kind: VoiceEntryKind;
  personName?: string;
  explicitDirection?: 'pay' | 'collect';
  transferDirection?: TransferDirection;
  walletHint?: AccountType;
}

const classifyIntent = (
  mainText: string,
  reminderTail: string,
  hasDiacritics: boolean,
  hasReminderCue: boolean,
  hasFutureReminder: boolean,
  hasAmount: boolean,
): ClassificationResult => {
  const text = mainText.replace(EDGE_PUNCT_RE, '').replace(/\s+/g, ' ').trim();
  const norm = stripVietnameseDiacritics(text);

  // Unaccented homograph guards: "di cho", "mua vay", "tra sua", "tra da", "an no" → immediate expense.
  if (
    !hasDiacritics &&
    (hasPhrase(norm, 'di cho') ||
      hasPhrase(norm, 'tien cho') ||
      hasPhrase(norm, 'mua vay') ||
      hasPhrase(norm, 'tra sua') ||
      hasPhrase(norm, 'tra da') ||
      hasPhrase(norm, 'tra chanh') ||
      hasPhrase(norm, 'tra dao') ||
      hasPhrase(norm, 'an no'))
  ) {
    return {kind: 'expense'};
  }

  // -------------------- Priority 1: debt_lend --------------------
  // 1a. "(cho|đưa) <person> (vay|mượn)"
  const lendGiveRe = hasDiacritics
    ? /^(?:(?:tôi|mình|tao|tui|em|anh|chị)\s+)?(?:(?:vừa|mới|đã)\s+)?(?:cho|đưa)\s+(.+?)\s+(?:vay|mượn)(?:\s|$)/i
    : /^(?:(?:toi|minh|tao|tui|em|anh|chi)\s+)?(?:(?:vua|moi|da)\s+)?(?:cho|dua)\s+(.+?)\s+(?:vay|muon)(?:\s|$)/i;
  const lendGiveMatch = lendGiveRe.exec(text);
  if (lendGiveMatch) {
    const personName =
      extractPersonName(lendGiveMatch[1], hasDiacritics) ?? extractPersonName(reminderTail, hasDiacritics);
    return {kind: 'debt_lend', personName};
  }

  // 1b. "(cho vay|cho mượn) [<person>]"
  const lendVerbRe = hasDiacritics
    ? /^(?:(?:tôi|mình|tao|tui|em|anh|chị)\s+)?(?:(?:vừa|mới|đã)\s+)?(?:cho\s+vay|cho\s+mượn)(?:\s+tiền)?(?:\s+(.*))?$/i
    : /^(?:(?:toi|minh|tao|tui|em|anh|chi)\s+)?(?:(?:vua|moi|da)\s+)?(?:cho\s+vay|cho\s+muon)(?:\s+tien)?(?:\s+(.*))?$/i;
  const lendVerbMatch = lendVerbRe.exec(text);
  if (lendVerbMatch) {
    const personName =
      extractPersonName(lendVerbMatch[1], hasDiacritics) ?? extractPersonName(reminderTail, hasDiacritics);
    return {kind: 'debt_lend', personName};
  }

  // 1c. "(ứng tiền|ứng trước|trả hộ|trả giúp) [cho] <person>"
  const advanceRe = hasDiacritics
    ? /^(?:(?:tôi|mình|tao|tui|em|anh|chị)\s+)?(?:(?:vừa|mới|đã)\s+)?(?:ứng\s+tiền|ứng\s+trước|trả\s+hộ|trả\s+giúp)\s+(?:cho\s+)?(.+)$/i
    : /^(?:(?:toi|minh|tao|tui|em|anh|chi)\s+)?(?:(?:vua|moi|da)\s+)?(?:ung\s+tien|ung\s+truoc|tra\s+ho|tra\s+giup)\s+(?:cho\s+)?(.+)$/i;
  const advanceMatch = advanceRe.exec(text);
  if (advanceMatch) {
    const personName = extractPersonName(advanceMatch[1], hasDiacritics);
    if (personName) {
      return {kind: 'debt_lend', personName};
    }
  }

  // 1d. "<person> [vừa|mới|đã] (vay|mượn|nợ) [mình|tôi|em]" (third-party subject only)
  const thirdPartyBorrowRe = hasDiacritics
    ? /^(.+?)\s+(?:(?:vừa|mới|đã|đang|còn)\s+)*(?:vay|mượn|nợ)(?:\s+(.*))?$/i
    : /^(.+?)\s+(?:(?:vua|moi|da|dang|con)\s+)*(?:vay|muon|no)(?:\s+(.*))?$/i;
  const thirdPartyBorrowMatch = thirdPartyBorrowRe.exec(text);
  if (thirdPartyBorrowMatch) {
    const personName = isValidThirdPartySubject(String(thirdPartyBorrowMatch[1]), hasDiacritics);
    if (personName) {
      return {kind: 'debt_lend', personName};
    }
  }

  // 1e. "[nhắc] đòi [tiền] nợ [của] <person>" or "nhắc đòi tiền <person>"
  const collectReminderRe = hasDiacritics
    ? /^(?:(?:nhắc(?:\s+(?:nhở|lại|lịch))?|hẹn|nhớ)\s+)?(?:đòi(?:\s+tiền)?\s+nợ|đòi\s+tiền)(?:\s+(?:của|từ))?(?:\s+(.*))?$/i
    : /^(?:(?:nhac(?:\s+(?:nho|lai|lich))?|hen|nho)\s+)?(?:doi(?:\s+tien)?\s+no|doi\s+tien)(?:\s+(?:cua|tu))?(?:\s+(.*))?$/i;
  const collectReminderMatch = collectReminderRe.exec(text);
  if (collectReminderMatch) {
    const personName = extractPersonName(collectReminderMatch[1], hasDiacritics);
    return {kind: 'debt_lend', personName, explicitDirection: 'collect'};
  }

  // -------------------- Priority 2: debt_borrow --------------------
  // 2a. "(nhắc|hẹn|nhớ) trả [tiền] nợ [cho] <person>"
  const payReminderRe = hasDiacritics
    ? /^(?:nhắc(?:\s+(?:nhở|lại|lịch))?|hẹn|nhớ)\s+trả(?:\s+lại)?(?:\s+tiền)?\s+nợ(?:\s+cho)?(?:\s+(.*))?$/i
    : /^(?:nhac(?:\s+(?:nho|lai|lich))?|hen|nho)\s+tra(?:\s+lai)?(?:\s+tien)?\s+no(?:\s+cho)?(?:\s+(.*))?$/i;
  const payReminderMatch = payReminderRe.exec(text);
  if (payReminderMatch) {
    const personName = extractPersonName(payReminderMatch[1], hasDiacritics);
    return {kind: 'debt_borrow', personName, explicitDirection: 'pay'};
  }

  // 2b. "trả [tiền] nợ [cho] <person>" WHEN a future reminder date or cue is present (future obligation).
  const repayPhraseRe = hasDiacritics
    ? /^(?:(?:tôi|mình|tao|tui|em|anh|chị)\s+)?(?:(?:vừa|mới|đã)\s+)?trả(?:\s+lại)?(?:\s+tiền)?\s+nợ(?:\s+cho)?(?:\s+(.*))?$/i
    : /^(?:(?:toi|minh|tao|tui|em|anh|chi)\s+)?(?:(?:vua|moi|da)\s+)?tra(?:\s+lai)?(?:\s+tien)?\s+no(?:\s+cho)?(?:\s+(.*))?$/i;
  const repayPhraseMatch = repayPhraseRe.exec(text);
  if (repayPhraseMatch && (hasFutureReminder || hasReminderCue)) {
    const personName = extractPersonName(repayPhraseMatch[1], hasDiacritics);
    return {kind: 'debt_borrow', personName, explicitDirection: 'pay'};
  }

  // 2c. "[self] [đi] (vay|mượn) [tiền|của|từ] <person>"
  const borrowRe = hasDiacritics
    ? /^(?:(?:tôi|mình|tao|tui|em|anh|chị)\s+)?(?:(?:vừa|mới|đã)\s+)?(?:đi\s+)?(?:vay|mượn)(?:\s+(?:tiền|thêm))?(?:\s+(?:của|từ|bên))?(?:\s+(.*))?$/i
    : /^(?:(?:toi|minh|tao|tui|em|anh|chi)\s+)?(?:(?:vua|moi|da)\s+)?(?:di\s+)?(?:vay|muon)(?:\s+(?:tien|them))?(?:\s+(?:cua|tu|ben))?(?:\s+(.*))?$/i;
  const borrowMatch = borrowRe.exec(text);
  if (borrowMatch) {
    const personName =
      extractPersonName(borrowMatch[1], hasDiacritics) ?? extractPersonName(reminderTail, hasDiacritics);
    return {kind: 'debt_borrow', personName};
  }

  // 2d. "[self] nợ [tiền] <person>"
  const oweRe = hasDiacritics
    ? /^(?:(?:tôi|mình|tao|tui|em|anh|chị)\s+)?(?:(?:vừa|mới|đã|đang|còn)\s+)?nợ(?:\s+tiền)?(?:\s+(.*))?$/i
    : /^(?:(?:toi|minh|tao|tui|em|anh|chi)\s+)?(?:(?:vua|moi|da|dang|con)\s+)?no(?:\s+tien)?(?:\s+(.*))?$/i;
  const oweMatch = oweRe.exec(text);
  if (oweMatch) {
    const personName = extractPersonName(oweMatch[1], hasDiacritics) ?? extractPersonName(reminderTail, hasDiacritics);
    return {kind: 'debt_borrow', personName};
  }

  // -------------------- Priority 3: debt_collect & debt_repay --------------------
  // Only when NO reminder cue and NO future reminder (completed settlement/repayment).
  if (!hasReminderCue && !hasFutureReminder) {
    // 3a-i. "<person> [vừa|mới|đã] trả [lại] [tiền] nợ"
    const personRepaidDebtRe = hasDiacritics
      ? /^(.+?)\s+(?:(?:vừa|mới|đã)\s+)?trả(?:\s+lại)?(?:\s+tiền)?\s+nợ(?:\s|$)/i
      : /^(.+?)\s+(?:(?:vua|moi|da)\s+)?tra(?:\s+lai)?(?:\s+tien)?\s+no(?:\s|$)/i;
    const personRepaidDebtMatch = personRepaidDebtRe.exec(text);
    if (personRepaidDebtMatch) {
      const personName = isValidThirdPartySubject(String(personRepaidDebtMatch[1]), hasDiacritics);
      if (personName) {
        return {kind: 'debt_collect', personName};
      }
    }

    // 3a-ii. "(thu|nhận|đòi được|hoàn) [tiền] nợ [của|từ] <person>"
    const collectVerbRe = hasDiacritics
      ? /^(?:(?:tôi|mình|tao|tui|em|anh|chị)\s+)?(?:(?:vừa|mới|đã)\s+)?(?:thu|nhận|đòi\s+được|hoàn)\s+(?:tiền\s+)?nợ(?:\s+(?:của|từ))?(?:\s+(.*))?$/i
      : /^(?:(?:toi|minh|tao|tui|em|anh|chi)\s+)?(?:(?:vua|moi|da)\s+)?(?:thu|nhan|doi\s+duoc|hoan)\s+(?:tien\s+)?no(?:\s+(?:cua|tu))?(?:\s+(.*))?$/i;
    const collectVerbMatch = collectVerbRe.exec(text);
    if (collectVerbMatch) {
      const personName = extractPersonName(collectVerbMatch[1], hasDiacritics);
      return {kind: 'debt_collect', personName};
    }

    // 3a-iii. "<person> [vừa|mới|đã] trả lại [tiền] [(cho) mình|tôi|em]" (excluding khách/công ty)
    const personReturnedRe = hasDiacritics
      ? /^(.+?)\s+(?:(?:vừa|mới|đã)\s+)?trả\s+lại(?:\s+tiền)?(?:\s+(?:cho\s+)?(?:mình|tôi|em))?(?:\s|$)/i
      : /^(.+?)\s+(?:(?:vua|moi|da)\s+)?tra\s+lai(?:\s+tien)?(?:\s+(?:cho\s+)?(?:minh|toi|em))?(?:\s|$)/i;
    const personReturnedMatch = personReturnedRe.exec(text);
    if (personReturnedMatch) {
      const rawSubj = String(personReturnedMatch[1]).trim();
      if (!COLLECT_NON_PERSON_SUBJECTS.has(stripVietnameseDiacritics(rawSubj))) {
        const personName = isValidThirdPartySubject(rawSubj, hasDiacritics);
        if (personName) {
          return {kind: 'debt_collect', personName};
        }
      }
    }

    // 3b-i. "[self] trả [lại] [tiền] nợ [cho] <person>"
    if (repayPhraseMatch) {
      const personName = extractPersonName(repayPhraseMatch[1], hasDiacritics);
      return {kind: 'debt_repay', personName};
    }

    // 3b-ii. "[self] trả lại [tiền] [cho] <person>" (excluding bill nouns)
    const repayBackRe = hasDiacritics
      ? /^(?:(?:tôi|mình|tao|tui|em|anh|chị)\s+)?(?:(?:vừa|mới|đã)\s+)?trả\s+lại(?:\s+tiền)?(?:\s+cho)?\s+(.+)$/i
      : /^(?:(?:toi|minh|tao|tui|em|anh|chi)\s+)?(?:(?:vua|moi|da)\s+)?tra\s+lai(?:\s+tien)?(?:\s+cho)?\s+(.+)$/i;
    const repayBackMatch = repayBackRe.exec(text);
    if (repayBackMatch) {
      const personName = extractPersonName(repayBackMatch[1], hasDiacritics);
      if (personName) {
        return {kind: 'debt_repay', personName};
      }
    }
  }

  // -------------------- Priority 4: transfer --------------------
  const transferDirection = matchTransferDirection(text, hasDiacritics, hasAmount);
  if (transferDirection) {
    return {kind: 'transfer', transferDirection};
  }

  // -------------------- Priority 5: balance_set --------------------
  const balanceSet = matchBalanceSet(text, hasDiacritics);
  if (balanceSet.matched) {
    return {kind: 'balance_set', walletHint: balanceSet.walletHint};
  }

  // -------------------- Priority 6: income --------------------
  // 6a. "<Giver> cho|tặng|biếu|chuyển|gửi|lì xì|mừng tuổi|thưởng" (checked before keywords so personName is extracted).
  const giverName = matchGiverIncome(text, hasDiacritics);
  if (giverName) {
    return {kind: 'income', personName: giverName};
  }

  // 6b. Explicit income keywords.
  if (matchesIncomeKeyword(text, hasDiacritics)) {
    return {kind: 'income'};
  }

  // -------------------- Priority 7: expense --------------------
  return {kind: 'expense'};
};

// ---------------------------------------------------------------------------
// Title / Description formatting for non-expense kinds (preserving honorifics & verbs)
// ---------------------------------------------------------------------------
const LEADING_DEBT_FILLER_RE =
  /^(?:(?:nhắc(?:\s+(?:nhở|lại|lịch))?|nhac(?:\s+(?:nho|lai|lich))?|hẹn|hen|nhớ|nho)\s+|(?:tôi|toi|mình|minh|tao|tui)\s+(?:(?:vừa|vua|mới|moi|đã|da)\s+)?)/i;

const TRAILING_DEBT_FILLER_RE = /\s+(?:hết|het|tốn|ton|mất|mat|khoảng|khoang|tầm|tam|nhé|nhe|nha|ạ|nhỉ|nhi|đi|di)$/i;

const capLength = (text: string, maxLength: number): string => {
  const trimmed = text.replace(EDGE_PUNCT_RE, '').replace(/\s+/g, ' ').trim();
  const capitalized = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  return capitalized.length > maxLength ? capitalized.slice(0, maxLength).trim() : capitalized;
};

const cleanNonExpenseTitle = (mainText: string, kind: Exclude<VoiceEntryKind, 'expense'>): string => {
  let text = mainText.replace(EDGE_PUNCT_RE, '').replace(/\s+/g, ' ').trim();

  if (kind !== 'income' && kind !== 'balance_set' && kind !== 'transfer') {
    for (let pass = 0; pass < 2; pass++) {
      const next = text.replace(LEADING_DEBT_FILLER_RE, '').trim();
      if (next === text || next === '') {
        break;
      }
      text = next;
    }
  }
  for (let pass = 0; pass < 2; pass++) {
    const next = text.replace(TRAILING_DEBT_FILLER_RE, '').trim();
    if (next === text) {
      break;
    }
    text = next;
  }

  const maxLength =
    kind === 'income' || kind === 'balance_set' || kind === 'transfer'
      ? MAX_INCOME_TITLE_LENGTH
      : MAX_DEBT_TITLE_LENGTH;
  return capLength(text, maxLength);
};

const resolveReminderDirection = (
  kind: 'debt_lend' | 'debt_borrow',
  reminderTail: string,
  explicitDirection?: 'pay' | 'collect',
): 'pay' | 'collect' => {
  if (explicitDirection) {
    return explicitDirection;
  }
  if (reminderTail) {
    const normTail = stripVietnameseDiacritics(reminderTail);
    if (hasPhrase(normTail, 'doi no') || hasPhrase(normTail, 'doi tien')) {
      return 'collect';
    }
    if (hasPhrase(normTail, 'tra no') || hasPhrase(normTail, 'tra tien')) {
      return 'pay';
    }
  }
  return kind === 'debt_lend' ? 'collect' : 'pay';
};

/**
 * Parses 1 or more Vietnamese spoken entries (expenses, incomes, lending,
 * borrowing, collections, repayments, plus optional future debt reminders)
 * completely offline. A leading transaction date propagates to following
 * clauses that omit a date.
 */
export const parseVoiceEntries = (transcript: string, options: ParseVoiceEntriesOptions): ParsedVoiceEntry[] => {
  const raw = transcript.normalize('NFC').trim();
  if (!raw) {
    return [];
  }

  const clauses = splitClauses(raw, options.maxDecimals, options.now);

  // Propagate a shared transaction date from the first clause (after stripping any future reminder date).
  let sharedDate: string | undefined;
  if (clauses[0]) {
    const firstHasCue = detectReminderCue(clauses[0]);
    const firstRem = extractVoiceReminderDate(clauses[0], {now: options.now, hasReminderCue: firstHasCue});
    const firstAfterRem = firstRem ? firstRem.cleanedText : clauses[0];
    sharedDate = extractVoiceDate(firstAfterRem, options.now)?.date;
  }

  return clauses
    .map((segment): ParsedVoiceEntry => {
      const hasDiacritics = hasVietnameseDiacritics(segment);
      const hasReminderCue = detectReminderCue(segment);

      // (0) Extract future reminder date/time FIRST so stage-3 numbers never collide with days/hours.
      const reminderMatch = extractVoiceReminderDate(segment, {now: options.now, hasReminderCue});
      const afterReminder = reminderMatch ? reminderMatch.cleanedText : segment;

      // (1) Extract past/today transaction date.
      const dateMatch = extractVoiceDate(afterReminder, options.now);
      const afterDate = dateMatch ? dateMatch.cleanedText : afterReminder;

      // (2) Extract monetary amount (with left-shrink fix for person names overlapping number words).
      const amountMatch = extractVoiceAmount(afterDate, options.maxDecimals);
      const afterAmount = amountMatch ? amountMatch.cleanedText : afterDate;

      // (3) Separate optional trailing reminder clause ("Cho Nam vay, nhắc đòi nợ") and classify.
      const {mainText, reminderTail} = splitMainAndReminderTail(afterAmount, hasDiacritics);
      const classification = classifyIntent(
        mainText,
        reminderTail,
        hasDiacritics,
        hasReminderCue,
        reminderMatch !== null,
        amountMatch !== null,
      );

      const detectedWalletHint =
        classification.kind === 'transfer'
          ? undefined
          : (classification.walletHint ?? detectWalletHint(mainText, hasDiacritics));

      if (classification.kind === 'expense') {
        let parsed = parseVoiceExpense(segment, options);
        if (detectedWalletHint) {
          const strippedSegment = stripWalletCues(segment, hasDiacritics);
          if (strippedSegment) {
            const strippedParsed = parseVoiceExpense(strippedSegment, options);
            if (strippedParsed.title !== '' && strippedParsed.amount === parsed.amount) {
              parsed = strippedParsed;
            }
          }
        }
        return {
          kind: 'expense',
          title: parsed.title,
          amountText: parsed.amountText,
          amount: parsed.amount,
          date: parsed.date ?? sharedDate,
          categoryId: parsed.categoryId,
          rawSegment: segment,
          ...(detectedWalletHint ? {walletHint: detectedWalletHint} : {}),
        };
      }

      let titleSource = mainText;
      if (detectedWalletHint && classification.kind !== 'balance_set') {
        const strippedMain = stripWalletCues(mainText, hasDiacritics);
        const strippedWords = strippedMain.split(/\s+/).filter(Boolean);
        if (
          strippedWords.length >= 2 ||
          (strippedWords.length === 1 && !LONE_VERB_KEEP_TITLE.has(String(strippedWords[0]).toLowerCase()))
        ) {
          titleSource = strippedMain;
        }
      }

      const title =
        classification.kind === 'transfer'
          ? classification.transferDirection === 'bank_to_cash'
            ? 'Rút tiền mặt'
            : 'Nạp vào tài khoản'
          : cleanNonExpenseTitle(titleSource, classification.kind);
      const amount = amountMatch ? amountMatch.amount : null;
      const amountText = amountMatch ? amountToFieldText(amountMatch.amount, options.maxDecimals) : '';
      const isDebtWithReminder =
        (classification.kind === 'debt_lend' || classification.kind === 'debt_borrow') &&
        (reminderMatch !== null || hasReminderCue);
      const reminderDirection =
        (classification.kind === 'debt_lend' || classification.kind === 'debt_borrow') &&
        (reminderMatch !== null || hasReminderCue)
          ? resolveReminderDirection(classification.kind, reminderTail, classification.explicitDirection)
          : undefined;

      return {
        kind: classification.kind,
        title,
        amountText,
        amount,
        date: dateMatch?.date ?? sharedDate,
        categoryId: undefined,
        rawSegment: segment,
        ...(classification.personName ? {personName: classification.personName} : {}),
        ...(reminderMatch && isDebtWithReminder
          ? {reminderDate: reminderMatch.reminderDate, reminderAtMillis: reminderMatch.reminderAtMillis}
          : {}),
        ...(reminderDirection ? {reminderDirection} : {}),
        ...(hasReminderCue ? {hasReminderCue: true} : {}),
        ...(detectedWalletHint ? {walletHint: detectedWalletHint} : {}),
        ...(classification.transferDirection ? {transferDirection: classification.transferDirection} : {}),
      };
    })
    .filter(entry => entry.title !== '' || entry.amount !== null);
};
