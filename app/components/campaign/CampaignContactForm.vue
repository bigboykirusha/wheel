<script setup lang="ts">
import { giftLabels, guestBotChannels, type BotChannel } from '~~/shared/domain/gift-delivery'
import type { HeldPrize } from '~~/shared/schemas/public'
import { participationFailure } from '~/composables/useParticipation'
import { ChevronDown } from '@lucide/vue'
import CampaignDocumentLink from './CampaignDocumentLink.vue'
import type { SpinSubmitPayload } from '~/composables/useCampaignDraw'
import type { CampaignFormFieldView, CampaignViewModel } from '~~/shared/constants/presets'
import { fullyVisible, revealInFrame } from '~/utils/fullyVisible'
import { formatPhoneInputLive, normalizePhoneToE164 } from '~~/shared/domain/phone'
import { DEFAULT_PDN_CONSENT_URL, PDN_CONSENT } from '~~/shared/constants/domain'
import { checkContactFields } from '~~/shared/domain/contact-form'
import { pluralRu } from '~~/shared/domain/typography'
import { isSafeHttpUrl } from '~~/shared/domain/sqns'

const props = defineProps<{
  campaign: CampaignViewModel
  claim?: boolean
  prize?: HeldPrize | null
  giftLink?: (channel: BotChannel, prize: HeldPrize) => Promise<string>
  localSubmitting: boolean
  localSpinning: boolean
  formError: string | null
  preview: boolean
}>()
const emit = defineEmits<{
  submitSpin: [payload: SpinSubmitPayload]
  testSpin: []
  uncover: []
  clearError: []
  metric: [event: 'form_focus' | 'form_start' | 'form_error', kind?: string]
  announce: [text: string]
}>()
const bots = computed(() => guestBotChannels(props.campaign))
const phoneSelected = ref(false)
const botMenu = computed(() => bots.value.length > 0 && !phoneSelected.value)
const linking = ref<BotChannel | null>(null)
const botError = ref('')
const link = ref<{ channel: BotChannel; url: string; opened: boolean } | null>(null)
const scratching = computed(() => props.localSpinning && props.campaign.mechanic === 'scratch')
const isLocked = computed(() => props.localSubmitting || props.localSpinning || !!linking.value)
// A respin replaces the reservation and revokes its chat link on the server.
watch(
  () => props.prize,
  () => {
    link.value = null
    botError.value = ''
  }
)
const enabledFormFields = computed(() => props.campaign.formFields.filter((f) => f.enabled))
const participationForm = ref<HTMLFormElement | null>(null)
const localPhone = ref('')
const contact = reactive({ name: '', messenger: '', email: '', visit_type: '' })
const autocomplete: Partial<Record<CampaignFormFieldView['key'], string>> = {
  name: 'given-name',
  email: 'email',
}
const honeypotValue = ref('')
const pdnAccepted = ref(false)
watch(
  () => props.campaign.revision,
  () => {
    pdnAccepted.value = false
    fieldErrors.value = {}
  }
)
type FieldErrors = Record<string, string>
const fieldErrors = ref<FieldErrors>({})

const pdnUrl = computed(() =>
  props.campaign.pdnConsentUrl && isSafeHttpUrl(props.campaign.pdnConsentUrl)
    ? props.campaign.pdnConsentUrl
    : DEFAULT_PDN_CONSENT_URL
)

// Keep room for the optional hint on narrow phones, including the old visit label.
function fieldPlaceholder(field: CampaignFormFieldView) {
  if (
    field.key === 'visit_type' &&
    ['Вы уже были в Re’Me Clinic?', 'Уже были в Re’Me?'].includes(field.label)
  )
    return 'Тип визита'
  if (field.key === 'email' && field.label === 'Электронная почта') return 'Почта'
  return field.label
}

function fieldErrorId(field: string) {
  return `cmp-${props.campaign.id}-${field}-error`
}

function clearFieldError(field: string) {
  if (!(field in fieldErrors.value)) return
  fieldErrors.value = Object.fromEntries(
    Object.entries(fieldErrors.value).filter(([key]) => key !== field)
  )
}

function announce(text: string) {
  // Reset first so the same summary is announced again on a repeated submit.
  emit('announce', '')
  void nextTick(() => {
    emit('announce', text)
  })
}

