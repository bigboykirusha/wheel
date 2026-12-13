<script setup lang="ts">
import CampaignConditions from './CampaignConditions.vue'
import { ArrowUpRight, Info, X, Clock, Phone } from '@lucide/vue'
import CampaignContactForm from './CampaignContactForm.vue'
import {
  useCampaignDraw,
  type SpinSubmitPayload,
  type SpinSubmitResult,
} from '~/composables/useCampaignDraw'
import CampaignBrand from './CampaignBrand.vue'
import { findBackdrop, MANAGED_UPLOAD_PATH } from '~~/shared/constants/campaign-art'
import CertificateCard from '~/components/campaign/CertificateCard.vue'
import UiSkeleton from '~/components/ui/UiSkeleton.vue'
import WheelStage from '~/components/wheel/WheelStage.vue'

import { CLINIC_PHONE } from '~~/shared/constants/clinic'

import {
  getPresetById,
  type CampaignViewModel,
  type EntitlementStatus,
  type PublicScreenState,
} from '~~/shared/constants/presets'

import { FEATURED_SECTOR, sectorSwatch } from '~~/shared/domain/wheel'
import { pickAccessibleInk } from '~~/shared/domain/wcag'
import { typo } from '~~/shared/domain/typography'
import { prizeLimits, prizeSubtitle } from '~~/shared/domain/public-terms'
import type { previewDraw as previewResult } from '~/utils/campaignPreview'
import type { HeldPrize, EntitlementViewDTO } from '~~/shared/schemas/public'

const props = withDefaults(
  defineProps<{
    campaign: CampaignViewModel
    mode?: 'standalone' | 'preview'
    embedded?: boolean
    cookiesBlocked?: boolean
    screenState?: PublicScreenState
    resultStatus?: EntitlementStatus
    wonSectorId?: string | null

    entitlement?: EntitlementViewDTO | null
    attempt?: (action: 'draw' | 'restore' | 'respin', phone?: string) => Promise<HeldPrize | null>
    onSubmitSpin?: (payload: SpinSubmitPayload) => Promise<SpinSubmitResult>

    previewDraw?: typeof previewResult
    selectedSectorId?: string | null
    /** Skeleton shape while loading: certificate card during recovery, wheel otherwise. */
    loadingVariant?: 'wheel' | 'result'
  }>(),
  {
    mode: 'standalone',
    embedded: false,
    cookiesBlocked: false,
    screenState: 'wheel',
    resultStatus: 'ISSUED',
    wonSectorId: null,
    entitlement: null,
    onSubmitSpin: undefined,
    attempt: undefined,
    previewDraw: undefined,
    selectedSectorId: null,
    loadingVariant: 'wheel',
  }
)

const emit = defineEmits<{
  metric: [event: 'form_start' | 'form_error', kind?: string]
  offerChanged: []
  spinStart: []
  spinComplete: [
    payload: {
      sectorId: string
      entitlement?: EntitlementViewDTO
    },
  ]
  stateChange: [nextState: PublicScreenState]
  sqnsClick: []
}>()

const contactOpen = defineModel<boolean>('contactOpen', { default: false })
const {
  rootRef,
  wheelRegion,
  contactForm,
  wheelFirst,
  held,
  choiceOpen,
  choiceHeading,
  heldSector,
  expiryLabel,
  wheelStageRef,
  formError,
  announcement,
  localSubmitting,
  localSpinning,
  intro,
  landedSectorId,
  stageLeaving,
  certificateArriving,
  isLocked,
  visibleSectors,
  retryWithAnotherPhone,
  runPreviewTestSpin,
  submitPreview,
  reserve,
  acceptGift,
  handleFormSubmit,
} = useCampaignDraw(props, contactOpen, emit)

const offerSummary = computed(() => {
  const sector = heldSector.value
  return sector ? prizeSubtitle(sector) : ''
})

const infoId = useId()
const infoOpen = ref(false)
const infoButton = useTemplateRef<HTMLButtonElement>('infoButton')
const canInspect = computed(() => props.screenState === 'wheel' && visibleSectors.value.length > 0)
function closeInfo() {
  infoOpen.value = false
  infoButton.value?.focus()
}
watch(
  () => [props.screenState, localSpinning.value, props.campaign.revision],
  () => {
    infoOpen.value = false
  }
)

