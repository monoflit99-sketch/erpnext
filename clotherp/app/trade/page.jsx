'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { money } from '../shop/catalogue';
import { CustomerFields, orderError, readCustomer, regions } from '../store/checkout';
import './staff.css';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const db = url && key ? createClient(url, key) : null;
const emptyLine = () => ({ id: '', qty: 1, mode: 'wholesale' });
const transitions = {
  pending: [['confirmed', 'Confirm and reserve stock'], ['cancelled', 'Cancel order']],
  confirmed: [['shipped', 'Mark shipped'], ['cancelled', 'Cancel and restore stock']],
  shipped: [['delivered', 'Record delivery and COD payment'], ['cancelled', 'Cancel and restore stock']],
};

function Result({ children }) {
  return <p className="staff-status" role="status">{children}</p>;
}

async function allRows(table, company, sort = 'id') {
  const rows = [];
  for (let start = 0; ; start += 500) {
    const result = await db.from(table).select('*').eq('company_id', company).order(sort).range(start, start + 499);
    if (result.error) throw result.error;
    rows.push(...result.data);
    if (result.data.length < 500) return rows;
  }
}

function formatTitle(row) {
  return [row.name || row.title, row.colour, row.size].filter(Boolean).join(' / ');
}

function photoUrls(value) {
  const urls = [...new Set(value.split(/\r?\n/).map(entry => entry.trim()).filter(Boolean))];
  if (urls.length > 12 || urls.some(entry => entry.length > 2000 || !URL.canParse(entry) || new URL(entry).protocol !== 'https:')) {
    throw new Error('Enter up to 12 HTTPS photo URLs, one per line.');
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
    <div lang="bn"><CustomerFields zone={zone} setZone={setZone}/></div>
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

function Listings({ items, catalogue, company, stock, submit, busy }) {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState('');
  const item = items.find(row => row.id === selected);
  const listing = catalogue.find(row => row.item_id === selected);
  return <>
    <label>Find inventory SKU<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search by SKU or name"/></label>
    <label>Variant<select value={selected} onChange={event => setSelected(event.target.value)}>
      <option value="">Choose a variant</option>{items.filter(row => row.id === selected || formatTitle(row).toLowerCase().includes(search.trim().toLowerCase()) || row.sku.toLowerCase().includes(search.trim().toLowerCase())).map(row =>
        <option key={row.id} value={row.id}>{row.sku} · {formatTitle(row)} · {stock.get(row.id) ?? 0} in stock</option>)}
    </select></label>
    {item && <form key={selected} className="staff-form" onSubmit={event => submit(event, form => db.from('ce_shop_catalogue').upsert({
      company_id: company, item_id: item.id, name: String(form.get('name')).trim(), size: item.size, colour: item.colour,
      department: form.get('department'), category: String(form.get('category')).trim(),
      price: Number(form.get('wholesale')), retail_price: form.get('retail') === '' ? null : Number(form.get('retail')),
      minimum: Number(form.get('minimum')), description: String(form.get('description')).trim(),
      image_urls: photoUrls(form.get('images')), published: form.has('published'),
    }, { onConflict: 'company_id,item_id' }))}>
      <label>Style name<input name="name" defaultValue={listing?.name ?? item.name} maxLength={140} required/></label>
      <label>Department<select name="department" defaultValue={listing?.department ?? 'Unisex'}><option>Women</option><option>Men</option><option>Unisex</option></select></label>
      <label>Category<input name="category" defaultValue={listing?.category ?? 'Apparel'} maxLength={80} required/></label>
      <label>Wholesale price (BDT)<input name="wholesale" type="number" min="0" step=".01" defaultValue={listing?.price ?? item.wholesale_price} required/></label>
      <label>Wholesale minimum<input name="minimum" type="number" min="1" max="10000" defaultValue={listing?.minimum ?? item.wholesale_min} required/></label>
      <label>Individual price (BDT)<input name="retail" type="number" min="0" step=".01" defaultValue={listing ? listing.retail_price ?? '' : item.price}/></label>
      <label className="staff-wide">Product details<textarea name="description" maxLength={2000} defaultValue={listing?.description ?? ''}/></label>
      <label className="staff-wide">Photo URLs (one HTTPS URL per line)<textarea name="images" defaultValue={listing?.image_urls?.join('\n') ?? ''}/></label>
      <label className="staff-check"><input name="published" type="checkbox" defaultChecked={listing?.published ?? false}/> Publish this variant</label>
      <button className="staff-action" disabled={busy}>Save listing</button>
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
      <p>Delivery {money(order.delivery_fee)}{order.invoice_id && ' · Inventory sale and COD payment recorded'}</p>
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
  const [session, setSession] = useState(undefined);
  const [companies, setCompanies] = useState([]);
  const [company, setCompany] = useState('');
  const [data, setData] = useState(null);
  const [orders, setOrders] = useState([]);
  const [tab, setTab] = useState('Orders');
  const [filter, setFilter] = useState('');
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const role = companies.find(row => row.company_id === company)?.role;
  const canManage = role === 'admin' || role === 'manager';

  useEffect(() => {
    if (!db) return;
    const { data } = db.auth.onAuthStateChange((_, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);
  const userId = session?.user.id;
  useEffect(() => {
    if (!userId) return;
    let current = true;
    db.from('ce_members').select('company_id,role,ce_companies(name)').eq('user_id',userId)
      .in('role',['admin','manager','sales']).then(result => {
        if (!current) return;
        if (result.error) setMessage(result.error.message);
        else { setCompanies(result.data); setCompany(result.data[0]?.company_id || ''); }
      });
    return () => { current = false; };
  }, [userId]);

  useEffect(() => {
    if (!company || !userId) return;
    let current = true;
    Promise.all([
      ...['ce_shop_catalogue','ce_items','ce_locations','ce_balances'].map(table => allRows(table,company, table === 'ce_balances' ? 'item_id' : 'id')),
      db.rpc('ce_shop_admin_settings', { c: company }),
    ]).then(([catalogue, items, locations, balances, settings]) => {
      if (settings.error) throw settings.error;
      if (current) setData({ company, catalogue, items, locations, balances, settings: settings.data });
    }).catch(error => { if (current) setMessage(error.message); });
    return () => { current = false; };
  }, [company, revision, userId]);

  useEffect(() => {
    if (!company || !userId) return;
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
  }, [company, filter, offset, revision, userId]);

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
      setMessage(error.code === '42501' && tab === 'Settings'
        ? 'This company needs storefront publishing authorization. Save the settings with Publish storefront unchecked.'
        : error.message);
    }
    finally { setBusy(false); }
  }

  const stock = new Map(data?.balances.filter(row => row.location_id === data.settings?.location_id).map(row => [row.item_id,row.qty]));
  return <main className="staff">
    <header className="staff-header"><div><p>HOOR FASHION WHOLESALE</p><h1>Store administration</h1></div><div><a href="/shop">View storefront</a>{session && <button className="staff-secondary" onClick={async () => {
      const result = await db.auth.signOut();
      if (result.error) { setMessage(result.error.message); return; }
      setCompany(''); setCompanies([]); setData(null); setOrders([]); setMessage('');
    }}>Sign out</button>}</div></header>
    {message && <Result>{message}</Result>}
    {!db ? <Result>Store service is unavailable.</Result> : session === undefined ? <Result>Loading…</Result> : !session ?
      <section className="staff-login"><h2>Staff sign-in</h2><form onSubmit={event => submit(event, form => db.auth.signInWithPassword({ email: form.get('email'), password: form.get('password') }))}>
        <label>Email<input name="email" type="email" autoComplete="username" required/></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required/></label>
        <button className="staff-action" disabled={busy}>Sign in</button>
      </form></section> :
      <>
        <div className="staff-toolbar"><label>Company<select value={company} onChange={event => {
          setCompany(event.target.value); setOrders([]); setData(null); setOffset(0); setFilter(''); setTab('Orders');
        }}><option value="">Select company</option>{companies.map(row =>
          <option key={row.company_id} value={row.company_id}>{row.ce_companies?.name || row.company_id}</option>)
        }</select></label><a href="/company">Company setup</a><a href="/operations">Purchases, stock and sales invoices</a></div>
        {company && data?.company === company && <>
          <nav className="staff-tabs" aria-label="Store administration">
            {['Orders','Manual order','Inventory',...(canManage ? ['Catalog','Settings'] : [])].map(item =>
              <button key={item} className="staff-secondary" aria-pressed={item===tab} onClick={() => setTab(item)}>{item}</button>)}
          </nav>
          <section className="staff-panel" key={company + tab}>
            <h2>{tab}</h2>
            {tab==='Orders' && <OrderList orders={orders} submit={submit} busy={busy} company={company} offset={offset} setOffset={setOffset} filter={filter} setFilter={setFilter}/>}
            {tab==='Manual order' && <ManualOrder company={company} catalogue={data.catalogue} stock={stock} settings={data.settings} submit={submit} busy={busy} done={() => { setTab('Orders'); setOffset(0); setFilter(''); }}/>}
            {tab==='Inventory' && <><p>Dispatch warehouse: {data.locations.find(row => row.id === data.settings?.location_id)?.name ?? 'Choose in Settings'}</p>
              <div className="staff-scroll"><table><thead><tr><th>SKU</th><th>Variant</th><th>Available</th><th>Storefront</th></tr></thead><tbody>
                {data.items.map(item => <tr key={item.id}><td>{item.sku}</td><td>{formatTitle(item)}</td><td>{stock.get(item.id) ?? 0}</td><td>{data.catalogue.some(listing => listing.item_id===item.id && listing.published) ? 'Published' : 'Hidden'}</td></tr>)}
              </tbody></table></div><p><a href="/operations">Receive stock, transfer inventory or process a return</a></p></>}
            {canManage && tab==='Catalog' && <Listings items={data.items} catalogue={data.catalogue} company={company} stock={stock} submit={submit} busy={busy}/>}
            {canManage && tab==='Settings' && <Settings key={JSON.stringify(data.settings)} company={company} locations={data.locations} settings={data.settings} submit={submit} busy={busy}/>}
          </section>
        </>}
      </>}
  </main>;
}
