/*
 * Contrôle béton — bibliothèque de setups (parcours dans un vrai navigateur).
 *
 * Lancement :
 *   npm run build
 *   npx vite preview --port 4173      (dans un autre terminal)
 *   node tests/e2e/setups.e2e.cjs     (Playwright et Chromium nécessaires : npx playwright install chromium)
 *
 * Options : LENT=1 ralentit le processeur ×6 (bugs de minutage) ; URL=… pour une autre adresse.
 * Sort en erreur (code 1) à la moindre alerte. Rapport complet, jamais tronqué.
 */
const { chromium } = require('playwright');
// Un clic qui n'aboutit pas (élément hors écran, recouvert) est une alerte : délai court.
const CLICK = { timeout: 4000 };
const fs = require('fs');
const os = require('os');
const path = require('path');

const URL = process.env.URL || 'http://localhost:4173/';
const LENT = process.env.LENT === '1';
const alerts = [];
const ok = [];
const check = (cond, label) => (cond ? ok : alerts).push(label);

/* ---------- Jeux de données ---------- */
const LONG_SANS_ESPACE = 'Cassure_du_plus_haut_de_la_veille_avec_retest_et_volume_superieur';
const LONG_AVEC_ESPACES = 'Rejet de la moyenne mobile vingt périodes après un faux départ sous le plus bas';
function dataset(kind) {
  const trades = []; const defs = [];
  let n = 0;
  const add = (setup, entry, exit, stop, qty = 1) => {
    n++;
    trades.push({ id: 's' + n, date: '2026-11-' + String((n % 27) + 1).padStart(2, '0'), symbol: n % 2 ? 'BTCUSD' : 'NQ', side: 'long', qty, entry, exit, stop, setup, createdAt: n, updatedAt: n });
  };
  if (kind === 'normal') {
    add('Breakout', 100, 120, 90); add('Breakout', 100, 95, 95); add('Breakout', 100, 130, 90); add('breakout', 100, 110, 95);
    add('Pullback', 100, 108, 96); add('Pullback', 100, 97, 96); add('Range', 100, 92, 95); add(undefined, 100, 104, null);
    defs.push({ name: 'Breakout', description: 'Cassure d’un niveau clé avec volume.' }, { name: 'Ouverture US' });
  } else if (kind === 'extreme') {
    add(LONG_SANS_ESPACE, 100, 120, 90, 1e6); add(LONG_AVEC_ESPACES, 100, 50, 99.99, 1e5);
    add(LONG_SANS_ESPACE.toLowerCase(), 100, 101, null);
    for (let i = 0; i < 40; i++) add('Setup numéro ' + i, 100, 100 + (i % 7) - 3, 98);
    defs.push({ name: LONG_AVEC_ESPACES, description: LONG_SANS_ESPACE + ' ' + LONG_AVEC_ESPACES.repeat(4) }, { name: 'Archivé très long ' + LONG_SANS_ESPACE, archived: true });
  }
  return { trades, defs };
}

async function seed(page, kind) {
  await page.goto(URL); await page.waitForTimeout(600);
  const { trades, defs } = dataset(kind);
  await page.evaluate(({ trades, defs }) => new Promise((res, rej) => {
    const r = indexedDB.open('trad-journal');
    r.onsuccess = () => {
      const tx = r.result.transaction(['trades', 'kv'], 'readwrite');
      tx.objectStore('trades').clear(); tx.objectStore('kv').delete('setups');
      for (const t of trades) tx.objectStore('trades').put(t);
      if (defs.length) tx.objectStore('kv').put({ key: 'setups', value: defs });
      tx.oncomplete = res; tx.onerror = rej;
    };
    r.onerror = rej;
  }), { trades, defs });
  await page.reload(); await page.waitForTimeout(500); // Dexie garde un cache : on recharge.
}

