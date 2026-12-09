import { useEffect, useState } from 'react';
import { money } from '../shop/catalogue';
import { allRows, db } from './database';

function SaveForm({ children, submit, action, busy, label }) {
  return <form className="staff-form" onSubmit={event => {
    const form = event.currentTarget;
    submit(event, async values => {
      const result = await action(values);
      if (!result.error) form.reset();
      return result;
    });
  }}>
    {children}
    <button className="staff-action" disabled={busy}>{label}</button>
  </form>;
}

export function ProductCreate({ company, submit, busy }) {
  return <SaveForm submit={submit} busy={busy} label="Add product" action={values => db.from('ce_items').insert({
    ...Object.fromEntries(values), company_id: company,
  })}>
    <label>SKU<input name="sku" required/></label>
    <label>Product name<input name="name" required/></label>
    <label>Size<input name="size"/></label>
    <label>Colour<input name="colour"/></label>
    <label>Individual price (BDT)<input name="price" type="number" min="0" step=".01" required/></label>
    <label>Wholesale price (BDT)<input name="wholesale_price" type="number" min="0" step=".01" required/></label>
    <label>Wholesale minimum<input name="wholesale_min" type="number" min="1" defaultValue={6} required/></label>
  </SaveForm>;
}

export function WorkspaceRecords({ section, company, locations, submit, busy, revision, user }) {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  const table = section === 'Contacts' ? 'ce_parties' : 'ce_members';

  useEffect(() => {
    if (section === 'Warehouses') return;
    let active = true;
    allRows(table, company, '*', table === 'ce_members' ? 'user_id' : 'name')
      .then(data => { if (active) setRows(data); })
      .catch(error => { if (active) setError(error.message); });
    return () => { active = false; };
  }, [table, company, revision, section]);

  if (section === 'Warehouses') return <>
    <SaveForm submit={submit} busy={busy} label="Add warehouse" action={form => db.from('ce_locations').insert({
      company_id: company, name: form.get('name').trim(),
    })}>
      <label>Warehouse name<input name="name" required/></label>
    </SaveForm>
    <ul>{locations.map(row => <li key={row.id}>{row.name}</li>)}</ul>
  </>;

  return <>
    {error && <p role="status">{error}</p>}
    {section === 'Contacts' ? <>
      <SaveForm submit={submit} busy={busy} label="Add contact" action={form => db.from('ce_parties').insert({
        ...Object.fromEntries(form), company_id: company,
      })}>
        <label>Name<input name="name" required/></label>
        <label>Phone<input name="phone" type="tel"/></label>
        <label>Type<select name="kind"><option value="customer">Customer</option><option value="supplier">Supplier</option></select></label>
      </SaveForm>
      <ul>{rows.map(row => <li key={row.id}>{row.name} · {row.kind}{row.phone && ' · ' + row.phone}</li>)}</ul>
    </> : <>
      <SaveForm submit={submit} busy={busy} label="Grant staff access" action={form => db.rpc('ce_add_member', {
        c: company, u: form.get('user_id'), r: form.get('role'),
      })}>
        <label>Existing staff account ID<input name="user_id" required/></label>
        <label>Role<select name="role"><option value="manager">Manager</option><option value="sales">Sales</option><option value="accountant">Accountant</option></select></label>
      </SaveForm>
      <ul>{rows.map(row => <li key={row.user_id}>{row.user_id === user.id ? user.email : row.user_id} · {row.role}</li>)}</ul>
    </>}
  </>;
}

export function InvoicePayments({ company, busy, submit, revision }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    Promise.all(['ce_invoices', 'ce_payments', 'ce_refunds', 'ce_parties'].map(table => allRows(table, company)))
      .then(([invoices, payments, refunds, parties]) => {
        const balances = new Map(invoices.map(row => [row.id, Number(row.total)]));
        for (const row of payments) balances.set(row.invoice_id, (balances.get(row.invoice_id) ?? 0) - Number(row.amount));
        for (const row of refunds) balances.set(row.invoice_id, (balances.get(row.invoice_id) ?? 0) + Number(row.amount));
        if (active) setData({ invoices, balances, parties: new Map(parties.map(row => [row.id, row.name])) });
      }).catch(error => { if (active) setError(error.message); });
    return () => { active = false; };
  }, [company, revision]);
  if (error || !data) return <p role="status">{error || 'Loading invoices…'}</p>;
  if (!data.invoices.length) return <p>No invoices recorded.</p>;
  return <>
    <div className="staff-scroll"><table><thead><tr><th>Invoice</th><th>Type</th><th>Contact</th><th>Total</th><th>Due</th></tr></thead>
      <tbody>{data.invoices.map(row => <tr key={row.id}>
        <td>{row.id.slice(0, 8).toUpperCase()}</td><td>{row.kind}</td><td>{data.parties.get(row.party_id)}</td>
        <td>{money(row.total)}</td><td>{money(data.balances.get(row.id))}</td>
      </tr>)}</tbody></table></div>
    <SaveForm submit={submit} busy={busy} label="Record payment" action={form => db.rpc('ce_pay', {
      c: company, i: form.get('invoice'), a: Number(form.get('amount')), m: form.get('method'),
    })}>
      <label>Invoice<select name="invoice" required><option value="">Choose an invoice</option>
        {data.invoices.filter(row => data.balances.get(row.id) > .001).map(row => <option key={row.id} value={row.id}>
          {row.id.slice(0, 8).toUpperCase()} · {money(data.balances.get(row.id))} due
        </option>)}</select></label>
      <label>Amount (BDT)<input type="number" name="amount" min=".01" step=".01" required/></label>
      <label>Method<select name="method">{['cash', 'bank', 'bKash', 'Nagad'].map(method => <option key={method}>{method}</option>)}</select></label>
    </SaveForm>
  </>;
}
