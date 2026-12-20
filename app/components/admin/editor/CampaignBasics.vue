<script setup lang="ts">
import { giftMethods, giftLabels } from '~~/shared/domain/gift-delivery'
import { changeMechanic } from '~~/shared/domain/mechanic'
import MechanicPicker from '../MechanicPicker.vue'
import { Check, Mail, Ticket } from '@lucide/vue'
import MiniWheelIcon from '~/components/wheel/MiniWheelIcon.vue'
import { sectorSwatch } from '~~/shared/domain/wheel'
import UiDisclosureToggle from '~/components/ui/UiDisclosureToggle.vue'
import UiInput from '~/components/ui/UiInput.vue'
import UiSelect from '~/components/ui/UiSelect.vue'
import UiSwitch from '~/components/ui/UiSwitch.vue'
import UiTextarea from '~/components/ui/UiTextarea.vue'
import type { CampaignEditorPayload } from '~~/shared/schemas/campaign'
import { updateIntField, restoreEmptyIntInput } from '~/utils/editorControls'
import { editorIssuanceEndMs } from '~/utils/campaignPreview'
import { formatMskDateRu } from '~~/shared/domain/msk'
const draft = defineModel<CampaignEditorPayload>({ required: true })
const withBots = computed(() => draft.value.appearance.giftMethod !== 'phone')
function setMethod(value: string) {
  const method = giftMethods.find((item) => item === value)
  if (!method) return
  const appearance = draft.value.appearance
  appearance.giftMethod = method
  if (method !== 'phone') {
    appearance.pageLayout = 'spin_first'
    appearance.compareLayouts = false
  }
}
const implicitEnd = computed(() =>
  draft.value.endsAtDate ? null : editorIssuanceEndMs(draft.value)
)
const campaignAdvancedOpen = defineModel<boolean>('expanded', { required: true })
defineProps<{
  published: boolean
  fieldError: (target: string, sectorIndex?: number) => string | null
}>()
const wheel = computed(() => draft.value.appearance.mechanic === 'wheel')
const paths = computed(
  () =>
    [
      {
        value: 'form_first',
        label: 'Сначала телефон',
        description: 'Гость вводит номер и узнаёт, что выиграл.',
      },
      {
        value: 'spin_first',
        label: wheel.value ? 'Сначала колесо' : 'Сначала подарок',
        description: 'На смартфоне номер нужен после выигрыша. На компьютере форма видна сразу.',
      },
    ] as const
)
const wheelColors = computed(() =>
  draft.value.sectors.filter((sector) => sector.status === 'ACTIVE').map(sectorSwatch)
)
</script>
<template>
  <div class="space-y-5">
    <UiInput
      v-model="draft.name"
      data-field="name"
      label="Название акции (для сотрудников)"
      :maxlength="120"
      :error="fieldError('name')"
      required
    />

    <MechanicPicker
      :model-value="draft.appearance.mechanic"
      @update:model-value="changeMechanic(draft.appearance, $event)"
    />
    <section class="space-y-3" aria-labelledby="participation-path">
      <h3 id="participation-path" class="sr-only">Участие</h3>
      <UiSelect
        label="Как получить подарок"
        data-field="appearance.giftMethod"
        :model-value="draft.appearance.giftMethod"
        :options="giftMethods.map((value) => ({ value, label: giftLabels[value] }))"
        :error="fieldError('appearance.giftMethod')"
        @update:model-value="setMethod"
      />
      <template v-if="withBots">
        <p class="text-caption text-ink-secondary">
          Сначала гость узнаёт свой подарок.
          {{
            draft.appearance.giftMethod === 'choice'
              ? 'После выигрыша он выбирает телефон, Telegram или MAX.'
              : 'После выигрыша он переходит в чат с ботом ' +
                giftLabels[draft.appearance.giftMethod] +
                '.'
          }}
        </p>
        <UiSwitch
          v-model="draft.appearance.botPhoneRequired"
          label="Запрашивать номер в боте"
          :description="
            draft.appearance.botPhoneRequired
              ? 'Гость делится своим номером кнопкой в чате. Остальные поля формы в боте не запрашиваются.'
              : 'Бот отправит индивидуальный код при запуске. Повторное участие проверяется по аккаунту в каждом мессенджере отдельно.'
          "
        />
      </template>
      <div
        v-else
        class="grid grid-cols-2 gap-2 @max-[17rem]:grid-cols-1"
        role="group"
        aria-label="Первый экран"
      >
        <button
          v-for="path in paths"
          :key="path.value"
          type="button"
          :aria-pressed="draft.appearance.pageLayout === path.value"
          class="relative flex min-w-0 flex-col gap-1 rounded-control border border-border p-3 text-left hover:border-border-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus aria-pressed:border-accent aria-pressed:bg-canvas aria-pressed:ring-1 aria-pressed:ring-accent"
          @click="draft.appearance.pageLayout = path.value"
        >
          <span
            aria-hidden="true"
            class="mb-1 flex h-9 w-fit items-center gap-2"
            :class="{ 'flex-row-reverse': path.value === 'spin_first' }"
          >
            <span class="grid w-10 gap-1">
              <span class="h-2.5 rounded-xs border border-border-strong bg-surface"></span>
              <span class="h-2.5 rounded-xs bg-accent"></span>
            </span>
            <MiniWheelIcon
              v-if="wheel"
              :rim="draft.appearance.rimStyle"
              :preset-id="draft.themePreset"
              :colors="wheelColors"
              class="size-8"
            />
            <component
              :is="draft.appearance.mechanic === 'scratch' ? Ticket : Mail"
              v-else
              class="size-6 text-accent"
            />
          </span>
          <Check
            v-if="draft.appearance.pageLayout === path.value"
            aria-hidden="true"
            class="absolute top-2 right-2 size-4 text-accent"
          />
          <span class="text-label font-semibold text-ink">{{ path.label }}</span>
          <span class="text-caption text-pretty text-ink-secondary">{{ path.description }}</span>
        </button>
      </div>
      <p v-if="!withBots && draft.appearance.compareLayouts" class="text-label text-ink-secondary">
        Включено сравнение 50/50. Выбор выше меняет только превью.
      </p>
      <UiSwitch
        v-model="draft.appearance.allowRespin"
        label="Вторая попытка"
        description="Гость может один раз заменить подарок в течение пяти минут."
      />
    </section>
    <section class="space-y-3 border-t border-border pt-4" aria-label="Текст первого экрана">
      <UiTextarea
        v-model="draft.appearance.headline"
        data-field="appearance.headline"
        :error="fieldError('appearance.headline')"
        :maxlength="160"
        label="Заголовок страницы"
        :rows="2"
      />

      <UiInput
        v-model="draft.appearance.ctaLabel"
        data-field="appearance.ctaLabel"
        :error="fieldError('appearance.ctaLabel')"
        :maxlength="60"
        label="Текст кнопки"
      />
    </section>
    <h3 class="border-t border-border pt-4 text-body font-semibold">Сроки</h3>
    <div class="grid grid-cols-1 gap-3 @md:grid-cols-2">
      <UiInput
        :model-value="draft.startsAtDate ?? ''"
        data-field="startsAtDate"
        type="date"
        label="Дата начала (МСК)"
        :error="fieldError('startsAtDate')"
        :optional-label="draft.startsAtDate ? undefined : 'сразу'"
        @update:model-value="(v) => (draft.startsAtDate = v ? String(v) : null)"
      />
      <UiInput
        :model-value="draft.endsAtDate ?? ''"
        data-field="endsAtDate"
        type="date"
        label="Дата окончания (до 23:59 МСК)"
        :error="fieldError('endsAtDate')"
        :optional-label="
          draft.endsAtDate
            ? undefined
            : implicitEnd
              ? 'до ' + formatMskDateRu(implicitEnd)
              : 'бессрочно'
        "
        @update:model-value="(v) => (draft.endsAtDate = v ? String(v) : null)"
      />
    </div>

    <div class="grid grid-cols-1 gap-3 @md:grid-cols-2">
      <UiSelect
        v-model="draft.validityMode"
        label="Срок действия сертификата"
        :options="[
          { value: 'RELATIVE_DAYS', label: 'Дней с момента выигрыша' },
          { value: 'FIXED_DATE', label: 'До конкретной даты' },
        ]"
      />
      <UiInput
        v-if="draft.validityMode === 'FIXED_DATE'"
        :model-value="draft.validityFixedDate ?? ''"
        data-field="validityFixedDate"
        type="date"
        label="Действует до (23:59 МСК)"
        :error="fieldError('validityFixedDate')"
        @update:model-value="(v) => (draft.validityFixedDate = v ? String(v) : null)"
      />
      <UiInput
        v-else
        :model-value="String(draft.validityRelativeDays ?? 14)"
        data-field="validityRelativeDays"
        :error="fieldError('validityRelativeDays')"
        type="number"
        inputmode="numeric"
        min="1"
        max="365"
        label="Сколько дней действует"
        @update:model-value="
          (v) => updateIntField(v, 1, 365, (n) => (draft.validityRelativeDays = n))
        "
        @blur="(e) => restoreEmptyIntInput(e, draft.validityRelativeDays ?? 14)"
      />
    </div>

    <div class="space-y-3 border-t border-border pt-4">
      <p class="text-body font-semibold text-ink">Основные условия</p>
      <UiSwitch
        v-model="draft.isGuaranteedPrize"
        label="Гарантированный подарок каждому участнику"
        description="Требуется хотя бы один приз без ограничения количества"
      />
      <UiSwitch v-model="draft.showCountdown" label="Показывать дату окончания акции в шапке" />
      <UiSwitch
        v-model="draft.legal.nonStackable"
        label="Не суммируется с другими акциями клиники"
      />
    </div>

    <!-- ADVANCED CAMPAIGN SETTINGS -->
    <div class="border-t border-border pt-4">
      <UiDisclosureToggle
        v-model:open="campaignAdvancedOpen"
        controls="campaign-advanced-panel"
        label="Расширенные настройки (адрес ссылки, повторы, сроки и сравнение)"
      />

      <div
        v-if="campaignAdvancedOpen"
        id="campaign-advanced-panel"
        class="mt-3 space-y-3.5 border-l-2 border-border pl-3.5"
      >
        <UiSwitch
          v-if="!withBots"
          v-model="draft.appearance.compareLayouts"
          label="Сравнить первые экраны 50/50"
          description="На узких экранах порядок участия выбирается случайно и сохраняется до конца сеанса."
        />
        <UiInput
          v-model="draft.slug"
          data-field="slug"
          :error="fieldError('slug')"
          :maxlength="64"
          label="Короткий адрес страницы"
          mono
          autocomplete="off"
          :spellcheck="false"
          :disabled="published"
          :hint="
            published
              ? 'Адрес сохраняется для ранее выданных сертификатов.'
              : 'Латинские буквы, цифры и дефис.'
          "
        >
          <template #prefix>/c/</template>
        </UiInput>

        <div v-if="draft.validityMode === 'RELATIVE_DAYS'">
          <UiInput
            :model-value="draft.redemptionHardCutoffDate ?? ''"
            data-field="redemptionHardCutoffDate"
            :error="fieldError('redemptionHardCutoffDate')"
            type="date"
            label="Крайняя дата погашения для всех сертификатов"
            optional-label="необязательно"
            @update:model-value="(v) => (draft.redemptionHardCutoffDate = v ? String(v) : null)"
          />
        </div>

        <div class="grid grid-cols-1 gap-3 @md:grid-cols-2">
          <UiSelect
            v-model="draft.cooldownMode"
            label="Повторное участие по номеру"
            :options="[
              { value: 'INDEPENDENT', label: '1 раз в этой акции' },
              { value: 'CLINIC_COOLDOWN_DAYS', label: 'Пауза между всеми акциями' },
            ]"
          />
          <UiInput
            v-if="draft.cooldownMode === 'CLINIC_COOLDOWN_DAYS'"
            :model-value="String(draft.cooldownDays ?? 30)"
            data-field="cooldownDays"
            :error="fieldError('cooldownDays')"
            type="number"
            inputmode="numeric"
            min="1"
            max="365"
            label="Пауза между акциями (дней)"
            @update:model-value="(v) => updateIntField(v, 1, 365, (n) => (draft.cooldownDays = n))"
            @blur="(e) => restoreEmptyIntInput(e, draft.cooldownDays ?? 30)"
          />
        </div>

        <UiSelect
          v-model="draft.legal.transferability"
          label="Передача сертификата другому человеку"
          :options="[
            {
              value: 'PHONE_BOUND',
              label:
                withBots && !draft.appearance.botPhoneRequired
                  ? 'Только участнику, без номера — по личному коду'
                  : 'Только по номеру участника',
            },
            { value: 'TRANSFERABLE', label: 'Можно передать другому' },
          ]"
        />

        <UiSelect
          v-if="wheel"
          v-model="draft.exhaustedSectorMode"
          label="Когда закончился тираж приза"
          :options="[
            { value: 'MARK_DEPLETED', label: 'Оставить с пометкой «Разобран»' },
            { value: 'AUTO_HIDE', label: 'Убрать с колеса' },
          ]"
        />
      </div>
    </div>
  </div>
</template>