function onPhonePaste(event: ClipboardEvent) {
  // Replace an empty mask only when the clipboard already holds a complete phone number.
  if (
    localPhone.value === '+7' &&
    normalizePhoneToE164(event.clipboardData?.getData('text') ?? '') !== null
  ) {
    const input = event.target as HTMLInputElement
    input.select()
  }
}

function onPhoneInput(event: Event) {
  const input = event.target as HTMLInputElement
  // Anchor the caret to the digits after it, even when parentheses or spaces change.
  const end = input.selectionEnd ?? input.value.length
  const trailing = input.value.slice(end).replace(/\D/g, '').length
  const formatted = formatPhoneInputLive(input.value)
  localPhone.value = formatted
  if (input.value !== formatted) {
    input.value = formatted
    if (trailing) {
      let at = formatted.length
      let remaining = trailing
      while (at && remaining) {
        at--
        if (/\d/.test(formatted.charAt(at))) remaining--
      }
      input.setSelectionRange(at, at)
    }
  }
  clearFieldError('phone')
  if (props.formError) emit('clearError')
}

function validateForm(): FieldErrors {
  const errors: FieldErrors = {}
  if (!localPhone.value.replace(/\D/g, '').replace(/^[78]/, '')) {
    errors.phone = 'Укажите номер телефона'
  } else if (normalizePhoneToE164(localPhone.value) === null) {
    errors.phone = localPhone.value.startsWith('+7')
      ? 'После +7 должно быть 10 цифр'
      : 'Проверьте номер и код страны'
  }
  Object.assign(errors, checkContactFields(props.campaign.formFields, contact).errors)
  if (!pdnAccepted.value) {
    errors.pdn = 'Отметьте согласие, чтобы получить подарок'
  }
  return errors
}

function checkField(field: CampaignFormFieldView['key']) {
  if (props.preview || isLocked.value) return
  // A field left empty is not an error yet: only the submit asks for it.
  const value = field === 'phone' ? localPhone.value : contact[field]
  if (!value.trim()) return
  const message = validateForm()[field]
  if (message && !fieldErrors.value[field]) {
    fieldErrors.value[field] = message
    emit('metric', 'form_error', field)
  }
}

// A software keyboard can shrink the visual viewport after the initial focus scroll.
onMounted(() => {
  const viewport = window.visualViewport
  if (!viewport || props.preview || window.self !== window.top) return
  const keepFieldVisible = () => {
    const field = document.activeElement
    if (
      viewport.scale !== 1 ||
      !(field instanceof HTMLInputElement) ||
      field.form !== participationForm.value
    )
      return
    const hidden = field.getBoundingClientRect().bottom - viewport.offsetTop - viewport.height
    if (hidden > 0) window.scrollBy(0, hidden + 8)
  }
  viewport.addEventListener('resize', keepFieldVisible)
  onBeforeUnmount(() => viewport.removeEventListener('resize', keepFieldVisible))
})

/** Focus the first invalid control and bring it into view. */
function focusFirstInvalid(errors: FieldErrors) {
  void nextTick(async () => {
    const controls = Array.from(participationForm.value?.elements ?? [])
    const control = controls.find(
      (el): el is HTMLInputElement | HTMLSelectElement =>
        (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) &&
        Boolean(el.name) &&
        Boolean(errors[el.name])
    )
    if (!control) return
    const holder = control.closest<HTMLElement>('.campaign-field') ?? control
    // In a Tilda frame focus natively and at once, as before, so the browser does its own host
    // scrolling. The frame's own viewport says nothing (an inline block grows to its content), so
    // then ask against the host page and centre the field if it is still cut off.
    if (window.self !== window.top) {
      control.focus()
      if (!(await fullyVisible(holder))) revealInFrame(holder)
      return
    }
    const form = participationForm.value?.closest<HTMLElement>('.campaign-actions')
    const availableHeight = window.visualViewport?.height ?? window.innerHeight
    const target = props.claim && form && form.clientHeight <= availableHeight ? form : holder
    target.scrollIntoView({ block: 'nearest' })
    control.focus({ preventScroll: true })
  })
}

