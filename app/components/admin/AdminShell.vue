<script setup lang="ts">
import { BarChart3, LayoutGrid, LogOut, Menu, Settings, TicketCheck, Users, X } from '@lucide/vue'
import RemeMark from '~/components/brand/RemeMark.vue'
import { useStaffAuth } from '~/composables/useStaffAuth'

const props = withDefaults(
  defineProps<{
    activeSection: 'campaigns' | 'redeem' | 'leads' | 'analytics' | 'settings'
    pageTitle?: string
    pageSubtitle?: string
    fullWidth?: boolean
    narrow?: boolean
  }>(),
  {
    pageTitle: undefined,
    pageSubtitle: undefined,
    fullWidth: false,
    narrow: false,
  }
)

const { user, isReception, signOut } = useStaffAuth()
const route = useRoute()
const mobileMenuOpen = ref(false)
const mobileMenuButton = ref<HTMLButtonElement | null>(null)
const mobileMenuId = useId()

function closeMobileMenu() {
  if (!mobileMenuOpen.value) return
  mobileMenuOpen.value = false
  mobileMenuButton.value?.focus()
}
const signingOut = ref(false)

const isReceptionBlocked = computed(() => isReception.value && props.activeSection !== 'redeem')

const adminNav = [
  { key: 'campaigns' as const, label: 'Акции', to: '/admin/campaigns', icon: LayoutGrid },
  { key: 'redeem' as const, label: 'Погашение', to: '/admin/redeem', icon: TicketCheck },
  { key: 'leads' as const, label: 'Заявки', to: '/admin/leads', icon: Users },
  { key: 'analytics' as const, label: 'Аналитика', to: '/admin/analytics', icon: BarChart3 },
  { key: 'settings' as const, label: 'Настройки', to: '/admin/settings', icon: Settings },
]

const receptionNav = [
  { key: 'redeem' as const, label: 'Погашение', to: '/admin/redeem', icon: TicketCheck },
]

const visibleNav = computed(() => (isReception.value ? receptionNav : adminNav))

