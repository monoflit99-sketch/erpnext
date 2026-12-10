'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';
import { money, photos, priceRange, productGroups } from './catalogue';
import Account from './account';
import Checkout, { taka } from '../store/checkout';
import './shop.css';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const db = url && key ? createClient(url, key) : null;
const baseFields = 'id,company_id,name,category,size,colour,price,minimum';
const navigation = [
  ['Home', '/'], ['Shop', '/shop'], ['Collections', '/collections'], ['Wholesale', '/wholesale'],
];
const covers = {
  'Signature Lawn': '/hoor/catalogue/zellbury-3016-front.webp',
  'Executive Collections': '/hoor/catalogue/elanora-03-front.webp',
  'Luxury Chiffon': '/hoor/catalogue/sahil-01-front.webp',
  'Festive Embroidered': '/hoor/catalogue/ruhay-sukhan-03-front.webp',
  'Printed Collections': '/hoor/catalogue/raya-05-front.webp',
};

async function publishedCatalogue(companyId) {
  const all = [];
  let fields = baseFields + ',department,retail_price,description,image_urls,provisional_price,created_at';
  for (let start = 0; ; start += 500) {
    const fetchPage = () => {
      const query = db.from('ce_shop_catalogue').select(fields).eq('published', true);
      if (companyId) query.eq('company_id', companyId);
      return query.order('id').range(start, start + 499);
    };
    let result = await fetchPage();
    if (start === 0 && result.error?.code === '42703') {
      fields = fields.replace(',created_at', '');
      result = await fetchPage();
      if (result.error?.code === '42703') fields = baseFields;
      result = await fetchPage();
    }
    if (result.error) throw result.error;
    all.push(...result.data);
    if (result.data.length < 500) return all;
  }
}

