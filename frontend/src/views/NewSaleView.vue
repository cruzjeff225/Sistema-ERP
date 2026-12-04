<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { Banknote, CreditCard, Landmark, Minus, Plus, RefreshCw, Trash2 } from 'lucide-vue-next';
import AdminLayout from '../layouts/AdminLayout.vue';
import AppBadge from '../components/base/AppBadge.vue';
import AppButton from '../components/base/AppButton.vue';
import ConfirmDialog from '../components/base/ConfirmDialog.vue';
import PageHeader from '../components/base/PageHeader.vue';
import SearchField from '../components/base/SearchField.vue';
import SearchableSelect from '../components/base/SearchableSelect.vue';
import CardPaymentDrawer from '../components/sales/CardPaymentDrawer.vue';
import { useUnsavedChanges } from '../composables/useUnsavedChanges';
import { activeCompanyId } from '../services/company-context';
import { salesApi, type SalesCatalogs, type SellableProduct } from '../services/sales.service';
import { useFeedbackStore } from '../stores/feedback.store';
import { getApiErrorMessage } from '../utils/api-error';
import { money, quantity as units } from '../utils/inventory-format';
import { cartTotals, lineAmounts } from '../utils/sales-format';

type Line = { product: SellableProduct; quantity: number };
type Method = 'CASH' | 'CARD' | 'TRANSFER';

const router = useRouter(), feedback = useFeedbackStore();
const catalogs = ref<SalesCatalogs>({ branches: [], customers: [], categories: [], products: [] });
const branchId = ref(0), products = ref<SellableProduct[]>([]), cart = ref<Line[]>([]), search = ref('');
const loading = ref(false), saving = ref(false), error = ref(''), saleError = ref('');
const customerId = ref(0), customerName = ref('');
const payment = reactive({ method: 'CASH' as Method, received: '', reference: '' });
const cardOpen = ref(false);
// Del formulario de tarjeta solo se conservan la marca y los últimos 4 dígitos.
let card = { cardBrand: '', cardLast4: '' };
// Un reintento de la misma venta reutiliza la referencia: el servidor no la registra dos veces.
let requestId = crypto.randomUUID(), version = 0, registered = false;
const methods = [{ id: 'CASH', label: 'Efectivo', icon: Banknote }, { id: 'CARD', label: 'Tarjeta', icon: CreditCard }, { id: 'TRANSFER', label: 'Transferencia', icon: Landmark }] as const;

const { leaving, resolveLeave } = useUnsavedChanges(() => !registered && cart.value.length > 0, () => saving.value);

const visible = computed(() => {
  const term = search.value.trim().toLowerCase();
  return term ? products.value.filter(product => `${product.name} ${product.sku}`.toLowerCase().includes(term)) : products.value;
});
const customerOptions = computed(() => [{ id: 0, label: 'Consumidor final', description: 'No se registra como cliente' }, ...catalogs.value.customers.map(item => ({ id: item.id, label: item.name, description: item.document ?? undefined }))]);
const totals = computed(() => cartTotals(cart.value.map(line => ({ price: line.product.price!, quantity: line.quantity, percent: line.product.campaign?.percent ?? 0 }))));
const change = computed(() => Number(payment.received || 0) - totals.value.total);
const invalidLine = computed(() => cart.value.some(line => !Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > Number(line.product.available)));
const cartProblem = computed(() => {
  if (!cart.value.length) return 'Agregue al menos un producto.';
  if (invalidLine.value) return 'Revise las cantidades: deben ser enteras y no superar la existencia.';
  return '';
});
const holder = computed(() => catalogs.value.customers.find(item => item.id === customerId.value)?.name ?? (customerName.value.trim() || 'Consumidor final'));
const missing = computed(() => {
  if (cartProblem.value) return cartProblem.value;
  if (payment.method === 'CASH' && (payment.received === '' || change.value < -0.001)) return 'El efectivo recibido debe cubrir el total.';
  if (payment.method === 'TRANSFER' && !payment.reference.trim()) return 'Escriba el número de referencia.';
  return '';
});

