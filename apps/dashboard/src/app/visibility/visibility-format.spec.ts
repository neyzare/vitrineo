import { durationChange, formatDuration, formatPlaces, formatRate } from './visibility-format';

describe('formats de l’écran Visibilité', () => {
  it('formate une durée comme la maquette', () => {
    expect(formatDuration(42)).toBe('42 s');
    expect(formatDuration(102)).toBe('1 min 42');
    expect(formatDuration(65)).toBe('1 min 05');
    expect(formatDuration(3900)).toBe('1 h 05');
  });

  it('accorde « place »', () => {
    expect(formatPlaces(1)).toBe('1 place');
    expect(formatPlaces(-1.2)).toBe('1,2 place');
    expect(formatPlaces(5)).toBe('5 places');
  });

  it('garde une décimale dans les taux', () => {
    expect(formatRate(4)).toBe('4,0 %');
    expect(formatRate(3.14)).toBe('3,1 %');
  });

  it('donne l’écart de temps entre deux périodes', () => {
    expect(durationChange(102, 108)).toEqual({ text: '6 s', trend: 'down' });
    expect(durationChange(102, 0)).toBeNull();
    expect(durationChange(50, 50)).toBeNull();
  });
});
