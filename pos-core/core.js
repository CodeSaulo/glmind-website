/* GL Minds · core de punto de venta
   Base común para GL Minds Farma y futuros POS (tiendas, tlapalerías).
   El core maneja: catálogo, código de barras (lector USB y cámara), venta, inventario por lotes
   (la caducidad es opcional), ingreso de mercancía, alertas de stock, pedido sugerido, reportes
   e importación desde Excel. Cada producto vertical pasa una configuración con sus extras. */
(function (global) {
"use strict";
const DAY = 864e5;
const today0 = () => { const d = new Date(); d.setHours(0,0,0,0); return d; };
const iso = (d) => { const x = new Date(d); return x.getFullYear()+"-"+String(x.getMonth()+1).padStart(2,"0")+"-"+String(x.getDate()).padStart(2,"0"); };
const addDays = (n) => iso(today0().getTime() + n*DAY);
const daysTo = (s) => Math.round((new Date(s+"T00:00:00") - today0())/DAY);
const money = (n) => "$" + (+n||0).toLocaleString("es-MX",{minimumFractionDigits:2,maximumFractionDigits:2});
const fmtDate = (s) => new Date(s+"T00:00:00").toLocaleDateString("es-MX",{day:"numeric",month:"short",year:"numeric"});
const esc = (s) => String(s==null?"":s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const ico = (n) => `<svg class="icon" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const uid = () => Math.random().toString(36).slice(2,9);
const U = {DAY, today0, iso, addDays, daysTo, money, fmtDate, esc, ico, uid};
// Carpeta de librerías propias, junto a este archivo (se calcula al cargar el script).
const VENDOR = ((document.currentScript && document.currentScript.src) || (location.origin + "/pos-core/core.js")).replace(/core\.js.*$/, "vendor/");

function create(cfg){
  const F = Object.assign({expiry:false, rx:false, lotsRequired:false}, cfg.features||{});
  const T = Object.assign({product:"producto", products:"productos"}, cfg.terms||{});
  let S;
  try { S = JSON.parse(localStorage.getItem(cfg.storageKey)); } catch(e) {}
  const save = () => { try { localStorage.setItem(cfg.storageKey, JSON.stringify(S)); } catch(e){} };
  if (!S || !S.products) { S = cfg.seed(U); save(); }

  /* ---------- Modelo ---------- */
  const usable = l => !F.expiry || !l.exp || daysTo(l.exp) >= 0;
  const stock = p => p.lots.reduce((a,l)=>a+l.qty,0);
  const sellable = p => p.lots.filter(usable).reduce((a,l)=>a+l.qty,0);
  const nextExp = p => p.lots.filter(l=>l.exp && l.qty>0).sort((a,b)=>a.exp<b.exp?-1:1)[0];
  const status = p => { const s = sellable(p); return s===0 ? "out" : s<=p.min ? "low" : "ok"; };
  const byId = id => S.products.find(p=>p.id===id);
  const byCode = c => S.products.find(p=>p.code===String(c).trim());
  const fefo = (a,b) => (a.exp||"9999")<(b.exp||"9999")?-1:1; // primero lo que caduca antes; sin caducidad, al final
  function take(p, n){ let left=n; const used=[]; p.lots.filter(l=>l.qty>0&&usable(l)).sort(fefo).forEach(l=>{ if(!left) return; const t=Math.min(l.qty,left); l.qty-=t; left-=t; used.push(l.lot); }); p.lots=p.lots.filter(l=>l.qty>0); return used; }
  function expiring(){ if(!F.expiry) return []; const out=[]; S.products.forEach(p=>p.lots.forEach(l=>{ if(l.exp && l.qty>0){ const d=daysTo(l.exp); if(d<=90) out.push({p,l,d}); }})); return out.sort((a,b)=>a.d-b.d); }
  const lowList = () => S.products.filter(p=>status(p)!=="ok").sort((a,b)=>sellable(a)-sellable(b));
  const alertCount = () => lowList().length + expiring().filter(x=>x.d<=30).length;
  const expPill = d => d<0 ? `<span class="pill bad">Caducado</span>` : d<=30 ? `<span class="pill bad">${d===0?"Caduca hoy":"Caduca en "+d+" d"}</span>` : d<=90 ? `<span class="pill warn">${d} días</span>` : `<span class="pill ok">Vigente</span>`;
  const stPill = p => ({out:`<span class="pill bad">Agotado</span>`, low:`<span class="pill warn">Por terminarse</span>`, ok:`<span class="pill ok">Suficiente</span>`})[status(p)];
  const todaySales = () => S.sales.filter(s=>s.at>=today0().getTime());
  const rxTag = p => F.rx && p.rx ? `<span class="rx">Rx</span>` : "";
  const sold7 = id => S.sales.filter(s=>s.at>=today0().getTime()-6*DAY).reduce((a,s)=>a+s.items.filter(i=>i.id===id).reduce((b,i)=>b+i.qty,0),0);
  const suggest = p => Math.max(p.min*2 - sellable(p), p.min);

  /* ---------- UI base ---------- */
  const toastEl = document.getElementById("toast");
  function toast(msg){ toastEl.textContent=msg; toastEl.classList.add("show"); clearTimeout(toast.h); toast.h=setTimeout(()=>toastEl.classList.remove("show"),2800); }
  const dlg = document.getElementById("dlg");
  function modal(title, body, foot){
    stopCamera();
    dlg.innerHTML = `<div class="dlg-head"><h2>${title}</h2><button class="x" data-close aria-label="Cerrar">${ico("close")}</button></div><div class="dlg-body">${body}</div>${foot?`<div class="dlg-foot">${foot}</div>`:""}`;
    if (!dlg.open) dlg.showModal();
  }
  dlg.addEventListener("click", e => { if (e.target===dlg || e.target.closest("[data-close]")) dlg.close(); });
  dlg.addEventListener("close", stopCamera);

  /* ---------- Vistas del core ---------- */
  const st = cfg.store;
  function vInicio(){
    const ts = todaySales(); const total = ts.reduce((a,s)=>a+s.total,0);
    const low = lowList(); const exp30 = expiring().filter(x=>x.d<=30);
    const h = new Date().getHours(); const saludo = h<12?"Buenos días":h<19?"Buenas tardes":"Buenas noches";
    return `<div class="top"><div><h1>${saludo}, ${esc(st.userFirst)}</h1><p>${new Date().toLocaleDateString("es-MX",{weekday:"long",day:"numeric",month:"long"})} · ${esc(st.name)}, ${esc(st.branch)}</p></div><button class="btn" data-go="venta">${ico("cart")} Nueva venta</button></div>
    <div class="kpis">
      <div class="kpi"><b>${money(total)}</b><small>vendido hoy · ${ts.length} tickets</small></div>
      <div class="kpi ${low.length?"warn":""}" data-go="alertas"><b>${low.length}</b><small>${T.products} por terminarse o agotados</small></div>
      ${F.expiry?`<div class="kpi ${exp30.length?"bad":""}" data-go="alertas"><b>${exp30.length}</b><small>lotes caducados o por caducar (30 días)</small></div>`:`<div class="kpi"><b>${money(S.products.reduce((a,p)=>a+stock(p)*p.cost,0))}</b><small>valor del inventario</small></div>`}
      <div class="kpi"><b>${S.products.length}</b><small>${T.products} en catálogo</small></div>
    </div>
    <div class="two">
      <section class="card"><h2>${ico("alert")} Atiende primero</h2><div class="list">
        ${exp30.slice(0,3).map(x=>`<div class="row"><span><strong>${esc(x.p.name)}</strong><small>Lote ${esc(x.l.lot)} · ${x.l.qty} pzas · ${fmtDate(x.l.exp)}</small></span>${expPill(x.d)}</div>`).join("")}
        ${low.slice(0,3).map(p=>`<div class="row"><span><strong>${esc(p.name)}</strong><small>Quedan ${sellable(p)} · mínimo ${p.min}</small></span>${stPill(p)}</div>`).join("")}
        ${!exp30.length&&!low.length?`<div class="empty">Todo en orden. No hay alertas.</div>`:""}
      </div><p style="margin:12px 0 0"><button class="btn line sm" data-go="alertas">Ver todas las alertas</button></p></section>
      <section class="card"><h2>${ico("clock")} Últimas ventas</h2><div class="list">
        ${S.sales.slice().sort((a,b)=>b.at-a.at).slice(0,5).map(s=>`<div class="row"><span><strong>Ticket #${s.folio} · ${money(s.total)}</strong><small>${new Date(s.at).toLocaleString("es-MX",{weekday:"short",hour:"2-digit",minute:"2-digit"})} · ${s.items.map(i=>i.qty+"× "+esc(i.name)).join(", ")}</small></span><span class="pill mute">${s.pay}</span></div>`).join("")}
      </div></section>
    </div>`;
  }

  /* Punto de venta */
  let cart = []; let pay = "Efectivo"; let q = ""; let rxOk = false;
  const cartTotal = () => cart.reduce((a,c)=>a+c.qty*byId(c.id).price,0);
  function vVenta(){
    const list = S.products.filter(p => !q || (p.name+" "+p.code+" "+p.cat).toLowerCase().includes(q.toLowerCase()));
    const total = cartTotal(); const needRx = F.rx && cart.some(c=>byId(c.id).rx);
    return `<div class="top"><div><h1>Punto de venta</h1><p>Escanea con tu lector o con la cámara del celular, o busca por nombre.${F.expiry?" Se descuenta primero el lote que caduca antes.":""}</p></div></div>
    <div class="pos">
      <section>
        <div class="scanbar"><label class="field search" style="flex:1"><span class="sr-only">Buscar o escanear</span>${ico("search")}<input id="q" type="search" placeholder="Escanea o busca ${T.product}…" value="${esc(q)}" autocomplete="off"></label><button class="btn line" data-scan="venta" title="Escanear con la cámara">${ico("camera")}<span class="hide-sm">Cámara</span></button></div>
        <p class="hint" style="margin:8px 0 0">${ico("barcode")} Lector USB o Bluetooth listo: escanea en cualquier momento y se agrega solo.</p>
        <div class="results">${list.map(p=>{ const s=sellable(p); return `<button class="prod" data-add="${p.id}" ${s===0?"disabled":""}><strong>${esc(p.name)}${rxTag(p)}</strong><small>${esc(p.pres)}</small><small>${s===0?"Sin existencia":s+" disponibles"}</small><span class="price">${money(p.price)} ${status(p)!=="ok"?stPill(p):""}</span></button>`; }).join("") || `<div class="empty">No encontramos “${esc(q)}”.</div>`}</div>
      </section>
      <aside class="card cart" aria-label="Venta actual"><h2>${ico("cart")} Venta actual</h2>
        ${cart.length? cart.map(c=>{ const p=byId(c.id); return `<div class="cart-line"><span><strong>${esc(p.name)}</strong><small>${money(p.price)} c/u</small></span><span class="qty"><button data-q="${p.id}" data-d="-1" aria-label="Quitar uno">−</button><span>${c.qty}</span><button data-q="${p.id}" data-d="1" aria-label="Agregar uno">+</button></span><b>${money(p.price*c.qty)}</b></div>`; }).join("") : `<div class="empty">Escanea o toca un ${T.product} para agregarlo.</div>`}
        <div class="totals"><div><span>Subtotal</span><span>${money(total/1.16)}</span></div><div><span>IVA incluido</span><span>${money(total-total/1.16)}</span></div><div class="grand"><span>Total</span><span>${money(total)}</span></div></div>
        ${needRx?`<div class="notice">${ico("rx")}<div><strong>Este producto requiere receta médica.</strong><label><input type="checkbox" id="rxok" ${rxOk?"checked":""}> Revisé la receta y la registré</label></div></div>`:""}
        <div class="paybox" role="group" aria-label="Forma de pago"><button data-pay="Efectivo" aria-pressed="${pay==="Efectivo"}">Efectivo</button><button data-pay="Tarjeta" aria-pressed="${pay==="Tarjeta"}">Tarjeta</button></div>
        ${pay==="Efectivo"&&cart.length?`<label class="field" style="margin-bottom:10px">Recibido<input id="recv" type="number" min="0" step="1" inputmode="decimal" placeholder="${Math.ceil(total)}"></label><p class="hint" id="change" style="margin:-4px 0 10px"></p>`:""}
        <button class="btn big" id="charge" ${!cart.length||(needRx&&!rxOk)?"disabled":""}>Cobrar ${cart.length?money(total):""}</button>
        ${cart.length?`<p style="text-align:center;margin:8px 0 0"><button class="btn line sm" id="clear">${ico("trash")} Vaciar</button></p>`:""}
      </aside>
    </div>
    ${cart.length?`<button class="btn big cart-fab" id="tocart"><span>${ico("cart")} Ver venta · ${cart.reduce((a,c)=>a+c.qty,0)} pzas</span><span>${money(total)}</span></button>`:""}`;
  }
  function addToCart(id, n=1, quiet){
    const p = byId(id); const c = cart.find(x=>x.id===id); const have = c?c.qty:0;
    if (have+n > sellable(p)) { toast("Solo hay "+sellable(p)+" piezas disponibles de "+p.name); return false; }
    if (c) { c.qty+=n; if(c.qty<=0) cart=cart.filter(x=>x!==c); } else if(n>0) cart.push({id,qty:n});
    if (!cart.some(x=>byId(x.id).rx)) rxOk=false;
    if (!quiet && n>0) toast("+1 "+p.name);
    return true;
  }
  function charge(){
    const total = cartTotal();
    const recv = parseFloat((document.getElementById("recv")||{}).value) || total;
    if (pay==="Efectivo" && recv < total) { toast("El efectivo recibido no cubre el total."); return; }
    const items = cart.map(c=>{ const p=byId(c.id); const lots=take(p,c.qty); return {id:p.id,name:p.name,qty:c.qty,price:p.price,cost:p.cost,lots}; });
    const sale = {folio:S.nextFolio++, at:Date.now(), items, total, pay, by:st.user};
    S.sales.push(sale); save();
    const newly = items.map(i=>byId(i.id)).filter(p=>status(p)!=="ok");
    cart=[]; rxOk=false; q="";
    modal("Venta registrada", `<div class="ticket"><div class="c"><b>${esc(st.name.toUpperCase())}</b><br>${esc(st.branch)}<br>Ticket #${sale.folio} · ${new Date(sale.at).toLocaleString("es-MX")}</div><br>${items.map(i=>`<div class="r"><span>${i.qty} × ${esc(i.name)}${F.expiry?`<br><small>Lote ${esc(i.lots.join(", "))}</small>`:""}</span><span>${money(i.qty*i.price)}</span></div>`).join("")}<br><div class="r"><b>TOTAL</b><b>${money(total)}</b></div><div class="r"><span>${pay}${pay==="Efectivo"?" recibido":""}</span><span>${money(pay==="Efectivo"?recv:total)}</span></div>${pay==="Efectivo"?`<div class="r"><span>Cambio</span><span>${money(recv-total)}</span></div>`:""}<br><div class="c">¡Gracias por su compra!</div></div>
    ${newly.length?`<div class="notice warn">${ico("alert")}<div><strong>Con esta venta ${newly.length===1?"un producto quedó":newly.length+" productos quedaron"} por terminarse:</strong> ${newly.map(p=>esc(p.name)+" ("+sellable(p)+")").join(", ")}. Ya aparece${newly.length===1?"":"n"} en Alertas.</div></div>`:""}`,
    `<button class="btn line" data-close>Cerrar</button><button class="btn" data-close>Nueva venta</button>`);
    render();
  }

  /* Inventario */
  let invQ = ""; let invF = "todos";
  function vInventario(){
    const cats = [...new Set(S.products.map(p=>p.cat))];
    const list = S.products.filter(p => (!invQ || (p.name+" "+p.code).toLowerCase().includes(invQ.toLowerCase())) && (invF==="todos" || (invF==="bajo"?status(p)!=="ok":p.cat===invF)));
    const value = S.products.reduce((a,p)=>a+stock(p)*p.cost,0);
    return `<div class="top"><div><h1>Inventario</h1><p>${S.products.length} ${T.products} · ${S.products.reduce((a,p)=>a+stock(p),0)} piezas · valor a costo ${money(value)}</p></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn line" id="import">${ico("upload")} Importar desde Excel</button><button class="btn" id="newprod">${ico("plus")} Nuevo ${T.product}</button></div></div>
    <div class="card">
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px"><label class="field search" style="flex:1;min-width:220px"><span class="sr-only">Buscar</span>${ico("search")}<input id="invq" type="search" placeholder="Buscar por nombre o código…" value="${esc(invQ)}"></label>
      <label class="field" style="min-width:180px"><span class="sr-only">Filtrar</span><select id="invf"><option value="todos">Todas las categorías</option><option value="bajo" ${invF==="bajo"?"selected":""}>Solo por terminarse / agotados</option>${cats.map(c=>`<option ${invF===c?"selected":""}>${esc(c)}</option>`).join("")}</select></label></div>
      <div class="table-wrap"><table><thead><tr><th>${F.expiry?"Producto":"Artículo"}</th><th class="hide-sm">Categoría</th><th class="num">Existencia</th>${F.expiry?`<th class="hide-sm">Próxima caducidad</th>`:""}<th>Estado</th><th class="num hide-sm">Precio</th></tr></thead><tbody>
      ${list.map(p=>{ const s=sellable(p); const ne=nextExp(p); const stt=status(p); const pct=Math.min(100,Math.round(s/Math.max(1,p.min*2)*100));
        return `<tr class="click" data-prod="${p.id}"><td><strong>${esc(p.name)}</strong>${rxTag(p)}<small>${esc(p.pres)} · ${esc(p.code)}</small></td><td class="hide-sm">${esc(p.cat)}</td><td class="num"><b>${s}</b><small>mín. ${p.min}</small><div class="meter ${stt==="ok"?"":stt==="low"?"warn":"bad"}" style="margin-left:auto"><i style="width:${pct}%"></i></div></td>${F.expiry?`<td class="hide-sm">${ne?fmtDate(ne.exp)+" "+expPill(daysTo(ne.exp)).replace("Vigente","OK"):`<small>No caduca</small>`}</td>`:""}<td>${stPill(p)}</td><td class="num hide-sm">${money(p.price)}</td></tr>`; }).join("")}
      </tbody></table></div>${!list.length?`<div class="empty">Sin resultados.</div>`:""}
    </div>`;
  }
  function prodDetail(id){
    const p = byId(id);
    modal(esc(p.name), `<p class="hint" style="margin:0">${esc(p.pres)} · ${esc(p.cat)} · Código ${esc(p.code)}${F.rx&&p.rx?" · Requiere receta":""}</p>
    <div class="kpis" style="grid-template-columns:repeat(3,1fr);margin:0"><div class="kpi"><b>${sellable(p)}</b><small>disponibles</small></div><div class="kpi"><b>${money(p.price)}</b><small>precio venta</small></div><div class="kpi"><b>${p.price?Math.round((p.price-p.cost)/p.price*100):0}%</b><small>margen</small></div></div>
    ${F.expiry?`<div><strong style="font-size:14px">Lotes</strong><table style="margin-top:6px"><thead><tr><th>Lote</th><th>Caducidad</th><th class="num">Piezas</th></tr></thead><tbody>${p.lots.length?p.lots.slice().sort(fefo).map(l=>`<tr><td>${esc(l.lot)}</td><td>${l.exp?fmtDate(l.exp)+" "+expPill(daysTo(l.exp)):"No caduca"}</td><td class="num">${l.qty}</td></tr>`).join(""):`<tr><td colspan="3"><span class="hint">Sin existencia.</span></td></tr>`}</tbody></table></div>`:""}
    <div class="f-grid"><label class="field">Existencia mínima (alerta)<input id="pmin" type="number" min="0" value="${p.min}"></label><label class="field">Precio de venta<input id="pprice" type="number" min="0" step=".5" value="${p.price}"></label></div>
    <div class="f-grid"><label class="field">Ajuste por conteo físico (±)<input id="padj" type="number" placeholder="Ej. -2"></label><label class="field">Motivo<select id="pwhy"><option>Conteo físico</option><option>Merma / empaque dañado</option><option>Devolución a proveedor</option></select></label></div>`,
    `<button class="btn line" data-close>Cancelar</button><button class="btn" id="psave" data-id="${p.id}">Guardar cambios</button>`);
  }
  function newProduct(code){
    modal("Nuevo "+T.product, `<label class="field">Nombre<input id="nname" placeholder="${esc(cfg.examples.name)}"></label>
    <div class="f-grid"><label class="field">Presentación<input id="npres" placeholder="${esc(cfg.examples.pres)}"></label><label class="field">Categoría<select id="ncat">${[...new Set(S.products.map(p=>p.cat))].map(c=>`<option>${esc(c)}</option>`).join("")}</select></label></div>
    <div class="f-grid"><label class="field">Código de barras<span class="scanbar"><input id="ncode" value="${esc(code||"")}" placeholder="Escanéalo o escríbelo"><button class="btn line sm" data-scan="ncode" title="Escanear con la cámara" aria-label="Escanear con la cámara">${ico("camera")}</button></span></label><label class="field">Existencia mínima<input id="nmin" type="number" value="10"></label></div>
    <div class="f-grid"><label class="field">Costo<input id="ncost" type="number" step=".5" placeholder="0.00"></label><label class="field">Precio de venta<input id="nprice" type="number" step=".5" placeholder="0.00"></label></div>
    ${F.rx?`<label class="field" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="nrx" style="width:auto"> Requiere receta médica (antibióticos, etc.)</label>`:""}
    <p class="hint" style="margin:0">La existencia se agrega en <b>Ingreso de mercancía</b>${F.expiry?", con su lote y caducidad":""}.</p>`,
    `<button class="btn line" data-close>Cancelar</button><button class="btn" id="nsave">Crear ${T.product}</button>`);
  }

  /* Importar desde Excel: se pega desde Excel (tabulado) o se sube un CSV */
  const IMPORT_COLS = ["nombre","presentacion","categoria","codigo","precio","costo","minimo","existencia"].concat(F.expiry?["lote","caducidad"]:[]);
  function importDialog(){
    const sample = IMPORT_COLS.join("\t") + "\n" + cfg.examples.importRow.join("\t");
    modal("Importar desde Excel", `<p style="margin:0">Así cargas tu catálogo y existencias de una vez, sin capturar uno por uno.</p>
    <ol class="steps"><li>Abre tu Excel con estas columnas, en este orden: <b>${IMPORT_COLS.join(", ")}</b>. <button class="linkish" id="tpl">Descargar plantilla</button></li><li>Selecciona las filas, cópialas y pégalas abajo. También puedes subir el archivo guardado como CSV.</li></ol>
    <label class="field">Pega aquí tus filas<textarea id="imptxt" rows="6" placeholder="${esc(sample)}"></textarea></label>
    <label class="field">o sube un archivo CSV<input type="file" id="impfile" accept=".csv,.txt,text/csv"></label>
    <div id="impprev"></div>`,
    `<button class="btn line" data-close>Cancelar</button><button class="btn" id="impgo" disabled>Importar</button>`);
  }
  let pending = [];
  function parseRows(txt){
    const lines = txt.replace(/\r/g,"").split("\n").filter(l=>l.trim());
    if (!lines.length) return [];
    const sep = lines[0].includes("\t") ? "\t" : (lines[0].split(";").length > lines[0].split(",").length ? ";" : ",");
    const split = l => { const out=[]; let cur="", qq=false; for (const ch of l){ if(ch==='"'){ qq=!qq; } else if(ch===sep && !qq){ out.push(cur); cur=""; } else cur+=ch; } out.push(cur); return out.map(s=>s.trim()); };
    let rows = lines.map(split);
    const norm = s => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[^a-z]/g,"");
    let idx = IMPORT_COLS.map((_,i)=>i);
    if (rows[0].some(c=>["nombre","producto","articulo"].includes(norm(c)))){ const h=rows.shift().map(norm); idx = IMPORT_COLS.map((c,i)=>{ const j=h.indexOf(c); return j<0?(c==="nombre"?h.findIndex(x=>x==="producto"||x==="articulo"):-1):j; }); }
    const num = s => parseFloat(String(s||"").replace(/[$,\s]/g,""))||0;
    const date = s => { if(!s) return null; if(/^\d{4}-\d{2}-\d{2}$/.test(s)) return s; const m=s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/); if(m){ const y=m[3].length===2?"20"+m[3]:m[3]; return y+"-"+m[2].padStart(2,"0")+"-"+m[1].padStart(2,"0"); } return null; };
    return rows.map(r=>{ const g=k=>{ const j=idx[IMPORT_COLS.indexOf(k)]; return j>=0?r[j]:""; };
      return {name:g("nombre"), pres:g("presentacion")||"Pieza", cat:g("categoria")||"General", code:g("codigo"), price:num(g("precio")), cost:num(g("costo")), min:num(g("minimo")), qty:num(g("existencia")), lot:F.expiry?g("lote"):"", exp:F.expiry?date(g("caducidad")):null}; }).filter(r=>r.name);
  }
  function previewImport(txt){
    pending = parseRows(txt);
    const box = document.getElementById("impprev"); const go = document.getElementById("impgo");
    if (!pending.length){ box.innerHTML = txt.trim()?`<div class="notice warn">${ico("alert")}<div>No reconocimos filas. Revisa que el nombre esté en la primera columna.</div></div>`:""; go.disabled=true; return; }
    const upd = pending.filter(r=>r.code && byCode(r.code)).length;
    box.innerHTML = `<div class="notice" style="background:var(--mint);border-color:#a9e0cc;color:var(--brand-deep)">${ico("check")}<div><b>${pending.length} filas listas:</b> ${pending.length-upd} ${T.products} nuevos y ${upd} que ya existen (se suma su existencia).</div></div>
    <div class="table-wrap"><table><thead><tr><th>Nombre</th><th>Código</th><th class="num">Precio</th><th class="num">Exist.</th>${F.expiry?"<th>Caducidad</th>":""}</tr></thead><tbody>${pending.slice(0,6).map(r=>`<tr><td>${esc(r.name)}<small>${esc(r.pres)}</small></td><td>${esc(r.code||"—")}</td><td class="num">${money(r.price)}</td><td class="num">${r.qty}</td>${F.expiry?`<td>${r.exp?fmtDate(r.exp):"—"}</td>`:""}</tr>`).join("")}</tbody></table></div>${pending.length>6?`<p class="hint" style="margin:0">y ${pending.length-6} más…</p>`:""}`;
    go.disabled=false; go.textContent = "Importar "+pending.length+" filas";
  }
  function doImport(){
    let nNew=0, pcs=0;
    pending.forEach(r=>{ let p = r.code && byCode(r.code);
      if (!p){ p={id:"p"+uid(), name:r.name, pres:r.pres, cat:r.cat, code:r.code||("200"+Date.now().toString().slice(-7)+nNew), price:r.price, cost:r.cost, min:r.min||5, rx:false, lots:[]}; S.products.push(p); nNew++; }
      else { if(r.price) p.price=r.price; if(r.cost) p.cost=r.cost; if(r.min) p.min=r.min; }
      if (r.qty>0){ p.lots.push({lot:(r.lot||"IMP"+uid().slice(0,4)).toUpperCase(), qty:r.qty, exp:r.exp}); pcs+=r.qty; } });
    S.moves.push({at:Date.now(),type:"Entrada",text:"Importación desde Excel",detail:`${pending.length} filas · ${nNew} nuevos · ${pcs} piezas`});
    save(); dlg.close(); toast(`Listo: ${nNew} ${T.products} nuevos y ${pcs} piezas cargadas.`); pending=[]; render();
  }
  function downloadTemplate(){
    const csv = IMPORT_COLS.join(",") + "\n" + cfg.examples.importRow.map(v=>/,/.test(v)?`"${v}"`:v).join(",") + "\n";
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿"+csv],{type:"text/csv"})); a.download = "plantilla-inventario.csv"; a.click();
  }

  /* Ingreso de mercancía */
  let inLines = [];
  const blankLine = () => ({id:"",lot:"",exp:"",qty:"",cost:""});
  function vEntrada(){
    if (!inLines.length) inLines=[blankLine()];
    const opts = S.products.map(p=>`<option value="${p.id}">${esc(p.name)} · ${esc(p.pres)}</option>`).join("");
    const recent = S.moves.slice().sort((a,b)=>b.at-a.at).slice(0,6);
    return `<div class="top"><div><h1>Ingreso de mercancía</h1><p>Captura la factura del proveedor${F.expiry?". Cada línea entra con su lote y fecha de caducidad":""}. Escanea un código para agregar la línea.</p></div><button class="btn line" id="import">${ico("upload")} Importar desde Excel</button></div>
    <div class="grid">
    <section class="card">
      <div class="f-grid" style="grid-template-columns:2fr 1fr 1fr"><label class="field">Proveedor<select id="sup">${cfg.suppliers.map(s=>`<option>${esc(s)}</option>`).join("")}</select></label><label class="field">Factura / remisión<input id="inv" placeholder="A-3402"></label><label class="field">Fecha<input type="date" id="indate" value="${addDays(0)}"></label></div>
      <div class="lines" style="margin-top:14px">${inLines.map((l,i)=>`<div class="in-line ${F.expiry?"":"no-exp"}"><label class="field">${F.expiry?"Producto":"Artículo"}<select data-l="${i}" data-k="id"><option value="">Elige o escanea…</option>${opts.replace(`value="${l.id}"`,`value="${l.id}" selected`)}</select></label>${F.expiry?`<label class="field">Lote<input data-l="${i}" data-k="lot" value="${esc(l.lot)}" placeholder="Ej. B2291"></label><label class="field">Caducidad<input type="date" data-l="${i}" data-k="exp" value="${l.exp}"></label>`:""}<label class="field">Piezas<input type="number" min="1" data-l="${i}" data-k="qty" value="${l.qty}"></label><label class="field">Costo c/u<input type="number" min="0" step=".5" data-l="${i}" data-k="cost" value="${l.cost}"></label><button class="btn line sm" data-rml="${i}" aria-label="Quitar línea" ${inLines.length<2?"disabled":""}>${ico("trash")}</button></div>`).join("")}</div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between;margin-top:14px"><span style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn line" id="addl">${ico("plus")} Agregar línea</button><button class="btn line" data-scan="entrada">${ico("camera")} Escanear</button></span><button class="btn" id="saveIn">${ico("check")} Registrar entrada</button></div>
      ${F.expiry?`<p class="hint" style="margin:12px 0 0">Si la caducidad es menor a 6 meses te avisamos antes de guardar, para que puedas rechazarla al proveedor.</p>`:""}
    </section>
    <section class="card"><h2>${ico("clock")} Movimientos recientes</h2><div class="list">${recent.map(m=>`<div class="row"><span><strong>${esc(m.text)}</strong><small>${new Date(m.at).toLocaleDateString("es-MX",{weekday:"short",day:"numeric",month:"short"})} · ${esc(m.detail)}</small></span><span class="pill ${m.type==="Entrada"?"ok":"mute"}">${m.type}</span></div>`).join("")}</div></section>
    </div>`;
  }
  function entradaScan(code){
    const p = byCode(code);
    if (!p){ newProduct(code); toast("Código nuevo: dalo de alta y luego regístralo."); return; }
    const empty = inLines.find(l=>!l.id); const same = !F.expiry && inLines.find(l=>l.id===p.id);
    if (same){ same.qty = String((+same.qty||0)+1); }
    else if (empty){ Object.assign(empty,{id:p.id,cost:p.cost,qty:empty.qty||"1"}); }
    else inLines.push({id:p.id,lot:"",exp:"",qty:"1",cost:p.cost});
    toast(p.name+" agregado a la entrada"); render();
  }
  function saveEntrada(force){
    const lines = inLines.filter(l=>l.id && +l.qty>0);
    if (!lines.length) { toast("Agrega al menos un "+T.product+" con piezas."); return; }
    if (F.expiry && lines.some(l=>!l.exp)) { toast("Falta la fecha de caducidad en alguna línea."); return; }
    const short = F.expiry ? lines.filter(l=>daysTo(l.exp)<180) : [];
    if (short.length && !force){
      modal("Caducidad corta", `<div class="notice warn">${ico("alert")}<div>${short.map(l=>`<b>${esc(byId(l.id).name)}</b> caduca el ${fmtDate(l.exp)} (en ${daysTo(l.exp)} días).`).join("<br>")}<br>¿Quieres registrarla de todos modos?</div></div>`,
      `<button class="btn line" data-close>Revisar</button><button class="btn" id="forceIn">Registrar así</button>`); return;
    }
    let pcs=0;
    lines.forEach(l=>{ const p=byId(l.id); const lot=(l.lot||"L"+uid()).toUpperCase(); const exp=F.expiry?l.exp:null; const ex=p.lots.find(x=>x.lot===lot&&x.exp===exp); if(ex) ex.qty+=+l.qty; else p.lots.push({lot,qty:+l.qty,exp}); if(+l.cost) p.cost=+l.cost; pcs+=+l.qty; S.order=S.order.filter(o=>o!==p.id); });
    const sup=document.getElementById("sup").value, inv=document.getElementById("inv").value||"s/n";
    S.moves.push({at:Date.now(),type:"Entrada",text:`Factura ${inv} · ${sup}`,detail:`${lines.length} ${lines.length>1?T.products:T.product} · ${pcs} piezas`});
    save(); inLines=[]; if (dlg.open) dlg.close(); toast(`Entrada registrada: ${pcs} piezas sumadas al inventario.`); render();
  }

  /* Alertas */
  let alTab = F.expiry ? "caducidad" : "stock";
  function vAlertas(){
    const exp = expiring(); const low = lowList();
    const ex = exp.filter(x=>x.d<0), e30 = exp.filter(x=>x.d>=0&&x.d<=30), e90 = exp.filter(x=>x.d>30);
    const lotRow = x => `<tr><td><strong>${esc(x.p.name)}</strong><small>${esc(x.p.pres)}</small></td><td>${esc(x.l.lot)}</td><td>${fmtDate(x.l.exp)}</td><td class="num">${x.l.qty}</td><td>${expPill(x.d)}</td><td class="num hide-sm">${money(x.l.qty*x.p.cost)}</td></tr>`;
    const block = (t,arr,note) => `<h3 style="font-size:15px;margin:16px 0 6px">${t} <span class="hint">(${arr.length})</span></h3>${note?`<p class="hint" style="margin:0 0 6px">${note}</p>`:""}${arr.length?`<div class="table-wrap"><table><thead><tr><th>Producto</th><th>Lote</th><th>Caduca</th><th class="num">Piezas</th><th>Estado</th><th class="num hide-sm">Valor a costo</th></tr></thead><tbody>${arr.map(lotRow).join("")}</tbody></table></div>`:`<div class="empty">Nada aquí.</div>`}`;
    return `<div class="top"><div><h1>Alertas</h1><p>Lo que necesita atención${F.expiry?": caducidades y productos por terminarse":": artículos por terminarse y pedido sugerido"}.</p></div></div>
    <div class="tabs" role="tablist">${F.expiry?`<button class="tab" role="tab" data-tab="caducidad" aria-selected="${alTab==="caducidad"}">Caducidades (${exp.length})</button>`:""}<button class="tab" role="tab" data-tab="stock" aria-selected="${alTab==="stock"}">Por terminarse (${low.length})</button><button class="tab" role="tab" data-tab="pedido" aria-selected="${alTab==="pedido"}">Pedido sugerido (${S.order.length})</button></div>
    <section class="card">${
      alTab==="caducidad" ? block("Caducados", ex, "No se pueden vender: el punto de venta ya los bloquea. Sepáralos para devolución o destrucción.") + block("Caducan en los próximos 30 días", e30, "Véndelos primero o pide cambio al proveedor.") + block("Caducan en 31 a 90 días", e90)
      : alTab==="stock" ? (low.length?`<div class="table-wrap"><table><thead><tr><th>Producto</th><th class="num">Disponibles</th><th class="num">Mínimo</th><th class="num hide-sm">Vendidos 7 días</th><th>Estado</th><th></th></tr></thead><tbody>${low.map(p=>`<tr><td><strong>${esc(p.name)}</strong><small>${esc(p.pres)}</small></td><td class="num"><b>${sellable(p)}</b></td><td class="num">${p.min}</td><td class="num hide-sm">${sold7(p.id)}</td><td>${stPill(p)}</td><td class="num">${S.order.includes(p.id)?`<span class="pill ok">En pedido</span>`:`<button class="btn line sm" data-order="${p.id}">${ico("plus")} Al pedido</button>`}</td></tr>`).join("")}</tbody></table></div><p style="margin:14px 0 0"><button class="btn" id="orderAll">Agregar todos al pedido</button></p>`:`<div class="empty">Ningún ${T.product} por debajo de su mínimo.</div>`)
      : orderView()
    }</section>`;
  }
  function orderView(){
    if (!S.order.length) return `<div class="empty">Tu pedido está vacío. Agrega ${T.products} desde “Por terminarse”.</div>`;
    const items = S.order.map(byId).filter(Boolean); const tot = items.reduce((a,p)=>a+suggest(p)*p.cost,0);
    return `<p class="hint" style="margin:0 0 10px">Cantidad sugerida = el doble del mínimo menos lo que tienes.</p><div class="table-wrap"><table><thead><tr><th>Producto</th><th class="num">Tienes</th><th class="num">Pedir</th><th class="num">Costo aprox.</th><th></th></tr></thead><tbody>${items.map(p=>`<tr><td><strong>${esc(p.name)}</strong><small>${esc(p.pres)}</small></td><td class="num">${sellable(p)}</td><td class="num"><b>${suggest(p)}</b></td><td class="num">${money(suggest(p)*p.cost)}</td><td class="num"><button class="btn line sm" data-unorder="${p.id}" aria-label="Quitar">${ico("trash")}</button></td></tr>`).join("")}</tbody></table></div>
    <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:center;margin-top:14px"><b>Total aproximado: ${money(tot)}</b><button class="btn" id="sendOrder">${ico("wa")} Enviar pedido al proveedor</button></div>`;
  }

  /* Reportes */
  function vReportes(){
    const days=[]; for(let d=6;d>=0;d--){ const s=today0().getTime()-d*DAY; const e=s+DAY; const ss=S.sales.filter(x=>x.at>=s&&x.at<e); days.push({d, label:new Date(s).toLocaleDateString("es-MX",{weekday:"short"}), total:ss.reduce((a,x)=>a+x.total,0), n:ss.length, cost:ss.reduce((a,x)=>a+x.items.reduce((b,i)=>b+i.qty*(i.cost||0),0),0)}); }
    const max = Math.max(...days.map(x=>x.total),1); const week = days.reduce((a,x)=>a+x.total,0); const wcost = days.reduce((a,x)=>a+x.cost,0);
    const count={}; S.sales.filter(s=>s.at>=today0().getTime()-6*DAY).forEach(s=>s.items.forEach(i=>{count[i.id]=(count[i.id]||0)+i.qty;}));
    const top = Object.entries(count).filter(([id])=>byId(id)).sort((a,b)=>b[1]-a[1]).slice(0,6);
    const cats={}; S.products.forEach(p=>{cats[p.cat]=(cats[p.cat]||0)+stock(p)*p.cost;}); const cmax=Math.max(1,...Object.values(cats));
    const tickets = days.reduce((a,x)=>a+x.n,0);
    return `<div class="top"><div><h1>Reportes</h1><p>Últimos 7 días</p></div></div>
    <div class="kpis"><div class="kpi"><b>${money(week)}</b><small>ventas de la semana</small></div><div class="kpi"><b>${money(week-wcost)}</b><small>utilidad bruta estimada</small></div><div class="kpi"><b>${tickets}</b><small>tickets</small></div><div class="kpi"><b>${money(tickets?week/tickets:0)}</b><small>ticket promedio</small></div></div>
    <div class="two">
      <section class="card"><h2>${ico("chart")} Ventas por día</h2><div class="bars" role="img" aria-label="Ventas por día de la última semana">${days.map(x=>`<div class="bar ${x.d===0?"today":""}"><b>${x.total?("$"+(x.total/1000).toFixed(1)+"k"):"—"}</b><i style="height:${Math.round(x.total/max*120)}px"></i><small>${x.d===0?"hoy":x.label}</small></div>`).join("")}</div></section>
      <section class="card"><h2>${ico("star")} Más vendidos</h2><div class="list">${top.map(([id,n],i)=>`<div class="row"><span><strong>${i+1}. ${esc(byId(id).name)}</strong><small>${esc(byId(id).pres)}</small></span><b>${n} pzas</b></div>`).join("")}</div></section>
    </div>
    <section class="card" style="margin-top:16px"><h2>${ico("box")} Valor del inventario por categoría</h2><div class="table-wrap"><table><thead><tr><th>Categoría</th><th class="num">Valor a costo</th><th></th></tr></thead><tbody>${Object.entries(cats).sort((a,b)=>b[1]-a[1]).map(([c,v])=>`<tr><td>${esc(c)}</td><td class="num">${money(v)}</td><td style="width:40%"><div class="meter" style="width:100%"><i style="width:${Math.round(v/cmax*100)}%"></i></div></td></tr>`).join("")}</tbody></table></div></section>`;
  }

  /* ---------- Código de barras ---------- */
  // Lector USB/Bluetooth: escribe como teclado muy rápido y termina con Enter.
  let buf = "", last = 0;
  document.addEventListener("keydown", e => {
    if (dlg.open && !(document.activeElement && document.activeElement.id==="ncode")) return;
    const now = performance.now();
    if (e.key === "Enter"){
      const code = buf; buf = "";
      if (code.length >= 6 && now - last < 80){ const tgt = document.activeElement; if (tgt && tgt.id==="ncode") return; e.preventDefault(); if (tgt && tgt.id==="q"){ q=""; } onScan(code); return; }
      if (e.target.id==="q"){ const v=e.target.value.trim(); const p=byCode(v) || S.products.filter(x=>x.name.toLowerCase().includes(v.toLowerCase())&&sellable(x)>0)[0]; if(p&&v){ addToCart(p.id); q=""; render(); } }
      return;
    }
    if (e.key.length === 1){ if (now - last > 80) buf = ""; buf += e.key; last = now; }
  }, true);
  function onScan(code){
    code = String(code).trim();
    if (current==="entrada") return entradaScan(code);
    if (current==="inventario"){ const p=byCode(code); return p?prodDetail(p.id):newProduct(code); }
    const p = byCode(code);
    if (!p){ toast("Código "+code+" no está en tu catálogo."); return; }
    if (current!=="venta") go("venta");
    if (addToCart(p.id,1,true)) toast("Escaneado: "+p.name);
    q=""; render();
  }
  // Cámara del celular: BarcodeDetector del navegador.
  let camStream = null, camTimer = null;
  function stopCamera(){ if (camTimer) { clearInterval(camTimer); camTimer=null; } if (camStream){ camStream.getTracks().forEach(t=>t.stop()); camStream=null; } }
  // Si el navegador no trae BarcodeDetector (iPhone/Safari), se carga un lector propio (ZXing en WebAssembly) alojado en /pos-core/vendor.
  let detectorClass = null;
  function getDetector(){
    if ("BarcodeDetector" in window) return Promise.resolve(window.BarcodeDetector);
    if (detectorClass) return detectorClass;
    detectorClass = new Promise((res, rej) => {
      const sc = document.createElement("script"); sc.src = VENDOR + "barcode-detector-3.2.5.js";
      sc.onload = () => { const api = window.BarcodeDetectionAPI; api.setZXingModuleOverrides({ locateFile: (path, prefix) => path.endsWith(".wasm") ? VENDOR + "zxing_reader-3.1.8.wasm" : prefix + path }); res(api.BarcodeDetector); };
      sc.onerror = () => { detectorClass = null; rej(new Error("no se pudo cargar el lector")); };
      document.head.appendChild(sc);
    });
    return detectorClass;
  }
  async function openCamera(target){
    modal("Escanear con la cámara", `<div class="cam"><video id="camv" playsinline muted></video><span class="cam-frame"></span></div>
      <p class="hint" id="camhint" style="margin:0">Apunta al código de barras del ${T.product}.</p>
      <p class="hint" style="margin:0">¿Sin código a la mano? Prueba con uno de ejemplo:</p>
      <div style="display:flex;flex-wrap:wrap;gap:6px">${S.products.slice(0,4).map(p=>`<button class="btn line sm" data-fake="${esc(p.code)}" data-t="${target}">${esc(p.name.split(" ").slice(0,2).join(" "))}</button>`).join("")}</div>`,
      `<button class="btn line" data-close>Cerrar</button>`);
    const hint = t => { const h=document.getElementById("camhint"); if(h) h.textContent=t; };
    try {
      const [stream, Det] = await Promise.all([navigator.mediaDevices.getUserMedia({video:{facingMode:"environment"}}), getDetector()]);
      if (!dlg.open) { stream.getTracks().forEach(t=>t.stop()); return; }
      camStream = stream;
      const v = document.getElementById("camv"); v.srcObject = camStream; await v.play();
      const det = new Det({formats:["ean_13","ean_8","upc_a","upc_e","code_128","code_39"]});
      let busy = false;
      camTimer = setInterval(async () => { if (busy || !camStream) return; busy = true; try { const r = await det.detect(v); if (r.length){ const code=r[0].rawValue; if (navigator.vibrate) navigator.vibrate(60); dlg.close(); scanResult(target, code); } } catch(e){} busy = false; }, 250);
    } catch(e){ hint(e && e.name==="NotAllowedError" ? "Necesitamos permiso para usar la cámara. Actívalo en tu navegador o usa los ejemplos de abajo." : "No pudimos abrir la cámara en este dispositivo. Usa un lector o los ejemplos de abajo."); }
  }
  function scanResult(target, code){
    if (target==="ncode"){ newProduct(code); return; }
    onScan(code);
  }

  /* ---------- Navegación y render ---------- */
  const VIEWS = [
    {k:"inicio",l:"Inicio",i:"home",r:vInicio},{k:"venta",l:"Punto de venta",s:"Venta",i:"cart",r:vVenta},{k:"inventario",l:"Inventario",i:"box",r:vInventario},
    {k:"entrada",l:"Ingreso de mercancía",s:"Ingreso",i:"in",r:vEntrada},{k:"alertas",l:"Alertas",i:"bell",r:vAlertas,badge:()=>alertCount()},{k:"reportes",l:"Reportes",i:"chart",r:vReportes}
  ].concat(cfg.extraViews||[]);
  let current = (location.hash||"").slice(1);
  if (!VIEWS.find(v=>v.k===current)) current="inicio";
  function nav(){
    const html = mobile => VIEWS.map(v => { const b=v.badge?v.badge(api):0; return `<button class="nav-btn" data-go="${v.k}" ${v.k===current?'aria-current="page"':""}>${ico(v.i)}<span>${mobile&&v.s?v.s:v.l}</span>${b?`<span class="count" ${v.badgeColor?`style="background:${v.badgeColor}"`:""}>${b}</span>`:(v.tag?`<span class="tag">${v.tag}</span>`:"")}</button>`; }).join("");
    document.getElementById("nav").innerHTML = html(false);
    document.getElementById("mnav").innerHTML = html(true);
  }
  function go(v){ current=v; history.replaceState(null,"","#"+v); render(); window.scrollTo(0,0); }
  function render(){
    nav();
    const v = document.getElementById("view");
    const a = document.activeElement; const aid = a && a.id; const pos = a && a.selectionStart;
    v.innerHTML = VIEWS.find(x=>x.k===current).r(api);
    if (aid && ["q","invq"].includes(aid)) { const el=document.getElementById(aid); if(el){ el.focus(); try{el.setSelectionRange(pos,pos);}catch(e){} } }
  }

  document.addEventListener("input", e => {
    const t=e.target;
    if (t.id==="q"){ q=t.value; render(); }
    else if (t.id==="invq"){ invQ=t.value; render(); }
    else if (t.id==="recv"){ const tot=cartTotal(); const r=parseFloat(t.value)||0; document.getElementById("change").textContent = r>=tot? "Cambio: "+money(r-tot) : r? "Faltan "+money(tot-r):""; }
    else if (t.id==="imptxt"){ previewImport(t.value); }
    else if (t.dataset.l!==undefined){ inLines[+t.dataset.l][t.dataset.k]=t.value; if(t.dataset.k==="id"&&t.value){ const p=byId(t.value); const l=inLines[+t.dataset.l]; if(!l.cost){ l.cost=p.cost; const c=document.querySelector(`[data-l="${t.dataset.l}"][data-k="cost"]`); if(c) c.value=p.cost; } } }
  });
  document.addEventListener("change", e => {
    const t=e.target;
    if (t.id==="invf"){ invF=t.value; render(); }
    if (t.id==="rxok"){ rxOk=t.checked; render(); }
    if (t.id==="impfile" && t.files[0]){ const r=new FileReader(); r.onload=()=>{ document.getElementById("imptxt").value=r.result; previewImport(r.result); }; r.readAsText(t.files[0]); }
  });
  document.addEventListener("click", e => {
    const g = e.target.closest("[data-go]"); if (g){ go(g.dataset.go); return; }
    const t = e.target.closest("button,tr.click"); if(!t) return;
    const d = t.dataset;
    if (d.add){ addToCart(d.add,1,true); render(); }
    else if (d.q){ addToCart(d.q, +d.d, true); render(); }
    else if (d.pay){ pay=d.pay; render(); }
    else if (t.id==="tocart"){ document.querySelector(".cart").scrollIntoView({behavior:"smooth"}); }
    else if (t.id==="clear"){ cart=[]; rxOk=false; render(); }
    else if (t.id==="charge"){ charge(); }
    else if (d.prod){ prodDetail(d.prod); }
    else if (t.id==="psave"){ const p=byId(d.id); p.min=Math.max(0,+document.getElementById("pmin").value||0); p.price=+document.getElementById("pprice").value||p.price;
        const adj=parseInt(document.getElementById("padj").value,10); if(adj){ if(adj>0){ p.lots.push({lot:"AJ"+uid().toUpperCase().slice(0,4),qty:adj,exp:(nextExp(p)||{}).exp||null}); } else { let left=-adj; p.lots.sort(fefo).forEach(l=>{const x=Math.min(l.qty,left); l.qty-=x; left-=x;}); p.lots=p.lots.filter(l=>l.qty>0); }
          S.moves.push({at:Date.now(),type:"Ajuste",text:document.getElementById("pwhy").value+" · "+p.name,detail:(adj>0?"+":"−")+Math.abs(adj)+" piezas"}); }
        save(); dlg.close(); toast("Cambios guardados."); render(); }
    else if (t.id==="newprod"){ newProduct(); }
    else if (t.id==="nsave"){ const name=document.getElementById("nname").value.trim(); if(!name){ toast("Escribe el nombre."); return; }
        const code=document.getElementById("ncode").value.trim(); if(code && byCode(code)){ toast("Ese código ya existe: "+byCode(code).name); return; }
        S.products.push({id:"p"+uid(), name, pres:document.getElementById("npres").value||"Pieza", cat:document.getElementById("ncat").value, code:code||("200"+Date.now().toString().slice(-10)), min:+document.getElementById("nmin").value||0, cost:+document.getElementById("ncost").value||0, price:+document.getElementById("nprice").value||0, rx:F.rx&&document.getElementById("nrx").checked, lots:[]});
        save(); dlg.close(); toast("Listo. Agrégale existencia en Ingreso de mercancía."); render(); }
    else if (t.id==="import"){ importDialog(); }
    else if (t.id==="tpl"){ downloadTemplate(); }
    else if (t.id==="impgo"){ doImport(); }
    else if (d.scan){ openCamera(d.scan); }
    else if (d.fake){ dlg.close(); scanResult(d.t, d.fake); }
    else if (t.id==="addl"){ inLines.push(blankLine()); render(); }
    else if (d.rml){ inLines.splice(+d.rml,1); render(); }
    else if (t.id==="saveIn"){ saveEntrada(false); }
    else if (t.id==="forceIn"){ saveEntrada(true); }
    else if (d.tab){ alTab=d.tab; render(); }
    else if (d.order){ S.order.push(d.order); save(); toast("Agregado al pedido sugerido."); render(); }
    else if (d.unorder){ S.order=S.order.filter(x=>x!==d.unorder); save(); render(); }
    else if (t.id==="orderAll"){ lowList().forEach(p=>{ if(!S.order.includes(p.id)) S.order.push(p.id); }); save(); alTab="pedido"; render(); }
    else if (t.id==="sendOrder"){ const msg = "Pedido "+st.name+":\n" + S.order.map(byId).filter(Boolean).map(p=>"• "+suggest(p)+" × "+p.name+" ("+p.pres+")").join("\n");
        modal("Enviar pedido", `<p style="margin:0">Se abre WhatsApp con este mensaje listo para tu proveedor:</p><div class="ticket">${esc(msg).replace(/\n/g,"<br>")}</div>`, `<button class="btn line" data-close>Cerrar</button><a class="btn" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">${ico("wa")} Abrir WhatsApp</a>`); }
    else if (cfg.onClick) cfg.onClick(t, api);
  });
  const resetBtn = document.getElementById("reset");
  if (resetBtn) resetBtn.addEventListener("click", () => { S=cfg.seed(U); api.S=S; save(); cart=[]; inLines=[]; q=""; invQ=""; invF="todos"; toast("Datos de ejemplo reiniciados."); render(); });
  window.addEventListener("hashchange", () => { const h=location.hash.slice(1); if(VIEWS.find(v=>v.k===h)&&h!==current){ current=h; render(); } });

  const api = { get S(){return S;}, set S(v){S=v;}, U, save, render, go, toast, modal, byId, byCode, sellable, status, stPill, rxTag,
    loadCart(items){ cart=[]; items.forEach(i=>addToCart(i.id,i.qty,true)); rxOk=true; } };
  render();
  return api;
}
global.GLPOS = { create, U };
})(window);
