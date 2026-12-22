/**
 * Pure text normalization for Vietnamese and English offline voice parsing.
 * Strips diacritics (including đ/Đ → d) and collapses whitespace so keyword
 * and number-word matching works identically with or without accents.
 */
export const stripVietnameseDiacritics = (input: string): string =>
  input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
