import {stripVietnameseDiacritics} from './normalizeText';

interface VoiceAmountMatch {
  amount: number;
  /** Input text with the matched amount (and adjacent currency word) removed. */
  cleanedText: string;
}

const MAX_AMOUNT = 1e11;
const DIACRITIC_RE = /[\u00C0-\u024F\u1E00-\u1EFF]/;

const roundAmount = (value: number, maxDecimals: number): number => {
  const factor = 10 ** Math.max(maxDecimals, 0);
  return Math.round(value * factor) / factor;
};

const isValidAmount = (value: number): boolean => Number.isFinite(value) && value > 0 && value < MAX_AMOUNT;

const stripSpan = (text: string, start: number, end: number): string =>
  `${text.slice(0, start)} ${text.slice(end)}`.replace(/\s+/g, ' ').trim();

interface WordToken {
  rawLower: string;
  norm: string;
  /** Canonical spoken-number token when valid, or null if not a number word in this diacritic mode. */
  numToken: string | null;
  start: number;
  end: number;
}

/** Leading digits allowed to start a number or precede hundreds/scales (`lăm`/`nhăm`/`tư`/`mốt` excluded). */
const LEADING_DIGIT_ENTRIES: ReadonlyArray<readonly [string, number]> = [
  ['khong', 0],
  ['mot', 1],
  ['hai', 2],
  ['ba', 3],
  ['bon', 4],
  ['nam', 5],
  ['sau', 6],
  ['bay', 7],
  ['tam', 8],
  ['chin', 9],
];

const LEADING_DIGITS: ReadonlyMap<string | undefined, number> = new Map(LEADING_DIGIT_ENTRIES);

/** All digit words, including unit-only forms (`lăm`, `nhăm`, `tư`, `mốt`) allowed after `mười`/`mươi`/`trăm`/`triệu`. */
const UNIT_DIGIT_ENTRIES: ReadonlyArray<readonly [string, number]> = [
  ['mot_unit', 1],
  ['tu', 4],
  ['lam', 5],
  ['nham', 5],
];

const DIGITS: ReadonlyMap<string | undefined, number> = new Map([...LEADING_DIGIT_ENTRIES, ...UNIT_DIGIT_ENTRIES]);

/** Exact lowercase Vietnamese number words when input text carries diacritics (blocks `Nam`, `Lâm`, `Nhâm`, `Tâm`, `Tú`, `Bà`, `canh`, `sau`...). */
const ACCENTED_NUMBER_MAP: Readonly<Record<string, string>> = {
  không: 'khong',
  một: 'mot',
  mốt: 'mot_unit',
  hai: 'hai',
  ba: 'ba',
  bốn: 'bon',
  tư: 'tu',
  năm: 'nam',
  lăm: 'lam',
  nhăm: 'nham',
  sáu: 'sau',
  bảy: 'bay',
  bẩy: 'bay',
  tám: 'tam',
  chín: 'chin',
  mười: 'muoi10',
  mươi: 'muoi_tens',
  linh: 'linh',
  lẻ: 'le',
  chục: 'chuc',
  trăm: 'tram',
  rưỡi: 'ruoi',
  nghìn: 'nghin',
  ngàn: 'ngan',
  triệu: 'trieu',
  tr: 'tr',
  củ: 'cu',
  lít: 'lit',
  xị: 'xi',
  cành: 'canh',
  k: 'k',
};

const NUMBER_WORDS = new Set([
  ...LEADING_DIGIT_ENTRIES.map(([k]) => k),
  ...UNIT_DIGIT_ENTRIES.map(([k]) => k),
  'muoi',
  'muoi10',
  'muoi_tens',
  'linh',
  'le',
  'chuc',
  'tram',
  'ruoi',
  'nghin',
  'ngan',
  'trieu',
  'tr',
  'cu',
  'lit',
  'xi',
  'canh',
  'k',
]);

