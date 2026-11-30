import { describe, expect, it } from 'vitest';
import { defaultsFor, futuresPreset } from '../src/instruments';
import { positionSize, tradePnl } from '../src/calc';
import { DEFAULT_SETTINGS, type Trade } from '../src/types';

describe('futuresPreset', () => {
  it('symbole exact', () => {
    expect(futuresPreset('ES')?.multiplier).toBe(50);
    expect(futuresPreset('mnq')?.multiplier).toBe(2);
    expect(futuresPreset(' FDAX ')?.multiplier).toBe(25);
  });
  it('avec l’échéance : la racine la plus longue gagne', () => {
    expect(futuresPreset('ESZ5')?.symbol).toBe('ES');
    expect(futuresPreset('MESZ5')?.symbol).toBe('MES');
    expect(futuresPreset('MESH26')?.multiplier).toBe(5);
    expect(futuresPreset('GCZ25')?.multiplier).toBe(100);
    expect(futuresPreset('MGCG6')?.multiplier).toBe(10);
  });
  it('symboles qui ne sont pas des futures connus', () => {
    expect(futuresPreset('AAPL')).toBeUndefined();
    expect(futuresPreset('BTCUSDT')).toBeUndefined();
    expect(futuresPreset('ESPORTSUSDT')).toBeUndefined();
    expect(futuresPreset('ESZ')).toBeUndefined();
    expect(futuresPreset('')).toBeUndefined();
  });
});

describe('defaultsFor : valeur du point', () => {
  it('future connu non réglé → préréglage (bug : ES comptait ×1)', () => {
    expect(defaultsFor('ES', {}, DEFAULT_SETTINGS).multiplier).toBe(50);
    expect(defaultsFor('ESZ5', {}, DEFAULT_SETTINGS).label).toBe('E-mini S&P 500');
  });
  it('le réglage de l’utilisateur prime sur le préréglage', () => {
    expect(defaultsFor('ES', { ES: { multiplier: 12.5 } }, DEFAULT_SETTINGS).multiplier).toBe(12.5);
  });
  it('autres symboles → valeur par défaut des Réglages', () => {
    expect(defaultsFor('AAPL', {}, DEFAULT_SETTINGS).multiplier).toBe(1);
    expect(defaultsFor('XYZ', {}, { ...DEFAULT_SETTINGS, defaultMultiplier: 10 }).multiplier).toBe(10);
  });
  it('P&L et taille cohérents avec le préréglage, en millions', () => {
    const mult = defaultsFor('NQ', {}, DEFAULT_SETTINGS).multiplier;
    const t = { side: 'long', qty: 100, entry: 20_000, exit: 21_000, multiplier: mult } as Trade;
    expect(tradePnl(t)).toBe(2_000_000);
    const r = positionSize({ side: 'short', entry: 20_000, stop: 20_500, multiplier: mult, risk: 1_000_000, whole: true });
    expect(r.ok && r.qty).toBe(100);
  });
});
