<script setup lang="ts">
import { giftLabels, guestBotChannels, type BotChannel } from '~~/shared/domain/gift-delivery'
import CampaignConditions from './CampaignConditions.vue'
import { ArrowUpRight, Phone } from '@lucide/vue'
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
import GiftReveal from './GiftReveal.vue'
import { mechanicLabels } from '~~/shared/domain/mechanic'
import WheelStage from '~/components/wheel/WheelStage.vue'

import { CLINIC_PHONE } from '~~/shared/constants/clinic'

import {
  getPresetById,
  type CampaignViewModel,
  type EntitlementStatus,
  type PublicScreenState,
} from '~~/shared/constants/presets'

import { typo } from '~~/shared/domain/typography'
import { prizeLimits, prizeSubtitle } from '~~/shared/domain/public-terms'
import type { previewDraw as previewResult } from '~/utils/campaignPreview'
import type { HeldPrize, EntitlementViewDTO, PublicEvent } from '~~/shared/schemas/public'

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
    attempt?: (
      action: 'draw' | 'restore' | 'respin',
      phone?: string,
      companyWebsite?: string
    ) => Promise<HeldPrize | null>
    giftLink?: (channel: BotChannel, prize: HeldPrize) => Promise<string>
    onSubmitSpin?: (payload: SpinSubmitPayload) => Promise<SpinSubmitResult>

    previewDraw?: typeof previewResult
    selectedSectorId?: string | null
    editPrize?: (id: string) => void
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
    giftLink: undefined,
    onSubmitSpin: undefined,
    attempt: undefined,
    previewDraw: undefined,
    selectedSectorId: null,
    editPrize: undefined,
    loadingVariant: 'wheel',
  }
)

