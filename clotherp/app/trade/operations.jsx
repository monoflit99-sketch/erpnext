"use client";
import { useEffect, useState } from "react";
import { db, allRows } from "./database";
import { compressInventoryPhoto } from "../store/inventory-photo";
const blank = () => ({ item_id: "", location_id: "", qty: 1, price: 0 });
const sectionTables = {
  "Sales & purchases": [
    "items",
    "locations",
    "parties",
    "invoices",
    "lines",
    "payments",
    "refunds",
  ],
  "Transfers & returns": ["items", "locations", "lines", "transfers"],
  "Product tools": ["items"],
};
const money = (n) =>
  new Intl.NumberFormat("en-BD", { style: "currency", currency: "BDT" }).format(
    n,
  );
function parseCSV(s) {
  let rows = [],
    row = [],
    cell = "",
    quoted = false;
  for (let i = 0; i < s.length; i++) {
    let ch = s[i];
    if (ch === '"') {
      if (quoted && s[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && ch === ",") {
      row.push(cell);
      cell = "";
    } else if (!quoted && (ch === "\n" || ch === "\r")) {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (quoted) throw Error("Unclosed CSV quote");
  row.push(cell);
  if (row.some(Boolean)) rows.push(row);
  return rows;
}
export default function Operations({ company, role, section, onChanged }) {
  const [data, D] = useState({}),
    [lines, L] = useState([blank()]),
    [kind, K] = useState("sale"),
    [msg, M] = useState(""),
    [busy, B] = useState(false),
    [invoice, I] = useState(""),
    [scan, S] = useState(""),
    [images, G] = useState({});
  const rows = (t) => data[t] || [],
    manager = ["admin", "manager"].includes(role);
  async function load(c) {
    const entries = await Promise.all(
      sectionTables[section].map(async (t) => [
        t,
        await allRows(
          "ce_" + t,
          c,
          "*",
          t === "balances" ? "item_id" : t === "members" ? "user_id" : "id",
        ),
      ]),
    );
    const d = Object.fromEntries(entries);
    D(d);
    if (section !== "Product tools") return;
    const pics = await Promise.all(
      d.items
        .filter((i) => i.image_path)
        .map(async (i) => [
          i.id,
          (
            await db.storage
              .from("cloth-images")
              .createSignedUrl(i.image_path, 600)
          ).data?.signedUrl,
        ]),
    );
    G(Object.fromEntries(pics));
  }
  useEffect(() => {
    D({});
    G({});
    I("");
    L([blank()]);
    load(company).catch((e) => M(e.message));
  }, [company, section]);
  async function run(e, fn) {
    e.preventDefault();
    if (busy) return;
    B(true);
    M("");
    try {
      const r = await fn(new FormData(e.currentTarget));
      if (r?.error) throw r.error;
      await load(company);
      onChanged();
      M("Saved successfully");
    } catch (err) {
      M(err.message || "Request failed");
    } finally {
      B(false);
    }
  }
  const rpc = (n, args) => db.rpc(n, { c: company, ...args });
  const opts = (items, label = (x) => x.name) => (
    <>
      <option value="">Select</option>
      {items.map((x) => (
        <option key={x.id} value={x.id}>
          {label(x)}
        </option>
      ))}
    </>
  );
  const itemName = (id) => rows("items").find((x) => x.id === id)?.sku || id,
    locName = (id) => rows("locations").find((x) => x.id === id)?.name || id;
  const due = (i) =>
    Number(i.total) -
    rows("payments")
      .filter((p) => p.invoice_id === i.id)
      .reduce((a, p) => a + Number(p.amount), 0) +
    rows("refunds")
      .filter((p) => p.invoice_id === i.id)
      .reduce((a, p) => a + Number(p.amount), 0);
  function edit(index, key, value) {
    L((old) => old.map((x, i) => (i === index ? { ...x, [key]: value } : x)));
  }
  function lookup(e) {
    e.preventDefault();
    const p = rows("items").find((i) => i.barcode === scan || i.sku === scan);
    if (!p) {
      M("Barcode not found");
      return;
    }
    L((old) => [
      ...old.filter((x) => x.item_id),
      { ...blank(), item_id: p.id },
    ]);
    S("");
  }
  function download(name, headers, records) {
    const quote = (v) =>
      '"' +
      String(v ?? "")
        .replace(/^[=+@-]/, "'$&")
        .replaceAll('"', '""') +
      '"';
    const blob = new Blob(
      [[headers, ...records].map((r) => r.map(quote).join(",")).join("\r\n")],
      { type: "text/csv;charset=utf-8" },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const selected = rows("invoices").find((i) => i.id === invoice);
  return (
    <div>
      <style>
        {
          "@media print { .no-print {display:none!important} main{padding:0} #print-invoice{display:block!important} } @media screen { #print-invoice{margin-top:20px} }"
        }
      </style>
      <div className="no-print">
        <p role="status">{msg}</p>
        {section === "Sales & purchases" && (
          <div className="metrics">
            {[
              [
                "Net sales",
                rows("invoices")
                  .filter((i) => i.kind === "sale")
                  .reduce((a, i) => a + Number(i.total), 0),
              ],
              [
                "Net purchases",
                rows("invoices")
                  .filter((i) => i.kind === "purchase")
                  .reduce((a, i) => a + Number(i.total), 0),
              ],
              [
                "Customer dues",
                rows("invoices")
                  .filter((i) => i.kind === "sale")
                  .reduce((a, i) => a + due(i), 0),
              ],
              [
                "Supplier dues",
                rows("invoices")
                  .filter((i) => i.kind === "purchase")
                  .reduce((a, i) => a + due(i), 0),
              ],
            ].map(([n, v]) => (
              <article key={n}>
                {n}
                <strong>{money(v)}</strong>
              </article>
            ))}
          </div>
        )}
        {section === "Sales & purchases" && (manager || role === "sales") && (
          <section>
            <h2>Sales and purchases</h2>
            <button
              type="button"
              onClick={async () => {
                let stream;
                try {
                  if (!window.BarcodeDetector)
                    throw Error(
                      "Camera scanning unsupported; use keyboard scanner",
                    );
                  stream = await navigator.mediaDevices.getUserMedia({
                    video: { facingMode: { ideal: "environment" } },
                  });
                  const video = document.createElement("video");
                  video.srcObject = stream;
                  video.muted = true;
                  video.playsInline = true;
                  await video.play();
                  const detector = new window.BarcodeDetector();
                  for (let j = 0; j < 30; j++) {
                    const found = await detector.detect(video);
                    if (found.length) {
                      S(found[0].rawValue);
                      M("Barcode captured; select Add scanned item");
                      return;
                    }
                    await new Promise((r) => setTimeout(r, 200));
                  }
                  M("No barcode detected");
                } catch (e) {
                  M(e.message);
                } finally {
                  stream?.getTracks().forEach((t) => t.stop());
                }
              }}
            >
              Scan with camera
            </button>
            <form onSubmit={lookup}>
              <label>
                Scan barcode or SKU (USB/Bluetooth keyboard scanner)
                <input
                  value={scan}
                  onChange={(e) => S(e.target.value)}
                  required
                />
              </label>
              <button>Add scanned item</button>
            </form>
            <form
              onSubmit={(e) =>
                run(e, async (f) => {
                  const r = await rpc("ce_multi", {
                    k: kind,
                    p: f.get("party"),
                    lines: lines.map((x) => ({
                      ...x,
                      qty: Number(x.qty),
                      price: Number(x.price),
                    })),
                  });
                  if (!r.error) {
                    I(r.data);
                    L([blank()]);
                  }
                  return r;
                })
              }
            >
              <label>
                Type
                <select value={kind} onChange={(e) => K(e.target.value)}>
                  <option value="sale">Sale</option>
                  {manager && <option value="purchase">Purchase</option>}
                </select>
              </label>
              <label>
                Contact
                <select name="party" required>
                  {opts(
                    rows("parties").filter(
                      (p) =>
                        p.kind === (kind === "sale" ? "customer" : "supplier"),
                    ),
                  )}
                </select>
              </label>
              {lines.map((l, j) => (
                <div className="fields" key={j}>
                  <label>
                    Product
                    <select
                      required
                      value={l.item_id}
                      onChange={(e) => edit(j, "item_id", e.target.value)}
                    >
                      {opts(rows("items"), (i) => i.sku + " — " + i.name)}
                    </select>
                  </label>
                  <label>
                    Warehouse
                    <select
                      required
                      value={l.location_id}
                      onChange={(e) => edit(j, "location_id", e.target.value)}
                    >
                      {opts(rows("locations"))}
                    </select>
                  </label>
                  <label>
                    Pieces
                    <input
                      type="number"
                      min="1"
                      step="1"
                      required
                      value={l.qty}
                      onChange={(e) => edit(j, "qty", e.target.value)}
                    />
                  </label>
                  {kind === "purchase" && (
                    <label>
                      Unit cost
                      <input
                        type="number"
                        min="0"
                        step=".01"
                        required
                        value={l.price}
                        onChange={(e) => edit(j, "price", e.target.value)}
                      />
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      L((old) =>
                        old.length > 1
                          ? old.filter((_, i) => i !== j)
                          : [blank()],
                      )
                    }
                  >
                    Remove
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => L((old) => [...old, blank()])}
              >
                Add line
              </button>{" "}
              <button disabled={busy}>Post invoice</button>
            </form>
          </section>
        )}
        {manager && section === "Transfers & returns" && (
          <>
            <section>
              <h2>Warehouse transfer</h2>
              <form
                onSubmit={(e) =>
                  run(e, (f) =>
                    rpc("ce_transfer", {
                      i: f.get("item"),
                      s: f.get("source"),
                      d: f.get("destination"),
                      q: Number(f.get("qty")),
                    }),
                  )
                }
              >
                <label>
                  Item
                  <select name="item" required>
                    {opts(rows("items"), (i) => i.sku)}
                  </select>
                </label>
                {["source", "destination"].map((n) => (
                  <label key={n}>
                    {n}
                    <select name={n} required>
                      {opts(rows("locations"))}
                    </select>
                  </label>
                ))}
                <label>
                  Pieces
                  <input name="qty" type="number" min="1" required />
                </label>
                <button disabled={busy}>Transfer</button>
              </form>
              <h3>Recent transfers</h3>
              {rows("transfers").map((t) => (
                <p key={t.id}>
                  {itemName(t.item_id)} · {locName(t.source_id)} →{" "}
                  {locName(t.destination_id)} · {t.qty}
                </p>
              ))}
            </section>
            <section>
              <h2>Sales / purchase returns</h2>
              <form
                onSubmit={(e) =>
                  run(e, (f) =>
                    rpc("ce_refund_return", {
                      l: f.get("line"),
                      q: Number(f.get("qty")),
                      m: f.get("method"),
                    }),
                  )
                }
              >
                <label>
                  Original invoice line
                  <select name="line" required>
                    {opts(
                      rows("lines"),
                      (l) =>
                        l.invoice_id +
                        " · " +
                        itemName(l.item_id) +
                        " · " +
                        l.qty +
                        " pcs",
                    )}
                  </select>
                </label>
                <label>
                  Pieces returned
                  <input name="qty" type="number" min="1" required />
                </label>
                <label>
                  Refund method
                  <select name="method">
                    {["cash", "bank", "bKash", "Nagad"].map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </label>
                <button disabled={busy}>Record return and any refund</button>
              </form>
              <p>
                Refunds are recorded only; settle the actual money separately.
              </p>
            </section>
          </>
        )}
        {manager && section === "Product tools" && (
          <>
            <section>
              <h2>Product barcode and image</h2>
              <button
                type="button"
                onClick={() => {
                  const w = window.open("", "_blank");
                  if (!w) return;
                  const patterns = [
                    "nnnwwnwnn",
                    "wnnwnnnnw",
                    "nnwwnnnnw",
                    "wnwwnnnnn",
                    "nnnwwnnnw",
                    "wnnwwnnnn",
                    "nnwwwnnnn",
                    "nnnwnnwnw",
                    "wnnwnnwnn",
                    "nnwwnnwnn",
                    "wnnnnwnnw",
                    "nnwnnwnnw",
                    "wnwnnwnnn",
                    "nnnnwwnnw",
                    "wnnnwwnnn",
                    "nnwnwwnnn",
                    "nnnnnwwnw",
                    "wnnnnwwnn",
                    "nnwnnwwnn",
                    "nnnnwwwnn",
                    "wnnnnnnww",
                    "nnwnnnnww",
                    "wnwnnnnwn",
                    "nnnnwnnww",
                    "wnnnwnnwn",
                    "nnwnwnnwn",
                    "nnnnnnwww",
                    "wnnnnnwwn",
                    "nnwnnnwwn",
                    "nnnnwnwwn",
                    "wwnnnnnnw",
                    "nwwnnnnnw",
                    "wwwnnnnnn",
                    "nwnnwnnnw",
                    "wwnnwnnnn",
                    "nwwnwnnnn",
                    "nwnnnnwnw",
                    "wwnnnnwnn",
                    "nwwnnnwnn",
                    "nwnwnwnnn",
                    "nwnwnnnwn",
                    "nwnnnwnwn",
                    "nnnwnwnwn",
                    "nwnnwnwnn",
                  ];
                  const chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%*";
                  for (const item of rows("items")) {
                    const code = item.barcode || item.sku;
                    if (
                      !code ||
                      [...code].some((c) => !chars.includes(c) || c === "*")
                    )
                      continue;
                    const label = w.document.createElement("div");
                    label.style.cssText =
                      "display:inline-block;padding:12px;break-inside:avoid;text-align:center";
                    const svg = w.document.createElementNS(
                      "http://www.w3.org/2000/svg",
                      "svg",
                    );
                    let x = 20;
                    for (const ch of "*" + code + "*") {
                      const pattern = patterns[chars.indexOf(ch)];
                      for (let j = 0; j < 9; j++) {
                        const width = pattern[j] === "w" ? 3 : 1;
                        if (j % 2 === 0) {
                          const bar = w.document.createElementNS(
                            svg.namespaceURI,
                            "rect",
                          );
                          bar.setAttribute("x", x);
                          bar.setAttribute("width", width);
                          bar.setAttribute("height", 45);
                          svg.append(bar);
                        }
                        x += width;
                      }
                      x++;
                    }
                    svg.setAttribute("width", x + 20);
                    svg.setAttribute("height", 45);
                    label.append(svg);
                    const p = w.document.createElement("div");
                    p.textContent = code + " · " + item.name;
                    label.append(p);
                    w.document.body.append(label);
                  }
                  w.print();
                }}
              >
                Print Code 39 labels
              </button>
              <form
                onSubmit={(event) =>
                  run(event, async (form) => {
                    const id = form.get("item");
                    const file = form.get("image");
                    const patch = {
                      barcode: String(form.get("barcode")).trim() || null,
                    };
                    const photo = file?.size
                      ? await compressInventoryPhoto(file)
                      : null;
                    if (photo) {
                      const path = company + "/" + id + ".webp";
                      const result = await db.storage
                        .from("cloth-images")
                        .upload(path, photo, {
                          upsert: true,
                          contentType: "image/webp",
                          cacheControl: "60",
                        });
                      if (result.error) throw result.error;
                      patch.image_path = path;
                    }
                    return db
                      .from("ce_items")
                      .update(patch)
                      .eq("company_id", company)
                      .eq("id", id);
                  })
                }
              >
                <label>
                  Product
                  <select name="item" required>
                    {opts(rows("items"), (i) => i.sku)}
                  </select>
                </label>
                <label>
                  Barcode
                  <input name="barcode" />
                </label>
                <label>
                  Replace inventory photo
                  <input
                    name="image"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                  />
                </label>
                <button disabled={busy}>Save product media</button>
              </form>
              <div className="metrics">
                {rows("items")
                  .filter((i) => images[i.id])
                  .map((i) => (
                    <article key={i.id}>
                      <img src={images[i.id]} alt={i.name} width="100" />
                      <p>{i.sku}</p>
                    </article>
                  ))}
              </div>
            </section>
            <section>
              <h2>CSV product import</h2>
              <p>
                Columns:
                sku,name,size,colour,price,wholesale_min,wholesale_price,barcode
              </p>
              <form
                onSubmit={(e) =>
                  run(e, async (f) => {
                    const [header, ...records] = parseCSV(
                      (await f.get("csv").text()).replace(/^\uFEFF/, ""),
                    );
                    const expected = [
                      "sku",
                      "name",
                      "size",
                      "colour",
                      "price",
                      "wholesale_min",
                      "wholesale_price",
                      "barcode",
                    ];
                    if (
                      header?.join(",") !== expected.join(",") ||
                      !records.length ||
                      records.length > 500 ||
                      records.some(
                        (r) =>
                          r.length !== 8 ||
                          !r[0].trim() ||
                          !r[1].trim() ||
                          !r[4].trim() ||
                          !r[5].trim() ||
                          !r[6].trim(),
                      )
                    )
                      throw Error("Invalid CSV; use template and 1–500 rows");
                    return db
                      .from("ce_items")
                      .insert(
                        records.map((r) => ({
                          ...Object.fromEntries(
                            expected.map((k, j) => [k, r[j]]),
                          ),
                          barcode: r[7] || null,
                          company_id: company,
                        })),
                      );
                  })
                }
              >
                <input name="csv" type="file" accept=".csv" required />
                <button disabled={busy}>Import products</button>
              </form>
            </section>
          </>
        )}
        {section === "Sales & purchases" && (
          <section>
            <h2>Exports and printable invoices</h2>
            <button
              onClick={() =>
                download(
                  "products.csv",
                  [
                    "sku",
                    "name",
                    "size",
                    "colour",
                    "price",
                    "wholesale_min",
                    "wholesale_price",
                    "barcode",
                  ],
                  rows("items").map((i) => [
                    i.sku,
                    i.name,
                    i.size,
                    i.colour,
                    i.price,
                    i.wholesale_min,
                    i.wholesale_price,
                    i.barcode,
                  ]),
                )
              }
            >
              Export products
            </button>{" "}
            <button
              onClick={() =>
                download(
                  "invoices.csv",
                  ["id", "kind", "date", "total", "due"],
                  rows("invoices").map((i) => [
                    i.id,
                    i.kind,
                    i.created_at,
                    i.total,
                    due(i),
                  ]),
                )
              }
            >
              Export invoices
            </button>
            <label>
              Invoice
              <select value={invoice} onChange={(e) => I(e.target.value)}>
                {opts(rows("invoices"), (i) => i.kind + " · " + i.id)}
              </select>
            </label>
            <button disabled={!selected} onClick={() => window.print()}>
              Print / Save PDF
            </button>
          </section>
        )}
      </div>
      {selected && (
        <section id="print-invoice">
          <h1>Hoor Fashion Wholesale</h1>
          <h2>{selected.kind === "sale" ? "Sales" : "Purchase"} invoice</h2>
          <p>
            {selected.id} · {new Date(selected.created_at).toLocaleDateString()}
          </p>
          <p>{rows("parties").find((p) => p.id === selected.party_id)?.name}</p>
          <table>
            <thead>
              <tr>
                <th>SKU</th>
                <th>Qty</th>
                <th>Unit price</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              {rows("lines")
                .filter((l) => l.invoice_id === selected.id)
                .map((l) => (
                  <tr key={l.id}>
                    <td>{itemName(l.item_id)}</td>
                    <td>{l.qty}</td>
                    <td>{money(l.unit_price)}</td>
                    <td>{money(l.qty * l.unit_price)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          <p>
            Return credits:{" "}
            {money(
              rows("returns")
                .filter((r) => r.invoice_id === selected.id)
                .reduce((a, r) => a + Number(r.amount), 0),
            )}
          </p>
          <p>Net total: {money(selected.total)}</p>
          <p>Outstanding: {money(due(selected))}</p>
        </section>
      )}
    </div>
  );
}
