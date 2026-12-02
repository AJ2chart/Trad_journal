import { describe, expect, it } from 'vitest';
import { computeStats, tradeFees, tradePnl, tradeR, tradeRisk } from './calc';
import type { Trade } from './types';

let n = 0;
const T = (p: Partial<Trade>): Trade => ({
  id: String(++n), date: '2026-01-0' + ((n % 9) + 1), symbol: 'X', side: 'long', qty: 1, entry: 100, exit: 110,
  createdAt: n, updatedAt: n, ...p,
});

describe('calculs', () => {
  it('P&L long, short, frais et valeur du point', () => {
    expect(tradePnl(T({ entry: 100, exit: 110, qty: 2 }))).toBe(20);
    expect(tradePnl(T({ side: 'short', entry: 100, exit: 90, qty: 2 }))).toBe(20);
    expect(tradePnl(T({ entry: 100, exit: 110, fees: 3 }))).toBe(7);
    expect(tradePnl(T({ entry: 15000, exit: 15010, multiplier: 5 }))).toBe(50);
    expect(tradePnl(T({ exit: null }))).toBeNull();
    // 0,1 % sur (100 + 110) × 1 = 0,21
    expect(tradePnl(T({ entry: 100, exit: 110, feePct: 0.1 }))).toBeCloseTo(9.79);
  });

  it('R multiple', () => {
    expect(tradeR(T({ entry: 100, exit: 120, stop: 90 }))).toBe(2);
    expect(tradeR(T({ side: 'short', entry: 100, exit: 105, stop: 105 }))).toBe(-1);
    expect(tradeR(T({ stop: null }))).toBeNull();
  });

  it('statistiques globales', () => {
    const s = computeStats([
      T({ date: '2026-01-01', exit: 110 }), // +10
      T({ date: '2026-01-02', exit: 95 }),  // -5
      T({ date: '2026-01-03', exit: 90 }),  // -10
      T({ date: '2026-01-04', exit: 130 }), // +30
      T({ date: '2026-01-05', exit: null }),
    ]);
    expect(s.closed).toBe(4);
    expect(s.open).toBe(1);
    expect(s.netPnl).toBe(25);
    expect(s.winRate).toBe(0.5);
    expect(s.profitFactor).toBeCloseTo(40 / 15);
    expect(s.maxDrawdown).toBe(15);
    expect(s.maxLossStreak).toBe(2);
    expect(s.equity.map((e) => e.cum)).toEqual([10, 5, -5, 25]);
  });
});

describe('Contrôle béton du 02/12 : calculs en millions et regroupements', () => {
  it('P&L, frais % et valeur du point en millions', () => {
    // NQ ×20, 100 contrats, +1 000 points, 0,01 % de frais sur (20 000 + 21 000) × 100 × 20
    const t = T({ symbol: 'NQ', qty: 100, entry: 20_000, exit: 21_000, multiplier: 20, feePct: 0.01, fees: 250 });
    expect(tradeFees(t)).toBeCloseTo(250 + 8_200, 6);
    expect(tradePnl(t)).toBeCloseTo(2_000_000 - 8_450, 6);
    expect(tradeRisk({ ...t, stop: 19_900 })).toBe(200_000);
    expect(tradeR({ ...t, stop: 19_900 })).toBeCloseTo((2_000_000 - 8_450) / 200_000, 10);
  });
  it('trade ouvert : frais d’entrée seulement, pas de P&L ni de R', () => {
    const t = T({ exit: null, qty: 1_000_000, entry: 2, feePct: 0.1, stop: 1 });
    expect(tradeFees(t)).toBeCloseTo(2_000, 6);
    expect(tradePnl(t)).toBeNull();
    expect(tradeR(t)).toBeNull();
  });
  it('short en millions avec frais fixes', () => {
    expect(tradePnl(T({ side: 'short', qty: 1_500_000, entry: 10, exit: 9, fees: 1_000 }))).toBe(1_499_000);
  });
  it('bug : « Pull  back » (deux espaces) et « Pull back » forment un seul setup dans les stats', () => {
    const s = computeStats([
      T({ setup: 'Pull back', exit: 120, stop: 90 }),   // +2 R
      T({ setup: ' Pull  back ', exit: 90, stop: 90 }), // −1 R
      T({ setup: '   ', exit: 110 }),
    ]);
    expect(s.bySetup.map((g) => g.key).sort()).toEqual(['Pull back', 'Sans setup']);
    const g = s.bySetup.find((x) => x.key === 'Pull back')!;
    expect(g.count).toBe(2);
    expect(g.avgR).toBeCloseTo(0.5, 10);
    expect(g.rCount).toBe(2);
  });
  it('symboles : espaces et casse ignorés dans les stats par symbole', () => {
    const s = computeStats([T({ symbol: 'es' }), T({ symbol: 'ES ' })]);
    expect(s.bySymbol.map((g) => g.key)).toEqual(['ES']);
  });
  it('aucun trade, ou que des trades ouverts : pas de NaN', () => {
    for (const list of [[], [T({ exit: null })]]) {
      const s = computeStats(list);
      for (const v of [s.winRate, s.netPnl, s.expectancy, s.avgWin, s.avgLoss, s.maxDrawdown, s.totalFees]) expect(Number.isNaN(v)).toBe(false);
      expect(s.avgR).toBeNull();
      expect(s.profitFactor).toBeNull();
    }
  });
});