const emit = defineEmits<{
  metric: [event: PublicEvent, kind?: string]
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
  wheelOpensPage,
  held,
  choiceOpen,
  choiceHeading,
  heldSector,
  wheelStageRef,
  giftStageRef,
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

const drawingLabel = computed(() =>
  localSpinning.value && props.campaign.mechanic === 'envelope'
    ? 'Открываем конверт…'
    : 'Выбираем подарок…'
)
const scratching = computed(() => localSpinning.value && props.campaign.mechanic === 'scratch')
function startGift() {
  if (isLocked.value || held.value) return
  if (intro.value && wheelOpensPage()) void reserve('draw')
  else contactForm.value?.handleFormSubmit()
}

const offerSummary = computed(() => {
  const sector = heldSector.value
  return sector ? prizeSubtitle(sector) : ''
})

const respinHintId = useId()
const showCountdown = computed(
  () =>
    props.campaign.showCountdown && props.screenState === 'wheel' && !!props.campaign.countdownLabel
)
const backdrop = computed(() => findBackdrop(props.campaign.backgroundImagePath))
const safeBackgroundImagePath = computed(() => {
  const path = props.campaign.backgroundImagePath
  return path && (backdrop.value || MANAGED_UPLOAD_PATH.test(path)) ? path : null
})
/** A headline past two display lines steps down a size, so the form keeps the first screen. */
const isLongHeadline = computed(() => props.campaign.headline.length > 48)
const botMode = computed(() => !!props.campaign.giftMethod && props.campaign.giftMethod !== 'phone')
const introHint = computed(() => {
  const method = props.campaign.giftMethod ?? 'phone'
  if (method === 'phone') return 'Телефон нужен, чтобы забрать подарок'
  const channels = guestBotChannels(props.campaign)
  if (!channels.length) return 'Телефон нужен, чтобы забрать подарок'
  const names = channels.map((channel) => giftLabels[channel]).join(' или ')
  const where =
    method === 'choice'
      ? (channels.length === 1 ? 'по телефону или в ' : 'по телефону, в ') + names
      : 'в ' + names
  return 'Получите подарок ' + where
})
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
// The constructor owns the page's h1; its preview sits one level below.
const headingTag = computed(() => (props.mode === 'preview' ? 'h2' : 'h1'))
const rootBackgroundStyle = computed(() => {
  const base: Record<string, string> = {
    backgroundColor: 'var(--cmp-canvas)',
    color: 'var(--cmp-ink)',
  }
  const path = safeBackgroundImagePath.value
  if (path) {
    base['--campaign-photo'] = `url("${path}")`
    base['--campaign-position'] = backdrop.value?.position ?? 'center'
    if (backdrop.value?.portrait) {
      base['--campaign-portrait'] = `url("${backdrop.value.portrait}")`
    }
    if (props.campaign.backgroundOverlay === false) {
      base['--campaign-overlay'] = 'none'
    } else if (backdrop.value?.tone !== preset.value.tone) {
      // A custom photo or a mismatched preset needs stronger protection under every layout.
      base['--campaign-veil'] = '90%'
      base['--campaign-sheet-veil'] = '40%'
    }
  } else {
    base.backgroundImage = 'var(--cmp-stage-glow)'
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
    :data-backdrop="safeBackgroundImagePath ? 'photo' : undefined"
    :data-portrait="backdrop?.portrait && backdrop.tone === preset.tone ? '' : undefined"
    class="campaign-page-root @container relative isolate flex flex-col antialiased"
    :class="[
      { 'campaign-live': mode === 'standalone', 'campaign-embedded': embedded },
      mode === 'standalone' && !embedded ? 'min-h-dvh' : 'min-h-full',
    ]"
    :style="rootBackgroundStyle"
  >
    <p class="sr-only" role="status" aria-live="polite">{{ announcement }}</p>

    <header v-if="showCountdown || (!embedded && campaign.showLogo)" class="campaign-header">
      <div class="campaign-header-inner">
        <div class="flex min-w-0 items-center">
          <CampaignBrand
            v-if="campaign.showLogo && !embedded"
            :campaign="campaign"
            class="h-6 w-auto max-w-full @3xl:h-7"
          />
        </div>

        <div
          v-if="showCountdown"
          class="ms-auto whitespace-nowrap text-label tabular-nums text-[var(--cmp-header-ink,var(--cmp-ink-secondary))] @3xl:text-body"
        >
          <span class="sr-only">Срок акции:</span>
          <span>{{ campaign.countdownLabel }}</span>
        </div>
      </div>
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
              rounded-class="rounded-full"
            />
            <UiSkeleton
              height-class="h-[3.25rem]"
              width-class="w-full"
              rounded-class="rounded-full"
            />
          </div>
        </div>
      </div>
      <!-- Same frame and grid areas as the live page, so the swap does not move anything. -->
      <div v-else class="campaign-participation" :class="{ 'campaign-spin-first': wheelFirst }">
        <div class="campaign-wheel">
          <div
            :class="[
              'campaign-wheel-size mx-auto w-full',
              campaign.mechanic === 'wheel' ? 'aspect-square' : 'aspect-[6/5]',
            ]"
          >
            <UiSkeleton
              height-class="h-full"
              width-class="w-full"
              :rounded-class="campaign.mechanic === 'wheel' ? 'rounded-full' : 'rounded-card'"
            />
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
            :class="{ 'campaign-first-action': !botMode }"
            height-class="h-[3.25rem]"
            width-class="w-full"
            rounded-class="rounded-full"
          />
          <div v-if="!intro || !botMode" class="grid" :class="{ 'campaign-contact--later': intro }">
            <div class="grid gap-2">
              <UiSkeleton
                v-for="field in enabledFormFields"
                :key="field.id"
                height-class="h-[var(--spacing-target)] @3xl:h-12"
                width-class="w-full"
                rounded-class="rounded-control"
              />
            </div>
            <div class="mb-2 flex min-h-11 items-center @3xl:min-h-12">
              <UiSkeleton height-class="h-4" width-class="w-56" />
            </div>
            <UiSkeleton
              height-class="h-[3.25rem]"
              width-class="w-full"
              rounded-class="rounded-full"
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
        <component
          :is="headingTag"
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
        </component>

        <p class="mx-auto mt-3 max-w-[40ch] text-body text-pretty text-[var(--cmp-ink-secondary)]">
          <template v-if="screenState === 'prestart'">
            {{
              typo(
                'Акция начнётся по расписанию. На консультацию врача-косметолога можно записаться уже сейчас.'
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
        :key="entitlement?.id ?? certificateCode + (effectiveWonSector?.id ?? '')"
        :campaign="campaign"
        :sector="effectiveWonSector"
        :code="certificateCode"
        :entitlement="entitlement"
        :entitlement-status="resultStatus"
        :cookies-blocked="cookiesBlocked"
        :arriving="certificateArriving"
        :heading-tag="headingTag"
        @metric="emit('metric', $event)"
        @sqns-click="emit('sqnsClick')"
      />
      <component
        :is="headingTag"
        v-else
        class="reme-display px-[var(--cmp-gutter)] text-center text-title"
      >
        Добавьте приз для предпросмотра сертификата
      </component>
    </component>

    <!-- STATE: ACTIVE FORM & WHEEL -->
    <component :is="contentTag" v-else class="campaign-stage campaign-stage--form">
      <div
        class="campaign-participation"
        :class="{
          'campaign-spin-first': wheelFirst,
          'campaign-offer': !!held,
          'campaign-claiming': wheelFirst && !intro && !choiceOpen,
          'campaign-leaving': stageLeaving,
        }"
      >
        <section
          data-contact-form
          class="campaign-form-stage"
          aria-labelledby="campaign-contact-heading"
        >
          <div class="campaign-caption relative">
            <component
              :is="headingTag"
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
            </component>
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
            <div
              v-if="intro"
              class="campaign-first-action"
              :class="{ 'campaign-bot-intro': botMode }"
            >
              <button
                type="button"
                class="campaign-cta w-full"
                :disabled="isLocked && !scratching"
                @click="scratching ? giftStageRef?.uncover() : reserve('draw')"
              >
                {{ scratching ? 'Открыть сразу' : isLocked ? drawingLabel : campaign.ctaLabel }}
              </button>
              <p class="text-label mt-2 text-balance">{{ introHint }}</p>
              <p
                v-if="formError"
                role="alert"
                class="mt-2 text-label text-[var(--cmp-form-danger-ink)]"
              >
                {{ formError }}
              </p>
            </div>
            <div v-else-if="choiceOpen" class="campaign-choice grid gap-2">
              <button
                type="button"
                class="campaign-cta w-full"
                :disabled="isLocked && !scratching"
                @click="scratching ? giftStageRef?.uncover() : acceptGift()"
              >
                {{
                  scratching
                    ? 'Открыть сразу'
                    : localSpinning
                      ? drawingLabel
                      : localSubmitting
                        ? 'Сохраняем…'
                        : 'Забрать этот подарок'
                }}
              </button>
              <button
                type="button"
                class="campaign-cta choice-alternative w-full"
                :aria-describedby="respinHintId"
                :class="{ invisible: localSpinning }"
                :disabled="isLocked"
                @click="reserve('respin')"
              >
                Попробовать другой
              </button>
              <p
                :id="respinHintId"
                class="text-label text-balance"
                :class="{ invisible: localSpinning }"
              >
                Вторая попытка заменит первый подарок.
              </p>
            </div>
            <!-- A spin_first page keeps its form while the wheel opens a compact page; a wide page
                 shows it from the start, and its button reserves the gift and claims it in one go. -->
            <CampaignContactForm
              v-if="!botMode || !intro"
              v-show="!choiceOpen"
              :key="campaign.giftMethod"
              ref="contactForm"
              :gift-link="giftLink"
              :prize="held"
              :class="{ 'campaign-contact--later': intro }"
              :campaign="campaign"
              :local-submitting="localSubmitting"
              :local-spinning="localSpinning"
              :preview="mode === 'preview'"
              :claim="!!held || (wheelFirst && !intro)"
              :form-error="formError"
              @clear-error="formError = null"
              @announce="announcement = $event"
              @metric="(event, kind) => emit('metric', event, kind)"
              @uncover="giftStageRef?.uncover()"
              @test-spin="submitPreview"
              @submit-spin="handleFormSubmit"
            />
            <p
              v-if="choiceOpen && formError"
              role="alert"
              class="mt-2 text-label text-[var(--cmp-form-danger-ink)]"
            >
              {{ formError }}
            </p>
          </div>
        </section>

        <section
          class="campaign-wheel"
          :aria-label="
            campaign.mechanic === 'wheel' ? 'Колесо подарков' : mechanicLabels[campaign.mechanic]
          "
        >
          <ol class="sr-only">
            <li v-for="sector in visibleSectors" :key="sector.id">
              {{ sector.fullTitle }}.
              {{ sector.isDepleted ? 'Разобран' : prizeLimits(sector).join('. ') }}
            </li>
          </ol>
          <div
            :key="campaign.revision"
            ref="wheelRegion"
            class="campaign-wheel-size relative mx-auto w-full scroll-mt-3"
          >
            <GiftReveal
              v-if="campaign.mechanic !== 'wheel'"
              ref="giftStageRef"
              :mechanic="campaign.mechanic"
              :sectors="visibleSectors"
              :preset="campaign.presetId"
              :held-id="held?.winningSectorId"
              :locked="isLocked"
              @start="startGift"
            />
            <WheelStage
              v-else
              ref="wheelStageRef"
              size-class="w-full"
              :sectors="visibleSectors"
              :rim-style="campaign.rimStyle"
              :text-mode="campaign.textMode"
              :selected-sector-id="selectedSectorId"
              :edit-prize="
                mode === 'preview' && !held && !isLocked && !landedSectorId ? editPrize : undefined
              "
              :landed-sector-id="landedSectorId || (!isLocked && held?.winningSectorId) || null"
            />
          </div>
        </section>
      </div>
    </component>
    <footer
      v-if="screenState === 'wheel' && (campaign.rulesSummaryText || campaign.rulesUrl)"
      class="space-y-1 bg-[var(--cmp-canvas)] px-[var(--cmp-gutter)] py-3 text-center text-label text-[var(--cmp-ink-secondary)]"
    >
      <CampaignConditions :terms="campaign" />
    </footer>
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

/* A frame takes its height from this page, so its own viewport units would feed back into the
   wheel size and shrink it step by step. Size the stage for a typical phone screen instead. */
.campaign-embedded {
  --campaign-viewport-height: 48rem;
}

.campaign-page-root[data-backdrop='photo'] {
  background: var(--cmp-canvas) var(--campaign-photo) var(--campaign-position) / cover;
}

/* The switch controls only the photograph. Compact layouts use a continuous wash
   behind the text so there is no card around the form. */
.campaign-page-root[data-backdrop='photo']::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  --texture: color-mix(in srgb, var(--cmp-canvas) var(--campaign-sheet-veil, 10%), transparent);
  --wash: linear-gradient(var(--texture), var(--texture));
  background-image: var(--campaign-overlay, var(--wash));
}

.campaign-page-root[data-backdrop='photo'] .campaign-form-stage,
.campaign-page-root[data-backdrop='photo'] .campaign-message > div {
  background: color-mix(in srgb, var(--cmp-canvas) 94%, transparent);
  border-radius: 1.5rem;
  padding: clamp(1.5rem, 3.125cqw, 3rem);
}

@container campaign-page (width < 56rem) {
  .campaign-page-root[data-backdrop='photo']::before {
    --paper: color-mix(in srgb, var(--cmp-canvas) 92%, transparent);
    --texture: color-mix(in srgb, var(--cmp-canvas) var(--campaign-veil, 26%), transparent);
    --wash: linear-gradient(
      var(--paper),
      color-mix(in srgb, var(--cmp-canvas) 80%, transparent) 38%,
      var(--texture) 63%,
      var(--paper) 94%
    );
  }

  .campaign-page-root[data-backdrop='photo'] .campaign-form-stage {
    background: none;
    border: 0;
    border-radius: 0;
    padding: 0;
  }
}

/* Select a single crop by the actual device frame, including a phone in the editor. */
@container campaign-host (width < 34rem) {
  .campaign-page-root[data-portrait] {
    background-image: var(--campaign-portrait);
    background-position: center;
  }
  .campaign-page-root[data-portrait]:has(.campaign-first-action, .campaign-choice) {
    --action-veil: color-mix(in srgb, var(--cmp-canvas) 72%, transparent);
  }
  .campaign-page-root[data-portrait]::before {
    --wash:
      linear-gradient(transparent 62%, var(--action-veil, transparent) 80%), var(--caption-veil);
    --caption-veil: linear-gradient(
      transparent,
      color-mix(in srgb, var(--cmp-canvas) 58%, transparent) 19% 32%,
      transparent 63%
    );
  }
  .campaign-page-root[data-portrait][data-preset='new-year-fir']::before {
    --caption-veil: radial-gradient(
      ellipse 85% 30% at 54% 19%,
      var(--cmp-canvas),
      color-mix(in srgb, var(--cmp-canvas) 80%, transparent) 53%,
      transparent
    );
  }
}

.campaign-headline:focus {
  outline: none;
}
.campaign-first-action p:not([role='alert']) {
  color: var(--cmp-ink-secondary);
}
.campaign-choice {
  grid-template-rows: 1fr 1fr auto;
}
.choice-alternative {
  --cmp-cta-ink: var(--cmp-ink);
  --cmp-cta-bg: transparent;
  --cmp-cta-bg-hover: color-mix(in srgb, currentColor 8%, transparent);
  --shadow-campaign-cta: none;
  --shadow-campaign-cta-hover: none;
  border-color: currentColor;
}
.campaign-offer .campaign-headline {
  margin-block-end: 0.25rem;
}
.campaign-choice p {
  text-align: center;
  color: var(--cmp-ink-secondary);
}
.campaign-actions {
  scroll-margin-block-end: 0.5rem;
}

/* spin_first: a compact page opens on the wheel and keeps the form for the claim; a wide page,
   where the form stands beside the wheel anyway, starts with the form. */
@container campaign-page (width < 56rem) {
  .campaign-contact--later {
    display: none;
  }
}
@container campaign-page (min-width: 56rem) {
  .campaign-first-action:not(.campaign-bot-intro) {
    display: none;
  }
}
.offer-body {
  font-size: var(--text-body);
  text-wrap: pretty;
  margin-bottom: 1rem;
}
.campaign-message :is(h1, h2) {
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
  font-size: clamp(var(--text-title-lg), 9.6cqw, 2.875rem);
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
    /* The wheel follows the width only: a taller or shorter phone scrolls, the wheel keeps its size.
       The top inset depends on the device, not the current form height. Validation
       and the second draw must not shift the heading under a visitor's finger. */
    --campaign-wheel-size: min(86cqw, 27.5rem);
    gap: clamp(0.75rem, calc((var(--stage-height) - 37.5rem) * 0.11), 2rem);
    padding-block: clamp(0.75rem, calc((var(--stage-height) - 39rem) * 0.25), 4rem) 1rem;
  }
  .campaign-caption,
  .campaign-first-action {
    text-align: center;
  }
  .campaign-spin-first {
    grid-template-areas: 'title' 'wheel' 'action';
    gap: clamp(0.5rem, calc((var(--stage-height) - 37.5rem) * 0.12), 2rem);
    padding-block-start: clamp(0.5rem, calc((var(--stage-height) - 39rem) * 0.35), 6rem);
  }
  .campaign-spin-first .campaign-form-stage {
    display: contents;
  }
  .campaign-spin-first .campaign-caption {
    grid-area: title;
    display: flex;
    flex-direction: column;
    justify-content: center;
    /* Reserve one display line, a 4px gap and up to three lines of gift conditions. */
    min-height: clamp(6.25rem, calc(4rem + 10.4cqw), 7.125rem);
    text-align: center;
    margin: 0;
  }
  /* Keep both draws in place. Once the gift is chosen, put the form within reach. */
  .campaign-claiming {
    grid-template-areas: 'title' 'action' 'wheel';
    gap: 1rem;
    padding-block-start: 1rem;
  }
  .campaign-claiming .campaign-caption {
    min-height: 0;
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
  /* Keep the wheel centred and clear of both actions. */
  .campaign-spin-first .campaign-wheel {
    margin-inline: calc(0.75rem - var(--cmp-gutter));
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
    inline-size: min(100%, 30rem);
    margin-inline: 0;
  }
  /* The offer heads the panel at display size; the form follows on the same ground. */
  .campaign-headline {
    margin-block-end: 1.5rem;
    font-size: clamp(2.25rem, 3.9cqw, 3rem);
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
    .campaign-live[data-backdrop='photo']::before {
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
