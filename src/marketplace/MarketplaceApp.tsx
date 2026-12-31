import React, { useState } from 'react';
import { Store, Package, Wallet, ShieldCheck, ClipboardList, ShoppingBag, Warehouse, CheckCircle2, Plus, Download, ScanLine, BadgeCheck, Star, Users, Menu, X, Truck } from 'lucide-react';
import type { Product, State } from '../main';
import { emptyLogistics, getMeta, stage } from '../logistics';
import {
  Approval, Brand, Seller, InboundShipment, ReturnDisposition, marketplace, makeId,
  registerSeller, registerBrand, sellerApproved, sellerName, approveSeller, approveBrand, approveListing,
  isListed, createShipment, receiveShipment, calculateFees, settlementRows, settleEligible,
  returnWindowMs, inspectReturn,
} from './model';
import './marketplace.css';
import {barcodeSvg,cartonBarcode} from './barcode';

type UpdateState = React.Dispatch<React.SetStateAction<State>>;
type Props = { db: State; setDb: UpdateState; go: (path: string) => void };
type AreaProps = { db: State; setDb: UpdateState };
const money = (rupees: number) => '₹' + rupees.toLocaleString('en-IN', { maximumFractionDigits: 2 });
const paise = (value: number) => money(value / 100);
const value = (form: FormData, name: string) => String(form.get(name) || '').trim();

function Badge({ children }: { children: string }) {
  return <span className={'log-badge ' + (/Approved|Eligible|Received|Settled|Live/.test(children) ? 'ok' : /Pending|Rejected|hold|Damaged|Voided|Reversal/.test(children) ? 'warn' : '')}>{children}</span>;
}

function Metric({ label, number, caption }: { label: string; number: string | number; caption: string }) {
  return <div className="log-metric"><small>{label}</small><strong>{number}</strong><span>{caption}</span></div>;
}

