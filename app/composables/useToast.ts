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

  function push(opts: {
    title: string
    description?: string
    tone?: ToastTone
    durationMs?: number
  }) {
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
    success: (title: string, description?: string) => push({ title, description, tone: 'success' }),
    warning: (title: string, description?: string) => push({ title, description, tone: 'warning' }),
    error: (title: string, description?: string) => push({ title, description, tone: 'danger' }),
    info: (title: string, description?: string) => push({ title, description, tone: 'info' }),
  }
}
