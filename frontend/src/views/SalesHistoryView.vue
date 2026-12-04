<script setup lang="ts">
import { onBeforeUnmount, reactive, ref, watch } from 'vue';
import { ChevronLeft, ChevronRight, Plus, Search } from 'lucide-vue-next';
import AdminLayout from '../layouts/AdminLayout.vue';
import AppBadge from '../components/base/AppBadge.vue';
import AppButton from '../components/base/AppButton.vue';
import PageHeader from '../components/base/PageHeader.vue';
import { usePermissions } from '../composables/usePermissions';
import { activeCompanyId } from '../services/company-context';
import { salesApi, type Option, type SalePage } from '../services/sales.service';
import { getApiErrorMessage } from '../utils/api-error';
import { dateTime, money } from '../utils/inventory-format';
import { paymentLabels, saleStatusLabels } from '../utils/sales-format';

const { can } = usePermissions();
const empty: SalePage = { items: [], total: 0, page: 1, totalPages: 1, completedCount: 0, completedTotal: '0' };
const data = ref<SalePage>(empty), branches = ref<Option[]>([]);
const filters = reactive({ search: '', branchId: 0, status: '', dateFrom: '', dateTo: '' });
const loading = ref(false), error = ref('');
let version = 0;

async function load(page = 1) {
  const token = ++version;
  loading.value = true; error.value = '';
  try {
    const result = await salesApi.list({ page, search: filters.search.trim() || undefined, branchId: filters.branchId || undefined, status: filters.status || undefined, dateFrom: filters.dateFrom || undefined, dateTo: filters.dateTo || undefined });
    if (token === version) data.value = result;
  } catch (cause) { if (token === version) error.value = getApiErrorMessage(cause, 'No se pudieron cargar las ventas.'); }
  finally { if (token === version) loading.value = false; }
}

watch(activeCompanyId, async company => {
  data.value = empty; filters.branchId = 0;
  if (!company) return;
  void load();
  try { branches.value = (await salesApi.catalogs()).branches; } catch { branches.value = []; }
}, { immediate: true });
onBeforeUnmount(() => { version++; });
</script>

<template>
  <AdminLayout title="Historial de ventas">
    <div class="mx-auto max-w-[1440px] space-y-6">
      <PageHeader title="Historial de ventas" description="Consulte cada venta, imprima su comprobante o anúlela con motivo.">
        <template #actions><RouterLink v-if="can('sales.create')" to="/sales/new"><AppButton><Plus class="h-4 w-4" />Nueva venta</AppButton></RouterLink></template>
      </PageHeader>

      <form class="grid gap-3 rounded-2xl border border-border/70 bg-surface p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_180px_160px_160px_160px_auto] lg:items-end" @submit.prevent="load(1)">
        <label class="text-sm font-medium">Código o cliente<input v-model="filters.search" type="search" maxlength="100" class="field-control" placeholder="VT-000001" /></label>
        <label class="text-sm font-medium">Sucursal<select v-model.number="filters.branchId" class="field-control"><option :value="0">Todas</option><option v-for="branch in branches" :key="branch.id" :value="branch.id">{{ branch.name }}</option></select></label>
        <label class="text-sm font-medium">Estado<select v-model="filters.status" class="field-control"><option value="">Todos</option><option value="COMPLETED">Completadas</option><option value="VOIDED">Anuladas</option></select></label>
        <label class="text-sm font-medium">Desde<input v-model="filters.dateFrom" type="date" class="field-control" /></label>
        <label class="text-sm font-medium">Hasta<input v-model="filters.dateTo" type="date" :min="filters.dateFrom || undefined" class="field-control" /></label>
        <AppButton type="submit" variant="outline" :disabled="loading"><Search class="h-4 w-4" />Buscar</AppButton>
      </form>

      <p v-if="error" role="alert" class="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">{{ error }}</p>
      <p class="text-sm text-muted-fg">{{ data.total }} {{ data.total === 1 ? 'venta' : 'ventas' }} · {{ data.completedCount }} {{ data.completedCount === 1 ? 'completada' : 'completadas' }} por <strong class="text-fg">{{ money(data.completedTotal) }}</strong> (IVA incluido)</p>

      <div class="overflow-hidden rounded-2xl border border-border/70 bg-surface">
        <p v-if="loading" role="status" class="px-5 py-10 text-sm text-muted-fg">Buscando ventas…</p>
        <p v-else-if="!data.items.length" class="px-5 py-10 text-center text-sm text-muted-fg">No hay ventas con esos filtros.</p>
        <div v-else class="scrollbar-thin overflow-x-auto">
          <table class="w-full min-w-[760px] text-left text-sm">
            <thead class="border-b border-border/70 text-xs text-muted-fg"><tr><th class="px-4 py-3 font-medium">Venta</th><th class="px-4 py-3 font-medium">Fecha</th><th class="px-4 py-3 font-medium">Cliente</th><th class="px-4 py-3 font-medium">Sucursal</th><th class="px-4 py-3 font-medium">Pago</th><th class="px-4 py-3 text-right font-medium">Total</th><th class="px-4 py-3 font-medium">Estado</th></tr></thead>
            <tbody class="divide-y divide-border/70">
              <tr v-for="sale in data.items" :key="sale.id" class="hover:bg-surface-secondary">
                <td class="px-4 py-3"><RouterLink :to="`/sales/history/${sale.id}`" class="font-semibold text-accent">{{ sale.code }}</RouterLink></td>
                <td class="px-4 py-3 tabular-nums">{{ dateTime(sale.saleDate) }}</td>
                <td class="max-w-64 break-words px-4 py-3">{{ sale.customerName }}</td>
                <td class="px-4 py-3">{{ sale.branch.name }}</td>
                <td class="px-4 py-3">{{ sale.payments.map(item => paymentLabels[item.method] ?? item.method).join(', ') }}</td>
                <td class="px-4 py-3 text-right font-semibold tabular-nums" :class="sale.status === 'VOIDED' && 'text-muted-fg line-through'">{{ money(sale.total) }}</td>
                <td class="px-4 py-3"><AppBadge :variant="sale.status === 'VOIDED' ? 'danger' : 'success'">{{ saleStatusLabels[sale.status] ?? sale.status }}</AppBadge></td>
              </tr>
            </tbody>
          </table>
        </div>
        <nav v-if="data.totalPages > 1" aria-label="Páginas de ventas" class="flex items-center justify-between border-t border-border/70 px-4 py-3"><button type="button" class="icon-button" aria-label="Página anterior" :disabled="loading || data.page <= 1" @click="load(data.page - 1)"><ChevronLeft class="h-4 w-4" /></button><span class="text-xs tabular-nums text-muted-fg">{{ data.page }} / {{ data.totalPages }}</span><button type="button" class="icon-button" aria-label="Página siguiente" :disabled="loading || data.page >= data.totalPages" @click="load(data.page + 1)"><ChevronRight class="h-4 w-4" /></button></nav>
      </div>
    </div>
  </AdminLayout>
</template>
