export type ToastTone = 'success' | 'warning' | 'danger' | 'info'

export interface ToastItem {
  id: string
  title: string
  description?: string
  tone: ToastTone
}

export function useToast() {
  const toasts = useState<ToastItem[]>('reme-ui-toasts', () => [])

  function dismiss(id: string) {
    toasts.value = toasts.value.filter((t) => t.id !== id)
  }

  function dismissConfirmations() {
    if (toasts.value.length) {
      toasts.value = toasts.value.filter((t) => t.tone === 'warning' || t.tone === 'danger')
    }
  }

  function push(opts: {
    title: string
    description?: string
    tone?: ToastTone
    durationMs?: number
  }) {
    // The same message twice in a row (a repeated click) shows once instead of stacking copies.
    const same = toasts.value.find(
      (t) => t.title === opts.title && t.description === opts.description
    )
    if (same) return same.id
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const item: ToastItem = {
      id,
      title: opts.title,
      description: opts.description,
      tone: opts.tone ?? 'info',
    }
    toasts.value = [...toasts.value.slice(-3), item]
    const ms = opts.durationMs ?? 3600
    if (import.meta.client && ms > 0) {
      window.setTimeout(() => dismiss(id), ms)
    }
    return id
  }

  return {
    toasts,
    push,
    dismiss,
    dismissConfirmations,
    success: (title: string, description?: string) => push({ title, description, tone: 'success' }),
    warning: (title: string, description?: string) => push({ title, description, tone: 'warning' }),
    error: (title: string, description?: string) => push({ title, description, tone: 'danger' }),
    info: (title: string, description?: string) => push({ title, description, tone: 'info' }),
  }
}
