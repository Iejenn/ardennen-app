// Opent WhatsApp met een kant-en-klaar bericht. De groep kies je daar zelf: een site mag niet zomaar iets versturen.
export default function WhatsAppShare({ text, path, label = 'Vraag het in WhatsApp' }: { text: string; path: string; label?: string }) {
  const message = `${text}\n${new URL(path, document.baseURI)}`
  return (
    <a className="btn btn-small" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">
      <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20.5 11.6a8.5 8.5 0 0 1-12.4 7.6L3.5 20.5l1.3-4.6a8.5 8.5 0 1 1 15.7-4.3Z" />
      </svg>
      {label}
    </a>
  )
}
