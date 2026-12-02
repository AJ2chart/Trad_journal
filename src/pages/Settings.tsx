import { useEffect, useState } from 'react';
import { db, exportBackup, importBackup, saveSettings } from '../db';
import { csvCell } from '../backup';
import { riskBudget, tradePnl, type RiskMode } from '../calc';
import { badNum, fmtMoney, numText, parseNum, plural, useSettings } from '../format';
import { toast } from '../components/ui';
import Icon from '../components/Icon';
import { FUTURES_PRESETS, deleteInstrument, saveInstrument, useInstruments, type Instrument } from '../instruments';
import SetupsSection from '../components/SetupsSection';
import { CATEGORIES, categoryOf, type Category } from '../catalog';

function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}


export default function SettingsPage() {
  const settings = useSettings();
  const [currency, setCurrency] = useState(settings.currency);
  const [fees, setFees] = useState(numText(settings.defaultFees));
  const [feePct, setFeePct] = useState(numText(settings.defaultFeePct));
  const [mult, setMult] = useState(numText(settings.defaultMultiplier));
  const [msg, setMsg] = useState('');
  const [usage, setUsage] = useState('');
  useEffect(() => { if (msg) { toast(msg); setMsg(''); } }, [msg]);

  useEffect(() => {
    setCurrency(settings.currency);
    setFees(numText(settings.defaultFees));
    setFeePct(numText(settings.defaultFeePct));
    setMult(numText(settings.defaultMultiplier));
  }, [settings.currency, settings.defaultFees, settings.defaultFeePct, settings.defaultMultiplier]);

  useEffect(() => {
    navigator.storage?.estimate?.().then((e) => {
      if (e.usage != null) setUsage(`${(e.usage / 1e6).toFixed(1).replace('.', ',')} Mo utilisés`);
    });
  }, []);

  // Champs illisibles ou absurdes refusés : une valeur du point à 0 donnait un P&L nul en silence.
  const prefErr = badNum(fees) || badNum(feePct) ? 'Frais : nombre illisible.'
    : badNum(mult) || (parseNum(mult) ?? 1) <= 0 ? 'La valeur du point doit être un nombre plus grand que 0.'
    : (parseNum(fees) ?? 0) < 0 || (parseNum(feePct) ?? 0) < 0 ? 'Les frais ne peuvent pas être négatifs.' : '';

  async function save() {
    if (prefErr) { toast(prefErr); return; }
    await saveSettings({ ...settings, currency: currency.trim() || '€', defaultFees: parseNum(fees) ?? 0, defaultFeePct: parseNum(feePct) ?? 0, defaultMultiplier: parseNum(mult) ?? 1 });
    setMsg('Réglages enregistrés.');
  }

  async function doExport() {
    download(await exportBackup(), `trad-journal-${new Date().toISOString().slice(0, 10)}.json`);
    setMsg('Sauvegarde téléchargée.');
  }

  async function doCsv() {
    const trades = await db.trades.orderBy('date').toArray();
    const cols = ['date', 'time', 'symbol', 'side', 'qty', 'entry', 'exit', 'stop', 'target', 'fees', 'feePct', 'multiplier', 'pnl', 'setup', 'followedPlan', 'rating', 'emotions', 'mistakes', 'reasonEntry', 'reasonExit', 'notes'];
    const lines = trades.map((t) => cols.map((c) => {
      if (c === 'pnl') { const p = tradePnl(t); return csvCell(p == null ? null : Math.round(p * 100) / 100); }
      const v = (t as unknown as Record<string, unknown>)[c];
      return csvCell(Array.isArray(v) ? v.join(', ') : v);
    }).join(';'));
    download(new Blob(['﻿' + [cols.join(';'), ...lines].join('\n')], { type: 'text/csv' }), 'trades.csv');
  }

  async function doImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const replace = confirm('Remplacer toutes les données actuelles par cette sauvegarde ?\n\nOK = remplacer · Annuler = fusionner');
    try {
      const r = await importBackup(file, replace ? 'replace' : 'merge');
      setMsg(`Import terminé : ${plural(r.trades, 'trade')}, ${plural(r.lessons, 'leçon')}, ${plural(r.images, 'image')}.`);
    } catch (err) {
      setMsg(`Échec de l’import : ${(err as Error).message}`);
    }
  }

  async function wipe() {
    if (!confirm('Effacer TOUS les trades, images et leçons de cet appareil ?')) return;
    if (!confirm('Vraiment ? Cette action est définitive (pense à exporter avant).')) return;
    await Promise.all([db.trades.clear(), db.images.clear(), db.lessons.clear()]);
    setMsg('Données effacées.');
  }

  return (
    <div className="page narrow">
      <header className="page-head">
        <div>
          <span className="eyebrow">Réglages</span>
          <h1>Ton <span className="grad-text">poste de travail.</span></h1>
        </div>
      </header>
      <section className="card">
        <h2><Icon name="settings" size={17} /> Préférences</h2>
        <div className="fields">
          <label className="field"><span>Devise</span><input value={currency} onChange={(e) => setCurrency(e.target.value)} /></label>
          <label className="field"><span>Frais fixes par trade</span><input inputMode="decimal" value={fees} onChange={(e) => setFees(e.target.value)} aria-invalid={badNum(fees) || (parseNum(fees) ?? 0) < 0 || undefined} /></label>
          <label className="field"><span>Frais en % (entrée + sortie)</span><input inputMode="decimal" value={feePct} onChange={(e) => setFeePct(e.target.value)} placeholder="ex. 0,1" aria-invalid={badNum(feePct) || (parseNum(feePct) ?? 0) < 0 || undefined} /></label>
          <label className="field"><span>Valeur du point par défaut</span><input inputMode="decimal" value={mult} onChange={(e) => setMult(e.target.value)} aria-invalid={badNum(mult) || (parseNum(mult) ?? 1) <= 0 || undefined} /></label>
        </div>
        {prefErr && <p className="field-err" role="alert">{prefErr}</p>}
        <p className="muted small">Valeur du point : 1 pour les actions et la crypto. Pour un future (ex. 5 € par point sur le mini-DAX), indique 5. Frais en % : appliqués au montant échangé à l’entrée et à la sortie (ex. 0,1 % sur Binance en taker). Le P&amp;L = (sortie − entrée) × quantité × valeur du point − frais.</p>
        <button className="btn primary" onClick={save}>Enregistrer</button>
      </section>

      <RiskSection />

      <SetupsSection />

      <InstrumentsSection currency={settings.currency} />

      <section className="card">
        <h2><Icon name="download" size={17} /> Sauvegarde</h2>
        <p className="muted small">Tes données restent sur cet appareil{usage ? ` (${usage})` : ''}. Exporte régulièrement une sauvegarde : elle contient aussi les captures.</p>
        <div className="row wrap">
          <button className="btn primary" onClick={doExport}>Exporter la sauvegarde (.json)</button>
          <label className="btn">Importer une sauvegarde<input type="file" accept="application/json,.json" hidden onChange={doImport} /></label>
          <button className="btn" onClick={doCsv}>Exporter en CSV (Excel)</button>
        </div>
      </section>

      <section className="card">
        <h2><Icon name="trash" size={17} /> Zone dangereuse</h2>
        <button className="btn danger" onClick={wipe}>Effacer toutes les données</button>
      </section>

    </div>
  );
}

