const API_URL = "https://kiva-api.web--dev.workers.dev/"; // Replace with your Worker URL
let token = localStorage.getItem("kiva_admin_token") || "";
let cachedOrders = [];

const authHeaders = () => ({ "Content-Type": "application/json", "Authorization": `Bearer ${token}` });

function checkAuth() {
  const loggedIn = !!token;
  document.getElementById("login-view").classList.toggle("hidden", loggedIn);
  document.getElementById("dash-view").classList.toggle("hidden", !loggedIn);
  document.getElementById("logout-btn").classList.toggle("hidden", !loggedIn);
  if (loggedIn) loadAll();
}

document.getElementById("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const res = await fetch(`${API_URL}/api/admin/login`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: document.getElementById("admin-email").value.trim(), password: document.getElementById("admin-pass").value })
  });
  const data = await res.json();
  if (!res.ok) return (document.getElementById("login-err").textContent = data.error);
  token = data.token;
  localStorage.setItem("kiva_admin_token", token);
  checkAuth();
});

document.getElementById("logout-btn").addEventListener("click", () => {
  token = ""; localStorage.removeItem("kiva_admin_token"); checkAuth();
});

document.querySelectorAll(".tab-btn").forEach(b => b.addEventListener("click", () => {
  document.querySelectorAll(".tab-btn").forEach(x => x.classList.remove("active"));
  document.querySelectorAll("section.panel").forEach(x => x.classList.add("hidden"));
  b.classList.add("active");
  document.getElementById(b.dataset.tab).classList.remove("hidden");
}));

async function loadAll() {
  const res = await fetch(`${API_URL}/api/admin/dashboard`, { headers: authHeaders() });
  if (res.status === 401) { token = ""; localStorage.removeItem("kiva_admin_token"); return checkAuth(); }
  const data = await res.json();
  cachedOrders = data.orders || [];

  document.getElementById("st-orders").textContent = cachedOrders.length;
  document.getElementById("st-rev").textContent = "₹" + cachedOrders.reduce((s, o) => s + Number(o.total || 0), 0);
  document.getElementById("st-pend").textContent = cachedOrders.filter(o => o.status === "Pending").length;
  document.getElementById("st-b2b").textContent = (data.inquiries || []).length;

  const tbody = document.getElementById("orders-tbody");
  tbody.innerHTML = cachedOrders.map(o => `
    <tr>
      <td><b>${o.orderId}</b><br/><small>${o.paymentMethod}</small></td>
      <td>${o.customer?.name}<br/><small>${o.customer?.phone}<br/>${o.customer?.address} - ${o.customer?.pincode}</small></td>
      <td>${(o.items || []).map(i => `${i.name} (${i.weight}) ×${i.qty}`).join("<br/>")}<br/><b>Total: ₹${o.total}</b></td>
      <td>
        <select id="st-${o.orderId}">${["Pending", "Packed", "Shipped", "Delivered", "Cancelled"].map(s => `<option ${o.status === s ? "selected" : ""}>${s}</option>`).join("")}</select>
        <input type="text" id="tr-${o.orderId}" value="${o.trackingNumber || ''}" placeholder="AWB / Tracking ID" />
      </td>
      <td style="display:flex; flex-direction:column; gap:0.35rem;">
        <button class="btn btn-gold" data-save="${o.orderId}">Save</button>
        <button class="btn" data-inv="${o.orderId}">Print Invoice</button>
        <a class="btn btn-green" style="text-align:center;text-decoration:none;" target="_blank" href="https://wa.me/91${o.customer?.phone}?text=${encodeURIComponent(`Hi ${o.customer?.name}, your Kiva Honey order ${o.orderId} is now ${o.status}. Tracking: ${o.trackingNumber || 'Updating soon'}`)}">WhatsApp</a>
      </td>
    </tr>`).join("");

  tbody.querySelectorAll("[data-save]").forEach(b => b.addEventListener("click", async () => {
    const id = b.dataset.save;
    await fetch(`${API_URL}/api/admin/orders/${id}`, {
      method: "PATCH", headers: authHeaders(),
      body: JSON.stringify({ status: document.getElementById(`st-${id}`).value, trackingNumber: document.getElementById(`tr-${id}`).value.trim() })
    });
    alert(`Order ${id} updated.`);
  }));

  tbody.querySelectorAll("[data-inv]").forEach(b => b.addEventListener("click", () => {
    const o = cachedOrders.find(x => x.orderId === b.dataset.inv);
    const w = window.open("", "_blank");
    w.document.write(`<h2>KIVA HONEY — INVOICE</h2><p><b>Order:</b> ${o.orderId} | <b>Customer:</b> ${o.customer.name} (${o.customer.phone})</p><p>${o.customer.address}, ${o.customer.pincode}</p><hr/><ul>${o.items.map(i => `<li>${i.name} (${i.weight}) × ${i.qty} = ₹${i.price * i.qty}</li>`).join("")}</ul><p><b>Total: ₹${o.total}</b> (${o.paymentMethod})</p><script>window.print()</script>`);
  }));

  document.getElementById("products-list").innerHTML = (data.products || []).map(p => `
    <div style="display:flex; justify-content:space-between; padding:0.65rem 0; border-bottom:1px solid #e2e8f0;">
      <span><b>${p.name}</b> (${p.category})</span>
      <button class="btn btn-red" data-delp="${p.id}">Delete</button>
    </div>`).join("");
  document.querySelectorAll("[data-delp]").forEach(b => b.addEventListener("click", async () => {
    if (confirm("Delete product?")) { await fetch(`${API_URL}/api/admin/products/${b.dataset.delp}`, { method: "DELETE", headers: authHeaders() }); loadAll(); }
  }));

  document.getElementById("b2b-list").innerHTML = (data.inquiries || []).map(x => `<div style="padding:0.6rem; border-bottom:1px solid #e2e8f0;"><b>${x.name}</b> (${x.phone}) — Qty: ${x.qty}<br/><small>${x.message}</small></div>`).join("") || "<p>No inquiries yet.</p>";
  document.getElementById("rev-list").innerHTML = (data.reviews || []).map(r => `<div style="display:flex; justify-content:space-between; padding:0.6rem; border-bottom:1px solid #e2e8f0;"><span><b>${r.name}</b> (${r.rating}★): "${r.text}"</span><span>${!r.approved ? `<button class="btn btn-green" data-appr="${r.id}">Approve</button>` : 'Approved'} <button class="btn btn-red" data-delr="${r.id}">✕</button></span></div>`).join("") || "<p>No reviews yet.</p>";

  document.querySelectorAll("[data-appr]").forEach(b => b.addEventListener("click", async () => { await fetch(`${API_URL}/api/admin/reviews/${b.dataset.appr}`, { method: "PATCH", headers: authHeaders() }); loadAll(); }));
  document.querySelectorAll("[data-delr]").forEach(b => b.addEventListener("click", async () => { await fetch(`${API_URL}/api/admin/reviews/${b.dataset.delr}`, { method: "DELETE", headers: authHeaders() }); loadAll(); }));

  if (data.settings) {
    const s = data.settings;
    document.getElementById("set-announce").value = s.announce || "";
    document.getElementById("set-wa").value = s.whatsapp || "";
    document.getElementById("set-free").value = s.freeShipAbove ?? 999;
    document.getElementById("set-fee").value = s.shipFee ?? 79;
    document.getElementById("set-fssai").value = s.fssai || "";
  }
}

