/*
 * Contrôle béton du 02/12 — saisie des nombres, anciennes sauvegardes, export CSV (vrai navigateur).
 *
 * Lancement :
 *   npm run build
 *   npx vite preview --port 4173      (dans un autre terminal)
 *   node tests/e2e/nombres.e2e.cjs
 *
 * Options : LENT=1 ralentit le processeur ×6 ; URL=… pour une autre adresse ; CAPTURES=dossier pour garder les captures.
 * Vérifie :
 *  - une sortie, un stop, une quantité ou une valeur du point illisible (« 1.234,56 ») ou à 0 n'est jamais enregistré en silence ;
 *  - la sauvegarde du 25/11 (tests/fixtures) s'importe en fusion sans effacer le risque réglé, avec ses captures ;
 *  - les stats regroupent « Pull  back » et « Pull back » ;
 *  - l'export CSV écrit des virgules décimales ;
 *  - aucun débordement, texte cassé (NaN, undefined…) ni erreur JavaScript, au téléphone (320 et 390 px) et sur PC.
 * Sort en erreur (code 1) à la moindre alerte. Rapport complet, jamais tronqué.
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const URL = process.env.URL || 'http://localhost:4173/';
const LENT = process.env.LENT === '1';
const CAPTURES = process.env.CAPTURES;
const V1 = path.join(__dirname, '..', 'fixtures', 'sauvegarde-v1-2026-11-25.json');
const alerts = [];
const ok = [];
const check = (cond, label) => (cond ? ok : alerts).push(label);
let step = '';
const wait = (ms) => new Promise((r) => setTimeout(r, LENT ? ms * 3 : ms));

/* Détecteur de débordement et de texte cassé (même règles que setups.e2e.cjs). */
async function overflow(page, where) {
  const found = await page.evaluate(() => {
    const out = [];
    const vw = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > vw + 1) out.push(`la page défile de côté (${document.documentElement.scrollWidth} > ${vw})`);
    const desc = (el) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : ''} « ${(el.textContent || '').trim().slice(0, 40)} »`;
    const scrollZone = (el) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll') return p;
      }
      return null;
    };
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || el.closest('svg') || el.closest('datalist')) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (['INPUT', 'TEXTAREA', 'SELECT', 'OPTION'].includes(el.tagName)) continue;
      if (cs.position !== 'fixed' && !scrollZone(el) && (r.right > vw + 1 || r.left < -1)) out.push(`sort de l'écran : ${desc(el)} (${Math.round(r.left)}→${Math.round(r.right)} px)`);
      const hasText = [...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
      if (hasText && !scrollZone(el) && el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'auto' && cs.overflowX !== 'scroll') {
        if (cs.textOverflow === 'ellipsis') {
          const par = el.parentElement;
          const used = [...par.children].reduce((w, c) => w + c.getBoundingClientRect().width, 0);
          const free = par.clientWidth - used - (parseFloat(getComputedStyle(par).paddingLeft) || 0) - (parseFloat(getComputedStyle(par).paddingRight) || 0);
          if ((el.textContent || '').trim().length <= 18 && free > 24) out.push(`texte court coupé par … alors qu'il reste ${Math.round(free)} px : ${desc(el)}`);
        } else out.push(`texte qui dépasse${cs.overflowX === 'hidden' ? ' (coupé en silence)' : ''} : ${desc(el)}`);
      }
    }
    const txt = document.body.innerText;
    for (const bad of [/\bundefined\b/, /\bNaN\b/, /\bnull\b/, /Infinity/, /e[+-]\d/, /\b([2-9]|\d{2,}) (trade|leçon|image|capture|setup|contrat|action)\b/, /\b[01] (trades|leçons|images|captures|setups|contrats|actions|ouverts|clôturés|jours|gagnants|perdants)\b/]) {
      const m = txt.match(bad); if (m) out.push(`texte cassé : « ${m[0]} »`);
    }
    return out;
  });
  found.forEach((f) => alerts.push(`[${where}] ${f}`));
  if (!found.length) ok.push(`[${where}] aucun débordement ni texte cassé`);
}

const db = (page) => page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('trad-journal');
  r.onsuccess = () => {
    const tx = r.result.transaction(['trades', 'kv', 'images']);
    const t = tx.objectStore('trades').getAll(); const s = tx.objectStore('kv').get('settings');
    const ins = tx.objectStore('kv').get('instruments'); const im = tx.objectStore('images').count();
    tx.oncomplete = () => res({ trades: t.result, settings: s.result?.value ?? {}, instruments: ins.result?.value ?? {}, images: im.result });
  };
}));

