<script setup lang="ts">
import { Check, Pencil } from '@lucide/vue'
import UiInput from '~/components/ui/UiInput.vue'
import UiTextarea from '~/components/ui/UiTextarea.vue'
import type { CampaignEditorPayload, SectorEditorInput } from '~~/shared/schemas/campaign'
import type { EntitlementStatus } from '~~/shared/constants/presets'
import { sectorSwatch } from '~~/shared/domain/wheel'
import { sectorKey } from '~/utils/editorControls'
import { typo, prizeRest } from '~~/shared/domain/typography'

const result = defineModel<CampaignEditorPayload['result']>({ required: true })
const props = defineProps<{
  sectors: SectorEditorInput[]
  selected: string
  status: EntitlementStatus | undefined
  fieldError: (target: string) => string | null
}>()
const emit = defineEmits<{
  select: [id: string]
  edit: [sector: SectorEditorInput]
  status: [status: EntitlementStatus]
}>()
const current = computed(() => props.sectors.find((s) => sectorKey(s) === props.selected))
const overrides = computed(() => {
  const s = current.value
  if (!s) return ''
  return [
    s.resultHeadlineOverride && 'заголовок',
    s.resultDescriptionOverride && 'подпись',
    s.sqnsUrlOverride && 'ссылка на запись',
    s.bookingLabel && 'кнопка записи',
  ]
    .filter(Boolean)
    .join(', ')
})
const resultStatusPreviewOptions: Array<{ id: EntitlementStatus; label: string }> = [
  { id: 'ISSUED', label: 'Действует' },
  { id: 'REDEEMED', label: 'Погашен' },
  { id: 'EXPIRED', label: 'Истёк' },
  { id: 'VOIDED', label: 'Аннулирован' },
]
</script>
<template>
  <section v-if="sectors.length" aria-labelledby="certificate-gifts" class="space-y-2">
    <div class="flex min-h-11 items-center justify-between gap-2 dense:min-h-9">
      <h3 id="certificate-gifts" class="text-body font-medium">Сертификаты</h3>
      <button
        v-if="current"
        type="button"
        class="inline-flex min-h-11 items-center gap-1.5 rounded-control text-label font-medium text-accent hover:underline focus-visible:outline-2 focus-visible:outline-focus dense:min-h-9"
        @click="emit('edit', current)"
      >
        <Pencil class="size-3.5" aria-hidden="true" />Изменить приз
      </button>
    </div>
    <div
      role="group"
      aria-label="Приз для предпросмотра"
      class="grid grid-cols-2 gap-2 @min-[29rem]:grid-cols-3 @min-[41rem]:grid-cols-4"
    >
      <button
        v-for="(s, index) in sectors"
        :key="sectorKey(s)"
        type="button"
        class="relative flex min-h-18 min-w-0 flex-col justify-center overflow-hidden rounded-control border border-border bg-surface py-2 pr-6 pl-2.5 text-left transition-colors duration-[var(--duration-fast)] hover:border-border-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus aria-pressed:border-accent aria-pressed:ring-1 aria-pressed:ring-accent"
        :aria-pressed="selected === sectorKey(s)"
        :title="s.fullTitle"
        @click="emit('select', sectorKey(s))"
      >
        <span
          aria-hidden="true"
          class="absolute inset-y-0 right-0 w-4 border-l border-dashed border-ink/25"
          :style="{ backgroundColor: sectorSwatch(s) }"
        />
        <span class="sr-only">Приз {{ index + 1 }}. </span>
        <strong
          class="reme-display line-clamp-2 text-body leading-tight wrap-anywhere text-ink @md:text-section"
          >{{ typo(s.shortLabel) }}</strong
        >
        <span
          class="mt-1 line-clamp-2 text-caption leading-tight wrap-anywhere text-ink-secondary"
          >{{
            typo(s.shortSublabel || prizeRest(s.shortLabel, s.serviceLine || s.fullTitle))
          }}</span
        >
        <span
          v-if="selected === sectorKey(s)"
          aria-hidden="true"
          class="absolute top-1.5 right-1.5 grid size-4 place-items-center rounded-full bg-ink text-surface"
        >
          <Check class="size-3" />
        </span>
      </button>
    </div>
    <p v-if="overrides" class="text-label text-ink-secondary">
      Особые настройки приза — {{ overrides }}.
    </p>
  </section>
  <div class="space-y-2">
    <span id="result-status-preview" class="block text-label font-medium text-ink-secondary">
      Состояние сертификата
    </span>
    <div
      class="ui-segmented grid grid-cols-2 @md:grid-cols-4"
      role="group"
      aria-labelledby="result-status-preview"
    >
      <button
        v-for="st in resultStatusPreviewOptions"
        :key="st.id"
        type="button"
        :aria-pressed="status === st.id"
        @click="emit('status', st.id)"
      >
        {{ st.label }}
      </button>
    </div>
  </div>
  <div class="space-y-4 border-t border-border pt-4">
    <h3 class="text-body font-medium">Общее оформление</h3>
    <UiInput
      v-model="result.resultHeadline"
      data-field="result.resultHeadline"
      :error="fieldError('result.resultHeadline')"
      :maxlength="120"
      label="Надзаголовок сертификата"
    />
    <UiTextarea
      v-model="result.resultDescription"
      data-field="result.resultDescription"
      :error="fieldError('result.resultDescription')"
      :maxlength="500"
      label="Подпись под промокодом"
      optional-label="необязательно"
      :rows="3"
    />
    <UiInput
      v-model="result.sqnsBookingUrl"
      data-field="result.sqnsBookingUrl"
      :error="fieldError('result.sqnsBookingUrl')"
      :maxlength="500"
      type="url"
      inputmode="url"
      autocomplete="off"
      :spellcheck="false"
      label="Ссылка на онлайн-запись SQNS"
      mono
      hint="Метка акции добавится автоматически при переходе пациента на запись."
    />
  </div>
</template>
