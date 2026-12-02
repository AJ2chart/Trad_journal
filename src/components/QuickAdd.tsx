import { useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { db, uid } from '../db';
import { badNum, fmtMoney, fmtNum, numText, parseNum, today, useSettings } from '../format';
import { positionSize, riskBudget } from '../calc';
import { defaultsFor, saveInstrument, useInstruments } from '../instruments';
import { categoryOf, categoryLabel, qtyUnit } from '../catalog';
import type { Side, Trade } from '../types';
import Icon from './Icon';
import SymbolPicker from './SymbolPicker';
import SetupChips from './SetupChips';
import { useSetupLibrary } from '../setupStore';
import { activeSetups, canonicalSetup } from '../setups';
import { toast } from './ui';

const EMPTY = { symbol: '', qty: '', entry: '', exit: '', stop: '', setup: '' };
type Key = keyof typeof EMPTY;
/** Ordre de passage au champ suivant avec la touche « Suivant » du clavier mobile. */
const ORDER: Key[] = ['symbol', 'qty', 'entry', 'exit', 'stop', 'setup'];

export default function QuickAdd({ variant = 'bar', onDone, autoFocus }: { variant?: 'bar' | 'sheet'; onDone?: () => void; autoFocus?: boolean }) {
  const settings = useSettings();
  const instruments = useInstruments();
  const library = useSetupLibrary();
  const [date, setDate] = useState(today());
  const [side, setSide] = useState<Side>('long');
  const [f, setF] = useState(EMPTY);
  const [error, setError] = useState('');
  /** Message après un calcul de quantité réussi (effacé dès qu'on modifie un champ). */
  const [note, setNote] = useState('');
  const qtyId = useId();
  const msgRef = useRef<HTMLParagraphElement>(null);
  /** Feuille mobile : garde le message du calcul visible au-dessus du clavier. */
  const showMsg = () => { if (stepMode) setTimeout(() => msgRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 50); };
  const [flash, setFlash] = useState(false);
  const refs = useRef<Partial<Record<Key, HTMLInputElement | null>>>({});
  const formRef = useRef<HTMLFormElement>(null);
  // Puces de setup (feuille mobile) : gardées visibles au-dessus du clavier quand le champ Setup a le focus.
  const chipsRef = useRef<HTMLDivElement>(null);

  // Sur ordinateur, Entrée ajoute le trade depuis n'importe quel champ.
  // Dans la feuille mobile, Entrée (« Suivant ») passe au champ suivant ; le dernier valide.
  const stepMode = variant === 'sheet';

  const setups = useMemo(() => activeSetups(library), [library]);
  const d = f.symbol.trim() ? defaultsFor(f.symbol, instruments, settings) : null;
  const cat = f.symbol.trim() ? categoryOf(f.symbol, instruments) : null;
  const unit = qtyUnit(f.symbol, instruments);
  const budget = riskBudget(settings);

  const set = (k: Key) => (e: React.ChangeEvent<HTMLInputElement>) => { setNote(''); setF((p) => ({ ...p, [k]: e.target.value })); };

  /** Remplit la quantité à partir de l'entrée, du stop, du sens et du risque réglé. */
  function calcQty() {
    const r = positionSize({
      side, entry: parseNum(f.entry), stop: parseNum(f.stop),
      multiplier: d?.multiplier ?? settings.defaultMultiplier, risk: budget, whole: unit.whole,
    });
    showMsg();
    if (!r.ok) { setNote(''); setError(r.reason); return; }
    setError('');
    setF((p) => ({ ...p, qty: numText(r.qty) }));
    setNote(`Quantité calculée : ${fmtNum(r.qty)} ${unit.unit(r.qty)}, perte au stop ${fmtMoney(r.risk, settings.currency, false)} (risque réglé ${fmtMoney(budget!, settings.currency, false)}).`);
  }
  const focusNext = (k: Key) => {
    const next = ORDER[ORDER.indexOf(k) + 1];
    if (next) refs.current[next]?.focus();
    else formRef.current?.requestSubmit();
  };
  const field = (k: Key) => ({
    ref: (el: HTMLInputElement | null) => { refs.current[k] = el; },
    value: f[k],
    onChange: set(k),
    'aria-invalid': (k !== 'symbol' && k !== 'setup' && badNum(f[k])) || undefined,
    enterKeyHint: (stepMode ? (k === 'setup' ? 'done' : 'next') : 'enter') as React.InputHTMLAttributes<HTMLInputElement>['enterKeyHint'],
    onKeyDown: stepMode ? (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') { e.preventDefault(); focusNext(k); }
    } : undefined,
  });

  async function add(e?: FormEvent) {
    e?.preventDefault();
    const qty = parseNum(f.qty);
    const entry = parseNum(f.entry);
    if (!f.symbol.trim()) { setError('Indique un symbole'); refs.current.symbol?.focus(); return; }
    if (qty == null || qty <= 0) {
      setError(f.qty.trim() ? 'Quantité invalide' : 'Indique la quantité, ou touche la calculette pour la calculer depuis ton risque');
      refs.current.qty?.focus(); return;
    }
    if (entry == null) { setError('Prix d’entrée invalide'); refs.current.entry?.focus(); return; }
    // Une sortie ou un stop illisible ne doit pas donner en silence un trade « ouvert » ou sans stop.
    if (badNum(f.exit)) { setError('Prix de sortie invalide (laisse vide si le trade est encore ouvert)'); refs.current.exit?.focus(); return; }
    if (badNum(f.stop)) { setError('Stop invalide (laisse vide s’il n’y en a pas)'); refs.current.stop?.focus(); return; }
    const symbol = f.symbol.trim().toUpperCase();
    const def = defaultsFor(symbol, instruments, settings);
    const now = Date.now();
    const trade: Trade = {
      id: uid(), date, symbol, side, qty, entry,
      exit: parseNum(f.exit), stop: parseNum(f.stop), setup: canonicalSetup(f.setup, library.map((e) => e.name)),
      fees: def.fees || undefined, feePct: def.feePct || undefined,
      multiplier: def.multiplier !== 1 ? def.multiplier : undefined,
      createdAt: now, updatedAt: now,
    };
    setError('');
    setNote('');
    setF((p) => ({ ...EMPTY, setup: p.setup }));
    setFlash((v) => !v);
    // Le focus reste dans le même champ (pas de remontage) : le clavier ne se ferme pas.
    if (!stepMode) refs.current.symbol?.focus();
    await db.trades.add(trade);
    // Mémorise la catégorie devinée pour les symboles nouveaux.
    if (!instruments[symbol] && categoryOf(symbol) === 'futures') void saveInstrument(symbol, { category: 'futures' });
    toast(`${trade.symbol} ajouté`, `/trade/${trade.id}`, 'Détails');
    onDone?.();
  }

  return (
    <form ref={formRef} className={`quick quick-${variant}`} onSubmit={add} aria-label="Ajout rapide d’un trade">
      <div className="quick-head">
        <span className="quick-title"><Icon name="zap" size={15} /> Nouveau trade</span>
        <span className="kbd-hint"><kbd>↵</kbd> pour ajouter</span>
      </div>
      <div className={`quick-grid ${flash ? 'flash-a' : 'flash-b'}`}>
        <div className="qf q-symbol">
          <span>Symbole</span>
          <SymbolPicker
            ref={(el) => { refs.current.symbol = el; }}
            value={f.symbol}
            onChange={(v) => setF((p) => ({ ...p, symbol: v }))}
            onPick={() => refs.current.qty?.focus()}
            onEnter={stepMode ? () => focusNext('symbol') : () => formRef.current?.requestSubmit()}
            enterKeyHint={stepMode ? 'next' : 'enter'}
            placeholder="BTCUSDT"
            autoFocus={autoFocus}
          />
        </div>
        <div className="qf q-side">
          <span>Sens</span>
          <div className={`side-switch ${side}`} role="radiogroup" aria-label="Sens">
            <button type="button" role="radio" aria-checked={side === 'long'} onMouseDown={(e) => e.preventDefault()} onClick={() => setSide('long')}>Long</button>
            <button type="button" role="radio" aria-checked={side === 'short'} onMouseDown={(e) => e.preventDefault()} onClick={() => setSide('short')}>Short</button>
            <i aria-hidden />
          </div>
        </div>
        <div className="qf q-qty">
          <label htmlFor={qtyId}>{unit.label}</label>
          <div className="qty-wrap">
            <input id={qtyId} {...field('qty')} inputMode="decimal" placeholder="1" autoComplete="off" />
            <button type="button" className="qty-calc" onMouseDown={(e) => e.preventDefault()} onClick={calcQty}
              aria-label="Calculer la quantité depuis le risque" title="Calculer depuis ton risque (entrée, stop, sens)">
              <Icon name="calc" size={16} />
            </button>
          </div>
        </div>
        <label className="qf q-entry"><span>Entrée</span><input {...field('entry')} inputMode="decimal" placeholder="prix" autoComplete="off" /></label>
        <label className="qf q-exit"><span>Sortie</span><input {...field('exit')} inputMode="decimal" placeholder="ouvert" autoComplete="off" /></label>
        <label className="qf q-stop"><span>Stop</span><input {...field('stop')} inputMode="decimal" placeholder="—" autoComplete="off" /></label>
        <label className="qf q-setup"><span>Setup</span><input {...field('setup')} list="qa-setups" placeholder="Breakout…" autoComplete="off"
          onFocus={stepMode ? () => setTimeout(() => chipsRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 320) : undefined} /></label>
        {stepMode && <div className="q-setup-chips" ref={chipsRef}><SetupChips names={setups} value={f.setup} keepFocus onPick={(v) => setF((p) => ({ ...p, setup: v }))} /></div>}
        <label className="qf q-date"><span>Date</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></label>
        <button type="submit" className="btn primary q-add"><Icon name="plus" size={16} stroke={2.4} /> Ajouter</button>
      </div>
      {(error || note || (d && cat)) && (
        <p ref={msgRef} className={error ? 'quick-msg error' : 'quick-msg'} role={error ? 'alert' : undefined}>
          {error || note || <>
            <em className="cat-tag">{categoryLabel(cat!)}</em>
            {d!.label ? `${d!.label} · ` : ''}point ×{numText(d!.multiplier)}
            {d!.fees > 0 && ` · frais ${numText(d!.fees)} ${settings.currency}`}
            {d!.feePct > 0 && ` · frais ${numText(d!.feePct)} %`}
            {budget != null && ` · risque ${fmtMoney(budget, settings.currency, false)}`}
          </>}
        </p>
      )}
      <datalist id="qa-setups">{setups.map((s) => <option key={s} value={s} />)}</datalist>
    </form>
  );
}
