const API_URL = "https://kiva-api.web--dev.workers.dev";
let token = localStorage.getItem("kiva_admin_token") || "";
let cachedOrders = [];
let cachedProducts = [];
let activeRestockProduct = null;

const authHeaders = () => ({
  "Content-Type": "application/json",
  "Authorization": `Bearer ${token}`
});

function toast(msg) {
  const box = document.getElementById("toast-box");
  box.textContent = msg;
  box.classList.remove("hidden");
  clearTimeout(window._t);
  window._t = setTimeout(() => box.classList.add("hidden"), 3000);
}

function checkAuth() {
  const loggedIn = !!token;
  document.getElementById("login-view").classList.toggle("hidden", loggedIn);
  document.getElementById("dash-view").classList.toggle("hidden", !loggedIn);
  document.getElementById("logout-btn").classList.toggle("hidden", !loggedIn);
  document.getElementById("refresh-btn").classList.toggle("hidden", !loggedIn);
  if (loggedIn) {
    loadAll();
    renderRestockLog();
  }
}

document.getElementById("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  document.getElementById("login-err").textContent = "";
  const res = await fetch(`${API_URL}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: document.getElementById("admin-email").value.trim(),
      password: document.getElementById("admin-pass").value
    })
  });
  const data = await res.json();
  if (!res.ok) return (document.getElementById("login-err").textContent = data.error || "Login failed");
  token = data.token;
  localStorage.setItem("kiva_admin_token", token);
  checkAuth();
});

document.getElementById("logout-btn").addEventListener("click", () => {
  token = "";
  localStorage.removeItem("kiva_admin_token");
  checkAuth();
});

document.getElementById("refresh-btn").addEventListener("click", () => {
  loadAll();
  toast("Dashboard refreshed");
});

document.querySelectorAll(".tab-btn").forEach(b => b.addEventListener("click", () => {
  document.querySelectorAll(".tab-btn").forEach(x => x.classList.remove("active"));
  document.querySelectorAll("section.panel").forEach(x => x.classList.add("hidden"));
  b.classList.add("active");
  document.getElementById(b.dataset.tab).classList.remove("hidden");
}));

async function loadAll() {
  const res = await fetch(`${API_URL}/api/admin/dashboard`, { headers: authHeaders() });
  if (res.status === 401) {
    token = "";
    localStorage.removeItem("kiva_admin_token");
    return checkAuth();
  }
  const data = await res.json();
  cachedOrders = data.orders || [];
  cachedProducts = data.products || [];

  // KPIs
  let totalJars = 0;
  let lowAlerts = 0;
  cachedProducts.forEach(p => {
    (p.variants || []).forEach(v => {
      const s = Number(v.stock || 0);
      totalJars += s;
      if (s <= 5) lowAlerts++;
    });
  });

  document.getElementById("st-orders").textContent = cachedOrders.length;
  document.getElementById("st-rev").textContent = "₹" + cachedOrders.reduce((s, o) => s + Number(o.total || 0), 0);
  document.getElementById("st-pend").textContent = cachedOrders.filter(o => o.status === "Pending").length;
  document.getElementById("st-stock").textContent = totalJars;
  document.getElementById("st-low").textContent = lowAlerts;
  document.getElementById("st-b2b").textContent = (data.inquiries || []).length;

  renderOrders();
  renderStockTable();

  document.getElementById("b2b-list").innerHTML = (data.inquiries || []).map(x => `
    <div style="padding:0.65rem 0; border-bottom:1px solid var(--border);">
      <b>${x.name}</b> (${x.phone}) — Qty: <b>${x.qty}</b><br/>
      <small style="color:var(--muted);">${x.message}</small>
    </div>`).join("") || "<p style='color:var(--muted);'>No inquiries yet.</p>";

  document.getElementById("rev-list").innerHTML = (data.reviews || []).map(r => `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem; padding:0.65rem 0; border-bottom:1px solid var(--border);">
      <span><b>${r.name}</b> (${r.rating}★): "${r.text}"</span>
      <span style="display:flex; gap:0.4rem;">
        ${!r.approved ? `<button class="btn btn-green btn-sm" data-appr="${r.id}">Approve</button>` : '<span class="badge b-ok">Approved</span>'}
        <button class="btn btn-red btn-sm" data-delr="${r.id}">✕</button>
      </span>
    </div>`).join("") || "<p style='color:var(--muted);'>No reviews yet.</p>";

  document.querySelectorAll("[data-appr]").forEach(b => b.addEventListener("click", async () => {
    await fetch(`${API_URL}/api/admin/reviews/${b.dataset.appr}`, { method: "PATCH", headers: authHeaders() });
    toast("Review approved");
    loadAll();
  }));

  document.querySelectorAll("[data-delr]").forEach(b => b.addEventListener("click", async () => {
    await fetch(`${API_URL}/api/admin/reviews/${b.dataset.delr}`, { method: "DELETE", headers: authHeaders() });
    toast("Review deleted");
    loadAll();
  }));

  if (data.settings) {
    const s = data.settings;
    document.getElementById("set-announce").value = s.announce || "";
    document.getElementById("set-wa").value = s.whatsapp || "";
    document.getElementById("set-free").value = s.freeShipAbove ?? 999;
    document.getElementById("set-fee").value = s.shipFee ?? 79;
    document.getElementById("set-fssai").value = s.fssai || "";
  }
}

/* ORDERS RENDER + FILTER */
function renderOrders() {
  const q = document.getElementById("order-search").value.trim().toLowerCase();
  const st = document.getElementById("order-filter").value;

  const filtered = cachedOrders.filter(o => {
    const matchStatus = st === "ALL" || o.status === st;
    const hay = `${o.orderId} ${o.customer?.name || ""} ${o.customer?.phone || ""}`.toLowerCase();
    return matchStatus && (!q || hay.includes(q));
  });

  const tbody = document.getElementById("orders-tbody");
  tbody.innerHTML = filtered.map(o => `
    <tr>
      <td><b>${o.orderId}</b><br/><small style="color:var(--muted);">${o.paymentMethod}</small></td>
      <td><b>${o.customer?.name || ""}</b><br/><small>${o.customer?.phone || ""}<br/>${o.customer?.address || ""} - ${o.customer?.pincode || ""}</small></td>
      <td>${(o.items || []).map(i => `${i.name} (${i.weight}) ×${i.qty}`).join("<br/>")}<br/><b>Total: ₹${o.total}</b></td>
      <td>
        <select id="st-${o.orderId}">${["Pending", "Packed", "Shipped", "Delivered", "Cancelled"].map(s => `<option ${o.status === s ? "selected" : ""}>${s}</option>`).join("")}</select>
        <input type="text" id="tr-${o.orderId}" value="${o.trackingNumber || ''}" placeholder="AWB / Tracking ID" />
      </td>
      <td style="display:flex; flex-direction:column; gap:0.35rem;">
        <button class="btn btn-gold btn-sm" data-save="${o.orderId}">Save</button>
        <button class="btn btn-sm" data-inv="${o.orderId}">Print Invoice</button>
        <a class="btn btn-green btn-sm" target="_blank" href="https://wa.me/91${o.customer?.phone}?text=${encodeURIComponent(`Hi ${o.customer?.name}, your Kiva Honey order ${o.orderId} is now ${o.status}. Tracking: ${o.trackingNumber || 'Updating soon'}`)}">WhatsApp</a>
      </td>
    </tr>`).join("") || `<tr><td colspan="5" style="text-align:center;color:var(--muted);">No matching orders found.</td></tr>`;

  tbody.querySelectorAll("[data-save]").forEach(b => b.addEventListener("click", async () => {
    const id = b.dataset.save;
    await fetch(`${API_URL}/api/admin/orders/${id}`, {
      method: "PATCH",
      headers: authHeaders(),
      body: JSON.stringify({
        status: document.getElementById(`st-${id}`).value,
        trackingNumber: document.getElementById(`tr-${id}`).value.trim()
      })
    });
    toast(`Order ${id} updated`);
    loadAll();
  }));

  tbody.querySelectorAll("[data-inv]").forEach(b => b.addEventListener("click", () => {
    const o = cachedOrders.find(x => x.orderId === b.dataset.inv);
    const w = window.open("", "_blank");
    w.document.write(`
      <html><head><title>Invoice ${o.orderId}</title>
      <style>body{font-family:sans-serif;padding:24px;color:#1f1d1a;}h2{color:#122b22;margin-bottom:4px;}table{width:100%;border-collapse:collapse;margin:16px 0;}th,td{border:1px solid #ddd;padding:8px;text-align:left;}th{background:#f6f1e6;}</style>
      </head><body>
      <h2>KIVA HONEY — TAX / RETAIL INVOICE</h2>
      <p><b>Order ID:</b> ${o.orderId} &nbsp;|&nbsp; <b>Payment:</b> ${o.paymentMethod}</p>
      <p><b>Customer:</b> ${o.customer?.name} (${o.customer?.phone})<br/>${o.customer?.address}, ${o.customer?.pincode}</p>
      <table><thead><tr><th>Item</th><th>Size</th><th>Qty</th><th>Amount</th></tr></thead><tbody>
      ${(o.items || []).map(i => `<tr><td>${i.name}</td><td>${i.weight}</td><td>${i.qty}</td><td>₹${i.price * i.qty}</td></tr>`).join("")}
      </tbody></table>
      <h3>Grand Total: ₹${o.total}</h3>
      <p style="font-size:12px;color:#666;">Thank you for choosing Kiva Honey (kivaproducts.in)</p>
      <script>window.print()</script></body></html>`);
  }));
}

document.getElementById("order-search").addEventListener("input", renderOrders);
document.getElementById("order-filter").addEventListener("change", renderOrders);

/* STOCK & PRODUCTS TABLE */
function stockBadge(n) {
  const s = Number(n || 0);
  if (s <= 0) return `<span class="badge b-out">Out (0)</span>`;
  if (s <= 5) return `<span class="badge b-low">Low (${s})</span>`;
  return `<span class="badge b-ok">${s} jars</span>`;
}

function renderStockTable() {
  const tbody = document.getElementById("stock-tbody");
  tbody.innerHTML = cachedProducts.map(p => {
    const v250 = (p.variants || []).find(v => v.weight === "250g") || { price: 0, stock: 0 };
    const v500 = (p.variants || []).find(v => v.weight === "500g") || { price: 0, stock: 0 };
    const v1k = (p.variants || []).find(v => v.weight === "1kg") || { price: 0, stock: 0 };
    return `
      <tr>
        <td><b>${p.name}</b><br/><small style="color:var(--muted);">${p.category}</small></td>
        <td>₹${v250.price}<br/>${stockBadge(v250.stock)}</td>
        <td>₹${v500.price}<br/>${stockBadge(v500.stock)}</td>
        <td>₹${v1k.price}<br/>${stockBadge(v1k.stock)}</td>
        <td style="display:flex; gap:0.4rem; flex-wrap:wrap;">
          <button class="btn btn-gold btn-sm" data-restock="${p.id}">+ Stock</button>
          <button class="btn btn-red btn-sm" data-delp="${p.id}">Delete</button>
        </td>
      </tr>`;
  }).join("") || `<tr><td colspan="5" style="text-align:center;color:var(--muted);">No products added yet.</td></tr>`;

  tbody.querySelectorAll("[data-restock]").forEach(b => b.addEventListener("click", () => {
    activeRestockProduct = cachedProducts.find(x => String(x.id) === String(b.dataset.restock));
    if (!activeRestockProduct) return;
    document.getElementById("restock-title").textContent = `Manage Stock — ${activeRestockProduct.name}`;
    document.getElementById("rs-mode").value = "add";
    document.getElementById("rs-250").value = 0;
    document.getElementById("rs-500").value = 0;
    document.getElementById("rs-1000").value = 0;
    document.getElementById("rs-note").value = "";
    document.getElementById("restock-modal").classList.remove("hidden");
  }));

  tbody.querySelectorAll("[data-delp]").forEach(b => b.addEventListener("click", async () => {
    if (confirm("Delete this product permanently?")) {
      await fetch(`${API_URL}/api/admin/products/${b.dataset.delp}`, { method: "DELETE", headers: authHeaders() });
      toast("Product deleted");
      loadAll();
    }
  }));
}

document.getElementById("rs-mode").addEventListener("change", (e) => {
  if (!activeRestockProduct) return;
  if (e.target.value === "set") {
    const v250 = (activeRestockProduct.variants || []).find(v => v.weight === "250g") || { stock: 0 };
    const v500 = (activeRestockProduct.variants || []).find(v => v.weight === "500g") || { stock: 0 };
    const v1k = (activeRestockProduct.variants || []).find(v => v.weight === "1kg") || { stock: 0 };
    document.getElementById("rs-250").value = v250.stock;
    document.getElementById("rs-500").value = v500.stock;
    document.getElementById("rs-1000").value = v1k.stock;
  } else {
    document.getElementById("rs-250").value = 0;
    document.getElementById("rs-500").value = 0;
    document.getElementById("rs-1000").value = 0;
  }
});

document.getElementById("close-restock").addEventListener("click", () => {
  document.getElementById("restock-modal").classList.add("hidden");
});

document.getElementById("restock-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!activeRestockProduct) return;

  const mode = document.getElementById("rs-mode").value;
  const n250 = Number(document.getElementById("rs-250").value || 0);
  const n500 = Number(document.getElementById("rs-500").value || 0);
  const n1k = Number(document.getElementById("rs-1000").value || 0);
  const note = document.getElementById("rs-note").value.trim() || (mode === "add" ? "New stock added" : "Stock adjusted");

  const updatedVariants = (activeRestockProduct.variants || []).map(v => {
    const cur = Number(v.stock || 0);
    if (v.weight === "250g") return { ...v, stock: mode === "add" ? cur + n250 : n250 };
    if (v.weight === "500g") return { ...v, stock: mode === "add" ? cur + n500 : n500 };
    if (v.weight === "1kg") return { ...v, stock: mode === "add" ? cur + n1k : n1k };
    return v;
  });

  // Save updated product first, then remove old record so zero data is lost
  const postRes = await fetch(`${API_URL}/api/admin/products`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      name: activeRestockProduct.name,
      category: activeRestockProduct.category,
      image: activeRestockProduct.image,
      description: activeRestockProduct.description,
      variants: updatedVariants
    })
  });

  if (postRes.ok) {
    await fetch(`${API_URL}/api/admin/products/${activeRestockProduct.id}`, {
      method: "DELETE",
      headers: authHeaders()
    });
    saveRestockLog(`${activeRestockProduct.name} (${mode === "add" ? "Added" : "Set"}: 250g=${n250}, 500g=${n500}, 1kg=${n1k}) — ${note}`);
    document.getElementById("restock-modal").classList.add("hidden");
    toast("Stock updated live!");
    loadAll();
  } else {
    toast("Failed to update stock");
  }
});

function saveRestockLog(entry) {
  const logs = JSON.parse(localStorage.getItem("kiva_restock_log") || "[]");
  logs.unshift({ time: new Date().toLocaleString(), entry });
  localStorage.setItem("kiva_restock_log", JSON.stringify(logs.slice(0, 30)));
  renderRestockLog();
}

function renderRestockLog() {
  const logs = JSON.parse(localStorage.getItem("kiva_restock_log") || "[]");
  document.getElementById("restock-log").innerHTML = logs.map(l => `
    <div class="log-item"><span>${l.entry}</span><small style="color:var(--muted);white-space:nowrap;">${l.time}</small></div>
  `).join("") || `<p style="color:var(--muted);font-size:0.85rem;">No stock updates recorded yet.</p>`;
}

document.getElementById("clear-log-btn").addEventListener("click", () => {
  localStorage.removeItem("kiva_restock_log");
  renderRestockLog();
  toast("Log cleared");
});

/* CSV EXPORTS */
document.getElementById("export-csv-btn").addEventListener("click", () => {
  const rows = [["OrderID", "Customer", "Phone", "Pincode", "Total", "Payment", "Status", "Tracking"]];
  cachedOrders.forEach(o => rows.push([o.orderId, o.customer?.name, o.customer?.phone, o.customer?.pincode, o.total, o.paymentMethod, o.status, o.trackingNumber]));
  const a = document.createElement("a");
  a.href = encodeURI("data:text/csv;charset=utf-8," + rows.map(r => r.join(",")).join("\n"));
  a.download = "kiva_orders.csv";
  a.click();
});

document.getElementById("export-stock-btn").addEventListener("click", () => {
  const rows = [["Product", "Category", "250g Price", "250g Stock", "500g Price", "500g Stock", "1kg Price", "1kg Stock"]];
  cachedProducts.forEach(p => {
    const v250 = (p.variants || []).find(v => v.weight === "250g") || { price: 0, stock: 0 };
    const v500 = (p.variants || []).find(v => v.weight === "500g") || { price: 0, stock: 0 };
    const v1k = (p.variants || []).find(v => v.weight === "1kg") || { price: 0, stock: 0 };
    rows.push([p.name, p.category, v250.price, v250.stock, v500.price, v500.stock, v1k.price, v1k.stock]);
  });
  const a = document.createElement("a");
  a.href = encodeURI("data:text/csv;charset=utf-8," + rows.map(r => r.join(",")).join("\n"));
  a.download = "kiva_stock_inventory.csv";
  a.click();
});

/* CREATE FORMS */
document.getElementById("product-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  await fetch(`${API_URL}/api/admin/products`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      name: document.getElementById("p-name").value.trim(),
      category: document.getElementById("p-cat").value,
      image: document.getElementById("p-img").value.trim(),
      description: document.getElementById("p-desc").value.trim(),
      variants: [
        { weight: "250g", price: Number(document.getElementById("p-250").value), stock: Number(document.getElementById("s-250").value) },
        { weight: "500g", price: Number(document.getElementById("p-500").value), stock: Number(document.getElementById("s-500").value) },
        { weight: "1kg", price: Number(document.getElementById("p-1000").value), stock: Number(document.getElementById("s-1000").value) }
      ]
    })
  });
  e.target.reset();
  toast("New product added!");
  loadAll();
});

document.getElementById("batch-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  await fetch(`${API_URL}/api/admin/batches`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      code: document.getElementById("b-code").value.trim().toUpperCase(),
      floralSource: document.getElementById("b-floral").value.trim(),
      region: document.getElementById("b-region").value.trim(),
      moisture: document.getElementById("b-moist").value.trim(),
      hmf: document.getElementById("b-hmf").value.trim(),
      reportUrl: document.getElementById("b-url").value.trim()
    })
  });
  toast("Batch report saved!");
  e.target.reset();
});

document.getElementById("coupon-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  await fetch(`${API_URL}/api/admin/coupons`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      code: document.getElementById("c-code").value.trim().toUpperCase(),
      type: document.getElementById("c-type").value,
      value: Number(document.getElementById("c-val").value),
      minOrder: Number(document.getElementById("c-min").value || 0)
    })
  });
  toast("Coupon created!");
  e.target.reset();
});

document.getElementById("settings-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  await fetch(`${API_URL}/api/admin/settings`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      announce: document.getElementById("set-announce").value.trim(),
      whatsapp: document.getElementById("set-wa").value.trim(),
      freeShipAbove: Number(document.getElementById("set-free").value),
      shipFee: Number(document.getElementById("set-fee").value),
      fssai: document.getElementById("set-fssai").value.trim()
    })
  });
  toast("Live store settings updated!");
});

checkAuth();