const backdrop = computed(() => findBackdrop(props.campaign.backgroundImagePath))
const safeBackgroundImagePath = computed(() => {
  const path = props.campaign.backgroundImagePath
  return path && (backdrop.value || MANAGED_UPLOAD_PATH.test(path)) ? path : null
})
/** A headline past two display lines steps down a size, so the form keeps the first screen. */
const isLongHeadline = computed(() => props.campaign.headline.length > 48)
const enabledFormFields = computed(() => props.campaign.formFields.filter((item) => item.enabled))

const preset = computed(() => getPresetById(props.campaign.presetId))

const effectiveWonSector = computed(() => {
  const targetId = props.entitlement?.sectorId || props.wonSectorId || props.selectedSectorId
  if (targetId) {
    const found = props.campaign.sectors.find((s) => s.id === targetId)
    if (found) return found
  }
  return props.campaign.sectors[0]
})

const certificateCode = computed(() =>
  props.mode === 'preview' ? props.previewDraw?.code : props.entitlement?.code
)
const isResultActive = computed(() => props.screenState === 'result')

const contentTag = computed(() => (props.mode === 'preview' ? 'section' : 'main'))
const rootBackgroundStyle = computed(() => {
  const base: Record<string, string> = {
    backgroundColor: 'var(--cmp-canvas)',
    color: 'var(--cmp-ink)',
  }
  const path = safeBackgroundImagePath.value
  if (path) {
    base.backgroundImage = `url("${path}")`
    base.backgroundSize = 'cover'
    base.backgroundPosition = backdrop.value?.position ?? 'center'
    if (props.campaign.backgroundOverlay === false) {
      base['--campaign-overlay'] = 'none'
    } else if (backdrop.value?.tone !== preset.value.tone) {
      // A custom photo or a mismatched preset needs stronger protection under every layout.
      base['--campaign-veil'] = '90%'
    }
  } else {
    base.backgroundImage = 'var(--cmp-stage-glow)'
    base['--campaign-overlay'] = 'none'
  }
  return base
})

defineExpose({
  triggerTestSpin: runPreviewTestSpin,
})
</script>

