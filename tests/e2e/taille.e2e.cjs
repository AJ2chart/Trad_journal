/*
 * Contrôle béton — calcul de la quantité depuis le risque (bouton calculette de la saisie).
 *
 * Lancement :
 *   npm run build
 *   npx vite preview --port 4173      (dans un autre terminal)
 *   node tests/e2e/taille.e2e.cjs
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

async function overflow(page, tag) {
  const w = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(w <= 0, `${tag} : pas de défilement horizontal (${w} px de trop)`);
}

async function setRisk(page, { mode, value, capital }) {
  await page.goto(URL + '#/reglages'); await page.waitForTimeout(500);
  const sec = page.locator('section.card', { has: page.getByRole('heading', { name: 'Risque par trade' }) });
  await sec.getByRole('radio', { name: mode === 'pct' ? '% du capital' : 'Montant fixe' }).click();
  await sec.locator('input').first().fill(value);
  if (capital != null) await sec.getByLabel(/Capital/).fill(capital);
  await sec.getByRole('button', { name: 'Enregistrer' }).click(); await page.waitForTimeout(300);
  return sec;
}

async function run(browser, tag, ctxOpts, sheet) {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => alerts.push(`${tag} : erreur JS : ${e.message}`));
  const shot = async (name) => CAPTURES && page.screenshot({ path: path.join(CAPTURES, `${tag}-${name}.png`) });
  const root = sheet ? '.sheet' : '.quick-bar';
  const q = (k) => page.locator(`${root} .q-${k} input`);
  const msg = () => page.locator(`${root} .quick-msg`).innerText().catch(() => '');
  const open = async () => {
    await page.goto(URL); await page.waitForTimeout(500);
    if (sheet) { await page.getByRole('button', { name: 'Ajouter un trade' }).click(); await page.waitForTimeout(500); }
  };

  // 1. Sans risque réglé : le bouton explique quoi faire.
  await open();
  await q('symbol').fill('ES'); await q('entry').fill('5000'); await q('stop').fill('4996');
  await page.locator(`${root} .qty-calc`).click(); await page.waitForTimeout(150);
  check(/Réglages/.test(await msg()), `${tag} : sans risque réglé, message qui renvoie à Réglages`);
  check(await page.locator(`${root} .q-qty label`).innerText() === 'Contrats'.toUpperCase() || (await page.locator(`${root} .q-qty label`).innerText()).toLowerCase() === 'contrats', `${tag} : libellé « Contrats » pour ES`);

  // 2. Risque en montant : 200 → 1 contrat ES (valeur du point 50 retenue dans Réglages › Instruments).
  await page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open('trad-journal');
    r.onsuccess = () => { const tx = r.result.transaction('kv', 'readwrite'); tx.objectStore('kv').put({ key: 'instruments', value: { ES: { multiplier: 50, category: 'futures' } } }); tx.oncomplete = res; };
  }));
  await page.reload(); await page.waitForTimeout(400); // Dexie garde un cache : recharger après écriture directe
  const sec = await setRisk(page, { mode: 'amount', value: '200' });
  check(/200/.test(await sec.locator('.risk-sum').innerText()), `${tag} : Réglages affiche le risque réglé`);
  await overflow(page, `${tag}/réglages`); await shot('reglages');
  await open();
  await q('symbol').fill('ES'); await q('entry').fill('5000'); await q('stop').fill('4996');
  await page.locator(`${root} .qty-calc`).click(); await page.waitForTimeout(150);
  check(await q('qty').inputValue() === '1', `${tag} : ES, 200 de risque, stop à 4 points → 1 contrat (obtenu ${await q('qty').inputValue()})`);
  check(/1 contrat/.test(await msg()), `${tag} : message de confirmation du calcul`);
  await overflow(page, `${tag}/saisie`); await shot('saisie-es');

  // 3. Stop du mauvais côté en short.
  await page.getByRole('radio', { name: 'Short' }).first().click();
  await page.locator(`${root} .qty-calc`).click(); await page.waitForTimeout(150);
  check(/au-dessus/.test(await msg()), `${tag} : short avec stop sous l’entrée → avertissement`);

  // 4. Crypto : libellé « Qté BTC », décimales.
  await open();
  await q('symbol').fill('BTCUSDT'); await page.keyboard.press('Escape');
  await setRisk(page, { mode: 'amount', value: '50' }); await open();
  await q('symbol').fill('BTCUSDT'); await q('entry').fill('60000'); await q('stop').fill('59000');
  await page.locator(`${root} .qty-calc`).click(); await page.waitForTimeout(150);
  check(await q('qty').inputValue() === '0,05', `${tag} : BTC, 50 de risque, stop à 1 000 → 0,05 (obtenu ${await q('qty').inputValue()})`);
  check(/qté btc/i.test(await page.locator(`${root} .q-qty label`).innerText()), `${tag} : libellé « Qté BTC »`);
  await shot('saisie-btc');

  // 5. % du capital, en millions.
  await setRisk(page, { mode: 'pct', value: '1', capital: '12345678' });
  await shot('reglages-pct');
  await open();
  await q('symbol').fill('AAPL'); await q('entry').fill('2500000'); await q('stop').fill('2400000');
  await page.locator(`${root} .qty-calc`).click(); await page.waitForTimeout(150);
  check(await q('qty').inputValue() === '1', `${tag} : 1 % de 12 345 678 sur un stop de 100 000 → 1 action (obtenu ${await q('qty').inputValue()})`);
  await q('qty').fill(''); await q('stop').fill('2499990');
  await page.locator(`${root} .qty-calc`).click(); await page.waitForTimeout(150);
  check(await q('qty').inputValue() === '12345', `${tag} : stop à 10 → 12 345 actions (obtenu ${await q('qty').inputValue()})`);
  await overflow(page, `${tag}/saisie-millions`); await shot('saisie-millions');

  // 6. L'ajout fonctionne avec la quantité calculée, puis la fiche affiche l'aide.
  await page.locator(`${root} .q-add`).click(); await page.waitForTimeout(500);
  const t = await page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open('trad-journal');
    r.onsuccess = () => { const g = r.result.transaction('trades').objectStore('trades').getAll(); g.onsuccess = () => res(g.result); };
  }));
  check(t.length === 1 && t[0].qty === 12345, `${tag} : trade enregistré avec la quantité calculée`);
  if (t[0]) {
    await page.goto(URL + '#/trade/' + t[0].id); await page.waitForTimeout(600);
    check(await page.getByText('jamais le montant investi').count() > 0, `${tag} : la fiche du trade explique la quantité`);
    await overflow(page, `${tag}/fiche`);
    await page.getByText('jamais le montant investi').scrollIntoViewIfNeeded(); await shot('fiche');
  }

  // 7. Mobile : clavier ouvert (hauteur réduite), le champ quantité et le bouton restent visibles.
  if (sheet) {
    await open();
    await q('qty').focus();
    await page.setViewportSize({ width: 390, height: 470 }); await page.waitForTimeout(500);
    const box = await page.locator('.sheet .q-qty').boundingBox();
    check(box && box.y >= 0 && box.y + box.height <= 470, `${tag} : clavier ouvert, champ quantité visible`);
    await q('symbol').fill('ES'); await q('entry').fill('5000'); await q('stop').fill('5010');
    await q('stop').focus(); await page.locator('.sheet .qty-calc').click(); await page.waitForTimeout(700);
    const m = await page.locator('.sheet .quick-msg').boundingBox();
    check(m && m.y >= 0 && m.y + m.height <= 470, `${tag} : clavier ouvert, le message d’erreur du calcul reste visible (${m && Math.round(m.y)}→${m && Math.round(m.y + m.height)} / 470 px)`);
    check(await page.evaluate(() => !!document.activeElement?.closest('.q-stop')), `${tag} : toucher la calculette garde le clavier ouvert (focus conservé)`);
    await shot('clavier');
  }
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  await run(browser, 'bureau', { viewport: { width: 1440, height: 900 } }, false);
  await run(browser, 'mobile', { ...devices['iPhone 13'] }, true);
  await browser.close();
  console.log(`\n✔ ${ok.length} vérifications réussies`);
  for (const o of ok) console.log('  ✔ ' + o);
  console.log(`\n${alerts.length ? '✘' : '✔'} ${alerts.length} alerte(s)`);
  for (const a of alerts) console.log('  ✘ ' + a);
  process.exit(alerts.length ? 1 : 0);
})();
