// @ts-nocheck
/* Aplikasi Kustom Jersey Bola, di-port setia dari versi statis
   (kustom-jersey-bola/index.html) yang sudah terverifikasi bersama
   pemilik: markup di markup.ts, CSS di theme.css, logika di sini.
   Bedanya hanya jembatan server (`bridge` dari App.tsx): katalog
   upload admin dan orderan customer tersimpan di server. */
export function initJersey(bridge) {
(function(){
"use strict";

/* Jaring pengaman: fitur Acak Desain sudah dihapus atas permintaan pemilik.
   Kalau ada sisa tombol berlabel "Acak" dari markup lama yang masih
   tersimpan di perangkat, hapus dari DOM sebelum halaman dirender. */
document.querySelectorAll("button").forEach(function(b){
  if(/acak/i.test(b.textContent || "")) b.remove();
});

/* ============ DATA ============ */
/* Warna menyatu dengan template: c1 badan, c2 motif, c3 detail (kerah & lis), t teks & nomor */
var TEMPLATES = [
  {id:"striker", name:"Striker", desc:"Garis vertikal · Hitam Merah",   c1:"#141414", c2:"#e01e2e", c3:"#000000", t:"#ffffff"},
  {id:"hoops",   name:"Hoops",   desc:"Garis melintang · Merah Putih", c1:"#c8102e", c2:"#ffffff", c3:"#111111", t:"#ffffff"},
  {id:"sash",    name:"Sash",    desc:"Selempang · Hitam Putih",      c1:"#141414", c2:"#ffffff", c3:"#e01e2e", t:"#ffffff"},
  {id:"halves",  name:"Halves",  desc:"Belah dua · Merah Hitam",     c1:"#c8102e", c2:"#141414", c3:"#000000", t:"#ffffff"},
  {id:"fade",    name:"Fade",    desc:"Gradasi · Merah Hitam",      c1:"#d81f33", c2:"#141414", c3:"#141414", t:"#ffffff"},
  {id:"chevron", name:"Chevron", desc:"V di dada · Hitam Merah",      c1:"#1c1c1c", c2:"#e01e2e", c3:"#ffffff", t:"#ffffff"},
  {id:"thunder", name:"Thunder", desc:"Petir · Merah Gelap Putih",          c1:"#8f0f1e", c2:"#ffffff", c3:"#141414", t:"#ffffff"},
  {id:"solid",   name:"Pro Solid", desc:"Polos + panel · Arang Merah", c1:"#262626", c2:"#e01e2e", c3:"#e01e2e", t:"#ffffff"}
];
function tplById(id){ for(var i=0;i<TEMPLATES.length;i++) if(TEMPLATES[i].id===id) return TEMPLATES[i]; return TEMPLATES[0]; }
function applyTplColors(){
  var tp = tplById(state.template);
  state.c1 = tp.c1; state.c2 = tp.c2; state.c3 = tp.c3; state.t = tp.t;
}
var BASE = 149000;
var COLLARS = [
  {id:"v", name:"V-Neck"},
  {id:"crew", name:"O-Neck Bulat"},
  {id:"polo", name:"Polo"},
  {id:"shanghai", name:"Shanghai (Tegak Pendek)"},
  {id:"henley", name:"Henley Kancing"},
  {id:"zip", name:"Ritsleting"}
];
var SIZES = ["S","M","L","XL","XXL"];
function collarName(){ for(var i=0;i<COLLARS.length;i++) if(COLLARS[i].id===state.collar) return COLLARS[i].name; return ""; }
/* RELASI: template = induk, jenis pakaian = child-nya. Tiap jenis
   pakaian milik satu template (templateId) — customer memilih template
   dulu, lalu jenis pakaian milik template itu. Dummy: tiap template
   punya child yang sama (Bola/Basket/Padel/Running/Jaket). Nilai
   `add` dummy di bawah adalah harga tambahan awal yang bisa diubah
   admin per jenis pakaian; jenis pakaian baru hasil upload selalu
   mulai dari harga tambahan Rp0/pcs kecuali admin mengisinya. */
var GARMENT_KINDS = [
  {shape:"bola", name:"Baju Bola", short:"Bola", add:0},
  {shape:"basket", name:"Basket", short:"Basket", add:0},
  {shape:"padel", name:"Padel", short:"Padel", add:10000},
  {shape:"running", name:"Running", short:"Running", add:0},
  {shape:"jaket", name:"Jaket", short:"Jaket", add:50000}
];
var GARMENTS = [];
TEMPLATES.forEach(function(t){
  GARMENT_KINDS.forEach(function(k){
    GARMENTS.push({id:t.id+"-"+k.shape, templateId:t.id, name:k.name, short:k.short, shape:k.shape, add:k.add});
  });
});
function garmentFind(id){ for(var i=0;i<GARMENTS.length;i++) if(GARMENTS[i].id===id) return GARMENTS[i]; return null; }
function garmentById(id){ return garmentFind(id) || GARMENTS[0]; }
function garmentsOfTemplate(tplId){
  /* Baju Bola selalu jenis pakaian pertama (desain default template),
     urutan child lain mengikuti urutan masuknya. */
  return GARMENTS.filter(function(g){ return g.templateId===tplId; })
    .map(function(g, i){ return {g:g, i:i}; })
    .sort(function(a, b){
      var d = (a.g.shape==="bola" ? 0 : 1) - (b.g.shape==="bola" ? 0 : 1);
      return d || a.i - b.i;
    })
    .map(function(x){ return x.g; });
}
/* Jenis pakaian default sebuah template: Baju Bola kalau ada, kalau
   tidak child aktif pertama (mis. template upload khusus Padel). */
function defaultGarmentOfTemplate(tplId){
  var kids = garmentsOfTemplate(tplId);
  for(var i=0;i<kids.length;i++) if(kids[i].shape==="bola" && kids[i].active!==false) return kids[i];
  for(var j=0;j<kids.length;j++) if(kids[j].active!==false) return kids[j];
  return kids[0] || null;
}
/* Child yang setara di template lain: bentuk yang sama kalau ada,
   kalau tidak jenis pakaian default template itu (Baju Bola). */
function garmentForTemplate(tplId, shape){
  var kids = garmentsOfTemplate(tplId);
  for(var i=0;i<kids.length;i++) if(kids[i].shape===shape && kids[i].active!==false) return kids[i];
  return defaultGarmentOfTemplate(tplId);
}
/* Jaga relasi desain: jenis pakaian harus child dari template-nya.
   Kalau child-nya milik template lain, pindah ke child setara
   (bentuk sama) di template desain itu, atau ke default-nya
   (Baju Bola). Klik template di Langkah 1 selalu memakai default. */
function fixGarmentRelation(d){
  if(!d || !d.template) return;
  var g = garmentFind(d.garment);
  if(g && g.templateId===d.template) return;
  var repl = garmentForTemplate(d.template, g ? g.shape : "bola");
  if(repl) d.garment = repl.id;
}
/* ============ KATALOG ADMIN ============
   Dikelola dari halaman Admin (tombol "Admin" di atas) mengikuti
   relasi: template (induk) > jenis pakaian (child); kerah & font
   pilihan umum; tambahan per pemain. Lengan panjang bukan katalog —
   itu pilihan lengan pada Baju Bola/Padel. Katalog ini yang dibaca
   halaman customer: item nonaktif tidak ditawarkan ke customer,
   unggahan admin langsung dipakai. */
var FONTS = [
  {id:"block", name:"Blok Sport", family:"Oswald", weight:700, outline:false, active:true, dataUrl:null},
  {id:"cond", name:"Ramping", family:"Barlow Condensed", weight:800, outline:false, active:true, dataUrl:null},
  {id:"outline", name:"Outline", family:"Oswald", weight:700, outline:true, active:true, dataUrl:null}
];
var EXTRAS = [
  {id:"lengan-panjang", name:"Lengan panjang", price:15000, active:true, img:null, kind:"sleeve"}
];
var SLEEVE = {price:15000, active:true, img:null};
var COLLAR_SHAPES = {crew:"O-Neck Bulat", v:"V-Neck", polo:"Polo", shanghai:"Shanghai", henley:"Henley Kancing", zip:"Ritsleting"};
function collarById(id){ for(var i=0;i<COLLARS.length;i++) if(COLLARS[i].id===id) return COLLARS[i]; return COLLARS[0]; }
function fontById(id){ for(var i=0;i<FONTS.length;i++) if(FONTS[i].id===id) return FONTS[i]; return FONTS[0]; }
function fontName(id){ var f=fontById(id); return f ? f.name : ""; }
function extraById(id){ for(var i=0;i<EXTRAS.length;i++) if(EXTRAS[i].id===id) return EXTRAS[i]; return null; }
function sleevePrice(){ return Math.max(0, +SLEEVE.price || 0); }
function sleeveName(){ return String(SLEEVE.name || "").trim() || "Lengan panjang"; }
function shortRp(n){ n=+n||0; return n>=1000 && n%1000===0 ? "Rp"+(n/1000)+"rb" : rp(n); }
/* Katalog bisa berasal dari berkas impor, jadi semua field yang masuk ke
   markup/CSS divalidasi ketat: gambar & font hanya data URL base64,
   warna hanya hex, id/family hanya karakter aman. Nilai lain dibuang. */
function validImageDataUrl(v){
  return typeof v==="string" && /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : null;
}
function validFontDataUrl(v){
  return typeof v==="string" && /^data:(font\/(ttf|otf|woff|woff2|sfnt)|application\/(x-font-ttf|x-font-otf|font-woff|font-woff2|octet-stream))?;base64,[A-Za-z0-9+/=]+$/.test(v) ? v : null;
}
function validColor(v, fallback){
  return typeof v==="string" && /^#[0-9a-fA-F]{3,8}$/.test(v) ? v : fallback;
}
function validId(v, fallback){
  return typeof v==="string" && /^[A-Za-z0-9_-]+$/.test(v) ? v : fallback;
}
function normalizeCatalog(){
  var GARMENT_SHAPES = {bola:1, basket:1, padel:1, running:1, jaket:1};
  /* Induk dulu, baru child-nya. */
  TEMPLATES.forEach(function(t, i){
    t.id = validId(t.id, "tpl-"+i); t.name = String(t.name||"Template");
    t.active = t.active!==false; t.img = validImageDataUrl(t.img); t.desc = String(t.desc||""); t.uploaded = !!t.uploaded;
    t.c1 = validColor(t.c1, "#141414"); t.c2 = validColor(t.c2, "#e01e2e");
    t.c3 = validColor(t.c3, "#000000"); t.t = validColor(t.t, "#ffffff");
  });
  var tplIds = {};
  TEMPLATES.forEach(function(t){ tplIds[t.id] = true; });
  /* Jenis pakaian = child template. Konfigurasi lama (jenis pakaian
     tanpa induk) dimigrasikan: disalin jadi child ke tiap template,
     supaya pilihan customer tidak berubah. */
  var migrated = [], seenGarment = {};
  GARMENTS.forEach(function(g, i){
    g.id = validId(g.id, "pakaian-"+i); g.name = String(g.name||"Jenis pakaian");
    g.short = String(g.short||g.name);
    g.add = Math.min(100000000, Math.round(Math.max(0,+g.add||0)));
    g.active = g.active!==false; g.img = validImageDataUrl(g.img); g.uploaded = !!g.uploaded;
    var suffix = String(g.id).split("-").pop();
    g.shape = GARMENT_SHAPES[g.shape] ? g.shape : (GARMENT_SHAPES[g.id] ? g.id : (GARMENT_SHAPES[suffix] ? suffix : "bola"));
    g.templateId = validId(g.templateId, "");
    if(g.templateId && tplIds[g.templateId]){
      if(!seenGarment[g.id]){ seenGarment[g.id] = true; migrated.push(g); }
    } else {
      TEMPLATES.forEach(function(t){
        var copy = {};
        for(var k in g) copy[k] = g[k];
        copy.id = t.id + "-" + g.id;
        copy.templateId = t.id;
        if(!seenGarment[copy.id]){ seenGarment[copy.id] = true; migrated.push(copy); }
      });
    }
  });
  GARMENTS = migrated;
  /* Template tanpa child tidak bisa dipilih customer — beri child
     bawaan Baju Bola. */
  TEMPLATES.forEach(function(t){
    if(!garmentsOfTemplate(t.id).length){
      GARMENTS.push({id:t.id+"-bola", templateId:t.id, name:"Baju Bola", short:"Bola",
        shape:"bola", add:0, active:true, img:null, uploaded:false});
    }
  });
  COLLARS.forEach(function(c, i){
    c.id = validId(c.id, "kerah-"+i); c.name = String(c.name||"Kerah");
    c.active = c.active!==false;
    c.shape = COLLAR_SHAPES[c.shape] ? c.shape : (COLLAR_SHAPES[c.id] ? c.id : "crew");
    c.img = validImageDataUrl(c.img); c.uploaded = !!c.uploaded;
  });
  FONTS.forEach(function(f, i){
    f.id = validId(f.id, "font-"+i); f.name = String(f.name||"Font");
    f.active = f.active!==false;
    f.family = (typeof f.family==="string" && /^[A-Za-z0-9 _-]+$/.test(f.family)) ? f.family : "Oswald";
    f.weight = Math.min(900, Math.max(100, +f.weight || 700));
    f.outline = !!f.outline; f.dataUrl = validFontDataUrl(f.dataUrl); f.uploaded = !!f.uploaded;
  });
  EXTRAS.forEach(function(e, i){
    e.id = validId(e.id, "tambahan-"+i); e.name = String(e.name||"Tambahan");
    e.active = e.active!==false; e.price = Math.max(0,+e.price||0); e.img = validImageDataUrl(e.img); e.uploaded = !!e.uploaded;
  });
  SLEEVE.price = sleevePrice(); SLEEVE.active = SLEEVE.active!==false; SLEEVE.img = validImageDataUrl(SLEEVE.img);
  SLEEVE.uploaded = !!SLEEVE.uploaded && !!SLEEVE.img; SLEEVE.name = String(SLEEVE.name||"");
  var lp = extraById("lengan-panjang");
  if(lp){ lp.price = SLEEVE.price; lp.active = SLEEVE.active; lp.img = SLEEVE.img; lp.uploaded = SLEEVE.uploaded; lp.name = sleeveName(); }
}
normalizeCatalog();
function snapshotCatalog(){
  return JSON.parse(JSON.stringify({templates:TEMPLATES, garments:GARMENTS, collars:COLLARS, fonts:FONTS, extras:EXTRAS, sleeve:SLEEVE}));
}
var DEFAULT_CATALOG = snapshotCatalog();
function loadCustomFonts(){
  if(typeof FontFace==="undefined" || !document.fonts) return;
  FONTS.forEach(function(f){
    if(!f.dataUrl) return;
    try{
      var ff = new FontFace(f.family, "url("+f.dataUrl+")", {weight:String(f.weight||700)});
      ff.load().then(function(loaded){ document.fonts.add(loaded); renderPreview(); }).catch(function(){});
    }catch(e){}
  });
}
function garmentName(id){ return garmentById(id || state.garment).name; }
function garmentAdd(id){ return Math.max(0, +garmentById(id || state.garment).add || 0); }
/* Siluet mengikuti bentuk child jenis pakaian (bola/basket/padel/
   running/jaket); upload yang namanya tidak menyebut bentuk lain
   mengikuti baju bola. */
function garmentShape(id){ var g = garmentById(id || state.garment); return g.shape || g.id; }
function hasCollar(g){ var gg = garmentShape(g); return gg==="bola" || gg==="padel"; }
function backNumFactor(g){ var gg = garmentShape(g); return gg==="running" ? 0.78 : (gg==="basket" ? 0.95 : 1); }
/* ============ BANYAK DESAIN ============
   Alurnya: buat desain (Desain 1, 2, …) -> tiap pemain di daftar
   memilih desainnya. `state` adalah desain yang sedang diedit/dilihat;
   desain lain tersimpan sebagai snapshot di `designs`. Pindah desain
   menyimpan snapshot aktif dulu, jadi mengubah Desain 2 tidak pernah
   mengubah Desain 1. Nama & nomor bukan bagian desain — itu milik pemain.
   Tombol "Oke Desain" MENYIMPAN desain aktif (tanda `_saved`): perubahan
   desain sesudah Oke tidak menimpa desain yang sudah disimpan, tapi
   otomatis membuka desain berikutnya (lihat maybeForkSavedDesign).
   Mengklik chip desain lama secara sengaja membukanya lagi untuk diedit. */
var designs = [];
var activeDesignIdx = 0;
var _designSeq = 0;
var DESIGN_KEYS = ["template","garment","team","font","collar","sleeve","logoPos","logoImg","logoName",
  "showTeam","showName","showNumber","showLogo",
  "logoDX","logoDY","logoBackDX","logoBackDY","teamDX","teamDY","teamBackDX","teamBackDY",
  "nameDX","nameDY","numberDX","numberDY","numberBackDX","numberBackDY",
  "logoScale","logoBackScale","teamScale","teamBackScale","nameScale","numberScale","numberBackScale"];
function snapshotDesign(id){
  var d = {id: id};
  DESIGN_KEYS.forEach(function(k){ d[k] = state[k]; });
  /* Tanda "sudah di-Oke" ikut terbawa snapshot desain yang sama, supaya
     menyimpan ulang tidak menghilangkan kunci desain tersebut. Salinan
     desain baru (id baru) tidak ikut terkunci. */
  for(var i=0;i<designs.length;i++) if(designs[i].id===id && designs[i]._saved) d._saved = true;
  return d;
}
function applyDesignToState(d){
  DESIGN_KEYS.forEach(function(k){ if(d[k] !== undefined) state[k] = d[k]; });
  fixGarmentRelation(state);
  applyTplColors();
}
function activeDesign(){ return designs[activeDesignIdx] || null; }
function designIndexById(id){
  for(var i=0;i<designs.length;i++) if(designs[i].id===id) return i;
  return -1;
}
function designLabelById(id){
  var i = designIndexById(id);
  return "Desain " + (i>=0 ? i+1 : 1);
}
function activeDesignLabel(){ return "Desain " + (activeDesignIdx+1); }
/* Data desain terkini: yang aktif dibaca langsung dari state (belum tentu
   tersimpan), yang lain dari snapshot-nya. */
function designDataById(id){
  var i = designIndexById(id);
  if(i<0) i = activeDesignIdx;
  if(i===activeDesignIdx) return snapshotDesign(designs[i] ? designs[i].id : id);
  return designs[i];
}
function allDesignData(){
  return designs.map(function(d, i){ return i===activeDesignIdx ? snapshotDesign(d.id) : d; });
}
function saveActiveDesign(){
  if(designs[activeDesignIdx]) designs[activeDesignIdx] = snapshotDesign(designs[activeDesignIdx].id);
}
var _forkingDesign = false;
/* Desain yang sudah di-Oke tidak boleh tertimpa perubahan berikutnya:
   begitu isi desain aktif berbeda dari snapshot tersimpannya, perubahan
   itu dibuka sebagai desain BARU di urutan berikutnya (Desain 2, 3, …).
   Desain tersimpan tetap utuh, pemain yang memakainya tidak berpindah,
   dan desain baru langsung muncul di chip Langkah 1 + kolom Desain
   daftar pemain. Dipanggil dari jalur render & geser/ukuran elemen,
   jadi semua perubahan (template, pakaian, kerah, lengan, huruf, logo,
   nama tim, saklar elemen, posisi & ukuran item, reset) tercakup. */
function maybeForkSavedDesign(){
  if(_forkingDesign) return false;
  var d = activeDesign();
  if(!d || !d._saved) return false;
  var changed = DESIGN_KEYS.some(function(k){ return state[k] !== d[k]; });
  if(!changed) return false;
  _forkingDesign = true;
  var oldLabel = activeDesignLabel();
  designs.push(snapshotDesign(++_designSeq));
  activeDesignIdx = designs.length - 1;
  state.activePlayer = -1;
  renderDesignBar();
  renderSheet();
  var lbl = $("stageLbl");
  if(lbl) lbl.textContent = "Pratinjau · " + activeDesignLabel();
  _forkingDesign = false;
  toast(oldLabel + " tersimpan — perubahan ini jadi " + activeDesignLabel() + ".");
  return true;
}
function effectiveGarment(){ return state.garment; }
function effectiveTemplate(){ return state.template; }
function tplNameById(id){ return tplById(id).name; }
function collarNameFor(id){
  for(var i=0;i<COLLARS.length;i++) if(COLLARS[i].id===id) return COLLARS[i].name;
  return collarName();
}

function designSpec(d){
  d = d || snapshotDesign(activeDesign() ? activeDesign().id : 0);
  var g = d.garment, gs = garmentShape(g);
  var parts = [tplNameById(d.template), garmentName(g)];
  if(hasCollar(g)) parts.push("Kerah " + collarNameFor(d.collar));
  else if(gs==="jaket") parts.push("Kerah tegak + ritsleting");
  parts.push(gs==="jaket" ? "Lengan Panjang"
    : (gs==="basket" || gs==="running") ? "Tanpa lengan"
    : (d.sleeve==="panjang" ? sleeveName() : "Lengan Pendek"));
  parts.push("Huruf " + fontName(d.font));
  return parts.join(" · ");
}
/* Tambahan per pemain dari katalog admin. Lengan panjang biayanya hanya
   sekali — kalau desainnya sendiri sudah berlengan panjang, tambahan
   lengan panjang tidak menambah harga lagi. Tambahan lain dari admin
   berlaku untuk semua jenis pakaian. */
function extraApplies(d){ return !!d && hasCollar(d.garment); }
function sleeveCharge(d, tambahan){
  var total = 0;
  if(extraApplies(d) && d.sleeve==="panjang") total += sleevePrice();
  if(tambahan==="lengan-panjang"){
    if(extraApplies(d) && d.sleeve!=="panjang") total += sleevePrice();
  } else if(tambahan){
    var ex = extraById(tambahan);
    if(ex) total += Math.max(0, +ex.price || 0);
  }
  return total;
}
function tambahanLabel(d, tambahan){
  if(!tambahan) return "—";
  if(tambahan==="lengan-panjang") return extraApplies(d) ? sleeveName() : "—";
  var ex = extraById(tambahan);
  return ex ? ex.name : "—";
}
function priceForDesign(d, tambahan){
  return BASE + garmentAdd(d.garment) + sleeveCharge(d, tambahan);
}
function priceForGarment(){ return priceForDesign(snapshotDesign(0), ""); }
/* Harga tiap pemain mengikuti desain pilihannya + tambahannya. */
function priceForPlayer(p){
  if(!p) return priceForGarment();
  return priceForDesign(designDataById(p.designId), p.tambahan);
}
/* Desain yang benar-benar dipakai pemain (untuk ringkasan/Excel/salinan);
   kalau daftar masih kosong, desain aktif. */
function usedDesigns(){
  var all = allDesignData();
  if(!state.roster.length) return all.length ? [all[activeDesignIdx]] : [];
  return all.filter(function(d){
    return state.roster.some(function(p){ return p.designId===d.id; });
  });
}
function designPlayerCount(id){
  return state.roster.filter(function(p){ return p.designId===id; }).length;
}

var state = {
  template:"striker", garment:"striker-bola", view:"front",
  c1:"#141414", c2:"#e01e2e", c3:"#000000", t:"#ffffff",
  team:"GARUDA FC", name:"BUDI", number:10, font:"block",
  logoPos:"crest", logoImg:null, logoName:"", logoDX:0, logoDY:0,
  collar:"crew", sleeve:"pendek", notes:"",
  size:"M", qty:1,
  roster:[], activePlayer:-1, rSize:"M",
  showTeam:true, showName:true, showNumber:true, showLogo:true,
  teamDX:0, teamDY:0, teamBackDX:0, teamBackDY:0, nameDX:0, nameDY:0, numberDX:0, numberDY:0,
  logoBackDX:0, logoBackDY:0, numberBackDX:0, numberBackDY:0,
  selectedEl:"",
  logoScale:1, logoBackScale:1, teamScale:1, teamBackScale:1, nameScale:1, numberScale:1, numberBackScale:1,
  previewZoom:1
};
/* Mulai dengan satu desain: Desain 1. */
designs = [snapshotDesign(++_designSeq)];
activeDesignIdx = 0;
/* Tiap item punya kunci posisi & ukuran SENDIRI per sisi: logo depan,
   logo belakang, nama tim depan, nama tim belakang, nama punggung,
   nomor depan, nomor belakang. Menggeser/mengatur ukuran satu item
   tidak pernah mengubah item lain, di sisi mana pun. */
var EL_LABEL = {logo:"Logo depan", logoBack:"Logo belakang", team:"Nama tim depan", teamBack:"Nama tim belakang", name:"Nama punggung", number:"Nomor depan", numberBack:"Nomor belakang"};
var EL_KEYS = {logo:["logoDX","logoDY"], logoBack:["logoBackDX","logoBackDY"], team:["teamDX","teamDY"], teamBack:["teamBackDX","teamBackDY"], name:["nameDX","nameDY"], number:["numberDX","numberDY"], numberBack:["numberBackDX","numberBackDY"]};
var EL_SIDE = {logo:"front", team:"front", number:"front", logoBack:"back", teamBack:"back", name:"back", numberBack:"back"};
/* Posisi & ukuran item selalu milik desain yang sedang dibuat. */
var renderCtx = undefined;
function ctxPlayer(){ return null; }
function elOffset(el){
  var k=EL_KEYS[el]||EL_KEYS.logo;
  return [state[k[0]], state[k[1]]];
}
function setElOffset(el, dx, dy){
  var k=EL_KEYS[el]||EL_KEYS.logo;
  state[k[0]]=dx; state[k[1]]=dy;
  maybeForkSavedDesign();
}
var EL_SCALE_KEYS = {logo:"logoScale", logoBack:"logoBackScale", team:"teamScale", teamBack:"teamBackScale", name:"nameScale", number:"numberScale", numberBack:"numberBackScale"};
function elScale(el){
  var key = EL_SCALE_KEYS[el]||"logoScale";
  return state[key] || 1;
}
function clampScale(v){ return Math.max(0.5, Math.min(2, Math.round(v*100)/100)); }
function setElScale(el, v){
  var key = EL_SCALE_KEYS[el]||"logoScale";
  state[key] = clampScale(v);
  maybeForkSavedDesign();
  syncSizeUI();
}
function setZoom(v){ state.previewZoom=Math.max(0.5, Math.min(2.5, Math.round(v*100)/100)); applyZoom(); }
function applyZoom(){
  var z=state.previewZoom||1;
  document.querySelectorAll("#jerseyStage svg, #zoomStage svg").forEach(function(sv){ sv.style.transform="scale("+z+")"; });
  var pct=Math.round(z*100)+"%";
  var zl=$("zoomLabel"); if(zl) zl.textContent=pct;
  var zll=$("zoomLabelL"); if(zll) zll.textContent=pct;
}
function syncSizeUI(){
  /* Kontrol ukuran item (ikon perkecil / perbesar) hanya muncul setelah
     ada item yang ditekan/dipilih di jersey — dan hilang lagi begitu
     pilihan dilepas (klik area kosong jersey / tombol Esc). Berlaku di
     pratinjau kecil maupun pratinjau besar. */
  var has = !!state.selectedEl;
  [["selSizeBar","selSizeVal"],["selSizeBarL","selSizeValL"]].forEach(function(ids){
    var bar=$(ids[0]), val=$(ids[1]);
    if(!bar) return;
    bar.hidden = !has;
    if(has && val) val.textContent = Math.round(elScale(state.selectedEl)*100)+"%";
  });
}

/* ============ HELPERS ============ */
function $(id){return document.getElementById(id);}
function esc(s){return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
function rp(n){return "Rp" + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g,".");}
var toastTimer=null;
function toast(msg){
  var t=$("toast"); t.textContent=msg; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer=setTimeout(function(){t.classList.remove("show");},2600);
}

/* ============ JERSEY SVG BUILDER ============ */
var JERSEY_PATH = "M135 48 L78 78 L52 138 L102 162 L132 138 L132 352 L268 352 L268 138 L298 162 L348 138 L322 78 L265 48 C245 68 220 74 200 74 C180 74 155 68 135 48 Z";

function patternInner(uid){
  var c1=state.c1, c2=state.c2, c3=state.c3, t=state.template, s="";
  var tp = tplById(t);
  if(tp && tp.img){
    /* gambar template unggahan admin menjadi motif badan jersey */
    return '<image href="'+esc(tp.img)+'" x="30" y="20" width="340" height="350" preserveAspectRatio="xMidYMid slice"/>';
  }
  s += '<rect x="30" y="20" width="340" height="350" fill="'+c1+'"/>';
  if(t==="striker"){
    for(var x=66;x<340;x+=68){ s+='<rect x="'+x+'" y="20" width="34" height="350" fill="'+c2+'"/>'; }
  } else if(t==="hoops"){
    for(var y=54;y<370;y+=68){ s+='<rect x="30" y="'+y+'" width="340" height="34" fill="'+c2+'"/>'; }
  } else if(t==="sash"){
    s+='<polygon points="120,20 205,20 330,370 245,370" fill="'+c2+'"/>';
    s+='<polygon points="212,20 224,20 349,370 337,370" fill="'+c3+'"/>';
  } else if(t==="halves"){
    s+='<rect x="200" y="20" width="170" height="350" fill="'+c2+'"/>';
    s+='<rect x="196" y="20" width="8" height="350" fill="'+c3+'"/>';
  } else if(t==="fade"){
    s+='<defs><linearGradient id="fg'+uid+'" x1="0" y1="0" x2="0" y2="1">'
      +'<stop offset="0%" stop-color="'+c1+'"/><stop offset="62%" stop-color="'+c1+'"/><stop offset="100%" stop-color="'+c2+'"/></linearGradient></defs>';
    s+='<rect x="30" y="20" width="340" height="350" fill="url(#fg'+uid+')"/>';
    s+='<rect x="30" y="330" width="340" height="10" fill="'+c3+'"/>';
  } else if(t==="chevron"){
    s+='<polygon points="30,120 200,215 370,120 370,168 200,263 30,168" fill="'+c2+'"/>';
    s+='<polygon points="30,178 200,273 370,178 370,192 200,287 30,192" fill="'+c3+'"/>';
  } else if(t==="thunder"){
    s+='<polygon points="238,30 168,190 208,190 156,330 292,150 246,150 292,30" fill="'+c2+'" opacity="0.92"/>';
    s+='<rect x="30" y="20" width="26" height="350" fill="'+c3+'"/><rect x="344" y="20" width="26" height="350" fill="'+c3+'"/>';
  } else if(t==="solid"){
    s+='<polygon points="132,60 156,60 156,370 132,370" fill="'+c2+'" opacity="0.9"/>';
    s+='<polygon points="244,60 268,60 268,370 244,370" fill="'+c2+'" opacity="0.9"/>';
    s+='<rect x="30" y="330" width="340" height="12" fill="'+c3+'"/>';
  }
  return s;
}

function crestSVG(cx, cy, scale){
  /* Logo hanya dari unggahan pengguna — tidak ada lambang bawaan. */
  if(!state.showLogo) return "";
  if(!state.logoImg) return "";
  var w = 44 * scale, h = w;
  var x = cx - w/2, y = cy - h/2;
  return '<image href="'+esc(state.logoImg)+'" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" preserveAspectRatio="xMidYMid meet"/>';
}

function numberStyle(){
  var shade = ' stroke="rgba(0,0,0,0.55)" stroke-width="3" paint-order="stroke"';
  var f = fontById(state.font) || {family:"Oswald", weight:700};
  var fam = 'font-family="\''+String(f.family).replace(/"/g,"")+'\', Oswald, sans-serif" font-weight="'+(f.weight||700)+'"';
  if(f.outline) return fam+' fill="none" stroke="'+state.t+'" stroke-width="2.2"';
  return fam+' fill="'+state.t+'"'+shade;
}
/* Font unggahan admin disematkan ke SVG supaya ikut terbawa ke PNG hasil unduhan. */
function fontFaceStyle(){
  var f = fontById(state.font);
  if(!f || !f.dataUrl) return "";
  return '<style>@font-face{font-family:\''+String(f.family).replace(/'/g,"")+'\';src:url('+f.dataUrl+');font-weight:'+(f.weight||700)+';}</style>';
}
var TEXT_SHADE = ' stroke="rgba(0,0,0,0.55)" stroke-width="4.5" paint-order="stroke"';

function collarSVG(view, G){
  G = garmentShape(G);
  var c3=state.c3, c2=state.c2;
  var col = collarById(state.collar);
  var shape = col ? (col.shape || col.id) : state.collar;
  if(G==="jaket"){
    if(view==="back"){
      return '<path d="M160 42 C176 60 188 66 200 66 C212 66 224 60 240 42 L232 34 C220 48 210 52 200 52 C190 52 180 48 168 34 Z" fill="'+c3+'"/>'
        + '<rect x="160" y="24" width="80" height="13" rx="4" fill="'+c3+'" stroke="rgba(0,0,0,0.25)"/>';
    }
    /* kerah tegak jaket */
    return '<path d="M150 32 C166 52 184 59 200 59 C216 59 234 52 250 32 L250 50 C234 67 216 73 200 73 C184 73 166 67 150 50 Z" fill="'+c3+'" stroke="rgba(0,0,0,0.25)"/>';
  }
  if(G==="basket"){
    /* lis leher singlet basket */
    return '<path d="M148 44 C160 62 178 70 200 70 C222 70 240 62 252 44 C240 53 222 60 200 60 C178 60 160 53 148 44 Z" fill="'+c3+'"/>';
  }
  if(G==="running"){
    /* lis leher singlet lari */
    return '<path d="M170 42 C178 58 187 64 200 64 C213 64 222 58 230 42 C221 51 212 56 200 56 C188 56 179 51 170 42 Z" fill="'+c3+'"/>';
  }
  if(view==="front" && col && col.img && (G==="bola" || G==="padel")){
    /* gambar kerah unggahan admin ditempel di area leher */
    return '<image href="'+esc(col.img)+'" x="142" y="14" width="116" height="88" preserveAspectRatio="xMidYMid meet"/>';
  }
  if(view==="back"){
    var b='<path d="M160 42 C176 60 188 66 200 66 C212 66 224 60 240 42 L232 34 C220 48 210 52 200 52 C190 52 180 48 168 34 Z" fill="'+c3+'"/>';
    if(shape==="polo") b+='<rect x="162" y="25" width="76" height="13" rx="4" fill="'+c3+'" stroke="rgba(0,0,0,0.25)"/>';
    if(shape==="shanghai") b+='<rect x="160" y="24" width="80" height="14" rx="5" fill="'+c3+'" stroke="rgba(0,0,0,0.25)"/>';
    return b;
  }
  if(shape==="v"){
    return '<path d="M171 31 L200 78 L229 31 C215 43 185 43 171 31 Z" fill="rgba(0,0,0,0.20)"/>'
      + '<path d="M154 38 L200 100 L246 38 L229 31 L200 78 L171 31 Z" fill="'+c3+'"/>';
  }
  if(shape==="polo"){
    var p='<path d="M168 33 L200 76 L232 33 C216 46 184 46 168 33 Z" fill="rgba(0,0,0,0.22)"/>';
    p+='<rect x="192.5" y="72" width="15" height="52" fill="'+c2+'" stroke="rgba(0,0,0,0.3)"/>';
    p+='<circle cx="200" cy="87" r="2.4" fill="'+c3+'"/><circle cx="200" cy="103" r="2.4" fill="'+c3+'"/>';
    p+='<polygon points="150,40 200,86 186,100 136,56" fill="'+c3+'" stroke="rgba(0,0,0,0.25)"/>';
    p+='<polygon points="250,40 200,86 214,100 264,56" fill="'+c3+'" stroke="rgba(0,0,0,0.25)"/>';
    return p;
  }
  if(shape==="zip"){
    var z='<path d="M154 38 C168 68 182 80 200 80 C218 80 232 68 246 38 L231 29 C221 54 211 63 200 63 C189 63 179 54 169 29 Z" fill="'+c3+'"/>';
    z+='<line x1="200" y1="76" x2="200" y2="132" stroke="'+c3+'" stroke-width="4"/>';
    for(var y=82;y<=126;y+=7){ z+='<line x1="195.5" y1="'+y+'" x2="204.5" y2="'+y+'" stroke="rgba(0,0,0,0.4)" stroke-width="1.4"/>'; }
    z+='<rect x="195" y="128" width="10" height="12" rx="2" fill="'+c3+'" stroke="rgba(0,0,0,0.35)"/>';
    return z;
  }
  if(shape==="shanghai"){
    return '<path d="M168 38 C180 53 190 58 200 58 C210 58 220 53 232 38 L225 31 C216 44 208 48 200 48 C192 48 184 44 175 31 Z" fill="rgba(0,0,0,0.20)"/>'
      + '<rect x="160" y="22" width="80" height="17" rx="6" fill="'+c3+'" stroke="rgba(0,0,0,0.25)"/>'
      + '<line x1="200" y1="39" x2="200" y2="56" stroke="'+c3+'" stroke-width="3.5"/>';
  }
  if(shape==="henley"){
    var hn='<path d="M158 44 C172 74 186 86 200 86 C214 86 228 74 242 44 L226 38 C218 58 209 66 200 66 C191 66 182 58 174 38 Z" fill="'+c3+'"/>';
    hn+='<rect x="192.5" y="80" width="15" height="42" fill="'+c2+'" stroke="rgba(0,0,0,0.3)"/>';
    hn+='<circle cx="200" cy="93" r="2.4" fill="'+c3+'"/><circle cx="200" cy="107" r="2.4" fill="'+c3+'"/>';
    return hn;
  }
  /* crew / O-neck */
  return '<path d="M158 44 C172 74 186 86 200 86 C214 86 228 74 242 44 L226 38 C218 58 209 66 200 66 C191 66 182 58 174 38 Z" fill="'+c3+'"/>';
}

/* Ikon pegangan geser: lingkaran merah berisi panah 4 arah, ditempel di
   sudut kanan-atas area elemen. Hanya untuk pratinjau utama (focusable) —
   thumbnail, sisi mini & ekspor PNG tidak ikut, jadi hasil unduhan tetap bersih. */
function moveHandleSVG(box){
  var cx = box[0] + box[2] - 1, cy = box[1] + 1;
  return '<g class="drag-handle" aria-hidden="true">'
    + '<circle cx="'+cx+'" cy="'+cy+'" r="13" fill="#e01e2e" stroke="#ffffff" stroke-width="2.5"/>'
    + '<path d="M '+(cx-6.5)+' '+cy+' H '+(cx+6.5)+' M '+cx+' '+(cy-6.5)+' V '+(cy+6.5)+'" stroke="#ffffff" stroke-width="1.7" stroke-linecap="round" fill="none"/>'
    + '<polygon points="'+(cx+7.5)+','+cy+' '+(cx+3.4)+','+(cy-2.3)+' '+(cx+3.4)+','+(cy+2.3)+'" fill="#ffffff"/>'
    + '<polygon points="'+(cx-7.5)+','+cy+' '+(cx-3.4)+','+(cy-2.3)+' '+(cx-3.4)+','+(cy+2.3)+'" fill="#ffffff"/>'
    + '<polygon points="'+cx+','+(cy-7.5)+' '+(cx-2.3)+','+(cy-3.4)+' '+(cx+2.3)+','+(cy-3.4)+'" fill="#ffffff"/>'
    + '<polygon points="'+cx+','+(cy+7.5)+' '+(cx-2.3)+','+(cy+3.4)+' '+(cx+2.3)+','+(cy+3.4)+'" fill="#ffffff"/>'
    + '</g>';
}
function dragGroup(el, inner, focusable, box){
  if(!inner) return "";
  var off = elOffset(el);
  var sel = (state.selectedEl===el && focusable) ? ' selected' : '';
  var hit = "";
  if(box){
    hit = '<rect class="hitbox" x="'+box[0]+'" y="'+box[1]+'" width="'+box[2]+'" height="'+box[3]+'" rx="8"/>';
  }
  var handle = (focusable && box) ? moveHandleSVG(box) : "";
  return '<g class="drag-el logo-el'+sel+'" data-el="'+el+'" transform="translate('+off[0]+' '+off[1]+')"'
    + (focusable ? ' tabindex="0" role="button" aria-label="'+esc(EL_LABEL[el]||el)+' — bisa digeser: tahan dan seret untuk menggeser posisi"' : '')
    + '>' + hit + inner + handle + '</g>';
}
function logoGroup(inner, focusable){ return dragGroup("logo", inner, focusable); }

/* Lengan yang digambar: milik desain aktif — kecuali sedang melihat pemain
   yang tambahannya lengan panjang, pratinjau ikut panjang. */
function renderSleeve(){
  var p = (state.activePlayer>=0) ? state.roster[state.activePlayer] : null;
  if(p && activeDesign() && p.designId===activeDesign().id && p.tambahan==="lengan-panjang"
     && hasCollar(state.garment)) return "panjang";
  return state.sleeve;
}
/* Siluet pakaian per jenis: bola & padel = lengan pendek, basket & running = tanpa lengan, jaket = lengan panjang */
function garmentPath(G){
  G = garmentShape(G);
  if(G==="basket"){
    return "M148 44 L128 58 C124 96 126 128 130 156 L132 352 L268 352 L270 156 C274 128 276 96 272 58 L252 44 C240 62 222 70 200 70 C178 70 160 62 148 44 Z";
  }
  if(G==="running"){
    return "M170 42 L142 60 C134 108 136 150 140 196 L138 352 L262 352 L260 196 C264 150 266 108 258 60 L230 42 C222 58 213 64 200 64 C187 64 178 58 170 42 Z";
  }
  if(G==="jaket"){
    return "M135 48 L72 84 L56 318 L102 328 L132 214 L132 356 L268 356 L268 214 L298 328 L344 318 L328 84 L265 48 C245 66 220 72 200 72 C180 72 155 66 135 48 Z";
  }
  if(renderSleeve()==="panjang"){
    /* lengan panjang untuk bola & padel */
    return "M135 48 L72 84 L56 318 L102 328 L132 214 L132 352 L268 352 L268 214 L298 328 L344 318 L328 84 L265 48 C245 68 220 74 200 74 C180 74 155 68 135 48 Z";
  }
  return JERSEY_PATH;
}

/* Lis tepi di dalam potongan pakaian: manset lengan / lis lubang lengan singlet / manset + lis bawah jaket */
function trimSVG(G){
  G = garmentShape(G);
  var c3=state.c3;
  if(G==="basket"){
    return '<path d="M128 58 C124 96 126 128 130 156 L143 151 C140 125 138 95 141 63 Z" fill="'+c3+'"/>'
      + '<path d="M272 58 C276 96 274 128 270 156 L257 151 C260 125 262 95 259 63 Z" fill="'+c3+'"/>';
  }
  if(G==="running"){
    return '<path d="M142 60 C134 108 136 150 140 196 L152 192 C149 150 147 110 154 65 Z" fill="'+c3+'"/>'
      + '<path d="M258 60 C266 108 264 150 260 196 L248 192 C251 150 253 110 246 65 Z" fill="'+c3+'"/>';
  }
  if(G==="jaket"){
    return '<polygon points="58,290 106,300 102,328 56,318" fill="'+c3+'" opacity="0.92"/>'
      + '<polygon points="342,290 294,300 298,328 344,318" fill="'+c3+'" opacity="0.92"/>'
      + '<rect x="132" y="330" width="136" height="26" fill="'+c3+'" opacity="0.9"/>';
  }
  if(renderSleeve()==="panjang" && (G==="bola" || G==="padel")){
    var ls = '<polygon points="58,290 106,300 102,328 56,318" fill="'+c3+'" opacity="0.92"/>'
      + '<polygon points="342,290 294,300 298,328 344,318" fill="'+c3+'" opacity="0.92"/>';
    if(G==="padel") ls += '<path d="M158 54 L131 140 M242 54 L269 140" stroke="rgba(0,0,0,0.18)" stroke-width="2.5" fill="none"/>';
    return ls;
  }
  var s = '<polygon points="52,138 102,162 112,140 64,118" fill="'+c3+'" opacity="0.9"/>'
    + '<polygon points="348,138 298,162 288,140 336,118" fill="'+c3+'" opacity="0.9"/>';
  if(G==="padel"){
    /* jahitan raglan khas kaos padel/tenis */
    s += '<path d="M158 54 L131 140 M242 54 L269 140" stroke="rgba(0,0,0,0.18)" stroke-width="2.5" fill="none"/>';
  }
  return s;
}

var _jerseySwap = false;
function jerseySVG(uid, view, forExport, garmentOverride, templateOverride, playerOverride){
  /* Selalu gambar desain yang sedang dibuat; nama & nomor mengikuti
     baris yang sedang ditampilkan di pratinjau. */
  var effP = null;
  var effTpl = templateOverride;
  var effG = garmentOverride;
  var dsgn = null;
  if(!_jerseySwap && (dsgn || (effTpl && effTpl!==state.template))){
    var sv = {template:state.template, garment:state.garment, c1:state.c1, c2:state.c2, c3:state.c3, t:state.t,
      font:state.font, collar:state.collar, sleeve:state.sleeve,
      logoScale:state.logoScale, logoBackScale:state.logoBackScale, teamScale:state.teamScale, teamBackScale:state.teamBackScale, nameScale:state.nameScale, numberScale:state.numberScale, numberBackScale:state.numberBackScale};
    var prevCtx = renderCtx;
    if(effTpl){ state.template = effTpl; applyTplColors(); }
    if(dsgn){
      /* warna selalu mengikuti template yang sedang dipilih */
      if(dsgn.font) state.font = dsgn.font;
      if(dsgn.collar) state.collar = dsgn.collar;
      if(dsgn.sleeve) state.sleeve = dsgn.sleeve;
      if(dsgn.logoScale!=null) state.logoScale = dsgn.logoScale;
      if(dsgn.logoBackScale!=null) state.logoBackScale = dsgn.logoBackScale;
      if(dsgn.teamScale!=null) state.teamScale = dsgn.teamScale;
      if(dsgn.teamBackScale!=null) state.teamBackScale = dsgn.teamBackScale;
      if(dsgn.nameScale!=null) state.nameScale = dsgn.nameScale;
      if(dsgn.numberScale!=null) state.numberScale = dsgn.numberScale;
      if(dsgn.numberBackScale!=null) state.numberBackScale = dsgn.numberBackScale;
    }
    renderCtx = effP;
    _jerseySwap = true;
    var out = jerseySVG(uid, view, forExport, effG, null, effP);
    _jerseySwap = false;
    renderCtx = prevCtx;
    state.template=sv.template; state.garment=sv.garment; state.c1=sv.c1; state.c2=sv.c2; state.c3=sv.c3; state.t=sv.t;
    state.font=sv.font; state.collar=sv.collar; state.sleeve=sv.sleeve;
    state.logoScale=sv.logoScale; state.logoBackScale=sv.logoBackScale; state.teamScale=sv.teamScale; state.teamBackScale=sv.teamBackScale; state.nameScale=sv.nameScale; state.numberScale=sv.numberScale; state.numberBackScale=sv.numberBackScale;
    return out;
  }
  var G = garmentOverride || state.garment;
  var GS = garmentShape(G);
  var _prevCtx = renderCtx;
  renderCtx = effP;
  var GP = garmentPath(G);
  var s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" '+(forExport?'width="1000" height="1000"':'')+' role="img" aria-label="Pratinjau '+esc(garmentName(G).toLowerCase())+' sisi '+(view==="front"?"depan":"belakang")+'">';
  s += fontFaceStyle();
  s += '<defs><clipPath id="jc'+uid+'"><path d="'+GP+'"/></clipPath>'
     + '<linearGradient id="sh'+uid+'" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#000" stop-opacity="0.16"/><stop offset="18%" stop-color="#000" stop-opacity="0"/><stop offset="82%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity="0.16"/></linearGradient></defs>';
  s += '<g clip-path="url(#jc'+uid+')">' + patternInner(uid)
     + '<rect x="30" y="20" width="340" height="350" fill="url(#sh'+uid+')"/>'
     + trimSVG(G)
     + '</g>';
  /* outline + collar */
  s += '<path d="'+GP+'" fill="none" stroke="rgba(0,0,0,0.35)" stroke-width="2"/>';
  s += collarSVG(view, G);
  /* ritsleting depan jaket */
  if(GS==="jaket" && view==="front"){
    var zip = '<line x1="200" y1="70" x2="200" y2="356" stroke="rgba(0,0,0,0.45)" stroke-width="3"/>';
    for(var zy=80; zy<=346; zy+=8){ zip += '<line x1="196" y1="'+zy+'" x2="204" y2="'+zy+'" stroke="rgba(255,255,255,0.35)" stroke-width="1.2"/>'; }
    zip += '<rect x="195.5" y="66" width="9" height="13" rx="2" fill="'+state.c3+'" stroke="rgba(0,0,0,0.4)"/>';
    s += zip;
  }
  /* brand mark — front only, on the back it would collide with the player name */
  if(view==="front"){
    s += '<text x="250" y="97" text-anchor="middle" font-family="Barlow Condensed, sans-serif" font-weight="700" font-size="9.5" letter-spacing="1.5" fill="'+state.t+'" stroke="rgba(0,0,0,0.55)" stroke-width="1.8" paint-order="stroke">KICKOFF</text>';
  }

  var isMain = (uid==="main");
  var tScale = state.teamScale, nScale = state.nameScale, numScale = state.numberScale;
  if(view==="front"){
    var scale = state.logoScale;
    var crestX = GS==="running" ? 164 : 152;
    if(state.logoPos==="crest"){
      var lw1 = Math.max(96, 64*scale);
      s += dragGroup("logo", crestSVG(crestX, 118, scale), isMain, [crestX-lw1/2, 118-lw1/2, lw1, lw1]);
      if(state.showNumber){
        var nw1 = Math.max(84, 62*numScale), nh1 = Math.max(64, 52*numScale);
        s += dragGroup("number", '<text x="248" y="140" text-anchor="middle" '+numberStyle()+' font-size="'+Math.round(30*numScale)+'">'+esc(state.number)+'</text>', isMain, [248-nw1/2, 140-nh1+14, nw1, nh1]);
      }
      if(state.showTeam && state.team.trim()){
        var teamFront = '<text x="200" y="212" text-anchor="middle" font-family="Barlow Condensed, sans-serif" font-weight="800" font-size="'+Math.round(31*tScale)+'" letter-spacing="2.5" fill="'+state.t+'"'+TEXT_SHADE+'>'+esc(state.team.toUpperCase())+'</text>'
          + '<rect x="'+(200-60*tScale)+'" y="226" width="'+(120*tScale)+'" height="4" fill="'+state.t+'" stroke="rgba(0,0,0,0.4)" stroke-width="0.8"/>';
        var tw1 = Math.min(320, Math.max(190, state.team.trim().length*17*tScale+36)), th1 = Math.max(64, 52*tScale);
        s += dragGroup("team", teamFront, isMain, [200-tw1/2, 212-th1+12, tw1, th1+22]);
      }
    } else {
      var lw2 = Math.max(130, 108*scale);
      s += dragGroup("logo", crestSVG(200, 168, scale*1.9), isMain, [200-lw2/2, 168-lw2/2, lw2, lw2]);
      if(state.showNumber){
        var nw2 = Math.max(84, 58*numScale), nh2 = Math.max(64, 48*numScale);
        s += dragGroup("number", '<text x="150" y="126" text-anchor="middle" '+numberStyle()+' font-size="'+Math.round(26*numScale)+'">'+esc(state.number)+'</text>', isMain, [150-nw2/2, 126-nh2+12, nw2, nh2]);
      }
      if(state.showTeam && state.team.trim()){
        var teamY2 = 168 + 52*scale + 34;
        var tw2 = Math.min(320, Math.max(190, state.team.trim().length*15*tScale+36)), th2 = Math.max(64, 48*tScale);
        s += dragGroup("team", '<text x="200" y="'+teamY2+'" text-anchor="middle" font-family="Barlow Condensed, sans-serif" font-weight="800" font-size="'+Math.round(27*tScale)+'" letter-spacing="2.5" fill="'+state.t+'"'+TEXT_SHADE+'>'+esc(state.team.toUpperCase())+'</text>', isMain, [200-tw2/2, teamY2-th2+10, tw2, th2+14]);
      }
    }
  } else {
    /* back */
    if(state.showLogo){
      var backLogoY = (GS==="basket"||GS==="running") ? 96 : 76;
      /* Logo belakang elemen SENDIRI (logoBack): posisi & ukurannya
         terpisah dari logo depan. Area sentuhnya dibatasi supaya tidak
         menutup / tertutup area nama punggung di bawahnya. */
      var bls = Math.max(54, 60 * state.logoBackScale);
      s += dragGroup("logoBack", crestSVG(200, backLogoY, 0.55 * state.logoBackScale), isMain, [200-bls/2, backLogoY-bls/2, bls, bls]);
    }
    if(state.showName && state.name.trim()){
      var bw1 = Math.min(330, Math.max(200, state.name.trim().length*19*nScale+40)), bh1 = Math.max(62, 50*nScale);
      s += dragGroup("name", '<text x="200" y="118" text-anchor="middle" font-family="Barlow Condensed, sans-serif" font-weight="700" font-size="'+Math.round(30*nScale)+'" letter-spacing="4" fill="'+state.t+'"'+TEXT_SHADE+'>'+esc(state.name.toUpperCase())+'</text>', isMain, [200-bw1/2, 118-bh1+28, bw1, bh1]);
    }
    if(state.showNumber){
      /* Nomor belakang elemen SENDIRI (numberBack): menggeser/memperbesar
         nomor kecil di depan tidak lagi ikut mengubah nomor besar ini. */
      var numBackScale = state.numberBackScale;
      var bw2 = Math.max(150, 165*numBackScale*backNumFactor(G)), bh2 = Math.max(110, 155*numBackScale*backNumFactor(G));
      s += dragGroup("numberBack", '<text x="200" y="272" text-anchor="middle" '+numberStyle()+' font-size="'+Math.round(138*numBackScale*backNumFactor(G))+'">'+esc(state.number)+'</text>', isMain, [200-bw2/2, 272-bh2+16, bw2, bh2]);
    }
    if(state.showTeam && state.team.trim()){
      /* Nama tim belakang elemen SENDIRI (teamBack): posisi & ukurannya
         terpisah dari nama tim depan — menggeser/memperbesar yang depan
         tidak lagi ikut mengubah yang belakang, begitu juga sebaliknya.
         Teksnya tetap sama (satu isian nama tim). */
      var tbScale = state.teamBackScale;
      var bw3 = Math.min(320, Math.max(190, state.team.trim().length*10*tbScale+36));
      s += dragGroup("teamBack", '<text x="200" y="316" text-anchor="middle" font-family="Barlow Condensed, sans-serif" font-weight="600" font-size="'+Math.round(14*tbScale)+'" letter-spacing="3.5" fill="'+state.t+'" stroke="rgba(0,0,0,0.55)" stroke-width="2" paint-order="stroke">'+esc(state.team.toUpperCase())+'</text>', isMain, [200-bw3/2, 316-42, bw3, 54]);
    }
  }
  s += '</svg>';
  renderCtx = _prevCtx;
  return s;
}

/* ============ RENDER ============ */
function updateSelInfo(){
  var info = $("selInfo");
  if(!info) return;
  if(!state.selectedEl){ info.hidden = true; info.innerHTML = ''; syncSizeUI(); return; }
  info.hidden = false;
  info.innerHTML = 'Terpilih: <b>'+esc(EL_LABEL[state.selectedEl]||state.selectedEl)+'</b> · ukuran '+Math.round(elScale(state.selectedEl)*100)+'%';
  syncSizeUI();
}
function attachLogoDrag(stage){
  if(!stage) return;
  var svg = stage.querySelector("svg");
  if(!svg) return;
  stage.querySelectorAll(".drag-el").forEach(function(el){
    var kind = el.getAttribute("data-el") || "logo";
    el.addEventListener("pointerdown", function(e){
      e.preventDefault();
      state.selectedEl = kind; updateSelInfo();
      stage.querySelectorAll(".drag-el").forEach(function(x){ x.classList.toggle("selected", x===el); });
      var rect = svg.getBoundingClientRect();
      var k = 400 / Math.max(rect.width, 1);
      var sx = e.clientX, sy = e.clientY;
      var start = elOffset(kind), bx = start[0], by = start[1];
      var pid = e.pointerId;
      /* Listen on the window, not the SVG node: on touch screens the finger
         quickly leaves the small element and SVG pointer capture is
         unreliable in mobile webviews — window listeners keep the drag
         alive until the finger/mouse is released anywhere. */
      function mv(ev){
        if(ev.pointerId !== undefined && pid !== undefined && ev.pointerId !== pid) return;
        if(ev.cancelable) ev.preventDefault();
        var ndx = Math.max(-125, Math.min(125, Math.round(bx + (ev.clientX - sx) * k)));
        var ndy = Math.max(-90, Math.min(165, Math.round(by + (ev.clientY - sy) * k)));
        setElOffset(kind, ndx, ndy);
        /* gerakkan elemen yang sama di pratinjau kecil DAN pratinjau besar sekaligus */
        document.querySelectorAll('#jerseyStage .drag-el[data-el="'+kind+'"], #zoomStage .drag-el[data-el="'+kind+'"]').forEach(function(x){ x.setAttribute("transform", "translate(" + ndx + " " + ndy + ")"); });
        updateSelInfo();
      }
      function up(){
        window.removeEventListener("pointermove", mv);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", up);
      }
      window.addEventListener("pointermove", mv, {passive:false});
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", up);
    });
    el.addEventListener("focus", function(){ state.selectedEl = kind; updateSelInfo(); });
    el.addEventListener("keydown", function(e){
      var step = e.shiftKey ? 10 : 2, used = true;
      var cur = elOffset(kind), dx = cur[0], dy = cur[1];
      if(e.key==="ArrowLeft") dx = Math.max(-125, dx - step);
      else if(e.key==="ArrowRight") dx = Math.min(125, dx + step);
      else if(e.key==="ArrowUp") dy = Math.max(-90, dy - step);
      else if(e.key==="ArrowDown") dy = Math.min(165, dy + step);
      else used = false;
      if(used){
        e.preventDefault(); setElOffset(kind, dx, dy);
        document.querySelectorAll('#jerseyStage .drag-el[data-el="'+kind+'"], #zoomStage .drag-el[data-el="'+kind+'"]').forEach(function(x){ x.setAttribute("transform", "translate(" + dx + " " + dy + ")"); });
        state.selectedEl = kind; updateSelInfo();
      }
    });
  });
}

function renderPreview(){
  maybeForkSavedDesign();
  /* Pilihan item hanya berlaku di sisinya sendiri: pindah depan<->belakang
     melepas pilihan, supaya A-/A+ tidak mengubah item di sisi sebelah
     yang sedang tidak terlihat. */
  if(state.selectedEl && EL_SIDE[state.selectedEl]!==state.view) state.selectedEl = "";
  var EG = effectiveGarment();
  var ET = effectiveTemplate();
  $("jerseyStage").innerHTML = jerseySVG("main", state.view, false, EG, ET);
  attachLogoDrag($("jerseyStage"));
  applyZoom();
  updateSelInfo();
  var lbl = $("stageLbl");
  if(lbl) lbl.textContent = "Pratinjau · " + activeDesignLabel();
  $("btnFront").setAttribute("aria-pressed", state.view==="front");
  $("btnBack").setAttribute("aria-pressed", state.view==="back");
}
function tplName(){ for(var i=0;i<TEMPLATES.length;i++) if(TEMPLATES[i].id===state.template) return TEMPLATES[i].name; return ""; }

function effectiveQty(){ return state.roster.length ? state.roster.length : 1; }
function discRate(q){ return q>=24 ? 0.15 : (q>=12 ? 0.10 : 0); }

function rosterSubtotal(){
  return state.roster.reduce(function(sum,p){ return sum + priceForPlayer(p); }, 0);
}
function renderSummary(){
  maybeForkSavedDesign();
  var q = effectiveQty();
  var hasRoster = state.roster.length > 0;
  var sub = hasRoster ? rosterSubtotal() : priceForGarment();
  var rate = discRate(q), disc = sub*rate, total = sub-disc;
  /* Ringkasan ringkas: desain yang dipakai + jumlah. */
  var lines = "";
  usedDesigns().forEach(function(d){
    var n = designPlayerCount(d.id);
    lines += '<div><span>'+esc(designLabelById(d.id))+(hasRoster ? ' · '+n+' pemain' : '')+'</span>'
      + '<b style="text-align:right;max-width:68%">'+esc(designSpec(d))+'</b></div>';
  });
  if(state.notes && state.notes.trim()) lines += '<div><span>Keterangan</span><b style="text-align:right;max-width:64%">'+esc(state.notes.trim())+'</b></div>';
  lines += '<div><span>Jumlah</span><b>'+q+' pcs</b></div>';
  if(rate>0) lines += '<div><span>Diskon tim '+(rate*100)+'%</span><b>− '+rp(disc)+'</b></div>';
  $("sumLines").innerHTML = lines;
  $("sumTotal").textContent = rp(total);
  /* tagihan ringkas di Langkah 3 — angka yang sama persis dengan ringkasan
     & dengan Excel: jumlah, subtotal, diskon tim, total bayar */
  var bq = $("billQty"), bs = $("billSub"), bd = $("billDisc"), bdr = $("billDiscRow"), bdl = $("billDiscLabel"), bt = $("billTotal");
  if(bq && bs && bt){
    bq.textContent = q + " pcs";
    bs.textContent = rp(sub);
    if(bdr) bdr.hidden = !(rate > 0);
    if(bdl && rate > 0) bdl.textContent = "Diskon tim " + (rate*100) + "%";
    if(bd) bd.textContent = "− " + rp(disc);
    bt.textContent = rp(total);
  }
}

function dupNums(){
  var seen = {}, dups = {};
  state.roster.forEach(function(p){ if(seen[p.num]) dups[p.num] = true; seen[p.num] = true; });
  return dups;
}
function sizeOptions(sel){
  return SIZES.map(function(sz){ return '<option value="'+sz+'"'+(sz===sel?' selected':'')+'>'+sz+'</option>'; }).join("");
}
function designOptions(selId){
  return designs.map(function(d, i){
    return '<option value="'+d.id+'"'+(d.id===selId?' selected':'')+'>Desain '+(i+1)+'</option>';
  }).join("");
}
function extraOptions(designId, sel){
  var d = designDataById(designId);
  var html = '<option value=""'+(!sel?' selected':'')+'>—</option>';
  EXTRAS.forEach(function(ex){
    if(!ex.active && ex.id!==sel) return;
    if(ex.id==="lengan-panjang"){
      if(!extraApplies(d) || !SLEEVE.active) return;
      var label = d.sleeve==="panjang" ? sleeveName() : sleeveName() + " +" + shortRp(sleevePrice());
      html += '<option value="lengan-panjang"'+(sel==="lengan-panjang"?' selected':'')+'>'+esc(label)+'</option>';
    } else {
      var lbl = ex.name + (ex.price>0 ? " +" + shortRp(ex.price) : " · Gratis");
      html += '<option value="'+esc(ex.id)+'"'+(sel===ex.id?' selected':'')+'>'+esc(lbl)+'</option>';
    }
  });
  return html;
}

/* Chip desain di Langkah 1: Desain 1, Desain 2, … + tombol tambah.
   Tombol Hapus hanya muncul kalau desainnya lebih dari satu. */
function renderDesignBar(){
  var bar = $("designBar"); if(!bar) return;
  var html = "";
  designs.forEach(function(d, i){
    html += '<button type="button" class="design-chip" data-design-idx="'+i+'" aria-pressed="'+(i===activeDesignIdx)+'">Desain '+(i+1)+'</button>';
  });
  html += '<button type="button" class="design-add" id="btnAddDesign">+ Desain Baru</button>';
  if(designs.length > 1) html += '<button type="button" class="design-del" id="btnDelDesign">Hapus desain ini</button>';
  bar.innerHTML = html;
  bar.querySelectorAll("[data-design-idx]").forEach(function(b){
    b.addEventListener("click", function(){ switchDesign(+b.getAttribute("data-design-idx")); });
  });
  var add = $("btnAddDesign");
  if(add) add.addEventListener("click", addDesign);
  var del = $("btnDelDesign");
  if(del) del.addEventListener("click", deleteDesign);
}
function setToggleUI(btnId, wrapId, on){
  var btn = $(btnId); if(!btn) return;
  btn.setAttribute("aria-pressed", on);
  if(btn.childNodes[0]) btn.childNodes[0].textContent = on ? "Tampil " : "Sembunyi ";
  var wrap = wrapId ? $(wrapId) : null;
  if(wrap) wrap.classList.toggle("field-off", !on);
}
/* Samakan semua kontrol dengan desain aktif (setelah pindah desain). */
function syncDesignUI(){
  var team = $("inTeam"); if(team) team.value = state.team;
  setToggleUI("toggleTeam", "wrapTeam", state.showTeam);
  setToggleUI("toggleName", null, state.showName);
  setToggleUI("toggleNumber", null, state.showNumber);
  setToggleUI("toggleLogo", "wrapLogo", state.showLogo);
  var prev = $("logoPreview");
  if(prev){
    if(state.logoImg){
      $("logoThumb").src = state.logoImg;
      $("logoName").textContent = state.logoName || "logo";
      prev.classList.add("show");
    } else prev.classList.remove("show");
  }
  syncSeg("garmentSeg", "data-garment", state.garment);
  syncSeg("fontSeg", "data-font", state.font);
  syncSeg("collarSeg", "data-collar", state.collar);
  syncSeg("sleeveSeg", "data-sleeve", state.sleeve);
  syncExtraUI();
}
function switchDesign(idx){
  if(!designs[idx]) return;
  if(idx===activeDesignIdx){
    /* Klik chip desain aktif yang sudah di-Oke = buka lagi untuk diedit. */
    if(designs[idx]._saved){
      delete designs[idx]._saved;
      toast(activeDesignLabel() + " dibuka lagi — perubahan mengubah " + activeDesignLabel() + ".");
    }
    return;
  }
  maybeForkSavedDesign();
  saveActiveDesign();
  activeDesignIdx = idx;
  /* Pindah lewat chip secara sengaja membuka desain itu untuk diedit,
     jadi kunci "sudah di-Oke" dilepas; tanpa klik chip, perubahan
     sesudah Oke tetap jadi desain berikutnya. */
  var reopened = !!designs[idx]._saved;
  if(reopened) delete designs[idx]._saved;
  applyDesignToState(designs[idx]);
  state.selectedEl = "";
  state.activePlayer = -1;
  syncDesignUI();
  renderAll();
  if(reopened) toast(activeDesignLabel() + " dibuka lagi — perubahan mengubah " + activeDesignLabel() + ".");
}
/* Desain baru menyalin desain aktif — tinggal ubah yang beda. */
function addDesign(){
  maybeForkSavedDesign();
  saveActiveDesign();
  var copy = snapshotDesign(++_designSeq);
  designs.push(copy);
  activeDesignIdx = designs.length - 1;
  state.selectedEl = "";
  state.activePlayer = -1;
  syncDesignUI();
  renderAll();
  toast(activeDesignLabel() + " dibuat — ubah seperlunya.");
}
function deleteDesign(){
  if(designs.length <= 1) return;
  var gone = designs[activeDesignIdx];
  var label = activeDesignLabel();
  designs.splice(activeDesignIdx, 1);
  var moved = 0;
  state.roster.forEach(function(p){
    if(p.designId===gone.id){ p.designId = designs[0].id; moved++; }
  });
  if(activeDesignIdx >= designs.length) activeDesignIdx = designs.length - 1;
  applyDesignToState(designs[activeDesignIdx]);
  state.selectedEl = "";
  state.activePlayer = -1;
  syncDesignUI();
  renderAll();
  toast(label + " dihapus" + (moved ? " — pemainnya pindah ke Desain 1." : "."));
}
/* Klik nomor baris: pratinjau pindah ke desain pemain itu. */
function loadPlayer(i){
  maybeForkSavedDesign();
  var pl = state.roster[i]; if(!pl) return;
  var idx = designIndexById(pl.designId);
  if(idx>=0 && idx!==activeDesignIdx){
    saveActiveDesign();
    activeDesignIdx = idx;
    applyDesignToState(designs[idx]);
    syncDesignUI();
  }
  state.activePlayer = i;
  state.name = pl.name; state.number = pl.num; state.size = pl.size;
  state.view = "back"; renderAll();
  toast(pl.name.toUpperCase() + " #" + pl.num + " · " + designLabelById(pl.designId) + ".");
}
var _clearDraft = false;
function commitDraft(){
  var dn = $("dName"), du = $("dNum"), ds = $("dSize"), dd = $("dDesign"), dx = $("dExtra");
  if(!dn || !du) return;
  var name = dn.value.trim();
  var num = parseInt(du.value, 10);
  if(!name){ toast("Isi nama pemain di baris kosong dulu ya."); dn.focus(); return; }
  if(isNaN(num) || num < 1 || num > 99){ toast("Nomor harus antara 1–99."); du.focus(); return; }
  if(state.roster.some(function(pl){ return pl.num === num; })){ toast("Nomor " + num + " sudah dipakai pemain lain."); du.focus(); return; }
  state.roster.push({
    name: name.toUpperCase(), num: num, size: ds ? ds.value : "M",
    designId: dd ? +dd.value : activeDesign().id,
    tambahan: dx ? dx.value : ""
  });
  _clearDraft = true;
  loadPlayer(state.roster.length - 1);
  var nd = $("dName"); if(nd) nd.focus();
  toast(name.toUpperCase() + " #" + num + " ditambahkan.");
}
/* Perbarui harga (+ pilihan tambahan) satu baris tanpa menggambar ulang
   tabel, supaya ketikan di baris kosong tidak hilang. */
function refreshRow(i){
  var body = $("sheetBody"); if(!body) return;
  var row = body.children[i]; if(!row) return;
  var pl = state.roster[i]; if(!pl) return;
  var extra = row.querySelector(".cell-extra");
  if(extra){
    extra.innerHTML = extraOptions(pl.designId, pl.tambahan);
    extra.value = (pl.tambahan==="lengan-panjang" && !extraApplies(designDataById(pl.designId))) ? "" : (pl.tambahan || "");
  }
  var price = row.querySelector(".price-cell");
  if(price) price.textContent = rp(priceForPlayer(pl));
}
function renderSheet(){
  maybeForkSavedDesign();
  var body = $("sheetBody"); if(!body) return;
  /* Simpan ketikan baris kosong supaya tidak hilang saat tabel digambar ulang. */
  var draft = null;
  if(!_clearDraft && $("dName")){
    draft = {name:$("dName").value, num:$("dNum") ? $("dNum").value : "",
      size:$("dSize") ? $("dSize").value : "M",
      designId:$("dDesign") ? +$("dDesign").value : activeDesign().id,
      tambahan:$("dExtra") ? $("dExtra").value : ""};
    if(designIndexById(draft.designId)<0) draft.designId = activeDesign().id;
    /* Baris kosong yang belum diisi mengikuti desain aktif. */
    if(!draft.name.trim() && !draft.num.trim()) draft.designId = activeDesign().id;
  }
  _clearDraft = false;
  if(!draft) draft = {name:"", num:"", size:"M", designId:activeDesign().id, tambahan:""};
  var dups = dupNums(), html = "";
  state.roster.forEach(function(pl, i){
    html += '<tr class="'+(i===state.activePlayer?'active':'')+'">'
      + '<td class="c-no"><button type="button" class="rowload" data-load="'+i+'" title="Lihat di pratinjau" aria-label="Lihat '+esc(pl.name)+' di pratinjau">'+(i+1)+'</button></td>'
      + '<td class="c-name"><input type="text" class="cell cell-name" data-i="'+i+'" maxlength="14" value="'+esc(pl.name)+'" autocomplete="off" aria-label="Nama baris '+(i+1)+'" /></td>'
      + '<td class="c-num"><input type="text" class="cell cell-num'+(dups[pl.num]?' invalid':'')+'" data-i="'+i+'" inputmode="numeric" maxlength="2" value="'+esc(pl.num)+'" aria-label="Nomor baris '+(i+1)+'" /></td>'
      + '<td class="c-size"><select class="cell cell-size" data-i="'+i+'" aria-label="UK baris '+(i+1)+'">'+sizeOptions(pl.size)+'</select></td>'
      + '<td class="c-design"><select class="cell cell-design" data-i="'+i+'" aria-label="Desain baris '+(i+1)+'">'+designOptions(pl.designId)+'</select></td>'
      + '<td class="c-extra"><select class="cell cell-extra" data-i="'+i+'" aria-label="Tambahan baris '+(i+1)+'">'+extraOptions(pl.designId, pl.tambahan)+'</select></td>'
      + '<td class="c-price"><span class="price-cell">'+rp(priceForPlayer(pl))+'</span></td>'
      + '<td class="c-act"><button type="button" class="icon-btn" data-del="'+i+'" aria-label="Hapus baris '+(i+1)+'">×</button></td></tr>';
  });
  html += '<tr class="draft">'
    + '<td class="c-no"><span class="draft-plus">+</span></td>'
    + '<td class="c-name"><input type="text" id="dName" class="cell" maxlength="14" placeholder="Nama…" value="'+esc(draft.name)+'" autocomplete="off" aria-label="Nama pemain baru" /></td>'
    + '<td class="c-num"><input type="text" id="dNum" class="cell" inputmode="numeric" maxlength="2" placeholder="No" value="'+esc(draft.num)+'" aria-label="Nomor pemain baru" /></td>'
    + '<td class="c-size"><select id="dSize" class="cell" aria-label="UK pemain baru">'+sizeOptions(draft.size)+'</select></td>'
    + '<td class="c-design"><select id="dDesign" class="cell" aria-label="Desain pemain baru">'+designOptions(draft.designId)+'</select></td>'
    + '<td class="c-extra"><select id="dExtra" class="cell" aria-label="Tambahan pemain baru">'+extraOptions(draft.designId, draft.tambahan)+'</select></td>'
    + '<td class="c-price"><span class="price-cell" id="dPrice">'+rp(priceForDesign(designDataById(draft.designId), draft.tambahan))+'</span></td>'
    + '<td class="c-act"><button type="button" class="icon-btn add" id="btnDraftAdd" aria-label="Tambahkan pemain dari baris ini">✓</button></td></tr>';
  body.innerHTML = html;

  body.querySelectorAll("[data-load]").forEach(function(b){
    b.addEventListener("click", function(){ loadPlayer(+b.getAttribute("data-load")); });
  });
  body.querySelectorAll("[data-del]").forEach(function(b){
    b.addEventListener("click", function(){
      var i = +b.getAttribute("data-del");
      state.roster.splice(i, 1);
      if(state.activePlayer===i) state.activePlayer = -1; else if(state.activePlayer > i) state.activePlayer--;
      renderAll();
    });
  });
  body.querySelectorAll(".cell-name").forEach(function(inp){
    inp.addEventListener("input", function(){
      var i = +inp.getAttribute("data-i");
      state.roster[i].name = inp.value.toUpperCase();
      if(i === state.activePlayer){ state.name = state.roster[i].name; renderPreview(); }
    });
    inp.addEventListener("change", function(){ renderSheet(); });
  });
  body.querySelectorAll(".cell-num").forEach(function(inp){
    inp.addEventListener("input", function(){
      var i = +inp.getAttribute("data-i");
      var v = parseInt(inp.value, 10);
      state.roster[i].num = isNaN(v) ? 0 : v;
      var d = dupNums();
      inp.classList.toggle("invalid", isNaN(v) || v < 1 || v > 99 || !!d[state.roster[i].num]);
      if(i === state.activePlayer){ state.number = state.roster[i].num; renderPreview(); }
    });
    inp.addEventListener("change", function(){ renderSheet(); });
  });
  body.querySelectorAll(".cell-size").forEach(function(sel){
    sel.addEventListener("change", function(){
      var i = +sel.getAttribute("data-i");
      state.roster[i].size = sel.value;
      if(i === state.activePlayer) state.size = sel.value;
    });
  });
  body.querySelectorAll(".cell-design").forEach(function(sel){
    sel.addEventListener("change", function(){
      var i = +sel.getAttribute("data-i");
      state.roster[i].designId = +sel.value;
      if(i === state.activePlayer){ loadPlayer(i); return; }
      refreshRow(i); renderSummary();
    });
  });
  body.querySelectorAll(".cell-extra").forEach(function(sel){
    sel.addEventListener("change", function(){
      var i = +sel.getAttribute("data-i");
      state.roster[i].tambahan = sel.value;
      refreshRow(i); renderSummary();
      if(i === state.activePlayer) renderPreview();
    });
  });
  var addBtn = $("btnDraftAdd");
  if(addBtn) addBtn.addEventListener("click", commitDraft);
  ["dName", "dNum"].forEach(function(id){
    var el = $(id);
    if(el) el.addEventListener("keydown", function(e){ if(e.key === "Enter"){ e.preventDefault(); commitDraft(); } });
  });
  var dDesign = $("dDesign"), dExtra = $("dExtra");
  function refreshDraft(){
    if(!dDesign || !dExtra) return;
    var keep = dExtra.value;
    dExtra.innerHTML = extraOptions(+dDesign.value, keep);
    dExtra.value = (keep==="lengan-panjang" && !extraApplies(designDataById(+dDesign.value))) ? "" : keep;
    var dp = $("dPrice");
    if(dp) dp.textContent = rp(priceForDesign(designDataById(+dDesign.value), dExtra.value));
  }
  if(dDesign) dDesign.addEventListener("change", refreshDraft);
  if(dExtra) dExtra.addEventListener("change", refreshDraft);
  renderSheetCount();
}
function renderSheetCount(){
  var cnt = $("sheetCount");
  if(!cnt) return;
  if(!state.roster.length){
    cnt.innerHTML = '<p class="hint" style="margin-top:10px">Ukuran (lebar dada): S 48 · M 50 · L 52 · XL 54 · XXL 56 cm.</p>';
    return;
  }
  cnt.innerHTML = '<p class="hint" style="margin-top:10px"><b>'+state.roster.length+' pemain</b></p>';
}

function renderAll(){
  renderDesignBar();
  renderTplGrid();
  renderGarmentSeg();
  renderCollarSeg(); renderFontSeg(); renderSleeveSeg();
  syncSeg("garmentSeg","data-garment", state.garment);
  syncSeg("fontSeg","data-font", state.font);
  syncSeg("collarSeg","data-collar", state.collar);
  syncSeg("sleeveSeg","data-sleeve", state.sleeve);
  renderPreview(); renderSummary(); renderSheet();
}

/* ============ TEMPLATE GRID ============ */
function renderTplGrid(){
  var g = $("tplGrid"); var html="";
  var saved = state.template;
  /* Sorotan mengikuti template desain yang sedang dibuat. */
  var eff = effectiveTemplate();
  var sc = {c1:state.c1, c2:state.c2, c3:state.c3, t:state.t};
  var savedSleeve = state.sleeve, savedPlayer = state.activePlayer;
  /* Thumbnail template selalu desain default-nya: jenis pakaian
     pertama (Baju Bola) lengan pendek, apa pun yang sedang dipilih. */
  state.sleeve = "pendek"; state.activePlayer = -1;
  TEMPLATES.forEach(function(t){
    if(!t.active && t.id!==eff) return;
    state.template = t.id; applyTplColors();
    var kid = defaultGarmentOfTemplate(t.id);
    html += '<button type="button" class="tpl" data-tpl="'+esc(t.id)+'" aria-pressed="'+(t.id===eff)+'">'
      + jerseySVG("th"+t.id, "front", false, kid ? kid.id : state.garment)
      + '<span>'+esc(t.name)+'</span><small>'+esc(t.desc)+'</small></button>';
  });
  state.template = saved;
  state.sleeve = savedSleeve; state.activePlayer = savedPlayer;
  state.c1 = sc.c1; state.c2 = sc.c2; state.c3 = sc.c3; state.t = sc.t;
  g.innerHTML = html;
  g.querySelectorAll("[data-tpl]").forEach(function(b){
    b.addEventListener("click", function(){
      var id = b.getAttribute("data-tpl");
      state.template = id;
      /* Memilih template memakai desain default-nya: jenis pakaian
         pertama template itu, yaitu Baju Bola (atau child pertamanya
         kalau template itu tidak punya Baju Bola). */
      var def = defaultGarmentOfTemplate(id);
      if(def) state.garment = def.id;
      fixGarmentRelation(state);
      applyTplColors();
      g.querySelectorAll("[data-tpl]").forEach(function(x){ x.setAttribute("aria-pressed", x===b); });
      renderGarmentSeg(); syncExtraUI();
      renderPreview(); renderSummary(); renderSheet();
      toast("Template: " + tplName() + " · " + garmentName() + ".");
    });
  });
}

/* ============ SEGMENTS ============ */
function segWire(id, attr, cb){
  var box = $(id);
  box.querySelectorAll("button").forEach(function(b){
    b.addEventListener("click", function(){
      box.querySelectorAll("button").forEach(function(x){ x.setAttribute("aria-pressed", x===b); });
      cb(b.getAttribute(attr));
    });
  });
}
function syncSeg(id, attr, val){
  $(id).querySelectorAll("button").forEach(function(b){ b.setAttribute("aria-pressed", b.getAttribute(attr)===String(val)); });
}
/* Pilihan jenis pakaian/kerah/font/lengan digambar dari katalog admin —
   item nonaktif tidak ditawarkan, kecuali yang sedang dipakai desain aktif.
   Jenis pakaian hanya child dari template yang sedang dipilih. */
function renderGarmentSeg(){
  var box = $("garmentSeg"); if(!box) return;
  fixGarmentRelation(state);
  var hint = $("garmentHint");
  if(hint) hint.textContent = "Jenis pakaian mengikuti template " + tplName() + ".";
  box.innerHTML = garmentsOfTemplate(state.template).filter(function(g){ return g.active || g.id===state.garment; }).map(function(g){
    var add = Math.max(0, +g.add || 0);
    return '<button type="button" data-garment="'+esc(g.id)+'" aria-pressed="'+(g.id===state.garment)+'">'
      + (g.img ? '<img class="seg-thumb" src="'+esc(g.img)+'" alt="" />' : '') + esc(g.name)
      + (add>0 ? '<small>+' + shortRp(add) + '/pcs</small>' : '') + '</button>';
  }).join("");
  box.querySelectorAll("button").forEach(function(b){
    b.addEventListener("click", function(){
      setGarment(b.getAttribute("data-garment"));
      var add = garmentAdd();
      toast("Jenis pakaian: " + garmentName() + (add>0 ? " · +" + rp(add) + "/pcs." : "."));
    });
  });
}
function renderCollarSeg(){
  var box = $("collarSeg"); if(!box) return;
  box.innerHTML = COLLARS.filter(function(c){ return c.active || c.id===state.collar; }).map(function(c){
    return '<button type="button" data-collar="'+esc(c.id)+'" aria-pressed="'+(c.id===state.collar)+'">'
      + (c.img ? '<img class="seg-thumb" src="'+esc(c.img)+'" alt="" />' : '') + esc(c.name) + '</button>';
  }).join("");
  box.querySelectorAll("button").forEach(function(b){
    b.addEventListener("click", function(){
      state.collar = b.getAttribute("data-collar");
      syncSeg("collarSeg","data-collar", state.collar);
      renderPreview(); renderSummary();
    });
  });
}
function renderFontSeg(){
  var box = $("fontSeg"); if(!box) return;
  box.innerHTML = FONTS.filter(function(f){ return f.active || f.id===state.font; }).map(function(f){
    return '<button type="button" data-font="'+esc(f.id)+'" aria-pressed="'+(f.id===state.font)+'" style="font-family:\''+esc(String(f.family).replace(/'/g,""))+'\',sans-serif">'+esc(f.name)+'</button>';
  }).join("");
  box.querySelectorAll("button").forEach(function(b){
    b.addEventListener("click", function(){
      state.font = b.getAttribute("data-font");
      syncSeg("fontSeg","data-font", state.font);
      renderPreview(); renderSummary();
    });
  });
}
function renderSleeveSeg(){
  var box = $("sleeveSeg"); if(!box) return;
  var html = '<button type="button" data-sleeve="pendek" aria-pressed="'+(state.sleeve==="pendek")+'">Pendek</button>';
  if(SLEEVE.active){
    html += '<button type="button" data-sleeve="panjang" aria-pressed="'+(state.sleeve==="panjang")+'">'
      + (SLEEVE.img ? '<img class="seg-thumb" src="'+esc(SLEEVE.img)+'" alt="" />' : '')
      + 'Panjang · +'+shortRp(sleevePrice())+'/pcs</button>';
  }
  box.innerHTML = html;
  box.querySelectorAll("button").forEach(function(b){
    b.addEventListener("click", function(){
      var v = b.getAttribute("data-sleeve");
      state.sleeve = v;
      syncSeg("sleeveSeg","data-sleeve", state.sleeve);
      renderTplGrid(); renderPreview(); renderSummary(); renderSheet();
      toast(v==="panjang" ? "Lengan panjang dipilih — +"+rp(sleevePrice())+"/pcs." : "Lengan pendek (bawaan) dipilih.");
    });
  });
  syncExtraUI();
}

/* ============ EVENTS ============ */
$("btnFront").addEventListener("click", function(){ state.view="front"; renderPreview(); });
$("btnBack").addEventListener("click", function(){ state.view="back"; renderPreview(); });

/* ============ PRATINJAU BESAR (ZOOM) — area geser luas untuk jari ============ */
function renderZoom(){
  var zs = $("zoomStage"); if(!zs) return;
  zs.innerHTML = jerseySVG("zoom", state.view, false, effectiveGarment(), effectiveTemplate());
  attachLogoDrag(zs);
  applyZoom();
  syncSizeUI();
  $("zoomFront").setAttribute("aria-pressed", state.view==="front");
  $("zoomBack").setAttribute("aria-pressed", state.view==="back");
}
function openZoom(){
  renderZoom();
  $("zoomOverlay").classList.add("open");
  document.body.style.overflow = "hidden";
  var c = $("btnZoomClose"); if(c) c.focus();
  toast("Pratinjau besar — seret elemennya di sini.");
}
function closeZoom(){
  $("zoomOverlay").classList.remove("open");
  document.body.style.overflow = "";
  renderPreview();
  var b = $("btnZoom"); if(b) b.focus();
}
$("btnZoom").addEventListener("click", openZoom);
$("btnZoomClose").addEventListener("click", closeZoom);
$("zoomFront").addEventListener("click", function(){ state.view="front"; renderPreview(); renderZoom(); });
$("zoomBack").addEventListener("click", function(){ state.view="back"; renderPreview(); renderZoom(); });
document.addEventListener("keydown", function(e){
  if(e.key!=="Escape") return;
  if($("zoomOverlay").classList.contains("open")){ closeZoom(); return; }
  /* Esc di pratinjau kecil = lepas pilihan item (ikon ukuran ikut hilang) */
  if(state.selectedEl){
    state.selectedEl = "";
    document.querySelectorAll(".drag-el.selected").forEach(function(x){ x.classList.remove("selected"); });
    updateSelInfo();
  }
});
$("inTeam").addEventListener("input", function(e){ state.team = e.target.value; if(state.team.trim() && !state.showTeam){ /* typing re-enables implicitly? keep toggle as-is */ } renderPreview(); renderSummary(); });

/* zoom in / out pratinjau — tombol ikon & Ctrl+roda mouse, tersinkron
   antara pratinjau kecil dan pratinjau besar */
function wireZoom(outId, inId, fitId){
  var o=$(outId), i=$(inId), f=$(fitId);
  if(o) o.addEventListener("click", function(){ setZoom(state.previewZoom-0.25); });
  if(i) i.addEventListener("click", function(){ setZoom(state.previewZoom+0.25); });
  if(f) f.addEventListener("click", function(){ setZoom(1); toast("Zoom pratinjau kembali 100%."); });
}
wireZoom("btnZoomOut","btnZoomIn","btnZoomFit");
wireZoom("btnZoomOutL","btnZoomInL","btnZoomFitL");
["jerseyStage","zoomStage"].forEach(function(id){
  var st=$(id); if(!st) return;
  st.addEventListener("wheel", function(e){
    if(!(e.ctrlKey||e.metaKey)) return;
    e.preventDefault();
    setZoom(state.previewZoom + (e.deltaY<0 ? 0.1 : -0.1));
  }, {passive:false});
  /* Lepas pilihan: tekan area kosong jersey (bukan item) -> pilihan item
     dibatalkan, bingkai merah hilang, dan ikon perkecil / perbesar item
     ikut hilang dari pratinjau. */
  st.addEventListener("pointerdown", function(e){
    if(e.target && e.target.closest && e.target.closest(".drag-el")) return;
    if(!state.selectedEl) return;
    state.selectedEl = "";
    document.querySelectorAll(".drag-el.selected").forEach(function(x){ x.classList.remove("selected"); });
    updateSelInfo();
  });
});

/* ikon perkecil / perbesar di pratinjau: atur ukuran elemen yang dipilih */
function stepSelectedSize(d){
  if(!state.selectedEl){ toast("Klik dulu elemennya di jersey (logo / nama tim / nama / nomor), baru atur ukurannya."); return; }
  setElScale(state.selectedEl, elScale(state.selectedEl)+d);
  renderPreview();
  if($("zoomOverlay").classList.contains("open")) renderZoom();
  renderSummary();
  updateSelInfo();
}
var bsd=$("btnSizeDown"); if(bsd) bsd.addEventListener("click", function(){ stepSelectedSize(-0.1); });
var bsu=$("btnSizeUp"); if(bsu) bsu.addEventListener("click", function(){ stepSelectedSize(0.1); });
var bsdL=$("btnSizeDownL"); if(bsdL) bsdL.addEventListener("click", function(){ stepSelectedSize(-0.1); });
var bsuL=$("btnSizeUpL"); if(bsuL) bsuL.addEventListener("click", function(){ stepSelectedSize(0.1); });
$("inNotes").addEventListener("input", function(e){
  state.notes = e.target.value;
  var nc = $("notesCount"); if(nc) nc.textContent = state.notes.length;
  renderSummary();
});

/* jenis pakaian — pemilih sederhana di langkah yang sama dengan template */
function syncExtraUI(){
  var cb = $("collarBlock");
  if(cb) cb.style.display = hasCollar() ? "" : "none";
  var na = $("collarNA");
  if(na) na.style.display = hasCollar() ? "none" : "";
  var applicable = hasCollar(state.garment);
  var sb = $("sleeveBlock");
  if(sb) sb.style.display = SLEEVE.active ? "" : "none";
  var ss = $("sleeveSeg");
  if(ss) ss.querySelectorAll("button").forEach(function(b){ b.disabled = !applicable; });
  var hint = $("sleeveHint");
  if(hint){
    var gs = garmentShape(state.garment);
    if(gs==="jaket") hint.textContent = garmentName() + " sudah berlengan panjang.";
    else if(gs==="basket" || gs==="running") hint.textContent = garmentName() + " tanpa lengan.";
    else hint.textContent = sleeveName() + " +" + rp(sleevePrice()) + "/pcs.";
  }
}
function setGarment(v){
  state.garment = v;
  syncSeg("garmentSeg","data-garment", state.garment);
  syncExtraUI();
  renderTplGrid(); renderPreview(); renderSummary(); renderSheet();
}

/* optional toggles */
function wireToggle(btnId, wrapId, key, label){
  var btn = $(btnId); if(!btn) return;
  btn.addEventListener("click", function(){
    state[key] = !state[key];
    btn.setAttribute("aria-pressed", state[key]);
    btn.childNodes[0].textContent = state[key] ? "Tampil " : "Sembunyi ";
    var wrap = wrapId ? $(wrapId) : null;
    if(wrap) wrap.classList.toggle("field-off", !state[key]);
    renderPreview(); renderSummary();
    toast(label + (state[key] ? " ditampilkan." : " disembunyikan."));
  });
}
wireToggle("toggleTeam","wrapTeam","showTeam","Nama tim");
wireToggle("toggleName",null,"showName","Nama punggung");
wireToggle("toggleNumber",null,"showNumber","Nomor");
wireToggle("toggleLogo","wrapLogo","showLogo","Logo");

/* logo upload */
var fileInput = $("fileLogo"), drop = $("dropZone");
$("btnPickLogo").addEventListener("click", function(){ fileInput.click(); });
fileInput.addEventListener("change", function(){ if(fileInput.files && fileInput.files[0]) loadLogo(fileInput.files[0]); });
["dragenter","dragover"].forEach(function(ev){ drop.addEventListener(ev, function(e){ e.preventDefault(); drop.classList.add("drag"); }); });
["dragleave","drop"].forEach(function(ev){ drop.addEventListener(ev, function(e){ e.preventDefault(); drop.classList.remove("drag"); }); });
drop.addEventListener("drop", function(e){ var f = e.dataTransfer.files && e.dataTransfer.files[0]; if(f) loadLogo(f); });
function loadLogo(file){
  if(["image/png","image/jpeg","image/webp","image/gif","image/svg+xml"].indexOf(file.type) < 0){
    toast("Berkas logo harus PNG/JPG/WebP/GIF/SVG."); return;
  }
  if(file.size > 8 * 1024 * 1024){ toast("Logo terlalu besar (maks. 8 MB)."); return; }
  var reader = new FileReader();
  reader.onload = function(){
    state.logoImg = reader.result; state.logoName = file.name;
    if(!state.showLogo){
      state.showLogo = true;
      var tg=$("toggleLogo"); if(tg){ tg.setAttribute("aria-pressed","true"); tg.childNodes[0].textContent="Tampil "; }
      var wl=$("wrapLogo"); if(wl) wl.classList.remove("field-off");
    }
    $("logoThumb").src = reader.result; $("logoName").textContent = file.name;
    $("logoPreview").classList.add("show");
    renderPreview(); renderSummary(); toast("Logo terpasang — seret untuk menggeser.");
  };
  reader.readAsDataURL(file);
}
$("btnRemoveLogo").addEventListener("click", function(){
  state.logoImg=null; state.logoName=""; fileInput.value="";
  $("logoPreview").classList.remove("show"); renderPreview(); toast("Logo unggahan dihapus.");
});

/* Satu tombol Reset Semua di bawah pratinjau: kembalikan SEMUA posisi elemen */
$("btnResetAll").addEventListener("click", function(){
  state.logoDX=0; state.logoDY=0; state.logoBackDX=0; state.logoBackDY=0; state.teamDX=0; state.teamDY=0; state.teamBackDX=0; state.teamBackDY=0; state.nameDX=0; state.nameDY=0; state.numberDX=0; state.numberDY=0; state.numberBackDX=0; state.numberBackDY=0;
  state.logoScale=1; state.logoBackScale=1; state.teamScale=1; state.teamBackScale=1; state.nameScale=1; state.numberScale=1; state.numberBackScale=1;
  setZoom(1); syncSizeUI();
  renderPreview(); renderSummary();
  toast("Posisi & ukuran elemen " + activeDesignLabel() + " direset.");
});
/* sheet tools: fokus ke baris draf & tempel banyak baris dari Excel */
$("btnSheetFocus").addEventListener("click", function(){
  var d = $("dName");
  if(d){ d.scrollIntoView({block:"center"}); d.focus(); }
});
$("sheetWrap").addEventListener("paste", function(e){
  var txt = "";
  if(e.clipboardData) txt = e.clipboardData.getData("text");
  else if(window.clipboardData) txt = window.clipboardData.getData("text");
  if(!txt || !/[\t\n]/.test(txt)) return; /* single-cell paste behaves normally */
  e.preventDefault();
  var added = 0, skipped = 0;
  txt.replace(/\r/g, "").split("\n").forEach(function(line){
    if(!line.trim()) return;
    var parts = line.split(/[\t;,]/).map(function(x){ return x.trim(); });
    var name = (parts[0] || "").toUpperCase();
    var num = parseInt(parts[1], 10);
    var size = (parts[2] || "M").toUpperCase();
    if(SIZES.indexOf(size) < 0) size = "M";
    /* Kolom Desain: "2" atau "Desain 2" -> desain kedua; kosong -> desain aktif. */
    var dNum = parseInt(String(parts[3] || "").replace(/[^0-9]/g, ""), 10);
    var designId = (dNum>=1 && dNum<=designs.length) ? designs[dNum-1].id : activeDesign().id;
    var tambahan = /panjang/i.test(parts[4] || "") ? "lengan-panjang" : "";
    if(!tambahan && parts[4]){
      var want = String(parts[4]).toLowerCase();
      for(var ei=0;ei<EXTRAS.length;ei++){
        if(EXTRAS[ei].active && want.indexOf(EXTRAS[ei].name.toLowerCase())>=0){ tambahan = EXTRAS[ei].id; break; }
      }
    }
    if(!name || isNaN(num) || num < 1 || num > 99 || state.roster.some(function(p){ return p.num === num; })){ skipped++; return; }
    state.roster.push({name: name.slice(0, 14), num: num, size: size, designId: designId, tambahan: tambahan});
    added++;
  });
  if(added){ _clearDraft = true; loadPlayer(state.roster.length - 1); }
  else renderAll();
  toast(added ? (added + " pemain ditempel" + (skipped ? " · " + skipped + " baris dilewati" : "") + ".") : "Tidak ada baris valid — format: Nama · No · Ukuran · Desain · Tambahan.");
});

/* ============ OKE DESAIN -> PNG TIAP DESAIN ==============
   Tekan "Oke Desain" -> PNG depan & belakang untuk tiap desain yang
   dibuat. Excel daftar pemain + tagihan ada di Langkah 3. */
function slugify(s){ return String(s||"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"") || "tim"; }
function svgToPngData(svgStr, done){
  /* buang kotak klik tak terlihat & ikon pegangan geser dari hasil ekspor
     supaya PNG bersih, sama seperti jersey aslinya */
  var clean = svgStr.replace(/<rect class="hitbox"[^>]*>/g, "").replace(/<g class="drag-handle"[^>]*>[\s\S]*?<\/g>/g, "");
  var blob = new Blob([clean], {type:"image/svg+xml;charset=utf-8"});
  var url = URL.createObjectURL(blob);
  var img = new Image();
  img.onload = function(){
    var canvas = document.createElement("canvas"); canvas.width=1000; canvas.height=1000;
    var ctx = canvas.getContext("2d");
    ctx.fillStyle = "#101010"; ctx.fillRect(0,0,1000,1000);
    ctx.drawImage(img, 60, 60, 880, 880);
    URL.revokeObjectURL(url);
    done(canvas.toDataURL("image/png"));
  };
  img.onerror = function(){ URL.revokeObjectURL(url); done(null); };
  img.src = url;
}
function xesc(s){ return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"); }
/* Excel .xls (SpreadsheetML) dipakai bersama: daftar pemain customer
   (Langkah 3) dan rincian & tagihan per orderan di admin. */
function excelRow(cells, styleId){
  var s = "<Row>";
  cells.forEach(function(c){
    var isNum = (typeof c === "number");
    s += '<Cell'+(styleId ? ' ss:StyleID="'+styleId+'"' : '')+'><Data ss:Type="'+(isNum ? "Number" : "String")+'">'+xesc(c)+"</Data></Cell>";
  });
  return s + "</Row>";
}
function excelWorkbook(rows, sheetName){
  return '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<?mso-application progid="Excel.Sheet"?>\n'
    + '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">'
    + '<Styles>'
    + '<Style ss:ID="hdr"><Font ss:Bold="1"/></Style>'
    + '<Style ss:ID="ttl"><Font ss:Bold="1" ss:Size="13"/></Style>'
    + '</Styles>'
    + '<Worksheet ss:Name="'+xesc(sheetName)+'"><Table>' + rows + '</Table></Worksheet>'
    + '</Workbook>';
}
function buildExcelData(){
  maybeForkSavedDesign();
  var q = effectiveQty();
  var hasRoster = state.roster.length > 0;
  var sub = hasRoster ? rosterSubtotal() : priceForGarment();
  var rate = discRate(q), total = sub - sub*rate;
  var row = excelRow;
  var rows = "";
  rows += row(["RINCIAN & TAGIHAN — DAFTAR PEMAIN " + (state.team.toUpperCase() || "TIM")], "ttl");
  usedDesigns().forEach(function(d){
    rows += row([designLabelById(d.id), designSpec(d)
      + " · Nama tim: " + (d.showTeam ? (String(d.team||"").toUpperCase() || "-") : "tidak dipakai")
      + " · Logo: " + (!d.showLogo ? "tidak dipakai" : (d.logoImg ? "unggahan ("+d.logoName+")" : "belum diunggah"))]);
  });
  rows += row(["Keterangan", state.notes && state.notes.trim() ? state.notes.trim() : "-"]);
  rows += row([""]);
  rows += row(["#", "Nama", "No", "Ukuran", "Desain", "Tambahan", "Harga/pcs (Rp)"], "hdr");
  if(hasRoster){
    state.roster.forEach(function(pl, i){
      var d = designDataById(pl.designId);
      rows += row([i+1, d.showName ? pl.name : "(tanpa nama)", d.showNumber ? pl.num : 0, pl.size,
        designLabelById(pl.designId), tambahanLabel(d, pl.tambahan), priceForPlayer(pl)]);
    });
  } else {
    var ad = designDataById(activeDesign().id);
    rows += row([1, ad.showName ? (state.name.toUpperCase() || "-") : "(tanpa nama)",
      ad.showNumber ? state.number : 0, state.size, activeDesignLabel(), "—", priceForGarment()]);
  }
  rows += row([""]);
  rows += row(["TAGIHAN"], "hdr");
  rows += row(["Jumlah", q + " pcs"]);
  rows += row(["Subtotal (Rp)", Math.round(sub)]);
  if(rate > 0) rows += row(["Diskon tim " + (rate*100) + "% (Rp)", -Math.round(sub*rate)]);
  rows += row(["TOTAL BAYAR (Rp)", Math.round(total)], "hdr");
  return excelWorkbook(rows, "Daftar Pemain");
}
var excelUrl = null;
/* Unduh Excel dari Langkah 3: daftar pemain + rincian harga & total tagihan. */
var btnExcel3 = $("btnExcelStep3");
if(btnExcel3) btnExcel3.addEventListener("click", function(){
  if(excelUrl) URL.revokeObjectURL(excelUrl);
  var blob = new Blob(["\ufeff" + buildExcelData()], {type:"application/vnd.ms-excel"});
  excelUrl = URL.createObjectURL(blob);
  var a = document.createElement("a");
  a.href = excelUrl;
  a.download = "daftar-pemain-" + slugify(state.team || "tim") + ".xls";
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  toast("Excel diunduh — daftar pemain + total bayar.");
});
$("btnOkDesign").addEventListener("click", function(){
  /* Perubahan yang belum sempat jadi desain baru (kalau ada) dipisahkan
     dulu, supaya Oke menyimpan desain yang benar-benar sedang dilihat. */
  maybeForkSavedDesign();
  var btn = $("btnOkDesign");
  btn.disabled = true;
  var grid = $("dlGrid"); grid.innerHTML = "";
  $("dlArea").hidden = false;
  $("dlNote").textContent = "Menyiapkan PNG\u2026";
  /* PNG untuk tiap desain yang dibuat: depan & belakang. Nama/nomor di
     belakang memakai pemain pertama yang memilih desain itu (kalau ada). */
  saveActiveDesign();
  /* Oke = simpan & kunci desain aktif. Perubahan sesudah ini otomatis
     membuka desain berikutnya, bukan menimpa desain ini. */
  designs[activeDesignIdx]._saved = true;
  var okLabel = activeDesignLabel();
  var nextLabel = "Desain " + (designs.length + 1);
  var keep = {idx:activeDesignIdx, name:state.name, number:state.number, activePlayer:state.activePlayer};
  var jobs = [];
  allDesignData().forEach(function(d, di){
    activeDesignIdx = di;
    applyDesignToState(d);
    var first = null;
    for(var i=0;i<state.roster.length;i++){ if(state.roster[i].designId===d.id){ first = state.roster[i]; break; } }
    state.name = first ? first.name : keep.name;
    state.number = first ? first.num : keep.number;
    state.activePlayer = first ? state.roster.indexOf(first) : -1;
    ["front","back"].forEach(function(view){
      jobs.push({label:"Desain " + (di+1), view:view,
        team:d.team, svg:jerseySVG("exp", view, true, d.garment, d.template, null)});
    });
  });
  activeDesignIdx = keep.idx;
  applyDesignToState(designs[keep.idx]);
  state.name = keep.name; state.number = keep.number; state.activePlayer = keep.activePlayer;
  syncDesignUI(); renderAll();
  var made = 0;
  function addPng(dataUrl, job){
    var sideTxt = job.view === "front" ? "Depan" : "Belakang";
    var item = document.createElement("div"); item.className = "dl-item";
    var im = document.createElement("img"); im.src = dataUrl;
    im.alt = "PNG " + job.label.toLowerCase() + " sisi " + sideTxt.toLowerCase();
    var a = document.createElement("a"); a.className = "btn btn-sm"; a.href = dataUrl;
    a.download = "jersey-" + slugify(job.team || "tim") + "-" + slugify(job.label) + "-" + sideTxt.toLowerCase() + ".png";
    a.textContent = job.label + " · " + sideTxt;
    item.appendChild(im); item.appendChild(a);
    grid.appendChild(item);
  }
  function finish(){
    btn.disabled = false;
    $("dlNote").textContent = made ? ("PNG siap diunduh. " + okLabel + " tersimpan — perubahan berikutnya jadi " + nextLabel + ".") : "";
    var area = $("dlArea");
    setTimeout(function(){ try{ area.scrollIntoView({block:"nearest", behavior:"smooth"}); }catch(err){ area.scrollIntoView(); } }, 60);
    toast(made ? (okLabel + " tersimpan. Ubah desainnya untuk membuat " + nextLabel + ".") : "Gagal membuat PNG — coba simpan lagi.");
  }
  (function next(idx){
    if(idx >= jobs.length){ finish(); return; }
    svgToPngData(jobs[idx].svg, function(dataUrl){
      if(dataUrl){ made++; addPng(dataUrl, jobs[idx]); }
      next(idx + 1);
    });
  })(0);
});

/* summary text + order */
function summaryText(){
  maybeForkSavedDesign();
  var q = effectiveQty();
  var hasRoster = state.roster.length > 0;
  var sub = hasRoster ? rosterSubtotal() : priceForGarment();
  var rate = discRate(q), total = sub - sub*rate;
  var lines = ["PESANAN JERSEY KUSTOM — Kustom Jersey Bola"];
  usedDesigns().forEach(function(d){
    lines.push(designLabelById(d.id) + ": " + designSpec(d)
      + " · Nama tim: " + (d.showTeam ? (String(d.team||"").toUpperCase() || "-") : "tidak dipakai")
      + " · Logo: " + (!d.showLogo ? "tidak dipakai" : (d.logoImg ? "unggahan ("+d.logoName+")" : "belum diunggah")));
  });
  if(hasRoster){
    lines.push("Daftar pemain (" + state.roster.length + "):");
    state.roster.forEach(function(pl, i){
      var d = designDataById(pl.designId);
      lines.push("  " + (i+1) + ". " + (d.showName ? pl.name.toUpperCase() : "(tanpa nama)")
        + " — " + (d.showNumber ? "No. " + pl.num : "(tanpa nomor)")
        + " — UK " + pl.size
        + " — " + designLabelById(pl.designId)
        + " — Tambahan: " + tambahanLabel(d, pl.tambahan)
        + " — " + rp(priceForPlayer(pl)));
    });
  } else {
    lines.push("Jumlah: " + q + " pcs");
  }
  if(rate>0) lines.push("Diskon tim " + (rate*100) + "%: − " + rp(sub*rate));
  lines.push("Keterangan: " + (state.notes && state.notes.trim() ? state.notes.trim() : "-"));
  lines.push("TOTAL: " + rp(total));
  return lines.join("\n");
}
function copyText(txt, okMsg){
  function done(){ toast(okMsg); }
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(txt).then(done, function(){ fallback(); });
  } else fallback();
  function fallback(){
    var ta=document.createElement("textarea"); ta.value=txt; ta.style.position="fixed"; ta.style.opacity="0";
    document.body.appendChild(ta); ta.select();
    try{ document.execCommand("copy"); done(); }catch(e){ toast("Gagal menyalin — salin manual dari ringkasan."); }
    document.body.removeChild(ta);
  }
}
$("btnCopy").addEventListener("click", function(){ copyText(summaryText(), "Ringkasan pesanan disalin."); });

/* ============ ORDERAN CUSTOMER (ADMIN) ============
   Daftar orderan di sidebar admin, dimuat dari server: pesanan yang
   dikirim customer (tombol Kirim Pesanan) tersimpan di server dan
   muncul di sini untuk admin, dari perangkat mana pun. Data dummy
   yang ditanam dari kode server tampil berlabel "Dummy" dan bisa
   diubah statusnya / dihapus seperti orderan biasa. */
var ORDER_STATUS = {baru:"Baru", diproses:"Diproses", selesai:"Selesai", batal:"Dibatalkan"};
var ORDERS = [];
var ORDER_STATS = null;
var _catalogLoadSettled = false;
var _orderOpen = {};
function orderById(id){
  for(var i=0;i<ORDERS.length;i++) if(ORDERS[i].id===id) return ORDERS[i];
  return null;
}
function orderText(o){
  var lines = ["ORDERAN " + o.code + (o.dummy ? " (Dummy)" : "") + " — Kustom Jersey Bola",
    "Pemesan: " + o.customer + " · WhatsApp: " + (o.phone || "-"),
    "Status: " + ORDER_STATUS[o.status] + " · " + o.qty + " pcs"];
  o.designs.forEach(function(d){
    lines.push(d.label + ": " + d.spec + " · Nama tim: " + d.team + " · Logo: " + d.logo);
    if(d.snapshot){
      var s = d.snapshot;
      lines.push("  Snapshot produksi: template " + s.template.id + " · pakaian " + s.garment.id
        + " · kerah " + s.collar.id + " · huruf " + s.font.id + " (" + s.font.family + " " + s.font.weight + ")"
        + " · lengan " + s.sleeve + " · warna " + s.template.colors.c1 + "/" + s.template.colors.c2
        + "/" + s.template.colors.c3 + "/" + s.template.colors.text
        + (s.logoBlobKey ? " · berkas logo " + s.logoBlobKey : ""));
    }
  });
  if(o.players.length){
    lines.push("Daftar pemain (" + o.players.length + "):");
    o.players.forEach(function(pl, i){
      lines.push("  " + (i+1) + ". " + pl.name + " — No. " + pl.num + " — UK " + pl.size
        + " — " + pl.design + " — Tambahan: " + pl.tambahan + " — " + rp(pl.price));
    });
  }
  if(o.discount > 0) lines.push("Diskon tim: − " + rp(o.discount));
  lines.push("Keterangan: " + (o.notes || "-"));
  lines.push("TOTAL: " + rp(o.total));
  return lines.join("\n");
}
/* ============ WHATSAPP ADMIN ============
   Nomor WhatsApp admin diatur pemilik di menu Konfigurasi admin dan
   tersimpan di server. Kalau sudah diatur, tombol customer menjadi
   "Kirim Pesanan ke WhatsApp Admin": pesanan tetap tersimpan ke
   daftar Orderan, lalu customer langsung diarahkan ke wa.me nomor
   admin itu dengan isi ringkasan pesanannya. Tab WhatsApp dibuka
   selagi klik masih segar (sebelum kiriman async) supaya tidak
   diblokir popup blocker; kalau tetap terblokir, tautan "Buka
   WhatsApp Admin" muncul di ringkasan untuk diketuk manual. */
var ADMIN_WA = null;
var _adminWaLoaded = false;
function waIntl(phone){
  var d = String(phone || "").replace(/\D/g, "");
  if(d.indexOf("62") === 0) return d;
  if(d.indexOf("0") === 0) return "62" + d.slice(1);
  if(d.indexOf("8") === 0) return "62" + d;
  return d;
}
function validAdminWa(phone){ return !!phone && /^08[0-9]{7,13}$/.test(phone); }
function renderAdminWaUI(){
  var btn = $("btnSendOrder"), hint = $("sendOrderHint");
  if(btn) btn.textContent = ADMIN_WA ? "Kirim Pesanan ke WhatsApp Admin" : "Kirim Pesanan";
  if(hint) hint.textContent = ADMIN_WA
    ? "Isi minimal satu pemain. Pesanan masuk ke daftar Orderan admin, lalu kamu langsung diarahkan ke WhatsApp admin."
    : "Isi minimal satu pemain. Pesanan langsung masuk ke daftar Orderan admin.";
  var input = $("admWaPhone"), status = $("admWaStatus");
  if(input && document.activeElement !== input) input.value = ADMIN_WA || "";
  if(status) status.textContent = !_adminWaLoaded
    ? "Memuat nomor WhatsApp admin…"
    : ADMIN_WA
      ? "Aktif: customer diarahkan ke WhatsApp " + ADMIN_WA + " sesudah mengirim pesanan."
      : "Belum diatur: customer hanya mengirim pesanan ke daftar Orderan, tanpa diarahkan ke WhatsApp.";
}
function setAdminWa(phone){
  ADMIN_WA = validAdminWa(phone) ? phone : null;
  _adminWaLoaded = true;
  renderAdminWaUI();
}
function loadAdminWa(){
  bridge.getAdminWhatsApp().then(setAdminWa).catch(function(){
    _adminWaLoaded = true;
    renderAdminWaUI();
  });
}
function waOrderText(o){
  var lines = ["Halo Admin, saya mau pesan jersey kustom.", "",
    "Kode orderan: " + o.code,
    "Pemesan: " + o.customer,
    "No. WhatsApp saya: " + (o.phone || "-")];
  o.designs.forEach(function(d){
    lines.push(d.label + ": " + d.spec + " · Nama tim: " + d.team + " · Logo: " + d.logo);
  });
  if(o.players.length){
    lines.push("", "Daftar pemain (" + o.players.length + "):");
    o.players.forEach(function(pl, i){
      lines.push((i+1) + ". " + pl.name + " — No. " + pl.num + " — UK " + pl.size
        + " — " + pl.design + " — Tambahan: " + pl.tambahan + " — " + rp(pl.price));
    });
  }
  lines.push("", "Jumlah: " + o.qty + " pcs");
  if(o.discount > 0) lines.push("Diskon tim: − " + rp(o.discount));
  lines.push("Keterangan: " + (o.notes || "-"), "TOTAL: " + rp(o.total), "", "Terima kasih.");
  var text = lines.join("\n");
  if(text.length > 3500){
    text = text.slice(0, 3400)
      + "\n…(rincian lengkap ada di daftar Orderan admin)\nTOTAL: " + rp(o.total);
  }
  return text;
}
function waAdminUrl(o){
  return "https://wa.me/" + waIntl(ADMIN_WA) + "?text=" + encodeURIComponent(waOrderText(o));
}
var btnAdmWaSave = $("btnAdmWaSave");
if(btnAdmWaSave) btnAdmWaSave.addEventListener("click", function(){
  var input = $("admWaPhone");
  var raw = input.value.trim();
  var digits = raw.replace(/\D/g, "");
  var local = digits.indexOf("62") === 0 ? "0" + digits.slice(2)
    : digits.indexOf("8") === 0 ? "0" + digits : digits;
  if(raw && !/^08[0-9]{7,13}$/.test(local)){
    toast("No. WhatsApp admin tidak valid — isi nomor HP aktif, mis. 0812….");
    input.focus();
    return;
  }
  btnAdmWaSave.disabled = true;
  bridge.setAdminWhatsApp(raw).then(function(phone){
    setAdminWa(phone);
    toast(phone
      ? "Nomor WhatsApp admin tersimpan: " + phone + "."
      : "Arahan WhatsApp admin dimatikan.");
  }).catch(function(err){
    toast(err && err.message ? err.message
      : "Gagal menyimpan nomor WhatsApp admin — coba lagi.");
  }).then(function(){ btnAdmWaSave.disabled = false; });
});
var admWaInput = $("admWaPhone");
if(admWaInput) admWaInput.addEventListener("keydown", function(e){
  if(e.key === "Enter"){ e.preventDefault(); if(btnAdmWaSave) btnAdmWaSave.click(); }
});

/* ============ FOTO DESAIN + EXCEL PER ORDERAN (ADMIN) ============
   Detail orderan menampilkan foto desain depan & belakang yang
   dirender ulang dari snapshot produksi orderan itu (template,
   pakaian, kerah, huruf, warna, logo asli, posisi & skala elemen),
   plus unduhan PNG tiap sisi dan Excel rincian & tagihannya.
   Orderan lama/dummy tanpa snapshot dirender dari rincian
   spesifikasinya dengan posisi bawaan. Nama/nomor di foto memakai
   pemain pertama yang memilih desain itu. */
function refToUrl(ref){
  if(!ref) return null;
  if(ref.indexOf("data:") === 0) return ref;
  /* Backend standalone: snapshot merujuk berkas sebagai path
     "/uploads/..." (App.tsx menjadikannya absolut terhadap origin). */
  if(ref.indexOf("/") === 0 || /^https?:\/\//.test(ref)) return ref;
  if(ref.indexOf("blob:") === 0) return "./blobs/" + ref.slice("blob:".length);
  return null;
}
function catalogImgById(arr, id){
  for(var i=0;i<arr.length;i++) if(arr[i].id === id) return arr[i].img || null;
  return null;
}
function fontDataById(id){
  for(var i=0;i<FONTS.length;i++) if(FONTS[i].id === id) return FONTS[i].dataUrl || null;
  return null;
}
function firstPlayerOfDesign(o, d){
  var s = d.snapshot;
  for(var i=0;i<o.players.length;i++){
    var pl = o.players[i];
    if(s && pl.designClientId && pl.designClientId === s.clientDesignId) return pl;
    if(pl.design === d.label) return pl;
  }
  return o.players[0] || null;
}
function orderDesignData(o, d, ov){
  ov = ov || {};
  var pl = firstPlayerOfDesign(o, d);
  var playerName = pl ? String(pl.name) : "";
  var playerNum = pl ? pl.num : "";
  var sleeveFromPlayer = (pl && pl.tambahanId === "lengan-panjang") ? "panjang" : null;
  var s = d.snapshot;
  if(s){
    return {
      templateId: s.template.id, garmentId: s.garment.id,
      collarId: s.collar.id, fontId: s.font.id,
      colors: s.template.colors,
      templateEntry: {id:s.template.id, name:s.template.name, desc:s.template.desc,
        active:true, uploaded:false,
        c1:s.template.colors.c1, c2:s.template.colors.c2,
        c3:s.template.colors.c3, t:s.template.colors.text,
        img: ov.templateImg !== undefined ? ov.templateImg
          : (refToUrl(s.template.imageRef) || catalogImgById(TEMPLATES, s.template.id))},
      garmentEntry: {id:s.garment.id, templateId:s.template.id, name:s.garment.name,
        short:s.garment.name, shape:s.garment.shape, add:s.garment.add,
        active:true, uploaded:false, img:refToUrl(s.garment.imageRef)},
      collarEntry: {id:s.collar.id, name:s.collar.name, shape:s.collar.shape,
        active:true, uploaded:false,
        img: ov.collarImg !== undefined ? ov.collarImg
          : (refToUrl(s.collar.imageRef) || catalogImgById(COLLARS, s.collar.id))},
      fontEntry: {id:s.font.id, name:s.font.name, family:s.font.family,
        weight:s.font.weight, outline:s.font.outline, active:true, uploaded:false,
        dataUrl: ov.fontData !== undefined ? ov.fontData
          : (refToUrl(s.font.dataRef) || fontDataById(s.font.id))},
      sleeve: sleeveFromPlayer || s.sleeve,
      team: s.team || "", showTeam: !!s.showTeam, showName: !!s.showName,
      showNumber: !!s.showNumber, showLogo: !!s.showLogo,
      logoImg: ov.logo !== undefined ? ov.logo : (s.logoUrl || null),
      positions: s.positions, scales: s.scales,
      playerName: playerName, playerNum: playerNum
    };
  }
  var parts = String(d.spec || "").split(" · ");
  var tpl = null;
  TEMPLATES.forEach(function(t){ if(t.name === parts[0]) tpl = t; });
  tpl = tpl || TEMPLATES[0];
  var garment = null;
  garmentsOfTemplate(tpl.id).forEach(function(g){ if(g.name === parts[1]) garment = g; });
  garment = garment || defaultGarmentOfTemplate(tpl.id);
  var collar = COLLARS[0], font = FONTS[0], sleeve = sleeveFromPlayer || "pendek";
  parts.forEach(function(p){
    if(p.indexOf("Kerah ") === 0){
      var cn = p.slice("Kerah ".length);
      COLLARS.forEach(function(c){ if(c.name === cn) collar = c; });
    }
    if(p.indexOf("Huruf ") === 0){
      var fn = p.slice("Huruf ".length);
      FONTS.forEach(function(f){ if(f.name === fn) font = f; });
    }
    if(p === "Lengan Panjang" && (garment.shape === "bola" || garment.shape === "padel")){
      sleeve = "panjang";
    }
  });
  var team = (d.team && d.team !== "tidak dipakai") ? d.team : "";
  return {
    templateId: tpl.id, garmentId: garment.id, collarId: collar.id, fontId: font.id,
    colors: {c1:tpl.c1, c2:tpl.c2, c3:tpl.c3, text:tpl.t},
    templateEntry: null, garmentEntry: null, collarEntry: null, fontEntry: null,
    sleeve: sleeve, team: team, showTeam: !!team, showName: true,
    showNumber: true, showLogo: false, logoImg: null,
    positions: {logoDX:0, logoDY:0, logoBackDX:0, logoBackDY:0, teamDX:0, teamDY:0,
      teamBackDX:0, teamBackDY:0, nameDX:0, nameDY:0, numberDX:0, numberDY:0,
      numberBackDX:0, numberBackDY:0},
    scales: {logoScale:1, logoBackScale:1, teamScale:1, teamBackScale:1,
      nameScale:1, numberScale:1, numberBackScale:1},
    playerName: playerName, playerNum: playerNum
  };
}
/* Render SVG desain orderan dengan menukar state + katalog sesaat,
   lalu mengembalikannya persis seperti semula (sinkron, jadi halaman
   customer tidak pernah ikut berubah). */
function orderDesignSVG(o, d, view, uid, ov, forExport){
  var data = orderDesignData(o, d, ov);
  var keys = ["template","garment","c1","c2","c3","t","team","name","number",
    "font","collar","sleeve","logoPos","logoImg","logoName","showTeam","showName",
    "showNumber","showLogo","selectedEl","activePlayer",
    "logoDX","logoDY","logoBackDX","logoBackDY","teamDX","teamDY","teamBackDX",
    "teamBackDY","nameDX","nameDY","numberDX","numberDY","numberBackDX","numberBackDY",
    "logoScale","logoBackScale","teamScale","teamBackScale","nameScale",
    "numberScale","numberBackScale"];
  var saved = {};
  keys.forEach(function(k){ saved[k] = state[k]; });
  var savedTpl = TEMPLATES, savedGar = GARMENTS, savedCol = COLLARS, savedFont = FONTS;
  function swapEntry(arr, entry){
    return entry ? arr.filter(function(x){ return x.id !== entry.id; }).concat([entry]) : arr;
  }
  try{
    TEMPLATES = swapEntry(TEMPLATES, data.templateEntry);
    GARMENTS = swapEntry(GARMENTS, data.garmentEntry);
    COLLARS = swapEntry(COLLARS, data.collarEntry);
    FONTS = swapEntry(FONTS, data.fontEntry);
    state.template = data.templateId;
    state.garment = data.garmentId;
    state.c1 = validColor(data.colors.c1, "#141414");
    state.c2 = validColor(data.colors.c2, "#e01e2e");
    state.c3 = validColor(data.colors.c3, "#000000");
    state.t = validColor(data.colors.text, "#ffffff");
    state.team = data.team;
    state.name = data.playerName;
    state.number = data.playerNum;
    state.font = data.fontId;
    state.collar = data.collarId;
    state.sleeve = data.sleeve;
    state.logoPos = "crest";
    state.logoImg = data.logoImg;
    state.logoName = "";
    state.showTeam = data.showTeam;
    state.showName = data.showName;
    state.showNumber = data.showNumber;
    state.showLogo = data.showLogo;
    state.selectedEl = "";
    state.activePlayer = -1;
    Object.keys(data.positions).forEach(function(k){ state[k] = data.positions[k]; });
    Object.keys(data.scales).forEach(function(k){ state[k] = data.scales[k]; });
    return jerseySVG(uid, view, !!forExport, data.garmentId, data.templateId);
  } finally {
    keys.forEach(function(k){ state[k] = saved[k]; });
    TEMPLATES = savedTpl; GARMENTS = savedGar; COLLARS = savedCol; FONTS = savedFont;
  }
}
function fetchAsDataUrl(url){
  if(!url) return Promise.resolve(null);
  if(url.indexOf("data:") === 0) return Promise.resolve(url);
  return fetch(url).then(function(res){
    if(!res.ok) return null;
    return res.blob();
  }).then(function(blob){
    if(!blob) return null;
    return new Promise(function(resolve){
      var reader = new FileReader();
      reader.onload = function(){ resolve(String(reader.result)); };
      reader.onerror = function(){ resolve(null); };
      reader.readAsDataURL(blob);
    });
  }).catch(function(){ return null; });
}
function downloadOrderDesignPng(o, designIdx, view){
  var d = o.designs[designIdx];
  if(!d) return;
  var s = d.snapshot;
  /* Berkas logo/gambar/font diambil jadi data URL dulu supaya ikut
     terbawa ke PNG (SVG ekspor tidak bisa memuat berkas luar). */
  Promise.all([
    s ? fetchAsDataUrl(s.logoUrl) : Promise.resolve(null),
    s ? fetchAsDataUrl(refToUrl(s.template.imageRef) || catalogImgById(TEMPLATES, s.template.id)) : Promise.resolve(undefined),
    s ? fetchAsDataUrl(refToUrl(s.collar.imageRef) || catalogImgById(COLLARS, s.collar.id)) : Promise.resolve(undefined),
    s ? fetchAsDataUrl(refToUrl(s.font.dataRef) || fontDataById(s.font.id)) : Promise.resolve(undefined)
  ]).then(function(vals){
    var ov = {logo:vals[0], templateImg:vals[1], collarImg:vals[2], fontData:vals[3]};
    var svg = orderDesignSVG(o, d, view, "expord", ov, true);
    svgToPngData(svg, function(dataUrl){
      if(!dataUrl){ toast("Gagal membuat foto desain — coba lagi."); return; }
      var side = view === "front" ? "depan" : "belakang";
      var a = document.createElement("a");
      a.href = dataUrl;
      a.download = "orderan-" + o.code.toLowerCase() + "-" + slugify(d.label) + "-" + side + ".png";
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      toast("Foto " + d.label + " sisi " + side + " orderan " + o.code + " diunduh.");
    });
  });
}
function buildOrderExcelData(o){
  var rows = "";
  rows += excelRow(["RINCIAN & TAGIHAN — ORDERAN " + o.code + (o.dummy ? " (Dummy)" : "")], "ttl");
  rows += excelRow(["Pemesan", o.customer]);
  rows += excelRow(["No. WhatsApp", o.phone || "-"]);
  rows += excelRow(["Status", ORDER_STATUS[o.status]]);
  rows += excelRow(["Waktu", o.when]);
  rows += excelRow(["Tim", o.team || "-"]);
  o.designs.forEach(function(d){
    rows += excelRow([d.label, d.spec + " · Nama tim: " + d.team + " · Logo: " + d.logo]);
  });
  rows += excelRow(["Keterangan", o.notes || "-"]);
  rows += excelRow([""]);
  rows += excelRow(["#", "Nama", "No", "Ukuran", "Desain", "Tambahan", "Harga/pcs (Rp)"], "hdr");
  o.players.forEach(function(pl, i){
    rows += excelRow([i+1, pl.name, pl.num, pl.size, pl.design, pl.tambahan, pl.price]);
  });
  rows += excelRow([""]);
  rows += excelRow(["TAGIHAN"], "hdr");
  rows += excelRow(["Jumlah", o.qty + " pcs"]);
  rows += excelRow(["Subtotal (Rp)", o.subtotal]);
  if(o.discount > 0) rows += excelRow(["Diskon tim (Rp)", -o.discount]);
  rows += excelRow(["TOTAL BAYAR (Rp)", o.total], "hdr");
  return excelWorkbook(rows, "Orderan " + o.code);
}
function downloadOrderExcel(o){
  var blob = new Blob(["\ufeff" + buildOrderExcelData(o)], {type:"application/vnd.ms-excel"});
  var url = URL.createObjectURL(blob);
  var a = document.createElement("a");
  a.href = url;
  a.download = "orderan-" + o.code.toLowerCase() + "-" + slugify(o.team || o.customer) + ".xls";
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(function(){ URL.revokeObjectURL(url); }, 2000);
  toast("Excel orderan " + o.code + " diunduh — rincian & tagihan.");
}
function renderOrderBadge(){
  var badge = $("admOrderBadge"); if(!badge) return;
  var n = ORDER_STATS ? ORDER_STATS.newOrders
    : ORDERS.filter(function(o){ return !o.dummy && o.status==="baru"; }).length;
  badge.textContent = n;
  badge.hidden = n === 0;
}
function renderAdminDashboard(){
  var box = $("admStats"); if(!box) return;
  /* Statistik bisnis tidak pernah menghitung orderan dummy.
     Angka utama dari server (seluruh baris); hitungan lokal hanya
     cadangan sebelum daftar orderan termuat. */
  var real = ORDERS.filter(function(o){ return !o.dummy; });
  var live = real.filter(function(o){ return o.status!=="batal"; });
  var totalOrders = ORDER_STATS ? ORDER_STATS.totalOrders : real.length;
  var pcs = ORDER_STATS ? ORDER_STATS.totalPcs
    : live.reduce(function(s,o){ return s + o.qty; }, 0);
  var value = ORDER_STATS ? ORDER_STATS.totalValue
    : live.reduce(function(s,o){ return s + o.total; }, 0);
  var fresh = ORDER_STATS ? ORDER_STATS.newOrders
    : real.filter(function(o){ return o.status==="baru"; }).length;
  box.innerHTML =
      '<div class="adm-stat"><span>Total orderan</span><b>'+totalOrders+'</b><small>customer, di luar dummy</small></div>'
    + '<div class="adm-stat"><span>Orderan baru</span><b>'+fresh+'</b><small>perlu diproses</small></div>'
    + '<div class="adm-stat"><span>Total pcs</span><b>'+pcs+'</b><small>di luar dummy &amp; batal</small></div>'
    + '<div class="adm-stat"><span>Nilai orderan</span><b>'+rp(value)+'</b><small>di luar dummy &amp; batal</small></div>';
  var recent = $("admRecent");
  if(recent) recent.innerHTML = ORDERS.slice(0,3).map(function(o){
    return '<button type="button" data-admin-goto="orderan"><span><b>'+esc(o.code)+' · '+esc(o.team || o.customer)+'</b>'
      + '<small>'+esc(ORDER_STATUS[o.status])+' · '+o.qty+' pcs'+(o.dummy?' · Dummy':'')+'</small></span>'
      + '<span class="amt">'+rp(o.total)+'</span></button>';
  }).join("") || '<p class="hint">Belum ada orderan.</p>';
  var cat = $("admCatalogSummary");
  if(cat){
    var uploads = TEMPLATES.filter(function(t){ return t.uploaded; }).length
      + GARMENTS.filter(function(g){ return g.uploaded; }).length
      + COLLARS.filter(function(c){ return c.uploaded; }).length
      + FONTS.filter(function(f){ return f.uploaded; }).length
      + EXTRAS.filter(function(e){ return e.uploaded; }).length;
    cat.textContent = TEMPLATES.length + " template · " + GARMENTS.length + " jenis pakaian · "
      + COLLARS.length + " kerah · " + FONTS.length + " font · "
      + EXTRAS.filter(function(e){ return e.id!=="lengan-panjang"; }).length + " tambahan"
      + " · " + uploads + " hasil upload admin.";
  }
  renderOrderBadge();
}
function orderCardHTML(o){
  var spec = o.designs.map(function(d){ return d.label + ": " + d.spec; }).join(" · ");
  var players = o.players.length ? o.players.map(function(pl){
    return '<div class="order-player"><span><b>'+esc(pl.name)+'</b> · No. '+esc(pl.num)
      + '<small>Ukuran '+esc(pl.size)+' · '+esc(pl.design)+' · Tambahan: '+esc(pl.tambahan)+'</small></span>'
      + '<span class="amt">'+rp(pl.price)+'</span></div>';
  }).join("") : '<p class="hint">'+o.qty+' pcs tanpa daftar pemain.</p>';
  var open = !!_orderOpen[o.id];
  var designs = o.designs.map(function(d, di){
    var html = '<p class="order-spec"><b>'+esc(d.label)+'</b> — '+esc(d.spec)
      + '<br><span style="color:var(--ink2)">Nama tim: '+esc(d.team)+' · Logo: '+esc(d.logo)+'</span></p>';
    /* Foto desain depan & belakang hanya dirender saat detail dibuka,
       supaya daftar orderan yang panjang tetap ringan. */
    if(open){
      html += '<div class="order-design-photos">'
        + ["front","back"].map(function(view){
            var side = view === "front" ? "Depan" : "Belakang";
            return '<figure class="order-design-photo">'
              + orderDesignSVG(o, d, view, "ord" + o.id + "d" + di + view)
              + '<figcaption><span>' + esc(d.label) + ' · ' + side + '</span>'
              + '<button type="button" class="btn" data-order-png="' + esc(o.id) + ':' + di + ':' + view + '"'
              + ' aria-label="Unduh PNG ' + esc(d.label) + ' sisi ' + side.toLowerCase()
              + ' orderan ' + esc(o.code) + '">Unduh PNG</button></figcaption></figure>';
          }).join("")
        + '</div>';
    }
    if(d.snapshot){
      var s = d.snapshot;
      var pos = s.positions, sc = s.scales;
      html += '<div class="order-snapshot">'
        + (s.logoUrl
          ? '<img src="'+esc(s.logoUrl)+'" alt="Logo '+esc(d.label)+'" />'
            + '<span><b>Berkas logo asli</b><small>'+esc(s.logoName || "logo")+'</small>'
            + '<a class="btn btn-sm" href="'+esc(s.logoUrl)+'" download="'+esc(s.logoName || "logo")+'">Unduh Logo</a></span>'
          : '<span><b>Snapshot produksi tersimpan</b><small>Tanpa berkas logo.</small></span>')
        + '</div>'
        + '<p class="order-meta">Template '+esc(s.template.id)+' · pakaian '+esc(s.garment.id)
        + ' · kerah '+esc(s.collar.id)+' · huruf '+esc(s.font.family)+' '+esc(s.font.weight)
        + ' · warna '+esc(s.template.colors.c1)+'/'+esc(s.template.colors.c2)+'/'
        + esc(s.template.colors.c3)+'/'+esc(s.template.colors.text)+'<br>'
        + 'Posisi logo '+esc(pos.logoDX)+','+esc(pos.logoDY)+' · logo belakang '
        + esc(pos.logoBackDX)+','+esc(pos.logoBackDY)+' · nama tim '+esc(pos.teamDX)+','+esc(pos.teamDY)
        + ' · nama belakang '+esc(pos.teamBackDX)+','+esc(pos.teamBackDY)
        + ' · nama punggung '+esc(pos.nameDX)+','+esc(pos.nameDY)
        + ' · nomor '+esc(pos.numberDX)+','+esc(pos.numberDY)
        + ' · nomor belakang '+esc(pos.numberBackDX)+','+esc(pos.numberBackDY)+'<br>'
        + 'Skala logo '+esc(sc.logoScale)+' · logo belakang '+esc(sc.logoBackScale)
        + ' · nama tim '+esc(sc.teamScale)+' · nama belakang '+esc(sc.teamBackScale)
        + ' · nama punggung '+esc(sc.nameScale)+' · nomor '+esc(sc.numberScale)
        + ' · nomor belakang '+esc(sc.numberBackScale)+'</p>';
    } else {
      html += '<p class="order-meta">Foto dirender dari rincian desain di atas'
        + (o.dummy ? ' (data dummy)' : '')
        + ' — posisi elemen mengikuti bawaan karena orderan ini tidak menyimpan snapshot posisi &amp; berkas logo.</p>';
    }
    return html;
  }).join("");
  var statusOpts = Object.keys(ORDER_STATUS).map(function(k){
    return '<option value="'+k+'"'+(o.status===k?' selected':'')+'>'+ORDER_STATUS[k]+'</option>';
  }).join("");
  var phoneDigits = String(o.phone || "").replace(/\D/g, "");
  var chatLink = /^08[0-9]{7,13}$/.test(phoneDigits)
    ? ' <a href="https://wa.me/' + waIntl(phoneDigits) + '" target="_blank" rel="noopener"'
      + ' style="color:var(--volt);font-weight:700;margin-left:6px">Chat WhatsApp</a>'
    : "";
  var info = '<div class="order-info">'
    + '<div><span>Pemesan</span><b>' + esc(o.customer) + '</b></div>'
    + '<div><span>No. WhatsApp</span><b>' + esc(o.phone || "-") + chatLink + '</b></div>'
    + '<div><span>Status</span><b>' + esc(ORDER_STATUS[o.status]) + '</b></div>'
    + '<div><span>Waktu</span><b>' + esc(o.when) + '</b></div>'
    + '<div><span>Tim</span><b>' + esc(o.team || "-") + '</b></div>'
    + '<div><span>Jumlah</span><b>' + o.qty + ' pcs</b></div>'
    + '</div>'
    + '<div class="order-bill">'
    + '<div><span>Subtotal</span><b>' + rp(o.subtotal) + '</b></div>'
    + (o.discount > 0
      ? '<div><span>Diskon tim</span><b>− ' + rp(o.discount) + '</b></div>' : "")
    + '<div class="grand"><span>Total Bayar</span><b>' + rp(o.total) + '</b></div>'
    + '</div>';
  return '<article class="order-card" data-order-card="'+esc(o.id)+'">'
    + '<div class="order-top"><span class="order-code">'+esc(o.code)+'</span>'
    + '<span class="order-status-pill st-'+esc(o.status)+'">'+esc(ORDER_STATUS[o.status])+'</span>'
    + (o.dummy ? '<span class="admin-tag">Dummy</span>' : '<span class="admin-tag up">Customer</span>')
    + '<span class="order-total">'+rp(o.total)+'</span></div>'
    + '<p class="order-who"><b>'+esc(o.team || o.customer)+'</b> · '+esc(o.customer)+'</p>'
    + '<p class="order-meta">'+esc(o.when)+' · '+o.qty+' pcs · WhatsApp '+esc(o.phone || "-")
    + (o.discount>0 ? ' · diskon − '+rp(o.discount) : '')+'</p>'
    + '<p class="order-spec">'+esc(spec)+'</p>'
    + '<div class="order-actions">'
    + '<button type="button" class="btn" data-order-detail="'+esc(o.id)+'" aria-expanded="'+(!!_orderOpen[o.id])+'">'+(_orderOpen[o.id] ? "Tutup Detail" : "Detail")+'</button>'
    + '<label class="sr-only" for="orderStatus-'+esc(o.id)+'">Status '+esc(o.code)+'</label>'
    + '<select id="orderStatus-'+esc(o.id)+'" data-order-status="'+esc(o.id)+'">'+statusOpts+'</select>'
    + '<button type="button" class="btn" data-order-copy="'+esc(o.id)+'">Salin Orderan</button>'
    + '<button type="button" class="btn" data-order-excel="'+esc(o.id)+'">Unduh Excel</button>'
    + '<button type="button" class="btn btn-danger" data-order-del="'+esc(o.id)+'">Hapus</button>'
    + '</div>'
    + '<div class="order-detail"'+(_orderOpen[o.id] ? "" : " hidden")+'>'
    + '<h3>Rincian Orderan</h3>' + info
    + '<h3>Foto &amp; Rincian Desain</h3>' + designs
    + '<h3>Daftar Pemain ('+o.players.length+')</h3><div class="order-players">'+players+'</div>'
    + '<h3>Keterangan</h3><p class="order-meta">'+esc(o.notes || "-")+'</p>'
    + '</div></article>';
}
function renderOrders(){
  var list = $("orderList"); if(!list) return;
  var q = (($("orderSearch") || {}).value || "").trim().toLowerCase();
  var f = ($("orderFilter") || {}).value || "";
  var rows = ORDERS.filter(function(o){
    if(f && o.status!==f) return false;
    if(!q) return true;
    return (o.code+" "+o.customer+" "+o.team+" "+o.phone+(o.dummy?" dummy":"")).toLowerCase().indexOf(q) >= 0;
  });
  list.innerHTML = rows.length ? rows.map(orderCardHTML).join("")
    : '<div class="order-empty"><b>Belum ada orderan yang cocok</b>'
      + 'Pesanan yang dikirim customer akan muncul di sini.</div>';
  renderAdminDashboard();
}
/* Customer mengirim pesanan: hanya pilihan desain (snapshot elemen
   + berkas logo) dan daftar pemain yang dikirim. Harga, diskon, dan
   total dihitung ulang server dari katalog — angka di browser tidak
   dipercaya. Idempotency key dipertahankan untuk isi kiriman yang
   sama persis, jadi mengulang kirim sesudah jaringan putus tidak
   membuat orderan ganda; isi yang berubah mendapat key baru. */
var _pendingOrderKey = "";
var _pendingOrderFingerprint = "";
function newOrderKey(){
  if(window.crypto && typeof window.crypto.randomUUID === "function"){
    return window.crypto.randomUUID();
  }
  return "order-" + Date.now().toString(36) + "-"
    + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
}
$("btnSendOrder").addEventListener("click", function(){
  var btn = $("btnSendOrder");
  var nameInput = $("inOrderName"), phoneInput = $("inOrderPhone");
  var customer = nameInput.value.trim();
  if(!customer){
    toast("Isi nama pemesan dulu, lalu kirim pesanan.");
    nameInput.focus();
    return;
  }
  var phoneDigits = phoneInput.value.replace(/\D/g, "");
  if(phoneDigits.indexOf("62") === 0) phoneDigits = "0" + phoneDigits.slice(2);
  if(!/^0[0-9]{8,14}$/.test(phoneDigits)){
    toast("Isi No. WhatsApp aktif dulu, mis. 0812….");
    phoneInput.focus();
    return;
  }
  if(typeof _catalogLoadSettled !== "undefined" && !_catalogLoadSettled){
    toast("Katalog masih dimuat — tunggu sebentar, lalu kirim lagi.");
    return;
  }
  maybeForkSavedDesign();
  if(!state.roster.length){
    toast("Isi minimal satu pemain di Langkah 3 dulu, lalu kirim pesanan.");
    var draftName = $("dName");
    if(draftName){ draftName.scrollIntoView({block:"center"}); draftName.focus(); }
    return;
  }
  var seenNums = {};
  for(var i=0;i<state.roster.length;i++){
    var pl0 = state.roster[i];
    if(!String(pl0.name || "").trim()){
      toast("Nama pemain baris " + (i+1) + " masih kosong.");
      return;
    }
    if(!Number.isInteger(pl0.num) || pl0.num < 1 || pl0.num > 99){
      toast("Nomor pemain baris " + (i+1) + " harus antara 1–99.");
      return;
    }
    if(seenNums[pl0.num]){
      toast("Nomor " + pl0.num + " dipakai lebih dari satu pemain.");
      return;
    }
    seenNums[pl0.num] = true;
  }
  var payload = {
    customer:customer,
    phone:phoneInput.value.trim(),
    notes:(state.notes && state.notes.trim()) ? state.notes.trim() : "",
    designs:usedDesigns().map(function(d){
      return {
        clientDesignId:String(d.id),
        label:designLabelById(d.id),
        templateId:d.template,
        garmentId:d.garment,
        collarId:d.collar,
        fontId:d.font,
        sleeve:d.sleeve === "panjang" ? "panjang" : "pendek",
        team:String(d.team || "").slice(0, 18),
        showTeam:!!d.showTeam,
        showName:!!d.showName,
        showNumber:!!d.showNumber,
        showLogo:!!d.showLogo,
        logoName:d.logoImg ? String(d.logoName || "logo").slice(0, 160) : null,
        logoDataUrl:d.logoImg || null,
        positions:{
          logoDX:d.logoDX || 0, logoDY:d.logoDY || 0,
          logoBackDX:d.logoBackDX || 0, logoBackDY:d.logoBackDY || 0,
          teamDX:d.teamDX || 0, teamDY:d.teamDY || 0,
          teamBackDX:d.teamBackDX || 0, teamBackDY:d.teamBackDY || 0,
          nameDX:d.nameDX || 0, nameDY:d.nameDY || 0,
          numberDX:d.numberDX || 0, numberDY:d.numberDY || 0,
          numberBackDX:d.numberBackDX || 0, numberBackDY:d.numberBackDY || 0
        },
        scales:{
          logoScale:d.logoScale || 1, logoBackScale:d.logoBackScale || 1,
          teamScale:d.teamScale || 1, teamBackScale:d.teamBackScale || 1,
          nameScale:d.nameScale || 1, numberScale:d.numberScale || 1,
          numberBackScale:d.numberBackScale || 1
        }
      };
    }),
    players:state.roster.map(function(pl){
      return {name:String(pl.name).trim().toUpperCase().slice(0, 14), num:pl.num,
        size:pl.size, designClientId:String(pl.designId),
        tambahanId:pl.tambahan || null};
    })
  };
  var fingerprint = JSON.stringify(payload);
  if(!_pendingOrderKey || fingerprint !== _pendingOrderFingerprint){
    _pendingOrderKey = newOrderKey();
    _pendingOrderFingerprint = fingerprint;
  }
  payload.idempotencyKey = _pendingOrderKey;
  /* Tab WhatsApp dibuka selagi klik masih segar supaya tidak diblokir
     popup blocker; sesudah pesanan tersimpan tab itu diarahkan ke
     wa.me nomor admin. Kalau pengiriman gagal, tabnya ditutup lagi. */
  var waWindow = null;
  if(ADMIN_WA){
    try{ waWindow = window.open("about:blank", "_blank"); }catch(e){ waWindow = null; }
  }
  btn.disabled = true;
  bridge.submitOrder(payload).then(function(result){
    var order = result.order;
    _pendingOrderKey = "";
    _pendingOrderFingerprint = "";
    if(result.adminWhatsApp !== undefined) setAdminWa(result.adminWhatsApp);
    if(!ORDERS.some(function(o){ return o.id === order.id; })) ORDERS.unshift(order);
    _orderOpen[order.id] = true;
    _ordersJson = JSON.stringify({orders:ORDERS, stats:ORDER_STATS});
    renderOrders();
    var waMsg = "";
    if(ADMIN_WA){
      var url = waAdminUrl(order);
      var link = $("waAdminLink");
      if(link){ link.href = url; link.hidden = false; }
      var waOpened = false;
      if(waWindow && !waWindow.closed){
        try{ waWindow.location.href = url; waOpened = true; }catch(e){ waOpened = false; }
      }
      if(!waOpened){
        var opened = null;
        try{ opened = window.open(url, "_blank"); }catch(e){ opened = null; }
        if(!opened) waMsg = " Ketuk \u201cBuka WhatsApp Admin\u201d untuk melanjutkan ke WhatsApp admin.";
      }
    } else if(waWindow && !waWindow.closed){
      try{ waWindow.close(); }catch(e){}
    }
    toast((result.duplicate
      ? "Pesanan " + order.code + " sudah diterima sebelumnya — tidak dibuat ganda."
      : "Pesanan " + order.code + " terkirim — admin bisa melihatnya di menu Orderan.") + waMsg);
  }).catch(function(err){
    if(waWindow && !waWindow.closed){
      try{ waWindow.close(); }catch(e){}
    }
    toast(err && err.message ? err.message
      : "Gagal mengirim pesanan — periksa koneksi, lalu coba lagi.");
  }).then(function(){ btn.disabled = false; });
});
$("orderSearch").addEventListener("input", renderOrders);
$("orderFilter").addEventListener("change", renderOrders);
/* Sidebar admin: satu panel tampil bergantian. */
function showAdminPanel(name){
  document.querySelectorAll("[data-admin-panel]").forEach(function(p){
    p.hidden = p.getAttribute("data-admin-panel") !== name;
  });
  document.querySelectorAll("[data-admin-nav]").forEach(function(b){
    if(b.getAttribute("data-admin-nav")===name) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  var sidebar = $("adminSidebar");
  if(sidebar) sidebar.classList.remove("nav-open");
  var toggle = $("admMenuToggle");
  if(toggle) toggle.setAttribute("aria-expanded", "false");
  window.scrollTo(0, 0);
}
$("admMenuToggle").addEventListener("click", function(){
  var sidebar = $("adminSidebar");
  var open = sidebar.classList.toggle("nav-open");
  this.setAttribute("aria-expanded", open ? "true" : "false");
});

/* ============ PRATINJAU HILANG SAAT MENGETIK ============
   Di HP pratinjau sticky menghalangi tulisan saat keyboard terbuka.
   Selama input teks/angka/select aktif, beri class input-active ke body
   (CSS menyembunyikan .stage-card di layar sempit) lalu geser kolom yang
   sedang diisi ke tengah area yang terlihat. Class dilepas begitu fokus
   pindah keluar form / keyboard ditutup, jadi pratinjau kembali sendiri.
   Slider (range), tombol, berkas & checkbox dikecualikan: menggeser
   slider ukuran justru harus sambil melihat pratinjau. */
function isTypingField(el){
  if(!el || el.nodeType!==1) return false;
  if(el.isContentEditable) return true;
  if(el.tagName==="TEXTAREA" || el.tagName==="SELECT") return true;
  if(el.tagName==="INPUT"){
    var t=(el.type||"text").toLowerCase();
    return ["text","number","search","tel","email","url","password",""].indexOf(t)>=0;
  }
  return false;
}
var inputHideTimer=null;
function keepFieldVisible(el){
  if(!el || !document.body.classList.contains("input-active")) return;
  /* tunggu layout selesai menyembunyikan pratinjau & keyboard naik */
  setTimeout(function(){
    if(document.activeElement!==el) return;
    try{ el.scrollIntoView({block:"center", behavior:"smooth"}); }catch(err){ try{ el.scrollIntoView(); }catch(e){} }
  }, 90);
}
document.addEventListener("focusin", function(e){
  if(!isTypingField(e.target)) return;
  if(inputHideTimer){ clearTimeout(inputHideTimer); inputHideTimer=null; }
  document.body.classList.add("input-active");
  keepFieldVisible(e.target);
});
document.addEventListener("focusout", function(){
  if(inputHideTimer) clearTimeout(inputHideTimer);
  /* jeda singkat: pindah antar-kolom (mis. nama -> nomor) tidak kedip */
  inputHideTimer=setTimeout(function(){
    inputHideTimer=null;
    if(!isTypingField(document.activeElement)) document.body.classList.remove("input-active");
  }, 160);
});
/* Deteksi keyboard dari visualViewport: kalau tinggi viewport menyusut
   jauh (keyboard naik) padahal fokus di kolom isian, pastikan pratinjau
   tersembunyi & kolom terlihat; kalau viewport pulih dan fokus sudah
   lepas, tampilkan pratinjau lagi. */
if(window.visualViewport){
  var vvBaseH = window.visualViewport.height;
  window.visualViewport.addEventListener("resize", function(){
    var h = window.visualViewport.height;
    if(h > vvBaseH) vvBaseH = h;
    if(isTypingField(document.activeElement) && h < vvBaseH*0.78){
      document.body.classList.add("input-active");
      keepFieldVisible(document.activeElement);
    } else if(h >= vvBaseH*0.92 && !isTypingField(document.activeElement)){
      document.body.classList.remove("input-active");
    }
  });
}
var btnShowPreview = $("btnShowPreview");
if(btnShowPreview){
  btnShowPreview.addEventListener("click", function(){
    if(document.activeElement && document.activeElement.blur) document.activeElement.blur();
    document.body.classList.remove("input-active");
    var sc = document.querySelector(".stage-card");
    if(sc) setTimeout(function(){ try{ sc.scrollIntoView({block:"start", behavior:"smooth"}); }catch(err){ sc.scrollIntoView(); } }, 60);
  });
}


/* ============ HALAMAN ADMIN — UPLOAD + HARGA JENIS PAKAIAN ============
   Template = induk, jenis pakaian = child-nya: upload jenis pakaian
   selalu masuk ke template induknya. Daftar child tiap template bisa
   dibuka-tutup (akordeon, bawaan tertutup) supaya halaman tidak penuh.
   Admin menentukan harga tambahan tiap jenis pakaian; upload baru
   bawaannya Rp0/pcs. Kerah & font pilihan umum, tambahan per pemain.
   Lengan panjang bukan kategori upload — itu pilihan lengan pada
   Baju Bola/Padel. Nama item bisa diisi sebelum upload (kosong =
   nama berkas) dan diubah lagi di daftar. Item langsung aktif untuk
   customer. Item bawaan yang tampil sekarang adalah dummy. */
function admUid(prefix){ return prefix + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2,7); }
var ADM_INPUT = {template:"admTplImg", garment:"admGarmentImg", collar:"admColImg", font:"admFontFile", extra:"admExtraImg"};
var ADM_NAME_INPUT = {template:"admTplName", collar:"admColName", font:"admFontName", extra:"admExtraName"};
var ADM_LABEL = {template:"Template", garment:"Jenis pakaian", collar:"Kerah", font:"Font", extra:"Tambahan"};
/* Konteks upload child: template induk + kolom nama/harganya. */
var _admGarmentCtx = null;
/* Akordeon jenis pakaian: hanya satu template terbuka pada satu waktu,
   dan semuanya tertutup saat admin pertama dibuka. */
var _admOpenTemplateId = null;
function admGarmentPriceValue(value){
  var n = Math.round(+value || 0);
  return Math.min(100000000, Math.max(0, n));
}
function admItems(kind){
  if(kind==="template") return TEMPLATES;
  if(kind==="garment") return GARMENTS;
  if(kind==="collar") return COLLARS;
  if(kind==="font") return FONTS;
  return EXTRAS;
}
function admFind(kind, id){
  var arr = admItems(kind);
  for(var i=0;i<arr.length;i++) if(arr[i].id===id) return arr[i];
  return null;
}
function refreshCatalogUI(){
  normalizeCatalog();
  fixGarmentRelation(state);
  designs.forEach(fixGarmentRelation);
  applyTplColors();
  renderAll();
  renderAdmin();
  persistCatalogSoon();
}
/* Keterangan child jenis pakaian: aturan kerah/lengan yang mengikuti
   bentuknya. Harganya sendiri diatur lewat kolom harga tambahan. */
function admGarmentMeta(g){
  return (g.shape==="bola" || g.shape==="padel") ? "Kerah & lengan bisa dipilih"
    : g.shape==="jaket" ? "Lengan panjang & kerah tegak bawaan"
    : "Tanpa lengan, kerah ikut pakaian";
}
function admGarmentPriceHTML(g){
  return '<label class="adm-price-field"><span>Harga tambahan</span>'
    + '<span class="adm-price-input"><span aria-hidden="true">Rp</span>'
    + '<input type="number" data-adm-garment-price="'+esc(g.id)+'" value="'+admGarmentPriceValue(g.add)+'" min="0" max="100000000" step="1000" inputmode="numeric" autocomplete="off" aria-label="Harga tambahan jenis pakaian '+esc(g.name)+' per pcs" />'
    + '<span aria-hidden="true">/pcs</span></span></label>';
}
function admItemHTML(kind, item, thumbHTML, meta, extraHTML){
  return '<div class="admin-item">'
    + '<div class="admin-thumb">'+thumbHTML+'</div>'
    + '<div class="grow"><input type="text" class="adm-item-name" data-adm-name="'+kind+':'+esc(item.id)+'" value="'+esc(item.name)+'" maxlength="30" autocomplete="off" aria-label="Nama '+esc(ADM_LABEL[kind].toLowerCase())+'" title="Klik untuk mengubah nama" /><small>'+esc(meta)+'</small></div>'
    + (extraHTML || "")
    + '<span class="admin-tag'+(item.uploaded?' up':'')+'">'+(item.uploaded?'Upload':'Dummy')+'</span>'
    + '<div class="admin-actions">'
    + '<button type="button" class="btn btn-danger" data-adm-del="'+kind+':'+esc(item.id)+'">Hapus</button>'
    + '</div></div>';
}
function renderAdmin(){
  var tpl = $("admTplList");
  if(tpl) tpl.innerHTML = TEMPLATES.map(function(t){
    var thumb = t.img ? '<img src="'+esc(t.img)+'" alt="" />'
      : '<span class="admin-swatches"><i style="background:'+esc(t.c1)+'"></i><i style="background:'+esc(t.c2)+'"></i><i style="background:'+esc(t.c3)+'"></i></span>';
    var kids = garmentsOfTemplate(t.id);
    var isOpen = _admOpenTemplateId===t.id;
    var kidsHTML = kids.map(function(g){
      var gThumb = g.img ? '<img src="'+esc(g.img)+'" alt="" />'
        : '<span style="font-size:11px;line-height:1.15;text-align:center;padding:4px">'+esc(g.name)+'</span>';
      return admItemHTML("garment", g, gThumb, admGarmentMeta(g), admGarmentPriceHTML(g));
    }).join("");
    return '<div class="adm-tpl-block">'
      + admItemHTML("template", t, thumb, t.desc || "Template")
      + '<button type="button" class="adm-children-toggle" data-adm-template-toggle="' + esc(t.id) + '" aria-expanded="' + isOpen + '" aria-controls="admChildren-' + esc(t.id) + '" aria-label="' + (isOpen ? "Tutup" : "Buka") + ' jenis pakaian template ' + esc(t.name) + '">'
      + '<span>Jenis pakaian <small>' + kids.length + ' item</small></span>'
      + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>'
      + '</button>'
      + '<div class="adm-children" id="admChildren-' + esc(t.id) + '"' + (isOpen ? '' : ' hidden') + '>'
      + '<div class="admin-list">' + kidsHTML + '</div>'
      + '<div class="adm-garment-upload-fields">'
      + '<div><label class="flabel" for="admGarmentName-' + esc(t.id) + '">Nama jenis pakaian</label>'
      + '<input type="text" class="adm-upload-name" id="admGarmentName-' + esc(t.id) + '" maxlength="30" placeholder="Kosongkan = nama berkas" autocomplete="off" aria-label="Nama jenis pakaian baru untuk template ' + esc(t.name) + '" /></div>'
      + '<div><label class="flabel" for="admGarmentPrice-' + esc(t.id) + '">Harga tambahan (Rp/pcs)</label>'
      + '<input type="number" class="adm-upload-price" id="admGarmentPrice-' + esc(t.id) + '" value="0" min="0" max="100000000" step="1000" inputmode="numeric" autocomplete="off" aria-label="Harga tambahan jenis pakaian baru untuk template ' + esc(t.name) + ' per pcs" /></div>'
      + '</div>'
      + '<button type="button" class="upload-zone" data-upload-kind="garment" data-template-id="' + esc(t.id) + '">'
      + '<span class="uz-big">+ Upload Jenis Pakaian ke ' + esc(t.name) + '</span>'
      + '<span class="uz-small">Klik atau seret gambar ke sini · PNG/JPG/WebP/SVG · bisa banyak sekaligus</span>'
      + '</button></div></div>';
  }).join("");
  var col = $("admColList");
  if(col) col.innerHTML = COLLARS.map(function(c){
    var thumb = c.img ? '<img src="'+esc(c.img)+'" alt="" />'
      : '<span style="font-size:11px;line-height:1.15;text-align:center;padding:4px">'+esc(COLLAR_SHAPES[c.shape]||c.shape)+'</span>';
    return admItemHTML("collar", c, thumb, c.uploaded ? "Gambar upload" : "Bentuk " + (COLLAR_SHAPES[c.shape]||c.shape));
  }).join("");
  var fon = $("admFontList");
  if(fon) fon.innerHTML = FONTS.map(function(f){
    var thumb = '<span style="font-family:\''+esc(String(f.family).replace(/'/g,""))+'\',sans-serif;font-weight:'+(f.weight||700)+'">10</span>';
    return admItemHTML("font", f, thumb, f.uploaded ? "Berkas font upload" : "Font bawaan");
  }).join("");
  var ext = $("admExtraList");
  if(ext){
    var customs = EXTRAS.filter(function(e){ return e.id!=="lengan-panjang"; });
    ext.innerHTML = customs.length ? customs.map(function(e){
      var thumb = e.img ? '<img src="'+esc(e.img)+'" alt="" />' : '<span>+</span>';
      return admItemHTML("extra", e, thumb, (e.price>0 ? rp(e.price)+"/pcs" : "Gratis"));
    }).join("") : '<p class="hint">Belum ada tambahan upload.</p>';
  }
  renderOrders();
}
/* Select jenis pakaian untuk upload template: bisa dicari (ketik
   "pad" -> Padel), pilihannya jenis yang biasa dipakai (Bola, Basket,
   Padel, Running, Jaket), default Baju Bola. Pilihan ini menjadi
   child pertama template hasil upload. */
var _admTplGarmentKind = GARMENT_KINDS[0];
var _admTplGarmentHighlight = -1;
var _admTplGarmentSuppressOpen = false;
function admTplGarmentKindByText(text){
  var q = String(text||"").trim().toLowerCase();
  if(!q) return null;
  for(var i=0;i<GARMENT_KINDS.length;i++){
    var k = GARMENT_KINDS[i];
    if(q===k.name.toLowerCase() || q===k.short.toLowerCase() || q===k.shape) return k;
  }
  var matches = GARMENT_KINDS.filter(function(k){
    return k.name.toLowerCase().indexOf(q)>=0 || k.short.toLowerCase().indexOf(q)>=0 || k.shape.indexOf(q)>=0;
  });
  return matches.length===1 ? matches[0] : null;
}
function admTplGarmentRenderList(filter){
  var list = $("admTplGarmentList"); if(!list) return;
  var q = String(filter||"").trim().toLowerCase();
  var matches = GARMENT_KINDS.filter(function(k){
    return !q || k.name.toLowerCase().indexOf(q)>=0 || k.short.toLowerCase().indexOf(q)>=0 || k.shape.indexOf(q)>=0;
  });
  _admTplGarmentHighlight = matches.length ? 0 : -1;
  list.innerHTML = matches.length ? matches.map(function(k, i){
    return '<button type="button" role="option" data-garment-shape="'+esc(k.shape)+'" aria-selected="'+(k.shape===_admTplGarmentKind.shape)+'" class="'+(i===0?"active":"")+'">'
      + '<span>'+esc(k.name)+'</span></button>';
  }).join("") : '<p class="search-select-empty">Tidak ada jenis pakaian yang cocok.</p>';
}
function admTplGarmentOpen(filter){
  var list = $("admTplGarmentList"), input = $("admTplGarmentSearch");
  if(!list || !input) return;
  admTplGarmentRenderList(filter);
  list.hidden = false;
  input.setAttribute("aria-expanded", "true");
}
function admTplGarmentClose(){
  var list = $("admTplGarmentList"), input = $("admTplGarmentSearch");
  if(list) list.hidden = true;
  if(input) input.setAttribute("aria-expanded", "false");
  _admTplGarmentHighlight = -1;
}
function admTplGarmentChoose(kind, focusInput){
  if(!kind) return;
  var changed = kind.shape!==_admTplGarmentKind.shape;
  _admTplGarmentKind = kind;
  var input = $("admTplGarmentSearch");
  if(input) input.value = kind.name;
  /* Ganti jenis pakaian = harga tambahan kembali ke bawaan Rp0. */
  var priceInput = $("admTplGarmentPrice");
  if(changed && priceInput) priceInput.value = "0";
  admTplGarmentClose();
  if(focusInput && input && document.activeElement!==input){
    _admTplGarmentSuppressOpen = true;
    input.focus();
  }
}
function admTplGarmentCommit(){
  var input = $("admTplGarmentSearch"); if(!input) return;
  var kind = admTplGarmentKindByText(input.value);
  if(kind && kind.shape!==_admTplGarmentKind.shape){
    _admTplGarmentKind = kind;
    var priceInput = $("admTplGarmentPrice");
    if(priceInput) priceInput.value = "0";
  }
  input.value = _admTplGarmentKind.name;
  admTplGarmentClose();
}
(function wireAdmTplGarmentSelect(){
  var wrap = $("admTplGarmentSelect"), input = $("admTplGarmentSearch"),
      list = $("admTplGarmentList"), toggle = $("admTplGarmentToggle");
  if(!wrap || !input || !list) return;
  input.addEventListener("focus", function(){
    if(_admTplGarmentSuppressOpen){ _admTplGarmentSuppressOpen = false; return; }
    admTplGarmentOpen("");
    input.select();
  });
  input.addEventListener("click", function(){ if(list.hidden) admTplGarmentOpen(""); });
  input.addEventListener("input", function(){ admTplGarmentOpen(input.value); });
  input.addEventListener("keydown", function(e){
    var opts = list.querySelectorAll("button[data-garment-shape]");
    if(e.key==="ArrowDown" || e.key==="ArrowUp"){
      e.preventDefault();
      if(list.hidden){ admTplGarmentOpen(""); return; }
      if(!opts.length) return;
      _admTplGarmentHighlight = e.key==="ArrowDown"
        ? Math.min(opts.length-1, _admTplGarmentHighlight+1)
        : Math.max(0, _admTplGarmentHighlight-1);
      opts.forEach(function(o, i){ o.classList.toggle("active", i===_admTplGarmentHighlight); });
    } else if(e.key==="Enter"){
      e.preventDefault();
      var kind = admTplGarmentKindByText(input.value);
      if(!kind && _admTplGarmentHighlight>=0 && opts[_admTplGarmentHighlight]){
        var shape = opts[_admTplGarmentHighlight].getAttribute("data-garment-shape");
        kind = GARMENT_KINDS.filter(function(k){ return k.shape===shape; })[0];
      }
      if(kind) admTplGarmentChoose(kind, false); else admTplGarmentCommit();
    } else if(e.key==="Escape"){
      admTplGarmentCommit();
    }
  });
  list.addEventListener("click", function(e){
    var btn = e.target.closest ? e.target.closest("button[data-garment-shape]") : null;
    if(!btn) return;
    var shape = btn.getAttribute("data-garment-shape");
    admTplGarmentChoose(GARMENT_KINDS.filter(function(k){ return k.shape===shape; })[0], true);
  });
  if(toggle) toggle.addEventListener("click", function(){
    if(list.hidden){ input.focus(); admTplGarmentOpen(""); }
    else admTplGarmentCommit();
  });
  wrap.addEventListener("focusout", function(e){
    if(e.relatedTarget && wrap.contains(e.relatedTarget)) return;
    admTplGarmentCommit();
  });
  document.addEventListener("pointerdown", function(e){
    if(!list.hidden && !wrap.contains(e.target)) admTplGarmentCommit();
  });
})();
/* nama item dari nama berkas: "galaxy-biru.png" -> "Galaxy Biru" */
function admNameFromFile(fileName, fallback){
  var name = String(fileName||"").replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  if(!name) return fallback;
  name = name.replace(/\b\w/g, function(ch){ return ch.toUpperCase(); });
  return name.slice(0, 30);
}
/* Bentuk child upload mengikuti namanya: "Jaket …" jadi jaket,
   "Padel …" jadi padel, dst. Nama lain mengikuti Baju Bola. Harga
   tambahannya tidak ditebak dari nama — admin yang menentukan,
   bawaannya Rp0/pcs. */
function admGarmentKind(name){
  var n = String(name || "").toLowerCase();
  for(var i=0;i<GARMENT_KINDS.length;i++){
    var k = GARMENT_KINDS[i];
    if(k.shape!=="bola" && n.indexOf(k.shape)>=0) return k;
  }
  if(n.indexOf("lari")>=0) return GARMENT_KINDS[3];
  return GARMENT_KINDS[0];
}
function admAddUpload(kind, file, dataUrl, customName, index, total, ctx){
  var name = customName
    ? (total > 1 && index > 0 ? (customName + " " + (index+1)).slice(0, 30) : customName)
    : admNameFromFile(file.name, ADM_LABEL[kind]);
  if(kind==="template"){
    var tplId = admUid("tpl");
    TEMPLATES.push({id:tplId, name:name, desc:"Upload admin",
      c1:"#141414", c2:"#e01e2e", c3:"#000000", t:"#ffffff",
      img:dataUrl, active:true, uploaded:true});
    /* Child pertama template baru mengikuti jenis pakaian yang
       dipilih admin di select (default Baju Bola) dan harga tambahan
       yang diisi admin (bawaan Rp0); jenis lain di-upload di dalam
       template ini. Template baru langsung dibuka akordeonnya. */
    var gkTpl = (ctx && ctx.garmentKind) || GARMENT_KINDS[0];
    GARMENTS.push({id:tplId+"-"+gkTpl.shape, templateId:tplId, name:gkTpl.name, short:gkTpl.short,
      shape:gkTpl.shape, add:admGarmentPriceValue(ctx && ctx.price), active:true, img:null, uploaded:false});
    _admOpenTemplateId = tplId;
  } else if(kind==="garment"){
    var parentId = ctx && ctx.templateId ? ctx.templateId : state.template;
    var gk = admGarmentKind(name);
    GARMENTS.push({id:admUid("pakaian"), templateId:parentId, name:name, short:name,
      add:admGarmentPriceValue(ctx && ctx.price), shape:gk.shape, img:dataUrl, active:true, uploaded:true});
    _admOpenTemplateId = parentId;
  } else if(kind==="collar"){
    COLLARS.push({id:admUid("kerah"), name:name, shape:"crew", img:dataUrl, active:true, uploaded:true});
  } else if(kind==="font"){
    var id = admUid("font");
    FONTS.push({id:id, name:name, family:"AdminFont-"+id, weight:700,
      outline:false, active:true, dataUrl:dataUrl, uploaded:true});
  } else if(kind==="extra"){
    EXTRAS.push({id:admUid("tambahan"), name:name, price:0, img:dataUrl, active:true, uploaded:true});
  }
}
function admHandleFiles(kind, files, ctx){
  var list = Array.prototype.slice.call(files || []);
  if(!list.length) return;
  var nameInput = ctx && ctx.nameInput ? ctx.nameInput : $(ADM_NAME_INPUT[kind]);
  var customName = nameInput ? nameInput.value.trim().slice(0, 30) : "";
  /* Jenis pakaian template diambil dari select saat upload dimulai. */
  if(kind==="template") admTplGarmentCommit();
  /* Harga tambahan jenis pakaian diambil saat upload dimulai;
     kolomnya bawaan 0 untuk upload baru. */
  var priceInput = kind==="template" ? $("admTplGarmentPrice")
    : (ctx && ctx.priceInput ? ctx.priceInput : null);
  var garmentPrice = admGarmentPriceValue(priceInput ? priceInput.value : 0);
  if(kind==="template") ctx = {garmentKind:_admTplGarmentKind, price:garmentPrice};
  else if(kind==="garment") ctx = {templateId:ctx && ctx.templateId, price:garmentPrice};
  var parentTpl = kind==="garment" && ctx && ctx.templateId ? tplById(ctx.templateId) : null;
  var added = 0, rejected = 0, pending = list.length;
  function done(){
    if(--pending > 0) return;
    if(added){
      if(nameInput && nameInput.value.trim().slice(0, 30)===customName) nameInput.value = "";
      if(priceInput && admGarmentPriceValue(priceInput.value)===garmentPrice) priceInput.value = "0";
      if(kind==="font") loadCustomFonts();
      refreshCatalogUI();
      var label = ADM_LABEL[kind] + (customName && added===1 ? " \u201c" + customName + "\u201d" : " (" + added + ")");
      var priceNote = garmentPrice>0 ? " Harga tambahan +" + rp(garmentPrice) + "/pcs." : " Harga tambahan Rp0/pcs.";
      if(parentTpl) toast(label + " terupload ke template " + parentTpl.name + " — sudah tampil untuk customer." + priceNote);
      else if(kind==="template") toast(label + " terupload — jenis pakaian " + ctx.garmentKind.name + " ada di dalamnya." + priceNote);
      else toast(label + " terupload — sudah tampil untuk customer.");
    }
    if(rejected) toast(rejected + " berkas ditolak — format salah atau lebih dari 8 MB.");
  }
  list.forEach(function(file, index){
    var okType = kind==="font" ? /\.(ttf|otf|woff2?)$/i.test(file.name) : /^image\//.test(file.type);
    if(!okType || file.size > 8*1024*1024){ rejected++; done(); return; }
    var reader = new FileReader();
    reader.onload = function(){
      var dataUrl = String(reader.result);
      if(kind==="font"){
        var ext = (file.name.split(".").pop() || "ttf").toLowerCase();
        dataUrl = dataUrl.replace(/^data:[^;]*;base64,/, "data:font/" + ext + ";base64,");
      }
      admAddUpload(kind, file, dataUrl, customName, index, list.length, ctx);
      added++;
      done();
    };
    reader.onerror = function(){ rejected++; done(); };
    reader.readAsDataURL(file);
  });
}
/* zona upload: klik untuk memilih berkas, atau seret & letakkan.
   Zona jenis pakaian membawa template induknya. */
function admZoneCtx(zone){
  if(!zone || zone.getAttribute("data-upload-kind")!=="garment") return null;
  var tplId = zone.getAttribute("data-template-id");
  return {templateId:tplId, nameInput:$("admGarmentName-" + tplId), priceInput:$("admGarmentPrice-" + tplId)};
}
Object.keys(ADM_INPUT).forEach(function(kind){
  var input = $(ADM_INPUT[kind]);
  if(input) input.addEventListener("change", function(){
    admHandleFiles(kind, input.files, kind==="garment" ? _admGarmentCtx : null);
    if(kind==="garment") _admGarmentCtx = null;
    input.value = "";
  });
});
$("adminView").addEventListener("click", function(e){
  var nav = e.target.closest ? e.target.closest("[data-admin-nav],[data-admin-goto]") : null;
  if(nav){
    showAdminPanel(nav.getAttribute("data-admin-nav") || nav.getAttribute("data-admin-goto"));
    return;
  }
  var tplToggle = e.target.closest ? e.target.closest("[data-adm-template-toggle]") : null;
  if(tplToggle){
    var toggleId = tplToggle.getAttribute("data-adm-template-toggle");
    _admOpenTemplateId = _admOpenTemplateId===toggleId ? null : toggleId;
    renderAdmin();
    return;
  }
  var detailBtn = e.target.closest ? e.target.closest("[data-order-detail]") : null;
  if(detailBtn){
    var oid = detailBtn.getAttribute("data-order-detail");
    _orderOpen[oid] = !_orderOpen[oid];
    renderOrders();
    return;
  }
  var copyBtn = e.target.closest ? e.target.closest("[data-order-copy]") : null;
  if(copyBtn){
    var co = orderById(copyBtn.getAttribute("data-order-copy"));
    if(co) copyText(orderText(co), "Orderan " + co.code + " disalin.");
    return;
  }
  var excelBtn = e.target.closest ? e.target.closest("[data-order-excel]") : null;
  if(excelBtn){
    var eo = orderById(excelBtn.getAttribute("data-order-excel"));
    if(eo) downloadOrderExcel(eo);
    return;
  }
  var pngBtn = e.target.closest ? e.target.closest("[data-order-png]") : null;
  if(pngBtn){
    var parts = String(pngBtn.getAttribute("data-order-png") || "").split(":");
    var po = orderById(parts[0]);
    if(po) downloadOrderDesignPng(po, parseInt(parts[1], 10) || 0, parts[2] === "back" ? "back" : "front");
    return;
  }
  var delBtn = e.target.closest ? e.target.closest("[data-order-del]") : null;
  if(delBtn){
    var delId = delBtn.getAttribute("data-order-del");
    var delOrder = orderById(delId);
    if(!delOrder) return;
    if(!delBtn.dataset.armed){
      delBtn.dataset.armed = "1"; delBtn.textContent = "Yakin hapus?";
      setTimeout(function(){ if(delBtn.isConnected){ delete delBtn.dataset.armed; delBtn.textContent = "Hapus"; } }, 3000);
      return;
    }
    bridge.deleteOrder(delId).then(function(){
      ORDERS = ORDERS.filter(function(o){ return o.id!==delId; });
      delete _orderOpen[delId];
      _ordersJson = "";
      renderOrders();
      refreshOrders();
      toast("Orderan " + delOrder.code + " dihapus.");
    }).catch(function(){
      renderOrders();
      toast("Gagal menghapus orderan — coba lagi.");
    });
    return;
  }
  var zone = e.target.closest ? e.target.closest("[data-upload-kind]") : null;
  if(zone){
    if(zone.getAttribute("data-upload-kind")==="garment") _admGarmentCtx = admZoneCtx(zone);
    var inp = $(ADM_INPUT[zone.getAttribute("data-upload-kind")]);
    if(inp) inp.click();
    return;
  }
  var btn = e.target.closest ? e.target.closest("[data-adm-del]") : null;
  if(btn){
    var raw = btn.getAttribute("data-adm-del");
    var kind = raw.split(":")[0], id = raw.slice(kind.length+1);
    admDelete(kind, id, btn);
  }
});
function admRename(kind, id, value){
  var name = String(value || "").trim().slice(0, 30);
  if(!name){ refreshCatalogUI(); toast("Nama tidak boleh kosong."); return; }
  var item = admFind(kind, id); if(!item) return;
  item.name = name;
  if(kind==="garment") item.short = name;
  refreshCatalogUI();
  toast("Nama " + ADM_LABEL[kind].toLowerCase() + " diubah jadi \u201c" + name + "\u201d.");
}
function admSetGarmentPrice(id, value){
  var item = admFind("garment", id); if(!item) return;
  item.add = admGarmentPriceValue(value);
  _admOpenTemplateId = item.templateId;
  refreshCatalogUI();
  toast("Harga tambahan " + item.name + " diubah jadi " + (item.add>0 ? "+" + rp(item.add) : rp(0)) + "/pcs.");
}
$("adminView").addEventListener("change", function(e){
  var statusSel = e.target.closest ? e.target.closest("[data-order-status]") : null;
  if(statusSel){
    var so = orderById(statusSel.getAttribute("data-order-status"));
    if(so && ORDER_STATUS[statusSel.value]){
      var nextStatus = statusSel.value;
      bridge.updateOrderStatus(so.id, nextStatus).then(function(){
        so.status = nextStatus;
        _ordersJson = "";
        renderOrders();
        refreshOrders();
        toast("Status " + so.code + " diubah jadi " + ORDER_STATUS[so.status] + ".");
      }).catch(function(){
        renderOrders();
        toast("Gagal mengubah status — coba lagi.");
      });
    }
    return;
  }
  var priceInp = e.target.closest ? e.target.closest("[data-adm-garment-price]") : null;
  if(priceInp){
    admSetGarmentPrice(priceInp.getAttribute("data-adm-garment-price"), priceInp.value);
    return;
  }
  var inp = e.target.closest ? e.target.closest("[data-adm-name]") : null;
  if(!inp) return;
  var raw = inp.getAttribute("data-adm-name");
  var kind = raw.split(":")[0];
  admRename(kind, raw.slice(kind.length+1), inp.value);
});
$("adminView").addEventListener("keydown", function(e){
  if(e.key!=="Enter") return;
  var inp = e.target.closest ? e.target.closest("[data-adm-name],[data-adm-garment-price]") : null;
  if(inp){ e.preventDefault(); inp.blur(); }
});
$("adminView").addEventListener("dragover", function(e){
  var zone = e.target.closest ? e.target.closest("[data-upload-kind]") : null;
  if(zone){ e.preventDefault(); zone.classList.add("drag"); }
});
$("adminView").addEventListener("dragleave", function(e){
  var zone = e.target.closest ? e.target.closest("[data-upload-kind]") : null;
  if(zone) zone.classList.remove("drag");
});
$("adminView").addEventListener("drop", function(e){
  var zone = e.target.closest ? e.target.closest("[data-upload-kind]") : null;
  if(!zone) return;
  e.preventDefault();
  zone.classList.remove("drag");
  admHandleFiles(zone.getAttribute("data-upload-kind"), e.dataTransfer && e.dataTransfer.files, admZoneCtx(zone));
});
function admDelete(kind, id, btn){
  var item = admFind(kind, id); if(!item) return;
  if(kind==="garment" && garmentsOfTemplate(item.templateId).length<=1){
    toast("Minimal satu jenis pakaian harus ada di template " + tplById(item.templateId).name + ".");
    return;
  }
  if(kind!=="extra" && kind!=="garment" && admItems(kind).length<=1){ toast("Minimal satu " + ADM_LABEL[kind].toLowerCase() + " harus ada."); return; }
  if(!btn.dataset.armed){
    btn.dataset.armed = "1"; btn.textContent = "Yakin hapus?";
    setTimeout(function(){ if(btn.isConnected){ delete btn.dataset.armed; btn.textContent = "Hapus"; } }, 3000);
    return;
  }
  var arr = admItems(kind);
  arr.splice(arr.indexOf(item), 1);
  if(kind==="template"){
    if(_admOpenTemplateId===id) _admOpenTemplateId = null;
    /* Hapus induk = child jenis pakaiannya ikut terhapus. */
    GARMENTS = GARMENTS.filter(function(g){ return g.templateId!==id; });
    var fb = (TEMPLATES.filter(function(t){ return t.active; })[0] || TEMPLATES[0]).id;
    if(state.template===id) state.template = fb;
    designs.forEach(function(d){ if(d.template===id) d.template = fb; });
    fixGarmentRelation(state);
    designs.forEach(fixGarmentRelation);
  } else if(kind==="garment"){
    /* Penggantinya child lain dari template yang sama. */
    var repl = garmentForTemplate(item.templateId, item.shape);
    if(repl){
      if(state.garment===id) state.garment = repl.id;
      designs.forEach(function(d){ if(d.garment===id) d.garment = repl.id; });
    }
  } else if(kind==="collar"){
    var fc = (COLLARS.filter(function(c){ return c.active; })[0] || COLLARS[0]).id;
    if(state.collar===id) state.collar = fc;
    designs.forEach(function(d){ if(d.collar===id) d.collar = fc; });
  } else if(kind==="font"){
    var ff = (FONTS.filter(function(f){ return f.active; })[0] || FONTS[0]).id;
    if(state.font===id) state.font = ff;
    designs.forEach(function(d){ if(d.font===id) d.font = ff; });
  } else if(kind==="extra"){
    state.roster.forEach(function(pl){ if(pl.tambahan===id) pl.tambahan = ""; });
  }
  refreshCatalogUI();
  toast(kind==="template" ? item.name + " beserta jenis pakaiannya dihapus." : item.name + " dihapus.");
}
/* konfigurasi katalog: unduh / impor / reset */
function applyCatalog(cat){
  if(!cat || !Array.isArray(cat.templates) || !cat.templates.length
     || !Array.isArray(cat.collars) || !cat.collars.length
     || !Array.isArray(cat.fonts) || !cat.fonts.length) return false;
  TEMPLATES = cat.templates;
  if(Array.isArray(cat.garments) && cat.garments.length) GARMENTS = cat.garments;
  COLLARS = cat.collars;
  FONTS = cat.fonts;
  EXTRAS = Array.isArray(cat.extras) ? cat.extras : EXTRAS;
  if(!extraById("lengan-panjang")) EXTRAS.unshift({id:"lengan-panjang", name:"Lengan panjang", price:15000, active:true, img:null, kind:"sleeve"});
  SLEEVE = cat.sleeve && typeof cat.sleeve==="object" ? cat.sleeve : SLEEVE;
  normalizeCatalog();
  function fixId(arr, current){
    for(var i=0;i<arr.length;i++) if(arr[i].id===current) return current;
    var act = arr.filter(function(x){ return x.active; })[0];
    return (act || arr[0]).id;
  }
  state.template = fixId(TEMPLATES, state.template);
  fixGarmentRelation(state);
  state.collar = fixId(COLLARS, state.collar);
  state.font = fixId(FONTS, state.font);
  designs.forEach(function(d){
    d.template = fixId(TEMPLATES, d.template);
    fixGarmentRelation(d);
    d.collar = fixId(COLLARS, d.collar);
    d.font = fixId(FONTS, d.font);
    if(!SLEEVE.active) d.sleeve = "pendek";
  });
  if(!SLEEVE.active) state.sleeve = "pendek";
  state.roster.forEach(function(pl){
    if(pl.tambahan && !extraById(pl.tambahan)) pl.tambahan = "";
    if(!SLEEVE.active && pl.tambahan==="lengan-panjang") pl.tambahan = "";
  });
  loadCustomFonts();
  refreshCatalogUI();
  return true;
}
$("btnAdmExport").addEventListener("click", function(){
  var blob = new Blob([JSON.stringify(snapshotCatalog(), null, 2)], {type:"application/json"});
  var url = URL.createObjectURL(blob);
  var a = document.createElement("a");
  a.href = url; a.download = "konfigurasi-katalog-jersey.json";
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(function(){ URL.revokeObjectURL(url); }, 2000);
  toast("Konfigurasi katalog diunduh.");
});
$("btnAdmImport").addEventListener("click", function(){ $("admImportFile").click(); });
$("admImportFile").addEventListener("change", function(){
  var file = this.files && this.files[0];
  this.value = "";
  if(!file) return;
  var reader = new FileReader();
  reader.onload = function(){
    var cat = null;
    try{ cat = JSON.parse(reader.result); }catch(e){}
    if(cat && applyCatalog(cat)) toast("Konfigurasi katalog dimuat — halaman customer sudah mengikuti.");
    else toast("Berkas konfigurasi tidak valid.");
  };
  reader.readAsText(file);
});
$("btnAdmReset").addEventListener("click", function(){
  var btn = $("btnAdmReset");
  if(!btn.dataset.armed){
    btn.dataset.armed = "1"; btn.textContent = "Yakin reset ke bawaan?";
    setTimeout(function(){ if(btn.isConnected){ delete btn.dataset.armed; btn.textContent = "Reset ke Dummy"; } }, 3000);
    return;
  }
  delete btn.dataset.armed; btn.textContent = "Reset ke Dummy";
  applyCatalog(JSON.parse(JSON.stringify(DEFAULT_CATALOG)));
  toast("Katalog kembali ke dummy.");
});
/* buka / tutup halaman admin */
$("btnOpenAdmin").addEventListener("click", function(){
  document.body.classList.add("admin-open");
  $("adminView").hidden = false;
  renderAdmin();
  refreshOrders();
  loadAdminWa();
  window.scrollTo(0, 0);
});
$("btnCloseAdmin").addEventListener("click", function(){
  document.body.classList.remove("admin-open");
  $("adminView").hidden = true;
  renderAll();
  window.scrollTo(0, 0);
});


/* ============ JEMBATAN SERVER ============
   Katalog (termasuk hasil upload admin) dan orderan customer
   tersimpan di server lewat `bridge` dari App.tsx. Katalog dimuat
   sekali saat halaman dibuka; sesudah itu tiap perubahan katalog
   (upload, ubah nama, hapus, impor, reset) disimpan otomatis.
   Orderan dimuat saat buka, saat admin dibuka, dan berkala. */
var _catalogReady = false;
var _applyingServerCatalog = false;
var _persistTimer = null;
var _ordersJson = "";
function persistCatalogSoon(){
  if(_applyingServerCatalog) return;
  if(!_catalogReady){
    toast("Katalog belum tersambung ke server — perubahan belum tersimpan.");
    return;
  }
  if(_persistTimer) clearTimeout(_persistTimer);
  _persistTimer = setTimeout(function(){
    _persistTimer = null;
    bridge.saveCatalog(snapshotCatalog()).catch(function(){
      toast("Gagal menyimpan katalog ke server — coba lagi.");
    });
  }, 400);
}
function refreshOrders(){
  bridge.listOrders().then(function(result){
    var j = JSON.stringify(result);
    if(j === _ordersJson) return;
    _ordersJson = j;
    ORDERS = result.orders;
    ORDER_STATS = result.stats;
    renderOrders();
  }).catch(function(){});
}
function loadServerData(){
  loadAdminWa();
  bridge.loadCatalog().then(function(cat){
    if(cat){
      _applyingServerCatalog = true;
      try{ applyCatalog(cat); } finally { _applyingServerCatalog = false; }
    }
    _catalogReady = true;
    _catalogLoadSettled = true;
  }).catch(function(){
    _catalogLoadSettled = true;
    toast("Katalog server gagal dimuat — menampilkan dummy.");
  });
  /* Admin hanya untuk pemilik: customer tidak melihat tombol Admin
     dan tidak memuat daftar orderan (server juga menolaknya). */
  bridge.isAdmin().then(function(owner){
    if(owner === false){
      var btn = $("btnOpenAdmin");
      if(btn) btn.hidden = true;
      return;
    }
    if(owner === true){
      refreshOrders();
      setInterval(refreshOrders, 30000);
    }
  }).catch(function(){});
}

/* ============ INIT ============ */
applyTplColors();
syncExtraUI();
syncSizeUI();
loadCustomFonts();
renderAdmin();
renderTplGrid();
renderAll();
loadServerData();
})();
}