/** Risque par trade, utilisé par le bouton « Calculer » de la saisie rapide. */
function RiskSection() {
  const settings = useSettings();
  const [mode, setMode] = useState<RiskMode>(settings.riskMode ?? 'amount');
  const [value, setValue] = useState(settings.riskValue ? numText(settings.riskValue) : '');
  const [capital, setCapital] = useState(settings.capital ? numText(settings.capital) : '');

  useEffect(() => {
    setMode(settings.riskMode ?? 'amount');
    setValue(settings.riskValue ? numText(settings.riskValue) : '');
    setCapital(settings.capital ? numText(settings.capital) : '');
  }, [settings.riskMode, settings.riskValue, settings.capital]);

  const v = parseNum(value);
  const cap = parseNum(capital);
  const budget = riskBudget({ riskMode: mode, riskValue: v ?? 0, capital: cap ?? 0 });
  const invalid = value.trim() !== '' && (v == null || v <= 0 || (mode === 'pct' && v > 100));
  // Capital illisible (« 1.234,56 ») : refusé au lieu d'être effacé en silence.
  const capInvalid = mode === 'pct' && capital.trim() !== '' && (cap == null || cap <= 0);

  async function save() {
    if (invalid) { toast(mode === 'pct' ? 'Le risque doit être un pourcentage entre 0 et 100.' : 'Le risque doit être un montant positif.'); return; }
    if (capInvalid) { toast('Le capital doit être un montant positif.'); return; }
    await saveSettings({ ...settings, riskMode: mode, riskValue: v ?? undefined, capital: cap != null && cap > 0 ? cap : undefined });
    toast('Risque par trade enregistré.');
  }

  return (
    <section className="card">
      <h2><Icon name="shield" size={17} /> Risque par trade</h2>
      <p className="muted small">Sert à la petite calculette du champ quantité, dans la saisie : l’app remplit la quantité pour que la perte au stop corresponde à ton risque. Quantité = risque ÷ (écart entrée–stop × valeur du point), arrondie vers le bas pour ne jamais dépasser ce risque. C’est toi qui fixes le chiffre.</p>
      <div className="seg risk-mode" role="radiogroup" aria-label="Type de risque">
        <button type="button" role="radio" aria-checked={mode === 'amount'} className={mode === 'amount' ? 'on' : ''} onClick={() => setMode('amount')}>Montant fixe</button>
        <button type="button" role="radio" aria-checked={mode === 'pct'} className={mode === 'pct' ? 'on' : ''} onClick={() => setMode('pct')}>% du capital</button>
      </div>
      <div className="fields">
        <label className="field"><span>{mode === 'pct' ? 'Risque (% du capital)' : `Risque (${settings.currency})`}</span>
          <input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder={mode === 'pct' ? 'en %' : 'montant'} aria-invalid={invalid || undefined} /></label>
        {mode === 'pct' && <label className="field"><span>Capital ({settings.currency})</span>
          <input inputMode="decimal" value={capital} onChange={(e) => setCapital(e.target.value)} placeholder="montant du compte" aria-invalid={capInvalid || undefined} /></label>}
      </div>
      <p className="muted small risk-sum">{invalid
        ? (mode === 'pct' ? 'Indique un pourcentage entre 0 et 100.' : 'Indique un montant positif.')
        : capInvalid ? 'Indique un capital positif (ex. 25 000 ou 25000,50).'
        : budget != null
          ? <>Risque par trade : <strong className="mono">{fmtMoney(budget, settings.currency, false)}</strong></>
          : mode === 'pct' ? 'Indique ton capital et un pourcentage.' : 'Pas encore réglé : la calculette te le rappellera.'}</p>
      <button className="btn primary" onClick={save}>Enregistrer</button>
    </section>
  );
}