const currentUser = computed(() => {
  const name = user.value?.name || 'Сотрудник'
  const parts = name.trim().split(/\s+/)
  const initials =
    parts.length >= 2
      ? `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase()
      : name.slice(0, 2).toUpperCase()
  return {
    initials,
    name,
    roleLabel: isReception.value ? 'Ресепшн' : 'Администратор',
  }
})

async function handleSignOut() {
  if (signingOut.value) return
  signingOut.value = true
  try {
    await signOut()
  } finally {
    signingOut.value = false
  }
}

watch(
  () => route.fullPath,
  () => {
    mobileMenuOpen.value = false
  }
)
</script>

<template>
  <div data-surface="admin" class="flex min-h-dvh flex-col bg-canvas text-ink antialiased">
    <!-- Unified Single-Row Clinic Portal Topbar -->
    <header class="no-print sticky top-0 z-30 border-b border-border bg-surface">
      <div
        class="mx-auto flex h-15 items-center justify-between gap-4 px-4 sm:px-6"
        :class="fullWidth ? 'max-w-none' : 'max-w-[1200px]'"
      >
        <div class="flex min-w-0 items-center gap-6">
          <NuxtLink
            :to="isReception ? '/admin/redeem' : '/admin/campaigns'"
            aria-label="Кабинет Re’Me Clinic"
            class="flex min-h-11 shrink-0 items-center gap-2.5"
          >
            <RemeMark variant="wordmark" crop="trimmed" class="h-[18px] w-auto text-ink" />
          </NuxtLink>

          <nav aria-label="Разделы портала клиники" class="hidden h-15 items-center gap-5 md:flex">
            <NuxtLink
              v-for="item in visibleNav"
              :key="item.key"
              :to="item.to"
              :aria-current="activeSection === item.key ? 'page' : undefined"
              class="relative inline-flex h-full shrink-0 items-center gap-1.5 text-[13px] font-medium transition-colors"
              :class="
                activeSection === item.key
                  ? 'text-ink'
                  : 'text-ink-secondary [@media(hover:hover)]:hover:text-ink'
              "
            >
              <span>{{ item.label }}</span>
              <span
                v-if="activeSection === item.key"
                aria-hidden="true"
                class="absolute inset-x-0 bottom-0 h-[2px] bg-accent"
              />
            </NuxtLink>
          </nav>
        </div>

        <!-- Staff Identity + Sign Out -->
        <div aria-label="Кабинет Re’Me Clinic" class="flex min-h-11 shrink-0 items-center gap-2.5">
          <div class="hidden items-center gap-2 sm:flex">
            <span
              class="flex h-7 w-7 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-accent-ink"
            >
              {{ currentUser.initials }}
            </span>
            <div class="hidden text-left xl:block">
              <p class="text-xs leading-tight font-medium text-ink">{{ currentUser.name }}</p>
              <p class="text-[10.5px] leading-tight text-ink-secondary">
                {{ currentUser.roleLabel }}
              </p>
            </div>
          </div>

          <button
            type="button"
            :disabled="signingOut"
            aria-label="Выйти из кабинета"
            title="Выйти из кабинета"
            class="hidden size-11 items-center justify-center rounded-control text-ink-secondary transition-colors hover:bg-surface-elevated hover:text-ink disabled:opacity-50 md:inline-flex"
            @click="handleSignOut"
          >
            <LogOut class="h-3.5 w-3.5" />
          </button>

          <button
            ref="mobileMenuButton"
            type="button"
            aria-label="Меню разделов"
            :aria-expanded="mobileMenuOpen"
            :aria-controls="mobileMenuId"
            class="inline-flex size-11 items-center justify-center rounded-control border border-border bg-surface text-ink md:hidden"
            @click="mobileMenuOpen = !mobileMenuOpen"
            @keydown.esc="closeMobileMenu"
          >
            <X v-if="mobileMenuOpen" class="h-4 w-4" />
            <Menu v-else class="h-4 w-4" />
          </button>
        </div>
      </div>

      <!-- Mobile Navigation Drawer -->
      <div
        v-show="mobileMenuOpen"
        :id="mobileMenuId"
        class="border-t border-border bg-surface px-4 py-3 md:hidden"
        @keydown.esc="closeMobileMenu"
      >
        <nav aria-label="Разделы портала клиники" class="space-y-1">
          <NuxtLink
            v-for="item in visibleNav"
            :key="item.key"
            :to="item.to"
            :aria-current="activeSection === item.key ? 'page' : undefined"
            class="flex min-h-11 items-center gap-2.5 rounded-control px-3 text-sm font-medium"
            :class="
              activeSection === item.key
                ? 'bg-surface-elevated text-ink'
                : 'text-ink-secondary hover:bg-canvas'
            "
          >
            <component :is="item.icon" class="h-4 w-4 text-accent" />
            <span>{{ item.label }}</span>
          </NuxtLink>
        </nav>

        <div class="mt-3 flex items-center justify-between border-t border-border pt-3">
          <div class="text-xs">
            <p class="font-medium text-ink">{{ currentUser.name }}</p>
            <p class="text-[11px] text-ink-secondary">{{ currentUser.roleLabel }}</p>
          </div>
          <button
            type="button"
            :disabled="signingOut"
            class="inline-flex min-h-10 items-center gap-1.5 rounded-control border border-border px-3 text-xs font-medium text-ink-secondary hover:text-ink"
            @click="handleSignOut"
          >
            <LogOut class="h-3.5 w-3.5" />
            <span>Выйти</span>
          </button>
        </div>
      </div>
    </header>

    <!-- Main Workspace Region -->
    <main
      class="mx-auto w-full flex-1 px-4 py-6 sm:px-6 sm:py-8"
      :class="fullWidth ? 'max-w-none' : narrow ? 'max-w-[920px]' : 'max-w-[1200px]'"
    >
      <div
        v-if="isReceptionBlocked"
        class="mx-auto max-w-md rounded-card border border-border bg-surface p-6 text-center"
      >
        <h1 class="text-base font-semibold text-ink">Раздел доступен только администратору</h1>
        <p class="mt-1.5 text-xs leading-relaxed text-ink-secondary">
          Для роли «Ресепшн» открыт рабочий экран проверки и погашения подарков.
        </p>
        <div class="mt-4 flex justify-center">
          <NuxtLink
            to="/admin/redeem"
            class="inline-flex h-9 items-center rounded-control bg-accent px-4 text-xs font-medium text-accent-ink hover:bg-accent-hover"
          >
            Перейти к погашению
          </NuxtLink>
        </div>
      </div>

      <template v-else>
        <div
          v-if="pageTitle || $slots.actions"
          class="mb-6 flex flex-wrap items-end justify-between gap-3"
        >
          <div v-if="pageTitle" class="min-w-0">
            <h1 class="text-2xl leading-tight font-semibold tracking-tight text-ink sm:text-3xl">
              {{ pageTitle }}
            </h1>
            <p
              v-if="pageSubtitle"
              class="mt-1 text-xs leading-relaxed text-ink-secondary sm:text-sm"
            >
              {{ pageSubtitle }}
            </p>
          </div>
          <div v-if="$slots.actions" class="flex flex-wrap items-center gap-2">
            <slot name="actions" />
          </div>
        </div>

        <slot />
      </template>
    </main>
  </div>
</template>
