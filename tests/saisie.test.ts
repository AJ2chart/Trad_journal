import { describe, expect, it } from 'vitest';
import { badNum, numText, parseNum, plural } from '../src/format';

describe('parseNum : lecture stricte des nombres saisis', () => {
  it('formats acceptés', () => {
    expect(parseNum('1,25')).toBe(1.25);
    expect(parseNum('1.25')).toBe(1.25);
    expect(parseNum(' 1 234 567,5 ')).toBe(1_234_567.5);
    expect(parseNum('1 234 567,89')).toBe(1_234_567.89); // espaces insécables (copier-coller d'un montant fr-FR)
    expect(parseNum('-3')).toBe(-3);
    expect(parseNum('+3,5')).toBe(3.5);
    expect(parseNum(',5')).toBe(0.5);
    expect(parseNum('1,')).toBe(1); // en cours de frappe
    expect(parseNum('0,00000012')).toBe(0.00000012);
    expect(parseNum('987654321')).toBe(987_654_321);
  });
  it('vide → null', () => {
    expect(parseNum('')).toBeNull();
    expect(parseNum('   ')).toBeNull();
  });
  it('bug : saisies lues de travers en silence → désormais refusées', () => {
    expect(parseNum('1.234,56')).toBeNull(); // parseFloat donnait 1,234
    expect(parseNum('1,234.56')).toBeNull(); // parseFloat donnait 1,234
    expect(parseNum('12abc')).toBeNull(); // parseFloat donnait 12
    expect(parseNum('1e3')).toBeNull(); // parseFloat donnait 1000
    expect(parseNum('Infinity')).toBeNull();
    expect(parseNum('-')).toBeNull();
    expect(parseNum(',')).toBeNull();
    expect(parseNum('1,2,3')).toBeNull();
    expect(parseNum('4 000 €')).toBeNull();
  });
  it('badNum : texte non vide mais illisible', () => {
    expect(badNum('')).toBe(false);
    expect(badNum('12,5')).toBe(false);
    expect(badNum('1.234,56')).toBe(true);
  });
});

describe('numText : nombre → texte de champ, relisible par parseNum', () => {
  it('virgule décimale', () => {
    expect(numText(1.25)).toBe('1,25');
    expect(numText(1_234_567.5)).toBe('1234567,5');
    expect(numText(-0.5)).toBe('-0,5');
    expect(numText(null)).toBe('');
    expect(numText(undefined)).toBe('');
    expect(numText(NaN)).toBe('');
  });
  it('bug : jamais d’écriture scientifique (String(0.00000012) = « 1.2e-7 »)', () => {
    expect(numText(0.00000012)).toBe('0,00000012');
    expect(numText(1e-7)).toBe('0,0000001');
    expect(numText(-2.5e-8)).toBe('-0,000000025');
    expect(numText(1e21)).toBe('1000000000000000000000');
    expect(numText(1.5e22)).toBe('15000000000000000000000');
  });
  it('aller-retour exact sur un balayage de valeurs', () => {
    const vals = [0, 1, 0.1, 0.05123, 12_345.678, 1_234_567.89, 9_999_999_999.99, 3e-9, 4.56e-7, 123e-10, -7.77e-8, 2e21];
    for (const v of vals) expect(parseNum(numText(v))).toBe(v);
  });
});

describe('plural', () => {
  it('bug : le message d’import disait « 1 leçons, 1 images »', () => {
    expect(plural(1, 'leçon')).toBe('1 leçon');
    expect(plural(0, 'image')).toBe('0 image');
    expect(plural(2, 'trade')).toBe('2 trades');
    expect(plural(1_234_567, 'trade')).toBe('1234567 trades');
  });
});