function InstrumentsSection({ currency }: { currency: string }) {
  const instruments = useInstruments();
  const [sym, setSym] = useState('');
  const [mult, setMult] = useState('');
  const rows = Object.entries(instruments).sort(([a], [b]) => a.localeCompare(b));

  async function add() {
    const m = parseNum(mult);
    if (!sym.trim()) { toast('Indique un symbole.'); return; }
    if (m == null || m <= 0) { toast('La valeur du point doit être un nombre plus grand que 0.'); return; }
    await saveInstrument(sym, { multiplier: m });
    setSym(''); setMult('');
  }

  return (
    <section className="card">
      <h2><Icon name="target" size={17} /> Instruments</h2>
      <p className="muted small">
        Valeur du point et frais retenus par symbole, appliqués automatiquement à la saisie.
        Actions et crypto : rien à faire (valeur du point = 1). Futures : ajoute tes contrats ci-dessous.
        La valeur du point se modifie aussi depuis le détail d’un trade, et l’appli la retient pour ce symbole.
      </p>
      {rows.length > 0 && (
        <div className="table-scroll">
          <table className="instruments">
            <thead><tr><th>Symbole</th><th>Catégorie</th><th>Valeur du point</th><th>Frais fixes ({currency})</th><th>Frais %</th><th /></tr></thead>
            <tbody>
              {rows.map(([s, i]) => <InstrumentRow key={s} symbol={s} inst={i} />)}
            </tbody>
          </table>
        </div>
      )}
      <div className="row" style={{ marginTop: 10 }}>
        <input value={sym} onChange={(e) => setSym(e.target.value.toUpperCase())} placeholder="Symbole (ex. MNQ)" />
        <input value={mult} onChange={(e) => setMult(e.target.value)} inputMode="decimal" placeholder="Valeur du point" onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button className="btn" onClick={add}>Ajouter</button>
      </div>
      <h3>Futures courants</h3>
      <div className="presets">
        {FUTURES_PRESETS.map((p) => (
          <button key={p.symbol} className={instruments[p.symbol] ? 'chip on' : 'chip'} title={`${p.label} : ${p.multiplier} ${p.currency} par point`}
            onClick={() => instruments[p.symbol] ? deleteInstrument(p.symbol) : saveInstrument(p.symbol, { multiplier: p.multiplier, label: p.label, category: 'futures' })}>
            {p.symbol} <span className="muted">×{numText(p.multiplier)} {p.currency}</span>
          </button>
        ))}
      </div>
      <p className="muted small">
        Clique pour ajouter ou retirer. Attention : les contrats US sont en dollars. Si ta devise est l’euro,
        le P&amp;L de ces trades sera exprimé en dollars, sans conversion.
      </p>
    </section>
  );
}

