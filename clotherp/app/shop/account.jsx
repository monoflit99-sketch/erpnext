'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CustomerFields, readCustomer } from '../store/checkout';
import { money } from './catalogue';

const date = new Intl.DateTimeFormat('en-BD', { dateStyle: 'medium', timeZone: 'Asia/Dhaka' });
const orderFields = 'id,created_at,status,invoice_id,subtotal,delivery_fee,customer,address,area,district,ce_shop_order_lines(catalogue_id,title,size,colour,qty,price,price_type)';
const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);

function downloadInvoice(order, brand) {
  const lines = order.ce_shop_order_lines.map(line => '<tr>' +
    [[line.title, line.size, line.colour].filter(Boolean).join(' / '), line.qty, money(line.price), money(line.qty * line.price)]
      .map(value => '<td>' + escape(value) + '</td>').join('') + '</tr>').join('');
  const html = '<!doctype html><html lang="en"><meta charset="utf-8"><title>Sales invoice</title>' +
    '<style>body{font:16px system-ui;max-width:750px;margin:40px auto;padding:0 20px}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:8px;border-bottom:1px solid #ccc}</style>' +
    '<h1>' + escape(brand) + '</h1><h2>Sales invoice</h2><p>Invoice ' + escape(order.invoice_id) +
    '</p><p>Order ' + escape(order.id) + '</p><p>Buyer: ' + escape(order.customer) +
    '</p><table><thead><tr><th>Design</th><th>Pieces</th><th>Unit price</th><th>Amount</th></tr></thead><tbody>' +
    lines + '</tbody></table><p>Merchandise total: <strong>' + escape(money(order.subtotal)) + '</strong></p>' +
    '<p>Delivery fee tracked separately: ' + escape(money(order.delivery_fee)) + '</p></html>';
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'hoor-invoice-' + order.invoice_id + '.html';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Account({ db, brand, reorder }) {
  const [session, setSession] = useState(undefined);
  const [mode, setMode] = useState('signin');
  const [orders, setOrders] = useState(null);
  const [offset, setOffset] = useState(0);
  const [orderError, setOrderError] = useState('');
  const [zone, setZone] = useState('dhaka');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const userId = session?.user.id;

  useEffect(() => {
    async function saveAddress(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const address = readCustomer(event.currentTarget);
      const { error } = await db.auth.updateUser({ data: { delivery_address: address } });
      if (error) throw error;
      setMessage('Delivery address saved.');
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }

  if (!db) return;
    const query = new URLSearchParams(window.location.search);
    const recovery = query.has('reset') || new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery';
    if (recovery) setMode('password');
    if (query.has('error') || new URLSearchParams(window.location.hash.slice(1)).has('error')) {
      setMessage('This link is no longer valid. Request a new link and try again.');
    }
    const { data } = db.auth.onAuthStateChange((event, value) => {
      if (event === 'PASSWORD_RECOVERY') setMode('password');
      if (event === 'SIGNED_OUT') { setOrders(null); setOffset(0); setMode('signin'); }
      setSession(value);
      if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN') setZone(value?.user.user_metadata?.delivery_address?.zone === 'outside' ? 'outside' : 'dhaka');
    });
    return () => data.subscription.unsubscribe();
  }, [db]);

  useEffect(() => {
    if (!db || !userId) return;
    let active = true;
    setOrders(null);
    setOrderError('');
    db.from('ce_shop_orders').select(orderFields).eq('customer_user_id', userId)
      .order('created_at', { ascending: false }).order('id').range(offset, offset + 10).then(result => {
        if (!active) return;
        if (result.error) setOrderError('Order history is temporarily unavailable.');
        else setOrders(result.data);
      });
    return () => { active = false; };
  }, [db, userId, offset]);

  function switchMode(next) { setMode(next); setMessage(''); }

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get('email') || '').trim();
    const password = fields.get('password');
    const defaultUrl = new URL('/account', window.location.origin);
    setBusy(true);
    setMessage('');
    try {
      let result;
      if (mode === 'register') {
        result = await db.auth.signUp({ email, password, options: { emailRedirectTo: defaultUrl.href, data: { full_name: fields.get('name') } } });
        if (!result.error && !result.data.session) setMessage('Check your email for a confirmation link.');
      } else if (mode === 'reset') {
        defaultUrl.searchParams.set('reset', '1');
        result = await db.auth.resetPasswordForEmail(email, { redirectTo: defaultUrl.href });
        if (!result.error) setMessage('If this email has an account, a reset link will arrive shortly.');
      } else if (mode === 'password') {
        result = await db.auth.updateUser({ password });
        if (!result.error) {
          window.history.replaceState(null, '', '/account');
          setMode('signin');
          setMessage('Your password has been updated.');
        }
      } else if (session) {
        result = await db.auth.updateUser({ data: { full_name: fields.get('name') } });
        if (!result.error) setMessage('Profile saved.');
      } else {
        result = await db.auth.signInWithPassword({ email, password });
      }
      if (result.error) throw result.error;
    } catch (error) {
      setMessage(error.message || 'Please try again.');
    } finally { setBusy(false); }
  }

  async function saveAddress(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const address = readCustomer(event.currentTarget);
      const { error } = await db.auth.updateUser({ data: { delivery_address: address } });
      if (error) throw error;
      setMessage('Delivery address saved.');
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }

  if (!db) return <p role="status">Account service is temporarily unavailable.</p>;
  if (session === undefined) return <p role="status">Opening account…</p>;

  return <div className="hoor-account">
    {message && <p className="hoor-note" role="status">{message}</p>}
    {mode === 'password' && session ? <form onSubmit={save}>
      <label>New password<input type="password" name="password" autoComplete="new-password" minLength={12} required/></label>
      <button className="hoor-primary" disabled={busy}>Save new password</button>
    </form> : !session ? <>
      <form onSubmit={save}>
        <h2>{mode === 'register' ? 'Create an account' : mode === 'reset' ? 'Reset your password' : 'Sign in'}</h2>
        {mode === 'register' && <label>Full name<input name="name" autoComplete="name" maxLength={100} required/></label>}
        <label>Email<input name="email" type="email" autoComplete="email" required/></label>
        {mode !== 'reset' && <label>Password<input name="password" type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} minLength={mode === 'register' ? 12 : undefined} required/></label>}
        <button className="hoor-primary" disabled={busy}>{mode === 'register' ? 'Create account' : mode === 'reset' ? 'Send reset link' : 'Sign in'}</button>
      </form>
      <div className="hoor-account-actions">
        {mode === 'signin' || mode === 'password' ? <>
          <button className="hoor-secondary" onClick={() => switchMode('register')}>Create account</button>
          <button className="hoor-secondary" onClick={() => switchMode('reset')}>Forgot password?</button>
        </> : <button className="hoor-secondary" onClick={() => switchMode('signin')}>Back to sign in</button>}
      </div>
    </> : <>
      <form onSubmit={save}>
        <h2>Profile</h2>
        <p>{session.user.email}</p>
        <label>Full name<input name="name" autoComplete="name" defaultValue={session.user.user_metadata?.full_name || ''} maxLength={100} required/></label>
        <button className="hoor-primary" disabled={busy}>Save profile</button>
      </form>
      <div className="hoor-account-actions">
        <Link className="hoor-secondary" href="/wishlist">Wishlist</Link>
        <button className="hoor-secondary" onClick={() => switchMode('password')}>Change password</button>
        <button className="hoor-secondary" onClick={async () => {
          const result = await db.auth.signOut();
          setMessage(result.error?.message || '');
        }}>Sign out</button>
      </div>
      <details className="hoor-account-order">
        <summary>Saved delivery address</summary>
        <form onSubmit={saveAddress}>
          <CustomerFields zone={zone} setZone={setZone} defaults={session.user.user_metadata?.delivery_address}/>
          <button className="hoor-primary" disabled={busy}>Save delivery address</button>
        </form>
      </details>
      <section>
        <h2>Order history</h2>
        {orderError ? <p role="status">{orderError}</p> : !orders ? <p role="status">Loading orders…</p> : !orders.length ? <p>Orders placed while signed in appear here.</p> : orders.slice(0, 10).map(order => <details className="hoor-account-order" key={order.id}>
          <summary>#{order.id.slice(0, 8).toUpperCase()} · {date.format(new Date(order.created_at))} · {order.status} · {money(Number(order.subtotal) + Number(order.delivery_fee))}</summary>
          <ul>{order.ce_shop_order_lines.map(line => <li key={line.catalogue_id}>{[line.title, line.size, line.colour].filter(Boolean).join(' / ')} · {line.qty} × {money(line.price)}</li>)}</ul>
          <address>{[order.address, order.area, order.district].filter(Boolean).join(', ')}</address>
          <div className="hoor-account-actions">
            <button className="hoor-secondary" onClick={() => setMessage(reorder(order.ce_shop_order_lines))}>Add available items to bag</button>
            {order.invoice_id && <button className="hoor-secondary" onClick={() => downloadInvoice(order, brand)}>Download invoice</button>}
          </div>
        </details>)}
        <div className="hoor-account-actions">
          {offset > 0 && <button className="hoor-secondary" onClick={() => setOffset(current => current - 10)}>Previous orders</button>}
          {orders?.length > 10 && <button className="hoor-secondary" onClick={() => setOffset(current => current + 10)}>Older orders</button>}
        </div>
      </section>
    </>}
  </div>;
}
