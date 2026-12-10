export default defineNuxtRouteMiddleware(async (to) => {
  if (to.path === '/admin/login') return
  // While the error page renders (e.g. a staff path on the public host answered 404), the original
  // route is kept: redirecting to the login here would turn that 404 into a 302 into the workspace.
  const nuxtApp = useNuxtApp()
  const renderingError = import.meta.server
    ? Boolean(nuxtApp.ssrContext?.error)
    : nuxtApp.isHydrating && Boolean(nuxtApp.payload.error)
  if (renderingError) return

  const { fetchMe } = useStaffAuth()
  const session = await fetchMe(true)

  if (!session?.user) {
    return navigateTo({
      path: '/admin/login',
      query: to.fullPath && to.fullPath !== '/admin' ? { next: to.fullPath } : undefined,
    })
  }

  // Default home redirect
  if (to.path === '/admin' || to.path === '/admin/') {
    return navigateTo(session.user.role === 'reception' ? '/admin/redeem' : '/admin/campaigns')
  }

  // Reception RBAC guard — strictly scoped to /admin/redeem
  if (session.user.role === 'reception' && !to.path.startsWith('/admin/redeem')) {
    return navigateTo('/admin/redeem')
  }
})