const SCALE_WORDS = new Set(['chuc', 'tram', 'ruoi', 'nghin', 'ngan', 'trieu', 'tr', 'cu', 'lit', 'xi', 'canh', 'k']);
const CURRENCY_TAILS_UNACCENTED = new Set(['dong', 'vnd', 'd', 'usd', 'dollar', 'dollars']);
const CURRENCY_TAILS_ACCENTED = new Set(['đồng', 'vnd', 'đ', 'usd', 'dollar', 'dollars']);

const tokenizeWithSpans = (text: string, hasDiacritics: boolean): WordToken[] => {
  const tokens: WordToken[] = [];
  const wordRe = /[\p{L}\p{N}]+(?:[.,][\p{N}]+)?/gu;
  let m: RegExpExecArray | null;
  while ((m = wordRe.exec(text)) !== null) {
    const raw = m[0];
    const start = m.index;
    const rawLower = raw.toLowerCase();
    const norm = stripVietnameseDiacritics(raw);
    const numToken = hasDiacritics ? (ACCENTED_NUMBER_MAP[rawLower] ?? null) : NUMBER_WORDS.has(norm) ? norm : null;
    tokens.push({
      rawLower,
      norm,
      numToken,
      start,
      end: start + raw.length,
    });
  }
  return tokens;
};

const isCurrencyTail = (token: WordToken, hasDiacritics: boolean): boolean =>
  hasDiacritics ? CURRENCY_TAILS_ACCENTED.has(token.rawLower) : CURRENCY_TAILS_UNACCENTED.has(token.norm);

const isTenHead = (w: string | undefined): boolean => w === 'muoi' || w === 'muoi10';
const isTensWord = (w: string | undefined): boolean => w === 'muoi' || w === 'muoi_tens';

/**
 * Parses a Vietnamese spoken number chunk (< 1000), e.g.:
 * "ba muoi lam" → 35, "hai tram nam muoi" → 250, "muoi lam" → 15, "nam" → 5.
 */
const parseUnderThousand = (words: string[]): number | null => {
  let total = 0;
  let i = 0;

  // Hundreds: "<digit> tram ..." or bare "tram ..."
  const tramIdx = words.indexOf('tram');
  if (tramIdx !== -1) {
    if (tramIdx === 0) {
      total += 100;
    } else {
      const hundredDigit = LEADING_DIGITS.get(words[0]);
      if (tramIdx === 1 && hundredDigit !== undefined) {
        total += hundredDigit * 100;
      } else {
        return null;
      }
    }
    i = tramIdx + 1;
    if (i < words.length && words[i] === 'ruoi') {
      return i === words.length - 1 ? total + 50 : null;
    }
  }

  const rest = words.slice(i);
  if (rest.length === 0) {
    return total > 0 ? total : null;
  }

  // "linh/le <digit>"
  if (rest[0] === 'linh' || rest[0] === 'le') {
    const unit = DIGITS.get(rest[1]);
    if (rest.length === 2 && unit !== undefined) {
      return total + unit;
    }
  }

  // "<digit> chuc [ruoi]"
  const firstLead = LEADING_DIGITS.get(rest[0]);
  if (rest.length >= 2 && rest[1] === 'chuc' && firstLead !== undefined) {
    const tens = firstLead * 10;
    if (rest.length === 2) {
      return total + tens;
    }
    if (rest.length === 3 && rest[2] === 'ruoi') {
      return total + tens + 5;
    }
    return null;
  }

  // "mười" (10) or "mười <digit>" (11..19)
  if (isTenHead(rest[0])) {
    if (rest.length === 1) {
      return total + 10;
    }
    const unit = DIGITS.get(rest[1]);
    if (rest.length === 2 && unit !== undefined) {
      return total + 10 + unit;
    }
    return null;
  }

  // "<digit> mươi [<digit>]" (20..99)
  if (rest.length >= 2 && isTensWord(rest[1]) && firstLead !== undefined) {
    const tens = firstLead * 10;
    if (rest.length === 2) {
      return total + tens;
    }
    const unit = DIGITS.get(rest[2]);
    if (rest.length === 3 && unit !== undefined) {
      return total + tens + unit;
    }
    return null;
  }

  // Single digit after "tram": "mot tram hai" → 120; standalone leading digit: "nam" → 5.
  if (rest.length === 1) {
    if (tramIdx !== -1) {
      const unit = DIGITS.get(rest[0]);
      if (unit !== undefined) {
        return total + unit * 10;
      }
    } else if (firstLead !== undefined) {
      return total + firstLead;
    }
  }

  return null;
};

