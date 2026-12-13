<script setup lang="ts">
import { ChevronLeft, ChevronRight } from '@lucide/vue'
import UiButton from '~/components/ui/UiButton.vue'
defineProps<{ total: number; totalPages: number }>()
const page = defineModel<number>({ required: true })
</script>

<template>
  <div
    v-if="totalPages > 1"
    class="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-label"
  >
    <span class="text-ink-secondary tabular-nums">
      Страница {{ page }} из {{ totalPages }} (всего {{ total }})
    </span>
    <div class="flex items-center gap-2">
      <UiButton
        variant="secondary"
        size="sm"
        :disabled="page <= 1"
        @click="page = Math.max(1, page - 1)"
      >
        <ChevronLeft aria-hidden="true" class="size-4" />
        <span>Назад</span>
      </UiButton>
      <UiButton
        variant="secondary"
        size="sm"
        :disabled="page >= totalPages"
        @click="page = Math.min(totalPages, page + 1)"
      >
        <span>Вперёд</span>
        <ChevronRight aria-hidden="true" class="size-4" />
      </UiButton>
    </div>
  </div>
</template>