const lineTotal = (line: Line) => lineAmounts(line.product.price!, line.quantity || 0, line.product.campaign?.percent ?? 0).net;
const inCart = (id: number) => cart.value.find(line => line.product.id === id);

function add(product: SellableProduct) {
  if (!product.price) return;
  const line = inCart(product.id);
  if (line) { if (line.quantity < Number(product.available)) line.quantity++; }
  else cart.value.push({ product, quantity: 1 });
  saleError.value = '';
}
const remove = (id: number) => { cart.value = cart.value.filter(line => line.product.id !== id); };

async function loadProducts() {
  const branch = branchId.value, token = ++version;
  if (!branch) { products.value = []; return; }
  loading.value = true; error.value = '';
  try {
    const rows = await salesApi.sellable(branch);
    if (token !== version) return;
    products.value = rows;
    // Precios, campañas y existencias pueden haber cambiado desde que se agregó la línea.
    cart.value = cart.value.flatMap(line => { const fresh = rows.find(row => row.id === line.product.id); return fresh?.price ? [{ product: fresh, quantity: line.quantity }] : []; });
  } catch (cause) { if (token === version) error.value = getApiErrorMessage(cause, 'No se pudieron cargar los productos.'); }
  finally { if (token === version) loading.value = false; }
}

function changeBranch(id: number) {
  branchId.value = id; cart.value = []; requestId = crypto.randomUUID(); saleError.value = '';
  void loadProducts();
}

function chooseMethod(method: Method) {
  payment.method = method; saleError.value = '';
  cardOpen.value = method === 'CARD';
}
function closeCard() { cardOpen.value = false; saleError.value = ''; payment.method = 'CASH'; }
function payWithCard(data: typeof card) { card = data; void register(); }
function submit() {
  if (payment.method === 'CARD') { saleError.value = ''; cardOpen.value = true; return; }
  void register();
}

async function register() {
  if (saving.value || missing.value) return;
  saving.value = true; saleError.value = '';
  try {
    const sale = await salesApi.create({
      requestId, branchId: branchId.value,
      customerId: customerId.value || undefined, customerName: customerId.value ? undefined : customerName.value.trim() || undefined,
      lines: cart.value.map(line => ({ productId: line.product.id, quantity: line.quantity })),
      payment: payment.method === 'CASH' ? { method: 'CASH', receivedAmount: Number(payment.received) }
        : payment.method === 'CARD' ? { method: 'CARD', ...card }
          : { method: 'TRANSFER', reference: payment.reference.trim() },
      expectedTotal: totals.value.total,
    });
    registered = true;
    feedback.success(`Venta ${sale.code} registrada y entregada.`);
    await router.push(`/sales/history/${sale.id}`);
  } catch (cause) {
    saleError.value = getApiErrorMessage(cause, 'No se pudo registrar la venta.');
    await loadProducts();
  } finally { saving.value = false; }
}

watch(activeCompanyId, async company => {
  version++; cart.value = []; products.value = []; branchId.value = 0; customerId.value = 0;
  if (!company) return;
  try {
    catalogs.value = await salesApi.catalogs();
    if (catalogs.value.branches[0]) changeBranch(catalogs.value.branches[0].id);
  } catch (cause) { error.value = getApiErrorMessage(cause, 'No se pudieron cargar las sucursales.'); }
}, { immediate: true });
onBeforeUnmount(() => { version++; });
</script>

