import { db, auth } from "./firebase-config.js";
import { signInWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { collection, getDocs, getDoc, addDoc, setDoc, updateDoc, deleteDoc, doc } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

let cachedOrders = [];

document.getElementById("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await signInWithEmailAndPassword(auth, document.getElementById("admin-email").value, document.getElementById("admin-pass").value);
  } catch (err) { document.getElementById("login-err").textContent = err.message; }
});
document.getElementById("logout-btn").addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, (u) => {
  document.getElementById("login-view").classList.toggle("hidden", !!u);
  document.getElementById("dash-view").classList.toggle("hidden", !u);
  document.getElementById("logout-btn").classList.toggle("hidden", !u);
  if (u) loadAll();
});

document.querySelectorAll(".tab-btn").forEach(b => b.addEventListener("click", () => {
  document.querySelectorAll(".tab-btn").forEach(x => x.classList.remove("active"));
  document.querySelectorAll("section.panel").forEach(x => x.classList.add("hidden"));
  b.classList.add("active");
  document.getElementById(b.dataset.tab).classList.remove("hidden");
}));

async function loadAll() {
  const [oSnap, pSnap, b2bSnap, rSnap, sSnap] = await Promise.all([
    getDocs(collection(db, "orders")), getDocs(collection(db, "products")),
    getDocs(collection(db, "inquiries")), getDocs(collection(db, "reviews")),
    getDoc(doc(db, "settings", "store"))
  ]);

  cachedOrders = oSnap.docs.map(d => ({ id: d.id, ...d.data() }));
  const prods = pSnap.docs.map(d => ({ id: d.id, ...d.data() }));

  document.getElementById("st-orders").textContent = cachedOrders.length;
  document.getElementById("st-rev").textContent = "₹" + cachedOrders.reduce((s, o) => s + Number(o.total || 0), 0);
  document.getElementById("st-pend").textContent = cachedOrders.filter(o => o.status === "Pending").length;
  document.getElementById("st-b2b").textContent = b2bSnap.size;

  // Orders Table
  const tbody = document.getElementById("orders-tbody");
  tbody.innerHTML = cachedOrders.map(o => `
    <tr>
      <td><b>${o.orderId}</b><br/><small>${o.paymentMethod} (${o.paymentStatus})</small></td>
      <td>${o.customer?.name}<br/><small>${o.customer?.phone}<br/>${o.customer?.address} - ${o.customer?.pincode}</small></td>
      <td>${(o.items || []).map(i => `${i.name} (${i.weight}) ×${i.qty}`).join("<br/>")}<br/><b>Total: ₹${o.total}</b></td>
      <td>
        <select id="st-${o.id}">${["Pending", "Packed", "Shipped", "Delivered", "Cancelled"].map(s => `<option ${o.status === s ? "selected" : ""}>${s}</option>`).join("")}</select>
        <input type="text" id="tr-${o.id}" value="${o.trackingNumber || ''}" placeholder="AWB / Tracking ID" />
      </td>
      <td style="display:flex; flex-direction:column; gap:0.35rem;">
        <button class="btn btn-gold" data-save="${o.id}">Save</button>
        <button class="btn" data-inv="${o.id}">Print Invoice</button>
        <a class="btn btn-green" style="text-align:center;text-decoration:none;" target="_blank" href="https://wa.me/91${o.customer?.phone}?text=${encodeURIComponent(`Hi ${o.customer?.name}, your Kiva Honey order ${o.orderId} is now ${o.status}. Tracking: ${o.trackingNumber || 'Updating soon'}`)}">WhatsApp</a>
      </td>
    </tr>`).join("");

  tbody.querySelectorAll("[data-save]").forEach(b => b.addEventListener("click", async () => {
    const id = b.dataset.save;
    await updateDoc(doc(db, "orders", id), {
      status: document.getElementById(`st-${id}`).value,
      trackingNumber: document.getElementById(`tr-${id}`).value.trim()
    });
    alert(`Order ${id} updated.`);
  }));

  tbody.querySelectorAll("[data-inv]").forEach(b => b.addEventListener("click", () => {
    const o = cachedOrders.find(x => x.id === b.dataset.inv);
    const w = window.open("", "_blank");
    w.document.write(`<h2>KIVA HONEY — INVOICE</h2><p><b>Order:</b> ${o.orderId} | <b>Customer:</b> ${o.customer.name} (${o.customer.phone})</p><p>${o.customer.address}, ${o.customer.pincode}</p><hr/><ul>${o.items.map(i => `<li>${i.name} (${i.weight}) × ${i.qty} = ₹${i.price * i.qty}</li>`).join("")}</ul><p><b>Total Paid/Payable: ₹${o.total}</b> (${o.paymentMethod})</p><script>window.print()</script>`);
  }));

  // Products List
  document.getElementById("products-list").innerHTML = prods.map(p => `
    <div style="display:flex; justify-content:space-between; padding:0.65rem 0; border-bottom:1px solid #e2e8f0;">
      <span><b>${p.name}</b> (${p.category})</span>
      <button class="btn btn-red" data-delp="${p.id}">Delete</button>
    </div>`).join("");
  document.querySelectorAll("[data-delp]").forEach(b => b.addEventListener("click", async () => {
    if (confirm("Delete product?")) { await deleteDoc(doc(db, "products", b.dataset.delp)); loadAll(); }
  }));

  // B2B Inquiries
  document.getElementById("b2b-list").innerHTML = b2bSnap.docs.map(d => {
    const x = d.data();
    return `<div style="padding:0.6rem; border-bottom:1px solid #e2e8f0;"><b>${x.name}</b> (${x.phone}) — Qty: ${x.qty}<br/><small>${x.message}</small></div>`;
  }).join("") || "<p>No inquiries yet.</p>";

  // Reviews
  document.getElementById("rev-list").innerHTML = rSnap.docs.map(d => {
    const r = d.data();
    return `<div style="display:flex; justify-content:space-between; padding:0.6rem; border-bottom:1px solid #e2e8f0;">
      <span><b>${r.name}</b> (${r.rating}★): "${r.text}"</span>
      <span>${!r.approved ? `<button class="btn btn-green" data-appr="${d.id}">Approve</button>` : 'Approved'} <button class="btn btn-red" data-delr="${d.id}">✕</button></span>
    </div>`;
  }).join("") || "<p>No reviews yet.</p>";
  document.querySelectorAll("[data-appr]").forEach(b => b.addEventListener("click", async () => { await updateDoc(doc(db, "reviews", b.dataset.appr), { approved: true }); loadAll(); }));
  document.querySelectorAll("[data-delr]").forEach(b => b.addEventListener("click", async () => { await deleteDoc(doc(db, "reviews", b.dataset.delr)); loadAll(); }));

  // Load Settings into Form
  if (sSnap.exists()) {
    const s = sSnap.data();
    document.getElementById("set-announce").value = s.announce || "";
    document.getElementById("set-wa").value = s.whatsapp || "";
    document.getElementById("set-free").value = s.freeShipAbove ?? 999;
    document.getElementById("set-fee").value = s.shipFee ?? 79;
    document.getElementById("set-fssai").value = s.fssai || "";
    document.getElementById("set-worker").value = s.workerUrl || "";
  }
}

