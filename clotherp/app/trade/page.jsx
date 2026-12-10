'use client';

import { useEffect, useState } from 'react';
import { allRows, db } from './database';
import Operations from './operations';
import Finance from './finance';
import { InvoicePayments, ProductCreate, WorkspaceRecords } from './records';
import designs from '../shop/seed-catalogue.json';
import { money, photos } from '../shop/catalogue';
import { CustomerFields, orderError, readCustomer, regions } from '../store/checkout';
import './staff.css';

const emptyLine = () => ({ id: '', qty: 1, mode: 'wholesale' });
const transitions = {
  pending: [['confirmed', 'Confirm and reserve stock'], ['cancelled', 'Cancel order']],
  confirmed: [['shipped', 'Mark shipped'], ['cancelled', 'Cancel and restore stock']],
  shipped: [['delivered', 'Record delivery and COD payment'], ['cancelled', 'Cancel and restore stock']],
};

const dashboardIcons = {
  Overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  Orders: 'M6 4h12v17H6zM9 8h6m-6 4h6m-6 4h4',
  Products: 'M4 5h8l8 8-7 7-9-9V5zm4 3h.01',
  Stock: 'M3 7l9-4 9 4v10l-9 4-9-4V7zm0 0l9 4 9-4m-9 4v10',
  Finance: 'M4 19h16M7 15v-4m5 4V5m5 10V8',
  Settings: 'M4 7h16M4 17h16m-11-13v6m6 4v6',
  Menu: 'M4 6h16M4 12h16M4 18h16',
  Arrow: 'M4 12h15m-5-5 5 5-5 5',
};

function StaffIcon({ name }) {
  return <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={dashboardIcons[name]}/>
  </svg>;
}

function Result({ children }) {
  return <p className="staff-status" role="status">{children}</p>;
}

function formatTitle(row) {
  return [row.name || row.title, row.colour, row.size].filter(Boolean).join(' / ');
}

function photoUrls(value) {
  const urls = [...new Set(value.split(/\r?\n/).map(entry => entry.trim()).filter(Boolean))];
  if (urls.length > 12 || urls.some(entry => entry.length > 2000 || (!/^\/hoor\/catalogue\/[a-z0-9-]+\.webp$/.test(entry) && (!URL.canParse(entry) || new URL(entry).protocol !== 'https:')))) {
    throw new Error('Enter up to 12 HTTPS URLs or catalogue image paths, one per line.');
  }
  return urls;
}