/* ---------- Détecteur de débordement (blocs ET textes) ---------- */
// Exemptés : seulement les zones prévues pour défiler (.table-scroll) et les champs de saisie (leur texte défile).
async function overflow(page, where) {
  const found = await page.evaluate(() => {
    const out = [];
    const vw = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > vw + 1) out.push(`la page défile de côté (${document.documentElement.scrollWidth} > ${vw})`);
    const desc = (el) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : ''} « ${(el.textContent || '').trim().slice(0, 40)} »`;
    // Zone prévue pour défiler de côté (overflow-x auto/scroll, ex. onglets du choix de symbole) : son contenu peut dépasser,
    // mais la zone elle-même reste contrôlée.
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
      // Texte qui dépasse de son propre cadre (visible ou coupé en silence).
      const hasText = [...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
      if (hasText && !scrollZone(el) && el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'auto' && cs.overflowX !== 'scroll') {
        if (cs.textOverflow === 'ellipsis') {
          // Points de suspension sur un texte court alors que le parent a encore de la place = bloc mal dimensionné.
          const par = el.parentElement;
          const used = [...par.children].reduce((w, c) => w + c.getBoundingClientRect().width, 0);
          const free = par.clientWidth - used - (parseFloat(getComputedStyle(par).paddingLeft) || 0) - (parseFloat(getComputedStyle(par).paddingRight) || 0);
          if ((el.textContent || '').trim().length <= 18 && free > 24) out.push(`texte court coupé par … alors qu'il reste ${Math.round(free)} px : ${desc(el)}`);
        } else out.push(`texte qui dépasse${cs.overflowX === 'hidden' ? ' (coupé en silence)' : ''} : ${desc(el)}`);
      }
      // Mots cassés : undefined, NaN, null, pluriels faux.
    }
    const txt = document.body.innerText;
    for (const bad of [/\bundefined\b/, /\bNaN\b/, /\bnull\b/, /\b[2-9]\d* trade\b/, /\b[01] trades\b/]) {
      const m = txt.match(bad); if (m) out.push(`texte cassé : « ${m[0]} »`);
    }
    return out;
  });
  found.forEach((f) => alerts.push(`[${where}] ${f}`));
  if (!found.length) ok.push(`[${where}] aucun débordement ni texte cassé`);
}

const read = (page) => page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('trad-journal');
  r.onsuccess = () => {
    const tx = r.result.transaction(['trades', 'kv']);
    const a = tx.objectStore('trades').getAll(); const k = tx.objectStore('kv').get('setups');
    tx.oncomplete = () => res({ setups: a.result.map((t) => t.setup ?? '-').sort(), defs: k.result?.value ?? [] });
  };
}));

async function visitAll(page, tag, kind) {
  await page.goto(URL + '#/reglages'); await page.waitForTimeout(500);
  const sec = page.locator('section', { hasText: 'Mes setups' });
  await overflow(page, `${tag}/${kind}/réglages`);
  if (await sec.locator('.setup-row').count()) {
    await sec.locator('.setup-row').first().click(CLICK); await page.waitForTimeout(150);
    await overflow(page, `${tag}/${kind}/réglages-édition`);
    await sec.getByRole('button', { name: 'Annuler' }).click();
  }
  const arch = sec.getByRole('button', { name: /les archivés/ });
  if (await arch.count()) { await arch.click(); await page.waitForTimeout(150); await overflow(page, `${tag}/${kind}/réglages-archivés`); }
  await page.goto(URL + '#/stats'); await page.waitForTimeout(600);
  await overflow(page, `${tag}/${kind}/stats`);
  if (kind !== 'vide') {
    await page.goto(URL + '#/trade/s1'); await page.waitForTimeout(600);
    await overflow(page, `${tag}/${kind}/détail`);
  }
  await page.goto(URL); await page.waitForTimeout(500);
  await overflow(page, `${tag}/${kind}/journal`);
  if (await page.locator('.fab').isVisible()) {
    await page.locator('.fab').click(); await page.waitForTimeout(500);
    await overflow(page, `${tag}/${kind}/saisie`);
  }
}