<template>
  <div
    ref="rootRef"
    data-surface="campaign"
    :data-preset="campaign.presetId"
    class="campaign-page-root @container relative isolate flex flex-col antialiased"
    :class="[
      { 'campaign-live': mode === 'standalone' },
      mode === 'standalone' && !embedded ? 'min-h-dvh' : 'min-h-full',
    ]"
    :style="rootBackgroundStyle"
  >
    <p class="sr-only" aria-live="polite">{{ announcement }}</p>

    <header
      v-if="canInspect || (!embedded && campaign.showLogo)"
      class="campaign-header"
      @keydown.esc="closeInfo"
    >
      <div class="campaign-header-inner">
        <div class="flex min-w-0 items-center">
          <CampaignBrand
            v-if="campaign.showLogo && !embedded"
            :campaign="campaign"
            class="h-6 w-auto max-w-full @3xl:h-7"
          />
        </div>

        <div
          v-if="campaign.showCountdown && screenState === 'wheel' && campaign.countdownLabel"
          class="ms-auto inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-label font-medium tabular-nums text-[var(--cmp-header-ink,var(--cmp-ink-secondary))] @3xl:text-body"
        >
          <Clock class="hidden size-3.5 shrink-0 @[22rem]:block @3xl:size-4" aria-hidden="true" />
          <span class="sr-only">Срок акции:</span>
          <span>{{ campaign.countdownLabel }}</span>
        </div>
        <button
          v-if="canInspect"
          ref="infoButton"
          class="campaign-info"
          type="button"
          :aria-controls="infoId"
          :aria-expanded="infoOpen"
          title="Об акции"
          :disabled="isLocked"
          @click="infoOpen = !infoOpen"
        >
          <component :is="infoOpen ? X : Info" class="size-[1.125rem]" aria-hidden="true" />
          <span class="sr-only @lg:not-sr-only">Об акции</span>
        </button>
      </div>
      <section
        v-if="canInspect"
        v-show="infoOpen"
        :id="infoId"
        class="campaign-gifts"
        aria-label="Об акции"
      >
        <p class="gift-detail pt-3 text-pretty">
          При одинаковом размере секторов шансы получить разные подарки могут отличаться.
        </p>
        <ul>
          <li v-for="(sec, index) in visibleSectors" :key="sec.id">
            <span
              class="gift-swatch"
              :style="{
                backgroundColor: sectorSwatch(sec),
                color: sec.featured ? FEATURED_SECTOR.ink : pickAccessibleInk(sec.colorHex),
              }"
              aria-hidden="true"
              >№{{ index + 1 }}</span
            >
            <div class="min-w-0">
              <p class="text-pretty wrap-anywhere" :class="{ 'line-through': sec.isDepleted }">
                {{ typo(sec.fullTitle || sec.shortLabel) }}
              </p>
              <p
                v-if="
                  sec.eligibleServices &&
                  !sec.fullTitle
                    .toLowerCase()
                    .includes(sec.eligibleServices.trim().toLowerCase()) &&
                  sec.eligibleServices !== 'Процедуры клиники Re’Me'
                "
                class="gift-detail"
              >
                {{ typo(sec.eligibleServices) }}
              </p>
              <p v-if="sec.isDepleted" class="gift-detail">Разобран</p>
              <template v-else>
                <p v-for="limit in prizeLimits(sec)" :key="limit" class="gift-detail">
                  {{ typo(limit) }}
                </p>
              </template>
            </div>
          </li>
        </ul>
        <div class="gift-detail space-y-2">
          <CampaignConditions :terms="campaign" :expires="campaign.expiresDisplay" />
        </div>
        <button type="button" class="campaign-text-link" @click="closeInfo">Свернуть</button>
      </section>
    </header>

    <!-- STATE: BRANDED LOADING SKELETON (Zero CLS) -->
    <component
      :is="contentTag"
      v-if="screenState === 'loading'"
      class="campaign-stage"
      :class="{
        'campaign-stage--form': loadingVariant !== 'result',
      }"
      aria-busy="true"
      aria-label="Загрузка акции"
    >
      <div
        v-if="loadingVariant === 'result'"
        class="mx-auto w-full max-w-[var(--cmp-certificate-width)] px-[var(--cmp-gutter)] pt-5 pb-12 @3xl:pt-12 @3xl:pb-16"
      >
        <div
          class="grid grid-cols-1 overflow-hidden rounded-card border border-[var(--cmp-panel-border)] bg-[var(--cmp-panel-bg)] @3xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]"
        >
          <div class="space-y-4 p-5 @3xl:p-8">
            <UiSkeleton height-class="h-5" width-class="w-28" />
            <UiSkeleton height-class="h-12" width-class="w-44" />
            <UiSkeleton height-class="h-5" width-class="w-3/4" />
            <UiSkeleton height-class="h-4" width-class="w-48" />
          </div>
          <div
            class="space-y-4 border-t border-dashed border-[var(--cmp-panel-border)] p-5 @3xl:border-t-0 @3xl:border-l @3xl:p-8"
          >
            <UiSkeleton
              height-class="h-[3.25rem]"
              width-class="w-full"
              rounded-class="rounded-control"
            />
            <UiSkeleton
              height-class="h-[3.25rem]"
              width-class="w-full"
              rounded-class="rounded-control"
            />
          </div>
        </div>
      </div>
      <!-- Same frame and grid areas as the live page, so the swap does not move anything. -->
      <div v-else class="campaign-participation" :class="{ 'campaign-spin-first': wheelFirst }">
        <div class="campaign-wheel">
          <div class="campaign-wheel-size mx-auto aspect-square w-full">
            <UiSkeleton height-class="h-full" width-class="w-full" rounded-class="rounded-full" />
          </div>
        </div>
        <div class="campaign-form-stage">
          <!-- The headline is already known: set it as text, so its line count matches. -->
          <p
            aria-hidden="true"
            class="reme-display campaign-headline campaign-caption"
            :class="{ 'campaign-headline--long': isLongHeadline }"
          >
            {{ typo(campaign.headline) }}
          </p>
          <UiSkeleton
            v-if="intro"
            class="campaign-action-skeleton"
            height-class="h-[3.25rem]"
            width-class="w-full"
            rounded-class="rounded-control"
          />
          <div v-else class="grid gap-2">
            <UiSkeleton
              v-for="field in enabledFormFields"
              :key="field.id"
              height-class="h-[var(--spacing-target)]"
              width-class="w-full"
              rounded-class="rounded-control"
            />
            <div class="-mt-1 flex min-h-12 items-center @3xl:my-2 @3xl:min-h-11">
              <UiSkeleton height-class="h-4" width-class="w-56" />
            </div>
            <UiSkeleton
              height-class="h-[3.25rem]"
              width-class="w-full"
              rounded-class="rounded-control"
            />
          </div>
        </div>
      </div>
    </component>

    <!-- STATE: LIFECYCLE & FALLBACK VIEWS -->
    <component
      :is="contentTag"
      v-else-if="
        screenState === 'prestart' ||
        screenState === 'paused' ||
        screenState === 'ended' ||
        screenState === 'exhausted' ||
        screenState === 'already-participated' ||
        screenState === 'maintenance'
      "
      class="campaign-stage campaign-message px-[var(--cmp-gutter)] py-10 text-center"
    >
      <div class="mx-auto w-full max-w-[var(--cmp-message-width)]">
        <h1
          tabindex="-1"
          class="reme-display text-title-lg text-balance tracking-[-0.025em] @3xl:text-[2.75rem] @3xl:leading-[1.08]"
        >
          <template v-if="screenState === 'prestart'">
            Старт {{ campaign.startsAtLabel }} в 00:00 МСК
          </template>
          <template v-else-if="screenState === 'paused'">Обновляем условия акции Re’Me</template>
          <template v-else-if="screenState === 'exhausted'">
            Призовой фонд акции исчерпан
          </template>
          <template v-else-if="screenState === 'ended'">
            {{ typo(campaign.customEndedHeadline || 'Выдача сертификатов завершена') }}
          </template>
          <template v-else-if="screenState === 'already-participated'">
            По этому номеру повторное участие недоступно
          </template>
          <template v-else>Страница временно недоступна</template>
        </h1>

        <p
          class="mx-auto mt-3 max-w-[40ch] text-body-lg text-pretty text-[var(--cmp-ink-secondary)]"
        >
          <template v-if="screenState === 'prestart'">
            {{
              typo(
                'Колесо откроется по расписанию. На консультацию врача-косметолога можно записаться уже сейчас.'
              )
            }}
          </template>
          <template v-else-if="screenState === 'paused'">
            {{
              typo(
                'Выданные сертификаты действуют. Загляните чуть позже или запишитесь в клинику онлайн.'
              )
            }}
          </template>
          <template v-else-if="screenState === 'exhausted'">
            {{
              typo(
                'Все подарки этой акции разобраны. Выданные сертификаты действуют до даты, указанной в сертификате.'
              )
            }}
          </template>
          <template v-else-if="screenState === 'ended'">
            {{
              typo(
                campaign.customEndedDescription ||
                  'Полученные сертификаты действуют до даты, указанной в сертификате.'
              )
            }}
          </template>
          <template v-else-if="screenState === 'already-participated'">
            {{
              typo(
                'Номер уже использовали в этой акции или ещё не прошёл срок между акциями. Администратор клиники может найти выданный сертификат по телефону.'
              )
            }}
          </template>
          <template v-else>
            {{
              typo(
                'Идёт плановое обновление. Записаться на процедуру можно онлайн или по телефону.'
              )
            }}
          </template>
        </p>

        <div class="mx-auto mt-7 flex flex-col gap-2 @xl:flex-row @xl:justify-center">
          <a
            :href="campaign.sqnsBookingUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="campaign-cta w-auto"
            @click="emit('sqnsClick')"
          >
            <span>Записаться в Re’Me Clinic</span>
            <ArrowUpRight class="-me-0.5 size-4 shrink-0" aria-hidden="true" />
          </a>
          <a
            :href="CLINIC_PHONE.href"
            class="campaign-text-link px-4 whitespace-nowrap tabular-nums"
          >
            <Phone class="-ms-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{{ CLINIC_PHONE.display }}</span>
          </a>
        </div>
        <div v-if="screenState === 'already-participated' && mode === 'standalone'" class="mt-3">
          <button
            type="button"
            class="campaign-text-link px-4 text-[var(--cmp-ink-secondary)]"
            @click="retryWithAnotherPhone"
          >
            Ввести другой номер
          </button>
        </div>
      </div>
    </component>

    <!-- STATE: TROPHY RESULT CERTIFICATE -->
    <component :is="contentTag" v-else-if="isResultActive" class="campaign-stage relative">
      <CertificateCard
        v-if="certificateCode && (entitlement || effectiveWonSector)"
        :key="certificateCode + (effectiveWonSector?.id ?? '')"
        :campaign="campaign"
        :sector="effectiveWonSector"
        :code="certificateCode"
        :entitlement="entitlement"
        :entitlement-status="resultStatus"
        :cookies-blocked="cookiesBlocked"
        :arriving="certificateArriving"
        @sqns-click="emit('sqnsClick')"
      />
      <h1 v-else class="reme-display px-[var(--cmp-gutter)] text-center text-title">
        Добавьте приз для предпросмотра сертификата
      </h1>
    </component>

    <!-- STATE: ACTIVE FORM & WHEEL -->
    <component :is="contentTag" v-else class="campaign-stage campaign-stage--form">
      <div
        class="campaign-participation"
        :class="{
          'campaign-spin-first': wheelFirst,
          'campaign-offer': !!held,
          'campaign-leaving': stageLeaving,
        }"
      >
        <section
          :data-contact-form="intro ? undefined : ''"
          class="campaign-form-stage"
          aria-labelledby="campaign-contact-heading"
        >
          <div class="campaign-caption relative">
            <h1
              id="campaign-contact-heading"
              ref="choiceHeading"
              tabindex="-1"
              class="reme-display campaign-headline"
              :class="{
                'campaign-headline--long': isLongHeadline,
                invisible: choiceOpen && localSpinning,
              }"
            >
              {{ typo(heldSector?.shortLabel || campaign.headline) }}
            </h1>
            <div
              v-if="choiceOpen && localSpinning"
              aria-hidden="true"
              class="campaign-respin-caption absolute inset-0 flex items-center reme-display campaign-headline"
            >
              Вторая попытка
            </div>
            <div
              v-if="held && heldSector"
              class="offer-body"
              :class="{ invisible: choiceOpen && localSpinning }"
            >
              <p v-if="offerSummary">{{ typo(offerSummary) }}</p>
              <p v-for="limit in prizeLimits(heldSector)" :key="limit">{{ typo(limit) }}</p>
            </div>
          </div>
          <div class="campaign-actions">
            <div v-if="intro" class="campaign-first-action">
              <button
                type="button"
                class="campaign-cta w-full"
                :disabled="isLocked"
                @click="reserve('draw')"
              >
                {{ isLocked ? 'Выбираем подарок…' : campaign.ctaLabel }}
              </button>
              <p class="text-label mt-2 text-balance">Телефон нужен, чтобы забрать подарок</p>
            </div>
            <div v-else-if="choiceOpen" class="campaign-choice grid gap-2">
              <button
                type="button"
                class="campaign-cta w-full"
                :disabled="isLocked"
                @click="acceptGift"
              >
                {{
                  localSpinning
                    ? 'Выбираем подарок…'
                    : localSubmitting
                      ? 'Сохраняем…'
                      : 'Забрать этот подарок'
                }}
              </button>
              <button
                type="button"
                class="choice-alternative"
                :class="{ invisible: localSpinning }"
                :disabled="isLocked"
                @click="reserve('respin')"
              >
                Попробовать другой (1 попытка)
              </button>
              <p class="text-label" :class="{ invisible: localSpinning }">
                Вторая попытка заменит первый подарок.
              </p>
            </div>
            <CampaignContactForm
              v-show="!intro && !choiceOpen"
              ref="contactForm"
              :campaign="campaign"
              :local-submitting="localSubmitting"
              :local-spinning="localSpinning"
              :preview="mode === 'preview'"
              :claim="!!held || wheelFirst"
              :form-error="formError"
              @clear-error="formError = null"
              @announce="announcement = $event"
              @metric="(event, kind) => emit('metric', event, kind)"
              @test-spin="submitPreview"
              @submit-spin="handleFormSubmit"
            />
            <p v-if="held" class="offer-expiry">Бронь до {{ expiryLabel }} МСК</p>
            <p
              v-if="(intro || choiceOpen) && formError"
              role="alert"
              class="mt-2 text-label text-[var(--cmp-form-danger-ink)]"
            >
              {{ formError }}
            </p>
          </div>
        </section>

        <section class="campaign-wheel" aria-label="Колесо подарков">
          <div ref="wheelRegion" class="campaign-wheel-disc">
            <WheelStage
              ref="wheelStageRef"
              size-class="campaign-wheel-size w-full"
              :sectors="visibleSectors"
              :rim-style="campaign.rimStyle"
              :text-mode="campaign.textMode"
              :selected-sector-id="selectedSectorId"
              :landed-sector-id="landedSectorId || (!isLocked && held?.winningSectorId) || null"
            />
          </div>
        </section>
      </div>
    </component>
  </div>
