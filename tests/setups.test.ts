import { describe, expect, it } from 'vitest';
import { computeStats } from '../src/calc';
import type { Trade } from '../src/types';
import {
  activeSetups, buildLibrary, canonicalSetup, cleanSetup, findDuplicates, mergeDefs, renameInDefs, setupKey, upsertDef,
} from '../src/setups';

let n = 0;
const T = (p: Partial<Trade>): Trade => ({
  id: String(++n), date: '2026-01-01', symbol: 'X', side: 'long', qty: 1, entry: 100, exit: 110,
  createdAt: n, updatedAt: n, ...p,
});

describe('setups : noms', () => {
  it('nettoie les espaces et compare sans casse ni accents', () => {
    expect(cleanSetup('  Pull   back ')).toBe('Pull back');
    expect(cleanSetup(undefined)).toBe('');
    expect(setupKey(' Évasion ')).toBe(setupKey('evasion'));
    expect(setupKey('Breakout')).toBe(setupKey('BREAKOUT'));
    expect(setupKey('Pull-back')).not.toBe(setupKey('Pullback'));
  });

  it('reprend l’orthographe d’un setup existant à la saisie', () => {
    const known = ['Breakout', 'Évasion'];
    expect(canonicalSetup(' breakout ', known)).toBe('Breakout');
    expect(canonicalSetup('evasion', known)).toBe('Évasion');
    expect(canonicalSetup('Range  haut', known)).toBe('Range haut');
    expect(canonicalSetup('   ', known)).toBeUndefined();
    expect(canonicalSetup(undefined, known)).toBeUndefined();
  });
});

describe('setups : bibliothèque', () => {
  it('réunit setups enregistrés et setups des anciens trades, actifs d’abord', () => {
    const lib = buildLibrary(
      [{ name: 'Range', description: 'Bas de range', archived: true }, { name: 'Pullback' }],
      [{ setup: 'Breakout' }, { setup: ' Breakout' }, { setup: 'Range' }, { setup: '' }, {}],
    );
    expect(lib.map((e) => [e.name, e.count])).toEqual([['Breakout', 2], ['Pullback', 0], ['Range', 1]]);
    expect(lib[2].description).toBe('Bas de range');
    expect(activeSetups(lib)).toEqual(['Breakout', 'Pullback']);
  });

  it('repère les doublons et garde le plus utilisé', () => {
    const lib = buildLibrary([], [{ setup: 'breakout' }, { setup: 'Breakout' }, { setup: 'Breakout' }, { setup: 'Range' }]);
    expect(findDuplicates(lib)).toEqual([{ target: 'Breakout', others: ['breakout'] }]);
    expect(findDuplicates(buildLibrary([], [{ setup: 'A' }, { setup: 'B' }]))).toEqual([]);
  });
});

describe('setups : renommer, fusionner, importer', () => {
  it('renomme un setup enregistré ou seulement présent dans les trades', () => {
    expect(renameInDefs([{ name: 'BO', description: 'd' }], 'BO', 'Breakout')).toEqual([{ name: 'Breakout', description: 'd' }]);
    expect(renameInDefs([], 'BO', 'Breakout')).toEqual([{ name: 'Breakout' }]);
    expect(renameInDefs([{ name: 'A' }], 'A', ' A ')).toEqual([{ name: 'A' }]);
  });

  it('fusion : la cible garde ses réglages et reprend la description manquante', () => {
    const out = renameInDefs([{ name: 'bo', description: 'Cassure' }, { name: 'Breakout', archived: true }, { name: 'Range' }], 'bo', 'Breakout');
    expect(out).toEqual([{ name: 'Range' }, { name: 'Breakout', archived: true, description: 'Cassure' }]);
  });

  it('crée et modifie un setup sans laisser de champs vides', () => {
    let defs = upsertDef([], { name: ' Breakout ', description: '' });
    expect(defs).toEqual([{ name: 'Breakout' }]);
    defs = upsertDef(defs, { name: 'Breakout', archived: true });
    expect(defs).toEqual([{ name: 'Breakout', archived: true }]);
    defs = upsertDef(defs, { name: 'Breakout', archived: false, description: 'Cassure' });
    expect(defs).toEqual([{ name: 'Breakout', description: 'Cassure' }]);
    expect(upsertDef(defs, { name: '  ' })).toBe(defs);
  });

  it('import : ajoute les nouveaux, garde les réglages locaux, ignore les données invalides', () => {
    const cur = [{ name: 'Breakout', description: 'local' }];
    const out = mergeDefs(cur, [{ name: 'Breakout', description: 'sauvegarde', archived: true }, { name: 'Range', archived: true }, { nom: 'x' }, null, 'texte']);
    expect(out).toEqual([{ name: 'Breakout', description: 'local' }, { name: 'Range', archived: true }]);
    // Ancienne sauvegarde sans setups : rien ne change.
    expect(mergeDefs(cur, undefined)).toBe(cur);
  });
});

describe('stats par setup', () => {
  it('R moyen sur les seuls trades avec stop, et espérance en devise', () => {
    const s = computeStats([
      T({ setup: 'Breakout', entry: 100, exit: 120, stop: 90 }), // +20, +2 R
      T({ setup: 'Breakout', entry: 100, exit: 95, stop: 95 }),  // -5, -1 R
      T({ setup: 'Breakout', entry: 100, exit: 110 }),           // +10, sans stop
      T({ setup: 'Range', entry: 100, exit: 90 }),               // -10, sans stop
    ]);
    const bo = s.bySetup.find((g) => g.key === 'Breakout')!;
    expect(bo.count).toBe(3);
    expect(bo.rCount).toBe(2);
    expect(bo.avgR).toBeCloseTo(0.5);
    expect(bo.avg).toBeCloseTo(25 / 3);
    const range = s.bySetup.find((g) => g.key === 'Range')!;
    expect(range.avgR).toBeNull();
    expect(range.rCount).toBe(0);
  });
});
