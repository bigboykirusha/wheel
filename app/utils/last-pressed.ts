// Safari does not focus a button on click, so activeElement is <body> when a dialog opens.
// One capture listener per page remembers the last pressed control as the opener fallback.
let lastPressed: HTMLElement | null = null
let listening = false

export function trackLastPressed(): void {
  if (listening || typeof document === 'undefined') return
  listening = true
  document.addEventListener(
    'pointerdown',
    (event) => {
      const target = event.target instanceof Element ? event.target : null
      lastPressed = target?.closest<HTMLElement>('button, a[href], [role="menuitem"]') ?? null
    },
    true
  )
}

export function getLastPressed(): HTMLElement | null {
  return lastPressed?.isConnected ? lastPressed : null
}
