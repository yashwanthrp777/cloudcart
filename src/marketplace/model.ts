import type { Order, Product, State } from '../main';
import { emptyLogistics, getMeta } from '../logistics';

export type Approval = 'Pending' | 'Approved' | 'Rejected';

export interface Seller {
  id: string;
  businessName: string;
  contact: string;
  pickupAddress: string;
  taxReference: string;
  businessProof: string;
  payoutReference: string;
  status: Approval;
}

export interface Brand {
  id: string;
  sellerId: string;
  name: string;
  logo?: string;
  authorization: string;
  status: Approval;
}

export interface InboundShipment {
  id: string;
  sellerId: string;
  productId: number;
  quantity: number;
  accepted: number;
  damaged: number;
  state: 'Awaiting QC' | 'Received';
}

export interface Marketplace {
  sellers: Seller[];
  brands: Brand[];
  shipments: InboundShipment[];
  paidSettlements: Record<string, number>;
  clockOffsetMs: number;
}

export const emptyMarketplace: Marketplace = {
  sellers: [],
  brands: [],
  shipments: [],
  paidSettlements: {},
  clockOffsetMs: 0,
};

export const returnWindowMs = 7 * 24 * 60 * 60 * 1000;

export function marketplace(state: State): Marketplace {
  return state.marketplace || emptyMarketplace;
}

export function sellerName(state: State, sellerId?: string): string {
  return marketplace(state).sellers.find(s => s.id === sellerId)?.businessName || 'CloudCart';
}

export function sellerApproved(state: State, sellerId?: string): boolean {
  return marketplace(state).sellers.some(s => s.id === sellerId && s.status === 'Approved');
}

// Platform-owned products remain available as before. Seller products require approved
// account, approved brand, approved listing and physical stock received by the warehouse.
export function isListed(state: State, product: Product): boolean {
  if (!product.sellerId) return true;
  return sellerApproved(state, product.sellerId)
    && product.listingStatus === 'Approved'
    && marketplace(state).brands.some(b => b.id === product.brandId && b.sellerId === product.sellerId && b.status === 'Approved');
}

export function isCustomerVisible(state: State, product: Product): boolean {
  return isListed(state, product) && (!product.sellerId || marketplace(state).shipments.some(s => s.productId === product.id && s.state === 'Received' && s.accepted > 0));
}

export function makeId(prefix: string): string {
  return prefix + '-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
}

export function registerSeller(state: State, seller: Seller): State {
  if (marketplace(state).sellers.some(s => s.businessName.toLowerCase() === seller.businessName.toLowerCase())) {
    throw new Error('This business name is already registered.');
  }
  return { ...state, marketplace: { ...marketplace(state), sellers: [...marketplace(state).sellers, seller] } };
}

export function registerBrand(state: State, brand: Brand): State {
  if (!sellerApproved(state, brand.sellerId)) throw new Error('Seller approval is required.');
  if (marketplace(state).brands.some(b => b.name.toLowerCase() === brand.name.toLowerCase() && b.status !== 'Rejected')
      || state.products.some(p => !p.sellerId && p.brand.toLowerCase() === brand.name.toLowerCase())) {
    throw new Error('This brand name is already registered or reserved.');
  }
  return { ...state, marketplace: { ...marketplace(state), brands: [...marketplace(state).brands, brand] } };
}

export function approveSeller(state: State, id: string, status: Approval): State {
  return { ...state, marketplace: { ...marketplace(state), sellers: marketplace(state).sellers.map(s => s.id === id ? { ...s, status } : s) } };
}

export function approveBrand(state: State, id: string, status: Approval): State {
  const brand = marketplace(state).brands.find(b=>b.id===id);
  if (status==='Approved' && brand && marketplace(state).brands.some(b=>b.id!==id && b.status==='Approved' && b.name.toLowerCase()===brand.name.toLowerCase())) throw new Error('Brand already belongs to another approved registration.');
  return { ...state, marketplace: { ...marketplace(state), brands: marketplace(state).brands.map(b => b.id === id && sellerApproved(state, b.sellerId) ? { ...b, status } : b) } };
}

