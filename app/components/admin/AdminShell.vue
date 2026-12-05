<script setup lang="ts">
import {
  BarChart3,
  ChevronDown,
  LayoutGrid,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  TicketCheck,
  Users,
  X,
} from '@lucide/vue'
import StaffMfaSettings from '~/components/admin/StaffMfaSettings.vue'
import RemeMark from '~/components/brand/RemeMark.vue'
import UiMenu, { type MenuItem } from '~/components/ui/UiMenu.vue'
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
const mainId = useId()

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

// Account actions live in the staff menu, not on work screens: 2FA is optional (docs/engineering/04).
const mfa = ref<InstanceType<typeof StaffMfaSettings> | null>(null)
const mfaStatus = computed(() => (user.value?.twoFactorEnabled ? 'Включена' : 'Не включена'))
const staffMenu = computed<MenuItem[]>(() => [
  {
    id: 'mfa',
    label: 'Двухфакторная защита',
    description: mfaStatus.value,
    icon: ShieldCheck,
  },
  {
    id: 'signout',
    label: 'Выйти',
    icon: LogOut,
    separatorBefore: true,
    disabled: signingOut.value,
  },
])

function onStaffMenu(id: string) {
  if (id === 'mfa') mfa.value?.open()
  if (id === 'signout') void handleSignOut()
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
    <a
      :href="`#${mainId}`"
      class="no-print sr-only z-40 rounded-control bg-surface px-4 py-3 font-medium focus:not-sr-only focus:absolute focus:top-2 focus:left-4"
    >
      К содержанию
    </a>
    <!-- Unified Single-Row Clinic Portal Topbar -->
    <header class="no-print sticky top-0 z-30 border-b border-border bg-surface">
      <div
        class="mx-auto flex h-15 items-center justify-between gap-4 px-4 md:px-6"
        :class="fullWidth ? 'max-w-none' : 'max-w-frame'"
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
              class="relative inline-flex h-full min-w-11 shrink-0 items-center justify-center gap-1.5 text-label font-medium transition-colors duration-[var(--duration-fast)]"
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

        <!-- Staff menu: identity, optional 2FA, sign out -->
        <div class="flex min-h-11 shrink-0 items-center gap-2.5">
          <div class="hidden md:block">
            <UiMenu :items="staffMenu" label="Меню сотрудника" @select="onStaffMenu">
              <template #trigger>
                <button
                  type="button"
                  class="inline-flex min-h-11 items-center gap-2 rounded-control py-1 pr-2 pl-1 text-left transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus dense:min-h-9 [@media(hover:hover)]:hover:bg-surface-elevated"
                >
                  <span
                    aria-hidden="true"
                    class="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-caption font-semibold text-accent-ink"
                  >
                    {{ currentUser.initials }}
                  </span>
                  <span class="sr-only">Меню сотрудника</span>
                  <!-- One line keeps the trigger on the 36px scale; the role is in the menu header. -->
                  <span class="hidden max-w-40 truncate text-label font-medium text-ink xl:block">
                    {{ currentUser.name }}
                  </span>
                  <ChevronDown aria-hidden="true" class="size-4 shrink-0 text-ink-secondary" />
                </button>
              </template>
              <template #header>
                <span class="block text-body font-semibold text-ink">{{ currentUser.name }}</span>
                <span class="block text-caption text-ink-secondary">
                  {{ currentUser.roleLabel }}
                </span>
              </template>
            </UiMenu>
          </div>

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
            <X v-if="mobileMenuOpen" aria-hidden="true" class="size-4" />
            <Menu v-else aria-hidden="true" class="size-4" />
          </button>
        </div>
      </div>

      <!-- Mobile Navigation Drawer -->
      <div
        v-show="mobileMenuOpen"
        :id="mobileMenuId"
        class="max-h-[calc(100dvh-3.75rem)] overflow-y-auto overscroll-contain border-t border-border bg-surface px-4 py-3 md:hidden"
        @keydown.esc="closeMobileMenu"
      >
        <nav aria-label="Разделы портала клиники" class="space-y-1">
          <NuxtLink
            v-for="item in visibleNav"
            :key="item.key"
            :to="item.to"
            :aria-current="activeSection === item.key ? 'page' : undefined"
            class="flex min-h-11 items-center gap-2.5 rounded-control px-3 text-body font-medium"
            :class="
              activeSection === item.key
                ? 'bg-surface-elevated text-ink'
                : 'text-ink-secondary [@media(hover:hover)]:hover:bg-canvas'
            "
          >
            <component :is="item.icon" aria-hidden="true" class="size-4 text-accent" />
            <span>{{ item.label }}</span>
          </NuxtLink>
        </nav>

        <div class="mt-3 border-t border-border pt-3">
          <p class="px-3 text-body font-medium wrap-anywhere text-ink">{{ currentUser.name }}</p>
          <p class="px-3 text-caption text-ink-secondary">{{ currentUser.roleLabel }}</p>
          <div class="mt-2 space-y-1">
            <button
              type="button"
              class="flex min-h-11 w-full items-center gap-2.5 rounded-control px-3 text-left text-body font-medium text-ink-secondary [@media(hover:hover)]:hover:bg-canvas"
              @click="mfa?.open()"
            >
              <ShieldCheck aria-hidden="true" class="size-4 text-accent" />
              <span class="min-w-0 flex-1">Двухфакторная защита</span>
              <span class="text-caption text-ink-muted">{{ mfaStatus }}</span>
            </button>
            <button
              type="button"
              :disabled="signingOut"
              class="flex min-h-11 w-full items-center gap-2.5 rounded-control px-3 text-left text-body font-medium text-ink-secondary disabled:opacity-50 [@media(hover:hover)]:hover:bg-canvas"
              @click="handleSignOut"
            >
              <LogOut aria-hidden="true" class="size-4 text-accent" />
              <span>Выйти</span>
            </button>
          </div>
        </div>
      </div>
    </header>

    <StaffMfaSettings ref="mfa" :show-trigger="false" />

    <!-- One frame: the page title shares the logo's left edge; work pages cap the column. -->
    <main
      :id="mainId"
      tabindex="-1"
      class="mx-auto w-full flex-1 px-4 py-6 md:px-6 md:py-8"
      :class="fullWidth ? 'max-w-none' : 'max-w-frame'"
    >
      <div
        v-if="isReceptionBlocked"
        class="max-w-md rounded-card border border-border bg-surface p-6"
      >
        <h1 class="text-section font-semibold text-ink">Раздел доступен только администратору</h1>
        <p class="mt-1.5 text-body text-ink-secondary">
          Для роли «Ресепшн» открыт рабочий экран проверки и погашения подарков.
        </p>
        <NuxtLink
          to="/admin/redeem"
          class="mt-4 inline-flex min-h-11 items-center rounded-control bg-accent px-4 text-body font-medium text-accent-ink dense:min-h-9 [@media(hover:hover)]:hover:bg-accent-hover"
        >
          Перейти к погашению
        </NuxtLink>
      </div>

      <div v-else :class="narrow ? 'max-w-work' : undefined">
        <div
          v-if="pageTitle || $slots.actions"
          class="mb-6 flex flex-wrap items-end justify-between gap-3"
        >
          <div v-if="pageTitle" class="min-w-0">
            <h1 class="text-title font-semibold tracking-tight text-ink md:text-title-lg">
              {{ pageTitle }}
            </h1>
            <p v-if="pageSubtitle" class="mt-1 text-body text-ink-secondary">
              {{ pageSubtitle }}
            </p>
          </div>
          <div v-if="$slots.actions" class="flex flex-wrap items-center gap-2">
            <slot name="actions" />
          </div>
        </div>

        <slot />
      </div>
    </main>
  </div>
</template>