</template>

<style scoped>
/* The wheel steps back at the end of the landing beat, just before the certificate. */
@keyframes campaign-leave {
  to {
    opacity: 0;
    transform: scale(0.985);
  }
}

.campaign-leaving {
  animation: campaign-leave var(--duration-base) var(--ease-out-standard) both;
  pointer-events: none;
}

.campaign-page-root {
  container-name: campaign-page;
}

/* The photograph remains continuous behind the wheel. On a stacked page the text
   sits above or below the disc, so the quiet part of the image moves with it. */
.campaign-page-root::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  --paper: color-mix(in srgb, var(--cmp-canvas) 92%, transparent);
  --texture: color-mix(in srgb, var(--cmp-canvas) var(--campaign-veil, 26%), transparent);
  --wash: linear-gradient(105deg, var(--texture), var(--paper) 72%);
  background-image: var(--campaign-overlay, var(--wash));
}

@container campaign-page (width < 56rem) {
  .campaign-page-root::before {
    --wash: linear-gradient(
      var(--paper),
      color-mix(in srgb, var(--cmp-canvas) 76%, transparent) 36%,
      var(--texture) 63%,
      var(--paper) 94%
    );
  }
}

.campaign-header {
  background: var(--cmp-header-bg);
}

.campaign-info {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding-inline: 0.75rem;
  margin-inline-end: -0.75rem;
  font-size: var(--text-data);
  font-weight: 500;
  transition: background-color var(--duration-fast);
  flex: none;
  min-inline-size: var(--spacing-target);
  min-block-size: var(--spacing-target);
  color: var(--cmp-header-ink, var(--cmp-ink-secondary));
  border-radius: var(--radius-control-token);
}
@container campaign-page (min-width: 32rem) {
  .campaign-info {
    margin-inline-start: 0.5rem;
  }
}
@media (hover: hover) and (pointer: fine) {
  .campaign-info:enabled:hover,
  .choice-alternative:enabled:hover {
    background-color: color-mix(in srgb, currentColor 8%, transparent);
  }
}
.campaign-gifts {
  background: var(--cmp-canvas);
  text-align: left;
  font-size: var(--text-body);
  padding-inline: max(var(--cmp-gutter), (100% - 40rem) / 2);
  padding-bottom: 1rem;
}
.campaign-headline:focus {
  outline: none;
}
.campaign-first-action p,
.choice-alternative,
.offer-expiry {
  color: var(--cmp-ink-secondary);
}
.choice-alternative {
  min-height: 48px;
  border: 1px solid currentColor;
  border-radius: var(--radius-control-token);
  font-size: var(--text-body);
}
.campaign-offer .campaign-headline {
  margin-block-end: 0.25rem;
}
.campaign-choice p,
.offer-expiry {
  text-align: center;
  color: var(--cmp-ink-secondary);
}
.campaign-actions {
  scroll-margin-block-end: 0.5rem;
}
.offer-body {
  font-size: var(--text-body-lg);
  text-wrap: pretty;
  margin-bottom: 1rem;
}
.offer-expiry {
  font-size: var(--text-label);
  margin-top: 0.5rem;
  font-variant-numeric: tabular-nums;
}
.campaign-gifts li + li {
  border-block-start: 1px solid var(--cmp-hairline);
}
.campaign-gifts li {
  display: flex;
  gap: 0.75rem;
  padding-block: 0.75rem;
}
.gift-detail {
  margin-block-start: 0.25rem;
  font-size: var(--text-label);
  color: var(--cmp-ink-secondary);
}
.gift-swatch {
  flex: none;
  width: 2.5rem;
  height: 1.65rem;
  display: grid;
  place-items: center;
  font-weight: 500;
  font-size: var(--text-label);
  border: 1px solid color-mix(in srgb, var(--cmp-ink) 30%, transparent);
  border-radius: var(--radius-sm-token);
}
.campaign-message h1 {
  max-inline-size: 22ch;
  margin-inline: auto;
}