function focusPhone() {
  participationForm.value?.querySelector<HTMLInputElement>('input[type=tel]')?.focus()
}
function switchMethod(phone: boolean) {
  if (isLocked.value) return
  phoneSelected.value = phone
  fieldErrors.value = {}
  botError.value = ''
  emit('clearError')
  void nextTick(() =>
    phone
      ? focusPhone()
      : participationForm.value?.querySelector<HTMLInputElement>('input[name=pdn]')?.focus()
  )
}

async function openBot(channel: BotChannel) {
  if (isLocked.value) return
  if (props.preview) {
    emit('testSpin')
    return
  }
  if (!pdnAccepted.value) {
    fieldErrors.value = { pdn: 'Отметьте согласие, чтобы получить подарок' }
    emit('metric', 'form_error', 'pdn')
    focusFirstInvalid(fieldErrors.value)
    return
  }
  if (!props.giftLink || !props.prize || honeypotValue.value) return
  const prize = props.prize
  linking.value = channel
  botError.value = ''
  link.value = null
  // Open on the user gesture, including inside an embedded campaign. A blocked
  // popup leaves a regular link under the action, with no second reservation.
  let popup: Window | null = null
  try {
    popup = window.open('about:blank', '_blank')
    if (popup) popup.opener = null
    const url = await props.giftLink(channel, prize)
    if (!participationForm.value || props.prize !== prize || !bots.value.includes(channel)) {
      popup?.close()
      return
    }
    link.value = { url, channel, opened: !!popup }
    if (popup) popup.location.replace(url)
    else if (window.self === window.top) window.location.assign(url)
  } catch (err) {
    popup?.close()
    botError.value = participationFailure(err).message
  } finally {
    linking.value = null
  }
}

