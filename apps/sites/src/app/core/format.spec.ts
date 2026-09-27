import { formatDays, formatMonths, formatRating, formatTime, telHref } from './format';

describe('formats des sites', () => {
  it('résume les jours d’ouverture', () => {
    expect(formatDays(['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'])).toBe(
      'Lun. au sam.',
    );
    expect(formatDays(['MONDAY', 'WEDNESDAY', 'FRIDAY'])).toBe('Lun., mer. et ven.');
    expect(formatDays(['SUNDAY'])).toBe('Dim.');
  });

  it('formate heures, notes, durées et liens tel:', () => {
    expect(formatTime('08:00')).toBe('8h');
    expect(formatTime('13:30')).toBe('13h30');
    expect(formatRating(4.9)).toBe('4,9');
    expect(formatMonths(36)).toBe('3 ans');
    expect(formatMonths(18)).toBe('18 mois');
    expect(telHref('+33 (0)2 38 12 34 56')).toBe('tel:+33238123456');
  });
});
