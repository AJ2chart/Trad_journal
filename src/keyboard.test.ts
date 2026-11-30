import { describe, expect, it } from 'vitest';
import { isBackdropTap, typedSymbol } from './keyboard';

describe('typedSymbol', () => {
  it('met en majuscules hors composition', () => {
    expect(typedSymbol('btcusdt', false)).toBe('BTCUSDT');
  });
  it('ne réécrit pas le texte pendant une composition (clavier Android)', () => {
    expect(typedSymbol('btc', true)).toBe('btc');
  });
});

describe('isBackdropTap', () => {
  const fond = {} as EventTarget;
  const champ = {} as EventTarget;
  it('ferme si le toucher commence et finit sur le fond', () => {
    expect(isBackdropTap(fond, fond, fond)).toBe(true);
  });
  it('ne ferme pas si le doigt partait d’un champ (la feuille a bougé avec le clavier)', () => {
    expect(isBackdropTap(champ, fond, fond)).toBe(false);
  });
  it('ne ferme pas si le toucher finit dans la feuille', () => {
    expect(isBackdropTap(fond, champ, fond)).toBe(false);
  });
  it('ne ferme pas sans début de toucher connu', () => {
    expect(isBackdropTap(null, fond, fond)).toBe(false);
  });
});
