import { describe, expect, it } from 'vitest';
import { floorQty, positionSize, riskBudget, tradeRisk } from '../src/calc';
import { qtyUnit } from '../src/catalog';
import type { Trade } from '../src/types';

const base = { side: 'long' as const, multiplier: 1, whole: false };

describe('riskBudget', () => {
  it('montant fixe', () => expect(riskBudget({ riskMode: 'amount', riskValue: 200 })).toBe(200));
  it('mode par défaut = montant', () => expect(riskBudget({ riskValue: 50 })).toBe(50));
  it('% du capital', () => expect(riskBudget({ riskMode: 'pct', riskValue: 1, capital: 25_000 })).toBe(250));
  it('% du capital en millions', () => expect(riskBudget({ riskMode: 'pct', riskValue: 0.5, capital: 12_345_678 })).toBeCloseTo(61_728.39, 2));
  it('non réglé ou invalide → null', () => {
    expect(riskBudget({})).toBeNull();
    expect(riskBudget({ riskValue: 0 })).toBeNull();
    expect(riskBudget({ riskValue: -10 })).toBeNull();
    expect(riskBudget({ riskMode: 'pct', riskValue: 1 })).toBeNull(); // pas de capital
    expect(riskBudget({ riskMode: 'pct', riskValue: 150, capital: 1000 })).toBeNull(); // > 100 %
    expect(riskBudget({ riskValue: Infinity })).toBeNull();
  });
});

describe('floorQty', () => {
  it('entier vers le bas', () => {
    expect(floorQty(1.99, true)).toBe(1);
    expect(floorQty(0.99, true)).toBe(0);
  });
  it('tolère les erreurs de virgule flottante (30 ÷ 0,1)', () => {
    expect(floorQty(30 / 0.1, true)).toBe(300);
    expect(floorQty(0.3 / 0.1, false)).toBe(3);
  });
  it('décimales : 4 chiffres significatifs, jamais plus grossier que l’unité', () => {
    expect(floorQty(0.0512345, false)).toBe(0.05123);
    expect(floorQty(135.1351, false)).toBe(135.1);
    expect(floorQty(1_234_567.89, false)).toBe(1_234_567);
    expect(floorQty(0.000012349, false)).toBe(0.00001234);
  });
  it('valeurs absurdes → 0', () => {
    expect(floorQty(0, false)).toBe(0);
    expect(floorQty(-3, true)).toBe(0);
    expect(floorQty(NaN, false)).toBe(0);
    expect(floorQty(Infinity, false)).toBe(0);
  });
});

