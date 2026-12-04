<script setup lang="ts">
import type { SaleDetail } from '../../services/sales.service';
import { dateTime, money, quantity } from '../../utils/inventory-format';
import { paymentLabels } from '../../utils/sales-format';

defineProps<{ sale: SaleDetail }>();
</script>

<template>
  <article class="text-sm leading-6">
    <header class="border-b border-border pb-3">
      <p class="text-lg font-semibold">{{ sale.company?.commercialName || sale.company?.name }}</p>
      <p>Comprobante interno {{ sale.code }}<strong v-if="sale.status === 'VOIDED'"> · ANULADO</strong></p>
      <p class="text-muted-fg">No es un documento tributario.</p>
    </header>
    <dl class="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-2">
      <div><dt class="inline text-muted-fg">Fecha: </dt><dd class="inline">{{ dateTime(sale.saleDate) }}</dd></div>
      <div><dt class="inline text-muted-fg">Sucursal: </dt><dd class="inline">{{ sale.branch.name }}</dd></div>
      <div><dt class="inline text-muted-fg">Cliente: </dt><dd class="inline">{{ sale.customerName }}<template v-if="sale.customer?.document"> · {{ sale.customer.document }}</template></dd></div>
      <div><dt class="inline text-muted-fg">Atendió: </dt><dd class="inline">{{ sale.seller }}</dd></div>
    </dl>
    <table class="w-full text-left">
      <thead class="border-y border-border text-xs"><tr><th class="py-2 pr-2 font-medium">Producto</th><th class="px-2 py-2 text-right font-medium">Cant.</th><th class="px-2 py-2 text-right font-medium">Precio</th><th class="px-2 py-2 text-right font-medium">Descuento</th><th class="py-2 pl-2 text-right font-medium">Importe</th></tr></thead>
      <tbody class="divide-y divide-border/70">
        <tr v-for="item in sale.items" :key="item.id" class="align-top">
          <td class="py-2 pr-2">{{ item.product.name }}<span class="block text-xs text-muted-fg">{{ item.product.sku }}<template v-if="item.campaign"> · {{ item.campaign.name }} −{{ quantity(item.discountPercent) }} %</template></span></td>
          <td class="px-2 py-2 text-right tabular-nums">{{ quantity(item.quantity) }}</td>
          <td class="px-2 py-2 text-right tabular-nums">{{ money(item.unitPrice) }}</td>
          <td class="px-2 py-2 text-right tabular-nums">{{ Number(item.discountAmount) ? '−' + money(item.discountAmount) : '—' }}</td>
          <td class="py-2 pl-2 text-right tabular-nums">{{ money(item.subtotal) }}</td>
        </tr>
      </tbody>
    </table>
    <dl class="ml-auto mt-3 max-w-72 space-y-1 border-t border-border pt-3 tabular-nums">
      <div class="flex justify-between"><dt>Subtotal</dt><dd>{{ money(sale.subtotal) }}</dd></div>
      <div v-if="Number(sale.discount)" class="flex justify-between"><dt>Descuento</dt><dd>−{{ money(sale.discount) }}</dd></div>
      <div class="flex justify-between"><dt>IVA 13 %</dt><dd>{{ money(sale.tax) }}</dd></div>
      <div class="flex justify-between text-lg font-semibold"><dt>Total</dt><dd>{{ money(sale.total) }}</dd></div>
    </dl>
    <section v-for="payment in sale.payments" :key="payment.id" class="mt-3 border-t border-border pt-3">
      <p class="font-medium">Pago: {{ paymentLabels[payment.method] ?? payment.method }}<template v-if="payment.status === 'REVERSED'"> · revertido</template></p>
      <p v-if="payment.method === 'CASH'">Recibido {{ money(payment.receivedAmount ?? 0) }} · cambio {{ money(payment.changeAmount ?? 0) }}</p>
      <p v-else-if="payment.method === 'CARD'">{{ payment.cardBrand }} terminada en {{ payment.cardLast4 }} · autorización {{ payment.authorizationCode }} (simulación, sin cobro real)</p>
      <p v-else>Referencia {{ payment.reference }}</p>
    </section>
  </article>
</template>
