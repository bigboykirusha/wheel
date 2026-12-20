<script setup lang="ts">
import UiEmptyState from '~/components/ui/UiEmptyState.vue'
import UiSkeleton from '~/components/ui/UiSkeleton.vue'
import { Clock3, KeyRound, Plus, UserPlus } from '@lucide/vue'
import UiBadge from '~/components/ui/UiBadge.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiDialog from '~/components/ui/UiDialog.vue'
import UiInput from '~/components/ui/UiInput.vue'
import UiSelect from '~/components/ui/UiSelect.vue'
import { extractApiErrorMessage } from '~/composables/useStaffAuth'
import { useToast } from '~/composables/useToast'
import { STAFF_ROLE_LABELS, type StaffRole } from '~~/shared/constants/domain'
import { createStaffSchema, updateStaffSchema } from '~~/shared/schemas/admin'
interface StaffItemDTO {
  id: string
  name: string
  email: string
  role: StaffRole
  isActive: boolean
  lastLoginMsk: string
}

const toast = useToast()
const {
  data: staffRes,
  refresh: refreshStaff,
  pending: staffLoading,
  error: staffError,
} = useFetch<{ staff: StaffItemDTO[] }>('/api/admin/staff', {
  lazy: true,
  headers: import.meta.server
    ? useRequestHeaders(['cookie', 'host', 'x-forwarded-for', 'x-real-ip'])
    : undefined,
})
const staffList = computed(() => staffRes.value?.staff ?? [])

const createStaffOpen = ref(false)
const newStaffName = ref('')
const newStaffEmail = ref('')
const newStaffRole = ref<StaffRole>('reception')
const newStaffPassword = ref('')
const staffBusy = ref(false)
const createErrors = ref<Record<string, string>>({})
const resetError = ref('')
const createForm = useTemplateRef<HTMLFormElement>('createForm')
const passwordInput = useTemplateRef<InstanceType<typeof UiInput>>('passwordInput')

const resetPwdTarget = ref<StaffItemDTO | null>(null)
/** Who the password dialog names, kept while it animates out. */
const resetPwdLabel = ref('')
watch(resetPwdTarget, (target) => {
  resetPwdValue.value = ''
  resetError.value = ''
  if (target) resetPwdLabel.value = `${target.name} (${target.email})`
})
const resetPwdValue = ref('')

watch(createStaffOpen, (open) => {
  createErrors.value = {}
  if (!open) newStaffPassword.value = ''
})
const roleOptions = (['reception', 'admin_marketer'] as const).map((value) => ({
  value,
  label: STAFF_ROLE_LABELS[value],
}))

async function handleCreateStaff() {
  if (staffBusy.value) return
  createErrors.value = {}
  const input = createStaffSchema.safeParse({
    name: newStaffName.value,
    email: newStaffEmail.value,
    role: newStaffRole.value,
    password: newStaffPassword.value,
  })
  if (!input.success) {
    for (const issue of input.error.issues)
      createErrors.value[String(issue.path[0])] ??= issue.message
    await nextTick()
    createForm.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    return
  }
  staffBusy.value = true
  try {
    await $fetch('/api/admin/staff', { method: 'POST', body: input.data })
    createStaffOpen.value = false
    newStaffName.value = ''
    newStaffEmail.value = ''
    newStaffRole.value = 'reception'
    newStaffPassword.value = ''
    toast.success('Сотрудник добавлен')
    await refreshStaff()
  } catch (err) {
    createErrors.value.form = extractApiErrorMessage(err, 'Не удалось добавить сотрудника.')
    await nextTick()
    createForm.value?.querySelector<HTMLElement>('[role="alert"]')?.focus()
  } finally {
    staffBusy.value = false
  }
}

async function patchStaff(member: StaffItemDTO, body: Record<string, unknown>, successMsg: string) {
  if (staffBusy.value) return false
  staffBusy.value = true
  try {
    const input = updateStaffSchema.safeParse(body)
    if (!input.success) {
      if (resetPwdTarget.value) resetError.value = input.error.issues[0]!.message
      else toast.error('Проверьте данные сотрудника', input.error.issues[0]?.message)
      return false
    }
    await $fetch(`/api/admin/staff/${member.id}`, {
      method: 'PATCH',
      body: input.data,
    })
    toast.success(successMsg)
    await refreshStaff()
    return true
  } catch (err) {
    if (resetPwdTarget.value) resetError.value = extractApiErrorMessage(err)
    else toast.error('Операция не выполнена', extractApiErrorMessage(err))
    return false
  } finally {
    staffBusy.value = false
  }
}

