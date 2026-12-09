'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { money, photos, priceRange, productGroups } from './catalogue';
import Checkout, { taka } from '../store/checkout';
import './shop.css';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const inviteHash = typeof window === 'undefined' ? '' : window.location.hash;
const inviteType = new URLSearchParams(inviteHash.slice(1)).get('type');
const db = url && key ? createClient(url, key) : null;
const baseFields = 'id,company_id,name,category,size,colour,price,minimum';
const departments = ['All', 'Women', 'Men'];

async function publishedCatalogue(companyId) {
  const all = [];
  let fields = baseFields + ',department,retail_price,description,image_urls,provisional_price';
  for (let start = 0; ; start += 500) {
    const fetchPage = () => {
      const query = db.from('ce_shop_catalogue').select(fields).eq('published', true);
      if (companyId) query.eq('company_id', companyId);
      return query.order('id').range(start, start + 499);
    };
    let result = await fetchPage();
    if (start === 0 && result.error?.code === '42703') {
      fields = baseFields;
      result = await fetchPage();
    }
    if (result.error) throw result.error;
    all.push(...result.data);
    if (result.data.length < 500) return all;
  }
}

function Icon({ name }) {
  const drawings = {
    search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></>,
    heart: <path d="M20.8 8.4c0 4.3-8.8 9.6-8.8 9.6s-8.8-5.3-8.8-9.6a4.6 4.6 0 0 1 8.8-2 4.6 4.6 0 0 1 8.8 2Z"/>,
    bag: <><path d="M5 8h14l2 12H3L5 8Z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/></>,
    account: <><circle cx="12" cy="7" r="3"/><path d="M5 20v-2a7 7 0 0 1 14 0v2"/></>,
    arrow: <path d="M4 12h15m-6-6 6 6-6 6"/>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">{drawings[name]}</svg>;
}

function Picture({ src, alt, priority = false }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <div className="hoor-no-photo">Photo unavailable</div>;
  return <img src={src} alt={alt} loading={priority ? 'eager' : 'lazy'} onError={() => setFailed(true)}/>;
}

function Prices({ wholesale, retail, retailFirst }) {
  return <div className={'hoor-prices' + (retailFirst ? ' retail-first' : '')}>
    <div><small>Wholesale / pc</small><strong>{wholesale}</strong></div>
    <div><small>Individual / pc</small><strong>{retail}</strong></div>
  </div>;
}

function ProductDetails({ product, retailFirst, add, close, settings }) {
  const [variantId, setVariantId] = useState(product.variants[0].id);
  const [photo, setPhoto] = useState(0);
  const variant = product.variants.find(row => row.id === variantId);
  const mode = retailFirst ? 'retail' : 'wholesale';
  const min = retailFirst ? 1 : variant.minimum;
  const available = settings?.stock?.[variant.id] || 0;
  const orderable = settings?.cod_enabled || settings?.whatsapp;
  const gallery = [...new Set([...photos(variant), ...product.variants.flatMap(photos)])];
  return <div className="hoor-details">
    <div>
      <div className="hoor-detail-photo"><Picture key={gallery[photo]} src={gallery[photo]} alt={variant.name}/></div>
      {gallery.length > 1 && <div className="hoor-thumbs">{gallery.map((src, index) =>
        <button key={src} aria-label={'Photo ' + (index + 1)} aria-pressed={photo === index} onClick={() => setPhoto(index)}>
          <Picture src={src} alt=""/>
        </button>)}</div>}
    </div>
    <div>
      <p className="hoor-eyebrow">{product.department} {product.department && ' / '} {product.category}</p>
      <h2 id="product-title">{product.name}</h2>
      {variant.description && <p>{variant.description}</p>}
      <Prices wholesale={money(variant.price)} retail={money(variant.retail_price)} retailFirst={retailFirst}/>
      {variant.provisional_price && <p className="hoor-note">Provisional pricing</p>}
      <label htmlFor="hoor-variant">Size and colour</label>
      <select id="hoor-variant" value={variantId} onChange={event => { setVariantId(event.target.value); setPhoto(0); }}>
        {product.variants.map((row, index) => <option key={row.id} value={row.id}>
          {[row.colour, row.size].filter(Boolean).join(' / ') || 'Standard'}{product.variants.some(other => other.id !== row.id && other.colour === row.colour && other.size === row.size) ? ' (' + (index + 1) + ')' : ''}
        </option>)}
      </select>
      <p>Wholesale minimum: {variant.minimum} pieces for this variant</p>
      {orderable ?
        <><p>{available ? available + ' pieces available' : 'Out of stock'}</p>
          <button className="hoor-primary" type="button" disabled={available < min || (retailFirst && variant.retail_price == null)}
            onClick={() => { close(); add(variant, mode); }}>Add {min} to bag <Icon name="arrow"/></button></> :
        <p className="hoor-note">Ordering is currently closed.</p>}
    </div>
  </div>;
}

function Dialog({ children, close, title, drawer = false }) {
  return <dialog className={drawer ? 'hoor-dialog hoor-drawer' : 'hoor-dialog'} aria-labelledby={title}
    ref={node => { if (node && !node.open) node.showModal(); }}
    onCancel={event => { event.preventDefault(); close(); }}
    onClick={event => { if (event.target === event.currentTarget) close(); }}>
    <div className="hoor-dialog-body">
      <button className="hoor-close" aria-label="Close" onClick={close}>×</button>
      {children}
    </div>
  </dialog>;
}

export default function Shop() {
  const [rows, setRows] = useState(null);
  const [catalogueError, setCatalogueError] = useState(false);
  const [department, setDepartment] = useState('All');
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('featured');
  const [retail, setRetail] = useState(false);
  const [saved, setSaved] = useState([]);
  const [savedOnly, setSavedOnly] = useState(false);
  const [basket, setBasket] = useState({});
  const [hydrated, setHydrated] = useState(false);
  const [selected, setSelected] = useState(null);
  const [basketOpen, setBasketOpen] = useState(false);
  const [settings, setSettings] = useState(null);
  const [receipt, setReceipt] = useState(null);

  useEffect(() => {
    if (inviteType === 'invite' || inviteType === 'recovery') {
      window.location.replace('/trade?setup-password=1' + inviteHash);
      return;
    }
    try {
      const storedBasket = JSON.parse(localStorage.getItem('hoor-order-basket') || '{}');
      const storedSaved = JSON.parse(localStorage.getItem('hoor-wishlist') || '[]');
      if (storedBasket && typeof storedBasket === 'object' && !Array.isArray(storedBasket)) setBasket(storedBasket);
      if (Array.isArray(storedSaved)) setSaved(storedSaved);
    } catch {}
    setHydrated(true);
    if (!db) { setRows([]); return; }
    let mounted = true;
    (async () => {
      const shop = await db.rpc('ce_shop_public');
      if (shop.error) throw shop.error;
      const data = shop.data ? await publishedCatalogue(shop.data.company_id) : [];
      if (mounted) {
        setRows(data);
        setSettings(shop.data);
      }
    })().catch(() => {
      if (mounted) { setCatalogueError(true); setRows([]); }
    });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem('hoor-order-basket', JSON.stringify(basket));
      localStorage.setItem('hoor-wishlist', JSON.stringify(saved));
    } catch {}
  }, [basket, saved, hydrated]);

  const products = productGroups(rows || []);
  const isSaved = product => product.variants.some(row => saved.includes(row.id));
  const departmentProducts = products.filter(product => department === 'All' || product.department === department || product.department === 'Unisex');
  const categories = [...new Set(departmentProducts.map(product => product.category))].sort();
  const categoryCards = categories.map(name => {
    const styles = departmentProducts.filter(product => product.category === name);
    return { name, count: styles.length, image: styles.flatMap(photos)[0] };
  });
  const term = search.trim().toLowerCase();
  const shown = departmentProducts.filter(product =>
    (!category || product.category === category) &&
    (!savedOnly || isSaved(product)) &&
    product.variants.some(row => [row.name, row.category, row.department, row.colour, row.size, row.description]
      .join(' ').toLowerCase().includes(term))
  );
  const sortPrice = product => Math.min(...product.variants.map(row => Number((retail ? row.retail_price : row.price) ?? Infinity)));
  if (sort !== 'featured') shown.sort((a, b) => {
    const first = sortPrice(a), second = sortPrice(b);
    if (first === second) return 0;
    if (!Number.isFinite(first)) return 1;
    if (!Number.isFinite(second)) return -1;
    return sort === 'low' ? first - second : second - first;
  });
  const brand = settings?.brand || 'Hoor Fashion';
  const lines = (rows || []).filter(row => basket[row.id]?.quantity > 0).map(row => {
    const { mode, quantity } = basket[row.id];
    return { ...row, mode, quantity, min: mode === 'retail' ? 1 : row.minimum,
      max: Math.min(settings?.stock?.[row.id] || 0, 10000), unit: mode === 'retail' ? row.retail_price : row.price };
  });
  const total = lines.reduce((sum, row) => sum + Number(row.unit) * row.quantity, 0);
  const validBasket = lines.length > 0 && lines.every(row => row.quantity >= row.min && row.quantity <= row.max && row.unit != null);

  function browse(value) {
    setDepartment(value);
    setCategory('');
    setSavedOnly(false);
    setSearch('');
  }

  function toggleSaved(product) {
    setSaved(current => product.variants.some(row => current.includes(row.id))
      ? current.filter(id => !product.variants.some(row => row.id === id))
      : [...current, product.variants[0].id]);
  }

  function add(row, mode) {
    const minimum = mode === 'retail' ? 1 : row.minimum;
    const available = Math.min(settings.stock[row.id], 10000);
    setBasket(current => ({
      ...current, [row.id]: {
        mode, quantity: Math.min(available, (current[row.id]?.mode === mode ? current[row.id].quantity : 0) + minimum),
      },
    }));
    setReceipt(null);
    setBasketOpen(true);
  }

  async function refreshStock() {
    if (!db) return;
    const result = await db.rpc('ce_shop_public');
    if (result.error) return;
    setSettings(result.data);
    if (result.data) {
      try { setRows(await publishedCatalogue(result.data.company_id)); }
      catch { setCatalogueError(true); }
    }
  }

  return <main className="hoor">
    <div className="hoor-top">{settings ? settings.announcement : 'Wholesale clothing for retailers across Bangladesh'}</div>
    <header className="hoor-header">
      <a href="#collection" className="hoor-header-search" aria-label="Search collection" onClick={() => document.getElementById('hoor-search')?.focus()}><Icon name="search"/><span>Search collection</span></a>
      <a className="hoor-logo" href="/shop"><span>{brand.toUpperCase()}</span><small>WHOLESALE</small></a>
      <div className="hoor-tools">
        <a href="/trade" aria-label="Store admin"><Icon name="account"/></a>
        <a href="#collection" aria-label={savedOnly ? 'Show all products' : 'Show wishlist'} aria-current={savedOnly ? 'true' : undefined} onClick={() => { browse('All'); setSavedOnly(!savedOnly); }}><Icon name="heart"/></a>
        <button aria-label={`Shopping bag, ${lines.length} variants`} onClick={() => setBasketOpen(true)}><Icon name="bag"/><span>{lines.length}</span></button>
      </div>
    </header>
    <nav className="hoor-nav" aria-label="Shop navigation">
      <a href="#collection" onClick={() => browse('All')}>Shop all</a>
      <a href="#collection" onClick={() => browse('Women')}>Women</a>
      <a href="#collection" onClick={() => browse('Men')}>Men</a>
      <a href="#how-to-order">How to order</a>
    </nav>

    <div className="hoor-hero">
      <div className="hoor-hero-copy">
        <p className="hoor-eyebrow">WOMEN’S & MEN’S CLOTHING</p>
        <h1>{settings?.headline || <>Stock your next<br/>collection.</>}</h1>
        <p>{settings ? settings.intro : 'Explore lawn, chiffon and embroidered collections for your store. Compare wholesale and individual prices by design.'}</p>
        <a className="hoor-primary" href="#collection" onClick={() => browse('All')}>Shop wholesale <Icon name="arrow"/></a>
      </div>
      <img src={settings?.hero_url || "/hoor/collection.webp"} alt="Hoor Fashion collection lookbook" fetchPriority="high"/>
    </div>

    <div className="hoor-trade-strip">
      <span>Wholesale price per piece</span><span>Browse by design and colour</span><span>Cash on delivery and WhatsApp</span>
    </div>

    <section className="hoor-collection" id="collection" aria-label="Clothing catalogue">
      <div className="hoor-collection-head">
        <div><p className="hoor-eyebrow">WHOLESALE CATALOGUE</p><h2>{savedOnly ? 'Your wishlist' : 'Shop the collection'}</h2></div>
        <div className="hoor-switch" aria-label="Price display">
          <button aria-pressed={!retail} onClick={() => setRetail(false)}>Wholesale</button>
          <button aria-pressed={retail} onClick={() => setRetail(true)}>Individual</button>
        </div>
      </div>
      {rows === null && <p role="status">Loading catalogue…</p>}
      {rows !== null && !settings && <p className="hoor-note">{catalogueError ? 'The catalogue is temporarily unavailable.' : 'The catalogue is currently closed.'}</p>}
      {!savedOnly && categoryCards.length > 0 && <div className="hoor-category-grid" aria-label="Shop by category">
        {categoryCards.map(card => <button key={card.name} type="button" aria-pressed={category === card.name}
          onClick={() => setCategory(current => current === card.name ? '' : card.name)}>
          <Picture src={card.image} alt=""/>
          <span><strong>{card.name}</strong><small>{card.count} {card.count === 1 ? 'design' : 'designs'}</small></span>
        </button>)}
      </div>}
      <div className="hoor-filters">
        <div className="hoor-tabs" aria-label="Departments">{departments.map(value =>
          <button key={value} aria-pressed={department === value} onClick={() => browse(value)}>{value === 'All' ? 'All styles' : value}</button>
        )}</div>
        <div className="hoor-inputs">
          <input id="hoor-search" type="search" placeholder="Search styles" aria-label="Search styles" value={search} onChange={event => setSearch(event.target.value)}/>
          <select aria-label="Category" value={category} onChange={event => setCategory(event.target.value)}>
            <option value="">All categories</option>{categories.map(value => <option key={value}>{value}</option>)}
          </select>
          <select aria-label="Sort styles" value={sort} onChange={event => setSort(event.target.value)}>
            <option value="featured">Featured</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option>
          </select>
        </div>
      </div>
      {settings && shown.length === 0 && <p role="status">No matching styles.</p>}
      <div className="hoor-grid">{shown.map(product => {
        const src = product.variants.flatMap(photos)[0];
        const minimum = Math.min(...product.variants.map(row => row.minimum));
        return <article key={product.key}>
          <div className="hoor-card-media">
            <button className="hoor-card-image" aria-label={'View ' + product.name} onClick={() => setSelected(product)}>
              <Picture key={src} src={src} alt={product.name}/>
            </button>
            <span className="hoor-moq">Min. {minimum} pcs</span>
            <button className="hoor-save" aria-label={isSaved(product) ? 'Remove ' + product.name + ' from wishlist' : 'Save ' + product.name} aria-pressed={isSaved(product)} onClick={() => toggleSaved(product)}><Icon name="heart"/></button>
          </div>
          <p className="hoor-eyebrow">{[product.department, product.category].filter(Boolean).join(' / ')}</p>
          <h3><button onClick={() => setSelected(product)}>{product.name}</button></h3>
          <Prices wholesale={priceRange(product.variants, 'price')} retail={priceRange(product.variants, 'retail_price')} retailFirst={retail}/>
          {product.variants.some(row => row.provisional_price) && <p className="hoor-price-note">Provisional pricing</p>}
          <button className="hoor-view" onClick={() => setSelected(product)}>View details <Icon name="arrow"/></button>
        </article>;
      })}</div>
    </section>

    <section id="how-to-order" className="hoor-guide">
      <div><p className="hoor-eyebrow">FOR RETAILERS</p><h2>How to order wholesale</h2></div>
      <ol><li>Choose a style, size and colour.</li><li>Meet the minimum quantity for each wholesale variant.</li><li>Enter your address and order with COD or WhatsApp when available.</li></ol>
      <a className="hoor-primary" href="#collection">Shop wholesale <Icon name="arrow"/></a>
    </section>
    <footer className="hoor-footer"><a className="hoor-logo" href="/shop"><span>{brand.toUpperCase()}</span><small>WHOLESALE</small></a><a href="#collection">Collections</a><a href="/trade">Store admin</a></footer>

    {selected && <Dialog title="product-title" close={() => setSelected(null)}>
      <ProductDetails product={selected} retailFirst={retail} settings={settings} add={add} close={() => setSelected(null)}/>
    </Dialog>}
    {basketOpen && <Dialog title="basket-title" drawer close={() => setBasketOpen(false)}>
      <h2 id="basket-title" lang="bn">আপনার শপিং ব্যাগ</h2>
      {receipt && <div className="hoor-note" role="status" lang="bn">
        অর্ডার গ্রহণ করা হয়েছে। নিশ্চিত করতে আমাদের টিম যোগাযোগ করবে।
        <p>অর্ডার নম্বর: <strong>{receipt.id.slice(0, 8).toUpperCase()}</strong> · সর্বমোট {taka(Number(receipt.subtotal) + Number(receipt.delivery_fee))}</p>
      </div>}
      {!receipt && lines.length === 0 && <p lang="bn">আপনার ব্যাগ খালি।</p>}
      {lines.map(row => <div key={row.id} className="hoor-basket-line">
        <strong>{row.name}</strong>
        <p>{[row.colour, row.size].filter(Boolean).join(' / ')} · {money(row.unit)} / pc · {row.mode === 'retail' ? 'Individual' : 'Wholesale'}</p>
        <label htmlFor={'qty-' + row.id}>Pieces (min. {row.min}, available {row.max})</label>
        <input id={'qty-' + row.id} type="number" min={row.min} max={Math.max(row.min, row.max)} step="1" key={row.quantity}
          defaultValue={row.quantity} onBlur={event => {
            const quantity = Math.max(row.min, Math.min(row.max, Math.floor(Number(event.target.value) || row.min)));
            event.target.value = quantity;
            setBasket(current => ({ ...current, [row.id]: { mode: row.mode, quantity } }));
          }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}/>
        <button className="hoor-remove" onClick={() => setBasket(current => {
          const next = { ...current };
          delete next[row.id];
          return next;
        })}>Remove</button>
      </div>)}
      {lines.length > 0 && !validBasket && <p role="status" lang="bn">স্টক বা দাম পরিবর্তন হয়েছে। ব্যাগের পরিমাণ ও পণ্য যাচাই করুন।</p>}
      {validBasket && settings && (settings.cod_enabled || settings.whatsapp) &&
        <Checkout db={db} settings={settings} lines={lines} subtotal={total} refresh={refreshStock} complete={data => {
          setReceipt(data);
          setBasket({});
          refreshStock();
        }}/>}
    </Dialog>}
  </main>;
}
