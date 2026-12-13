<script setup lang="ts">
import CampaignNotice from '~/components/campaign/CampaignNotice.vue'

definePageMeta({ layout: false })

const route = useRoute()
const { data, error, refresh, status } = await useFetch<{
  activeCampaign: { slug: string; name: string } | null
}>('/api/public/active-slug')

async function openActiveCampaign() {
  const campaign = data.value?.activeCampaign
  if (campaign) {
    await navigateTo(
      { path: '/c/' + campaign.slug, query: route.query },
      { redirectCode: 302, replace: true }
    )
  }
}
await openActiveCampaign()

async function retry() {
  await refresh()
  await openActiveCampaign()
}

useSeoMeta({
  title: 'Re’Me Clinic — Акции и подарочные сертификаты',
  description: 'Подарочные предложения клиники эстетической медицины Re’Me Clinic.',
})
</script>

<template>
  <CampaignNotice
    v-if="error || status === 'pending'"
    title="Не удалось загрузить акции"
    description="Проверьте соединение и повторите попытку."
  >
    <template #action>
      <button
        type="button"
        class="campaign-cta w-full sm:w-auto"
        :disabled="status === 'pending'"
        @click="retry"
      >
        {{ status === 'pending' ? 'Загружаем…' : 'Повторить загрузку' }}
      </button>
    </template>
  </CampaignNotice>
  <CampaignNotice
    v-else
    title="Сейчас открытых акций нет"
    description="Записаться на консультацию врача-косметолога или процедуру в Re’Me Clinic можно онлайн или по телефону клиники. Москва, м. ЦСКА."
  />
</template>
