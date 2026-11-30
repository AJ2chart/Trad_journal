/**
 * Bibliothèque de setups : logique pure (sans base de données), testée dans tests/setups.test.ts.
 *
 * Un trade garde son setup sous forme de texte (`Trade.setup`), ce qui reste compatible
 * avec les anciennes sauvegardes. La bibliothèque ajoute par-dessus une description et
 * un état « archivé », rangés dans la table `kv` sous la clé `setups`.
 */

export interface SetupDef {
  name: string;
  description?: string;
  /** Archivé : n'est plus proposé à la saisie, mais reste dans les stats. */
  archived?: boolean;
}

export interface SetupEntry extends SetupDef {
  /** Nombre de trades portant exactement ce nom. */
  count: number;
}

/** Nom nettoyé : espaces en trop retirés. */
export const cleanSetup = (s: string | null | undefined): string => (s ?? '').trim().replace(/\s+/g, ' ');

/** Clé de comparaison : sans majuscules, accents ni espaces en trop (« Pull-back  » ≠ « pullback », mais « Évasion » = « evasion »). */
export const setupKey = (s: string): string =>
  cleanSetup(s).normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr-FR');

/**
 * Liste complète : setups enregistrés + setups trouvés dans les trades (pour que les
 * anciens trades apparaissent sans migration). Actifs d'abord, puis par nombre de trades.
 */
export function buildLibrary(defs: SetupDef[], trades: { setup?: string }[]): SetupEntry[] {
  const counts = new Map<string, number>();
  for (const t of trades) {
    const n = cleanSetup(t.setup);
    if (n) counts.set(n, (counts.get(n) ?? 0) + 1);
  }
  const map = new Map<string, SetupEntry>();
  for (const d of defs) {
    const name = cleanSetup(d.name);
    if (name && !map.has(name)) map.set(name, { ...d, name, count: counts.get(name) ?? 0 });
  }
  for (const [name, count] of counts) if (!map.has(name)) map.set(name, { name, count });
  return [...map.values()].sort(
    (a, b) => Number(!!a.archived) - Number(!!b.archived) || b.count - a.count || a.name.localeCompare(b.name, 'fr'),
  );
}

/** Setups proposés à la saisie (non archivés). */
export const activeSetups = (lib: SetupEntry[]): string[] => lib.filter((s) => !s.archived).map((s) => s.name);

/**
 * Doublons probables : noms différents mais identiques à la casse, aux accents et aux espaces près.
 * `target` = le nom à garder (le plus utilisé, sinon le premier par ordre alphabétique).
 */
export function findDuplicates(lib: SetupEntry[]): { target: string; others: string[] }[] {
  const groups = new Map<string, SetupEntry[]>();
  for (const e of lib) {
    const k = setupKey(e.name);
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }
  return [...groups.values()]
    .filter((g) => g.length > 1)
    .map((g) => {
      const [first, ...rest] = [...g].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'fr'));
      return { target: first.name, others: rest.map((e) => e.name) };
    });
}

/**
 * Setup à enregistrer pour une saisie : reprend l'orthographe d'un setup existant
 * si seuls la casse, les accents ou les espaces diffèrent (« breakout » → « Breakout »).
 */
export function canonicalSetup(input: string | null | undefined, known: string[]): string | undefined {
  const name = cleanSetup(input);
  if (!name) return undefined;
  const k = setupKey(name);
  return known.find((n) => setupKey(n) === k) ?? name;
}

/**
 * Renomme `from` en `to` dans la liste des setups enregistrés. Si `to` existe déjà,
 * c'est une fusion : `to` garde ses réglages et reprend la description de `from` s'il n'en a pas.
 */
export function renameInDefs(defs: SetupDef[], from: string, to: string): SetupDef[] {
  const src = cleanSetup(from);
  const dst = cleanSetup(to);
  if (!src || !dst || src === dst) return defs;
  const source = defs.find((d) => cleanSetup(d.name) === src);
  const target = defs.find((d) => cleanSetup(d.name) === dst);
  const rest = defs.filter((d) => cleanSetup(d.name) !== src && cleanSetup(d.name) !== dst);
  if (target) {
    return [...rest, { ...target, name: dst, description: target.description || source?.description || undefined }];
  }
  return [...rest, { ...(source ?? {}), name: dst }];
}

/** Ajoute ou met à jour un setup enregistré (par nom exact). */
export function upsertDef(defs: SetupDef[], def: SetupDef): SetupDef[] {
  const name = cleanSetup(def.name);
  if (!name) return defs;
  const i = defs.findIndex((d) => cleanSetup(d.name) === name);
  const next = { ...(i >= 0 ? defs[i] : {}), ...def, name };
  if (!next.description) delete next.description;
  if (!next.archived) delete next.archived;
  return i >= 0 ? defs.map((d, j) => (j === i ? next : d)) : [...defs, next];
}

/** Fusion à l'import : les setups de la sauvegarde s'ajoutent, ceux déjà présents gardent leurs réglages. */
export function mergeDefs(current: SetupDef[], incoming: unknown): SetupDef[] {
  if (!Array.isArray(incoming)) return current;
  let out = [...current];
  for (const d of incoming) {
    if (!d || typeof d !== 'object' || typeof (d as SetupDef).name !== 'string') continue;
    const inc = d as SetupDef;
    const name = cleanSetup(inc.name);
    if (!name) continue;
    const cur = out.find((c) => cleanSetup(c.name) === name);
    out = upsertDef(out, {
      name,
      description: cur?.description || (typeof inc.description === 'string' ? inc.description : undefined),
      archived: cur ? cur.archived : inc.archived === true,
    });
  }
  return out;
}
