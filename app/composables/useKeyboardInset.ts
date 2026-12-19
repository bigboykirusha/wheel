import { keyboardShift } from '~/utils/keyboardInset'

/**
 * Keeps the field being filled above an on-screen keyboard where the browser does not lift the
 * page (the Telegram in-app browser on iOS): the document gains room below, under the keyboard,
 * and scrolls the claim (field, consent and button) into the part left visible. The room is
 * added to the document, not the campaign page, so its centring and its photo stay put.
 */
export function useKeyboardInset(root: Ref<HTMLElement | null>, enabled: () => boolean) {
  let stop: (() => void) | undefined

  onMounted(() => {
    const view = window.visualViewport
    if (!view || !enabled()) return
    const doc = document.documentElement
    let frame = 0
    let previousInset = 0
    let focusChanged = false
    const update = (event: Event) => {
      focusChanged ||= event.type === 'focusin'
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const page = root.value
        if (!page) return
        const field = document.activeElement
        const typing =
          field instanceof HTMLElement &&
          page.contains(field) &&
          field.matches('input:not([type=checkbox]), select, textarea')
        const claim = typing ? field.closest<HTMLElement>('.campaign-actions') : null
        const target =
          claim && claim.offsetHeight <= view.height - 24
            ? claim
            : typing
              ? (field.closest<HTMLElement>('.campaign-field') ?? field)
              : null
        const area = {
          innerHeight: window.innerHeight,
          height: view.height,
          offsetTop: view.offsetTop,
          scale: view.scale,
        }
        const { inset, scroll } = keyboardShift(area, target?.getBoundingClientRect())
        // A keyboard can open in several steps. Leave manual scrolling alone once it settles.
        const reveal = focusChanged || inset > previousInset
        focusChanged = false
        previousInset = inset
        doc.style.paddingBlockEnd = inset ? inset + 'px' : ''
        if (scroll && reveal) window.scrollBy({ top: scroll, behavior: 'instant' })
      })
    }
    view.addEventListener('resize', update)
    document.addEventListener('focusin', update)
    stop = () => {
      cancelAnimationFrame(frame)
      view.removeEventListener('resize', update)
      document.removeEventListener('focusin', update)
      doc.style.paddingBlockEnd = ''
    }
  })

  onBeforeUnmount(() => stop?.())
}
