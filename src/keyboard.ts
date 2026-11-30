/**
 * Petites règles pour que le clavier mobile reste ouvert pendant la saisie.
 * Testé dans keyboard.test.ts.
 */

/**
 * Texte du champ symbole à garder pendant la frappe.
 * Pendant une composition (mot en cours de suggestion sur un clavier Android),
 * on ne touche pas au texte : le réécrire en majuscules casse la composition,
 * le clavier se réinitialise ou double des lettres. Les majuscules sont
 * appliquées à la fin de la composition.
 */
export function typedSymbol(raw: string, composing: boolean): string {
  return composing ? raw : raw.toUpperCase();
}

/**
 * Un toucher sur le fond ne ferme la feuille que s'il a commencé ET fini sur le fond.
 * Quand le clavier s'ouvre ou se ferme, la feuille bouge : un doigt posé sur un champ
 * peut se relever sur le fond, ce qui ne doit pas fermer la feuille (ni perdre la saisie).
 */
export function isBackdropTap(downTarget: EventTarget | null, clickTarget: EventTarget | null, backdrop: EventTarget | null): boolean {
  return backdrop != null && downTarget === backdrop && clickTarget === backdrop;
}
