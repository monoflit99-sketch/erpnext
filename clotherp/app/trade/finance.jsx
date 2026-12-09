"use client";
import { useEffect, useState } from "react";
import { db, allRows } from "./database";
export default function Finance({ company }) {
  const [data, D] = useState({}),
    [msg, M] = useState(""),
    [busy, B] = useState(false);
  async function load(c) {
    const tables = ["expenses", "invoices", "payments", "refunds", "returns"];
    const out = Object.fromEntries(
      await Promise.all(
        tables.map(async (table) => [table, await allRows("ce_" + table, c)]),
      ),
    );
    const report = await db.rpc("ce_profit", { c });
    if (report.error) throw report.error;
    out.profit = report.data;
    D(out);
  }
  useEffect(() => {
    D({});
    if (company) load(company).catch((e) => M(e.message));
  }, [company]);
  const sum = (t, k, filter = () => true) =>
      (data[t] || []).filter(filter).reduce((a, x) => a + Number(x[k]), 0),
    kind = (id) => (data.invoices || []).find((i) => i.id === id)?.kind,
    received =
      sum("payments", "amount", (p) => kind(p.invoice_id) === "sale") -
      sum("refunds", "amount", (p) => kind(p.invoice_id) === "sale"),
    paid =
      sum("payments", "amount", (p) => kind(p.invoice_id) === "purchase") -
      sum("refunds", "amount", (p) => kind(p.invoice_id) === "purchase"),
    expenses = sum("expenses", "amount"),
    money = (n) =>
      new Intl.NumberFormat("en-BD", {
        style: "currency",
        currency: "BDT",
      }).format(n);
  return (
    <div>
      <p role="status">{msg}</p>
      {company && (
        <>
          <div className="metrics">
            {[
              ["Net receipts", received],
              ["Net supplier payments", paid],
              ["Recorded expenses", expenses],
              ["Cash movement (not profit)", received - paid - expenses],
            ].map(([n, v]) => (
              <article key={n}>
                {n}
                <strong>{money(v)}</strong>
              </article>
            ))}
          </div>
          {data.profit && (
            <section>
              <h2>All-time profit report</h2>
              {[
                ["Net sales", data.profit.sales],
                ["Cost of goods sold", data.profit.cogs],
                ["Gross profit", data.profit.sales - data.profit.cogs],
                [
                  "Purchase return variance",
                  data.profit.purchase_return_variance,
                ],
                ["Expenses", data.profit.expenses],
                [
                  "Operating profit estimate",
                  data.profit.sales -
                    data.profit.cogs +
                    data.profit.purchase_return_variance -
                    data.profit.expenses,
                ],
                ["Inventory valuation", data.profit.inventory],
              ].map(([n, v]) => (
                <p key={n}>
                  {n}: <strong>{money(v)}</strong>
                </p>
              ))}
            </section>
          )}
          <section>
            <h2>Record expense</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (busy) return;
                B(true);
                try {
                  const f = new FormData(e.currentTarget);
                  const r = await db
                    .from("ce_expenses")
                    .insert({
                      company_id: company,
                      description: f.get("description"),
                      amount: Number(f.get("amount")),
                      spent_on: f.get("date"),
                    });
                  if (r.error) throw r.error;
                  await load(company);
                  M("Saved");
                } catch (e) {
                  M(e.message);
                } finally {
                  B(false);
                }
              }}
            >
              <label>
                Description
                <input name="description" required />
              </label>
              <label>
                Amount
                <input
                  name="amount"
                  type="number"
                  min=".01"
                  step=".01"
                  required
                />
              </label>
              <label>
                Date
                <input name="date" type="date" required />
              </label>
              <button disabled={busy}>Record expense</button>
            </form>
            {(data.expenses || []).map((x) => (
              <p key={x.id}>
                {x.spent_on} · {x.description} · {money(x.amount)}
              </p>
            ))}
          </section>
          <section>
            <h2>Return credits</h2>
            {(data.returns || []).map((x) => (
              <p key={x.id}>
                Credit {x.id} · Invoice {x.invoice_id} · {money(x.amount)}{" "}
                <button
                  onClick={() => {
                    const w = window.open("", "_blank");
                    if (!w) return;
                    w.document.title = "Credit note";
                    const pre = w.document.createElement("pre");
                    pre.textContent = [
                      "Hoor Fashion Wholesale",
                      "RETURN CREDIT NOTE",
                      x.id,
                      "Invoice: " + x.invoice_id,
                      "Date: " + x.created_at,
                      "Quantity: " + x.qty,
                      "Credit: " + money(x.amount),
                    ].join("\\n");
                    w.document.body.append(pre);
                    w.print();
                  }}
                >
                  Print credit note
                </button>
              </p>
            ))}
            <h2>Refund ledger</h2>
            {(data.refunds || []).map((x) => (
              <p key={x.id}>
                {x.invoice_id} · {x.method} · {money(x.amount)}
              </p>
            ))}
          </section>
          <p>
            Cash movement excludes opening balances and is not profit. Profit
            estimate excludes taxes, depreciation and unrecorded adjustments.
          </p>
        </>
      )}
    </div>
  );
}
