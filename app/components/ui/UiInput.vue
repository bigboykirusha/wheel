<script setup lang="ts">
import { Search, X } from '@lucide/vue'

const props = withDefaults(
  defineProps<{
    modelValue?: string | number | null
    label?: string
    /** Accessible name when the field has no visible label (search bars). */
    ariaLabel?: string
    hint?: string
    optionalLabel?: string
    error?: string | null
    type?: 'text' | 'tel' | 'email' | 'password' | 'number' | 'search' | 'url' | 'date'
    placeholder?: string
    autocomplete?: string
    inputmode?: 'text' | 'tel' | 'email' | 'numeric' | 'url' | 'search'
    enterkeyhint?: 'search' | 'go' | 'done' | 'next' | 'enter' | 'send'
    spellcheck?: boolean
    disabled?: boolean
    required?: boolean
    readonly?: boolean
    min?: number | string
    max?: number | string
    maxlength?: number | string
    /** sm: 44px, 36px with a precise pointer from 1024px. md: 44px everywhere. */
    size?: 'sm' | 'md'
    mono?: boolean
    id?: string
    clearLabel?: string
  }>(),
  {
    modelValue: '',
    label: undefined,
    ariaLabel: undefined,
    hint: undefined,
    optionalLabel: undefined,
    error: null,
    type: 'text',
    placeholder: undefined,
    autocomplete: undefined,
    inputmode: undefined,
    enterkeyhint: undefined,
    spellcheck: undefined,
    disabled: false,
    required: false,
    readonly: false,
    min: undefined,
    max: undefined,
    maxlength: undefined,
    size: 'sm',
    mono: false,
    id: undefined,
    clearLabel: 'Очистить поиск',
  }
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  blur: [e: FocusEvent]
  clear: []
}>()

const uid = useId()
const inputId = computed(() => props.id || `ui-input-${uid}`)
const errId = computed(() => `${inputId.value}-err`)
const input = ref<HTMLInputElement | null>(null)
const isSearch = computed(() => props.type === 'search')
const hasValue = computed(() => String(props.modelValue ?? '').length > 0)

function onInput(e: Event) {
  emit('update:modelValue', (e.target as HTMLInputElement).value)
}

function clear() {
  emit('update:modelValue', '')
  emit('clear')
  input.value?.focus()
}

defineExpose({ focus: () => input.value?.focus() })

// The bordered box is the 44px target: a press on its border, padding or icon focuses the field.
function onBoxClick(event: MouseEvent) {
  if (props.disabled || (event.target as HTMLElement).closest('input, button')) return
  input.value?.focus()
}
</script>

<template>
  <div class="w-full">
    <label
      v-if="label"
      :for="inputId"
      class="mb-1.5 flex items-baseline justify-between gap-2 text-label font-medium text-ink-secondary"
    >
      <span>
        {{ label }}
        <span v-if="required" class="text-accent">*</span>
      </span>
      <span v-if="optionalLabel" class="text-caption font-normal text-ink-muted">
        {{ optionalLabel }}
      </span>
      <slot name="label-right" />
    </label>

    <div
      class="flex cursor-text items-center overflow-hidden rounded-control bg-surface -outline-offset-1 outline-1 transition-[outline-color,box-shadow] duration-[var(--duration-fast)] focus-within:outline-focus focus-within:ring-2 focus-within:ring-focus/15"
      :class="[
        error ? 'outline-status-danger' : 'outline-control-border',
        disabled ? 'bg-surface-elevated opacity-65' : '',
        // A fixed box: the clear button appearing with the first character must not grow it.
        size === 'md' ? 'h-11' : 'h-11 dense:h-9',
      ]"
      @click="onBoxClick"
    >
      <div
        v-if="$slots.prefix || isSearch"
        class="flex shrink-0 items-center pl-3 text-caption text-ink-muted select-none"
      >
        <slot name="prefix">
          <Search aria-hidden="true" class="size-4" />
        </slot>
      </div>

      <input
        :id="inputId"
        ref="input"
        :value="modelValue ?? ''"
        :type="type"
        :placeholder="placeholder"
        :autocomplete="autocomplete"
        :inputmode="inputmode"
        :enterkeyhint="enterkeyhint"
        :spellcheck="spellcheck"
        :disabled="disabled"
        :readonly="readonly"
        :required="required"
        :min="min"
        :max="max"
        :maxlength="maxlength"
        :aria-label="label ? undefined : ariaLabel"
        :aria-invalid="error ? 'true' : undefined"
        :aria-describedby="error ? errId : hint ? inputId + '-hint' : undefined"
        class="min-w-0 flex-1 self-stretch bg-transparent px-3 text-base text-ink placeholder:text-ink-muted focus:outline-none disabled:cursor-not-allowed [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
        :class="[
          mono || type === 'number' || type === 'tel' ? 'tabular-nums' : '',
          mono ? 'font-mono' : '',
          $slots.prefix || isSearch ? 'pl-2' : '',
        ]"
        @input="onInput"
        @blur="(e) => emit('blur', e)"
      />

      <button
        v-if="isSearch && hasValue && !disabled && !readonly"
        type="button"
        :aria-label="clearLabel"
        class="inline-flex shrink-0 items-center justify-center self-stretch text-ink-muted transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus [@media(hover:hover)]:hover:text-ink"
        :class="size === 'md' ? 'w-11' : 'w-11 dense:w-9'"
        @click="clear"
      >
        <X aria-hidden="true" class="size-4" />
      </button>

      <div
        v-if="$slots.suffix"
        class="flex h-full shrink-0 items-center border-l border-border bg-canvas px-2.5 text-caption text-ink-secondary"
      >
        <slot name="suffix" />
      </div>
    </div>

    <!-- Kit forms do not move focus to the first invalid field, so the message announces itself. -->
    <p
      v-if="error"
      :id="errId"
      role="alert"
      class="mt-1.5 text-label font-medium text-status-danger"
    >
      {{ error }}
    </p>
    <p v-else-if="hint" :id="inputId + '-hint'" class="mt-1.5 text-caption text-ink-muted">
      {{ hint }}
    </p>
  </div>
</template>
