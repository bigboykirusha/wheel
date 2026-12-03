<script setup lang="ts">
import { ArrowLeft, ArrowUpRight, ExternalLink, Monitor, QrCode, Smartphone } from '@lucide/vue'
import AdminShell from '~/components/admin/AdminShell.vue'
import CampaignShareDialog from '~/components/admin/CampaignShareDialog.vue'
import RemeMark from '~/components/brand/RemeMark.vue'
import UiBadge from '~/components/ui/UiBadge.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiDialog from '~/components/ui/UiDialog.vue'
import UiInput from '~/components/ui/UiInput.vue'
import UiSelect from '~/components/ui/UiSelect.vue'
import UiTabs from '~/components/ui/UiTabs.vue'
import { useStaffAuth } from '~/composables/useStaffAuth'
import type { CampaignStatus } from '~~/shared/constants/domain'
import { buildCampaignPublicUrl } from '~~/shared/domain/tilda'

interface CampaignItem {
  id: string
  status: CampaignStatus
  live: { name: string; slug: string }
}

definePageMeta({
  layout: false,
  middleware: ['staff-auth'],
})

useSeoMeta({
  title: 'Проверка интеграции с Tilda — Re’Me Clinic',
})

const route = useRoute()
const { publicOrigin } = useStaffAuth()

const { data: listRes } = await useFetch<{ campaigns: CampaignItem[] }>('/api/admin/campaigns', {
  headers: import.meta.server ? useRequestHeaders(['cookie', 'host']) : undefined,
})

const activeOrAllCampaigns = computed(() => listRes.value?.campaigns ?? [])
const selectedSlug = ref(typeof route.query.slug === 'string' ? route.query.slug : '')
const selectedCampaign = computed(() => {
  const campaigns = activeOrAllCampaigns.value
  return (
    campaigns.find((c) => c.live.slug === selectedSlug.value) ??
    campaigns.find((c) => c.status === 'ACTIVE') ??
    campaigns[0]
  )
})

const integrationMode = ref<'button' | 'popup' | 'inline'>('button')
const previewDevice = ref<'desktop' | 'mobile'>('desktop')
const simulatedUtmSource = ref('tilda_promo_slider')
const simulatedUtmCampaign = ref('')
const popupOpen = ref(false)
const inlineHeight = ref(720)
const shareOpen = ref(false)
const inlineFrame = useTemplateRef<HTMLIFrameElement>('inlineFrame')
const popupFrame = useTemplateRef<HTMLIFrameElement>('popupFrame')

const campaignStatusLabels: Record<CampaignStatus, string> = {
  ACTIVE: 'Активна',
  DRAFT: 'Черновик',
  PAUSED: 'На паузе',
  ENDED: 'Завершена',
}

const campaignOptions = computed(() =>
  activeOrAllCampaigns.value.map((c) => ({
    value: c.live.slug,
    label: `${c.live.name} · ${campaignStatusLabels[c.status]}`,
  }))
)

const modeTabs = [
  { id: 'button', label: 'Кнопка' },
  { id: 'popup', label: 'Окно' },
  { id: 'inline', label: 'Встроенный блок' },
]

const directTargetUrl = computed(() =>
  buildCampaignPublicUrl({
    publicOrigin: publicOrigin.value,
    slug: selectedCampaign.value?.live.slug ?? '',
    utmSource: simulatedUtmSource.value,
    utmMedium: 'website',
    utmCampaign: simulatedUtmCampaign.value,
  })
)

const popupEmbedUrl = computed(() =>
  buildCampaignPublicUrl({
    publicOrigin: publicOrigin.value,
    slug: selectedCampaign.value?.live.slug ?? '',
    utmSource: simulatedUtmSource.value || 'tilda_popup',
    utmMedium: 'popup',
    utmCampaign: simulatedUtmCampaign.value,
    embed: true,
  })
)

const inlineEmbedUrl = computed(() =>
  buildCampaignPublicUrl({
    publicOrigin: publicOrigin.value,
    slug: selectedCampaign.value?.live.slug ?? '',
    utmSource: simulatedUtmSource.value || 'tilda_inline',
    utmMedium: 'inline_block',
    utmCampaign: simulatedUtmCampaign.value,
    embed: true,
  })
)