async function reset(page) {
  await page.goto(URL); await wait(500);
  await page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open('trad-journal');
    r.onsuccess = () => {
      const tx = r.result.transaction(['trades', 'kv', 'images', 'lessons'], 'readwrite');
      for (const s of ['trades', 'kv', 'images', 'lessons']) tx.objectStore(s).clear();
      tx.oncomplete = res;
    };
  }));
  await page.reload(); await wait(500); // Dexie garde un cache : on recharge.
}

async function run(browser, tag, ctxOpts) {
  const mobile = !!ctxOpts.isMobile;
  const ctx = await browser.newContext({ ...ctxOpts, acceptDownloads: true });
  // Clavier simulé en réduisant la fenêtre : comme sur un vrai téléphone, la hauteur de l'écran (screen.height) ne change pas.
  if (mobile) await ctx.addInitScript((h) => Object.defineProperty(screen, 'height', { get: () => h }), ctxOpts.viewport.height);
  const page = await ctx.newPage();
  if (LENT) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 6 });
  page.on('pageerror', (e) => alerts.push(`[${tag}] erreur JS : ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') alerts.push(`[${tag}] console : ${m.text()}`); });
  const shot = async (name) => CAPTURES && page.screenshot({ path: path.join(CAPTURES, `${tag}-${name}.png`), fullPage: false });

  await reset(page);

  /* 1. Risque réglé (% du capital, en millions) : doit survivre à l'import d'une vieille sauvegarde. */
  step = '1. Risque réglé (% du capital, en millions)';
  await page.goto(URL + '#/reglages'); await wait(500);
  const risk = page.locator('section.card', { has: page.getByRole('heading', { name: 'Risque par trade' }) });
  await risk.getByRole('radio', { name: '% du capital' }).click();
  await risk.locator('input').first().fill('1');
  await risk.getByLabel(/Capital/).fill('1.234,56');
  check(await risk.getByLabel(/Capital/).getAttribute('aria-invalid') === 'true', `[${tag}] capital « 1.234,56 » signalé en rouge`);
  await risk.getByRole('button', { name: 'Enregistrer' }).click(); await wait(300);
  check((await db(page)).settings.capital == null, `[${tag}] capital illisible non enregistré`);
  await risk.getByLabel(/Capital/).fill('2 500 000');
  await risk.getByRole('button', { name: 'Enregistrer' }).click(); await wait(300);
  check((await db(page)).settings.capital === 2_500_000, `[${tag}] capital « 2 500 000 » enregistré`);

  /* 2. Préférences : valeur du point à 0 refusée. */
  step = '2. Préférences : valeur du point à 0 refusé';
  const pref = page.locator('section.card', { has: page.getByRole('heading', { name: 'Préférences' }) });
  await pref.getByLabel('Valeur du point par défaut').fill('0');
  await pref.getByRole('button', { name: 'Enregistrer' }).click(); await wait(300);
  check(((await db(page)).settings.defaultMultiplier ?? 1) === 1, `[${tag}] valeur du point par défaut à 0 refusée`);
  check(await pref.getByRole('alert').isVisible(), `[${tag}] message sous les préférences`);
  await pref.getByLabel('Valeur du point par défaut').fill('1');

  /* 3. Import en fusion de la sauvegarde du 25/11. */
  step = '3. Import en fusion de la sauvegarde du 25/';
  page.removeAllListeners('dialog'); page.on('dialog', (d) => d.dismiss()); // Annuler = fusionner
  await page.locator('input[type=file]').setInputFiles(V1); await wait(1000);
  let s = await db(page);
  check(s.trades.length === 4, `[${tag}] import : 4 trades (obtenu ${s.trades.length})`);
  check(s.images === 1, `[${tag}] import : la capture est reprise`);
  const toastTxt = await page.locator('.toaster').innerText().catch(() => '');
  check(/4 trades, 1 leçon, 1 image\./.test(toastTxt), `[${tag}] message d’import au bon pluriel (obtenu « ${toastTxt.trim()} »)`);
  check(s.settings.capital === 2_500_000 && s.settings.riskMode === 'pct', `[${tag}] import en fusion : risque et capital gardés (obtenu ${JSON.stringify(s.settings)})`);
  await overflow(page, `${tag}/réglages après import`);

  /* 4. Instruments : des frais illisibles ne doivent pas effacer les frais existants. */
  step = '4. Instruments : des frais illisibles ne do';
  await page.reload(); await wait(500);
  const presets = page.locator('.presets');
  await presets.getByRole('button', { name: /^ES ×50/ }).click(); await wait(300);
  await page.getByLabel('Frais fixes ES').fill('2,5'); await page.getByLabel('Frais fixes ES').blur(); await wait(300);
  await page.getByLabel('Frais fixes ES').fill('2.5,0'); await page.getByLabel('Frais fixes ES').blur(); await wait(300);
  check((await db(page)).instruments.ES?.fees === 2.5, `[${tag}] frais illisibles : les frais de ES restent à 2,5`);
  check(await page.getByLabel('Frais fixes ES').getAttribute('aria-invalid') === 'true', `[${tag}] frais illisibles signalés en rouge`);
  await page.getByLabel('Valeur du point ES').fill('0'); await page.getByLabel('Valeur du point ES').blur(); await wait(300);
  check((await db(page)).instruments.ES?.multiplier === 50, `[${tag}] valeur du point ES à 0 refusée`);
  await presets.getByRole('button', { name: /^ES ×50/ }).click(); await wait(300); // retire ES

  /* 5. Saisie rapide : sortie ou stop illisible → refus, pas de trade « ouvert » en silence. */
  step = '5. Saisie rapide : sortie ou stop illisible';
  await page.goto(URL + '#/'); await wait(500);
  if (mobile) { await page.getByRole('button', { name: 'Ajouter un trade' }).click(); await wait(400); }
  const form = page.getByRole('form', { name: 'Ajout rapide d’un trade' }).last();
  const sym = form.locator('.q-symbol input');
  await sym.fill('AAPL'); // (pas d'Échap : il fermerait la feuille mobile)
  await form.locator('.q-qty input').fill('1 000 000');
  await form.locator('.q-entry input').fill('100');
  await form.locator('.q-exit input').fill('1.234,5');
  check(await form.locator('.q-exit input').getAttribute('aria-invalid') === 'true', `[${tag}] sortie « 1.234,5 » signalée en rouge pendant la frappe`);
  await form.getByRole('button', { name: 'Ajouter' }).click(); await wait(400);
  check((await db(page)).trades.length === 4, `[${tag}] sortie illisible : aucun trade ajouté`);
  check(/Prix de sortie invalide/.test(await form.locator('.quick-msg').innerText().catch(() => '')), `[${tag}] message « Prix de sortie invalide »`);
  await shot('saisie-sortie-invalide');
  await form.locator('.q-exit input').fill('1234,5');
  await form.locator('.q-stop input').fill('99,5x');
  await form.getByRole('button', { name: 'Ajouter' }).click(); await wait(400);
  check((await db(page)).trades.length === 4, `[${tag}] stop illisible : aucun trade ajouté`);
  await form.locator('.q-stop input').fill('99,5');
  await form.getByRole('button', { name: 'Ajouter' }).click(); await wait(600);
  s = await db(page);
  const added = s.trades.find((t) => t.symbol === 'AAPL' && t.qty === 1_000_000);
  check(added && added.exit === 1234.5 && added.stop === 99.5, `[${tag}] trade valide ajouté (sortie 1 234,5, stop 99,5, 1 000 000 actions)`);

  /* 6. Fiche du trade : quantité à 0, valeur du point illisible → rien d'enregistré, message visible. */
  step = '6. Fiche du trade : quantité à 0, valeur du';
  await page.goto(URL + '#/trade/' + added.id); await wait(700);
  await overflow(page, `${tag}/fiche en millions`);
  const qty = page.getByLabel('Actions', { exact: true });
  await qty.fill('0'); await wait(800);
  check((await db(page)).trades.find((t) => t.id === added.id).qty === 1_000_000, `[${tag}] fiche : quantité 0 non enregistrée`);
  check(/plus grand que 0/.test(await page.locator('.field-err').first().innerText().catch(() => '')), `[${tag}] fiche : message sous la quantité`);
  await shot('fiche-quantite-zero');
  await overflow(page, `${tag}/fiche avec message d'erreur`);
  await qty.fill('2 000 000'); await wait(800);
  check((await db(page)).trades.find((t) => t.id === added.id).qty === 2_000_000, `[${tag}] fiche : quantité 2 000 000 enregistrée`);
  const mult = page.getByLabel('Valeur du point', { exact: true });
  await mult.fill('1.5,0'); await wait(800);
  check(((await db(page)).trades.find((t) => t.id === added.id).multiplier ?? 1) === 1, `[${tag}] fiche : valeur du point illisible non enregistrée`);
  check(await mult.getAttribute('aria-invalid') === 'true', `[${tag}] fiche : valeur du point illisible en rouge`);
  await mult.fill('1');
  const exit = page.getByLabel('Sortie', { exact: true });
  await exit.fill('12abc'); await wait(800);
  check((await db(page)).trades.find((t) => t.id === added.id).exit === 1234.5, `[${tag}] fiche : sortie « 12abc » non enregistrée (avant : 12)`);
  await exit.fill('1234,5'); await wait(800);
  // Clavier mobile : le champ et son message restent visibles au-dessus du clavier (≈ 45 % de l'écran).
  if (mobile) {
    // Clavier ouvert simulé comme dans taille.e2e.cjs : la zone visible passe à ~55 % de la hauteur.
    const { width, height } = ctxOpts.viewport;
    const kb = Math.round(height * 0.55);
    await qty.focus(); await page.setViewportSize({ width, height: kb });
    await wait(400);
    check(await page.evaluate(() => document.documentElement.classList.contains('kb-open')), `[${tag}] fiche : l'app détecte le clavier ouvert (barre du bas masquée)`);
    await qty.fill('0'); await wait(400);
    const box = await page.locator('.field-err').first().boundingBox();
    const inBox = await qty.boundingBox();
    check(inBox && inBox.y >= 0 && box && box.y + box.height <= kb, `[${tag}] fiche : champ et message d'erreur visibles au-dessus du clavier (${box && Math.round(box.y + box.height)} / ${kb} px)`);
    // Visible ne suffit pas : rien ne doit le recouvrir (bouton « + », barre du bas, bandeau).
    const covered = await page.evaluate(() => {
      const out = [];
      for (const el of [document.activeElement, document.querySelector('.field-err')]) {
        const r = el.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (!top || !(el === top || el.contains(top))) out.push(`${el.className || el.tagName} recouvert par ${top ? top.className || top.tagName : 'rien'}`);
      }
      return out;
    });
    check(!covered.length, `[${tag}] fiche : champ et message non recouverts${covered.length ? ' — ' + covered.join(', ') : ''}`);
    await shot('fiche-clavier-erreur');
    await qty.fill('2 000 000'); await wait(800);
    await page.setViewportSize({ width, height });
  }

  /* 7. Stats : « Pull  back » et « Pull back » réunis ; pas de NaN avec des millions. */
  step = '7. Stats : « Pull  back » et « Pull back » ';
  await page.goto(URL + '#/stats'); await wait(800);
  const txt = await page.locator('body').innerText();
  check(!/Pull {2}back/.test(txt), `[${tag}] stats : un seul « Pull back »`);
  await overflow(page, `${tag}/stats`);
  await page.goto(URL + '#/'); await wait(600);
  await overflow(page, `${tag}/journal`);
  await page.goto(URL + '#/lecons'); await wait(500);
  await overflow(page, `${tag}/leçons`);

  /* 8. Export CSV : virgules décimales. */
  step = '8. Export CSV : virgules décimales.';
  if (!mobile) {
    await page.goto(URL + '#/reglages'); await wait(500);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Exporter en CSV/ }).click()]);
    const csv = fs.readFileSync(await dl.path(), 'utf8');
    const row = csv.split('\n').find((l) => l.includes(';BTCUSDT;'));
    check(!!row && row.includes(';0,5;'), `[${tag}] CSV : quantité 0,5 avec virgule (ligne : ${row})`);
    check(row && row.split(';').includes('1500'), `[${tag}] CSV : P&L BTC 1500 (ligne : ${row})`);
    const aapl = csv.split('\n').find((l) => l.includes(';AAPL;') && l.includes('1234,5'));
    check(!!aapl && !/\d\.\d/.test(aapl), `[${tag}] CSV : aucun point décimal (ligne : ${aapl})`);
  }
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  for (const [tag, opts] of [
    ['petit-tel-320', { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true }],
    ['tel-390', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
    ['pc-1360', { viewport: { width: 1360, height: 900 } }],
  ]) {
    try { await run(browser, tag + (LENT ? '-lent' : ''), opts); } catch (e) { alerts.push(`[${tag}] arrêt du test à l’étape « ${step} » : ${e.message.split('\n')[0]}`); }
  }
  await browser.close();
  console.log(`\n${ok.length} vérifications OK :`);
  ok.forEach((l) => console.log('  ✔ ' + l));
  console.log(`\n${alerts.length} alerte(s) :`);
  alerts.forEach((l) => console.log('  ✗ ' + l));
  process.exit(alerts.length ? 1 : 0);
})();