export function approveListing(state: State, id: number, status: Approval): State {
  const product = state.products.find(p => p.id === id);
  if (!product?.sellerId || !sellerApproved(state, product.sellerId)
      || !marketplace(state).brands.some(b => b.id === product.brandId && b.sellerId === product.sellerId && b.status === 'Approved')) {
    throw new Error('Approve the seller and its brand before this listing.');
  }
  return { ...state, products: state.products.map(p => p.id === id ? { ...p, listingStatus: status } : p) };
}

export function createShipment(state: State, shipment: InboundShipment): State {
  const product = state.products.find(p => p.id === shipment.productId);
  if (!product || product.sellerId !== shipment.sellerId || !isListed(state, product)) throw new Error('Only approved seller listings can be shipped.');
  if (!Number.isSafeInteger(shipment.quantity) || shipment.quantity <= 0) throw new Error('Enter a positive whole-unit quantity.');
  return { ...state, marketplace: { ...marketplace(state), shipments: [...marketplace(state).shipments, shipment] } };
}

export function receiveShipment(state: State, shipmentId: string, cartonCode: string, accepted: number, damaged: number): State {
  const shipment = marketplace(state).shipments.find(s => s.id === shipmentId);
  if (!shipment || shipment.state !== 'Awaiting QC') throw new Error('This shipment was already received or does not exist.');
  const product = state.products.find(p => p.id === shipment.productId);
  if (!product || product.sellerId !== shipment.sellerId || !isListed(state, product)) throw new Error('Seller or listing is not approved.');
  if (cartonCode.trim().toUpperCase() !== shipment.id.toUpperCase()) throw new Error('Carton code does not match this shipment.');
  if (![accepted, damaged].every(n => Number.isSafeInteger(n) && n >= 0) || accepted + damaged !== shipment.quantity) {
    throw new Error('Accepted and damaged units must equal the declared carton quantity.');
  }
  const logistics = state.logistics || emptyLogistics;
  const meta = getMeta(state, product);
  return {
    ...state,
    products: state.products.map(p => p.id === product.id ? { ...p, stock: p.stock + accepted } : p),
    logistics: {
      ...logistics,
      meta: { ...logistics.meta, [product.id]: { ...meta, damaged: meta.damaged + damaged } },
      receipts: [{ id: shipment.id, sku: meta.sku, qty: accepted, kind: 'Seller QC receipt', note: shipment.sellerId + ' · Damaged ' + damaged, at: new Date().toLocaleString('en-IN') }, ...logistics.receipts],
    },
    marketplace: {
      ...marketplace(state),
      shipments: marketplace(state).shipments.map(s => s.id === shipmentId ? { ...s, state: 'Received', accepted, damaged } : s),
    },
  };
}

// All calculations use integer paise. Fees are illustrative platform policy.
export function calculateFees(price: number, quantity = 1, discountPaise = 0) {
  const gross = Math.round(price * 100) * quantity;
  const net = Math.max(0, gross - discountPaise);
  const commission = Math.round(net * 0.10);
  const packing = 1500 * quantity;
  const delivery = 3000 * quantity;
  return { gross, net, commission, packing, delivery, payout: Math.max(0, net - commission - packing - delivery) };
}

export function snapshotItem(state: State, product: Product, quantity: number) {
  const seller = marketplace(state).sellers.find(s => s.id === product.sellerId);
  return {
    id: product.id, name: product.name, qty: quantity, price: product.price,
    sellerId: product.sellerId, sellerName: seller?.businessName || 'CloudCart',
    sellerTax: seller?.taxReference || 'Platform demo tax reference',
    sku: getMeta(state, product).sku,
  };
}

