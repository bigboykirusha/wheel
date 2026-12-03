<script setup lang="ts">
import { Check, Copy, ShieldCheck } from '@lucide/vue'
import QrCodeSvg from '~/components/ui/QrCodeSvg.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiDialog from '~/components/ui/UiDialog.vue'
import UiInput from '~/components/ui/UiInput.vue'
import { extractApiErrorMessage, useStaffAuth } from '~/composables/useStaffAuth'
import { useToast } from '~/composables/useToast'
import { copyTextSafely } from '~/utils/clipboard'

const props = withDefaults(defineProps<{ showTrigger?: boolean }>(), { showTrigger: true })
const emit = defineEmits<{ changed: [] }>()
const { user, fetchMe } = useStaffAuth()
const toast = useToast()

// Optional self-service 2FA state
const mfaDialogOpen = ref(false)
const mfaMode = ref<'enable' | 'disable'>('enable')
const mfaPassword = ref('')
const mfaTotpUri = ref('')
const mfaBackupCodes = ref<string[]>([])
const mfaCode = ref('')
const mfaBusy = ref(false)
const copiedBackup = ref(false)

function openOptionalMfa(mode: 'enable' | 'disable') {
  mfaMode.value = mode
  mfaPassword.value = ''
  mfaTotpUri.value = ''
  mfaBackupCodes.value = []
  mfaCode.value = ''
  copiedBackup.value = false
  mfaDialogOpen.value = true
}

async function startOptionalMfaSetup() {
  if (!mfaPassword.value || mfaBusy.value) return
  mfaBusy.value = true
  try {
    const res = await $fetch<{ totpURI: string; backupCodes: string[] }>(
      '/api/auth/two-factor/enable',
      {
        method: 'POST',
        body: { password: mfaPassword.value },
      }
    )
    mfaTotpUri.value = res.totpURI
    mfaBackupCodes.value = res.backupCodes || []
  } catch (err) {
    toast.error(
      'Не удалось подготовить 2FA',
      extractApiErrorMessage(err, 'Проверьте текущий пароль.')
    )
  } finally {
    mfaBusy.value = false
  }
}

async function confirmOptionalMfaEnable() {
  const code = mfaCode.value.replace(/\s+/g, '')
  if (code.length !== 6 || mfaBusy.value) return
  mfaBusy.value = true
  try {
    await $fetch('/api/auth/two-factor/verify-totp', {
      method: 'POST',
      body: { code },
    })
    mfaDialogOpen.value = false
    toast.success('Двухфакторная защита включена')
    await fetchMe(true)
    emit('changed')
  } catch (err) {
    toast.error('Неверный 6-значный код', extractApiErrorMessage(err))
  } finally {
    mfaBusy.value = false
  }
}

async function confirmOptionalMfaDisable() {
  if (!mfaPassword.value || mfaBusy.value) return
  mfaBusy.value = true
  try {
    await $fetch('/api/auth/two-factor/disable', {
      method: 'POST',
      body: { password: mfaPassword.value },
    })
    mfaDialogOpen.value = false
    toast.info('Двухфакторная защита отключена')
    await fetchMe(true)
    emit('changed')
  } catch (err) {
    toast.error(
      'Не удалось отключить 2FA',
      extractApiErrorMessage(err, 'Проверьте текущий пароль.')
    )
  } finally {
    mfaBusy.value = false
  }
}

// The staff menu opens the same flow without rendering the inline buttons.
defineExpose({
  open: () => openOptionalMfa(user.value?.twoFactorEnabled ? 'disable' : 'enable'),
})

async function copyMfaBackupCodes() {
  const ok = await copyTextSafely(mfaBackupCodes.value.join('\n'))
  if (ok) {
    copiedBackup.value = true
    toast.success('Резервные коды скопированы')
    window.setTimeout(() => {
      copiedBackup.value = false
    }, 2000)
  }
}
</script>