// Export Orders CSV
document.getElementById("export-csv-btn").addEventListener("click", () => {
  const rows = [["OrderID", "Customer", "Phone", "Pincode", "Total", "Payment", "Status", "Tracking"]];
  cachedOrders.forEach(o => rows.push([o.orderId, o.customer?.name, o.customer?.phone, o.customer?.pincode, o.total, o.paymentMethod, o.status, o.trackingNumber]));
  const csv = "data:text/csv;charset=utf-8," + rows.map(r => r.join(",")).join("\n");
  const a = document.createElement("a"); a.href = encodeURI(csv); a.download = "kiva_orders.csv"; a.click();
});

// Forms
document.getElementById("product-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  await addDoc(collection(db, "products"), {
    name: document.getElementById("p-name").value.trim(), category: document.getElementById("p-cat").value,
    image: document.getElementById("p-img").value.trim(), description: document.getElementById("p-desc").value.trim(),
    variants: [
      { weight: "250g", price: Number(document.getElementById("p-250").value), stock: Number(document.getElementById("s-250").value) },
      { weight: "500g", price: Number(document.getElementById("p-500").value), stock: Number(document.getElementById("s-500").value) },
      { weight: "1kg", price: Number(document.getElementById("p-1000").value), stock: Number(document.getElementById("s-1000").value) }
    ], active: true
  });
  e.target.reset(); loadAll();
});

document.getElementById("batch-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const code = document.getElementById("b-code").value.trim().toUpperCase();
  await setDoc(doc(db, "batches", code), {
    floralSource: document.getElementById("b-floral").value.trim(), region: document.getElementById("b-region").value.trim(),
    moisture: document.getElementById("b-moist").value.trim(), hmf: document.getElementById("b-hmf").value.trim(),
    reportUrl: document.getElementById("b-url").value.trim(), labStatus: "FSSAI Passed"
  });
  alert(`Batch ${code} saved!`); e.target.reset();
});

document.getElementById("coupon-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const code = document.getElementById("c-code").value.trim().toUpperCase();
  await setDoc(doc(db, "coupons", code), {
    type: document.getElementById("c-type").value, value: Number(document.getElementById("c-val").value),
    minOrder: Number(document.getElementById("c-min").value || 0), active: true
  });
  alert(`Coupon ${code} created!`); e.target.reset();
});

document.getElementById("settings-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  await setDoc(doc(db, "settings", "store"), {
    announce: document.getElementById("set-announce").value.trim(),
    whatsapp: document.getElementById("set-wa").value.trim(),
    freeShipAbove: Number(document.getElementById("set-free").value),
    shipFee: Number(document.getElementById("set-fee").value),
    fssai: document.getElementById("set-fssai").value.trim(),
    workerUrl: document.getElementById("set-worker").value.trim()
  }, { merge: true });
  alert("Live store settings updated!");
});

