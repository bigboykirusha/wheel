<script setup lang="ts">
import type { CampaignEditorPayload } from '~~/shared/schemas/campaign'
import UiDialog from '~/components/ui/UiDialog.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiSelect from '~/components/ui/UiSelect.vue'
import CampaignChanges from './CampaignChanges.vue'

const props = defineProps<{ campaignId: string; draft: CampaignEditorPayload; dirty: boolean }>()
const emit = defineEmits<{ restore: [payload: CampaignEditorPayload] }>()
const open = defineModel<boolean>('open', { required: true })
const selected = ref('')
const data = shallowRef<{
  versions: { revision: number; published: string }[]
  editor: CampaignEditorPayload | null
  revision?: number
}>()
const loading = ref(false)
const failed = ref(false)
/** Bumped by «Повторить» to load the same version again. */
const attempt = ref(0)
const options = computed(
  () =>
    data.value?.versions.map((v) => ({
      value: String(v.revision),
      label: 'Версия ' + v.revision + ' · ' + v.published + ' МСК',
    })) ?? []
)
watch([open, selected, attempt], async ([visible, revision], _, cleanup) => {
  if (!visible) return
  const controller = new AbortController()
  cleanup(() => controller.abort())
  loading.value = true
  failed.value = false
  try {
    const result = await $fetch<NonNullable<typeof data.value>>(
      '/api/admin/campaigns/' + props.campaignId + '/versions',
      {
        query: { revision: revision || undefined },
        signal: controller.signal,
      }
    )
    if (!controller.signal.aborted) data.value = result
  } catch {
    if (!controller.signal.aborted) failed.value = true
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
})
function restore() {
  if (!data.value?.editor || loading.value || failed.value) return
  emit('restore', data.value.editor)
  open.value = false
}
</script>
<template>
  <UiDialog
    v-model:open="open"
    title="История публикаций"
    description="Сравните открытый черновик с выбранной версией. Выдачи и фактический расход сохранятся."
  >
    <UiSelect
      v-if="options.length"
      label="Опубликованная версия"
      :model-value="String(data?.revision ?? '')"
      :options="options"
      @update:model-value="selected = String($event)"
    />
    <p v-if="loading" role="status" class="py-3 text-body">Загружаем версию…</p>
    <div v-else-if="failed" role="alert" class="flex flex-wrap items-center gap-3 py-3">
      <p class="text-body text-status-danger">Не удалось открыть версию.</p>
      <UiButton variant="secondary" size="sm" @click="attempt++">Повторить</UiButton>
    </div>
    <template v-else-if="data?.editor">
      <CampaignChanges
        :before="draft"
        :after="data.editor"
        before-label="В редакторе"
        after-label="В этой версии"
      />
      <p class="pt-3 text-body text-ink-secondary">
        {{ dirty ? 'Несохранённые правки будут заменены. ' : '' }}Версия откроется в редакторе.
        Сохранить и опубликовать её можно отдельно.
      </p>
    </template>
    <p v-else class="text-body text-ink-secondary">
      История появится после первой публикации из редактора.
    </p>
    <template #footer>
      <UiButton variant="secondary" @click="open = false">Закрыть</UiButton>
      <UiButton v-if="data?.editor" :disabled="loading || failed" @click="restore"
        >Загрузить в редактор</UiButton
      >
    </template>
  </UiDialog>
</template>