export function settlementRows(state: State, now = Date.now()) {
  const rows: { key: string; orderId: string; sellerId: string; name: string; quantity: number; fees: ReturnType<typeof calculateFees>; status: string; availableAt: number }[] = [];
  for (const order of state.orders) {
    const subtotalPaise = order.items.reduce((sum, item) => sum + Math.round(item.price * 100) * item.qty, 0);
    for (const item of order.items) {
      if (!item.sellerId || !item.id) continue;
      const key = order.id + ':' + item.id;
      const lineDiscount = subtotalPaise ? Math.round((order.discount || 0) * 100 * (Math.round(item.price * 100) * item.qty / subtotalPaise)) : 0;
      const fees = calculateFees(item.price, item.qty, lineDiscount);
      const availableAt = (order.deliveredAtMs || 0) + returnWindowMs;
      let status = 'Awaiting delivery';
      if (marketplace(state).paidSettlements[key]) status = order.status === 6 || order.returnState === 'Approved' ? 'Reversal required' : 'Settled (demo)';
      else if (order.status === 5 || order.status === 6 || order.returnState === 'Approved') status = 'Voided';
      else if (order.returnState === 'Requested') status = 'Return hold';
      else if (order.status === 4 && (!/cash|cod/i.test(order.payment) || order.codSettled)) {
        status = order.deliveredAtMs && now + marketplace(state).clockOffsetMs >= availableAt ? 'Eligible' : 'Return window';
      } else if (order.status === 4) status = 'COD settlement hold';
      rows.push({ key, orderId: order.id, sellerId: item.sellerId, name: item.name, quantity: item.qty, fees, status, availableAt });
    }
  }
  return rows;
}

export function settleEligible(state: State, now = Date.now()): State {
  const eligible = settlementRows(state, now).filter(row => row.status === 'Eligible');
  const paid = { ...marketplace(state).paidSettlements };
  eligible.forEach(row => { paid[row.key] = now || 1; });
  return { ...state, marketplace: { ...marketplace(state), paidSettlements: paid } };
}

export type ReturnDisposition = 'Sellable' | 'Damaged' | 'Return to seller';

// A physical return is inspected once. Only units marked sellable go back into stock.
export function inspectReturn(state: State, orderId: string, productId: number, disposition: ReturnDisposition): State {
  const order = state.orders.find(o => o.id === orderId);
  const item = order?.items.find(i => i.id === productId);
  const product = state.products.find(p => p.id === productId);
  if (!order || order.status !== 6 || !item || !product || order.returnQC?.[productId]) throw new Error('Return is not awaiting inspection.');
  const logistics = state.logistics || emptyLogistics;
  const meta = getMeta(state, product);
  return {
    ...state,
    orders: state.orders.map(o => o.id === orderId ? { ...o, returnQC: { ...o.returnQC, [productId]: disposition } } : o),
    products: state.products.map(p => p.id === productId ? { ...p, stock: p.stock + (disposition === 'Sellable' ? item.qty : 0) } : p),
    logistics: {
      ...logistics,
      meta: { ...logistics.meta, [productId]: { ...meta, returned: meta.returned + item.qty, damaged: meta.damaged + (disposition === 'Damaged' ? item.qty : 0) } },
      receipts: [{ id: makeId('RETURN'), sku: meta.sku, qty: item.qty, kind: disposition, note: orderId + ' · ' + sellerName(state, item.sellerId), at: new Date().toLocaleString('en-IN') }, ...logistics.receipts],
    },
  };
}

export function merchantInvoiceLines(order: Order): string[] {
  return order.items.flatMap(item => [
    item.name + ' × ' + item.qty + ' — ₹' + (item.price * item.qty).toLocaleString('en-IN'),
    'Merchant: ' + (item.sellerName || 'CloudCart') + ' | Demo tax reference: ' + (item.sellerTax || 'Platform'),
    'SKU: ' + (item.sku || String(item.id || '—')) + ' | Fulfilled by CloudCart',
  ]);
}
