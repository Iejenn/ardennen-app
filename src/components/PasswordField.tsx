import { useState } from 'react'

type Props = { label: string; value: string; isNew: boolean; startVisible?: boolean; onChange: (value: string) => void }

// Wachtwoordveld met "Laat zien wat ik typ"
export default function PasswordField({ label, value, isNew, startVisible = false, onChange }: Props) {
  const [visible, setVisible] = useState(startVisible)
  return (
    <>
      <label>
        {label}
        {/* key: bij wisselen een nieuw veld. Een door de telefoon ingevuld wachtwoord kan anders sterretjes blijven. */}
        <input
          key={String(visible)} type={visible ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)}
          autoComplete={isNew ? 'new-password' : 'current-password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} required
        />
      </label>
      <label className="check"><input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} />Laat zien wat ik typ</label>
    </>
  )
}
