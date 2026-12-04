<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { Ban, FileJson, FileText, Plus, Printer } from 'lucide-vue-next';
import AdminLayout from '../layouts/AdminLayout.vue';
import AppBadge from '../components/base/AppBadge.vue';
import AppButton from '../components/base/AppButton.vue';
import ConfirmDialog from '../components/base/ConfirmDialog.vue';
import PageHeader from '../components/base/PageHeader.vue';
import SaleReceipt from '../components/sales/SaleReceipt.vue';
import { usePermissions } from '../composables/usePermissions';
import { activeCompanyId } from '../services/company-context';
import { downloadError } from '../services/inventory.service';
import { salesApi, type SaleDetail } from '../services/sales.service';
import { useFeedbackStore } from '../stores/feedback.store';
import { getApiErrorMessage } from '../utils/api-error';
import { dateTime } from '../utils/inventory-format';
import { saleStatusLabels } from '../utils/sales-format';

const route = useRoute(), feedback = useFeedbackStore(), { can } = usePermissions();
const sale = ref<SaleDetail | null>(null), error = ref(''), voidError = ref(''), voiding = ref(false), busy = ref(false);
let version = 0;

async function load() {
  const token = ++version, id = Number(route.params.id);
  sale.value = null; error.value = ''; voiding.value = false;
  if (!activeCompanyId.value || !id) return;
  try { const result = await salesApi.detail(id); if (token === version) sale.value = result; }
  catch (cause) { if (token === version) error.value = getApiErrorMessage(cause, 'No se pudo cargar la venta.'); }
}

async function voidSale(reason: string) {
  if (!sale.value || busy.value) return;
  busy.value = true; voidError.value = '';
  try {
    sale.value = await salesApi.voidSale(sale.value.id, reason);
    voiding.value = false;
    feedback.success(`Venta ${sale.value.code} anulada. La mercancía volvió al inventario.`);
  } catch (cause) { voidError.value = getApiErrorMessage(cause, 'No se pudo anular la venta.'); }
  finally { busy.value = false; }
}

const downloading = ref(false);
async function download(format: 'pdf' | 'json') {
  if (!sale.value || downloading.value) return;
  downloading.value = true;
  try {
    const file = await salesApi.invoice(sale.value.id, format);
    const url = URL.createObjectURL(file.blob), link = document.createElement('a');
    link.href = url; link.download = file.name; link.click();
    URL.revokeObjectURL(url);
  } catch (cause) { feedback.error(await downloadError(cause, 'No se pudo descargar la factura.')); }
  finally { downloading.value = false; }
}

const print = () => window.print();
watch([activeCompanyId, () => route.params.id], load, { immediate: true });
onBeforeUnmount(() => { version++; });
</script>

<template>
  <AdminLayout :title="sale ? `Venta ${sale.code}` : 'Venta'">
    <div class="mx-auto max-w-3xl space-y-5">
      <PageHeader :title="sale ? `Venta ${sale.code}` : 'Venta'" :description="sale ? `${dateTime(sale.saleDate)} · ${sale.branch.name} · atendió ${sale.seller}` : undefined">
        <template #actions>
          <template v-if="sale">
            <AppButton :disabled="downloading" @click="download('pdf')"><FileText class="h-4 w-4" />Factura PDF</AppButton>
            <AppButton variant="outline" :disabled="downloading" @click="download('json')"><FileJson class="h-4 w-4" />JSON</AppButton>
            <AppButton variant="outline" @click="print"><Printer class="h-4 w-4" />Imprimir comprobante</AppButton>
            <AppButton v-if="sale.status === 'COMPLETED' && can('sales.void')" variant="danger-outline" @click="voidError = ''; voiding = true"><Ban class="h-4 w-4" />Anular venta</AppButton>
            <RouterLink v-if="can('sales.create')" to="/sales/new"><AppButton variant="outline"><Plus class="h-4 w-4" />Nueva venta</AppButton></RouterLink>
          </template>
        </template>
      </PageHeader>

      <p v-if="error" role="alert" class="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">{{ error }}</p>
      <p v-else-if="!sale" role="status" class="py-10 text-sm text-muted-fg">Cargando venta…</p>
      <template v-else>
        <div class="flex items-center gap-3"><AppBadge :variant="sale.status === 'VOIDED' ? 'danger' : 'success'">{{ saleStatusLabels[sale.status] ?? sale.status }}</AppBadge><span v-if="sale.status === 'COMPLETED'" class="text-sm text-muted-fg">Cobrada y entregada.</span></div>
        <p v-if="sale.status === 'VOIDED'" class="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm leading-6">Anulada por {{ sale.voidedByName }} el {{ dateTime(sale.voidedAt!) }} · Motivo: {{ sale.voidReason }}. El pago quedó revertido y la mercancía volvió a su lote.</p>
        <div class="rounded-2xl border border-border/70 bg-surface p-5 sm:p-8"><SaleReceipt :sale="sale" /></div>
        <Teleport to="body"><div class="print-receipt"><SaleReceipt :sale="sale" /></div></Teleport>
      </template>
    </div>
    <ConfirmDialog v-if="voiding && sale" :title="`Anular ${sale.code}`" description="Se revertirá el pago y la mercancía volverá al inventario. La venta no se borra." require-reason destructive confirm-label="Anular venta" :busy="busy" :error="voidError" @close="voiding = false" @confirm="voidSale" />
  </AdminLayout>
</template>

<style>
.print-receipt { display: none; }
@media print {
  body:has(> .print-receipt) > :not(.print-receipt) { display: none !important; }
  body > .print-receipt { display: block; padding: 8mm; background: #fff; color: #000; }
  body > .print-receipt * { color: #000 !important; border-color: #999 !important; }
}
</style>