function handleWindowMessage(e: MessageEvent) {
  if (e.origin !== publicOrigin.value || !e.data) return
  if (
    e.source === inlineFrame.value?.contentWindow &&
    e.data.type === 'reme-wheel:resize' &&
    Number.isFinite(e.data.height) &&
    e.data.height > 0
  ) {
    inlineHeight.value = Math.ceil(e.data.height)
  }
  if (
    e.source === inlineFrame.value?.contentWindow &&
    e.data.type === 'reme-wheel:reveal' &&
    Number.isFinite(e.data.top) &&
    e.data.top >= 0
  ) {
    const frame = inlineFrame.value
    const y = frame.getBoundingClientRect().top + Math.min(e.data.top, frame.offsetHeight)
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollBy({ top: y - 72, behavior: calm ? 'auto' : 'smooth' })
  }
  if (e.source === popupFrame.value?.contentWindow && e.data.type === 'reme-wheel:close') {
    popupOpen.value = false
  }
}

onMounted(() => {
  window.addEventListener('message', handleWindowMessage)
})

onBeforeUnmount(() => {
  window.removeEventListener('message', handleWindowMessage)
})
</script>

<template>
  <AdminShell active-section="campaigns" page-title="Проверка интеграции с Tilda">
    <template #actions>
      <NuxtLink
        to="/admin/campaigns"
        class="inline-flex min-h-9 items-center gap-1.5 rounded-control border border-border-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-elevated"
      >
        <ArrowLeft class="h-3.5 w-3.5" />
        <span>К списку акций</span>
      </NuxtLink>
      <UiButton v-if="selectedCampaign" variant="primary" size="sm" @click="shareOpen = true">
        <QrCode class="h-3.5 w-3.5" />
        <span>Получить код для Tilda</span>
      </UiButton>
    </template>

    <!-- Controls Toolbar -->
    <section class="rounded-card border border-border bg-surface p-4">
      <div class="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-end">
        <div class="lg:col-span-4">
          <UiSelect
            v-if="campaignOptions.length > 0"
            :model-value="selectedCampaign?.live.slug ?? ''"
            label="Проверяемая акция"
            :options="campaignOptions"
            @update:model-value="selectedSlug = $event"
          />
        </div>
        <div class="lg:col-span-3">
          <UiInput v-model="simulatedUtmSource" label="Входящая метка utm_source" size="sm" mono />
        </div>
        <div class="lg:col-span-3">
          <UiInput v-model="simulatedUtmCampaign" label="Метка utm_campaign" size="sm" mono />
        </div>
        <div class="flex items-center justify-end gap-1.5 lg:col-span-2">
          <button
            type="button"
            aria-label="ПК — вид на компьютере"
            :aria-pressed="previewDevice === 'desktop'"
            class="inline-flex min-h-11 items-center gap-1.5 rounded-control border px-2.5 text-xs font-medium md:min-h-9"
            :class="
              previewDevice === 'desktop'
                ? 'border-accent bg-accent/10 text-ink'
                : 'border-border bg-canvas text-ink-secondary'
            "
            @click="previewDevice = 'desktop'"
          >
            <Monitor class="h-3.5 w-3.5" />
            <span>ПК</span>
          </button>
          <button
            type="button"
            aria-label="390 — мобильный вид"
            :aria-pressed="previewDevice === 'mobile'"
            class="inline-flex min-h-11 items-center gap-1.5 rounded-control border px-2.5 text-xs font-medium md:min-h-9"
            :class="
              previewDevice === 'mobile'
                ? 'border-accent bg-accent/10 text-ink'
                : 'border-border bg-canvas text-ink-secondary'
            "
            @click="previewDevice = 'mobile'"
          >
            <Smartphone class="h-3.5 w-3.5" />
            <span>390</span>
          </button>
        </div>
      </div>

      <div class="mt-4 border-t border-border pt-3">
        <UiTabs
          v-model="integrationMode"
          :items="modeTabs"
          variant="segmented"
          size="sm"
          aria-label="Режим интеграции с Tilda"
        />
      </div>
    </section>

    <!-- Simulated reme-clinic.ru Tilda Canvas -->
    <div
      v-if="selectedCampaign"
      class="mx-auto mt-6 overflow-hidden rounded-card border border-border-strong bg-[#FAF7F2] text-[#333333] shadow-[var(--shadow-card)] transition-[max-width]"
      :class="previewDevice === 'mobile' ? 'max-w-[392px]' : 'max-w-none'"
    >
      <!-- Simulated Tilda Topbar -->
      <div
        class="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5DEC9] bg-[#FFFFFF] px-5 py-3.5"
      >
        <div class="flex items-center gap-3">
          <RemeMark variant="wordmark" crop="trimmed" class="h-[20px] w-auto text-[#333333]" />
          <UiBadge tone="neutral" size="sm">Макет reme-clinic.ru (Tilda)</UiBadge>
        </div>
        <span class="text-xs text-[#6B6257]">Москва, м. ЦСКА · +7 499 372 27 97</span>
      </div>

      <!-- Simulated Tilda t1196 Promo Card -->
      <div class="p-5 sm:p-8">
        <div
          v-if="integrationMode !== 'inline'"
          class="rounded-[22px] border border-[#E5DEC9] bg-[#F5EFE7] p-6 sm:p-9"
        >
          <p class="text-[11px] font-medium tracking-[0.12em] text-[#43392E] uppercase">
            Специальные предложения Re’Me
          </p>
          <h2 class="reme-display mt-2 text-2xl leading-tight text-[#333333] sm:text-4xl">
            Крутите колесо фортуны и получите подарочный сертификат
          </h2>
          <p class="mt-3 max-w-xl text-sm leading-relaxed text-[#43392E]">
            Гарантированный подарок на эстетическую косметологию и уходовые процедуры клиники. Акции
            между собой не суммируются.
          </p>

          <div class="mt-6 flex flex-wrap items-center gap-3">
            <!-- Mode 1: Direct Link Button -->
            <a
              v-if="integrationMode === 'button'"
              :href="directTargetUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#7B6F4B] px-6 text-sm font-medium text-[#FFFFFF] transition-opacity hover:opacity-92"
            >
              <span>Крутить колесо фортуны</span>
              <ExternalLink class="h-4 w-4" />
            </a>

            <!-- Mode 2: Popup Trigger (#reme-wheel) -->
            <a
              v-else
              href="#reme-wheel"
              class="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#7B6F4B] px-6 text-sm font-medium text-[#FFFFFF] transition-opacity hover:opacity-92"
              @click.prevent="popupOpen = true"
            >
              <span>Открыть колесо во всплывающем окне</span>
              <ArrowUpRight class="h-4 w-4" />
            </a>
          </div>

          <p class="font-mono mt-4 break-all text-[11px] text-[#6B6257]">
            Целевой адрес:
            {{ integrationMode === 'button' ? directTargetUrl : popupEmbedUrl }}
          </p>
        </div>

        <!-- Mode 3: Inline T123 Iframe Block -->
        <div v-else class="space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B6257]">
            <span>Блок T123 на странице Tilda (автоматическая высота без двойной прокрутки)</span>
            <span class="font-mono tabular-nums">Высота: {{ inlineHeight }}px</span>
          </div>
          <iframe
            ref="inlineFrame"
            :src="inlineEmbedUrl"
            title="Колесо фортуны Re’Me Clinic (встроенный блок)"
            class="block w-full overflow-hidden rounded-[18px] border border-[#E5DEC9] bg-[#FAF7F2]"
            :style="{ height: `${inlineHeight}px` }"
          />
        </div>

        <p class="mt-6 text-center text-xs text-[#6B6257]">
          Имеются противопоказания. Необходима консультация специалиста.
        </p>
      </div>
    </div>
    <p v-else class="mt-6 text-sm text-ink-secondary">
      Создайте акцию, чтобы проверить размещение.
    </p>

    <!-- Live Simulated Tilda Popup Modal -->
    <UiDialog v-model:open="popupOpen" title="Колесо фортуны Re’Me Clinic" size="lg">
      <iframe
        ref="popupFrame"
        :src="popupEmbedUrl"
        title="Колесо фортуны Re’Me Clinic (всплывающее окно)"
        class="block h-[65dvh] w-full border-0"
      />
    </UiDialog>

    <CampaignShareDialog
      v-if="selectedCampaign"
      v-model:open="shareOpen"
      :campaign-id="selectedCampaign.id"
      :campaign-name="selectedCampaign.live.name"
      :slug="selectedCampaign.live.slug"
      :public-origin="publicOrigin"
      :is-published="selectedCampaign.status !== 'DRAFT'"
    />
  </AdminShell>
</template>