.campaign-stage {
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: center;
}

.campaign-participation {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-areas: 'form' 'wheel';
  inline-size: min(100%, var(--cmp-content-width));
  margin-inline: auto;
  padding-inline: var(--cmp-gutter);
  --stage-height: var(--campaign-viewport-height, 100svh);
}

.campaign-headline {
  margin-block-end: clamp(0.5rem, calc(var(--campaign-viewport-height, 100svh) - 40rem), 1rem);
  font-size: clamp(var(--text-title-lg), 8.8cqw, 2.75rem);
  font-weight: 400;
  line-height: 1.08;
  letter-spacing: -0.035em;
  overflow-wrap: break-word;
  text-wrap: balance;
}

.campaign-headline--long {
  font-size: var(--text-title-lg);
  line-height: 1.12;
  letter-spacing: -0.025em;
}

.campaign-wheel {
  grid-area: wheel;
  align-self: center;
  min-inline-size: 0;
}

.campaign-wheel-disc {
  scroll-margin-block-start: 0.75rem;
}

.campaign-wheel-size {
  max-width: var(--campaign-wheel-size);
}

.campaign-form-stage {
  grid-area: form;
  inline-size: min(100%, 27.5rem);
  margin-inline: auto;
  min-inline-size: 0;
  --cmp-panel-ink: var(--cmp-ink);
  --cmp-panel-ink-muted: var(--cmp-ink-secondary);
  --cmp-form-danger-ink: var(--cmp-danger-ink);
  --surface-focus: var(--cmp-ink);
  color: var(--cmp-ink);
}

