import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Garde-fou du thème sobre et stoïque : les couleurs ne sont définies qu'une fois,
// dans :root de src/styles.css, et l'interface n'utilise ni dégradé ni couleur en dur.
const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
const rootEnd = css.indexOf('}', css.indexOf(':root'));
const horsRoot = css.slice(rootEnd + 1);
const tsx = ['App.tsx', 'components/ui.tsx', 'components/Charts.tsx', 'components/Calendar.tsx']
  .map(f => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'))
  .join('\n');

describe('thème', () => {
  it('aucune couleur en dur hors des variables de :root', () => {
    expect(horsRoot.match(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/gi) ?? []).toEqual([]);
  });

  it('aucun dégradé dans la feuille de style ni dans les composants', () => {
    expect(css.match(/gradient/gi) ?? []).toEqual([]);
    expect(tsx.match(/Gradient/g) ?? []).toEqual([]);
  });

  it('les couleurs de base sont bien déclarées dans :root', () => {
    const root = css.slice(css.indexOf(':root'), rootEnd);
    for (const v of ['--bg', '--surface', '--text', '--accent', '--gain', '--loss', '--warn', '--shadow']) {
      expect(root).toContain(`${v}:`);
    }
  });
});
