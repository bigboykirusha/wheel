<script setup lang="ts">
import { allowsWebClaim } from '~~/shared/domain/gift-delivery'
import { defaultFormFields, LEGAL_DOCUMENTS } from '~~/shared/schemas/campaign'
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Trash2 } from '@lucide/vue'
import UiBadge from '~/components/ui/UiBadge.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiCheckbox from '~/components/ui/UiCheckbox.vue'
import UiInput from '~/components/ui/UiInput.vue'
import UiSwitch from '~/components/ui/UiSwitch.vue'
import UiTextarea from '~/components/ui/UiTextarea.vue'
import type { CampaignEditorPayload } from '~~/shared/schemas/campaign'
import { toolButton } from '~/utils/editorControls'
const defaultLabels = new Map(defaultFormFields().map((field) => [field.key, field.label]))
const draft = defineModel<CampaignEditorPayload>({ required: true })
const legalAdvancedOpen = defineModel<boolean>('expanded', { required: true })
defineProps<{ fieldError: (target: string, sectorIndex?: number) => string | null }>()
// Moving a row re-inserts its node, which drops focus: put it back on the same field's arrow
// (the other arrow once the field reaches an end) and announce the new position.
const fieldMoveStatus = ref('')
async function moveField(idx: number, delta: number) {
  const fields = draft.value.form.fields
  const target = idx + delta
  if (target < 0 || target >= fields.length) return
  const item = fields.splice(idx, 1)[0]!
  fields.splice(target, 0, item)
  fieldMoveStatus.value = `«${item.label}»: позиция ${target + 1} из ${fields.length}`
  await nextTick()
  const row = document.querySelector(`[data-field-row="${CSS.escape(item.id)}"]`)
  const arrows = row ? [...row.querySelectorAll<HTMLButtonElement>('button[data-move]')] : []
  const same = arrows.find((b) => b.dataset.move === String(delta) && !b.disabled)
  ;(same ?? arrows.find((b) => !b.disabled))?.focus()
}
</script>
<template>
  <div class="space-y-5">
    <p v-if="!allowsWebClaim(draft.appearance.giftMethod)" class="text-data text-ink-secondary">
      {{
        draft.appearance.botPhoneRequired
          ? 'Номер запрашивается в боте.'
          : 'Бот выдаёт промокод без номера.'
      }}
      Поля формы на сайте отключены.
    </p>
    <template v-else>
      <div>
        <p class="text-body font-semibold text-ink">Контактные поля</p>
        <p class="mt-0.5 text-caption text-ink-secondary">
          Эти поля нужны только при получении по телефону. В боте форма не показывается.
        </p>
      </div>

      <p role="status" class="sr-only">{{ fieldMoveStatus }}</p>
      <div class="divide-y divide-surface-subtle overflow-hidden rounded-card border border-border">
        <div
          v-for="(field, idx) in draft.form.fields"
          :key="field.id"
          :data-field-row="field.id"
          class="grid grid-cols-1 gap-x-3 gap-y-1 bg-surface px-3.5 py-2.5 @md:grid-cols-[minmax(0,1fr)_auto] @md:items-center"
        >
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <p class="truncate text-body font-medium text-ink">{{ field.label }}</p>
              <UiBadge v-if="field.locked" tone="brand" size="sm">Всегда включено</UiBadge>
            </div>
          </div>

          <div class="flex items-center justify-end gap-1">
            <UiCheckbox
              v-if="field.enabled && !field.locked"
              v-model="field.required"
              compact
              class="mr-auto pr-2 @md:mr-0"
            >
              Обязательное
            </UiCheckbox>

            <button
              type="button"
              :disabled="idx === 0"
              :aria-label="`Переместить выше: ${field.label}`"
              :class="toolButton"
              data-move="-1"
              @click="moveField(idx, -1)"
            >
              <ArrowUp class="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              :disabled="idx === draft.form.fields.length - 1"
              :aria-label="`Переместить ниже: ${field.label}`"
              :class="toolButton"
              data-move="1"
              @click="moveField(idx, 1)"
            >
              <ArrowDown class="size-4" aria-hidden="true" />
            </button>

            <UiSwitch
              v-model="field.enabled"
              :disabled="field.locked"
              :aria-label="`Показывать поле «${field.label}»`"
            />
          </div>
          <details v-if="field.enabled" class="group col-span-full min-w-0 border-t border-border">
            <summary
              class="flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-control text-label font-medium text-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus dense:min-h-9 [&::-webkit-details-marker]:hidden hover:text-ink"
            >
              <ChevronRight
                aria-hidden="true"
                class="size-4 shrink-0 transition-transform duration-[var(--duration-fast)] group-open:rotate-90"
              />
              Настроить поле
              <span class="sr-only">«{{ field.label }}»</span>
            </summary>
            <div class="grid min-w-0 grid-cols-1 gap-3 pb-2 @md:grid-cols-2">
              <UiInput
                v-model="field.label"
                @blur="
                  field.label = field.label.trim() || defaultLabels.get(field.key) || field.key
                "
                :data-field="`form.fields.${idx}.label`"
                :error="fieldError(`form.fields.${idx}.label`)"
                label="Название в поле"
                :maxlength="80"
              />

              <div
                v-if="field.type === 'select'"
                :data-field="`form.fields.${idx}.options`"
                class="col-span-full space-y-2"
              >
                <div
                  v-for="(option, optionIndex) in field.options"
                  :key="optionIndex"
                  class="flex items-end gap-2"
                >
                  <UiInput
                    :model-value="option"
                    :label="`Вариант ${optionIndex + 1}`"
                    :maxlength="80"
                    @update:model-value="
                      (value) => {
                        if (field.options) field.options[optionIndex] = value
                      }
                    "
                  />
                  <UiButton
                    icon-only
                    variant="ghost"
                    :aria-label="`Удалить вариант ${optionIndex + 1}`"
                    @click="field.options?.splice(optionIndex, 1)"
                  >
                    <Trash2 class="size-4" aria-hidden="true" />
                  </UiButton>
                </div>
                <UiButton
                  variant="secondary"
                  size="sm"
                  :disabled="(field.options?.length ?? 0) >= 10"
                  @click="(field.options ??= []).push('')"
                >
                  Добавить вариант
                </UiButton>
                <p
                  v-if="fieldError(`form.fields.${idx}.options`)"
                  role="alert"
                  class="animate-reme-message text-label font-medium text-status-danger"
                >
                  {{ fieldError(`form.fields.${idx}.options`) }}
                </p>
              </div>
            </div>
          </details>
        </div>
      </div>
    </template>
    <!-- LEGAL LINKS & MEDICAL DISCLAIMER (PRE-FILLED WITH CLINIC DEFAULTS) -->
    <div class="border-t border-border pt-4">
      <button
        type="button"
        class="flex min-h-11 w-full items-center justify-between rounded-control text-left text-label font-medium text-ink-secondary transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus dense:min-h-9 hover:text-ink"
        :aria-expanded="legalAdvancedOpen"
        aria-controls="legal-advanced-panel"
        @click="legalAdvancedOpen = !legalAdvancedOpen"
      >
        <span class="inline-flex items-center gap-1.5">
          <ChevronDown v-if="legalAdvancedOpen" class="size-4 shrink-0" aria-hidden="true" />
          <ChevronRight v-else class="size-4 shrink-0" aria-hidden="true" />
          Документы и условия акции
        </span>
      </button>

      <div
        v-if="legalAdvancedOpen"
        id="legal-advanced-panel"
        class="mt-3 space-y-3.5 border-l-2 border-border pl-3.5"
      >
        <UiInput
          v-model="draft.legal.pdnConsentUrl"
          data-field="legal.pdnConsentUrl"
          :error="fieldError('legal.pdnConsentUrl')"
          :maxlength="500"
          type="url"
          inputmode="url"
          autocomplete="off"
          :spellcheck="false"
          label="Ссылка на согласие об обработке персональных данных"
          mono
        />
        <UiInput
          v-model="draft.legal.privacyPolicyUrl"
          data-field="legal.privacyPolicyUrl"
          :error="fieldError('legal.privacyPolicyUrl')"
          :maxlength="500"
          type="url"
          inputmode="url"
          autocomplete="off"
          :spellcheck="false"
          label="Ссылка на политику конфиденциальности"
          mono
        />
        <UiInput
          v-model="draft.legal.advertisingConsentUrl"
          data-field="legal.advertisingConsentUrl"
          :error="fieldError('legal.advertisingConsentUrl')"
          :maxlength="500"
          type="url"
          inputmode="url"
          autocomplete="off"
          :spellcheck="false"
          label="Ссылка на согласие на звонок о подарке"
          mono
        />
        <UiInput
          v-model="draft.legal.rulesUrl"
          data-field="legal.rulesUrl"
          :error="fieldError('legal.rulesUrl')"
          :maxlength="500"
          type="url"
          inputmode="url"
          autocomplete="off"
          :spellcheck="false"
          label="Ссылка на полные правила акции"
          hint="Гость сможет открыть правила до участия. Укажите в них организатора, сроки, подарки и порядок использования сертификата."
          mono
        />
        <UiTextarea
          v-model="draft.legal.rulesSummaryText"
          data-field="legal.rulesSummaryText"
          :error="fieldError('legal.rulesSummaryText')"
          :maxlength="1500"
          label="Коротко об условиях акции"
          hint="Гость увидит их внизу страницы до участия."
          :rows="3"
        />
        <p class="text-caption text-ink-secondary">
          Вставьте полные тексты по ссылкам. Согласие на обработку данных и правила откроются прямо
          на странице акции. Перед публикацией проверьте, что тексты совпадают с оригиналами. Копии
          останутся у клиники вместе с редакцией акции.
        </p>
        <template v-for="doc in LEGAL_DOCUMENTS" :key="doc.text">
          <UiTextarea
            v-if="draft.legal[doc.url]"
            v-model="draft.legal[doc.text]"
            :data-field="'legal.' + doc.text"
            :error="fieldError('legal.' + doc.text)"
            :maxlength="80000"
            :label="doc.label + ' · текст документа'"
            :rows="3"
          />
        </template>
        <UiTextarea
          v-model="draft.legal.organizerLegalLine"
          data-field="legal.organizerLegalLine"
          :error="fieldError('legal.organizerLegalLine')"
          :maxlength="400"
          label="Реквизиты оператора ПДн (для фиксации согласия)"
          :rows="2"
        />
      </div>
    </div>
  </div>
</template>
