/** Browser bars come and go by less than this; an on-screen keyboard takes more. */
const KEYBOARD_MIN_PX = 120
const CLEARANCE_PX = 12

interface VisibleArea {
  /** Layout viewport height: an in-app iOS browser keeps it while the keyboard is open. */
  innerHeight: number
  /** visualViewport height, offsetTop and scale: what the keyboard leaves visible. */
  height: number
  offsetTop: number
  scale: number
  /** Layout viewport height before the keyboard. An Android WebView shrinks the page instead. */
  fullHeight?: number
}

/**
 * How an on-screen keyboard meets the page, and how far to scroll so `target` sits above it.
 * `inset` is the part of the page the keyboard covers (iOS, Android Chrome): the page needs that
 * much room below. `shrink` is how much the browser took from the page itself (an Android
 * WebView): the layout must keep its height. A pinch zoom shrinks the visual viewport too, so a
 * zoomed page never counts as a keyboard.
 */
export function keyboardShift(view: VisibleArea, target?: { top: number; bottom: number }) {
  if (Math.abs(view.scale - 1) > 0.01) return { inset: 0, shrink: 0, scroll: 0 }
  const covered = Math.round(view.innerHeight - view.height)
  const inset = covered > KEYBOARD_MIN_PX ? covered : 0
  const lost = Math.round((view.fullHeight ?? view.innerHeight) - view.innerHeight)
  const shrink = lost > KEYBOARD_MIN_PX ? lost : 0
  if ((!inset && !shrink) || !target) return { inset, shrink, scroll: 0 }
  const visibleTop = view.offsetTop + CLEARANCE_PX
  const visibleBottom = view.offsetTop + view.height - CLEARANCE_PX
  if (target.top < visibleTop) return { inset, shrink, scroll: Math.floor(target.top - visibleTop) }
  if (target.bottom <= visibleBottom) return { inset, shrink, scroll: 0 }
  // Lift the bottom clear of the keyboard, but never push the top out of view.
  const scroll = Math.min(target.bottom - visibleBottom, Math.max(0, target.top - visibleTop))
  return { inset, shrink, scroll: Math.ceil(scroll) }
}