async function functional(b) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  if (LENT) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const wait = (ms) => page.waitForTimeout(LENT ? ms * 4 : ms);
  page.on('dialog', (d) => d.accept());
  await seed(page, 'normal');
  await page.goto(URL + '#/reglages'); await wait(500);
  const sec = page.locator('section', { hasText: 'Mes setups' });

  await sec.getByRole('button', { name: /Fusionner dans/ }).click(); await wait(400);
  let r = await read(page);
  check(r.setups.filter((s) => s === 'Breakout').length === 4 && !r.setups.includes('breakout'), 'fusion du doublon « breakout » → « Breakout » (4 trades)');
  check(await sec.locator('.setup-dups').count() === 0, 'le bandeau de doublon disparaît après fusion');

  await sec.getByRole('button', { name: 'Modifier le setup Pullback' }).click();
  await sec.locator('.setup-edit input').fill('Retour moyenne'); await sec.locator('.setup-edit textarea').fill('Sur la MM20');
  await sec.getByRole('button', { name: 'Enregistrer' }).click(); await wait(400);
  r = await read(page);
  check(r.setups.filter((s) => s === 'Retour moyenne').length === 2 && !r.setups.includes('Pullback'), 'renommage : les 2 trades Pullback suivent');
  check(r.defs.some((d) => d.name === 'Retour moyenne' && d.description === 'Sur la MM20') && !r.defs.some((d) => d.name === 'Pullback'), 'renommage : description gardée, ancien nom retiré');

  await sec.getByRole('button', { name: 'Modifier le setup Range' }).click();
  await sec.locator('.setup-edit input').fill(' BREAKOUT '); await sec.getByRole('button', { name: 'Enregistrer' }).click(); await wait(400);
  r = await read(page);
  check(!r.setups.includes('Range') && r.setups.filter((s) => s === 'Breakout').length === 5, 'renommer en un nom existant (autre casse) = fusion');

  await sec.getByRole('button', { name: 'Modifier le setup Ouverture US' }).click();
  await sec.getByRole('button', { name: 'Archiver' }).click(); await wait(300);
  r = await read(page);
  check(r.defs.some((d) => d.name === 'Ouverture US' && d.archived), 'archivage enregistré');

  await sec.getByLabel('Nom du nouveau setup').fill('Range'); await sec.getByRole('button', { name: 'Ajouter' }).click(); await wait(200);
  await sec.getByLabel('Nom du nouveau setup').fill('range'); await sec.getByRole('button', { name: 'Ajouter' }).click(); await wait(300);
  r = await read(page);
  check(r.defs.filter((d) => d.name.toLowerCase() === 'range').length === 1, 'ajout : un doublon écrit autrement est refusé');

  // Clavier : champs de Réglages et feuille de saisie jamais recouverts.
  await page.setViewportSize({ width: 390, height: 470 });
  await sec.getByLabel('Nom du nouveau setup').focus(); await wait(600);
  let box = await sec.getByLabel('Nom du nouveau setup').boundingBox();
  check(box.y >= 0 && box.y + box.height <= 470, `clavier ouvert : champ « Nouveau setup » visible (${Math.round(box.y)}→${Math.round(box.y + box.height)} / 470 px)`);
  await page.setViewportSize({ width: 390, height: 844 });

  await page.goto(URL); await wait(500);
  await page.locator('.fab').click(); await wait(500);
  const chips = await page.locator('.sheet .setup-chips .chip').allInnerTexts();
  check(!chips.includes('Ouverture US') && chips.includes('Retour moyenne'), 'saisie : les puces excluent les setups archivés');
  await page.setViewportSize({ width: 390, height: 470 });
  await page.locator('.sheet .q-setup input').focus(); await wait(900);
  box = await page.locator('.sheet .q-setup input').boundingBox();
  const chipBox = await page.locator('.sheet .q-setup-chips').boundingBox();
  check(box.y >= 0 && box.y + box.height <= 470, `clavier ouvert : champ Setup visible (${Math.round(box.y)}→${Math.round(box.y + box.height)} / 470 px)`);
  check(chipBox.y + chipBox.height <= 471, `clavier ouvert : puces de setup visibles (bas à ${Math.round(chipBox.y + chipBox.height)} / 470 px)`);
  await page.locator('.sheet .setup-chips .chip', { hasText: 'Breakout' }).click(); await wait(200);
  check(await page.locator('.sheet .q-setup input').inputValue() === 'Breakout', 'toucher une puce remplit le setup');
  check(await page.evaluate(() => !!document.activeElement?.closest('.q-setup')), 'toucher une puce garde le clavier ouvert (focus conservé)');
  await page.locator('.sheet .setup-chips .chip', { hasText: 'Breakout' }).click(); await wait(200);
  check(await page.locator('.sheet .q-setup input').inputValue() === '', 'second toucher sur la puce retire le setup');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.sheet .q-symbol input').fill('ES'); await page.locator('.sheet .q-qty input').fill('1'); await page.locator('.sheet .q-entry input').fill('5000');
  await page.locator('.sheet .q-setup input').fill('  retour   MOYENNE '); await page.locator('.sheet .q-add').click(); await wait(500);
  r = await read(page);
  check(r.setups.filter((s) => s === 'Retour moyenne').length === 3 && !r.setups.some((s) => /retour\s+moyenne/i.test(s) && s !== 'Retour moyenne'), 'saisie : « retour MOYENNE » enregistré sous « Retour moyenne »');

  // Détail : saisie libre ramenée à l'orthographe existante en quittant le champ.
  await page.goto(URL + '#/trade/s8'); await wait(600); // s8 : trade sans setup
  const inp = page.locator('input.setup-input');
  await inp.fill('breakout'); await inp.blur(); await wait(800);
  r = await read(page);
  check(r.setups.filter((s) => s === 'Breakout').length === 6 && !r.setups.includes('breakout'), 'détail : « breakout » tapé → « Breakout »');

  // Sauvegarde : export avec setups, import d'une ancienne sauvegarde sans setups.
  await page.goto(URL + '#/reglages'); await wait(500);
  const dl = page.waitForEvent('download'); await page.getByRole('button', { name: /Exporter la sauvegarde/ }).click();
  const json = JSON.parse(fs.readFileSync(await (await dl).path(), 'utf8'));
  check(Array.isArray(json.setups) && json.setups.some((d) => d.name === 'Ouverture US' && d.archived), 'export : la liste des setups est dans la sauvegarde');
  const before = (await read(page)).defs;
  delete json.setups;
  const old = path.join(os.tmpdir(), 'tj-ancienne.json'); fs.writeFileSync(old, JSON.stringify(json));
  page.removeAllListeners('dialog'); page.on('dialog', (d) => d.dismiss()); // Annuler = fusionner
  await page.locator('input[type=file]').setInputFiles(old); await wait(800);
  check(JSON.stringify((await read(page)).defs) === JSON.stringify(before), 'import d’une ancienne sauvegarde (sans setups) : liste conservée');
  page.removeAllListeners('dialog'); page.on('dialog', (d) => d.accept()); // OK = remplacer
  json.setups = [{ name: 'Importé', description: 'x' }]; fs.writeFileSync(old, JSON.stringify(json));
  await page.locator('input[type=file]').setInputFiles(old); await wait(800);
  check(JSON.stringify((await read(page)).defs) === JSON.stringify([{ name: 'Importé', description: 'x' }]), 'import en mode remplacer : la liste de la sauvegarde remplace la locale');
  await ctx.close();
}