/** Parses a spoken Vietnamese money phrase into a numeric amount, or null if not a valid amount. */
const parseSpokenVietnameseAmount = (words: string[], maxDecimals: number): number | null => {
  if (words.length === 0 || !words.some(w => SCALE_WORDS.has(w))) {
    return null;
  }

  // Slang: "<num> lit [ruoi]" or "<num> xi [ruoi]" → × 100,000 VND.
  const slangIdx = words.findIndex(w => w === 'lit' || w === 'xi');
  if (slangIdx !== -1) {
    const head = slangIdx === 0 ? 1 : parseUnderThousand(words.slice(0, slangIdx));
    if (head === null || head <= 0) {
      return null;
    }
    const tail = words.slice(slangIdx + 1);
    if (tail.length === 0) {
      return head * 100_000;
    }
    if (tail.length === 1 && tail[0] === 'ruoi') {
      return (head + 0.5) * 100_000;
    }
    return null;
  }

  // Millions: "<head> trieu|tr|cu [<tail>]"
  const milIdx = words.findIndex(w => w === 'trieu' || w === 'tr' || w === 'cu');
  if (milIdx !== -1) {
    const head = milIdx === 0 ? 1 : parseUnderThousand(words.slice(0, milIdx));
    if (head === null || head <= 0) {
      return null;
    }
    const tail = words.slice(milIdx + 1);
    if (tail.length === 0) {
      return head * 1_000_000;
    }
    if (tail.length === 1 && tail[0] === 'ruoi') {
      return (head + 0.5) * 1_000_000;
    }
    // e.g. "mot trieu hai" → 1,200,000; "mot trieu tu" → 1,400,000
    const tailDigit = DIGITS.get(tail[0]);
    if (tail.length === 1 && tailDigit !== undefined) {
      return head * 1_000_000 + tailDigit * 100_000;
    }
    // e.g. "mot trieu hai tram nghin" or "mot trieu hai tram"
    const subThousand = parseSpokenVietnameseAmount(tail, maxDecimals);
    if (subThousand !== null && subThousand < 1_000_000) {
      return head * 1_000_000 + subThousand;
    }
    const subPlain = parseUnderThousand(tail);
    if (subPlain !== null) {
      return head * 1_000_000 + subPlain * 1000;
    }
    return null;
  }

  // Thousands: "<head> nghin|ngan|canh|k"
  const thouIdx = words.findIndex(w => w === 'nghin' || w === 'ngan' || w === 'canh' || w === 'k');
  if (thouIdx !== -1) {
    const head = thouIdx === 0 ? 1 : parseUnderThousand(words.slice(0, thouIdx));
    if (head === null || head <= 0) {
      return null;
    }
    const tail = words.slice(thouIdx + 1);
    if (tail.length === 0) {
      return head * 1000;
    }
    if (tail.length === 1 && tail[0] === 'ruoi') {
      return (head + 0.5) * 1000;
    }
    const sub = parseUnderThousand(tail);
    if (sub !== null && sub < 1000) {
      return head * 1000 + sub;
    }
    return null;
  }

  // Colloquial VND without explicit "nghin": "tram ruoi" (150k), "hai tram ruoi" (250k), "nam chuc" (50k), "hai tram" (200k)
  const plain = parseUnderThousand(words);
  if (plain === null || plain <= 0) {
    return null;
  }
  return maxDecimals === 0 ? plain * 1000 : plain;
};

