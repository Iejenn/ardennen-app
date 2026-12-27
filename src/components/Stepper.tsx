type Props = { label: string; value: string; max: number; onChange: (value: string) => void }

// Naam met − getal +. Het getal is ook gewoon in te typen: handig voor een half deel of een groot aantal.
export default function Stepper({ label, value, max, onChange }: Props) {
  const n = Number(value || 0)
  const set = (next: number) => onChange(String(Math.min(max, Math.max(0, next))))
  return (
    <div className={n ? 'stepper' : 'stepper is-zero'}>
      <span>{label}</span>
      <button type="button" aria-label={`${label}: 1 minder`} disabled={n <= 0} onClick={() => set(n - 1)}>−</button>
      <input
        type="number" inputMode="decimal" aria-label={label} min={0} max={max} step={0.5} placeholder="0" value={value}
        onFocus={(e) => e.target.select()} onChange={(e) => onChange(e.target.value)}
      />
      <button type="button" aria-label={`${label}: 1 meer`} disabled={n >= max} onClick={() => set(n + 1)}>+</button>
    </div>
  )
}
