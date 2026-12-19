<script setup lang="ts">
import { CalendarClock, RotateCcw, TicketCheck, XCircle } from '@lucide/vue'
import CertificateTerms from '~/components/admin/CertificateTerms.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiDialog from '~/components/ui/UiDialog.vue'
import UiInput from '~/components/ui/UiInput.vue'
import UiSelect from '~/components/ui/UiSelect.vue'
import { REDEMPTION_NOTES, OPERATION_REASONS } from '~~/shared/constants/domain'
import { extractApiErrorMessage } from '~/composables/useStaffAuth'
import { useToast } from '~/composables/useToast'
import { formatMskDateYmd } from '~~/shared/domain/msk'
import type { LeadDetailDTO } from '~~/shared/domain/lead-detail'
import {
  extendEntitlementSchema,
  redeemEntitlementSchema,
  unredeemEntitlementSchema,
  voidEntitlementSchema,
} from '~~/shared/schemas/admin'
const props = defineProps<{ lead: LeadDetailDTO }>()
const emit = defineEmits<{ saved: [] }>()
const toast = useToast()
const actions = {
  redeem: {
    title: 'Погасить сертификат',
    submit: 'Погасить',
    label: 'Заметка администратора',
    description: 'Сверьте услугу и сумму чека с условиями подарка.',
    schema: redeemEntitlementSchema,
    success: 'Сертификат погашен',
  },
  extend: {
    title: 'Продлить срок действия',
    submit: 'Продлить срок',
    label: 'Причина продления',
    description: 'Новый срок действует до 23:59 МСК выбранной даты включительно.',
    schema: extendEntitlementSchema,
    success: 'Срок действия продлён',
  },
  void: {
    title: 'Аннулировать сертификат',
    submit: 'Аннулировать',
    label: 'Причина аннулирования',
    description:
      'Остаток тиража и право на повторное участие не восстановятся. Гость потеряет доступ к сертификату.',
    schema: voidEntitlementSchema,
    success: 'Сертификат аннулирован',
  },
  unredeem: {
    title: 'Отменить погашение',
    submit: 'Отменить погашение',
    label: 'Причина отмены погашения',
    description:
      'Сертификат снова станет действующим, если его срок ещё не истёк. Действие сохранится в журнале.',
    schema: unredeemEntitlementSchema,
    success: 'Погашение отменено',
  },
}
type Action = keyof typeof actions
const action = ref<Action>('redeem')
const dialog = computed(() => actions[action.value])
const opened = ref(false)
const busy = ref(false)
const selection = ref('')
const nextDate = ref('')
const minDate = ref('')
const maxDate = ref('')
const error = ref('')
const dateError = ref('')
const reasons = [
  { value: '', label: 'Выберите причину', disabled: true },
  ...OPERATION_REASONS.map((value) => ({ value, label: value })),
]
const redemptionNotes = [
  { value: '', label: 'Без отметки' },
  ...REDEMPTION_NOTES.map((value) => ({ value, label: value })),
]