function Icon({ name }) {
  const drawings = {
    menu: <path d="M3 6h18M3 12h18M3 18h12"/>,
    search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></>,
    heart: <path d="M20.8 8.4c0 4.3-8.8 9.6-8.8 9.6s-8.8-5.3-8.8-9.6a4.6 4.6 0 0 1 8.8-2 4.6 4.6 0 0 1 8.8 2Z"/>,
    bag: <><path d="M5 8h14l2 12H3L5 8Z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/></>,
    account: <><circle cx="12" cy="7" r="3"/><path d="M5 20v-2a7 7 0 0 1 14 0v2"/></>,
    arrow: <path d="M4 12h15m-6-6 6 6-6 6"/>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">{drawings[name]}</svg>;
}

function Picture({ src, alt, priority = false }) {
  const [failedSrc, setFailedSrc] = useState(null);
  if (!src || failedSrc === src) return <div className="hoor-no-photo">Photo unavailable</div>;
  return <img src={src} alt={alt} loading={priority ? 'eager' : 'lazy'} onError={() => setFailedSrc(src)}/>;
}

function BulkOrder({ variants, stock, addMany }) {
  const [quantities, setQuantities] = useState({});
  const rows = variants.map(row => ({
    row,
    quantity: quantities[row.id] || 0,
    available: Math.min(stock?.[row.id] || 0, 10000),
  }));
  const selected = rows.filter(entry => entry.quantity !== 0);
  const valid = selected.length > 0 && selected.every(({ row, quantity, available }) =>
    Number.isInteger(quantity) && quantity >= row.minimum && quantity <= available && row.price != null);
  const total = selected.reduce((sum, { row, quantity }) => sum + quantity * Number(row.price), 0);

  return <details className="hoor-product-description hoor-bulk">
    <summary>Bulk order multiple variants</summary>
    <div className="hoor-bulk-rows">{rows.map(({ row, quantity, available }) => <label key={row.id}>
      <span><strong>{[row.colour, row.size].filter(Boolean).join(' / ') || 'Standard'}</strong>
        <small>{money(row.price)} / pc · Min. {row.minimum} · {available} available</small></span>
      <input type="number" min="0" max={available} step="1" disabled={available < row.minimum || row.price == null}
        value={quantity} onChange={event => setQuantities(current => ({ ...current, [row.id]: Number(event.target.value) }))}/>
    </label>)}</div>
    <p aria-live="polite">Subtotal <strong>{money(total)}</strong></p>
    {selected.length > 0 && !valid && <p>Check the minimum and availability for each selected variant.</p>}
    <button className="hoor-primary" disabled={!valid} onClick={() => { addMany(selected); setQuantities({}); }}>Add selected variants to bag</button>
  </details>;
}

function ProductDetails({ titleId = 'product-title', product, retailFirst, setRetail, add, addMany, settings, saved, toggleSaved }) {
  const Heading = titleId === 'product-title' ? 'h1' : 'h2';
  const [variantId, setVariantId] = useState(product.variants[0].id);
  const [photo, setPhoto] = useState(0);
  const swipeStart = useRef(null);
  const [zoom, setZoom] = useState(false);
  const [quantity, setQuantity] = useState(null);
  const variant = product.variants.find(row => row.id === variantId) || product.variants[0];
  const mode = retailFirst ? 'retail' : 'wholesale';
  const min = retailFirst ? 1 : variant.minimum;
  const available = Math.min(settings?.stock?.[variant.id] || 0, 10000);
  const orderable = settings?.cod_enabled || settings?.whatsapp;
  const unit = retailFirst ? variant.retail_price : variant.price;
  const gallery = [...new Set([...photos(variant), ...product.variants.flatMap(photos)])];
  const count = quantity ?? min;
  const canAdd = orderable && unit != null && count >= min && count <= available && Number.isInteger(count);
  return <div className="hoor-details">
    <div className="hoor-gallery" onTouchStart={event => { swipeStart.current = event.touches[0].clientX; }} onTouchEnd={event => {
      if (swipeStart.current === null || gallery.length < 2) return;
      const delta = event.changedTouches[0].clientX - swipeStart.current;
      swipeStart.current = null;
      if (Math.abs(delta) > 45) setPhoto(current => Math.max(0, Math.min(gallery.length - 1, current + (delta < 0 ? 1 : -1))));
    }}>
      <button type="button" className="hoor-detail-photo" aria-label="Enlarge product photo" disabled={!gallery.length} onClick={() => setZoom(true)}>
        <Picture key={gallery[photo]} src={gallery[photo]} alt={variant.name} priority/>
        {!!gallery.length && <span><Icon name="search"/></span>}
      </button>
      {gallery.length > 1 && <div className="hoor-thumbs">{gallery.map((src, index) =>
        <button key={src} aria-label={'Photo ' + (index + 1)} aria-pressed={photo === index} onClick={() => setPhoto(index)}>
          <Picture src={src} alt=""/>
        </button>)}</div>}
    </div>
    <div className="hoor-buy-box">
      <p className="hoor-eyebrow">{product.category}</p>
      <Heading id={titleId}>{product.name}</Heading>
      <div className="hoor-product-price"><strong>{money(unit)}</strong><span>{retailFirst ? 'Individual' : 'Wholesale'} / pc</span></div>
      {variant.provisional_price && <p className="hoor-price-note">Provisional pricing</p>}
      <PriceSwitch retail={retailFirst} setRetail={value => { setRetail(value); setQuantity(null); }}/>
      {product.variants.length > 1 ? <>
        <label htmlFor="hoor-variant">Size and colour</label>
        <select id="hoor-variant" value={variant.id} onChange={event => { setVariantId(event.target.value); setPhoto(0); setQuantity(null); }}>
          {product.variants.map((row,index) => <option key={row.id} value={row.id}>
            {[row.colour, row.size].filter(Boolean).join(' / ') || 'Standard'}{product.variants.some(other => other.id !== row.id && other.colour === row.colour && other.size === row.size) ? ' (' + (index + 1) + ')' : ''}
          </option>)}
        </select>
      </> : <p className="hoor-variant-display">{[variant.colour, variant.size].filter(Boolean).join(' / ')}</p>}
      {orderable ? <>
        <p className="hoor-availability">{available ? available + ' pieces available' : 'Out of stock'}{!retailFirst && ' · Wholesale minimum ' + min}</p>
        {available >= min && unit != null && <label className="hoor-quantity">Quantity
          <input type="number" min={min} max={available} step="1" value={quantity ?? min}
            onChange={event => setQuantity(event.target.value === '' ? '' : Number(event.target.value))}/>
        </label>}
      </> : <p className="hoor-note">Ordering is currently closed.</p>}
      <div className="hoor-buy-actions">
        {orderable && <button className="hoor-primary" type="button" disabled={!canAdd} onClick={() => add(variant, mode, count)}>
          Add to bag <Icon name="bag"/>
        </button>}
        <button className="hoor-secondary hoor-detail-save" type="button" aria-pressed={saved}
          aria-label={saved ? 'Remove from wishlist' : 'Save to wishlist'} onClick={toggleSaved}><Icon name="heart"/></button>
      </div>
      {!retailFirst && orderable && product.variants.length > 1 &&
        <BulkOrder variants={product.variants} stock={settings.stock} addMany={addMany}/>}
      {settings && <details className="hoor-product-description"><summary>Delivery and ordering</summary>
        <p>Inside Dhaka city {money(settings.dhaka_fee)} · Outside Dhaka city {money(settings.outside_fee)}.</p>
      </details>}
      {variant.description && <details className="hoor-product-description" open><summary>Product details</summary><p>{variant.description}</p></details>}
    </div>
    {zoom && <Dialog title="product-image-title" close={() => setZoom(false)}>
      <h2 id="product-image-title" className="hoor-visually-hidden">{variant.name} photo</h2>
      <div className="hoor-zoom"><Picture src={gallery[photo]} alt={variant.name} priority/></div>
    </Dialog>}
  </div>;
}

function Dialog({ children, close, title, drawer = false, side = false }) {
  return <dialog className={drawer ? 'hoor-dialog hoor-drawer' + (side ? ' hoor-side' : '') : 'hoor-dialog'} aria-labelledby={title}
    ref={node => { if (node && !node.open) node.showModal(); }}
    onCancel={event => { event.preventDefault(); close(); }}
    onClick={event => { if (event.target === event.currentTarget) close(); }}>
    <div className="hoor-dialog-body">
      <button className="hoor-close" aria-label="Close" onClick={close}>×</button>
      {children}
    </div>
  </dialog>;
}

function PriceSwitch({ retail, setRetail }) {
  return <div className="hoor-switch" aria-label="Price display">
    <button aria-pressed={!retail} onClick={() => setRetail(false)}>Wholesale</button>
    <button aria-pressed={retail} onClick={() => setRetail(true)}>Individual</button>
  </div>;
}

function CollectionCards({ cards }) {
  return <div className="hoor-category-grid">
    {cards.map(card => <Link key={card.name} href={'/shop?category=' + encodeURIComponent(card.name)}>
      <Picture src={card.image} alt=""/>
      <span><strong>{card.name}</strong><small>{card.count} {card.count === 1 ? 'design' : 'designs'}</small></span>
      <Icon name="arrow"/>
    </Link>)}
  </div>;
}

function ProductGrid({ products, retail, isSaved, toggleSaved, stock, quickView }) {
  return <div className="hoor-grid">{products.map((product, index) => {
    const [src, alternate] = [...new Set(product.variants.flatMap(photos))];
    const href = '/product?id=' + encodeURIComponent(product.id);
    const minimum = Math.min(...product.variants.map(row => row.minimum));
    return <article key={product.key} style={{ '--entry-order': index % 8 }}>
      <div className="hoor-card-media">
        <a className="hoor-card-image" href={href} aria-label={'View ' + product.name}>
          <Picture key={src} src={src} alt={product.name}/>
          {alternate && <img className="hoor-alternate" src={alternate} alt="" loading="lazy"/>}
        </a>
        {!retail && <span className="hoor-moq">Min. {minimum} pcs</span>}
        <button className="hoor-save" aria-label={isSaved(product) ? 'Remove ' + product.name + ' from wishlist' : 'Save ' + product.name}
          aria-pressed={isSaved(product)} onClick={() => toggleSaved(product)}><Icon name="heart"/></button>
      </div>
      <div className="hoor-card-copy">
        {quickView && <button className="hoor-quick" onClick={() => quickView(product)}>Quick view</button>}
        <p className="hoor-eyebrow">{product.category}</p>
        <h3><a href={href}>{product.name}</a></h3>
        <p className="hoor-card-price"><strong>{priceRange(product.variants, retail ? 'retail_price' : 'price')}</strong>
          <span>{retail ? 'Individual' : 'Wholesale'} / pc</span></p>
        {[...new Set(product.variants.map(row => row.colour).filter(Boolean))].length > 0 &&
          <p className="hoor-card-variants">{[...new Set(product.variants.map(row => row.colour).filter(Boolean))].join(' / ')}</p>}
        {stock && !product.variants.some(row => Number(stock[row.id]) > 0) && <p className="hoor-card-variants">Out of stock</p>}
        {product.variants.some(row => row.provisional_price) && <p className="hoor-price-note">Provisional pricing</p>}
      </div>
    </article>;
  })}</div>;
}

export default function Storefront({ view }) {
  const pathname = usePathname();
  const [rows, setRows] = useState(null);
  const [catalogueError, setCatalogueError] = useState(false);
  const [department, setDepartment] = useState('All');
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('featured');
  const [filters, setFilters] = useState({});
  const [filterOpen, setFilterOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [lookup, setLookup] = useState('');
  const [recentSearches, setRecentSearches] = useState([]);
  const [recentlyViewed, setRecentlyViewed] = useState([]);
  const [quick, setQuick] = useState(null);
  const [retail, setRetail] = useState(false);
  const [saved, setSaved] = useState([]);
  const savedOnly = view === 'saved';
  const [menuOpen, setMenuOpen] = useState(false);
  const [productId, setProductId] = useState('');
  const [limit, setLimit] = useState(16);
  const [basket, setBasket] = useState({});
  const [hydrated, setHydrated] = useState(false);
  const [basketOpen, setBasketOpen] = useState(false);
  const [settings, setSettings] = useState(null);
  const [receipt, setReceipt] = useState(null);

  useEffect(() => {
    const inviteHash = window.location.hash;
    const inviteType = new URLSearchParams(inviteHash.slice(1)).get('type');
    if (view !== 'account' && (inviteType === 'invite' || inviteType === 'recovery')) {
      window.location.replace('/trade?setup-password=1' + inviteHash);
      return;
    }
    try {
      const searches = JSON.parse(localStorage.getItem('hoor-recent-searches') || '[]');
      const viewed = JSON.parse(localStorage.getItem('hoor-recent-products') || '[]');
      if (Array.isArray(searches)) setRecentSearches(searches.filter(value => typeof value === 'string'));
      if (Array.isArray(viewed)) setRecentlyViewed(viewed.filter(value => typeof value === 'string'));
      setRetail(localStorage.getItem('hoor-price-display') === 'retail');
      const storedBasket = JSON.parse(localStorage.getItem('hoor-order-basket') || '{}');
      const storedSaved = JSON.parse(localStorage.getItem('hoor-wishlist') || '[]');
      if (storedBasket && typeof storedBasket === 'object' && !Array.isArray(storedBasket)) setBasket(Object.fromEntries(Object.entries(storedBasket).filter(([id, item]) => item && ['retail','wholesale'].includes(item.mode) && Number.isInteger(item.quantity) && item.quantity > 0 && item.quantity <= 10000)));
      if (Array.isArray(storedSaved)) setSaved(storedSaved);
    } catch {}
    setHydrated(true);
    if (!db) { setRows([]); return; }
    let mounted = true;
    (async () => {
      const shop = await db.rpc('ce_shop_public');
      if (shop.error) throw shop.error;
      const data = shop.data?.company_id ? await publishedCatalogue(shop.data.company_id) : [];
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
      localStorage.setItem('hoor-price-display', retail ? 'retail' : 'wholesale');
    } catch {}
  }, [basket, saved, hydrated, retail]);

  useEffect(() => {
    function applyLocation() {
      const query = new URLSearchParams(window.location.search);
      setCategory(query.get('category') || '');
      setDepartment(query.get('department') || 'All');
      setSearch(query.get('q') || '');
      setProductId(query.get('id') || '');
      setSort(['new', 'low', 'high'].includes(query.get('sort')) ? query.get('sort') : 'featured');
      setLimit(16);
    }
    applyLocation();
    window.addEventListener('popstate', applyLocation);
    return () => window.removeEventListener('popstate', applyLocation);
  }, [view, pathname]);

  const products = productGroups(rows || []);
  const isSaved = product => product.variants.some(row => saved.includes(row.id));
  const departmentProducts = products.filter(product => department === 'All' || product.department === department || product.department === 'Unisex');
  const categories = [...new Set(departmentProducts.map(product => product.category))].sort();
  const availableDepartments = [...new Set(products.map(product => product.department).filter(Boolean))].sort();
  const categoryCards = [...new Set(products.map(product => product.category))].sort().map(name => {
    const styles = products.filter(product => product.category === name);
    return { name, count: styles.length, image: styles.flatMap(style => style.variants.flatMap(photos))[0] };
  });
  useEffect(() => {
    if (view !== 'product' || !productId) return;
    setRecentlyViewed(current => {
      const next = [productId, ...current.filter(id => id !== productId)].slice(0, 12);
      try { localStorage.setItem('hoor-recent-products', JSON.stringify(next)); } catch {}
      return next;
    });
  }, [view, productId]);

  const selected = products.find(product => product.variants.some(row => row.id === productId));
  const searchText = row => [row.name, row.category, row.department, row.colour, row.size, row.description].join(' ').toLowerCase();
  const term = search.trim().toLowerCase();
  const suggestions = lookup.trim() ? products.filter(product => product.variants.some(row => searchText(row).includes(lookup.trim().toLowerCase()))).slice(0, 5) : [];
  const sizes = [...new Set(departmentProducts.flatMap(product => product.variants.map(row => row.size)).filter(Boolean))].sort();
  const colours = [...new Set(departmentProducts.flatMap(product => product.variants.map(row => row.colour)).filter(Boolean))].sort();
  const activeFilters = Object.values(filters).filter(Boolean).length;
  const recentProducts = recentlyViewed.map(id => products.find(product => product.variants.some(row => row.id === id)))
    .filter(product => product && product.id !== selected?.id).filter((product, index, list) => list.indexOf(product) === index).slice(0, 4);
  const shown = departmentProducts.filter(product =>
    (!category || product.category === category) &&
    (!savedOnly || isSaved(product)) &&
    product.variants.some(row => {
      const unit = retail ? row.retail_price : row.price;
      return searchText(row).includes(term) &&
        (!filters.size || row.size === filters.size) &&
        (!filters.colour || row.colour === filters.colour) &&
        (!filters.stock || Number(settings?.stock?.[row.id]) >= (retail ? 1 : row.minimum)) &&
        (!filters.min || (unit != null && Number(unit) >= Number(filters.min))) &&
        (!filters.max || (unit != null && Number(unit) <= Number(filters.max)));
    })
  );
  const sortPrice = product => Math.min(...product.variants.map(row => Number((retail ? row.retail_price : row.price) ?? Infinity)));
  if (sort === 'new') shown.sort((a,b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  if (sort === 'low' || sort === 'high') shown.sort((a, b) => {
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
  const unavailableIds = rows === null ? [] : Object.keys(basket).filter(id => !rows.some(row => row.id === id));
  const validBasket = !catalogueError && lines.length > 0 && unavailableIds.length === 0 && lines.every(row => Number.isInteger(row.quantity) && ['retail','wholesale'].includes(row.mode) && row.quantity >= row.min && row.quantity <= row.max && row.unit != null && Number.isFinite(Number(row.unit)));

  function rememberSearch(value) {
    const term = value.trim();
    if (!term) return;
    const next = [term, ...recentSearches.filter(item => item !== term)].slice(0, 5);
    setRecentSearches(next);
    try { localStorage.setItem('hoor-recent-searches', JSON.stringify(next)); } catch {}
  }

  function filterBy(changes) {
    const next = { department, category, search, sort, ...changes };
    setDepartment(next.department);
    setCategory(next.category);
    setSearch(next.search);
    setSort(next.sort);
    setLimit(16);
    const query = new URLSearchParams();
    if (next.department !== 'All') query.set('department', next.department);
    if (next.category) query.set('category', next.category);
    if (next.sort !== 'featured') query.set('sort', next.sort);
    if (next.search) query.set('q', next.search);
    window.history.replaceState(null, '', window.location.pathname + (query.size ? '?' + query : '') + window.location.hash);
  }

  function toggleSaved(product) {
    setSaved(current => product.variants.some(row => current.includes(row.id))
      ? current.filter(id => !product.variants.some(row => row.id === id))
      : [...current, product.variants[0].id]);
  }

  function add(row, mode, quantity) {
    const available = Math.min(settings?.stock?.[row.id] || 0, 10000);
    const minimum = mode === 'retail' ? 1 : row.minimum;
    if (!['retail','wholesale'].includes(mode) || !Number.isInteger(quantity) || quantity < minimum || quantity > available || (mode === 'retail' ? row.retail_price : row.price) == null) return;
    setBasket(current => ({
      ...current, [row.id]: {
        mode, quantity: Math.min(available, (current[row.id]?.mode === mode ? current[row.id].quantity : 0) + quantity),
      },
    }));
    setReceipt(null);
    setBasketOpen(true);
  }

  function addMany(entries) {
    setBasket(current=>{const next={...current};for(const {row,quantity} of entries){const available=Math.min(settings?.stock?.[row.id]||0,10000);if(!Number.isInteger(quantity)||quantity<row.minimum||quantity>available||row.price==null)continue;next[row.id]={mode:'wholesale',quantity:Math.min(available,(next[row.id]?.mode==='wholesale'?next[row.id].quantity:0)+quantity)};}return next;});
    setReceipt(null);setBasketOpen(true);
  }

  async function refreshStock() {
    if (!db) return;
    const result = await db.rpc('ce_shop_public');
    if (result.error) { setCatalogueError(true); return; }
    setSettings(result.data);
    if (!result.data?.company_id) { setRows([]); setCatalogueError(false); }
    if (result.data?.company_id) {
      try { setRows(await publishedCatalogue(result.data.company_id)); setCatalogueError(false); }
      catch { setRows([]); setCatalogueError(true); }
    }
  }

  function reorder(orderLines) {
    if (!rows || !settings) return 'The catalogue is loading. Try again shortly.';
    const available = orderLines.filter(line => {
      const row = rows.find(item => item.id === line.catalogue_id);
      if (!row) return false;
      const retail = line.price_type === 'retail';
      return (retail ? row.retail_price != null : row.price != null) &&
        line.qty >= (retail ? 1 : row.minimum) && line.qty <= Math.min(settings.stock?.[row.id] || 0, 10000);
    });
    if (!available.length) return 'These quantities are currently unavailable. Browse the catalogue for current stock.';
    setBasket(current => {
      const next = { ...current };
      for (const line of available) {
        const existing = next[line.catalogue_id];
        const quantity = line.qty + (existing?.mode === line.price_type ? existing.quantity : 0);
        next[line.catalogue_id] = {
          mode: line.price_type,
          quantity: Math.min(settings.stock[line.catalogue_id], 10000, quantity),
        };
      }
      return next;
    });
    setBasketOpen(true);
    return available.length < orderLines.length ? 'Some variants are unavailable. Review the items added to your bag.' : 'Review current prices and delivery in your bag.';
  }

  const path = { home: '/', shop: '/shop', collections: '/collections', guide: '/wholesale' }[view];
  const title = savedOnly ? 'Your wishlist' : category || 'Shop all designs';
  const ready = rows !== null && settings;
  const catalogueStatus = rows === null ? 'Loading catalogue…' : catalogueError ? 'The catalogue is temporarily unavailable. Please refresh before ordering.' : !settings && 'The catalogue is currently closed.';
  const related = selected ? products.filter(product => product.id !== selected.id && product.category === selected.category).slice(0, 4) : [];
  const checkoutAvailable = Boolean(settings?.cod_enabled || settings?.whatsapp);
  const featured = Object.keys(covers).map(name => {
    const group = products.filter(product => product.category === name);
    return group.find(product => product.variants.flatMap(photos).includes(covers[name])) || group[0];
  }).filter(Boolean).slice(0, 4);

  const newArrivals = products.filter(product => product.created_at)
    .sort((a,b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 4);
  const gridProps = { retail, isSaved, toggleSaved, stock: settings?.stock, quickView: setQuick };

  return <main className="hoor">
    <a className="hoor-skip" href="#store-content">Skip to content</a>
    <header className="hoor-header">
      <div className="hoor-tools hoor-tools-left">
        <button aria-label="Open shop menu" onClick={() => setMenuOpen(true)}><Icon name="menu"/></button>
        <nav className="hoor-nav" aria-label="Shop navigation">
          {navigation.slice(1).map(([label, href]) => <a key={href} href={href} aria-current={href === path ? 'page' : undefined}>{label}</a>)}
        </nav>
      </div>
      <Link className="hoor-logo" href="/"><span>{brand}</span><small>WHOLESALE</small></Link>
      <div className="hoor-tools">
        <button aria-label="Search catalogue" onClick={() => { setLookup(search); setSearchOpen(true); }}><Icon name="search"/></button>
        <Link href="/wishlist" aria-label="Wishlist" aria-current={savedOnly ? 'page' : undefined}><Icon name="heart"/></Link>
        <Link href="/account" aria-label="Customer account" aria-current={view === 'account' ? 'page' : undefined}><Icon name="account"/></Link>
        <button aria-label={`Shopping bag, ${lines.length} variants`} onClick={() => setBasketOpen(true)}><Icon name="bag"/><span>{lines.length}</span></button>
      </div>
    </header>

    <div id="store-content" className="hoor-route" tabIndex={-1}>
    {view === 'home' && <>
      <section className="hoor-hero">
        <div className="hoor-hero-copy">
          <h1>{settings?.headline && settings.headline !== 'Stock your next collection.' ? settings.headline : <>The collection<br/><em>edit</em></>}</h1>
          <p>{settings?.intro || 'Shop lawn, chiffon and embroidered designs by the piece or wholesale.'}</p>
          <div className="hoor-hero-actions"><Link className="hoor-primary" href="/shop">Explore the catalogue <Icon name="arrow"/></Link><Link href="/wholesale">Buying for a boutique?</Link></div>
        </div>
        <div className={'hoor-hero-art' + (settings?.hero_url ? ' custom-art' : '')}>
          {settings?.hero_url ? <img src={settings.hero_url} alt="Hoor Fashion lookbook" fetchPriority="high"/> : <picture>
            <source media="(max-width: 620px)" srcSet="/hoor/sahil-editorial-mobile.webp"/>
            <img src="/hoor/sahil-editorial-hd.webp" alt="Burgundy embroidered Noors Sahil ensemble" fetchPriority="high"/>
          </picture>}
        </div>
      </section>
      <section className="hoor-collection" id="collection">
        <div className="hoor-collection-head"><h2>Shop by collection</h2><Link className="hoor-text-link" href="/collections">All collections <Icon name="arrow"/></Link></div>
        {catalogueStatus && <p role="status">{catalogueStatus}</p>}
        <CollectionCards cards={categoryCards}/>
      </section>
      {featured.length > 0 && <section className="hoor-collection hoor-featured">
        <div className="hoor-collection-head"><h2>Featured designs</h2><Link className="hoor-text-link" href="/shop">Shop all <Icon name="arrow"/></Link></div>
        <ProductGrid products={featured} {...gridProps}/>
      </section>}
      <section className="hoor-editorial">
        <Picture src="/hoor/catalogue/ruhay-sukhan-03-front.webp" alt="Embroidered ensemble from the Ruhay Sukhan collection"/>
        <div><h2>Wholesale for boutiques</h2><p>Find designs for your shop, compare prices by the piece and build an order across sizes and colours.</p><Link className="hoor-secondary" href="/wholesale">Explore wholesale</Link></div>
      </section>
      {!!newArrivals.length && <section className="hoor-collection"><div className="hoor-collection-head"><h2>New arrivals</h2><Link className="hoor-text-link" href="/shop?sort=new">Shop new arrivals <Icon name="arrow"/></Link></div><ProductGrid products={newArrivals} {...gridProps}/></section>}
    </>}

    {view === 'collections' && <section className="hoor-collection hoor-inner" id="collection">
      <header className="hoor-page-heading"><Link href="/">Home</Link><h1>Collections</h1></header>
      {catalogueStatus && <p role="status">{catalogueStatus}</p>}
      <CollectionCards cards={categoryCards}/>
    </section>}

    {(view === 'shop' || savedOnly) && <section className="hoor-collection hoor-inner" id="collection">
      <header className="hoor-page-heading"><Link href="/">Home</Link><h1>{title}</h1>
        {ready && <p aria-live="polite">{shown.length} {shown.length === 1 ? 'design' : 'designs'}</p>}
      </header>
      {catalogueStatus && <p role="status">{catalogueStatus}</p>}
      <div className="hoor-filters">
        <div className="hoor-inputs">
          {!savedOnly && <>
            <input id="hoor-search" type="search" placeholder="Search designs" aria-label="Search designs" value={search} onChange={event => filterBy({ search: event.target.value })}/>
            <select aria-label="Category" value={category} onChange={event => filterBy({ category: event.target.value })}>
              <option value="">All categories</option>{[...new Set([...categories, ...(category ? [category] : [])])].map(value => <option key={value}>{value}</option>)}
            </select>
            {availableDepartments.length > 1 && <select aria-label="Department" value={department} onChange={event => filterBy({ department: event.target.value, category: '' })}>
              <option value="All">All departments</option>{availableDepartments.map(value => <option key={value}>{value}</option>)}
            </select>}
          </>}
          {!savedOnly && <button className="hoor-secondary" onClick={() => setFilterOpen(true)}>Filters{activeFilters ? ' (' + activeFilters + ')' : ''}</button>}
          <select aria-label="Sort styles" value={sort} onChange={event => filterBy({ sort: event.target.value })}>
            <option value="featured">Featured</option>{products.some(product => product.created_at) && <option value="new">New arrivals</option>}<option value="low">Price: low to high</option><option value="high">Price: high to low</option>
          </select>
        </div>
        <PriceSwitch retail={retail} setRetail={setRetail}/>
      </div>
      {ready && shown.length === 0 && <p className="hoor-note" role="status">{savedOnly ? 'Save a design using the heart icon to find it here.' : 'No designs match these filters.'} {savedOnly ? <Link href="/shop">Browse designs</Link> : <button className="hoor-remove" onClick={() => { setFilters({}); filterBy({ search: '', category: '', department: 'All' }); }}>Clear filters</button>}</p>}
      <ProductGrid products={shown.slice(0, limit)} {...gridProps}/>
      {limit < shown.length && <div className="hoor-more"><button className="hoor-secondary" onClick={() => setLimit(current => current + 16)}>Show more designs</button></div>}
    </section>}

    {view === 'product' && <section className="hoor-collection hoor-inner">
      <Link className="hoor-text-link" href={selected ? '/shop?category=' + encodeURIComponent(selected.category) : '/shop'}>Back to catalogue</Link>
      {catalogueStatus && <p role="status">{catalogueStatus}</p>}
      {ready && !selected && <p role="status">This design is unavailable.</p>}
      {selected && <ProductDetails key={selected.id} product={selected} retailFirst={retail} setRetail={setRetail} settings={settings} add={add} addMany={addMany}
        saved={isSaved(selected)} toggleSaved={() => toggleSaved(selected)}/>}
      {!!related.length && <div className="hoor-related">
        <div className="hoor-collection-head"><h2>More in {selected.category}</h2></div>
        <ProductGrid products={related} {...gridProps}/>
      </div>}
      {!!recentProducts.length && <div className="hoor-related"><div className="hoor-collection-head"><h2>Recently viewed</h2></div><ProductGrid products={recentProducts} {...gridProps}/></div>}
    </section>}

    {view === 'guide' && <section className="hoor-collection hoor-inner">
      <header className="hoor-page-heading"><Link href="/">Home</Link><h1>Wholesale ordering</h1><p>How to buy for your shop or boutique.</p></header>
      <div className="hoor-guide">
        <ol><li><strong>Choose your designs</strong><p>Check each product’s variants, fabrics and price per piece.</p></li>
          <li><strong>Build your order</strong><p>Use wholesale pricing and meet the minimum quantity shown for each variant.</p></li>
          <li><strong>Check delivery and payment</strong><p>When ordering is open, the available checkout options and delivery fees appear in your bag.</p></li></ol>
      </div>
      <div className="hoor-account-actions"><Link className="hoor-primary" href="/shop">Shop wholesale <Icon name="arrow"/></Link><Link className="hoor-secondary" href="/account">Wholesale account</Link>
        {settings?.whatsapp && <a className="hoor-secondary" href={'https://wa.me/' + settings.whatsapp + '?text=' + encodeURIComponent('Hello, I would like a wholesale quotation. Could you help me with available designs and quantities?')}>Request a quotation on WhatsApp</a>}
      </div>
    </section>}

    {view === 'account' && <section className="hoor-collection hoor-inner">
      <header className="hoor-page-heading"><Link href="/shop">Shop</Link><h1>Your account</h1></header>
      <Account db={db} brand={brand} reorder={reorder}/>
    </section>}

    {view === 'checkout' && <section className="hoor-collection hoor-inner hoor-checkout-page">
      <header className="hoor-page-heading"><Link href="/shop">Continue shopping</Link><h1>{receipt ? 'Order received' : 'Checkout'}</h1></header>
      {receipt ? <div className="hoor-note" role="status">
        <p>Our team will contact you to confirm your order.</p>
        <p>Order number <strong>{receipt.id.slice(0, 8).toUpperCase()}</strong> · Total {taka(Number(receipt.subtotal) + Number(receipt.delivery_fee))}</p>
      </div> : catalogueStatus ? <p role="status">{catalogueStatus}</p> : !hydrated ? null : !lines.length && !unavailableIds.length ? <p>Your bag is empty.</p> :
        !validBasket ? <p role="status">Stock or prices have changed. <button type="button" className="hoor-remove" onClick={() => setBasketOpen(true)}>Review your bag</button></p>
        : checkoutAvailable ? <Checkout db={db} settings={settings} lines={lines} subtotal={total} refresh={refreshStock} complete={data => {
          setReceipt(data);
          setBasket({});
          refreshStock();
          window.scrollTo(0, 0);
        }}/> : <p role="status">Ordering is currently closed.</p>}
    </section>}
    </div>
    <footer className="hoor-footer"><Link className="hoor-logo" href="/"><span>{brand}</span><small>WHOLESALE</small></Link>
      {settings?.announcement && <p>{settings.announcement}</p>}
      <nav aria-label="Footer navigation"><Link href="/shop">Shop</Link><Link href="/collections">Collections</Link><Link href="/wholesale">Wholesale guide</Link><Link href="/account">Account</Link><Link href="/trade">Store admin</Link></nav>
    </footer>

    {menuOpen && <Dialog title="shop-menu-title" drawer side close={() => setMenuOpen(false)}>
      <h2 id="shop-menu-title">Shop menu</h2>
      <nav className="hoor-side-links" aria-label="Side menu">
        {navigation.map(([label, href]) => <a key={href} href={href} aria-current={href === path ? 'page' : undefined}>{label}<Icon name="arrow"/></a>)}
        {!!newArrivals.length && <a href="/shop?sort=new">New arrivals <Icon name="arrow"/></a>}
        {availableDepartments.filter(value => value !== 'Unisex').map(value => <a key={value} href={'/shop?department=' + encodeURIComponent(value)}>{value}<Icon name="arrow"/></a>)}
        <Link href="/wishlist" onClick={() => setMenuOpen(false)}>Wishlist <Icon name="heart"/></Link>
      </nav>
      {!!categoryCards.length && <nav className="hoor-menu-pictures" aria-label="Browse categories">
        {categoryCards.map(card => <a key={card.name} href={'/shop?category=' + encodeURIComponent(card.name)}><Picture src={card.image} alt=""/><span>{card.name}</span></a>)}
      </nav>}
    </Dialog>}
    {searchOpen && <Dialog title="search-title" close={() => setSearchOpen(false)}>
      <h2 id="search-title">Search the catalogue</h2>
      <form className="hoor-search-form" action="/shop" onSubmit={() => rememberSearch(lookup)}>
        <input name="q" type="search" aria-label="Search designs" autoFocus value={lookup} onChange={event => setLookup(event.target.value)} placeholder="Design, collection or colour"/>
        <button className="hoor-primary">Search</button>
      </form>
      {suggestions.map(product => <a className="hoor-suggestion" key={product.id} href={'/product?id=' + encodeURIComponent(product.id)} onClick={() => { rememberSearch(lookup); setSearchOpen(false); }}>
        <Picture src={product.variants.flatMap(photos)[0]} alt=""/><span><strong>{product.name}</strong><small>{product.category}</small></span><Icon name="arrow"/>
      </a>)}
      {lookup.trim() && !suggestions.length && <p>No matching designs. <Link href="/collections" onClick={() => setSearchOpen(false)}>Browse collections</Link></p>}
      {!lookup.trim() && <nav className="hoor-side-categories" aria-label="Search suggestions">{(recentSearches.length ? recentSearches : categoryCards.map(card => card.name)).map(value => <button className="hoor-secondary" key={value} onClick={() => setLookup(value)}>{value}</button>)}</nav>}
    </Dialog>}
    {filterOpen && <Dialog title="filter-title" drawer side close={() => setFilterOpen(false)}>
      <h2 id="filter-title">Filter designs</h2>
      <div className="hoor-advanced">
        {[['size','Size',sizes],['colour','Colour',colours]].filter(([, , values]) => values.length > 0).map(([key,label,values]) => <label key={key}>{label}<select value={filters[key] || ''} onChange={e => { setFilters(current => ({ ...current, [key]: e.target.value })); setLimit(16); }}><option value="">All</option>{[...new Set([...values, filters[key]].filter(Boolean))].map(value => <option key={value}>{value}</option>)}</select></label>)}
        {[['min','Minimum price (BDT)'],['max','Maximum price (BDT)']].map(([key,label]) => <label key={key}>{label}<input type="number" min="0" value={filters[key] || ''} onChange={e => { setFilters(current => ({ ...current, [key]: e.target.value })); setLimit(16); }}/></label>)}
        <label className="hoor-stock-filter"><input type="checkbox" checked={Boolean(filters.stock)} onChange={e => { setFilters(current => ({ ...current, stock: e.target.checked })); setLimit(16); }}/> Available to order</label>
        <button className="hoor-primary" onClick={() => setFilterOpen(false)}>Show {shown.length} designs</button>
        <button className="hoor-secondary" onClick={() => { setFilters({}); setLimit(16); }}>Clear filters</button>
      </div>
    </Dialog>}
    {quick && <Dialog title="quick-product-title" close={() => setQuick(null)}>
      <ProductDetails titleId="quick-product-title" product={quick} retailFirst={retail} setRetail={setRetail} settings={settings} add={(...args) => { add(...args); setQuick(null); }} addMany={entries => { addMany(entries); setQuick(null); }}
        saved={isSaved(quick)} toggleSaved={() => toggleSaved(quick)}/>
      <a className="hoor-text-link" href={'/product?id=' + encodeURIComponent(quick.id)}>Full product details <Icon name="arrow"/></a>
    </Dialog>}
    {basketOpen && <Dialog title="basket-title" drawer close={() => setBasketOpen(false)}>
      <h2 id="basket-title">Your shopping bag</h2>
      {lines.length === 0 && unavailableIds.length === 0 && <p>Your bag is empty.</p>}
      {!!unavailableIds.length && <div role="status" className="hoor-note"><p>{unavailableIds.length} saved variants are no longer in the published catalogue. Remove them before checkout.</p><button className="hoor-secondary" onClick={() => setBasket(current => Object.fromEntries(Object.entries(current).filter(([id]) => !unavailableIds.includes(id))))}>Remove unavailable variants</button></div>}
      {lines.map(row => <div key={row.id} className="hoor-basket-line">
        <div className="hoor-basket-item"><Picture src={photos(row)[0]} alt=""/>
          <div><strong>{row.name}</strong>
            <p>{[row.colour, row.size].filter(Boolean).join(' / ')} · {money(row.unit)} / pc · {row.mode === 'retail' ? 'Individual' : 'Wholesale'}</p></div>
        </div>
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
      {lines.length > 0 && !validBasket && <p role="status">Stock or prices have changed. Review the items and quantities in your bag.</p>}
      {!!lines.length && <div className="hoor-basket-total">
        <p>Subtotal <strong>{money(total)}</strong></p>
        {settings && <p className="hoor-card-variants">Delivery from {money(Math.min(Number(settings.dhaka_fee), Number(settings.outside_fee)))}</p>}
        {validBasket && checkoutAvailable && (view === 'checkout'
          ? <button className="hoor-primary" onClick={() => setBasketOpen(false)}>Continue to checkout <Icon name="arrow"/></button>
          : <Link className="hoor-primary" href="/checkout" onClick={() => setBasketOpen(false)}>Continue to checkout <Icon name="arrow"/></Link>)}
      </div>}
    </Dialog>}
  </main>;
}
