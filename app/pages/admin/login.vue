<script setup lang="ts">
import { AlertTriangle, ArrowLeft, Eye, EyeOff, KeyRound, ShieldCheck } from '@lucide/vue'
import RemeMark from '~/components/brand/RemeMark.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiInput from '~/components/ui/UiInput.vue'
import { extractApiErrorMessage, useStaffAuth } from '~/composables/useStaffAuth'
import { useToast } from '~/composables/useToast'

definePageMeta({ layout: false })

useSeoMeta({
  title: 'Вход в кабинет — Re’Me Clinic',
})

const route = useRoute()
const toast = useToast()
const { fetchMe } = useStaffAuth()

const step = ref<'credentials' | 'totp'>('credentials')
const email = ref('')
const password = ref('')
const showPassword = ref(false)
const totpCode = ref('')
const useRecoveryCode = ref(false)
const recoveryCode = ref('')
const errorMsg = ref<string | null>(null)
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

onMounted(async () => {
  const session = await fetchMe(true)
  if (session?.user) {
    await navigateTo(getPostLoginPath(session.user.role))
  }
})

async function submitCredentials() {
  const cleanEmail = email.value.trim().toLowerCase()
  if (!cleanEmail || !password.value) {
    errorMsg.value = 'Введите рабочую почту и пароль сотрудника.'
    return
  }

  errorMsg.value = null
  submitting.value = true
  try {
    const res = await $fetch<{ twoFactorRedirect?: boolean }>('/api/auth/sign-in/email', {
      method: 'POST',
      body: {
        email: cleanEmail,
        password: password.value,
      },
    })

    if (res?.twoFactorRedirect) {
      step.value = 'totp'
      return
    }

    const me = await fetchMe(true)
    if (!me?.user) {
      errorMsg.value = 'Не удалось проверить сессию. Попробуйте ещё раз.'
      return
    }

    toast.success('Добро пожаловать в кабинет Re’Me')
    await navigateTo(getPostLoginPath(me.user.role))
  } catch (err) {
    errorMsg.value = extractApiErrorMessage(err, 'Неверная рабочая почта или пароль.')
  } finally {
    submitting.value = false
  }
}

