<script setup lang="ts">
import type { Component } from 'vue'
import { CloudOff, Inbox } from '@lucide/vue'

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
    class="flex flex-col items-center justify-center px-5 py-9 text-center"
    :class="tone === 'danger' ? 'text-status-danger' : 'text-ink-muted'"
  >
    <div
      class="flex items-center justify-center"
      :class="tone === 'danger' ? 'text-status-danger' : 'text-ink-secondary'"
    >
      <component
        :is="icon || (tone === 'danger' ? CloudOff : Inbox)"
        aria-hidden="true"
        class="size-6"
      />
    </div>
    <h3 class="mt-3 text-body font-semibold text-ink">{{ title }}</h3>
    <p v-if="description" class="mt-1 max-w-md text-data text-ink-secondary">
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
