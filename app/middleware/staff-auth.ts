export default defineNuxtRouteMiddleware(async (to) => {
  if (to.path === '/admin/login') return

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
