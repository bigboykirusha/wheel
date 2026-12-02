<script setup lang="ts">
import type { Component } from 'vue'
import { Inbox } from '@lucide/vue'

withDefaults(
  defineProps<{
    title: string
    description?: string
    icon?: Component
    tone?: 'neutral' | 'danger'
  }>(),
  {
    description: undefined,
    icon: undefined,
    tone: 'neutral',
  }
)
</script>

<template>
  <div
    class="flex flex-col items-center justify-center rounded-card border border-dashed px-6 py-12 text-center"
    :class="
      tone === 'danger'
        ? 'border-status-danger-border bg-status-danger-bg/40'
        : 'border-border-strong bg-surface'
    "
  >
    <div
      class="flex h-11 w-11 items-center justify-center rounded-full"
      :class="
        tone === 'danger'
          ? 'bg-status-danger-bg text-status-danger'
          : 'bg-surface-elevated text-ink-secondary'
      "
    >
      <slot name="icon">
        <component :is="icon || Inbox" class="h-5 w-5" />
      </slot>
    </div>
    <h3 class="mt-3.5 text-sm font-semibold text-ink">{{ title }}</h3>
    <p v-if="description" class="mt-1 max-w-md text-xs leading-relaxed text-ink-secondary">
      {{ description }}
    </p>
    <div
      v-if="$slots.action || $slots.default"
      class="mt-4 flex flex-wrap items-center justify-center gap-2"
    >
      <slot name="action">
        <slot />
      </slot>
    </div>
  </div>
</template>