function InstrumentRow({ symbol, inst }: { symbol: string; inst: Instrument }) {
  const num = (k: 'multiplier' | 'fees' | 'feePct') => ({
    defaultValue: inst[k] == null ? '' : numText(inst[k]),
    inputMode: 'decimal' as const,
    onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
      const v = parseNum(e.target.value);
      // Saisie illisible ou valeur du point ≤ 0 : rien n'est enregistré (avant, des frais illisibles étaient effacés).
      const bad = badNum(e.target.value) || (k === 'multiplier' && (v == null || v <= 0)) || (v != null && v < 0);
      if (bad) { e.target.setAttribute('aria-invalid', 'true'); toast(`${symbol} : nombre invalide, non enregistré.`); return; }
      e.target.removeAttribute('aria-invalid');
      void saveInstrument(symbol, { [k]: v ?? undefined });
    },
  });
  return (
    <tr>
      <td title={inst.label}>{symbol}</td>
      <td>
        <select value={inst.category ?? categoryOf(symbol)} aria-label={`Catégorie ${symbol}`}
          onChange={(e) => void saveInstrument(symbol, { category: e.target.value as Category })}>
          {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
      </td>
      <td><input {...num('multiplier')} aria-label={`Valeur du point ${symbol}`} /></td>
      <td><input {...num('fees')} placeholder="—" aria-label={`Frais fixes ${symbol}`} /></td>
      <td><input {...num('feePct')} placeholder="—" aria-label={`Frais % ${symbol}`} /></td>
      <td><button className="btn ghost small" onClick={() => deleteInstrument(symbol)} aria-label={`Retirer ${symbol}`}>✕</button></td>
    </tr>
  );
}
