<script setup lang="ts">
import { ChevronDown } from '@lucide/vue'
import type { SpinSubmitPayload } from '~/composables/useCampaignDraw'
import type { CampaignFormFieldView, CampaignViewModel } from '~~/shared/constants/presets'
import { fullyVisible, revealInFrame } from '~/utils/fullyVisible'
import { formatRuPhoneInput, isValidRuPhone } from '~/utils/clipboard'
import { PDN_CONSENT } from '~~/shared/constants/domain'
import { checkContactFields } from '~~/shared/domain/contact-form'
import { pluralRu } from '~~/shared/domain/typography'
import { isSafeHttpUrl } from '~~/shared/domain/sqns'

const props = defineProps<{
  campaign: CampaignViewModel
  claim?: boolean
  localSubmitting: boolean
  localSpinning: boolean
  formError: string | null
  preview: boolean
}>()
const emit = defineEmits<{
  submitSpin: [payload: SpinSubmitPayload]
  testSpin: []
  clearError: []
  metric: [event: 'form_start' | 'form_error', kind?: string]
  announce: [text: string]
}>()
const isLocked = computed(() => props.localSubmitting || props.localSpinning)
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
  isSafeHttpUrl(props.campaign.pdnConsentUrl)
    ? props.campaign.pdnConsentUrl
    : 'https://reme-clinic.ru/personal-data-consent'
)

/** The clinic's old default name of the visit field: too long for a 390px placeholder. */
const SHORT_PLACEHOLDERS: Record<string, string> = {
  'Вы уже были в Re’Me Clinic?': 'Уже были в Re’Me?',
}

function fieldPlaceholder(field: CampaignFormFieldView) {
  const name = SHORT_PLACEHOLDERS[field.label] ?? field.label
  return field.required ? name : `${name} (по желанию)`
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
  if (localPhone.value === '+7' && isValidRuPhone(event.clipboardData?.getData('text') ?? '')) {
    const input = event.target as HTMLInputElement
    input.select()
  }
}

function onPhoneInput(event: Event) {
  if (!localPhone.value) emit('metric', 'form_start')
  const input = event.target as HTMLInputElement
  // Anchor the caret to the digits after it, even when parentheses or spaces change.
  const end = input.selectionEnd ?? input.value.length
  const trailing = input.value.slice(end).replace(/\D/g, '').length
  const formatted = formatRuPhoneInput(input.value)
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
  } else if (!isValidRuPhone(localPhone.value)) {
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

function handleFormSubmit() {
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
  focusPhone: () =>
    participationForm.value?.querySelector<HTMLInputElement>('input[type=tel]')?.focus(),
})
</script>
<template>
  <form
    ref="participationForm"
    class="grid gap-2"
    :class="{ 'campaign-claim': claim }"
    :aria-busy="isLocked"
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

    <div class="grid gap-2">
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
        />
        <p v-if="fieldErrors[field.key]" :id="fieldErrorId(field.key)" class="campaign-error mt-1">
          {{ fieldErrors[field.key] }}
        </p>
      </div>
    </div>

    <!-- Mandatory 152-FZ PDn Consent -->
    <div class="campaign-field campaign-consent-row">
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
          @change="clearFieldError('pdn')"
        />
        <span class="min-w-0"
          >{{ PDN_CONSENT.beforeLink
          }}<a
            :href="pdnUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="campaign-link"
            @click.stop
            >{{ PDN_CONSENT.consentLink }}</a
          ></span
        >
      </label>
      <p v-if="fieldErrors.pdn" :id="fieldErrorId('pdn')" class="campaign-error">
        {{ fieldErrors.pdn }}
      </p>
    </div>

    <p v-if="formError" role="alert" class="campaign-error animate-reme-message">
      {{ formError }}
    </p>

    <button
      type="submit"
      :aria-disabled="isLocked || undefined"
      :aria-busy="isLocked || undefined"
      class="campaign-cta campaign-contact-submit"
    >
      <span
        v-if="isLocked"
        aria-hidden="true"
        class="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
      />
      <span>{{
        localSubmitting
          ? 'Проверяем участие…'
          : localSpinning
            ? 'Колесо вращается…'
            : claim
              ? 'Закрепить подарок'
              : campaign.ctaLabel
      }}</span>
    </button>
  </form>
</template>
<style scoped>
.campaign-field {
  scroll-margin-block-start: 1rem;
}

.campaign-control {
  width: 100%;
  min-height: var(--spacing-target);
  padding-inline: 0.875rem;
  color: var(--cmp-field-ink);
  background: var(--cmp-field-bg);
  border: 1px solid var(--cmp-input-border);
  border-radius: var(--radius-control-token);
  font-size: 16px;
  /* At 320px the longest placeholder ends in an ellipsis, not a cut letter; the label stays whole. */
  text-overflow: ellipsis;
  transition: border-color var(--duration-fast) var(--ease-out-standard);
}

@media (hover: hover) and (pointer: fine) {
  .campaign-control:hover:not(:focus-visible, :disabled, [aria-invalid='true']) {
    border-color: color-mix(in srgb, var(--cmp-input-border) 45%, var(--cmp-field-ink));
  }
}

/* Focus draws a separate 2px ring in the accent, so it reads on an invalid field and in forced colours. */
.campaign-control:focus-visible {
  border-color: var(--cmp-accent);
  outline: 2px solid var(--cmp-accent);
  outline-offset: 2px;
}

.campaign-select--empty,
.campaign-control::placeholder {
  color: var(--cmp-field-placeholder);
}

.campaign-control[aria-invalid='true'],
.campaign-control[aria-invalid='true']:focus-visible {
  border-color: var(--cmp-form-danger-ink);
}

.campaign-control[aria-invalid='true']:focus-visible {
  outline-color: var(--cmp-form-danger-ink);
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

.campaign-consent-row {
  /* The checkbox already has vertical breathing room inside its 44px touch target. */
  margin-block-start: -0.25rem;
}

.campaign-consent {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 0.125rem;
  min-height: var(--spacing-target);
  /* The visual box of the 44px checkbox lines up with the fields' left edge. */
  margin-inline-start: -0.75rem;
  color: var(--cmp-panel-ink-muted);
  font-size: var(--text-label);
  line-height: var(--text-label--line-height);
  cursor: pointer;
}

@container campaign-page (min-width:48rem) {
  .campaign-control {
    min-height: 3rem;
  }
  .campaign-consent-row {
    margin-block: 0.5rem;
  }
}
.campaign-link {
  color: var(--cmp-panel-ink);
  text-decoration: underline;
  text-decoration-thickness: 1px;
  text-underline-offset: 3px;
}

.campaign-checkbox {
  appearance: none;
  display: grid;
  flex: none;
  place-items: center;
  inline-size: var(--spacing-target);
  block-size: var(--spacing-target);
  border-radius: var(--radius-control-token);
  color: var(--cmp-accent-ink);
  cursor: pointer;
}
.campaign-consent .campaign-link {
  display: inline-block;
  line-height: 2.75rem;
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
  border-radius: 0.375rem;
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
  outline: 2px solid var(--cmp-panel-ink);
  outline-offset: -2px;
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

/* Keep the action and both inline errors in view below the wheel on short phones. */
@container campaign-page (width < 48rem) {
  .campaign-claim {
    row-gap: 0.25rem;
  }
  .campaign-claim .campaign-contact-submit {
    min-height: var(--spacing-target);
  }
  .campaign-claim .campaign-error {
    line-height: 1.25;
  }
}

.campaign-contact-submit {
  width: 100%;
}
</style>