async function handleResetPassword() {
  if (!resetPwdTarget.value || staffBusy.value) return
  resetError.value = ''
  const saved = await patchStaff(
    resetPwdTarget.value,
    { newPassword: resetPwdValue.value },
    'Пароль обновлён, активные сессии сотрудника завершены'
  )
  if (!saved) {
    await nextTick()
    passwordInput.value?.focus()
    return
  }
  resetPwdTarget.value = null
  resetPwdValue.value = ''
}
</script>
<template>
  <section class="mt-5 space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h2 class="text-body font-semibold text-ink">Сотрудники клиники</h2>
      <UiButton variant="primary" class="max-sm:w-full" @click="createStaffOpen = true">
        <UserPlus aria-hidden="true" class="size-4" />
        <span>Добавить сотрудника</span>
      </UiButton>
    </div>

    <div
      v-if="staffLoading && !staffList.length"
      role="status"
      aria-label="Загружаем сотрудников"
      class="ui-panel space-y-3"
    >
      <UiSkeleton v-for="n in 2" :key="n" height-class="h-11" />
    </div>
    <UiEmptyState
      v-else-if="staffError"
      role="alert"
      tone="danger"
      title="Не удалось загрузить сотрудников"
      ><UiButton variant="secondary" @click="refreshStaff()">Повторить</UiButton></UiEmptyState
    >
    <div v-else class="overflow-hidden rounded-card border border-border bg-surface">
      <table class="block w-full border-collapse text-left lg:table" role="table">
        <thead class="sr-only lg:not-sr-only lg:table-header-group" role="rowgroup">
          <tr
            role="row"
            class="border-b border-border bg-canvas text-label font-medium text-ink-secondary"
          >
            <th scope="col" role="columnheader" class="py-2.5 pr-3 pl-5 font-medium">Сотрудник</th>
            <th scope="col" role="columnheader" class="px-3 py-2.5 font-medium">Роль</th>
            <th scope="col" role="columnheader" class="px-3 py-2.5 font-medium">Статус</th>
            <th scope="col" role="columnheader" class="px-3 py-2.5 font-medium">Последний вход</th>
            <th scope="col" role="columnheader" class="py-2.5 pr-5 pl-3 text-right font-medium">
              Действия
            </th>
          </tr>
        </thead>
        <tbody
          class="block divide-y divide-surface-subtle text-label lg:table-row-group"
          role="rowgroup"
        >
          <tr
            v-for="m in staffList"
            :key="m.id"
            class="flex flex-wrap items-center gap-x-2 gap-y-3 p-4 lg:table-row lg:p-0"
            role="row"
          >
            <!-- Phones: name, then role and status side by side, then the last sign-in. -->
            <td role="cell" class="w-full min-w-0 wrap-anywhere lg:w-auto lg:py-3 lg:pr-3 lg:pl-5">
              <p class="text-data font-medium text-ink">{{ m.name }}</p>
              <p class="text-label text-ink-secondary">{{ m.email }}</p>
            </td>
            <td role="cell" class="text-label lg:px-3 lg:py-3">
              {{ STAFF_ROLE_LABELS[m.role] }}
            </td>
            <td role="cell" class="lg:px-3 lg:py-3">
              <UiBadge :tone="m.isActive ? 'success' : 'danger'" dot size="sm">
                {{ m.isActive ? 'Активен' : 'Отключён' }}
              </UiBadge>
            </td>
            <td
              role="cell"
              class="w-full text-caption text-ink-secondary tabular-nums lg:w-auto lg:px-3 lg:py-3"
            >
              <Clock3 aria-hidden="true" class="mr-1 inline size-3.5 align-text-bottom lg:hidden" />
              {{ m.lastLoginMsk }}
            </td>
            <td role="cell" class="w-full lg:w-auto lg:py-3 lg:pr-5 lg:pl-3 lg:text-right">
              <div class="flex flex-wrap items-center gap-2 lg:inline-flex lg:flex-nowrap">
                <UiButton
                  variant="secondary"
                  :disabled="staffBusy"
                  @click="
                    () => {
                      resetPwdTarget = m
                      resetPwdValue = ''
                    }
                  "
                >
                  <KeyRound aria-hidden="true" class="size-4" />
                  <span>Сменить пароль</span>
                </UiButton>
                <UiButton
                  :variant="m.isActive ? 'danger-quiet' : 'secondary'"
                  :disabled="staffBusy"
                  @click="
                    patchStaff(
                      m,
                      { isActive: !m.isActive },
                      m.isActive ? 'Доступ сотрудника отключён' : 'Доступ восстановлен'
                    )
                  "
                >
                  {{ m.isActive ? 'Отключить' : 'Включить' }}
                </UiButton>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>

  <!-- Create Staff Dialog -->
  <UiDialog
    v-model:open="createStaffOpen"
    :dismissible="!staffBusy"
    title="Новый сотрудник клиники"
    size="sm"
  >
    <form
      id="create-staff-form"
      ref="createForm"
      class="space-y-3"
      novalidate
      @submit.prevent="handleCreateStaff"
    >
      <p v-if="createErrors.form" role="alert" tabindex="-1" class="text-body text-status-danger">
        {{ createErrors.form }}
      </p>
      <UiInput
        v-model="newStaffName"
        :error="createErrors.name"
        :maxlength="120"
        :disabled="staffBusy"
        label="Имя и фамилия"
        placeholder="Мария Иванова"
        autocomplete="off"
        required
        @update:model-value="delete createErrors.name"
      />
      <UiInput
        v-model="newStaffEmail"
        :error="createErrors.email"
        :maxlength="160"
        :disabled="staffBusy"
        type="email"
        inputmode="email"
        autocomplete="off"
        :spellcheck="false"
        label="Рабочая почта"
        placeholder="maria@reme-clinic.ru"
        required
        @update:model-value="delete createErrors.email"
      />
      <UiSelect
        v-model="newStaffRole"
        :disabled="staffBusy"
        label="Уровень доступа"
        :options="roleOptions"
        :hint="
          newStaffRole === 'reception'
            ? 'Проверка и погашение сертификатов, напоминания о подарках.'
            : 'Полный доступ к акциям, заявкам и настройкам клиники.'
        "
      />
      <UiInput
        v-model="newStaffPassword"
        :error="createErrors.password"
        :maxlength="128"
        :disabled="staffBusy"
        type="password"
        autocomplete="new-password"
        label="Пароль для входа"
        hint="Не менее 12 символов."
        required
        @update:model-value="delete createErrors.password"
      />
    </form>
    <template #footer>
      <UiButton variant="secondary" :disabled="staffBusy" @click="createStaffOpen = false"
        >Отмена</UiButton
      >
      <UiButton form="create-staff-form" type="submit" variant="primary" :loading="staffBusy">
        <Plus aria-hidden="true" class="size-4" />
        <span>Добавить</span>
      </UiButton>
    </template>
  </UiDialog>

  <!-- Reset Staff Password Dialog -->
  <UiDialog
    :open="Boolean(resetPwdTarget)"
    :dismissible="!staffBusy"
    title="Сменить пароль сотрудника"
    :description="resetPwdLabel"
    size="sm"
    @update:open="(v) => !v && (resetPwdTarget = null)"
  >
    <form id="reset-staff-pwd-form" novalidate @submit.prevent="handleResetPassword">
      <UiInput
        ref="passwordInput"
        v-model="resetPwdValue"
        :error="resetError"
        :disabled="staffBusy"
        :maxlength="128"
        type="password"
        autocomplete="new-password"
        label="Новый пароль"
        hint="Не менее 12 символов. Открытые сессии сотрудника будут завершены."
        required
        @update:model-value="resetError = ''"
      />
    </form>
    <template #footer>
      <UiButton variant="secondary" :disabled="staffBusy" @click="resetPwdTarget = null"
        >Отмена</UiButton
      >
      <UiButton form="reset-staff-pwd-form" type="submit" variant="primary" :loading="staffBusy">
        Сохранить пароль
      </UiButton>
    </template>
  </UiDialog>
</template>
