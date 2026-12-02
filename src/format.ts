import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import { DEFAULT_SETTINGS, type Settings } from './types';

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
const nfPrice = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 6 });

export const fmtMoney = (v: number, cur: string, signed = true) =>
  `${signed && v > 0 ? '+' : ''}${nf.format(v)} ${cur}`;
export const fmtNum = (v: number | null | undefined) => (v == null ? '—' : nfPrice.format(v));
export const fmtPct = (v: number) => `${(v * 100).toFixed(1).replace('.', ',')} %`;
export const fmtR = (v: number | null) => (v == null ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(2).replace('.', ',')} R`);
export const fmtDate = (d: string) => {
  const [y, m, day] = d.split('-');
  return `${day}/${m}/${y.slice(2)}`;
};
/** « 1 leçon », « 0 leçon », « 3 leçons » (en français, 0 et 1 sont au singulier). */
export const plural = (n: number, word: string) => `${n} ${word}${Math.abs(n) >= 2 ? 's' : ''}`;
export const pnlClass = (v: number | null | undefined) => (v == null ? '' : v > 0 ? 'gain' : v < 0 ? 'loss' : '');

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * Nombre saisi au clavier : accepte « 1,25 » comme « 1.25 » et les espaces (« 1 234 567,5 »).
 * Retourne null si vide ou invalide. Volontairement strict : « 1.234,56 », « 12abc » ou « 1e3 »
 * sont refusés au lieu d'être lus de travers en silence (parseFloat lisait « 1.234,56 » comme 1,234).
 */
export const parseNum = (s: string): number | null => {
  const t = s.replace(/\s/g, '');
  if (!/^[-+]?(\d+([.,]\d*)?|[.,]\d+)$/.test(t)) return null;
  const v = Number(t.replace(',', '.'));
  return isFinite(v) ? v : null;
};

/**
 * Nombre → texte à mettre dans un champ : virgule décimale, jamais d'écriture scientifique
 * (String(0.00000012) donne « 1.2e-7 », que parseNum refuserait). '' si absent.
 */
export const numText = (v: number | null | undefined): string => {
  if (v == null || !isFinite(v)) return '';
  const s = String(v);
  const m = /^(-?)(\d)(?:\.(\d+))?e([+-]\d+)$/.exec(s);
  if (!m) return s.replace('.', ',');
  const [, sign, a, b = '', e] = m;
  const ex = Number(e);
  return ex < 0 ? `${sign}0,${'0'.repeat(-ex - 1)}${a}${b}` : `${sign}${a}${b}${'0'.repeat(Math.max(0, ex - b.length))}`;
};

/** Texte saisi non vide mais illisible comme nombre. */
export const badNum = (s: string): boolean => s.trim() !== '' && parseNum(s) == null;

export function useSettings(): Settings {
  const row = useLiveQuery(() => db.kv.get('settings'), []);
  return { ...DEFAULT_SETTINGS, ...((row?.value as Partial<Settings>) ?? {}) };
}
