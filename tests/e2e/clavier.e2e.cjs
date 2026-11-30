/*
 * Contrôle béton — clavier mobile (parcours dans un vrai navigateur, largeur 390 px).
 *
 * Lancement :
 *   npm run build
 *   npx vite preview --port 4173      (dans un autre terminal)
 *   node tests/e2e/clavier.e2e.cjs
 *
 * Options : URL=… pour une autre adresse ; CAPTURES=dossier pour enregistrer les captures.
 * Sort en erreur (code 1) à la moindre alerte. Rapport complet, jamais tronqué.
 */
const { chromium, devices } = require('playwright');
const path = require('path');

const URL = process.env.URL || 'http://localhost:4173/';
const CAPTURES = process.env.CAPTURES;
const alerts = [];
const ok = [];
const check = (cond, label) => (cond ? ok : alerts).push(label);

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => alerts.push('Erreur JS : ' + e.message));
  const shot = async (name) => CAPTURES && page.screenshot({ path: path.join(CAPTURES, name + '.png') });

  await page.goto(URL);
  await page.waitForTimeout(600);

  // Bug : à l'ouverture de la feuille « + », le champ symbole prenait le focus
  // (clavier ouvert + liste de symboles déroulée qui cachaient la feuille).
  await page.getByRole('button', { name: 'Ajouter un trade' }).click();
  await page.waitForTimeout(500);
  const sheet = page.getByRole('dialog', { name: 'Nouveau trade' });
  check(await sheet.isVisible(), 'La feuille « Nouveau trade » s’ouvre');
  const focused = await page.evaluate(() => {
    const el = document.activeElement;
    return el && ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) ? el.outerHTML.slice(0, 80) : null;
  });
  check(focused === null, 'Aucun champ n’est activé à l’ouverture de la feuille (pas de clavier)' + (focused ? ' — actif : ' + focused : ''));
  check(!(await sheet.locator('.sympick-panel').isVisible()), 'La liste des symboles reste fermée à l’ouverture');
  await shot('feuille-ouverte');

  // Le champ reste utilisable : un toucher l'active et ouvre la liste.
  await sheet.locator('.sympick input').tap();
  await page.waitForTimeout(300);
  check(await sheet.locator('.sympick input').evaluate((el) => el === document.activeElement), 'Toucher le champ symbole l’active');
  check(await sheet.locator('.sympick-panel').isVisible(), 'Toucher le champ symbole ouvre la liste');
  await shot('champ-touche');

  await browser.close();
  console.log(`\nContrôle clavier mobile : ${ok.length} OK, ${alerts.length} alerte(s)\n`);
  ok.forEach((l) => console.log('  ✓ ' + l));
  alerts.forEach((l) => console.log('  ✗ ' + l));
  process.exit(alerts.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
