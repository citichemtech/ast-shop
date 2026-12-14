/**
 * ทางเข้าของระบบ — หน้าเว็บและฟังก์ชันที่หน้าจอเรียก
 *
 * แอปถูกเสิร์ฟจาก Apps Script เอง (HtmlService) ไม่ได้อยู่บน GitHub Pages แล้ว
 * ผลคือ
 *   - ล็อกอินเป็นของ Google ล้วน ๆ ไม่มีรหัสฝังในไฟล์ให้ใครอ่านได้อีก
 *   - หน้าจอกับหลังบ้านอยู่โดเมนเดียวกัน ไม่ต้องยุ่งกับ CORS
 *   - Session.getActiveUser() บอกได้จริงว่าใครกดบันทึก
 */

var ALLOW_DOMAIN = 'chem-inno-tech.com';

/* --------------------------------------------------------------- สิทธิ์เข้าใช้ */

function whoami_() {
  var email = '';
  try { email = Session.getActiveUser().getEmail() || ''; } catch (e) { email = ''; }
  return String(email).trim().toLowerCase();
}

/** รายชื่อเพิ่มเติมที่อนุญาต เก็บที่ Script Properties คีย์ ALLOW_EMAILS คั่นด้วยจุลภาค */
function allowExtra_() {
  var raw = PropertiesService.getScriptProperties().getProperty('ALLOW_EMAILS') || '';
  return raw.toLowerCase().split(/[\s,;]+/).filter(function (x) { return x.indexOf('@') > 0; });
}

/**
 * ใครเปิดชีทของร้านได้ คนนั้นใช้แอปได้
 *
 * เดิมตรงนี้อ่านรายชื่อผู้แก้ไขจาก Drive มาเทียบ ซึ่งพังเงียบ ๆ กับของจริง:
 * แอป deploy แบบ "ทำงานในชื่อผู้ใช้ที่เข้าถึง" ดังนั้น DriveApp จึงถามในนามพนักงาน
 * ไม่ใช่ในนามเจ้าของ และคนที่เป็นแค่ผู้แก้ไขมักอ่านรายชื่อผู้ร่วมงานไม่ได้
 * ผลคือได้รายชื่อว่าง แล้วปฏิเสธคนที่เจ้าของแชร์ชีทให้เรียบร้อยแล้วจริง ๆ
 *
 * จึงเปลี่ยนมาถามตรง ๆ ว่า "บัญชีนี้เปิดชีทได้ไหม" ให้ Google ตอบเอง ไม่ต้องอ่าน ACL
 * ตรงกับความจริงกว่าเดิมด้วย เพราะสิ่งที่แอปทำได้ก็คือสิ่งที่บัญชีนั้นทำกับชีทได้อยู่แล้ว
 * ส่วนการเขียนยังมี Google กันอีกชั้น คนที่มีสิทธิ์แค่ดูจะบันทึกออเดอร์ไม่ผ่านอยู่ดี
 */
function canOpenSheet_() {
  var cache = CacheService.getUserCache();      // แคชรายคน ไม่ใช่ก้อนเดียวใช้ร่วมกันทั้งระบบ
  if (cache.get('sheetOk') === '1') return true;
  try {
    SpreadsheetApp.openById(SHEET_ID).getName();
  } catch (err) {
    Logger.log('เปิดชีทในนามผู้ใช้ไม่ได้: ' + err.message);
    return false;   // ไม่แคชคำว่า "ไม่ได้" — พอเจ้าของแชร์ชีทให้ ต้องเข้าได้ทันทีไม่ต้องรอ
  }
  cache.put('sheetOk', '1', 300);
  return true;
}

/**
 * ปิดประตูแบบ fail-closed — ถ้าระบบไม่รู้ว่าใครเรียก ให้ปฏิเสธไว้ก่อน
 * ห้ามแก้ให้ผ่านเมื่ออีเมลว่าง เพราะนั่นคือกรณีที่คนนอกเข้ามาพอดี
 *
 * ผ่านได้ 3 ทาง — ทางไหนก็ได้
 *   1. เปิดชีทของร้านได้ (ทางปกติ — เจ้าของแชร์ชีทให้ ก็ใช้ได้เลย)
 *   2. อีเมลลงท้ายด้วยโดเมนบริษัท
 *   3. มีชื่อใน ALLOW_EMAILS ที่ Script Properties
 */
/**
 * บัญชีนี้ "แก้ไข" ชีทได้ไหม — คนละเรื่องกับ "เปิดได้"
 *
 * 25 พ.ย. 69 เจ้าของร้านคีย์ออเดอร์ไม่ได้ ขึ้น "คุณไม่มีสิทธิ์เข้าถึงเอกสารที่ต้องการ"
 * ทั้งที่หน้าจอเปิดได้ ค้นลูกค้าได้ ดูออเดอร์เก่าได้หมด
 * เพราะสิทธิ์ "ผู้อ่าน" เปิดชีทได้และอ่านได้ครบ แต่พอถึงวินาทีที่เขียนถึงจะพัง
 * ด่านเดิมถามแค่ว่า "เปิดได้ไหม" จึงปล่อยผ่าน แล้วไปล้มตอนเขียนด้วยข้อความ
 * ดิบ ๆ ของกูเกิลที่ไม่บอกเลยว่าต้องทำอะไรต่อ
 *
 * คืน true/false เมื่อรู้แน่ · คืน null เมื่อตรวจไม่ได้ (เช่นสิทธิ์ไดรฟ์ยังไม่ได้ขอ)
 * ตรวจไม่ได้ให้ "ปล่อยผ่าน" เหมือนเดิมเสมอ — ด่านนี้มีไว้อธิบาย ไม่ได้มีไว้กันคนเพิ่ม
 */
function canEditSheet_() {
  var cache = CacheService.getUserCache();
  var hit = cache.get('sheetEdit');
  if (hit === '1') return true;
  if (hit === '0') return false;
  try {
    var acc = String(DriveApp.getFileById(SHEET_ID).getAccess(Session.getEffectiveUser()));
    /* OWNER · EDIT = เขียนได้ · VIEW · COMMENT = อ่านอย่างเดียว */
    var ok = (acc === 'OWNER' || acc === 'EDIT');
    cache.put('sheetEdit', ok ? '1' : '0', 120);
    return ok;
  } catch (err) {
    /* ไม่ได้แปลว่าเขียนไม่ได้ — แปลว่าถามไม่ได้ เช่นยังไม่ได้ขออนุญาตไดรฟ์ */
    return null;
  }
}

function requireStaff_() {
  var email = whoami_();
  if (!email) {
    throw new Error('ระบบไม่ทราบว่าคุณเป็นใคร — ตอน deploy ให้เลือก "ทำงานในชื่อ: ' +
      'ผู้ใช้ที่เข้าถึงเว็บแอป" แล้วเปิดลิงก์ใหม่อีกครั้ง');
  }
  /* รู้แน่ ๆ ว่าอ่านได้อย่างเดียว ต้องบอกตั้งแต่ตรงนี้ ไม่ใช่ปล่อยไปล้มตอนกดบันทึก */
  if (canEditSheet_() === false) {
    throw new Error('บัญชี ' + email + ' เปิดชีทของร้านได้ แต่มีสิทธิ์ "ผู้อ่าน" อย่างเดียว ' +
      'จึงดูข้อมูลได้แต่บันทึกอะไรไม่ได้\n\n' +
      'วิธีแก้: เปิดไฟล์ https://docs.google.com/spreadsheets/d/' + SHEET_ID + '/edit\n' +
      'กดปุ่ม แชร์ หาอีเมล ' + email + ' แล้วเปลี่ยนจาก "ผู้อ่าน" เป็น "ผู้แก้ไข" กดบันทึก ' +
      'จากนั้นรอสักครู่แล้วเปิดแอปใหม่');
  }
  if (canOpenSheet_()) return email;

  var suffix = '@' + ALLOW_DOMAIN;
  var inDomain = ALLOW_DOMAIN && email.length > suffix.length &&
    email.substring(email.length - suffix.length) === suffix;
  if (inDomain || allowExtra_().indexOf(email) > -1) return email;

  throw new Error('บัญชี ' + email + ' ยังไม่มีสิทธิ์ใช้ระบบนี้ — ' +
    'ให้เจ้าของร้านแชร์ชีทให้บัญชีนี้แบบ "ผู้แก้ไข" แล้วลองใหม่');
}

/* ------------------------------------------------------------------ หน้าเว็บ */

/**
 * ลิงก์ขอหน้าร้านมาไหม — รับทุกแบบที่คนพิมพ์จริง
 *
 * ?shop=1 · ?Shop=1 · ?SHOP=yes · ?shop=true ต้องได้หน้าร้านเหมือนกันหมด
 * ของเดิมรับแค่ shop ตัวเล็กเป๊ะ ๆ พิมพ์ S ใหญ่ทีเดียวก็ตกไปเจอหน้าล็อกอินของหลังร้าน
 * โดยไม่มีอะไรบอกว่าพิมพ์ผิดตรงไหน — เสียเวลาหาสาเหตุกันจริงมาแล้ว
 *
 * "0" กับ "false" ถือว่าไม่เอา เผื่อวันหลังมีลิงก์ที่ปิดหน้าร้านด้วยพารามิเตอร์
 */
function wantShop_(e) {
  var par = e && e.parameter;
  if (!par) return false;
  for (var k in par) {
    if (String(k).toLowerCase() !== 'shop') continue;
    var v = String(par[k] == null ? '' : par[k]).trim().toLowerCase();
    return !(v === '0' || v === 'false' || v === 'no');
  }
  return false;
}

function doGet(e) {
  /* มีกุญแจติดมาในลิงก์ = ลูกค้าเปิดหน้าจ่ายเงินของออเดอร์ใบหนึ่ง
     ไม่ใช่พนักงานเปิดหลังร้าน — คนละหน้า คนละสิทธิ์ คนละข้อมูลที่เห็น

     ตรวจแค่ว่า "มีพารามิเตอร์ p มาไหม" ตรงนี้ ยังไม่ตัดสินว่ากุญแจถูกหรือผิด
     กุญแจผิดต้องได้หน้าลูกค้าที่บอกว่าลิงก์ใช้ไม่ได้ ไม่ใช่ตกไปเจอหน้าล็อกอิน
     ของหลังร้าน ซึ่งจะทำให้ลูกค้าเห็นว่ามีระบบหลังร้านอยู่ตรงนี้ */
  var key = (e && e.parameter && e.parameter.p) ? String(e.parameter.p) : '';
  if (key) return pubPage_(key);

  /* ?shop=1 = หน้าร้านที่ลูกค้าเปิดเอง — ไม่ต้องล็อกอิน ไม่ต้องมีกุญแจ
     ต้องมาก่อนด่าน requireStaff_ ข้างล่าง ไม่งั้นลูกค้าจะเจอหน้าให้ล็อกอิน
     แล้วรู้ว่ามีระบบหลังร้านซ่อนอยู่ที่ลิงก์นี้ */
  if (wantShop_(e)) return shopPage_();

  var email;
  try {
    email = requireStaff_();
  } catch (err) {
    return HtmlService.createHtmlOutput(
      '<div style="font:16px/1.7 system-ui;padding:32px;max-width:520px;margin:auto">' +
      '<h2 style="margin:0 0 12px">เข้าใช้ระบบไม่ได้</h2>' +
      '<p>' + escapeHtml_(err.message) + '</p></div>'
    ).setTitle('AST — เข้าใช้ระบบไม่ได้');
  }
  var t = HtmlService.createTemplateFromFile('Index');
  t.staffEmail = email;
  var out = t.evaluate()
    .setTitle('AST — คีย์ออเดอร์')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
  /* ไอคอนตอนกด "เพิ่มไปยังหน้าจอหลัก" — ถ้าไม่ใส่ Chrome จะขึ้นตัว G สีเทาของ Google
     ใช้ตรา STOCK LIST ไม่ใช่โลโก้ AST เพื่อให้แยกออกจากไอคอนแอปหน้าร้านบนจอเดียวกัน
     ครอบ try ไว้เพราะถ้าลิงก์รูปมีปัญหา ห้ามพาให้ทั้งหน้าเปิดไม่ขึ้น */
  try { out.setFaviconUrl(APP_ICON_URL); } catch (e) { Logger.log('ตั้งไอคอนไม่ได้: ' + e.message); }
  return out;
}

function include_(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

function escapeHtml_(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/* ------------------------------------------------- ข้อมูลตั้งต้นสำหรับหน้าจอ */

/** สินค้าทั้งหมด + ยอดคงเหลือ + ตัวเลือก dropdown + ล็อตที่ยังมีของ */
function getBootstrap() {
  var email = requireStaff_();
  var cfg = cfgGet_();
  var ss = ss_();
  /* ผ่าน jsonSafe_ ก่อนเสมอ — ยอดคงเหลือหรือราคาที่เป็น #REF! ในชีท
     ทำให้ทั้งก้อนส่งไม่ได้ แล้วแอปเปิดไม่ขึ้นเลยแม้แต่หน้าเดียว */
  return jsonSafe_({
    staff: email,
    shop: cfg.shop,
    /* ไฟล์ที่แอปผูกอยู่จริง ๆ — ในไดรฟ์มีไฟล์ชื่อคล้ายกันหลายอัน
       เคยเสียเวลาทั้งคืนเพราะแก้อยู่คนละไฟล์กับที่แอปเขียน
       โชว์ไว้ในแอปให้กดเปิดได้เลย จะได้ไม่ต้องเดากันอีก */
    file: { name: ss.getName(), url: ss.getUrl() },
    vatRate: cfg.vatRate,
    /* จุดสั่งซื้อกลาง ใช้กับสินค้าที่ไม่ได้ตั้งจุดสั่งซื้อของตัวเองไว้ */
    reorderDefault: cfg.reorder,
    lists: cfgLists_(),
    app: appCfg_(),
    products: readProducts_(),
    lots: readLotSummary_(),
    nextNo: peekNextOrderNo_()
  });
}

/**
 * สินค้าทั้งหมดจากชีท ฐานสินค้า
 *
 * skipStock = ข้ามการอ่านชีท สต๊อกคงเหลือ สำหรับคนเรียกที่ไม่ได้ใช้ยอดคงเหลือ
 * (หน้าแก้ข้อมูลร้านเป็นตัวอย่าง — ต้องการแค่ชื่อ ราคา รูป)
 * ชีทสต๊อกเป็นสูตรทั้งใบ อ่านทีหนึ่งกินเวลาพอ ๆ กับอ่านฐานสินค้าทั้งชีท
 */
/**
 * เวลาจากช่องวันเวลา เอาแค่ ชม.:นาที
 *
 * ชีทคืนค่ามาเป็น Date ถ้าช่องตั้งรูปแบบเป็นวันเวลา แต่ถ้าเคยถูกพิมพ์ทับด้วยมือ
 * จะได้เป็นข้อความ จึงรับทั้งสองแบบ อ่านไม่ออกคืนค่าว่าง ไม่เดาเป็นเที่ยงคืน
 */
function hhmm_(v) {
  if (v instanceof Date && !isNaN(v.getTime())) {
    return Utilities.formatDate(v, tz_(), 'HH:mm');
  }
  var t = String(v == null ? '' : v).trim();
  if (!t) return '';
  var m = /(\d{1,2}):(\d{2})/.exec(t);
  if (!m) return '';
  return ('0' + m[1]).slice(-2) + ':' + m[2];
}

function readProducts_(skipStock) {
  var rows = readAll_('prod');
  var stock = skipStock ? {} : readStock_();
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    var sku = String(rows[i][SH.prod.IN.sku - 1] || '').trim();
    if (!sku) continue;
    out.push({
      sku: sku,
      row: DATA_ROW + i,
      group: String(rows[i][SH.prod.IN.group - 1] || ''),
      name: String(rows[i][SH.prod.IN.name - 1] || ''),
      unit: String(rows[i][SH.prod.IN.unit - 1] || 'ชิ้น'),
      perPack: Number(rows[i][SH.prod.IN.perPack - 1] || 1),
      /* ต้นทุนว่างต้องคงความว่างไว้ ไม่ใช่แปลงเป็นศูนย์
         ว่าง = ยังไม่รู้ต้นทุน · 0 = รู้ว่าไม่มีต้นทุน — คนละความหมาย
         และเป็นตัวที่ใช้ตัดสินว่าของที่พิมพ์ชื่อเองซ้ำ ควรใช้รหัสเดิมหรือรหัสใหม่ */
      cost: (rows[i][SH.prod.IN.cost - 1] === '' ||
             rows[i][SH.prod.IN.cost - 1] === null ||
             rows[i][SH.prod.IN.cost - 1] === undefined)
              ? '' : Number(rows[i][SH.prod.IN.cost - 1] || 0),
      price: Number(rows[i][SH.prod.IN.price - 1] || 0),
      /* จุดสั่งซื้อ — ว่างไว้ = ใช้ค่ากลางจากชีท ตั้งค่า
         หน้าจอเอาไปเทียบกับยอดคงเหลือ แล้วเตือนว่าตัวไหนต้องสั่งเพิ่ม */
      reorder: (rows[i][SH.prod.IN.reorder - 1] === '' ||
                rows[i][SH.prod.IN.reorder - 1] === null ||
                rows[i][SH.prod.IN.reorder - 1] === undefined)
                 ? null : Number(rows[i][SH.prod.IN.reorder - 1] || 0),
      remain: stock[sku] === undefined ? null : stock[sku],
      /* สี่ช่องนี้ใช้เฉพาะหน้าร้านที่ลูกค้าเปิดเอง ชีทเก่าที่ยังไม่มีคอลัมน์จะได้ค่าว่าง */
      web: rows[i][SH.prod.IN.web - 1],
      img: String(rows[i][SH.prod.IN.img - 1] || ''),
      img2: String(rows[i][SH.prod.IN.img2 - 1] || ''),
      tag: String(rows[i][SH.prod.IN.tag - 1] || '')
    });
  }
  return out;
}

/**
 * กางหลักฐานให้ดูว่าเขียนอะไรลงไป และสูตรของชีทนับอะไร
 *
 * มีไว้ให้ข้อความ error ตอนนับสต๊อกไม่ผ่าน บอกได้พอที่จะลงมือแก้ต่อ
 * ไม่ใช่บอกว่า "อาจจะเพราะ..." แล้วทิ้งให้ไปเดาเอง
 */
function countWhyDump_(plan, upType, dnType, wrRecv) {
  var out = [];
  out.push('ระบบลงอะไรไปในชีท ' + SH.recv.name);
  for (var i = 0; i < plan.lines.length; i++) {
    var L = plan.lines[i];
    if (!L.diff) { out.push('  ' + L.sku + ' : ส่วนต่าง 0 ไม่ต้องลงแถว'); continue; }
    out.push('  ' + L.sku + ' : ประเภท "' + (L.diff > 0 ? upType : dnType) +
      '" จำนวน ' + Math.abs(L.diff) + ' (ยอดเดิม ' + L.was + ' → ' + L.counted + ')');
  }
  out.push('  รวม ' + wrRecv.length + ' แถว แถวที่ ' + (wrRecv.join(', ') || '-'));

  var fx = stockTypeWords_();
  out.push('');
  out.push('สูตรของชีท ' + SH.stock.name + ' นับคำพวกนี้');
  out.push('  ช่องรับเข้า : ' + (fx.up.length ? fx.up.join(' · ') : '(อ่านสูตรไม่ออก)'));
  out.push('  ช่องปรับลด : ' + (fx.down.length ? fx.down.join(' · ') : '(อ่านสูตรไม่ออก)'));

  /* แถวที่สูตรพัง (#REF!) คือกรณีที่เกิดจริงกับชีทนี้มาแล้ว ตอนลบแถวออกจาก ฐานสินค้า
     แถวแบบนั้นจะนิ่งค้างตลอด ลงอะไรไปยอดก็ไม่ขยับ — ต้องฟ้องให้เห็น */
  var broke = countBrokenRows_(plan.lines);
  if (broke.length) {
    out.push('');
    out.push('⚠ แถวในชีท ' + SH.stock.name + ' ที่สูตรพังอยู่');
    for (var b = 0; b < broke.length; b++) out.push('  ' + broke[b]);
    out.push('  แถวที่สูตรขึ้น #REF! จะนิ่งค้างตลอด ลงอะไรไปยอดก็ไม่ขยับ');
    out.push('  ต้องซ่อมสูตรแถวนั้นในชีทก่อน (ลากสูตรจากแถวที่ยังดีลงมาทับ)');
  }
  return out.join('\n');
}

/** แถวของ SKU พวกนี้ในชีทสต๊อก มีสูตรที่พังอยู่ไหม */
function countBrokenRows_(lines) {
  var out = [];
  try {
    var s = sheet_('stock');
    var last = s.getLastRow();
    if (last < DATA_ROW) return out;
    var n = last - DATA_ROW + 1;
    var want = {};
    for (var i = 0; i < lines.length; i++) want[lines[i].sku] = 1;
    var v = s.getRange(DATA_ROW, 1, n, SH.stock.remain).getValues();
    var f = s.getRange(DATA_ROW, 1, n, SH.stock.remain).getFormulas();
    for (var r = 0; r < n; r++) {
      var sku = String(v[r][SH.stock.sku - 1] || '').trim();
      if (!sku || !want[sku]) continue;
      var hit = [];
      for (var c = 0; c < f[r].length; c++) {
        if (String(f[r][c]).indexOf('#REF!') > -1) hit.push(colLetter_(c + 1));
      }
      if (hit.length) {
        out.push(sku + ' อยู่แถว ' + (DATA_ROW + r) + ' — สูตรพังที่คอลัมน์ ' + hit.join(', '));
      }
    }
  } catch (e) {
    Logger.log('ตรวจแถวสูตรพังไม่ได้: ' + e.message);
  }
  return out;
}

/**
 * คำที่สูตรของชีท สต๊อกคงเหลือ นับเข้าช่อง "รับเข้า" กับช่อง "ปรับลด" จริง ๆ
 *
 * ทำไมต้องอ่านสูตร: ชีทเป็นของเจ้าของร้าน เราไม่ได้เป็นคนเขียนสูตรนั้น
 * และห้ามไปแก้ด้วย คำที่ดรอปดาวน์มีให้เลือก กับคำที่สูตรนับ ไม่จำเป็นต้องตรงกัน
 * ของจริงที่เจอ: ดรอปดาวน์มี "ปรับเพิ่ม" แต่สูตรช่องรับเข้าไม่ได้นับคำนั้น
 * ลงไปเท่าไรยอดก็ไม่ขึ้น ด่านตรวจถอยคืนทุกครั้ง นับสต๊อกจึงทำไม่ได้เลย
 *
 * วิธีที่ถูกคือถามชีทว่า "แกนับคำไหน" แล้วใช้คำนั้น ไม่ใช่เดาจากชื่อที่ดูเข้าท่า
 * อ่านไม่ออก (สูตรเขียนคนละแบบ) คืนชุดว่าง ให้คนเรียกถอยไปใช้ค่าเดาเหมือนเดิม
 */
function stockTypeWords_() {
  var out = { up: [], down: [] };
  try {
    var s = sheet_('stock');
    /* F = รับเข้า · G = ปรับลด ตามที่ checkLotStock อ่านอยู่แล้ว */
    var f = s.getRange(DATA_ROW, 6, 1, 2).getFormulas()[0];
    out.up = formulaWords_(f[0]);
    out.down = formulaWords_(f[1]);
  } catch (e) {
    Logger.log('อ่านสูตรชีทสต๊อกไม่ได้: ' + e.message);
  }
  return out;
}

/** คำในเครื่องหมายคำพูดของสูตร — ตัดตัวที่เป็นที่อยู่ช่องหรือเครื่องหมายเปรียบเทียบทิ้ง */
function formulaWords_(formula) {
  var t = String(formula || '');
  var out = [], m, re = /"([^"]*)"/g;
  while ((m = re.exec(t)) !== null) {
    var w = m[1].trim();
    if (!w) continue;
    if (/^[<>=!]+$/.test(w)) continue;          // ">" "<=" ฯลฯ
    if (/^[A-Za-z]{1,3}\d+$/.test(w)) continue;  // ที่อยู่ช่องอย่าง B6
    if (out.indexOf(w) < 0) out.push(w);
  }
  return out;
}

function readStock_() {
  var s = sheet_('stock');
  var last = s.getLastRow();
  var map = {};
  if (last < DATA_ROW) return map;
  var v = s.getRange(DATA_ROW, 1, last - DATA_ROW + 1, SH.stock.remain).getValues();
  for (var i = 0; i < v.length; i++) {
    var sku = String(v[i][SH.stock.sku - 1] || '').trim();
    if (sku) map[sku] = Number(v[i][SH.stock.remain - 1] || 0);
  }
  return map;
}

/** ล็อตที่ยังมีของ จัดกลุ่มตาม SKU พร้อมข้อมูลที่ FEFO ต้องใช้ */
function readLots_() {
  var s = sheet_('lot');
  var last = formulaLimit_('lot');
  var by = {};
  if (last < DATA_ROW) return by;
  var v = s.getRange(DATA_ROW, 1, last - DATA_ROW + 1, SH.lot.remain).getValues();
  for (var i = 0; i < v.length; i++) {
    var sku = String(v[i][SH.lot.IN.sku - 1] || '').trim();
    var lotNo = String(v[i][SH.lot.IN.lotNo - 1] || '').trim();
    if (!sku || !lotNo) continue;
    var exp = v[i][SH.lot.IN.exp - 1];
    var recv = v[i][SH.lot.IN.recv - 1];
    /* แถวที่มีทั้ง SKU และเลขล็อต ช่องคงเหลือต้องเป็นตัวเลขเสมอ
       ว่างหรือขึ้น error = สูตรในชีทพัง ไม่ใช่ "ของหมด" — สองอย่างนี้ต่างกันคนละเรื่อง
       ถ้าปล่อยให้กลายเป็น 0 เงียบ ๆ หน้าจอจะบอกว่า "ล็อตมีของไม่พอ" ทั้งที่ของเต็มชั้น
       แล้วคนก็จะไปนั่งหาของที่ไม่ได้หาย แทนที่จะไปซ่อมสูตร */
    var raw = v[i][SH.lot.remain - 1];
    var num = Number(raw);
    var ok = (raw !== '' && raw !== null && raw !== undefined && isFinite(num));
    (by[sku] = by[sku] || []).push({
      row: DATA_ROW + i,
      lotNo: lotNo,
      exp: exp instanceof Date ? exp.getTime() : null,
      recv: recv instanceof Date ? recv.getTime() : null,
      remain: ok ? num : 0,
      broken: !ok
    });
  }
  return by;
}

/** รูปย่อของล็อตสำหรับหน้าจอ — บอกว่า SKU ไหนคุมล็อต เหลือเท่าไร ใกล้หมดอายุอันไหน */
function readLotSummary_() {
  var by = readLots_();
  var out = {};
  for (var sku in by) {
    var lots = fefoSort(by[sku]).filter(function (l) { return l.remain > 0; });
    var total = 0;
    for (var i = 0; i < lots.length; i++) total += lots[i].remain;
    out[sku] = {
      total: total,
      next: lots.length ? { lotNo: lots[0].lotNo, exp: lots[0].exp, remain: lots[0].remain } : null,
      count: lots.length
    };
  }
  return out;
}

/* ------------------------------------------------------- อ่านออเดอร์ที่บันทึกไว้ */

/**
 * ออเดอร์ล่าสุด พร้อมรายการสินค้าของแต่ละใบ
 * ใช้ทำใบปะหน้าพัสดุ · ข้อความแจ้งเลขพัสดุ · หน้ารายการออเดอร์
 */
/**
 * ออเดอร์ล่าสุด limit ใบ — ส่ง 0 มาคือเอาทั้งชีท ไม่จำกัด
 *
 * ของเดิมเขียน Number(limit) || 40 ซึ่งทำให้ 0 กลายเป็น 40 เงียบ ๆ
 * ทั้งที่ในโค้ดมีคนเรียกด้วย 0 อยู่จริง (findOrder_) โดยตั้งใจจะเอาทั้งหมด
 * ผลคือ ออกเอกสาร · แก้รายการ · พิมพ์ใบเก่าซ้ำ ใช้ได้เฉพาะ 40 ใบล่าสุด
 * ใบที่เก่ากว่านั้นจะขึ้นว่า "ไม่พบออเดอร์" ทั้งที่อยู่ในชีทครบ
 * ที่ร้านคีย์วันละ 8-10 ใบ แปลว่าอีกไม่กี่วันก็ชนแล้ว
 */
function getOrders(limit) {
  requireStaff_();
  return readOrders_({ limit: limit });
}

/**
 * ค้นออเดอร์จากทั้งชีท ไม่ใช่แค่ใบล่าสุดที่หน้าจอโหลดไว้
 *
 * ลูกค้าโทรมาถามใบเมื่อสองสัปดาห์ก่อน ซึ่งหลุดจากจอไปแล้ว
 * ค้นได้ด้วยเลขออเดอร์ ชื่อลูกค้า เบอร์โทร เลขพัสดุ หรือช่องทางขาย
 * เบอร์โทรเทียบเฉพาะตัวเลข พิมพ์มีขีดหรือไม่มีขีดก็เจอเหมือนกัน
 */
/**
 * ประวัติคำสั่งซื้อของลูกค้ารายเดียว — เรียกจากปุ่มเขียวในหน้าค้างชำระ
 *
 * ตอนโทรทวงเงิน คำถามแรกที่ต้องตอบให้ได้คือ "ลูกค้ารายนี้ซื้อกับเราแค่ไหน"
 * ค้างใบเดียวจากสิบใบ กับค้างใบเดียวเพราะเพิ่งซื้อครั้งแรก คนละเรื่องกันคนละทาง
 * ถ้าไม่มีที่ดู คนทวงต้องไปไล่หาในชีทเองทีละหน้า ซึ่งไม่มีใครทำตอนถือสายอยู่
 *
 * เทียบชื่อแบบไม่ถือสาช่องว่างหัวท้ายกับตัวพิมพ์ เพราะชื่อบริษัทที่คีย์คนละครั้ง
 * มักมีช่องว่างเกินมาโดยไม่รู้ตัว แล้วประวัติจะขาดเป็นสองก้อนทั้งที่เป็นรายเดียวกัน
 */
function getCustomerHistory(name, limit) {
  requireStaff_();
  var want = String(name || '').trim().toLowerCase();
  if (!want) return { cust: '', orders: [], n: 0, total: 0, profit: 0, due: 0, dueN: 0 };

  var list = readOrders_({
    limit: Number(limit) || 60,
    match: function (o) { return String(o.cust || '').trim().toLowerCase() === want; }
  });

  var t = { cust: String(name || '').trim(), orders: list, n: 0, total: 0, profit: 0, due: 0, dueN: 0 };
  for (var i = 0; i < list.length; i++) {
    var o = list[i];
    if (isDeadStatus_(o.status)) continue;   /* ใบที่ยกเลิก/ตีกลับ ไม่ใช่ยอดซื้อ */
    t.n++;
    t.total += Number(o.net) || 0;
    t.profit += Number(o.profit) || 0;
    if (String(o.status || '').trim() !== 'ชำระแล้ว') {
      t.dueN++;
      t.due += Number(o.net) || 0;
    }
  }
  return jsonSafe_(t);
}

function searchOrders(q, limit) {
  requireStaff_();
  var want = String(q || '').trim().toLowerCase();
  if (want.length < 2) return [];
  var digits = want.replace(/\D/g, '');
  return readOrders_({
    limit: Number(limit) || 30,
    match: function (o) {
      if (String(o.no || '').toLowerCase().indexOf(want) > -1) return true;
      if (String(o.cust || '').toLowerCase().indexOf(want) > -1) return true;
      if (String(o.track || '').toLowerCase().indexOf(want) > -1) return true;
      if (String(o.channel || '').toLowerCase().indexOf(want) > -1) return true;
      if (String(o.note || '').toLowerCase().indexOf(want) > -1) return true;
      /* เบอร์สั้นเกินไปจะจับมั่วไปหมด เช่นพิมพ์ "08" แล้วเจอทุกใบ */
      if (digits.length >= 3 &&
          String(o.tel || '').replace(/\D/g, '').indexOf(digits) > -1) return true;
      return false;
    }
  });
}

/**
 * ตัวอ่านออเดอร์ตัวเดียวของทั้งระบบ
 *
 * opts.limit  จำนวนใบที่เอา (0 = ทั้งชีท)
 * opts.match  ฟังก์ชันคัดใบ ถ้าไม่ส่งมาคือเอาทุกใบ
 *
 * แยกออกมาเพื่อให้หน้ารายการกับหน้าค้นหาอ่านคอลัมน์ชุดเดียวกันเสมอ
 * ถ้าเขียนสองที่ วันหนึ่งคอลัมน์ขยับแล้วจะแก้ไม่ครบ
 */
/* ช่องเงินของหัวบิล กับชื่อไทยที่เอาไปบอกคนใช้ว่าช่องไหนเสีย */
var MONEY_FIELDS = [
  { key: 'discount', th: 'ส่วนลด' }, { key: 'ship', th: 'ค่าส่ง' },
  { key: 'subtotal', th: 'ยอดสินค้า' }, { key: 'vatAmt', th: 'VAT' },
  { key: 'net', th: 'ยอดสุทธิ' }, { key: 'cost', th: 'ต้นทุน' },
  { key: 'profit', th: 'กำไร' }
];

function readOrders_(opts) {
  requireStaff_();
  opts = opts || {};
  var limit = (opts.limit === 0 || opts.limit === '0')
    ? Infinity : (Number(opts.limit) || 40);
  var match = typeof opts.match === 'function' ? opts.match : null;

  var hs = sheet_('head');
  /* อ่านถึงแถวที่มีออเดอร์จริง ไม่ใช่ถึงแถวสุดท้ายที่มีสูตร (สามพันแถวเสมอ)
     นี่คือการอ่านที่หนักที่สุดในระบบ และเกิดทุกครั้งที่เปิดหน้ารายการออเดอร์ */
  var hLast = dataLast_('head');
  var heads = [];
  if (hLast >= DATA_ROW) {
    /* อ่านให้ถึงคอลัมน์ X (สถานะบัญชี) แต่ไม่เกินขอบชีทจริง —
       ชีทที่ยังไม่ได้สั่ง setup จะมีแค่ 21 คอลัมน์ ขอเกินไปคือ error ทั้งหน้าออเดอร์ */
    var hWide = Math.min(SH.head.width, hs.getMaxColumns());
    var hv = hs.getRange(DATA_ROW, 1, hLast - DATA_ROW + 1, hWide).getValues();
    var hcell = function (row, col) { return col <= row.length ? row[col - 1] : ''; };
    for (var i = 0; i < hv.length; i++) {
      var no = String(hv[i][SH.head.IN.no - 1] || '').trim();
      if (!no) continue;
      var d = hv[i][SH.head.IN.date - 1];
      var o = {
        no: no,
        date: d instanceof Date ? isoDate_(d) : String(d || ''),
        channel: String(hv[i][SH.head.IN.channel - 1] || ''),
        cust: String(hv[i][SH.head.IN.cust - 1] || ''),
        /* เบอร์ลูกค้าที่ชีทเก็บเป็นตัวเลข ศูนย์หน้าจะหายไป 0812345678 กลายเป็น 614035852
             แล้วไปพิมพ์บนใบปะหน้าแบบนั้น คนส่งของโทรหาผู้รับไม่ได้ทั้งใบ
             (ของผู้ส่งเติมคืนไว้แล้วตั้งแต่แรก ของผู้รับตกหล่นไป) */
        tel: tel_(hv[i][SH.head.IN.tel - 1]),
        addr: String(hv[i][SH.head.IN.addr - 1] || ''),
        carrier: String(hv[i][SH.head.IN.carrier - 1] || ''),
        track: String(hv[i][SH.head.IN.track - 1] || ''),
        vat: String(hv[i][SH.head.IN.vat - 1] || ''),
        /* ออเดอร์เก่าที่คีย์ก่อนมีสองช่องนี้จะได้ค่าว่าง ซึ่งแปลว่า "ไม่รู้"
           ไม่ใช่ "ลูกค้าไม่มีเลขภาษี" — หน้าออกเอกสารจึงยังไปถามชีทต่อได้ */
        email: String(hv[i][SH.head.IN.email - 1] || ''),
        taxId: String(hv[i][SH.head.IN.taxId - 1] || '').replace(/[^\d]/g, ''),
        discount: Number(hv[i][SH.head.IN.discount - 1] || 0),
        ship: Number(hv[i][SH.head.IN.ship - 1] || 0),
        status: String(hv[i][SH.head.IN.status - 1] || ''),
        staff: String(hv[i][SH.head.IN.staff - 1] || ''),
        note: String(hv[i][SH.head.IN.note - 1] || ''),
        subtotal: Number(hv[i][SH.head.subtotal - 1] || 0),
        /* ยอด VAT เป็นบาท — ข้อความที่ส่งลูกค้าต้องมีบรรทัดนี้ ไม่งั้นตัวเลขบวกไม่ลง
           (ของจริง: 237 + ค่าส่ง 50 แต่ยอดชำระ 303.59 ลูกค้าอ่านแล้วงงว่าบวกผิด) */
        vatAmt: Number(hv[i][SH.head.vatAmt - 1] || 0),
        net: Number(hv[i][SH.head.net - 1] || 0),
        /* ต้นทุนกับกำไรเอาที่ชีทคำนวณมาเลย (O, P) ไม่คิดเองซ้ำในแอป
           ตัวเลขบนหน้าสรุปจะได้ตรงกับชีทเสมอ ไม่มีทางเถียงกันเอง */
        cost: Number(hv[i][14] || 0),
        profit: Number(hv[i][15] || 0),
        check: String(hv[i][17] || ''),
        /* งานบัญชีเป็นคนละเรื่องกับสถานะออเดอร์ ใบที่ส่งของแล้วยังค้างส่งบัญชีได้ */
        acct: String(hcell(hv[i], SH.head.IN.acct) || '').trim(),
        acctAt: String(hcell(hv[i], SH.head.IN.acctAt) || '').trim(),
        acctWhat: String(hcell(hv[i], SH.head.IN.acctWhat) || '').trim(),
        /* รายจ่ายของร้านที่แพลตฟอร์มหักไป — ไม่เกี่ยวกับยอดที่ลูกค้าจ่าย
           กำไรที่ชีทคิดในช่อง P ยังไม่ได้หักสองก้อนนี้ หน้าจอจึงต้องเห็นเพื่อหักเอง */
        fee: Number(hcell(hv[i], SH.head.IN.fee) || 0),
        shipCost: Number(hcell(hv[i], SH.head.IN.shipCost) || 0),
        /* ว่าง = ออเดอร์เก่าที่คีย์ก่อนมีช่องนี้ หน้าจอต้องไม่โชว์เวลามั่ว ๆ แทน */
        keyedAt: hhmm_(hcell(hv[i], SH.head.IN.keyedAt)),
        items: []
      };

      /* ช่องเงินที่อ่านมาไม่เป็นตัวเลข = สูตรในชีทเสีย (#REF! · #N/A · #VALUE!)
         แปลงเป็น 0 เงียบ ๆ ไม่ได้ คนจะอ่านยอดผิดโดยไม่รู้ตัว
         จึงตีตราไว้ที่ช่อง "ตรวจ" ให้ขึ้นป้ายแดงบนหน้าจอ แล้วส่งใบที่เหลือไปตามปกติ */
      var broken = [];
      for (var mk = 0; mk < MONEY_FIELDS.length; mk++) {
        var f = MONEY_FIELDS[mk];
        if (!isFinite(o[f.key])) { broken.push(f.th); o[f.key] = 0; }
      }
      if (broken.length) o.check = 'ช่องสูตรเสียในชีท: ' + broken.join(' · ');

      heads.push(o);
    }
  }

  if (match) heads = heads.filter(match);

  heads.sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return a.no < b.no ? 1 : -1;
  });
  heads = heads.slice(0, limit);

  var want = {};
  for (var h = 0; h < heads.length; h++) want[heads[h].no] = heads[h];

  var is = sheet_('item');
  var iLast = dataLast_('item');
  if (iLast >= DATA_ROW) {
    var iv = is.getRange(DATA_ROW, 1, iLast - DATA_ROW + 1, SH.item.lot).getValues();
    for (var j = 0; j < iv.length; j++) {
      var ono = String(iv[j][SH.item.IN.no - 1] || '').trim();
      var owner = want[ono];
      if (!owner) continue;
      owner.items.push({
        sku: String(iv[j][SH.item.IN.sku - 1] || ''),
        name: itemName_(iv[j][4], iv[j][SH.item.IN.sku - 1]),
        /* ชื่อที่ได้มาเป็นชื่อจริง หรือเป็นรหัสที่ถูกหยิบมาแทนเพราะสูตรหาไม่เจอ
           หน้าจอใช้ชื่อไหนก็พอไหว แต่ใบกำกับภาษีใช้รหัสแทนชื่อไม่ได้ */
        nameOk: !nameBroken_(iv[j][4], iv[j][SH.item.IN.sku - 1]),
        unit: String(iv[j][5] || ''),
        qty: Number(iv[j][SH.item.IN.qty - 1] || 0),
        price: linePrice_(iv[j][SH.item.IN.price - 1], iv[j][7]),
        total: Number(iv[j][9] || 0),
        profit: Number(iv[j][11] || 0),
        lot: String(iv[j][SH.item.lot - 1] || '')
      });
    }
  }
  return jsonSafe_(heads);
}

/* วันเวลาแบบไทยสั้น ๆ สำหรับติดท้ายเหตุผลที่ยกเลิก
   ใช้เมธอดของ Date ตรง ๆ ซึ่งใน Apps Script อ่านตามเขตเวลาของสคริปต์อยู่แล้ว */
function stampTime_() {
  var d = new Date();
  function p(n) { return n < 10 ? '0' + n : '' + n; }
  return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear() +
    ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

/**
 * วันที่จากชีท → ข้อความ YYYY-MM-DD
 *
 * ช่องวันที่ในชีทไม่ได้เป็นวันที่จริงเสมอไป — ว่างก็มี เป็นข้อความก็มี
 * (คนพิมพ์เองในช่องที่ตั้งรูปแบบเป็นข้อความไว้ หรือแถวเก่าที่ยังไม่มีวันที่)
 * ตัวช่วยแปลงวันที่ต้องไม่ทำให้ทั้งรายการพังเพราะมีแถวเดียวที่วันที่ไม่ใช่วันที่
 * ของเดิมเรียก d.getFullYear() ตรง ๆ ทำให้หน้าประวัติใบเสนอราคาล้มทั้งหน้า
 * ด้วยข้อความ "d.getFullYear is not a function" ซึ่งไม่มีใครเดาออกว่าคืออะไร
 */
function isoDate_(d) {
  function p(n) { return n < 10 ? '0' + n : '' + n; }
  if (d instanceof Date && !isNaN(d.getTime())) {
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  /* ช่องวันที่ที่อ่านมาเป็น Date แต่ใช้ไม่ได้ ไม่มีอะไรให้แสดง — ปล่อยว่างไว้
     ดีกว่าพิมพ์คำว่า Invalid Date ให้คนที่หน้าร้านอ่าน */
  if (d instanceof Date) return '';
  var s = String(d === null || d === undefined ? '' : d).trim();
  if (!s) return '';
  /* 2026-09-10 หรือ 2026-09-10 07:00:00 — เอาเฉพาะส่วนวันที่ */
  var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return m[1] + '-' + p(Number(m[2])) + '-' + p(Number(m[3]));
  /* 10/9/2026 แบบที่คนไทยพิมพ์ · ปี พ.ศ. แปลงเป็น ค.ศ. ให้ */
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) {
    var y = Number(m[3]);
    if (y > 2400) y -= 543;
    return y + '-' + p(Number(m[2])) + '-' + p(Number(m[1]));
  }
  /* อ่านไม่ออกก็คืนข้อความเดิมไป ให้คนเห็นว่าช่องนั้นมีอะไรอยู่
     ดีกว่าคืนค่าว่างแล้วดูเหมือนไม่มีวันที่ หรือโยน error ทิ้งทั้งรายการ */
  return s;
}

/** เลื่อนวันแบบไม่ยุ่งกับเขตเวลา — สร้าง Date จากตัวเลขล้วน ไม่ผ่านการอ่านสตริง
    (new Date('2026-09-09') คือเที่ยงคืน UTC ซึ่งในไทยยังเป็นวันก่อนหน้าตอนเช้ามืด) */
function isoShiftDays_(iso, n) {
  var p = String(iso || '').split('-');
  return isoDate_(new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]) + Number(n || 0)));
}

/**
 * สรุปยอดของวันเดียว — สำหรับหน้า "ปิดยอดวัน"
 *
 * หน้าสรุปยอดเดิมคิดจากออเดอร์ชุดที่โหลดมาไว้ในจอ (ล่าสุด 500 ใบ)
 * พอขายมากขึ้น วันที่อยากย้อนไปปิดยอดจะหลุดออกจากชุดนั้นเงียบ ๆ
 * แล้วยอดของวันนั้นขาดไปโดยไม่มีอะไรบอก — ตัวนี้จึงกรองด้วยวันที่ตั้งแต่ต้นทาง
 * ได้ครบทุกใบของวันนั้นเสมอ ไม่ว่าจะย้อนไปไกลแค่ไหน
 *
 * แถม 7 วันย้อนหลังมาในคำตอบเดียวกัน เพื่อเทียบว่าวันนี้ดีกว่าหรือแย่กว่าวันก่อน
 * โดยไม่ต้องยิงชีทอีกเจ็ดรอบ (ชีทเดียวกัน อ่านทีเดียวได้ทั้งหมด)
 *
 * ใบที่ยกเลิกไม่นับเข้ายอด แต่ยังส่งกลับไปให้หน้าจอเห็นว่าวันนั้นมีกี่ใบที่ยกเลิก
 */
function getDayReport(iso, days) {
  requireStaff_();
  var day = String(iso || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('วันที่ไม่ถูกต้อง: ' + day);
  var back = Math.max(1, Math.min(31, Number(days) || 7));
  var from = isoShiftDays_(day, -(back - 1));

  var all = readOrders_({
    limit: 0,
    match: function (o) { return o.date >= from && o.date <= day; }
  });

  var trend = [], byDate = {};
  for (var i = 0; i < back; i++) {
    var d = isoShiftDays_(day, -(back - 1 - i));
    byDate[d] = { date: d, n: 0, net: 0, profit: 0 };
    trend.push(byDate[d]);
  }

  var orders = [];
  for (var j = 0; j < all.length; j++) {
    var o = all[j];
    if (o.date === day) orders.push(o);
    if (isDeadStatus_(o.status)) continue;
    var t = byDate[o.date];
    if (t) { t.n++; t.net += Number(o.net) || 0; t.profit += Number(o.profit) || 0; }
  }

  /* ใบแรกของวันขึ้นก่อน — ปิดยอดคือไล่ดูตามลำดับที่ขายจริง ไม่ใช่ย้อนจากใบล่าสุด */
  orders.sort(function (a, b) { return a.no < b.no ? -1 : (a.no > b.no ? 1 : 0); });

  return { date: day, orders: orders, trend: trend };
}

/**
 * ใส่เลขพัสดุและสถานะย้อนหลัง — งานที่เกิดหลังบันทึกออเดอร์เสมอ
 * แก้เฉพาะสองช่องนี้ ช่องอื่นของออเดอร์ไม่ถูกแตะ และลง Log ไว้ว่าใครแก้
 */
/**
 * แก้เลขพัสดุ / สถานะ / ขนส่ง ของออเดอร์ที่คีย์ไปแล้ว
 *
 * ขนส่งเพิ่มมาทีหลัง (9 ก.ย. 69) เพราะลูกค้าเปลี่ยนใจขอรับส่งด่วนตอนจะแพ็คของ
 * เป็นเรื่องที่เกิดจริงหน้างาน ของเดิมต้องไปแก้ในชีทเอง แล้วคนมักลืมแก้
 * ใบปะหน้าจึงพิมพ์โลโก้ขนส่งเจ้าเดิม และข้อความแจ้งลูกค้าให้ลิงก์ติดตามผิดเจ้า
 *
 * ส่งค่าที่ไม่อยากแก้มาเป็น null ได้ ช่องนั้นจะไม่ถูกแตะเลย
 */
function setTracking(no, track, status, carrier) {
  var email = requireStaff_();
  no = String(no || '').trim();
  if (!no) throw new Error('ไม่ได้บอกว่าจะแก้ออเดอร์ไหน');

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('ระบบกำลังยุ่งอยู่ ลองใหม่อีกครั้ง');
  try {
    var s = sheet_('head');
    var last = formulaLimit_('head');
    var v = s.getRange(DATA_ROW, SH.head.IN.no, last - DATA_ROW + 1, 1).getValues();
    var row = 0;
    for (var i = 0; i < v.length; i++) if (String(v[i][0]) === no) { row = DATA_ROW + i; break; }
    if (!row) throw new Error('ไม่พบออเดอร์ ' + no + ' ในชีท');

    var before = String(s.getRange(row, SH.head.IN.track).getValue() || '');
    var beforeStatus = String(s.getRange(row, SH.head.IN.status).getValue() || '');
    var beforeCar = String(s.getRange(row, SH.head.IN.carrier).getValue() || '');
    var patch = {};
    if (track !== undefined && track !== null) patch.track = String(track).trim();
    if (status) patch.status = pickFrom_(status, cfgLists_().status, 'สถานะออเดอร์');
    /* ขนส่งเว้นว่างได้ (ออเดอร์ที่แพลตฟอร์มส่งเอง) จึงยอมรับค่าว่างเป็นการแก้จริง
       ต่างจาก null ที่แปลว่า "ไม่ได้จะแก้ช่องนี้" */
    if (carrier !== undefined && carrier !== null) {
      patch.carrier = pickCarrier_(carrier, cfgLists_().carrier);
    }
    if (!Object.keys(patch).length) return { ok: true, no: no, changed: false };

    writeRow_('head', row, patch);
    SpreadsheetApp.flush();

    if (patch.track !== undefined && patch.track !== before) {
      writeLog_(email, 'ใส่เลขพัสดุ', SH.head.name, no, 'เลขพัสดุ', before, patch.track,
        'ใส่จากแอปโดย ' + email);
    }
    if (patch.status && patch.status !== beforeStatus) {
      writeLog_(email, 'เปลี่ยนสถานะ', SH.head.name, no, 'สถานะ', beforeStatus, patch.status,
        'เปลี่ยนจากแอปโดย ' + email);
    }
    if (patch.carrier !== undefined && patch.carrier !== beforeCar) {
      writeLog_(email, 'เปลี่ยนขนส่ง', SH.head.name, no, 'ช่องทางจัดส่ง',
        beforeCar || '(ว่าง)', patch.carrier || '(ว่าง)', 'เปลี่ยนจากแอปโดย ' + email);
    }
    return { ok: true, no: no, changed: true,
             track: patch.track === undefined ? before : patch.track,
             carrier: patch.carrier === undefined ? beforeCar : patch.carrier };
  } finally {
    lock.releaseLock();
  }
}

/**
 * แก้ชื่อ เบอร์ ที่อยู่ "ผู้รับ" ของออเดอร์ — สำหรับหน้าใบปะหน้าพัสดุ
 *
 * ทำไมต้องมี: จุดที่คนรู้ตัวว่าที่อยู่ผิดคือตอนกำลังจะพิมพ์ใบปะหน้าแปะกล่อง
 * ไม่ใช่ตอนนั่งหน้าคอม ของเดิมแก้ได้ทางเดียวคือเปิดชีท ออเดอร์_หัวบิล
 * แล้วเลื่อนไปคอลัมน์ F บนมือถือ ซึ่งทำไม่ได้จริงตอนยืนแพ็คของ
 * ผลคือพิมพ์ใบปะหน้าที่อยู่ผิดแล้วของไปผิดบ้าน ซึ่งเสียทั้งค่าส่งสองเที่ยวและลูกค้า
 *
 * แตะเฉพาะสามช่องนี้ และเฉพาะช่องที่ส่งมาจริง ๆ (undefined = ไม่ได้จะแก้)
 * ไม่แตะยอดเงิน ไม่แตะสถานะ ไม่แตะสต๊อก — คนละเรื่องกันทั้งหมด
 *
 * ที่อยู่บนใบกำกับภาษีเป็นคนละช่อง (อยู่ในชีท เอกสาร) ไม่ขยับตามโดยตั้งใจ
 * ใบที่ออกไปแล้วลูกค้าถืออยู่ ที่อยู่บนนั้นต้องตรงกับกระดาษเสมอ
 */
function setShipTo(p) {
  var email = requireStaff_();
  p = p || {};
  var no = String(p.no || '').trim();
  if (!no) throw new Error('ไม่ได้บอกว่าจะแก้ออเดอร์ไหน');

  var has = function (k) { return p[k] !== undefined && p[k] !== null; };
  if (!has('cust') && !has('tel') && !has('addr')) {
    return { ok: true, no: no, changed: 0 };
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('ระบบกำลังยุ่งอยู่ ลองใหม่อีกครั้ง');
  try {
    var found = findOrderRow_(no);
    var sh = found.sheet, row = found.row, IN = SH.head.IN;

    /* ชื่อผู้รับว่าง = ใบปะหน้าไม่มีชื่อคนรับ ขนส่งไม่รับพัสดุแบบนั้น
       ที่อยู่ว่างก็เหมือนกัน — ยอมให้ลบทิ้งไม่ได้ ต่างจากเบอร์โทรที่เว้นได้ */
    var patch = {}, changed = [];
    function put(key, label, raw, required) {
      if (!has(key)) return;
      var v = String(raw).replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').trim();
      if (required && !v) throw new Error(label + 'ว่างไม่ได้ — ใบปะหน้าที่ไม่มี' + label +
        ' ขนส่งไม่รับพัสดุ');
      if (v.length > 400) throw new Error(label + 'ยาวเกินไป (เกิน 400 ตัวอักษร)');
      var before = String(sh.getRange(row, IN[key]).getValue() || '').trim();
      if (v === before) return;
      patch[key] = v;
      changed.push([label, before || '(ว่าง)', v || '(ว่าง)']);
    }
    put('cust', 'ชื่อผู้รับ', p.cust, true);
    put('tel', 'เบอร์โทรผู้รับ', p.tel, false);
    put('addr', 'ที่อยู่ผู้รับ', p.addr, true);

    if (!changed.length) return { ok: true, no: no, changed: 0 };

    writeRow_('head', row, patch);
    SpreadsheetApp.flush();
    for (var i = 0; i < changed.length; i++) {
      writeLog_(email, 'แก้ที่อยู่ผู้รับ', SH.head.name, no, changed[i][0],
        changed[i][1], changed[i][2], 'แก้จากหน้าใบปะหน้าพัสดุโดย ' + email);
    }
    return { ok: true, no: no, changed: changed.length,
             cust: patch.cust === undefined
               ? String(sh.getRange(row, IN.cust).getValue() || '') : patch.cust,
             tel: patch.tel === undefined
               ? String(sh.getRange(row, IN.tel).getValue() || '') : patch.tel,
             addr: patch.addr === undefined
               ? String(sh.getRange(row, IN.addr).getValue() || '') : patch.addr };
  } finally {
    lock.releaseLock();
  }
}

/* ------------------------------------------------------------ เอกสารขาย */

/**
 * ออกเอกสารขายหนึ่งใบ แล้วลงทะเบียนไว้ในชีท เอกสาร
 *
 * ใบเสนอราคาออกได้โดยไม่ต้องมีออเดอร์ (ยังไม่รู้ว่าลูกค้าจะซื้อไหม)
 * อีกสามชนิดต้องอ้างออเดอร์ที่มีจริง เพราะเป็นเอกสารของการขายที่เกิดขึ้นแล้ว
 *
 * ออกใบกำกับภาษีซ้ำใบที่สองให้ออเดอร์เดียวกันไม่ได้ ถ้าไม่ยืนยันมาว่าตั้งใจ —
 * ใบกำกับภาษีสองใบสำหรับการขายครั้งเดียวเป็นปัญหาทางบัญชีของทั้งร้านและลูกค้า
 * ถ้าจะออกใหม่จริง ๆ ต้องยกเลิกใบเก่าก่อน (กรอกเหตุผลในชีท) แล้วส่ง allowDup มา
 */
/**
 * ดูใบก่อนออกเลข — ไม่แตะชีท ไม่กินเลขในเล่ม ไม่ลงทะเบียนอะไรทั้งนั้น
 *
 * ของเดิมกด "ออกเอกสาร" ทีเดียวคือจองเลขทันที แล้วค่อยได้เห็นกระดาษ
 * พิมพ์ชื่อผิด ลืมแยกค่าส่ง เลือกชนิดเอกสารผิด — รู้ตัวตอนเลขถูกกินไปแล้วทุกครั้ง
 * และเลขในเล่มใบกำกับภาษีเอาคืนไม่ได้ ต้องยกเลิกแล้วออกใหม่ ซึ่งเป็นงานของ
 * ทั้งร้านและบัญชี เจ้าของร้านเจอวันเดียวสามรอบ: "ต้องกลับไปแก้อีก"
 *
 * คิดด้วยทางเดินเดียวกับ issueDoc เป๊ะ ๆ (buildDoc_ ตัวเดียวกัน ด่านชื่อสินค้าตัวเดียวกัน)
 * ไม่งั้นตัวอย่างจะสวยแต่ใบจริงออกมาคนละอย่าง ซึ่งแย่กว่าไม่มีตัวอย่างเลย
 */
function previewDoc(payload) {
  requireStaff_();
  var p = payload || {};
  var t = docType_(String(p.type || ''));
  if (!t) throw new Error('ไม่รู้จักชนิดเอกสาร');

  var cfg = appCfg_();
  var src;
  if (t.quote) {
    src = { items: withProdNames_(p.items || []), ship: p.ship, discount: p.discount };
  } else {
    var orderNo = String(p.orderNo || '').trim();
    if (!orderNo) throw new Error('เอกสารชนิดนี้ต้องอ้างออเดอร์ ยังไม่ได้บอกว่าออเดอร์ไหน');
    var ord = findOrder_(orderNo);
    if (!ord) throw new Error('ไม่พบออเดอร์ ' + orderNo + ' ในชีท');
    src = { items: ord.items, ship: ord.ship, discount: ord.discount };
  }

  assertDocNames_(src.items);

  var d = buildDoc_(t.key, src, {
    vatRate: p.novat ? 0 : cfgGet_().vatRate,
    vatMode: p.vatMode || cfg.vatMode
  });
  return jsonSafe_({ ok: true, preview: true, no: '', type: t.key, typeTh: t.th, doc: d });
}

function issueDoc(payload) {
  var email = requireStaff_();
  var p = payload || {};
  var t = docType_(String(p.type || ''));
  if (!t) throw new Error('ไม่รู้จักชนิดเอกสาร');

  var clientKey = String(p.clientKey || '').trim();
  if (!clientKey) throw new Error('คำขอไม่มี clientKey — ระบบกันออกใบซ้ำไม่ได้ ไม่ออกให้');
  var props = PropertiesService.getScriptProperties();
  var done = props.getProperty('dk_' + clientKey);
  if (done) return { ok: true, no: done, repeat: true };

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) throw new Error('ระบบกำลังยุ่งอยู่ ลองใหม่อีกครั้ง');
  try {
    done = props.getProperty('dk_' + clientKey);
    if (done) return { ok: true, no: done, repeat: true };

    var cfg = appCfg_();
    var orderNo = String(p.orderNo || '').trim();
    var src;
    if (t.quote) {
      /* ใบเสนอราคาคีย์จากหน้าจอ บางบรรทัดส่งมาแต่รหัส — เติมชื่อจากฐานสินค้าให้
         ไม่งั้นช่องรายการบนกระดาษจะว่างเปล่า ซึ่งแย่กว่าพิมพ์รหัสเสียอีก */
      src = { items: withProdNames_(p.items || []), ship: p.ship, discount: p.discount };
      orderNo = '';
    } else {
      if (!orderNo) throw new Error('เอกสารชนิดนี้ต้องอ้างออเดอร์ ยังไม่ได้บอกว่าออเดอร์ไหน');
      var ord = findOrder_(orderNo);
      if (!ord) throw new Error('ไม่พบออเดอร์ ' + orderNo + ' ในชีท');
      src = { items: ord.items, ship: ord.ship, discount: ord.discount };
    }

    /* ก่อนจะจองเลขใบ — เลขในเล่มใบกำกับภาษีต้องเรียงไม่ขาด
       ถ้าปล่อยให้ออกเลขไปก่อนแล้วค่อยพบว่าใบใช้ไม่ได้ จะเหลือเลขโหว่ที่อธิบายไม่ได้ */
    assertDocNames_(src.items);

    var used = readDocNos_();
    if (orderNo && !p.allowDup) {
      var dup = used.byOrder[orderNo + '|' + t.key];
      if (dup) {
        /* ของเดิมบอกให้ไปยกเลิกในชีท ซึ่งไม่จำเป็นเลย — ปุ่มอยู่ในหน้าจอนี้อยู่แล้ว
           และทางที่ดีกว่ามักเป็น "แก้ไขใบ" ซึ่งเก็บเลขเดิมไว้ ไม่เผาเลขทิ้ง
           ข้อความที่ชี้ไปที่ชีททำให้คนไปนั่งหาในชีทโดยไม่จำเป็น แล้วเสี่ยงแก้มือผิดช่อง */
        throw new Error('ออเดอร์ ' + orderNo + ' ออก' + t.th + 'ไปแล้วเป็นใบ ' + dup + '\n\n' +
          'เลื่อนลงไปที่รายการ "เอกสารที่ออกไปแล้ว" ข้างล่างนี้ แล้วเลือกทางใดทางหนึ่ง\n' +
          '  • ใบยังไม่ได้กด "ส่งแล้ว" → กด "แก้ไขใบ" ระบบแก้ยอดให้โดยใช้เลขเดิม ' +
          'ไม่ต้องออกใบใหม่\n' +
          '  • ลูกค้าถือใบไปแล้ว → กด "ยกเลิก" (ใส่เหตุผลด้วย) แล้วค่อยออกใบใหม่');
      }
    }

    var prefix = cfg.docPrefix[t.key] || (t.code + '26-');
    var no = nextDocNo_(prefix, used.nos, 5, cfg.docStart[t.key]);
    var d = buildDoc_(t.key, src, {
      vatRate: p.novat ? 0 : cfgGet_().vatRate,
      vatMode: p.vatMode || cfg.vatMode
    });

    var row = nextRow_('doc', SH.doc.IN.no);
    if (!row) throw new Error('ชีท เอกสาร เต็มแล้ว — สั่ง setup() อีกครั้งเพื่อขยายแถว');
    var cu = p.cust || {};
    /* วันที่ที่ลงชีทจริง ต้องส่งกลับไปให้หน้าจอวาดด้วย
       ของเดิมหน้าจอวาดด้วยวันที่ของตัวเอง กระดาษกับชีทจึงไม่ผูกกัน
       วันไหนสองค่าไม่ตรงกัน ใบที่ลูกค้าถือจะลงวันที่คนละวันกับในเล่ม */
    var when = parseDate_(p.date) || new Date();
    writeRow_('doc', row, {
      no: no, type: t.th, date: when, orderNo: orderNo,
      custName: String(cu.name || ''), custTaxId: String(cu.taxId || ''),
      custBranch: String(cu.branch || ''), custAddr: String(cu.addr || ''),
      custTel: String(cu.tel || ''), custEmail: String(cu.email || ''),
      custCode: String(cu.code || ''), po: String(p.po || ''), terms: String(p.terms || ''),
      base: d.base, vat: d.vat, total: d.total,
      staff: String(p.by || '').trim().slice(0, 40) || email,
      note: String(p.note || ''),
      snap: docSnap_(d, p, no, t)
    });
    SpreadsheetApp.flush();
    props.setProperty('dk_' + clientKey, no);
    writeLog_(email, 'ออกเอกสาร', SH.doc.name, no, t.th, '', d.total,
      orderNo ? 'จากออเดอร์ ' + orderNo : 'ออกเดี่ยว');

    return { ok: true, no: no, date: isoDate_(when), doc: d, row: row };
  } finally {
    lock.releaseLock();
  }
}


/* ============================================================= ใบวางบิล

   ต่างจากเอกสารอีกห้าชนิดตรงที่ใบเดียวรวมหลายบิล จึงมีเส้นทางของตัวเอง
   ไม่ผ่าน issueDoc เพราะ issueDoc ผูกกับออเดอร์ใบเดียวตั้งแต่ต้นทาง

   เรื่องที่พังได้แพงที่สุดของงานนี้คือ "วางบิลใบเดิมซ้ำสองรอบ" — ลูกค้าจ่ายซ้ำ
   หรือไม่ก็เสียเวลาทั้งสองฝ่ายมานั่งกระทบยอดกัน ระบบจึงต้องรู้เองว่าใบไหนวางไปแล้ว
   ไม่ใช่ให้คนจำ (ใบตัวอย่างที่เจ้าของร้านส่งมามีหมายเหตุเขียนมือว่าใบไหนเคยวางแล้ว
   ซึ่งแปลว่าตอนนี้ใช้ความจำคนล้วน)                                              */

/** ชนิดเอกสารที่เอาไปวางบิลได้ — ใบที่เป็นการเรียกเก็บเงินจริง */
var BILL_ABLE = ['inv', 'rec'];

/**
 * เลขเอกสารที่อยู่ในใบวางบิลที่ยังใช้ได้ -> เลขใบวางบิลที่รวมมันไว้
 * ใบวางบิลที่ถูกยกเลิกไม่นับ ใบในนั้นกลับมาวางบิลใหม่ได้
 */
function billedMap_() {
  var s = sheet_('doc');
  var last = formulaLimit_('doc');
  var out = {};
  if (last < DATA_ROW) return out;
  var C = SH.doc.IN;
  var v = s.getRange(DATA_ROW, C.no, last - DATA_ROW + 1, C.sentAt - C.no + 1).getValues();
  var at = function (col) { return col - C.no; };
  for (var i = 0; i < v.length; i++) {
    var no = String(v[i][0] || '').trim();
    if (!no) continue;
    if (String(v[i][at(C.type)] || '').trim() !== 'ใบวางบิล') continue;
    if (String(v[i][at(C.voidWhy)] || '').trim()) continue;
    var snap = null;
    try { snap = JSON.parse(String(v[i][at(C.snap)] || '')); } catch (e) { snap = null; }
    var docs = (snap && snap.docs) || [];
    for (var j = 0; j < docs.length; j++) {
      var dn = String(docs[j].no || '').trim();
      if (dn && !out[dn]) out[dn] = no;
    }
  }
  return out;
}

/**
 * ใบที่เอาไปวางบิลได้ของลูกค้ารายหนึ่ง
 *
 * ส่งใบที่วางบิลไปแล้วกลับไปด้วย แต่ติดธงไว้ ไม่ได้ซ่อนทิ้ง — คนออกใบต้องเห็นว่า
 * ใบที่หายไปจากรายการหายไปเพราะอะไร ไม่ใช่หายไปเฉย ๆ แล้วสงสัยว่าระบบลืม
 */
function billCandidates(custName) {
  requireStaff_();
  var want = String(custName || '').trim();
  var s = sheet_('doc');
  var last = formulaLimit_('doc');
  if (last < DATA_ROW) return jsonSafe_({ rows: [], custs: [] });

  var C = SH.doc.IN;
  var v = s.getRange(DATA_ROW, C.no, last - DATA_ROW + 1, C.sentAt - C.no + 1).getValues();
  var at = function (col) { return col - C.no; };
  var billed = billedMap_();
  var okTh = {};
  BILL_ABLE.forEach(function (k) { var t = docType_(k); if (t) okTh[t.th] = 1; });

  var rows = [], seen = {}, custs = [];
  for (var i = v.length - 1; i >= 0; i--) {
    var no = String(v[i][0] || '').trim();
    if (!no) continue;
    if (!okTh[String(v[i][at(C.type)] || '').trim()]) continue;
    if (String(v[i][at(C.voidWhy)] || '').trim()) continue;

    var cust = String(v[i][at(C.custName)] || '').trim();
    if (cust && !seen[cust]) { seen[cust] = 1; custs.push(cust); }
    if (want && cust !== want) continue;

    rows.push({
      no: no, type: String(v[i][at(C.type)] || ''),
      date: isoDate_(v[i][at(C.date)]),
      orderNo: String(v[i][at(C.orderNo)] || '').trim(),
      custName: cust,
      custTaxId: String(v[i][at(C.custTaxId)] || ''),
      custBranch: String(v[i][at(C.custBranch)] || ''),
      custAddr: String(v[i][at(C.custAddr)] || ''),
      custTel: String(v[i][at(C.custTel)] || ''),
      po: String(v[i][at(C.po)] || ''),
      terms: String(v[i][at(C.terms)] || ''),
      base: Number(v[i][at(C.base)] || 0),
      vat: Number(v[i][at(C.vat)] || 0),
      total: Number(v[i][at(C.total)] || 0),
      billedOn: billed[no] || ''
    });
  }
  custs.sort();
  return jsonSafe_({ rows: rows, custs: custs });
}

/**
 * ออกใบวางบิล
 *
 * ยอดทุกช่องอ่านจากชีทเอง ไม่รับยอดที่หน้าจอส่งมา — หน้าจออาจค้างข้อมูลเก่า
 * แล้วใบวางบิลจะเขียนยอดที่ไม่ตรงกับใบที่ลูกค้าถืออยู่ ซึ่งเป็นเรื่องที่แก้ทีหลังยาก
 */
/**
 * ภาพถ่ายของใบวางบิล — ต้องมีที่เดียว ใช้ร่วมกันทั้งตอนออกใบและตอนแก้ใบ
 *
 * getDoc อ่านภาพถ่ายนี้กลับมาวาดใบตอนพิมพ์ซ้ำ โดยดูจากรูปร่างของมัน
 * (type === 'bill' และมีช่อง docs) ถ้าสองที่เขียนคนละรูป ใบที่แก้แล้วจะพิมพ์ซ้ำไม่ได้
 * และจะไม่มีอะไรฟ้องจนกว่าจะมีคนกดพิมพ์ ซึ่งมักเป็นตอนลูกค้ารออยู่แล้ว
 */
function billSnap_(no, when, terms, d, extra, cust) {
  extra = extra || {};
  try {
    return JSON.stringify({
      v: 1, no: no, type: 'bill', date: isoDate_(when), terms: terms,
      creditDays: d.creditDays, contact: String(extra.contact || ''),
      contactTel: String(extra.contactTel || ''), note: String(extra.note || ''),
      base: d.base, vat: d.vat, total: d.total, totalText: d.totalText,
      cust: {
        name: String((cust && cust.name) || ''), taxId: String((cust && cust.taxId) || ''),
        branch: String((cust && cust.branch) || ''), addr: String((cust && cust.addr) || ''),
        tel: String((cust && cust.tel) || '')
      },
      docs: d.lines.map(function (l) {
        return { no: l.no, date: isoDate_(l.date), po: l.po,
                 due: isoDate_(l.due), base: l.base, vat: l.vat, total: l.total };
      })
    });
  } catch (e) {
    Logger.log('เก็บภาพถ่ายใบวางบิลไม่ได้: ' + e.message);
    return '';
  }
}

function issueBill(payload) {
  var email = requireStaff_();
  var p = payload || {};
  var t = docType_('bill');

  var clientKey = String(p.clientKey || '').trim();
  if (!clientKey) throw new Error('คำขอไม่มี clientKey — ระบบกันออกใบซ้ำไม่ได้ ไม่ออกให้');
  var props = PropertiesService.getScriptProperties();
  var done = props.getProperty('dk_' + clientKey);
  if (done) return { ok: true, no: done, repeat: true };

  var pick = (p.docs || []).map(function (x) { return String(x || '').trim(); })
    .filter(function (x) { return x; });
  if (!pick.length) throw new Error('ยังไม่ได้เลือกว่าจะวางบิลใบไหนบ้าง');

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) throw new Error('ระบบกำลังยุ่งอยู่ ลองใหม่อีกครั้ง');
  try {
    done = props.getProperty('dk_' + clientKey);
    if (done) return { ok: true, no: done, repeat: true };

    /* อ่านสด ๆ ใต้ lock — ระหว่างที่คนกำลังติ๊กเลือกอยู่ อีกคนอาจวางบิลใบเดียวกันไปแล้ว */
    var pool = billCandidates('');
    var byNo = {};
    pool.rows.forEach(function (r) { byNo[r.no] = r; });

    var chosen = [], missing = [], dup = [], custs = {};
    pick.forEach(function (no) {
      var r = byNo[no];
      if (!r) { missing.push(no); return; }
      if (r.billedOn) { dup.push(no + ' (อยู่ในใบ ' + r.billedOn + ' แล้ว)'); return; }
      chosen.push(r);
      custs[r.custName] = 1;
    });
    if (missing.length) {
      throw new Error('ไม่พบใบพวกนี้ในทะเบียนเอกสาร หรือถูกยกเลิกไปแล้ว: ' + missing.join(' · '));
    }
    if (dup.length) {
      throw new Error('ใบพวกนี้ถูกวางบิลไปแล้ว วางซ้ำไม่ได้: ' + dup.join(' · ') +
        ' — ถ้าใบวางบิลเดิมใช้ไม่ได้ ให้ยกเลิกใบเดิมก่อน แล้วค่อยวางใหม่');
    }
    /* ใบวางบิลใบเดียวต้องเป็นของลูกค้ารายเดียว ไม่งั้นลูกค้าคนหนึ่งจะเห็นยอดของอีกคน */
    var names = Object.keys(custs);
    if (names.length > 1) {
      throw new Error('เลือกใบของลูกค้าหลายรายมาปนกัน (' + names.join(' · ') +
        ') — ใบวางบิลหนึ่งใบเป็นของลูกค้ารายเดียวเท่านั้น');
    }

    if (chosen.length > BILL_MAX_LINES) {
      throw new Error('เลือกมา ' + chosen.length + ' ใบ แต่ใบวางบิลหนึ่งแผ่นพิมพ์ได้ ' +
        BILL_MAX_LINES + ' บรรทัด — ให้แยกเป็นสองใบ ' +
        'ระบบไม่ออกใบที่พิมพ์รายการไม่ครบ เพราะลูกค้าจะตรวจยอดไม่ได้');
    }

    /* เรียงตามวันที่ของใบ เก่าอยู่บน เหมือนใบจริงที่ร้านใช้ */
    chosen.sort(function (a, b) { return String(a.date) < String(b.date) ? -1 : 1; });

    var cfg = appCfg_();
    var when = parseDate_(p.date) || new Date();
    var terms = String(p.terms || chosen[0].terms || 'เครดิต 30 วัน');
    var d = buildBill_(chosen, { terms: terms, creditDays: cfg.creditDays });

    var used = readDocNos_();
    var no = billNo_(cfg.docPrefix.bill || 'BL', when, used.nos);

    var row = nextRow_('doc', SH.doc.IN.no);
    if (!row) throw new Error('ชีท เอกสาร เต็มแล้ว — สั่ง setup() อีกครั้งเพื่อขยายแถว');

    var head = chosen[0];
    var snap = billSnap_(no, when, terms, d, {
      contact: p.contact, contactTel: p.contactTel, note: p.note
    }, {
      name: head.custName, taxId: head.custTaxId, branch: head.custBranch,
      addr: head.custAddr, tel: head.custTel
    });

    writeRow_('doc', row, {
      no: no, type: t.th, date: when, orderNo: '',
      custName: head.custName, custTaxId: head.custTaxId, custBranch: head.custBranch,
      custAddr: head.custAddr, custTel: head.custTel,
      terms: terms, base: d.base, vat: d.vat, total: d.total,
      staff: String(p.by || '').trim().slice(0, 40) || email,
      note: String(p.note || ''), snap: snap
    });
    SpreadsheetApp.flush();
    props.setProperty('dk_' + clientKey, no);
    writeLog_(email, 'ออกใบวางบิล', SH.doc.name, no, t.th, '', d.total,
      'รวม ' + d.count + ' ใบ: ' + chosen.map(function (r) { return r.no; }).join(' '));

    return jsonSafe_({ ok: true, no: no, doc: d, row: row, cust: head.custName });
  } finally {
    lock.releaseLock();
  }
}

/** แถวของเอกสารในทะเบียน — 0 ถ้าไม่มี */
function docRow_(no) {
  var s = sheet_('doc');
  var last = formulaLimit_('doc');
  if (last < DATA_ROW) return 0;
  var want = String(no || '').trim();
  var v = s.getRange(DATA_ROW, SH.doc.IN.no, last - DATA_ROW + 1, 1).getValues();
  for (var i = 0; i < v.length; i++) {
    if (String(v[i][0] || '').trim() === want) return DATA_ROW + i;
  }
  return 0;
}

function docTypeByTh_(th) {
  var want = String(th || '').trim();
  for (var i = 0; i < DOC_TYPES.length; i++) if (DOC_TYPES[i].th === want) return DOC_TYPES[i];
  return null;
}

/** ค่าทุกช่องกรอกของแถวเอกสารหนึ่งแถว — อ่านรวดเดียว */
/**
 * ความกว้างของแถวในชีทเอกสาร นับจากช่องที่มีอยู่จริง ไม่ใช่เลขที่พิมพ์ไว้ตายตัว
 *
 * เคยพลาดมาแล้วครั้งหนึ่ง: โค้ดอ่านถึงคอลัมน์สุดท้ายด้วยเลขที่เขียนไว้ตรง ๆ
 * พอเพิ่มคอลัมน์ใหม่ต่อท้าย ช่องท้ายสุดก็อ่านได้เป็นว่างทุกครั้ง
 * แล้วด่านที่ห้ามแก้ใบที่ส่งไปแล้วก็เลิกทำงานเงียบ ๆ โดยไม่มีอะไรฟ้อง
 * คิดจาก SH.doc.IN เอาเองแบบนี้ เพิ่มคอลัมน์อีกกี่ครั้งก็ไม่พังซ้ำรอยเดิม
 */
/**
 * ช่วงคอลัมน์ของชีทเอกสารที่ "อ่านได้จริง"
 *
 * ตัดให้ไม่เกินความกว้างจริงของชีท เพราะชีทที่ยังไม่ได้สั่ง setup หลังอัปเดต
 * จะยังไม่มีคอลัมน์ที่เพิ่งเพิ่มเข้ามา แล้ว getRange เลยขอบจะโยน error ทันที
 * ผลคือแฟ้มเอกสารทั้งหน้าเปิดไม่ขึ้น เพราะคอลัมน์เดียวที่ยังไม่มี
 * ซึ่งแย่กว่าการไม่มีข้อมูลช่องนั้นมาก — ช่องที่ยังไม่มีอ่านได้เป็นค่าว่างก็พอ
 */
function docSpan_() {
  var C = SH.doc.IN, hi = C.no;
  for (var f in C) if (C[f] > hi) hi = C[f];
  try {
    var wide = sheet_('doc').getMaxColumns();
    if (wide < hi) hi = wide;
  } catch (e) { /* อ่านความกว้างไม่ได้ ใช้ค่าตามผังไปก่อน */ }
  return { lo: C.no, hi: hi, len: hi - C.no + 1 };
}

function docRowValues_(row) {
  var sh = sheet_('doc'), C = SH.doc.IN;
  var sp = docSpan_();
  var v = sh.getRange(row, sp.lo, 1, sp.len).getValues()[0];
  var out = {};
  for (var f in C) out[f] = v[C[f] - sp.lo];
  return out;
}

/**
 * เขียนเนื้อใบเดิมใหม่ทั้งใบ โดยใช้เลขเดิม — แกนกลางของการ "แก้ใบ"
 *
 * ประกอบใหม่จากออเดอร์ตอนนี้ เหมือนตอนออกใบครั้งแรกทุกอย่าง
 *
 * ช่องที่หน้าจอไม่ได้ส่งมา ให้คงของเดิมไว้ ห้ามเขียนทับด้วยค่าว่าง
 * ไม่งั้นการแก้แค่ยอด จะล้างชื่อผู้เสียภาษีกับที่อยู่ของใบทิ้งไปโดยไม่มีใครรู้
 */
function reviseRow_(row, why, p, email) {
  var cur = docRowValues_(row);
  var no = String(cur.no || '').trim();

  var voided = String(cur.voidWhy || '').trim();
  if (voided) {
    throw new Error('ใบ ' + no + ' ถูกยกเลิกไปแล้ว (' + voided + ') — ' +
      'แก้ใบที่ยกเลิกแล้วไม่ได้ ให้ออกใบใหม่แทน');
  }

  /* เส้นแบ่งเดียวที่ตัดสินได้จริงว่าแก้ใบเดิมได้ไหม คือใบออกจากร้านไปหรือยัง
     ระบบเดาเองไม่ได้ จึงให้คนกดบอก แล้วยึดตามนั้นอย่างเคร่งครัด */
  var sent = String(cur.sentAt || '').trim();
  if (sent) {
    throw new Error('ใบ ' + no + ' ถูกทำเครื่องหมายว่าส่งให้ลูกค้าแล้ว (' + sent + ') — ' +
      'แก้ไม่ได้ เพราะใบที่ลูกค้าถืออยู่จะไม่ตรงกับในระบบ ' +
      'ให้ยกเลิกใบนี้แล้วออกใบใหม่แทน');
  }

  var t = docTypeByTh_(cur.type);
  if (!t) throw new Error('ใบ ' + no + ' มีชนิดเอกสารเป็น "' + cur.type + '" ซึ่งระบบไม่รู้จัก');

  var orderNo = String(cur.orderNo || '').trim();
  var oldTotal = Number(cur.total || 0);
  var oldNote = String(cur.note || '');
  var oldSnap = null;
  try { oldSnap = JSON.parse(String(cur.snap || '')); } catch (e) { oldSnap = null; }

  /* ช่องที่คนแก้ได้ ต้องรู้ค่าก่อนประกอบใบ เพราะใบวางบิลเอา "เงื่อนไขชำระเงิน"
     ไปคิดวันครบกำหนดของทุกบรรทัด แก้เป็นเครดิต 60 วัน วันครบกำหนดต้องขยับตาม */
  var has = function (k) { return p[k] !== undefined && p[k] !== null; };
  var cu = p.cust || {
    name: cur.custName, taxId: cur.custTaxId, branch: cur.custBranch,
    addr: cur.custAddr, tel: cur.custTel, email: cur.custEmail
  };
  var po = has('po') ? p.po : cur.po;
  var terms = has('terms') ? p.terms : cur.terms;
  var form = has('form') ? p.form : ((oldSnap && oldSnap.form) || []);

  /* วันที่บนใบ — แก้ได้เฉพาะใบที่ยังไม่ได้ส่งให้ลูกค้า (ด่านข้างบนกันไว้แล้ว)
     ของเดิมล็อกไว้ตายตัวด้วยเหตุผลว่า "วันที่คือจุดตั้งต้นทางภาษี"
     ซึ่งจริง แต่ยอดเงินก็เป็นจุดตั้งต้นทางภาษีเหมือนกัน และยอดแก้ได้มาตลอด
     เส้นแบ่งจริงของไฟล์นี้คือ "ใบออกจากร้านไปหรือยัง" ไม่ใช่ว่าเป็นช่องไหน
     ใบที่ยังไม่มีใครถือ วันที่ยังไม่ได้มีผลกับใคร

     ของจริงที่ทำให้ต้องเปิด: ใบ ONIV26-00342 ออกวันที่ 4 ต.ค. แต่ระบบลงวันที่
     29 ก.ย. ตามวันที่สั่งซื้อ ลูกค้าขอให้เป็นวันที่ออกจริง
     ถ้าแก้วันไม่ได้ ต้องยกเลิกแล้วออกใหม่ = เผาเลขในเล่มทิ้งหนึ่งเลขเพราะวันที่
     ซึ่งเป็นสิ่งที่ปุ่มแก้ใบมีไว้เพื่อไม่ให้เกิด */
  var oldDate = (cur.date instanceof Date) ? isoDate_(cur.date) : String(cur.date || '');
  var date = oldDate;
  if (has('date') && String(p.date).trim()) {
    /* ตรวจรูปแบบเองก่อน ห้ามพึ่ง parseDate_ ตรงนี้ — ตัวนั้นคืน "วันนี้"
       ให้กับทุกอย่างที่อ่านไม่ออก ซึ่งเหมาะกับช่องที่เว้นว่างได้
       แต่กับวันที่บนใบกำกับภาษีแปลว่าพิมพ์ผิดแล้วใบไปลงวันนี้เงียบ ๆ */
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(p.date).trim())) {
      throw new Error('วันที่บนใบอ่านไม่ออก ("' + p.date + '") — ต้องเป็นแบบ 2026-10-04');
    }
    var pd = parseDate_(String(p.date).trim());
    if (!pd) {
      throw new Error('วันที่บนใบอ่านไม่ออก ("' + p.date + '") — ต้องเป็นแบบ 2026-10-04');
    }
    /* ลงวันที่ล่วงหน้าไม่ได้ ใบกำกับภาษีออกก่อนวันที่บนใบไม่ได้ */
    var nd = isoDate_(pd);
    if (nd > isoDate_(new Date())) {
      throw new Error('ลงวันที่ล่วงหน้าไม่ได้ (' + nd + ') — ' +
        'ใบกำกับภาษีลงวันที่ที่ยังมาไม่ถึงไม่ได้');
    }
    date = nd;
  }
  var dateMoved = (date !== oldDate);

  var src = null, isBill = (t.key === 'bill');
  if (isBill) {
    /* ใบวางบิลไม่ได้ผูกกับออเดอร์ใบเดียว มันรวมใบขายหลายใบไว้ด้วยกัน
       ของเดิมจึงวิ่งไปหาออเดอร์แล้วตาย ทั้งที่ใบนี้มีทุกอย่างอยู่ในตัวเองแล้ว

       ยอดเงินเอาจากภาพถ่ายของใบเดิมทั้งก้อน ไม่คิดใหม่จากออเดอร์เด็ดขาด —
       ใบวางบิลต้องเท่ากับใบขายที่ลูกค้าถืออยู่เป๊ะ ถ้าไปคิดใหม่แล้วราคาสินค้า
       ในชีทเปลี่ยนไปตอนไหน ยอดสองใบจะไม่ตรงกันเงียบ ๆ แล้วทวงเงินไม่ได้
       ที่แก้ได้จริงจึงมีแต่ตัวหนังสือ: ชื่อผู้ซื้อ · PO · เงื่อนไข · ผู้ติดต่อ · หมายเหตุ */
    if (!oldSnap || !oldSnap.docs || !oldSnap.docs.length) {
      throw new Error('ใบวางบิล ' + no + ' ไม่มีรายการใบที่รวมไว้เก็บอยู่ในระบบ ' +
        '(ออกก่อนระบบเริ่มเก็บ) — แก้ไม่ได้ ให้ยกเลิกใบนี้แล้ววางบิลใหม่ ' +
        'ใบขายที่อยู่ในนั้นจะกลับมาวางบิลได้เองหลังยกเลิก');
    }
  } else if (t.quote) {
    src = { items: p.items || (oldSnap && oldSnap.lines) || [], ship: p.ship, discount: p.discount };
  } else {
    if (!orderNo) throw new Error('ใบ ' + no + ' ไม่ได้อ้างออเดอร์ไว้ จึงประกอบใหม่ให้ไม่ได้');
    var ord = findOrder_(orderNo);
    if (!ord) throw new Error('ไม่พบออเดอร์ ' + orderNo + ' ในชีท');
    src = { items: ord.items, ship: ord.ship, discount: ord.discount };
  }

  /* วิธีคิดภาษีต้องเป็นแบบเดิมของใบนั้น ถ้าหน้าจอไม่ได้สั่งมาเป็นอย่างอื่น */
  var novat = (p.novat !== undefined) ? !!p.novat : !!(oldSnap && oldSnap.novat);

  /* กดเสีย VAT ผิดแล้วอยากแก้ให้เป็นไม่มี VAT — แก้ที่ใบเดิมไม่ได้
     เลขใบนี้มาจากชุดเลขใบกำกับภาษี ซึ่งต้องเรียงต่อกันไม่ขาดและสรรพากรตรวจ
     ถ้าปล่อยให้กลายเป็นใบไม่มีภาษีทั้งที่ยังถือเลขชุดนั้น เล่มจะมีใบที่ไม่ใช่
     ใบกำกับภาษีปนอยู่ตรงกลาง อธิบายตอนถูกตรวจไม่ได้
     ทางที่ถูกคือยกเลิกใบนี้ แล้วออกใหม่เป็นบิลเงินสด ซึ่งมีชุดเลขของตัวเอง */
  if (novat && t.vat) {
    throw new Error('ใบ ' + no + ' เป็น' + t.th + ' ซึ่งใช้เลขชุดใบกำกับภาษี ' +
      'แก้ให้กลายเป็นใบไม่มี VAT ไม่ได้ — ถ้าขายนี้ไม่ต้องออกใบกำกับภาษี ' +
      'ให้ยกเลิกใบนี้ แล้วออกใหม่เป็น "บิลเงินสด" ซึ่งมีชุดเลขของตัวเอง');
  }
  var vatMode = p.vatMode || (oldSnap && oldSnap.vatMode) || appCfg_().vatMode;
  var d = isBill
    ? buildBill_(oldSnap.docs, { terms: terms, creditDays: appCfg_().creditDays })
    : buildDoc_(t.key, src, { vatRate: novat ? 0 : cfgGet_().vatRate, vatMode: vatMode });

  /* นับว่าแก้เป็นครั้งที่เท่าไร จากร่องรอยที่จดไว้ในช่องประวัติการแก้ใบ
     ใบเก่าที่จดไว้ในหมายเหตุตั้งแต่ก่อนแยกคอลัมน์ ก็ยังนับต่อจากของเดิมได้ถูก
     (fixDocNotes ย้ายให้แล้ว แต่ถ้ายังไม่ได้สั่ง ก็ต้องไม่นับผิดเป็นครั้งที่ 1 ใหม่) */
  var oldTrail = String(cur.revise || '');
  var seen = String(oldTrail || oldNote);
  /* นับจาก "เลขครั้งที่สูงสุดที่เคยจดไว้" ไม่ใช่จาก "จำนวนก้อนที่นับได้"
     สองอย่างนี้เท่ากันตอนทุกอย่างปกติ แต่ต่างกันตอนมีก้อนหายไปสักก้อน
     (คนเผลอลบข้อความบางส่วนในชีท ซึ่งเกิดขึ้นจริง) ถ้านับจากจำนวนก้อน
     เลขครั้งที่จะย้อนกลับไปซ้ำของเดิม แล้วประวัติจะมี "ครั้งที่ 3" สองอัน
     ที่อ่านย้อนไม่ออกว่าอันไหนก่อนอันไหนหลัง */
  var nums = seen.match(/\[แก้ไขครั้งที่ (\d+)/g) || [];
  var top = (seen.match(/\[แก้ไขครั้งที่ /g) || []).length;
  for (var q = 0; q < nums.length; q++) {
    var nq = Number(String(nums[q]).replace(/\D/g, '')) || 0;
    if (nq > top) top = nq;
  }
  var times = top + 1;
  var who = String(p.by || '').trim() || email;
  var stamp = '[แก้ไขครั้งที่ ' + times + ': ' + why + ' · ยอดเดิม ' + oldTotal +
    (dateMoved ? ' · วันที่เดิม ' + oldDate + ' เปลี่ยนเป็น ' + date : '') +
    ' โดย ' + who + ' ' + stampTime_() + ']';

  /* หมายเหตุเป็นของลูกค้า ไม่ใช่ของระบบ — ช่องนี้ถูกพิมพ์ลงกระดาษที่ส่งออกไปจริง
     ร่องรอยการแก้จึงห้ามมาปนตรงนี้ ไปอยู่ช่องประวัติการแก้ใบซึ่งไม่มีใครเอาไปพิมพ์ */
  var note = String(has('note') ? p.note : oldNote).trim();
  /* ใบเก่าที่ร่องรอยยังค้างอยู่ในหมายเหตุ ย้ายออกให้เลยตอนแก้รอบนี้
     ไม่ต้องรอ fixDocNotes และไม่ต้องให้คนไปนั่งลบเองทีละใบ */
  var stuck = note.match(/\[แก้ไขครั้งที่ [^\]]*\]/g) || [];
  if (stuck.length) {
    note = note.replace(/\s*\[แก้ไขครั้งที่ [^\]]*\]/g, '').trim();
    oldTrail = (oldTrail ? oldTrail + ' ' : '') + stuck.join(' ');
  }
  note = note.slice(0, 900);
  /* เก่าสุดอยู่หน้า ใหม่สุดต่อท้าย อ่านไล่ลงมาได้ตามลำดับเวลา
     ยาวเกินช่องก็ตัด "หัว" ทิ้ง ไม่ใช่ตัดท้าย — ครั้งล่าสุดคือครั้งที่คนอยากรู้ */
  var trail = (oldTrail ? oldTrail + ' ' : '') + stamp;
  if (trail.length > 2000) trail = trail.slice(trail.length - 2000);

  var upd = {
    custName: String(cu.name || ''), custTaxId: String(cu.taxId || ''),
    custBranch: String(cu.branch || ''), custAddr: String(cu.addr || ''),
    custTel: String(cu.tel || ''), custEmail: String(cu.email || ''),
    custCode: String((p.cust && p.cust.code) || cur.custCode || ''),
    po: String(po || ''), terms: String(terms || ''),
    base: d.base, vat: d.vat, total: d.total,
    staff: who.slice(0, 40),
    note: note, revise: trail,
    /* ใบวางบิลเก็บภาพถ่ายคนละรูปกับใบสินค้า (เก็บรายการเอกสาร ไม่ใช่รายการสินค้า)
       เขียนผิดรูปเมื่อไร ใบที่แก้แล้วจะพิมพ์ซ้ำไม่ได้ และจะรู้ตอนลูกค้ารออยู่ */
    snap: isBill
      ? billSnap_(no, parseDate_(date) || cur.date || new Date(), terms, d, {
          contact: has('contact') ? p.contact : (oldSnap && oldSnap.contact),
          contactTel: has('contactTel') ? p.contactTel : (oldSnap && oldSnap.contactTel),
          note: note
        }, cu)
      : docSnap_(d, {
          cust: cu, po: po, terms: terms, date: date, note: note, form: form,
          validTo: (oldSnap && oldSnap.validTo) || '', vatMode: vatMode, novat: novat
        }, no, t)
  };
  /* แตะช่องวันที่เฉพาะตอนที่เปลี่ยนจริง ใบที่ไม่ได้ขอแก้วันต้องไม่ถูกเขียนทับ
     แม้จะเขียนค่าเดิมกลับไป ก็ยังเป็นการแตะช่องที่ไม่มีใครสั่งให้แตะ */
  if (dateMoved) upd.date = parseDate_(date) || cur.date;
  writeRow_('doc', row, upd);

  writeLog_(email, 'แก้ไขเอกสาร', SH.doc.name, no, t.th, oldTotal, d.total,
    why + ' · แก้ครั้งที่ ' + times + ' โดย ' + who + ' (บัญชี ' + email + ')' +
    (dateMoved ? ' · วันที่ ' + oldDate + ' → ' + date : '') +
    (orderNo ? ' · ออเดอร์ ' + orderNo : ''));

  return { no: no, doc: d, row: row, times: times, before: oldTotal, type: t.th,
           date: date, dateBefore: oldDate, dateMoved: dateMoved };
}

/**
 * แก้เนื้อใบที่ออกผิด "โดยยังไม่ได้ส่งให้ลูกค้า" — เลขใบเดิม ไม่กินเลขใหม่
 *
 * ของเดิมมีทางเดียวคือยกเลิกใบเก่าแล้วออกใบใหม่ ซึ่งถูกต้องเมื่อใบไปถึงมือลูกค้าแล้ว
 * แต่ถ้าใบยังไม่ออกจากร้าน การเผาเลขทิ้งใบหนึ่งทุกครั้งที่พิมพ์ผิดทำให้เล่มเต็มไปด้วย
 * ใบยกเลิก และเลขที่ใช้จริงกระโดดจนตามยาก ซึ่งเป็นเรื่องที่เจ้าของร้านเจอจริงทุกวัน
 *
 * สิ่งที่ไม่ถูกแตะเด็ดขาด
 *   เลขที่เอกสาร — ทั้งเล่มจึงยังเรียงครบ ไม่มีเลขข้ามและไม่มีเลขซ้ำ
 *   ชนิดเอกสาร   — ใบเสร็จแก้เป็นใบแจ้งหนี้ไม่ได้ คนละเล่มคนละชุดเลข
 *
 * วันที่บนใบแก้ได้ตั้งแต่ 4 ต.ค. 69 (เดิมล็อกไว้)
 *   เหตุผลเดิมคือ "วันที่คือจุดตั้งต้นทางภาษี" ซึ่งจริง แต่ยอดเงินก็เป็นเหมือนกัน
 *   และยอดแก้ได้มาตลอด เส้นแบ่งจริงคือใบออกจากร้านไปหรือยัง ซึ่งด่าน sentAt
 *   ข้างบนกันไว้อยู่แล้ว ใบที่ยังไม่มีใครถือ วันที่ยังไม่ได้มีผลกับใคร
 *   ถ้าล็อกไว้ การพิมพ์วันผิดจะต้องเผาเลขในเล่มทิ้งหนึ่งเลขทุกครั้ง
 *   ซึ่งเป็นสิ่งที่ปุ่มนี้มีไว้เพื่อไม่ให้เกิด
 *   วันที่เดิมถูกจดไว้ทั้งในประวัติการแก้ใบและใน Log ย้อนดูได้เสมอ
 *
 * ทุกครั้งที่แก้ ยอดเดิมถูกจดไว้ในช่องหมายเหตุของใบและใน Log
 * ใบที่แก้ไปแล้วกี่ครั้งจึงตรวจย้อนได้เสมอ ไม่ใช่เงียบหายไปกับการเขียนทับ
 */
function reviseDoc(payload) {
  var email = requireStaff_();
  var p = payload || {};
  var want = String(p.no || '').trim();
  if (!want) throw new Error('ไม่ได้บอกว่าจะแก้ใบไหน');

  var why = String(p.why || '').trim();
  if (why.length < 5) {
    throw new Error('ต้องบอกเหตุผลที่แก้อย่างน้อย 5 ตัวอักษร — ' +
      'ใบเดียวกันที่ยอดเปลี่ยนต้องอธิบายได้ว่าเปลี่ยนเพราะอะไร');
  }

  var ck = String(p.clientKey || '').trim();
  var props = PropertiesService.getScriptProperties();
  if (ck && props.getProperty('rk_' + ck)) return { ok: true, no: want, repeat: true };

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) throw new Error('ระบบกำลังยุ่งอยู่ ลองใหม่อีกครั้ง');
  try {
    if (ck && props.getProperty('rk_' + ck)) return { ok: true, no: want, repeat: true };

    var row = docRow_(want);
    if (!row) throw new Error('ไม่พบใบเลขที่ ' + want + ' ในชีท ' + SH.doc.name);

    var r = reviseRow_(row, why, p, email);
    SpreadsheetApp.flush();
    if (ck) props.setProperty('rk_' + ck, want);
    r.ok = true;
    return r;
  } finally {
    lock.releaseLock();
  }
}

/**
 * ส่งใบให้ลูกค้าทางอีเมล พร้อมตราประทับบริษัท
 *
 * ทำไมตราอยู่ตรงนี้ที่เดียว: ใบที่พิมพ์ลงกระดาษ ร้านปั๊มตรายางเองอยู่แล้ว
 * แต่ไฟล์ที่ส่งทางอีเมลปั๊มมือไม่ได้ ระบบจึงต้องวาดตราให้เฉพาะฉบับที่ส่งอีเมล
 * ถ้าวาดให้ทุกใบ ใบที่พิมพ์ออกมาจะมีตราสองอัน และอันที่พิมพ์ก็ไม่ใช่ตราจริง
 *
 * หน้าจอเป็นคนวาดกระดาษ (แบบเดียวกับที่ใช้พิมพ์) แล้วส่งรูปมาที่นี่
 * ฝั่งนี้แปลงเป็น PDF แล้วแนบไป — ลูกค้าเปิดได้ทุกเครื่องโดยไม่ต้องมีแอปอะไร
 *
 * ส่งซ้ำได้ ไม่ได้ห้าม (ลูกค้าบอกว่าไม่ได้รับ เป็นเรื่องปกติ)
 * แต่จดไว้ทุกครั้งว่าส่งไปเมื่อไร ถึงใคร จะได้ตอบได้ว่าส่งไปกี่รอบแล้ว
 */
function emailDoc(payload) {
  var email = requireStaff_();
  var p = payload || {};
  var want = String(p.no || '').trim();
  if (!want) throw new Error('ไม่ได้บอกว่าจะส่งใบไหน');

  var to = String(p.to || '').trim();
  if (!to) throw new Error('ใบนี้ไม่มีอีเมลลูกค้า — ใส่อีเมลในใบก่อน แล้วค่อยส่ง');
  /* ที่อยู่อีเมลผิดหนึ่งตัวอักษร = ใบกำกับภาษีหลุดไปหาคนอื่น
     กันแบบหยาบ ๆ ตรงนี้ก่อน ดีกว่าปล่อยให้ MailApp โยน error ที่อ่านไม่รู้เรื่อง */
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    throw new Error('อีเมล "' + to + '" ไม่ถูกต้อง ตรวจอีกครั้งก่อนส่ง');
  }

  /* หน้าจอทำ PDF มาให้เสร็จแล้ว ฝั่งนี้แค่แนบ

     ของเดิมรับ PNG แล้วสั่ง getAs('application/pdf') ซึ่ง Apps Script ทำไม่ได้
     ("ระบบยังไม่สนับสนุนการแปลงจาก image/png เป็น application/pdf")
     แต่แอปมีตัวทำ PDF ในเบราว์เซอร์อยู่แล้ว จึงให้ฝั่งนั้นทำมาเลย
     รับ PNG ไว้ด้วยเผื่อหน้าจอรุ่นเก่ายังส่งแบบเดิมมา — แนบเป็นรูปไปก่อน
     ดีกว่าอีเมลไม่ออกเลย */
  var pdf = /^data:application\/pdf;base64,([\s\S]+)$/.exec(String(p.pdf || ''));
  var png = /^data:image\/png;base64,([\s\S]+)$/.exec(String(p.png || ''));
  if (!pdf && !png) throw new Error('ไม่มีไฟล์ใบที่จะส่ง — ลองกดใหม่อีกครั้ง');

  var row = docRow_(want);
  if (!row) throw new Error('ไม่พบใบเลขที่ ' + want + ' ในชีท ' + SH.doc.name);
  var cur = docRowValues_(row);

  /* ใบที่ยกเลิกแล้วห้ามหลุดออกจากร้านเด็ดขาด ไม่ว่าทางไหน
     กระดาษมีตราว่ายกเลิกให้เห็น แต่คนกดส่งอีเมลอาจไม่ทันดู */
  var voided = String(cur.voidWhy || '').trim();
  if (voided) {
    throw new Error('ใบ ' + want + ' ถูกยกเลิกไปแล้ว (' + voided + ') — ส่งให้ลูกค้าไม่ได้');
  }

  var file = pdf
    ? Utilities.newBlob(Utilities.base64Decode(pdf[1]), 'application/pdf', want + '.pdf')
    : Utilities.newBlob(Utilities.base64Decode(png[1]), 'image/png', want + '.png');

  var cfg = appCfg_();
  var co = (cfg.co || {});
  var shop = String(co.name || co.shortName || '').trim() || 'ทางร้าน';
  var subject = String(p.subject || '').trim() ||
    (String(cur.type || 'เอกสาร') + ' เลขที่ ' + want + ' จาก ' + shop);
  /* ตัวสำรองเผื่อหน้าจอไม่ได้ส่งข้อความมา — ปกติหน้าจอส่งมาเสมอ
     เพราะคนกดต้องอ่านและแก้ได้ก่อน ตัวนี้จึงเป็นทางที่ไม่ควรถูกใช้
     แต่ต้องมี ไม่งั้นอีเมลจะออกไปเป็นตัวเปล่า ๆ ถ้าหน้าจอเปลี่ยนไปวันหลัง */
  var body = String(p.body || '').trim() ||
    ('เรียน ' + (String(cur.custName || '').trim() || 'คุณลูกค้า') + '\n\n' +
     'บริษัทฯ ได้ส่งเอกสาร ' + String(cur.type || 'เอกสาร') + ' เลขที่ ' + want +
     ' ยอดรวม ' + money_(cur.total) + ' บาท แนบมาพร้อมอีเมลฉบับนี้\n\n' +
     'ขอแสดงความนับถือ\n' + shop);

  /* ต้องเป็น GmailApp ไม่ใช่ MailApp

     MailApp ส่งผ่านบริการเมลของ Apps Script ซึ่งไม่ผ่านกล่องจดหมายของคนส่ง
     แปลว่าส่งสำเร็จแต่ไม่มีสำเนาอยู่ในโฟลเดอร์ "ส่งแล้ว" เลยสักฉบับ
     ร้านที่ส่งใบกำกับภาษีให้ลูกค้าต้องพิสูจน์ได้ว่าส่งไปแล้วจริง เมื่อไร ถึงใคร
     — ของจริง 18 ก.ย. 69 เจ้าของร้านเปิดช่อง "ส่งแล้ว" แล้วไม่เจออะไรเลย
     GmailApp ส่งผ่าน Gmail ของคนที่กำลังเปิดแอป จึงมีสำเนาเก็บไว้ตามปกติ

     ชื่อผู้ส่งใช้ชื่อบริษัท ไม่ใช่ชื่อบัญชี ลูกค้าจะได้รู้ว่าใครส่งมาตั้งแต่ยังไม่เปิดอ่าน */
  GmailApp.sendEmail(to, subject, body,
    { name: shop, attachments: [file] });

  /* จดในช่องร่องรอยการแก้ใบ ซึ่งเป็นช่องหลังบ้านล้วน ไม่ถูกพิมพ์ลงกระดาษ
     ไม่เพิ่มคอลัมน์ใหม่โดยตั้งใจ เพราะการเพิ่มคอลัมน์ต้องสั่ง setup ซ้ำ
     ซึ่งเป็นงานที่เจ้าของร้านต้องไปทำในชีทเอง และพลาดได้ */
  var at = stampTime_();
  var trail = String(cur.revise || '');
  writeRow_('doc', row, {
    revise: (trail ? trail + ' ' : '') + '[ส่งอีเมล ' + at + ' → ' + to + ']'
  });
  SpreadsheetApp.flush();
  writeLog_(email, 'ส่งอีเมล', SH.doc.name, want, 'อีเมลลูกค้า', '', to,
    'แนบ ' + file.getName() + ' พร้อมตราประทับบริษัท');

  return { ok: true, no: want, to: to, at: at };
}

/**
 * ทำเครื่องหมายว่าใบนี้ส่งให้ลูกค้าไปแล้ว — ปิดประตูการแก้ใบเดิมถาวร
 *
 * ตราบใดที่ใบยังอยู่ในร้าน แก้กี่ครั้งก็ได้ด้วยเลขเดิม (ระบบเพิ่งเริ่มใช้ ยังต้องลองผิดลองถูก)
 * แต่วินาทีที่ใบออกจากร้าน กติกาเปลี่ยนทันที เพราะลูกค้าถือกระดาษอยู่ในมือแล้ว
 * ตั้งแต่นั้นต้องยกเลิกแล้วออกใบใหม่เท่านั้น
 *
 * กดพลาดแล้วปลดได้ ด้วยการล้างช่อง "ส่งให้ลูกค้าแล้วเมื่อ" ในชีท เอกสาร
 * แต่ต้องทำในชีทโดยตั้งใจ ไม่ใช่เผลอกดปุ่มในแอป
 */
function markSent(no, by) {
  var email = requireStaff_();
  var want = String(no || '').trim();
  if (!want) throw new Error('ไม่ได้บอกว่าจะทำเครื่องหมายใบไหน');

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('ระบบกำลังยุ่งอยู่ ลองใหม่อีกครั้ง');
  try {
    var row = docRow_(want);
    if (!row) throw new Error('ไม่พบใบเลขที่ ' + want + ' ในชีท ' + SH.doc.name);

    var sh = sheet_('doc');
    var C = SH.doc.IN;
    var had = String(sh.getRange(row, C.sentAt).getValue() || '').trim();
    if (had) return { ok: true, no: want, at: had, already: true };

    var who = String(by || '').trim() || email;
    var at = stampTime_() + ' โดย ' + who;
    writeRow_('doc', row, { sentAt: at });
    SpreadsheetApp.flush();
    writeLog_(email, 'ส่งเอกสาร', SH.doc.name, want, 'ส่งให้ลูกค้าแล้ว', '', at,
      'กดจากแอปโดย ' + who + ' (บัญชี ' + email + ') — ตั้งแต่นี้แก้ใบนี้ไม่ได้แล้ว');
    return { ok: true, no: want, at: at };
  } finally {
    lock.releaseLock();
  }
}

/** แก้ใบที่ยังใช้อยู่ทุกใบของออเดอร์หนึ่ง ให้ตรงกับออเดอร์ที่เพิ่งแก้ */
function reviseOrderDocs_(orderNo, why, by, email) {
  var rows = liveDocRowsOf_(orderNo), out = [];
  for (var i = 0; i < rows.length; i++) {
    out.push(reviseRow_(rows[i].row, why, { by: by }, email));
  }
  return out;
}

/** เลขเอกสารที่เคยออกไปแล้วทั้งหมด + ดัชนีว่าออเดอร์ไหนออกใบชนิดไหนไปแล้ว */
function readDocNos_() {
  var out = { nos: [], byOrder: {} };
  var s = sheet_('doc');
  var last = formulaLimit_('doc');
  if (last < DATA_ROW) return out;
  var n = last - DATA_ROW + 1;
  var v = s.getRange(DATA_ROW, SH.doc.IN.no, n, SH.doc.IN.voidWhy - SH.doc.IN.no + 1).getValues();
  var iType = SH.doc.IN.type - SH.doc.IN.no;
  var iOrd = SH.doc.IN.orderNo - SH.doc.IN.no;
  var iVoid = SH.doc.IN.voidWhy - SH.doc.IN.no;
  for (var i = 0; i < v.length; i++) {
    var no = String(v[i][0] || '').trim();
    if (!no) continue;
    out.nos.push(no);
    /* ใบที่ยกเลิกไปแล้วไม่นับเป็นใบที่ยังใช้อยู่ จึงออกใบใหม่แทนได้
       แต่เลขของมันยังอยู่ในชุด ไม่เอาเลขเดิมมาใช้ซ้ำ */
    if (String(v[i][iVoid] || '').trim()) continue;
    var ord = String(v[i][iOrd] || '').trim();
    if (!ord) continue;
    var th = String(v[i][iType] || '').trim();
    for (var k = 0; k < DOC_TYPES.length; k++) {
      if (DOC_TYPES[k].th === th) out.byOrder[ord + '|' + DOC_TYPES[k].key] = no;
    }
  }
  return out;
}

/**
 * ภาพถ่ายของใบตอนที่ออก — เก็บลงชีทช่องเดียวเป็น JSON
 *
 * มีไว้เพื่อ "พิมพ์ซ้ำ" ให้ได้ใบเดิมทุกตัวอักษร ถ้าไปประกอบใหม่จากออเดอร์
 * ตอนกดพิมพ์ซ้ำ แล้วออเดอร์ถูกแก้ทีหลัง (แก้ราคา เพิ่มของ ลดของ)
 * ใบที่พิมพ์ออกมาจะไม่ตรงกับใบที่ลูกค้าถืออยู่และที่ส่งบัญชีไปแล้ว
 * ใบกำกับภาษีสองใบเลขเดียวกันแต่ยอดคนละอย่าง เป็นปัญหาภาษีของทั้งสองฝ่าย
 *
 * ใบเสนอราคาไม่ได้ผูกกับออเดอร์เลย ถ้าไม่เก็บตรงนี้ก็ประกอบกลับไม่ได้เลยด้วยซ้ำ
 */
function docSnap_(d, p, no, t) {
  var cu = p.cust || {};
  try {
    return JSON.stringify({
      v: 1, no: no, type: t.key, date: String(p.date || ''),
      lines: d.lines, base: d.base, vat: d.vat, vatRate: d.vatRate,
      total: d.total, totalText: d.totalText,
      cust: {
        name: String(cu.name || ''), taxId: String(cu.taxId || ''),
        branch: String(cu.branch || ''), addr: String(cu.addr || ''),
        tel: String(cu.tel || ''), email: String(cu.email || '')
      },
      po: String(p.po || ''), terms: String(p.terms || ''),
      note: String(p.note || ''), validTo: String(p.validTo || ''),
      /* วิธีคิดภาษีของใบนี้ ต้องเก็บไว้ ไม่งั้นตอนแก้ใบทีหลังจะเดาไม่ถูก
         แล้วใบเดิมที่ไม่คิด VAT อาจกลายเป็นคิด VAT ขึ้นมาเงียบ ๆ */
      vatMode: String(p.vatMode || ''), novat: !!p.novat,
      /* ชื่อที่คนออกใบเลือกให้ขึ้นเข้มบนหัวใบ ต้องเก็บไว้ด้วย
         ไม่งั้นพิมพ์ซ้ำแล้วได้หัวใบคนละแบบกับใบที่ลูกค้าถืออยู่ */
      form: (p.form || []).map(Number).filter(function (n) { return n >= 0 && n <= 3; })
    });
  } catch (e) {
    /* เก็บภาพถ่ายไม่ได้ ไม่ใช่เหตุให้ออกใบไม่สำเร็จ — ใบยังถูกต้องทุกอย่าง
       แค่พิมพ์ซ้ำทีหลังต้องประกอบจากออเดอร์แทน ซึ่งแอปจะเตือนให้เอง */
    Logger.log('เก็บภาพถ่ายใบ ' + no + ' ไม่ได้: ' + e.message);
    return '';
  }
}

/**
 * ใบที่เคยออกให้ออเดอร์นี้ — ไว้ให้หน้าจอโชว์ปุ่มพิมพ์ซ้ำ
 * orderNo ว่าง = เอาใบเสนอราคาล่าสุดมาให้ (ใบเสนอราคาไม่ผูกกับออเดอร์)
 */
/** ชนิดนี้เป็นใบเสนอราคาไหม — ถามจาก DOC_TYPES ไม่ใช่เทียบชื่อไทยด้วยมือ
    วันที่มีคนแก้ชื่อชนิดเอกสารในชีท การเทียบสตริงตรง ๆ จะเงียบ ๆ ผิดไปเอง */
function isQuoteTh_(th) {
  var t = docTypeByTh_(th);
  return !!(t && t.quote);
}

function listDocs(orderNo) {
  requireStaff_();
  var want = String(orderNo || '').trim();
  var s = sheet_('doc');
  var last = formulaLimit_('doc');
  if (last < DATA_ROW) return [];
  var n = last - DATA_ROW + 1;
  var C = SH.doc.IN;
  var v = s.getRange(DATA_ROW, C.no, n, docSpan_().len).getValues();
  var at = function (col) { return col - C.no; };
  var out = [];
  for (var i = 0; i < v.length; i++) {
    var no = String(v[i][0] || '').trim();
    if (!no) continue;
    var ord = String(v[i][at(C.orderNo)] || '').trim();
    var th = String(v[i][at(C.type)] || '').trim();
    if (want) {
      if (ord !== want) continue;
    } else {
      /* ไม่ระบุออเดอร์ = หน้าใบเสนอราคา ต้องได้ "ใบเสนอราคา" เท่านั้น
         ของเดิมกรองด้วย "ไม่มีเลขออเดอร์" อย่างเดียว ซึ่งไม่ใช่เรื่องเดียวกัน
         ใบเสร็จ/ใบกำกับภาษีที่ออกโดยไม่ผูกออเดอร์ก็ไม่มีเลขออเดอร์เหมือนกัน
         จึงไปกองปนอยู่ในรายการใบเสนอราคา แล้วเจ้าของร้านเปิดมาเห็นใบเสร็จสองใบ
         นึกว่าเอกสารที่เหลือหายไปทั้งหมด ทั้งที่อยู่ในชีทครบ (เจอจริง 15 ก.ย. 69)
         ใบกำกับภาษีต้องอยู่หน้าของใบกำกับภาษี ไม่ใช่มาปนกับใบที่ยังไม่ได้ขาย */
      if (ord) continue;
      if (!isQuoteTh_(th)) continue;
    }
    var rvl = reviseInfo_(v[i][at(C.revise)], v[i][at(C.note)]);
    out.push({
      no: no, type: String(v[i][at(C.type)] || ''),
      date: isoDate_(v[i][at(C.date)]), orderNo: ord,
      custName: String(v[i][at(C.custName)] || ''),
      total: Number(v[i][at(C.total)] || 0),
      voidWhy: String(v[i][at(C.voidWhy)] || '').trim(),
      revised: rvl.n, lastRevise: rvl.last,
      /* ส่งไปแล้วหรือยัง เป็นตัวตัดสินว่าหน้าจอจะโชว์ปุ่มแก้ใบให้ไหม */
      sentAt: String(v[i][at(C.sentAt)] || '').trim(),
      /* ส่งบัญชีไปแล้วหรือยัง — เฉพาะใบที่ไม่มีออเดอร์ ใบที่มีออเดอร์
         จดสถานะไว้บนแถวออเดอร์ หน้าจอจึงใช้ช่องนี้แค่กับใบที่ไม่มีออเดอร์ */
      acctAt: String(v[i][at(C.acctAt)] || '').trim(),
      hasSnap: !!String(v[i][at(C.snap)] || '').trim()
    });
  }
  /* ใบล่าสุดอยู่บนสุด คนมักพิมพ์ซ้ำใบที่เพิ่งออก */
  out.reverse();
  return jsonSafe_(want ? out : out.slice(0, 20));
}

/**
 * ค้นเอกสารที่ออกไปแล้ว — ทุกชนิด ทั้งชีท ไม่ใช่แค่ใบล่าสุด
 *
 * ทำไมต้องมีตัวนี้ทั้งที่มี listDocs อยู่แล้ว: listDocs คืนเฉพาะใบที่ "ไม่มีเลขออเดอร์"
 * ซึ่งแปลว่าใบเสนอราคาที่ยังไม่ได้ทำเป็นออเดอร์เท่านั้น
 * แต่ใบเสร็จ/ใบกำกับภาษี ใบแจ้งหนี้ และใบมัดจำ ออกจากออเดอร์เสมอ จึงมีเลขออเดอร์ทุกใบ
 * แปลว่าใบกำกับภาษีที่ออกไปแล้ว "ไม่เคยโผล่ในรายการนั้นเลยสักใบ" — หาไม่เจอทั้งที่อยู่ในชีท
 *
 * counts นับจากทั้งชีท (หลังกรองคำค้นแล้ว) ไม่ใช่นับจากที่ตัดมาโชว์
 * จะได้ไม่เกิดกรณี "ชนิดนี้ 0 ใบ" ทั้งที่มีอยู่จริงแต่ตกหน้า
 */
/**
 * ร่องรอยการแก้ใบ — reviseRow_ จดไว้ในช่อง "ประวัติการแก้ใบ" เป็น
 * [แก้ไขครั้งที่ N: เหตุผล · ยอดเดิม …]
 *
 * ใบที่เคยถูกแก้กับใบที่ออกมาแล้วไม่เคยแตะ ไม่ควรอยู่ปนกันเวลาไล่ดูย้อนหลัง
 *
 * รับทั้งช่องใหม่และช่องหมายเหตุเดิม เพราะใบที่ออกก่อนแยกคอลัมน์ยังมีร่องรอย
 * ค้างอยู่ในหมายเหตุ ถ้าอ่านแค่ช่องใหม่ ใบพวกนั้นจะกลายเป็น "ไม่เคยถูกแก้"
 * ทั้งที่เคยถูกแก้จริง ซึ่งแย่กว่าไม่มีตัวเลขเสียอีก
 */
function reviseInfo_(trail, note) {
  var src = String(trail || '').trim() || String(note || '');
  var hits = String(src || '').match(/\[แก้ไขครั้งที่ [^\]]*\]/g);
  if (!hits || !hits.length) return { n: 0, last: '' };
  return { n: hits.length, last: hits[hits.length - 1].replace(/^\[|\]$/g, '') };
}

/**
 * ย้ายร่องรอยการแก้ใบออกจากช่องหมายเหตุ ไปไว้ช่องประวัติการแก้ใบ
 *
 * ของเดิมจด [แก้ไขครั้งที่ N: …] ต่อท้ายช่องหมายเหตุ ซึ่งเป็นช่องที่ถูกพิมพ์
 * ลงกระดาษที่ส่งให้ลูกค้าจริง ใบไหนเคยถูกแก้ พอพิมพ์ซ้ำจะมีบรรทัดนี้ติดไปด้วย
 *   หมายเหตุ:
 *   1  [แก้ไขครั้งที่ 1: แก้รายการสินค้า · ยอดเดิม 471 โดย CITI001 15/09/2026 05:47]
 *   2  ผู้ซื้อได้รับสินค้าตามรายการข้างบนไว้ถูกต้องแล้ว …
 * เป็นเรื่องหลังบ้านล้วน ๆ ที่ลูกค้าไม่ควรเห็น และที่ผ่านมาเจ้าของร้านต้องไล่ลบเอง
 * ทีละใบในชีท ซึ่งไม่ควรต้องทำ
 *
 * ตัวนี้ย้ายให้ทุกใบในครั้งเดียว — ตัดเฉพาะก้อน [แก้ไขครั้งที่ …] ออกจากหมายเหตุ
 * ข้อความอื่นที่คนพิมพ์เองไว้ในช่องนั้นไม่แตะ และไม่ทิ้งร่องรอยไปไหน
 * แค่ย้ายไปช่องที่ไม่มีใครเอาไปพิมพ์
 *
 * สั่งซ้ำได้ ใบที่ย้ายไปแล้วจะถูกข้าม
 */
function fixDocNotes() {
  var email = requireStaff_();
  var s = sheet_('doc'), C = SH.doc.IN;
  var last = formulaLimit_('doc');
  var n = Math.max(0, last - DATA_ROW + 1);
  if (!n) return 'ชีท ' + SH.doc.name + ' ยังไม่มีใบสักใบ';

  var sp = docSpan_();
  var v = s.getRange(DATA_ROW, sp.lo, n, sp.len).getValues();
  var at = function (col) { return col - sp.lo; };
  var moved = [], already = 0;

  for (var i = 0; i < v.length; i++) {
    var no = String(v[i][0] || '').trim();
    if (!no) continue;
    var note = String(v[i][at(C.note)] || '');
    var hits = note.match(/\[แก้ไขครั้งที่ [^\]]*\]/g);
    if (!hits || !hits.length) {
      if (String(v[i][at(C.revise)] || '').trim()) already++;
      continue;
    }
    var clean = note.replace(/\s*\[แก้ไขครั้งที่ [^\]]*\]/g, '').trim();
    var had = String(v[i][at(C.revise)] || '').trim();
    /* ก้อนที่อยู่ในช่องใหม่แล้ว ไม่เอามาซ้ำ */
    var add = hits.filter(function (h) { return had.indexOf(h) < 0; });
    var trail = (had ? had + ' ' : '') + add.join(' ');
    writeRow_('doc', DATA_ROW + i, { note: clean, revise: trail.slice(0, 2000) });
    moved.push(no);
  }

  if (!moved.length) {
    var none = 'ไม่มีใบไหนมีร่องรอยการแก้ค้างอยู่ในช่องหมายเหตุแล้ว' +
      (already ? ' (มี ' + already + ' ใบที่ย้ายไปช่องใหม่เรียบร้อยแล้ว)' : '');
    Logger.log(none);
    return none;
  }
  SpreadsheetApp.flush();
  writeLog_(email, 'ย้ายร่องรอยการแก้ใบ', SH.doc.name, moved.join(' '), '',
    'อยู่ในช่องหมายเหตุ', 'อยู่ในช่องประวัติการแก้ใบ',
    'ย้าย ' + moved.length + ' ใบ เพื่อไม่ให้ข้อความหลังบ้านถูกพิมพ์ลงใบที่ส่งลูกค้า');

  var msg = 'ย้ายร่องรอยการแก้ใบออกจากช่องหมายเหตุแล้ว ' + moved.length + ' ใบ\n' +
    moved.join(' · ') + '\n\n' +
    'ใบพวกนี้พิมพ์ซ้ำได้เลย หมายเหตุจะเหลือแค่ข้อความที่ควรอยู่บนกระดาษจริง ๆ';
  Logger.log(msg);
  return msg;
}

function findDocs(p) {
  requireStaff_();
  p = p || {};
  var want = String(p.q || '').trim().toLowerCase();
  var type = String(p.type || '').trim();
  /* ช่วงวันที่ — เปิดดูทั้งเดือนทีเดียว ไม่ต้องรู้เลขใบก่อน
     เล่มใบกำกับภาษีตรวจกันเป็นเดือน ไม่ใช่ทีละใบ การบังคับให้พิมพ์เลขใบก่อน
     แปลว่าต้องรู้คำตอบก่อนถึงจะถามได้ (เจ้าของร้านขอเอง 5 พ.ย. 69)
     รับเฉพาะรูปแบบ 2026-10-01 ถ้าอ่านไม่ออกถือว่าไม่ได้กรอง ดีกว่ากรองมั่ว */
  var iso = /^\d{4}-\d{2}-\d{2}$/;
  var from = iso.test(String(p.from || '').trim()) ? String(p.from).trim() : '';
  var to = iso.test(String(p.to || '').trim()) ? String(p.to).trim() : '';
  if (from && to && from > to) { var sw = from; from = to; to = sw; }
  /* เปิดทั้งเดือนได้เป็นร้อยใบ เพดานเดิม 200 จึงเตี้ยไป แต่ยังต้องมีเพดาน
     ไม่งั้นวันที่ชีทโตขึ้นมาก หน้าจอจะค้างโดยไม่มีใครรู้ว่าเพราะอะไร */
  var cap = (from || to) ? 2000 : 200;
  var limit = Math.min(Math.max(Number(p.limit) || 30, 1), cap);

  var s = sheet_('doc');
  var last = formulaLimit_('doc');
  if (last < DATA_ROW) return { rows: [], total: 0, counts: {} };
  var n = last - DATA_ROW + 1;
  var C = SH.doc.IN;
  var v = s.getRange(DATA_ROW, C.no, n, docSpan_().len).getValues();
  var at = function (col) { return col - C.no; };

  var hit = [], counts = {};
  for (var i = v.length - 1; i >= 0; i--) {   /* ใบล่าสุดอยู่บนสุด */
    var no = String(v[i][0] || '').trim();
    if (!no) continue;
    var rv = reviseInfo_(v[i][at(C.revise)], v[i][at(C.note)]);
    var d = {
      no: no, type: String(v[i][at(C.type)] || ''),
      date: isoDate_(v[i][at(C.date)]),
      orderNo: String(v[i][at(C.orderNo)] || '').trim(),
      custName: String(v[i][at(C.custName)] || ''),
      total: Number(v[i][at(C.total)] || 0),
      voidWhy: String(v[i][at(C.voidWhy)] || '').trim(),
      sentAt: String(v[i][at(C.sentAt)] || '').trim(),
      acctAt: String(v[i][at(C.acctAt)] || '').trim(),
      revised: rv.n, lastRevise: rv.last,
      hasSnap: !!String(v[i][at(C.snap)] || '').trim()
    };
    if (want) {
      var hay = (d.no + ' ' + d.custName + ' ' + d.orderNo + ' ' + d.type).toLowerCase();
      if (hay.indexOf(want) < 0) continue;
    }
    /* ใบที่ไม่มีวันที่ (เลขที่เติมกลับเข้าเล่ม) ต้องไม่หลุดเข้ามาในช่วงวันที่
       ถ้าปล่อยเข้ามา ยอดรวมของเดือนจะมีใบที่ไม่ใช่ของเดือนนั้นปนอยู่ */
    if (from && !(d.date && d.date >= from)) continue;
    if (to && !(d.date && d.date <= to)) continue;
    /* นับแยกสามกอง ใบที่ยกเลิกแล้วไม่ควรถูกนับรวมเป็น "มีอยู่กี่ใบ"
       เพราะใบที่ยกเลิกคือใบที่ใช้ไม่ได้ ไม่ใช่ใบที่มี */
    var c = counts[d.type] || (counts[d.type] = { n: 0, live: 0, revised: 0, dead: 0 });
    c.n++;
    if (d.voidWhy) c.dead++;
    else if (d.revised) c.revised++;
    else c.live++;
    if (type && d.type !== type) continue;
    hit.push(d);
  }
  /* เรียงตาม "เลขที่เอกสาร" ไม่ใช่ตามลำดับแถวในชีท
     เล่มใบกำกับภาษีต้องเรียงต่อกันไม่ขาด และเป็นสิ่งที่สรรพากรตรวจ
     คนเปิดหน้านี้จึงเปิดมาเพื่อไล่สายตาดูว่าเลขเรียงครบไหม
     ของเดิมเรียงตามแถวในชีท ซึ่งบังเอิญตรงกับลำดับเลขเกือบตลอด
     แต่ไม่เสมอไป (fillDocGaps เติมเลขที่ขาดต่อท้ายแถวสุดท้าย)
     พอไม่ตรงขึ้นมา เลขจะกระโดดสลับไปมาโดยไม่มีเหตุผลที่คนอ่านมองออก

     เทียบส่วนตัวเลขท้ายเลขที่แบบตัวเลขจริง ไม่ใช่เทียบสตริง
     ไม่งั้น ONIV26-00099 จะมาอยู่หลัง ONIV26-00100 เพราะ '9' > '1' */
  function docSeq_(no) {
    var m = String(no || '').match(/(\d+)\s*$/);
    return m ? Number(m[1]) : -1;
  }
  /* เรียงเฉพาะตอนเปิดแฟ้มของชนิดเดียว ซึ่งคือตอนที่คนไล่ดูเล่ม
     ตอนค้นหาข้ามชนิด เลขคนละชุดเทียบกันไม่ได้ (ONIV26-00290 กับ CS26-00003
     ไม่มีใครบอกได้ว่าอันไหนมาก่อน) ปล่อยเรียงตามใบล่าสุดเหมือนเดิมจะตรงกว่า */
  if (type && !want) {
    hit.sort(function (a, b) { return docSeq_(b.no) - docSeq_(a.no); });
  }
  /* เปิดดูเป็นช่วงวันที่ = กำลังไล่เล่ม จึงเรียงตามเลขใบเหมือนตอนเปิดแฟ้ม
     เรียงจากน้อยไปมาก เพราะคนไล่เล่มอ่านจากเลขแรกของเดือนลงมา */
  if ((from || to) && !want) {
    hit.sort(function (a, b) { return docSeq_(a.no) - docSeq_(b.no); });
  }
  return jsonSafe_({ rows: hit.slice(0, limit), total: hit.length, counts: counts,
                     from: from, to: to });
}

/**
 * ยกเลิกเอกสารที่ออกผิด
 *
 * ทำไมไม่ทำเป็น "ปุ่มแก้ไข" ที่เขียนทับใบเดิม: ใบที่ออกไปแล้วลูกค้าถืออยู่ในมือ
 * ถ้าแก้ตัวเลขในระบบเงียบ ๆ ใบที่ลูกค้าถือกับในระบบจะไม่ตรงกัน ซึ่งเป็นปัญหา
 * ตอนสรรพากรตรวจ และเป็นเหตุผลเดียวกับที่ระบบเก็บภาพถ่ายของใบไว้ตอนออก
 *
 * วิธีที่ถูกคือติดป้ายว่ายกเลิกพร้อมเหตุผล แล้วออกใบใหม่แทน
 *   - แถวเดิมยังอยู่ครบ ทั้งเลขที่ ยอด และภาพถ่ายของใบ พิมพ์ออกมาดูย้อนหลังได้
 *   - เลขเดิมไม่ถูกเอากลับมาใช้ซ้ำ (nextDocNo_ ยังนับเลขนั้นอยู่)
 *   - ใบที่ยกเลิกแล้วไม่นับเป็นใบที่ยังใช้อยู่ จึงออกใบใหม่ให้ออเดอร์เดิมได้เลย
 *     ไม่ต้องส่ง allowDup มาอีก
 *
 * ยกเลิกซ้ำใบเดิมไม่ได้ เพราะจะทับเหตุผลเดิมที่บันทึกไว้ครั้งแรกหายไป
 */
function voidDoc(no, why, by) {
  var email = requireStaff_();
  var want = String(no || '').trim();
  if (!want) throw new Error('ไม่ได้บอกว่าจะยกเลิกใบไหน');

  var reason = String(why || '').trim();
  if (reason.length < 5) {
    throw new Error('ต้องบอกเหตุผลที่ยกเลิกอย่างน้อย 5 ตัวอักษร — ' +
      'ช่องนี้คือสิ่งที่บัญชีกับสรรพากรจะอ่านว่าทำไมใบนี้ถึงใช้ไม่ได้');
  }
  reason = reason.slice(0, 200);

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) throw new Error('ระบบกำลังยุ่งอยู่ ลองใหม่อีกครั้ง');
  try {
    var s = sheet_('doc');
    var last = formulaLimit_('doc');
    var C = SH.doc.IN;
    var n = Math.max(0, last - DATA_ROW + 1);
    var v = n ? s.getRange(DATA_ROW, C.no, n, C.voidWhy - C.no + 1).getValues() : [];
    for (var i = 0; i < v.length; i++) {
      if (String(v[i][0] || '').trim() !== want) continue;

      var had = String(v[i][C.voidWhy - C.no] || '').trim();
      if (had) {
        throw new Error('ใบ ' + want + ' ถูกยกเลิกไปแล้ว (' + had + ') — ' +
          'ออกใบใหม่แทนได้เลย ไม่ต้องยกเลิกซ้ำ');
      }

      var th = String(v[i][C.type - C.no] || '').trim();
      var ord = String(v[i][C.orderNo - C.no] || '').trim();
      var who = String(by || '').trim().slice(0, 40) || email;
      var stamp = reason + ' [ยกเลิกโดย ' + who + ' ' + stampTime_() + ']';

      writeRow_('doc', DATA_ROW + i, { voidWhy: stamp });
      SpreadsheetApp.flush();
      writeLog_(email, 'ยกเลิกเอกสาร', SH.doc.name, want, th, 'ใช้ได้', 'ยกเลิก',
        reason + (ord ? ' (ออเดอร์ ' + ord + ')' : ''));

      return { ok: true, no: want, type: th, orderNo: ord, voidWhy: stamp };
    }
    throw new Error('ไม่พบเอกสารเลขที่ ' + want + ' ในชีท ' + SH.doc.name);
  } finally {
    lock.releaseLock();
  }
}

/**
 * ดึงใบเดิมมาพิมพ์ซ้ำ — ไม่ออกเลขใหม่ ไม่แตะสต๊อก ไม่เขียนอะไรลงชีท
 *
 * คืน exact:true เมื่อใช้ภาพถ่ายที่เก็บไว้ตอนออกใบ ซึ่งได้ใบเดิมเป๊ะ
 * คืน exact:false เมื่อใบนั้นออกก่อนที่ระบบจะเก็บภาพถ่าย ต้องประกอบจากออเดอร์ให้
 * ตอนนั้นถ้ายอดที่ประกอบได้ไม่ตรงกับยอดที่บันทึกไว้ จะบอกมาด้วยว่าต่างกันตรงไหน
 * ห้ามเงียบ เพราะใบที่ยอดไม่ตรงกับที่ส่งลูกค้าไปแล้วคือใบที่ใช้ไม่ได้
 */
function getDoc(no) {
  requireStaff_();
  var want = String(no || '').trim();
  if (!want) throw new Error('ไม่ได้บอกว่าจะพิมพ์ซ้ำใบไหน');
  var s = sheet_('doc');
  var last = formulaLimit_('doc');
  var C = SH.doc.IN;
  var n = Math.max(0, last - DATA_ROW + 1);
  var v = n ? s.getRange(DATA_ROW, C.no, n, C.snap - C.no + 1).getValues() : [];
  var at = function (col) { return col - C.no; };
  for (var i = 0; i < v.length; i++) {
    if (String(v[i][0] || '').trim() !== want) continue;

    var th = String(v[i][at(C.type)] || '').trim();
    var key = '';
    for (var k = 0; k < DOC_TYPES.length; k++) if (DOC_TYPES[k].th === th) key = DOC_TYPES[k].key;

    var m = {
      no: want, date: isoDate_(v[i][at(C.date)]), orderNo: String(v[i][at(C.orderNo)] || '').trim(),
      /* ชนิดใบเป็นคำไทยที่หน้าจอเอาไปขึ้นหัวข้ออีเมล — ของเดิมส่งกลับแต่ key
         หน้าจอเลยเขียนหัวข้อว่า "เอกสาร เลขที่ ..." แทนชื่อใบจริง */
      type: th,
      po: String(v[i][at(C.po)] || ''), terms: String(v[i][at(C.terms)] || ''),
      note: String(v[i][at(C.note)] || ''),
      voidWhy: String(v[i][at(C.voidWhy)] || '').trim(),
      cust: {
        name: String(v[i][at(C.custName)] || ''), taxId: String(v[i][at(C.custTaxId)] || ''),
        branch: String(v[i][at(C.custBranch)] || ''), addr: String(v[i][at(C.custAddr)] || ''),
        tel: String(v[i][at(C.custTel)] || ''), email: String(v[i][at(C.custEmail)] || '')
      }
    };
    var saved = { base: Number(v[i][at(C.base)] || 0), vat: Number(v[i][at(C.vat)] || 0),
                  total: Number(v[i][at(C.total)] || 0) };

    var raw = String(v[i][at(C.snap)] || '').trim();
    if (raw) {
      var snap = null;
      try { snap = JSON.parse(raw) } catch (e) { snap = null }
      /* ใบวางบิลเก็บ "รายการเอกสาร" ไม่ใช่ "รายการสินค้า" จึงต้องแปลงคนละทาง
         ถ้าปล่อยให้ตกไปทางเดิม ระบบจะไปหาออเดอร์ที่ใบวางบิลไม่เคยผูกไว้ แล้วบอกว่าพิมพ์ซ้ำไม่ได้ */
      if (snap && snap.type === 'bill' && snap.docs) {
        m.contact = String(snap.contact || '');
        m.contactTel = String(snap.contactTel || '');
        m.terms = m.terms || String(snap.terms || '');
        var bl = snap.docs.map(function (x, i) {
          return { i: i + 1, no: String(x.no || ''), date: x.date, po: String(x.po || ''),
                   due: x.due, base: Number(x.base || 0), vat: Number(x.vat || 0),
                   total: Number(x.total || 0) };
        });
        return jsonSafe_({ ok: true, exact: true, meta: m, saved: saved, doc: {
          type: 'bill', lines: bl, count: bl.length,
          base: Number(snap.base || 0), vat: Number(snap.vat || 0),
          vatRate: 0, total: Number(snap.total || 0),
          totalText: String(snap.totalText || '')
        } });
      }
      if (snap && snap.lines) {
        if (snap.validTo) m.validTo = snap.validTo;
        if (snap.form) m.form = snap.form;
        /* วิธีคิดภาษีของใบนี้ ต้องส่งกลับไปด้วย ไม่งั้นตอนดึงใบเสนอราคามาเป็นออเดอร์
           ใบที่ราคารวม VAT ไว้แล้วจะถูกบวก VAT ซ้ำอีกรอบโดยไม่มีใครรู้ */
        m.vatMode = String(snap.vatMode || '');
        m.novat = !!snap.novat;
        return jsonSafe_({ ok: true, exact: true, meta: m, saved: saved, doc: {
          type: key || snap.type, lines: snap.lines, base: snap.base, vat: snap.vat,
          vatRate: snap.vatRate, total: snap.total, totalText: snap.totalText
        } });
      }
    }

    /* ใบเก่าที่ยังไม่มีภาพถ่าย — ประกอบจากออเดอร์ให้ แล้วเทียบยอดกับที่บันทึกไว้ */
    if (!m.orderNo) {
      /* เลขที่ fillDocGaps เติมกลับเข้าเล่ม ไม่มีทั้งภาพถ่ายและออเดอร์ เพราะไม่เคยออกใบจริง
         ของเดิมโยน error ทิ้งตรงนี้ ซึ่งแปลว่าเลขพวกนั้นพิมพ์ซ้ำไม่ได้
         และส่งบัญชีไม่ได้ตามไปด้วย เพราะหน้าจอต้องวาดรูปใบก่อนถึงจะส่งไฟล์ได้
         เล่มใบกำกับภาษีจึงขาดเลขอยู่อย่างนั้น ซึ่งเป็นปัญหาตอนยื่นภาษี ไม่ใช่แค่ไม่สวย

         ใบที่ยกเลิก/ไม่ได้ใช้ ต้องมีกระดาษหนึ่งแผ่นอยู่ในเล่ม — เลขที่ ชนิดใบ เหตุผล
         ยอด 0 และไม่มีรายการสินค้าสักบรรทัด ตราประทับ ยกเลิก/CANCELLED
         ปั๊มทับให้เองจาก m.voidWhy จึงหยิบไปใช้เป็นใบจริงไม่ได้แน่นอน

         ทำเฉพาะแถวที่มีเหตุผลยกเลิกกำกับไว้ ใบที่ไม่มีเหตุผลและไม่มีออเดอร์
         คือข้อมูลหาย ไม่ใช่เลขที่ไม่ได้ใช้ ยังต้องฟ้องเหมือนเดิม
         ห้ามพิมพ์ใบเปล่าแทนใบที่เคยออกจริง */
      if (m.voidWhy) {
        var none = buildDoc_(key || 'rec', { items: [] }, { vatRate: 0, vatMode: 'excl' });
        return jsonSafe_({ ok: true, exact: true, voidOnly: true,
                           meta: m, saved: saved, doc: none });
      }
      throw new Error('ใบ ' + want + ' ออกก่อนที่ระบบจะเก็บรายการในใบ และไม่ได้ผูกกับออเดอร์ ' +
        'จึงพิมพ์ซ้ำให้ไม่ได้ — ต้องออกใบใหม่');
    }
    var ord = findOrder_(m.orderNo);
    if (!ord) throw new Error('ใบ ' + want + ' อ้างออเดอร์ ' + m.orderNo + ' ซึ่งหาไม่เจอในชีทแล้ว');
    var cfg = appCfg_();
    assertDocNames_(ord.items);
    var d = buildDoc_(key || 'rec', { items: ord.items, ship: ord.ship, discount: ord.discount },
      { vatRate: saved.vat > 0 ? cfgGet_().vatRate : 0, vatMode: cfg.vatMode });
    var same = round2_(d.total) === round2_(saved.total);
    return jsonSafe_({ ok: true, exact: false, same: same, meta: m, saved: saved, doc: d });
  }
  throw new Error('ไม่พบใบ ' + want + ' ในชีท เอกสาร');
}

/* ------------------------------------------------------------------ ลายเซ็น */

/* ลายเซ็นเก็บเป็นพิกัดเส้นแบบ JSON (รูปทรงอยู่ใน Sign.html) ไม่ใช่รูป
   ราว 1-2 KB ต่อลายเซ็น ช่องในชีทรับได้ 50,000 ตัวอักษร จึงเหลือเฟือ
   แต่ต้องกันไว้อยู่ดี เพราะถ้าเกิน ชีทจะตัดปลายทิ้งเงียบ ๆ แล้วลายเซ็นจะพัง */
var SIGN_MAX = 40000;

/** ตรวจว่าเป็นก้อนลายเซ็นที่ใช้ได้จริง คืนข้อความ JSON ที่พร้อมเขียนลงชีท
    ค่าว่างแปลว่า "ลบลายเซ็นทิ้ง" ซึ่งเป็นคำสั่งที่ถูกต้อง ไม่ใช่ error */
function signClean_(v) {
  if (v === null || v === undefined || v === '') return '';
  var t = (typeof v === 'string') ? v.trim() : JSON.stringify(v);
  if (!t) return '';
  if (t.length > SIGN_MAX) {
    throw new Error('ลายเซ็นยาวเกินไป (' + t.length + ' ตัวอักษร) — ' +
      'ลองเซ็นใหม่แบบไม่ต้องลากเส้นถี่มาก');
  }
  /* รับสองแบบ — เส้นที่เซ็นในแอป กับรูปลายเซ็นที่สแกน/เซ็นมาจากที่อื่น
     รูปรับเฉพาะ data: ของตัวเอง ไม่รับลิงก์จากเน็ต เพราะใบต้องพิมพ์ซ้ำได้เหมือนเดิม
     ทุกวันแม้เน็ตล่มหรือรูปปลายทางถูกลบ */
  if (/^data:image\/(png|jpeg|jpg|gif|webp);base64,/i.test(t)) return t;

  var o;
  try { o = JSON.parse(t); } catch (e) {
    throw new Error('รูปแบบลายเซ็นไม่ถูกต้อง — ต้องเป็นลายเซ็นที่เซ็นในแอป ' +
      'หรือรูปแบบ data:image/png;base64,...');
  }
  if (!o || !o.s || !o.s.length) throw new Error('ลายเซ็นว่างเปล่า — ยังไม่ได้เซ็น');
  return t;
}

/**
 * เก็บลายเซ็นฝั่งร้านไว้ใช้กับทุกใบ — เซ็นครั้งเดียวพอ
 *   which  'cashier' = ผู้รับเงิน/พนักงานขาย · 'auth' = ผู้มีอำนาจลงนาม
 *   sig    ก้อนลายเซ็น หรือค่าว่างเพื่อลบทิ้ง
 *
 * เขียนลงชีท ตั้งค่าแอป ช่องเดียวกับที่ appCfg_ อ่าน จึงไม่มีที่เก็บสองแห่ง
 */
function saveSignature(which, sig) {
  var email = requireStaff_();
  var KEY = {
    cashier: 'ลายเซ็นผู้รับเงิน/พนักงานขาย',
    auth: 'ลายเซ็นผู้มีอำนาจลงนาม'
  };
  var key = KEY[String(which || '')];
  if (!key) throw new Error('ไม่รู้ว่าจะเก็บลายเซ็นของใคร');

  var json = signClean_(sig);
  var s = sheetIfAny_('app');
  if (!s) throw new Error('ยังไม่มีชีท ' + SH.app.name + ' — สั่ง setup ก่อนหนึ่งครั้ง');

  var n = Math.max(1, s.getLastRow() - DATA_ROW + 1);
  var v = s.getRange(DATA_ROW, 1, n, 1).getValues();
  for (var i = 0; i < v.length; i++) {
    if (String(v[i][0] || '').trim() !== key) continue;
    var cell = s.getRange(DATA_ROW + i, 2);
    cell.setNumberFormat('@');       /* ต้องตั้งก่อนเขียน ไม่งั้นชีทเดาชนิดเอง */
    cell.setValue(json);
    writeLog_(email, 'ลายเซ็น', SH.app.name, key, '', json ? 'ลบ/ของเดิม' : 'มีลายเซ็น',
      json ? 'เซ็นใหม่' : 'ลบทิ้ง', 'ตั้งค่าลายเซ็นจากแอป');
    return { ok: true, which: which, has: !!json };
  }
  throw new Error('ไม่พบแถว "' + key + '" ในชีท ' + SH.app.name +
    ' — สั่ง setup อีกครั้งเพื่อเติมแถวนี้ให้');
}

/**
 * ลูกค้าเซ็นรับของบนใบที่ออกไปแล้ว
 *
 * เขียนลงคอลัมน์ของตัวเอง **ไม่แตะ snap** เพราะ snap คือภาพถ่ายของใบตอนที่ออก
 * ซึ่งต้องพิมพ์ซ้ำได้เหมือนเดิมทุกตัวอักษร ส่วนลายเซ็นเป็นสิ่งที่เกิดทีหลังตอนของถึงมือ
 *
 * ใบที่ยกเลิกไปแล้วเซ็นไม่ได้ — เซ็นรับของบนใบที่ใช้ไม่ได้คือหลักฐานที่ขัดกันเอง
 */
function signDoc(no, sig, by) {
  var email = requireStaff_();
  var want = String(no || '').trim();
  if (!want) throw new Error('ไม่ได้บอกว่าจะเซ็นใบไหน');
  var json = signClean_(sig);
  if (!json) throw new Error('ยังไม่ได้เซ็น');

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) throw new Error('ระบบกำลังยุ่งอยู่ ลองใหม่อีกครั้ง');
  try {
    var s = sheet_('doc');
    var last = formulaLimit_('doc');
    var C = SH.doc.IN;
    var n = Math.max(0, last - DATA_ROW + 1);
    var v = n ? s.getRange(DATA_ROW, C.no, n, C.voidWhy - C.no + 1).getValues() : [];
    for (var i = 0; i < v.length; i++) {
      if (String(v[i][0] || '').trim() !== want) continue;

      var voided = String(v[i][C.voidWhy - C.no] || '').trim();
      if (voided) {
        throw new Error('ใบ ' + want + ' ถูกยกเลิกไปแล้ว (' + voided + ') — ' +
          'ออกใบใหม่ก่อน แล้วให้ลูกค้าเซ็นบนใบใหม่');
      }

      var who = String(by || '').trim().slice(0, 40) || email;
      writeRow_('doc', DATA_ROW + i, { sign: json });
      SpreadsheetApp.flush();
      writeLog_(email, 'ลายเซ็น', SH.doc.name, want,
        String(v[i][C.type - C.no] || '').trim(), '', 'ลูกค้าเซ็นรับของ',
        'รับส่งโดย ' + who + ' ' + stampTime_());

      return { ok: true, no: want, at: stampTime_() };
    }
    throw new Error('ไม่พบเอกสารเลขที่ ' + want + ' ในชีท ' + SH.doc.name);
  } finally {
    lock.releaseLock();
  }
}

/** ลายเซ็นผู้รับของของใบหนึ่ง — ใช้ตอนพิมพ์ซ้ำ จะได้ได้ใบที่มีลายเซ็นเหมือนตอนส่งมอบ */
function readDocSign_(no) {
  var want = String(no || '').trim();
  if (!want) return '';
  var s = sheetIfAny_('doc');
  if (!s) return '';
  var last = formulaLimit_('doc');
  var n = Math.max(0, last - DATA_ROW + 1);
  if (!n) return '';
  var C = SH.doc.IN;
  var v = s.getRange(DATA_ROW, C.no, n, 1).getValues();
  for (var i = 0; i < v.length; i++) {
    if (String(v[i][0] || '').trim() === want) {
      return String(s.getRange(DATA_ROW + i, C.sign).getValue() || '');
    }
  }
  return '';
}

/** เลขเอกสารถัดไปของแต่ละชนิด — ให้หน้าจอโชว์ก่อนกดออกจริง */
function peekDocNos() {
  requireStaff_();
  var cfg = appCfg_();
  var used = readDocNos_();
  var out = {}, lines = [];
  for (var i = 0; i < DOC_TYPES.length; i++) {
    var t = DOC_TYPES[i];
    out[t.key] = nextDocNo_(cfg.docPrefix[t.key] || (t.code + '26-'), used.nos, 5, cfg.docStart[t.key]);
    lines.push(t.th + ': ' + out[t.key]);
  }
  /* สั่งจากหน้า Apps Script แล้วค่าที่ return ไม่ขึ้นให้เห็น ต้องเขียนลง Log เอง */
  Logger.log('เลขใบถัดไปของแต่ละชนิด\n' + lines.join('\n'));
  return out;
}

/** หาออเดอร์หนึ่งใบพร้อมรายการ — ใช้ตัวอ่านเดียวกับหน้ารายการออเดอร์ */
/**
 * ราคาขายจริงของบรรทัดสินค้า — ช่องว่างกับเลขศูนย์ไม่ใช่เรื่องเดียวกัน
 *
 *   ช่องว่าง  = ไม่ได้ตั้งราคาพิเศษ ให้ใช้ราคามาตรฐานจากฐานสินค้า
 *   เลข 0     = ตั้งใจแจกฟรี เป็นราคาจริงของบรรทัดนั้น
 *
 * ของเดิมเขียนว่า (ราคาขายจริง || ราคามาตรฐาน) ซึ่ง 0 เป็นค่าเท็จในจาวาสคริปต์
 * ของแถมที่ตั้งราคาไว้ 0 จึงถูกอ่านกลับมาเป็นราคาป้ายทุกครั้งที่อ่านออเดอร์
 * ยอดในชีทถูก (ชีทคิดจากช่องราคาขายจริงตรง ๆ) แต่ทุกอย่างที่ประกอบจาก getOrders
 * กลับคิดเงินของแถมนั้น — ใบกำกับภาษีที่แก้ตามออเดอร์ · ข้อความสรุปที่ส่งลูกค้า ·
 * การคีย์ออเดอร์ซ้ำ  เกิดขึ้นจริงกับใบ ONIV26-00279 (Adapter ER-11mm ที่แจกฟรี
 * แต่บนใบคิด 225 บาท)
 */
function linePrice_(actual, std) {
  if (actual === '' || actual === null || actual === undefined) return Number(std || 0);
  var n = Number(actual);
  return isFinite(n) ? n : Number(std || 0);
}

function findOrder_(no) {
  var list = getOrders(0);
  for (var i = 0; i < list.length; i++) if (String(list[i].no) === String(no)) return list[i];
  return null;
}

/* -------------------------------------------------------------- เลขที่ออเดอร์ */

/** เลขถัดไปแบบดูเฉย ๆ — ยังไม่จอง ต้องเรียกใต้ lock อีกทีตอนบันทึกจริง
 *
 *  ดูจากสองที่ ไม่ใช่ที่เดียว
 *    ชีทออเดอร์  = ใบที่ยังอยู่ในระบบ
 *    ชีทเอกสาร   = ใบที่ออกให้ลูกค้าไปแล้ว ซึ่งอยู่ต่อแม้ออเดอร์จะถูกล้าง
 *
 *  ถ้าดูแต่ชีทออเดอร์ พอล้างออเดอร์ทดลองทีเลขจะวนกลับไปที่ 0001
 *  แล้วชนกับใบเสร็จที่ลูกค้าถืออยู่ — ค้นเลขเดียวเจอลูกค้าสองราย
 *  และระบบจะไม่ยอมออกใบชนิดเดิมซ้ำ โดยชี้ไปที่ใบของอีกคน */
function peekNextOrderNo_() {
  var cfg = cfgGet_();
  var max = 0;

  var s = sheet_('head');
  var last = formulaLimit_('head');
  if (last >= DATA_ROW) {
    var v = s.getRange(DATA_ROW, SH.head.IN.no, last - DATA_ROW + 1, 1).getValues();
    for (var i = 0; i < v.length; i++) max = maxOrderNo_(max, v[i][0], cfg.prefix);
  }

  var ds = sheetIfAny_('doc');
  if (ds) {
    var dlast = formulaLimit_('doc');
    if (dlast >= DATA_ROW) {
      var dv = ds.getRange(DATA_ROW, SH.doc.IN.orderNo, dlast - DATA_ROW + 1, 1).getValues();
      for (var j = 0; j < dv.length; j++) max = maxOrderNo_(max, dv[j][0], cfg.prefix);
    }
  }

  return cfg.prefix + pad4_(max + 1);
}

/** เลขที่มากกว่าระหว่างค่าเดิมกับเลขออเดอร์ในช่องนั้น — ช่องที่ไม่ใช่เลขออเดอร์ข้ามไป */
function maxOrderNo_(max, cell, prefix) {
  var no = String(cell || '').trim();
  if (no.indexOf(prefix) !== 0) return max;
  var n = parseInt(no.substring(prefix.length), 10);
  return (!isNaN(n) && n > max) ? n : max;
}

function pad4_(n) {
  var s = String(n);
  while (s.length < 4) s = '0' + s;
  return s;
}

/* ------------------------------------------------------------- บันทึกออเดอร์ */

/**
 * บันทึก 1 ออเดอร์ลงชีท
 *
 * ทุกอย่างอยู่ใต้ LockService — คนสองคนกดพร้อมกันจะไม่ได้เลขออเดอร์ซ้ำกัน
 * ถ้าล้มกลางทาง แถวที่เพิ่งเขียนจะถูกล้างทิ้งทั้งหมด ไม่ทิ้งออเดอร์ครึ่งใบไว้ในชีท
 *
 * payload.clientKey ทำให้กดซ้ำหรือเน็ตหลุดแล้วยิงใหม่ ไม่เกิดออเดอร์ซ้ำ
 */
function createOrder(payload) {
  var email = requireStaff_();
  var p = payload || {};

  var clientKey = String(p.clientKey || '').trim();
  if (!clientKey) throw new Error('คำขอไม่มี clientKey — ระบบกันบันทึกซ้ำไม่ได้ ไม่บันทึกให้');

  var props = PropertiesService.getScriptProperties();
  var done = props.getProperty('ck_' + clientKey);
  if (done) return { ok: true, no: done, duplicate: true };

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    throw new Error('มีคนกำลังบันทึกออเดอร์อยู่ ลองกดใหม่อีกครั้งใน 2-3 วินาที');
  }

  var written = { head: 0, item: [], cut: [], prod: [], recv: [] };
  try {
    done = props.getProperty('ck_' + clientKey);
    if (done) return { ok: true, no: done, duplicate: true };

    var plan = planOrder_(p, email);
    var no = reserveOrderNo_();
    plan.no = no;

    written = commitOrder_(plan);
    SpreadsheetApp.flush();
    verifyOrder_(plan);

    props.setProperty('ck_' + clientKey, no);
    writeLog_(email, 'บันทึกออเดอร์', SH.head.name, no,
      'สร้างออเดอร์ใหม่', '', String(plan.items.length) + ' รายการ',
      'คีย์ออเดอร์จากแอป โดย ' + plan.staff + ' (บัญชี ' + email + ')');

    /* สินค้าที่แอปเพิ่มเข้าฐานสินค้าเอง ต้องมีร่องรอยว่ามาจากไหน
       ไม่งั้นเปิดชีทมาเจอรหัสแปลกหน้าโผล่มาเฉย ๆ แล้วไม่มีใครกล้าลบ */
    for (var np = 0; np < plan.newProds.length; np++) {
      writeLog_(email, 'เพิ่มสินค้า', SH.prod.name, plan.newProds[np].sku,
        'ซื้อมาขายไป', '', plan.newProds[np].name,
        /* ต้นทุนอาจว่างได้ (คีย์โดยยังไม่รู้ทุน) เขียนให้อ่านออกว่ายังไม่ระบุ
           ไม่ใช่ปล่อยให้กลายเป็นคำว่า null ในสมุดบันทึกที่คนเปิดอ่านจริง */
        'พิมพ์ชื่อสินค้าเองตอนคีย์ออเดอร์ ' + no + ' ทุน ' +
        (plan.newProds[np].cost === null ? 'ยังไม่ระบุ' : plan.newProds[np].cost) +
        ' ขาย ' + plan.newProds[np].price + ' (ลงรับเข้าเท่าที่ขายแล้ว สต๊อกจึงเป็นศูนย์)');
    }

    return { ok: true, no: no, subtotal: plan.subtotal, net: plan.net, lots: plan.lotNote };
  } catch (err) {
    rollback_(written);
    throw err;
  } finally {
    lock.releaseLock();
  }
}

/* --------------------------------------------- แก้รายการสินค้าของออเดอร์ที่คีย์แล้ว */

/**
 * แถวของออเดอร์หนึ่งใบในชีทที่ต้องรื้อพร้อมกัน
 *
 *   item = รายการสินค้า
 *   cut  = ล็อตที่ตัดไป (ล้างแล้วของคืนเข้าล็อตเอง เพราะยอดคงเหลือเป็นสูตร)
 *   recv = แถว รับเข้า ของ "ซื้อมาขายไป" ที่แอปลงคู่กับการขายไว้เท่าจำนวนที่ขาย
 *
 * แถว รับเข้า ต้องรื้อพร้อมกันเสมอ ไม่งั้นพอรายการขายหายไป จะเหลือแต่ขารับ
 * สต๊อกของสินค้าตัวนั้นจะบวกขึ้นมาทั้งที่ของไม่เคยมีอยู่จริงในร้าน
 * (ตอนแก้รายการก็เข้าข่ายเดียวกัน เพราะตัววางแผนลงแถวรับเข้าให้ใหม่ทุกครั้ง)
 */
function orderRows_(no) {
  var out = { item: [], cut: [], recv: [] };
  var want = String(no).trim();

  var is = sheet_('item'), iLast = formulaLimit_('item');
  if (iLast >= DATA_ROW) {
    var iv = is.getRange(DATA_ROW, SH.item.IN.no, iLast - DATA_ROW + 1, 1).getValues();
    for (var i = 0; i < iv.length; i++) {
      if (String(iv[i][0] || '').trim() === want) out.item.push(DATA_ROW + i);
    }
  }

  var cs = sheetIfAny_('cut');
  if (cs) {
    var cLast = formulaLimit_('cut');
    if (cLast >= DATA_ROW) {
      var cv = cs.getRange(DATA_ROW, SH.cut.IN.no, cLast - DATA_ROW + 1, 1).getValues();
      for (var j = 0; j < cv.length; j++) {
        if (String(cv[j][0] || '').trim() === want) out.cut.push(DATA_ROW + j);
      }
    }
  }

  /* เฉพาะแถวที่แอปลงเองตอนขายของซื้อมาขายไป — ดูทั้งเลขออเดอร์และช่องอ้างอิง
     แถวรับเข้าที่คนกรอกเองไว้ไม่ถูกแตะ แม้จะพิมพ์เลขออเดอร์เดียวกันไว้ในช่องเอกสาร */
  var rs = sheetIfAny_('recv');
  if (rs) {
    var rLast = formulaLimit_('recv');
    if (rLast >= DATA_ROW) {
      var R = SH.recv.IN;
      var rv = rs.getRange(DATA_ROW, R.doc, rLast - DATA_ROW + 1, R.ref - R.doc + 1).getValues();
      for (var m = 0; m < rv.length; m++) {
        if (String(rv[m][0] || '').trim() !== want) continue;
        if (String(rv[m][R.ref - R.doc] || '').trim() !== FREE_GROUP) continue;
        out.recv.push(DATA_ROW + m);
      }
    }
  }
  return out;
}

/** อ่านค่าช่องกรอกของแถวหนึ่งเก็บไว้ เพื่อเขียนคืนได้ถ้าแก้แล้วล้มกลางทาง */
function snapRows_(key, rows) {
  var s = sheet_(key), cfg = SH[key], out = [];
  for (var i = 0; i < rows.length; i++) {
    var one = { row: rows[i], v: {} };
    for (var f in cfg.IN) one.v[f] = s.getRange(rows[i], cfg.IN[f]).getValue();
    out.push(one);
  }
  return out;
}

function restoreRows_(key, snaps) {
  for (var i = 0; i < snaps.length; i++) {
    var v = {}, any = false;
    for (var f in snaps[i].v) {
      if (snaps[i].v[f] !== '' && snaps[i].v[f] !== null) { v[f] = snaps[i].v[f]; any = true; }
    }
    if (any) writeRow_(key, snaps[i].row, v);
  }
}

/** ใบที่ออกให้ออเดอร์นี้และยังไม่ถูกยกเลิก — แก้ของในออเดอร์ทั้งที่ใบออกไปแล้วไม่ได้ */
function liveDocRowsOf_(no) {
  var want = String(no).trim(), out = [];
  var s = sheetIfAny_('doc');
  if (!s) return out;
  var last = formulaLimit_('doc');
  var n = Math.max(0, last - DATA_ROW + 1);
  if (!n) return out;
  var C = SH.doc.IN;
  var v = s.getRange(DATA_ROW, C.no, n, C.voidWhy - C.no + 1).getValues();
  for (var i = 0; i < v.length; i++) {
    if (String(v[i][C.orderNo - C.no] || '').trim() !== want) continue;
    if (String(v[i][C.voidWhy - C.no] || '').trim()) continue;   /* ยกเลิกแล้วไม่นับ */
    out.push({ row: DATA_ROW + i, no: String(v[i][0] || '').trim(),
               type: String(v[i][C.type - C.no] || '').trim() });
  }
  return out;
}

function liveDocsOf_(no) {
  return liveDocRowsOf_(no).map(function (d) { return d.no + ' (' + d.type + ')'; });
}

/**
 * แก้รายการสินค้าของออเดอร์ที่คีย์ไปแล้ว — เพิ่มของ ลดจำนวน แก้ราคา หรือเอาบรรทัดออก
 *
 * ลูกค้าทักมาขอเพิ่มของก่อนร้านแพ็คส่ง เป็นเรื่องปกติของหน้างาน
 * ทางที่เคยทำได้มีแค่ยกเลิกใบเดิมแล้วคีย์ใหม่ทั้งใบ ซึ่งเสียเลขออเดอร์ไปหนึ่งใบทุกครั้ง
 *
 * วิธีทำ: รื้อรายการเดิมกับล็อตที่ตัดไปออกให้หมดก่อน (ล็อตคืนเข้าสต๊อกเอง
 * เพราะยอดตัดมาจากชีท ตัดล็อต) แล้ววางแผนใหม่ทั้งชุดด้วยตัววางแผนตัวเดียวกับตอนคีย์ใหม่
 * จึงได้ FEFO ที่ถูกต้อง ไม่ใช่ค่อย ๆ ต่อของใหม่ทับของเดิมจนล็อตเพี้ยน
 *
 * หัวบิลไม่ถูกแตะ — เลขออเดอร์ ลูกค้า วันที่ ค่าส่ง ส่วนลด ยังเป็นของเดิม
 *
 * สองอย่างที่ทำไม่ได้ และปฏิเสธตรง ๆ ดีกว่าปล่อยให้ข้อมูลขัดกันเอง
 *   ออเดอร์ที่ยกเลิกไปแล้ว
 *   ออเดอร์ที่ออกใบกำกับภาษี/ใบเสร็จไปแล้วและยังไม่ยกเลิกใบนั้น —
 *   ใบที่ลูกค้าถืออยู่จะไม่ตรงกับของที่ส่งจริง ต้องยกเลิกใบเดิมก่อนแล้วออกใบใหม่
 */
function editOrderItems(no, items, by, clientKey, opts) {
  var email = requireStaff_();
  var want = String(no || '').trim();
  if (!want) throw new Error('ไม่ได้บอกว่าจะแก้ออเดอร์ไหน');
  if (!items || !items.length) {
    throw new Error('ออเดอร์ต้องมีสินค้าอย่างน้อยหนึ่งบรรทัด — ' +
      'ถ้าจะยกเลิกทั้งใบ ให้กดปุ่ม ✖ ยกเลิกออเดอร์ ในรายการออเดอร์แทน ' +
      'ของจะได้คืนเข้าสต๊อกให้ด้วย');
  }

  var ck = String(clientKey || '').trim();
  var props = PropertiesService.getScriptProperties();
  if (ck && props.getProperty('ek_' + ck)) return { ok: true, no: want, duplicate: true };

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('มีคนกำลังบันทึกอยู่ ลองกดใหม่อีกครั้งใน 2-3 วินาที');

  var oldItem = [], oldCut = [], oldRecv = [], headBack = null, hRow = 0;
  var written = { head: 0, item: [], cut: [], prod: [], recv: [] };
  var cleared = false;
  try {
    if (ck && props.getProperty('ek_' + ck)) return { ok: true, no: want, duplicate: true };

    var head = findOrder_(want);
    if (!head) throw new Error('ไม่พบออเดอร์ ' + want);
    if (isDeadStatus_(head.status)) {
      throw new Error('ออเดอร์ ' + want + ' ขึ้นสถานะ ' + String(head.status).trim() +
        ' ไปแล้ว แก้รายการไม่ได้');
    }

    /* ใบที่ออกไปแล้วมีสองกรณี และตัดสินใจแทนเจ้าของร้านไม่ได้
         ใบถึงมือลูกค้าแล้ว  → ห้ามแก้ ต้องยกเลิกใบเดิมแล้วออกใบใหม่
         ใบยังไม่ได้ส่ง      → แก้ใบตามให้ได้เลย ใช้เลขเดิม ไม่ต้องเผาเลขทิ้ง
       หน้าจอจึงถามก่อน แล้วส่ง fixDocs มาบอกว่าเลือกทางไหน */
    var fixDocs = !!(opts && opts.reviseDocs);
    var docs = liveDocsOf_(want);
    if (docs.length && !fixDocs) {
      throw new Error('ออเดอร์ ' + want + ' ออกเอกสารไปแล้ว: ' + docs.join(', ') +
        ' — ถ้าใบยังไม่ได้ส่งให้ลูกค้า ให้ติ๊ก "แก้ใบที่ออกไปแล้วตามด้วย" ' +
        'ระบบจะแก้ใบให้โดยใช้เลขเดิม · ถ้าลูกค้าถือใบอยู่แล้ว ต้องยกเลิกใบเดิมก่อน ' +
        'แล้วแก้รายการ แล้วค่อยออกใบใหม่');
    }

    /* ค่าส่งกับส่วนลดแก้พร้อมรายการได้ในทีเดียว
       ของเดิมแก้ได้แต่รายการสินค้า พอลูกค้าเปลี่ยนใจเรื่องค่าส่งทีต้องไปเปิดชีทแก้เอง
       ซึ่งพลาดง่ายมาก — ยอดสุทธิผิดทั้งใบทั้งที่รายการสินค้าถูกหมด */
    hRow = headRow_(want);
    var setShip = opts && opts.ship !== undefined && opts.ship !== null && opts.ship !== '';
    var setDisc = opts && opts.discount !== undefined && opts.discount !== null && opts.discount !== '';
    if ((setShip || setDisc) && hRow) {
      headBack = { ship: head.ship, discount: head.discount };
    }

    var rows = orderRows_(want);
    oldItem = snapRows_('item', rows.item);
    oldCut = snapRows_('cut', rows.cut);
    oldRecv = snapRows_('recv', rows.recv);

    /* รื้อของเดิมออกก่อน แล้ว flush ให้ชีทคืนยอดล็อต
       ถ้าไม่ flush ตัววางแผนจะเห็นล็อตที่ยังถูกตัดค้างอยู่ แล้วบอกว่าของไม่พอทั้งที่พอ

       แถว รับเข้า ของซื้อมาขายไปต้องรื้อด้วย เพราะตัววางแผนลงให้ใหม่ทุกครั้ง
       ถ้าปล่อยของเดิมไว้ ขารับจะซ้ำสองรอบแต่ขาขายมีรอบเดียว
       สต๊อกของสินค้าตัวนั้นจึงบวกขึ้นมาเองทั้งที่ของไม่มีอยู่จริง */
    for (var c = 0; c < rows.cut.length; c++) clearRow_('cut', rows.cut[c]);
    for (var i = 0; i < rows.item.length; i++) clearRow_('item', rows.item[i]);
    for (var v = 0; v < rows.recv.length; v++) clearRow_('recv', rows.recv[v]);
    cleared = true;
    SpreadsheetApp.flush();

    var newShip = setShip ? numOr0_(opts.ship) : head.ship;
    var newDisc = setDisc ? numOr0_(opts.discount) : head.discount;
    if (headBack) {
      var patch = {};
      if (setShip) patch.ship = newShip;
      if (setDisc) patch.discount = newDisc;
      writeRow_('head', hRow, patch);
    }

    /* วางแผนใหม่ด้วยหัวบิลเดิม เปลี่ยนแค่รายการสินค้า (และค่าส่ง/ส่วนลดถ้าส่งมา) */
    /* กด "รับ VAT" ผิดตอนคีย์ออเดอร์เป็นเรื่องที่เกิดจริงและแก้ยากมาก
       ของเดิมแก้ได้ทางเดียวคือเปิดชีทไปแก้ช่อง VAT เอง แล้วยอดสุทธิในชีท
       ก็ไม่ได้คิดใหม่ตามให้ ต้องไล่แก้เองอีกช่อง ซึ่งพลาดแล้วยอดผิดทั้งใบ
       ตอนนี้ส่งมาพร้อมการแก้รายการได้เลย แล้วระบบวางแผนยอดใหม่ให้ทั้งใบ */
    var setVat = opts && opts.vat !== undefined && opts.vat !== null && opts.vat !== '';
    var wantVat = setVat ? String(opts.vat).indexOf('ไม่') !== 0
                         : String(head.vat || '').indexOf('ไม่') !== 0;
    if (setVat && hRow) {
      if (!headBack) headBack = { ship: head.ship, discount: head.discount };
      headBack.vat = head.vat;
      writeRow_('head', hRow, { vat: wantVat ? 'รับ VAT' : 'ไม่รับ VAT' });
    }

    var plan = planOrder_({
      cust: head.cust, tel: head.tel, addr: head.addr, date: head.date,
      channel: head.channel, carrier: head.carrier, status: head.status,
      vat: wantVat,
      discount: newDisc, ship: newShip, note: head.note,
      by: String(by || '').trim() || head.staff,
      items: items
    }, email);
    plan.no = want;

    written = commitOrderLines_(plan);
    SpreadsheetApp.flush();
    verifyOrder_(plan);

    if (ck) props.setProperty('ek_' + ck, want);
    writeLog_(email, 'แก้รายการออเดอร์', SH.item.name, want, 'รายการสินค้า',
      String(rows.item.length) + ' รายการ', String(plan.items.length) + ' รายการ',
      'แก้จากแอป โดย ' + plan.staff + ' (บัญชี ' + email + ') · ยอดสินค้าใหม่ ' + plan.subtotal);

    /* แก้ใบตามหลังจากยอดในชีทถูกต้องแล้วเท่านั้น ใบจะได้ไม่ไปยึดยอดกลางคัน */
    var fixed = [];
    if (fixDocs && docs.length) {
      fixed = reviseOrderDocs_(want, 'แก้รายการสินค้าในออเดอร์ ' + want +
        ' (ใบยังไม่ได้ส่งให้ลูกค้า)', by, email);
      SpreadsheetApp.flush();
    }

    if (headBack) {
      writeLog_(email, 'แก้ค่าส่ง/ส่วนลด', SH.head.name, want, 'ค่าส่ง / ส่วนลด',
        numOr0_(headBack.ship) + ' / ' + numOr0_(headBack.discount),
        newShip + ' / ' + newDisc, 'แก้พร้อมรายการสินค้า โดย ' + plan.staff);
    }
    /* การเปลี่ยน VAT ของออเดอร์ต้องมีร่องรอยแยกของตัวเอง เพราะมันเปลี่ยนยอดที่เก็บลูกค้า */
    if (headBack && headBack.vat !== undefined) {
      writeLog_(email, 'แก้สถานะ VAT', SH.head.name, want, 'ภาษีมูลค่าเพิ่ม',
        String(headBack.vat || ''), wantVat ? 'รับ VAT' : 'ไม่รับ VAT',
        'แก้พร้อมรายการสินค้า โดย ' + plan.staff);
    }

    return { ok: true, no: want, subtotal: plan.subtotal, net: plan.net, lots: plan.lotNote,
             ship: newShip, discount: newDisc, vat: wantVat ? 'รับ VAT' : 'ไม่รับ VAT',
             before: rows.item.length, after: plan.items.length,
             docs: fixed.map(function (f) { return f.no + ' → ' + f.doc.total; }) };
  } catch (err) {
    rollback_(written);
    /* ของเดิมถูกรื้อไปแล้วต้องเขียนคืน ไม่งั้นออเดอร์จะเหลือหัวบิลเปล่า ๆ ไม่มีของ
       ซึ่งแย่กว่าการแก้ไม่สำเร็จเสียอีก */
    if (cleared) {
      try {
        restoreRows_('item', oldItem);
        restoreRows_('cut', oldCut);
        restoreRows_('recv', oldRecv);
        /* ค่าส่งกับส่วนลดที่เพิ่งเขียนไปต้องคืนด้วย ไม่งั้นแก้ไม่สำเร็จแต่ยอดเปลี่ยนไปแล้ว */
        if (headBack && hRow) {
          var undo = {
            ship: headBack.ship === '' || headBack.ship === null ? '' : headBack.ship,
            discount: headBack.discount === '' || headBack.discount === null ? '' : headBack.discount
          };
          if (headBack.vat !== undefined) undo.vat = headBack.vat;
          writeRow_('head', hRow, undo);
        }
        SpreadsheetApp.flush();
      } catch (e2) {
        Logger.log('เขียนรายการเดิมคืนไม่สำเร็จ: ' + e2.message);
        throw new Error((err && err.message ? err.message : err) +
          ' — และเขียนรายการเดิมคืนไม่สำเร็จด้วย ให้เปิดชีท ' + SH.item.name +
          ' ตรวจออเดอร์ ' + want + ' ด้วยมือ');
      }
    }
    throw err;
  } finally {
    lock.releaseLock();
  }
}

/** เขียนเฉพาะส่วนที่เป็นของ "รายการในออเดอร์" — ไม่แตะหัวบิล ใช้ตอนแก้ของในใบเดิม */
function commitOrderLines_(plan) {
  var keep = plan.skipHead;
  plan.skipHead = true;
  try { return commitOrder_(plan); }
  finally { plan.skipHead = keep; }
}

/* ------------------------------------------------------------ ยกเลิกทั้งออเดอร์ */

/** แถวของออเดอร์ในหัวบิล — 0 ถ้าไม่มีในชีท (ดูทั้งชีท ไม่ใช่แค่ 40 ใบล่าสุด) */
function headRow_(no) {
  var s = sheet_('head');
  var last = formulaLimit_('head');
  if (last < DATA_ROW) return 0;
  var want = String(no || '').trim();
  var v = s.getRange(DATA_ROW, SH.head.IN.no, last - DATA_ROW + 1, 1).getValues();
  for (var i = 0; i < v.length; i++) {
    if (String(v[i][0] || '').trim() === want) return DATA_ROW + i;
  }
  return 0;
}

/** สรุปของในใบเป็นข้อความสั้น ๆ ก่อนรื้อทิ้ง — เก็บไว้ใน Log จะได้ตามย้อนได้ว่ามีอะไรบ้าง */
function snapText_(snaps, fields, sep) {
  var out = [];
  for (var i = 0; i < snaps.length; i++) {
    var v = snaps[i].v, one = [];
    for (var f = 0; f < fields.length; f++) {
      var x = v[fields[f]];
      if (x === '' || x === null || x === undefined) continue;
      one.push(String(x));
    }
    if (one.length) out.push(one.join(sep || ' x'));
  }
  return out;
}

/**
 * ยกเลิกทั้งออเดอร์ — ลูกค้าเปลี่ยนใจไม่รับของ
 *
 * ของที่ตัดไปแล้วต้องกลับเข้าสต๊อกจริง ไม่ใช่แค่เปลี่ยนคำว่าสถานะเป็น "ยกเลิก"
 * เปลี่ยนแต่สถานะแล้วปล่อยรายการไว้ ของจะยังถูกนับว่าขายออกไปแล้วตลอดไป
 * ยอดคงเหลือในชีทจึงน้อยกว่าของบนชั้นจริง แล้วรอบหน้าระบบจะบอกว่าของไม่พอทั้งที่พอ
 *
 * วิธีทำจึงเหมือนตอนแก้รายการ คือรื้อรายการ ล็อตที่ตัด และแถวรับเข้าของซื้อมาขายไป
 * ออกให้หมด (ยอดคงเหลือในล็อตเป็นสูตร พอไม่มีแถวตัด ของก็คืนเอง)
 * แล้วปิดหัวบิลด้วยสถานะ "ยกเลิก" พร้อมเหตุผลในช่องหมายเหตุ
 *
 * ส่วนลดกับค่าส่งถูกล้างเป็นศูนย์ด้วย เพราะถ้าเหลือค่าส่งไว้ ยอดสุทธิของใบที่ยกเลิก
 * จะเท่ากับค่าส่ง แล้วไปโผล่เป็นยอดขายในหน้าสรุปทั้งที่ไม่ได้ขายอะไรเลย
 * ค่าเดิมทั้งสองช่องถูกจดไว้ใน Log ก่อนล้างเสมอ
 *
 * หัวบิลไม่ถูกลบทิ้ง — เลขออเดอร์ ลูกค้า วันที่ ยังอยู่ครบ ใบที่ยกเลิกจึงยังค้นเจอ
 * และเลขใบนั้นไม่ถูกเอาไปใช้ซ้ำกับลูกค้าคนอื่น
 *
 * ยกเลิกออเดอร์ที่ออกใบกำกับภาษี/ใบเสร็จไปแล้วไม่ได้ ต้องยกเลิกใบเดิมก่อน
 * ใบที่ลูกค้าถืออยู่กับของที่ส่งจริงต้องตรงกันเสมอ
 */
/**
 * ลูกค้าคืนของ / ของตีกลับ
 *
 * ต่างจาก "ยกเลิก" ตรงที่ของออกจากร้านไปแล้วจริง แล้วเดินทางกลับมา
 * ในสายตาสต๊อกสองอย่างนี้เหมือนกัน (ของกลับขึ้นชั้น) แต่ในสายตาเจ้าของร้าน
 * ไม่เหมือนกันเลย — ยกเลิกคือยังไม่ได้ส่ง ตีกลับคือเสียค่าส่งไปแล้วและของอาจบุบ
 * จึงต้องแยกคำในหมายเหตุกับ Log ให้ย้อนอ่านได้ว่าเดือนนี้ตีกลับกี่ใบ เพราะอะไร
 *
 * คืนครบทุกชิ้น  → เดินทางเดียวกับยกเลิกทั้งใบ ยอดเป็นศูนย์ สถานะ "ตีกลับ"
 * คืนบางส่วน     → ลดจำนวนบรรทัดนั้นแล้ววางแผนใบใหม่ ยอดเหลือเท่าที่ลูกค้าเก็บไว้
 *
 * ทั้งสองทางใช้ธุรกรรมเดิมที่พิสูจน์แล้วว่าถอยกลับได้ทั้งก้อน ไม่ได้เขียนขึ้นใหม่
 */
function returnOrder(p) {
  requireStaff_();
  p = p || {};
  var want = String(p.no || '').trim();
  if (!want) throw new Error('ไม่ได้บอกว่าจะคืนของออเดอร์ไหน');

  var why = String(p.why || '').trim();
  if (why.length < 5) {
    throw new Error('ต้องบอกเหตุผลที่ของตีกลับอย่างน้อย 5 ตัวอักษร — ' +
      'สิ้นเดือนย้อนมาดูจะได้รู้ว่าตีกลับเพราะที่อยู่ผิด ลูกค้าไม่รับ หรือของเสียหาย');
  }

  var head = findOrder_(want);
  if (!head) throw new Error('ไม่พบออเดอร์ ' + want);
  if (isDeadStatus_(head.status)) {
    throw new Error('ออเดอร์ ' + want + ' ขึ้นสถานะ ' + String(head.status).trim() +
      ' ไปแล้ว — ของคืนเข้าสต๊อกไปเรียบร้อยแล้ว ไม่ต้องคืนซ้ำ');
  }

  var sold = (head.items || []).filter(function (it) { return it.sku && Number(it.qty) > 0 });
  if (!sold.length) throw new Error('ออเดอร์ ' + want + ' ไม่มีรายการสินค้าให้คืน');

  /* จำนวนที่คืนส่งมาเป็น {sku: จำนวน} — ไม่ส่งมาเลยแปลว่าคืนทั้งใบ
     ตีความให้ชัดตรงนี้ที่เดียว หน้าจอจะได้ไม่ต้องเดาเอง */
  var askAll = !p.lines || !p.lines.length;
  var byS = {};
  if (!askAll) {
    for (var i = 0; i < p.lines.length; i++) {
      var ln = p.lines[i] || {};
      var sk = String(ln.sku || '').trim();
      var q = Number(ln.qty);
      if (!sk) continue;
      if (!(q > 0)) continue;
      if (q !== Math.floor(q)) throw new Error('จำนวนที่คืนของ ' + sk + ' ต้องเป็นจำนวนเต็ม');
      byS[sk] = (byS[sk] || 0) + q;
    }
    if (!Object.keys(byS).length) {
      throw new Error('ยังไม่ได้เลือกว่าจะคืนสินค้าตัวไหนกี่ชิ้น');
    }
  }

  /* สินค้าที่ไม่ได้อยู่ในใบนี้ ต้องบอกให้ตรงว่า "ใบนี้ไม่มีของตัวนั้น"
     ถ้าปล่อยให้ไหลไปตกที่ข้อความ "ยังไม่ได้เลือกว่าจะคืนอะไร" คนกรอกจะงงว่าเลือกไปแล้วนี่ */
  var sku2 = {};
  for (var f0 = 0; f0 < sold.length; f0++) sku2[sold[f0].sku] = true;
  for (var extra in byS) {
    if (!sku2[extra]) {
      throw new Error('ออเดอร์ ' + want + ' ไม่มีสินค้า ' + extra + ' อยู่ในใบ — คืนไม่ได้');
    }
  }

  /* คืนเกินกว่าที่ขายไปคือกรอกผิด ไม่ใช่ของที่มีอยู่จริง ถ้าปล่อยผ่านสต๊อกจะบวกลม */
  var left = [], backTxt = [], nBack = 0;
  for (var k = 0; k < sold.length; k++) {
    var it = sold[k];
    var qty = Number(it.qty) || 0;
    var ret = askAll ? qty : (byS[it.sku] || 0);
    if (ret > qty) {
      throw new Error(it.sku + ' ขายไป ' + qty + ' ชิ้น คืนกลับมา ' + ret +
        ' ชิ้นไม่ได้ — ถ้าลูกค้าคืนของที่ไม่ได้ซื้อจากใบนี้ ให้ลงที่ชีท ' +
        SH.recv.name + ' เป็นคืนจากลูกค้าแทน');
    }
    if (ret > 0) { nBack += ret; backTxt.push(it.sku + ' x' + ret); }
    if (qty - ret > 0) {
      left.push({ sku: it.sku, qty: qty - ret, price: it.price });
    }
  }
  if (!nBack) throw new Error('ยังไม่ได้เลือกว่าจะคืนสินค้าตัวไหนกี่ชิ้น');

  var ck = String(p.clientKey || '').trim();
  var by = String(p.by || '').trim();

  /* คืนหมดทั้งใบ = ยอดต้องเป็นศูนย์ ซึ่งเป็นสิ่งที่ทางยกเลิกทำอยู่แล้วทุกขั้น
     ตัววางแผนออเดอร์ไม่ยอมรับใบที่ไม่มีสินค้าเลย จึงต้องไปทางนั้น ไม่ใช่ทางแก้รายการ */
  if (!left.length) {
    var res = cancelOrder(want, why, by, ck ? 'rt-' + ck : '', 'ตีกลับ');
    res.returned = backTxt;
    res.qtyBack = nBack;
    res.whole = true;
    return jsonSafe_(res);
  }

  var out = editOrderItems(want, left, by, ck ? 'rt-' + ck : '', {
    ship: 0,   /* ของกลับมาแล้ว ค่าส่งที่เก็บลูกค้าไม่ควรค้างอยู่ในใบที่เหลือ */
    reviseDocs: !!p.reviseDocs
  });
  if (out && out.duplicate) return jsonSafe_(out);

  /* หมายเหตุกับ Log เขียนหลังยอดในชีทถูกต้องแล้ว ไม่งั้นจะได้ร่องรอยของงานที่ล้มไปแล้ว */
  var row = headRow_(want);
  var hs = sheet_('head');
  var note = String(hs.getRange(row, SH.head.IN.note).getValue() || '').trim();
  var who = by || Session.getActiveUser().getEmail();
  note = (note ? note + ' ' : '') + '[ตีกลับบางส่วน: ' + backTxt.join(', ') +
    ' — ' + why + ' โดย ' + who + ' ' + stampTime_() + ']';
  writeRow_('head', row, { note: note.slice(0, 900) });
  SpreadsheetApp.flush();

  writeLog_(who, 'ตีกลับบางส่วน', SH.head.name, want, 'รายการสินค้า',
    sold.map(function (x) { return x.sku + ' x' + x.qty }).join(', '),
    left.map(function (x) { return x.sku + ' x' + x.qty }).join(', '),
    'ของที่คืนเข้าสต๊อก ' + backTxt.join(', ') + ' · เหตุผล ' + why);

  out.returned = backTxt;
  out.qtyBack = nBack;
  out.whole = false;
  return jsonSafe_(out);
}

/* สถานะที่แปลว่า "ใบนี้ไม่นับเป็นยอดขายแล้ว" — ของกลับเข้าสต๊อกไปแล้วทั้งสองแบบ
     ยกเลิก  = ไม่ได้ส่งของ ลูกค้าเปลี่ยนใจก่อนแพ็ค
     ตีกลับ  = ส่งไปแล้วแต่ของกลับมา (ที่อยู่ผิด · ลูกค้าไม่รับ · เก็บเงินปลายทางไม่ได้)
   สองอย่างนี้ต่างกันในสายตาเจ้าของร้าน แต่เหมือนกันหมดในสายตาสต๊อกและยอดขาย */
var DEAD_STATUS = ['ยกเลิก', 'ตีกลับ'];

function isDeadStatus_(s) {
  return DEAD_STATUS.indexOf(String(s || '').trim()) > -1;
}

/* เก็บเงินปลายทาง — ของนับเป็นยอดขายปกติ แต่ "ยังไม่ได้เงิน" คนละความหมายกับใบอื่น
   ใบทั่วไปที่ยังไม่จ่าย = ต้องทวงลูกค้า
   ใบปลายทาง          = ลูกค้าจ่ายให้พนักงานส่งของ แล้วขนส่งโอนกลับมา ไม่ต้องทวงลูกค้า
   ที่สำคัญกว่านั้น: ใบปลายทางห้ามส่งเลขบัญชีหรือ QR ให้ลูกค้าเด็ดขาด
   ลูกค้าที่โอนมาแล้วยังจ่ายพนักงานส่งของอีกรอบ คือเงินที่ร้านต้องตามคืน */
var COD_STATUS_ = 'เก็บเงินปลายทาง';

function isCodStatus_(s) {
  return String(s || '').trim() === COD_STATUS_;
}

function cancelOrder(no, why, by, clientKey, kind) {
  var email = requireStaff_();
  var want = String(no || '').trim();
  if (!want) throw new Error('ไม่ได้บอกว่าจะยกเลิกออเดอร์ไหน');

  /* ยกเลิก กับ ตีกลับ เดินทางเดียวกันทุกขั้น — ของคืนสต๊อก ยอดเป็นศูนย์
     ต่างกันแค่คำที่เขียนลงชีทกับ Log ซึ่งเป็นคำที่เจ้าของร้านย้อนมาอ่านทีหลัง */
  var what = String(kind || '').trim() === 'ตีกลับ' ? 'ตีกลับ' : 'ยกเลิก';

  var reason = String(why || '').trim();
  if (reason.length < 5) {
    throw new Error('ต้องบอกเหตุผลที่' + what + 'อย่างน้อย 5 ตัวอักษร — ' +
      'เดือนหน้าย้อนมาดูจะได้รู้ว่าใบนี้หายไปเพราะอะไร');
  }

  var ck = String(clientKey || '').trim();
  var props = PropertiesService.getScriptProperties();
  if (ck && props.getProperty('xk_' + ck)) return { ok: true, no: want, duplicate: true };

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('มีคนกำลังบันทึกอยู่ ลองกดใหม่อีกครั้งใน 2-3 วินาที');

  var oldItem = [], oldCut = [], oldRecv = [], back = null, row = 0, cleared = false;
  try {
    if (ck && props.getProperty('xk_' + ck)) return { ok: true, no: want, duplicate: true };

    var hs = sheet_('head');
    var C = SH.head.IN;
    row = headRow_(want);
    if (!row) throw new Error('ไม่พบออเดอร์ ' + want + ' ในชีท');

    back = {
      status: hs.getRange(row, C.status).getValue(),
      discount: hs.getRange(row, C.discount).getValue(),
      ship: hs.getRange(row, C.ship).getValue(),
      note: hs.getRange(row, C.note).getValue()
    };
    if (isDeadStatus_(back.status)) {
      throw new Error('ออเดอร์ ' + want + ' ขึ้นสถานะ ' + String(back.status).trim() +
        ' ไปแล้ว — ของคืนเข้าสต๊อกไปเรียบร้อยแล้ว ' +
        'ถ้าลูกค้ากลับมาสั่งใหม่ ให้คีย์เป็นใบใหม่');
    }

    var docs = liveDocsOf_(want);
    if (docs.length) {
      throw new Error('ออเดอร์ ' + want + ' ออกเอกสารไปแล้ว: ' + docs.join(', ') +
        ' — ' + what + 'เฉย ๆ จะทำให้ใบที่ลูกค้าถืออยู่ไม่ตรงกับความจริง ' +
        'ให้กดยกเลิกใบเดิมในหน้าเอกสารก่อน แล้วค่อย' + what);
    }

    var netBefore = Number(hs.getRange(row, SH.head.net).getValue() || 0);
    var cust = String(hs.getRange(row, C.cust).getValue() || '');

    var rows = orderRows_(want);
    oldItem = snapRows_('item', rows.item);
    oldCut = snapRows_('cut', rows.cut);
    oldRecv = snapRows_('recv', rows.recv);

    var hadItems = snapText_(oldItem, ['sku', 'qty']);
    var backLots = snapText_(oldCut, ['lotNo', 'qty']);

    for (var c = 0; c < rows.cut.length; c++) clearRow_('cut', rows.cut[c]);
    for (var i = 0; i < rows.item.length; i++) clearRow_('item', rows.item[i]);
    for (var v = 0; v < rows.recv.length; v++) clearRow_('recv', rows.recv[v]);
    cleared = true;

    var who = String(by || '').trim() || email;
    var note = String(back.note || '').trim();
    note = (note ? note + ' ' : '') + '[' + what + ': ' + reason +
      ' โดย ' + who + ' ' + stampTime_() + ']';

    /* ชีทที่ยังไม่ได้เพิ่มสถานะ "ตีกลับ" ลงในตั้งค่า ต้องไม่ทำให้กดปุ่มแล้วล้มทั้งใบ
       ตกลงมาใช้ "ยกเลิก" ซึ่งมีอยู่ทุกไฟล์ ผลต่อสต๊อกกับยอดขายเหมือนกันเป๊ะ
       ส่วนคำว่าตีกลับยังอยู่ในหมายเหตุกับ Log ให้ย้อนอ่านได้เหมือนเดิม */
    var stList = cfgLists_().status;
    var stWant = (what === 'ตีกลับ' && stList.indexOf('ตีกลับ') < 0) ? 'ยกเลิก' : what;

    writeRow_('head', row, {
      status: pickFrom_(stWant, stList, 'สถานะออเดอร์'),
      discount: 0, ship: 0, note: note.slice(0, 900)
    });
    SpreadsheetApp.flush();

    /* อ่านกลับมาดูจริงว่ายอดเป็นศูนย์แล้ว ถ้าไม่ใช่แปลว่ามีอะไรค้างอยู่
       ปล่อยไว้จะกลายเป็นใบที่เขียนว่ายกเลิกแต่ยังมียอดขายอยู่ในหน้าสรุป */
    var subAfter = Number(hs.getRange(row, SH.head.subtotal).getValue() || 0);
    var netAfter = Number(hs.getRange(row, SH.head.net).getValue() || 0);
    if (Math.abs(subAfter) > 0.005 || Math.abs(netAfter) > 0.005) {
      throw new Error(what + 'แล้วแต่ยอดในชีทยังไม่เป็นศูนย์ (ยอดสินค้า ' + subAfter +
        ' ยอดสุทธิ ' + netAfter + ') — ระบบคืนออเดอร์ใบนี้กลับเป็นเหมือนเดิมแล้ว');
    }

    if (ck) props.setProperty('xk_' + ck, want);
    writeLog_(email, what + 'ออเดอร์', SH.head.name, want, 'สถานะ',
      String(back.status || '') + ' ยอด ' + netBefore, what + ' ยอด 0',
      reason + ' · โดย ' + who + ' (บัญชี ' + email + ')' +
      ' · ลูกค้า ' + cust +
      ' · ของที่คืนเข้าสต๊อก ' + (hadItems.length ? hadItems.join(', ') : 'ไม่มีรายการ') +
      (backLots.length ? ' · ล็อตที่คืน ' + backLots.join(', ') : '') +
      ' · ส่วนลดเดิม ' + numOr0_(back.discount) + ' ค่าส่งเดิม ' + numOr0_(back.ship));

    return {
      ok: true, no: want, kind: what, status: stWant, cust: cust, netBefore: netBefore,
      items: rows.item.length, cuts: rows.cut.length, recv: rows.recv.length,
      lots: backLots
    };
  } catch (err) {
    /* คืนทุกอย่างกลับให้เหมือนก่อนกด ดีกว่าปล่อยออเดอร์ค้างครึ่ง ๆ กลาง ๆ ไว้ */
    if (cleared) {
      try {
        restoreRows_('item', oldItem);
        restoreRows_('cut', oldCut);
        restoreRows_('recv', oldRecv);
        if (row && back) {
          writeRow_('head', row, {
            status: back.status === null || back.status === undefined ? '' : back.status,
            discount: back.discount === null || back.discount === undefined ? '' : back.discount,
            ship: back.ship === null || back.ship === undefined ? '' : back.ship,
            note: back.note === null || back.note === undefined ? '' : back.note
          });
        }
        SpreadsheetApp.flush();
      } catch (e2) {
        Logger.log('คืนออเดอร์กลับไม่สำเร็จ: ' + e2.message);
        throw new Error((err && err.message ? err.message : err) +
          ' — และคืนออเดอร์กลับไม่สำเร็จด้วย ให้เปิดชีท ' + SH.head.name +
          ' ตรวจออเดอร์ ' + want + ' ด้วยมือ');
      }
    }
    throw err;
  } finally {
    lock.releaseLock();
  }
}

/* ------------------------------------------------------ สรุปยอดรายเดือน

   คำถามที่เจ้าของร้านอยากตอบให้ได้: เดือนนี้ขายไปเท่าไร ต้นทุนเท่าไร ค่าแอดเท่าไร
   แล้วเหลือกำไรจริงเท่าไร

   สองเดือนคนละแบบอยู่ในตารางเดียวกัน
     เดือนที่มีออเดอร์ในระบบ  ยอดขาย/ต้นทุนคิดจากชีทหัวบิลเอง ไม่ต้องกรอก
     เดือนก่อนเริ่มใช้ระบบ    ไม่มีออเดอร์ให้คิด ต้องกรอกยอดจากไฟล์เดิม
   ส่วนค่าแอดไม่เคยผ่านระบบออเดอร์เลย จึงต้องกรอกเองทุกเดือนทั้งสองแบบ

   ตัวเลขที่กรอกเองชนะตัวเลขที่คิดได้เสมอ — เดือนที่ปิดบัญชีแล้วต้องล็อกตัวเลข
   ไว้ได้ ไม่ใช่เปลี่ยนไปมาทุกครั้งที่มีคนแก้ออเดอร์เก่า                     */

/** ช่องทางที่ไม่ได้กรอกไว้ ต้องมีชื่อของตัวเอง ไม่ใช่ค่าว่างที่รวมกับอย่างอื่นเงียบ ๆ */
var CHAN_OTHER = 'อื่น ๆ';

function chanKey_(v) {
  var c = String(v === null || v === undefined ? '' : v).trim().replace(/\s+/g, ' ');
  return c || CHAN_OTHER;
}

/** อ่านแถวที่กรอกไว้ในชีท สรุปเดือน — คืนเป็น map ตาม "ปี-เดือน|ช่องทาง" */
function readMonthRows_() {
  var out = {};
  var s = sheetIfAny_('month');
  if (!s) return out;
  var last = formulaLimit_('month');
  if (last < DATA_ROW) return out;
  var C = SH.month.IN;
  var n = last - DATA_ROW + 1;
  var v = s.getRange(DATA_ROW, 1, n, 7).getValues();
  for (var i = 0; i < v.length; i++) {
    var ym = monthKey_(v[i][C.ym - 1]);
    if (!ym) continue;
    var chan = chanKey_(v[i][C.chan - 1]);
    out[ym + '|' + chan] = {
      row: DATA_ROW + i, ym: ym, chan: chan,
      sales: numOrNull_(v[i][C.sales - 1]),
      cost:  numOrNull_(v[i][C.cost - 1]),
      ads:   numOrNull_(v[i][C.ads - 1]),
      note:  String(v[i][C.note - 1] || '').trim()
    };
  }
  return out;
}

/** ช่องว่างกับเลขศูนย์ไม่เหมือนกัน — "ยังไม่ได้กรอก" ต้องต่างจาก "กรอกว่าศูนย์" */
function numOrNull_(v) {
  if (v === '' || v === null || v === undefined) return null;
  var n = Number(v);
  return isFinite(n) ? n : null;
}

/** รับได้ทั้ง Date และข้อความ คืน "2026-01" — อะไรที่อ่านไม่ออกคืนค่าว่าง ไม่เดา */
function monthKey_(v) {
  if (v instanceof Date) {
    return v.getFullYear() + '-' + (v.getMonth() < 9 ? '0' : '') + (v.getMonth() + 1);
  }
  var m = /^(\d{4})[-\/]?(\d{1,2})/.exec(String(v || '').trim());
  if (!m) return '';
  var mo = Number(m[2]);
  if (mo < 1 || mo > 12) return '';
  return m[1] + '-' + (mo < 10 ? '0' : '') + mo;
}

/**
 * ตารางสรุปรายเดือน แยกตามช่องทางขาย
 *
 * เดือนหนึ่งมีได้หลายช่องทาง ยอดของเดือน = ผลรวมของทุกช่องทางในเดือนนั้น
 * ไม่ใช่ตัวเลขอีกตัวที่เก็บแยก — ถ้าเก็บแยกวันหนึ่งสองตัวจะไม่ตรงกันแล้วไม่มีใครรู้ว่าตัวไหนจริง
 *
 * months = จำนวนเดือนย้อนหลังที่อยากเห็น (นับจากเดือนนี้) 0 = เอาเท่าที่มีข้อมูล
 */
function getMonthReport(months) {
  requireStaff_();
  var typed = readMonthRows_();

  /* คิดจากออเดอร์จริงในชีท — ใบที่ยกเลิกหรือตีกลับไม่ใช่ยอดขาย */
  var calc = {};
  var list = readOrders_({ limit: 0 });
  for (var i = 0; i < list.length; i++) {
    var o = list[i];
    if (isDeadStatus_(o.status)) continue;
    var ym = monthKey_(o.date);
    if (!ym) continue;
    var k = ym + '|' + chanKey_(o.channel);
    var c = calc[k] || (calc[k] = { n: 0, sales: 0, cost: 0 });
    c.n++;
    c.sales += Number(o.net) || 0;
    c.cost += Number(o.cost) || 0;
  }

  /* รวมกุญแจจากทั้งสองฝั่ง แล้วเติมเดือนเปล่าที่ขอมาให้ครบ
     เดือนที่ยังไม่มีอะไรเลยก็ต้องขึ้น จะได้เห็นว่ายังไม่ได้กรอกค่าแอดของเดือนนั้น */
  var byMonth = {};
  function slot(ym, chan) {
    var m = byMonth[ym] || (byMonth[ym] = { ym: ym, chans: {} });
    return m.chans[chan] || (m.chans[chan] = { chan: chan });
  }
  for (var k1 in typed) slot(typed[k1].ym, typed[k1].chan);
  for (var k2 in calc) { var p2 = k2.split('|'); slot(p2[0], p2[1]); }
  var want = Number(months) || 0;
  if (want > 0) {
    var now = new Date();
    for (var b = 0; b < want; b++) {
      var d = new Date(now.getFullYear(), now.getMonth() - b, 1);
      var ym0 = monthKey_(d);
      if (!byMonth[ym0]) byMonth[ym0] = { ym: ym0, chans: {} };
    }
  }

  var out = [];
  for (var ym in byMonth) {
    var m = byMonth[ym];
    var chans = [], t = { orders: 0, sales: 0, cost: 0, ads: 0 };
    for (var chan in m.chans) {
      var key = ym + '|' + chan;
      var ty = typed[key] || {};
      var g = calc[key] || { n: 0, sales: 0, cost: 0 };
      /* ที่กรอกเองชนะที่คิดได้ · ไม่ได้กรอกและไม่มีออเดอร์ = 0 */
      var sales = (ty.sales === null || ty.sales === undefined) ? g.sales : ty.sales;
      var cost  = (ty.cost  === null || ty.cost  === undefined) ? g.cost  : ty.cost;
      var ads   = Number(ty.ads) || 0;
      t.orders += g.n; t.sales += sales; t.cost += cost; t.ads += ads;
      chans.push({
        chan: chan, orders: g.n,
        sales: round2_(sales), cost: round2_(cost), ads: round2_(ads),
        gross: round2_(sales - cost), net: round2_(sales - cost - ads),
        typedSales: ty.sales !== null && ty.sales !== undefined,
        typedCost:  ty.cost  !== null && ty.cost  !== undefined,
        note: ty.note || ''
      });
    }
    /* ช่องทางที่ทำเงินมากสุดขึ้นก่อน คำถามแรกคือ "เดือนนี้ตัวไหนทำเงิน" */
    chans.sort(function (a, b) { return b.sales - a.sales || (a.chan < b.chan ? -1 : 1) });
    out.push({
      ym: ym, orders: t.orders,
      sales: round2_(t.sales), cost: round2_(t.cost), ads: round2_(t.ads),
      /* กำไรขั้นต้น = ขาย − ทุน · กำไรสุทธิ = หักค่าแอดอีกชั้น
         สองตัวนี้ต่างกันมากในเดือนที่ยิงแอดหนัก ถ้าโชว์ตัวเดียวจะเข้าใจผิด */
      gross: round2_(t.sales - t.cost),
      net: round2_(t.sales - t.cost - t.ads),
      chans: chans
    });
  }
  out.sort(function (a, b) { return a.ym < b.ym ? 1 : (a.ym > b.ym ? -1 : 0) });
  return jsonSafe_(out);
}

/**
 * กรอก/แก้ยอดของเดือนหนึ่ง เฉพาะช่องทางหนึ่ง — เขียนเฉพาะช่องกรอก ไม่แตะช่องสูตร
 *
 * ส่ง null หรือค่าว่างมา = ล้างช่องนั้นให้กลับไปใช้ตัวเลขที่ระบบคิดเอง
 */
function saveMonth(p) {
  var email = requireStaff_();
  p = p || {};
  var ym = monthKey_(p.ym);
  if (!ym) throw new Error('ยังไม่ได้บอกว่าเดือนไหน (ต้องเป็นแบบ 2026-01)');
  var chan = chanKey_(p.chan);

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('ระบบกำลังยุ่งอยู่ ลองใหม่อีกครั้ง');
  try {
    var props = PropertiesService.getScriptProperties();
    var ck = String(p.clientKey || '').trim();
    if (ck) {
      var done = props.getProperty('mn_' + ck);
      if (done) return { ok: true, ym: ym, chan: chan, repeat: true };
    }

    var rows = readMonthRows_();
    var cur = rows[ym + '|' + chan];
    var row = cur ? cur.row : nextRow_('month', SH.month.IN.ym);
    if (!row) throw new Error('ชีท ' + SH.month.name + ' เต็มแล้ว — สั่ง setup อีกครั้งเพื่อขยายแถว');

    var obj = { ym: ym, chan: chan };
    ['sales', 'cost', 'ads'].forEach(function (f) {
      if (!Object.prototype.hasOwnProperty.call(p, f)) return;
      var v = p[f];
      obj[f] = (v === '' || v === null || v === undefined) ? '' : (Number(v) || 0);
    });
    if (Object.prototype.hasOwnProperty.call(p, 'note')) obj.note = String(p.note || '').trim();
    writeRow_('month', row, obj);

    writeLog_(String(p.by || email), cur ? 'แก้สรุปเดือน' : 'ลงสรุปเดือน',
      SH.month.name, ym + ' · ' + chan, 'ค่าแอด',
      cur ? (cur.ads === null ? '' : cur.ads) : '',
      Object.prototype.hasOwnProperty.call(obj, 'ads') ? obj.ads : '',
      String(p.why || '').trim());

    SpreadsheetApp.flush();
    if (ck) props.setProperty('mn_' + ck, ym + '|' + chan);
    return { ok: true, ym: ym, chan: chan, row: row };
  } finally {
    lock.releaseLock();
  }
}

/* ------------------------------------------------------------ ลูกค้าเก่า */

/**
 * รายชื่อลูกค้าที่เคยซื้อ พร้อมเบอร์ ที่อยู่ และข้อมูลผู้เสียภาษีล่าสุด
 *
 * ลูกค้าประจำสั่งซ้ำเดือนละหลายครั้ง แต่ทุกครั้งต้องพิมพ์ชื่อ เบอร์ และที่อยู่ใหม่ทั้งชุด
 * ที่อยู่ยาวสามบรรทัดพิมพ์บนมือถือ พลาดตัวเดียวคือพัสดุไปผิดที่
 *
 * อ่านสองชีท เพราะข้อมูลของลูกค้าคนเดียวกันอยู่คนละที่
 *   ออเดอร์_หัวบิล = ชื่อ เบอร์ ที่อยู่ที่ส่งของ (addr)
 *   เอกสาร         = ชื่อผู้เสียภาษี เลข 13 หลัก ที่อยู่ตามใบกำกับภาษี (taxAddr) อีเมล
 *
 * ยึด "ครั้งล่าสุด" เป็นหลักเสมอ ลูกค้าย้ายที่อยู่แล้วจะได้ไม่ถูกที่อยู่เก่าทับ
 */
function getCustomers(limit) {
  requireStaff_();
  var cap = Number(limit) || 400;
  return customerMap_().slice(0, cap);
}

/**
 * ค้นลูกค้าจากทะเบียน "ทั้งเล่ม" ไม่ใช่แค่ที่หน้าจอโหลดไว้
 *
 * หน้าคีย์ออเดอร์โหลดรายชื่อมาเก็บไว้ในเครื่องแค่ชุดหนึ่ง (เรียงคนซื้อล่าสุดก่อน)
 * เพื่อให้พิมพ์แล้วขึ้นทันทีโดยไม่ต้องยิงชีททุกตัวอักษร — แต่พอร้านมีลูกค้า
 * มากกว่านั้น ลูกค้าเก่าที่ไม่ได้ซื้อมานานจะตกขอบไปเลย แล้วหน้าจอก็บอกว่า
 * "ไม่เจอในลูกค้าเก่า" ทั้งที่มีอยู่ในชีท — คนคีย์ก็จะคีย์เป็นลูกค้าใหม่ซ้ำเข้าไปอีก
 * แล้วประวัติของรายนั้นก็ขาดเป็นสองก้อน (เจอจริง 23 พ.ย. 69)
 *
 * ตัวนี้ไว้ใช้ตอนที่ค้นในเครื่องแล้วไม่เจอ จึงยอมเสียเวลายิงชีทสักรอบ
 * เทียบทั้งชื่อและเบอร์ เบอร์ต้องยาวพอ ไม่งั้นพิมพ์ "08" แล้วได้มาทั้งร้าน
 */
function findCustomers(q, limit) {
  requireStaff_();
  var want = String(q || '').trim().toLowerCase();
  if (want.length < 2) return [];
  var digits = want.replace(/\D/g, '');
  var cap = Math.min(Math.max(Number(limit) || 20, 1), 100);

  var all = customerMap_();
  var hit = [];
  for (var i = 0; i < all.length && hit.length < cap; i++) {
    var c = all[i];
    if (String(c.name || '').toLowerCase().indexOf(want) > -1) { hit.push(c); continue; }
    if (digits.length >= 3 &&
        String(c.tel || '').replace(/\D/g, '').indexOf(digits) > -1) hit.push(c);
  }
  return hit;
}

/** ทะเบียนลูกค้าทั้งเล่ม เรียงคนซื้อล่าสุดขึ้นก่อน — ตัวสร้างตัวเดียวของทั้งระบบ */
function customerMap_() {
  var by = {};

  function key(name) { return String(name || '').trim().replace(/\s+/g, ' ').toLowerCase(); }
  function slot(name, when) {
    var k = key(name);
    if (!k) return null;
    var c = by[k];
    if (!c) {
      c = by[k] = { name: String(name).trim(), tel: '', addr: '', taxAddr: '',
                    taxId: '', branch: '', email: '', last: '', n: 0,
                    /* n = ใบทั้งหมดที่เจอชื่อนี้ · okN = ใบที่นับเป็นยอดขายจริง */
                    okN: 0, deadN: 0, total: 0, profit: 0, due: 0, dueN: 0 };
    }
    /* ครั้งที่ใหม่กว่าเป็นคนกำหนดทั้งชื่อที่สะกดและข้อมูลติดต่อ */
    if (when && when >= (c.last || '')) { c.last = when; c.name = String(name).trim(); c.fresh = true; }
    else c.fresh = false;
    return c;
  }
  function put(c, field, val) {
    var x = String(val === null || val === undefined ? '' : val).trim();
    if (!x) return;
    if (!c[field] || c.fresh) c[field] = x;
  }

  var hs = sheet_('head');
  var hLast = formulaLimit_('head');
  if (hLast >= DATA_ROW) {
    var H = SH.head.IN;
    /* อ่านยาวถึงช่องเลขผู้เสียภาษี (AC) ไม่ใช่แค่ที่อยู่ เพราะหน้าลูกค้าต้องตอบให้ได้ว่า
       ใครซื้อไปเท่าไร กำไรเท่าไร ค้างอยู่กี่ใบ และเลขภาษีกับอีเมลของเขาคืออะไร
       ถ้าไม่อ่านทีเดียวตรงนี้ ต้องยิงชีทซ้ำอีกรอบต่อลูกค้าหนึ่งคน ซึ่งช้ากว่ากันมาก

       เดิมอ่านแค่ถึงช่องสถานะ (Q) สองช่องท้ายจึงไม่เคยถูกอ่านเลย ผลคือเลขภาษี
       ที่คนอุตส่าห์คีย์ไว้ตอนรับออเดอร์ ไม่ถูกเอามาใช้จนกว่าจะออกใบไปแล้วหนึ่งใบ */
    var hv = hs.getRange(DATA_ROW, 1, hLast - DATA_ROW + 1, SH.head.width).getValues();
    for (var i = 0; i < hv.length; i++) {
      var name = String(hv[i][H.cust - 1] || '').trim();
      if (!name) continue;
      var d = hv[i][H.date - 1];
      var c = slot(name, d instanceof Date ? isoDate_(d) : String(d || '').slice(0, 10));
      if (!c) continue;
      c.n++;
      put(c, 'tel', tel_(hv[i][H.tel - 1]));
      put(c, 'addr', hv[i][H.addr - 1]);
      /* ลูกค้าที่เคยคีย์เลขภาษีไว้ตอนรับออเดอร์ แต่ยังไม่เคยออกใบกำกับภาษีให้
         ต้องหาเจอด้วย ไม่งั้นข้อมูลที่อุตส่าห์จดไว้ก็ไม่ถูกเอามาใช้สักครั้ง */
      put(c, 'email', hv[i][H.email - 1]);
      put(c, 'taxId', hv[i][H.taxId - 1]);

      /* ใบที่ยกเลิกหรือตีกลับ ของกลับเข้าสต๊อกไปแล้ว ไม่ใช่ยอดซื้อของลูกค้า
         ถ้านับรวม ลูกค้าที่สั่งแล้วยกเลิกทุกใบจะขึ้นเป็นลูกค้าชั้นดี */
      var st = String(hv[i][H.status - 1] || '').trim();
      if (isDeadStatus_(st)) { c.deadN++; continue; }
      c.okN++;
      c.total += Number(hv[i][SH.head.net - 1]) || 0;
      c.profit += Number(hv[i][SH.head.profit - 1]) || 0;
      if (st !== 'ชำระแล้ว') {
        c.dueN++;
        c.due += Number(hv[i][SH.head.net - 1]) || 0;
      }
    }
  }

  var ds = sheetIfAny_('doc');
  if (ds) {
    var dLast = formulaLimit_('doc');
    if (dLast >= DATA_ROW) {
      var D = SH.doc.IN;
      var dv = ds.getRange(DATA_ROW, D.no, dLast - DATA_ROW + 1, D.custCode - D.no + 1).getValues();
      for (var j = 0; j < dv.length; j++) {
        var dname = String(dv[j][D.custName - D.no] || '').trim();
        if (!dname) continue;
        var dd = dv[j][D.date - D.no];
        var dc = slot(dname, dd instanceof Date ? isoDate_(dd) : String(dd || '').slice(0, 10));
        if (!dc) continue;
        put(dc, 'taxId', dv[j][D.custTaxId - D.no]);
        put(dc, 'branch', dv[j][D.custBranch - D.no]);
        /* ที่อยู่ตามใบกำกับภาษีเก็บแยกจากที่อยู่ส่งของ เป็นคนละที่กันจริง ๆ
           ถ้าเอามาทับกัน พัสดุจะถูกส่งไปที่สำนักงานใหญ่แทนที่จะไปหน้างาน */
        put(dc, 'taxAddr', dv[j][D.custAddr - D.no]);
        put(dc, 'tel', tel_(dv[j][D.custTel - D.no]));
        put(dc, 'email', dv[j][D.custEmail - D.no]);
      }
    }
  }

  var out = [];
  for (var k in by) { delete by[k].fresh; out.push(by[k]); }
  out.sort(function (a, b) {
    if (a.last !== b.last) return a.last < b.last ? 1 : -1;
    return a.name < b.name ? -1 : 1;
  });
  return out;
}

/** ตรวจและเตรียมทุกอย่างให้ครบก่อน แล้วค่อยเริ่มเขียน — กันล้มกลางทางตั้งแต่ต้นทาง */
/**
 * ราคาที่คนคีย์พิมพ์มา "รวม VAT แล้ว" — ถอดออกก่อนเขียนลงชีท
 *
 * ชีทเป็นคนคิด VAT เอง ตามสูตร
 *   VAT   = (ยอดสินค้า − ส่วนลด + ค่าจัดส่ง) × อัตรา
 *   สุทธิ = ยอดสินค้า − ส่วนลด + ค่าจัดส่ง + VAT
 * ถ้าเขียนราคาที่รวม VAT แล้วลงไปตรง ๆ ชีทจะบวก 7% ทับเข้าไปอีกชั้น
 * ลูกค้าตกลง 471 แล้วบิลออกมา 504 ซึ่งเป็นเงินที่เก็บไม่ได้
 *
 * ทุกช่องที่อยู่ในฐานภาษีต้องหารด้วย (1+อัตรา) พร้อมกันทั้งชุด
 * ทั้งราคาสินค้า ส่วนลด และค่าจัดส่ง ไม่งั้นสัดส่วนเพี้ยน
 *   สุทธิ = (สินค้า − ส่วนลด + ค่าส่ง)/(1+r) × (1+r) = ยอดที่พิมพ์เข้ามาพอดี
 *
 * ราคาที่เว้นว่างไว้ไม่แตะ เพราะนั่นแปลว่า "ใช้ราคามาตรฐานจากฐานสินค้า"
 * ซึ่งเป็นราคาก่อน VAT อยู่แล้ว ถอดซ้ำจะกลายเป็นขายถูกกว่าที่ตั้งไว้
 * ต้นทุนก็ไม่แตะ เพราะต้นทุนไม่ใช่ราคาที่เก็บจากลูกค้า
 */
function inclToExcl_(p, rate) {
  var d = 1 + Number(rate || 0);
  if (!(d > 1)) return p;
  var cut = function (v) {
    if (v === '' || v === null || v === undefined) return v;
    var n = Number(v);
    return isNaN(n) ? v : round2_(n / d);
  };
  var out = {};
  for (var k in p) out[k] = p[k];
  out.items = (p.items || []).map(function (it) {
    var c = {};
    for (var f in it) c[f] = it[f];
    c.price = cut(it.price);
    return c;
  });
  out.discount = cut(p.discount);
  out.ship = cut(p.ship);
  return out;
}

function planOrder_(p, email) {
  var cfg = cfgGet_();
  var lists = cfgLists_();

  /* "ราคารวม VAT แล้ว" เป็นเรื่องของวิธีอ่านตัวเลขที่พิมพ์เข้ามา ไม่ใช่ของที่เก็บลงชีท
     ถอดตรงนี้ทีเดียวตั้งแต่ต้นทาง ที่เหลือทั้งเส้นทาง (ยอดรวม ตัดล็อต ตรวจยอด)
     จึงทำงานกับตัวเลขก่อน VAT เหมือนเดิมทุกอย่าง ไม่ต้องรู้เรื่องนี้เลย */
  if (String(p.vatMode || '') === 'incl' && p.vat) {
    p = inclToExcl_(p, cfg.vatRate);
  }

  var cust = String(p.cust || '').trim();
  if (!cust) throw new Error('ยังไม่ได้ใส่ชื่อลูกค้า');

  var rawItems = p.items || [];
  if (!rawItems.length) throw new Error('ออเดอร์นี้ยังไม่มีรายการสินค้า');

  var prods = {};
  var plist = readProducts_();
  for (var i = 0; i < plist.length; i++) prods[plist[i].sku] = plist[i];

  /* ไม่ตัดสต๊อก — ใบนี้บันทึกยอดขายแต่ไม่แตะล็อตเลย ดูเหตุผลตรงจุดที่ใช้ข้างล่าง */
  var noStock = !!p.noStock;
  var lotsBySku = readLots_();
  var used = {};   // ตัดไปแล้วเท่าไรในออเดอร์นี้ กันสินค้าตัวเดียวกันหลายบรรทัดแย่งล็อตเดียวกัน
  var items = [];
  var cuts = [];
  var subtotal = 0;
  var lotNote = [];

  /* สินค้าซื้อมาขายไปที่พิมพ์ชื่อเอง — เตรียมเลขรหัสไว้ก่อน แต่ยังไม่เขียนลงชีท
     เพราะขั้นวางแผนต้องไม่แตะชีทเลย ถ้าล้มกลางทางจะได้ไม่มีอะไรค้าง */
  var newProds = [], recvRows = [], freeSeq = nextFreeSeq_(plist);

  for (var k = 0; k < rawItems.length; k++) {
    var it = rawItems[k];
    var free = !!it.free;
    var sku, prod;

    var qty = Number(it.qty);
    if (!(qty > 0) || qty !== Math.floor(qty)) {
      throw new Error('บรรทัดที่ ' + (k + 1) + ': จำนวนต้องเป็นจำนวนเต็มมากกว่า 0');
    }

    var price = (it.price === '' || it.price === null || it.price === undefined)
      ? null : Number(it.price);
    if (price !== null && !(price >= 0)) {
      throw new Error('บรรทัดที่ ' + (k + 1) + ': ราคาขายจริงไม่ถูกต้อง');
    }

    if (free) {
      var nm = String(it.name || '').trim();
      if (!nm) throw new Error('บรรทัดที่ ' + (k + 1) + ': พิมพ์ชื่อสินค้าเองแล้ว แต่ยังไม่ได้ใส่ชื่อ');
      if (price === null) {
        throw new Error('บรรทัดที่ ' + (k + 1) + ' (' + nm + '): สินค้าที่พิมพ์ชื่อเอง ' +
          'ต้องใส่ราคาขายด้วย เพราะไม่มีราคามาตรฐานในฐานสินค้าให้ดึง');
      }
      var cost = (it.cost === '' || it.cost === null || it.cost === undefined)
        ? null : Number(it.cost);
      if (cost !== null && !(cost >= 0)) {
        throw new Error('บรรทัดที่ ' + (k + 1) + ' (' + nm + '): ต้นทุนไม่ถูกต้อง');
      }

      /* ลงฐานสินค้าให้เสมอ ไม่ว่าจะกรอกต้นทุนหรือไม่
         พร้อมลงรับเข้าเท่าจำนวนที่ขาย สต๊อกจึงสุทธิเป็นศูนย์ ไม่ติดลบ

         ของเดิม: ไม่กรอกต้นทุน = ไม่ลงฐานสินค้า แล้วเขียนชื่อลงช่องรหัสแทน
         ยอดเงินถูกก็จริง แต่ช่องชื่อสินค้าในชีทเป็นสูตร VLOOKUP หารหัสในฐานสินค้า
         หาไม่เจอจึงขึ้นว่า "ไม่พบ SKU" แล้วคำนั้นไปพิมพ์บนใบกำกับภาษีที่ส่งลูกค้า
         (เกิดขึ้นจริงกับใบ ONIV26-00245) ชื่อสินค้าบนใบภาษีผิดคือใบใช้ไม่ได้ทั้งใบ

         ไม่กรอกต้นทุนก็ยังลงได้ แค่เว้นช่องต้นทุนไว้ ชีทมีช่องเตือน
         "ยังไม่มีต้นทุน" ให้อยู่แล้ว ซึ่งบอกเรื่องนี้ได้ตรงกว่าและไม่ทำใบเสีย

         ชื่อซ้ำกับที่เคยขายไปแล้วให้ใช้รหัสเดิม ไม่สร้างรหัสใหม่ทุกครั้ง
         (ต้นทุนต่างกันถือเป็นคนละตัว เพราะช่องต้นทุนในฐานสินค้าคือตัวที่สูตร
          ดึงไปคิดกำไรของทุกใบที่ใช้รหัสนั้น ทับแล้วกำไรใบเก่าเปลี่ยนตามเงียบ ๆ) */
      var hit = findFreeProduct_(plist, nm, cost);
      if (hit) {
        sku = hit.sku;
      } else {
        sku = 'SKU-X' + pad3_(freeSeq++);
        newProds.push({ sku: sku, name: nm, cost: cost, price: price });
        plist.push({ sku: sku, name: nm, price: price, cost: cost, row: 0 });
      }
      prod = { sku: sku, name: nm, price: price };
      recvRows.push({ sku: sku, name: nm, qty: qty, cost: cost });
    } else {
      sku = String(it.sku || '').trim();
      prod = prods[sku];
      if (!prod) throw new Error('บรรทัดที่ ' + (k + 1) + ': ไม่พบ SKU "' + sku + '" ในฐานสินค้า');
    }

    subtotal += round2_(qty * (price === null ? prod.price : price));

    var lineNo = k + 1;
    /* เก็บบรรทัดสินค้าก่อนเรื่องล็อต — ยอดขายของใบไม่ได้ขึ้นกับว่าตัดล็อตหรือไม่
       ของเดิมบรรทัดนี้อยู่ท้ายสุด พอมีทางลัดข้ามเรื่องล็อต มันจะถูกข้ามไปด้วย
       แล้วได้ออเดอร์ที่ไม่มีรายการสินค้าสักบรรทัด โดยไม่มีอะไรฟ้อง */
    items.push({ lineNo: lineNo, sku: sku, qty: qty, price: price, std: prod.price });

    /* ใบที่สั่งมาว่า "ไม่ตัดสต๊อก" — ข้ามเรื่องล็อตทั้งหมด ไม่จอง ไม่เช็คของพอ
       ไม่เช็ควันหมดอายุ เพราะของใบนี้ไม่ได้ออกจากชั้นเพราะใบนี้

       มีไว้สำหรับออเดอร์ Shopee ที่ลูกค้าติ๊กขอใบกำกับภาษี — ใบพวกนั้น
       เจ้าของร้านลงของเองอีกทางหนึ่งอยู่แล้ว ถ้านำเข้าแล้วตัดอีกจะตัดซ้ำสองรอบ
       (เจ้าของร้านสั่งเอง 7 ต.ค. 69 จากคอลัมน์ "ผู้ซื้อร้องขอใบกำกับภาษี" ในไฟล์ Shopee)

       ยอดขายกับกำไรยังลงครบเหมือนเดิม ต่างกันแค่ไม่มีบรรทัดในชีท ตัดล็อต */
    if (noStock) { continue; }

    var pool = (lotsBySku[sku] || []).map(function (l) {
      return { row: l.row, lotNo: l.lotNo, exp: l.exp, recv: l.recv, remain: l.remain - (used[l.row] || 0) };
    });
    /* สูตรชีทพังต้องบอกตรง ๆ ก่อนจะไปสรุปว่าของไม่พอ — ไม่งั้นข้อความที่คนอ่านคือคำโกหก */
    var sick = (lotsBySku[sku] || []).filter(function (l) { return l.broken });
    if (sick.length) {
      throw new Error('บรรทัดที่ ' + lineNo + ' (' + sku + ' — ' + prod.name + '): ' +
        'ช่อง "คงเหลือ" ของชีท ' + SH.lot.name + ' แถว ' +
        sick.map(function (l) { return l.row }).slice(0, 5).join(', ') +
        ' ไม่มีตัวเลข แปลว่าสูตรในชีทเสีย ไม่ใช่ของหมด ' +
        '— ยังไม่บันทึกออเดอร์นี้ ให้สั่งฟังก์ชัน checkSheets แล้ว setup ใน Apps Script ก่อน');
    }

    var pick = fefoPick(pool, qty);
    if (!pick.ok) {
      if (pick.reason === 'short') {
        throw new Error('บรรทัดที่ ' + lineNo + ' (' + sku + ' — ' + prod.name + '): ' +
          'ล็อตมีของไม่พอ สั่ง ' + qty + ' แต่ในล็อตเหลือรวม ' + pick.have + ' ชิ้น ' +
          '— ให้บันทึกล็อตที่รับเข้ามาใหม่ก่อน หรือแก้จำนวนในออเดอร์');
      }
      throw new Error('บรรทัดที่ ' + lineNo + ' (' + sku + '): จำนวนไม่ถูกต้อง');
    }

    var expired = fefoExpired(pick.picks, pool);
    if (expired.length) {
      var names = expired.map(function (e) { return e.lotNo; }).join(', ');
      /* ข้อความเดิมบอกทางแก้ทางเดียว คือตัดของทิ้งที่ชีทรับเข้า ซึ่งถูกเฉพาะตอนที่
         ของหมดอายุจริง · แต่สินค้าหลายตัวในร้านไม่มีวันหมดอายุเลย (เคมีบางตัว
         และเครื่องมือ) พอมีใครเผลอใส่วันไว้ ของเต็มชั้นก็ขายไม่ได้ทั้งล็อต
         แล้วข้อความก็ชี้ไปทางที่ทำให้ของหายจากระบบไปอีก (SKU-Chem-0039 ล็อต I101126)
         ต้องบอกทั้งสองทาง และบอกให้ชัดว่าทางไหนใช้เมื่อไร */
      throw new Error('บรรทัดที่ ' + lineNo + ' (' + sku + '): ล็อต ' + names +
        ' หมดอายุแล้ว ระบบไม่ตัดขายให้' +
        '\n• ถ้าสินค้าตัวนี้ไม่มีวันหมดอายุจริง ๆ — สั่ง noExpiryLot เพื่อลบวันหมดอายุของล็อตนี้ทิ้ง' +
        '\n• ถ้าของหมดอายุจริง — ให้ปรับลดล็อตนั้นออกที่ชีท ' + SH.recv.name + ' ก่อน');
    }

    for (var q = 0; q < pick.picks.length; q++) {
      var pk = pick.picks[q];
      used[pk.row] = (used[pk.row] || 0) + pk.take;
      cuts.push({ lineNo: lineNo, sku: sku, lotNo: pk.lotNo, qty: pk.take });
    }
    if (pick.tracked) {
      lotNote.push(sku + ': ' + pick.picks.map(function (x) { return x.lotNo + ' x' + x.take; }).join(', '));
    }
  }

  var date = parseDate_(p.date);
  var channel = pickFrom_(p.channel, lists.channel, 'ช่องทางขาย');
  var carrier = pickCarrier_(p.carrier, lists.carrier);
  var status = pickFrom_(p.status || lists.status[0], lists.status, 'สถานะออเดอร์');
  var vat = p.vat ? 'รับ VAT' : 'ไม่รับ VAT';

  return {
    date: date, channel: channel, cust: cust,
    tel: String(p.tel || '').trim(),
    addr: String(p.addr || '').trim(),
    /* ไม่บล็อกถ้าเลขไม่ครบ 13 หลัก เพราะลูกค้าบุคคลธรรมดาไม่มีเลขนี้
       และคนคีย์อาจรู้แค่บางส่วนตอนรับออเดอร์ หน้าจอเตือนให้แล้วตอนพิมพ์
       แต่ต้องเก็บเฉพาะตัวเลข ขีดกับเว้นวรรคที่ลูกค้าพิมพ์มาไม่ใช่ส่วนหนึ่งของเลข */
    email: String(p.email || '').trim().slice(0, 120),
    taxId: String(p.taxId || '').replace(/[^\d]/g, '').slice(0, 13),
    carrier: carrier, track: String(p.track || '').trim(),
    vat: vat,
    discount: numOr0_(p.discount), ship: numOr0_(p.ship),
    /* ช่องพนักงานเก็บ "ชื่อคนคีย์" ที่เลือกจากหน้าจอ เพราะทั้งร้านใช้บัญชี Google เดียวกัน
       ถ้าไม่ได้เลือกก็ใช้อีเมลไปก่อน และไม่ว่าทางไหน Log ยังบันทึกอีเมลจริงไว้เสมอ */
    status: status, staff: String(p.by || '').trim().slice(0, 40) || email,
    /* ใบที่ไม่ตัดสต๊อกต้องอ่านออกจากในชีทเองได้ว่าทำไมของไม่หาย
       ไม่งั้นวันหนึ่งมีคนกระทบยอดแล้วเจอใบขายที่ไม่มีบรรทัดตัดล็อต แล้วหาสาเหตุไม่เจอ */
    note: [String(p.note || '').trim(), noStock ? '(ไม่ตัดสต๊อก)' : '']
      .filter(function (x) { return x }).join(' '),
    noStock: noStock,
    /* เงินที่แพลตฟอร์มหักไปก่อนโอนเข้าร้าน กับค่าส่งที่ร้านออกเอง
       เก็บแยกจากยอดขาย เพราะเป็นรายจ่าย ไม่ใช่ส่วนลดที่ให้ลูกค้า
       เอาไปลดยอดขายเมื่อไร ใบกำกับภาษีกับภาษีขายจะต่ำกว่าความจริงทันที */
    fee: numOr0_(p.fee), shipCost: numOr0_(p.shipCost),
    items: items, cuts: cuts,
    newProds: newProds, recvRows: recvRows,
    recvType: recvRows.length ? pickRecvType_(lists.recvType) : '',
    subtotal: round2_(subtotal),
    lotNote: lotNote
  };
}

/* ---------------------------------------------- สินค้าซื้อมาขายไปที่พิมพ์ชื่อเอง */

var FREE_GROUP = 'ซื้อมาขายไป';

function pad3_(n) { return ('00' + n).slice(-3); }

/**
 * ประเภทของแถว รับเข้า สำหรับของซื้อมาขายไป
 *
 * ช่องนี้มี data validation ผูกกับรายการในชีท ตั้งค่า ถ้าเขียนคำที่ไม่อยู่ในรายการ
 * ชีทจะขึ้นสามเหลี่ยมเตือนทุกแถว จึงเลือกจากรายการจริงเสมอ ไม่ฮาร์ดโค้ด
 */
function pickRecvType_(list) {
  list = list || [];
  for (var i = 0; i < list.length; i++) if (list[i].indexOf('ซื้อ') > -1) return list[i];
  return list.length ? list[0] : 'ซื้อเข้า';
}

/**
 * ชื่อสินค้าที่จะพิมพ์ลงบนใบ
 *
 * ช่องชื่อสินค้าในชีทเป็นสูตร VLOOKUP หารหัสในฐานสินค้า หาไม่เจอจะได้คำว่า
 * "ไม่พบ SKU" กลับมา — และคำนั้นเคยไปพิมพ์บนใบกำกับภาษีที่ส่งลูกค้าจริง
 * (ONIV26-00245) ชื่อสินค้าบนใบภาษีผิด = ใบใช้ไม่ได้ทั้งใบ
 *
 * ออเดอร์ที่คีย์หลังจากนี้ไม่เกิดอีกแล้ว เพราะของที่พิมพ์ชื่อเองถูกลงฐานสินค้าให้เสมอ
 * แต่แถวที่คีย์ไปแล้วยังอยู่ในชีท และต้องพิมพ์ซ้ำได้ถูกต้อง — แถวพวกนั้นเก็บชื่อจริง
 * ไว้ในช่องรหัสสินค้า จึงหยิบจากตรงนั้นมาแทน ดีกว่าพิมพ์คำว่า "ไม่พบ SKU" ออกไป
 */
function itemName_(nameCell, skuCell) {
  if (!lookupFailed_(nameCell)) return String(nameCell).trim();
  var sku = String(skuCell == null ? '' : skuCell).trim();
  return sku || String(nameCell == null ? '' : nameCell).trim();
}

/** ช่องชื่อสินค้าของชีทไม่ได้ให้ชื่อกลับมา — ว่าง · "ไม่พบ SKU" · #N/A #REF! */
function lookupFailed_(nameCell) {
  var nm = String(nameCell == null ? '' : nameCell).trim();
  return !nm || nm.indexOf('ไม่พบ') === 0 || nm.charAt(0) === '#';
}

/**
 * หน้าตาเป็น "รหัสสินค้า" ไม่ใช่ "ชื่อสินค้า"
 *
 * รหัสในระบบนี้เป็นตัวอักษรกับตัวเลขคั่นด้วยขีด ไม่มีเว้นวรรค — SKU-141 · SKU-X020 ·
 * SKU-Chem-102 · CHEM-001  ส่วนชื่อจริงของสินค้ามีเว้นวรรคและเครื่องหมายเสมอ
 * เช่น "Single Flute Endmill 1F / 2.0*22*3.175*45L(1pcs)"
 */
function looksLikeSkuCode_(s) {
  var t = String(s == null ? '' : s).trim();
  return t.length <= 24 && /^[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)+$/.test(t);
}

/**
 * ชื่อสินค้าบรรทัดนี้ใช้พิมพ์ลงใบให้ลูกค้าได้หรือยัง
 *
 * ตัวสำรองใน itemName_() มีไว้สำหรับแถวรุ่นเก่า ที่ "ชื่อจริง" ถูกเขียนไว้ในช่องรหัส
 * ตอนนั้นการหยิบช่องรหัสมาพิมพ์จึงได้ชื่อจริง — สมมุติฐานนั้นใช้ไม่ได้อีกแล้ว
 * เพราะของซื้อมาขายไปเดี๋ยวนี้ได้รหัสจริง (SKU-X020) ลงฐานสินค้าให้เสมอ
 * พอสูตรหาชื่อไม่เจอ ตัวสำรองจึงพิมพ์ "SKU-X020" ลงช่องรายการของใบกำกับภาษี
 * — เกิดขึ้นจริงกับใบ ONIV26-00296 ซึ่งส่งถึงมือลูกค้าไปแล้ว
 */
function nameBroken_(nameCell, skuCell) {
  if (!lookupFailed_(nameCell)) return false;
  var sku = String(skuCell == null ? '' : skuCell).trim();
  return !sku || looksLikeSkuCode_(sku);
}

/**
 * เติมชื่อสินค้าจาก ฐานสินค้า ให้บรรทัดที่ส่งมาแต่รหัส
 *
 * ใช้กับใบเสนอราคาซึ่งไม่ได้ผูกกับออเดอร์ จึงไม่มีสูตรในชีทคอยหาชื่อให้
 */
function withProdNames_(items) {
  var need = false;
  (items || []).forEach(function (it) {
    if (it && String(it.sku || '').trim() && !String(it.name || '').trim()) need = true;
  });
  if (!need) return items || [];

  var by = {}, plist = readProducts_();
  for (var i = 0; i < plist.length; i++) by[String(plist[i].sku).trim()] = plist[i];
  return (items || []).map(function (it) {
    var sku = String((it && it.sku) || '').trim();
    if (!sku || String((it && it.name) || '').trim()) return it;
    var hit = by[sku];
    if (!hit) return it;
    var copy = {};
    for (var k in it) copy[k] = it[k];
    copy.name = hit.name;
    return copy;
  });
}

/**
 * กันไม่ให้รหัสสินค้าไปพิมพ์แทนชื่อสินค้าบนใบที่ส่งลูกค้า
 *
 * ประมวลรัษฎากร ม.86/4(5) บังคับว่าใบกำกับภาษีต้องมี "ชื่อ ชนิด ประเภท ปริมาณ"
 * ของสินค้า รหัสภายในร้านอย่างเดียวไม่ใช่ชื่อสินค้า ใบแบบนั้นลูกค้าเอาไปใช้ไม่ได้
 * และร้านต้องออกใหม่ทั้งใบ — หยุดตั้งแต่ก่อนออกเลขใบ ถูกกว่าตามแก้ทีหลังมาก
 */
function assertDocNames_(items) {
  var bad = [];
  (items || []).forEach(function (it, i) {
    var nm = String((it && it.name) || '').trim();
    var sku = String((it && it.sku) || '').trim();
    var broken = (it && it.nameOk === false) || lookupFailed_(nm) ||
      (sku && nm === sku && looksLikeSkuCode_(sku));
    if (broken) bad.push('บรรทัดที่ ' + (i + 1) + ' (' + (nm || sku || '—') + ')');
  });
  if (!bad.length) return;
  throw new Error('ใบนี้ยังพิมพ์ให้ไม่ได้ เพราะ ' + bad.join(' · ') +
    ' ไม่มีชื่อสินค้า มีแต่รหัส\n' +
    'ใบกำกับภาษีต้องระบุชื่อ ชนิด ประเภทของสินค้า (ประมวลรัษฎากร ม.86/4) ' +
    'รหัสภายในร้านอย่างเดียวใช้ไม่ได้ ลูกค้าเอาไปใช้ไม่ได้และต้องออกใบใหม่ทั้งใบ\n' +
    'สาเหตุที่เจอบ่อย: สินค้าตัวนี้เพิ่งถูกเพิ่มเข้าชีท ' + SH.prod.name +
    ' ที่แถวล่าง ๆ แต่สูตรชื่อสินค้าในชีท ' + SH.item.name + ' มองไปไม่ถึงแถวนั้น ' +
    '— สั่งฟังก์ชัน checkProductLinks ดูก่อน แล้วสั่ง fixProductLinks หนึ่งครั้ง');
}

/** เลขรหัสถัดไปของชุด SKU-X — ดูจากที่มีอยู่จริง ไม่ใช่นับจำนวนแถว */
function nextFreeSeq_(plist) {
  var max = 0;
  for (var i = 0; i < plist.length; i++) {
    var m = /^SKU-X(\d+)$/.exec(String(plist[i].sku || ''));
    if (m) { var n = Number(m[1]); if (n > max) max = n; }
  }
  return max + 1;
}

/**
 * เคยขายของชื่อนี้ที่ต้นทุนเท่านี้ไปแล้วหรือยัง
 *
 * ต้องตรงทั้งชื่อและต้นทุน ไม่ใช่ชื่ออย่างเดียว เพราะช่องต้นทุนใน ฐานสินค้า
 * เป็นตัวที่สูตรของ ออเดอร์_รายการ ดึงไปคิดกำไรของ "ทุกใบ" ที่ใช้รหัสนั้น
 * ถ้าของชื่อเดิมรอบนี้ซื้อมาแพงขึ้นแล้วไปทับต้นทุนของแถวเดิม
 * กำไรของออเดอร์เก่าที่ปิดไปแล้วจะเปลี่ยนตามไปด้วยโดยไม่มีใครรู้
 * ต้นทุนคนละราคาจึงแยกเป็นคนละรหัส แล้วไม่ต้องแก้แถวเดิมเลยสักครั้ง
 */
function findFreeProduct_(plist, name, cost) {
  var key = String(name).trim().toLowerCase();
  for (var i = 0; i < plist.length; i++) {
    if (!/^SKU-X\d+$/.test(String(plist[i].sku || ''))) continue;
    if (String(plist[i].name || '').trim().toLowerCase() !== key) continue;
    /* ต้นทุนว่างกับต้นทุน 0 ไม่ใช่เรื่องเดียวกัน
       ว่าง = ยังไม่รู้ต้นทุน · 0 = รู้ว่าไม่มีต้นทุน (ของแถม ของตัวอย่าง)
       ถ้าตีรวมกัน ของที่ยังไม่รู้ต้นทุนจะไปเกาะรหัสของที่ต้นทุนศูนย์
       แล้วกำไรของใบเก่าจะเปลี่ยนตามโดยไม่มีใครรู้ */
    var have = plist[i].cost;
    var blankHave = (have === '' || have === null || have === undefined);
    var blankWant = (cost === null);
    if (blankHave !== blankWant) continue;
    if (!blankWant && Math.abs(Number(have) - Number(cost)) > 0.005) continue;
    return plist[i];
  }
  return null;
}

/** เขียนจริง — เรียกได้เฉพาะตอนถือ lock อยู่ */
function commitOrder_(plan) {
  var written = { head: 0, item: [], cut: [], prod: [], recv: [] };

  /* สินค้าซื้อมาขายไปที่พิมพ์ชื่อเอง — ลงฐานสินค้าก่อน แล้วลงรับเข้าเท่าที่ขาย
     สต๊อกจึงสุทธิเป็นศูนย์แทนที่จะติดลบ และต้นทุนกำไรของใบนี้คำนวณได้จริง */
  if (plan.newProds.length) {
    var stockLimit = formulaLimit_('stock');
    var pRows = nextRows_('prod', SH.prod.IN.sku, plan.newProds.length);
    /* บอกวิธีแก้ที่กดได้ ไม่ใช่บอกให้ไปลากสูตรเองในชีท
       การแก้แถวด้วยมือในชีทนี้เคยทำให้สูตรของ สต๊อกคงเหลือ พังเป็น #REF! ไป 38 แถว */
    if (!pRows.length) {
      /* ลำดับสำคัญ: growProducts ขยาย ฐานสินค้า ได้ไม่เกินความยาวของ สต๊อกคงเหลือ
         ถ้าสองชีทยาวเท่ากันอยู่แล้ว ต้องต่อชีทสต๊อกก่อน ไม่งั้นสั่งกี่รอบก็เด้งกลับที่เดิม */
      var pLim2 = formulaLimit_('prod');
      throw new Error('ชีท ' + SH.prod.name + ' เหลือที่ว่างไม่พอ ' +
        plan.newProds.length + ' รายการ (สูตรมีถึงแถว ' + pLim2 + ')\n' +
        'แก้ได้โดยสั่งฟังก์ชันพวกนี้ที่หน้าแก้ไขสคริปต์ อย่างละหนึ่งครั้งตามลำดับ: ' +
        (stockLimit > pLim2 ? '' : 'growStock · ') + 'growProducts · fixProductLinks\n' +
        'แล้วกลับมากดบันทึกใหม่ — ข้อมูลในฟอร์มยังอยู่ครบ');
    }
    for (var a = 0; a < pRows.length; a++) {
      /* สต๊อกคงเหลือ ผูกกับ ฐานสินค้า แบบแถวต่อแถว ถ้าเลยแถวสุดท้ายที่มีสูตร
         สินค้าตัวใหม่จะไม่มียอดคงเหลือ และไม่มีอะไรฟ้อง — กันไว้ตรงนี้ */
      if (pRows[a] > stockLimit) {
        throw new Error('ชีท ' + SH.stock.name + ' มีสูตรถึงแถว ' + stockLimit +
          ' แต่สินค้าใหม่จะลงแถว ' + pRows[a] + ' — สินค้าตัวใหม่จะไม่มียอดคงเหลือ\n' +
          /* เดิมบอกให้สั่ง repairStockSheet ซึ่งซ่อมสูตรในช่วงเดิม ไม่ได้ต่อแถวให้ */
          'แก้ได้โดยสั่งฟังก์ชัน growStock หนึ่งครั้ง แล้วกลับมากดบันทึกใหม่');
      }
      var np = plan.newProds[a];
      writeRow_('prod', pRows[a], {
        sku: np.sku, group: FREE_GROUP, name: np.name, perPack: 1, unit: 'ชิ้น',
        cost: np.cost, price: np.price, opening: 0, reorder: 0
      });
      written.prod.push(pRows[a]);
    }
  }

  if (plan.recvRows.length) {
    var rRows = nextRows_('recv', SH.recv.IN.sku, plan.recvRows.length);
    if (!rRows.length) throw new Error('ชีท ' + SH.recv.name + ' เหลือที่ว่างไม่พอ ' +
      plan.recvRows.length + ' บรรทัด (สูตรมีถึงแถว ' + formulaLimit_('recv') + ') — ต้องลากสูตรลงเพิ่มก่อน');
    for (var b = 0; b < rRows.length; b++) {
      var rv = plan.recvRows[b];
      writeRow_('recv', rRows[b], {
        date: plan.date, doc: plan.no, type: plan.recvType, ref: FREE_GROUP,
        sku: rv.sku, qty: rv.qty, cost: rv.cost, staff: plan.staff,
        note: 'ซื้อมาขายไปตามออเดอร์ ' + plan.no
      });
      written.recv.push(rRows[b]);
    }
  }

  /* ตอนแก้รายการของใบเดิม หัวบิลมีอยู่แล้วและต้องไม่ถูกแตะ
     เลขออเดอร์ ลูกค้า วันที่ เลขพัสดุ ค่าส่ง ส่วนลด ยังเป็นของเดิมทั้งหมด */
  if (!plan.skipHead) {
    var hRow = nextRow_('head', SH.head.IN.no);
    /* "ต้องลากสูตรลงเพิ่มก่อน" เป็นงานที่ต้องไปทำในชีทด้วยมือ ซึ่งบนมือถือทำไม่ได้
       และการแทรกแถวผิดที่ทำให้ช่วงของสูตรรวมยอดไม่ขยายตาม — มีปุ่มให้กดปลอดภัยกว่า */
    if (!hRow) throw new Error('ชีท ' + SH.head.name + ' เต็มแล้ว ' +
      '(ที่ว่างมีถึงแถว ' + lastUsableRow_('head') + ') — สั่ง growOrders หนึ่งครั้ง ' +
      'เพื่อขยายที่ว่าง แล้วกดบันทึกใหม่ ข้อมูลในฟอร์มยังอยู่ครบ');

    writeRow_('head', hRow, {
      no: plan.no, date: plan.date, channel: plan.channel, cust: plan.cust,
      tel: plan.tel, addr: plan.addr, carrier: plan.carrier, track: plan.track,
      vat: plan.vat, discount: plan.discount, ship: plan.ship,
      status: plan.status, staff: plan.staff, note: plan.note,
      fee: plan.fee, shipCost: plan.shipCost,
      email: plan.email, taxId: plan.taxId,
      /* เวลาที่กดบันทึกจริง ระบบเขียนเอง ไม่รับจากฝั่งหน้าจอ
         ถ้ารับจากหน้าจอ เวลาจะเป็นของนาฬิกาเครื่องที่คีย์ ซึ่งเพี้ยนได้และแก้ได้ */
      keyedAt: new Date()
    });
    written.head = hRow;
  }

  var iRows = nextRows_('item', SH.item.IN.no, plan.items.length);
  if (!iRows.length) throw new Error('ชีท ' + SH.item.name + ' เหลือที่ว่างไม่พอ ' +
    plan.items.length + ' บรรทัด (ที่ว่างมีถึงแถว ' + lastUsableRow_('item') + ') — ' +
    'สั่ง growOrders หนึ่งครั้งเพื่อขยายที่ว่าง แล้วกดบันทึกใหม่');
  for (var i = 0; i < plan.items.length; i++) {
    var it = plan.items[i];
    writeRow_('item', iRows[i], {
      no: plan.no, sku: it.sku, qty: it.qty,
      price: it.price === null ? undefined : it.price
    });
    written.item.push(iRows[i]);
  }

  if (plan.cuts.length) {
    var cRows = nextRows_('cut', SH.cut.IN.no, plan.cuts.length);
    if (!cRows.length) throw new Error('ชีท ' + SH.cut.name + ' เหลือที่ว่างไม่พอ ' +
      plan.cuts.length + ' บรรทัด — ต้องลากสูตรลงเพิ่มก่อน');
    for (var j = 0; j < plan.cuts.length; j++) {
      var ct = plan.cuts[j];
      writeRow_('cut', cRows[j], {
        no: plan.no, lineNo: ct.lineNo, sku: ct.sku, lotNo: ct.lotNo,
        qty: ct.qty, date: plan.date
      });
      written.cut.push(cRows[j]);
    }
  }

  /* ขายของออกไปแล้ว ยอดคงเหลือเปลี่ยน ป้าย "สินค้าหมด" บนหน้าร้านจึงอาจเปลี่ยนตาม
     ถ้าไม่ล้างแคช ลูกค้าคนถัดไปยังเห็นว่ามีของอยู่ กดสั่งแล้วเจอ error ตอนบันทึก */
  try { shopCacheBust_(); } catch (e) {}

  return written;
}

/**
 * อ่านกลับมาดูว่าชีทคำนวณได้ตรงกับที่ตั้งใจไหม
 * จับกรณีที่สูตรในชีทถูกลบหรือถูกเขียนทับไปแล้ว — ถ้าไม่ตรงให้ถอยทั้งใบ ดีกว่าปล่อยยอดผิดค้างไว้
 */
function verifyOrder_(plan) {
  var s = sheet_('head');
  var row = 0;
  var last = formulaLimit_('head');
  var v = s.getRange(DATA_ROW, SH.head.IN.no, last - DATA_ROW + 1, 1).getValues();
  for (var i = 0; i < v.length; i++) if (String(v[i][0]) === plan.no) { row = DATA_ROW + i; break; }
  if (!row) throw new Error('บันทึกแล้วแต่หาแถวออเดอร์ ' + plan.no + ' ไม่เจอ — ยกเลิกการบันทึก');

  var got = Number(s.getRange(row, SH.head.subtotal).getValue() || 0);
  if (Math.abs(got - plan.subtotal) > 0.05) {
    throw new Error('ยอดสินค้าที่ชีทคำนวณได้ (' + got + ') ไม่ตรงกับที่ควรเป็น (' + plan.subtotal +
      ') — ระบบยกเลิกการบันทึกใบนี้แล้ว' + whyTotalOff_());
  }
  plan.net = Number(s.getRange(row, SH.head.net).getValue() || 0);
  plan.row = row;
}

/**
 * ยอดไม่ตรงเพราะอะไร และต้องกดอะไรต่อ
 *
 * ข้อความเดิมบอกแค่ "สูตรในชีทอาจถูกแก้" ซึ่งพอเจอจริงแล้วไปต่อไม่ถูก
 * ต้องไล่หากันเป็นชั่วโมงกว่าจะรู้ว่าสูตรของ ออเดอร์_รายการ หายไป 333 ช่อง
 * ครั้งนี้จึงนับให้เลยตอนนั้น แล้วบอกชื่อฟังก์ชันที่ต้องกดไปด้วย
 *
 * ห้ามพังทับ error ตัวจริง ถ้านับไม่ได้ก็คืนข้อความกลาง ๆ ไป
 */
function whyTotalOff_() {
  try {
    var hurt = [];
    ['item', 'head', 'prod'].forEach(function (k) {
      var r = scanCalc_(k);
      if (r.flat) hurt.push(SH[k].name + ' ' + r.flat + ' ช่อง');
    });
    if (hurt.length) {
      return '\n\nสาเหตุ: สูตรในชีทถูกพิมพ์ทับจนหายไป — ' + hurt.join(', ') +
        '\nวิธีแก้: เปิด Apps Script เลือกฟังก์ชัน repairOrderSheets กด เรียกใช้ ' +
        'แล้วกลับมากดบันทึกออเดอร์ใหม่ (ข้อมูลในฟอร์มยังอยู่ครบ)';
    }
    /* ไม่มีช่องไหนหายไป แปลว่าสูตรยังเป็นสูตรอยู่ แต่เนื้อในอาจถูกแก้
       ของเดิมบอกให้ไปสั่ง checkFormulas ซึ่งดูแค่แถวต้นแบบกับช่องที่ไม่ใช่สูตร
       พอสองอย่างนั้นปกติดี เจ้าของร้านก็เดินไปสุดทางแล้วไม่เจออะไรเลย
       จึงไล่หาแถวที่สูตรผิดรูปมาบอกตรงนี้เลย จะได้ไม่ต้องไปหาเองอีกรอบ */
    var odd = [];
    ['head', 'item'].forEach(function (k) {
      var o = oddScan_(k);
      if (o && o.odd) odd.push(SH[k].name + ' ' + o.odd + ' ช่อง');
    });
    if (odd.length) {
      return '\n\nสาเหตุ: สูตรยังเป็นสูตรอยู่ แต่บางแถวหน้าตาไม่เหมือนแถวอื่น — ' +
        odd.join(', ') +
        '\nวิธีแก้: สั่ง oddFormulas เพื่อดูว่าแถวไหนเพี้ยน ' +
        'ถ้าเพี้ยนจริงสั่ง fixOddFormulasNow แล้วกลับมากดบันทึกใหม่';
    }
    return '\n\nสูตรของชีทยังครบดี และทุกแถวหน้าตาเหมือนกันหมด ' +
      'ยอดที่ไม่ตรงจึงน่าจะมาจากข้อมูลในช่องกรอก ไม่ใช่สูตร — ' +
      'ที่เจอบ่อยคือมีเลขออเดอร์ซ้ำกันสองแถว สูตรเลยรวมของสองใบมากองที่ใบเดียว ' +
      'ลองค้นเลขใบนี้ในชีท ' + SH.head.name + ' ดูว่าเจอกี่แถว';
  } catch (e) {
    return '\n\nสูตรในชีทอาจถูกแก้ ให้เปิด Apps Script สั่ง oddFormulas ดูก่อน';
  }
}

/** ล้างเฉพาะแถวที่เพิ่งเขียน และล้างเฉพาะช่องกรอก สูตรของแถวนั้นยังอยู่ครบ */
function rollback_(written) {
  try {
    for (var i = written.cut.length - 1; i >= 0; i--) clearRow_('cut', written.cut[i]);
    for (var j = written.item.length - 1; j >= 0; j--) clearRow_('item', written.item[j]);
    if (written.head) clearRow_('head', written.head);
    var rv = written.recv || [], pd = written.prod || [];
    for (var m = rv.length - 1; m >= 0; m--) clearRow_('recv', rv[m]);
    for (var n = pd.length - 1; n >= 0; n--) clearRow_('prod', pd[n]);
    SpreadsheetApp.flush();
  } catch (e) {
    Logger.log('ถอยกลับไม่สำเร็จ: ' + e.message + ' ' + JSON.stringify(written));
  }
}

/** จองเลขออเดอร์ — เรียกได้เฉพาะตอนถือ lock อยู่ */
function reserveOrderNo_() {
  return peekNextOrderNo_();
}

function writeLog_(staff, type, sheetName, ref, field, before, after, why) {
  var row = nextRow_('log', SH.log.IN.at);
  if (!row) return;
  writeRow_('log', row, {
    at: new Date(), staff: staff, type: type, sheet: sheetName, ref: ref,
    field: field, before: before, after: after, why: why
  });
}

/* ------------------------------------------------------------------- helpers */

/**
 * ปัดเป็นทศนิยมสองตำแหน่งแบบเงิน
 *
 * Math.round(n * 100) / 100 ตรง ๆ ใช้กับเงินไม่ได้ เพราะเลขทศนิยมฐานสองเก็บ 9.995
 * ไว้ต่ำกว่าความจริงนิดหนึ่ง 9.995 * 100 จึงได้ 999.4999... แล้วปัดลงเป็น 9.99
 * บนใบกำกับภาษีคือสตางค์หายไปหนึ่งสตางค์ และทำให้ ฐานภาษี + ภาษี ไม่เท่ายอดรวม
 * แปลงผ่านสัญกรณ์ยกกำลังก่อน 9.995 จึงกลายเป็น 999.5 เป๊ะ แล้วค่อยปัด
 */
function round2_(n) {
  var v = Number(n);
  if (!isFinite(v)) return 0;
  var sign = v < 0 ? -1 : 1, a = Math.abs(v), s = String(a);
  if (s.indexOf('e') >= 0 || s.indexOf('E') >= 0) return sign * (Math.round(a * 100) / 100);
  var r = String(Math.round(Number(s + 'e2')));
  if (r.indexOf('e') >= 0 || r.indexOf('E') >= 0) return sign * a;
  return sign * Number(r + 'e-2');
}

function numOr0_(v) {
  var n = Number(v);
  return isNaN(n) ? 0 : n;
}

/**
 * แปลง 2026-09-01 เป็นวันที่ของชีท
 *
 * new Date(ปี, เดือน, วัน) สร้างเที่ยงคืนตาม "เขตเวลาของสคริปต์"
 * แต่ชีทแสดงผลตาม "เขตเวลาของสเปรดชีต" ถ้าสองอันตั้งไว้ไม่ตรงกัน
 * วันที่จะเลื่อนไปหนึ่งวันทันที — ของจริงเจอมาแล้ว คีย์วันที่ 1 ก.ย. แต่ชีทลง 31 ส.ค. 10:00
 * จึงสร้างเป็นเที่ยงวันตามเขตเวลาของสเปรดชีตแทน ห่างจากเส้นวันทั้งสองฝั่ง 12 ชั่วโมง
 * ต่อให้เขตเวลาเพี้ยนไปบ้างก็ยังตกอยู่ในวันเดิม
 */
function parseDate_(s) {
  if (s instanceof Date) return s;
  var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return new Date();
  try {
    return Utilities.parseDate(m[1] + '-' + m[2] + '-' + m[3] + ' 12:00:00',
      ss_().getSpreadsheetTimeZone(), 'yyyy-MM-dd HH:mm:ss');
  } catch (e) {
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
  }
}

/** ค่าที่ส่งมาต้องเป็นหนึ่งในตัวเลือกของชีท ตั้งค่า ไม่งั้น dropdown กับสูตรจะเพี้ยน */
/**
 * ช่องทางจัดส่ง — เว้นว่างได้ ต่างจากช่องอื่นที่ต้องเลือกเสมอ
 *
 * "ไม่รู้ว่าใครส่ง" เป็นคำตอบที่ถูกต้องได้จริงสำหรับช่องนี้ ออเดอร์ Shopee
 * แพลตฟอร์มเรียกขนส่งเอง ร้านไม่ได้เลือก และชื่อขนส่งที่ Shopee ส่งมาก็มัก
 * ไม่ใช่ชื่อที่ร้านใช้ ถ้าเติมขนส่งตัวแรกในรายการให้ = เขียนข้อมูลที่ไม่จริง
 * ลงชีท แล้วใบปะหน้ากับข้อความแจ้งเลขพัสดุจะบอกขนส่งผิดตามไปทั้งใบ
 * เว้นว่างไว้แล้วบอกไม่ได้ ยังดีกว่าบอกผิด
 */
function pickCarrier_(v, list) {
  var x = String(v || '').trim();
  if (!x) return '';
  return pickFrom_(x, list, 'ช่องทางจัดส่ง');
}

function pickFrom_(v, list, label) {
  var x = String(v || '').trim();
  if (!x) return list[0] || '';
  for (var i = 0; i < list.length; i++) if (list[i] === x) return x;
  throw new Error(label + ' "' + x + '" ไม่มีในตัวเลือกของชีท ตั้งค่า — ' +
    'ที่มีคือ ' + list.join(' / '));
}

/* ------------------------------------------------------- รับของเข้าสต๊อก */

/**
 * รับของเข้า — ลงชีท รับเข้า และ ล็อตสินค้า พร้อมกันในครั้งเดียว
 *
 * ทำไมต้องเป็นคำสั่งเดียว ไม่ใช่ให้เปิดชีทลงเองสองที่:
 * เคมีที่คุมล็อตต้องมีทั้งสองแถวเสมอ ขาดอันใดอันหนึ่งคือพัง และพังแบบเงียบ ๆ ด้วย
 *   ลงแต่ล็อต    → ยอดคงเหลือยังเป็นศูนย์ ทั้งที่ล็อตบอกว่ามีของ
 *   ลงแต่รับเข้า → สต๊อกเพิ่มแต่ขายไม่ได้ เพราะไม่มีล็อตให้ FEFO ตัด
 * เจ้าของร้านเจอกับตัวมาแล้ว 7 ก.ย. 69 (IPA 1000ml ขายไม่ได้เพราะล็อตเหลือ 0)
 *
 * จำนวนสองชีทมาจากตัวเลขเดียวกันเสมอ จึงไม่มีทางกรอกไม่ตรงกัน
 * ล้มกลางทางเมื่อไร แถวที่เพิ่งเขียนถูกล้างทิ้งทั้งคู่ ไม่ทิ้งของครึ่งใบไว้ในชีท
 */
function receiveStock(payload) {
  var email = requireStaff_();
  var p = payload || {};

  var clientKey = String(p.clientKey || '').trim();
  if (!clientKey) throw new Error('คำขอไม่มี clientKey — ระบบกันบันทึกซ้ำไม่ได้ ไม่บันทึกให้');

  var props = PropertiesService.getScriptProperties();
  var done = props.getProperty('rs_' + clientKey);
  if (done) return jsonSafe_(JSON.parse(done));

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    throw new Error('มีคนกำลังบันทึกอยู่ ลองกดใหม่อีกครั้งใน 2-3 วินาที');
  }

  var written = { recv: 0, lot: 0, prod: 0 };
  try {
    done = props.getProperty('rs_' + clientKey);
    if (done) return jsonSafe_(JSON.parse(done));

    var plan = planReceive_(p, email);

    /* สินค้าใหม่ต้องลงฐานสินค้าก่อนเพื่อนเสมอ ไม่งั้นแถวรับเข้าจะอ้างรหัสที่ไม่มีจริง
       และสูตร สต๊อกคงเหลือ จะไม่มีแถวให้เกาะ ของก็หายเข้าไปในชีทเฉย ๆ */
    if (plan.fresh) {
      var pRow = nextRow_('prod', SH.prod.IN.sku);
      if (!pRow) {
        /* growProducts ขยาย ฐานสินค้า ได้ไม่เกินความยาวของ สต๊อกคงเหลือ
           พอสองชีทยาวเท่ากัน สั่ง growProducts เฉย ๆ จะเด้งกลับมาที่เดิมทุกรอบ
           ข้อความที่บอกชื่อฟังก์ชันผิดจังหวะ ทำให้คนวนสั่งอยู่อย่างนั้นโดยไม่รู้ว่าติดอะไร
           — เกิดขึ้นจริง 14 ธ.ค. 69 เสียเวลาไปหลายรอบกว่าจะรู้ว่าต้องต่อชีทสต๊อกก่อน */
        var pLim = formulaLimit_('prod');
        var sLim = formulaLimit_('stock');
        throw new Error('ชีท ' + SH.prod.name + ' เต็มแล้ว (สูตรมีถึงแถว ' + pLim + ')\n' +
          'แก้ได้โดยสั่งฟังก์ชันพวกนี้ที่หน้าแก้ไขสคริปต์ อย่างละหนึ่งครั้งตามลำดับ: ' +
          (sLim > pLim ? '' : 'growStock · ') + 'growProducts · fixProductLinks\n' +
          'แล้วกลับมากดบันทึกใหม่ — ข้อมูลในฟอร์มยังอยู่ครบ');
      }
      /* สต๊อกคงเหลือ ผูกกับ ฐานสินค้า แบบแถวต่อแถว เลยแถวสุดท้ายที่มีสูตรเมื่อไร
         สินค้าตัวใหม่จะไม่มียอดคงเหลือ และไม่มีอะไรฟ้อง — เคยเกิดมาแล้ว กันไว้ตรงนี้ */
      var stockLimit = formulaLimit_('stock');
      if (pRow > stockLimit) {
        throw new Error('ชีท ' + SH.stock.name + ' มีสูตรถึงแถว ' + stockLimit +
          ' แต่สินค้าใหม่จะลงแถว ' + pRow + ' — สินค้าตัวใหม่จะไม่มียอดคงเหลือ\n' +
          /* เดิมบอกให้สั่ง repairStockSheet ซึ่งซ่อมสูตรในช่วงเดิมเท่านั้น ไม่ได้ต่อแถว
             คนสั่งแล้วได้คำตอบว่า "สูตรปกติดีอยู่แล้ว" แล้วก็ตันอยู่ที่เดิม */
          'แก้ได้โดยสั่งฟังก์ชัน growStock หนึ่งครั้ง แล้วกลับมากดบันทึกใหม่');
      }
      var fields = {
        sku: plan.fresh.sku, group: plan.fresh.group, name: plan.fresh.name,
        perPack: plan.fresh.perPack, unit: plan.fresh.unit,
        cost: plan.fresh.cost, price: plan.fresh.price,
        /* ยอดยกมาเป็นศูนย์เสมอ ของก้อนนี้เข้าทางแถว รับเข้า ไม่ใช่ทางยอดยกมา
           ถ้าใส่ทั้งสองที่ ของก้อนเดียวจะถูกนับสองรอบ */
        opening: 0, reorder: ''
      };
      /* ช่อง "ขายบนเว็บ" มีเฉพาะชีทที่ผ่าน setupShopColumns มาแล้ว
         ชีทเก่าที่ยังไม่มีคอลัมน์นั้น เขียนลงไปจะพังทั้งการรับของ
         ซึ่งไม่คุ้มกันเลย — ของเข้าสต๊อกสำคัญกว่าธงหน้าร้าน

         แต่ห้ามโกหกว่าซ่อนให้แล้ว: ชีทที่ไม่มีคอลัมน์นี้ หน้าร้านอ่านได้ค่าว่าง
         ซึ่งแปลว่า "ขาย" อยู่ดี (ดู shopHidden_) ของตัวใหม่จึงขึ้นหน้าร้านจริง ๆ
         ต้องรายงานตามนั้น ไม่ใช่ตามที่ตั้งใจไว้ */
      if (sheet_('prod').getMaxColumns() >= SH.prod.IN.web) fields.web = plan.fresh.web;
      else plan.fresh.web = '';
      plan.fresh.onWeb = plan.fresh.web !== 'ไม่';
      writeRow_('prod', pRow, fields);
      written.prod = pRow;
    }

    var rRow = nextRow_('recv', SH.recv.IN.sku);
    if (!rRow) throw new Error('ชีท ' + SH.recv.name + ' เต็มแล้ว (สูตรมีถึงแถว ' +
      formulaLimit_('recv') + ') — ต้องลากสูตรลงเพิ่มก่อน');
    writeRow_('recv', rRow, {
      date: plan.date, doc: plan.doc, type: plan.type, ref: plan.ref,
      sku: plan.sku, qty: plan.qty, cost: plan.cost, staff: plan.staff, note: plan.note
    });
    written.recv = rRow;

    if (plan.lotNo) {
      var lRow = nextRow_('lot', SH.lot.IN.sku);
      if (!lRow) throw new Error('ชีท ' + SH.lot.name + ' เต็มแล้ว (สูตรมีถึงแถว ' +
        formulaLimit_('lot') + ') — ต้องลากสูตรลงเพิ่มก่อน');
      writeRow_('lot', lRow, {
        sku: plan.sku, lotNo: plan.lotNo, exp: plan.exp, recv: plan.date,
        qty: plan.qty, note: plan.note
      });
      written.lot = lRow;
    }

    SpreadsheetApp.flush();

    /* อ่านยอดกลับจากชีทที่คำนวณเสร็จแล้ว ไม่ใช่บวกเอาเองในโค้ด
       ตัวเลขที่โชว์ให้คนอ่านต้องเป็นตัวเดียวกับที่ชีทเห็น ไม่งั้นเถียงกันทีหลัง */
    var stock = readStock_();
    var lots = readLots_()[plan.sku] || [];
    var lotLeft = 0;
    for (var i = 0; i < lots.length; i++) lotLeft += lots[i].remain;

    var res = {
      ok: true, sku: plan.sku, name: plan.name, qty: plan.qty,
      lotNo: plan.lotNo, exp: p.exp || '',
      remain: stock[plan.sku] === undefined ? null : stock[plan.sku],
      lotRemain: plan.lotNo ? lotLeft : null,
      recvRow: written.recv, lotRow: written.lot,
      newProd: plan.fresh ? { sku: plan.fresh.sku, name: plan.fresh.name,
                              group: plan.fresh.group, row: written.prod,
                              onWeb: !!plan.fresh.onWeb } : null
    };

    /* สินค้าใหม่ที่ตั้งให้ขึ้นหน้าร้าน ต้องโผล่ทันที ไม่ใช่รอแคชหมดอายุห้านาที */
    if (plan.fresh && plan.fresh.onWeb) {
      try { shopCacheBust_(); } catch (e) {}
    }

    props.setProperty('rs_' + clientKey, JSON.stringify(res));
    writeLog_(email, 'รับของเข้า', SH.recv.name, plan.doc,
      plan.sku + (plan.lotNo ? ' ล็อต ' + plan.lotNo : ''), '', plan.qty,
      'รับของเข้าจากแอป โดย ' + plan.staff + ' (บัญชี ' + email + ')');
    /* สินค้าใหม่ลงเป็นคนละบรรทัดใน บันทึกการใช้งาน เพราะเป็นคนละเรื่องกับการรับของ
       วันหลังถ้าต้องไล่ว่าแถวนี้ในฐานสินค้ามาจากไหน จะเจอว่าใครสร้างเมื่อไร */
    if (plan.fresh) {
      writeLog_(email, 'เพิ่มสินค้าใหม่', SH.prod.name, plan.fresh.sku,
        'พิมพ์เองตอนรับของเข้า', '', plan.fresh.name,
        'หมวด ' + plan.fresh.group + ' · ' +
        (plan.fresh.onWeb ? 'ขึ้นหน้าร้านด้วย' : 'ยังไม่ขึ้นหน้าร้าน') +
        ' (แถว ' + written.prod + ')');
    }

    return jsonSafe_(res);
  } catch (err) {
    try {
      if (written.lot) clearRow_('lot', written.lot);
      if (written.recv) clearRow_('recv', written.recv);
      /* แถวฐานสินค้าต้องถอยด้วย ไม่งั้นเหลือสินค้าผีที่ไม่มีของสักชิ้นค้างอยู่ในระบบ
           แล้วคนก็จะเลือกมันไปคีย์ออเดอร์ได้ ทั้งที่ไม่มีของจริง */
      if (written.prod) clearRow_('prod', written.prod);
      SpreadsheetApp.flush();
    } catch (e) {
      Logger.log('ถอยกลับการรับของไม่สำเร็จ: ' + e.message + ' ' + JSON.stringify(written));
    }
    throw err;
  } finally {
    lock.releaseLock();
  }
}

/**
 * ตรวจทุกอย่างให้ครบก่อนเขียนแม้แต่แถวเดียว
 *
 * ตรวจก่อนเขียนเสมอ ไม่ใช่เขียนไปตรวจไป — ของที่เขียนลงชีทแล้วถอยกลับได้ไม่หมด
 * ทุกครั้ง (สูตรชีทอื่นอ่านไปแล้ว) จึงต้องมั่นใจก่อนว่าจะไม่ล้มกลางทาง
 */
function planReceive_(p, email) {
  var lists = cfgLists_();

  var prods = readProducts_();

  /* ของที่เพิ่งซื้อเข้ามาครั้งแรก ยังไม่มีในฐานสินค้า — พิมพ์รหัสกับชื่อเอาเองได้
     เตรียมแถวฐานสินค้าไว้ตรงนี้ แต่ยังไม่เขียน เพราะต้องตรวจให้ครบก่อนทุกอย่าง */
  var fresh = null, sku = '';
  if (p.newProd) {
    fresh = planNewProduct_(p.newProd, prods);
    sku = fresh.sku;
  } else {
    sku = String(p.sku || '').trim();
    if (!sku) throw new Error('ยังไม่ได้เลือกสินค้า');
  }

  var prod = null;
  for (var i = 0; i < prods.length; i++) if (prods[i].sku === sku) { prod = prods[i]; break; }
  if (!prod && !fresh) throw new Error('ไม่มีรหัส ' + sku + ' ในชีท ' + SH.prod.name);

  var qty = Number(p.qty);
  if (!isFinite(qty) || qty <= 0) throw new Error('จำนวนที่รับเข้าต้องมากกว่า 0');

  /* ต้นทุนเว้นว่างได้ (ของแถม ของคืน ปรับยอด) แต่ถ้าใส่มาต้องเป็นตัวเลขที่ไม่ติดลบ */
  var cost = null;
  if (p.cost !== '' && p.cost !== null && p.cost !== undefined) {
    cost = Number(p.cost);
    if (!isFinite(cost) || cost < 0) throw new Error('ต้นทุนต่อหน่วยไม่ถูกต้อง');
  }

  var type = pickFrom_(p.type, lists.recvType, 'ประเภทรับเข้า');
  var date = parseDate_(p.date) || new Date();

  var lotNo = String(p.lotNo || '').trim();
  var exp = null;
  if (lotNo) {
    exp = parseDate_(p.exp);
    if (p.exp && !exp) throw new Error('วันหมดอายุอ่านไม่ออก — ใส่แบบ 2027-09-07');
    var have = readLots_()[sku] || [];
    for (var k = 0; k < have.length; k++) {
      if (have[k].lotNo === lotNo) {
        throw new Error('เลขล็อต ' + lotNo + ' ของ ' + sku + ' มีอยู่แล้วในชีท ' +
          SH.lot.name + ' (แถว ' + have[k].row + ') — ใช้เลขล็อตซ้ำไม่ได้');
      }
    }
  } else {
    /* สินค้าที่เคยลงล็อตไว้แล้ว ถ้ารับเข้าโดยไม่ใส่ล็อต ยอดสองที่จะเริ่มไม่ตรงกันทันที
       และจะขายของล็อตใหม่ไม่ได้เลยเพราะ FEFO ไม่เห็นของก้อนนี้ */
    var known = readLots_()[sku];
    if (known && known.length) {
      throw new Error(sku + ' เป็นสินค้าที่คุมล็อต (มี ' + known.length + ' ล็อตในชีทแล้ว) ' +
        '— ต้องใส่เลขล็อตด้วย ไม่งั้นยอดสต๊อกกับยอดล็อตจะไม่ตรงกัน');
    }
  }

  /* ต้นทุนของแถวฐานสินค้าใหม่ = ต้นทุนของก้อนที่รับเข้ามานี่แหละ
     เป็นตัวเลขเดียวที่รู้จริงตอนนี้ และเป็นตัวที่สูตรกำไรจะใช้ต่อไป */
  if (fresh && fresh.cost === null) fresh.cost = cost;

  return {
    sku: sku, name: (prod ? prod.name : fresh.name), qty: qty, cost: cost,
    type: type, date: date,
    doc: String(p.doc || '').trim(), ref: String(p.ref || '').trim(),
    note: String(p.note || '').trim(),
    staff: String(p.staff || '').trim() || email,
    lotNo: lotNo, exp: exp, fresh: fresh
  };
}

/* ===========================================================================
   สินค้าใหม่ที่พิมพ์เองตอนรับของเข้า
   ===========================================================================

   ของจริง: เจ้าของร้านสั่งของเข้ามาล็อตใหม่ แล้วในดรอปดาวน์ไม่มีตัวนั้น
   เพราะยังไม่เคยขาย ก่อนหน้านี้ต้องไปเปิดชีท ฐานสินค้า พิมพ์แถวเองก่อน
   แล้วค่อยกลับมารับเข้า — ซึ่งเป็นขั้นตอนที่คนข้ามแล้วของหายเข้าระบบไม่ได้

   ที่ต้องระวังที่สุดคือ "ไปทับแถวเดิม" ช่องต้นทุนกับราคาใน ฐานสินค้า
   ถูกสูตรของ ออเดอร์_รายการ ดึงไปคิดกำไรของ "ทุกใบ" ที่ใช้รหัสนั้น
   เขียนทับรหัสเดิมหนึ่งครั้ง = กำไรของออเดอร์ที่ปิดไปแล้วเปลี่ยนตามทันที
   โดยไม่มีอะไรฟ้อง ฟังก์ชันนี้จึงสร้างได้อย่างเดียว ไม่แก้ของเดิมเลยสักช่อง   */

/** หมวดตั้งต้นของสินค้าที่พิมพ์เองตอนรับเข้า — หาเจอง่ายตอนไล่จัดหมวดทีหลัง */
var RECV_NEW_GROUP_ = 'ยังไม่จัดหมวด';

/** แยกรหัสเป็น "หัว" กับ "เลขท้าย" — SKU-141 -> {head:'SKU-', n:141, pad:3} */
function skuParts_(sku) {
  var m = /^(.*?)(\d+)$/.exec(String(sku || '').trim());
  if (!m) return null;
  return { head: m[1], n: Number(m[2]), pad: m[2].length };
}

/**
 * รหัสถัดไปของสินค้าใหม่ — เดินตามชุดของ "หมวด" ที่เลือก
 *
 * เจ้าของร้านสั่งว่าของ TOOLING กับเคมีอยากให้เรียงติดกัน ซึ่งชีทก็ทำแบบนั้นอยู่แล้ว
 * ของเครื่องมือใช้ SKU-141 SKU-143 ... ส่วนเคมีใช้ CHEM-001 ...
 * ถ้าตั้งรหัสใหม่เป็น SKU-nnn ให้ทุกตัวไม่ว่าหมวดไหน เคมีตัวใหม่จะไปแทรก
 * อยู่กลางกองเครื่องมือ แล้วเวลาเรียงตามรหัสในชีทก็หาไม่เจอว่ามันอยู่ไหน
 *
 * วิธีหา "หัวรหัส" ของหมวด: ดูจากของที่อยู่ในหมวดนั้นอยู่แล้ว ไม่ใช่ฮาร์ดโค้ดคู่
 * TOOLING/CHEM ไว้ — เจ้าของร้านเพิ่มหมวดใหม่เองได้ตลอด และเคยตั้งชื่อหมวด
 * ตามชื่อสินค้ามาแล้วหลายหมวด ระบบจึงต้องเรียนจากของจริงในชีท
 *
 * เลขนับต่อจาก "ทั้งชีท" ที่ใช้หัวเดียวกัน ไม่ใช่นับแค่ในหมวด
 * เพราะหัวเดียวกันอาจถูกใช้ข้ามหมวด ถ้านับแค่ในหมวดจะได้รหัสชนของเดิม
 */
function nextSkuForGroup_(plist, group) {
  var g = String(group || '').trim().toLowerCase();

  /* หัวรหัสที่หมวดนี้ใช้อยู่ — เอาอันที่ใช้บ่อยสุด เท่ากันเอาอันที่เลขสูงกว่า
     (หัวที่เพิ่งใช้ล่าสุดน่าจะเป็นอันที่ร้านใช้อยู่จริงในตอนนี้) */
  var tally = {}, top = null;
  if (g) {
    for (var i = 0; i < plist.length; i++) {
      if (String(plist[i].group || '').trim().toLowerCase() !== g) continue;
      var pt = skuParts_(plist[i].sku);
      if (!pt) continue;
      var t = tally[pt.head] || (tally[pt.head] = { head: pt.head, n: 0, hi: 0, pad: pt.pad });
      t.n++;
      if (pt.n > t.hi) t.hi = pt.n;
      if (pt.pad > t.pad) t.pad = pt.pad;
    }
    for (var k in tally) {
      if (!top || tally[k].n > top.n || (tally[k].n === top.n && tally[k].hi > top.hi)) top = tally[k];
    }
  }

  /* หมวดใหม่ที่ยังไม่มีของสักตัว ใช้ชุดกลาง SKU-nnn ไปก่อน
     ย้ายหมวดทีหลังได้ และรหัสไม่ใช่สิ่งที่ต้องสื่อความหมายอยู่แล้ว */
  var head = top ? top.head : 'SKU-';
  var pad = top ? Math.max(top.pad, 3) : 3;

  var max = 0;
  for (var j = 0; j < plist.length; j++) {
    var q = skuParts_(plist[j].sku);
    if (q && q.head === head && q.n > max) max = q.n;
  }
  var next = String(max + 1);
  while (next.length < pad) next = '0' + next;
  return head + next;
}

function planNewProduct_(np, plist) {
  np = np || {};

  var name = String(np.name || '').trim().replace(/\s+/g, ' ');
  if (name.length < 2) throw new Error('ใส่ชื่อสินค้าใหม่ด้วย อย่างน้อย 2 ตัวอักษร');
  if (name.length > 120) throw new Error('ชื่อสินค้ายาวเกินไป (เกิน 120 ตัวอักษร)');

  /* รหัสเว้นว่างได้ ระบบตั้งให้แบบ SKU-nnn ต่อจากเลขสูงสุดที่มีอยู่
     คนที่รีบรับของเข้าไม่ควรต้องหยุดคิดว่าจะตั้งรหัสว่าอะไร */
  var sku = String(np.sku || '').trim().replace(/\s+/g, '');
  if (!sku) sku = nextSkuForGroup_(plist, np.group);
  if (sku.length > 40) throw new Error('รหัสสินค้ายาวเกินไป (เกิน 40 ตัวอักษร)');
  /* ห้ามมี · เพราะเป็นตัวคั่นที่ชีทอื่นใช้ต่อสตริงหลายรายการไว้ในช่องเดียว */
  if (/[·\n\r\t]/.test(sku)) throw new Error('รหัสสินค้ามีอักขระที่ใช้ไม่ได้ (· หรือขึ้นบรรทัดใหม่)');

  /* รหัสซ้ำ = ห้ามเด็ดขาด ไม่มีทางเลือกให้ยืนยันทับ
     ทับรหัสเดิมคือเขียนทับต้นทุนกับราคาของสินค้าที่ขายไปแล้ว */
  var low = sku.toLowerCase();
  for (var i = 0; i < plist.length; i++) {
    if (String(plist[i].sku || '').trim().toLowerCase() === low) {
      throw new Error('รหัส ' + plist[i].sku + ' มีอยู่แล้วในชีท ' + SH.prod.name +
        ' (' + plist[i].name + ') — เลือกตัวนั้นจากรายการแทน หรือตั้งรหัสใหม่ที่ไม่ซ้ำ');
    }
  }

  /* ชื่อซ้ำ = เตือน ไม่ห้าม ของบางอย่างชื่อเหมือนกันจริงแต่คนละขนาดคนละยี่ห้อ
     แต่ถ้าเผลอสร้างซ้ำ สต๊อกของตัวเดียวกันจะแตกเป็นสองแถว แล้วยอดไม่มีวันตรง
     จึงต้องให้คนกดยืนยันอีกที ไม่ใช่ปล่อยผ่านเงียบ ๆ */
  if (!np.sure) {
    var key = name.toLowerCase();
    for (var k = 0; k < plist.length; k++) {
      if (String(plist[k].name || '').trim().toLowerCase() === key) {
        throw new Error('DUP_NAME|มี "' + plist[k].name + '" อยู่แล้วในรหัส ' + plist[k].sku +
          ' — ถ้าเป็นตัวเดียวกัน ให้เลือกรหัสนั้นจากรายการ ของจะได้ไม่แตกเป็นสองแถว\n' +
          'ถ้าคนละตัวจริง ๆ (คนละขนาด คนละยี่ห้อ) กดยืนยันสร้างใหม่ได้');
      }
    }
  }

  var price = 0;
  if (np.price !== '' && np.price !== null && np.price !== undefined) {
    price = Number(np.price);
    if (!isFinite(price) || price < 0) throw new Error('ราคาขายของสินค้าใหม่ไม่ถูกต้อง');
  }

  var perPack = Number(np.perPack);
  if (!isFinite(perPack) || perPack <= 0) perPack = 1;

  return {
    sku: sku,
    name: name,
    group: String(np.group || '').trim() || RECV_NEW_GROUP_,
    unit: String(np.unit || '').trim() || 'ชิ้น',
    perPack: perPack,
    price: price,
    cost: null,                 /* เติมจากต้นทุนของก้อนที่รับเข้าใน planReceive_ */
    /* ไม่ขึ้นหน้าร้านให้เอง — เจ้าของร้านสั่งไว้ว่าลูกค้าเห็นเฉพาะที่ตั้งใจให้เห็น
       ของที่เพิ่งรับเข้ายังไม่มีรูป ยังไม่ได้ตั้งราคาจริง ขึ้นไปก็มีแต่เสีย */
    web: np.web ? '' : 'ไม่'
  };
}

/* ------------------------------------------------ นำเข้าออเดอร์จาก Shopee */

/**
 * ตรวจออเดอร์ที่โหลดมาจาก Shopee ก่อนนำเข้า — อ่านอย่างเดียว ไม่เขียนอะไรทั้งสิ้น
 *
 * ตั้งใจให้ตัวนี้ "ไม่เขียน" เพราะการบันทึกจริงยังใช้ createOrder ตัวเดิม
 * ที่ผ่านการตัดล็อต FEFO · ถอยกลับตอนล้ม · กันบันทึกซ้ำ · ตรวจยอดกับชีท มาแล้วทั้งหมด
 * ของใหม่มีแค่ "จับคู่สินค้า" กับ "ดูว่าเคยนำเข้าไปหรือยัง" ซึ่งพลาดแล้วไม่ทำข้อมูลเสีย
 *
 * คืนผลเป็นรายใบ ให้หน้าจอเอาไปกางให้คนตรวจก่อนกดยืนยัน
 * ใบไหนจับคู่สินค้าไม่ได้จะบอกชื่อที่จับไม่ได้มาตรง ๆ ไม่เดาให้
 */
function shopeeMatch(orders) {
  requireStaff_();
  var list = orders || [];
  if (!list.length) return jsonSafe_({ orders: [], already: 0 });

  var prods = readProducts_();
  var bySku = {}, byName = {};
  for (var i = 0; i < prods.length; i++) {
    bySku[String(prods[i].sku).trim().toLowerCase()] = prods[i];
    var n = normProdName_(prods[i].name);
    if (n && !byName[n]) byName[n] = prods[i];
  }

  var done = shopeeImported_();

  var out = [], already = 0;
  for (var k = 0; k < list.length; k++) {
    var o = list[k] || {};
    var sn = String(o.sn || '').trim();
    var lines = o.lines || [];
    var items = [], issues = [], sub = 0;
    /* ต้นทุนมาจากชีท ฐานสินค้า ไม่ใช่จากไฟล์ Shopee
       สินค้าตัวไหนยังไม่ได้ใส่ต้นทุน ต้องตอบว่า "คิดไม่ได้" ไม่ใช่นับเป็นศูนย์
       ไม่งั้นหน้าจอจะโชว์กำไรเต็มยอดขาย ซึ่งสวยเกินจริงและตัดสินใจผิดตามได้ */
    var cost = 0, costKnown = true;

    for (var j = 0; j < lines.length; j++) {
      var ln = lines[j] || {};
      var qty = Number(ln.qty);
      var price = (ln.price === '' || ln.price === null || ln.price === undefined)
        ? null : Number(ln.price);
      var hit = matchProd_(ln.sku, ln.name, bySku, byName);

      if (!hit) {
        issues.push('จับคู่สินค้าไม่ได้: "' + String(ln.name || ln.sku || '(ไม่มีชื่อ)') + '"');
      }
      if (!(qty > 0) || qty !== Math.floor(qty)) {
        issues.push('จำนวนไม่ถูกต้อง: "' + String(ln.qty) + '"');
      }
      if (price !== null && !(price >= 0)) {
        issues.push('ราคาไม่ถูกต้อง: "' + String(ln.price) + '"');
      }
      if (hit && qty > 0 && (price === null || price >= 0)) {
        sub += round2_(qty * (price === null ? Number(hit.price || 0) : price));
        if (hit.cost === '' || hit.cost === null || hit.cost === undefined) costKnown = false;
        else cost += round2_(qty * Number(hit.cost));
      }
      items.push({
        sku: hit ? hit.sku : '', name: hit ? hit.name : String(ln.name || ''),
        shopeeName: String(ln.name || ''), shopeeSku: String(ln.sku || ''),
        qty: qty, price: price, ok: !!hit,
        cost: (hit && hit.cost !== '' && hit.cost !== null && hit.cost !== undefined)
          ? Number(hit.cost) : null
      });
    }

    if (!items.length) issues.push('ใบนี้ไม่มีรายการสินค้า');
    if (!sn) issues.push('ไม่มีหมายเลขคำสั่งซื้อของ Shopee — กันนำเข้าซ้ำไม่ได้');

    var dup = !!(sn && done[sn]);
    if (dup) already++;

    out.push({
      sn: sn, date: String(o.date || ''), cust: String(o.cust || ''),
      /* สถานะจากไฟล์ส่งกลับไปให้หน้าจอตัดสินใจ — ใบที่ตีกลับต้องไม่ถูกนำเข้า
         เพราะของยังอยู่ที่ร้าน นำเข้าไปคือตัดสต๊อกทิ้งโดยไม่มีใครรู้ */
      status: String(o.status || ''), back: !!o.back, done: !!o.done,
      backWhy: String(o.backWhy || ''),
      items: items, subtotal: round2_(sub),
      /* ต้นทุนรวมเป็น null เมื่อมีสินค้าที่ยังไม่รู้ต้นทุน — หน้าจอเอาไปบอกให้รู้
         แทนที่จะโชว์ตัวเลขที่คิดจากต้นทุนศูนย์แล้วดูเหมือนกำไรดีเกินจริง */
      costTotal: costKnown ? round2_(cost) : null,
      profit: costKnown ? round2_(sub - cost) : null,
      issues: issues, ok: !issues.length && !dup,
      already: dup, existingNo: dup ? done[sn] : ''
    });
  }
  return jsonSafe_({ orders: out, already: already });
}

/**
 * ชื่อสินค้าที่ตัดเรื่องจุกจิกออกก่อนเทียบ
 *
 * ชื่อบน Shopee มักมีวงเล็บ ตัวคั่น หรือช่องว่างไม่เท่ากับในฐานสินค้า
 * เทียบแบบตรงตัวเป๊ะจะไม่เจอเลยแม้แต่ตัวเดียว ทั้งที่คนอ่านรู้ว่าตัวเดียวกัน
 */
function normProdName_(s) {
  return String(s == null ? '' : s)
    .replace(/[ ​-‍﻿]/g, ' ')
    .replace(/[()\[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * จับคู่สินค้า: รหัสก่อน แล้วค่อยชื่อ
 *
 * ไม่เดาแบบ "คล้าย ๆ" เกินกว่าขึ้นต้นตรงกัน เพราะจับผิดตัวคือขายผิดของ
 * ตัดสต๊อกผิดตัว และต้นทุนกับกำไรผิดทั้งใบ — ให้คนตัดสินดีกว่าเดาแล้วเงียบ
 */
function matchProd_(sku, name, bySku, byName) {
  var s = String(sku || '').trim().toLowerCase();
  if (s && bySku[s]) return bySku[s];

  var n = normProdName_(name);
  if (!n) return null;
  if (byName[n]) return byName[n];

  /* ชื่อบน Shopee มักมีคำต่อท้ายเพิ่ม เช่นสีหรือขนาดที่ร้านไม่ได้แยกรหัส */
  for (var key in byName) {
    if (key && (n.indexOf(key) === 0 || key.indexOf(n) === 0)) return byName[key];
  }
  return null;
}

/** หมายเลข Shopee ที่เคยนำเข้าแล้ว → เลขออเดอร์ในชีท (อ่านจากช่องหมายเหตุ) */
function shopeeImported_() {
  var out = {};
  var rows = readOrders_({ limit: 0 });
  for (var i = 0; i < rows.length; i++) {
    var m = /Shopee\s+([A-Za-z0-9]+)/.exec(String(rows[i].note || ''));
    if (m) out[m[1]] = rows[i].no;
  }
  return out;
}

/* ==================================================== เติมน้ำยา (แบ่งจากถังใหญ่) */

/**
 * ประเภทแถว รับเข้า ที่ใช้กับการเติมน้ำยา
 *
 * ต้องเป็นคำที่มีอยู่จริงในชีท ตั้งค่า ไม่งั้น data validation จะขึ้นสามเหลี่ยมเตือน
 * ทุกแถว setupRecvTypeList_ เติมคำนี้ให้ตอนสั่ง setup แต่ถ้าชีทเก่ายังไม่มี
 * ให้ตกลงมาใช้คำที่แปลว่า "ได้ของเพิ่ม" ตัวไหนก็ได้ที่มีอยู่ ดีกว่าบันทึกไม่ได้ทั้งใบ
 */
var REFILL_TYPE = 'เติมน้ำยา';

function pickRefillType_(list) {
  list = list || [];
  for (var i = 0; i < list.length; i++) if (list[i].indexOf('เติม') > -1) return list[i];
  for (var j = 0; j < list.length; j++) if (list[j].indexOf('ปรับเพิ่ม') > -1) return list[j];
  for (var k = 0; k < list.length; k++) if (list[k].indexOf('ซื้อ') > -1) return list[k];
  return list.length ? list[0] : REFILL_TYPE;
}

/** อายุน้ำยาหลังกรอก — เจ้าของร้านบอกว่าอยู่ได้ 1 ปี */
var REFILL_SHELF_MONTHS = 12;

/**
 * เลขล็อตของการเติม — หนึ่งล็อตต่อหนึ่งเดือน
 *
 * เติมทุกวัน 14 ตัว ถ้าเปิดล็อตใหม่ทุกครั้งจะได้เดือนละ ~400 แถว
 * ทะเบียนล็อตมี 1,000 แถว เต็มในสองเดือนแล้วเติมไม่ได้อีกเลยทั้งระบบ
 * จึงรวมการเติมในเดือนเดียวกันไว้ล็อตเดียว แล้วเก็บรายครั้งไว้ที่ชีท รับเข้า แทน
 * — ยอดรวมเท่ากัน ประวัติรายวันยังอยู่ครบ และทะเบียนล็อตอยู่ได้ห้าปีขึ้นไป
 */
function refillLotNo_(d) {
  var y = String(d.getFullYear() + 543).slice(-2);
  var m = String(d.getMonth() + 1);
  return 'R' + y + (m.length < 2 ? '0' + m : m);
}

/**
 * ตรวจให้ครบก่อนเขียนแม้แต่แถวเดียว
 *
 * เติมทีละหลายตัว ถ้าตัวที่ห้าผิดแล้วสี่ตัวแรกเขียนไปแล้ว จะเหลือของครึ่งใบในชีท
 * ที่ไม่มีใครรู้ว่าครึ่งไหนจริง — ตรวจให้จบก่อน แล้วค่อยเขียนทีเดียว
 */
function planRefill_(p, email) {
  var lists = cfgLists_();
  var date = parseDate_(p.date) || new Date();

  var raw = p.lines || [];
  if (!raw.length) throw new Error('ยังไม่ได้ใส่ว่าเติมอะไรไปบ้าง');

  var prods = readProducts_(), byS = {};
  for (var i = 0; i < prods.length; i++) byS[prods[i].sku] = prods[i];

  var lots = readLots_();
  var lotNo = refillLotNo_(date);
  var seen = {}, lines = [];

  for (var n = 0; n < raw.length; n++) {
    var sku = String(raw[n].sku || '').trim();
    if (!sku) continue;
    var qty = Number(raw[n].qty);
    if (!isFinite(qty) || qty === 0) continue;      /* เว้นว่าง = วันนี้ไม่ได้เติมตัวนี้ */
    if (qty < 0) throw new Error('จำนวนที่เติมของ ' + sku + ' ติดลบไม่ได้');
    if (seen[sku]) throw new Error('ใส่ ' + sku + ' มาสองแถว — รวมเป็นแถวเดียวก่อน');
    seen[sku] = true;

    var prod = byS[sku];
    if (!prod) throw new Error('ไม่มีรหัส ' + sku + ' ในชีท ' + SH.prod.name);

    /* ล็อตของเดือนนี้มีอยู่แล้วก็เติมเข้าไปในล็อตเดิม ไม่เปิดใหม่
       วันหมดอายุคงไว้ตามครั้งแรกของเดือน ซึ่งเป็นวันที่ใกล้ที่สุดในกลุ่ม
       เลือกวันที่ใกล้ที่สุดเสมอ จะได้ไม่มีทางบอกว่าของอยู่ได้นานกว่าความจริง */
    var have = lots[sku] || [], hit = null;
    for (var h = 0; h < have.length; h++) if (have[h].lotNo === lotNo) { hit = have[h]; break; }
    if (hit && hit.broken) {
      throw new Error('ล็อต ' + lotNo + ' ของ ' + sku + ' ช่องคงเหลือในชีทเสียอยู่ ' +
        '— ต้องซ่อมสูตรก่อน ไม่งั้นเติมเข้าไปแล้วยอดจะไม่ขยับ');
    }

    var exp = new Date(date.getTime());
    exp.setMonth(exp.getMonth() + REFILL_SHELF_MONTHS);

    lines.push({ sku: sku, name: prod.name, unit: prod.unit, qty: qty,
      lotRow: hit ? hit.row : 0, exp: exp });
  }

  if (!lines.length) throw new Error('ยังไม่ได้ใส่จำนวนสักตัว');

  return {
    date: date, lotNo: lotNo, lines: lines,
    type: pickRefillType_(lists.recvType),
    staff: String(p.staff || '').trim() || email,
    note: String(p.note || '').trim()
  };
}

/**
 * บันทึกการเติมน้ำยาประจำวัน — หลายตัวในครั้งเดียว
 *
 * ทำไมต้องมีหน้านี้แยกจาก "รับเข้าสินค้า": ที่ร้านกรอกน้ำยาจากถัง 200 ลิตร
 * ใส่ขวดทุกวัน วันละหลายขนาด หน้ารับเข้าเดิมคีย์ได้ทีละตัวและบังคับใส่เลขล็อต
 * ทุกครั้ง ใช้กับงานประจำวันไม่ไหว พนักงานเลยไปจดใส่ชีทแยกแทน
 * — กลายเป็นของชิ้นเดียวถูกจดสองที่ที่ไม่คุยกัน แล้วยอดสองฝั่งก็ห่างขึ้นทุกวัน
 * (ของจริง: IPA ขายไป 469 ขวดในเดือนเดียว ระบบรู้จักแค่ 112)
 *
 * ถังใหญ่ไม่ถูกหักในขั้นนี้ เพราะยังไม่มีรหัสถังในฐานสินค้า — ตั้งใจไม่เดาให้
 * หักของที่ระบบยังไม่รู้จักคือการสร้างตัวเลขปลอมขึ้นมาอีกชุด
 */
function refillChem(payload) {
  var email = requireStaff_();
  var p = payload || {};

  var clientKey = String(p.clientKey || '').trim();
  if (!clientKey) throw new Error('คำขอไม่มี clientKey — ระบบกันบันทึกซ้ำไม่ได้ ไม่บันทึกให้');

  var props = PropertiesService.getScriptProperties();
  var done = props.getProperty('rf_' + clientKey);
  if (done) return jsonSafe_(JSON.parse(done));

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('มีคนกำลังบันทึกอยู่ ลองกดใหม่อีกครั้งใน 2-3 วินาที');

  var wrRecv = [], wrLot = [], wasLot = [];
  try {
    done = props.getProperty('rf_' + clientKey);
    if (done) return jsonSafe_(JSON.parse(done));

    var plan = planRefill_(p, email);

    var rRows = nextRows_('recv', SH.recv.IN.sku, plan.lines.length);
    if (rRows.length < plan.lines.length) {
      throw new Error('ชีท ' + SH.recv.name + ' เหลือที่ว่างไม่พอ ' + plan.lines.length +
        ' แถว (สูตรมีถึงแถว ' + formulaLimit_('recv') + ') — ต้องลากสูตรลงเพิ่มก่อน');
    }

    var ls = sheet_('lot');
    for (var i = 0; i < plan.lines.length; i++) {
      var L = plan.lines[i];

      writeRow_('recv', rRows[i], {
        date: plan.date, type: plan.type, sku: L.sku, qty: L.qty,
        ref: 'เติมน้ำยา ' + plan.lotNo, staff: plan.staff,
        note: plan.note || 'แบ่งจากถังใหญ่'
      });
      wrRecv.push(rRows[i]);

      if (L.lotRow) {
        /* ล็อตเดือนนี้มีอยู่แล้ว บวกเข้าไปในช่องจำนวนรับ ซึ่งเป็นช่องกรอก ไม่ใช่ช่องสูตร
           จำค่าเดิมไว้ด้วย ล้มกลางทางจะได้ใส่กลับให้ตรงเป๊ะ ไม่ใช่ลบแถวคนอื่นทิ้ง */
        var cell = ls.getRange(L.lotRow, SH.lot.IN.qty);
        var was = Number(cell.getValue() || 0);
        wasLot.push({ row: L.lotRow, qty: was });
        cell.setValue(was + L.qty);
      } else {
        var lRow = nextRow_('lot', SH.lot.IN.sku);
        if (!lRow) throw new Error('ชีท ' + SH.lot.name + ' เต็มแล้ว (สูตรมีถึงแถว ' +
          formulaLimit_('lot') + ') — ต้องลากสูตรลงเพิ่มก่อน');
        writeRow_('lot', lRow, {
          sku: L.sku, lotNo: plan.lotNo, exp: L.exp, recv: plan.date,
          qty: L.qty, note: 'เติมจากถังใหญ่ รวมทั้งเดือนไว้ล็อตเดียว'
        });
        wrLot.push(lRow);
        /* ตัวถัดไปที่เป็น SKU เดียวกันต้องเห็นว่าล็อตนี้เปิดแล้ว ไม่งั้นเปิดซ้ำ */
        for (var j = i + 1; j < plan.lines.length; j++) {
          if (plan.lines[j].sku === L.sku && !plan.lines[j].lotRow) plan.lines[j].lotRow = lRow;
        }
      }
    }

    SpreadsheetApp.flush();

    /* อ่านยอดกลับจากชีทที่คิดเสร็จแล้ว ไม่ใช่บวกเอาเองในโค้ด
       ตัวเลขที่โชว์ให้คนอ่านต้องเป็นตัวเดียวกับที่ชีทเห็น ไม่งั้นเถียงกันทีหลัง */
    var stock = readStock_(), after = readLots_();
    var out = [];
    for (var k = 0; k < plan.lines.length; k++) {
      var s2 = plan.lines[k].sku, left = 0;
      var hv = after[s2] || [];
      for (var q = 0; q < hv.length; q++) left += hv[q].remain;
      out.push({ sku: s2, name: plan.lines[k].name, unit: plan.lines[k].unit,
        qty: plan.lines[k].qty,
        remain: stock[s2] === undefined ? null : stock[s2], lotRemain: left });
    }

    var res = { ok: true, lotNo: plan.lotNo, date: ymd_(plan.date), lines: out };
    props.setProperty('rf_' + clientKey, JSON.stringify(res));

    var what = [];
    for (var w = 0; w < plan.lines.length; w++) {
      what.push(plan.lines[w].sku + ' ' + plan.lines[w].qty);
    }
    writeLog_(email, 'เติมน้ำยา', SH.recv.name, plan.lotNo, what.join(' · '), '',
      plan.lines.length, 'เติมน้ำยาจากแอป โดย ' + plan.staff + ' (บัญชี ' + email + ')');

    return jsonSafe_(res);
  } catch (err) {
    try {
      var ls2 = sheet_('lot');
      for (var a = 0; a < wasLot.length; a++) {
        ls2.getRange(wasLot[a].row, SH.lot.IN.qty).setValue(wasLot[a].qty);
      }
      for (var b = 0; b < wrLot.length; b++) clearRow_('lot', wrLot[b]);
      for (var c = 0; c < wrRecv.length; c++) clearRow_('recv', wrRecv[c]);
      SpreadsheetApp.flush();
    } catch (e) {
      Logger.log('ถอยกลับการเติมน้ำยาไม่สำเร็จ: ' + e.message +
        ' recv=' + JSON.stringify(wrRecv) + ' lot=' + JSON.stringify(wrLot) +
        ' คืนค่า=' + JSON.stringify(wasLot));
    }
    throw err;
  } finally {
    lock.releaseLock();
  }
}

/* ========================================================= นับสต๊อกตั้งต้น */

/**
 * ตั้งยอดคงเหลือให้เท่ากับของที่นับได้จริง
 *
 * ของที่ขายไปก่อนมีแอปไม่มีประวัติให้กู้ ต่อให้ไล่ย้อนใบเก่าก็ได้แค่ตัวเลขที่เดาขึ้นมา
 * สิ่งเดียวที่เชื่อได้คือของที่นับได้ตอนนี้ — นับแล้วตั้งเป็นยอดตั้งต้น
 * แล้วนับจากวันนี้ไปทุกอย่างจะเดินตรงเอง เพราะขายกับเติมเข้าระบบเดียวกันหมดแล้ว
 *
 * ไม่ไปพิมพ์ทับช่องคงเหลือเด็ดขาด เพราะเป็นช่องสูตร พิมพ์ทับแล้วจะนิ่งค้างถาวร
 * วิธีที่ถูกคือลงส่วนต่างเป็นแถว ปรับเพิ่ม/ปรับลด ในชีท รับเข้า แล้วให้สูตรคิดเอง
 *
 * ประเภทที่ใช้จงใจเลือกเฉพาะ ปรับเพิ่ม/ปรับลด ซึ่งรู้แน่ว่าสูตรฝั่งชีทนับเข้าช่องไหน
 * ไม่ใช้ "ตรวจนับ" เพราะยังไม่รู้ว่าสูตรของชีทนี้จับคำนั้นเข้าช่องรับเข้าหรือปรับลด
 * เดาผิดคือยอดวิ่งผิดทาง — คำว่าตรวจนับไปอยู่ในช่องอ้างอิงแทน อ่านย้อนได้เหมือนกัน
 *
 * เขียนเสร็จแล้วอ่านยอดกลับจากชีทมาเทียบกับที่นับได้ ไม่ตรงคือถอยทั้งหมด
 * ดีกว่าปล่อยให้ตัวเลขผิดค้างไว้แล้วไม่มีใครรู้
 */
function planCount_(p, email) {
  var raw = p.lines || [];
  if (!raw.length) throw new Error('ยังไม่ได้ใส่ว่านับอะไรได้เท่าไร');

  var prods = readProducts_(), byS = {};
  for (var i = 0; i < prods.length; i++) byS[prods[i].sku] = prods[i];

  var stock = readStock_(), lots = readLots_();
  var seen = {}, lines = [];

  for (var n = 0; n < raw.length; n++) {
    var sku = String(raw[n].sku || '').trim();
    if (!sku) continue;
    var got = raw[n].counted;
    if (got === '' || got === null || got === undefined) continue;   /* ยังไม่ได้นับตัวนี้ */
    got = Number(got);
    if (!isFinite(got)) throw new Error('จำนวนที่นับได้ของ ' + sku + ' ไม่ใช่ตัวเลข');
    if (got < 0) throw new Error('จำนวนที่นับได้ของ ' + sku + ' ติดลบไม่ได้');
    if (seen[sku]) throw new Error('ใส่ ' + sku + ' มาสองแถว — รวมเป็นแถวเดียวก่อน');
    seen[sku] = true;

    var prod = byS[sku];
    if (!prod) throw new Error('ไม่มีรหัส ' + sku + ' ในชีท ' + SH.prod.name);

    var was = (stock[sku] === undefined || stock[sku] === null) ? 0 : Number(stock[sku]);
    var have = lots[sku] || [];
    var lotWas = 0;
    for (var h = 0; h < have.length; h++) {
      if (have[h].broken) {
        throw new Error('ล็อต ' + have[h].lotNo + ' ของ ' + sku + ' ช่องคงเหลือในชีทเสียอยู่ ' +
          '— ต้องซ่อมสูตรก่อน ไม่งั้นตั้งยอดแล้วล็อตจะยังเพี้ยน');
      }
      lotWas += have[h].remain;
    }

    /* ล็อตเรียงใหม่สุดก่อน ปรับยอดจะได้ไปลงล็อตที่เพิ่งรับมา ไม่ใช่ล็อตเก่าที่ใกล้หมดอายุ */
    var order = have.slice().sort(function (a, b) {
      return (b.recv || 0) - (a.recv || 0) || b.row - a.row;
    });

    lines.push({ sku: sku, name: prod.name, unit: prod.unit, counted: got,
      was: was, diff: round2_(got - was),
      lotWas: lotWas, lotDiff: round2_(got - lotWas), lots: order });
  }

  if (!lines.length) throw new Error('ยังไม่ได้ใส่จำนวนที่นับได้สักตัว');

  return {
    date: parseDate_(p.date) || new Date(), lines: lines,
    staff: String(p.staff || '').trim() || email,
    why: String(p.why || '').trim()
  };
}

/** ข้อความสรุปว่าจะเกิดอะไรขึ้น ใช้ทั้งโหมดลองก่อนและตอนบันทึกจริง */
function countPreview_(plan) {
  var out = [];
  for (var i = 0; i < plan.lines.length; i++) {
    var L = plan.lines[i];
    var t = L.sku + ' (' + L.name + ')\n' +
      '  สต๊อก : ' + L.was + ' → ' + L.counted +
      (L.diff === 0 ? '  (ตรงอยู่แล้ว ไม่ต้องแก้)'
        : '  ลง' + (L.diff > 0 ? 'ปรับเพิ่ม ' : 'ปรับลด ') + Math.abs(L.diff));
    if (L.lots.length) {
      t += '\n  ล็อต  : ' + L.lotWas + ' → ' + L.counted +
        (L.lotDiff === 0 ? '  (ตรงอยู่แล้ว)' : '  แก้จำนวนรับในล็อต ' + L.lotDiff);
    } else {
      t += '\n  ล็อต  : ไม่มีล็อตในทะเบียน ไม่ต้องแก้';
    }
    out.push(t);
  }
  return out.join('\n');
}

function countStock(payload) {
  var email = requireStaff_();
  var p = payload || {};
  var dry = !!p.dryRun;

  var clientKey = String(p.clientKey || '').trim();
  if (!dry && !clientKey) {
    throw new Error('คำขอไม่มี clientKey — ระบบกันบันทึกซ้ำไม่ได้ ไม่บันทึกให้');
  }

  var props = PropertiesService.getScriptProperties();
  if (!dry) {
    var done = props.getProperty('ct_' + clientKey);
    if (done) return jsonSafe_(JSON.parse(done));
  }

  /* โหมดลองก่อน อ่านอย่างเดียว ไม่จับล็อก ไม่เขียนอะไรเลยสักช่อง */
  if (dry) {
    var dplan = planCount_(p, email);
    return jsonSafe_({ ok: true, dryRun: true, preview: countPreview_(dplan),
      lines: dplan.lines.map(function (L) {
        return { sku: L.sku, name: L.name, was: L.was, counted: L.counted,
          diff: L.diff, lotWas: L.lotWas, lotDiff: L.lotDiff, hasLot: !!L.lots.length };
      }) });
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('มีคนกำลังบันทึกอยู่ ลองกดใหม่อีกครั้งใน 2-3 วินาที');

  var wrRecv = [], wasLot = [];
  try {
    var d2 = props.getProperty('ct_' + clientKey);
    if (d2) return jsonSafe_(JSON.parse(d2));

    var plan = planCount_(p, email);
    var lists = cfgLists_();

    /* เลือกคำที่ "สูตรของชีทนับจริง" ไม่ใช่คำที่เราคิดว่าน่าจะใช่
       ของเดิมเลือก ปรับเพิ่ม เพราะมีในดรอปดาวน์ แต่สูตรช่องรับเข้าของชีทนี้
       ไม่ได้นับคำนั้น ยอดจึงไม่ขึ้นตาม แล้วด่านตรวจก็ถอยคืนทุกครั้ง
       — นับสต๊อกจึงทำไม่สำเร็จสักที โดยไม่มีอะไรบอกว่าติดตรงไหน */
    var fx = stockTypeWords_();
    var upType = pickStockType_(lists.recvType, ['ปรับเพิ่ม', 'รับเข้า', 'ซื้อ'], fx.up);
    var dnType = pickStockType_(lists.recvType, ['ปรับลด'], fx.down);
    if (!dnType) {
      throw new Error('ชีท ' + SH.cfg.name + ' ไม่มีประเภท "ปรับลด" ให้เลือก ' +
        '— ลดยอดไม่ได้เลยถ้าไม่มีคำนี้ ต้องเติมในชีทก่อน');
    }

    var need = 0;
    for (var c = 0; c < plan.lines.length; c++) if (plan.lines[c].diff !== 0) need++;
    var rRows = need ? nextRows_('recv', SH.recv.IN.sku, need) : [];
    if (rRows.length < need) {
      throw new Error('ชีท ' + SH.recv.name + ' เหลือที่ว่างไม่พอ ' + need + ' แถว');
    }

    var ls = sheet_('lot'), at = 0;
    var why = plan.why || 'ตั้งยอดตั้งต้นจากการนับของจริง';

    for (var i = 0; i < plan.lines.length; i++) {
      var L = plan.lines[i];

      if (L.diff !== 0) {
        writeRow_('recv', rRows[at], {
          date: plan.date, type: (L.diff > 0 ? upType : dnType),
          sku: L.sku, qty: Math.abs(L.diff),
          ref: 'ตรวจนับ ' + ymd_(plan.date), staff: plan.staff, note: why
        });
        wrRecv.push(rRows[at]);
        at++;
      }

      /* ฝั่งล็อต: ช่องคงเหลือเป็นสูตร (จำนวนรับ − ตัดออกแล้ว) แก้ได้ที่จำนวนรับเท่านั้น
         ลดยอดต้องไม่ลดจนต่ำกว่าที่ตัดออกไปแล้ว ไม่งั้นล็อตจะคงเหลือติดลบ
         ลดไม่ครบก็บอกตรง ๆ ว่าเหลือเท่าไร ดีกว่าเขียนตัวเลขที่รู้อยู่แล้วว่าผิด */
      var rest = L.lotDiff;
      if (L.lots.length && rest !== 0) {
        for (var k = 0; k < L.lots.length && rest !== 0; k++) {
          var lot = L.lots[k];
          var cell = ls.getRange(lot.row, SH.lot.IN.qty);
          var cur = Number(cell.getValue() || 0);
          var cut = round2_(cur - lot.remain);          /* ตัดออกแล้วของล็อตนี้ */
          var floor = cut;                              /* ต่ำกว่านี้คงเหลือจะติดลบ */
          var want = round2_(cur + rest);
          if (want < floor) want = floor;
          if (want === cur) continue;
          wasLot.push({ row: lot.row, qty: cur });
          cell.setValue(want);
          rest = round2_(rest - (want - cur));
        }
        if (rest !== 0) {
          throw new Error(L.sku + ': ปรับยอดล็อตได้ไม่ครบ เหลืออีก ' + rest + ' ชิ้น ' +
            '— ล็อตที่มีถูกตัดขายไปแล้วมากกว่าที่นับได้ ต้องดูทะเบียนล็อตด้วยตาก่อน');
        }
      }
    }

    SpreadsheetApp.flush();

    /* อ่านกลับจากชีทที่คิดเสร็จแล้วมาเทียบ ไม่ตรงคือถอยทั้งหมด
       ประเภทที่ใช้อาจถูกสูตรของชีทนับเข้าคนละช่องกับที่คิดไว้ ถ้าไม่ตรวจก็ไม่มีทางรู้ */
    var back = readStock_(), bad = [];
    for (var v = 0; v < plan.lines.length; v++) {
      var s3 = plan.lines[v].sku;
      var now = (back[s3] === undefined || back[s3] === null) ? 0 : Number(back[s3]);
      if (Math.abs(now - plan.lines[v].counted) > 0.005) {
        bad.push(s3 + ' ตั้งไว้ ' + plan.lines[v].counted + ' แต่ชีทคิดออกมาเป็น ' + now);
      }
    }
    if (bad.length) {
      /* ข้อความนี้คือทั้งหมดที่คนอ่านจะได้เห็น — ต้องพอให้ลงมือแก้ได้เลย
         ของเดิมบอกแค่ "สาเหตุที่เป็นไปได้" แล้วทิ้งให้ไปเดาเอง
         ของจริงเจอว่าเจ้าของร้านลองซ้ำสองรอบ ได้เลขเดิมเป๊ะทั้งสองรอบ
         ซึ่งเป็นเบาะแสว่าแถวที่ลงไปไม่ถูกนับเลย แต่ข้อความไม่ได้ช่วยให้เห็นเลย */
      throw new Error('ตั้งยอดแล้วชีทไม่ได้ยอดตามที่นับ — ถอยคืนให้หมดแล้ว ไม่แตะอะไรทั้งนั้น\n' +
        bad.join('\n') + '\n\n' + countWhyDump_(plan, upType, dnType, wrRecv));
    }

    var res = { ok: true, date: ymd_(plan.date), preview: countPreview_(plan),
      lines: plan.lines.map(function (L) {
        return { sku: L.sku, name: L.name, was: L.was, counted: L.counted, diff: L.diff };
      }) };
    props.setProperty('ct_' + clientKey, JSON.stringify(res));

    for (var g = 0; g < plan.lines.length; g++) {
      writeLog_(email, 'ตรวจนับสต๊อก', SH.recv.name, ymd_(plan.date),
        plan.lines[g].sku, plan.lines[g].was, plan.lines[g].counted,
        why + ' โดย ' + plan.staff + ' (บัญชี ' + email + ')');
    }

    return jsonSafe_(res);
  } catch (err) {
    try {
      var ls2 = sheet_('lot');
      for (var a = 0; a < wasLot.length; a++) {
        ls2.getRange(wasLot[a].row, SH.lot.IN.qty).setValue(wasLot[a].qty);
      }
      for (var b = 0; b < wrRecv.length; b++) clearRow_('recv', wrRecv[b]);
      SpreadsheetApp.flush();
    } catch (e) {
      Logger.log('ถอยกลับการตรวจนับไม่สำเร็จ: ' + e.message +
        ' recv=' + JSON.stringify(wrRecv) + ' คืนค่าล็อต=' + JSON.stringify(wasLot));
    }
    throw err;
  } finally {
    lock.releaseLock();
  }
}

/** หาคำแรกในรายการของชีทที่ตรงกับคำที่อยากได้ — ไม่ฮาร์ดโค้ด เพราะร้านแก้ชีทเองได้ */
/**
 * เลือกประเภทที่จะลงในชีท รับเข้า ให้สูตรของชีทสต๊อกนับให้จริง
 *
 * ลำดับการเลือก
 *   1. คำที่เราชอบ และสูตรนับด้วย        ← ปกติได้ตัวนี้
 *   2. คำอะไรก็ได้ที่สูตรนับ              ← สูตรของร้านนี้ใช้คำอื่น
 *   3. คำที่เราชอบ โดยไม่สนสูตร           ← อ่านสูตรไม่ออก ถอยไปใช้ค่าเดาเหมือนเดิม
 *
 * ข้อ 2 คือหัวใจ — ของเดิมมีแต่ข้อ 1 กับ 3 พอสูตรของร้านไม่ได้นับคำที่เราชอบ
 * ยอดก็ไม่ขยับ ด่านตรวจถอยคืนทุกครั้ง แล้วนับสต๊อกทำไม่สำเร็จเลยสักที
 */
function pickStockType_(types, prefer, counted) {
  counted = counted || [];
  function counts(word) {
    for (var c = 0; c < counted.length; c++) {
      if (String(counted[c]).indexOf(word) > -1 || word.indexOf(String(counted[c])) > -1) {
        return true;
      }
    }
    return false;
  }
  if (counted.length) {
    for (var i = 0; i < prefer.length; i++) {
      if (!counts(prefer[i])) continue;
      var hit = pickWord_(types, [prefer[i]]);
      if (hit) return hit;
    }
    var any = pickWord_(types, counted);
    if (any) return any;
  }
  return pickWord_(types, prefer);
}

function pickWord_(list, wants) {
  list = list || [];
  for (var w = 0; w < wants.length; w++) {
    for (var i = 0; i < list.length; i++) {
      if (String(list[i]).indexOf(wants[w]) > -1) return list[i];
    }
  }
  return '';
}