document.getElementById("export-csv-btn").addEventListener("click", () => {
  const rows = [["OrderID", "Customer", "Phone", "Pincode", "Total", "Payment", "Status", "Tracking"]];
  cachedOrders.forEach(o => rows.push([o.orderId, o.customer?.name, o.customer?.phone, o.customer?.pincode, o.total, o.paymentMethod, o.status, o.trackingNumber]));
  const a = document.createElement("a"); a.href = encodeURI("data:text/csv;charset=utf-8," + rows.map(r => r.join(",")).join("\n")); a.download = "kiva_orders.csv"; a.click();
});

document.getElementById("product-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  await fetch(`${API_URL}/api/admin/products`, {
    method: "POST", headers: authHeaders(),
    body: JSON.stringify({
      name: document.getElementById("p-name").value.trim(), category: document.getElementById("p-cat").value,
      image: document.getElementById("p-img").value.trim(), description: document.getElementById("p-desc").value.trim(),
      variants: [
        { weight: "250g", price: Number(document.getElementById("p-250").value), stock: Number(document.getElementById("s-250").value) },
        { weight: "500g", price: Number(document.getElementById("p-500").value), stock: Number(document.getElementById("s-500").value) },
        { weight: "1kg", price: Number(document.getElementById("p-1000").value), stock: Number(document.getElementById("s-1000").value) }
      ]
    })
  });
  e.target.reset(); loadAll();
});

document.getElementById("batch-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  await fetch(`${API_URL}/api/admin/batches`, {
    method: "POST", headers: authHeaders(),
    body: JSON.stringify({ code: document.getElementById("b-code").value.trim().toUpperCase(), floralSource: document.getElementById("b-floral").value.trim(), region: document.getElementById("b-region").value.trim(), moisture: document.getElementById("b-moist").value.trim(), hmf: document.getElementById("b-hmf").value.trim(), reportUrl: document.getElementById("b-url").value.trim() })
  });
  alert("Batch saved!"); e.target.reset();
});

document.getElementById("coupon-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  await fetch(`${API_URL}/api/admin/coupons`, {
    method: "POST", headers: authHeaders(),
    body: JSON.stringify({ code: document.getElementById("c-code").value.trim().toUpperCase(), type: document.getElementById("c-type").value, value: Number(document.getElementById("c-val").value), minOrder: Number(document.getElementById("c-min").value || 0) })
  });
  alert("Coupon created!"); e.target.reset();
});

document.getElementById("settings-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  await fetch(`${API_URL}/api/admin/settings`, {
    method: "POST", headers: authHeaders(),
    body: JSON.stringify({ announce: document.getElementById("set-announce").value.trim(), whatsapp: document.getElementById("set-wa").value.trim(), freeShipAbove: Number(document.getElementById("set-free").value), shipFee: Number(document.getElementById("set-fee").value), fssai: document.getElementById("set-fssai").value.trim() })
  });
  alert("Live store settings updated!");
});

checkAuth();

