<script setup lang="ts">
import { AlertTriangle, Eye, EyeOff } from '@lucide/vue'
import RemeMark from '~/components/brand/RemeMark.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiInput from '~/components/ui/UiInput.vue'
import { extractApiErrorMessage, useStaffAuth } from '~/composables/useStaffAuth'

definePageMeta({ layout: false })

useSeoMeta({
  title: 'Вход в кабинет — Re’Me Clinic',
})

const route = useRoute()
const { fetchMe, user } = useStaffAuth()

const email = ref('')
const password = ref('')
const showPassword = ref(false)
const errorMsg = ref<string | null>(
  route.query.expired === '1'
    ? 'Сессия закончилась. Войдите снова — вернём на ту же страницу.'
    : null
)
const submitting = ref(false)

function getPostLoginPath(role: 'admin_marketer' | 'reception') {
  const next = typeof route.query.next === 'string' ? route.query.next : ''
  if (next.startsWith('/admin/') && !next.startsWith('/admin/login')) {
    if (role === 'reception' && !next.startsWith('/admin/redeem')) {
      return '/admin/redeem'
    }
    return next
  }
  return role === 'reception' ? '/admin/redeem' : '/admin/campaigns'
}

// Signed-in staff skip the form. The check runs while the page renders on the server, so a
// signed-out browser never logs the expected 401 and a signed-in one never sees the form flash.
// A client-side visit (after sign-out or a session check) reuses the state the app already has.
onMounted(() => {
  if (user.value) void navigateTo(getPostLoginPath(user.value.role))
})
if (import.meta.server) {
  const session = await fetchMe(true)
  if (session?.user) await navigateTo(getPostLoginPath(session.user.role), { redirectCode: 302 })
}

async function submitCredentials() {
  const cleanEmail = email.value.trim().toLowerCase()
  if (!cleanEmail || !password.value) {
    errorMsg.value = 'Введите рабочую почту и пароль сотрудника.'
    return
  }

  errorMsg.value = null
  submitting.value = true
  try {
    await $fetch('/api/auth/sign-in/email', {
      method: 'POST',
      body: {
        email: cleanEmail,
        password: password.value,
      },
    })

    const me = await fetchMe(true)
    if (!me?.user) {
      errorMsg.value = 'Не удалось проверить сессию. Попробуйте ещё раз.'
      return
    }

    await navigateTo(getPostLoginPath(me.user.role))
  } catch (err) {
    errorMsg.value = extractApiErrorMessage(err, 'Неверная рабочая почта или пароль.')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div
    data-surface="admin"
    class="flex min-h-dvh flex-col items-center justify-center bg-canvas px-4 py-6 text-ink antialiased"
  >
    <main class="w-full max-w-[420px]">
      <div class="rounded-card border border-border bg-surface p-5 sm:p-8">
        <!-- Brand Header -->
        <div class="flex items-center border-b border-border pb-4 sm:pb-5">
          <div class="flex items-center gap-2.5">
            <RemeMark variant="wordmark" crop="trimmed" class="h-[20px] w-auto text-ink" />
            <span class="border-l border-border pl-2.5 text-label font-medium text-ink-secondary">
              Кабинет клиники
            </span>
          </div>
        </div>

        <form class="mt-5 space-y-4 sm:mt-6" novalidate @submit.prevent="submitCredentials">
          <div>
            <h1 class="text-title font-semibold text-ink">Вход для сотрудников</h1>
            <p class="mt-1 text-caption leading-relaxed text-ink-secondary">
              Введите рабочую почту и пароль, выданные администратором клиники.
            </p>
          </div>

          <UiInput
            v-model="email"
            type="email"
            inputmode="email"
            label="Рабочая почта"
            autocomplete="username"
            :spellcheck="false"
            size="md"
            placeholder="name@reme-clinic.ru"
            required
          />

          <UiInput
            v-model="password"
            :type="showPassword ? 'text' : 'password'"
            label="Пароль"
            autocomplete="current-password"
            size="md"
            required
          >
            <template #trailing>
              <button
                type="button"
                :aria-label="showPassword ? 'Скрыть символы' : 'Показать символы'"
                class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-sm text-ink-secondary focus-visible:outline-2 focus-visible:outline-focus dense:min-h-9 hover:text-ink"
                @click="showPassword = !showPassword"
              >
                <EyeOff v-if="showPassword" aria-hidden="true" class="size-4" />
                <Eye v-else aria-hidden="true" class="size-4" />
              </button>
            </template>
          </UiInput>

          <div
            v-if="errorMsg"
            role="alert"
            class="flex items-start gap-2 rounded-control border border-status-danger-border bg-status-danger-bg px-3 py-2.5 text-caption font-medium text-status-danger"
          >
            <AlertTriangle aria-hidden="true" class="mt-0.5 size-4 shrink-0" />
            <span>{{ errorMsg }}</span>
          </div>

          <UiButton type="submit" variant="primary" size="lg" block :loading="submitting">
            Войти
          </UiButton>
        </form>
      </div>
    </main>
  </div>
</template>
