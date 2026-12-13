<script setup lang="ts">
import { FileCheck2, Printer } from '@lucide/vue'
import UiBadge from '~/components/ui/UiBadge.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiDialog from '~/components/ui/UiDialog.vue'
import type { LeadDetailDTO } from '~~/shared/domain/lead-detail'
defineProps<{ lead: Pick<LeadDetailDTO, 'opaqueId' | 'code' | 'consentSnapshot'> }>()
const consentOpen = ref(false)
function printConsent() {
  if (import.meta.client) {
    window.print()
  }
}
</script>

<template>
  <UiButton variant="secondary" size="sm" @click="consentOpen = true">
    <FileCheck2 aria-hidden="true" class="size-4" />
    <span>Подтверждение согласия</span>
  </UiButton>
  <UiDialog v-model:open="consentOpen" title="Подтверждение согласия" size="md">
    <div class="consent-proof space-y-2.5 text-label">
      <div class="flex items-center justify-between gap-2">
        <span class="text-ink-secondary">Согласие на обработку ПДн (152‑ФЗ)</span>
        <UiBadge :tone="lead.consentSnapshot.pdnAccepted ? 'success' : 'danger'" size="sm">
          {{ lead.consentSnapshot.pdnAccepted ? 'Получено' : 'Нет' }}
        </UiBadge>
      </div>
      <p v-if="lead.consentSnapshot.pdnConsentText" class="text-ink-secondary">
        {{ lead.consentSnapshot.pdnConsentText }}
      </p>
      <div class="flex items-center justify-between gap-2">
        <span class="text-ink-secondary">Согласие на звонок о подарке</span>
        <UiBadge :tone="lead.consentSnapshot.marketingAccepted ? 'success' : 'neutral'" size="sm">
          {{ lead.consentSnapshot.marketingAccepted ? 'Получено' : 'Не дано' }}
        </UiBadge>
      </div>
      <p v-if="lead.consentSnapshot.marketingConsentText" class="text-ink-secondary">
        {{ lead.consentSnapshot.marketingConsentText }}
      </p>
      <p v-if="lead.consentSnapshot.marketingChangedAtMsk" class="text-ink-secondary">
        {{
          lead.consentSnapshot.marketingAccepted ? 'Дано на сертификате' : 'Отозвано на сертификате'
        }}
        {{ lead.consentSnapshot.marketingChangedAtMsk }} МСК
      </p>
      <div class="space-y-1 border-t border-border pt-2.5">
        <p><strong>Дата фиксации (МСК):</strong> {{ lead.consentSnapshot.capturedAtMsk }}</p>
        <p>
          <strong>ID заявки:</strong> <span class="font-mono">{{ lead.opaqueId }}</span>
        </p>
        <p>
          <strong>Код сертификата:</strong> <span class="font-mono">{{ lead.code }}</span>
        </p>
        <p><strong>IP-адрес:</strong> {{ lead.consentSnapshot.ipAddress }}</p>
        <p class="break-all"><strong>User-Agent:</strong> {{ lead.consentSnapshot.userAgent }}</p>
        <p class="break-all">
          <strong>SHA-256 реквизитов согласий и условий акции:</strong>
          {{ ' ' }}<span class="font-mono">{{ lead.consentSnapshot.policySha256 }}</span>
        </p>
        <p class="break-all">
          <strong>Согласие ПДн:</strong> {{ lead.consentSnapshot.pdnConsentUrl }}
        </p>
        <p class="break-all">
          <strong>Политика конфиденциальности:</strong>
          {{ ' ' }}{{ lead.consentSnapshot.privacyPolicyUrl }}
        </p>
        <p class="break-all">
          <strong>Рекламное согласие:</strong> {{ lead.consentSnapshot.advertisingConsentUrl }}
        </p>
        <details v-for="document in lead.consentSnapshot.documents" :key="document.label">
          <summary class="cursor-pointer py-3 font-medium">{{ document.label }}</summary>
          <p class="whitespace-pre-wrap wrap-anywhere text-ink-secondary">
            {{ document.content }}
          </p>
        </details>
        <p v-if="!lead.consentSnapshot.documents.length" class="text-ink-secondary">
          Для этой редакции доступны только реквизиты документов.
        </p>
      </div>
    </div>

    <template #footer>
      <UiButton variant="secondary" size="lg" class="no-print" @click="consentOpen = false">
        Закрыть
      </UiButton>
      <UiButton variant="primary" size="lg" class="no-print" @click="printConsent">
        <Printer aria-hidden="true" class="size-4" />
        <span>Печать / PDF</span>
      </UiButton>
    </template>
  </UiDialog>
</template>

<style>
@media print {
  body:has(.consent-proof) > :not(:has(.consent-proof)) {
    display: none !important;
  }

  body:has(.consent-proof) {
    overflow: visible !important;
  }

  [role='dialog']:has(.consent-proof) {
    position: static;
    display: block;
    width: auto;
    max-width: none;
    max-height: none;
    overflow: visible;
    translate: none;
    border: 0;
    box-shadow: none;
  }

  [role='dialog']:has(.consent-proof) :is([data-dialog-close], :has(> .no-print)) {
    display: none;
  }

  [role='dialog'] :has(> .consent-proof) {
    overflow: visible;
  }
}
</style>
