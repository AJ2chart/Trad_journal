/**
 * Sauvegarde : petites fonctions pures (sans base de données), testées dans tests/backup.test.ts.
 */
import type { Settings } from './types';

/**
 * Réglages après un import. En « fusion », les réglages absents de la sauvegarde sont gardés :
 * une sauvegarde d'avant le risque par trade (30/11) n'efface plus le risque et le capital réglés.
 * En « remplacement », la sauvegarde gagne entièrement.
 */
export function importedSettings(current: Partial<Settings>, incoming: unknown, mode: 'merge' | 'replace'): Partial<Settings> | null {
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) return null;
  return mode === 'merge' ? { ...current, ...(incoming as Partial<Settings>) } : (incoming as Partial<Settings>);
}

/**
 * Cellule CSV pour Excel en français (séparateur « ; ») : nombres avec une virgule décimale,
 * sinon Excel lit « 4.25 » comme une date ou du texte. Texte entre guillemets si besoin.
 */
export function csvCell(v: unknown): string {
  const s = v == null ? '' : typeof v === 'number' ? (isFinite(v) ? String(v).replace('.', ',') : '') : String(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
