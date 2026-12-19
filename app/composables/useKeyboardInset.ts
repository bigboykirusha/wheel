import { keyboardShift } from '~/utils/keyboardInset'

/** A keyboard drawn by the dev-only phone lab (/design-gallery/mobile) over a framed page. */
export interface KeyboardLab {
  /** Pixels the drawn keyboard covers at the bottom of the frame. */
  cover: number
  /** The field with the caret: the lab shows several frames, and only one can have the focus. */
  field?: Element | null
  /** Show the page as it would be without this composable. */
  off?: boolean
}

function labKeyboard() {
  return import.meta.dev
    ? (window as { __remeKeyboardLab?: KeyboardLab }).__remeKeyboardLab
    : undefined
}

/**
 * Keeps the field being filled above an on-screen keyboard.
 * Where the keyboard covers the page (Safari, the Telegram in-app browser on iOS, Android
 * Chrome), the document gains room below, under the keyboard, and scrolls the claim (field,
 * consent and button) into the part left visible. The room is added to the document, not the
 * campaign page, so its centring and its photo stay put.
 * Where the browser shrinks the page instead (an Android WebView in Telegram or Instagram), the
 * page keeps the height it had before the keyboard, so the heading and the form do not jump.
 */
export function useKeyboardInset(root: Ref<HTMLElement | null>, enabled: () => boolean) {
  let stop: (() => void) | undefined

  onMounted(() => {
    const view = window.visualViewport
    if (!view || !enabled()) return
    const doc = document.documentElement
    let frame = 0
    let previousCovered = 0
    let focusChanged = false
    let fullHeight = window.innerHeight
    let fullWidth = window.innerWidth
    // Held from the moment a keyboard shrinks the page until the page is whole again, whatever
    // gets the focus meanwhile: a tap on the consent or the button must not drop the height.
    let held = false
    const settle = (page: HTMLElement | null) => {
      doc.style.paddingBlockEnd = ''
      page?.style.removeProperty('--campaign-viewport-height')
    }
    const update = (event: Event) => {
      focusChanged ||= event.type === 'focusin'
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const page = root.value
        if (!page) return
        const lab = labKeyboard()
        if (lab?.off) return settle(page)
        const field = lab ? (lab.field ?? null) : document.activeElement
        const typing =
          field instanceof HTMLElement &&
          page.contains(field) &&
          field.matches('input:not([type=checkbox]), select, textarea')
        // The height without a keyboard: taken while nothing is typed, or after a turn.
        if (window.innerWidth !== fullWidth) {
          fullWidth = window.innerWidth
          fullHeight = window.innerHeight
          held = false
        }
        if (!held && (!typing || window.innerHeight > fullHeight)) fullHeight = window.innerHeight
        const claim = typing ? field.closest<HTMLElement>('.campaign-actions') : null
        const visibleHeight = lab ? window.innerHeight - lab.cover : view.height
        const target =
          claim && claim.offsetHeight <= visibleHeight - 24
            ? claim
            : typing
              ? (field.closest<HTMLElement>('.campaign-field') ?? field)
              : null
        const area = {
          innerHeight: window.innerHeight,
          height: visibleHeight,
          offsetTop: lab ? 0 : view.offsetTop,
          scale: lab ? 1 : view.scale,
          fullHeight,
        }
        const { inset, shrink, scroll } = keyboardShift(area, target?.getBoundingClientRect())
        held = shrink > 0
        // A keyboard can open in several steps. Leave manual scrolling alone once it settles.
        const covered = inset + shrink
        const reveal = focusChanged || covered > previousCovered
        focusChanged = false
        previousCovered = covered
        doc.style.paddingBlockEnd = inset ? inset + 'px' : ''
        if (shrink) page.style.setProperty('--campaign-viewport-height', fullHeight + 'px')
        else page.style.removeProperty('--campaign-viewport-height')
        if (scroll && reveal) window.scrollBy({ top: scroll, behavior: 'instant' })
      })
    }
    view.addEventListener('resize', update)
    document.addEventListener('focusin', update)
    stop = () => {
      cancelAnimationFrame(frame)
      view.removeEventListener('resize', update)
      document.removeEventListener('focusin', update)
      settle(root.value)
    }
  })

  onBeforeUnmount(() => stop?.())
}
