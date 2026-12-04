<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-vue-next';
import AdminLayout from '../layouts/AdminLayout.vue';
import AppBadge from '../components/base/AppBadge.vue';
import AppButton from '../components/base/AppButton.vue';
import AppDrawer from '../components/base/AppDrawer.vue';
import PageHeader from '../components/base/PageHeader.vue';
import { usePermissions } from '../composables/usePermissions';
import { activeCompanyId } from '../services/company-context';
import { salesApi, type PriceHistory, type PricePage, type PriceRow } from '../services/sales.service';
import { useFeedbackStore } from '../stores/feedback.store';
import { getApiErrorMessage } from '../utils/api-error';
import { dateTime, money, quantity } from '../utils/inventory-format';
import { pricePreview } from '../utils/sales-format';

const { can } = usePermissions(), feedback = useFeedbackStore();
const empty: PricePage = { items: [], total: 0, page: 1, totalPages: 1, unpriced: 0, costChanged: 0 };
const data = ref<PricePage>(empty), search = ref(''), filter = ref('all');
const loading = ref(false), error = ref('');
const editing = ref<PriceRow | null>(null), percent = ref<number | string>(''), history = ref<PriceHistory[]>([]), saving = ref(false), formError = ref('');
let version = 0;
const filters = computed(() => [
  { value: 'all', label: 'Todos' },
  { value: 'unpriced', label: `Sin precio (${data.value.unpriced})` },
  { value: 'cost_changed', label: `Cambió el costo (${data.value.costChanged})` },
]);
const preview = computed(() => editing.value && percent.value !== '' && Number(percent.value) >= 0 ? pricePreview(editing.value.averageCost, Number(percent.value)) : null);

async function load(page = 1) {
  const token = ++version;
  loading.value = true; error.value = '';
  try {
    const result = await salesApi.prices({ page, search: search.value.trim() || undefined, filter: filter.value });
    if (token === version) data.value = result;
  } catch (cause) { if (token === version) error.value = getApiErrorMessage(cause, 'No se pudieron cargar los precios.'); }
  finally { if (token === version) loading.value = false; }
}
function changeFilter(value: string) { filter.value = value; void load(1); }

async function open(row: PriceRow) {
  editing.value = row; percent.value = row.profitPercent === null ? '' : Number(row.profitPercent); history.value = []; formError.value = '';
  try { const rows = await salesApi.priceHistory(row.productId); if (editing.value?.productId === row.productId) history.value = rows; }
  catch (cause) { formError.value = getApiErrorMessage(cause, 'No se pudo cargar el historial.'); }
}
const close = () => { if (!saving.value) editing.value = null; };

async function save() {
  const row = editing.value;
  if (!row || saving.value || !preview.value) return;
  saving.value = true; formError.value = '';
  try {
    await salesApi.assignPrice(row.productId, Number(percent.value));
    feedback.success(`Precio de ${row.name} actualizado.`);
    editing.value = null;
    await load(data.value.page);
  } catch (cause) { formError.value = getApiErrorMessage(cause, 'No se pudo guardar el precio.'); }
  finally { saving.value = false; }
}

watch(activeCompanyId, company => { data.value = empty; editing.value = null; if (company) void load(); }, { immediate: true });
onBeforeUnmount(() => { version++; });
</script>

