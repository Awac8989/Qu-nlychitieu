import {stripVietnameseDiacritics} from '../../../../src/domain/voice/normalizeText';

describe('stripVietnameseDiacritics', () => {
  it('strips Vietnamese accents and converts đ/Đ to d', () => {
    expect(stripVietnameseDiacritics('Ăn phở bò Đống Đa')).toBe('an pho bo dong da');
    expect(stripVietnameseDiacritics('  Đổ   Xăng  ')).toBe('do xang');
  });
});
