import { http } from './http.service';
import { activeCompanyId } from './company-context';

export type Option = { id: number; name: string };
export type SalesCatalogs = {
  branches: Option[];
  customers: (Option & { document: string | null })[];
  categories: Option[];
  products: (Option & { sku: string })[];
};
export type SellableProduct = { id: number; name: string; sku: string; unit: string; available: string; price: string | null; campaign: { id: number; name: string; percent: string } | null };
export type PriceRow = {
  productId: number; name: string; sku: string; unit: string; stock: string; averageCost: string; lastCost: string | null; lastReceivedAt: string | null;
  price: string | null; profitPercent: string | null; costBase: string | null; since: string | null; costChanged: boolean; belowCost: boolean;
};
export type PricePage = { items: PriceRow[]; total: number; page: number; totalPages: number; unpriced: number; costChanged: number };
export type PriceHistory = { id: number; costBase: string; profitPercent: string; price: string; validFrom: string; validTo: string | null; user: string };
export type Campaign = {
  id: number; name: string; percent: string; startsAt: string; endsAt: string; scope: string; isActive: boolean; state: string;
  items: { category: Option | null; product: Option | null }[];
};
export type SaleSummary = { id: number; code: string; customerName: string; saleDate: string; total: string; status: string; branch: Option; payments: { method: string }[] };
export type SalePage = { items: SaleSummary[]; total: number; page: number; totalPages: number; completedCount: number; completedTotal: string };
export type SaleDetail = {
  id: number; code: string; customerName: string; saleDate: string; status: string; subtotal: string; discount: string; tax: string; total: string;
  voidedAt: string | null; voidReason: string | null; voidedByName: string | null; seller: string; branch: Option;
  company: { name: string; commercialName: string } | null;
  customer: { document: string | null } | null;
  items: { id: number; quantity: string; unitPrice: string; discountPercent: string; discountAmount: string; subtotal: string; total: string; product: { name: string; sku: string; purchaseUnit: { name: string } }; campaign: { name: string } | null }[];
  payments: { id: number; method: string; amount: string; receivedAmount: string | null; changeAmount: string | null; reference: string | null; cardBrand: string | null; cardLast4: string | null; authorizationCode: string | null; status: string }[];
};

const config = (params?: Record<string, unknown>) => ({ headers: { 'X-Company-Id': String(activeCompanyId.value) }, params });
const get = async <T>(path: string, params?: Record<string, unknown>): Promise<T> => (await http.get('/sales' + path, config(params))).data.data;
const post = async <T>(path: string, body: unknown): Promise<T> => (await http.post('/sales' + path, body, config())).data.data;

export const salesApi = {
  catalogs: () => get<SalesCatalogs>('/catalogs'),
  sellable: (branchId: number) => get<SellableProduct[]>('/sellable', { branchId }),
  prices: (params: { page: number; search?: string; filter: string }) => get<PricePage>('/prices', params),
  priceHistory: (productId: number) => get<PriceHistory[]>(`/prices/${productId}/history`),
  assignPrice: (productId: number, profitPercent: number) => post('/prices', { productId, profitPercent }),
  campaigns: () => get<Campaign[]>('/campaigns'),
  createCampaign: (body: unknown) => post<Campaign>('/campaigns', body),
  setCampaignStatus: async (id: number, isActive: boolean) => { await http.patch(`/sales/campaigns/${id}/status`, { isActive }, config()); },
  list: (params: Record<string, unknown>) => get<SalePage>('', params),
  detail: (id: number) => get<SaleDetail>(`/${id}`),
  /** Factura electrónica de la venta; el nombre del archivo es el código de generación. */
  invoice: async (id: number, format: 'pdf' | 'json') => {
    const response = await http.get(`/sales/${id}/dte/${format}`, { ...config(), responseType: 'blob' });
    const name = /filename="([^"]+)"/.exec(String(response.headers['content-disposition'] ?? ''))?.[1] ?? `factura-${id}.${format}`;
    return { blob: response.data as Blob, name };
  },
  create: (body: unknown) => post<SaleDetail>('', body),
  voidSale: (id: number, reason: string) => post<SaleDetail>(`/${id}/void`, { reason }),
};
