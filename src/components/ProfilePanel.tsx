import { PROFILES, strandWidth, layerHeight, type PrinterProfile } from '../core/profiles';

interface Props {
  profile: PrinterProfile;
  onChange(p: PrinterProfile): void;
}

type NumKey = {
  [K in keyof PrinterProfile]: PrinterProfile[K] extends number ? K : never;
}[keyof PrinterProfile];

const FIELDS: { key: NumKey; label: string; unit: string; step: number }[] = [
  { key: 'nozzleDiameter', label: 'Nozzle Ø', unit: 'mm', step: 0.01 },
  { key: 'strandSpread', label: 'Strand spread', unit: '×', step: 0.05 },
  { key: 'minGap', label: 'Min. gap', unit: 'mm', step: 0.05 },
  { key: 'minPoreSize', label: 'Min. pore', unit: 'mm', step: 0.05 },
  { key: 'edgeMargin', label: 'Wall margin', unit: 'mm', step: 0.5 },
  { key: 'maxTurnAngle', label: 'Max. turn', unit: '°', step: 5 },
  { key: 'printSpeed', label: 'Print speed', unit: 'mm/s', step: 1 },
  { key: 'layerRepeats', label: 'Layer repeats', unit: '×', step: 1 },
  { key: 'maxPrintTime', label: 'Time budget', unit: 'min', step: 1 },
  { key: 'viscosity', label: 'Viscosity', unit: 'Pa·s', step: 1 },
];

export function ProfilePanel({ profile, onChange }: Props) {
  const base = PROFILES.find((p) => p.id === profile.id) ?? PROFILES[0];
  const modified = JSON.stringify(base) !== JSON.stringify(profile);
  const set = (patch: Partial<PrinterProfile>) => onChange({ ...profile, ...patch });
  const area = profile.buildArea;

  return (
    <div className="card">
      <div className="card-head">
        <h2>Printer profile</h2>
        {modified && (
          <button className="link" onClick={() => onChange(base)}>
            reset
          </button>
        )}
      </div>
      <select className="select" value={profile.id} onChange={(e) => onChange(PROFILES.find((p) => p.id === e.target.value)!)}>
        {PROFILES.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <p className="muted small">{profile.description}</p>

      <div className="fields">
        {FIELDS.map((f) => (
          <label key={f.key} className="field">
            <span>{f.label}</span>
            <span className="input-wrap">
              <input
                type="number"
                step={f.step}
                min={0}
                value={profile[f.key]}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (Number.isFinite(v) && v > 0) set({ [f.key]: v } as Partial<PrinterProfile>);
                }}
              />
              <em>{f.unit}</em>
            </span>
          </label>
        ))}
        <label className="field">
          <span>Build area</span>
          <span className="input-wrap">
            <select
              value={area.kind}
              onChange={(e) =>
                set({ buildArea: e.target.value === 'circle' ? { kind: 'circle', diameter: 35 } : { kind: 'rect', width: 100, height: 100 } })
              }
            >
              <option value="circle">Dish / well</option>
              <option value="rect">Plate</option>
            </select>
          </span>
        </label>
        {area.kind === 'circle' ? (
          <label className="field">
            <span>Diameter</span>
            <span className="input-wrap">
              <input
                type="number"
                step={0.5}
                value={area.diameter}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (v > 0) set({ buildArea: { kind: 'circle', diameter: v } });
                }}
              />
              <em>mm</em>
            </span>
          </label>
        ) : (
          <label className="field">
            <span>W × H</span>
            <span className="input-wrap two">
              <input
                type="number"
                value={area.width}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (v > 0) set({ buildArea: { ...area, width: v } });
                }}
              />
              <input
                type="number"
                value={area.height}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (v > 0) set({ buildArea: { ...area, height: v } });
                }}
              />
            </span>
          </label>
        )}
      </div>
      <p className="derived">
        Printed strand <b>{strandWidth(profile).toFixed(2)} mm</b> · layer height <b>{layerHeight(profile).toFixed(2)} mm</b>
      </p>
    </div>
  );
}