describe('positionSize', () => {
  it('futures ES : 200 $ de risque, stop à 4 points → 1 contrat', () => {
    const r = positionSize({ side: 'long', entry: 5000, stop: 4996, multiplier: 50, risk: 200, whole: true });
    expect(r).toEqual({ ok: true, qty: 1, risk: 200, distance: 4 });
  });
  it('crypto : 50 € de risque, stop à 1 000 → 0,05 BTC', () => {
    const r = positionSize({ ...base, entry: 60_000, stop: 59_000, risk: 50 });
    expect(r.ok && r.qty).toBe(0.05);
  });
  it('short : stop au-dessus de l’entrée', () => {
    const r = positionSize({ side: 'short', entry: 100, stop: 102, multiplier: 1, risk: 100, whole: true });
    expect(r.ok && r.qty).toBe(50);
  });
  it('stop du mauvais côté → message, pas de calcul', () => {
    const a = positionSize({ side: 'long', entry: 100, stop: 105, risk: 100, whole: true });
    const b = positionSize({ side: 'short', entry: 100, stop: 95, risk: 100, whole: true });
    expect(a.ok).toBe(false);
    expect(!a.ok && a.reason).toMatch(/sous l’entrée/);
    expect(!b.ok && b.reason).toMatch(/au-dessus/);
  });
  it('champs manquants → message clair', () => {
    expect(positionSize({ ...base, entry: 100, stop: 90, risk: null })).toMatchObject({ ok: false, reason: expect.stringMatching(/Réglages/) });
    expect(positionSize({ ...base, entry: null, stop: 90, risk: 10 })).toMatchObject({ ok: false, reason: expect.stringMatching(/entrée/) });
    expect(positionSize({ ...base, entry: 100, stop: undefined, risk: 10 })).toMatchObject({ ok: false, reason: expect.stringMatching(/stop/) });
    expect(positionSize({ ...base, entry: 100, stop: 100, risk: 10 })).toMatchObject({ ok: false });
    expect(positionSize({ ...base, multiplier: 0, entry: 100, stop: 90, risk: 10 })).toMatchObject({ ok: false });
  });
  it('risque trop petit pour un contrat → message, pas 0', () => {
    const r = positionSize({ side: 'long', entry: 5000, stop: 4990, multiplier: 50, risk: 100, whole: true });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toMatch(/trop petit/);
  });
  it('arrondi vers le bas : 3,9 contrats → 3, perte au stop sous le risque', () => {
    const r = positionSize({ side: 'long', entry: 5000, stop: 4995, multiplier: 50, risk: 975, whole: true });
    expect(r).toMatchObject({ ok: true, qty: 3, risk: 750 });
  });
  it('montants en millions', () => {
    const r = positionSize({ side: 'long', entry: 2_500_000, stop: 2_400_000, multiplier: 1, risk: 1_500_000, whole: false });
    expect(r.ok && r.qty).toBe(15);
    const s = positionSize({ side: 'short', entry: 0.00001234, stop: 0.00001334, multiplier: 1, risk: 2_000_000, whole: false });
    expect(s.ok && s.qty).toBe(2e12);
  });
  it('la perte au stop recalculée ne dépasse jamais le risque (balayage)', () => {
    for (const risk of [1, 37, 199.99, 250, 1234.5, 1_000_000]) {
      for (const [entry, stop, mult, whole] of [[5000, 4996.25, 50, true], [60_123.4, 59_876.1, 1, false], [1.0843, 1.0812, 1, false], [187.3, 185.05, 1, true]] as const) {
        const r = positionSize({ side: 'long', entry, stop, multiplier: mult, risk, whole });
        if (!r.ok) continue;
        const t = { qty: r.qty, entry, stop, multiplier: mult } as Trade;
        expect(tradeRisk(t)!).toBeLessThanOrEqual(risk + 1e-9);
        expect(r.risk).toBeCloseTo(tradeRisk(t)!, 6);
      }
    }
  });
});

describe('qtyUnit', () => {
  it('libellé selon la catégorie', () => {
    expect(qtyUnit('AAPL').label).toBe('Actions');
    expect(qtyUnit('ES').label).toBe('Contrats');
    expect(qtyUnit('MNQZ5').label).toBe('Contrats');
    expect(qtyUnit('BTCUSDT').label).toBe('Qté BTC');
    expect(qtyUnit('eth-usd').label).toBe('Qté ETH');
    expect(qtyUnit('').label).toBe('Qté');
  });
  it('arrondi entier pour actions et contrats, décimales pour la crypto', () => {
    expect(qtyUnit('AAPL').whole).toBe(true);
    expect(qtyUnit('ES').whole).toBe(true);
    expect(qtyUnit('BTCUSDT').whole).toBe(false);
  });
  it('nom très long : pas de libellé à rallonge', () => {
    expect(qtyUnit('SUPERLONGMEMECOINUSDT').label).toBe('Qté');
    expect(qtyUnit('1000PEPEUSDT').label).toBe('Qté');
  });
  it('unités au singulier/pluriel', () => {
    expect(qtyUnit('ES').unit(1)).toBe('contrat');
    expect(qtyUnit('ES').unit(3)).toBe('contrats');
    expect(qtyUnit('BTCUSDT').unit(0.05)).toBe('BTC');
  });
});
