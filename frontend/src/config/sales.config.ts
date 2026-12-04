export const salesRoute = '/sales';

export const salesGroups = [
  { id: 'counter', label: 'Mostrador', description: 'Vende, cobra y entrega en el momento, y consulta lo vendido.' },
  { id: 'pricing', label: 'Precios y descuentos', description: 'Define la ganancia de cada producto y las campañas de descuento.' },
  { id: 'customers', label: 'Directorio comercial', description: 'Mantén a mano los datos de tus clientes para atender cada operación.' },
] as const;

export const salesSections = [
  { id: 'new-sale', label: 'Nueva venta', description: 'Elige los productos, cobra y entrega.', permission: 'sales.create', group: 'counter', route: '/sales/new' },
  { id: 'history', label: 'Historial de ventas', description: 'Consulta ventas, imprime comprobantes y anula con motivo.', permission: 'sales.view', group: 'counter', route: '/sales/history' },
  { id: 'prices', label: 'Precios y ganancias', description: 'Asigna el porcentaje de ganancia a lo que ingresó al inventario.', permission: 'sales.prices.view', group: 'pricing', route: '/sales/prices' },
  { id: 'campaigns', label: 'Campañas', description: 'Descuentos por temporada que se aplican solos al vender.', permission: 'sales.campaigns.manage', group: 'pricing', route: '/sales/campaigns' },
  { id: 'customers', label: 'Clientes', description: 'Busca, registra y actualiza los datos de contacto y ubicación.', permission: 'customers.view', group: 'customers', route: '/sales/customers' },
] as const;

export const salesPermissions = [...new Set(salesSections.map(section => section.permission))];
export const salesActiveRoutes = [salesRoute, '/customers', ...salesSections.map(section => section.route)];
export function visibleSalesSections(can: (permission: string) => boolean) {
  return salesSections.filter(section => can(section.permission));
}
