<script setup lang="ts">
import { CAMPAIGN_BACKDROPS, backdropPath, findBackdrop } from '~~/shared/constants/campaign-art'
import { ChevronDown, ChevronRight, Upload, X } from '@lucide/vue'
import UiButton from '~/components/ui/UiButton.vue'
import PresetPicker from '~/components/admin/PresetPicker.vue'
import WheelAppearance from './WheelAppearance.vue'
import { paintSectors } from '~/utils/wheelPalette'
import UiSwitch from '~/components/ui/UiSwitch.vue'
import UiTextarea from '~/components/ui/UiTextarea.vue'
import UiInput from '~/components/ui/UiInput.vue'
import LinkCoverPreview from './LinkCoverPreview.vue'
import { CURATED_PRESETS, type PresetId } from '~~/shared/constants/presets'
import type { CampaignEditorPayload } from '~~/shared/schemas/campaign'
import { uploadButton } from '~/utils/editorControls'
import type { MediaControls } from '~/utils/editorMedia'
const draft = defineModel<CampaignEditorPayload>({ required: true })
const appearanceAdvancedOpen = defineModel<boolean>('expanded', { required: true })
defineProps<
  {
    active: boolean
    fieldError: (target: string, sectorIndex?: number) => string | null
  } & MediaControls
>()
const showHidden = ref(false)
let taps = 0
let lastTap = 0
function revealTheme() {
  const now = performance.now()
  taps = now - lastTap < 1000 ? taps + 1 : 1
  lastTap = now
  if (taps === 5) showHidden.value = true
}

const selectedBackdrop = computed(() => findBackdrop(draft.value.appearance.backgroundImagePath))

/** The page ground the "no image" card shows: the active preset's paper. */
const presetCanvas = computed(
  () => CURATED_PRESETS.find((p) => p.id === draft.value.themePreset)?.swatches[0]
)

// The uploaded background stays offered as a card, so trying a library backdrop and coming
// back does not lose it while the campaign is open.
const customBackground = defineModel<string | null>('background', { required: true })
watch(
  () => draft.value.appearance.backgroundImagePath,
  (path) => {
    if (path && !findBackdrop(path)) customBackground.value = path
  },
  { immediate: true }
)

const noBackdropCard = ref<HTMLButtonElement | null>(null)

/** Forgets the uploaded background in this editor; the saved campaign changes on Save. */
function removeCustomBackground() {
  if (draft.value.appearance.backgroundImagePath === customBackground.value) {
    draft.value.appearance.backgroundImagePath = null
  }
  customBackground.value = null
  // The remove button unmounts with its card: keep focus in the picker.
  void nextTick(() => noBackdropCard.value?.focus())
}

function chooseBackdrop(id: string) {
  draft.value.appearance.backgroundImagePath = backdropPath(id)
  draft.value.appearance.backgroundOverlay = true
}

function applyPreset(presetId: PresetId) {
  const preset = CURATED_PRESETS.find((p) => p.id === presetId)
  // A second tap on the chosen theme changes nothing, so it must not mark the draft unsaved.
  if (!preset || draft.value.themePreset === preset.id) return
  const previous = selectedBackdrop.value
  if (previous && previous.preset !== preset.id) {
    const index = CAMPAIGN_BACKDROPS[previous.preset].findIndex((item) => item.id === previous.id)
    draft.value.appearance.backgroundImagePath = backdropPath(
      CAMPAIGN_BACKDROPS[preset.id][index]!.id
    )
  }
  draft.value.themePreset = preset.id
  draft.value.appearance.rimStyle = preset.rimStyle
  draft.value.appearance.accentColor = preset.accentColor
  paintSectors(
    draft.value.sectors.filter((sector) => sector.status === 'ACTIVE'),
    preset.wedgePalette
  )
}

// Background choices are equal cards; the chosen one carries the accent ring.
const backdropCard =
  'block overflow-hidden rounded-control border border-border bg-surface text-left hover:border-border-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed aria-pressed:border-accent aria-pressed:ring-1 aria-pressed:ring-accent'
const backdropCaption =
  'block px-2.5 py-2 text-label leading-snug font-medium text-balance text-ink'