function handleFormSubmit() {
  if (botMenu.value) return
  if (isLocked.value) return
  if (props.preview) {
    emit('testSpin')
    return
  }
  emit('clearError')
  const errors = validateForm()
  fieldErrors.value = errors

  const invalidCount = Object.keys(errors).length
  if (invalidCount > 0) {
    announce(`Проверьте ${invalidCount} ${pluralRu(invalidCount, 'поле', 'поля', 'полей')}`)
    emit('metric', 'form_error', Object.keys(errors)[0])
    focusFirstInvalid(errors)
    return
  }

  const enabled = (key: CampaignFormFieldView['key']) =>
    enabledFormFields.value.some((field) => field.key === key)
  emit('submitSpin', {
    phone: localPhone.value,
    name: enabled('name') ? contact.name.trim() : '',
    messenger: enabled('messenger') ? contact.messenger.trim() : '',
    email: enabled('email') ? contact.email.trim() : '',
    visitType: enabled('visit_type') ? contact.visit_type.trim() : '',
    pdnConsent: true,
    companyWebsite: honeypotValue.value,
  })
}
defineExpose({
  handleFormSubmit,
  focusPhone,
  focusClaim: () =>
    botMenu.value
      ? participationForm.value?.querySelector<HTMLInputElement>('input[name=pdn]')?.focus()
      : focusPhone(),
})
</script>
<template>
  <form
    ref="participationForm"
    class="grid"
    :class="{ 'campaign-claim': claim }"
    :aria-busy="isLocked && !scratching"
    novalidate
    @submit.prevent="handleFormSubmit"
  >
    <!-- Hidden zero-cost anti-bot honeypot (ADR-008) -->
    <div class="sr-only" aria-hidden="true">
      <label :for="`hp-${campaign.id}`">Company website</label>
      <input
        :id="`hp-${campaign.id}`"
        v-model="honeypotValue"
        type="text"
        name="company_website"
        tabindex="-1"
        autocomplete="off"
      />
    </div>

    <p v-if="botMenu" class="text-data text-balance">
      {{
        campaign.botPhoneRequired
          ? 'Запустите бота и поделитесь номером, чтобы получить промокод.'
          : 'Запустите бота, и он пришлёт промокод без номера телефона.'
      }}
    </p>
    <div
      v-else
      class="grid gap-2"
      @focusin.once="emit('metric', 'form_focus')"
      @input.once="emit('metric', 'form_start')"
    >
      <div v-for="field in enabledFormFields" :key="field.id" class="campaign-field">
        <label :for="'cmp-' + campaign.id + '-' + field.key" class="sr-only">
          {{ field.label }}<span v-if="!field.required"> (по желанию)</span>
        </label>
        <input
          v-if="field.key === 'phone'"
          :id="'cmp-' + campaign.id + '-' + field.key"
          :value="localPhone"
          name="phone"
          type="tel"
          inputmode="tel"
          autocomplete="tel"
          :maxlength="32"
          :disabled="isLocked"
          class="campaign-control tabular-nums"
          :required="field.required"
          :placeholder="fieldPlaceholder(field)"
          :aria-invalid="fieldErrors[field.key] ? true : undefined"
          :aria-describedby="fieldErrors[field.key] ? fieldErrorId(field.key) : undefined"
          @input="onPhoneInput"
          @paste="onPhonePaste"
          @blur="checkField(field.key)"
        />
        <div v-else-if="field.type === 'select'" class="campaign-select-wrap">
          <select
            :id="'cmp-' + campaign.id + '-' + field.key"
            v-model="contact[field.key]"
            :name="field.key"
            :disabled="isLocked"
            class="campaign-control campaign-select"
            :class="{ 'campaign-select--empty': !contact[field.key] }"
            :required="field.required"
            :aria-invalid="fieldErrors[field.key] ? true : undefined"
            :aria-describedby="fieldErrors[field.key] ? fieldErrorId(field.key) : undefined"
            @change="clearFieldError(field.key)"
            @blur="checkField(field.key)"
          >
            <option value="" :disabled="field.required">
              {{ fieldPlaceholder(field) }}
            </option>
            <option v-for="option in field.options" :key="option" :value="option">
              {{ option }}
            </option>
          </select>
          <ChevronDown class="campaign-select-chevron" aria-hidden="true" />
        </div>
        <input
          v-else
          :id="'cmp-' + campaign.id + '-' + field.key"
          v-model="contact[field.key]"
          :name="field.key"
          :type="field.type"
          :inputmode="field.key === 'email' ? 'email' : undefined"
          :autocomplete="autocomplete[field.key]"
          :maxlength="field.key === 'email' ? 160 : 120"
          :spellcheck="field.key === 'email' || field.key === 'messenger' ? false : undefined"
          :disabled="isLocked"
          class="campaign-control"
          :required="field.required"
          :placeholder="fieldPlaceholder(field)"
          :aria-invalid="fieldErrors[field.key] ? true : undefined"
          :aria-describedby="fieldErrors[field.key] ? fieldErrorId(field.key) : undefined"
          @input="clearFieldError(field.key)"
          @blur="checkField(field.key)"
        />
        <span
          v-if="!field.required && field.key !== 'phone' && !contact[field.key]"
          aria-hidden="true"
          class="campaign-optional"
          >По желанию</span
        >
        <!-- Field descriptions stay available to assistive technology without shifting the form. -->
        <div aria-live="polite" aria-atomic="true">
          <p v-if="fieldErrors[field.key]" :id="fieldErrorId(field.key)" class="sr-only">
            {{ fieldErrors[field.key] }}
          </p>
        </div>
      </div>
    </div>

    <!-- Mandatory 152-FZ PDn Consent -->
    <div class="campaign-field">
      <label class="campaign-consent">
        <input
          v-model="pdnAccepted"
          type="checkbox"
          :disabled="isLocked"
          class="campaign-checkbox"
          name="pdn"
          required
          :aria-invalid="fieldErrors.pdn ? true : undefined"
          :aria-describedby="fieldErrors.pdn ? fieldErrorId('pdn') : undefined"
          @focus.once="botMenu && emit('metric', 'form_focus')"
          @change="clearFieldError('pdn')"
        />
        <span class="min-w-0"
          >{{ PDN_CONSENT.beforeLink
          }}<CampaignDocumentLink
            kind="pdn"
            :campaign="campaign"
            :href="pdnUrl"
            class="campaign-link"
            >{{ PDN_CONSENT.consentLink }}</CampaignDocumentLink
          ></span
        >
      </label>
      <p v-if="fieldErrors.pdn" :id="fieldErrorId('pdn')" class="sr-only">
        {{ fieldErrors.pdn }}
      </p>
    </div>

    <div v-if="botMenu" class="mt-2 grid gap-2">
      <button
        v-for="channel in bots"
        :key="channel"
        type="button"
        class="campaign-cta w-full"
        :disabled="isLocked"
        @click="openBot(channel)"
      >
        {{ linking === channel ? 'Открываем…' : 'Забрать в ' + giftLabels[channel] }}
      </button>
      <p v-if="botError" role="alert" class="campaign-error">{{ botError }}</p>
      <p v-if="link && bots.includes(link.channel)" role="status" class="text-center text-data">
        Запустите бота и вернитесь сюда за сертификатом.<br />
        <a class="campaign-text-link" :href="link.url" target="_blank" rel="noopener noreferrer"
          >Открыть {{ giftLabels[link.channel] }}{{ link.opened ? ' ещё раз' : '' }}</a
        >
      </p>
    </div>
    <button
      v-else
      :type="scratching ? 'button' : 'submit'"
      :aria-disabled="(isLocked && !scratching) || undefined"
      :aria-busy="(isLocked && !scratching) || undefined"
      class="campaign-cta campaign-contact-submit mt-2"
      @click="scratching && emit('uncover')"
    >
      <span
        v-if="isLocked && !scratching"
        aria-hidden="true"
        class="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
      />
      <span>{{
        localSubmitting
          ? 'Проверяем участие…'
          : localSpinning
            ? campaign.mechanic === 'wheel'
              ? 'Колесо вращается…'
              : campaign.mechanic === 'envelope'
                ? 'Открываем конверт…'
                : 'Открыть сразу'
            : claim
              ? 'Забрать подарок'
              : campaign.ctaLabel
      }}</span>
    </button>
    <!-- A server answer has no field to mark: it goes under the button, which stays in place. -->
    <p v-if="formError" role="alert" class="campaign-error mt-2 animate-reme-message">
      {{ formError }}
    </p>
    <button
      v-if="campaign.giftMethod === 'choice' && bots.length"
      type="button"
      class="campaign-text-link justify-self-center text-data"
      :disabled="isLocked"
      @click="switchMethod(botMenu)"
    >
      {{ botMenu ? 'Получить по телефону' : 'Выбрать мессенджер' }}
    </button>
  </form>
