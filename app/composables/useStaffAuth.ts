import type { StaffRole } from '~~/shared/constants/domain'

export interface StaffUserState {
  id: string
  name: string
  email: string
  role: StaffRole
  isActive: boolean
  twoFactorEnabled: boolean
}

export function extractApiErrorMessage(
  err: unknown,
  fallback = 'Произошла ошибка. Попробуйте ещё раз.'
): string {
  const e = err as {
    data?: {
      error?: { message?: string }
      data?: { error?: { message?: string } }
      message?: string
    }
    message?: string
  }
  return e?.data?.error?.message || e?.data?.data?.error?.message || e?.data?.message || fallback
}

export function useStaffAuth() {
  const config = useRuntimeConfig()
  const user = useState<StaffUserState | null>('staff-user', () => null)
  const loaded = useState<boolean>('staff-auth-loaded', () => false)
  const resolvedPublicOrigin = useState<string>('staff-public-origin', () =>
    String(
      config.public.publicAppOrigin || config.public.appOrigin || 'http://localhost:3000'
    ).replace(/\/$/, '')
  )
  const resolvedAdminOrigin = useState<string>('staff-admin-origin', () =>
    String(
      config.public.adminAppOrigin || config.public.appOrigin || 'http://localhost:3000'
    ).replace(/\/$/, '')
  )

  async function fetchMe(force = false) {
    if (loaded.value && !force && user.value) {
      return {
        user: user.value,
        publicAppOrigin: resolvedPublicOrigin.value,
        adminAppOrigin: resolvedAdminOrigin.value,
      }
    }
    try {
      const headers = import.meta.server ? useRequestHeaders(['cookie', 'host']) : undefined
      const res = await $fetch<{
        user: StaffUserState
        publicAppOrigin: string
        adminAppOrigin: string
      }>('/api/admin/me', {
        headers,
      })
      user.value = res.user
      if (res.publicAppOrigin) resolvedPublicOrigin.value = res.publicAppOrigin.replace(/\/$/, '')
      if (res.adminAppOrigin) resolvedAdminOrigin.value = res.adminAppOrigin.replace(/\/$/, '')
      loaded.value = true
      return res
    } catch {
      user.value = null
      loaded.value = true
      return null
    }
  }

  async function signOut() {
    try {
      await $fetch('/api/admin/auth/audit', {
        method: 'POST',
        body: { action: 'LOGOUT' },
      }).catch(() => {})
      await $fetch('/api/auth/sign-out', {
        method: 'POST',
        body: {},
      })
    } finally {
      user.value = null
      loaded.value = false
      await navigateTo('/admin/login')
    }
  }

  const isAdmin = computed(() => user.value?.role === 'admin_marketer')
  const isReception = computed(() => user.value?.role === 'reception')

  return {
    user,
    loaded,
    publicOrigin: resolvedPublicOrigin,
    adminOrigin: resolvedAdminOrigin,
    isAdmin,
    isReception,
    fetchMe,
    signOut,
  }
}
