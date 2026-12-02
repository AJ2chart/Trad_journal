import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { csvCell, importedSettings } from '../src/backup';
import { computeStats, tradeFees, tradePnl, tradeR } from '../src/calc';
import { mergeDefs } from '../src/setups';
import { DEFAULT_SETTINGS, type Trade } from '../src/types';

/** Vraie sauvegarde au format du 25/11 (première version : ni frais %, ni instruments, ni setups, ni risque). */
const v1 = JSON.parse(readFileSync(new URL('./fixtures/sauvegarde-v1-2026-11-25.json', import.meta.url), 'utf8'));

describe('anciennes sauvegardes JSON', () => {
  it('la sauvegarde du 25/11 est reconnue', () => {
    expect(v1.app).toBe('trad-journal');
    expect(v1.setups).toBeUndefined();
    expect(v1.instruments).toBeUndefined();
  });
  it('ses trades se calculent comme avant (P&L, frais, R, valeur du point absente = 1)', () => {
    const t: Trade[] = v1.trades;
    const byId = Object.fromEntries(t.map((x) => [x.id, x]));
    expect(tradePnl(byId.a)).toBe(1_250_000 - 12.5); // 2 500 actions × 500 de hausse − 12,5 de frais
    expect(tradeR(byId.a)).toBeCloseTo((1_250_000 - 12.5) / 250_000, 10);
    expect(tradePnl(byId.b)).toBe(-(4_510 - 4_500) * 3 * 50); // ES short à ×50, perte de 10 points
    expect(tradeFees(byId.c)).toBe(0); // ni fees ni feePct
    expect(tradePnl(byId.c)).toBe(0.5 * (64_000 - 61_000)); // BTC sans multiplier → ×1
    expect(tradePnl(byId.d)).toBeNull(); // trade encore ouvert
    const s = computeStats(t);
    expect(s.closed).toBe(3);
    expect(s.open).toBe(1);
    expect(s.bySetup.map((g) => g.key).sort()).toEqual(['Breakout', 'Pull back', 'Sans setup']);
  });
  it('import sans liste de setups : la bibliothèque actuelle est gardée', () => {
    expect(mergeDefs([{ name: 'Breakout', description: 'perso' }], v1.setups)).toEqual([{ name: 'Breakout', description: 'perso' }]);
  });
  it('ses réglages (sans frais %) se complètent avec les valeurs par défaut', () => {
    const s = { ...DEFAULT_SETTINGS, ...importedSettings({}, v1.settings, 'replace') };
    expect(s.defaultFeePct).toBe(0);
    expect(s.currency).toBe('€');
  });
});

describe('importedSettings', () => {
  const cur = { currency: '€', defaultFees: 1, riskMode: 'pct' as const, riskValue: 1, capital: 2_500_000 };
  it('bug : en fusion, une ancienne sauvegarde n’efface plus le risque et le capital réglés', () => {
    expect(importedSettings(cur, v1.settings, 'merge')).toEqual({ ...cur, ...v1.settings });
    expect(importedSettings(cur, v1.settings, 'merge')?.capital).toBe(2_500_000);
  });
  it('en remplacement, la sauvegarde gagne entièrement', () => {
    expect(importedSettings(cur, v1.settings, 'replace')).toEqual(v1.settings);
  });
  it('réglages absents ou invalides → on ne touche à rien', () => {
    expect(importedSettings(cur, undefined, 'merge')).toBeNull();
    expect(importedSettings(cur, 'x', 'replace')).toBeNull();
    expect(importedSettings(cur, [1], 'replace')).toBeNull();
  });
});

describe('csvCell (export CSV pour Excel en français)', () => {
  it('bug : virgule décimale, sinon Excel lit « 4.25 » comme une date', () => {
    expect(csvCell(4.25)).toBe('4,25');
    expect(csvCell(1_234_567.89)).toBe('1234567,89');
    expect(csvCell(-12.5)).toBe('-12,5');
    expect(csvCell(NaN)).toBe('');
  });
  it('texte et cases vides', () => {
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
    expect(csvCell('2026-11-25')).toBe('2026-11-25');
    expect(csvCell('a;b')).toBe('"a;b"');
    expect(csvCell('dit "stop"')).toBe('"dit ""stop"""');
    expect(csvCell('ligne1\nligne2')).toBe('"ligne1\nligne2"');
  });
});