</template>
<style scoped>
form {
  --contact-target: var(--spacing-target);
}

@container campaign-page (min-width: 48rem) {
  form {
    --contact-target: 3rem;
  }
}

.campaign-field {
  scroll-margin-block-start: 1rem;
  position: relative;
}

.campaign-optional {
  position: absolute;
  inset-inline-end: var(--optional-end, 0.875rem);
  inset-block-start: 50%;
  transform: translateY(-50%);
  color: var(--cmp-field-placeholder);
  font-size: 0.75rem;
  pointer-events: none;
}

.campaign-field:has(.campaign-select) {
  --optional-end: 2.5rem;
}
.campaign-field:has(.campaign-optional) .campaign-control {
  padding-inline-end: calc(var(--optional-end, 0.875rem) + 5rem);
}

.campaign-control {
  width: 100%;
  min-height: var(--contact-target);
  padding-inline: 0.875rem;
  color: var(--cmp-field-ink);
  background: var(--cmp-field-bg);
  border: 1px solid var(--cmp-input-border);
  border-radius: var(--radius-card-token);
  font-size: 16px;
  /* A long custom label stays whole for screen readers. */
  text-overflow: ellipsis;
  transition: border-color var(--duration-fast) var(--ease-out-standard);
}

@media (hover: hover) and (pointer: fine) {
  .campaign-control:hover:not(:focus-visible, :disabled, [aria-invalid='true']) {
    border-color: color-mix(in srgb, var(--cmp-input-border) 45%, var(--cmp-field-ink));
  }
}

/* Focus thickens the same edge without moving the text or adding a second ring. */
.campaign-control:focus-visible {
  border-color: var(--cmp-accent);
  outline: 2px solid var(--cmp-accent);
  outline-offset: -2px;
}

.campaign-select--empty,
.campaign-control::placeholder {
  color: var(--cmp-field-placeholder);
}

.campaign-control[aria-invalid='true'] {
  border-color: var(--cmp-form-danger-ink);
}

.campaign-control[aria-invalid='true']:focus-visible {
  outline-color: transparent;
  box-shadow: inset 0 0 0 1px var(--cmp-form-danger-ink);
}

.campaign-select-wrap {
  position: relative;
}