function open(value: Action) {
  if (busy.value) return
  action.value = value
  selection.value = ''
  error.value = ''
  dateError.value = ''
  if (value === 'extend') {
    const now = Date.now()
    const day = 86_400_000
    const expiry = props.lead.expiresAtMs
    minDate.value = formatMskDateYmd(Math.max(now, expiry + day))
    maxDate.value = formatMskDateYmd(now + 366 * day)
    nextDate.value = formatMskDateYmd(Math.min(Math.max(now, expiry) + 14 * day, now + 366 * day))
  }
  opened.value = true
}
async function submit() {
  if (busy.value) return
  const body = dialog.value.schema.safeParse(
    action.value === 'redeem'
      ? { note: selection.value }
      : {
          reason: selection.value,
          ...(action.value === 'extend' ? { newExpiresDate: nextDate.value } : {}),
        }
  )
  // Each field states its own problem: an empty reason and a bad date can come together.
  dateError.value =
    !body.success && body.error.issues.some((issue) => issue.path[0] === 'newExpiresDate')
      ? 'Проверьте дату окончания.'
      : ''
  error.value = !body.success && !selection.value ? 'Выберите причину.' : ''
  if (!body.success) {
    if (!dateError.value && !error.value) error.value = 'Проверьте поля формы.'
    return
  }
  busy.value = true
  try {
    await $fetch(`/api/admin/entitlements/${props.lead.entitlementId}/${action.value}`, {
      method: 'POST',
      body: body.data,
    })
    opened.value = false
    toast.success(dialog.value.success)
    emit('saved')
  } catch (err) {
    error.value = extractApiErrorMessage(err, 'Не удалось изменить сертификат.')
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <div class="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
    <UiButton
      v-if="lead.status === 'ISSUED'"
      variant="primary"
      size="sm"
      class="max-sm:col-span-2"
      @click="open('redeem')"
    >
      <TicketCheck aria-hidden="true" class="size-4" />
      <span>Погасить</span>
    </UiButton>
    <UiButton
      v-if="lead.status === 'ISSUED' || lead.status === 'EXPIRED'"
      variant="secondary"
      size="sm"
      @click="open('extend')"
    >
      <CalendarClock aria-hidden="true" class="size-4" />
      <!-- A phone half-width cell fits «Продлить»; the name stays «Продлить срок». -->
      <span>Продлить<span class="max-sm:sr-only"> срок</span></span>
    </UiButton>
    <UiButton
      v-if="lead.status === 'ISSUED' || lead.status === 'EXPIRED'"
      variant="danger-quiet"
      size="sm"
      @click="open('void')"
    >
      <XCircle aria-hidden="true" class="size-4" />
      <span>Аннулировать</span>
    </UiButton>
    <UiButton
      v-if="lead.status === 'REDEEMED'"
      variant="secondary"
      size="sm"
      class="max-sm:col-span-2"
      @click="open('unredeem')"
    >
      <RotateCcw aria-hidden="true" class="size-4" />
      <span>Отменить погашение</span>
    </UiButton>
  </div>
  <UiDialog
    v-model:open="opened"
    :dismissible="!busy"
    :title="dialog.title"
    :description="dialog.description"
    size="sm"
  >
    <form id="lead-certificate-form" class="space-y-3" @submit.prevent="submit">
      <div
        class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-body wrap-anywhere"
      >
        <span class="font-mono font-semibold text-ink">{{ lead.code }}</span>
        <span v-if="lead.codeMode === 'STATIC'" class="tabular-nums">{{
          lead.phoneFormatted
        }}</span>
      </div>
      <CertificateTerms v-if="action === 'redeem'" :item="lead" class="text-data" />
      <UiInput
        v-if="action === 'extend'"
        v-model="nextDate"
        type="date"
        :min="minDate"
        :max="maxDate"
        label="Новая дата окончания (МСК)"
        hint="Позже текущего срока, не дальше года вперёд"
        :error="dateError"
        size="md"
        required
        :disabled="busy"
        @update:model-value="dateError = ''"
      />
      <UiSelect
        v-model="selection"
        :label="dialog.label"
        :options="action === 'redeem' ? redemptionNotes : reasons"
        :required="action !== 'redeem'"
        :disabled="busy"
        @update:model-value="error = ''"
      />
      <p v-if="error" role="alert" class="text-label text-status-danger">{{ error }}</p>
    </form>
    <template #footer>
      <UiButton variant="secondary" size="lg" :disabled="busy" @click="opened = false"
        >Отмена</UiButton
      >
      <UiButton
        form="lead-certificate-form"
        type="submit"
        :variant="action === 'void' ? 'danger' : 'primary'"
        size="lg"
        :loading="busy"
        >{{ dialog.submit }}</UiButton
      >
    </template>
  </UiDialog>
</template>
