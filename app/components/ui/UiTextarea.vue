<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    modelValue?: string
    label?: string
    hint?: string
    error?: string | null
    placeholder?: string
    rows?: number
    maxlength?: number
    disabled?: boolean
    id?: string
  }>(),
  {
    modelValue: '',
    label: undefined,
    hint: undefined,
    error: null,
    placeholder: undefined,
    rows: 2,
    maxlength: undefined,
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
      class="mb-1.5 flex items-baseline justify-between gap-2 text-xs font-medium text-ink-secondary"
    >
      <span>{{ label }}</span>
      <span v-if="maxlength" class="text-[11px] font-normal text-ink-muted tabular-nums">
        {{ (modelValue || '').length }}/{{ maxlength }}
      </span>
    </label>

    <textarea
      :id="areaId"
      :value="modelValue"
      :rows="rows"
      :maxlength="maxlength"
      :placeholder="placeholder"
      :disabled="disabled"
      :aria-describedby="error || hint ? areaId + '-message' : undefined"
      :aria-invalid="error ? 'true' : undefined"
      class="w-full resize-none rounded-control border bg-surface px-3 py-2 text-base leading-relaxed text-ink placeholder:text-ink-muted transition-[border-color,box-shadow] duration-[var(--duration-fast)] focus:border-focus focus:ring-2 focus:ring-focus/15 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 md:text-[13px]"
      :class="error ? 'border-status-danger' : 'border-control-border'"
      @input="onInput"
    />

    <p
      v-if="error"
      :id="areaId + '-message'"
      role="alert"
      class="mt-1 text-xs font-medium text-status-danger"
    >
      {{ error }}
    </p>
    <p
      v-else-if="hint"
      :id="areaId + '-message'"
      class="mt-1 text-[11.5px] leading-snug text-ink-muted"
    >
      {{ hint }}
    </p>
  </div>
</template>
