/* GL Minds Farma · capa de farmacia sobre el core de punto de venta (/pos-core/core.js).
   Agrega: lotes y caducidades obligatorios, productos con receta (Rx) y recetas que llegan desde GL Minds One. */
(function(){
"use strict";
const {addDays, money, esc, ico, DAY} = GLPOS.U;

function seed(){
  const today0 = GLPOS.U.today0;
  // [nombre, presentación, categoría, precio, costo, mínimo, receta, lotes:[[piezas, días para caducar]]]
  const P = [
    ["Paracetamol 500 mg","Caja 10 tabletas","Analgésicos",28,11,30,false,[[46,420],[12,25]]],
    ["Ibuprofeno 400 mg","Caja 10 tabletas","Analgésicos",42,17,25,false,[[38,380]]],
    ["Naproxeno 250 mg","Caja 30 tabletas","Analgésicos",65,26,15,false,[[9,300]]],
    ["Diclofenaco gel 1%","Tubo 60 g","Analgésicos",89,38,10,false,[[14,510]]],
    ["Amoxicilina 500 mg","Caja 12 cápsulas","Antibióticos",95,36,12,true,[[20,240],[6,-4]]],
    ["Cefalexina 500 mg","Caja 20 cápsulas","Antibióticos",138,55,8,true,[[5,190]]],
    ["Azitromicina 500 mg","Caja 3 tabletas","Antibióticos",156,61,8,true,[[11,48]]],
    ["Omeprazol 20 mg","Caja 14 cápsulas","Gastro",52,19,20,false,[[33,610]]],
    ["Butilhioscina 10 mg","Caja 20 grageas","Gastro",74,30,12,false,[[18,22]]],
    ["Loperamida 2 mg","Caja 12 tabletas","Gastro",48,18,10,false,[[3,270]]],
    ["Suero oral sabor coco","Botella 625 ml","Gastro",32,14,24,false,[[40,160]]],
    ["Loratadina 10 mg","Caja 10 tabletas","Alergias",46,15,15,false,[[27,330]]],
    ["Ambroxol jarabe","Frasco 120 ml","Respiratorio",68,27,10,false,[[13,74]]],
    ["Salbutamol inhalador","100 mcg · 200 dosis","Respiratorio",119,52,6,true,[]],
    ["Metformina 850 mg","Caja 30 tabletas","Crónicos",58,20,20,false,[[24,450],[8,15]]],
    ["Losartán 50 mg","Caja 30 tabletas","Crónicos",72,24,20,false,[[16,520]]],
    ["Glibenclamida 5 mg","Caja 50 tabletas","Crónicos",44,15,10,false,[[21,380]]],
    ["Captopril 25 mg","Caja 30 tabletas","Crónicos",39,13,10,false,[[4,60]]],
    ["Ácido fólico 5 mg","Caja 20 tabletas","Vitaminas",35,11,10,false,[[25,700]]],
    ["Vitamina C 1 g efervescente","Tubo 10 tabletas","Vitaminas",64,25,12,false,[[19,85]]],
    ["Alcohol etílico 70%","Botella 500 ml","Curación",45,19,12,false,[[30,900]]],
    ["Gasas estériles 10 x 10","Paquete 10 piezas","Curación",29,10,15,false,[[22,1000]]],
    ["Jeringa 5 ml","Pieza","Curación",8,3,40,false,[[95,1200]]],
    ["Cubrebocas tricapa","Caja 50 piezas","Curación",79,32,8,false,[[12,1100]]],
    ["Termómetro digital","Pieza","Equipo",119,52,4,false,[[6,null]]],
    ["Pañal adulto mediano","Paquete 10 piezas","Higiene",165,98,6,false,[[2,null]]],
  ];
  // Códigos EAN-13 válidos (con dígito verificador) para poder escanearlos impresos
  const code = n => { const b = "750101" + String(1000000 + n*104729).slice(-6); const sum = [...b].reduce((a,d,i)=>a+(+d)*(i%2?3:1),0); return b + ((10 - sum%10)%10); };
  const products = P.map((p,i) => ({
    id:"p"+i, name:p[0], pres:p[1], cat:p[2], price:p[3], cost:p[4], min:p[5], rx:p[6], code:code(i+1),
    lots:p[7].map((l,j)=>({lot:"L"+(24+j)+String.fromCharCode(65+(i%20))+(100+i*3), qty:l[0], exp:l[1]===null?null:addDays(l[1])}))
  }));
  const sales = []; let folio = 1041;
  const rnd = (() => { let s = 7; return () => (s = (s*9301+49297)%233280)/233280; })();
  for (let d=6; d>=0; d--){
    const n = d===0 ? 9 : 12 + Math.floor(rnd()*10);
    for (let k=0;k<n;k++){
      const items=[]; const m = 1+Math.floor(rnd()*3);
      for (let j=0;j<m;j++){ const p = products[Math.floor(rnd()*products.length)]; if(items.find(x=>x.id===p.id)) continue; items.push({id:p.id,name:p.name,qty:1+Math.floor(rnd()*2),price:p.price,cost:p.cost}); }
      const t = today0().getTime() - d*DAY + (9*3600 + Math.floor(rnd()*11*3600))*1000;
      if (d===0 && t > Date.now()) continue;
      sales.push({folio:folio++, at:t, items, total:items.reduce((a,x)=>a+x.qty*x.price,0), pay:rnd()>.4?"Efectivo":"Tarjeta", by:"Lucía R."});
    }
  }
  const moves = [
    {at:Date.now()-2*DAY, type:"Entrada", text:"Factura A-3381 · Distribuidora del Valle", detail:"8 productos · 146 piezas"},
    {at:Date.now()-5*DAY, type:"Ajuste", text:"Conteo físico · Pañal adulto mediano", detail:"−1 pieza (empaque dañado)"},
    {at:Date.now()-6*DAY, type:"Entrada", text:"Factura B-0917 · Farmacéutica Norte", detail:"5 productos · 64 piezas"},
  ];
  const rxs = [
    {id:"rx1", from:"Consultorio Médico Balance", doctor:"Dr. Pérez", patient:"María Torres", at:Date.now()-40*60000, items:[{id:"p14",qty:1},{id:"p16",qty:1}], status:"Por surtir"},
    {id:"rx2", from:"Consultorio Médico Balance", doctor:"Dra. Núñez", patient:"Luis Ortega", at:Date.now()-2.5*3600000, items:[{id:"p4",qty:1},{id:"p0",qty:1}], status:"Por surtir"},
    {id:"rx3", from:"Clínica Dental Sonrisa", doctor:"Dr. Ruiz", patient:"Carlos Herrera", at:Date.now()-DAY, items:[{id:"p1",qty:1}], status:"Surtida"},
  ];
  return {products, sales, moves, rxs, order:[], nextFolio:folio};
}

function vRecetas(app){
  const S = app.S;
  return `<div class="top"><div><h1>Recetas de One</h1><p>Plan Integrado: las recetas que el doctor emite en GL Minds One llegan aquí listas para surtir.</p></div></div>
  <div class="list">${S.rxs.slice().sort((a,b)=>(a.status==="Surtida")-(b.status==="Surtida")||b.at-a.at).map(r=>{ const ok=r.items.every(i=>app.sellable(app.byId(i.id))>=i.qty); const tot=r.items.reduce((a,i)=>a+i.qty*app.byId(i.id).price,0);
    return `<article class="card"><div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:flex-start"><div><h2 style="margin:0">${esc(r.patient)}</h2><p class="hint" style="margin:2px 0 0">${esc(r.doctor)} · ${esc(r.from)} · ${new Date(r.at).toLocaleString("es-MX",{weekday:"short",hour:"2-digit",minute:"2-digit"})}</p></div>${r.status==="Surtida"?`<span class="pill ok">Surtida</span>`:`<span class="pill warn">Por surtir</span>`}</div>
    <div class="list" style="margin-top:12px">${r.items.map(i=>{const p=app.byId(i.id); const s=app.sellable(p); return `<div class="row"><span><strong>${i.qty} × ${esc(p.name)}${app.rxTag(p)}</strong><small>${esc(p.pres)} · ${money(p.price)}</small></span>${s>=i.qty?`<span class="pill ok">${s} en existencia</span>`:`<span class="pill bad">Sin existencia</span>`}</div>`;}).join("")}</div>
    ${r.status!=="Surtida"?`<div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:center;margin-top:12px"><b>${money(tot)}</b><button class="btn" data-fill="${r.id}" ${ok?"":"disabled"}>${ico("cart")} Surtir en caja</button></div>`:""}</article>`; }).join("")}</div>`;
}

GLPOS.create({
  storageKey: "glm-farma-demo-v3",
  seed,
  features: {expiry:true, rx:true},
  terms: {product:"producto", products:"productos"},
  store: {name:"Farmacia San Rafael", branch:"Sucursal Centro", user:"Lucía R.", userFirst:"Lucía"},
  suppliers: ["Distribuidora del Valle","Farmacéutica Norte","Medicamentos del Bajío"],
  examples: {name:"Ej. Ketorolaco 10 mg", pres:"Caja 10 tabletas", importRow:["Ketorolaco 10 mg","Caja 10 tabletas","Analgésicos","7501234567890","58","22","10","24","K2291","30/06/2028"]},
  extraViews: [{k:"recetas", l:"Recetas de One", s:"Recetas", i:"rx", r:vRecetas, tag:"Integrado", badgeColor:"#5b3fa8",
    badge:api=>api.S.rxs.filter(r=>r.status==="Por surtir").length}],
  onClick(t, api){
    if (t.dataset.fill){ const r=api.S.rxs.find(x=>x.id===t.dataset.fill); api.loadCart(r.items); r.status="Surtida"; api.save(); api.go("venta"); api.toast("Receta de "+r.patient+" cargada en caja."); }
  }
});
})();