/**
 * Extracts a single monetary amount from a spoken Vietnamese or English
 * utterance and returns the amount plus the remaining text.
 */
export const extractVoiceAmount = (text: string, maxDecimals: number): VoiceAmountMatch | null => {
  const nfcText = text.normalize('NFC');

  // 1. Digits + Vietnamese/English shorthand or colloquial units.
  const digitUnitRules: Array<{
    re: RegExp;
    compute: (m: RegExpExecArray) => number;
  }> = [
    // "2 triệu rưỡi", "1 củ rưỡi", "2tr rưỡi"
    {
      re: /(?:^|[\s,;:])(\d+)\s*(?:tr|triệu|trieu|củ|cu)\s*(?:rưỡi|ruoi)(?:\s*(?:đồng|dong|vnd|₫|đ))?(?=$|[\s,;.!?])/i,
      compute: m => (Number(m[1]) + 0.5) * 1_000_000,
    },
    // "2tr5" → 2,500,000, "1tr25" → 1,250,000, "2 triệu 5" → 2,500,000
    {
      re: /(?:^|[\s,;:])(\d+)\s*(?:tr|triệu|trieu)\s*(\d{1,3})(?:\s*(?:nghìn|nghin|ngàn|ngan|k|đồng|dong|vnd|₫|đ))?(?=$|[\s,;.!?])/i,
      compute: m => {
        const major = Number(m[1]) * 1_000_000;
        const fracStr = String(m[2]);
        const frac = Number(fracStr) * 10 ** (6 - fracStr.length);
        return major + frac;
      },
    },
    // "1.5tr", "1,5 triệu", "2 củ"
    {
      re: /(?:^|[\s,;:])(\d+(?:[.,]\d+)?)\s*(?:tr|triệu|trieu|củ|cu)(?:\s*(?:đồng|dong|vnd|₫|đ))?(?=$|[\s,;.!?])/i,
      compute: m => Number(String(m[1]).replace(',', '.')) * 1_000_000,
    },
    // "2 lít rưỡi", "2 xị rưỡi"
    {
      re: /(?:^|[\s,;:])(\d+)\s*(?:lít|lit|xị|xi)\s*(?:rưỡi|ruoi)(?=$|[\s,;.!?])/i,
      compute: m => (Number(m[1]) + 0.5) * 100_000,
    },
    // "2 lít", "5 xị"
    {
      re: /(?:^|[\s,;:])(\d+(?:[.,]\d+)?)\s*(?:lít|lit|xị|xi)(?=$|[\s,;.!?])/i,
      compute: m => Number(String(m[1]).replace(',', '.')) * 100_000,
    },
    // "1 trăm rưỡi", "2 trăm rưỡi"
    {
      re: /(?:^|[\s,;:])(\d+)\s*(?:trăm|tram)\s*(?:rưỡi|ruoi)(\s*(?:k|nghìn|nghin|ngàn|ngan))?(?:\s*(?:đồng|dong|vnd|₫|đ))?(?=$|[\s,;.!?])/i,
      compute: m => (Number(m[1]) * 100 + 50) * (m[2] || maxDecimals === 0 ? 1000 : 1),
    },
    // "5 chục", "5 chục nghìn"
    {
      re: /(?:^|[\s,;:])(\d+(?:[.,]\d+)?)\s*(?:chục|chuc)(\s*(?:k|nghìn|nghin|ngàn|ngan))?(?:\s*(?:đồng|dong|vnd|₫|đ))?(?=$|[\s,;.!?])/i,
      compute: m => Number(String(m[1]).replace(',', '.')) * 10 * (m[2] || maxDecimals === 0 ? 1000 : 1),
    },
    // "45k", "45 nghìn", "45 ngàn", "100 cành"
    {
      re: /(?:^|[\s,;:])(\d+(?:[.,]\d+)?)\s*(?:k|nghìn|nghin|ngàn|ngan|cành|canh)(?:\s*(?:đồng|dong|vnd|₫|đ))?(?=$|[\s,;.!?])/i,
      compute: m => Number(String(m[1]).replace(',', '.')) * 1000,
    },
  ];

  for (const rule of digitUnitRules) {
    const m = rule.re.exec(nfcText);
    if (m) {
      const value = roundAmount(rule.compute(m), maxDecimals);
      if (isValidAmount(value)) {
        const start = m.index + (/^[\s,;:]/.test(m[0]) ? 1 : 0);
        return {amount: value, cleanedText: stripSpan(nfcText, start, m.index + m[0].length)};
      }
    }
  }

  // 2. Spoken Vietnamese number words ("ba mươi lăm nghìn", "hai triệu rưỡi", "trăm rưỡi", "năm chục").
  // Shrink from the left when a leading name token overlaps a number word (e.g. "cho Nam một triệu", "cho Ba hai triệu").
  const hasDiacritics = DIACRITIC_RE.test(nfcText);
  const tokens = tokenizeWithSpans(nfcText, hasDiacritics);
  let bestSpoken: {amount: number; start: number; end: number} | null = null;
  let run: Array<{numToken: string; start: number}> = [];
  let runEnd = 0;
  const resolveRun = (trailingTok?: WordToken): {amount: number; start: number; end: number} | null => {
    let found: {amount: number; start: number; end: number} | null = null;
    for (const [offset, headTok] of run.entries()) {
      const parsed = parseSpokenVietnameseAmount(
        run.slice(offset).map(t => t.numToken),
        maxDecimals,
      );
      if (parsed !== null) {
        const rounded = roundAmount(parsed, maxDecimals);
        const endIdx = trailingTok && isCurrencyTail(trailingTok, hasDiacritics) ? trailingTok.end : runEnd;
        found = {amount: rounded, start: headTok.start, end: endIdx};
        break;
      }
    }
    run = [];
    return found;
  };
  for (const tok of tokens) {
    if (tok.numToken !== null) {
      run.push({numToken: tok.numToken, start: tok.start});
      runEnd = tok.end;
    } else {
      bestSpoken = resolveRun(tok) ?? bestSpoken;
    }
  }
  bestSpoken = resolveRun() ?? bestSpoken;
  if (bestSpoken) {
    return {
      amount: bestSpoken.amount,
      cleanedText: stripSpan(nfcText, bestSpoken.start, bestSpoken.end),
    };
  }

  // 3. Currency-prefixed or grouped / plain numbers (prefer the last match so "2 ly cà phê 60000" picks 60000).
  const numericRe =
    /(?:^|[\s,;:])([$€£₹₫])?\s*(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,4})?)\s*(đồng|dong|vnd|₫|đ|usd|dollars?|bucks?)?(?=$|[\s,;.!?])/gi;
  let lastNumeric: {amount: number; start: number; end: number} | null = null;
  let numMatch: RegExpExecArray | null;
  while ((numMatch = numericRe.exec(nfcText)) !== null) {
    const rawNum = String(numMatch[2]);
    let parsed: number;
    if (/^\d{1,3}(?:\.\d{3})+$/.test(rawNum)) {
      parsed = Number(rawNum.replace(/\./g, ''));
    } else if (/^\d{1,3}(?:,\d{3})+$/.test(rawNum)) {
      parsed = Number(rawNum.replace(/,/g, ''));
    } else {
      parsed = Number(rawNum.replace(',', '.'));
    }
    const value = roundAmount(parsed, maxDecimals);
    if (isValidAmount(value)) {
      const full = numMatch[0];
      const idx = numMatch.index;
      const start = idx + (/^[\s,;:]/.test(full) ? 1 : 0);
      lastNumeric = {amount: value, start, end: idx + full.length};
    }
  }
  if (lastNumeric) {
    return {
      amount: lastNumeric.amount,
      cleanedText: stripSpan(nfcText, lastNumeric.start, lastNumeric.end),
    };
  }

  return null;
};
