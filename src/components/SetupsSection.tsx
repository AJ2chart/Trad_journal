import { useState } from 'react';
import Icon from './Icon';
import { toast } from './ui';
import { renameSetup, saveSetup, useSetupLibrary } from '../setupStore';
import { cleanSetup, findDuplicates, setupKey, type SetupEntry } from '../setups';

const trades = (n: number) => `${n} trade${n > 1 ? 's' : ''}`;

/** Réglages › Mes setups : créer, décrire, renommer, fusionner, archiver. */
export default function SetupsSection() {
  const lib = useSetupLibrary();
  const [name, setName] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const active = lib.filter((e) => !e.archived);
  const archived = lib.filter((e) => e.archived);
  const dups = findDuplicates(lib);

  async function add() {
    const n = cleanSetup(name);
    if (!n) return;
    const same = lib.find((e) => setupKey(e.name) === setupKey(n));
    if (same) { toast(`« ${same.name} » existe déjà.`); return; }
    await saveSetup({ name: n });
    setName('');
  }

  async function merge(from: string, to: string) {
    const count = lib.find((e) => e.name === from)?.count ?? 0;
    if (!confirm(`Fusionner « ${from} » dans « ${to} » ?\n\n${trades(count)} passeront sur « ${to} ». Ce n’est pas réversible d’un clic.`)) return;
    const n = await renameSetup(from, to);
    toast(`« ${from} » fusionné dans « ${to} » (${trades(n)}).`);
  }

  return (
    <section className="card">
      <h2><Icon name="target" size={17} /> Mes setups</h2>
      <p className="muted small">
        Proposés en puces à la saisie. Renommer ou fusionner un setup met à jour tous les trades concernés.
        Un setup archivé n’est plus proposé, mais reste dans les statistiques.
      </p>

      {dups.length > 0 && (
        <ul className="setup-dups">
          {dups.flatMap((d) => d.others.map((o) => (
            <li key={o}>
              <span><strong>« {o} »</strong> ressemble à « {d.target} » <span className="muted">· doublon probable</span></span>
              <button className="btn small" onClick={() => merge(o, d.target)}>Fusionner dans « {d.target} »</button>
            </li>
          )))}
        </ul>
      )}

      {active.length === 0 && archived.length === 0
        ? <p className="muted small">Aucun setup pour l’instant. Ajoute le premier ci-dessous, ou tape-le à la saisie d’un trade.</p>
        : <ul className="setup-list">{active.map((e) => <SetupRow key={e.name} entry={e} lib={lib} onMerge={merge} />)}</ul>}

      <div className="row setup-add">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nouveau setup (ex. Pullback)" enterKeyHint="done"
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void add(); } }} aria-label="Nom du nouveau setup" />
        <button className="btn" onClick={add}>Ajouter</button>
      </div>

      {archived.length > 0 && (
        <>
          <button className="btn ghost small" onClick={() => setShowArchived((v) => !v)} aria-expanded={showArchived}>
            {showArchived ? 'Masquer' : 'Voir'} les archivés ({archived.length})
          </button>
          {showArchived && <ul className="setup-list archived">{archived.map((e) => <SetupRow key={e.name} entry={e} lib={lib} onMerge={merge} />)}</ul>}
        </>
      )}
    </section>
  );
}

function SetupRow({ entry, lib, onMerge }: { entry: SetupEntry; lib: SetupEntry[]; onMerge: (from: string, to: string) => Promise<void> }) {
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(entry.name);
  const [desc, setDesc] = useState(entry.description ?? '');

  function open() { setName(entry.name); setDesc(entry.description ?? ''); setEdit(true); }

  async function save() {
    const n = cleanSetup(name);
    if (!n) return;
    if (n !== entry.name) {
      // Un nom déjà pris (même écrit autrement) = fusion, avec confirmation.
      const other = lib.find((e) => e.name !== entry.name && setupKey(e.name) === setupKey(n));
      if (other) { await saveSetup({ name: entry.name, description: desc.trim() }); await onMerge(entry.name, other.name); setEdit(false); return; }
      await saveSetup({ name: entry.name, description: desc.trim() });
      const count = await renameSetup(entry.name, n);
      toast(`Renommé en « ${n} »${count ? ` (${trades(count)} mis à jour)` : ''}.`);
    } else {
      await saveSetup({ name: n, description: desc.trim() });
    }
    setEdit(false);
  }

  if (!edit) {
    return (
      <li>
        <button className="setup-row" onClick={open} aria-label={`Modifier le setup ${entry.name}`}>
          <span className="setup-row-head"><strong>{entry.name}</strong><span className="mono muted small">{trades(entry.count)}</span></span>
          {entry.description && <span className="muted small">{entry.description}</span>}
        </button>
      </li>
    );
  }
  return (
    <li className="setup-edit">
      <label className="field"><span>Nom</span><input value={name} onChange={(e) => setName(e.target.value)} enterKeyHint="next" /></label>
      <label className="field area"><span>Description (facultatif)</span>
        <textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Ce que tu attends pour prendre ce trade" />
      </label>
      <div className="row wrap">
        <button className="btn primary small" onClick={save}>Enregistrer</button>
        <button className="btn small" onClick={async () => { await saveSetup({ name: entry.name, archived: !entry.archived }); setEdit(false); }}>
          {entry.archived ? 'Réactiver' : 'Archiver'}
        </button>
        <button className="btn ghost small" onClick={() => setEdit(false)}>Annuler</button>
      </div>
    </li>
  );
}
