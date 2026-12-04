<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { Plus, Power, X } from 'lucide-vue-next';
import AdminLayout from '../layouts/AdminLayout.vue';
import AppBadge from '../components/base/AppBadge.vue';
import AppButton from '../components/base/AppButton.vue';
import AppDrawer from '../components/base/AppDrawer.vue';
import ConfirmDialog from '../components/base/ConfirmDialog.vue';
import PageHeader from '../components/base/PageHeader.vue';
import { activeCompanyId } from '../services/company-context';
import { salesApi, type Campaign, type SalesCatalogs } from '../services/sales.service';
import { useFeedbackStore } from '../stores/feedback.store';
import { getApiErrorMessage } from '../utils/api-error';
import { day, quantity } from '../utils/inventory-format';
import { campaignScopeLabels, campaignStateLabels } from '../utils/sales-format';

const feedback = useFeedbackStore();
const campaigns = ref<Campaign[]>([]), catalogs = ref<SalesCatalogs>({ branches: [], customers: [], categories: [], products: [] });
const loading = ref(false), saving = ref(false), error = ref(''), formError = ref(''), belowCost = ref('');
const creating = ref(false), discard = ref(false), productSearch = ref('');
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/El_Salvador' }).format(new Date());
const blank = () => ({ name: '', percent: '' as number | string, startsOn: today(), endsOn: today(), scope: 'ALL', categoryIds: [] as number[], productIds: [] as number[] });
const form = reactive(blank());
let version = 0, initial = '';

const variants: Record<string, 'success' | 'info' | 'neutral' | 'danger'> = { RUNNING: 'success', SCHEDULED: 'info', ENDED: 'neutral', INACTIVE: 'danger' };
const visibleProducts = computed(() => {
  const term = productSearch.value.trim().toLowerCase();
  return catalogs.value.products.filter(product => !term || form.productIds.includes(product.id) || `${product.name} ${product.sku}`.toLowerCase().includes(term));
});
const target = (campaign: Campaign) => campaign.scope === 'ALL' ? campaignScopeLabels.ALL
  : campaign.items.map(item => item.category?.name ?? item.product?.name).filter(Boolean).join(', ');

async function load() {
  const token = ++version;
  loading.value = true; error.value = '';
  try {
    const [rows, options] = await Promise.all([salesApi.campaigns(), salesApi.catalogs()]);
    if (token !== version) return;
    campaigns.value = rows; catalogs.value = options;
  } catch (cause) { if (token === version) error.value = getApiErrorMessage(cause, 'No se pudieron cargar las campañas.'); }
  finally { if (token === version) loading.value = false; }
}

function open() {
  Object.assign(form, blank()); initial = JSON.stringify(form);
  formError.value = ''; belowCost.value = ''; productSearch.value = ''; creating.value = true;
}
function close() {
  if (saving.value) return;
  if (JSON.stringify(form) !== initial) { discard.value = true; return; }
  creating.value = false;
}
// Cualquier cambio invalida la confirmación anterior de "bajo el costo".
watch(form, () => { belowCost.value = ''; formError.value = ''; });

async function save(confirmBelowCost = false) {
  if (saving.value) return;
  if (form.scope === 'CATEGORY' && !form.categoryIds.length) { formError.value = 'Elija al menos una categoría.'; return; }
  if (form.scope === 'PRODUCTS' && !form.productIds.length) { formError.value = 'Elija al menos un producto.'; return; }
  saving.value = true; formError.value = ''; belowCost.value = '';
  try {
    await salesApi.createCampaign({
      name: form.name.trim(), percent: Number(form.percent), startsOn: form.startsOn, endsOn: form.endsOn, scope: form.scope,
      categoryIds: form.scope === 'CATEGORY' ? form.categoryIds : undefined, productIds: form.scope === 'PRODUCTS' ? form.productIds : undefined, confirmBelowCost,
    });
    creating.value = false;
    feedback.success('Campaña creada. Se aplicará sola en las ventas de sus fechas.');
    await load();
  } catch (cause) {
    const message = getApiErrorMessage(cause, 'No se pudo crear la campaña.');
    if (message.includes('bajo el costo')) belowCost.value = message; else formError.value = message;
  } finally { saving.value = false; }
}

async function toggle(campaign: Campaign) {
  if (saving.value) return;
  saving.value = true; error.value = '';
  try { await salesApi.setCampaignStatus(campaign.id, !campaign.isActive); await load(); }
  catch (cause) { error.value = getApiErrorMessage(cause, 'No se pudo cambiar la campaña.'); }
  finally { saving.value = false; }
}

watch(activeCompanyId, company => { campaigns.value = []; creating.value = false; if (company) void load(); }, { immediate: true });
onBeforeUnmount(() => { version++; });
</script>

