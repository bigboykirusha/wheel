<script setup lang="ts">
import UiToast from '~/components/ui/UiToast.vue'

// Dialogs, menus, tooltips and toasts portal to <body>; on staff routes they must
// resolve the admin tokens, not the warm :root defaults.
const route = useRoute()
const bodySurface = computed(() =>
  route.path.startsWith('/admin') || route.path.startsWith('/design-gallery') ? 'admin' : undefined
)
useHead({ bodyAttrs: { 'data-surface': bodySurface } })
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
  <UiToast />
</template>