<template>
  <template v-if="props.showTrigger">
    <UiButton
      v-if="!user?.twoFactorEnabled"
      variant="secondary"
      size="sm"
      @click="openOptionalMfa('enable')"
    >
      <ShieldCheck aria-hidden="true" class="size-4" />
      <span>Подключить 2FA</span>
    </UiButton>
    <UiButton v-else variant="secondary" size="sm" @click="openOptionalMfa('disable')">
      Отключить 2FA
    </UiButton>
  </template>
  <!-- Optional Self-Service 2FA Dialog -->
  <UiDialog
    v-model:open="mfaDialogOpen"
    :title="
      mfaMode === 'enable' ? 'Подключение двухфакторной защиты' : 'Отключение двухфакторной защиты'
    "
    size="sm"
  >
    <template v-if="mfaMode === 'enable'">
      <form v-if="!mfaTotpUri" class="space-y-3" @submit.prevent="startOptionalMfaSetup">
        <p class="text-body text-ink-secondary">
          Подтвердите ваш текущий пароль, чтобы сгенерировать QR-код для приложения Яндекс Ключ или
          Google Authenticator.
        </p>
        <UiInput
          v-model="mfaPassword"
          type="password"
          label="Текущий пароль"
          autocomplete="current-password"
          size="md"
          required
        />
        <UiButton type="submit" variant="primary" size="lg" block :loading="mfaBusy">
          Показать QR-код
        </UiButton>
      </form>

      <form v-else class="space-y-3.5" @submit.prevent="confirmOptionalMfaEnable">
        <div class="flex flex-col items-center rounded-card border border-border bg-canvas p-4">
          <div class="h-40 w-40 rounded-control border border-border bg-surface p-2">
            <QrCodeSvg :seed="mfaTotpUri" fg-color="#18181B" />
          </div>
          <p class="mt-2 text-center text-caption text-ink-secondary">
            Отсканируйте код в приложении-аутентификаторе
          </p>
        </div>

        <div
          v-if="mfaBackupCodes.length > 0"
          class="rounded-control border border-border bg-canvas p-3"
        >
          <div class="flex items-center justify-between">
            <span class="text-label font-semibold text-ink">Резервные коды</span>
            <button
              type="button"
              class="-my-2 -mr-2 inline-flex min-h-11 items-center gap-1.5 rounded-control px-2 text-label font-medium text-accent dense:min-h-9 [@media(hover:hover)]:hover:underline"
              @click="copyMfaBackupCodes"
            >
              <Check v-if="copiedBackup" aria-hidden="true" class="size-3.5 text-status-success" />
              <Copy v-else aria-hidden="true" class="size-3.5" />
              <span>{{ copiedBackup ? 'Скопировано' : 'Копировать' }}</span>
            </button>
          </div>
          <div class="mt-2 grid grid-cols-2 gap-1.5 font-mono text-caption text-ink tabular-nums">
            <span
              v-for="bc in mfaBackupCodes"
              :key="bc"
              class="rounded bg-surface px-2 py-1 text-center"
            >
              {{ bc }}
            </span>
          </div>
        </div>

        <UiInput
          v-model="mfaCode"
          type="text"
          inputmode="numeric"
          autocomplete="one-time-code"
          label="6-значный код из приложения"
          placeholder="000000"
          maxlength="6"
          mono
          required
        />
        <UiButton type="submit" variant="primary" size="lg" block :loading="mfaBusy">
          Подтвердить и включить
        </UiButton>
      </form>
    </template>

    <form v-else class="space-y-3" @submit.prevent="confirmOptionalMfaDisable">
      <p class="text-body text-ink-secondary">
        Введите текущий пароль, чтобы отключить запрос одноразового кода при входе.
      </p>
      <UiInput
        v-model="mfaPassword"
        type="password"
        label="Текущий пароль"
        autocomplete="current-password"
        size="md"
        required
      />
      <UiButton type="submit" variant="danger" size="lg" block :loading="mfaBusy">
        Отключить 2FA
      </UiButton>
    </form>
  </UiDialog>
</template>