<template>
  <AdminLayout title="Campañas">
    <div class="mx-auto max-w-5xl space-y-6">
      <PageHeader title="Campañas de descuento" description="Se aplican solas al vender. Si a un producto le tocan varias, se usa solo la de mayor porcentaje.">
        <template #actions><AppButton :disabled="loading" @click="open"><Plus class="h-4 w-4" />Nueva campaña</AppButton></template>
      </PageHeader>
      <p v-if="error" role="alert" class="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">{{ error }}</p>
      <p v-if="loading && !campaigns.length" role="status" class="py-10 text-sm text-muted-fg">Cargando campañas…</p>
      <p v-else-if="!campaigns.length" class="rounded-2xl border border-border/70 bg-surface px-5 py-12 text-center text-sm text-muted-fg">Todavía no hay campañas. Cree una para Black Friday, Navidad u otra temporada.</p>
      <ul v-else class="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-surface">
        <li v-for="campaign in campaigns" :key="campaign.id" class="flex flex-wrap items-center gap-4 p-4 sm:p-5">
          <p class="w-20 text-2xl font-semibold tabular-nums">{{ quantity(campaign.percent) }} %</p>
          <div class="min-w-0 flex-1">
            <p class="flex flex-wrap items-center gap-2 font-semibold">{{ campaign.name }}<AppBadge :variant="variants[campaign.state] ?? 'neutral'">{{ campaignStateLabels[campaign.state] ?? campaign.state }}</AppBadge></p>
            <p class="mt-1 text-sm text-muted-fg">Del {{ day(campaign.startsAt) }} al {{ day(campaign.endsAt) }}</p>
            <p class="mt-1 line-clamp-2 break-words text-sm text-muted-fg">{{ target(campaign) }}</p>
          </div>
          <AppButton v-if="campaign.state !== 'ENDED'" variant="outline" size="sm" :disabled="saving" @click="toggle(campaign)"><Power class="h-4 w-4" />{{ campaign.isActive ? 'Desactivar' : 'Activar' }}</AppButton>
        </li>
      </ul>
    </div>

    <AppDrawer v-if="creating" label="Nueva campaña" @close="close">
      <form class="flex h-full min-h-0 flex-col" @submit.prevent="save(false)">
        <header class="flex items-start justify-between gap-4 border-b border-border/70 p-5"><h2 class="text-lg font-semibold">Nueva campaña</h2><button type="button" class="icon-button" aria-label="Cerrar" @click="close"><X class="h-5 w-5" /></button></header>
        <div class="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
          <div class="grid gap-4 sm:grid-cols-2">
            <label class="text-sm font-medium sm:col-span-2">Nombre<input v-model="form.name" required minlength="3" maxlength="80" class="field-control" placeholder="Black Friday" autofocus /></label>
            <label class="text-sm font-medium sm:col-span-2">Porcentaje de descuento<input v-model="form.percent" type="number" required min="0.01" max="99" step="0.01" class="field-control" /></label>
            <label class="text-sm font-medium">Desde<input v-model="form.startsOn" type="date" required class="field-control" /></label>
            <label class="text-sm font-medium">Hasta<input v-model="form.endsOn" type="date" required :min="form.startsOn" class="field-control" /></label>
          </div>
          <label class="block text-sm font-medium">Se aplica a<select v-model="form.scope" class="field-control"><option v-for="(label, value) in campaignScopeLabels" :key="value" :value="value">{{ label }}</option></select></label>
          <fieldset v-if="form.scope === 'CATEGORY'" class="space-y-1">
            <legend class="mb-2 text-sm font-semibold">Categorías</legend>
            <label v-for="category in catalogs.categories" :key="category.id" class="flex items-center gap-3 rounded-lg px-2 py-2 text-sm hover:bg-surface-secondary"><input v-model="form.categoryIds" type="checkbox" :value="category.id" />{{ category.name }}</label>
          </fieldset>
          <fieldset v-if="form.scope === 'PRODUCTS'">
            <legend class="mb-2 text-sm font-semibold">Productos ({{ form.productIds.length }} elegidos)</legend>
            <input v-model="productSearch" type="search" class="control mb-2 w-full" placeholder="Buscar por nombre o código" aria-label="Buscar productos" />
            <div class="scrollbar-thin max-h-72 overflow-y-auto rounded-xl border border-border/70 p-1">
              <label v-for="product in visibleProducts" :key="product.id" class="flex items-center gap-3 rounded-lg px-2 py-2 text-sm hover:bg-surface-secondary"><input v-model="form.productIds" type="checkbox" :value="product.id" /><span class="min-w-0">{{ product.name }} <span class="text-xs text-muted-fg">{{ product.sku }}</span></span></label>
              <p v-if="!visibleProducts.length" class="p-3 text-sm text-muted-fg">Sin coincidencias.</p>
            </div>
          </fieldset>
          <div v-if="belowCost" role="alert" class="space-y-3 rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm leading-6">
            <p>{{ belowCost }}</p>
            <AppButton variant="danger-outline" :disabled="saving" @click="save(true)">Crear de todas formas</AppButton>
          </div>
          <p v-if="formError" role="alert" class="rounded-xl border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{{ formError }}</p>
        </div>
        <footer class="flex justify-end gap-2 border-t border-border/70 p-4"><AppButton variant="outline" :disabled="saving" @click="close">Cancelar</AppButton><AppButton type="submit" :disabled="saving">{{ saving ? 'Guardando…' : 'Crear campaña' }}</AppButton></footer>
      </form>
    </AppDrawer>
    <ConfirmDialog v-if="discard" title="Descartar campaña" description="Los datos que escribió no se guardarán." @close="discard = false" @confirm="discard = false; creating = false" />
  </AdminLayout>
</template>
