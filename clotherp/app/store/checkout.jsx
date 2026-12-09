'use client';

import { useState } from 'react';

export const regions = { dhaka: 'ঢাকা শহরের ভিতরে', outside: 'ঢাকা শহরের বাইরে' };
export const taka = amount => '৳' + Number(amount).toLocaleString('bn-BD', { maximumFractionDigits: 2 });
const latinDigits = value => value.replace(/[০-৯]/g, digit => '০১২৩৪৫৬৭৮৯'.indexOf(digit));

export function readCustomer(form) {
  const data = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, String(value).trim()]));
  const customer = {
    customer: data.customer, phone: latinDigits(data.phone).replace(/[\s-]/g, ''),
    zone: data.zone, district: data.zone === 'dhaka' ? 'ঢাকা' : data.district,
    area: data.area, address: data.address, notes: data.notes,
  };
  if (!/^(\+?88)?01[3-9][0-9]{8}$/.test(customer.phone)) throw new Error('সঠিক বাংলাদেশি মোবাইল নম্বর দিন।');
  if (customer.customer.length < 2 || customer.district.length < 2 || customer.area.length < 2 || customer.address.length < 5) {
    throw new Error('নাম ও সম্পূর্ণ ঠিকানা লিখুন।');
  }
  return customer;
}

export function CustomerFields({ zone, setZone }) {
  return <div className="checkout-fields">
    <label>নাম<input name="customer" autoComplete="name" minLength={2} maxLength={100} required/></label>
    <label>মোবাইল নম্বর<input name="phone" type="tel" autoComplete="tel" maxLength={24} placeholder="01XXXXXXXXX" required/></label>
    <label>ডেলিভারি এলাকা<select name="zone" value={zone} onChange={event => setZone(event.target.value)}>
      {Object.entries(regions).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
    </select></label>
    {zone === 'outside' && <label>জেলা<input name="district" autoComplete="address-level1" minLength={2} maxLength={80} required/></label>}
    <label>থানা / উপজেলা ও এলাকা<input name="area" autoComplete="address-level2" minLength={2} maxLength={100} required/></label>
    <label className="checkout-wide">সম্পূর্ণ ঠিকানা<textarea name="address" autoComplete="street-address" minLength={5} maxLength={500} required placeholder="বাসা, রাস্তা, এলাকা ও পরিচিত স্থান"/></label>
    <label className="checkout-wide">অতিরিক্ত নির্দেশনা (ঐচ্ছিক)<textarea name="notes" maxLength={500}/></label>
  </div>;
}

export function orderError(error) {
  return ({
    insufficient_stock: 'পর্যাপ্ত স্টক নেই। পরিমাণ পরিবর্তন করে আবার চেষ্টা করুন।',
    wholesale_minimum: 'পাইকারি দামের জন্য ন্যূনতম পরিমাণ পূরণ করুন।',
    price_unavailable: 'এই ভ্যারিয়েন্টের দাম এখন উপলব্ধ নয়।',
    checkout_unavailable: 'অনলাইন অর্ডার এখন বন্ধ আছে।',
    invalid_customer_details: 'ফোন নম্বর ও ঠিকানা যাচাই করুন।',
    checkout_totals_changed: 'দাম বা ডেলিভারি চার্জ পরিবর্তন হয়েছে। নতুন মোট দেখে আবার অর্ডার করুন।',
    invalid_cart: 'কার্টের পণ্য ও পরিমাণ যাচাই করুন।',
  })[error.message] || 'অর্ডার সম্পন্ন হয়নি। আবার চেষ্টা করুন।';
}

export default function Checkout({ db, settings, lines, subtotal, complete, refresh }) {
  const [zone, setZone] = useState('dhaka');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [attempt, setAttempt] = useState(null);
  const fee = Number(zone === 'dhaka' ? settings.dhaka_fee : settings.outside_fee);
  const total = subtotal + fee;

  async function finish(event) {
    event.preventDefault();
    if (!lines.length || busy) return;
    setMessage('');
    try {
      const customer = readCustomer(event.currentTarget);
      if (event.nativeEvent.submitter?.value === 'whatsapp') {
        if (!settings.whatsapp) return;
        const text = [
          settings.brand + ' | ক্যাশ অন ডেলিভারি অর্ডার', '',
          ...lines.map(row => `${row.name} (${[row.colour, row.size].filter(Boolean).join(' / ') || 'Standard'}) × ${row.quantity} — ${taka(row.unit * row.quantity)} (${row.mode === 'retail' ? 'খুচরা' : 'পাইকারি'})`),
          '', 'পণ্যের মূল্য: ' + taka(subtotal), 'ডেলিভারি: ' + taka(fee), 'সর্বমোট: ' + taka(total), '',
          'নাম: ' + customer.customer, 'মোবাইল: ' + customer.phone,
          'ডেলিভারি: ' + regions[customer.zone], 'জেলা: ' + customer.district,
          'থানা / এলাকা: ' + customer.area, 'ঠিকানা: ' + customer.address,
          ...(customer.notes ? ['নির্দেশনা: ' + customer.notes] : []),
        ].join('\n');
        window.location.assign('https://wa.me/' + settings.whatsapp + '?text=' + encodeURIComponent(text));
        return;
      }
      if (!settings.cod_enabled) return;
      setBusy(true);
      const cart = lines.map(row => ({ id: row.id, qty: row.quantity, mode: row.mode }));
      const reviewed = { ...customer, reviewed_subtotal: Number(subtotal.toFixed(2)), reviewed_fee: fee };
      const payload = JSON.stringify([reviewed, cart]);
      const token = attempt?.payload === payload ? attempt.token : crypto.randomUUID();
      setAttempt({ payload, token });
      const result = await db.rpc('ce_create_shop_order', {
        c: settings.company_id, token, customer_data: reviewed, cart, source: 'website',
      });
      if (result.error) {
        if (['insufficient_stock', 'checkout_totals_changed'].includes(result.error.message)) refresh();
        setMessage(orderError(result.error));
      } else complete(result.data);
    } catch (error) {
      setMessage(error instanceof TypeError ? 'সংযোগে সমস্যা হয়েছে। আবার চেষ্টা করুন।' : error.message);
    } finally { setBusy(false); }
  }

  return <form className="hoor-checkout" lang="bn" onSubmit={finish}>
    <h3>ডেলিভারির তথ্য</h3>
    <CustomerFields zone={zone} setZone={setZone}/>
    <dl className="checkout-totals">
      <div><dt>পণ্যের মূল্য</dt><dd>{taka(subtotal)}</dd></div>
      <div><dt>ডেলিভারি চার্জ</dt><dd>{taka(fee)}</dd></div>
      <div><dt>সর্বমোট</dt><dd>{taka(total)}</dd></div>
    </dl>
    {settings.cod_enabled && <button className="hoor-primary" disabled={busy} type="submit" value="cod">{busy ? 'অপেক্ষা করুন…' : 'ক্যাশ অন ডেলিভারি অর্ডার করুন'}</button>}
    {settings.whatsapp && <button className="hoor-secondary" disabled={busy} type="submit" value="whatsapp">WhatsApp-এ অর্ডার পাঠান</button>}
    {message && <p role="alert">{message}</p>}
  </form>;
}
