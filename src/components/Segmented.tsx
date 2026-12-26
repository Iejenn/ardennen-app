// Rij knoppen waarvan er één gekozen is
type Props<T> = {
  label: string // voor schermlezers
  value: T
  options: { value: T; label: string; title?: string }[] // title: volledige naam bij een kort label
  onChange: (value: T) => void
  disabled?: boolean
}

export default function Segmented<T extends string | null>({ label, value, options, onChange, disabled }: Props<T>) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          aria-pressed={o.value === value}
          aria-label={o.title}
          title={o.title}
          data-value={o.value}
          disabled={disabled}
          onClick={() => o.value !== value && onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