(async () => {
  const b = await chromium.launch();
  const errors = [];
  for (const [tag, opts] of [
    ['petit-tel-320', { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true }],
    ['tel-390', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
    ['pc-1360', { viewport: { width: 1360, height: 900 } }],
  ]) {
    for (const kind of ['normal', 'extreme', 'vide']) {
      const ctx = await b.newContext(opts); const page = await ctx.newPage();
      page.on('pageerror', (e) => errors.push(`[${tag}/${kind}] ${e.message}`));
      page.on('console', (m) => m.type() === 'error' && errors.push(`[${tag}/${kind}] console : ${m.text()}`));
      await seed(page, kind);
      try { await visitAll(page, tag, kind); } catch (e) { alerts.push(`[${tag}/${kind}] parcours bloqué : ${e.message.split('\n')[0]}`); }
      await ctx.close();
    }
  }
  await functional(b);
  await b.close();
  errors.forEach((e) => alerts.push('erreur JavaScript ' + e));
  console.log(`\n${LENT ? '(processeur ralenti ×6) ' : ''}${ok.length} vérifications OK :`);
  ok.forEach((l) => console.log('  ✓ ' + l));
  console.log(`\n${alerts.length} alerte(s) :`);
  alerts.forEach((l) => console.log('  ✗ ' + l));
  process.exit(alerts.length ? 1 : 0);
})();
