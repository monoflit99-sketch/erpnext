'use client';

import { useState, useRef } from 'react';
import { photos } from '../shop/catalogue';

export const regions = { dhaka: 'Inside Dhaka city', outside: 'Outside Dhaka city' };
export const taka = amount => '৳' + Number(amount).toLocaleString('en-BD', { maximumFractionDigits: 2 });
const latinDigits = value => value.replace(/[০-৯]/g, digit => '০১২৩৪৫৬৭৮৯'.indexOf(digit));

export function readCustomer(form) {
  const data = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, String(value).trim()]));
  const customer = {
    customer: data.customer, phone: latinDigits(data.phone).replace(/[\s-]/g, ''),
    zone: data.zone, district: data.zone === 'dhaka' ? 'Dhaka' : data.district,
    area: data.area, address: data.address, notes: data.notes,
  };
  if (!/^(\+?88)?01[3-9][0-9]{8}$/.test(customer.phone)) throw new Error('Enter a valid Bangladeshi mobile number.');
  if (customer.customer.length < 2 || customer.district.length < 2 || customer.area.length < 2 || customer.address.length < 5) {
    throw new Error('Enter your name and complete delivery address.');
  }
  return customer;
}

export function CustomerFields({ zone, setZone }) {
  return <div className="checkout-fields">
    <label>Full name<input name="customer" autoComplete="name" minLength={2} maxLength={100} required/></label>
    <label>Mobile number<input name="phone" type="tel" autoComplete="tel" maxLength={24} placeholder="01XXXXXXXXX" required/></label>
    <label>Delivery zone<select name="zone" value={zone} onChange={event => setZone(event.target.value)}>
      {Object.entries(regions).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
    </select></label>
    {zone === 'outside' && <label>District<input name="district" autoComplete="address-level1" minLength={2} maxLength={80} required/></label>}
    <label>Area and thana / upazila<input name="area" autoComplete="address-level2" minLength={2} maxLength={100} required/></label>
    <label className="checkout-wide">Full delivery address<textarea name="address" autoComplete="street-address" minLength={5} maxLength={500} required placeholder="House or flat, road, neighbourhood, and landmark"/></label>
    <label className="checkout-wide">Delivery notes (optional)<textarea name="notes" maxLength={500}/></label>
  </div>;
}

export function orderError(error) {
  return ({
    insufficient_stock: 'Stock is limited. Update your quantities and try again.',
    wholesale_minimum: 'Meet the minimum quantity for wholesale pricing.',
    price_unavailable: 'Pricing is currently unavailable for this variant.',
    checkout_unavailable: 'Online ordering is currently closed.',
    invalid_customer_details: 'Check your phone number and delivery address.',
    checkout_totals_changed: 'Prices or delivery fees changed. Review the updated total and place your order again.',
    invalid_cart: 'Check the products and quantities in your bag.',
  })[error.message] || 'The order could not be placed. Please try again.';
}

export default function Checkout({ db, settings, lines, subtotal, complete, refresh }) {
  const [zone, setZone] = useState('dhaka');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const attempt = useRef(null);
  const submitting = useRef(false);
  const fee = Number(zone === 'dhaka' ? settings.dhaka_fee : settings.outside_fee);
  const total = subtotal + fee;

  async function finish(event) {
    event.preventDefault();
    if (!lines.length || submitting.current) return;
    submitting.current = true;
    setMessage('');
    try {
      const customer = readCustomer(event.currentTarget);
      if (event.nativeEvent.submitter?.value === 'whatsapp') {
        if (!settings.whatsapp) return;
        const text = [
          settings.brand + ' | Order request', '',
          ...lines.map(row => `${row.name} (${[row.colour, row.size].filter(Boolean).join(' / ') || 'Standard'}) × ${row.quantity} — ${taka(row.unit * row.quantity)} (${row.mode === 'retail' ? 'Individual' : 'Wholesale'})`),
          '', 'Items subtotal: ' + taka(subtotal), 'Delivery fee: ' + taka(fee), 'Total: ' + taka(total), '',
          'Name: ' + customer.customer, 'Mobile: ' + customer.phone,
          'Delivery zone: ' + regions[customer.zone], 'District: ' + customer.district,
          'Thana / area: ' + customer.area, 'Address: ' + customer.address,
          ...(customer.notes ? ['Delivery notes: ' + customer.notes] : []),
        ].join('\n');
        window.location.assign('https://wa.me/' + settings.whatsapp + '?text=' + encodeURIComponent(text));
        return;
      }
      if (!settings.cod_enabled) return;
      setBusy(true);
      const cart = lines.map(row => ({ id: row.id, qty: row.quantity, mode: row.mode }));
      const reviewed = { ...customer, reviewed_subtotal: Number(subtotal.toFixed(2)), reviewed_fee: fee };
      const payload = JSON.stringify([reviewed, cart]);
      const token = attempt.current?.payload === payload ? attempt.current.token : crypto.randomUUID();
      attempt.current = { payload, token };
      const result = await db.rpc('ce_create_shop_order', {
        c: settings.company_id, token, customer_data: reviewed, cart, source: 'website',
      });
      if (result.error) {
        if (['insufficient_stock', 'checkout_totals_changed'].includes(result.error.message)) refresh();
        setMessage(orderError(result.error));
      } else complete(result.data);
    } catch (error) {
      setMessage(error instanceof TypeError ? 'Connection problem. Please try again.' : error.message);
    } finally { submitting.current = false; setBusy(false); }
  }

  return <form className="hoor-checkout" onSubmit={finish}>
    <section className="hoor-delivery">
      <h2>Delivery details</h2>
      <CustomerFields zone={zone} setZone={setZone}/>
      {message && <p className="hoor-note" role="alert">{message}</p>}
    </section>
    <section className="hoor-checkout-summary">
      <h2>Order summary</h2>
      <ul>{lines.map(row => <li key={row.id}>
        {photos(row)[0] && <img src={photos(row)[0]} alt="" width="52" height="64"/>}
        <span><strong>{row.name}</strong><small>{[row.colour, row.size].filter(Boolean).join(' / ')} · Qty {row.quantity}</small></span>
        <strong>{taka(row.unit * row.quantity)}</strong>
      </li>)}</ul>
      <dl className="checkout-totals">
        <div><dt>Items subtotal</dt><dd>{taka(subtotal)}</dd></div>
        <div><dt>Delivery fee</dt><dd>{taka(fee)}</dd></div>
        <div><dt>Total</dt><dd>{taka(total)}</dd></div>
      </dl>
      {settings.cod_enabled && <button className="hoor-primary" disabled={busy} type="submit" value="cod">{busy ? 'Placing order…' : 'Place cash-on-delivery order'}</button>}
      {settings.whatsapp && <button className="hoor-secondary" disabled={busy} type="submit" value="whatsapp">Request order on WhatsApp</button>}
    </section>
  </form>;
}
