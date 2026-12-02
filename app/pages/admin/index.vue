<script setup lang="ts">
definePageMeta({
  layout: false,
  middleware: ['staff-auth'],
})
</script>

<template>
  <div
    data-surface="admin"
    class="flex min-h-dvh items-center justify-center bg-canvas text-xs text-ink-secondary"
  >
    Перенаправление в кабинет Re’Me Clinic…
  </div>
</template>