function downloadText(filename: string, content: string[]) {
  const url = URL.createObjectURL(new Blob([content.join('\n')], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadBarcode(code: string) {
  const url = URL.createObjectURL(new Blob([barcodeSvg(code)], {type:'image/svg+xml'}));
  const link = document.createElement('a'); link.href=url; link.download=code+'-barcode.svg'; link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function Barcode({code}:{code:string}) {const label=cartonBarcode(code);return <svg className='market-barcode-svg' viewBox={'0 0 '+label.width+' 90'} role='img' aria-label={'Code 39 barcode for '+code}><rect width={label.width} height={90} fill='white'/>{label.bars.map((bar,i)=><rect key={i} x={bar.x} y={8} width={bar.width} height={58} fill='#222'/>)}<text x={label.width/2} y={83} textAnchor='middle' fontSize={12} fontFamily='monospace'>{code}</text></svg>}

function uploadPhoto(file: File | undefined, onRead: (data: string) => void, onError: (message: string) => void) {
  if (!file) return;
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 250000) {
    onError('Choose a PNG, JPEG or WebP image under 250 KB.');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => onRead(String(reader.result));
  reader.readAsDataURL(file);
}

// One entry point for seller operations. The customer application does not render this navigation.
export default function SellerApp({ db, setDb, go }: Props) {
  const sellers = marketplace(db).sellers;
  const [sellerId, setSellerId] = useState(sellers[0]?.id || '');
  const [page, setPage] = useState(sellers.length ? 'Overview' : 'Registration');
  const [message, setMessage] = useState('');
  const [logo, setLogo] = useState('');
  const [photo, setPhoto] = useState('');
  const [price, setPrice] = useState(999);
  const [menuOpen, setMenuOpen] = useState(false);
  const selectedSeller = sellers.find(seller => seller.id === sellerId);
  const products = db.products.filter(product => product.sellerId === sellerId);
  const brands = marketplace(db).brands.filter(brand => brand.sellerId === sellerId);
  const invoices = settlementRows(db).filter(row => row.sellerId === sellerId);
  const shipments = marketplace(db).shipments.filter(shipment => shipment.sellerId === sellerId);
  const orders = db.orders.filter(order => order.items.some(item => item.sellerId === sellerId));
  const approved = selectedSeller?.status === 'Approved';
  const pages = ['Overview', 'Registration', 'Brands', 'Listings', 'Inbound stock', 'Orders', 'Payouts', 'Reviews'];

  function commit(action: (state: State) => State, success: string) {
    try {
      // Validate against current UI state, then apply to the latest persisted state.
      action(db);
      setDb(action);
      setMessage(success);
    } catch (error) { setMessage((error as Error).message); }
  }

  function register(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const seller: Seller = {
      id: makeId('SELL'), businessName: value(form, 'business'), contact: value(form, 'contact'),
      pickupAddress: value(form, 'address'), taxReference: value(form, 'tax'),
      businessProof: value(form, 'proof'), payoutReference: value(form, 'payout'), status: 'Pending',
    };
    try {
      registerSeller(db, seller);
      setDb(state => registerSeller(state, seller));
      setSellerId(seller.id);
      setPage('Overview');
      setMessage('Demo seller submitted. Ask admin to review the application.');
    } catch (error) { setMessage((error as Error).message); }
  }

  function addBrand(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const brand: Brand = {
      id: makeId('BRAND'), sellerId, name: value(form, 'name'),
      authorization: value(form, 'proof'), logo: logo || undefined, status: 'Pending',
    };
    commit(state => registerBrand(state, brand), 'Brand sent for approval.');
    setLogo('');
  }

  function createListing(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const brand = brands.find(b => b.id === value(form, 'brand') && b.status === 'Approved');
    const sellingPrice = Number(form.get('price'));
    const mrp = Number(form.get('mrp'));
    const weight = Number(form.get('weight'));
    if (!approved || !brand || sellingPrice <= 0 || mrp < sellingPrice || weight <= 0) {
      setMessage('An approved seller and brand, valid price, MRP and weight are required.');
      return;
    }
    const id = Date.now();
    const product: Product = {
      id, name: value(form, 'title'), brand: brand.name, brandId: brand.id, sellerId,
      category: value(form, 'category'), price: sellingPrice, old: mrp, stock: 0,
      rating: 4.5, img: Number(form.get('image')), photo: photo || undefined, listingStatus: 'Pending',
    };
    const sku = sellerId + '-' + String(id).slice(-7);
    const meta = {
      ...getMeta(db, product), sku, bin: sellerId + '/UNASSIGNED', variant: value(form, 'variant'),
      description: value(form, 'description'), weight, dimensions: value(form, 'dimensions'),
      handling: value(form, 'handling'),
    };
    setDb(state => {
      const warehouse = state.logistics || emptyLogistics;
      return { ...state, products: [...state.products, product], logistics: { ...warehouse, meta: { ...warehouse.meta, [id]: meta } } };
    });
    setPhoto('');
    setMessage('Listing submitted. Stock stays at zero until warehouse QC.');
    event.currentTarget.reset();
  }

  function newShipment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const shipment: InboundShipment = {
      id: makeId('CARTON'), sellerId, productId: Number(form.get('product')),
      quantity: Number(form.get('quantity')), accepted: 0, damaged: 0, state: 'Awaiting QC',
    };
    commit(state => createShipment(state, shipment), 'Inbound shipment created. Download its carton label.');
  }

  const fee = calculateFees(price);
  const availableProducts = products.filter(product => isListed(db, product));
  return (
    <div className="log-app seller-market">
      <aside className={'log-sidebar ' + (menuOpen ? 'opened' : '')}>
        <div className="log-brand"><span className="log-brandmark"><Store size={25}/></span><div><b>cloudcart<span>.ai</span></b><small>Seller Central</small></div></div>
        <nav className="log-nav">{pages.map((item, index) => {
          const Icon = [Store, Users, BadgeCheck, Package, Truck, ClipboardList, Wallet, Star][index];
          return <button key={item} className={page === item ? 'active' : ''} onClick={() => { setPage(item); setMessage(''); setMenuOpen(false); }}><Icon size={19}/>{item}</button>;
        })}</nav>
        <div className="log-sidebar-bottom"><div className="log-demo"><span className="log-dot"/> Demo seller workspace</div><button onClick={() => go('customer')}><ShoppingBag size={18}/> Customer store</button><button onClick={() => go('warehouse')}><Warehouse size={18}/> Warehouse</button><button onClick={() => go('admin')}><ShieldCheck size={18}/> Admin</button></div>
      </aside>
      <div className="log-work">
        <div className="log-header"><button className="log-menu" onClick={() => setMenuOpen(!menuOpen)} aria-label="Toggle navigation">{menuOpen ? <X/> : <Menu/>}</button><div><small>MARKETPLACE OPERATIONS</small><b>Seller Central</b></div><div className="market-seller-picker"><select aria-label="Select demo seller" value={sellerId} onChange={event => { setSellerId(event.target.value); setPage('Overview'); }}><option value="">Select a demo seller</option>{sellers.map(s => <option value={s.id} key={s.id}>{s.businessName}</option>)}</select>{selectedSeller && <Badge>{selectedSeller.status}</Badge>}</div></div>
        <main className="log-main">
          <div className="log-title"><div><h1>{page}</h1><p>{selectedSeller ? selectedSeller.businessName + ' · ' + selectedSeller.id : 'Create a business account to begin selling.'}</p></div><Badge>Browser-local demo</Badge></div>
          {message && <div className="market-message" role="status">{message}</div>}
          {page === 'Registration' && <section className="log-panel market-form-panel"><h2>Register as a seller</h2><p>Use fictional details only. Do not upload real identity, GST, bank or trademark documents.</p><form className="log-form" onSubmit={register}>
            <label>Business name<input name="business" required maxLength={100} placeholder="Example: Evergreen Studio"/></label>
            <label>Demo contact reference<input name="contact" required placeholder="Demo contact team"/></label>
            <label>Demo pickup address<textarea name="address" required placeholder="Demo warehouse pickup location"/></label>
            <label>Fictional tax reference<input name="tax" required placeholder="DEMO-TAX-001" pattern="DEMO-[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*"/></label>
            <label>Business verification reference<input name="proof" required placeholder="DEMO-BUSINESS-001" pattern="DEMO-[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*"/></label>
            <label>Demo payout account reference<input name="payout" required placeholder="DEMO-BANK-001" pattern="DEMO-[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*"/></label>
            <label className="log-check"><input type="checkbox" required/> I understand this is simulated verification, not actual KYC or banking.</label>
            <button className="log-btn"><ShieldCheck size={18}/> Submit for approval</button>
          </form></section>}
          {page !== 'Registration' && !selectedSeller && <section className="log-panel log-empty"><Store size={36}/><h2>Set up your seller account</h2><button className="log-btn" onClick={() => setPage('Registration')}>Register business</button></section>}
          {selectedSeller && page === 'Overview' && <>
            <div className="log-metrics"><Metric label="Warehouse stock" number={products.reduce((n,p) => n+p.stock,0)} caption="Available units"/><Metric label="Active listings" number={availableProducts.filter(p => p.stock > 0).length} caption="Approved and stocked"/><Metric label="Seller orders" number={orders.length} caption="Orders containing your SKUs"/><Metric label="Pending settlement" number={paise(invoices.filter(r => !['Voided','Settled (demo)','Reversal required'].includes(r.status)).reduce((n,r) => n+r.fees.payout,0))} caption="Simulated seller share"/></div>
            <section className="log-panel"><h2>Onboarding status</h2><div className="market-steps">{[['Business approval', selectedSeller.status], ['Own-brand approval', brands.some(b => b.status === 'Approved') ? 'Approved' : 'Pending'], ['Product listings', availableProducts.length ? 'Approved' : 'Pending'], ['Warehouse stock', products.some(p => p.stock > 0) ? 'Received' : 'Pending']].map(([title,status]) => <div key={title}><span>{title}</span><Badge>{status}</Badge></div>)}</div>{!approved && <p className="log-callout">Admin must approve this seller before you can register brands or create listings.</p>}<div className="log-actions"><button className="log-btn" disabled={!approved} onClick={() => setPage('Brands')}>Manage brands</button><button className="log-btn secondary" disabled={!approved} onClick={() => setPage('Inbound stock')}>Send stock to warehouse</button></div></section>
          </>}
          {selectedSeller && page === 'Brands' && <div className="log-grid"><section className="log-panel"><h2>Register an own brand</h2><form className="log-form" onSubmit={addBrand}><label>Brand name<input name="name" required/></label><label>Optional demo authorization reference<input name="proof" placeholder="DEMO-TRADEMARK-001"/></label><label>Optional logo image (max 250 KB)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => uploadPhoto(e.target.files?.[0],setLogo,setMessage)}/></label>{logo && <img className="catalog-upload-preview" src={logo} alt="Brand logo preview"/>}<button className="log-btn" disabled={!approved}>Submit brand for review</button></form></section><section className="log-panel"><h2>Your brands</h2>{brands.map(b => <div className="market-row" key={b.id}>{b.logo && <img className="market-logo" src={b.logo} alt={b.name}/>}<div><b>{b.name}</b><small>{b.id}</small></div><Badge>{b.status}</Badge></div>)}{!brands.length && <p>No brand applications yet.</p>}</section></div>}
          {selectedSeller && page === 'Listings' && <div className="log-grid"><section className="log-panel"><h2>New product listing</h2><form className="log-form" onSubmit={createListing}>
            <label>Product title<input required name="title"/></label><label>Approved brand<select name="brand" required defaultValue=""><option value="" disabled>Select brand</option>{brands.filter(b=>b.status==='Approved').map(b=><option value={b.id} key={b.id}>{b.name}</option>)}</select></label>
            <label>Description<textarea name="description" required/></label><div className="log-fields"><label>Category<select name="category">{['Electronics','Fashion','Home & Living'].map(c=><option key={c}>{c}</option>)}</select></label><label>Variant (size/color)<input name="variant" required placeholder="Blue / M"/></label></div>
            <div className="log-fields"><label>MRP (₹)<input name="mrp" type="number" min="1" step=".01" required/></label><label>Selling price (₹)<input name="price" type="number" min="1" step=".01" value={price} onChange={e=>setPrice(Number(e.target.value))} required/></label></div>
            <div className="log-fields"><label>Weight (kg)<input name="weight" type="number" min=".01" step=".01" required/></label><label>Dimensions<input name="dimensions" placeholder="20 × 10 × 5 cm" required/></label></div>
            <label>Handling<select name="handling">{['Standard','Fragile','Perishable','Keep upright'].map(h=><option key={h}>{h}</option>)}</select></label>
            <label>Sample product photo<select name="image">{['Headphones','Watch','Sneaker','Backpack','Speaker','Lamp'].map((name,i)=><option key={name} value={i}>{name}</option>)}</select></label><label>Optional product image<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>uploadPhoto(e.target.files?.[0],setPhoto,setMessage)}/></label>{photo && <img className="catalog-upload-preview" alt="Product preview" src={photo}/>}
            <div className="market-fee"><h3>Per-unit margin preview</h3><div><span>Commission (10%)</span><b>{paise(fee.commission)}</b></div><div><span>Packing charge</span><b>{paise(fee.packing)}</b></div><div><span>Delivery charge</span><b>{paise(fee.delivery)}</b></div><div className="market-total"><span>Estimated seller settlement</span><b>{paise(fee.payout)}</b></div><small>Illustrative rates, excluding taxes and returns.</small></div>
            <button className="log-btn" disabled={!approved || !brands.some(b=>b.status==='Approved')}><Plus size={16}/> Submit listing</button>
          </form></section><section className="log-panel"><h2>Your products</h2>{products.map(p=><div className="market-listing" key={p.id}><div><b>{p.name}</b><small>{getMeta(db,p).sku}</small></div><Badge>{isListed(db,p)&&p.stock>0?'Live':p.listingStatus||'Pending'}</Badge><div className="market-row"><span>{money(p.price)}</span><b>{p.stock} units</b></div></div>)}{!products.length&&<p>No listings yet.</p>}</section></div>}
          {selectedSeller && page === 'Inbound stock' && <div className="log-grid"><section className="log-panel"><h2>Request inbound shipment</h2><p>Send bulk inventory to the platform warehouse. Nothing goes on sale until QC accepts the units.</p><form className="log-form" onSubmit={newShipment}><label>Approved SKU<select name="product" required defaultValue=""><option value="" disabled>Select product</option>{availableProducts.map(p=><option value={p.id} key={p.id}>{p.name} · {getMeta(db,p).sku}</option>)}</select></label><label>Carton quantity<input type="number" min="1" step="1" name="quantity" required/></label><button className="log-btn" disabled={!availableProducts.length}>Create shipment</button></form></section><section className="log-panel"><h2>Inbound shipment history</h2>{shipments.map(s=><div className="market-listing" key={s.id}><div className="market-row"><b>{s.id}</b><Badge>{s.state}</Badge></div><p>{db.products.find(p=>p.id===s.productId)?.name} · {s.quantity} declared</p><small>Accepted {s.accepted} · Damaged {s.damaged}</small><Barcode code={s.id}/><button className="log-btn secondary wide" onClick={()=>downloadBarcode(s.id)}><Download size={16}/> Download printable barcode</button><button className="log-btn secondary wide" onClick={()=>downloadText(s.id+'-carton-label.txt',['DEMO CARTON LABEL / SCANNER CODE',s.id,'Seller: '+sellerId,'SKU: '+getMeta(db,db.products.find(p=>p.id===s.productId)!).sku,'Units: '+s.quantity,'Destination: CloudCart warehouse'])}><Download size={16}/> Download carton label</button></div>)}{!shipments.length&&<p>No shipment requests.</p>}</section></div>}
          {selectedSeller && page === 'Orders' && <section className="log-panel"><h2>Your marketplace orders</h2>{orders.map(order=><div className="market-listing" key={order.id}><div className="market-row"><b>{order.id}</b><Badge>{stage(order)}</Badge></div>{order.items.filter(item=>item.sellerId===sellerId).map(item=><div className="market-row" key={item.id}><span>{item.name} × {item.qty}</span><b>{money(item.qty*item.price)}</b></div>)}</div>)}{!orders.length&&<p>No customer orders for this seller.</p>}</section>}
          {selectedSeller && page === 'Payouts' && <SettlementTable db={db} sellerId={sellerId}/>}
          {selectedSeller && page === 'Reviews' && <section className="log-panel"><h2>Product reviews</h2>{db.reviews.filter(r=>products.some(p=>p.id===r.product)).map(r=><div className="market-listing" key={r.id}><b>{products.find(p=>p.id===r.product)?.name}</b><div className="market-stars">{'★'.repeat(r.rating)}</div><p>{r.text}</p></div>)}{!db.reviews.some(r=>products.some(p=>p.id===r.product))&&<p>No buyer reviews yet.</p>}</section>}
        </main>
        <footer className="log-footer">CloudCart Seller Central · Demo verification and payouts only</footer>
      </div>
    </div>
  );
}

function SettlementTable({ db, sellerId }: { db: State; sellerId?: string }) {
  const rows = settlementRows(db).filter(row => !sellerId || row.sellerId === sellerId);
  return <section className="log-panel"><h2>Settlement ledger</h2><p>Payment is held until confirmed delivery, COD settlement if applicable, and a seven-day demo return window.</p><div className="log-table"><table><thead><tr><th>Order / product</th><th>Seller</th><th>Net sale</th><th>Commission</th><th>Packing</th><th>Delivery</th><th>Seller share</th><th>Status</th></tr></thead><tbody>{rows.map(r=><tr key={r.key}><td>{r.orderId}<small>{r.name} × {r.quantity}</small></td><td>{sellerName(db,r.sellerId)}</td><td>{paise(r.fees.net)}</td><td>{paise(r.fees.commission)}</td><td>{paise(r.fees.packing)}</td><td>{paise(r.fees.delivery)}</td><td><b>{paise(r.fees.payout)}</b></td><td><Badge>{r.status}</Badge></td></tr>)}</tbody></table>{!rows.length&&<div className="log-empty">No seller settlements yet.</div>}</div></section>;
}

// Admin approvals are separate from seller actions. This is not production RBAC.
export function MarketplaceAdmin({ db, setDb }: AreaProps) {
  const [message, setMessage] = useState('');
  const data = marketplace(db);
  const listings = db.products.filter(p=>p.sellerId);
  function review(action: (s: State)=>State, text: string) { try { action(db); setDb(action); setMessage(text); } catch(e) {setMessage((e as Error).message);} }
  return <div className="market-admin"><div className="section-head"><div><h1>Marketplace approvals</h1><p>Review fictional seller applications, brands, and product listings.</p></div><Badge>Demo only</Badge></div>
    {message&&<div className="market-message" role="status">{message}</div>}
    <div className="log-metrics"><Metric label="Pending sellers" number={data.sellers.filter(s=>s.status==='Pending').length} caption="Business approval"/><Metric label="Pending brands" number={data.brands.filter(b=>b.status==='Pending').length} caption="Brand review"/><Metric label="Pending listings" number={listings.filter(p=>p.listingStatus==='Pending').length} caption="Catalog review"/><Metric label="Eligible payout" number={paise(settlementRows(db).filter(r=>r.status==='Eligible').reduce((n,r)=>n+r.fees.payout,0))} caption="Simulated total"/></div>
    <section className="log-panel"><h2>Seller applications</h2>{data.sellers.map(s=><div className="market-review" key={s.id}><div><b>{s.businessName}</b><small>{s.id} · {s.contact}</small><small>{s.pickupAddress}</small><small>{s.taxReference} · {s.businessProof} · {s.payoutReference}</small></div><Badge>{s.status}</Badge><div className="log-actions"><button className="log-btn" disabled={s.status==='Approved'} onClick={()=>review(state=>approveSeller(state,s.id,'Approved'),'Seller approved')}>Approve seller</button><button className="log-btn secondary" disabled={s.status==='Rejected'} onClick={()=>review(state=>approveSeller(state,s.id,'Rejected'),'Seller rejected')}>Reject</button></div></div>)}{!data.sellers.length&&<p>No seller applications.</p>}</section>
    <section className="log-panel"><h2>Brand verification</h2>{data.brands.map(b=><div className="market-review" key={b.id}><div><b>{b.name}</b><small>{sellerName(db,b.sellerId)} · {b.authorization||'No optional reference'}</small></div><Badge>{b.status}</Badge><div className="log-actions"><button className="log-btn" disabled={b.status==='Approved'||!sellerApproved(db,b.sellerId)} onClick={()=>review(state=>approveBrand(state,b.id,'Approved'),'Brand approved')}>Approve brand</button><button className="log-btn secondary" disabled={b.status==='Rejected'} onClick={()=>review(state=>approveBrand(state,b.id,'Rejected'),'Brand rejected')}>Reject</button></div></div>)}{!data.brands.length&&<p>No brand applications.</p>}</section>
    <section className="log-panel"><h2>Seller product listings</h2>{listings.map(p=><div className="market-review" key={p.id}><div><b>{p.name}</b><small>{sellerName(db,p.sellerId)} · {p.brand} · {getMeta(db,p).sku}</small><small>{money(p.price)} / unit · {p.stock} available</small></div><Badge>{p.listingStatus||'Pending'}</Badge><div className="log-actions"><button className="log-btn" disabled={p.listingStatus==='Approved'} onClick={()=>review(state=>approveListing(state,p.id,'Approved'),'Listing approved; warehouse stock still required')}>Approve listing</button><button className="log-btn secondary" disabled={p.listingStatus==='Rejected'} onClick={()=>review(state=>approveListing(state,p.id,'Rejected'),'Listing rejected')}>Reject</button></div></div>)}{!listings.length&&<p>No seller listings.</p>}</section>
    <SettlementTable db={db}/>
    <section className="log-panel"><h2>Demo settlement processor</h2><p>No real funds move. Advance the simulated date to test the return window, then process eligible payouts.</p><div className="log-actions"><button className="log-btn secondary" onClick={()=>review(s=>({...s,marketplace:{...marketplace(s),clockOffsetMs:marketplace(s).clockOffsetMs+returnWindowMs}}),'Demo clock advanced 7 days')}>Advance demo clock 7 days</button><button className="log-btn" disabled={!settlementRows(db).some(r=>r.status==='Eligible')} onClick={()=>review(s=>settleEligible(s),'Eligible simulated settlements recorded')}>Process eligible settlements</button></div><small>Simulated date offset: {Math.round(data.clockOffsetMs/86400000)} days</small></section>
  </div>;
}

export function WarehouseMarketplace({ db, setDb }: AreaProps) {
  const [message, setMessage] = useState('');
  const shipments = marketplace(db).shipments;
  const returns = db.orders.filter(o=>o.status===6 && o.items.some(i=>i.sellerId && i.id && !o.returnQC?.[i.id]));
  function receive(event:React.FormEvent<HTMLFormElement>, shipment:InboundShipment) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const accepted = Number(form.get('accepted')), damaged = Number(form.get('damaged'));
    const code = value(form,'code'), bin = value(form,'bin');
    try {
      receiveShipment(db, shipment.id, code, accepted, damaged);
      setDb(s=>{
        const updated = receiveShipment(s, shipment.id, code, accepted, damaged);
        const logistics = updated.logistics!;
        return {...updated, logistics:{...logistics, meta:{...logistics.meta,[shipment.productId]:{...logistics.meta[shipment.productId],bin:shipment.sellerId+'/'+bin}}}};
      });
      setMessage('QC recorded; accepted units are now sellable.');
    } catch(error) { setMessage((error as Error).message); }
  }
  return <>{message&&<div className="market-message" role="status">{message}</div>}
    <div className="log-grid"><section className="log-panel"><h2>Seller inbound shipments</h2>{shipments.filter(s=>s.state==='Awaiting QC').map(s=><div className="market-listing" key={s.id}><div className="market-row"><b>{s.id}</b><Badge>{s.state}</Badge></div><p>{sellerName(db,s.sellerId)} · {db.products.find(p=>p.id===s.productId)?.name} · {s.quantity} declared</p><small>Seller tag: {s.sellerId}</small><form className="log-form" onSubmit={e=>receive(e,s)}><label>Scan carton code<input name="code" placeholder={s.id} required/></label><div className="log-fields"><label>Accepted units<input type="number" name="accepted" min="0" max={s.quantity} required defaultValue={s.quantity}/></label><label>Damaged units<input type="number" name="damaged" min="0" max={s.quantity} required defaultValue={0}/></label></div><label>Seller-tagged storage bin<input name="bin" placeholder="A-02-01" required/></label><button className="log-btn"><ScanLine size={16}/> Verify carton & receive</button></form></div>)}{!shipments.some(s=>s.state==='Awaiting QC')&&<p>No pending inbound shipments.</p>}</section>
    <section className="log-panel"><h2>QC receipt history</h2>{shipments.filter(s=>s.state==='Received').map(s=><div className="market-listing" key={s.id}><div className="market-row"><b>{s.id}</b><Badge>Received</Badge></div><p>{sellerName(db,s.sellerId)}</p><small>{s.accepted} sellable · {s.damaged} damaged</small></div>)}{!shipments.some(s=>s.state==='Received')&&<p>No QC receipts.</p>}</section></div>
    <section className="log-panel"><h2>Seller return inspection queue</h2><p>Inspect physically returned items before restoring stock. Choose one disposition per order line.</p>{returns.map(order=><div className="market-listing" key={order.id}><b>{order.id}</b>{order.items.filter(i=>i.sellerId&&i.id&&!order.returnQC?.[i.id]).map(item=><form className="market-return" key={item.id} onSubmit={e=>{e.preventDefault();const disposition=value(new FormData(e.currentTarget),'disposition') as ReturnDisposition;try{inspectReturn(db,order.id,item.id!,disposition);setDb(s=>inspectReturn(s,order.id,item.id!,disposition));setMessage('Seller return inspection recorded: '+disposition);}catch(err){setMessage((err as Error).message)}}}><div><b>{item.name} × {item.qty}</b><small>{sellerName(db,item.sellerId)} · {item.sku}</small></div><select aria-label="Return disposition" name="disposition">{['Sellable','Damaged','Return to seller'].map(v=><option key={v}>{v}</option>)}</select><button className="log-btn">Record QC</button></form>)}</div>)}{!returns.length&&<p>No seller returns awaiting inspection.</p>}</section>
  </>;
}