const pageMediaFields = [
  {
    field: 'logoImagePath',
    target: 'logo',
    label: 'Логотип в шапке',
    upload: 'Свой логотип',
    remove: 'Стандартный логотип',
  },
  {
    field: 'ogImagePath',
    target: 'og',
    label: 'Обложка ссылки в соцсетях',
    upload: 'Загрузить обложку',
    remove: 'Авто-обложка',
  },
] as const
</script>
<template>
  <div class="space-y-5">
    <div>
      <h3 class="text-body font-semibold">
        <button
          type="button"
          class="touch-manipulation select-none focus-visible:outline-2 focus-visible:outline-focus"
          @click="revealTheme"
        >
          Фирменное оформление Re’Me
        </button>
      </h3>
      <PresetPicker
        :show-hidden="showHidden"
        class="mt-3"
        :model-value="draft.themePreset"
        @update:model-value="applyPreset"
      />
    </div>

    <section aria-labelledby="library-title" class="space-y-3 border-t border-border pt-4">
      <div>
        <h3 id="library-title" class="text-body font-semibold">Фон страницы</h3>
        <p class="mt-0.5 text-caption text-ink-secondary">
          Фотографии подобраны к теме. Свой фон: PNG, JPG или WebP до 5 МБ.
        </p>
      </div>
      <!-- One grid of equal cards: no image, the theme's backdrops, then the clinic's own. -->
      <div class="grid grid-cols-2 gap-2 @lg:grid-cols-3">
        <button
          ref="noBackdropCard"
          type="button"
          :aria-pressed="!draft.appearance.backgroundImagePath"
          :class="backdropCard"
          :disabled="uploadingMedia"
          @click="draft.appearance.backgroundImagePath = null"
        >
          <span
            class="block h-16 w-full border-b border-border"
            :style="{ backgroundColor: presetCanvas }"
            aria-hidden="true"
          />
          <span :class="backdropCaption">Без фона</span>
        </button>
        <button
          v-for="item in CAMPAIGN_BACKDROPS[draft.themePreset]"
          :key="item.id"
          type="button"
          :aria-pressed="selectedBackdrop?.id === item.id"
          :class="backdropCard"
          :disabled="uploadingMedia"
          @click="chooseBackdrop(item.id)"
        >
          <img
            :src="backdropPath(item.id, true)"
            alt=""
            width="220"
            height="124"
            loading="lazy"
            decoding="async"
            class="h-16 w-full object-cover"
          />
          <span :class="backdropCaption">{{ item.name }}</span>
        </button>

        <div v-if="customBackground" class="relative">
          <button
            type="button"
            :aria-pressed="draft.appearance.backgroundImagePath === customBackground"
            :class="[backdropCard, 'w-full']"
            :disabled="uploadingMedia"
            @click="draft.appearance.backgroundImagePath = customBackground"
          >
            <img
              :src="customBackground"
              alt=""
              decoding="async"
              width="220"
              height="124"
              class="h-16 w-full object-cover"
            />
            <span :class="backdropCaption">Свой фон</span>
          </button>
          <!-- The visible chip is small; its hit area grows to 44px around it. -->
          <button
            type="button"
            aria-label="Удалить свой фон"
            class="absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-full bg-surface/90 text-ink shadow-[var(--shadow-control)] ring-1 ring-border before:absolute before:-inset-2 before:content-[''] hover:bg-surface focus-visible:outline-2 focus-visible:outline-focus"
            :disabled="uploadingMedia"
            @click="removeCustomBackground"
          >
            <X class="size-3.5" aria-hidden="true" />
          </button>
        </div>
        <label
          v-else
          class="flex min-h-[6.25rem] cursor-pointer flex-col items-center justify-center gap-1 rounded-control border border-dashed border-control-border bg-surface px-2 text-center text-label font-medium text-ink transition-colors duration-[var(--duration-fast)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus hover:border-ink-muted hover:bg-surface-elevated"
          :class="{ 'pointer-events-none opacity-60': uploadingMedia }"
        >
          <Upload class="size-4" aria-hidden="true" />
          <span>{{
            uploadingMedia && uploadSection === 'background' ? 'Загрузка…' : 'Загрузить свой'
          }}</span>
          <input
            type="file"
            accept=".png,.jpg,.jpeg,.webp"
            class="sr-only"
            :disabled="uploadingMedia"
            @change="handleMediaUpload($event, 'background')"
          />
        </label>
      </div>
      <p role="status" class="sr-only">
        {{ uploadingMedia && uploadSection === 'background' ? 'Загрузка фона…' : '' }}
      </p>
      <p
        v-if="uploadError && uploadSection === 'background'"
        role="alert"
        class="text-status-danger"
      >
        {{ uploadError }}
      </p>
      <p
        v-if="selectedBackdrop && selectedBackdrop.preset !== draft.themePreset"
        class="text-caption text-ink-secondary"
      >
        Текущий фон: {{ selectedBackdrop.name }}
      </p>
      <UiSwitch
        v-if="draft.appearance.backgroundImagePath"
        v-model="draft.appearance.backgroundOverlay"
        label="Приглушить фон под текстом"
      />
    </section>

    <WheelAppearance v-model="draft" :active="active" />

    <!-- ADVANCED APPEARANCE -->
    <div class="border-t border-border pt-4">
      <button
        type="button"
        class="flex min-h-11 w-full items-center justify-between rounded-control text-left text-label font-medium text-ink-secondary transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus dense:min-h-9 hover:text-ink"
        :aria-expanded="appearanceAdvancedOpen"
        aria-controls="appearance-advanced-panel"
        @click="appearanceAdvancedOpen = !appearanceAdvancedOpen"
      >
        <span class="inline-flex items-center gap-1.5">
          <ChevronDown v-if="appearanceAdvancedOpen" class="size-4 shrink-0" aria-hidden="true" />
          <ChevronRight v-else class="size-4 shrink-0" aria-hidden="true" />
          Обложка ссылки и логотип
        </span>
      </button>

      <div
        v-if="active && appearanceAdvancedOpen"
        id="appearance-advanced-panel"
        class="mt-3 space-y-3.5 border-l-2 border-border pl-3.5 text-label"
      >
        <UiSwitch v-model="draft.appearance.showLogo" label="Показывать логотип RE’ME в шапке" />

        <LinkCoverPreview :draft="draft" />
        <UiTextarea
          v-if="!draft.appearance.ogImagePath"
          v-model="draft.appearance.subtitle"
          data-field="appearance.subtitle"
          :error="fieldError('appearance.subtitle')"
          :maxlength="320"
          label="Подпись на картинке"
          placeholder="Автоматически по доступным подаркам"
          optional-label="необязательно"
          :rows="2"
        />
        <UiInput
          v-model="draft.appearance.metaTitle"
          data-field="appearance.metaTitle"
          :error="fieldError('appearance.metaTitle')"
          :maxlength="120"
          label="Заголовок при отправке ссылки в мессенджере"
        />
        <UiTextarea
          v-model="draft.appearance.metaDescription"
          data-field="appearance.metaDescription"
          :error="fieldError('appearance.metaDescription')"
          :maxlength="260"
          label="Описание при отправке ссылки"
          :rows="2"
        />
        <div class="space-y-3 border-t border-border pt-3">
          <p class="text-caption text-ink-secondary">
            PNG, JPG или WebP до 5 МБ. Для своей обложки подойдёт картинка 1200 × 630.
          </p>
          <div v-for="media in pageMediaFields" :key="media.field" class="space-y-1">
            <p class="font-medium text-ink">{{ media.label }}</p>
            <div class="flex flex-wrap items-center gap-2">
              <label :class="uploadButton">
                <Upload class="size-4" aria-hidden="true" />
                <span>{{ media.upload }}</span>
                <input
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp"
                  class="sr-only"
                  :disabled="uploadingMedia"
                  @change="handleMediaUpload($event, media.target)"
                />
              </label>
              <UiButton
                v-if="draft.appearance[media.field]"
                variant="ghost"
                size="sm"
                :disabled="uploadingMedia"
                @click="draft.appearance[media.field] = null"
              >
                {{ media.remove }}
              </UiButton>
            </div>
          </div>
          <p
            v-if="uploadingMedia && uploadSection === 'branding'"
            role="status"
            class="text-ink-secondary"
          >
            Загрузка изображения…
          </p>
          <p
            v-if="uploadError && uploadSection === 'branding'"
            role="alert"
            class="font-medium text-status-danger"
          >
            {{ uploadError }}
          </p>
        </div>
      </div>
    </div>
  </div>
</template>
