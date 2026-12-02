<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    modelValue?: string | number | null
    label?: string
    hint?: string
    optionalLabel?: string
    error?: string | null
    type?: 'text' | 'tel' | 'email' | 'password' | 'number' | 'search' | 'url' | 'date'
    placeholder?: string
    autocomplete?: string
    inputmode?: 'text' | 'tel' | 'email' | 'numeric' | 'url' | 'search'
    disabled?: boolean
    required?: boolean
    readonly?: boolean
    min?: number | string
    max?: number | string
    maxlength?: number | string
    size?: 'sm' | 'md'
    mono?: boolean
    id?: string
  }>(),
  {
    modelValue: '',
    label: undefined,
    hint: undefined,
    optionalLabel: undefined,
    error: null,
    type: 'text',
    placeholder: undefined,
    autocomplete: undefined,
    inputmode: undefined,
    disabled: false,
    required: false,
    readonly: false,
    min: undefined,
    max: undefined,
    maxlength: undefined,
    size: 'sm',
    mono: false,
    id: undefined,
  }
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  blur: [e: FocusEvent]
}>()

const uid = useId()
const inputId = computed(() => props.id || `ui-input-${uid}`)
const errId = computed(() => `${inputId.value}-err`)

function onInput(e: Event) {
  emit('update:modelValue', (e.target as HTMLInputElement).value)
}
</script>

<template>
  <div class="w-full">
    <label
      v-if="label"
      :for="inputId"
      class="mb-1.5 flex items-baseline justify-between gap-2 text-xs font-medium text-ink-secondary"
    >
      <span>
        {{ label }}
        <span v-if="required" class="text-accent">*</span>
      </span>
      <span v-if="optionalLabel" class="text-[11px] font-normal text-ink-muted">
        {{ optionalLabel }}
      </span>
      <slot name="label-right" />
    </label>

    <div
      class="flex items-center overflow-hidden rounded-control border bg-surface transition-[border-color,box-shadow] duration-[var(--duration-fast)] focus-within:border-focus focus-within:ring-2 focus-within:ring-focus/15"
      :class="[
        error ? 'border-status-danger' : 'border-control-border',
        disabled ? 'bg-surface-elevated opacity-65' : '',
        size === 'md' ? 'min-h-11' : 'min-h-11 md:min-h-9',
      ]"
    >
      <div
        v-if="$slots.prefix"
        class="flex shrink-0 items-center pl-2.5 text-xs text-ink-muted select-none"
      >
        <slot name="prefix" />
      </div>

      <input
        :id="inputId"
        :value="modelValue ?? ''"
        :type="type"
        :placeholder="placeholder"
        :autocomplete="autocomplete"
        :inputmode="inputmode"
        :disabled="disabled"
        :readonly="readonly"
        :required="required"
        :min="min"
        :max="max"
        :maxlength="maxlength"
        :aria-invalid="error ? 'true' : undefined"
        :aria-describedby="error ? errId : hint ? inputId + '-hint' : undefined"
        class="min-h-[inherit] min-w-0 flex-1 bg-transparent px-3 text-ink placeholder:text-ink-muted focus:outline-none disabled:cursor-not-allowed"
        :class="[
          size === 'md' ? 'text-base md:text-[15px]' : 'text-base md:text-sm',
          mono || type === 'number' || type === 'tel' ? 'tabular-nums' : '',
          mono ? 'font-mono' : '',
        ]"
        @input="onInput"
        @blur="(e) => emit('blur', e)"
      />

      <div
        v-if="$slots.suffix"
        class="flex h-full shrink-0 items-center border-l border-border bg-canvas px-2.5 text-xs text-ink-secondary"
      >
        <slot name="suffix" />
      </div>
    </div>

    <p v-if="error" :id="errId" role="alert" class="mt-1.5 text-xs font-medium text-status-danger">
      {{ error }}
    </p>
    <p v-else-if="hint" :id="inputId + '-hint'" class="mt-1 text-xs leading-snug text-ink-muted">
      {{ hint }}
    </p>
  </div>
</template>
