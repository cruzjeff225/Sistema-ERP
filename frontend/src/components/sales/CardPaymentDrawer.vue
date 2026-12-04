<script setup lang="ts">
import { computed, nextTick, reactive, ref } from 'vue';
import { Calendar, Check, ChevronLeft, ChevronRight, CreditCard, Lock, Plus, UserRound, X } from 'lucide-vue-next';
import AppDrawer from '../base/AppDrawer.vue';
import { cardBrand, cardProblem, demoCards, digits, formatCardNumber, formatExpiry } from '../../utils/card-payment';
import { money } from '../../utils/inventory-format';

const props = defineProps<{ total: number; holder: string; busy: boolean; error: string; blocked: string }>();
const emit = defineEmits<{ pay: [card: { cardBrand: string; cardLast4: string }]; close: []; edited: [] }>();

// La posición siguiente a la última tarjeta de práctica es "Nueva tarjeta".
const index = ref(0), track = ref<HTMLElement | null>(null);
const slides = demoCards.length + 1;
const form = reactive({ number: '', expiry: '', cvv: '', holder: props.holder });
const touched = ref(false);

function select(position: number) {
  index.value = Math.min(Math.max(position, 0), slides - 1);
  const card = demoCards[index.value];
  Object.assign(form, card ? { number: formatCardNumber(card.number), expiry: card.expiry, cvv: card.brand === 'American Express' ? '1234' : '123' } : { number: '', expiry: '', cvv: '' });
  touched.value = false;
  emit('edited');
  void nextTick(() => track.value?.children[index.value]?.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' }));
}
select(0);

const brand = computed(() => cardBrand(form.number));
const problem = computed(() => cardProblem(form));
const message = computed(() => props.blocked || (touched.value || index.value < demoCards.length ? problem.value : ''));

function type(field: 'number' | 'expiry' | 'cvv', event: Event) {
  const input = event.target as HTMLInputElement;
  form[field] = field === 'number' ? formatCardNumber(input.value) : field === 'expiry' ? formatExpiry(input.value) : digits(input.value).slice(0, 4);
  input.value = form[field];
  emit('edited');
}

function pay() {
  touched.value = true;
  if (props.busy || props.blocked || problem.value) return;
  emit('pay', { cardBrand: brand.value, cardLast4: digits(form.number).slice(-4) });
}
const close = () => { if (!props.busy) emit('close'); };
</script>

<template>
  <AppDrawer label="Pagar con tarjeta" size="sm" @close="close">
    <header class="flex items-start justify-between gap-4 px-6 pt-6 sm:px-8">
      <div><h2 class="text-xl font-semibold">Pagar con tarjeta</h2><p class="mt-1 text-sm text-muted-fg">Selecciona una tarjeta o agrega una nueva.</p></div>
      <button type="button" class="icon-button shrink-0" aria-label="Cerrar" :disabled="busy" @click="close"><X class="h-5 w-5" /></button>
    </header>

    <form class="min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-5 sm:px-8" autocomplete="off" @submit.prevent="pay">
      <div class="relative">
        <div ref="track" class="flex snap-x gap-4 overflow-x-hidden py-1">
          <button v-for="(card, position) in demoCards" :key="card.id" type="button" class="card-face relative h-48 w-[85%] shrink-0 snap-start rounded-2xl p-6 text-left text-white transition-opacity" :class="position !== index && 'opacity-60'" :style="{ background: card.theme }" :aria-pressed="position === index" :aria-label="`${card.brand} terminada en ${card.number.slice(-4)}`" :disabled="busy" @click="select(position)">
            <span class="flex items-start justify-between gap-2">
              <span class="text-sm font-medium opacity-80">Apex Roofing<span v-if="card.note" class="mt-1 block text-xs font-semibold">{{ card.note }}</span></span>
              <span v-if="card.brand === 'Mastercard'" class="mr-7 flex flex-col items-center"><span class="flex"><span class="h-7 w-7 rounded-full bg-[#eb001b]" /><span class="-ml-3 h-7 w-7 rounded-full bg-[#f79e1b] opacity-90" /></span><span class="text-[10px] font-semibold">mastercard</span></span>
              <span v-else class="mr-7 font-bold italic tracking-wide" :class="card.brand === 'Visa' ? 'text-2xl' : 'text-sm'">{{ card.brand === 'Visa' ? 'VISA' : 'AMEX' }}</span>
            </span>
            <span v-if="position === index" class="absolute right-3 top-3 flex h-6 w-6 items-center justify-center rounded-full bg-white text-[#5b2fd6]"><Check class="h-4 w-4" /></span>
            <span class="mt-4 block text-xs opacity-80">Saldo disponible (ficticio)</span>
            <span class="block text-3xl font-bold tabular-nums">{{ money(card.balance) }}</span>
            <span class="absolute inset-x-6 bottom-4 flex justify-between text-sm tabular-nums"><span>{{ formatCardNumber(card.number) }}</span><span>{{ card.expiry }}</span></span>
          </button>
          <button type="button" class="flex h-48 w-[85%] shrink-0 snap-start flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed text-sm font-medium" :class="index === demoCards.length ? 'border-[#6b3de8] text-fg' : 'border-border text-muted-fg opacity-60'" :aria-pressed="index === demoCards.length" :disabled="busy" @click="select(demoCards.length)"><Plus class="h-6 w-6" />Nueva tarjeta</button>
          <!-- Permite que la última tarjeta llegue al borde izquierdo como las demás. -->
          <span aria-hidden="true" class="w-[15%] shrink-0" />
        </div>
        <button v-if="index > 0" type="button" class="carousel-arrow -left-4" aria-label="Tarjeta anterior" :disabled="busy" @click="select(index - 1)"><ChevronLeft class="h-5 w-5" /></button>
        <button v-if="index < slides - 1" type="button" class="carousel-arrow right-1" aria-label="Tarjeta siguiente" :disabled="busy" @click="select(index + 1)"><ChevronRight class="h-5 w-5" /></button>
      </div>
      <div class="mt-3 flex justify-center gap-3">
        <button v-for="position in slides" :key="position" type="button" class="h-2 w-2 rounded-full" :class="position - 1 === index ? 'bg-[#6b3de8]' : 'bg-border'" :aria-label="`Ir a la tarjeta ${position}`" :disabled="busy" @click="select(position - 1)" />
      </div>

      <fieldset class="mt-6 space-y-4" :disabled="busy">
        <legend class="mb-3 text-base font-semibold">Datos de la tarjeta</legend>
        <label class="block text-sm font-medium">Número de tarjeta
          <span class="card-field"><CreditCard class="h-5 w-5" /><input :value="form.number" inputmode="numeric" maxlength="19" placeholder="0000 0000 0000 0000" autocomplete="off" @input="type('number', $event)" /><span v-if="brand" class="text-xs text-muted-fg">{{ brand }}</span></span>
        </label>
        <div class="grid grid-cols-2 gap-4">
          <label class="block text-sm font-medium">Vencimiento
            <span class="card-field"><Calendar class="h-5 w-5" /><input :value="form.expiry" inputmode="numeric" maxlength="5" placeholder="MM/AA" autocomplete="off" @input="type('expiry', $event)" /></span>
          </label>
          <label class="block text-sm font-medium">CVV
            <span class="card-field"><Lock class="h-5 w-5" /><input :value="form.cvv" type="password" inputmode="numeric" maxlength="4" placeholder="•••" autocomplete="off" @input="type('cvv', $event)" /></span>
          </label>
        </div>
        <label class="block text-sm font-medium">Nombre en la tarjeta
          <span class="card-field"><UserRound class="h-5 w-5" /><input v-model="form.holder" maxlength="80" autocomplete="off" @input="emit('edited')" /></span>
        </label>
      </fieldset>

      <p class="mt-4 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-5">Pago <strong>simulado</strong>: no se cobra dinero real. No use una tarjeta real. El número completo, el vencimiento y el CVV no se envían ni se guardan.</p>
      <p v-if="error" role="alert" class="mt-3 rounded-xl border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{{ error }}</p>
      <p v-else-if="message" class="mt-3 text-xs text-muted-fg">{{ message }}</p>

      <button type="submit" class="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-[#6b3de8] px-4 py-3.5 text-base font-semibold text-white hover:bg-[#5b2fd6] disabled:cursor-not-allowed disabled:opacity-50" :disabled="busy || !!blocked"><Lock class="h-4 w-4" />{{ busy ? 'Procesando…' : `Pagar ${money(total)}` }}</button>
      <button type="button" class="mt-3 w-full rounded-full border border-border bg-surface-secondary px-4 py-3 text-sm font-semibold hover:bg-surface" :disabled="busy" @click="close">Cambiar método de pago</button>
    </form>
  </AppDrawer>
</template>

<style scoped>
.card-face { box-shadow: 0 8px 20px rgb(0 0 0 / 0.18); }
.carousel-arrow { position: absolute; top: 50%; transform: translateY(-50%); display: flex; height: 2.25rem; width: 2.25rem; align-items: center; justify-content: center; border-radius: 9999px; background: #fff; color: #111827; box-shadow: 0 4px 12px rgb(0 0 0 / 0.2); }
.card-field { display: flex; align-items: center; gap: 0.75rem; margin-top: 0.375rem; border: 1px solid hsl(var(--border)); border-radius: 0.75rem; padding: 0.625rem 0.875rem; color: hsl(var(--muted-fg)); }
.card-field:focus-within { border-color: #6b3de8; box-shadow: 0 0 0 3px rgb(107 61 232 / 0.15); }
.card-field input { min-width: 0; flex: 1; border: 0; background: transparent; outline: none; font-size: 0.95rem; font-weight: 500; color: hsl(var(--fg)); }
</style>
