import {extractVoiceAmount} from '../../../../src/domain/voice/parseVoiceAmount';

describe('extractVoiceAmount', () => {
  it('parses Vietnamese shorthand units (k, nghìn, củ, triệu)', () => {
    expect(extractVoiceAmount('ăn phở 45k', 0)?.amount).toBe(45000);
    expect(extractVoiceAmount('đổ xăng 70 nghìn', 0)?.amount).toBe(70000);
    expect(extractVoiceAmount('tiền nhà 3 triệu 5', 0)?.amount).toBe(3500000);
    expect(extractVoiceAmount('trả góp 2 củ rưỡi', 0)?.amount).toBe(2500000);
    expect(extractVoiceAmount('chỉ nói chữ không có số', 0)).toBeNull();
  });

  describe('person names overlapping Vietnamese spoken number words', () => {
    it.each([
      ['cho Nam một triệu', 1000000, 'cho Nam'],
      ['cho nam mot trieu', 1000000, 'cho nam'],
      ['mượn Nam hai trăm nghìn', 200000, 'mượn Nam'],
      ['cho Nam trăm rưỡi', 150000, 'cho Nam'],
      ['cho Lâm năm trăm nghìn', 500000, 'cho Lâm'],
      ['cho lam nam tram nghin', 500000, 'cho lam'],
      ['cho Nhâm hai trăm năm mươi nghìn', 250000, 'cho Nhâm'],
      ['cho Hai một triệu', 1000000, 'cho Hai'],
      ['cho Ba hai triệu', 2000000, 'cho Ba'],
      ['cho chú Tư năm trăm nghìn', 500000, 'cho chú Tư'],
      ['cho chú Tư trăm rưỡi', 150000, 'cho chú Tư'],
      ['cho Sáu ba trăm nghìn', 300000, 'cho Sáu'],
      ['cho Bảy mười lăm nghìn', 15000, 'cho Bảy'],
      ['cho Tám một triệu hai', 1200000, 'cho Tám'],
      ['cho Chín hai trăm rưỡi', 250000, 'cho Chín'],
    ])('parses "%s" cleanly without swallowing person name', (input, expectedAmount, expectedClean) => {
      const result = extractVoiceAmount(input, 0);
      expect(result).toEqual({amount: expectedAmount, cleanedText: expectedClean});
    });
  });

  describe('tone-aware spoken number edge cases', () => {
    it('does not confuse accented homographs with numbers or slang units', () => {
      expect(extractVoiceAmount('ăn cơm canh', 0)).toBeNull();
      expect(extractVoiceAmount('cho bà năm trăm nghìn', 0)).toEqual({amount: 500000, cleanedText: 'cho bà'});
      expect(extractVoiceAmount('cho Tâm trăm rưỡi', 0)).toEqual({amount: 150000, cleanedText: 'cho Tâm'});
      expect(extractVoiceAmount('mua cá sấu hai trăm nghìn', 0)).toEqual({amount: 200000, cleanedText: 'mua cá sấu'});
    });

    it('parses spoken tens + unit forms (mốt, tư, lăm)', () => {
      expect(extractVoiceAmount('một trăm nghìn', 0)?.amount).toBe(100000);
      expect(extractVoiceAmount('hai mươi mốt nghìn', 0)?.amount).toBe(21000);
      expect(extractVoiceAmount('hai mươi tư nghìn', 0)?.amount).toBe(24000);
      expect(extractVoiceAmount('ba mươi lăm nghìn', 0)?.amount).toBe(35000);
      expect(extractVoiceAmount('đổ xăng năm chục nghìn', 0)?.amount).toBe(50000);
    });

    it('strips trailing currency words after spoken amounts without stripping normal words', () => {
      expect(extractVoiceAmount('mua sách một trăm nghìn đồng', 0)).toEqual({
        amount: 100000,
        cleanedText: 'mua sách',
      });
      expect(extractVoiceAmount('mua sach mot tram nghin dong', 0)).toEqual({
        amount: 100000,
        cleanedText: 'mua sach',
      });
      expect(extractVoiceAmount('một trăm nghìn mua sách', 0)).toEqual({
        amount: 100000,
        cleanedText: 'mua sách',
      });
      expect(extractVoiceAmount('mot tram nghin mua sach', 0)).toEqual({
        amount: 100000,
        cleanedText: 'mua sach',
      });
    });

    it('parses linh/lẻ, chục rưỡi, mười, single-digit after trăm, and rejects malformed chunks', () => {
      expect(extractVoiceAmount('một trăm linh năm nghìn', 0)?.amount).toBe(105000);
      expect(extractVoiceAmount('hai trăm lẻ năm nghìn', 0)?.amount).toBe(205000);
      expect(extractVoiceAmount('hai chục rưỡi nghìn', 0)?.amount).toBe(25000);
      expect(extractVoiceAmount('hai chục rưỡi', 0)?.amount).toBe(25000);
      expect(extractVoiceAmount('mười nghìn', 0)?.amount).toBe(10000);
      expect(extractVoiceAmount('một trăm mười nghìn', 0)?.amount).toBe(110000);
      expect(extractVoiceAmount('một trăm hai nghìn', 0)?.amount).toBe(120000);

      // Malformed spoken sequences reject the invalid prefix and left-shrink or return null.
      expect(extractVoiceAmount('không trăm nghìn', 0)).toEqual({amount: 100000, cleanedText: 'không'});
      expect(extractVoiceAmount('một trăm rưỡi hai nghìn', 0)).toEqual({amount: 2000, cleanedText: 'một trăm rưỡi'});
      expect(extractVoiceAmount('hai chục năm nghìn', 0)).toEqual({amount: 5000, cleanedText: 'hai chục'});
      expect(extractVoiceAmount('mười hai ba nghìn', 0)).toEqual({amount: 3000, cleanedText: 'mười hai'});
      expect(extractVoiceAmount('hai mươi hai ba nghìn', 0)).toEqual({amount: 3000, cleanedText: 'hai mươi hai'});
      expect(extractVoiceAmount('mốt nghìn', 0)).toEqual({amount: 1000, cleanedText: 'mốt'});
    });

    it('parses slang lít/xị, bare scales, and compound million/thousand tails', () => {
      expect(extractVoiceAmount('lít', 0)?.amount).toBe(100000);
      expect(extractVoiceAmount('xị', 0)?.amount).toBe(100000);
      expect(extractVoiceAmount('hai lít rưỡi', 0)?.amount).toBe(250000);
      expect(extractVoiceAmount('lít rưỡi', 0)?.amount).toBe(150000);
      expect(extractVoiceAmount('không lít', 0)).toEqual({amount: 100000, cleanedText: 'không'});
      expect(extractVoiceAmount('hai hai lít', 0)).toEqual({amount: 200000, cleanedText: 'hai'});
      expect(extractVoiceAmount('hai lít hai trăm', 0)).toEqual({amount: 200000, cleanedText: 'hai lít'});

      expect(extractVoiceAmount('triệu rưỡi', 0)?.amount).toBe(1500000);
      expect(extractVoiceAmount('củ rưỡi', 0)?.amount).toBe(1500000);
      expect(extractVoiceAmount('không triệu', 0)).toEqual({amount: 1000000, cleanedText: 'không'});
      expect(extractVoiceAmount('một triệu năm mươi', 0)?.amount).toBe(1050000);
      expect(extractVoiceAmount('một triệu mười lăm', 0)?.amount).toBe(1015000);
      expect(extractVoiceAmount('một triệu hai triệu', 0)).toEqual({amount: 2000000, cleanedText: 'một triệu'});

      expect(extractVoiceAmount('nghìn rưỡi', 0)?.amount).toBe(1500);
      expect(extractVoiceAmount('ngàn', 0)?.amount).toBe(1000);
      expect(extractVoiceAmount('ba nghìn rưỡi', 0)?.amount).toBe(3500);
      expect(extractVoiceAmount('hai nghìn năm trăm', 0)?.amount).toBe(2500);
      expect(extractVoiceAmount('hai nghìn năm mươi', 0)?.amount).toBe(2050);
      expect(extractVoiceAmount('hai nghìn hai nghìn', 0)).toEqual({amount: 2000, cleanedText: 'hai nghìn'});
    });

    it('handles decimal-currency scaling, leading amounts, and zero/overflow rejection', () => {
      expect(extractVoiceAmount('hai trăm', 0)?.amount).toBe(200000);
      expect(extractVoiceAmount('hai trăm', 2)?.amount).toBe(200);
      expect(extractVoiceAmount('năm chục', 2)?.amount).toBe(50);
      expect(extractVoiceAmount('1 trăm rưỡi', 2)?.amount).toBe(150);
      expect(extractVoiceAmount('1 trăm rưỡi nghìn', 2)?.amount).toBe(150000);
      expect(extractVoiceAmount('5 chục', 2)?.amount).toBe(50);
      expect(extractVoiceAmount('5 chục nghìn', 2)?.amount).toBe(50000);

      expect(extractVoiceAmount('45k ăn phở', 0)).toEqual({amount: 45000, cleanedText: 'ăn phở'});
      expect(extractVoiceAmount('50000 ăn phở', 0)).toEqual({amount: 50000, cleanedText: 'ăn phở'});
      expect(extractVoiceAmount('0k', 0)).toBeNull();
      expect(extractVoiceAmount('999999999999k', 0)).toBeNull();
      expect(extractVoiceAmount('mua đồ 0 đồng', 0)).toBeNull();
    });
  });
});
