import {matchVoiceCategory} from '../../../../src/domain/voice/matchVoiceCategory';

describe('matchVoiceCategory', () => {
  const categories = [
    {id: 'food', name: 'Food'},
    {id: 'transport', name: 'Transportation'},
    {id: 'utilities', name: 'Utilities'},
  ];

  it('matches Vietnamese keywords to canonical categories', () => {
    expect(matchVoiceCategory('Ăn phở bò', 'ăn phở bò sáng nay', categories)).toBe('food');
    expect(matchVoiceCategory('Đổ xăng', 'đổ xăng xe máy', categories)).toBe('transport');
    expect(matchVoiceCategory('Tiền điện', 'đóng tiền điện', categories)).toBe('utilities');
  });
});
