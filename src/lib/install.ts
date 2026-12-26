// Staat de app al op het beginscherm en is hij van daaruit geopend?
export function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

// De knop onderaan de app opent hiermee de uitleg, ook na "Later"
export const OPEN_INSTALL = 'ardennen-open-install'
export const openInstall = () => window.dispatchEvent(new Event(OPEN_INSTALL))