@media (prefers-reduced-motion: reduce) {
  .campaign-leaving {
    animation-name: reme-fade-out;
  }
}

@container campaign-page (width < 56rem) {
  .campaign-participation {
    /* The top inset depends on the device, not the current form height. Validation
       and the second draw must not shift the heading under a visitor's finger. */
    --campaign-wheel-size: min(86cqw, 27.5rem, max(14rem, calc(var(--stage-height) - 21rem)));
    gap: clamp(0.75rem, calc((var(--stage-height) - 37.5rem) * 0.11), 2rem);
    padding-block: clamp(0.75rem, calc((var(--stage-height) - 39rem) * 0.25), 4rem) 1rem;
  }
  .campaign-first-action {
    text-align: center;
  }
  .campaign-spin-first {
    grid-template-areas: 'title' 'wheel' 'action';
    gap: clamp(0.5rem, calc((var(--stage-height) - 37.5rem) * 0.12), 2rem);
    padding-block-start: clamp(0.5rem, calc((var(--stage-height) - 37.5rem) * 0.16), 3rem);
  }
  .campaign-spin-first .campaign-form-stage {
    display: contents;
  }
  .campaign-spin-first .campaign-caption {
    grid-area: title;
    display: flex;
    flex-direction: column;
    justify-content: center;
    min-height: clamp(5rem, 22cqw, 6.5rem);
    text-align: center;
    margin: 0;
  }
  .campaign-spin-first .campaign-headline {
    margin: 0;
  }
  .campaign-spin-first .campaign-respin-caption {
    justify-content: center;
  }
  .campaign-spin-first .offer-body {
    margin: 0.25rem 0 0;
    font-size: var(--text-body);
    line-height: 1.25;
    text-wrap: balance;
  }
  .campaign-spin-first .campaign-actions,
  .campaign-spin-first .campaign-action-skeleton {
    width: min(100%, 27.5rem);
    justify-self: center;
    grid-area: action;
  }
}
@container campaign-page (width < 32rem) {
  .campaign-stage--form {
    justify-content: flex-start;
  }
  /* Reserve the choice, its consequence and the deadline before the first draw.
     The wheel keeps the same centre through both attempts even after a reload. */
  .campaign-spin-first .campaign-wheel {
    --campaign-wheel-size: min(86cqw, 27.5rem, max(14rem, var(--stage-height) - 19.5rem));
    margin-inline: calc(0.75rem - var(--cmp-gutter));
  }
  .campaign-choice {
    row-gap: 0.375rem;
  }
  .choice-alternative {
    min-height: var(--spacing-target);
    font-size: var(--text-data);
  }
  .offer-expiry {
    margin-block-start: 0.25rem;
  }
}
@container campaign-page (32rem <= width < 56rem) {
  .campaign-participation {
    --campaign-wheel-size: clamp(14rem, calc(var(--stage-height) - 25.25rem), 27.5rem);
  }
  .campaign-spin-first {
    --campaign-wheel-size: clamp(16rem, calc(var(--stage-height) - 22.75rem), 27.5rem);
  }
}
@container campaign-page (min-width: 56rem) {
  .campaign-participation {
    grid-template: 'wheel panel' auto / minmax(0, 1.1fr) minmax(22rem, 1fr);
    align-items: center;
    gap: 0.75rem clamp(2rem, 5cqw, 5rem);
    padding-block: clamp(1rem, calc(var(--stage-height) * 0.04), 3rem);
    --campaign-wheel-size: clamp(25rem, 39cqw, 34rem);
  }
  .campaign-wheel {
    justify-self: start;
    inline-size: min(100%, var(--campaign-wheel-size));
  }
  .campaign-form-stage {
    grid-area: panel;
    justify-self: end;
    inline-size: min(100%, 28rem);
    margin-inline: 0;
  }
  /* The offer heads the panel at display size; the form follows on the same ground. */
  .campaign-headline {
    margin-block-end: 1.5rem;
    font-size: clamp(2.25rem, 3.8cqw, 3.25rem);
    line-height: 1.04;
  }
  .campaign-headline--long {
    font-size: 2.25rem;
    line-height: 1.08;
  }
}
/* Use the available width on landscape tablets and phones. The simulated
   portrait phone in the editor retains its own proportions. */