function Settings({ company, locations, settings, submit, busy }) {
  if (!locations.length) return <p>Create a warehouse in Company setup before configuring checkout.</p>;
  return <form className="staff-form" onSubmit={event => submit(event, form => {
    const values = Object.fromEntries(form);
    const hero = values.hero_url.trim();
    const whatsapp = values.whatsapp.replace(/[\s+()-]/g, '').replace(/^01/, '8801');
    if (hero && (!URL.canParse(hero) || new URL(hero).protocol !== 'https:')) throw new Error('Enter a valid HTTPS hero photo URL.');
    if (whatsapp && !/^8801[3-9][0-9]{8}$/.test(whatsapp)) throw new Error('Enter a Bangladeshi WhatsApp number, such as an 8801… number.');
    return db.from('ce_shop_settings').upsert({
      ...values, company_id: company, hero_url: hero || null, whatsapp: whatsapp || null,
      dhaka_fee: Number(values.dhaka_fee), outside_fee: Number(values.outside_fee),
      cod_enabled: form.has('cod_enabled'), active: form.has('active'),
    });
  })}>
    <label>Store name<input name="brand" maxLength={80} defaultValue={settings?.brand ?? 'Hoor Fashion'} required/></label>
    <label>Dispatch warehouse<select name="location_id" defaultValue={settings?.location_id} required>
      {locations.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
    </select></label>
    <label>Inside Dhaka delivery (BDT)<input name="dhaka_fee" defaultValue={settings?.dhaka_fee} type="number" min="0" step=".01" required/></label>
    <label>Outside Dhaka delivery (BDT)<input name="outside_fee" defaultValue={settings?.outside_fee} type="number" min="0" step=".01" required/></label>
    <label>WhatsApp business number<input name="whatsapp" defaultValue={settings?.whatsapp ?? ''} type="tel" maxLength={24}/></label>
    <label>Hero photo URL<input name="hero_url" defaultValue={settings?.hero_url ?? ''} type="url" maxLength={2000}/></label>
    <label>Announcement<input name="announcement" maxLength={160} defaultValue={settings?.announcement ?? 'Wholesale clothing for retailers across Bangladesh'}/></label>
    <label>Storefront heading<input name="headline" maxLength={100} defaultValue={settings?.headline ?? 'Stock your next collection.'} required/></label>
    <label className="staff-wide">Storefront introduction<textarea name="intro" maxLength={400} defaultValue={settings?.intro ?? 'Discover clothing for your store. Choose your variants and order directly.'}/></label>
    <label className="staff-check"><input type="checkbox" name="cod_enabled" defaultChecked={settings?.cod_enabled ?? true}/> Accept website COD orders</label>
    <label className="staff-check"><input type="checkbox" name="active" defaultChecked={settings?.active ?? false}/> Publish storefront</label>
    <button className="staff-action" disabled={busy}>Save settings</button>
  </form>;
}

function ManualOrder({ company, catalogue, settings, stock, submit, busy, done }) {
  const [lines, setLines] = useState([emptyLine()]);
  const [zone, setZone] = useState('dhaka');
  const [attempt, setAttempt] = useState(null);
  const fee = Number(zone === 'dhaka' ? settings?.dhaka_fee : settings?.outside_fee);
  const subtotal = lines.reduce((sum, line) => {
    const row = catalogue.find(entry => entry.id === line.id);
    return sum + line.qty * Number((line.mode === 'retail' ? row?.retail_price : row?.price) ?? 0);
  }, 0);
  function edit(index, change) {
    setLines(current => current.map((line, position) => position === index ? { ...line, ...change } : line));
  }
  if (!settings || !catalogue.length) return <p>Save delivery settings and create catalog listings before entering orders.</p>;
  return <form lang="en" onSubmit={event => {
    const node = event.currentTarget;
    submit(event, async form => {
      const customer = readCustomer(node);
      const cart = lines.map(line => ({ ...line, qty: Number(line.qty) }));
      const source = form.get('source');
      const payload = JSON.stringify([customer, cart, source]);
      const token = attempt?.payload === payload ? attempt.token : crypto.randomUUID();
      setAttempt({ token, payload });
      const result = await db.rpc('ce_create_shop_order', { c: company, token, customer_data: customer, cart, source });
      if (result.error) throw new Error(orderError(result.error));
      node.reset();
      setZone('dhaka');
      setLines([emptyLine()]);
      setAttempt(null);
      done();
    });
  }}>
    <label>Order source<select name="source"><option value="whatsapp">WhatsApp</option><option value="manual">Phone / in person</option></select></label>
    <CustomerFields zone={zone} setZone={setZone}/>
    <div className="staff-lines">
      {lines.map((line, index) => {
        const row = catalogue.find(entry => entry.id === line.id);
        const minimum = (line.mode === 'wholesale' && row?.minimum) || 1;
        const available = row ? stock.get(row.item_id) ?? 0 : 0;
        return <div key={index} className="staff-line">
          <label>Product variant<select value={line.id} required onChange={event => {
            const next = catalogue.find(entry => entry.id === event.target.value);
            edit(index, { id: event.target.value, qty: line.mode === 'wholesale' ? next?.minimum ?? 1 : 1 });
          }}>
            <option value="">Select variant</option>
            {catalogue.filter(item => item.id === line.id || !lines.some(used => used.id === item.id)).map(item =>
              <option key={item.id} value={item.id}>{formatTitle(item)} · {stock.get(item.item_id) ?? 0} in stock</option>)}
          </select></label>
          <label>Pricing<select value={line.mode} onChange={event => edit(index, { mode: event.target.value, qty: event.target.value === 'wholesale' ? row?.minimum ?? 1 : 1 })}>
            <option value="wholesale">Wholesale</option><option value="retail" disabled={row != null && row.retail_price == null}>Individual</option>
          </select></label>
          <label>Pieces<input type="number" min={minimum} max={Math.min(10000, available)} required value={line.qty} onChange={event => edit(index, { qty: event.target.value })}/></label>
          <button className="staff-secondary" type="button" disabled={lines.length === 1} onClick={() => setLines(current => current.filter((_, i) => i !== index))}>Remove</button>
        </div>;
      })}
    </div>
    <button className="staff-secondary" type="button" disabled={lines.length >= Math.min(catalogue.length,50)} onClick={() => setLines(current => [...current, emptyLine()])}>Add variant</button>
    <p>Products {money(subtotal)} · Delivery {money(fee)} · <strong>COD total {money(subtotal + fee)}</strong></p>
    <button className="staff-action" disabled={busy}>Create order</button>
  </form>;
}

function Categories({ categories, catalogue, company, submit, busy }) {
  const [selected, setSelected] = useState('');
  const category = categories.find(row => row.name === selected);
  const used = catalogue.filter(row => row.category === selected).length;
  return <>
    <form className="staff-form" onSubmit={event => {
      const form = event.currentTarget;
      submit(event, async values => {
        const result = await db.from('ce_shop_categories').insert({ company_id: company, name: values.get('name').trim() });
        if (!result.error) form.reset();
        return result;
      });
    }}>
      <label>New category name<input name="name" maxLength={80} required/></label>
      <button className="staff-action" disabled={busy}>Create category</button>
    </form>
    <label>Manage category<select value={category?.name ?? ''} onChange={event => setSelected(event.target.value)}>
      <option value="">Choose a category</option>
      {categories.map(row => <option key={row.name}>{row.name}</option>)}
    </select></label>
    {category && <div key={category.name}>
      <form className="staff-form" onSubmit={event => submit(event, async values => {
        const name = values.get('name').trim();
        const result = await db.from('ce_shop_categories').update({ name }).eq('company_id', company).eq('name', selected).select('name').single();
        if (!result.error) setSelected(name);
        return result;
      })}>
        <label>Category name<input name="name" defaultValue={category.name} maxLength={80} required/></label>
        <button className="staff-action" disabled={busy}>Save category</button>
      </form>
      <form className="staff-form" onSubmit={event => {
        event.preventDefault();
        if (!window.confirm(`Remove “${category.name}”?`)) return;
        submit(event, values => db.rpc('ce_remove_shop_category', {
          c: company, category_name: category.name, replacement: values.get('replacement') || null,
        }));
      }}>
        {used > 0 && <label>Move {used} {used === 1 ? 'listing' : 'listings'} to<select name="replacement" required>
          <option value="">Choose another category</option>
          {categories.filter(row => row.name !== selected).map(row => <option key={row.name}>{row.name}</option>)}
        </select></label>}
        <button className="staff-secondary" disabled={busy || (used > 0 && categories.length < 2)}>Remove category</button>
        {used > 0 && categories.length < 2 && <p>Create a destination category before removing this one.</p>}
      </form>
    </div>}
  </>;
}

function Listings({ items, catalogue, categories, company, stock, submit, busy }) {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState('');
  const item = items.find(row => row.id === selected);
  const listing = catalogue.find(row => row.item_id === selected);
  const [visible, setVisible] = useState(15);
  const listingsByItem = new Map(catalogue.map(row => [row.item_id, row]));
  const knownSkus = new Set(items.map(row => row.sku));
  const hasMissingDesigns = designs.some(row => !knownSkus.has(row.id.toUpperCase()));
  const term = search.trim().toLowerCase();
  const matching = items.filter(row => [row.sku, formatTitle(row), listingsByItem.get(row.id)?.name]
    .join(' ').toLowerCase().includes(term)).sort((a, b) => a.sku.localeCompare(b.sku, undefined, { numeric: true }));
  return <>
    {!item && hasMissingDesigns && <form onSubmit={event => submit(event, () => db.rpc('ce_import_shop_catalogue', { c: company, designs }))}>
      <button className="staff-action" disabled={busy}>Import catalogue designs</button>
      <p>Adds new designs with provisional prices. Existing SKUs and prices are preserved.</p>
    </form>}
    {!item && <>
      <label>Find inventory SKU<input type="search" value={search} onChange={event => { setSearch(event.target.value); setVisible(15); }} placeholder="Search by SKU or name"/></label>
      {matching.length === 0 ? <p role="status">No products match.</p> : <div className="staff-scroll"><table className="staff-catalogue-table">
        <thead><tr><th>Product</th><th>Wholesale</th><th>Stock</th><th>Storefront</th><th><span className="staff-sr">Action</span></th></tr></thead>
        <tbody>{matching.slice(0, visible).map(row => {
          const entry = listingsByItem.get(row.id);
          const photo = entry && photos(entry)[0];
          return <tr key={row.id}>
            <td><div className="staff-table-product">{photo && <img src={photo} alt="" loading="lazy"/>}<span><strong>{entry?.name || row.name}</strong><small>{row.sku}</small></span></div></td>
            <td>{money(entry?.price ?? row.wholesale_price)}</td><td>{stock.get(row.id) ?? 0}</td>
            <td><span className={'staff-pill' + (entry?.published ? ' is-live' : '')}>{entry?.published ? 'Published' : 'Hidden'}</span></td>
            <td><button className="staff-secondary" aria-label={'Edit ' + row.sku} onClick={() => setSelected(row.id)}>Edit</button></td>
          </tr>;
        })}</tbody></table></div>}
      {matching.length > visible && <button className="staff-secondary staff-more" onClick={() => setVisible(current => current + 15)}>Show more products</button>}
    </>}
    {item && <div className="staff-edit-heading"><button className="staff-secondary" onClick={() => setSelected('')}>Back to products</button><h3>{item.sku}</h3></div>}
    {item && <form key={selected} className="staff-form" onSubmit={event => submit(event, form => db.from('ce_shop_catalogue').upsert({
      company_id: company, item_id: item.id, name: String(form.get('name')).trim(), size: item.size, colour: item.colour,
      department: form.get('department'), category: String(form.get('category')).trim(),
      price: Number(form.get('wholesale')), retail_price: form.get('retail') === '' ? null : Number(form.get('retail')),
      minimum: Number(form.get('minimum')), description: String(form.get('description')).trim(),
      provisional_price: form.has('provisional'),
      image_urls: photoUrls(form.get('images')), published: form.has('published'),
    }, { onConflict: 'company_id,item_id' }))}>
      <label>Style name<input name="name" defaultValue={listing?.name ?? item.name} maxLength={140} required/></label>
      <label>Department<select name="department" defaultValue={listing?.department ?? 'Unisex'}><option>Women</option><option>Men</option><option>Unisex</option></select></label>
      <label>Category<select name="category" defaultValue={listing?.category ?? ''} required>
        <option value="">Choose a category</option>
        {categories.map(row => <option key={row.name}>{row.name}</option>)}
      </select></label>
      {!categories.length && <p>Create a category in the Categories tab to save this listing.</p>}
      <label>Wholesale price (BDT)<input name="wholesale" type="number" min="0" step=".01" defaultValue={listing?.price ?? item.wholesale_price} required/></label>
      <label>Wholesale minimum<input name="minimum" type="number" min="1" max="10000" defaultValue={listing?.minimum ?? item.wholesale_min} required/></label>
      <label>Individual price (BDT)<input name="retail" type="number" min="0" step=".01" defaultValue={listing ? listing.retail_price ?? '' : item.price}/></label>
      <label className="staff-wide">Product details<textarea name="description" maxLength={2000} defaultValue={listing?.description ?? ''}/></label>
      <label className="staff-wide">Photo URLs or catalogue image paths (one per line)<textarea name="images" defaultValue={listing?.image_urls?.join('\n') ?? ''}/></label>
      <label className="staff-check"><input name="provisional" type="checkbox" defaultChecked={listing?.provisional_price ?? false}/> Provisional pricing</label>
      <label className="staff-check"><input name="published" type="checkbox" defaultChecked={listing?.published ?? false}/> Publish this variant</label>
      <button className="staff-action" disabled={busy || !categories.length}>Save listing</button>
    </form>}
  </>;
}

function OrderList({ orders, submit, busy, company, offset, setOffset, filter, setFilter }) {
  return <>
    <div className="staff-list-head"><label>Status<select value={filter} onChange={event => { setOffset(0); setFilter(event.target.value); }}>
      <option value="">All orders</option>{['pending','confirmed','shipped','delivered','cancelled'].map(state => <option key={state}>{state}</option>)}
    </select></label></div>
    {!orders.length && <p>No matching orders.</p>}
    {orders.map(order => <details key={order.id} className="staff-order">
      <summary><strong>#{order.id.slice(0,8).toUpperCase()} · {order.customer}</strong><span>{order.status} · {order.channel} · {money(Number(order.subtotal) + Number(order.delivery_fee))}</span></summary>
      <p>{new Date(order.created_at).toLocaleString('en-BD', { timeZone: 'Asia/Dhaka' })} · <a href={'tel:' + order.phone}>{order.phone}</a></p>
      <p>{order.address}, {order.area}, {order.district} · {regions[order.zone]}</p>
      {order.notes && <p>{order.notes}</p>}
      <ul>{order.ce_shop_order_lines.map(line => <li key={line.catalogue_id}>{formatTitle(line)} · {line.qty} × {money(line.price)} · {line.price_type}</li>)}</ul>
      <p>Delivery {money(order.delivery_fee)}{order.invoice_id && ' · Sales invoice issued'}</p>
      {transitions[order.status]?.length > 0 && <form className="staff-transition" onSubmit={event => submit(event, form =>
        db.rpc('ce_shop_order_status', { c: company, order_key: order.id, next_status: form.get('status') })
      )}>
        <label>Next action<select name="status" required><option value="">Select action</option>
          {transitions[order.status].map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <button className="staff-action" disabled={busy}>Apply</button>
      </form>}
    </details>)}
    <div className="staff-pages">
      <button className="staff-secondary" disabled={!offset} onClick={() => setOffset(offset-20)}>Previous</button>
      <button className="staff-secondary" disabled={orders.length < 20} onClick={() => setOffset(offset+20)}>Next</button>
    </div>
  </>;
}

export default function Trade() {
  const [sideOpen, setSideOpen] = useState(false);
  const [setupPassword, setSetupPassword] = useState(false);
  const [session, setSession] = useState(undefined);
  const [workspace, setWorkspace] = useState(undefined);
  const [view, setView] = useState('Overview');
  const [tab, setTab] = useState('');
  const [warehouse, setWarehouse] = useState('');
  const [data, setData] = useState(null);
  const [orders, setOrders] = useState([]);
  const [recentOrders, setRecentOrders] = useState(null);
  const [filter, setFilter] = useState('');
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const company = workspace?.company_id;
  const role = workspace?.role;
  const canManage = role === 'admin' || role === 'manager';
  const canSell = canManage || role === 'sales';
  const canFinance = canManage || role === 'accountant';
  const sections = {
    Overview: [],
    ...(canSell ? { Orders: ['Orders', 'Manual order'], Stock: ['Inventory', 'Sales & purchases', ...(canManage ? ['Transfers & returns', 'Product tools'] : [])] } : {}),
    ...(canManage ? { Products: ['Catalog', 'Categories', 'Add product'] } : {}),
    ...(canFinance ? { Finance: ['Reports', 'Invoices & payments'] } : {}),
    Settings: [...(canManage ? ['Storefront', 'Contacts', 'Warehouses'] : []), ...(role === 'admin' ? ['Staff access'] : []), 'Password'],
  };
  const activeView = Object.hasOwn(sections, view) ? view : 'Overview';
  const activeTab = sections[activeView].includes(tab) ? tab : sections[activeView][0];

  function navigate(nextView, nextTab = '') {
    setView(nextView);
    setTab(nextTab);
    setMessage('');
    setSideOpen(false);
    const query = new URLSearchParams({ view: nextView });
    if (nextTab) query.set('section', nextTab);
    window.history.replaceState(null, '', '/trade?' + query);
  }

  useEffect(() => {
    if (!db) return;
    const query = new URLSearchParams(window.location.search);
    setView(query.get('view') || 'Overview');
    setTab(query.get('section') || '');
    const authType = new URLSearchParams(window.location.hash.slice(1)).get('type');
    setSetupPassword(query.has('setup-password') || authType === 'invite' || authType === 'recovery');
    const { data } = db.auth.onAuthStateChange((event, next) => {
      if (event === 'PASSWORD_RECOVERY') setSetupPassword(true);
      if (event === 'SIGNED_OUT') {
        setWorkspace(undefined);
        setData(null);
        setOrders([]);
        setRecentOrders(null);
      }
      setSession(next);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  const [requestReset, setRequestReset] = useState(false);
  const userId = session?.user.id;
  useEffect(() => {
    if (!userId) return;
    let current = true;
    db.rpc('ce_hoor_staff_workspace').then(result => {
      if (!current) return;
      setWorkspace(result.data ?? null);
      if (result.error) setMessage(result.error.message);
    });
    return () => { current = false; };
  }, [userId]);

  useEffect(() => {
    if (!company || !userId) return;
    let current = true;
    Promise.all([
      ...['ce_shop_catalogue','ce_items','ce_locations','ce_balances'].map(table => allRows(table, company, '*', table === 'ce_balances' ? 'item_id' : 'id')),
      canSell ? db.rpc('ce_shop_admin_settings', { c: company }) : { data: null },
      canManage ? allRows('ce_shop_categories', company, '*', 'name') : [],
    ]).then(([catalogue, items, locations, balances, settings, categories]) => {
      if (settings.error) throw settings.error;
      if (current) setData({ company, catalogue, items, locations, balances, categories, settings: settings.data });
    }).catch(error => { if (current) setMessage(error.message); });
    return () => { current = false; };
  }, [company, revision, userId, canManage, canSell]);

  useEffect(() => {
    if (!company || !userId || !canSell || activeView !== 'Orders') return;
    let current = true;
    const query = db.from('ce_shop_orders').select('*,ce_shop_order_lines(*)').eq('company_id',company)
      .order('created_at',{ ascending:false }).order('id').range(offset,offset+19);
    if (filter) query.eq('status',filter);
    query.then(result => {
      if (!current) return;
      if (result.error) setMessage(result.error.message);
      else setOrders(result.data);
    });
    return () => { current = false; };
  }, [company, filter, offset, revision, userId, canSell, activeView]);

  useEffect(() => {
    if (!company || !userId || !canSell || activeView !== 'Overview') return;
    let current = true;
    setRecentOrders(null);
    db.from('ce_shop_orders').select('id,customer,status,subtotal,delivery_fee,created_at').eq('company_id', company)
      .order('created_at', { ascending: false }).order('id').limit(5).then(result => {
        if (!current) return;
        if (result.error) setMessage(result.error.message);
        else setRecentOrders(result.data);
      });
    return () => { current = false; };
  }, [company, revision, userId, canSell, activeView]);

  async function submit(event, action) {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    setBusy(true);
    setMessage('');
    try {
      const result = await action(values);
      if (result?.error) throw result.error;
      setRevision(value => value + 1);
      setMessage('Saved.');
    } catch (error) {
      setMessage(error.code === '42501' && activeTab === 'Storefront'
        ? 'This company needs storefront publishing authorization. Save the settings with Publish storefront unchecked.'
        : error.message);
    }
    finally { setBusy(false); }
  }

  const stock = new Map(data?.balances.filter(row => row.location_id === data.settings?.location_id).map(row => [row.item_id, row.qty]));
  const warehouseStock = new Map();
  for (const row of data?.balances ?? []) {
    if (!warehouse || row.location_id === warehouse) {
      warehouseStock.set(row.item_id, (warehouseStock.get(row.item_id) ?? 0) + row.qty);
    }
  }
  async function updatePassword(event) {
    const node = event.currentTarget;
    await submit(event, async form => {
      const result = await db.auth.updateUser({ password: form.get('password') });
      if (!result.error && setupPassword) {
        window.history.replaceState(null, '', window.location.pathname);
        setSetupPassword(false);
      }
      if (!result.error) node.reset();
      return result;
    });
  }
  async function sendResetLink(event) {
    event.preventDefault();
    if (busy) return;
    const email = new FormData(event.currentTarget).get('email');
    setBusy(true);
    setMessage('');
    try {
      const { error } = await db.auth.resetPasswordForEmail(email, {
        redirectTo: new URL('/trade?setup-password=1', window.location.origin).href,
      });
      if (error) throw error;
      setMessage('If this email has a staff account, a password reset link will arrive shortly.');
    } catch {
      setMessage('Unable to request a reset link right now. Please try again later.');
    } finally {
      setBusy(false);
    }
  }

  const passwordForm = <form onSubmit={updatePassword}>
    <label>New password<input name="password" type="password" autoComplete="new-password" minLength={12} required/></label>
    <button className="staff-action" disabled={busy}>Save password</button>
  </form>;

  const dashboard = session && workspace && !setupPassword;
  const dashboardNav = <nav className="staff-nav" aria-label="Dashboard">
    {Object.keys(sections).map(entry => <button key={entry} type="button" aria-current={activeView === entry ? 'page' : undefined}
      onClick={() => navigate(entry)}><StaffIcon name={entry}/>{entry}</button>)}
  </nav>;
  const publishedCount = data?.catalogue.filter(row => row.published).length ?? 0;
  const dispatchReady = data?.settings?.active && (data.settings.cod_enabled || data.settings.whatsapp);
  const stockedCount = data?.items.filter(row => (warehouseStock.get(row.id) ?? 0) > 0).length ?? 0;

  return <main className={'staff' + (dashboard ? ' staff-workspace' : ' staff-auth')}>
    {dashboard ? <>
      <div className="staff-rail">
        <div className="staff-brand"><span>H</span><div><strong>Hoor Fashion</strong><small>Store administration</small></div></div>
        {dashboardNav}
        <a className="staff-store-link" href="/shop">View storefront <StaffIcon name="Arrow"/></a>
      </div>
      {sideOpen && <dialog className="staff-mobile-dialog" aria-labelledby="staff-menu-title"
        ref={node => { if (node && !node.open) node.showModal(); }}
        onCancel={event => { event.preventDefault(); setSideOpen(false); }}
        onClick={event => { if (event.target === event.currentTarget) setSideOpen(false); }}>
        <header><strong id="staff-menu-title">Hoor Fashion</strong><button className="staff-secondary" onClick={() => setSideOpen(false)} aria-label="Close dashboard menu">×</button></header>
        {dashboardNav}
        <a className="staff-store-link" href="/shop">View storefront <StaffIcon name="Arrow"/></a>
      </dialog>}
    </> : <div className="staff-auth-art" aria-hidden="true"><img src="/hoor/catalogue/sahil-01-front.webp" alt=""/></div>}
    <div className="staff-content">
      <header className="staff-header">
        <div className="staff-header-title">
          {dashboard && <button className="staff-menu-button" aria-label="Open dashboard menu" onClick={() => setSideOpen(true)}><StaffIcon name="Menu"/></button>}
          <div>{!dashboard && <p>HOOR FASHION WHOLESALE</p>}<h1>{dashboard ? activeView : 'Store admin'}</h1></div>
        </div>
        <div className="staff-header-actions">
          {!dashboard && <a href="/shop">View store</a>}
          {session && <><span className="staff-role">{role || 'Staff'}</span><button className="staff-secondary" onClick={async () => {
            const result = await db.auth.signOut();
            if (result.error) { setMessage(result.error.message); return; }
            setWorkspace(undefined); setData(null); setOrders([]); setMessage('');
          }}>Sign out</button></>}
        </div>
      </header>
      {message && <Result>{message}</Result>}
      {!db ? <Result>Store service is unavailable.</Result> : session === undefined ? <Result>Loading…</Result> :
        setupPassword && session ? <section className="staff-login"><h2>Set your staff password</h2>{passwordForm}</section> :
        !session && requestReset ? <section className="staff-login">
          <h2>Reset your staff password</h2>
          <form onSubmit={sendResetLink}>
            <label>Email<input name="email" type="email" autoComplete="email" required/></label>
            <button className="staff-action" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
          </form>
          <button className="staff-secondary" disabled={busy} onClick={() => { setRequestReset(false); setMessage(''); }}>Back to sign in</button>
        </section> : !session ? <section className="staff-login"><h2>Sign in</h2><form onSubmit={event => submit(event, form =>
          db.auth.signInWithPassword({ email: form.get('email'), password: form.get('password') })
        )}>
          <label>Email<input name="email" type="email" autoComplete="username" required/></label>
          <label>Password<input name="password" type="password" autoComplete="current-password" required/></label>
          <button className="staff-action" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <button className="staff-secondary" disabled={busy} onClick={() => { setRequestReset(true); setMessage(''); }}>Forgot password?</button>
        </section> : workspace === undefined ? <Result>Opening dashboard…</Result> :
        !workspace ? <Result>This account has no Hoor Fashion staff access.</Result> : <>
        {sections[activeView].length > 1 && <nav className="staff-tabs" aria-label={activeView + ' tools'}>
          {sections[activeView].map(entry => <button key={entry} className="staff-secondary" aria-pressed={entry === activeTab}
            onClick={() => navigate(activeView, entry)}>{entry}</button>)}
        </nav>}
        {data?.company !== company ? <Result>Loading store data…</Result> :
          <section className="staff-panel" key={activeView + (activeTab ?? '')}>
            {activeTab && activeTab !== activeView && <h2>{activeTab}</h2>}
            {activeView === 'Overview' && <>
              <div className="staff-metrics">
                {canManage && <div><StaffIcon name="Products"/><span>Published listings</span><strong>{publishedCount}</strong></div>}
                {canSell && <div><StaffIcon name="Stock"/><span>SKUs in stock</span><strong>{stockedCount}<small> / {data.items.length}</small></strong></div>}
                {canManage && <div><StaffIcon name="Settings"/><span>Storefront checkout</span><strong>{dispatchReady ? 'Open' : 'Closed'}</strong></div>}
              </div>
              <h2>Quick actions</h2>
              <div className="staff-overview">
                {canSell && <button onClick={() => navigate('Orders')}><StaffIcon name="Orders"/><strong>Review orders</strong><StaffIcon name="Arrow"/></button>}
                {canManage && <button onClick={() => navigate('Products')}><StaffIcon name="Products"/><strong>Edit products and prices</strong><StaffIcon name="Arrow"/></button>}
                {canSell && <button onClick={() => navigate('Stock')}><StaffIcon name="Stock"/><strong>Check inventory</strong><StaffIcon name="Arrow"/></button>}
                {canFinance && <button onClick={() => navigate('Finance')}><StaffIcon name="Finance"/><strong>View finance reports</strong><StaffIcon name="Arrow"/></button>}
                {canManage && <button onClick={() => navigate('Settings')}><StaffIcon name="Settings"/><strong>Manage checkout</strong><StaffIcon name="Arrow"/></button>}
              </div>
              {canSell && <div className="staff-recent">
                <header><h2>Recent orders</h2><button className="staff-secondary" onClick={() => navigate('Orders')}>All orders</button></header>
                {recentOrders === null ? <p role="status">Loading orders…</p> : recentOrders.length === 0 ? <p>No orders yet.</p> :
                  <div className="staff-scroll"><table><thead><tr><th>Order</th><th>Customer</th><th>Status</th><th>Total</th></tr></thead>
                    <tbody>{recentOrders.map(order => <tr key={order.id}>
                      <td>#{order.id.slice(0,8).toUpperCase()}</td><td>{order.customer}</td>
                      <td><span className="staff-pill">{order.status}</span></td>
                      <td>{money(Number(order.subtotal) + Number(order.delivery_fee))}</td>
                    </tr>)}</tbody></table></div>}
              </div>}
            </>}
            {activeTab === 'Orders' && <OrderList orders={orders} submit={submit} busy={busy} company={company} offset={offset} setOffset={setOffset} filter={filter} setFilter={setFilter}/>}
            {activeTab === 'Manual order' && <ManualOrder company={company} catalogue={data.catalogue} stock={stock} settings={data.settings} submit={submit} busy={busy} done={() => { navigate('Orders'); setOffset(0); setFilter(''); }}/>}
            {activeTab === 'Inventory' && <>
              <label>Warehouse<select value={warehouse} onChange={event => setWarehouse(event.target.value)}>
                <option value="">All warehouses</option>{data.locations.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
              </select></label>
              <div className="staff-scroll"><table><thead><tr><th>SKU</th><th>Variant</th><th>Available</th><th>Storefront</th></tr></thead><tbody>
                {data.items.map(item => <tr key={item.id}><td>{item.sku}</td><td>{formatTitle(item)}</td><td>{warehouseStock.get(item.id) ?? 0}</td>
                  <td>{data.catalogue.some(listing => listing.item_id === item.id && listing.published) ? 'Published' : 'Hidden'}</td></tr>)}
              </tbody></table></div>
            </>}
            {['Sales & purchases', 'Transfers & returns', 'Product tools'].includes(activeTab) &&
              <Operations company={company} role={role} section={activeTab} onChanged={() => setRevision(value => value + 1)}/>}
            {activeTab === 'Catalog' && <Listings items={data.items} catalogue={data.catalogue} categories={data.categories} company={company} stock={stock} submit={submit} busy={busy}/>}
            {activeTab === 'Categories' && <Categories company={company} categories={data.categories} catalogue={data.catalogue} submit={submit} busy={busy}/>}
            {activeTab === 'Add product' && <ProductCreate company={company} submit={submit} busy={busy}/>}
            {activeTab === 'Reports' && <Finance company={company}/>}
            {activeTab === 'Invoices & payments' && <InvoicePayments company={company} submit={submit} busy={busy} revision={revision}/>}
            {activeTab === 'Storefront' && <Settings key={JSON.stringify(data.settings)} company={company} locations={data.locations} settings={data.settings} submit={submit} busy={busy}/>}
            {['Contacts', 'Warehouses', 'Staff access'].includes(activeTab) && <WorkspaceRecords section={activeTab} company={company} locations={data.locations} submit={submit} busy={busy} revision={revision} user={session.user}/>}
            {activeTab === 'Password' && passwordForm}
          </section>}
        </>}
    </div>
  </main>;
}
