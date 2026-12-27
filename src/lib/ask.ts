// Eigen venster in plaats van confirm(): sommige browsers (zoals Firefox Focus) blokkeren dat
// zonder iets te zeggen, en dan lijkt een knop niets te doen.
export function ask(text: string, yes = 'Ja', no = 'Annuleren'): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog')
    dialog.className = 'ask'
    const message = document.createElement('p')
    message.id = 'ask-text'
    message.textContent = text // nooit als HTML: er staan namen van gebruikers in
    dialog.setAttribute('aria-labelledby', message.id)

    const button = (label: string, className: string, value: string) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = className
      b.textContent = label
      b.onclick = () => dialog.close(value)
      return b
    }
    const actions = document.createElement('div')
    actions.className = 'actions'
    actions.append(button(no, 'btn', ''), button(yes, 'btn btn-primary', 'yes'))
    dialog.append(message, actions)

    const cancel = () => dialog.close('')
    dialog.onclick = (e) => { if (e.target === dialog) cancel() } // naast het venster tikken
    window.addEventListener('popstate', cancel) // terugknop van de telefoon
    dialog.onclose = () => {
      window.removeEventListener('popstate', cancel)
      dialog.remove()
      resolve(dialog.returnValue === 'yes')
    }
    document.body.append(dialog)
    dialog.showModal()
  })
}