@media (orientation: landscape) {
  @container campaign-page (34rem <= width < 56rem) {
    .campaign-live::before {
      --wash: linear-gradient(105deg, var(--texture), var(--paper) 72%);
    }
    .campaign-live .campaign-participation {
      grid-template: 'wheel panel' auto / minmax(0, 1fr) minmax(0, 1.06fr);
      align-items: center;
      gap: clamp(1rem, 3cqw, 1.75rem);
      padding-block: 0.5rem;
      --campaign-wheel-size: 100%;
    }
    .campaign-live .campaign-wheel {
      justify-self: start;
      inline-size: min(100%, var(--campaign-wheel-size));
    }
    .campaign-live .campaign-form-stage {
      display: block;
      grid-area: panel;
      justify-self: end;
      inline-size: min(100%, 28rem);
      margin-inline: 0;
    }
    .campaign-live .campaign-caption {
      min-height: auto;
      text-align: start;
    }
    .campaign-live .campaign-headline {
      margin-block-end: 0.75rem;
      font-size: clamp(1.5rem, 4.2cqw, 2.25rem);
      line-height: 1.1;
    }
    .campaign-live .campaign-first-action {
      text-align: start;
    }
  }
}
@media (orientation: landscape) and (max-height: 32rem) {
  @container campaign-page (min-width: 34rem) {
    .campaign-live .campaign-header-inner {
      min-block-size: 3rem;
    }
    .campaign-live .campaign-participation {
      padding-block: 0.5rem;
      --campaign-wheel-size: max(12rem, calc(var(--stage-height) - 4.25rem));
    }
    .campaign-live .campaign-headline {
      font-size: var(--text-title);
      margin-block-end: 0.75rem;
    }
  }
  @container campaign-page (34rem <= width < 40rem) {
    .campaign-live .campaign-participation {
      padding-inline: 1rem;
    }
  }
}
</style>
