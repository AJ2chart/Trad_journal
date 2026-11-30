import { useLiveQuery } from 'dexie-react-hooks';
import { db, getSetupDefs, saveSetupDefs } from './db';
import { buildLibrary, cleanSetup, renameInDefs, upsertDef, type SetupDef, type SetupEntry } from './setups';

/** Bibliothèque de setups à jour (setups enregistrés + setups vus dans les trades). */
export function useSetupLibrary(): SetupEntry[] {
  return (
    useLiveQuery(async () => {
      const [defs, trades] = await Promise.all([getSetupDefs(), db.trades.toArray()]);
      return buildLibrary(defs, trades);
    }, []) ?? []
  );
}

/** Crée ou modifie un setup (description, archivage). */
export async function saveSetup(def: SetupDef) {
  await db.transaction('rw', db.kv, async () => {
    await saveSetupDefs(upsertDef(await getSetupDefs(), def));
  });
}

/**
 * Renomme un setup, ou le fusionne dans un autre s'il existe déjà :
 * tous les trades concernés sont mis à jour en une seule fois. Renvoie le nombre de trades modifiés.
 */
export async function renameSetup(from: string, to: string): Promise<number> {
  const src = cleanSetup(from);
  const dst = cleanSetup(to);
  if (!src || !dst || src === dst) return 0;
  return db.transaction('rw', db.trades, db.kv, async () => {
    const now = Date.now();
    const n = await db.trades.filter((t) => cleanSetup(t.setup) === src).modify({ setup: dst, updatedAt: now });
    await saveSetupDefs(renameInDefs(await getSetupDefs(), src, dst));
    return n;
  });
}