<template>
  <AdminLayout title="Precios y ganancias">
    <div class="mx-auto max-w-[1440px] space-y-6">
      <PageHeader title="Precios y ganancias" description="Productos que ya ingresaron al inventario. La ganancia se calcula sobre el costo promedio; el precio no cambia solo." />

      <div class="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Filtrar productos" class="flex flex-wrap gap-1 rounded-xl bg-surface-secondary p-1"><button v-for="item in filters" :key="item.value" type="button" :aria-pressed="filter === item.value" class="min-h-9 rounded-lg px-3 py-2 text-sm font-medium" :class="filter === item.value ? 'bg-surface text-fg ring-1 ring-border/60' : 'text-muted-fg hover:text-fg'" @click="changeFilter(item.value)">{{ item.label }}</button></nav>
        <form class="flex items-center gap-2" @submit.prevent="load(1)"><input v-model="search" type="search" maxlength="100" class="control w-64" placeholder="Nombre o código" aria-label="Buscar productos" /><AppButton type="submit" variant="outline" aria-label="Buscar"><Search class="h-4 w-4" /></AppButton></form>
      </div>
      <p v-if="error" role="alert" class="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">{{ error }}</p>

      <div class="overflow-hidden rounded-2xl border border-border/70 bg-surface">
        <p v-if="loading" role="status" class="px-5 py-10 text-sm text-muted-fg">Cargando productos…</p>
        <p v-else-if="!data.items.length" class="px-5 py-10 text-center text-sm text-muted-fg">No hay productos en este filtro.</p>
        <div v-else class="scrollbar-thin overflow-x-auto">
          <table class="w-full min-w-[920px] text-left text-sm">
            <thead class="border-b border-border/70 text-xs text-muted-fg"><tr><th class="px-4 py-3 font-medium">Producto</th><th class="px-4 py-3 text-right font-medium">Existencia</th><th class="px-4 py-3 text-right font-medium">Costo promedio</th><th class="px-4 py-3 text-right font-medium">Último costo</th><th class="px-4 py-3 text-right font-medium">Ganancia</th><th class="px-4 py-3 text-right font-medium">Precio sin IVA</th><th class="px-4 py-3 font-medium">Aviso</th><th class="px-4 py-3"><span class="sr-only">Acciones</span></th></tr></thead>
            <tbody class="divide-y divide-border/70">
              <tr v-for="row in data.items" :key="row.productId">
                <td class="px-4 py-3"><span class="font-medium">{{ row.name }}</span><span class="block text-xs text-muted-fg">{{ row.sku }}</span></td>
                <td class="px-4 py-3 text-right tabular-nums">{{ quantity(row.stock) }} <span class="text-xs text-muted-fg">{{ row.unit }}</span></td>
                <td class="px-4 py-3 text-right tabular-nums">{{ money(row.averageCost, 'USD', 4) }}</td>
                <td class="px-4 py-3 text-right tabular-nums">{{ row.lastCost === null ? '—' : money(row.lastCost, 'USD', 4) }}</td>
                <td class="px-4 py-3 text-right tabular-nums">{{ row.profitPercent === null ? '—' : quantity(row.profitPercent) + ' %' }}</td>
                <td class="px-4 py-3 text-right font-semibold tabular-nums">{{ row.price === null ? '—' : money(row.price) }}</td>
                <td class="px-4 py-3"><div class="flex flex-wrap gap-1"><AppBadge v-if="row.price === null" variant="warning">Sin precio</AppBadge><AppBadge v-if="row.costChanged" variant="info">El costo cambió</AppBadge><AppBadge v-if="row.belowCost" variant="danger">Bajo el costo</AppBadge></div></td>
                <td class="px-4 py-3 text-right"><AppButton variant="outline" size="sm" @click="open(row)">{{ !can('sales.prices.assign') ? 'Ver' : row.price === null ? 'Asignar' : 'Cambiar' }}</AppButton></td>
              </tr>
            </tbody>
          </table>
        </div>
        <nav v-if="data.totalPages > 1" aria-label="Páginas de productos" class="flex items-center justify-between border-t border-border/70 px-4 py-3"><button type="button" class="icon-button" aria-label="Página anterior" :disabled="loading || data.page <= 1" @click="load(data.page - 1)"><ChevronLeft class="h-4 w-4" /></button><span class="text-xs tabular-nums text-muted-fg">{{ data.page }} / {{ data.totalPages }}</span><button type="button" class="icon-button" aria-label="Página siguiente" :disabled="loading || data.page >= data.totalPages" @click="load(data.page + 1)"><ChevronRight class="h-4 w-4" /></button></nav>
      </div>
    </div>

    <AppDrawer v-if="editing" :label="`Precio de ${editing.name}`" size="sm" @close="close">
      <header class="flex items-start justify-between gap-4 border-b border-border/70 p-5"><div class="min-w-0"><h2 class="break-words text-lg font-semibold">{{ editing.name }}</h2><p class="mt-1 text-sm text-muted-fg">{{ editing.sku }} · costo promedio {{ money(editing.averageCost, 'USD', 4) }}</p></div><button type="button" class="icon-button shrink-0" aria-label="Cerrar" @click="close"><X class="h-5 w-5" /></button></header>
      <div class="min-h-0 flex-1 space-y-6 overflow-y-auto p-5">
        <form v-if="can('sales.prices.assign')" class="space-y-4" @submit.prevent="save">
          <label class="block text-sm font-medium">Porcentaje de ganancia sobre el costo<input v-model="percent" type="number" min="0" max="10000" step="0.01" required class="field-control" autofocus /></label>
          <dl v-if="preview" class="space-y-2 rounded-xl bg-surface-secondary p-4 text-sm tabular-nums">
            <div class="flex justify-between"><dt class="text-muted-fg">Precio sin IVA</dt><dd class="font-semibold">{{ money(preview.price) }}</dd></div>
            <div class="flex justify-between"><dt class="text-muted-fg">Precio con IVA 13 %</dt><dd class="font-semibold">{{ money(preview.priceWithTax) }}</dd></div>
            <div class="flex justify-between"><dt class="text-muted-fg">Ganancia por unidad</dt><dd>{{ money(preview.profit) }}</dd></div>
            <div class="flex justify-between"><dt class="text-muted-fg">Margen sobre el precio</dt><dd>{{ quantity(preview.margin) }} %</dd></div>
          </dl>
          <p v-if="formError" role="alert" class="text-sm text-danger">{{ formError }}</p>
          <AppButton type="submit" class="w-full justify-center" :disabled="saving || !preview || preview.price <= 0">{{ saving ? 'Guardando…' : 'Guardar precio' }}</AppButton>
        </form>
        <p v-else-if="formError" role="alert" class="text-sm text-danger">{{ formError }}</p>
        <section>
          <h3 class="text-sm font-semibold">Historial de precios</h3>
          <p v-if="!history.length" class="mt-3 text-sm text-muted-fg">Todavía no tiene precios registrados.</p>
          <ol v-else class="mt-2 divide-y divide-border/70">
            <li v-for="item in history" :key="item.id" class="flex items-start justify-between gap-3 py-3 text-sm">
              <div><p class="font-medium tabular-nums">{{ money(item.price) }} <span class="font-normal text-muted-fg">· {{ quantity(item.profitPercent) }} % sobre {{ money(item.costBase, 'USD', 4) }}</span></p><p class="text-xs text-muted-fg">{{ dateTime(item.validFrom) }} · {{ item.user }}</p></div>
              <AppBadge v-if="!item.validTo" variant="success">Vigente</AppBadge>
            </li>
          </ol>
        </section>
      </div>
    </AppDrawer>
  </AdminLayout>
</template>