async function submitTotp() {
  const code = useRecoveryCode.value
    ? recoveryCode.value.trim()
    : totpCode.value.replace(/\s+/g, '')

  if (!useRecoveryCode.value && code.length < 6) {
    errorMsg.value = 'Введите 6-значный код из приложения-аутентификатора.'
    return
  }
  if (useRecoveryCode.value && code.length < 8) {
    errorMsg.value = 'Введите одноразовый резервный код восстановления.'
    return
  }

  errorMsg.value = null
  submitting.value = true
  try {
    if (useRecoveryCode.value) {
      await $fetch('/api/auth/two-factor/verify-backup-code', {
        method: 'POST',
        body: { code },
      })
    } else {
      await $fetch('/api/auth/two-factor/verify-totp', {
        method: 'POST',
        body: { code },
      })
    }

    const me = await fetchMe(true)
    if (!me?.user) {
      errorMsg.value = 'Сессия не подтверждена. Повторите вход.'
      return
    }
    toast.success('Добро пожаловать в кабинет Re’Me')
    await navigateTo(getPostLoginPath(me.user.role))
  } catch (err) {
    errorMsg.value = extractApiErrorMessage(
      err,
      useRecoveryCode.value ? 'Неверный резервный код.' : 'Неверный 6-значный код подтверждения.'
    )
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div
    data-surface="admin"
    class="flex min-h-dvh flex-col justify-between bg-canvas px-4 py-8 text-ink antialiased"
  >
    <div aria-hidden="true" class="h-4" />

    <main class="mx-auto my-8 w-full max-w-[420px]">
      <div class="rounded-card border border-border bg-surface p-6 sm:p-8">
        <!-- Brand Header -->
        <div class="flex items-center justify-between border-b border-border pb-5">
          <div class="flex items-center gap-2.5">
            <RemeMark variant="wordmark" crop="trimmed" class="h-[20px] w-auto text-ink" />
            <span class="border-l border-border pl-2.5 text-label font-medium text-ink-secondary">
              Кабинет клиники
            </span>
          </div>
        </div>

        <!-- STEP 1: EMAIL + PASSWORD -->
        <form
          v-if="step === 'credentials'"
          class="mt-6 space-y-4"
          novalidate
          @submit.prevent="submitCredentials"
        >
          <div>
            <h1 class="text-title font-semibold text-ink">Вход для сотрудников</h1>
            <p class="mt-1 text-caption leading-relaxed text-ink-secondary">
              Введите рабочую почту и пароль, выданные администратором клиники.
            </p>
          </div>

          <UiInput
            v-model="email"
            type="email"
            label="Рабочая почта"
            autocomplete="username"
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
            <template #suffix>
              <button
                type="button"
                :aria-label="showPassword ? 'Скрыть пароль' : 'Показать пароль'"
                class="-mx-2.5 inline-flex min-h-11 min-w-11 items-center justify-center dense:min-h-9 text-ink-secondary [@media(hover:hover)]:hover:text-ink"
                @click="showPassword = !showPassword"
              >
                <EyeOff v-if="showPassword" class="size-4" />
                <Eye v-else class="size-4" />
              </button>
            </template>
          </UiInput>

          <div
            v-if="errorMsg"
            role="alert"
            class="flex items-start gap-2 rounded-control border border-status-danger-border bg-status-danger-bg px-3 py-2.5 text-caption font-medium text-status-danger"
          >
            <AlertTriangle class="mt-0.5 size-3.5 shrink-0" />
            <span>{{ errorMsg }}</span>
          </div>

          <UiButton type="submit" variant="primary" size="lg" block :loading="submitting">
            Войти
          </UiButton>
        </form>

        <!-- STEP 2: OPTIONAL TOTP 2FA VERIFICATION (for enrolled accounts) -->
        <form v-else class="mt-6 space-y-4" novalidate @submit.prevent="submitTotp">
          <div class="flex items-start gap-3">
            <div
              class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F4EFE4] text-accent"
            >
              <ShieldCheck class="h-5 w-5" />
            </div>
            <div>
              <h1 class="text-section font-semibold text-ink">Дополнительная проверка</h1>
              <p class="mt-0.5 text-caption leading-relaxed text-ink-secondary">
                {{
                  useRecoveryCode
                    ? 'Введите одноразовый резервный код из сохранённого списка.'
                    : 'Введите 6-значный код из приложения-аутентификатора для'
                }}
                <strong v-if="!useRecoveryCode" class="font-medium text-ink">{{ email }}</strong>
              </p>
            </div>
          </div>

          <UiInput
            v-if="!useRecoveryCode"
            v-model="totpCode"
            type="text"
            inputmode="numeric"
            autocomplete="one-time-code"
            label="Код подтверждения (6 цифр)"
            placeholder="000000"
            maxlength="6"
            size="md"
            mono
            required
          />

          <UiInput
            v-else
            v-model="recoveryCode"
            type="text"
            label="Резервный код восстановления"
            placeholder="XXXXXXXXXX"
            size="md"
            mono
            required
          />

          <div
            v-if="errorMsg"
            role="alert"
            class="flex items-start gap-2 rounded-control border border-status-danger-border bg-status-danger-bg px-3 py-2.5 text-caption font-medium text-status-danger"
          >
            <AlertTriangle class="mt-0.5 size-3.5 shrink-0" />
            <span>{{ errorMsg }}</span>
          </div>

          <UiButton type="submit" variant="primary" size="lg" block :loading="submitting">
            Подтвердить вход
          </UiButton>

          <div class="flex items-center justify-between pt-1 text-label">
            <button
              type="button"
              class="inline-flex min-h-11 items-center gap-1 font-medium text-ink-secondary dense:min-h-9 [@media(hover:hover)]:hover:text-ink"
              @click="step = 'credentials'"
            >
              <ArrowLeft class="size-4" />
              Назад
            </button>
            <button
              type="button"
              class="inline-flex min-h-11 items-center gap-1 font-medium text-accent dense:min-h-9 [@media(hover:hover)]:hover:underline"
              @click="useRecoveryCode = !useRecoveryCode"
            >
              <KeyRound class="size-4" />
              {{ useRecoveryCode ? 'Код из приложения' : 'Резервный код' }}
            </button>
          </div>
        </form>
      </div>

      <p class="mt-5 text-center text-caption text-ink-secondary">
        Если нужно восстановить пароль, обратитесь к администратору клиники.
      </p>
    </main>

    <footer class="mx-auto w-full max-w-[420px] text-center text-caption text-ink-secondary">
      Re’Me Clinic · ООО «РАЗВИТИЕ» · Рабочий кабинет сотрудников
    </footer>
  </div>
</template>