<template>
  <AdminLayout title="Nueva venta">
    <div class="mx-auto max-w-[1440px] space-y-6">
      <PageHeader title="Nueva venta" description="Se cobra y se entrega en el momento. El inventario se descuenta al confirmar.">
        <template #actions><AppButton variant="outline" :disabled="loading || saving" @click="loadProducts"><RefreshCw class="h-4 w-4" :class="loading && 'animate-spin'" />Actualizar</AppButton></template>
      </PageHeader>
      <p v-if="error" role="alert" class="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">{{ error }}</p>

      <div class="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_440px]">
        <section aria-label="Productos disponibles" class="min-w-0 overflow-hidden rounded-2xl border border-border/70 bg-surface">
          <div class="grid gap-3 border-b border-border/70 p-4 sm:grid-cols-[220px_minmax(0,1fr)] sm:items-end">
            <label class="text-sm font-medium">Sucursal que vende
              <select :value="branchId" class="field-control" :disabled="saving" @change="changeBranch(Number(($event.target as HTMLSelectElement).value))">
                <option v-for="branch in catalogs.branches" :key="branch.id" :value="branch.id">{{ branch.name }}</option>
              </select>
            </label>
            <SearchField v-model="search" placeholder="Buscar por nombre o código" aria-label="Buscar productos" />
          </div>
          <p v-if="loading && !products.length" role="status" class="px-5 py-10 text-sm text-muted-fg">Cargando existencias…</p>
          <p v-else-if="!visible.length" class="px-5 py-10 text-center text-sm text-muted-fg">{{ search ? 'Ningún producto coincide con la búsqueda.' : 'Esta sucursal no tiene productos con existencia.' }}</p>
          <ul v-else class="scrollbar-thin max-h-[640px] divide-y divide-border/70 overflow-y-auto">
            <li v-for="product in visible" :key="product.id" class="flex flex-wrap items-center gap-3 px-4 py-3">
              <div class="min-w-0 basis-full sm:flex-1 sm:basis-0">
                <p class="break-words font-medium">{{ product.name }}</p>
                <p class="mt-1 text-xs text-muted-fg">{{ product.sku }} · {{ units(product.available) }} {{ product.unit }} disponibles</p>
              </div>
              <AppBadge v-if="product.campaign" variant="info">{{ product.campaign.name }} −{{ units(product.campaign.percent) }} %</AppBadge>
              <AppBadge v-if="!product.price" variant="warning">Sin precio</AppBadge>
              <p v-else class="w-28 text-right font-semibold tabular-nums">{{ money(product.price) }}<span class="block text-xs font-normal text-muted-fg">sin IVA</span></p>
              <AppButton variant="outline" size="sm" :disabled="!product.price || saving || (inCart(product.id)?.quantity ?? 0) >= Number(product.available)" :aria-label="`Agregar ${product.name}`" @click="add(product)"><Plus class="h-4 w-4" />Agregar</AppButton>
            </li>
          </ul>
        </section>

        <form class="min-w-0 space-y-5 rounded-2xl border border-border/70 bg-surface p-5 xl:sticky xl:top-4" @submit.prevent="submit">
          <h2 class="text-base font-semibold">Venta actual</h2>
          <p v-if="!cart.length" class="rounded-xl bg-surface-secondary px-4 py-6 text-center text-sm text-muted-fg">Agregue productos desde la lista.</p>
          <ul v-else class="divide-y divide-border/70">
            <li v-for="line in cart" :key="line.product.id" class="py-3">
              <div class="flex items-start justify-between gap-3">
                <p class="min-w-0 break-words text-sm font-medium">{{ line.product.name }}</p>
                <button type="button" class="icon-button shrink-0" :aria-label="`Quitar ${line.product.name}`" :disabled="saving" @click="remove(line.product.id)"><Trash2 class="h-4 w-4" /></button>
              </div>
              <div class="mt-2 flex items-center justify-between gap-3">
                <div class="flex items-center gap-1">
                  <button type="button" class="icon-button" aria-label="Quitar una unidad" :disabled="saving || line.quantity <= 1" @click="line.quantity--"><Minus class="h-4 w-4" /></button>
                  <input v-model.number="line.quantity" type="number" min="1" :max="Number(line.product.available)" step="1" class="control w-20 text-center" :aria-label="`Cantidad de ${line.product.name}`" :disabled="saving" />
                  <button type="button" class="icon-button" aria-label="Agregar una unidad" :disabled="saving || line.quantity >= Number(line.product.available)" @click="line.quantity++"><Plus class="h-4 w-4" /></button>
                </div>
                <p class="text-right text-sm font-semibold tabular-nums">{{ money(lineTotal(line)) }}<span v-if="line.product.campaign" class="block text-xs font-normal text-success">con {{ units(line.product.campaign.percent) }} % de descuento</span></p>
              </div>
              <p v-if="line.quantity > Number(line.product.available)" class="mt-1 text-xs text-danger">Solo hay {{ units(line.product.available) }}.</p>
            </li>
          </ul>

          <div class="space-y-3 border-t border-border/70 pt-4">
            <div class="text-sm font-medium"><SearchableSelect :model-value="customerId" :options="customerOptions" label="Cliente" :disabled="saving" @select="customerId = $event" /></div>
            <label v-if="!customerId" class="block text-sm font-medium">Nombre en el comprobante (opcional)<input v-model="customerName" maxlength="150" class="field-control" placeholder="Consumidor final" :disabled="saving" /></label>
          </div>

          <dl class="space-y-1.5 border-t border-border/70 pt-4 text-sm tabular-nums">
            <div class="flex justify-between"><dt class="text-muted-fg">Subtotal</dt><dd>{{ money(totals.subtotal) }}</dd></div>
            <div v-if="totals.discount" class="flex justify-between text-success"><dt>Descuento de campaña</dt><dd>−{{ money(totals.discount) }}</dd></div>
            <div class="flex justify-between"><dt class="text-muted-fg">IVA 13 %</dt><dd>{{ money(totals.tax) }}</dd></div>
            <div class="flex justify-between pt-1 text-xl font-semibold"><dt>Total</dt><dd>{{ money(totals.total) }}</dd></div>
          </dl>

          <fieldset class="space-y-3 border-t border-border/70 pt-4" :disabled="saving">
            <legend class="mb-2 text-sm font-semibold">Método de pago</legend>
            <div class="grid grid-cols-3 gap-2">
              <button v-for="method in methods" :key="method.id" type="button" :aria-pressed="payment.method === method.id" class="flex flex-col items-center gap-1 rounded-xl border px-2 py-3 text-xs font-medium" :class="payment.method === method.id ? 'border-accent bg-accent-soft text-fg' : 'border-border text-muted-fg hover:text-fg'" @click="chooseMethod(method.id)">
                <component :is="method.icon" class="h-5 w-5" />{{ method.label }}
              </button>
            </div>
            <template v-if="payment.method === 'CASH'">
              <label class="block text-sm font-medium">Efectivo recibido<input v-model="payment.received" type="number" min="0" step="0.01" inputmode="decimal" class="field-control" /></label>
              <p v-if="payment.received !== '' && cart.length" class="text-sm font-medium" :class="change < -0.001 ? 'text-danger' : 'text-fg'">{{ change < -0.001 ? `Faltan ${money(-change)}` : `Cambio: ${money(change)}` }}</p>
            </template>
            <p v-else-if="payment.method === 'CARD'" class="text-xs leading-5 text-muted-fg">Pago simulado: los datos de la tarjeta se piden en un panel aparte.</p>
            <label v-else class="block text-sm font-medium">Número de referencia<input v-model="payment.reference" maxlength="60" class="field-control" autocomplete="off" /></label>
          </fieldset>

          <p v-if="saleError && !cardOpen" role="alert" class="rounded-xl border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{{ saleError }}</p>
          <p v-else-if="missing && cart.length" class="text-xs text-muted-fg">{{ missing }}</p>
          <AppButton type="submit" class="w-full justify-center" :disabled="saving || !!missing">{{ saving ? 'Registrando…' : payment.method === 'CARD' ? `Pagar con tarjeta ${money(totals.total)}` : `Cobrar y entregar ${money(totals.total)}` }}</AppButton>
        </form>
      </div>
    </div>
    <CardPaymentDrawer v-if="cardOpen" :total="totals.total" :holder="holder" :busy="saving" :error="saleError" :blocked="cartProblem" @pay="payWithCard" @close="closeCard" @edited="saleError = ''" />
    <ConfirmDialog v-if="leaving" title="Salir de la venta" description="La venta no se ha cobrado: los productos agregados se perderán." @close="resolveLeave(false)" @confirm="resolveLeave(true)" />
  </AdminLayout>
</template>
