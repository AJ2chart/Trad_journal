/** Puces de setup : un toucher pour choisir, un second pour retirer. */
export default function SetupChips({ names, value, onPick, keepFocus }: {
  names: string[];
  value: string;
  onPick: (name: string) => void;
  /** Garde le focus (et donc le clavier mobile) sur le champ en cours. */
  keepFocus?: boolean;
}) {
  const cur = value.trim();
  if (!names.length) return null;
  return (
    <div className="chips setup-chips" role="group" aria-label="Choisir un setup">
      {names.map((n) => (
        <button key={n} type="button" className={n === cur ? 'chip on' : 'chip'} aria-pressed={n === cur}
          onMouseDown={keepFocus ? (e) => e.preventDefault() : undefined}
          onClick={() => onPick(n === cur ? '' : n)}>
          {n}
        </button>
      ))}
    </div>
  );
}
