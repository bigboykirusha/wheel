<script setup lang="ts">
import UiButton from '~/components/ui/UiButton.vue'
import UiSelect from '~/components/ui/UiSelect.vue'
import { CONTACT_NOTES } from '~~/shared/constants/domain'
import { extractApiErrorMessage } from '~/composables/useStaffAuth'
import { useToast } from '~/composables/useToast'
import type { FollowUpStatus } from '~~/shared/constants/domain'
import type { LeadDetailDTO } from '~~/shared/domain/lead-detail'
import { updateLeadFollowUpSchema } from '~~/shared/schemas/admin'
const props = defineProps<{
  lead: Pick<LeadDetailDTO, 'opaqueId' | 'followUpStatus' | 'staffNote' | 'isErased'>
}>()
const emit = defineEmits<{ saved: [] }>()
const toast = useToast()
const followUpStatus = ref<FollowUpStatus>(props.lead.followUpStatus)
const staffNote = ref('')
const savingFollowUp = ref(false)
const changed = computed(
  () => followUpStatus.value !== props.lead.followUpStatus || staffNote.value !== ''
)

const contactNotes = [
  { value: '', label: 'Без отметки' },
  ...CONTACT_NOTES.map((value) => ({ value, label: value })),
]
const followUpOptions = [
  { value: 'NEW', label: 'Новая заявка' },
  { value: 'CONTACTED', label: 'Связались с пациентом' },
  { value: 'BOOKED', label: 'Записан на приём' },
  { value: 'WON', label: 'Визит состоялся' },
  { value: 'LOST', label: 'Отказ / не актуально' },
]

// A Telegram refresh must preserve an unsubmitted selection for this lead.
watch(
  () => props.lead.followUpStatus,
  (status, previous) => {
    if (followUpStatus.value === previous) followUpStatus.value = status
  }
)

async function saveFollowUp() {
  if (savingFollowUp.value || props.lead.isErased || !changed.value) return
  const body = updateLeadFollowUpSchema.safeParse({
    followUpStatus:
      followUpStatus.value === props.lead.followUpStatus ? undefined : followUpStatus.value,
    followUpNote: staffNote.value || undefined,
  })
  if (!body.success) {
    toast.error('Проверьте статус и отметку')
    return
  }
  savingFollowUp.value = true
  try {
    await $fetch(`/api/admin/leads/${props.lead.opaqueId}/followup`, {
      method: 'PATCH',
      body: body.data,
    })
    staffNote.value = ''
    toast.success('Изменения сохранены')
    emit('saved')
  } catch (err) {
    toast.error('Не удалось сохранить', extractApiErrorMessage(err))
  } finally {
    savingFollowUp.value = false
  }
}
</script>
<template>
  <section class="rounded-card border border-border bg-surface p-5">
    <h2 class="text-body-lg font-semibold text-ink">Обработка заявки</h2>
    <div class="mt-3 space-y-3">
      <UiSelect
        v-model="followUpStatus"
        label="Этап работы"
        :options="followUpOptions"
        :disabled="lead.isErased || savingFollowUp"
      />
      <p v-if="lead.staffNote" class="whitespace-pre-line text-label text-ink-secondary">
        {{ lead.staffNote }}
      </p>
      <UiSelect
        v-model="staffNote"
        label="Отметка администратора"
        :options="contactNotes"
        :disabled="lead.isErased || savingFollowUp"
      />
      <UiButton
        variant="secondary"
        size="sm"
        :disabled="lead.isErased || !changed"
        :loading="savingFollowUp"
        @click="saveFollowUp"
      >
        Сохранить изменения
      </UiButton>
    </div>
  </section>
</template>
