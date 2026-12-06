<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    modelValue?: string
    label?: string
    ariaLabel?: string
    optionalLabel?: string
    hint?: string
    error?: string | null
    placeholder?: string
    rows?: number
    maxlength?: number
    required?: boolean
    disabled?: boolean
    id?: string
  }>(),
  {
    modelValue: '',
    label: undefined,
    ariaLabel: undefined,
    optionalLabel: undefined,
    hint: undefined,
    error: null,
    placeholder: undefined,
    rows: 2,
    maxlength: undefined,
    required: false,
    disabled: false,
    id: undefined,
  }
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const uid = useId()
const areaId = computed(() => props.id || `ui-ta-${uid}`)

function onInput(e: Event) {
  emit('update:modelValue', (e.target as HTMLTextAreaElement).value)
}
</script>

<template>
  <div class="w-full">
    <label
      v-if="label"
      :for="areaId"
      class="mb-1.5 flex items-baseline justify-between gap-2 text-label font-medium text-ink-secondary"
    >
      <span>
        {{ label }}
        <span v-if="required" class="text-accent">*</span>
      </span>
      <span class="flex items-baseline gap-2 text-caption font-normal text-ink-muted tabular-nums">
        <span v-if="optionalLabel">{{ optionalLabel }}</span>
        <span v-if="maxlength">{{ (modelValue || '').length }}/{{ maxlength }}</span>
      </span>
    </label>

    <textarea
      :id="areaId"
      :value="modelValue"
      :rows="rows"
      :maxlength="maxlength"
      :placeholder="placeholder"
      :required="required"
      :disabled="disabled"
      :aria-label="label ? undefined : ariaLabel"
      :aria-describedby="error || hint ? areaId + '-message' : undefined"
      :aria-invalid="error ? 'true' : undefined"
      class="w-full resize-none rounded-control border bg-surface px-3 py-2 text-body-lg leading-relaxed text-ink shadow-[var(--shadow-control)] placeholder:text-ink-muted transition-[border-color,box-shadow] duration-[var(--duration-fast)] focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus/15 disabled:cursor-not-allowed disabled:bg-surface-elevated disabled:opacity-60 dense:text-body"
      :class="
        error
          ? 'border-status-danger'
          : 'border-control-border [@media(hover:hover)]:hover:border-ink-muted'
      "
      @input="onInput"
    />

    <p
      v-if="error"
      :id="areaId + '-message'"
      role="alert"
      class="animate-reme-message mt-1.5 text-label font-medium text-status-danger"
    >
      {{ error }}
    </p>
    <p v-else-if="hint" :id="areaId + '-message'" class="mt-1.5 text-caption text-ink-muted">
      {{ hint }}
    </p>
  </div>
</template>