.campaign-select {
  appearance: none;
  -webkit-appearance: none;
  background-image: none;
  padding-inline-end: 2.5rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.campaign-select-chevron {
  position: absolute;
  inset-block-start: 50%;
  inset-inline-end: 0.75rem;
  inline-size: 1rem;
  block-size: 1rem;
  color: var(--cmp-field-placeholder);
  transform: translateY(-50%);
  pointer-events: none;
}

.campaign-error {
  text-wrap: pretty;
  color: var(--cmp-form-danger-ink);
  font-size: var(--text-label);
  line-height: var(--text-label--line-height);
}

.campaign-consent {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 0.125rem;
  /* Align the 20px square with the fields while keeping the whole target clickable. */
  margin-inline-start: calc((1.25rem - var(--contact-target)) / 2);
  color: var(--cmp-panel-ink-muted);
  font-size: var(--text-label);
  line-height: var(--text-label--line-height);
  cursor: pointer;
}

.campaign-checkbox {
  appearance: none;
  display: grid;
  flex: none;
  place-items: center;
  inline-size: var(--contact-target);
  block-size: var(--contact-target);
  border-radius: var(--radius-control-token);
  color: var(--cmp-accent-ink);
  cursor: pointer;
}
.campaign-consent :deep(.campaign-link) {
  color: var(--cmp-panel-ink);
  text-decoration: underline;
  text-decoration-thickness: 1px;
  text-underline-offset: 3px;
  display: inline-block;
  line-height: var(--contact-target);
  outline-offset: -0.25rem;
  border-radius: var(--radius-control-token);
  text-decoration-color: color-mix(in srgb, currentColor 45%, transparent);
}

.campaign-checkbox::before,
.campaign-checkbox::after {
  grid-area: 1 / 1;
}
.campaign-checkbox::before {
  content: '';
  inline-size: 1.25rem;
  block-size: 1.25rem;
  background: var(--cmp-field-bg);
  border: 1.5px solid var(--cmp-input-border);
  border-radius: var(--radius-sm-token);
  transition:
    background-color var(--duration-fast) var(--ease-out-standard),
    border-color var(--duration-fast) var(--ease-out-standard),
    transform var(--duration-base) var(--ease-out-standard);
}
.campaign-checkbox:checked::before {
  background: var(--cmp-accent);
  border-color: var(--cmp-accent);
}
.campaign-checkbox:checked::after {
  content: '';
  inline-size: 0.3125rem;
  block-size: 0.5625rem;
  border: solid currentColor;
  border-width: 0 2px 2px 0;
  transform: translateY(-1px) rotate(45deg);
}
/* The preset's own error pair: a dark well with a coral edge on the obsidian card. */
.campaign-checkbox[aria-invalid='true']::before {
  background: var(--cmp-danger-bg);
  border: 2px solid var(--cmp-form-danger-ink);
}
.campaign-checkbox:focus-visible {
  outline: 2px solid transparent;
  outline-offset: -2px;
}
.campaign-checkbox:focus-visible::before {
  border: 2px solid var(--cmp-panel-ink);
}
.campaign-checkbox[aria-invalid='true']:focus-visible::before {
  border: 3px solid var(--cmp-form-danger-ink);
}

@media (prefers-reduced-motion: no-preference) {
  @keyframes campaign-field-nudge {
    30% {
      transform: translateX(2px);
    }
    65% {
      transform: translateX(-2px);
    }
  }

  .campaign-control[aria-invalid='true'],
  .campaign-checkbox[aria-invalid='true']::before {
    animation: campaign-field-nudge var(--duration-base) var(--ease-out-standard);
  }

  /* The tick is drawn in with a small settle, the box gives a little under the finger. */
  @keyframes campaign-check-in {
    from {
      opacity: 0;
      transform: translateY(-1px) rotate(45deg) scale(0.4);
    }
  }

  .campaign-checkbox:checked::after {
    animation: campaign-check-in var(--duration-base) var(--ease-out-standard) both;
  }

  .campaign-checkbox:active::before {
    transform: scale(0.92);
  }
}

@container campaign-page (width < 48rem) {
  .campaign-claim .campaign-error {
    line-height: 1.25;
  }
}

.campaign-contact-submit {
  width: 100%;
}
</style>
