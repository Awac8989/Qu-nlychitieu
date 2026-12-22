import {stripVietnameseDiacritics} from './normalizeText';

interface CategoryCandidate {
  id: string;
  name: string;
}

/**
 * Offline semantic keyword groups mapping common Vietnamese & English spoken
 * expense words to likely category name tokens (diacritic-stripped).
 */
const SEMANTIC_BUCKETS: ReadonlyArray<{
  utteranceKeywords: readonly string[];
  categoryAliases: readonly string[];
}> = [
  {
    utteranceKeywords: [
      'an',
      'pho',
      'bun',
      'com',
      'banh mi',
      'tra sua',
      'ca phe',
      'cafe',
      'coffee',
      'nhau',
      'bia',
      'lau',
      'nuong',
      'an sang',
      'an trua',
      'an toi',
      'do an',
      'uong',
      'lunch',
      'dinner',
      'breakfast',
      'snack',
      'pizza',
      'burger',
      'tea',
      'restaurant',
      'food',
    ],
    categoryAliases: ['food', 'dining', 'an uong', 'an', 'do an', 'am thuc', 'cafe', 'coffee', 'drink', 'meal'],
  },
  {
    utteranceKeywords: [
      'xang',
      'do xang',
      'grab',
      'be',
      'xanh sm',
      'taxi',
      'uber',
      'gui xe',
      'sua xe',
      'rua xe',
      've xe',
      'xe buyt',
      'bus',
      'metro',
      'tau',
      'may bay',
      'fuel',
      'gas',
      'parking',
      'commute',
      'transport',
    ],
    categoryAliases: ['transport', 'di chuyen', 'xe', 'xang', 'travel', 'commute', 'fuel', 'auto'],
  },
  {
    utteranceKeywords: [
      'sieu thi',
      'di cho',
      'cho',
      'tap hoa',
      'bach hoa',
      'winmart',
      'coopmart',
      'rau',
      'thit',
      'ca',
      'trung',
      'sua',
      'gao',
      'trai cay',
      'grocery',
      'groceries',
      'supermarket',
      'market',
    ],
    categoryAliases: ['grocer', 'sieu thi', 'di cho', 'tap hoa', 'market', 'food'],
  },
  {
    utteranceKeywords: [
      'dien',
      'tien dien',
      'nuoc',
      'tien nuoc',
      'mang',
      'wifi',
      'internet',
      'tien nha',
      'tien phong',
      'thue nha',
      'phong tro',
      'dien thoai',
      'nap the',
      'cuoc',
      'hoa don',
      'rent',
      'electric',
      'water',
      'bill',
      'utility',
      'utilities',
      'phone',
    ],
    categoryAliases: ['bill', 'utilit', 'hoa don', 'dien nuoc', 'nha', 'rent', 'housing', 'subscription'],
  },
  {
    utteranceKeywords: [
      'shopee',
      'lazada',
      'tiki',
      'tiktok shop',
      'quan ao',
      'ao',
      'quan',
      'giay',
      'dep',
      'tui',
      'my pham',
      'mua sam',
      'shopping',
      'clothes',
      'shoes',
      'shirt',
    ],
    categoryAliases: ['shop', 'mua sam', 'thoi trang', 'clothing', 'fashion', 'personal'],
  },
  {
    utteranceKeywords: [
      'thuoc',
      'nha thuoc',
      'kham',
      'benh vien',
      'bac si',
      'nha khoa',
      'rang',
      'gym',
      'tap gym',
      'the thao',
      'medicine',
      'pharmacy',
      'doctor',
      'hospital',
      'health',
      'medical',
      'fitness',
    ],
    categoryAliases: ['health', 'suc khoe', 'y te', 'medical', 'fitness', 'gym', 'wellness'],
  },
  {
    utteranceKeywords: [
      'xem phim',
      've phim',
      'cgv',
      'lotte',
      'game',
      'netflix',
      'spotify',
      'karaoke',
      'du lich',
      'movie',
      'cinema',
      'concert',
      'entertainment',
    ],
    categoryAliases: ['entertain', 'giai tri', 'fun', 'leisure', 'movie', 'travel'],
  },
  {
    utteranceKeywords: ['sach', 'hoc phi', 'khoa hoc', 'vo', 'but', 'tai lieu', 'book', 'course', 'tuition', 'study'],
    categoryAliases: ['educat', 'hoc', 'giao duc', 'study', 'book'],
  },
];

const hasPhrase = (haystack: string, phrase: string): boolean => {
  if (!phrase) {
    return false;
  }
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`).test(haystack);
};

/**
 * Matches a spoken expense against the user's active categories completely
 * offline: direct name match first, then Vietnamese/English keyword buckets.
 */
export const matchVoiceCategory = (
  title: string,
  rawText: string,
  categories: readonly CategoryCandidate[],
): string | undefined => {
  if (categories.length === 0) {
    return undefined;
  }
  const combined = stripVietnameseDiacritics(`${title} ${rawText}`);
  if (!combined) {
    return undefined;
  }

  const normalizedCategories = categories.map(cat => ({
    id: cat.id,
    norm: stripVietnameseDiacritics(cat.name),
  }));

  // Priority 1: Direct match against the user's own category name.
  for (const cat of normalizedCategories) {
    if (cat.norm.length >= 2 && hasPhrase(combined, cat.norm)) {
      return cat.id;
    }
  }

  // Priority 2: Semantic keyword match against user's category names (alias order = priority).
  for (const bucket of SEMANTIC_BUCKETS) {
    if (!bucket.utteranceKeywords.some(kw => hasPhrase(combined, kw))) {
      continue;
    }
    for (const alias of bucket.categoryAliases) {
      const found = normalizedCategories.find(cat => cat.norm.includes(alias));
      if (found) {
        return found.id;
      }
    }
  }

  return undefined;
};
