import {amountToFieldText} from '../amountExpression';
import {extractVoiceDate} from './parseVoiceDate';
import {extractVoiceAmount} from './parseVoiceAmount';
import {matchVoiceCategory} from './matchVoiceCategory';

interface ParsedVoiceExpense {
  title: string;
  /** Formatted for `AmountInput` (e.g. "45000" or "12.5"), or "" when no amount was found. */
  amountText: string;
  amount: number | null;
  /** Local ISO timestamp when a date phrase was spoken; undefined to keep current form date. */
  date?: string;
  /** Best matching active category id from offline rules, if any. */
  categoryId?: string;
  rawTranscript: string;
}

interface ParseVoiceExpenseOptions {
  categories: readonly {id: string; name: string}[];
  maxDecimals: number;
  now?: Date;
}

const MAX_TITLE_LENGTH = 60;

/** Leading filler phrases that add no meaning to the final expense title. */
const LEADING_FILLER_RE =
  /^(?:(?:tôi|toi|mình|minh|em|anh|chị|chi)\s+)?(?:(?:vừa|vua|mới|moi|đã|da)\s+)?(?:(?:chi\s+tiêu|chi\s+tieu|chi|tốn|ton|hết|het|mất|mat|trả\s+tiền|tra\s+tien|trả|tra|spent|paid|bought|for)\s+)+/i;

const TRAILING_FILLER_RE = /\s+(?:hết|het|tốn|ton|mất|mat|giá|gia|là|la|khoảng|khoang|tầm|tam|for|at|cost|costs)$/i;

const cleanTitle = (raw: string): string => {
  let text = raw
    .replace(/^[\s,.;:!?–—-]+|[\s,.;:!?–—-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip leading filler words (up to two passes for nested prefixes like "mình vừa trả tiền ăn phở").
  for (let pass = 0; pass < 2; pass++) {
    const next = text.replace(LEADING_FILLER_RE, '').trim();
    if (next === text || next === '') {
      break;
    }
    text = next;
  }

  // Strip trailing connectors left behind after removing the amount ("Ăn phở hết" → "Ăn phở").
  for (let pass = 0; pass < 2; pass++) {
    const next = text.replace(TRAILING_FILLER_RE, '').trim();
    if (next === text) {
      break;
    }
    text = next;
  }

  text = text
    .replace(/^[\s,.;:!?–—-]+|[\s,.;:!?–—-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) {
    return '';
  }

  const capitalized = text.charAt(0).toUpperCase() + text.slice(1);
  return capitalized.length > MAX_TITLE_LENGTH ? capitalized.slice(0, MAX_TITLE_LENGTH).trim() : capitalized;
};

/**
 * Parses a single Vietnamese or English spoken expense phrase completely
 * offline into fields ready to pre-fill the Add Expense form.
 */
export const parseVoiceExpense = (transcript: string, options: ParseVoiceExpenseOptions): ParsedVoiceExpense => {
  const rawTranscript = transcript.trim();
  if (!rawTranscript) {
    return {title: '', amountText: '', amount: null, rawTranscript: ''};
  }

  // 1. Extract and remove date phrase first so "15/12" or "ngày 5" is not misread as an amount.
  const dateMatch = extractVoiceDate(rawTranscript, options.now);
  const afterDate = dateMatch ? dateMatch.cleanedText : rawTranscript;

  // 2. Extract and remove amount phrase.
  const amountMatch = extractVoiceAmount(afterDate, options.maxDecimals);
  const afterAmount = amountMatch ? amountMatch.cleanedText : afterDate;

  // 3. Derive clean title and match active category.
  const title = cleanTitle(afterAmount);
  const categoryId = matchVoiceCategory(title, rawTranscript, options.categories);

  return {
    title,
    amountText: amountMatch ? amountToFieldText(amountMatch.amount, options.maxDecimals) : '',
    amount: amountMatch ? amountMatch.amount : null,
    date: dateMatch?.date,
    categoryId,
    rawTranscript,
  };
};
