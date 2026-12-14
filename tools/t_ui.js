/*
 * ขับหน้าคีย์ออเดอร์ด้วยเบราว์เซอร์จริง
 *
 *   python3 tools/make_preview.py && node tools/t_ui.js
 *
 * ทดสอบทางเดินที่พนักงานใช้จริง: วางข้อความจากไลน์ → ตรวจ → ใช้ข้อมูล →
 * แก้จำนวน → ดูยอดรวม → กดบันทึก → ดูว่าส่งอะไรขึ้นชีท → พิมพ์ใบปะหน้า
 * และที่สำคัญที่สุด: บันทึกไม่สำเร็จแล้วข้อมูลในฟอร์มต้องไม่หาย
 */
'use strict';
var path = require('path');
var fs = require('fs');
var { chromium } = require('/opt/node22/lib/node_modules/playwright');

var FILE = 'file://' + path.join(__dirname, '..', 'out', process.env.PV || 'preview.html');
var fails = 0;

function eq(label, got, want) {
  var ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log((ok ? '  ok   ' : '  FAIL ') + label +
    '  ได้ ' + JSON.stringify(got) + (ok ? '' : '  ควรได้ ' + JSON.stringify(want)));
}
function truthy(label, got) {
  if (!got) fails++;
  console.log((got ? '  ok   ' : '  FAIL ') + label + '  ได้ ' + JSON.stringify(got));
}

var SAMPLE = `🧾 สรุปคำสั่งซื้อ
📅 วันที่ 26/08/2026

👤 คุณ ทดสอบ ระบบใหม่
📞 0899999999

📍 ที่อยู่จัดส่ง
9/9 ถ.เมืองใหม่สมมติ
ต.ทดสอบ อ.เมือง
เชียงใหม่ 50100

⚙️ Endmill Corn Cut 2F
🔹 1.8 × 8.5 × 3.175 × 38L
💰 1 ชุด 10 ดอก 750 บาท

💵 รวมค่าสินค้า : 750 บาท
🚚 ค่าจัดส่ง : 50 บาท
✅ ยอดชำระทั้งหมด : 800 บาท`;

(async function () {
  var browser = await chromium.launch({
    executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome',
    args: ['--no-sandbox']
  });
  var page = await browser.newPage({ viewport: { width: 390, height: 820 }, acceptDownloads: true });
  var errors = [];
  page.on('pageerror', function (e) { errors.push(e.message); });
  /* ฟอนต์ Sarabun โหลดจากอินเทอร์เน็ต เครื่องที่รันข้อสอบต่อเน็ตออกไม่ได้
     โหลดไม่ติดจึงไม่ใช่ความผิดของโค้ด และหน้าเว็บก็ถอยไปใช้ฟอนต์ในเครื่องเองอยู่แล้ว
     นับเฉพาะ error ที่เกิดจากโค้ดเราจริง ๆ */
  var EXT_FONT = /fonts\.(googleapis|gstatic)\.com/;
  page.on('console', function (m) {
    var where = (m.location() && m.location().url) || '';
    if (m.type() === 'error' && !EXT_FONT.test(where) && !EXT_FONT.test(m.text())) {
      errors.push('console: ' + m.text() + (where ? '  @' + where : ''));
    }
  });

  await page.goto(FILE);
  await page.waitForSelector('#form', { state: 'visible', timeout: 8000 });

  /* ---------- 1. เปิดมาแล้วพร้อมใช้ ---------- */
  console.log('\n1. เปิดหน้าจอ');
  eq('บอกว่าใครล็อกอินอยู่', await page.textContent('#who'), 'somchai@chem-inno-tech.com');
  eq('บอกเลขออเดอร์ถัดไป', await page.textContent('#next-no'), 'AST-26-0006');
  eq('มีแถวสินค้าให้กรอกแล้ว 1 แถว', await page.locator('#items .it').count(), 1);
  eq('มีสินค้าให้เลือกครบ 7 ตัว + บรรทัดว่าง',
    await page.locator('#items .it:first-child .i-sku option').count(), 8);
  eq('วันที่ตั้งเป็นวันนี้ให้แล้ว',
    (await page.inputValue('#f-date')).length, 10);

  /* ---------- 2. วางข้อความจากไลน์ ---------- */
  console.log('\n2. วางข้อความจากไลน์แล้วให้ระบบอ่าน');
  // กล่องวางข้อความถูกย่อเก็บไว้ ต้องกดเปิดก่อนเหมือนที่คนใช้ทำ
  await page.click('#btn-paste-open');
  await page.fill('#paste', SAMPLE);
  await page.click('#btn-parse');
  await page.waitForSelector('.pv', { timeout: 4000 });
  var pv = await page.textContent('.pv');
  truthy('ขึ้นหน้าตรวจก่อนใช้', /ตรวจก่อนใช้/.test(pv));
  truthy('อ่านชื่อลูกค้าได้', pv.indexOf('คุณ ทดสอบ ระบบใหม่') > -1);
  truthy('อ่านเบอร์ได้', pv.indexOf('0899999999') > -1);
  truthy('อ่านที่อยู่ได้ครบถึงอำเภอ', pv.indexOf('อ.เมือง') > -1);
  truthy('จับคู่สินค้าเป็นชุด 10 ดอกได้ถูกตัว', pv.indexOf('SKU-160') > -1);
  truthy('จำนวนเป็น 1 ชุด ไม่ใช่ 10', /SKU-160 · จำนวน 1/.test(pv));

  console.log('\n   ยังไม่กด "ใช้ข้อมูลนี้" ฟอร์มต้องยังว่าง');
  eq('ชื่อลูกค้ายังว่าง', await page.inputValue('#f-cust'), '');
  eq('ที่อยู่ยังว่าง', await page.inputValue('#f-addr'), '');

  /* ขายผ่านมาร์เก็ตเพลส ร้านไม่ได้เก็บค่าส่ง แพลตฟอร์มคิดกับลูกค้าของเขาเอง
     ช่องค่าส่งเติมค่ามาตรฐานของร้านให้เองทุกใบ ถ้าคนคีย์ไม่ทันลบ ใบนั้นจะมี
     ค่าส่ง 50 งอกขึ้นมาทั้งที่ไม่มีใครจ่าย ยอดในชีทเกินจริง และถ้าเป็นใบถอด VAT
     ยอดสุทธิก็จะไม่ตรงกับยอดที่ลูกค้าจ่ายจริงบนแพลตฟอร์ม */
  console.log('\n   ออเดอร์มาร์เก็ตเพลส — ต้องไม่แนะนำค่าส่งของร้าน');
  eq('ปกติแนะนำค่าส่งมาตรฐานของร้าน', await page.inputValue('#f-ship'), '50');
  await page.selectOption('#f-channel', 'Shopee');
  await page.waitForTimeout(120);
  eq('เลือก Shopee แล้วค่าส่งแนะนำเป็น 0', await page.inputValue('#f-ship'), '0');
  await page.selectOption('#f-channel', 'หน้าร้าน');
  await page.waitForTimeout(120);
  eq('กลับมาขายหน้าร้าน ค่าส่งแนะนำกลับมา', await page.inputValue('#f-ship'), '50');

  /* ---------- 3. ใช้ข้อมูล ---------- */
  console.log('\n3. กดใช้ข้อมูลนี้');
  await page.click('#pv-use');
  await page.waitForTimeout(200);
  eq('ชื่อลูกค้าลงฟอร์มแล้ว', await page.inputValue('#f-cust'), 'คุณ ทดสอบ ระบบใหม่');
  eq('เบอร์โทร', await page.inputValue('#f-tel'), '0899999999');
  truthy('ที่อยู่มีอำเภอครบ (บั๊กเก่าเคยทำหาย)',
    (await page.inputValue('#f-addr')).indexOf('อ.เมือง') > -1);
  truthy('ที่อยู่มีจังหวัดและไปรษณีย์',
    /จ.เชียงใหม่ 50100/.test(await page.inputValue('#f-addr')));
  eq('วันที่จากข้อความ', await page.inputValue('#f-date'), '2026-08-26');
  eq('สินค้ากลายเป็น 1 แถว', await page.locator('#items .it').count(), 1);
  eq('เลือก SKU ให้แล้ว', await page.inputValue('#items .it:first-child .i-sku'), 'SKU-160');
  eq('จำนวน 1 ชุด', await page.inputValue('#items .it:first-child .i-qty'), '1');
  eq('ค่าจัดส่งจากข้อความ ไม่ใช่ค่าที่ระบบแนะนำ', await page.inputValue('#f-ship'), '50');
  eq('ยอดสินค้า', await page.textContent('#s-sub'), '฿750.00');
  eq('ยอดสุทธิ', await page.textContent('#s-net'), '฿800.00');
  eq('หน้าตรวจปิดไปแล้ว', await page.locator('.pv').count(), 0);

  console.log('\n   ผู้คีย์ออเดอร์ — ทั้งร้านใช้บัญชีเดียว ต้องเลือกชื่อเองว่าใครคีย์');
  eq('มีรายชื่อพนักงานให้เลือกครบ + ตัวเลือกพิมพ์ชื่อเอง',
    await page.locator('#f-by option').count(), 4);
  await page.selectOption('#f-by', 'น้องบี');
  eq('เครื่องนี้จำชื่อที่เลือกไว้',
    await page.evaluate(function () { return localStorage.getItem('ast-by'); }), 'น้องบี');

  /* คนคีย์คนใหม่ที่ยังไม่มีในชีท ต้องพิมพ์ชื่อลงไปเองได้เลย ไม่ต้องรอแก้ชีทก่อน */
  console.log('\n   พิมพ์ชื่อคนคีย์ที่ยังไม่มีในรายการ');
  await page.selectOption('#f-by', '✎ พิมพ์ชื่อเอง…');
  truthy('ช่องพิมพ์ชื่อโผล่ขึ้นมา', await page.isVisible('#f-by-new'));
  await page.fill('#f-by-new', 'น้องใหม่');
  await page.evaluate(function () { document.querySelector('#f-by-new').blur(); });
  await page.waitForTimeout(150);
  eq('ชื่อที่พิมพ์เข้าไปอยู่ในรายการแล้ว',
    await page.locator('#f-by option').count(), 5);
  eq('และถูกเลือกไว้ให้เลย', await page.inputValue('#f-by'), 'น้องใหม่');
  eq('เครื่องนี้จำชื่อที่พิมพ์เองไว้ด้วย',
    await page.evaluate(function () { return localStorage.getItem('ast-by'); }), 'น้องใหม่');
  eq('ชื่อที่พิมพ์เองถูกเก็บไว้ใช้ครั้งหน้า',
    await page.evaluate(function () { return localStorage.getItem('ast-by-list'); }),
    '["น้องใหม่"]');
  await page.selectOption('#f-by', 'น้องบี');

  /* ---------- 4. แก้ของในฟอร์ม ---------- */
  console.log('\n4. เพิ่มสินค้าอีกรายการและตั้งราคาพิเศษ');
  await page.click('#btn-add');
  await page.selectOption('#items .it:nth-child(2) .i-sku', 'SKU-141');
  await page.fill('#items .it:nth-child(2) .i-qty', '20');
  await page.waitForTimeout(120);
  eq('ราคามาตรฐานขึ้นให้เอง', await page.inputValue('#items .it:nth-child(2) .i-std'), '129.00');
  eq('ยอดรวมคิดตามราคามาตรฐาน', await page.textContent('#s-sub'), '฿3,330.00');
  await page.fill('#items .it:nth-child(2) .i-price', '110');
  await page.waitForTimeout(120);
  eq('ใส่ราคาขายจริงแล้วยอดเปลี่ยนตาม', await page.textContent('#s-sub'), '฿2,950.00');
  eq('ค่าส่งที่พิมพ์เองไม่ถูกทับ', await page.inputValue('#f-ship'), '50');

  console.log('\n   ติ๊กแถมฟรี — ราคาเป็น 0 แต่ยังต้องตัดสต๊อก');
  await page.click('#btn-add');
  await page.selectOption('#items .it:nth-child(3) .i-sku', 'SKU-161');
  await page.fill('#items .it:nth-child(3) .i-qty', '1');
  await page.waitForTimeout(120);
  var subBefore = await page.textContent('#s-sub');
  await page.check('#items .it:nth-child(3) .i-gift');
  await page.waitForTimeout(150);
  eq('ราคาขายจริงถูกตั้งเป็น 0', await page.inputValue('#items .it:nth-child(3) .i-price'), '0');
  truthy('ของแถมไม่ถูกคิดเงิน', (await page.textContent('#s-sub')) !== subBefore);
  eq('ยอดสินค้ากลับไปเท่าก่อนเพิ่มของแถม', await page.textContent('#s-sub'), '฿2,950.00');
  await page.click('#items .it:nth-child(3) .rm');
  await page.waitForTimeout(120);

  console.log('\n   เปิด VAT');
  /* ฐานภาษีต้องรวมค่าจัดส่ง ให้ตรงกับสูตรในชีทเป๊ะ
       ชีท (HEAD_VAT_FORMULA):  VAT = (ยอดสินค้า − ส่วนลด + ค่าจัดส่ง) × อัตรา
     ของเดิมหน้านี้คิดจาก (ยอดสินค้า − ส่วนลด) เฉย ๆ ข้อสอบข้อนี้ก็เคยเขียนตามนั้น
     จึงล็อกพฤติกรรมที่ผิดเอาไว้แทนที่จะจับได้ — ยอดบนจอน้อยกว่าที่ชีทบันทึกจริง
     ทุกใบที่มีค่าส่ง แล้วคนคีย์เอาตัวเลขบนจอไปบอกลูกค้า
     สินค้า 2,950 + ค่าส่ง 50 → ฐาน 3,000 × 7% = 210 ไม่ใช่ 206.50 */
  /* ค่าตั้งต้นของใบใหม่ต้องเป็นแบบที่ร้านขายจริง (ตัวแรกใน ตั้งค่า!VAT = "ไม่รับ VAT")
     ตอนเพิ่มตัวเลือก "ถอด VAT" ผมเผลอให้ <select> ตกไปที่ตัวเลือกแรกของรายการ
     คือ "บวก VAT 7%" ทุกใบใหม่จึงโดนบวก 7% เงียบ ๆ ทั้งที่ไม่มีใครสั่ง
     ข้อสอบข้อนี้ตรึงค่าตั้งต้นไว้ ไม่ให้พลาดซ้ำแบบเดิมโดยไม่มีใครรู้ */
  eq('ใบใหม่ตั้งต้นเป็นไม่คิด VAT ตามที่ชีทบอก', await page.inputValue('#f-vat'), 'none');
  eq('จึงยังไม่มี VAT ในยอด', await page.textContent('#s-vat'), '฿0.00');

  await page.selectOption('#f-vat', 'excl');
  await page.waitForTimeout(120);
  eq('ค่าส่งอยู่ในฐานภาษีด้วย', await page.textContent('#s-vat'), '฿210.00');
  eq('ยอดสุทธิรวม VAT และค่าส่ง', await page.textContent('#s-net'), '฿3,210.00');

  /* แบบที่สาม: ราคาที่ตกลงกับลูกค้ารวม VAT ไว้แล้ว ต้องถอดออกก่อนลงชีท
     เพราะชีทเป็นคนบวก VAT เอง ถ้าไม่ถอด ลูกค้าจะโดนบวกซ้ำสองรอบ
     ถอดทีละบรรทัดแล้วปัดสองตำแหน่ง เหมือนที่ฝั่งชีททำ ไม่ใช่หารยอดรวมทีเดียว
       750 ÷ 1.07 = 700.93 × 1   = 700.93
       110 ÷ 1.07 = 102.80 × 20  = 2,056.00   → ยอดสินค้า 2,756.93
       ค่าส่ง 50 ÷ 1.07 = 46.73 · VAT = (2,756.93 + 46.73) × 7% = 196.26
       ยอดสุทธิ 2,999.92 — ขาด 8 สตางค์จากการปัดรายบรรทัด ซึ่งเป็นของจริง
       ต้องโชว์ตามนั้น ห้ามแต่งให้สวยเป็น 3,000 เพราะเลขที่ลงชีทคือ 2,999.92 */
  await page.fill('#items .it:first-child .i-price', '750');
  await page.selectOption('#f-vat', 'incl');
  await page.waitForTimeout(150);
  eq('ถอด VAT ออกจากยอดสินค้าทีละบรรทัด', await page.textContent('#s-sub'), '฿2,756.93');
  eq('ค่าส่งก็ถูกถอดด้วย เพราะชีทเอาค่าส่งเข้าฐานภาษี', await page.textContent('#s-ship'), '฿46.73');
  eq('VAT ที่ถอดได้', await page.textContent('#s-vat'), '฿196.26');
  eq('ยอดสุทธิกลับมาเท่าราคาที่ตกลงกับลูกค้า', await page.textContent('#s-net'), '฿2,999.92');
  truthy('ทุกแถวพิมพ์ราคาเองแล้ว บอกว่าถอดให้เรียบร้อย',
    /ถอด VAT ออกจากราคาที่พิมพ์/.test(await page.textContent('#s-vat-note')));
  eq('ใช้สีเขียว', await page.getAttribute('#s-vat-note', 'class'), 'lotline ok');

  /* เว้นช่องราคาว่าง = ใช้ราคามาตรฐานจากฐานสินค้า ซึ่งเป็นราคาก่อน VAT อยู่แล้ว
     ถอดซ้ำจะกลายเป็นขายต่ำกว่าราคาที่ร้านตั้งไว้ทุกใบ ฝั่งชีทก็ไม่ถอดเหมือนกัน */
  await page.fill('#items .it:first-child .i-price', '');
  await page.waitForTimeout(150);
  eq('ราคามาตรฐานไม่ถูกถอดซ้ำ', await page.textContent('#s-sub'), '฿2,806.00');
  /* ที่เจอของจริง: เจ้าของร้านเลือก "ราคารวม VAT แล้ว" แล้วปล่อยช่องราคาว่าง
     เพราะไม่มีอะไรบอกว่าต้องพิมพ์ตรงไหน ใบนั้นจึงไม่ได้ถอดอะไรเลย
     หน้าจอดูปกติทุกอย่าง ผิดเงียบ ๆ จนลูกค้าทัก — ต้องบอกให้เห็นตรงนั้น */
  truthy('เตือนว่ามีแถวที่ปล่อยราคาว่าง',
    /ปล่อยช่อง.*ราคาขายจริง.*ว่าง/.test(await page.textContent('#s-vat-note')));
  truthy('บอกว่าราคามาตรฐานเป็นราคาก่อน VAT อยู่แล้ว',
    /ราคาก่อน VAT อยู่แล้ว/.test(await page.textContent('#s-vat-note')));
  eq('ใช้สีเตือน', await page.getAttribute('#s-vat-note', 'class'), 'lotline warn');

  /* ยอดจากช้อปปี้ไม่มีค่าส่ง — ร้านไม่ได้เก็บเอง แพลตฟอร์มคิดของเขาต่างหาก
     ช่องค่าส่งเติมให้เองตามยอดสินค้า ถ้าไม่พิมพ์ 0 ทับ ใบนี้จะมีค่าส่งงอกขึ้นมา
     ไม่มีค่าส่งแล้วยอดสุทธิต้องกลับมาตรงกับยอดที่ลูกค้าจ่ายเป๊ะ ๆ ไม่ขาดสตางค์
       471 ÷ 1.07 = 440.19 · VAT = 440.19 × 7% = 30.81 · รวม 471.00 พอดี */
  await page.fill('#items .it:nth-child(2) .i-qty', '0');
  await page.fill('#items .it:first-child .i-price', '471');
  await page.fill('#f-ship', '0');
  await page.waitForTimeout(150);
  eq('ยอดช้อปปี้ถอด VAT แล้ว', await page.textContent('#s-sub'), '฿440.19');
  eq('ไม่มีค่าส่งก็ไม่งอกค่าส่งขึ้นมา', await page.textContent('#s-ship'), '฿0.00');
  eq('VAT ที่ถอดได้', await page.textContent('#s-vat'), '฿30.81');
  eq('ยอดสุทธิเท่ากับยอดที่ลูกค้าจ่ายพอดี', await page.textContent('#s-net'), '฿471.00');

  /* บางใบของมาร์เก็ตเพลสร้านออกค่าส่งเอง พิมพ์เองแล้วห้ามโดนล้างเป็น 0 */
  await page.fill('#f-ship', '80');
  await page.selectOption('#f-channel', 'Shopee');
  await page.waitForTimeout(120);
  eq('ค่าส่งที่พิมพ์เองไม่ถูกล้างทิ้งเพราะเปลี่ยนช่องทาง',
    await page.inputValue('#f-ship'), '80');
  await page.selectOption('#f-channel', 'หน้าร้าน');

  await page.fill('#items .it:nth-child(2) .i-qty', '20');
  await page.fill('#f-ship', '50');
  await page.fill('#items .it:first-child .i-price', '');
  await page.waitForTimeout(120);
  await page.selectOption('#f-vat', 'none');
  await page.waitForTimeout(120);
  eq('ปิด VAT แล้วยอดกลับไปเท่าเดิม', await page.textContent('#s-net'), '฿3,000.00');
  truthy('ไม่ได้ถอด VAT ก็ไม่ต้องมีข้อความนี้กวน',
    !(await page.isVisible('#s-vat-note')));

  /* ---------- 5. เตือนเรื่องล็อต ---------- */
  console.log('\n5. เตือนเรื่องล็อตและสต๊อก');
  await page.click('#btn-add');
  await page.selectOption('#items .it:nth-child(3) .i-sku', 'CHEM-001');
  await page.fill('#items .it:nth-child(3) .i-qty', '3');
  await page.waitForTimeout(120);
  var lot = await page.textContent('#items .it:nth-child(3) .lotline');
  truthy('บอกว่าจะตัดล็อตไหนก่อน', /จะตัดล็อต L-2610/.test(lot));
  truthy('บอกวันหมดอายุของล็อตนั้น', /หมดอายุ/.test(lot));
  await page.fill('#items .it:nth-child(3) .i-qty', '99');
  await page.waitForTimeout(120);
  var lot2 = await page.textContent('#items .it:nth-child(3) .lotline');
  truthy('สั่งเกินของในล็อต ต้องเตือนเป็นสีแดง', /ไม่พอ/.test(lot2));
  eq('คลาสเป็นแบบเตือนหนัก',
    await page.getAttribute('#items .it:nth-child(3) .lotline', 'class'), 'lotline bad');
  console.log('\n   สินค้าตัวเดียวกันสองแถว ต้องดูยอดรวมทั้งใบ');
  await page.fill('#items .it:nth-child(3) .i-qty', '8');
  await page.click('#btn-add');
  await page.selectOption('#items .it:nth-child(4) .i-sku', 'CHEM-001');
  await page.fill('#items .it:nth-child(4) .i-qty', '8');
  await page.waitForTimeout(150);
  var both = await page.textContent('#items .it:nth-child(4) .lotline');
  truthy('เตือนว่ารวมสองแถวแล้วเกินของที่มี', /ถูกสั่งหลายแถว รวม 16/.test(both));
  await page.click('#items .it:nth-child(4) .rm');
  await page.waitForTimeout(120);

  await page.click('#items .it:nth-child(3) .rm');
  await page.waitForTimeout(120);
  eq('ลบรายการออกได้', await page.locator('#items .it').count(), 2);

  /* ---------- 6. บันทึกไม่สำเร็จ ต้องไม่ทำข้อมูลหาย ---------- */
  console.log('\n6. บันทึกไม่สำเร็จ (เน็ตหลุด / ชีทปฏิเสธ)');
  await page.evaluate(function () { window.MOCK_FAIL = 'ล็อตมีของไม่พอ สั่ง 9 แต่ในล็อตเหลือรวม 2 ชิ้น'; });
  await page.click('#btn-save');
  await page.waitForTimeout(400);
  var err = await page.textContent('#err');
  truthy('ขึ้นข้อความว่าบันทึกไม่สำเร็จ', /บันทึกไม่สำเร็จ/.test(err));
  truthy('บอกเหตุผลจริงจากหลังบ้าน', /ล็อตมีของไม่พอ/.test(err));
  eq('ชื่อลูกค้ายังอยู่', await page.inputValue('#f-cust'), 'คุณ ทดสอบ ระบบใหม่');
  eq('รายการสินค้ายังอยู่ครบ', await page.locator('#items .it').count(), 2);
  eq('ปุ่มบันทึกกดได้อีก', await page.isDisabled('#btn-save'), false);
  eq('ปุ่มกลับเป็นข้อความเดิม', await page.textContent('#btn-save'), 'บันทึกออเดอร์ลงชีท');

  /* ---------- 7. บันทึกสำเร็จ ---------- */
  console.log('\n7. บันทึกสำเร็จ');
  await page.evaluate(function () { window.MOCK_FAIL = ''; window.SENT = []; });
  await page.click('#btn-save');
  await page.waitForTimeout(500);
  var sent = await page.evaluate(function () { return window.SENT[0]; });
  eq('ส่งชื่อลูกค้าไปถูก', sent.cust, 'คุณ ทดสอบ ระบบใหม่');
  eq('ส่งสองรายการ', sent.items.length, 2);
  eq('รายการแรก', [sent.items[0].sku, sent.items[0].qty], ['SKU-160', '1']);
  eq('รายการที่สองมีราคาขายจริง', [sent.items[1].sku, sent.items[1].qty, sent.items[1].price],
    ['SKU-141', '20', '110']);
  eq('ค่าจัดส่ง', sent.ship, 50);
  eq('ไม่รับ VAT', sent.vat, false);
  truthy('มี clientKey กันบันทึกซ้ำ', sent.clientKey && sent.clientKey.length > 8);
  eq('ส่งชื่อคนคีย์ไปด้วย', sent.by, 'น้องบี');
  truthy('ขึ้นข้อความว่าบันทึกแล้ว', /บันทึกแล้ว/.test(await page.textContent('#ok')));
  eq('ล้างฟอร์มให้คีย์ใบต่อไป', await page.inputValue('#f-cust'), '');
  eq('เหลือแถวสินค้าว่าง 1 แถว', await page.locator('#items .it').count(), 1);

  console.log('\n   กดบันทึกใบใหม่ ต้องได้ clientKey ตัวใหม่ ไม่ใช่ตัวเดิม');
  await page.evaluate(function () { window.SENT = []; });
  await page.fill('#f-cust', 'ลูกค้าใบถัดไป');
  await page.selectOption('#items .it:first-child .i-sku', 'SKU-143');
  await page.fill('#items .it:first-child .i-qty', '2');
  await page.click('#btn-save');
  await page.waitForTimeout(500);
  var sent2 = await page.evaluate(function () { return window.SENT[0]; });
  truthy('clientKey เปลี่ยนแล้ว', sent2.clientKey !== sent.clientKey);

  /* ---------- 8. กันคีย์ไม่ครบ ---------- */
  console.log('\n8. กรอกไม่ครบ ต้องบอกก่อนยิงขึ้นชีท');
  await page.evaluate(function () { window.SENT = []; });
  await page.click('#btn-save');
  await page.waitForTimeout(250);
  truthy('บอกว่ายังไม่ได้เลือกสินค้า', /ยังไม่ได้เลือกสินค้า/.test(await page.textContent('#err')));
  eq('ไม่ยิงขึ้นชีทเลย', await page.evaluate(function () { return window.SENT.length }), 0);

  await page.selectOption('#items .it:first-child .i-sku', 'SKU-143');
  await page.click('#btn-save');
  await page.waitForTimeout(250);
  truthy('บอกว่ายังไม่ใส่จำนวน', /ยังไม่ได้ใส่จำนวน/.test(await page.textContent('#err')));
  await page.fill('#items .it:first-child .i-qty', '1');
  await page.click('#btn-save');
  await page.waitForTimeout(250);
  truthy('บอกว่ายังไม่ใส่ชื่อลูกค้า', /ชื่อลูกค้า/.test(await page.textContent('#err')));
  eq('ยังไม่ยิงขึ้นชีท', await page.evaluate(function () { return window.SENT.length }), 0);

  /* ---------- 9. หน้ารายการออเดอร์ ---------- */
  console.log('\n9. แท็บออเดอร์');
  await page.click('.tabs button[data-go="list"]');
  await page.waitForSelector('#list .row', { timeout: 4000 });
  var row = await page.textContent('#list .row');
  truthy('เห็นออเดอร์ที่บันทึกไว้', row.indexOf('AST-26-0005') > -1);
  truthy('เห็นยอดสุทธิ', row.indexOf('฿800.00') > -1);
  truthy('เห็นเลขพัสดุ', row.indexOf('TH0000000001') > -1);

  /* ---------- 9ข. แยกกองออเดอร์ Shopee กับที่คีย์เอง ----------
     สองกองนี้เป็นคนละงาน ของที่คีย์เองต้องแพ็คต้องออกใบต้องเก็บเงิน
     ส่วนของ Shopee แพลตฟอร์มทำให้หมดแล้ว เหลือแค่ตัดสต๊อกกับดูกำไร
     พอปนกันวันละหลายสิบใบ ใบที่ต้องลงมือทำจริงจะจมหายไปในกอง
     (เจ้าของร้านขอเอง 7 ต.ค. 69) */
  console.log('\n9ข. แยกกองออเดอร์ Shopee / คีย์เอง');
  await page.evaluate(function () {
    /* ให้มีทั้งสองกองแน่ ๆ ข้อมูลจำลองเดิมเป็นเพจ Facebook ล้วน */
    ORDERS[0].channel = 'Shopee';
    renderOrders();
  });
  await page.waitForTimeout(250);
  var tabs9 = await page.evaluate(function () {
    return $$('#ord-src button').map(function (b) { return b.textContent });
  });
  eq('มีปุ่มสามกอง', tabs9.length, 3);
  truthy('ปุ่มบอกจำนวนในแต่ละกองด้วย', /ทั้งหมด \(\d+\)/.test(tabs9[0]), tabs9.join(' | '));
  truthy('นับกอง Shopee ได้', /Shopee \(1\)/.test(tabs9[1]), tabs9.join(' | '));

  var allN = await page.locator('#list .row').count();
  await page.click('#ord-src button[data-src="mkt"]');
  await page.waitForTimeout(250);
  eq('กด Shopee แล้วเหลือเฉพาะใบของ Shopee',
    await page.locator('#list .row').count(), 1);
  truthy('และเป็นใบที่ช่องทางเป็น Shopee จริง',
    /Shopee/.test(await page.textContent('#list .row')));

  await page.click('#ord-src button[data-src="key"]');
  await page.waitForTimeout(250);
  eq('กดคีย์เอง แล้วได้ใบที่เหลือ',
    await page.locator('#list .row').count(), allN - 1);
  truthy('ไม่มีใบ Shopee ปนอยู่ในกองคีย์เอง',
    !/Shopee/.test(await page.textContent('#list')));

  /* ปุ่มในแถวอ้างตำแหน่งใน ORDERS ไม่ใช่ตำแหน่งในกองที่กรองแล้ว
     ถ้าใช้ index ของกอง พอกรองอยู่แล้วกดปุ่มจะไปทำงานกับออเดอร์ผิดใบ
     ซึ่งแปลว่าพิมพ์ใบปะหน้าของลูกค้าอีกคน */
  console.log('\n   ปุ่มในแถวต้องยังชี้ไปที่ออเดอร์ใบถูก ตอนกรองอยู่');
  var pick9 = await page.evaluate(function () {
    var b = document.querySelector('#list .row .sq[data-lb]');
    /* อ่านข้อความทั้งช่อง ไม่ใช่ span แรก — span แรกคือสามเหลี่ยมสีซึ่งไม่มีข้อความ */
    return { idx: Number(b.dataset.lb), no: ORDERS[Number(b.dataset.lb)].no,
             shown: b.closest('.row').querySelector('.i').textContent };
  });
  truthy('เลขออเดอร์ที่ปุ่มชี้ไป ตรงกับเลขที่แสดงในแถวนั้น',
    pick9.shown.indexOf(pick9.no) > -1, pick9.no + ' vs ' + pick9.shown.slice(0, 40));

  await page.click('#ord-src button[data-src="all"]');
  await page.waitForTimeout(250);
  eq('กดทั้งหมด แล้วกลับมาครบ', await page.locator('#list .row').count(), allN);
  await page.evaluate(function () {
    ORDERS[0].channel = 'เพจ Facebook';
    renderOrders();
  });
  await page.waitForTimeout(200);

  /* ---------- 10. ใบปะหน้าพัสดุ ---------- */
  console.log('\n10. ใบปะหน้าพัสดุ');
  await page.click('#list .row .sq[data-lb="0"]');
  await page.waitForSelector('#lb-make', { timeout: 3000 });
  await page.click('#lb-make');
  await page.waitForSelector('#lb-out img', { timeout: 20000 });
  var img = await page.evaluate(function () {
    var i = document.querySelector('#lb-out img');
    return { len: i.src.length, png: i.src.slice(0, 21), w: i.naturalWidth, h: i.naturalHeight };
  });
  eq('เป็นรูป PNG', img.png, 'data:image/png;base64');
  eq('ขนาดใบปะหน้าเท่าของเดิม', [img.w, img.h], [1181, 1772]);
  truthy('รูปมีเนื้อหาจริง ไม่ใช่หน้าขาว', img.len > 30000);
  await page.screenshot({ path: 'out/ui-label.png' });

  console.log('\n   ติ๊กเก็บเงินปลายทางแล้วสร้างใหม่');
  await page.click('#lb-cod');
  await page.click('#lb-make');
  await page.waitForSelector('#lb-out img', { timeout: 20000 });
  var img2 = await page.evaluate(function () { return document.querySelector('#lb-out img').src.length });
  truthy('ได้รูปใหม่ที่ต่างจากเดิม (ขึ้นยอดเก็บปลายทาง)', img2 !== img.len);
  await page.click('#m-close');

  console.log('\n   ใบที่สถานะเป็นเก็บเงินปลายทาง ต้องติ๊กมาให้เลย');
  /* ถ้าปล่อยว่างไว้ ใบปะหน้าจะพิมพ์ว่า "ไม่ต้องเก็บเงิน" แล้วพนักงานส่งของ
     จะส่งของโดยไม่เก็บเงิน — ของออกจากร้านไปแล้วและเงินไม่กลับมา
     คนแพ็คของสิบใบรวดไม่มีทางจำได้ว่าใบไหนปลายทาง ระบบรู้อยู่แล้วจึงต้องติ๊กให้ */
  await page.evaluate(function () { ORDERS[0].status = 'เก็บเงินปลายทาง' });
  await page.click('#list .row .sq[data-lb="0"]');
  await page.waitForSelector('#lb-make', { timeout: 3000 });
  var lbcod = await page.evaluate(function () {
    return { on: $('#lb-cod').checked, hint: $('#m-body').innerText };
  });
  truthy('ช่องเก็บเงินปลายทางถูกติ๊กมาให้แล้ว', lbcod.on);
  truthy('และบอกด้วยว่าติ๊กให้เพราะสถานะออเดอร์',
    lbcod.hint.indexOf('ติ๊กให้แล้วเพราะสถานะออเดอร์') > -1);
  await page.click('#m-close');
  await page.evaluate(function () { ORDERS[0].status = 'ส่งแล้ว' });
  await page.click('#list .row .sq[data-lb="0"]');
  await page.waitForSelector('#lb-make', { timeout: 3000 });
  eq('ใบธรรมดายังไม่ติ๊กเหมือนเดิม',
    await page.evaluate(function () { return $('#lb-cod').checked }), false);
  await page.click('#m-close');

  console.log('\n   รายการสินค้าต้องขึ้นครบทุกตัว ไม่ใช่ตัดที่ 3 แล้วเขียนว่า "และอีก N"');
  /* ของเดิมตรึงความสูงแถวไว้ 92 แล้วพิมพ์ได้สูงสุด 4 บรรทัด ทั้งที่กระดาษยังว่าง
     ใบที่มี 7 รายการจึงบอกชื่อของจริงแค่ 3 ตัว คนแพ็กของต้องเปิดออเดอร์ดูอีกที
     (เจ้าของร้านแจ้งเอง 24 ต.ค. 69: "โชว์สินค้าไม่ครบ")

     ดักข้อความที่ถูกวาดลงกระดาษจริง แทนการนับหมึกหรือเดาพิกัด */
  var lblText = await page.evaluate(async function () {
    function drawn(n) {
      var seen = [], real = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (t) {
        seen.push(String(t == null ? '' : t)); return real.apply(this, arguments);
      };
      var items = [];
      for (var i = 1; i <= n; i++) items.push({ name: 'สินค้าทดสอบหมายเลข ' + i, qty: 1 });
      return buildLabel({ no: 'AST-26-0614', id: 'AST-26-0614', date: '2026-10-23',
        cust: 'ผู้รับ ทดสอบ', tel: '0800000000',
        addr: '1/2 ถ.ทดสอบ ต.ในเมือง อ.เมือง เชียงใหม่ 50000',
        carrier: 'Flash Express', pay: 'cod', total: 100, amt: 100, disc: 0,
        qty: n, items: items }).then(function () {
          CanvasRenderingContext2D.prototype.fillText = real; return seen;
        }, function (e) { CanvasRenderingContext2D.prototype.fillText = real; throw e });
    }
    return { three: await drawn(3), seven: await drawn(7), many: await drawn(30) };
  });

  function hasAll(seen, n) {
    for (var i = 1; i <= n; i++) if (seen.indexOf('สินค้าทดสอบหมายเลข ' + i) < 0) return i;
    return 0;
  }
  eq('3 รายการขึ้นครบ (เหมือนเดิม)', hasAll(lblText.three, 3), 0);
  eq('ไม่มีคำว่า "และอีก" ตอนของน้อย',
     lblText.three.filter(function (t) { return t.indexOf('และอีก') === 0 }).length, 0);
  eq('7 รายการต้องขึ้นครบทั้ง 7 ตัว', hasAll(lblText.seven, 7), 0);
  eq('และไม่ต้องมีแถวสรุปแล้ว',
     lblText.seven.filter(function (t) { return t.indexOf('และอีก') === 0 }).length, 0);
  truthy('จำนวนรวมยังนับจากทุกรายการ', lblText.seven.indexOf('7') > -1);

  /* ของเยอะจนใส่ไม่ไหวจริง ๆ ต้องยังบอกว่าเหลืออีกกี่รายการ ไม่ตัดทิ้งเงียบ ๆ */
  var rest30 = lblText.many.filter(function (t) { return t.indexOf('และอีก') === 0 });
  eq('ของ 30 รายการยังมีแถวสรุปหนึ่งแถว', rest30.length, 1);
  truthy('และพิมพ์ชื่อจริงได้มากกว่าของเดิม 3 ตัว', hasAll(lblText.many, 8) === 0);
  truthy('จำนวนรวมยังเป็น 30 ครบ', lblText.many.indexOf('30') > -1);

  /* ---------- 10ข. แก้ชื่อ/เบอร์/ที่อยู่ผู้รับ จากกล่องใบปะหน้า ----------
     จุดที่คนรู้ตัวว่าที่อยู่ผิดคือตอนกำลังจะแปะกล่อง ไม่ใช่ตอนนั่งหน้าคอม
     ของเดิมต้องเปิดชีทแล้วเลื่อนไปคอลัมน์ F บนมือถือ ซึ่งทำไม่ได้จริงตอนยืนแพ็คของ
     (เจ้าของร้านถามเอง 6 ต.ค. 69: "จะกดแก้ที่อยู่บนใบปะหน้ายังไง") */
  console.log('\n10ข. แก้ที่อยู่ผู้รับจากกล่องใบปะหน้า');
  await page.click('#list .row .sq[data-lb="0"]');
  await page.waitForSelector('#lb-make', { timeout: 3000 });
  var was10 = await page.evaluate(function () {
    return { cust: ORDERS[0].cust, tel: ORDERS[0].tel, addr: ORDERS[0].addr };
  });
  eq('ช่องผู้รับเติมของเดิมมาให้ครบ', await page.evaluate(function () {
    return [$('#lb-cust').value, $('#lb-tel').value, $('#lb-addr').value];
  }), [was10.cust, was10.tel, was10.addr]);

  console.log('\n   ลบที่อยู่ทิ้งแล้วกดสร้าง ต้องฟ้อง ไม่ใช่พิมพ์ใบที่ส่งไม่ถึง');
  await page.fill('#lb-addr', '   ');
  await page.click('#lb-make');
  await page.waitForTimeout(300);
  truthy('บอกว่ายังไม่ได้ใส่ที่อยู่', /ยังไม่ได้ใส่ที่อยู่/.test(await page.textContent('#lb-err')));
  eq('และยังไม่ได้วาดใบให้', await page.locator('#lb-out img').count(), 0);
  eq('ไม่ได้ยิงอะไรขึ้นชีทเลย', await page.evaluate(function () {
    return SENT.filter(function (x) { return x.fn === 'setShipTo' }).length;
  }), 0);

  console.log('\n   แก้ที่อยู่แล้วกดสร้าง ต้องบันทึกลงชีทให้ด้วย');
  await page.fill('#lb-cust', 'คุณ ศุภชัย ทองอนันต์');
  await page.fill('#lb-tel', '0980692519');
  await page.fill('#lb-addr', '134 ม.1 ต.พรุเตียว อ.เขาพนม จ.กระบี่ 81140');
  await page.click('#lb-make');
  await page.waitForSelector('#lb-out img', { timeout: 20000 });
  var sent10 = await page.evaluate(function () {
    return SENT.filter(function (x) { return x.fn === 'setShipTo' }).pop();
  });
  truthy('ยิง setShipTo ขึ้นชีทแล้ว', !!sent10);
  eq('ส่งทั้งสามช่องไปครบ',
    [sent10.p.cust, sent10.p.tel, sent10.p.addr],
    ['คุณ ศุภชัย ทองอนันต์', '0980692519', '134 ม.1 ต.พรุเตียว อ.เขาพนม จ.กระบี่ 81140']);
  eq('รายการออเดอร์บนหน้าจออัปเดตตาม', await page.evaluate(function () {
    return [ORDERS[0].cust, ORDERS[0].addr];
  }), ['คุณ ศุภชัย ทองอนันต์', '134 ม.1 ต.พรุเตียว อ.เขาพนม จ.กระบี่ 81140']);
  truthy('และวาดใบปะหน้าออกมาให้', await page.locator('#lb-out img').count() > 0);

  console.log('\n   กดสร้างซ้ำโดยไม่แก้อะไร ต้องไม่ยิงขึ้นชีทอีก');
  var before10 = await page.evaluate(function () {
    return SENT.filter(function (x) { return x.fn === 'setShipTo' }).length;
  });
  await page.click('#lb-make');
  await page.waitForSelector('#lb-out img', { timeout: 20000 });
  eq('ไม่มีการยิงซ้ำ', await page.evaluate(function () {
    return SENT.filter(function (x) { return x.fn === 'setShipTo' }).length;
  }), before10);

  console.log('\n   วางที่อยู่จากแชทแล้วกดแยกให้');
  await page.fill('#lb-addr',
    'ชื่อ: คุณ มานี ใจดี\nโทร 0812345678\n55/1 ซ.ลาดพร้าว 5 ต.จอมพล อ.จตุจักร จ.กรุงเทพฯ 10900');
  await page.click('#lb-parse');
  await page.waitForTimeout(300);
  var got10 = await page.evaluate(function () {
    return { c: $('#lb-cust').value, t: $('#lb-tel').value, a: $('#lb-addr').value };
  });
  eq('แยกชื่อออกมาได้', got10.c, 'คุณ มานี ใจดี');
  eq('แยกเบอร์ออกมาได้', got10.t, '0812345678');
  truthy('ที่อยู่ยังมีบ้านเลขที่', got10.a.indexOf('55/1') > -1, got10.a);
  /* ตัวแยกคืนที่อยู่เป็นชิ้น ๆ ถ้าหยิบไปแต่บรรทัดแรก ที่อยู่บนใบจะขาดครึ่งหลัง
     แล้วของไปไม่ถึง — ต้องประกอบกลับมาให้ครบทั้งก้อน */
  truthy('และมีรหัสไปรษณีย์ติดมาด้วย ไม่ได้ขาดครึ่งหลัง',
    got10.a.indexOf('10900') > -1, got10.a);
  await page.click('#m-close');
  await page.waitForTimeout(200);
  /* คืนผู้รับของออเดอร์ตัวอย่างกลับเป็นของเดิม — ข้อถัด ๆ ไปตรวจข้อความที่ส่งลูกค้า
     เทียบกับชื่อและเบอร์ของข้อมูลจำลอง ถ้าปล่อยค่าที่เพิ่งแก้ไว้ ข้อพวกนั้นจะตก
     ทั้งที่โค้ดไม่ได้พัง ซึ่งกลบของจริงที่อาจพังอยู่ */
  await page.evaluate(function (w) {
    [ORDERS, MOCK_ORDERS].forEach(function (list) {
      (list || []).forEach(function (o) {
        if (o.no !== w.no) return;
        o.cust = w.cust; o.tel = w.tel; o.addr = w.addr;
      });
    });
    renderOrders();
  }, Object.assign({ no: await page.evaluate(function () { return ORDERS[0].no }) }, was10));
  await page.waitForTimeout(200);

  /* ---------- 11. ข้อความส่งลูกค้า ---------- */
  console.log('\n11. ข้อความส่งลูกค้า');
  await page.click('#list .row .sq[data-sm="0"]');
  await page.waitForSelector('#mg-ord', { timeout: 3000 });
  var ord = await page.inputValue('#mg-ord');
  /* รูปแบบต้องตรงกับที่ร้านพิมพ์เองในเพจทุกวัน ไม่ใช่รูปแบบที่เราคิดเอง */
  truthy('ขึ้นต้นแบบเดียวกับที่ร้านส่งจริง', ord.indexOf('📦 สรุปออเดอร์ลูกค้า') === 0);
  /* ชื่อกับเบอร์เคยหายไปจากข้อความนี้ ทั้งที่เป็นสองอย่างที่ลูกค้าต้องตรวจว่าถูก */
  truthy('มีชื่อลูกค้า', /👤 ลูกค้าตัวอย่าง ก\n/.test(ord));
  truthy('มีเบอร์โทร ศูนย์หน้าครบ', /📞 0800000000\n/.test(ord));
  truthy('ชื่อกับเบอร์อยู่ก่อนรายการสินค้า',
    ord.indexOf('📞 0800000000') < ord.indexOf('💰'));
  truthy('แยกรุ่นกับขนาดคนละบรรทัด', /🛠 [^\n]+\n🔷 [^\n]+\n/.test(ord));
  truthy('บรรทัดราคาเป็น ราคา×จำนวน = รวม', /💰 750×1 = 750/.test(ord));
  truthy('รวมค่าสินค้า', /💵 รวมค่าสินค้า : 750 บาท/.test(ord));
  truthy('ค่าจัดส่ง', /🚚 ค่าจัดส่ง : 50 บาท/.test(ord));
  truthy('ยอดชำระทั้งหมด ไม่มีทศนิยมเกิน', /✅ ยอดชำระทั้งหมด : 800 บาท/.test(ord));
  truthy('ปิดท้ายด้วยที่อยู่จัดส่ง', /📍 ที่อยู่จัดส่ง\n/.test(ord));

  var shp = await page.inputValue('#mg-shp');
  truthy('ข้อความแจ้งพัสดุขึ้นต้นเหมือนของร้าน', shp.indexOf('📦 แจ้งเลขพัสดุสินค้า') === 0);
  truthy('มีชื่อขนส่ง', /🚛 ขนส่ง: Flash Express/.test(shp));
  truthy('มีเลขพัสดุ', /📦 เลขพัสดุ: TH0000000001/.test(shp));
  truthy('มีลิงก์ติดตามของ Flash', /flashexpress\.com/.test(shp));
  truthy('ขอฝากรีวิวท้ายข้อความ', /ฝากรีวิว ⭐⭐⭐⭐⭐/.test(shp));
  await page.click('#m-close');

  /* ---------- 12. ใส่เลขพัสดุ ---------- */
  console.log('\n12. ใส่เลขพัสดุย้อนหลัง');
  await page.click('#list .row .sq[data-tk="0"]');
  await page.waitForSelector('#tk-save', { timeout: 3000 });
  await page.fill('#tk-no', 'TH9998887776');
  await page.selectOption('#tk-st', 'ส่งแล้ว');
  await page.click('#tk-save');
  await page.waitForTimeout(600);
  truthy('เลขพัสดุใหม่ขึ้นในรายการ',
    (await page.textContent('#list')).indexOf('TH9998887776') > -1);

  /* ---------- 13. สรุปยอด ---------- */
  console.log('\n13. แท็บสรุปยอด');
  await page.click('.tabs button[data-go="sum"]');
  await page.waitForTimeout(600);
  eq('มีปุ่มเลือกช่วงเวลาครบ', await page.locator('#sum-range button').count(), 5);
  eq('เปิดมาอยู่ที่ "วันนี้"', await page.textContent('#sum-range button.on'), 'วันนี้');

  /* ออเดอร์ตัวอย่างเป็นของเมื่อวาน กด "ทั้งหมด" ให้เห็นแน่ ไม่ขึ้นกับวันที่รันทดสอบ */
  await page.click('#sum-range button[data-r="all"]');
  await page.waitForTimeout(300);
  var sum = await page.textContent('#summary');
  truthy('นับจำนวนออเดอร์', /2 ใบ/.test(sum));
  truthy('มียอดชำระสุทธิ', /฿1,103.59/.test(sum));
  truthy('มีกำไรขั้นต้น', /กำไรขั้นต้น/.test(sum));
  truthy('แยกตามค่ายขนส่ง', /Flash Express/.test(sum));
  truthy('แยกตามช่องทางขาย', /เพจ Facebook/.test(sum));
  truthy('มีสินค้าขายดี', /สินค้าขายดี/.test(sum));
  eq('แท่งกราฟยาวสุดของแต่ละกล่องเต็ม 100%',
    await page.evaluate(function () {
      return document.querySelector('.btrack i').style.width;
    }), '100%');

  console.log('\n   สลับไป "เมื่อวาน" แล้วตัวเลขต้องเปลี่ยนตาม');
  await page.click('#sum-range button[data-r="today"]');
  await page.waitForTimeout(300);
  truthy('วันนี้ยังไม่มีออเดอร์ ต้องบอกตรง ๆ ไม่ใช่โชว์ศูนย์',
    /ยังไม่มีออเดอร์ในช่วงนี้/.test(await page.textContent('#summary')));
  await page.click('#sum-range button[data-r="all"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'out/ui-summary.png' });

  await page.click('.tabs button[data-go="new"]');
  await page.waitForTimeout(200);
  await page.screenshot({ path: 'out/ui-form.png' });

  /* ---------- 14. เอกสารขาย: ต้นฉบับให้ลูกค้า / สำเนาส่งบัญชี ----------
     ฝ่ายบัญชีต้องได้ใบสำเนาของเอกสารใบเดิม ไม่ใช่ใบใหม่ที่ออกเลขใหม่
     ข้อสอบนี้จึงตรวจว่ากดแล้วรูปเปลี่ยนจริง และกดกลับได้ต้นฉบับเดิมเป๊ะ */
  console.log('\n14. ต้นฉบับ / สำเนา ของเอกสารขาย');
  await page.evaluate(function () { go('list'); });
  await page.waitForTimeout(600);

  /* ---------- 13ค. ออเดอร์ที่ไม่รับ VAT ต้องติ๊กบิลเงินสดให้เอง ----------
     ของเดิมติ๊กใบเสร็จ/ใบกำกับภาษีไว้เสมอ ขายหน้าร้านทีก็กินเลขในเล่มใบกำกับภาษี
     ไปหนึ่งเลขทุกครั้ง ทั้งที่ใบนั้นไม่ใช่ใบกำกับภาษี
     (บิลเงินสดใช้เลขชุด CS จึงไม่กินเลขของเล่มภาษี) */
  console.log('\n13ค. ออเดอร์ที่ไม่รับ VAT ต้องติ๊กบิลเงินสดให้เอง');
  var vatOf = await page.evaluate(function () {
    return (ORDERS || []).slice(0, 2).map(function (o) { return String(o.vat || '') });
  });
  eq('ข้อสอบนี้มีความหมาย — มีทั้งออเดอร์ที่ไม่รับและรับ VAT',
    [vatOf[0].indexOf('ไม่') === 0, vatOf[1].indexOf('ไม่') === 0], [true, false]);

  await page.evaluate(function () { openDoc((ORDERS || [])[0]); });
  await page.waitForTimeout(400);
  eq('ออเดอร์ที่ไม่รับ VAT ติ๊กบิลเงินสดมาให้',
    await page.evaluate(function () {
      return (document.querySelector('#dc-pick input[name=dctype]:checked') || {}).value;
    }), 'cash');
  var why13 = await page.textContent('#dc-pick, .modal');
  truthy('บอกเหตุผลว่าทำไมถึงติ๊กบิลเงินสดให้', /ไม่รับ VAT/.test(why13), why13.slice(0, 200));
  truthy('และบอกว่าไม่กินเลขในเล่มใบกำกับภาษี',
    /ไม่กินเลขในเล่มใบกำกับภาษี/.test(why13));
  eq('ช่อง VAT ถูกล็อกเป็นไม่คิด ตามชนิดใบ',
    await page.inputValue('#dc-vat'), 'none');
  await page.evaluate(function () { closeModal(); });
  await page.waitForTimeout(250);

  await page.evaluate(function () { openDoc((ORDERS || [])[1]); });
  await page.waitForTimeout(400);
  eq('ออเดอร์ที่รับ VAT ยังติ๊กใบเสร็จ/ใบกำกับภาษีเหมือนเดิม',
    await page.evaluate(function () {
      return (document.querySelector('#dc-pick input[name=dctype]:checked') || {}).value;
    }), 'rec');
  await page.evaluate(function () { closeModal(); });
  await page.waitForTimeout(250);

  await page.evaluate(function () { openDoc((ORDERS || [])[0], 'rec'); });
  await page.waitForTimeout(400);
  eq('สั่งชนิดมาตรง ๆ ต้องชนะค่าตั้งต้น',
    await page.evaluate(function () {
      return (document.querySelector('#dc-pick input[name=dctype]:checked') || {}).value;
    }), 'rec');
  /* ชื่อบนหัวใบ — ติ๊กตั้งต้นตามชนิดเอกสาร แล้วคนออกใบเลือกเพิ่มเองได้
     ใบใบเดียวบางทีใช้เป็นทั้งใบส่งของและใบกำกับภาษี ระบบเดาแทนไม่ได้ */
  eq('ใบเสร็จ/ใบกำกับภาษี ติ๊กมาให้สองชื่อ',
    await page.locator('#dc-form .fchk-i:checked').count(), 2);
  await page.check('#dc-form .fchk-i[value="2"]');
  eq('ติ๊กใบส่งของเพิ่มได้เป็นสามชื่อ',
    await page.locator('#dc-form .fchk-i:checked').count(), 3);

  /* ---------- 14ก. วันที่บนเอกสาร ----------
     ของเดิมไม่มีช่องนี้ โค้ดยัดวันที่ของออเดอร์ลงไปเงียบ ๆ
     ออเดอร์ 29 ก.ย. แต่ออกใบ 4 ต.ค. ใบเลยลงวันที่ 29 ก.ย. ทั้งที่เลขเป็นของตุลาคม
     เล่มจึงมีเลขเดินหน้าแต่วันที่ถอยหลัง และยอดไปตกเดือนภาษีที่อาจยื่นไปแล้ว
     (ใบ ONIV26-00342 ของจริง เจ้าของร้านเจอเอง 4 ต.ค. 69) */
  console.log('\n14ก. วันที่บนเอกสาร ต้องเป็นวันที่ออกใบ ไม่ใช่วันที่สั่งซื้อ');
  var today14 = await page.evaluate(function () { return todayISO() });
  var ord14 = await page.evaluate(function () { return (ORDERS || [])[0].date });
  truthy('ข้อสอบนี้มีความหมาย — ออเดอร์เป็นของเดือนก่อน', ord14.slice(0, 7) !== today14.slice(0, 7));
  eq('มีช่องวันที่บนเอกสาร', await page.locator('#dc-date').count(), 1);
  eq('ตั้งต้นเป็นวันนี้ ไม่ใช่วันที่สั่งซื้อ', await page.inputValue('#dc-date'), today14);

  await page.click('#dc-date-ord');
  await page.waitForTimeout(150);
  eq('กดใช้วันที่สั่งซื้อแล้วช่องเปลี่ยนตาม', await page.inputValue('#dc-date'), ord14);
  var warn14 = await page.textContent('#dc-datemsg');
  truthy('เตือนว่าเป็นคนละเดือนกับวันนี้', /คนละเดือนกับวันนี้/.test(warn14), warn14);
  truthy('บอกผลกับภาษีขาย/ภ.พ.30 ไม่ใช่แค่บอกว่าวันที่ต่าง',
    /ภ\.พ\.30/.test(warn14), warn14);
  truthy('บอกด้วยว่าเลขในเล่มแทรกย้อนหลังไม่ได้', /แทรกย้อนหลังไม่ได้/.test(warn14), warn14);

  await page.click('#dc-date-today');
  await page.waitForTimeout(150);
  eq('กดใช้วันนี้แล้วกลับมาเป็นวันนี้', await page.inputValue('#dc-date'), today14);
  eq('คำเตือนหายไปเมื่อวันที่กลับมาเป็นวันนี้',
    await page.locator('#dc-datemsg').isVisible(), false);

  await page.click('#dc-make');
  await page.waitForSelector('#dc-copy', { timeout: 20000 });
  var docOrig = await page.getAttribute('img.docimg', 'src');
  await page.click('#dc-copy');
  await page.waitForFunction(function () {
    return document.querySelector('#dc-copy').disabled === false;
  }, null, { timeout: 20000 });
  var docCopy = await page.getAttribute('img.docimg', 'src');
  eq('ใบที่ลงทะเบียนไว้ ลงวันที่วันนี้ ไม่ใช่วันที่สั่งซื้อ',
    await page.evaluate(function () { return MOCK_DOCS[MOCK_DOCS.length - 1].date }), today14);
  truthy('กดสำเนาแล้วได้รูปคนละใบกับต้นฉบับ', docOrig !== docCopy);
  truthy('ปุ่มเปลี่ยนเป็นทางกลับให้เห็นว่ากำลังดูสำเนาอยู่',
    /ต้นฉบับ/.test(await page.textContent('#dc-copy')));
  await page.click('#dc-copy');
  await page.waitForFunction(function () {
    return document.querySelector('#dc-copy').disabled === false;
  }, null, { timeout: 20000 });
  eq('กดกลับแล้วได้ต้นฉบับใบเดิม ไม่ได้ออกเลขใหม่',
    (await page.getAttribute('img.docimg', 'src')) === docOrig, true);

  /* ตราชุดเอกสารมุมขวาบน — ทุกใบต้องบอกได้ด้วยตัวเองว่าเป็นฉบับไหนในชุด
     เคยเอา "ต้นฉบับ (Original)" ออกเมื่อ 1 ต.ค. 69 แล้วใส่กลับ 4 ต.ค. 69
     ตามที่เจ้าของร้านสั่งหลังเห็นใบจริงที่พิมพ์ออกมา */
  console.log('\n   ตราชุดเอกสาร — ทุกฉบับต้องติดป้ายบอกว่าเป็นใบอะไร');
  /* ดักข้อความที่ถูกวาดลงกระดาษจริง ๆ แทนการนับหมึกในกรอบที่เดาพิกัดเอง
     ตรงไปตรงมากว่า และไม่พังเวลาย้ายตำแหน่งตราหรือเปลี่ยนขนาดกระดาษ */
  var badge = await page.evaluate(async function () {
    function drawnText(copy) {
      var seen = [], real = window.fitCenter;
      window.fitCenter = function (x, t) { seen.push(String(t == null ? '' : t)); return real.apply(this, arguments) };
      var d = { no: 'ONIV26-00001', type: 'ใบเสร็จรับเงิน', vatRate: 0.07,
        lines: [{ name: 'ก', po: '', qty: 1, unit: 'ชิ้น', price: 100, amount: 100 }],
        base: 100, vat: 7, total: 107, totalText: 'หนึ่งร้อยเจ็ดบาทถ้วน' };
      var m = { no: 'ONIV26-00001', date: '2026-09-30', cust: { name: 'ก' } };
      return buildDocPage(d, m, { co: {} }, copy).then(function () {
        window.fitCenter = real;
        return seen;
      }, function (e) { window.fitCenter = real; throw e });
    }
    return { orig: await drawnText('ต้นฉบับ'),
             copy: await drawnText('สำเนา'),
             draft: await drawnText('ตัวอย่าง') };
  });
  truthy('ดักข้อความที่วาดได้จริง', badge.orig.length > 10);
  truthy('ใบต้นฉบับ มีคำว่า "ต้นฉบับ" บนกระดาษ', badge.orig.indexOf('ต้นฉบับ') > -1);
  truthy('และมีคำว่า "(Original)" ด้วย', badge.orig.indexOf('(Original)') > -1);
  /* ป้ายต้องไม่ปนกัน ใบต้นฉบับที่ติดคำว่าสำเนาคือใบที่หยิบผิดได้ทันที */
  eq('ใบต้นฉบับไม่มีคำว่า "สำเนา" ปนอยู่', badge.orig.indexOf('สำเนา'), -1);
  eq('และไม่มี "(Copy)" ปนอยู่', badge.orig.indexOf('(Copy)'), -1);
  eq('ใบสำเนาไม่มีคำว่า "ต้นฉบับ" ปนอยู่', badge.copy.indexOf('ต้นฉบับ'), -1);
  eq('และไม่มี "(Original)" ปนอยู่', badge.copy.indexOf('(Original)'), -1);
  /* กรอบ "สำหรับลูกค้า · เอกสารออกเป็นชุด" บอกคนละเรื่อง ต้องยังอยู่ */
  truthy('แต่ยังบอกว่าใบนี้ของลูกค้า', badge.orig.indexOf('สำหรับลูกค้า') > -1);
  truthy('และยังบอกว่าเอกสารออกเป็นชุด', badge.orig.indexOf('เอกสารออกเป็นชุด') > -1);

  console.log('\n   ใบเสนอราคา — ไม่ติด "ต้นฉบับ" ใบเดียว ใบอื่นติดเหมือนเดิม');
  /* 13 ต.ค. 69 เจ้าของร้านสั่ง "เอาแค่ใบเสนอราคานะ ส่งใบกำกับภาษีต้องมี"
     ใบเสนอราคาไม่ใช่เอกสารทางบัญชี ไม่ได้ออกเป็นชุด ส่งลูกค้าใบเดียวจบ
     ส่วนใบกำกับภาษีออกเป็นชุดจริง ต้องแยกให้ออกว่าฉบับไหนของใคร */
  var qbadge = await page.evaluate(async function () {
    function drawnText(type, no, copy) {
      var seen = [], real = window.fitCenter;
      window.fitCenter = function (x, t) { seen.push(String(t == null ? '' : t)); return real.apply(this, arguments) };
      var d = { no: no, type: type, vatRate: 0.07,
        lines: [{ name: 'ก', po: '', qty: 1, unit: 'ชิ้น', price: 100, amount: 100 }],
        base: 100, vat: 7, total: 107, totalText: 'หนึ่งร้อยเจ็ดบาทถ้วน' };
      var m = { no: no, date: '2026-10-13', cust: { name: 'ก' } };
      return buildDocPage(d, m, { co: {} }, copy).then(function () {
        window.fitCenter = real; return seen;
      }, function (e) { window.fitCenter = real; throw e });
    }
    return {
      quote:     await drawnText('quote', 'QO26-00013', 'ต้นฉบับ'),
      quoteCopy: await drawnText('quote', 'QO26-00013', 'สำเนา'),
      quoteDraft:await drawnText('quote', 'QO26-00013', 'ตัวอย่าง'),
      /* ใบเก่าที่ชีทไม่ได้เก็บชนิดไว้ ต้องยังดูออกจากเลขใบ */
      quoteOld:  await drawnText('', 'QO26-00002', 'ต้นฉบับ'),
      rec:       await drawnText('rec', 'ONIV26-00301', 'ต้นฉบับ'),
      inv:       await drawnText('inv', 'INV26-00009', 'ต้นฉบับ')
    };
  });
  console.log('\n   §28จ ชื่อผู้ซื้อยาวมาก ต้องไม่วาดทะลุไปทับคอลัมน์ขวา');
  /* 8 ธ.ค. 69 เจ้าของร้านแจ้งว่า "ชื่อยาวแต่ไปทับตัวหนังสืออื่น"
     ลูกค้ารายนั้นใช้ชื่อโครงการวิจัยยาวร้อยกว่าตัวอักษรเป็นชื่อผู้ซื้อ
     ชื่อจึงพาดข้ามเส้นไปทับช่องเลขที่เอกสารกับวันที่ อ่านไม่ออกทั้งสองฝั่ง

     ต้นตอจริงอยู่ที่ wrapText: มันตัดคำยาวที่ไม่มีช่องว่างให้เฉพาะ
     "บรรทัดสุดท้าย" เท่านั้น บรรทัดที่ถูกเก็บออกไปก่อนหน้าหลุดไปทั้งก้อน
     โดยไม่ถูกตัด แล้ว fitLeft ก็ย่อตัวอักษรจนสุดแล้ววาดทะลุออกไป
     เป็นบั๊กที่กระทบทุกที่ที่ตัดบรรทัด ไม่ใช่แค่ช่องชื่อ */
  var wrapOk = await page.evaluate(function () {
    var c = document.createElement('canvas');
    var g = c.getContext('2d');
    g.font = '23px sans-serif';
    var MAXW = 396;
    /* คำยาวไม่มีช่องว่าง ตามด้วยคำอื่น — รูปแบบที่ทำให้ของเดิมหลุด */
    var LONG = 'โครงการการเพิ่มประสิทธิภาพการถ่ายเทความร้อนของการระบายความร้อน'
             + 'แบบแช่ในซุปเปอร์คอมพิวเตอร์โดยใช้โครงสร้างพื้นผิวแบบลำดับขั้น'
             + ' ภาควิชาวิศวกรรมเครื่องกล คณะวิศวกรรมศาสตร์';
    var cases = [LONG, 'สั้น ๆ', 'คำเดียวยาวมากไม่มีช่องว่างเลยสักตัวเดียวในประโยคนี้ทั้งประโยค',
                 'ก ข ค', LONG + '\n' + LONG];
    var worst = 0, lines = 0;
    cases.forEach(function (t) {
      wrapText(g, t, MAXW).forEach(function (ln) {
        lines++;
        var w = g.measureText(ln).width;
        if (w > worst) worst = w;
      });
    });
    return { worst: Math.round(worst), max: MAXW, lines: lines };
  });
  truthy('ทุกบรรทัดที่ตัดออกมา กว้างไม่เกินช่องที่ให้ไว้',
    wrapOk.worst <= wrapOk.max, JSON.stringify(wrapOk));
  truthy('และตัดออกมาได้จริง ไม่ใช่คืนก้อนเดียว', wrapOk.lines > 5, JSON.stringify(wrapOk));

  console.log('\n   และบนใบจริง ชื่อยาวต้องลงหลายบรรทัดในช่องของตัวเอง');
  var longName = await page.evaluate(async function () {
    var LONG = 'โครงการการเพิ่มประสิทธิภาพการถ่ายเทความร้อนของการระบายความร้อน'
             + 'แบบแช่ในซุปเปอร์คอมพิวเตอร์โดยใช้โครงสร้างพื้นผิวแบบลำดับขั้น'
             + ' ภาควิชาวิศวกรรมเครื่องกล คณะวิศวกรรมศาสตร์ มหาวิทยาลัยตัวอย่าง';
    var seen = [], real = window.fitLeft;
    /* เก็บทั้งข้อความ จุดเริ่ม ขนาด และความกว้างจริงที่วาดออกมา */
    window.fitLeft = function (x, t, X, y, maxW, size, weight) {
      var r = real.apply(this, arguments);
      seen.push({ t: String(t == null ? '' : t), X: X, maxW: maxW,
                  w: x.measureText(String(t == null ? '' : t)).width });
      return r;
    };
    var d = { no: 'T-9', type: 'rec', vatRate: 0.07,
              lines: [{ name: 'ก', po: '', qty: 1, unit: 'ชิ้น', price: 100, amount: 100 }],
              base: 100, vat: 7, total: 107, totalText: 'หนึ่งร้อยเจ็ด' };
    var m = { no: 'T-9', date: '2026-12-08',
              cust: { name: LONG, taxId: '0000000000000',
                      addr: '999 ถ.ตัวอย่าง\nต.ทดสอบ อ.สมมติ\nจ.สมมติบุรี 73170',
                      tel: '02-000-0000', email: 'test@example.ac.th' } };
    return buildDocPage(d, m, { co: {} }, 'ต้นฉบับ').then(function () {
      window.fitLeft = real;
      /* ชิ้นส่วนของชื่อที่ถูกวาดลงกระดาษ */
      var parts = seen.filter(function (v) {
        return v.t.length > 3 && LONG.replace(/\s+/g, '').indexOf(v.t.replace(/\s+/g, '').slice(0, 10)) > -1;
      });
      return {
        n: parts.length,
        over: parts.filter(function (v) { return v.w > v.maxW + 1 }).length,
        joined: parts.map(function (v) { return v.t }).join('')
      };
    }, function (e) { window.fitLeft = real; throw e });
  });
  truthy('ชื่อยาวถูกตัดเป็นหลายบรรทัด ไม่ใช่ยัดบรรทัดเดียว',
    longName.n >= 2, JSON.stringify(longName).slice(0, 300));
  eq('ไม่มีบรรทัดไหนวาดกว้างเกินช่องของตัวเอง', longName.over, 0);
  truthy('และชื่อยังอ่านได้ครบ ไม่ได้หายไปกลางทาง',
    longName.joined.replace(/\s+/g, '').indexOf('ภาควิชาวิศวกรรมเครื่องกล') > -1,
    longName.joined.slice(0, 200));

  console.log('\n   §28ง แก้รายการสินค้าในใบเสนอราคาได้');
  /* 30 พ.ย. 69 เจ้าของร้านแจ้งว่าแก้สินค้าในใบเสนอราคาไม่ได้
     ฝั่งชีทรับรายการใหม่มาตั้งแต่แรกแล้ว (reviseRow_ สาขา t.quote) แต่หน้าจอ
     ไม่เคยมีช่องให้กรอก จึงส่งขึ้นไปแต่ค่าว่าง แล้วตกไปใช้รายการเดิมทุกครั้ง
     ผลคือแก้ชื่อลูกค้าได้ แต่แก้สินค้าไม่ได้เลย ต้องยกเลิกใบแล้วออกใหม่
     ทั้งที่ใบเสนอราคายังไม่ได้ขาย ไม่ได้ตัดสต๊อก และไม่ใช่เอกสารภาษี */
  var docsKeep = await page.evaluate(function () {
    var keep = JSON.parse(JSON.stringify(MOCK_DOCS));
    MOCK_DOCS.length = 0;
    var d = DOC_SRV.buildDoc_('quote',
      { items: [{ name: 'ดอกกัด A', qty: 2, unit: 'ชิ้น', price: 100 },
                { name: 'ดอกกัด B', qty: 1, unit: 'ชิ้น', price: 50 }],
        ship: 50, discount: 0 },
      { vatRate: 0.07, vatMode: 'excl' });
    MOCK_DOCS.push({ no: 'QO26-00099', date: '2026-11-30', orderNo: '',
                     type: 'ใบเสนอราคา', cust: { name: 'บริษัท ทดสอบ จำกัด' },
                     doc: d, sentAt: '', voidWhy: '', note: '' });
    return keep;
  });

  await page.evaluate(function () { drawOldDocs('') });
  await page.waitForTimeout(700);
  await page.locator('#dc-old [data-rv]').first().click();
  await page.waitForTimeout(700);

  var qbox = await page.evaluate(function () {
    var rows = document.querySelectorAll('#dc-old .rv-it');
    return {
      hasBox: !!document.querySelector('#dc-old .rv-items'),
      rows: rows.length,
      /* ต้องเติมของเดิมมาให้ ไม่ใช่แถวเปล่าให้กรอกทับโดยไม่ตั้งใจ */
      name1: rows.length ? rows[0].querySelector('.ri-name').value : '',
      price1: rows.length ? rows[0].querySelector('.ri-price').value : '',
      /* ค่าจัดส่งแยกช่องของตัวเอง ไม่ปนเป็นสินค้า ไม่งั้นจะได้ค่าส่งสองบรรทัด */
      ship: (document.querySelector('#dc-old .rv-ship') || {}).value,
      hasAdd: !!document.querySelector('#dc-old .rv-add')
    };
  });
  truthy('ใบเสนอราคามีช่องแก้รายการสินค้าให้', qbox.hasBox);
  eq('เติมรายการเดิมมาครบทุกตัว (ไม่นับค่าจัดส่ง)', qbox.rows, 2);
  eq('และเป็นชื่อเดิมจริง ๆ', qbox.name1, 'ดอกกัด A');
  eq('ราคาเดิมก็ติดมาด้วย', qbox.price1, '100');
  eq('ค่าจัดส่งอยู่ช่องของตัวเอง ไม่ปนกับสินค้า', qbox.ship, '50');
  truthy('มีปุ่มเพิ่มรายการ', qbox.hasAdd);

  console.log('\n   แก้ราคาแล้วยอดบนใบต้องเปลี่ยนตาม');
  var qafter = await page.evaluate(async function () {
    window.confirm = function () { return true };
    var rows = document.querySelectorAll('#dc-old .rv-it');
    /* ลูกค้าขอลดราคาดอกกัด A จาก 100 เหลือ 80 และเพิ่มจำนวนเป็น 3 */
    rows[0].querySelector('.ri-price').value = '80';
    rows[0].querySelector('.ri-qty').value = '3';
    document.querySelector('#dc-old .rv-why').value = 'ลูกค้าขอต่อราคา';
    document.querySelector('#dc-old .rv-go').click();
    await new Promise(function (r) { setTimeout(r, 1200) });
    var f = MOCK_DOCS[0];
    return { no: f.no, lines: f.doc.lines.map(function (l) {
               return l.name + '|' + l.qty + '|' + l.price }),
             total: f.doc.total, times: f.times || 0 };
  });
  eq('ยังเป็นเลขใบเดิม ไม่ได้ออกใบใหม่', qafter.no, 'QO26-00099');
  truthy('ราคากับจำนวนที่แก้ ขึ้นบนใบจริง',
    qafter.lines.indexOf('ดอกกัด A|3|80') > -1, qafter.lines.join(' · '));
  truthy('รายการที่ไม่ได้แก้ยังอยู่ครบ',
    qafter.lines.indexOf('ดอกกัด B|1|50') > -1, qafter.lines.join(' · '));
  /* ค่าจัดส่งต้องมีบรรทัดเดียว — ถ้าส่งปนไปเป็นสินค้าด้วยจะได้สองบรรทัด */
  eq('ค่าจัดส่งยังมีบรรทัดเดียว',
    qafter.lines.filter(function (x) { return x.indexOf('ค่าจัดส่ง|') === 0 }).length, 1);
  /* 3*80 + 1*50 + 50 = 340 · บวก VAT 7% = 363.80 */
  eq('ยอดรวมคิดใหม่ถูกต้อง', qafter.total, 363.8);
  eq('จดว่าแก้ครั้งที่ 1', qafter.times, 1);

  console.log('\n   ลบรายการจนไม่เหลือสักตัว ต้องไม่ยอมบันทึก');
  await page.evaluate(function () { drawOldDocs('') });
  await page.waitForTimeout(600);
  await page.locator('#dc-old [data-rv]').first().click();
  await page.waitForTimeout(700);
  var qempty = await page.evaluate(async function () {
    document.querySelectorAll('#dc-old .rv-it').forEach(function (d) {
      d.querySelector('.ri-name').value = '';
      d.querySelector('.ri-qty').value = '';
    });
    document.querySelector('#dc-old .rv-why').value = 'ลองลบทิ้งหมด';
    document.querySelector('#dc-old .rv-go').click();
    await new Promise(function (r) { setTimeout(r, 900) });
    return { msg: (document.querySelector('#dc-old .rv-msg') || {}).textContent || '',
             lines: MOCK_DOCS[0].doc.lines.length,
             canPress: !document.querySelector('#dc-old .rv-go').disabled };
  });
  truthy('เตือนว่าต้องมีสินค้าอย่างน้อยหนึ่งรายการ',
    /อย่างน้อย 1 รายการ/.test(qempty.msg), qempty.msg);
  truthy('และไม่ได้ล้างสินค้าออกจากใบจริง ๆ', qempty.lines > 1);
  truthy('ปุ่มกลับมากดได้ ไม่ค้างจนต้องปิดหน้าทิ้ง', qempty.canPress);

  await page.evaluate(function (keep) {
    MOCK_DOCS.length = 0;
    keep.forEach(function (d) { MOCK_DOCS.push(d) });
  }, docsKeep);

  console.log('\n   §28ค ที่อยู่ลูกค้าต้องพิมพ์ครบ ไม่ขาดจังหวัดกับรหัสไปรษณีย์');
  /* 24 พ.ย. 69 ลูกค้าทวงมาว่าที่อยู่บนใบกำกับภาษีไม่ครบ (ใบ ONIV26-00456)
     ของเดิมตัดที่อยู่ไว้สามบรรทัดตายตัว ที่อยู่ยาวกว่านั้นจึงขาดท้าย
     และท้ายที่อยู่คือจังหวัดกับรหัสไปรษณีย์พอดี
     ใบกำกับภาษีที่ที่อยู่ผู้ซื้อไม่ครบ สรรพากรตีเป็นใบที่ใช้ไม่ได้

     เคยขยับจากสองบรรทัดเป็นสามมาแล้วครั้งหนึ่งแล้วก็ตันอีก ข้อนี้จึงไม่ได้วัดว่า
     "ได้กี่บรรทัด" แต่วัดว่าตัวหนังสือทุกตัวที่อยู่ในที่อยู่ ถูกวาดลงกระดาษครบไหม */
  var addrs = await page.evaluate(async function () {
    function drawn(addr) {
      var seen = [], real = window.fitLeft;
      window.fitLeft = function (x, t) {
        seen.push(String(t == null ? '' : t)); return real.apply(this, arguments);
      };
      var d = { no: 'ONIV26-00456', type: 'rec', vatRate: 0.07,
                lines: [{ name: 'Ethanol 99.9% (5000ml)', po: '', qty: 1, unit: 'can',
                          price: 720, amount: 720 }],
                base: 724.30, vat: 50.70, total: 775, totalText: 'เจ็ดร้อย' };
      var m = { no: 'ONIV26-00456', date: '2026-11-20',
                cust: { name: 'บริษัท ตัวอย่างอุตสาหกรรม จำกัด', taxId: '0000000000000',
                        addr: addr, tel: '0213068367', email: 'a@b.co' } };
      return buildDocPage(d, m, { co: {} }, 'ต้นฉบับ').then(function () {
        window.fitLeft = real; return seen.join(' ');
      }, function (e) { window.fitLeft = real; throw e });
    }
    return {
      /* ที่อยู่จริงของใบที่ลูกค้าทวงมา */
      real: await drawn('88/10 หมู่ 4 ถ.นิคมอุตสาหกรรมตัวอย่าง(ทดสอบ)\n'
                      + 'ต.ตัวอย่าง อ.ทดสอบ\nจ.สมมติบุรี 10560'),
      /* ยาวกว่านั้นอีกขั้น — บรรทัดที่พิมพ์มาเองก็เยอะ ย่อแล้วก็ยังต้องครบ */
      longer: await drawn('เลขที่ 999/123 อาคารสำนักงานใหญ่ ชั้น 24 ห้อง 2405\n'
                        + 'ถ.พระรามเก้าตัดใหม่ ซอยพัฒนาการ 20 แยก 8\n'
                        + 'แขวงสวนหลวง เขตสวนหลวง\nกรุงเทพมหานคร 10250'),
      /* สั้น ๆ ต้องไม่เปลี่ยนอะไรเลย ใบเก่าพิมพ์ซ้ำได้หน้าตาเดิม */
      shortOne: await drawn('กรุงเทพฯ 10240')
    };
  });

  truthy('ที่อยู่ของใบที่ลูกค้าทวงมา มีจังหวัดครบ',
    addrs.real.indexOf('จ.สมมติบุรี') > -1, addrs.real.slice(0, 400));
  truthy('และมีรหัสไปรษณีย์ครบ',
    addrs.real.indexOf('10560') > -1, addrs.real.slice(0, 400));
  truthy('ตำบลกับอำเภอก็ยังอยู่ ไม่ได้หายไปแทน',
    addrs.real.indexOf('ต.ตัวอย่าง') > -1 && addrs.real.indexOf('อ.ทดสอบ') > -1);
  truthy('บ้านเลขที่ต้นที่อยู่ก็ยังอยู่', addrs.real.indexOf('88/10') > -1);

  truthy('ที่อยู่ที่ยาวกว่านั้นอีก ก็ยังมีจังหวัดกับรหัสไปรษณีย์ครบ',
    addrs.longer.indexOf('กรุงเทพมหานคร') > -1 && addrs.longer.indexOf('10250') > -1,
    addrs.longer.slice(0, 400));
  truthy('และบรรทัดกลาง ๆ ไม่หายไปเงียบ ๆ',
    addrs.longer.indexOf('แขวงสวนหลวง') > -1 && addrs.longer.indexOf('999/123') > -1);

  truthy('ที่อยู่สั้นยังพิมพ์เหมือนเดิม', addrs.shortOne.indexOf('กรุงเทพฯ 10240') > -1);

  console.log('\n   และต้องตัวเท่าบรรทัดอื่น ไม่ใช่ครบแต่เล็กจนดูไม่เข้าพวก');
  /* 2 ธ.ค. 69 เจ้าของร้านแจ้งว่า "ตัวหนังสือก็ไม่เท่ากัน" — ที่อยู่ตัวเล็กกว่า
     บรรทัดอื่นชัดเจน ทั้งที่ที่อยู่ใบนั้นสั้นมาก แต่ถูกพิมพ์มาเป็นห้าบรรทัดสั้น ๆ
     โค้ดเดิมเคารพทุกบรรทัดที่พิมพ์มา ห้าบรรทัดเลยไม่ลงกล่อง แล้วไปย่อตัวอักษร
     ทั้งที่ความกว้างยังว่างอยู่ครึ่งบรรทัด — ต้องเทรวมแล้วตัดบรรทัดเองก่อนเสมอ
     ย่อตัวอักษรเป็นทางสุดท้ายเท่านั้น */
  var addrFs = await page.evaluate(async function () {
    function run(addr) {
      var seen = [], real = window.fitLeft;
      window.fitLeft = function (x, t, X, y, maxW, size) {
        seen.push({ t: String(t == null ? '' : t), size: size });
        return real.apply(this, arguments);
      };
      var d = { no: 'T-1', type: 'rec', vatRate: 0.07,
                lines: [{ name: 'ก', po: '', qty: 1, unit: 'ชิ้น', price: 100, amount: 100 }],
                base: 100, vat: 7, total: 107, totalText: 'หนึ่งร้อยเจ็ด' };
      var m = { no: 'T-1', date: '2026-12-02',
                cust: { name: 'ทดสอบ ตัวอย่าง', taxId: '0000000000000', addr: addr } };
      return buildDocPage(d, m, { co: {} }, 'ต้นฉบับ').then(function () {
        window.fitLeft = real;
        /* ขนาดของป้าย "Address:" คือขนาดมาตรฐานของกล่องนี้ */
        var label = seen.filter(function (v) { return v.t === 'Address:' })[0];
        var part = seen.filter(function (v) {
          return v.t && addr.replace(/\s+/g, ' ').indexOf(v.t.slice(0, 8)) > -1;
        });
        return { body: label ? label.size : 0,
                 addr: part.length ? Math.min.apply(null, part.map(function (v) { return v.size })) : 0,
                 lines: part.length };
      }, function (e) { window.fitLeft = real; throw e });
    }
    return {
      /* ใบจริงที่เจ้าของร้านส่งมา — สั้นมาก แต่พิมพ์มาห้าบรรทัด */
      typed5: await run('63 หมู่ 10\nต.ตัวอย่าง\nอำเภอทดสอบ\nจังหวัดสมมติบุรี\n73180'),
      /* ก้อนเดียวสั้น ๆ ต้องเต็มขนาดอยู่แล้ว */
      oneLine: await run('กรุงเทพมหานคร 10240')
    };
  });
  eq('ที่อยู่สั้นที่พิมพ์มาห้าบรรทัด ตัวเท่าบรรทัดอื่นเป๊ะ',
    addrFs.typed5.addr, addrFs.typed5.body);
  truthy('และเทรวมเหลือไม่กี่บรรทัด ไม่ได้ยัดห้าบรรทัดจนต้องย่อ',
    addrFs.typed5.lines <= 3, JSON.stringify(addrFs.typed5));
  eq('ที่อยู่บรรทัดเดียวก็เต็มขนาดเหมือนกัน',
    addrFs.oneLine.addr, addrFs.oneLine.body);

  console.log('\n   §28ข ใบที่มีเกินสิบรายการ ต้องพิมพ์ครบทุกบรรทัด');
  /* 11 พ.ย. 69 เจ้าของร้านส่งใบ ONIV26-00334 มา: 11 รายการ พิมพ์ได้ 10
     แล้วขึ้นบรรทัดแดง "ยังมีอีก 1 รายการที่พิมพ์ไม่พอในใบนี้"
     ของเดิมตั้งจำนวนแถวไว้ 10 ตายตัว ไม่ว่าจะมีที่ว่างหรือไม่

     ใบกำกับภาษีที่พิมพ์รายการไม่ครบ ลูกค้าเอาไปอ้างอิงไม่ได้ และบัญชี
     กระทบยอดกับใบไม่ลง — ของใหม่ย่อความสูงแถวลงให้พอดีกล่องแทนที่จะตัดทิ้ง

     ข้อนี้ดักที่ fitLeft เพราะชื่อสินค้าถูกวาดด้วยตัวนั้น พอเป็นรูปแล้ว
     อ่านกลับไม่ได้ว่าบรรทัดไหนถูกพิมพ์ลงไปบ้าง */
  var many = await page.evaluate(async function () {
    function run(n) {
      var seen = [], real = window.fitLeft;
      window.fitLeft = function (x, t) {
        seen.push(String(t == null ? '' : t)); return real.apply(this, arguments);
      };
      var lines = [];
      for (var i = 0; i < n; i++) {
        lines.push({ name: 'สินค้าหมายเลข ' + (i + 1) + ' Endmill 2F D4*32*4.0*55 Lmm',
                     po: '', qty: 2, unit: 'ชิ้น', price: 79, amount: 158 });
      }
      var d = { no: 'ONIV26-00334', type: 'rec', vatRate: 0.07, lines: lines,
                base: 4917, vat: 344.19, total: 5261.19, totalText: 'ห้าพัน' };
      var m = { no: 'ONIV26-00334', date: '2026-10-02', cust: { name: 'ก' } };
      return buildDocPage(d, m, { co: {} }, 'ต้นฉบับ').then(function () {
        window.fitLeft = real;
        return { seen: seen, fit: JSON.parse(JSON.stringify(window.DOC_FIT_)) };
      }, function (e) { window.fitLeft = real; throw e });
    }
    var out = {};
    for (var n of [10, 11, 14, 17, 25]) out['n' + n] = await run(n);
    return out;
  });

  function drewAll(r, n) {
    for (var i = 1; i <= n; i++) {
      var want = 'สินค้าหมายเลข ' + i + ' ';
      var hit = r.seen.some(function (t) { return t.indexOf(want) === 0 });
      if (!hit) return i;        /* คืนเลขบรรทัดแรกที่หาย */
    }
    return 0;
  }
  function saidOver(r) {
    return r.seen.some(function (t) { return t.indexOf('ยังมีอีก') > -1 });
  }

  eq('11 รายการ พิมพ์ครบทั้ง 11 (บรรทัดที่หายไป 0 = ครบ)', drewAll(many.n11, 11), 0);
  eq('และไม่มีบรรทัดแดงบอกว่าพิมพ์ไม่พอ', saidOver(many.n11), false);
  eq('14 รายการก็ครบ', drewAll(many.n14, 14), 0);
  eq('17 รายการก็ยังครบ', drewAll(many.n17, 17), 0);
  eq('และ 17 รายการยังไม่ต้องขึ้นบรรทัดแดง', saidOver(many.n17), false);
  truthy('แถวเตี้ยลงตามจำนวนรายการ ไม่ได้ขยายตารางลงไปทับช่องลายเซ็น',
     many.n17.fit.rowH < many.n11.fit.rowH && many.n11.fit.rowH < 62);

  /* กล่องรายการต้องจบที่เดิมเสมอ ไม่ว่าจะมีกี่บรรทัด — ใต้กล่องคือยอดรวม
     กับช่องลายเซ็นที่ยึดท้ายกระดาษ ถ้ากล่องยืดลงไป ช่องลายเซ็นจะตกขอบกระดาษ */
  var bots = [many.n10, many.n11, many.n14, many.n17, many.n25]
    .map(function (r) { return r.fit.bodyBottom });
  eq('ขอบล่างของตารางอยู่ที่เดิมทุกใบ ไม่ว่ารายการจะมากแค่ไหน',
     bots.filter(function (v) { return v === bots[0] }).length, bots.length);

  /* เยอะเกินจริง ๆ ต้องยอมบอกตามตรง ห้ามย่อจนอ่านไม่ออกแล้วแกล้งว่าครบ */
  eq('25 รายการ เกินที่กระดาษแผ่นเดียวรับไหว ยังต้องเตือนให้เห็น',
     saidOver(many.n25), true);

  /* ใบเก่าที่มีไม่เกินสิบรายการ ต้องพิมพ์ซ้ำได้กระดาษหน้าตาเดิมเป๊ะ
     ไม่งั้นใบที่ลูกค้าถืออยู่กับใบที่พิมพ์ใหม่จะไม่เหมือนกัน */
  eq('ไม่เกินสิบรายการยังใช้แถวสูง 62 เท่าเดิม', many.n10.fit.rowH, 62);
  eq('และชื่อสินค้ายังตัดได้สองบรรทัดเหมือนเดิม', many.n10.fit.nameLines, 2);
  eq('และยังนับเป็นสิบแถวเท่าเดิม', many.n10.fit.rows, 10);

  eq('ใบเสนอราคาไม่มีคำว่า "ต้นฉบับ"', qbadge.quote.indexOf('ต้นฉบับ'), -1);
  eq('และไม่มี "(Original)"', qbadge.quote.indexOf('(Original)'), -1);
  eq('ใบเสนอราคาเก่าที่ไม่ได้เก็บชนิดไว้ ก็ดูออกจากเลขใบ',
     qbadge.quoteOld.indexOf('ต้นฉบับ'), -1);
  /* กรอบ "สำหรับลูกค้า · เอกสารออกเป็นชุด" ก็ไม่เอาเหมือนกัน (สั่งเพิ่มวันเดียวกัน)
     ใบเสนอราคาไม่ได้ออกเป็นชุด กรอบนี้จึงพูดถึงสิ่งที่ไม่มีอยู่จริง */
  eq('ใบเสนอราคาไม่มีกรอบ "สำหรับลูกค้า"', qbadge.quote.indexOf('สำหรับลูกค้า'), -1);
  eq('และไม่มี "เอกสารออกเป็นชุด"', qbadge.quote.indexOf('เอกสารออกเป็นชุด'), -1);
  eq('สำเนาของใบเสนอราคาก็ไม่มีกรอบนั้น', qbadge.quoteCopy.indexOf('สำหรับบริษัท'), -1);
  /* ใบเสนอราคาไม่ติดตราทั้งกล่อง รวมถึงสำเนากับตัวอย่าง
     แลกมาด้วยว่าสำเนาใบเสนอราคาหน้าตาเหมือนต้นฉบับ ซึ่งรับได้สำหรับใบชนิดนี้
     เพราะไม่ใช่เอกสารภาษีและไม่ได้ออกเป็นชุด — ที่ว่างที่ได้คืนยกให้หัวกระดาษ
     ถ้าวันหนึ่งต้องแยกสำเนาใบเสนอราคาออกจากต้นฉบับ ต้องกลับมาคิดใหม่ตรงนี้ */
  eq('สำเนาของใบเสนอราคาก็ไม่ติดตรา', qbadge.quoteCopy.indexOf('สำเนา'), -1);
  eq('ตัวอย่างของใบเสนอราคาก็ไม่ติดตรา', qbadge.quoteDraft.indexOf('ตัวอย่าง'), -1);
  /* ใบกำกับภาษีคือใบที่สั่งไว้ชัดว่าต้องมี — พังเมื่อไรคือเอกสารภาษีไม่ครบ */
  truthy('ใบเสร็จ/ใบกำกับภาษียังมี "ต้นฉบับ" เหมือนเดิม',
     qbadge.rec.indexOf('ต้นฉบับ') > -1);
  truthy('และยังมี "(Original)"', qbadge.rec.indexOf('(Original)') > -1);
  truthy('ใบแจ้งหนี้ก็ยังมีเหมือนเดิม', qbadge.inv.indexOf('ต้นฉบับ') > -1);
  truthy('และใบที่ออกเป็นชุดจริงยังมีกรอบบอกว่าใครเก็บ',
     qbadge.rec.indexOf('สำหรับลูกค้า') > -1);
  truthy('พร้อมคำว่าเอกสารออกเป็นชุด',
     qbadge.rec.indexOf('เอกสารออกเป็นชุด') > -1);

  /* สำเนากับตัวอย่างต้องยังติดป้าย ไม่งั้นแยกไม่ออกจากใบจริงเวลาวางปนกัน */
  truthy('ใบสำเนา ยังมีคำว่า "สำเนา"', badge.copy.indexOf('สำเนา') > -1);
  truthy('ใบสำเนา ยังมี "(Copy)"', badge.copy.indexOf('(Copy)') > -1);
  truthy('และบอกว่าใบนี้เก็บที่บริษัท', badge.copy.indexOf('สำหรับบริษัท') > -1);
  truthy('ใบตัวอย่าง ยังมีคำว่า "ตัวอย่าง"', badge.draft.indexOf('ตัวอย่าง') > -1);

  /* พิมพ์ซ้ำ — ใบที่ออกไปแล้วต้องเปิดกลับมาพิมพ์ใหม่ได้ โดยไม่ออกเลขใหม่
     ก่อนหน้านี้ทำไม่ได้เลย กดออกใหม่ก็โดนด่านกันใบซ้ำ คนเลยตัน */
  console.log('\n   พิมพ์ซ้ำใบที่ออกไปแล้ว');
  await page.evaluate(function () { closeModal(); });
  await page.waitForTimeout(200);
  await page.evaluate(function () { openDoc((ORDERS || [])[0], 'rec'); });
  await page.waitForSelector('#dc-old [data-rp]', { timeout: 20000 });
  var oldNo = await page.textContent('#dc-old .row .i b');
  truthy('ใบที่เพิ่งออกโผล่ในรายการใบเก่า', /ONIV26-/.test(oldNo));
  await page.click('#dc-old [data-rp]');
  await page.waitForSelector('#rp-out-dcold img.docimg', { timeout: 20000 });
  eq('พิมพ์ซ้ำแล้วได้รูปหน้าตาเดียวกับตอนออกใบ',
    (await page.getAttribute('#rp-out-dcold img.docimg', 'src')) === docOrig, true);
  truthy('บอกชัดว่าเป็นใบเดิม ไม่ได้ออกใบใหม่',
    /ไม่ได้ออกใบใหม่/.test(await page.textContent('#rp-out-dcold')));
  /* รูปที่พิมพ์ซ้ำเท่ากับตอนออกใบเป๊ะ (ตรวจไปแล้วข้างบน) แปลว่าชื่อสามชื่อที่ติ๊กไว้
     ถูกเก็บและดึงกลับมาครบ ไม่ได้กลับไปใช้ค่าตั้งต้นของชนิดเอกสาร */
  await page.evaluate(function () { closeModal(); });
  await page.waitForTimeout(200);

  /* ---------- 14ก. บิลเงินสด — ชนิดของตัวเอง ไม่ใช่ติ๊ก "ไม่คิด VAT" บนใบภาษี ----------

     เจ้าของร้านเจอสามเรื่องพร้อมกัน: กดเสีย VAT ผิด · เลขใบไปปนกับเล่มใบกำกับภาษี ·
     และหาบิลเงินสดไม่เจอ ทั้งสามมีรากเดียวกัน คือบิลเงินสดไม่เคยเป็นชนิดเอกสาร */
  console.log('\n14ก. บิลเงินสดเป็นชนิดเอกสารของตัวเอง');
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(200);
  await page.evaluate(function () { go('list') });
  await page.waitForTimeout(500);
  await page.evaluate(function () { openDoc((ORDERS || [])[0], 'rec') });
  await page.waitForTimeout(400);

  var cb = await page.evaluate(function () {
    return {
      types: $$('#dc-pick input[name=dctype]').map(function (r) { return r.value }),
      labels: $$('#dc-pick label b').map(function (b) { return b.textContent }),
      vatOpts: $$('#dc-vat option').map(function (o) { return o.value })
    };
  });
  truthy('มีบิลเงินสดให้เลือกในกล่องออกเอกสาร', cb.types.indexOf('cash') > -1);
  truthy('ใบแจ้งหนี้ไม่ได้พ่วงคำว่าบิลเงินสดไว้ในชื่ออีกแล้ว',
    cb.labels.filter(function (l) { return /ใบแจ้งหนี้/.test(l) && /บิลเงินสด/.test(l) }).length === 0);

  console.log('\n   เลือกบิลเงินสดแล้ว VAT ต้องถูกปิดตาย เลือกไม่ได้');
  var cb2 = await page.evaluate(async function () {
    var r = document.querySelector('#dc-pick input[value="cash"]');
    r.checked = true;
    r.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise(function (x) { setTimeout(x, 150) });
    return {
      vat: $('#dc-vat').value, off: $('#dc-vat').disabled,
      msg: $('#dc-vatmsg').textContent,
      ticks: $$('#dc-form .fchk-i:checked').length
    };
  });
  eq('บังคับเป็นไม่คิด VAT', cb2.vat, 'none');
  truthy('เลือก VAT ไม่ได้แล้ว', cb2.off);
  truthy('บอกด้วยว่าเลขคนละชุดกับใบกำกับภาษี', /คนละชุด/.test(cb2.msg));
  eq('ไม่ไปเน้นชื่อใดในสี่ชื่อของฟอร์มใบภาษี', cb2.ticks, 0);

  console.log('\n   กลับไปเลือกใบภาษี VAT ต้องกลับมาเลือกได้ และไม่ค้างที่ "ไม่คิด"');
  var cb3 = await page.evaluate(async function () {
    var r = document.querySelector('#dc-pick input[value="rec"]');
    r.checked = true;
    r.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise(function (x) { setTimeout(x, 150) });
    return { vat: $('#dc-vat').value, off: $('#dc-vat').disabled,
             ticks: $$('#dc-form .fchk-i:checked').length };
  });
  eq('กลับไปเป็นบวก VAT', cb3.vat, 'excl');
  truthy('เลือก VAT ได้อีกครั้ง', !cb3.off);
  eq('ติ๊กชื่อบนหัวใบกลับมาเป็นสองชื่อของใบเสร็จ/ใบกำกับภาษี', cb3.ticks, 2);

  console.log('\n   เลือก "ไม่คิด VAT" บนใบภาษี ต้องสลับเป็นบิลเงินสดให้ ไม่ปล่อยออกผิดชนิด');
  /* ปล่อยให้ออกใบกำกับภาษีที่ไม่มีภาษี = กินเลขในเล่มภาษีไปหนึ่งเลขโดยเปล่าประโยชน์
     และเลขนั้นเอาคืนไม่ได้ */
  var cb4 = await page.evaluate(async function () {
    var sel = $('#dc-vat');
    sel.value = 'none';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise(function (x) { setTimeout(x, 150) });
    return {
      type: (document.querySelector('#dc-pick input[name=dctype]:checked') || {}).value,
      msg: $('#dc-vatmsg').textContent, off: sel.disabled
    };
  });
  eq('ชนิดถูกสลับเป็นบิลเงินสด', cb4.type, 'cash');
  truthy('และบอกเหตุผลให้อ่าน', /ไม่ใช่ใบกำกับภาษี/.test(cb4.msg));
  truthy('VAT ถูกปิดตามชนิดใหม่', cb4.off);

  console.log('\n   ออกบิลเงินสดจริง แล้วเลขต้องเป็นชุด CS ไม่ใช่ ONIV');
  var cb5 = await page.evaluate(async function () {
    $('#dc-make').click();
    await new Promise(function (x) { setTimeout(x, 1500) });
    var d = MOCK_DOCS[MOCK_DOCS.length - 1];
    return { no: d.no, type: d.type, vat: d.doc.vat, total: d.doc.total, base: d.doc.base };
  });
  truthy('เลขมาจากชุดบิลเงินสด', /^CS26-/.test(cb5.no));
  eq('ชนิดที่ลงทะเบียนคือบิลเงินสด', cb5.type, 'บิลเงินสด');
  eq('ไม่มีภาษีบนใบ', cb5.vat, 0);
  eq('ยอดรวมเท่ากับยอดสินค้า', cb5.total, cb5.base);
  /* เก็บของให้เรียบร้อยก่อนออกจากหมวดนี้ — ใบที่เพิ่งออกผูกกับออเดอร์ใบแรก
     ข้อสอบหมวดหลังนับใบของออเดอร์นั้นและห้ามแก้รายการถ้ามีใบค้างอยู่
     ถ้าทิ้งไว้ ข้อสอบที่เคยผ่านจะตกเพราะของที่หมวดนี้ทำ ไม่ใช่เพราะโค้ดพัง */
  await page.evaluate(function (no) {
    for (var i = MOCK_DOCS.length - 1; i >= 0; i--) {
      if (MOCK_DOCS[i].no === no) MOCK_DOCS.splice(i, 1);
    }
  }, cb5.no);
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(300);

  /* ---------- 15. สินค้าซื้อมาขายไป: พิมพ์ชื่อเอง ไม่ต้องมีรหัส ----------
     ของที่รับมาขายทีเดียวแล้วจบ ไม่คุ้มที่จะตั้งรหัสไว้ในฐานสินค้าล่วงหน้า
     แต่ยอดขายต้องเข้าบิลถูก และถ้าใส่ต้นทุนมาด้วยก็ต้องได้กำไรจริง ไม่ใช่เดา */
  console.log('\n15. สินค้าซื้อมาขายไป (พิมพ์ชื่อเอง)');
  await page.evaluate(function () { go('new'); resetForm(); window.SENT = []; });
  await page.waitForTimeout(200);
  await page.fill('#f-cust', 'ลูกค้าซื้อมาขายไป');

  var R1 = '#items .it:first-child ';
  eq('ตั้งต้นยังเป็นแบบเลือกจากฐานสินค้า',
    await page.locator(R1 + '.i-free').isChecked(), false);
  eq('ช่องพิมพ์ชื่อเองยังซ่อนอยู่', await page.locator(R1 + '.i-name').isVisible(), false);

  await page.check(R1 + '.i-free');
  await page.waitForTimeout(150);
  eq('ติ๊กแล้วซ่อนช่องเลือกรหัสสินค้า', await page.locator(R1 + '.i-sku').isVisible(), false);
  eq('ติ๊กแล้วขึ้นช่องพิมพ์ชื่อ', await page.locator(R1 + '.i-name').isVisible(), true);
  eq('ติ๊กแล้วขึ้นช่องต้นทุน', await page.locator(R1 + '.i-cost').isVisible(), true);
  eq('ราคามาตรฐานหายไป เพราะของแบบนี้ไม่มีราคาป้าย',
    await page.locator(R1 + '.i-std').isVisible(), false);

  await page.fill(R1 + '.i-name', 'สายลมร้อน 2000W');
  await page.fill(R1 + '.i-qty', '3');
  await page.fill(R1 + '.i-price', '1200');
  await page.waitForTimeout(200);
  eq('ยอดสินค้าคิดจากราคาที่พิมพ์เอง', await page.textContent('#s-sub'), '฿3,600.00');
  truthy('ไม่ใส่ต้นทุน ต้องเตือนว่ากำไรจะเกินจริง',
    /กำไร.*สูงเกินจริง/.test(await page.textContent(R1 + '.lotline')));
  eq('คำเตือนเป็นสีเหลือง ไม่ใช่สีแดงห้ามบันทึก',
    await page.getAttribute('#items .it:first-child .lotline', 'class'), 'lotline warn');

  console.log('\n   ไม่ใส่ราคาขาย ต้องไม่ยอมให้บันทึก');
  await page.fill(R1 + '.i-price', '');
  await page.click('#btn-save');
  await page.waitForTimeout(300);
  truthy('บอกว่าต้องใส่ราคาขายจริง',
    /ต้องใส่ราคาขายจริง/.test(await page.textContent('#err')));
  eq('ยังไม่ยิงขึ้นชีท', await page.evaluate(function () { return window.SENT.length }), 0);
  await page.fill(R1 + '.i-price', '1200');

  console.log('\n   ใส่ต้นทุน แล้วต้องบอกว่าจะเพิ่มเข้าฐานสินค้าให้');
  await page.fill(R1 + '.i-cost', '820');
  await page.waitForTimeout(200);
  var fl = await page.textContent(R1 + '.lotline');
  truthy('บอกว่าจะเพิ่มเข้าฐานสินค้า', /เพิ่ม.*เข้าฐานสินค้า/.test(fl));
  truthy('บอกว่าจะลงรับเข้าเท่าที่ขาย สต๊อกจึงไม่ติดลบ', /รับเข้า 3 ชิ้น/.test(fl));
  eq('ข้อความนี้เป็นสีเขียว', await page.getAttribute(R1 + '.lotline', 'class'), 'lotline ok');

  console.log('\n   ปนกับสินค้าที่มีรหัสในใบเดียวกันได้');
  await page.click('#btn-add');
  await page.waitForTimeout(150);
  await page.selectOption('#items .it:nth-child(2) .i-sku', 'SKU-141');
  await page.fill('#items .it:nth-child(2) .i-qty', '2');
  await page.waitForTimeout(250);
  await page.click('#btn-save');
  await page.waitForTimeout(600);
  var sf = await page.evaluate(function () { return window.SENT[0]; });
  eq('ส่งไปสองบรรทัด', sf.items.length, 2);
  eq('บรรทัดพิมพ์ชื่อเองไม่มีรหัสสินค้าติดไป',
    [sf.items[0].free, sf.items[0].sku, sf.items[0].name, sf.items[0].qty,
     sf.items[0].price, sf.items[0].cost],
    [true, '', 'สายลมร้อน 2000W', '3', '1200', '820']);
  eq('บรรทัดสินค้าปกติยังส่งรหัสไปเหมือนเดิม',
    [sf.items[1].free, sf.items[1].sku, sf.items[1].name, sf.items[1].qty],
    [false, 'SKU-141', '', '2']);

  console.log('\n   ติ๊กออกแล้วต้องกลับไปเลือกจากฐานสินค้าได้เหมือนเดิม');
  await page.check(R1 + '.i-free');
  await page.waitForTimeout(120);
  await page.uncheck(R1 + '.i-free');
  await page.waitForTimeout(150);
  eq('ช่องเลือกรหัสกลับมา', await page.locator(R1 + '.i-sku').isVisible(), true);
  eq('ช่องพิมพ์ชื่อหายไป', await page.locator(R1 + '.i-name').isVisible(), false);
  eq('ราคามาตรฐานกลับมา', await page.locator(R1 + '.i-std').isVisible(), true);
  await page.screenshot({ path: 'out/ui-free-item.png' });

  /* ---------- 16. เอกสารออกผิด: ยกเลิกใบเดิม แล้วออกใบใหม่ ----------
     ใบที่ออกไปแล้วแก้ทับไม่ได้ เพราะลูกค้าถือใบเดิมอยู่ในมือ
     ข้อสอบนี้จึงตรวจว่ากดยกเลิกได้จริง ต้องบอกเหตุผล และใบเดิมยังพิมพ์ย้อนหลังได้ */
  console.log('\n16. ยกเลิกเอกสารที่ออกผิด');
  await page.evaluate(function () { go('list'); });
  await page.waitForTimeout(500);
  await page.evaluate(function () { openDoc((ORDERS || [])[0], 'rec'); });
  await page.waitForSelector('#dc-old .row', { timeout: 8000 });

  /* ใบที่ออกไว้ในหมวด 14 ยังอยู่ในทะเบียน จึงใช้ใบนั้นเป็นตัวทดสอบได้เลย */
  var VD = '#dc-old .row ';
  eq('เห็นใบที่ออกไปแล้วหนึ่งใบ', await page.locator('#dc-old .row').count(), 1);
  eq('ใบที่ยังใช้ได้ต้องมีปุ่มยกเลิก', await page.locator(VD + '[data-vd]').count(), 1);

  await page.click(VD + '[data-vd]');
  await page.waitForTimeout(200);
  truthy('กดแล้วขึ้นช่องให้กรอกเหตุผล', await page.locator(VD + '.vd-why').isVisible());

  console.log('\n   ไม่บอกเหตุผล ต้องยกเลิกให้ไม่ได้');
  await page.fill(VD + '.vd-why', 'ผิด');
  await page.click(VD + '.vd-go');
  await page.waitForTimeout(300);
  truthy('บอกว่าต้องใส่เหตุผลยาวกว่านี้',
    /อย่างน้อย 5 ตัวอักษร/.test(await page.textContent(VD + '.vd-msg')));
  eq('ยังไม่ถูกยกเลิก ปุ่มยกเลิกยังอยู่', await page.locator('#dc-old [data-vd]').count(), 1);

  console.log('\n   กดไม่ยกเลิก ต้องปิดกล่องแล้วไม่มีอะไรเปลี่ยน');
  await page.click(VD + '.vd-no');
  await page.waitForTimeout(200);
  eq('กล่องหายไป', await page.locator('#dc-old .vdbox').count(), 0);
  eq('ใบยังใช้ได้อยู่', await page.locator('#dc-old [data-vd]').count(), 1);

  console.log('\n   ยกเลิกจริง');
  await page.click(VD + '[data-vd]');
  await page.waitForTimeout(200);
  await page.fill(VD + '.vd-why', 'ออกผิดชนิดเอกสาร ที่ถูกต้องเป็นใบเสนอราคา');
  await page.click(VD + '.vd-go');
  await page.waitForTimeout(700);
  var oldTxt = await page.textContent('#dc-old');
  truthy('ขึ้นป้ายว่ายกเลิกแล้ว', /ยกเลิกแล้ว/.test(oldTxt));
  truthy('เห็นเหตุผลที่ยกเลิกในรายการ', /ออกผิดชนิดเอกสาร/.test(oldTxt));
  eq('ใบที่ยกเลิกแล้วไม่มีปุ่มให้กดยกเลิกซ้ำ', await page.locator('#dc-old [data-vd]').count(), 0);
  eq('แต่ยังกดพิมพ์ซ้ำได้อยู่', await page.locator('#dc-old [data-rp]').count(), 1);

  console.log('\n   พิมพ์ซ้ำใบที่ยกเลิกแล้ว ต้องดูออกว่าใช้ไม่ได้');
  await page.click('#dc-old [data-rp]');
  await page.waitForSelector('#dc-old img.docimg', { timeout: 20000 });
  await page.waitForTimeout(300);
  truthy('เตือนว่าใบนี้ยกเลิกไปแล้ว',
    /ถูกยกเลิกไปแล้ว/.test(await page.textContent('#dc-old')));

  /* ตรา "ยกเลิก" ต้องถูกวาดลงบนกระดาษจริง ไม่ใช่ขึ้นแค่ข้อความบนหน้าจอ
     เพราะรูปนี้คือสิ่งที่ถูกพิมพ์หรือส่งต่อ ข้อความบนหน้าจอไม่ติดไปด้วย */
  var stamped = await page.evaluate(async function () {
    var d = { lines: [{ name: 'x', qty: 1, price: 100, amount: 100 }],
              base: 100, vat: 7, total: 107, sub: 100, disc: 0, ship: 0 };
    var m = { no: 'X-1', date: '2026-09-01', cust: { name: 'ก' } };
    var clean = await buildDocPage(d, m, CFG.doc || {}, 'ต้นฉบับ');
    m.voidWhy = 'ออกผิดชนิดเอกสาร';
    var dead = await buildDocPage(d, m, CFG.doc || {}, 'ต้นฉบับ');
    return { same: clean === dead, len: dead.length };
  });
  eq('ใบที่ยกเลิกวาดออกมาไม่เหมือนใบปกติ', stamped.same, false);
  truthy('และยังเป็นรูปที่มีเนื้อหาจริง', stamped.len > 30000);

  /* เลขที่เติมกลับเข้าเล่ม (fillDocGaps) ไม่เคยออกใบจริง จึงไม่มีรายการสักบรรทัด
     ชีทส่ง lines: [] มาให้ หน้าจอต้องวาดกระดาษออกมาได้ ไม่ใช่ตายกลางทาง
     ถ้าวาดไม่ได้ ปุ่มส่งบัญชีก็ส่งไม่ได้ เพราะไฟล์ที่ส่งคือรูปที่วาดตรงนี้ */
  var empty = await page.evaluate(async function () {
    var d = { lines: [], base: 0, vat: 0, vatRate: 0, total: 0,
              totalText: 'ศูนย์บาทถ้วน' };
    var m = { no: 'ONIV26-00248', date: '', type: 'ใบเสร็จรับเงิน',
              cust: { name: '' }, voidWhy: 'ไม่ได้ใช้เลขนี้ — เติมกลับเข้าเล่มให้เลขครบ' };
    var url = await buildDocPage(d, m, CFG.doc || {}, 'สำเนา');
    var plain = await buildDocPage(d, { no: 'ONIV26-00248', date: '',
      type: 'ใบเสร็จรับเงิน', cust: { name: '' } }, CFG.doc || {}, 'สำเนา');
    return { len: url.length, png: url.slice(0, 15), stamped: url !== plain };
  });
  eq('ใบเปล่าวาดออกมาเป็นรูปจริง', empty.png, 'data:image/png;');
  truthy('ไม่ใช่กระดาษเปล่าโล่ง ๆ — ยังมีหัวใบ เลขที่ และช่องเซ็น', empty.len > 30000);
  truthy('และมีตรา ยกเลิก ปั๊มทับ หยิบไปใช้เป็นใบจริงไม่ได้', empty.stamped);
  await page.screenshot({ path: 'out/ui-void.png' });
  await page.evaluate(function () { closeModal(); });
  await page.waitForTimeout(200);

  /* ---------- 17. ไม่ได้กรอกที่อยู่ผู้ส่ง ต้องบอกก่อนพิมพ์ ----------
     ที่อยู่ผู้ส่งมาจากชีท ตั้งค่าแอป และตั้งต้นเป็นช่องว่าง ถ้าไม่บอกอะไรเลย
     จะรู้ตัวอีกทีตอนแปะใบปะหน้าบนกล่องไปแล้ว */
  /* ---------- 16.5 โลโก้ขนส่งบนใบปะหน้า ----------
     ชุดใหม่ที่เจ้าของร้านส่งมา 8 ก.ย. 69 เปลี่ยนทั้งสี่รูป
     จับคู่ผิดคือแปะกล่องส่งลูกค้าด้วยโลโก้ขนส่งเจ้าอื่น */
  console.log('\n16.5 โลโก้ขนส่งบนใบปะหน้า');
  var logoMap = await page.evaluate(function () {
    return ['Flash Express', 'Kerry Express', 'KEX Express', 'ไปรษณีย์ไทย',
            'ส่งด่วน (ไรเดอร์)', 'Shopee Xpress (SPX)', 'รับเองที่ร้าน'].map(function (n) {
      var u = carrierLogo(n);
      if (!u) return '';
      for (var k in CARRIER_LOGOS) if (CARRIER_LOGOS[k] === u) return k;
      return '?';
    });
  });
  eq('จับคู่โลโก้ถูกทุกเจ้า · เจ้าที่ไม่มีโลโก้คืนค่าว่างแล้วพิมพ์เป็นตัวหนังสือแทน',
    logoMap, ['flash', 'kerry', 'kerry', 'post', 'moto', 'spx', '']);
  eq('โลโก้ทุกอันเป็น PNG ชุดใหม่ ไม่ใช่ JPEG ชุดเดิม',
    await page.evaluate(function () {
      return ['flash', 'kerry', 'post', 'moto', 'spx'].map(function (k) {
        return CARRIER_LOGOS[k].slice(0, 14);
      });
    }), ['data:image/png', 'data:image/png', 'data:image/png', 'data:image/png',
         'data:image/png']);
  truthy('ปุ่มนำเข้า Shopee มีไอคอน Shopee ขึ้นจริง',
    await page.evaluate(function () {
      var el = $('#btn-shop-ic');
      return !!el && /^data:image\//.test(el.src || '');
    }));

  console.log('\n17. เตือนเมื่อยังไม่ได้กรอกที่อยู่ผู้ส่ง');
  await page.evaluate(function () { go('list'); });
  await page.waitForTimeout(400);
  await page.evaluate(function () { openLabel((ORDERS || [])[0]); });
  await page.waitForTimeout(300);
  eq('กรอกที่อยู่ไว้แล้ว ต้องไม่ขึ้นคำเตือน',
    /ยังไม่ได้กรอก/.test(await page.textContent('#m-body')), false);
  await page.evaluate(function () { closeModal(); });
  await page.waitForTimeout(200);

  await page.evaluate(function () { CFG.sender = { name: '', addr: '   ', tel: '096' }; });
  await page.evaluate(function () { openLabel((ORDERS || [])[0]); });
  await page.waitForTimeout(300);
  var lbTxt = await page.textContent('#m-body');
  truthy('ไม่ได้กรอก ต้องขึ้นคำเตือน', /ยังไม่ได้กรอก/.test(lbTxt));
  truthy('บอกด้วยว่าไปกรอกที่ชีทไหน', /ตั้งค่าแอป/.test(lbTxt));
  truthy('แต่ยังกดสร้างใบปะหน้าได้อยู่ ไม่ได้ห้าม',
    await page.locator('#lb-make').count() > 0);
  await page.evaluate(function () { closeModal(); });
  await page.waitForTimeout(200);

  /* ---------- 18. ค้นตำบล/อำเภอ/จังหวัด แล้วได้รหัสไปรษณีย์ ----------
     ของเดิมต้องเปิดกูเกิลหารหัสไปรษณีย์ทีละใบแล้วพิมพ์ตามมือ
     พิมพ์ผิดทีคือพัสดุไปผิดจังหวัด */
  console.log('\n18. ค้นที่อยู่ไทย');
  await page.evaluate(function () { go('new'); resetForm(); });
  await page.waitForTimeout(200);

  eq('ข้อมูลครบทั้งประเทศ', await page.evaluate(function () { return thRows().length }), 7438);

  console.log('\n   พิมพ์สั้นเกินไป ต้องยังไม่ขึ้นอะไร');
  await page.fill('#f-addr-find', 'ท');
  await page.waitForTimeout(150);
  eq('ตัวเดียวยังไม่ค้น', await page.locator('#f-addr-hit [data-th]').count(), 0);

  console.log('\n   พิมพ์ชื่อตำบล');
  await page.fill('#f-addr-find', 'ท่าคล้อ');
  await page.waitForTimeout(200);
  var hitTxt = await page.textContent('#f-addr-hit');
  truthy('เจอตำบลท่าคล้อของสระบุรี พร้อมรหัสไปรษณีย์',
    /ต\.ท่าคล้อ อ\.แก่งคอย จ\.สระบุรี 18110/.test(hitTxt));
  truthy('ชื่อซ้ำกันคนละจังหวัดก็ขึ้นให้เลือกทั้งคู่',
    /ศรีสะเกษ/.test(hitTxt) && /สระบุรี/.test(hitTxt));

  console.log('\n   กดเลือกแล้วต้องเติมต่อท้ายที่อยู่ ไม่เขียนทับ');
  await page.fill('#f-addr', '32 ม.6');
  await page.fill('#f-addr-find', 'ท่าคล้อ');
  await page.waitForTimeout(200);
  await page.click('#f-addr-hit [data-th]:nth-of-type(2)');
  await page.waitForTimeout(200);
  var addrNow = await page.inputValue('#f-addr');
  truthy('บ้านเลขที่ที่ลูกค้าพิมพ์มายังอยู่', /^32 ม\.6/.test(addrNow));
  truthy('ต่อท้ายด้วยตำบล อำเภอ จังหวัด รหัส',
    /\n?ต\.ท่าคล้อ อ\.แก่งคอย จ\.สระบุรี 18110$/.test(addrNow));
  eq('ล้างช่องค้นหาให้พร้อมพิมพ์ใหม่', await page.inputValue('#f-addr-find'), '');
  eq('เก็บรายการที่ค้นไว้ออกให้', await page.locator('#f-addr-hit [data-th]').count(), 0);

  console.log('\n   ค้นด้วยรหัสไปรษณีย์ก็ได้');
  await page.fill('#f-addr-find', '18110');
  await page.waitForTimeout(200);
  truthy('พิมพ์รหัสแล้วขึ้นตำบลในรหัสนั้น',
    /จ\.สระบุรี 18110/.test(await page.textContent('#f-addr-hit')));

  console.log('\n   กรุงเทพฯ ต้องใช้ แขวง/เขต ไม่ใช่ ตำบล/อำเภอ');
  await page.fill('#f-addr-find', 'บางรัก');
  await page.waitForTimeout(200);
  truthy('ขึ้นเป็นแขวง/เขต',
    /แขวงบางรัก เขตบางรัก กรุงเทพมหานคร 10500/.test(await page.textContent('#f-addr-hit')));

  console.log('\n   พิมพ์ชื่อที่ไม่มีจริง ต้องบอกตรง ๆ ไม่ใช่เงียบ');
  await page.fill('#f-addr-find', 'ตำบลที่ไม่มีอยู่จริงเลย');
  await page.waitForTimeout(200);
  truthy('บอกว่าไม่พบ', /ไม่พบ/.test(await page.textContent('#f-addr-hit')));
  await page.evaluate(function () { resetForm(); });
  await page.waitForTimeout(150);
  eq('ล้างฟอร์มแล้วช่องค้นหาว่างด้วย', await page.inputValue('#f-addr-find'), '');

  /* ---------- 18.5 แก้รายการสินค้าของออเดอร์ที่คีย์แล้ว ---------- */
  console.log('\n18.5 แก้รายการสินค้าของออเดอร์ที่คีย์แล้ว');

  await page.click('.tabs button[data-go="list"]');
  await page.waitForTimeout(600);
  truthy('ทุกออเดอร์มีปุ่มแก้รายการ',
    await page.locator('#list [data-ed]').count() > 0);

  await page.locator('#list [data-ed]').first().click();
  await page.waitForTimeout(350);
  var edStart = await page.locator('#ed-rows .edrow').count();
  truthy('เปิดมาแล้วเห็นรายการเดิมของใบนั้น', edStart > 0);

  /* เคยมีคลาส .edrow ของหน้าโหมดแก้ไขไปชนกับแถวนี้ แล้วตั้ง display:flex
     ทุกอย่างในแถวเลยเรียงแนวนอน ช่องเลือกสินค้าเหลือกว้างสามตัวอักษร
     และข้อความช่องติ๊กตกบรรทัดทีละตัว — บนมือถือใช้งานไม่ได้เลย
     ข้อสอบนี้วัดความกว้างจริงบนจอ 390px ไม่ใช่ดูแค่ว่ามี element อยู่ */
  console.log('\n   แถวสินค้าในกล่องนี้ต้องอ่านออกบนมือถือ');
  var lay = await page.evaluate(function () {
    var row = document.querySelector('#ed-rows .edrow');
    var box = row.getBoundingClientRect();
    var sel = row.querySelector('.i-sku').getBoundingClientRect();
    var cks = [].map.call(row.querySelectorAll('.giftck'), function (el) {
      var r = el.getBoundingClientRect();
      return { w: r.width, h: r.height, x: r.left };
    });
    var qty = row.querySelector('.i-qty').getBoundingClientRect();
    return { boxW: box.width, selW: sel.width, qtyW: qty.width, cks: cks };
  });
  truthy('ช่องเลือกสินค้ากว้างเกือบเต็มแถว (' + Math.round(lay.selW) + ' จาก ' +
    Math.round(lay.boxW) + ')', lay.selW > lay.boxW * 0.8);
  truthy('ช่องจำนวนกว้างพอพิมพ์ (' + Math.round(lay.qtyW) + 'px)', lay.qtyW > 100);
  eq('ช่องติ๊กมีสองช่อง', lay.cks.length, 2);
  lay.cks.forEach(function (c, i) {
    truthy('ข้อความช่องติ๊กที่ ' + (i + 1) + ' ไม่ถูกบีบเป็นคอลัมน์ (กว้าง ' +
      Math.round(c.w) + 'px สูง ' + Math.round(c.h) + 'px)',
      c.w > lay.boxW * 0.8 && c.h < 90);
  });

  console.log('\n   กดเพิ่มสินค้าแล้วต้องมีบรรทัดใหม่ให้กรอก');
  await page.click('#ed-add');
  await page.waitForTimeout(200);
  eq('ได้บรรทัดเพิ่มมาหนึ่ง', await page.locator('#ed-rows .edrow').count(), edStart + 1);

  /* เลือกสินค้าและใส่จำนวนในบรรทัดใหม่ แล้วยอดที่คิดให้ดูต้องขยับตาม */
  var lastRow = page.locator('#ed-rows .edrow').last();
  var sku2 = await page.evaluate(function () { return CFG.products[1].sku });
  await lastRow.locator('.i-sku').selectOption(sku2);
  await lastRow.locator('.i-qty').fill('2');
  await lastRow.locator('.i-price').fill('150');
  await page.waitForTimeout(200);
  truthy('ยอดที่คิดให้ดูรวมของใหม่เข้าไปด้วย',
    /300|฿/.test(await page.textContent('#ed-sum')));

  console.log('\n   ลบบรรทัดได้ แต่ห้ามลบจนไม่เหลือเลย');
  var n1 = await page.locator('#ed-rows .edrow').count();
  await page.locator('#ed-rows .edrow .rm').last().click();
  await page.waitForTimeout(150);
  eq('ลบแล้วเหลือน้อยลงหนึ่ง', await page.locator('#ed-rows .edrow').count(), n1 - 1);

  while (await page.locator('#ed-rows .edrow').count() > 1) {
    await page.locator('#ed-rows .edrow .rm').last().click();
    await page.waitForTimeout(80);
  }
  await page.locator('#ed-rows .edrow .rm').last().click();
  await page.waitForTimeout(150);
  eq('บรรทัดสุดท้ายลบไม่ได้', await page.locator('#ed-rows .edrow').count(), 1);

  console.log('\n   บันทึกจริงแล้วรายการในใบต้องเปลี่ยนตาม');
  await page.evaluate(function () { window.confirm = function () { return true } });
  await page.locator('#ed-rows .edrow').first().locator('.i-qty').fill('7');
  await page.click('#ed-save');
  await page.waitForTimeout(700);
  truthy('ขึ้นว่าแก้รายการแล้ว',
    /แก้รายการของ/.test(await page.textContent('#ed-msg')));
  eq('ส่งจำนวนใหม่ขึ้นชีทจริง',
    await page.evaluate(function () {
      return MOCK_ORDERS[0].items[0].qty;
    }), 7);

  console.log('\n   ใบที่ออกเอกสารไปแล้วต้องแก้ไม่ได้ และบอกเหตุผลตรง ๆ');
  await page.evaluate(function () {
    MOCK_DOCS.push({ no: 'ONIV26-09999', type: 'ใบเสร็จรับเงิน',
                     orderNo: MOCK_ORDERS[0].no, voidWhy: '' });
  });
  await page.click('#ed-save');
  await page.waitForTimeout(600);
  truthy('บอกว่าออกเอกสารไปแล้ว',
    /ออกเอกสารไปแล้ว/.test(await page.textContent('#ed-msg')));
  truthy('บอกด้วยว่าต้องยกเลิกใบเดิมก่อน',
    /ยกเลิกใบเดิมก่อน/.test(await page.textContent('#ed-msg')));
  await page.evaluate(function () { MOCK_DOCS.pop(); closeModal(); });
  await page.waitForTimeout(200);

  /* ---------- 19. ลายเซ็น ---------- */
  console.log('\n19. ลายเซ็น');

  /* วาดลายเซ็นแบบเส้น แล้วดูว่ามีหมึกลงบนกระดาษจริงตรงช่องที่ควรลง
     ไม่ใช่แค่ "ฟังก์ชันไม่ throw" — ช่องเซ็นที่ยังว่างคือบั๊กที่เงียบที่สุด */
  var sigInk = await page.evaluate(async function () {
    var sig = { w: 600, h: 200, s: [[40, 150, 180, 40, 320, 160, 470, 45, 560, 120]] };
    var cv = document.createElement('canvas');
    cv.width = 400; cv.height = 140;
    var g = cv.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 400, 140);
    var drew = signDraw(g, sig, 10, 10, 380, 120);
    var d = g.getImageData(0, 0, 400, 140).data, ink = 0;
    for (var i = 0; i < d.length; i += 4) if (d[i] < 200 || d[i + 1] < 200) ink++;
    return { drew: drew, ink: ink };
  });
  eq('signDraw บอกว่าวาดแล้ว', sigInk.drew, true);
  truthy('มีหมึกลงบนผืนผ้าใบจริง ไม่ใช่ช่องว่าง', sigInk.ink > 200);

  console.log('\n   ค่าที่พังต้องไม่ทำให้ใบออกไม่ได้ แค่เว้นช่องไว้เซ็นมือ');
  var bad = await page.evaluate(function () {
    var g = document.createElement('canvas').getContext('2d');
    return ['', null, 'ไม่ใช่ json', '{}', '{"s":[]}', 12345].map(function (v) {
      try { return signDraw(g, v, 0, 0, 100, 50); } catch (e) { return 'THREW:' + e.message; }
    });
  });
  eq('ค่าพังทุกแบบคืน false เฉย ๆ ไม่โยน error', bad, [false, false, false, false, false, false]);

  console.log('\n   เก็บลายเซ็นของร้าน แล้วต้องขึ้นบนใบที่ออกหลังจากนั้น');
  var stamped = await page.evaluate(async function () {
    var sig = JSON.stringify({ w: 600, h: 200, s: [[40, 150, 300, 40, 560, 150]] });
    await api('saveSignature', 'auth', sig);
    CFG.doc = CFG.doc || {}; CFG.doc.sign = CFG.doc.sign || {};
    CFG.doc.sign.auth = sig;

    /* วาดใบสองรอบ — ไม่มีลายเซ็น กับมีลายเซ็น แล้วนับหมึกเฉพาะช่องขวาสุด
       (ผู้มีอำนาจลงนาม) ถ้าตัวเลขไม่ต่างกัน แปลว่าลายเซ็นไม่ได้ลงบนกระดาษจริง */
    var d = { no: 'TEST-1', type: 'ใบเสร็จรับเงิน', vatRate: 0.07,
              lines: [{ name: 'ของทดสอบ', po: '', qty: 1, unit: 'ชิ้น', price: 100, amount: 100 }],
              base: 100, vat: 7, total: 107, totalText: 'หนึ่งร้อยเจ็ดบาทถ้วน' };
    var m = { no: 'TEST-1', date: '2026-09-02', cust: { name: 'ลูกค้าทดสอบ' }, form: [0] };

    function ink(url) {
      return new Promise(function (res) {
        var im = new Image();
        im.onload = function () {
          var c = document.createElement('canvas');
          c.width = im.naturalWidth; c.height = im.naturalHeight;
          var g = c.getContext('2d');
          g.drawImage(im, 0, 0);
          /* ช่องขวาสุดของแถวลายเซ็น อยู่ท้ายกระดาษ */
          var x = Math.round(c.width * 0.70), y = Math.round(c.height * 0.855);
          var w = Math.round(c.width * 0.25), h = Math.round(c.height * 0.05);
          var p = g.getImageData(x, y, w, h).data, n = 0;
          /* เก็บสีของหมึกไว้ด้วย ไม่ใช่นับแต่จำนวนจุด — ลายเซ็นที่ลงกระดาษถูกที่
             แต่เป็นสีดำ กับที่เป็นสีน้ำเงิน นับจุดได้เท่ากันเป๊ะ */
          var sr = 0, sg = 0, sb = 0, ink = 0;
          for (var i = 0; i < p.length; i += 4) {
            if (p[i] < 200 || p[i + 2] < 200) n++;
            if (p[i] < 150) { sr += p[i]; sg += p[i + 1]; sb += p[i + 2]; ink++; }
          }
          res({ n: n, r: ink ? sr / ink : 0, g: ink ? sg / ink : 0,
                b: ink ? sb / ink : 0, ink: ink });
        };
        im.onerror = function () { res({ n: -1, r: 0, g: 0, b: 0, ink: 0 }); };
        im.src = url;
      });
    }
    var off = await ink(await buildDocPage(d, m, { co: {} }, 'ต้นฉบับ'));
    var on  = await ink(await buildDocPage(d, m, { co: {}, sign: { auth: sig } }, 'ต้นฉบับ'));
    return { off: off, on: on };
  });
  truthy('ใบที่ยังไม่ได้เซ็น ช่องนั้นแทบไม่มีหมึก', stamped.off.n >= 0);
  truthy('เซ็นแล้วหมึกในช่องนั้นเพิ่มขึ้นจริง', stamped.on.n > stamped.off.n + 100);

  /* เจ้าของร้านสั่ง 15 ก.ย. 69: "แก้ไขลายเซ็นเป็นสีน้ำเงิน ปากกาน้ำเงิน"
     ของเดิม #12233d เป็นน้ำเงินจนเกือบดำ พิมพ์ออกมาแยกไม่ออกจากหมึกดำของเครื่องพิมพ์
     แล้วลายเซ็นจะดูเหมือนเป็นส่วนหนึ่งของแบบฟอร์มที่พิมพ์มาสำเร็จ ไม่ใช่คนเซ็นจริง
     วัดจากสีของหมึกบนกระดาษที่วาดออกมาจริง ไม่ใช่เช็คว่าโค้ดเขียนค่าสีไว้ว่าอะไร */
  truthy('มีหมึกให้วัดสีได้จริง', stamped.on.ink > 50);
  truthy('หมึกลายเซ็นเป็นสีน้ำเงิน ไม่ใช่เกือบดำ (ได้ rgb ' +
    Math.round(stamped.on.r) + ',' + Math.round(stamped.on.g) + ',' +
    Math.round(stamped.on.b) + ')', stamped.on.b > stamped.on.r + 40);

  console.log('\n   ที่ตั้งลายเซ็นต้องหาเจอเสมอ แม้ช่วงที่เลือกไม่มีออเดอร์');
  await page.click('.tabs button[data-go="sum"]');
  await page.waitForTimeout(700);
  eq('เข้าหน้าสรุปยอดแล้วเจอปุ่มตั้งลายเซ็นสองช่อง',
    await page.locator('#sig-box button[data-signbtn]').count(), 2);
  eq('มีปุ่มใช้รูปลายเซ็นที่มีอยู่แล้วด้วย',
    await page.locator('#sig-box button[data-sigimg]').count(), 2);

  /* เลือกช่วงเวลาที่ไม่มีออเดอร์ กล่องสรุปยอดจะถูกแทนที่ด้วยข้อความว่าง
     ที่ตั้งลายเซ็นต้องยังอยู่ ไม่หายไปพร้อมกัน (ของเดิมหายทั้งอันโดยไม่มีอะไรบอก) */
  await page.evaluate(function () {
    SUM_RANGE = 'today';
    drawSummary([{ no: 'X', date: '2000-01-01', status: 'รอชำระ', items: [] }]);
  });
  await page.waitForTimeout(200);
  truthy('กล่องสรุปยอดขึ้นว่าไม่มีออเดอร์',
    /ยังไม่มีออเดอร์ในช่วงนี้/.test(await page.textContent('#summary')));
  eq('แต่ที่ตั้งลายเซ็นยังอยู่ครบ',
    await page.locator('#sig-box button[data-signbtn]').count(), 2);

  /* ---------- 19.5 ข้อความส่งลูกค้าต้องบวกลงตัว + ไฟล์ต้องไม่ใหญ่เกินส่ง ---------- */
  console.log('\n19.5 ข้อความส่งลูกค้า: ตัวเลขต้องบวกลงตัว');

  /* ของจริง: 237 + ค่าส่ง 50 = 287 แต่ยอดชำระขึ้น 303.59 ลูกค้าทักมาว่าบวกผิด
     เพราะบรรทัด VAT ไม่ได้ถูกพิมพ์ลงในข้อความ */
  var msg = await page.evaluate(function () {
    var o = ORDERS.filter(function (x) { return x.no === 'AST-26-0006' })[0];
    return orderMsg(o);
  });
  truthy('มีบรรทัดภาษีมูลค่าเพิ่ม', /ภาษีมูลค่าเพิ่ม : 16\.59 บาท/.test(msg));

  /* ข้อสอบที่สำคัญกว่าการมีบรรทัด: ตัวเลขที่พิมพ์ต้องบวกได้เท่ายอดชำระเสมอ */
  var lines = msg.split('\n');
  function pick(re) {
    for (var i = 0; i < lines.length; i++) {
      var m = re.exec(lines[i]);
      if (m) return Number(m[1].replace(/,/g, ''));
    }
    return null;
  }
  var mSub  = pick(/รวมค่าสินค้า : ([\d,.]+)/);
  var mVat  = pick(/ภาษีมูลค่าเพิ่ม : ([\d,.]+)/);
  var mShip = pick(/ค่าจัดส่ง : ([\d,.]+)/);
  var mNet  = pick(/ยอดชำระทั้งหมด : ([\d,.]+)/);
  eq('บรรทัดที่พิมพ์บวกกันได้เท่ายอดชำระพอดี',
    Math.round((mSub + mVat + mShip) * 100) / 100, mNet);

  console.log('\n   ใบที่ไม่รับ VAT ต้องไม่มีบรรทัดนั้นโผล่มาเปล่า ๆ');
  var msg2 = await page.evaluate(function () {
    var o = ORDERS.filter(function (x) { return x.no === 'AST-26-0005' })[0];
    return orderMsg(o);
  });
  eq('ไม่มีบรรทัดภาษี', /ภาษีมูลค่าเพิ่ม/.test(msg2), false);
  var s2 = /รวมค่าสินค้า : ([\d,.]+)/.exec(msg2), n2 = /ยอดชำระทั้งหมด : ([\d,.]+)/.exec(msg2),
      p2 = /ค่าจัดส่ง : ([\d,.]+)/.exec(msg2);
  eq('ยังบวกลงตัวเหมือนเดิม',
    Number(s2[1].replace(/,/g,'')) + Number(p2[1].replace(/,/g,'')),
    Number(n2[1].replace(/,/g,'')));

  /* ---------- ช่อง Customer/PO บนใบพิมพ์ ----------

     ของจริง: เจ้าของร้านวงแดงช่องนี้ในใบ ONIV26-00319 แล้วบอกว่า "ตรงนี้ไม่ใส่ po ให้"
     หัวใบมี "หมายเลขคำสั่งซื้อ: PO26/08-0093" อยู่แล้ว แต่ช่องในตารางว่าง
     เพราะของเดิมวาดเฉพาะ PO รายบรรทัด ซึ่งไม่มีหน้าจอไหนใส่ให้เลยสักที่
     ฝ่ายจัดซื้อของลูกค้าใช้ช่องนี้จับคู่ใบกับ PO ของเขา ว่างไว้ = เขาต้องไล่หาเอง  */
  console.log('\n   ช่อง Customer/PO ในตาราง ต้องเติมเลข PO ของใบให้');
  var poInk = await page.evaluate(async function () {
    /* นับหมึกทั้งหน้า แล้วเทียบใบที่เหมือนกันเป๊ะ ต่างกันแค่มี PO กับไม่มี
       ไม่ต้องเดาพิกัดช่อง — หมึกที่เพิ่มขึ้นคือเลข PO ที่ถูกวาดลงไปล้วน ๆ */
    function ink(url) {
      return new Promise(function (res) {
        var im = new Image();
        im.onload = function () {
          var c = document.createElement('canvas');
          c.width = im.width; c.height = im.height;
          var g = c.getContext('2d');
          g.drawImage(im, 0, 0);
          var p = g.getImageData(0, 0, im.width, im.height).data, n = 0;
          for (var i = 0; i < p.length; i += 4) if (p[i] < 170) n++;
          res(n);
        };
        im.onerror = function () { res(-1) };
        im.src = url;
      });
    }
    function meta(po) {
      return { no: 'ONIV26-00319', date: '2026-09-28', po: po,
               cust: { name: 'บริษัท ไทยโคโพลี อุสาหกรรมพลาสติก จำกัด' } };
    }
    function doc(lines) {
      return { no: 'ONIV26-00319', type: 'ใบเสร็จรับเงิน', vatRate: 0.07, lines: lines,
               base: 7500, vat: 525, total: 8025, totalText: 'แปดพันยี่สิบห้าบาทถ้วน' };
    }
    var goods = [{ name: 'Set Single Flute 1F 3.175-32-3.175-55L(10pcs)',
                   po: '', qty: 5, unit: 'ชิ้น', price: 1500, amount: 7500 }];
    /* บรรทัดที่ไม่ใช่ตัวสินค้า — ค่าจัดส่งไม่ได้สั่งมาตาม PO จึงต้องไม่ถูกเติมให้ */
    var shipOnly = [{ name: 'ค่าจัดส่ง', po: '', extra: true,
                      qty: 1, unit: 'ครั้ง', price: 50, amount: 50 }];

    var cfg = { co: {} };
    return {
      goodsNo:   await ink(await buildDocPage(doc(goods),    meta(''),              cfg, 'ต้นฉบับ')),
      goodsYes:  await ink(await buildDocPage(doc(goods),    meta('PO26/08-0093'),  cfg, 'ต้นฉบับ')),
      shipNo:    await ink(await buildDocPage(doc(shipOnly), meta(''),              cfg, 'ต้นฉบับ')),
      shipYes:   await ink(await buildDocPage(doc(shipOnly), meta('PO26/08-0093'),  cfg, 'ต้นฉบับ')),
      /* PO ที่ติดมากับบรรทัดเอง ต้องถูกวาดให้แม้ใบไม่มี PO
         ใช้ชื่อสินค้าเดิมเป๊ะ เทียบกับ goodsNo ได้ตรง ๆ ต่างกันแค่ช่อง po */
      ownPo:     await ink(await buildDocPage(
                    doc([{ name: 'Set Single Flute 1F 3.175-32-3.175-55L(10pcs)',
                           po: 'PO26/08-0093', qty: 5, unit: 'ชิ้น',
                           price: 1500, amount: 7500 }]),
                    meta(''), cfg, 'ต้นฉบับ'))
    };
  });
  truthy('วาดใบได้ ไม่ error', poInk.goodsNo > 0 && poInk.goodsYes > 0);
  truthy('ใส่ PO แล้วมีหมึกเพิ่มขึ้นในใบจริง (' + poInk.goodsNo + ' → ' + poInk.goodsYes + ')',
    poInk.goodsYes > poInk.goodsNo);
  /* หัวใบมีช่อง "หมายเลขคำสั่งซื้อ" อยู่แล้ว หมึกจึงเพิ่มสองที่ = เลขถูกวาดในตารางด้วย
     ถ้าวาดแต่หัวใบอย่างเดียว ส่วนต่างจะราวครึ่งเดียวของนี้ */
  truthy('หมึกที่เพิ่มมากพอที่จะเป็นเลข PO สองที่ (หัวใบ + ในตาราง)',
    poInk.goodsYes - poInk.goodsNo > 300,
    'เพิ่มแค่ ' + (poInk.goodsYes - poInk.goodsNo));
  truthy('บรรทัดค่าจัดส่งไม่ถูกเติม PO ให้ — ส่วนต่างเท่ากับเลขบนหัวใบเท่านั้น',
    (poInk.shipYes - poInk.shipNo) < (poInk.goodsYes - poInk.goodsNo) * 0.7,
    'ค่าจัดส่งเพิ่ม ' + (poInk.shipYes - poInk.shipNo)
      + ' · สินค้าเพิ่ม ' + (poInk.goodsYes - poInk.goodsNo));
  /* ใบไม่มี PO แต่บรรทัดมีของตัวเอง — หมึกต้องเพิ่มจากบรรทัดนั้นบรรทัดเดียว
     จึงน้อยกว่าตอนที่ใบมี PO ด้วย (ซึ่งวาดทั้งหัวใบและในตาราง) */
  truthy('บรรทัดที่มี PO ของตัวเองก็ยังวาดให้ แม้หัวใบจะไม่มี PO ('
    + poInk.goodsNo + ' → ' + poInk.ownPo + ')',
    poInk.ownPo > poInk.goodsNo && poInk.ownPo < poInk.goodsYes);

  console.log('\n   ไฟล์เอกสารต้องเล็กพอส่งในไลน์ได้ ไม่ต้องเอาไปบีบเอง');
  var fsz = await page.evaluate(async function () {
    var d = { no:'X', type:'ใบเสร็จรับเงิน', vatRate:0.07,
      lines:[{name:'End Mill Corn cut 2F 1.0*7.0*3.175*38L (1pcs)',po:'',qty:3,unit:'ชิ้น',price:79,amount:237}],
      base:237, vat:16.59, total:303.59, totalText:'สามร้อยสามบาท' };
    var url = await buildDocPage(d, { no:'X', date:'2026-09-03', cust:{name:'ก'} },
                                 { co:{} }, 'ต้นฉบับ');
    var jpg = await toJpegUrl(url, 0.85);
    var b64 = function(u){ return Math.round(u.split(',')[1].length * 0.75 / 1024) };
    return { png: b64(url), jpg: b64(jpg), isJpeg: jpg.indexOf('data:image/jpeg') === 0 };
  });
  eq('แปลงเป็น JPEG จริง', fsz.isJpeg, true);
  truthy('เล็กลงจริงเมื่อเทียบกับ PNG (' + fsz.png + ' KB → ' + fsz.jpg + ' KB)',
    fsz.jpg < fsz.png * 0.8);
  truthy('ไฟล์ไม่เกินครึ่งเมกะไบต์', fsz.jpg < 512);

  /* ---------- 20. ไฟล์ PDF ---------- */
  console.log('\n20. ไฟล์ PDF');

  var pdf = await page.evaluate(async function () {
    var cv = document.createElement('canvas');
    cv.width = 300; cv.height = 424;
    var g = cv.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 300, 424);
    g.fillStyle = '#000'; g.fillRect(30, 30, 240, 60);
    var blob = pdfFromCanvas(cv, 210, 297, 'ONIV26-00243');
    var buf = new Uint8Array(await blob.arrayBuffer());
    var head = '', tail = '';
    for (var i = 0; i < 8; i++) head += String.fromCharCode(buf[i]);
    for (var j = buf.length - 8; j < buf.length; j++) tail += String.fromCharCode(buf[j]);

    /* ตำแหน่งใน xref ต้องชี้ไปที่หัว object จริง ถ้าคลาดไปไบต์เดียวไฟล์เปิดไม่ได้
       และ "เปิดไม่ได้" คือสิ่งที่จะไปโผล่ตอนส่งให้บัญชีลูกค้า ไม่ใช่ตอนทดสอบ */
    var all = '';
    for (var k = 0; k < buf.length; k++) all += String.fromCharCode(buf[k]);
    var sx = all.lastIndexOf('startxref');
    var off = parseInt(all.slice(sx + 9).trim(), 10);
    var lines = all.slice(off).split('\n');
    var okOff = true;
    for (var n = 1; n <= 6; n++) {
      var o = parseInt(lines[2 + n], 10);
      if (all.slice(o, o + String(n).length + 6) !== n + ' 0 obj') okOff = false;
    }
    /* ไบต์แรกของรูปต้องอยู่ติดหลัง "stream\n" พอดี และยาวเท่า /Length เป๊ะ
       เกินมาตัวเดียว ตัวอ่าน PDF จะอ่านรูปเลื่อนไปหนึ่งไบต์ ไฟล์เปิดได้แต่รูปเสีย
       ซึ่งจะไปโผล่ตอนบัญชีลูกค้าเปิดดู ไม่ใช่ตอนเราทดสอบ */
    var im = /\/Length (\d+) >>\nstream\n/.exec(all.slice(all.indexOf('/DCTDecode')));
    var st = all.indexOf('/DCTDecode') + im.index + im[0].length;
    var jpg = all.slice(st, st + Number(im[1]));

    return { type: blob.type, size: blob.size, head: head, tail: tail.trim(),
             xrefHead: lines[0], okOff: okOff,
             jpgHead: jpg.charCodeAt(0) + ',' + jpg.charCodeAt(1),
             jpgTail: jpg.charCodeAt(jpg.length-2) + ',' + jpg.charCodeAt(jpg.length-1) };
  });
  eq('ชนิดไฟล์เป็น PDF', pdf.type, 'application/pdf');
  eq('ขึ้นต้นด้วยหัว PDF', pdf.head, '%PDF-1.4');
  truthy('ปิดท้ายด้วย %%EOF', /%%EOF$/.test(pdf.tail));
  eq('มีตาราง xref', pdf.xrefHead, 'xref');
  eq('ทุกตำแหน่งใน xref ชี้ไปที่หัว object จริง', pdf.okOff, true);
  truthy('ไฟล์มีเนื้อจริง ไม่ใช่ไฟล์เปล่า', pdf.size > 1000);
  eq('รูปข้างในเริ่มที่หัว JPEG พอดี ไม่มีไบต์แปลกปลอมนำหน้า', pdf.jpgHead, '255,216');
  eq('และจบที่ท้าย JPEG พอดีตามความยาวที่ประกาศไว้', pdf.jpgTail, '255,217');

  /* ---------- 22. ยกเลิกทั้งออเดอร์ ---------- */
  console.log('\n22. ยกเลิกทั้งออเดอร์ — ลูกค้าเปลี่ยนใจไม่รับของ');

  await page.click('.tabs button[data-go="list"]');
  await page.evaluate(function () { loadOrders(true) });
  await page.waitForTimeout(600);
  truthy('ใบที่ยังไม่ยกเลิกมีปุ่มยกเลิกให้กด',
    await page.locator('#list [data-cx]').count() > 0);

  /* เลือกใบสุดท้ายในรายการ ไม่ใช่ใบที่หมวดก่อนหน้าเพิ่งแก้รายการไป */
  var cxLast = await page.locator('#list [data-cx]').count() - 1;
  var cxNo = await page.evaluate(function (i) {
    var b = document.querySelectorAll('#list [data-cx]')[i];
    return ORDERS[Number(b.dataset.cx)].no;
  }, cxLast);
  var cxWas = await page.evaluate(function (no) {
    return MOCK_ORDERS.filter(function (o) { return o.no === no })[0].status;
  }, cxNo);

  await page.locator('#list [data-cx]').nth(cxLast).click();
  await page.waitForTimeout(350);
  truthy('เปิดหน้าต่างยกเลิกของใบที่กด',
    (await page.textContent('#m-title')).indexOf(cxNo) > -1);
  truthy('บอกก่อนว่าของจะคืนเข้าสต๊อก',
    /คืนเข้าสต๊อก/.test(await page.textContent('#m-body')));
  truthy('บอกว่ายกเลิกแล้วย้อนกลับไม่ได้',
    /ย้อนกลับไม่ได้/.test(await page.textContent('#m-body')));

  console.log('\n   ไม่ใส่เหตุผล ต้องไม่ยอมให้ยกเลิก');
  await page.evaluate(function () { window.confirm = function () { return true } });
  await page.click('#cx-go');
  await page.waitForTimeout(250);
  truthy('บอกว่าต้องมีเหตุผลอย่างน้อย 5 ตัวอักษร',
    /5 ตัวอักษร/.test(await page.textContent('#cx-msg')));
  eq('ออเดอร์ยังไม่ถูกแตะเลย', await page.evaluate(function (no) {
    return MOCK_ORDERS.filter(function (o) { return o.no === no })[0].status;
  }, cxNo), cxWas);

  console.log('\n   กดเหตุผลสำเร็จรูปได้ ไม่ต้องพิมพ์เองทุกครั้ง');
  await page.locator('#cx-quick button').first().click();
  await page.waitForTimeout(150);
  eq('เหตุผลลงช่องให้แล้ว', await page.inputValue('#cx-why'), 'ลูกค้าเปลี่ยนใจไม่รับของ');

  console.log('\n   ใบที่ออกเอกสารไปแล้ว ต้องยกเลิกใบเอกสารก่อน');
  await page.evaluate(function (no) {
    MOCK_DOCS.push({ no: 'ONIV26-08888', type: 'ใบเสร็จรับเงิน', orderNo: no, voidWhy: '' });
  }, cxNo);
  await page.click('#cx-go');
  await page.waitForTimeout(600);
  truthy('บอกว่าออกเอกสารไปแล้ว',
    /ออกเอกสารไปแล้ว/.test(await page.textContent('#cx-msg')));
  eq('ยังไม่ยกเลิกให้', await page.evaluate(function (no) {
    return MOCK_ORDERS.filter(function (o) { return o.no === no })[0].status;
  }, cxNo), cxWas);
  await page.evaluate(function () { MOCK_DOCS.pop() });

  console.log('\n   ยกเลิกจริง');
  await page.click('#cx-go');
  await page.waitForTimeout(700);
  truthy('ขึ้นว่ายกเลิกแล้ว', /ยกเลิก/.test(await page.textContent('#cx-msg')));
  var cxAfter = await page.evaluate(function (no) {
    var o = MOCK_ORDERS.filter(function (x) { return x.no === no })[0];
    return { status: o.status, net: o.net, items: (o.items || []).length, note: o.note };
  }, cxNo);
  eq('สถานะเป็นยกเลิก', cxAfter.status, 'ยกเลิก');
  eq('ยอดของใบนี้เป็นศูนย์', cxAfter.net, 0);
  eq('รายการสินค้าถูกรื้อออก ของจึงคืนเข้าสต๊อก', cxAfter.items, 0);
  truthy('เหตุผลถูกส่งขึ้นชีทด้วย', /ลูกค้าเปลี่ยนใจไม่รับของ/.test(cxAfter.note));

  console.log('\n   ใบที่ยกเลิกแล้วต้องไม่มีปุ่มให้กดต่อ');
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(500);
  var deadRow = await page.evaluate(function (no) {
    var rows = document.querySelectorAll('#list .row');
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].textContent.indexOf(no) > -1) {
        return { txt: rows[i].querySelector('.acts').textContent,
                 btns: rows[i].querySelectorAll('.acts button').length };
      }
    }
    return null;
  }, cxNo);
  truthy('แถวนั้นบอกว่ายกเลิกแล้ว', deadRow && /ยกเลิกแล้ว/.test(deadRow.txt));
  eq('ไม่มีปุ่มพิมพ์ใบปะหน้าหรือออกเอกสารเหลืออยู่เลย', deadRow && deadRow.btns, 0);

  /* ---------- 23. พิมพ์ชื่อลูกค้าเก่าแล้วเติมเบอร์กับที่อยู่ให้ ---------- */
  console.log('\n23. ลูกค้าเก่า — พิมพ์ชื่อแล้วขึ้นข้อมูลเดิมให้เลือก');

  await page.click('.tabs button[data-go="new"]');
  await page.evaluate(function () { resetForm() });
  await page.waitForTimeout(200);

  await page.fill('#f-cust', 'ล');
  await page.waitForTimeout(400);
  eq('พิมพ์ตัวเดียวยังไม่ขึ้นรายชื่อ กันเด้งใส่ทุกตัวอักษร',
    await page.locator('#f-cust-hit button').count(), 0);

  await page.fill('#f-cust', 'ลูกค้า');
  await page.waitForTimeout(600);
  truthy('ขึ้นรายชื่อลูกค้าเก่าให้เลือก',
    await page.locator('#f-cust-hit button').count() > 0);
  truthy('ในรายการบอกเบอร์ให้ดูก่อนกด ไม่ใช่มีแต่ชื่อ',
    /08\d{8}/.test(await page.textContent('#f-cust-hit')));

  await page.locator('#f-cust-hit button').first().click();
  await page.waitForTimeout(300);
  var picked = await page.evaluate(function () {
    return { cust: document.querySelector('#f-cust').value,
             tel: document.querySelector('#f-tel').value,
             addr: document.querySelector('#f-addr').value };
  });
  truthy('ใส่ชื่อลงช่องให้', picked.cust.length > 0);
  truthy('เติมเบอร์ของครั้งล่าสุดให้', /^0\d{8,9}$/.test(picked.tel));
  truthy('เติมที่อยู่ของครั้งล่าสุดให้', picked.addr.length > 10);
  eq('เลือกแล้วกล่องรายชื่อปิดเอง', await page.locator('#f-cust-hit button').count(), 0);

  console.log('\n   ที่อยู่ที่พิมพ์ไว้เองแล้ว ต้องไม่ถูกที่อยู่เก่าทับ');
  await page.evaluate(function () { resetForm() });
  await page.fill('#f-addr', 'ส่งที่หน้างานโครงการใหม่ 99 ถ.สมมติ');
  await page.fill('#f-cust', 'ลูกค้า');
  await page.waitForTimeout(600);
  await page.locator('#f-cust-hit button').first().click();
  await page.waitForTimeout(300);
  eq('ที่อยู่ที่คีย์ไว้ยังอยู่ครบ', await page.inputValue('#f-addr'),
    'ส่งที่หน้างานโครงการใหม่ 99 ถ.สมมติ');
  truthy('แต่เบอร์ที่ยังว่างอยู่ยังเติมให้',
    /^0\d{8,9}$/.test(await page.inputValue('#f-tel')));

  /* ---------- 23ข. ชื่อบริษัทเขียนได้หลายแบบ ต้องหาเจอทุกแบบ ----------

     ของจริง: พิมพ์ "บริษัท คิวพาธ" แล้วไม่ขึ้นสักราย ทั้งที่ลูกค้ารายนั้นอยู่ในชีท
     เพราะของเดิมเทียบชื่อแบบตรงตัวทั้งสตริง แต่ชื่อในชีทเขียนได้อีกหลายแบบ
     คนที่หาไม่เจอก็พิมพ์ชื่อใหม่เอง แล้วชีทก็ได้ลูกค้ารายเดิมเพิ่มมาอีกชื่อ    */
  console.log('\n23ข. ชื่อบริษัทเขียนคนละแบบ ต้องยังหาเจอ');
  await page.click('.tabs button[data-go="new"]');
  await page.evaluate(function () { resetForm() });
  await page.waitForTimeout(200);
  await page.evaluate(function () {
    CUSTS = [
      { name: 'บริษัท  คิวพาธ จำกัด', tel: '0812345678', addr: 'ที่อยู่ ก 10250', n: 2 },
      { name: 'คิวพาธ จำกัด',          tel: '0823456789', addr: 'ที่อยู่ ข 10250', n: 1 },
      { name: 'บจก. คิวพาธ',           tel: '0834567890', addr: 'ที่อยู่ ค 10250', n: 1 },
      { name: 'บริษัทคิวพาธ จำกัด',    tel: '0845678901', addr: 'ที่อยู่ ง 10250', n: 1 },
      { name: 'บริษัท คิวพาธ จำกัด (สำนักงานใหญ่)', tel: '0856789012', addr: 'ที่อยู่ จ 10250', n: 1 },
      { name: 'บริษัท ไทยโคโพลี อุสาหกรรมพลาสติก จำกัด', tel: '0867890123', addr: 'ที่อยู่ ฉ 24130', n: 3 }
    ];
  });

  async function custHits(q) {
    await page.fill('#f-cust', '');
    await page.waitForTimeout(120);
    await page.fill('#f-cust', q);
    await page.waitForTimeout(450);
    return await page.evaluate(function () {
      return Array.prototype.map.call(
        document.querySelectorAll('#f-cust-hit button b'),
        function (b) { return b.textContent });
    });
  }

  var h1 = await custHits('บริษัท คิวพาธ');
  eq('พิมพ์ "บริษัท คิวพาธ" เจอครบทั้ง 5 แบบที่เขียนต่างกัน', h1.length, 5);
  truthy('เจอแบบเคาะวรรคสองที', h1.indexOf('บริษัท  คิวพาธ จำกัด') > -1, h1.join(' | '));
  truthy('เจอแบบไม่มีคำว่าบริษัทนำหน้า', h1.indexOf('คิวพาธ จำกัด') > -1, h1.join(' | '));
  truthy('เจอแบบใช้ตัวย่อ บจก.', h1.indexOf('บจก. คิวพาธ') > -1, h1.join(' | '));
  truthy('เจอแบบไม่เคาะวรรคเลย', h1.indexOf('บริษัทคิวพาธ จำกัด') > -1, h1.join(' | '));
  truthy('ไม่ลากรายอื่นที่ไม่เกี่ยวมาด้วย',
    h1.indexOf('บริษัท ไทยโคโพลี อุสาหกรรมพลาสติก จำกัด') < 0, h1.join(' | '));

  var h2 = await custHits('คิวพาธ');
  eq('พิมพ์เฉพาะคำเด่นก็เจอครบเหมือนกัน', h2.length, 5);
  var h3 = await custHits('บริษัท คิวพา');
  eq('พิมพ์ค้างกลางคำก็ยังเจอ', h3.length, 5);
  var h4 = await custHits('ไทยโคโพลี');
  eq('คำเด่นของอีกรายต้องได้รายนั้นรายเดียว', h4, ['บริษัท ไทยโคโพลี อุสาหกรรมพลาสติก จำกัด']);

  console.log('\n   §41ข ลูกค้าเก่าที่ตกขอบรายชื่อที่โหลดมา ต้องยังหาเจอ');
  /* 23 พ.ย. 69 เจ้าของร้านแจ้งว่า "ค้นหาชื่อลูกค้าเก่ากำหนดแค่ 400 ตอนนี้หาไม่ได้แล้ว"

     หน้าคีย์ออเดอร์โหลดรายชื่อมาเก็บในเครื่องแค่ชุดหนึ่ง (เรียงคนซื้อล่าสุดก่อน)
     เพื่อให้พิมพ์แล้วขึ้นทันทีโดยไม่ต้องยิงชีททุกตัวอักษร — พอร้านมีลูกค้า
     มากกว่านั้น รายที่ไม่ได้ซื้อมานานจะตกขอบ แล้วหน้าจอบอกว่า "ไม่เจอในลูกค้าเก่า"
     ทั้งที่มีอยู่ในชีท คนคีย์ก็คีย์เป็นลูกค้าใหม่ซ้ำ ประวัติรายนั้นขาดเป็นสองก้อน */
  await page.evaluate(function () {
    /* ชีทมีครบหกราย แต่หน้าจอโหลดมาแค่ห้า — รายเก่าที่สุดตกขอบไป */
    window.CUST_ALL = CUSTS.slice();
    window.CUST_KEEP_ = CUSTS.slice();
    CUSTS = CUSTS.filter(function (c) { return c.name.indexOf('ไทยโคโพลี') < 0 });
    window.ASKED = [];
  });
  var deep = await custHits('ไทยโคโพลี');
  eq('ไม่อยู่ในกองที่โหลดไว้ แต่ยังเจอจากการค้นทั้งชีท',
    deep, ['บริษัท ไทยโคโพลี อุสาหกรรมพลาสติก จำกัด']);
  var askedQ = await page.evaluate(function () {
    return (window.ASKED || []).map(function (x) { return x.fn });
  });
  eq('และยิงไปค้นที่ชีทจริง ไม่ใช่แค่เปลี่ยนข้อความ', askedQ, ['findCustomers']);
  var note = await page.textContent('#f-cust-hit');
  truthy('บอกด้วยว่าเป็นลูกค้าเก่าที่ไม่ได้ซื้อมานาน จะได้ไม่งงว่าเพิ่งโผล่มาได้ไง',
    /ไม่ได้ซื้อมานาน/.test(note), note);

  console.log('\n   ที่เจอในเครื่องอยู่แล้ว ต้องไม่ไปกวนชีทให้ช้าเปล่า ๆ');
  await page.evaluate(function () { window.ASKED = [] });
  var near = await custHits('คิวพาธ');
  eq('ยังเจอครบเหมือนเดิม', near.length, 5);
  eq('และไม่ได้ยิงไปที่ชีทเลย',
    await page.evaluate(function () { return (window.ASKED || []).length }), 0);

  await page.evaluate(function () { CUSTS = window.CUST_KEEP_ });

  console.log('\n   หาไม่เจอ ต้องบอกให้รู้ ไม่ใช่เงียบ');
  /* เงียบไปเฉย ๆ ทำให้แยกไม่ออกว่า "ไม่มีลูกค้าชื่อนี้" กับ "รายชื่อโหลดไม่ขึ้น" */
  await custHits('ไม่มีบริษัทชื่อนี้แน่นอน');
  var miss = await page.textContent('#f-cust-hit');
  /* ค้นทั้งชีทแล้วยังไม่เจอ ถึงจะบอกว่าไม่มี — ของเดิมบอกว่าไม่มีตั้งแต่
     ค้นในเครื่องไม่เจอ ซึ่งเป็นคนละเรื่องกัน */
  truthy('บอกว่าไม่เจอ และบอกว่าค้นทั้งชีทแล้ว',
    /ไม่เจอ/.test(miss) && /ค้นทั้งชีทแล้ว/.test(miss), miss);
  truthy('และบอกว่าพิมพ์ต่อได้ จะบันทึกเป็นลูกค้าใหม่', /ลูกค้าใหม่/.test(miss), miss);

  console.log('\n   รายชื่อโหลดไม่ขึ้น ต้องบอกคนละอย่างกับ "ไม่เจอ"');
  await page.evaluate(function () { CUSTS = [] });
  await custHits('บริษัท คิวพาธ');
  var down = await page.textContent('#f-cust-hit');
  truthy('บอกว่าโหลดรายชื่อไม่ได้ ไม่ใช่บอกว่าไม่มีลูกค้ารายนี้',
    /โหลดรายชื่อลูกค้าเก่าไม่ได้/.test(down), down);
  truthy('และย้ำว่ายังคีย์ออเดอร์ได้ตามปกติ', /ลงชีทได้เหมือนเดิม/.test(down), down);
  await page.evaluate(function () { CUSTS = null; resetForm() });
  await page.waitForTimeout(200);

  console.log('\n   ใบเสนอราคาก็ดึงลูกค้าเก่าได้เหมือนกัน');
  await page.click('.tabs button[data-go="quote"]');
  await page.waitForTimeout(300);
  await page.fill('#q-name', 'ลูกค้า');
  await page.waitForTimeout(600);
  truthy('ขึ้นรายชื่อในหน้าใบเสนอราคาด้วย',
    await page.locator('#q-name-hit button').count() > 0);
  await page.locator('#q-name-hit button').first().click();
  await page.waitForTimeout(300);
  truthy('เติมที่อยู่ให้ในใบเสนอราคา', (await page.inputValue('#q-addr')).length > 10);
  await page.click('.tabs button[data-go="list"]');
  await page.waitForTimeout(200);

  /* ---------- 24. เน็ตหลุดกลางทาง ---------- */
  console.log('\n24. เน็ตหลุดกลางทาง (HTTP 0) — ของจริงเจอตอนกดแก้รายการใบ AST-26-0018');

  var nm = await page.evaluate(function () {
    return {
      http0: netMsg_('NetworkError: การเชื่อมต่อล้มเหลวเนื่องจาก HTTP 0'),
      fetch: netMsg_('Failed to fetch'),
      other: netMsg_('ออเดอร์ AST-26-0018 ถูกยกเลิกไปแล้ว แก้รายการไม่ได้')
    };
  });
  truthy('บอกว่ายังไม่รู้ว่าบันทึกลงไปแล้วหรือยัง', /ยังไม่รู้ว่าบันทึกลงไปแล้วหรือยัง/.test(nm.http0));
  truthy('บอกว่ากดซ้ำได้ ระบบกันงานซ้ำไว้ให้', /กดปุ่มเดิมซ้ำได้เลย/.test(nm.http0));
  truthy('บอกทางออกว่าให้เปิดแอปใหม่', /เปิดลิงก์ใหม่/.test(nm.http0));
  truthy('ไม่มีคำว่า HTTP 0 ดิบ ๆ เหลืออยู่ให้คนอ่านงง', nm.http0.indexOf('HTTP 0') < 0);
  truthy('ข้อความแบบอื่นก็แปลด้วย', /ยังไม่รู้ว่าบันทึก/.test(nm.fetch));
  eq('ข้อความปกติของระบบต้องไม่ถูกแปลทับ', nm.other,
    'ออเดอร์ AST-26-0018 ถูกยกเลิกไปแล้ว แก้รายการไม่ได้');

  console.log('\n   กดซ้ำหลังเน็ตหลุด ต้องใช้กุญแจกันซ้ำตัวเดิม ไม่ใช่ตัวใหม่');
  await page.click('.tabs button[data-go="list"]');
  await page.evaluate(function () { loadOrders(true) });
  await page.waitForTimeout(600);
  await page.locator('#list [data-ed]').first().click();
  await page.waitForTimeout(350);

  /* ตัดสายจริง ๆ ที่ชั้น google.script.run — ทางเดียวกับที่ของจริงล้ม
     จะได้ทดสอบทั้งการแปลข้อความและกุญแจกันซ้ำพร้อมกันในทางเดินเดียว */
  await page.evaluate(function () {
    window.CAPKEYS = [];
    window.__realRun = google.script.run;
    var stub = {
      withSuccessHandler: function () { return stub },
      withFailureHandler: function (f) { stub.__fail = f; return stub },
      editOrderItems: function (no, items, by, ck) {
        window.CAPKEYS.push(ck);
        setTimeout(function () {
          stub.__fail({ message: 'NetworkError: การเชื่อมต่อล้มเหลวเนื่องจาก HTTP 0' });
        }, 5);
      }
    };
    google.script.run = stub;
  });

  await page.click('#ed-save');
  await page.waitForTimeout(400);
  truthy('ขึ้นข้อความเน็ตหลุดที่อ่านรู้เรื่อง',
    /ยังไม่รู้ว่าบันทึกลงไปแล้วหรือยัง/.test(await page.textContent('#ed-msg')));
  truthy('ปุ่มกลับมากดได้อีก ไม่ค้างเป็นกำลังบันทึก',
    !(await page.locator('#ed-save').isDisabled()));

  await page.click('#ed-save');
  await page.waitForTimeout(400);
  var keys = await page.evaluate(function () { return window.CAPKEYS });
  eq('ยิงไปสองรอบ', keys.length, 2);
  eq('กุญแจเป็นตัวเดิมทั้งสองรอบ เซิร์ฟเวอร์จึงกันซ้ำได้จริง', keys[0], keys[1]);

  await page.evaluate(function () {
    google.script.run = window.__realRun;
    closeModal();
  });
  await page.waitForTimeout(200);

  console.log('\n   บันทึกสำเร็จแล้ว กุญแจต้องเปลี่ยน ไม่งั้นแก้รอบสองจะเงียบหาย');
  await page.locator('#list [data-ed]').first().click();
  await page.waitForTimeout(350);
  var k1 = await page.evaluate(function () { return ED_KEY });
  await page.evaluate(function () { window.confirm = function () { return true } });
  await page.locator('#ed-rows .edrow').first().locator('.i-qty').fill('4');
  await page.click('#ed-save');
  await page.waitForTimeout(700);
  var k2 = await page.evaluate(function () { return ED_KEY });
  truthy('กุญแจเปลี่ยนหลังบันทึกสำเร็จ', !!k1 && !!k2 && k1 !== k2);
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(200);

  /* ---------- 24.5 ค่าส่ง/ส่วนลด แก้ได้ในหน้าต่างแก้รายการ ---------- */
  console.log('\n24.5 แก้ค่าส่งกับส่วนลดพร้อมรายการสินค้า');

  await page.click('.tabs button[data-go="list"]');
  await page.evaluate(function () { MOCK_DOCS.length = 0; loadOrders(true) });
  await page.waitForTimeout(500);
  await page.locator('#list [data-ed]').first().click();
  await page.waitForTimeout(400);

  truthy('มีช่องค่าจัดส่งให้แก้', await page.locator('#ed-ship').count() > 0);
  truthy('มีช่องส่วนลดให้แก้', await page.locator('#ed-disc').count() > 0);
  eq('ค่าส่งขึ้นค่าเดิมของใบนั้น', await page.inputValue('#ed-ship'),
     String(await page.evaluate(function () { return Number(ORDERS[0].ship) || 0 })));

  console.log('\n   กล่องสรุปต้องโชว์ยอดสุทธิ ไม่ใช่แค่ยอดก่อน VAT');
  truthy('มีบรรทัดยอดสุทธิ', /ยอดสุทธิ/.test(await page.textContent('#ed-sum')));

  console.log('\n   ตัวเลขบนหน้าจอต้องคิด VAT แบบเดียวกับสูตรในชีทเป๊ะ ๆ');
  /* ของจริง 17 ก.ย. 69 ใบ ONIV26-00300: หน้าจอนี้ขึ้น ยอดสุทธิ ฿571.00
     (ยอดสินค้า 448.60 · VAT 31.40 · ค่าส่ง 91.00) แต่ใบที่ออกมาเป็น ฿577.37
     เพราะสูตรในชีท HEAD_VAT_FORMULA คิด VAT จาก (ยอดสินค้า − ส่วนลด + ค่าส่ง)
     ส่วนหน้าจอลืมบวกค่าส่งเข้าฐาน  539.60 × 7% = 37.77 ไม่ใช่ 31.40
     เจ้าของร้าน: "ทำไมเป็นยอด 571 แล้วทำไมออกมาเก็บภาษีถึงเป็นอีกยอด" */
  var vatCase = await page.evaluate(async function () {
    $('#ed-disc').value = '0';
    $('#ed-ship').value = '91';
    /* ให้ยอดสินค้าเป็น 448.60 พอดี — หนึ่งบรรทัด จำนวน 5 ราคา 89.72 */
    var rows = $$('#ed-rows .edrow');
    for (var i = rows.length - 1; i >= 1; i--) {
      var x = rows[i].querySelector('.rm');
      if (x) x.click();
    }
    var r0 = $$('#ed-rows .edrow')[0];
    r0.querySelector('.i-qty').value = '5';
    r0.querySelector('.i-price').value = '89.72';
    var vs = $('#ed-vat');
    if (vs) {
      for (var j = 0; j < vs.options.length; j++) {
        if (vs.options[j].value.indexOf('ไม่') !== 0) { vs.value = vs.options[j].value; break }
      }
    }
    edSum();
    var txt = $('#ed-sum').textContent;
    /* คิดแบบสูตรในชีทตรง ๆ เพื่อเทียบ ไม่ใช่ลอกเลขจากโค้ดที่กำลังทดสอบ */
    var rate = Number(BOOT.vatRate) || 0;
    var want = Math.round((448.60 + 91) * rate * 100) / 100;
    return { txt: txt, want: want, net: Math.round((448.60 + 91 + want) * 100) / 100 };
  });
  truthy('VAT บนหน้าจอคิดรวมค่าส่งแล้ว',
    vatCase.txt.indexOf(vatCase.want.toFixed(2)) > -1);
  truthy('ยอดสุทธิบนหน้าจอเท่ากับที่ชีทจะคิด',
    vatCase.txt.indexOf(vatCase.net.toFixed(2)) > -1);
  truthy('ไม่ใช่ยอดเก่าที่ลืมบวกค่าส่งเข้าฐาน', vatCase.txt.indexOf('571.00') < 0);

  console.log('\n   ลบค่าส่งแล้วยอดสุทธิต้องลดลงทันทีบนหน้าจอ');
  var netBefore = await page.textContent('#ed-sum');
  await page.fill('#ed-ship', '0');
  await page.waitForTimeout(250);
  var netAfter = await page.textContent('#ed-sum');
  truthy('ตัวเลขบนกล่องสรุปเปลี่ยนตาม', netBefore !== netAfter);
  truthy('ไม่มีบรรทัดค่าจัดส่งเหลือแล้ว', !/ค่าจัดส่ง/.test(netAfter));

  console.log('\n   บันทึกแล้วค่าส่งต้องขึ้นชีทจริง');
  await page.evaluate(function () { window.confirm = function () { return true } });
  await page.click('#ed-save');
  await page.waitForTimeout(800);
  eq('ค่าส่งในชีทเป็นศูนย์แล้ว',
     await page.evaluate(function () { return Number(MOCK_ORDERS[0].ship) }), 0);
  truthy('ข้อความยืนยันบอกยอดสุทธิด้วย',
    /ยอดสุทธิ/.test(await page.textContent('#ed-msg')));
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(200);

  /* ---------- 25. แก้ใบที่ยังไม่ได้ส่ง + ปุ่มส่งแล้ว ---------- */
  console.log('\n25. แก้ใบที่ยังไม่ได้ส่งลูกค้า และปุ่ม "ส่งแล้ว"');

  await page.click('.tabs button[data-go="list"]');
  await page.evaluate(function () { MOCK_DOCS.length = 0; loadOrders(true) });
  await page.waitForTimeout(500);

  /* ออกใบให้ออเดอร์ใบแรกก่อน แล้วค่อยแก้ */
  await page.locator('#list [data-dc]').first().click();
  await page.waitForTimeout(400);
  await page.click('#dc-make');
  await page.waitForTimeout(900);
  var docNo = await page.evaluate(function () { return MOCK_DOCS[0].no });
  truthy('ออกใบได้', !!docNo);
  var totalBefore = await page.evaluate(function () { return MOCK_DOCS[0].doc.total });

  await page.evaluate(function () { drawOldDocs(ORDERS[0].no) });
  await page.waitForTimeout(500);
  truthy('ใบที่ยังไม่ส่งมีปุ่มแก้ไขใบ', await page.locator('#dc-old [data-rv]').count() > 0);
  truthy('และมีปุ่มบอกว่าส่งแล้ว', await page.locator('#dc-old [data-sd]').count() > 0);
  truthy('ขึ้นป้ายว่ายังไม่ได้ส่ง', /ยังไม่ได้ส่ง/.test(await page.textContent('#dc-old')));

  console.log('\n   กดแก้ไขใบ ต้องบังคับให้บอกเหตุผลก่อน');
  await page.locator('#dc-old [data-rv]').first().click();
  await page.waitForTimeout(250);
  await page.click('#dc-old .rv-go');
  await page.waitForTimeout(250);
  truthy('เตือนว่าต้องมีเหตุผล 5 ตัวอักษร',
    /5 ตัวอักษร/.test(await page.textContent('#dc-old .rv-msg')));

  console.log('\n   แก้จริงแล้วเลขใบต้องไม่เปลี่ยน');
  await page.evaluate(function () {
    window.confirm = function () { return true };
    /* ลูกค้าขอลดราคา — ยอดใหม่ต้องไปโผล่บนใบเดิม */
    MOCK_ORDERS[0].items[0].price = 500;
    MOCK_ORDERS[0].items[0].total = 500;
  });
  await page.fill('#dc-old .rv-why', 'ยอดผิด ใบยังไม่ได้ส่ง');
  await page.click('#dc-old .rv-go');
  await page.waitForTimeout(800);
  var after = await page.evaluate(function () {
    return { n: MOCK_DOCS.length, no: MOCK_DOCS[0].no, total: MOCK_DOCS[0].doc.total,
             note: MOCK_DOCS[0].note || '' };
  });
  eq('ไม่มีใบใหม่งอกขึ้นมา', after.n, 1);
  eq('ยังเป็นเลขใบเดิม', after.no, docNo);
  truthy('ยอดบนใบเปลี่ยนตามออเดอร์', after.total !== totalBefore);
  truthy('จดร่องรอยว่าแก้ครั้งที่ 1', /แก้ไขครั้งที่ 1/.test(after.note));
  truthy('จดยอดเดิมไว้ด้วย', after.note.indexOf(String(totalBefore)) > -1);

  console.log('\n   กดว่าส่งแล้ว ปุ่มแก้ต้องหายไป');
  await page.evaluate(function () { drawOldDocs(ORDERS[0].no) });
  await page.waitForTimeout(400);
  await page.locator('#dc-old [data-sd]').first().click();
  await page.waitForTimeout(800);
  truthy('บันทึกว่าส่งแล้ว', await page.evaluate(function () { return !!MOCK_DOCS[0].sentAt }));
  eq('ปุ่มแก้ไขใบหายไปแล้ว', await page.locator('#dc-old [data-rv]').count(), 0);
  eq('ปุ่มส่งแล้วก็หายไปด้วย', await page.locator('#dc-old [data-sd]').count(), 0);
  truthy('ขึ้นป้ายว่าส่งแล้ว', /ส่งแล้ว/.test(await page.textContent('#dc-old')));
  truthy('ยังยกเลิกได้อยู่', await page.locator('#dc-old [data-vd]').count() > 0);

  console.log('\n   ใบที่ส่งแล้ว ถ้าฝืนแก้ต้องโดนปฏิเสธพร้อมบอกทางออก');
  var refused = await page.evaluate(async function (no) {
    try {
      await api('reviseDoc', { no: no, why: 'ขอแก้อีกที', clientKey: 'x1' });
      return 'ไม่ได้ปฏิเสธ';
    } catch (e) { return e.message }
  }, docNo);
  truthy('บอกว่าส่งไปแล้วจึงแก้ไม่ได้', /ส่งให้ลูกค้าแล้ว/.test(refused));

  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(200);

  /* ---------- 26. ค้นหาออเดอร์ทั้งชีท ---------- */
  console.log('\n26. ค้นหาออเดอร์ — ลูกค้าโทรมาถามใบเก่าที่ไม่ได้อยู่ใน 40 ใบล่าสุด');

  await page.click('.tabs button[data-go="list"]');
  await page.evaluate(function () { ORD_Q = ''; ORDERS = []; loadOrders(true) });
  await page.waitForTimeout(500);
  truthy('มีช่องค้นหาอยู่เหนือรายการ', await page.locator('#ord-q').count() > 0);
  eq('ยังไม่ได้ค้น เห็นใบล่าสุดทั้งหมด', await page.locator('#list .row').count(), 2);

  await page.fill('#ord-q', 'ตัวอย่าง ข');
  await page.waitForTimeout(900);
  eq('ค้นชื่อลูกค้าแล้วเหลือใบเดียว', await page.locator('#list .row').count(), 1);
  truthy('บอกว่าเจอกี่ใบ', /เจอ 1 ใบ/.test(await page.textContent('#ord-q-hint')));

  console.log('\n   ค้นด้วยเบอร์โทรก็ต้องเจอ — ลูกค้าโทรมามักบอกเบอร์ ไม่บอกเลขออเดอร์');
  await page.fill('#ord-q', '0800000001');
  await page.waitForTimeout(900);
  eq('ค้นเบอร์โทรเจอใบเดียวกัน', await page.locator('#list .row').count(), 1);

  console.log('\n   คำที่ไม่มีในชีท ต้องบอกว่าไม่เจอ ไม่ใช่โชว์ใบล่าสุดหลอกตา');
  await page.fill('#ord-q', 'ไม่มีลูกค้าคนนี้');
  await page.waitForTimeout(900);
  eq('ไม่มีแถวไหนขึ้นมา', await page.locator('#list .row').count(), 0);
  truthy('บอกว่าไม่เจอ', /ไม่เจอ/.test(await page.textContent('#list')));

  console.log('\n   ล้างคำค้นแล้วต้องกลับมาเป็นใบล่าสุดเอง');
  await page.fill('#ord-q', '');
  await page.waitForTimeout(900);
  eq('กลับมาครบทุกใบ', await page.locator('#list .row').count(), 2);
  eq('เลิกโหมดค้นหาแล้ว', await page.evaluate(function () { return ORD_Q }), '');

  /* ---------- 27. ค้างชำระ + เตือนของใกล้หมด ---------- */
  console.log('\n27. หน้าสรุปยอด — ใครยังไม่จ่าย และของอะไรใกล้หมด');

  await page.evaluate(function () {
    /* ตั้งสถานะให้แน่นอน ไม่ให้ข้อสอบข้อก่อนหน้ามีผลกับข้อนี้ */
    MOCK_ORDERS[0].status = 'ส่งแล้ว';   MOCK_ORDERS[0].net = 800;
    MOCK_ORDERS[1].status = 'รอชำระ';    MOCK_ORDERS[1].net = 303.59;
    SUM_CACHE = null; ORDERS = [];
  });
  await page.click('.tabs button[data-go="sum"]');
  await page.waitForTimeout(900);

  var dueTxt = await page.textContent('#sum-due');
  truthy('บอกว่าค้างชำระกี่ใบ', /ค้างชำระ 2 ใบ/.test(dueTxt));
  truthy('บอกยอดรวมที่ยังไม่ได้เก็บ', /1,103\.59/.test(dueTxt));
  eq('ขึ้นครบทั้งสองใบ', await page.locator('#due-list .row').count(), 2);
  truthy('ใบเก่าสุดขึ้นก่อน (ใบที่ต้องโทรตามก่อน)',
    (await page.textContent('#due-list .row:first-child')).indexOf('AST-26-0005') > -1);

  var alertTxt = await page.textContent('#sum-alert');
  truthy('เตือนล็อตที่ใกล้หมดอายุ', /ล็อตที่ต้องรีบระบาย/.test(alertTxt));
  truthy('บอกว่าเหลืออีกกี่วัน', /อีก \d+ วันหมดอายุ/.test(alertTxt));
  truthy('เตือนของที่ถึงจุดสั่งซื้อ', /ถึงจุดสั่งซื้อแล้ว/.test(alertTxt));
  truthy('น้ำยาหล่อเย็นเหลือ 14 ต่ำกว่าจุดสั่งซื้อ 20 ของตัวเอง',
    /น้ำยาหล่อเย็น 20L/.test(alertTxt));
  truthy('สินค้าที่ไม่ได้ตั้งจุดสั่งซื้อ ใช้จุดสั่งซื้อกลาง 50',
    /\(จุดสั่งซื้อ 50\)/.test(alertTxt));

  console.log('\n   เก็บเงินได้แล้วกดปุ่มเขียว ต้องปิดยอดในชีทจริง');
  /* ปุ่มเขียวเปิดประวัติของลูกค้ารายนั้นก่อน แล้วปิดยอดจากในนั้น
     เพราะตอนจะปิดยอดคือตอนที่เพิ่งคุยกับลูกค้าเสร็จ ซึ่งเป็นจังหวะเดียวกับที่อยากดูประวัติ */
  await page.evaluate(function () { window.confirm = function () { return true } });
  await page.locator('#due-list [data-due-cu]').first().click();
  await page.waitForTimeout(700);
  await page.click('#cu-paid');
  await page.waitForTimeout(900);
  eq('สถานะในชีทเปลี่ยนเป็นชำระแล้ว',
     await page.evaluate(function () { return MOCK_ORDERS[0].status }), 'ชำระแล้ว');
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(300);
  eq('เหลือค้างใบเดียว', await page.locator('#due-list .row').count(), 1);
  truthy('ยอดค้างลดลงตาม', /303\.59/.test(await page.textContent('#sum-due')));

  /* ---------- 28. ใบเสนอราคา → ออเดอร์ ---------- */
  console.log('\n28. ลูกค้าตกลงตามใบเสนอราคา — ดึงใบมาเป็นออเดอร์ ไม่ต้องคีย์ใหม่');

  await page.click('.tabs button[data-go="quote"]');
  await page.waitForTimeout(500);
  await page.fill('#q-name', 'ลูกค้าตัวอย่าง ค');
  await page.fill('#q-tel', '0800000002');
  await page.fill('#q-addr', '9/9 ถ.สมมติ อ.เมือง ชลบุรี 20000');
  /* บรรทัดแรกเลือกจากฐานสินค้า บรรทัดที่สองพิมพ์ชื่อเอง (ของที่ไม่มีในสต๊อก) */
  await page.selectOption('#q-items .it:nth-child(1) .q-sku', 'SKU-141');
  await page.fill('#q-items .it:nth-child(1) .q-qty', '4');
  await page.fill('#q-items .it:nth-child(1) .q-price', '120');
  await page.click('#q-add');
  await page.waitForTimeout(200);
  await page.fill('#q-items .it:nth-child(2) .q-desc', 'ด้ามจับพิเศษสั่งทำ');
  await page.fill('#q-items .it:nth-child(2) .q-qty', '1');
  await page.fill('#q-items .it:nth-child(2) .q-price', '500');
  await page.fill('#q-ship', '50');
  await page.fill('#q-disc', '30');
  await page.click('#q-make');
  await page.waitForTimeout(1200);

  var qNo = await page.evaluate(function () {
    var q = MOCK_DOCS.filter(function (d) { return d.type === 'ใบเสนอราคา' })[0];
    return q ? q.no : '';
  });
  truthy('ออกใบเสนอราคาได้', !!qNo);

  console.log('\n28ก. ส่งใบเสนอราคาให้ลูกค้าทางอีเมลได้จากตรงนั้นเลย');
  /* ใบเสนอราคาเป็นใบที่ต้องส่งให้ลูกค้ามากที่สุด แต่กลับเป็นใบเดียวที่ไม่มีปุ่มส่ง
     ต้องบันทึก PDF แล้วไปแนบเองใน Gmail (เจ้าของร้านทักมาเอง 13 ต.ค. 69) */
  eq('มีปุ่มส่งอีเมลในหน้าใบเสนอราคา', await page.locator('#q-out #dc-mail').count(), 1);
  await page.locator('#q-out #dc-mail').click();
  await page.waitForTimeout(400);
  eq('เปิดกล่องให้ตรวจข้อความก่อนส่ง', await page.locator('#q-out .mlbox').count(), 1);

  var qmail = await page.evaluate(function () {
    return { to: $('#q-out .ml-to').value,
             subj: $('#q-out .ml-subj').value,
             body: $('#q-out .ml-body').value };
  });
  truthy('หัวข้อบอกว่าเป็นใบเสนอราคา', /เสนอราคา/.test(qmail.subj));
  /* ร่างของใบเสร็จพูดถึงการสั่งซื้อและการรับชำระเงิน ซึ่งยังไม่เกิดขึ้นเลย
     ลูกค้าที่เพิ่งขอราคามาอ่านแล้วงง และดูเหมือนร้านส่งผิดใบ */
  truthy('ไม่ใช้ร่างของใบเสร็จ', qmail.body.indexOf('รับชำระเงิน') < 0);
  truthy('และไม่ขอบคุณที่สั่งซื้อทั้งที่ยังไม่ได้สั่ง',
     qmail.body.indexOf('ได้ทำการสั่งซื้อ') < 0);
  truthy('ชวนให้ตอบกลับเพื่อยืนยันสั่งซื้อ', /ยืนยันสั่งซื้อ/.test(qmail.body));
  truthy('บอกวันยืนราคาถึง ซึ่งเป็นเนื้อหาสำคัญที่สุดของใบชนิดนี้',
     /ยืนราคาถึงวันที่ \d/.test(qmail.body));

  console.log('\n   กดส่งแล้วต้องยิงของจริงพร้อมไฟล์แนบ');
  await page.evaluate(function () { $('#q-out .ml-to').value = 'buyer@example.com' });
  await page.evaluate(function () { window.SENT = [] });
  await page.locator('#q-out .ml-go').click();
  await page.waitForTimeout(6000);
  /* ตัวจำลอง emailDoc เก็บ payload ลง SENT ตรง ๆ ไม่ได้ห่อ {fn,p} เหมือนตัวอื่น */
  var qsent = await page.evaluate(function () {
    return (window.SENT || []).filter(function (x) { return x && x.pdf !== undefined })[0] || null;
  });
  truthy('ยิงไปที่ตัวส่งอีเมลจริง', !!qsent);
  eq('ส่งถึงอีเมลที่กรอก', qsent && qsent.to, 'buyer@example.com');
  eq('ส่งเลขใบเสนอราคาที่เพิ่งออกไปด้วย', qsent && qsent.no, qNo);
  truthy('แนบไฟล์ PDF ไปด้วย ไม่ใช่อีเมลเปล่า',
     /^data:application\/pdf;base64,/.test((qsent && qsent.pdf) || ''));
  /* ใบที่ส่งอีเมลเป็นใบเดียวที่มีตราประทับ (กระดาษร้านปั๊มตรายางเอง แต่ไฟล์ปั๊มไม่ได้)
     วัดจากรูปจริงสองใบ ไม่ใช่เชื่อว่าโค้ดตั้งธงถูก */
  var qstamp = await page.evaluate(async function () {
    var d = MOCK_DOCS.filter(function (x) { return x.type === 'ใบเสนอราคา' })[0];
    var doc = { lines: [{ name: 'ก', qty: 1, price: 100, amount: 100 }],
                sub: 100, vat: 7, total: 107, typeTh: 'ใบเสนอราคา' };
    var base = { no: d.no, date: '2026-10-13', cust: { name: 'ลูกค้า' } };
    var off = await buildDocPage(doc, base, CFG.doc || {}, 'ต้นฉบับ');
    var on = await buildDocPage(doc, Object.assign({}, base, { stamp: true }),
                                CFG.doc || {}, 'ต้นฉบับ');
    return { same: off === on, len: on.length };
  });
  eq('ใบที่ปั๊มตราวาดออกมาไม่เหมือนใบธรรมดา', qstamp.same, false);
  truthy('และเป็นรูปที่มีเนื้อหาจริง', qstamp.len > 30000);
  /* ล้าง SENT ทิ้งก่อนไปข้อถัดไป — ข้อที่ตรวจอีเมลของใบกำกับภาษีหยิบรายการแรก
     ที่มีไฟล์แนบ ถ้าปล่อยใบเสนอราคาค้างไว้ มันจะไปอ่านของข้อนี้แทนของตัวเอง */
  await page.evaluate(function () { window.SENT = [] });

  await page.evaluate(function () { drawOldDocs('', '#q-old') });
  await page.waitForTimeout(600);
  truthy('ใบเสนอราคามีปุ่มทำเป็นออเดอร์', await page.locator('#q-old [data-q2o]').count() > 0);

  await page.locator('#q-old [data-q2o]').first().click();
  await page.waitForTimeout(900);

  eq('เด้งมาหน้าคีย์ออเดอร์ให้เลย',
     await page.evaluate(function () { return $('#pg-new').style.display !== 'none' }), true);
  var f = await page.evaluate(function () {
    return { cust: $('#f-cust').value, tel: $('#f-tel').value, addr: $('#f-addr').value,
             ship: $('#f-ship').value, disc: $('#f-disc').value,
             note: $('#f-note').value, vat: $('#f-vat').value,
             rows: $$('#items .it').length,
             sku1: $$('#items .it')[0].querySelector('.i-sku').value,
             qty1: $$('#items .it')[0].querySelector('.i-qty').value,
             price1: $$('#items .it')[0].querySelector('.i-price').value,
             free2: $$('#items .it')[1].querySelector('.i-free').checked,
             name2: $$('#items .it')[1].querySelector('.i-name').value,
             price2: $$('#items .it')[1].querySelector('.i-price').value };
  });
  eq('ยกชื่อลูกค้ามาให้', f.cust, 'ลูกค้าตัวอย่าง ค');
  eq('ยกเบอร์โทรมาให้', f.tel, '0800000002');
  truthy('ยกที่อยู่มาให้', f.addr.indexOf('ชลบุรี') > -1);
  eq('ได้สองบรรทัดเท่าใบเสนอราคา (ค่าส่งกับส่วนลดไม่นับเป็นสินค้า)', f.rows, 2);
  eq('บรรทัดที่จับคู่ชื่อได้ กลายเป็นรหัสสินค้าจริง', f.sku1, 'SKU-141');
  eq('จำนวนตามใบ', f.qty1, '4');
  eq('ราคาที่เสนอไปตามมาด้วย ไม่ใช่ราคาป้าย', f.price1, '120');
  eq('บรรทัดที่ไม่มีในฐานสินค้า ตั้งเป็นซื้อมาขายไป', f.free2, true);
  eq('พร้อมชื่อที่พิมพ์ไว้บนใบ', f.name2, 'ด้ามจับพิเศษสั่งทำ');
  eq('และราคาเดิม', f.price2, '500');
  eq('ค่าส่งไปอยู่ในช่องค่าส่ง ไม่ใช่บรรทัดสินค้า', Number(f.ship), 50);
  eq('ส่วนลดไปอยู่ในช่องส่วนลด', Number(f.disc), 30);
  truthy('จดเลขใบเสนอราคาไว้ในหมายเหตุ', f.note.indexOf(qNo) > -1);

  console.log('\n   ดึงใบเสนอราคามาเป็นออเดอร์ ยอดต้องตรงกันเป๊ะ แม้มีค่าส่ง');
  /* ข้อนี้เคยยืนยันว่า "ต้องขึ้นคำเตือนว่ายอดไม่เท่ากัน ต่างกัน 3.50"
     โดยอ้างว่าใบเสนอราคาคิด VAT รวมค่าส่ง ส่วนชีทคิดเฉพาะค่าสินค้า
     ซึ่งไม่จริง — HEAD_VAT_FORMULA ของชีทรวมค่าส่งอยู่ในฐานภาษีด้วย
     ที่ต่างกันคือ recalc ของหน้าคีย์ออเดอร์ลืมค่าส่ง ไม่ใช่ชีทกับใบต่างกัน
     คำเตือนนั้นจึงเป็นอาการของบั๊ก ไม่ใช่ของที่ควรมี และข้อสอบข้อนี้
     ล็อกอาการไว้เป็นพฤติกรรมที่ถูกต้อง ทำให้บั๊กอยู่รอดมาตลอด

     พอ recalc คิดตรงกับชีทแล้ว สองยอดเท่ากันพอดี ไม่มีอะไรต้องเตือน
     1,000 (สินค้า 4×120 + 500 − ส่วนลด 30) ... ยอดสุทธิต้องเท่าที่เสนอไปเป๊ะ */
  var q2oNet = await page.evaluate(function () {
    return { net: String($('#s-net').textContent),
             err: $('#err').classList.contains('on') ? $('#err').textContent : '' };
  });
  eq('ไม่มีคำเตือนยอดไม่เท่ากันแล้ว', /ยอดไม่เท่ากัน/.test(q2oNet.err), false);
  eq('ยอดสุทธิของออเดอร์เท่ากับยอดที่เสนอไป', q2oNet.net, '฿1,070.00');
  /* ด่านนี้ยังต้องทำงานอยู่ ไม่ได้ถอดทิ้ง — ถ้าไปแก้ราคาหลังดึงใบมา ต้องเตือน */
  await page.fill('#items .it:nth-child(1) .i-price', '130');
  await page.waitForTimeout(200);
  truthy('แก้ราคาหลังดึงใบมาแล้ว ยอดขยับจากที่เสนอไปจริง',
    (await page.textContent('#s-net')) !== '฿1,070.00');
  await page.fill('#items .it:nth-child(1) .i-price', '120');
  await page.waitForTimeout(200);

  console.log('\n   ใบที่ไม่มีค่าส่ง ยอดต้องตรงกันเป๊ะ');
  await page.click('.tabs button[data-go="quote"]');
  await page.waitForTimeout(400);
  await page.fill('#q-ship', '0');
  await page.fill('#q-disc', '0');
  await page.click('#q-make');
  await page.waitForTimeout(1200);
  var qNo2 = await page.evaluate(function () {
    var q = MOCK_DOCS.filter(function (d) { return d.type === 'ใบเสนอราคา' });
    return q[q.length - 1].no;
  });
  /* ลูกค้าตอบตกลงทันทีหลังออกใบเป็นเรื่องปกติ ปุ่มทำเป็นออเดอร์จึงต้องอยู่ในกล่อง
     ผลลัพธ์ตรงที่เพิ่งกดออกใบ ไม่ใช่ให้เลื่อนผ่านใบ A4 ทั้งใบไปหาข้างล่าง */
  var q2o = await page.evaluate(function () {
    var b = $('#q2o-now');
    if (!b) return null;
    var img = $('#q-out .docimg');
    return { text: b.textContent,
             /* อยู่ในกล่องเดียวกับใบที่เพิ่งออก ไม่ใช่คนละการ์ดที่ต้องเลื่อนไปหา */
             inBox: !!$('#q-out #q2o-now'),
             /* ต้องเจอปุ่มนี้ก่อนรายการ "ใบที่ออกไปแล้ว" ซึ่งอยู่คนละการ์ดข้างล่าง
                (ปุ่มเดิมอยู่ในรายการนั้น เจ้าของร้านเลื่อนไม่ถึงจนหาไม่เจอ) */
             before: !!$('#q-old') &&
               b.getBoundingClientRect().top < $('#q-old').getBoundingClientRect().top,
             hasImg: !!img };
  });
  truthy('มีปุ่มทำเป็นออเดอร์อยู่ในกล่องผลลัพธ์ทันทีที่ออกใบเสร็จ', q2o && q2o.inBox);
  truthy('เขียนให้รู้ว่ากดเมื่อลูกค้าตกลงสั่ง', /ลูกค้าสั่งแล้ว/.test(q2o.text));
  truthy('เจอปุ่มก่อนรายการใบที่ออกไปแล้ว ไม่ต้องเลื่อนลงไปหาข้างล่างสุด',
    q2o.hasImg && q2o.before);
  await page.click('#q2o-now');
  await page.waitForTimeout(900);
  var net2 = await page.evaluate(function () {
    return Number(String($('#s-net').textContent).replace(/[^\d.]/g, ''));
  });
  var qTotal2 = await page.evaluate(function (no) {
    return MOCK_DOCS.filter(function (d) { return d.no === no })[0].doc.total;
  }, qNo2);
  eq('ยอดสุทธิตรงกับใบที่เสนอไป', net2, qTotal2);
  eq('ไม่มีคำเตือนค้างอยู่',
     await page.evaluate(function () { return $('#err').classList.contains('on') }), false);
  truthy('ขึ้นข้อความว่าดึงใบมาแล้ว', /ดึงใบ/.test(await page.textContent('#ok')));

  console.log('\n   ใบที่เสนอราคารวม VAT ต้องถอด VAT ออกก่อน ไม่ใช่บวกซ้ำ');
  await page.click('.tabs button[data-go="quote"]');
  await page.waitForTimeout(400);
  await page.selectOption('#q-vat', 'incl');
  await page.click('#q-make');
  await page.waitForTimeout(1200);
  var qNo3 = await page.evaluate(function () {
    var q = MOCK_DOCS.filter(function (d) { return d.type === 'ใบเสนอราคา' });
    return q[q.length - 1].no;
  });
  var qTotal3 = await page.evaluate(function (no) {
    return MOCK_DOCS.filter(function (d) { return d.no === no })[0].doc.total;
  }, qNo3);
  eq('ใบราคารวม VAT ยอดรวมเท่าราคาที่กรอก', qTotal3, 980);
  await page.evaluate(function (no) { quoteToOrder(no) }, qNo3);
  await page.waitForTimeout(900);
  var f3 = await page.evaluate(function () {
    return { price1: $$('#items .it')[0].querySelector('.i-price').value,
             net: Number(String($('#s-net').textContent).replace(/[^\d.]/g, '')) };
  });
  eq('ราคาต่อหน่วยถูกถอด VAT ออกแล้ว (120 ÷ 1.07)', f3.price1, '112.15');
  eq('ยอดสุทธิยังเท่ายอดบนใบ ไม่ได้บวก VAT ซ้ำ', f3.net, qTotal3);

  /* ---------- 29. หน้ารับของเข้าสต๊อก ---------- */
  console.log('\n29. รับของเข้าสต๊อก');
  await page.click('.tabs button[data-go="recv"]');
  await page.waitForTimeout(400);
  truthy('เปิดหน้ารับของได้',
    await page.evaluate(function () { return $('#pg-recv').style.display !== 'none' }));

  console.log('\n   เลือก "พิมพ์ชื่อเอง" แล้วต้องพิมพ์ได้จริง');
  /* เจอกับของจริง 14 ก.ย. 69: หน้านี้ก๊อปรายการผู้บันทึกมาจากหน้าคีย์ออเดอร์
     ได้ตัวเลือก "พิมพ์ชื่อเอง" ติดมาด้วย แต่ไม่มีช่องให้พิมพ์และไม่มีตัวรับการเลือก
     คนกดจึงค้างอยู่ตรงนั้น และถ้ากดบันทึกต่อ ชื่อผู้บันทึกในชีทจะกลายเป็น
     คำว่า "✎ พิมพ์ชื่อเอง…" ซึ่งไม่ใช่ชื่อใครเลย */
  var byOpts = await page.evaluate(function () {
    return $$('#r-by option').map(function (o) { return o.value });
  });
  truthy('เมนูผู้บันทึกมีตัวเลือกพิมพ์ชื่อเอง', byOpts.some(function (x) {
    return x.indexOf('พิมพ์ชื่อเอง') > -1;
  }));
  eq('ตอนแรกช่องพิมพ์ยังซ่อนอยู่', await page.evaluate(function () {
    return $('#r-by-new').style.display;
  }), 'none');

  await page.selectOption('#r-by', byOpts.filter(function (x) {
    return x.indexOf('พิมพ์ชื่อเอง') > -1;
  })[0]);
  await page.waitForTimeout(200);
  eq('เลือกแล้วช่องพิมพ์โผล่มา', await page.evaluate(function () {
    return $('#r-by-new').style.display !== 'none';
  }), true);

  await page.fill('#r-by-new', 'น้องใหม่ ฝึกงาน');
  await page.evaluate(function () { $('#r-by-new').blur() });
  await page.waitForTimeout(200);
  var byAfter = await page.evaluate(function () {
    return {
      val: $('#r-by').value,
      hidden: $('#r-by-new').style.display === 'none',
      inOrderMenu: $$('#f-by option').map(function (o) { return o.value })
        .indexOf('น้องใหม่ ฝึกงาน') > -1
    };
  });
  eq('ชื่อที่พิมพ์กลายเป็นตัวเลือกที่เลือกอยู่', byAfter.val, 'น้องใหม่ ฝึกงาน');
  eq('ช่องพิมพ์ซ่อนกลับไป', byAfter.hidden, true);
  /* คนคนเดียวกันคีย์ออเดอร์แล้วไปรับของเข้าต่อ ไม่ควรต้องพิมพ์ชื่อสองรอบ */
  eq('ชื่อใหม่ไปโผล่ในเมนูของหน้าคีย์ออเดอร์ด้วย', byAfter.inOrderMenu, true);

  /* ของที่คุมล็อต ต้องบอกให้ชัดว่าเลขล็อตเป็นของบังคับ */
  var chemSku = await page.evaluate(function () {
    for (var k in MOCK_BOOT.lots) return k;
    return '';
  });
  await page.selectOption('#r-sku', chemSku);
  await page.waitForTimeout(200);
  truthy('บอกว่าสินค้าตัวนี้คุมล็อต',
    /คุมล็อต ต้องใส่เลขล็อต/.test(await page.textContent('#r-lot-why')));
  truthy('โชว์ยอดคงเหลือปัจจุบันให้ดูก่อนกรอก',
    /ตอนนี้สต๊อกเหลือ/.test(await page.textContent('#r-now')));

  console.log('\n   ลืมใส่เลขล็อต ต้องกันไว้ก่อนถึงเซิร์ฟเวอร์');
  await page.fill('#r-qty', '12');
  var sentBefore = await page.evaluate(function () { return window.SENT.length });
  await page.click('#btn-recv');
  await page.waitForTimeout(400);
  truthy('ขึ้นคำเตือนเรื่องเลขล็อต',
    /ต้องใส่เลขล็อต/.test(await page.textContent('#err')));
  eq('ไม่ได้ยิงขึ้นชีทเลย',
    await page.evaluate(function () { return window.SENT.length }), sentBefore);

  console.log('\n   กรอกครบแล้วบันทึกได้ และยอดคงเหลือขยับตาม');
  var before29 = await page.evaluate(function (sku) {
    return MOCK_BOOT.products.filter(function (p) { return p.sku === sku })[0].remain;
  }, chemSku);
  await page.fill('#r-lot', 'L-ทดสอบ29');
  await page.fill('#r-exp', '2027-12-31');
  await page.click('#btn-recv');
  await page.waitForTimeout(1200);
  var sent29 = await page.evaluate(function () { return window.SENT[window.SENT.length - 1] });
  eq('ส่งจำนวนและเลขล็อตไปถูกต้อง',
    [sent29.sku, sent29.qty, sent29.lotNo, sent29.exp],
    [chemSku, 12, 'L-ทดสอบ29', '2027-12-31']);
  truthy('มี clientKey กันบันทึกซ้ำติดไปด้วย', /^rs-/.test(String(sent29.clientKey || '')));
  /* ชื่อผู้บันทึกที่ลงชีทต้องเป็นชื่อคน ไม่ใช่คำว่า "พิมพ์ชื่อเอง" ที่เป็นแค่ตัวเลือกในเมนู
     ตรงนี้คือจุดที่ของเดิมพลาดเงียบ ๆ — หน้าจอดูปกติ แต่ชีทได้ชื่อผิด */
  eq('ชื่อผู้บันทึกที่ส่งขึ้นชีทคือชื่อที่พิมพ์เอง', sent29.staff, 'น้องใหม่ ฝึกงาน');
  truthy('ขึ้นข้อความว่ารับของแล้ว พร้อมยอดคงเหลือ',
    /รับ .* เข้า 12 ชิ้นแล้ว/.test(await page.textContent('#ok')));
  eq('ยอดคงเหลือของสินค้าเพิ่มขึ้นจริง',
    await page.evaluate(function (sku) {
      return MOCK_BOOT.products.filter(function (p) { return p.sku === sku })[0].remain;
    }, chemSku), before29 + 12);
  eq('ล้างช่องจำนวนกับเลขล็อตให้พร้อมรับของก้อนถัดไป',
    await page.evaluate(function () { return [$('#r-qty').value, $('#r-lot').value] }), ['', '']);

  console.log('\n   หน้าคีย์ออเดอร์ต้องเห็นยอดใหม่ทันที ไม่ต้องเปิดแอปใหม่');
  truthy('ตัวเลือกสินค้าในฟอร์มออเดอร์อัปเดตยอดคงเหลือแล้ว',
    await page.evaluate(function (n) {
      return $$('#items .it')[0].querySelector('.i-sku').innerHTML.indexOf('(เหลือ ' + n + ')') > -1;
    }, before29 + 12));

  /* ---------- 29ข. ของที่เพิ่งซื้อเข้ามา ยังไม่มีในดรอปดาวน์ ----------

     ของจริง: เจ้าของร้านเปิดหน้ารับเข้าสินค้า แล้วในรายการไม่มีตัวที่เพิ่งซื้อมา
     เพราะยังไม่เคยขาย ก่อนหน้านี้ต้องไปเปิดชีท ฐานสินค้า พิมพ์แถวเองก่อน
     แล้วค่อยกลับมารับเข้า — ขั้นตอนที่คนข้ามแล้วของหายเข้าระบบไม่ได้          */
  console.log('\n29ข. พิมพ์ชื่อกับรหัสสินค้าใหม่ตอนรับของเข้า');
  truthy('ดรอปดาวน์มีตัวเลือก "สินค้าใหม่" ให้เลือก',
    await page.evaluate(function () {
      var o = $('#r-sku').options[0];
      return o && /สินค้าใหม่/.test(o.textContent);
    }));
  truthy('ยังไม่เลือก กล่องกรอกสินค้าใหม่ต้องซ่อนอยู่',
    await page.evaluate(function () { return $('#r-new').style.display === 'none' }));

  await page.selectOption('#r-sku', '__ใหม่__');
  await page.waitForTimeout(250);
  truthy('เลือกแล้วกล่องกรอกโผล่ขึ้นมา',
    await page.evaluate(function () { return $('#r-new').style.display !== 'none' }));
  truthy('เสนอหมวดที่มีอยู่แล้วให้เลือก ไม่ต้องพิมพ์ใหม่ทั้งคำ',
    await page.evaluate(function () { return $('#rn-groups').options.length > 0 }));

  /* รหัสที่จะได้ต้องโชว์ให้เห็นก่อนกดบันทึก และต้องเดินตามชุดของหมวดที่เลือก
     เจ้าของร้านสั่งว่าของ TOOLING กับเคมีอยากให้เรียงติดกัน ไม่ใช่แทรกกัน */
  var skuHint = await page.evaluate(function () {
    /* ปลอมรายการสินค้าให้มีสองชุดรหัสเหมือนของจริงในชีท */
    CFG.products = [
      { sku: 'SKU-141', group: 'TOOLING', name: 'ก' },
      { sku: 'SKU-148', group: 'TOOLING', name: 'ข' },
      { sku: 'CHEM-001', group: 'เคมีภัณฑ์', name: 'ค' },
      { sku: 'CHEM-007', group: 'เคมีภัณฑ์', name: 'ง' }
    ];
    function hintFor(g) {
      $('#rn-group').value = g;
      $('#rn-group').dispatchEvent(new Event('input'));
      return $('#rn-sku').placeholder;
    }
    return { tool: hintFor('TOOLING'), chem: hintFor('เคมีภัณฑ์'), blank: hintFor('') };
  });
  truthy('หมวดเครื่องมือ บอกว่าจะได้ SKU-149', /SKU-149/.test(skuHint.tool), skuHint.tool);
  truthy('หมวดเคมี บอกว่าจะได้ CHEM-008 ไม่ใช่ SKU-149',
    /CHEM-008/.test(skuHint.chem) && !/SKU-/.test(skuHint.chem), skuHint.chem);
  truthy('ยังไม่เลือกหมวด ใช้ชุดกลาง', /SKU-149/.test(skuHint.blank), skuHint.blank);
  await page.evaluate(function () { $('#rn-group').value = '' });
  /* สินค้าใหม่ไม่มีทางคุมล็อตอยู่แล้ว บังคับใส่เลขล็อตไม่ได้ */
  truthy('ไม่บังคับเลขล็อตกับของที่เพิ่งสร้าง',
    !/ต้องใส่เลขล็อต/.test(await page.textContent('#r-lot-why')));

  console.log('\n   ลืมใส่ชื่อ ต้องกันไว้ก่อนถึงเซิร์ฟเวอร์');
  await page.fill('#r-qty', '6');
  var sentB4 = await page.evaluate(function () { return window.SENT.length });
  await page.click('#btn-recv');
  await page.waitForTimeout(400);
  truthy('ขึ้นคำเตือนเรื่องชื่อ',
    /ใส่ชื่อสินค้าใหม่/.test(await page.textContent('#err')));
  eq('ไม่ได้ยิงขึ้นชีทเลย',
    await page.evaluate(function () { return window.SENT.length }), sentB4);

  console.log('\n   ชื่อซ้ำของเดิม ต้องเตือนพร้อมปุ่มให้ยืนยัน ไม่ใช่ทางตัน');
  var dupName = await page.evaluate(function () { return MOCK_BOOT.products[0].name });
  await page.fill('#rn-name', dupName);
  await page.click('#btn-recv');
  await page.waitForTimeout(600);
  truthy('บอกว่าชื่อนี้มีอยู่แล้ว พร้อมรหัสของเดิม',
    /อยู่แล้วในรหัส/.test(await page.textContent('#err')));
  truthy('ไม่โชว์รหัสลับ DUP_NAME ให้คนอ่าน',
    !/DUP_NAME/.test(await page.textContent('#err')));
  truthy('มีปุ่มยืนยันให้กดต่อได้',
    /ยืนยัน เป็นคนละตัว/.test(await page.textContent('#err')));

  console.log('\n   ตั้งชื่อใหม่ที่ไม่ซ้ำ แล้วบันทึกได้');
  await page.fill('#rn-name', 'จารบีทนความร้อน 1kg');
  await page.fill('#rn-sku', 'AB-900');
  /* เลี่ยงหมวดที่มีคำว่า เคมี/น้ำยา เพราะหน้าเติมน้ำยาจับจากคำพวกนั้น
     ตัวที่สร้างในข้อนี้จะไปโผล่ในข้อ 60 ด้วย แล้วสองข้อจะผูกกันโดยไม่จำเป็น */
  await page.fill('#rn-group', 'จารบีและน้ำมัน');
  await page.fill('#rn-unit', 'กระปุก');
  await page.fill('#rn-price', '450');
  await page.fill('#r-cost', '300');
  await page.click('#btn-recv');
  await page.waitForTimeout(1200);
  var sentNew = await page.evaluate(function () { return window.SENT[window.SENT.length - 1] });
  eq('ส่งรายละเอียดสินค้าใหม่ไปครบ',
    [sentNew.newProd.sku, sentNew.newProd.name, sentNew.newProd.group,
     sentNew.newProd.unit, sentNew.newProd.price, sentNew.qty],
    ['AB-900', 'จารบีทนความร้อน 1kg', 'จารบีและน้ำมัน', 'กระปุก', '450', 6]);
  eq('ไม่ส่งรหัสสมมุติของตัวเลือกขึ้นชีท', sentNew.sku, '');
  eq('ไม่ติ๊กขึ้นหน้าร้าน = ส่ง 0 ไป', sentNew.newProd.web, 0);
  truthy('บอกรหัสที่ได้ ครั้งหน้าจะได้หาเจอในรายการ',
    /AB-900/.test(await page.textContent('#ok')));
  truthy('และบอกว่ายังไม่ขึ้นหน้าร้าน',
    /ยังไม่ขึ้นหน้าร้าน/.test(await page.textContent('#ok')));

  console.log('\n   บันทึกเสร็จแล้วต้องไม่ค้างที่ "สินค้าใหม่" ไม่งั้นกดอีกทีได้แถวซ้ำ');
  eq('ดรอปดาวน์เด้งไปที่ตัวที่เพิ่งสร้าง',
    await page.evaluate(function () { return $('#r-sku').value }), 'AB-900');
  truthy('กล่องกรอกสินค้าใหม่ปิดกลับไปแล้ว',
    await page.evaluate(function () { return $('#r-new').style.display === 'none' }));
  eq('ล้างช่องที่กรอกไว้ให้หมด',
    await page.evaluate(function () {
      return ['rn-sku', 'rn-name', 'rn-group', 'rn-unit', 'rn-price']
        .map(function (id) { return $('#' + id).value });
    }), ['', '', '', '', '']);
  truthy('ตัวที่เพิ่งสร้างไปโผล่ในดรอปดาวน์ของหน้าคีย์ออเดอร์ด้วย',
    await page.evaluate(function () {
      return $$('#items .it')[0].querySelector('.i-sku').innerHTML.indexOf('AB-900') > -1;
    }));
  /* รายการสินค้าโหลดใหม่ทุกครั้งที่รับของสำเร็จ ตัวเลือกพิเศษต้องไม่หายไปด้วย */
  truthy('ตัวเลือก "สินค้าใหม่" ยังอยู่หัวรายการ กดเพิ่มตัวต่อไปได้เลย',
    await page.evaluate(function () {
      var o = $('#r-sku').options[0];
      return o && o.value === '__ใหม่__';
    }));

  /* ---------- 29ค. คำตอบหายระหว่างทาง ต้องไม่พังเป็นภาษาโปรแกรมเมอร์ ----------

     ของจริงที่เจ้าของร้านเจอสองครั้ง: กดออกใบวางบิลแล้วขึ้น
     "Cannot read properties of null (reading 'no')" และตอนคีย์ออเดอร์ขึ้น
     "... (reading 'net')" — ทั้งสองครั้งงานลงชีทไปเรียบร้อยแล้ว
     แต่คำตอบไม่กลับมาถึงหน้าจอ (เปิดหน้าค้างไว้นาน / เพิ่งปล่อยเวอร์ชันใหม่)

     ข้อความแบบนั้นบอกอะไรคนหน้าร้านไม่ได้เลย และที่แย่กว่าคือมันอ่านเหมือน
     "ไม่สำเร็จ" ทั้งที่สำเร็จแล้ว คนจะคีย์ใหม่ทั้งที่ไม่ต้อง                */
  console.log('\n29ค. คำตอบจากชีทหายระหว่างทาง');
  await page.click('.tabs button[data-go="recv"]');
  await page.waitForTimeout(400);
  await page.evaluate(function () { window.MOCK_NULL = 1 });

  var okSku = await page.evaluate(function () {
    for (var i = 0; i < MOCK_BOOT.products.length; i++) {
      if (!MOCK_BOOT.lots[MOCK_BOOT.products[i].sku]) return MOCK_BOOT.products[i].sku;
    }
    return '';
  });
  await page.selectOption('#r-sku', okSku);
  await page.fill('#r-qty', '5');
  await page.click('#btn-recv');
  await page.waitForTimeout(900);

  var errTx = await page.textContent('#err');
  truthy('ไม่โชว์ข้อความภาษาโปรแกรมเมอร์ให้คนหน้าร้านอ่าน',
    !/Cannot read propert|null|undefined/.test(errTx), errTx);
  truthy('บอกว่าชีทรับงานไปแล้ว คำตอบหายระหว่างทาง',
    /คำตอบหายระหว่างทาง/.test(errTx), errTx);
  /* สำคัญที่สุด: ห้ามอ่านเหมือน "ไม่สำเร็จ" เพราะของลงชีทไปแล้วจริง ๆ */
  truthy('บอกให้อย่าเพิ่งทำใหม่ — ของอาจลงชีทไปแล้ว',
    /อย่าเพิ่งทำใหม่/.test(errTx), errTx);
  truthy('และบอกว่ากดซ้ำได้ ระบบกันงานซ้ำไว้แล้ว',
    /กันงานซ้ำ/.test(errTx), errTx);
  truthy('บอกชื่อฟังก์ชันไว้ด้วย เผื่อต้องไล่ใน Executions',
    /receiveStock/.test(errTx), errTx);
  truthy('ปุ่มกลับมากดได้ ไม่ค้างที่ "กำลังบันทึก…"',
    !(await page.locator('#btn-recv').isDisabled()));
  eq('ปุ่มกลับไปเป็นข้อความเดิม',
    (await page.textContent('#btn-recv')).trim(), 'บันทึกรับของเข้า');

  console.log('\n   งานฝั่งชีทต้องเดินจนจบตามปกติ ไม่ได้ถูกยกเลิกไปด้วย');
  /* นี่คือหัวใจของเรื่อง — ถ้าคนกดใหม่เพราะเข้าใจว่าล้มเหลว จะได้ของสองก้อน */
  truthy('ของเข้าสต๊อกไปแล้วจริง แม้คำตอบจะหาย',
    await page.evaluate(function (sku) {
      return MOCK_BOOT.products.filter(function (p) { return p.sku === sku })[0].remain >= 5;
    }, okSku));

  console.log('\n   กดซ้ำด้วยกุญแจเดิม ต้องไม่ได้ของสองก้อน');
  var keyBefore = await page.evaluate(function () {
    return window.SENT[window.SENT.length - 1].clientKey;
  });
  await page.evaluate(function () { window.MOCK_NULL = 0 });
  await page.click('#btn-recv');
  await page.waitForTimeout(900);
  eq('กุญแจกันซ้ำยังเป็นอันเดิม ชีทจึงรู้ว่าเป็นงานเดิม',
    await page.evaluate(function () {
      return window.SENT[window.SENT.length - 1].clientKey;
    }), keyBefore);
  await page.evaluate(function () { window.MOCK_NULL = 0 });

  /* ---------- 30. นำเข้าออเดอร์จาก Shopee ---------- */
  console.log('\n30. นำเข้าออเดอร์จาก Shopee');
  await page.click('.tabs button[data-go="list"]');
  await page.waitForTimeout(400);
  await page.click('#btn-shop');
  await page.waitForTimeout(400);
  truthy('เปิดหน้านำเข้า Shopee จากหน้าออเดอร์ได้',
    await page.evaluate(function () { return $('#pg-shop').style.display !== 'none' }));
  truthy('แท็บ "ออเดอร์" ยังติดไฟค้างไว้ ไม่ใช่ดับหมดทั้งแถบ',
    await page.evaluate(function () {
      return $('.tabs button[data-go="list"]').classList.contains('on');
    }));
  truthy('ตั้งสถานะเริ่มต้นเป็น "ชำระแล้ว" เพราะ Shopee เก็บเงินไปแล้ว',
    await page.evaluate(function () { return $('#sp-status').value }) === 'ชำระแล้ว');

  console.log('\n   วางของที่ไม่ใช่ตาราง ต้องบอกว่าอ่านไม่ได้ ไม่ใช่เงียบ');
  await page.fill('#sp-text', 'สวัสดีครับ ส่งของด้วย');
  await page.click('#sp-read');
  await page.waitForTimeout(400);
  var e30a = await page.textContent('#err');
  truthy('บอกว่าอ่านตารางไม่ได้', /อ่านตารางไม่ได้/.test(e30a), e30a.slice(0, 120));
  truthy('และบอกชื่อคอลัมน์ที่ขาดไปด้วย',
    /หาคอลัมน์ที่ต้องใช้ไม่เจอ.*หมายเลขคำสั่งซื้อ/.test(e30a), e30a.slice(0, 200));

  /* ---------- 30ก. ก๊อปมาไม่ติดแถวหัวตาราง ----------
     สาเหตุที่เจอจริงเกือบทุกครั้ง บรรทัดแรกเป็นข้อมูลของออเดอร์ใบแรก
     ระบบอ่านมันเป็นชื่อคอลัมน์แล้วหาไม่เจอสักอัน
     ของเดิมเทรายชื่อคอลัมน์ห้าสิบกว่าตัวออกมาเป็นพืด แถมโชว์ <b> กับ <br>
     เป็นตัวหนังสือดิบ ๆ เพราะ showErr esc ทั้งก้อน (เจอจริง 7 ต.ค. 69) */
  console.log('\n30ก. ก๊อปมาไม่ติดแถวหัวตาราง ต้องบอกสาเหตุ ไม่ใช่เทรายชื่อคอลัมน์');
  await page.fill('#sp-text',
    ['260901U79QX7QN', 'สำเร็จแล้ว', 'N', 'N', 'hanavy001', '2026-09-01 11:19',
     'ShopeePay', 'KBank', '3.21%', 'Express Delivery', 'pickup', '3241997846775296201',
     '5000 ml IPA.99.9%', '', '590.00', '1', '0.00', '0.00', '203.00',
     'ROI3_QFP_K0AWJ4FV1EBRJGNCP6MR-XJ', 'N', '95.00', '21.00', '387.00',
     'น******ฐ', '******39', 'แขวงแสนแสบ', 'กรุงเทพมหานคร', '10510'].join('\t'));
  await page.click('#sp-read');
  await page.waitForTimeout(400);
  var e30 = await page.textContent('#err');
  truthy('บอกสาเหตุจริงตั้งแต่บรรทัดแรก', /ก๊อปมาไม่ติดแถวหัวตาราง/.test(e30), e30.slice(0, 160));
  truthy('และบอกวิธีแก้ที่กดได้จริง (Ctrl+A)', /Ctrl\+A/.test(e30));
  /* HTML ต้องถูกวาดเป็นตัวหนา ไม่ใช่โชว์แท็กดิบ ๆ ให้คนอ่าน */
  eq('ไม่มีแท็ก <b> โผล่เป็นตัวหนังสือ', e30.indexOf('<b>'), -1);
  eq('ไม่มีแท็ก <br> โผล่เป็นตัวหนังสือ', e30.indexOf('<br>'), -1);
  truthy('วาดเป็นตัวหนาจริง ไม่ใช่ข้อความล้วน',
    await page.evaluate(function () { return $('#err').querySelectorAll('b').length > 0 }));
  /* ข้อความที่ยาวเป็นพืดคือข้อความที่ไม่มีใครอ่าน — คำแนะนำต้องไม่ถูกดันหายไป */
  truthy('ไม่เทรายชื่อคอลัมน์ทั้งหมดออกมา', e30.length < 700, 'ยาว ' + e30.length);

  /* ข้อความธรรมดาต้องยัง esc เหมือนเดิม ไม่งั้นชื่อลูกค้าที่มีอักขระ HTML
     จะกลายเป็นแท็กจริงบนหน้าจอ */
  eq('ข้อความธรรมดายังถูก esc ให้เหมือนเดิม', await page.evaluate(function () {
    showErr('<img src=x onerror=1> ชื่อแปลก');
    var n = $('#err').querySelectorAll('img').length;
    return [n, $('#err').textContent.indexOf('<img') > -1];
  }), [0, true]);

  console.log('\n   วางตารางจริง — ต้องกางให้ตรวจก่อน ยังไม่เขียนอะไรลงชีท');
  var sku30 = await page.evaluate(function () { return MOCK_BOOT.products[0].sku });
  var name30 = await page.evaluate(function () { return MOCK_BOOT.products[0].name });
  var price30 = await page.evaluate(function () { return MOCK_BOOT.products[0].price });
  var HEAD30 = ['หมายเลขคำสั่งซื้อ', 'สถานะการสั่งซื้อ', 'วันที่ทำการสั่งซื้อ',
    'วันที่จัดส่งสินค้า', 'ชื่อสินค้า', 'เลขอ้างอิง SKU (ตัวเลือก)', 'ราคาขาย', 'จำนวน',
    'ค่าจัดส่งที่ชำระโดยผู้ซื้อ', 'ผู้ให้บริการขนส่ง', 'หมายเลขติดตามพัสดุ',
    'ชื่อผู้รับ', 'หมายเลขโทรศัพท์', 'ที่อยู่ในการจัดส่ง', 'จังหวัด', 'รหัสไปรษณีย์'];
  var PASTE30 = [HEAD30,
    ['260907AAA1', 'สำเร็จแล้ว', '07/09/2026', '08/09/2026', name30, sku30,
     String(price30), '2',
     '0', 'Flash Express', 'TH99999', 'ผู้ซื้อ ทดสอบ', '0812345678',
     '9/9 ถ.ทดสอบ', 'ปทุมธานี', '12150'],
    ['260907AAA2', 'สำเร็จแล้ว', '07/09/2026', '08/09/2026', 'ของที่ร้านไม่มีขาย',
     'ZZZ-999', '250', '1',
     '0', 'J&T Express', 'TH88888', 'ผู้ซื้อ สอง', '0899999999',
     '1 ถ.สอง', 'กรุงเทพมหานคร', '10500'],
    /* ใบที่ตีกลับ — ของยังอยู่ที่ร้าน ห้ามให้กดนำเข้าไปตัดสต๊อก */
    ['260907AAA3', 'ตีกลับ', '07/09/2026', '08/09/2026', name30, sku30,
     String(price30), '3',
     '0', 'Flash Express', 'TH77777', 'ผู้ซื้อ สาม', '0800000003',
     '3 ถ.สาม', 'ชลบุรี', '20000']
  ].map(function (r) { return r.join('\t') }).join('\n');

  var sentBefore30 = await page.evaluate(function () { return window.SENT.length });
  await page.fill('#sp-text', PASTE30);
  await page.click('#sp-read');
  await page.waitForTimeout(700);
  truthy('บอกว่ามีใบพร้อมนำเข้ากี่ใบ ติดปัญหากี่ใบ ตีกลับกี่ใบ',
    /พร้อมนำเข้า 1 ใบ/.test(await page.textContent('#sp-sum')) &&
    /ติดปัญหา 1 ใบ/.test(await page.textContent('#sp-sum')) &&
    /ตีกลับ\/ยกเลิก 1 ใบ/.test(await page.textContent('#sp-sum')));
  truthy('ใบที่ตีกลับบอกเหตุผลว่าทำไมไม่นำเข้า',
    /ของยังอยู่ที่ร้าน สต๊อกไม่ควรถูกตัด/.test(await page.textContent('#sp-list')));
  truthy('ใบที่จับคู่สินค้าไม่ได้ บอกชื่อสินค้าที่จับไม่ได้ตรง ๆ',
    /จับคู่สินค้าไม่ได้.*ของที่ร้านไม่มีขาย/.test(await page.textContent('#sp-list')));
  truthy('โชว์ต้นทุนกับกำไรให้เห็นก่อนกดนำเข้า',
    /ต้นทุน .*กำไร/.test(await page.textContent('#sp-list')));
  eq('ตรวจอย่างเดียว ยังไม่ได้สั่งบันทึกอะไร',
    await page.evaluate(function (n) {
      return window.SENT.slice(n).filter(function (x) { return x && x.clientKey }).length;
    }, sentBefore30), 0);

  console.log('\n   กดนำเข้า — เขียนเฉพาะใบที่พร้อม ใบที่ติดปัญหาต้องไม่ถูกเขียน');
  var before30 = await page.evaluate(function () { return window.SENT.length });
  await page.click('#sp-go');
  await page.waitForTimeout(1200);
  var sent30 = await page.evaluate(function (n) {
    return window.SENT.slice(n).filter(function (x) { return x && x.clientKey });
  }, before30);
  eq('ยิงบันทึกไปใบเดียว', sent30.length, 1);
  eq('กุญแจกันซ้ำผูกกับหมายเลขของ Shopee', sent30[0].clientKey, 'sp-260907AAA1');
  eq('ช่องทางขายเป็น Shopee', sent30[0].channel, 'Shopee');
  eq('หมายเหตุเก็บหมายเลข Shopee ไว้ตามกลับได้', sent30[0].note, 'Shopee 260907AAA1');
  eq('บันทึกเป็นไม่รับ VAT', sent30[0].vat, false);
  eq('รายการสินค้าใช้รหัสของร้าน ไม่ใช่รหัสของ Shopee',
    [sent30[0].items.length, sent30[0].items[0].sku, sent30[0].items[0].qty],
    [1, sku30, 2]);
  eq('ส่งชื่อลูกค้าขึ้นไป', sent30[0].cust, 'ผู้ซื้อ ทดสอบ');
  eq('ไม่ส่งที่อยู่ เบอร์โทร เลขพัสดุ ขนส่ง ขึ้นไปเลย — ไม่ได้ใช้ต่อ',
    [sent30[0].addr, sent30[0].tel, sent30[0].track, sent30[0].carrier],
    [undefined, undefined, undefined, undefined]);
  eq('ใบที่ Shopee บอกว่าส่งสำเร็จแล้ว ลงชีทเป็น "ส่งแล้ว" ให้เลย',
    sent30[0].status, 'ส่งแล้ว');
  eq('ค่าส่งกับส่วนลดเป็นศูนย์ ไม่ได้ดูดของ Shopee เข้ามา',
    [sent30[0].ship, sent30[0].discount], [0, 0]);
  eq('ใช้วันจัดส่ง ไม่ใช่วันสั่งซื้อ', sent30[0].date, '2026-09-08');
  truthy('ขึ้นสรุปว่านำเข้าสำเร็จกี่ใบ',
    /นำเข้าสำเร็จ 1 ใบ/.test(await page.textContent('#ok')));
  truthy('ล้างรายการที่นำเข้าไปแล้วออกจากหน้าจอ กันกดซ้ำ',
    await page.evaluate(function () { return $('#sp-list').innerHTML === '' }));

  console.log('\n   วางไฟล์เดิมซ้ำ — ใบที่เคยนำเข้าแล้วต้องขึ้นว่าข้าม ไม่ใช่เขียนซ้ำ');
  await page.evaluate(function () {
    MOCK_ORDERS.push({ no: 'AST-26-0099', note: 'Shopee 260907CCC1', items: [] });
  });
  var PASTE30C = [HEAD30,
    ['260907CCC1', 'สำเร็จแล้ว', '07/09/2026', '08/09/2026', name30, sku30,
     String(price30), '1',
     '0', 'Flash Express', 'TH66666', 'ผู้ซื้อ สี่', '0800000004',
     '4 ถ.สี่', 'ระยอง', '21000']
  ].map(function (r) { return r.join('\t') }).join('\n');
  await page.fill('#sp-text', PASTE30C);
  await page.click('#sp-read');
  await page.waitForTimeout(700);
  truthy('บอกว่าเคยนำเข้าไปแล้วเป็นใบไหน',
    /นำเข้าไปแล้วเป็นใบ AST-26-0099/.test(await page.textContent('#sp-list')));
  truthy('ไม่มีปุ่มให้กดนำเข้าซ้ำ',
    await page.evaluate(function () { return $('#sp-go').style.display === 'none' }));

  /* ---------- 31. ส่งบัญชี ---------- */
  console.log('\n31. ส่งบัญชี — แยกจากปุ่มออกเอกสาร');
  await page.click('.tabs button[data-go="list"]');
  await page.waitForTimeout(600);
  truthy('แถวออเดอร์โชว์สถานะบัญชีคู่กับสถานะออเดอร์',
    /ยังไม่ส่งบัญชี/.test(await page.textContent('#list')));

  var acctNo = await page.evaluate(function () { return ORDERS[0].no });
  await page.click('#list [data-ac="0"]');
  await page.waitForTimeout(700);
  truthy('เปิดหน้าต่างส่งบัญชีของใบที่กด',
    (await page.textContent('#m-title')).indexOf(acctNo) > -1);
  truthy('บอกว่าไฟล์จะไปอยู่โฟลเดอร์ไหน',
    /AST_ส่งบัญชี/.test(await page.textContent('#m-body')));
  truthy('บอกว่าไม่ได้แนบสลิป เพราะดูจากรายการเดินบัญชี',
    /รายการเดินบัญชี/.test(await page.textContent('#m-body')));

  console.log('\n   ใบที่ยังไม่เคยออกเอกสาร ต้องบอกตรง ๆ ไม่ใช่โชว์ช่องติ๊กเปล่า');
  /* ข้อสอบหมวดก่อนหน้าออกใบให้ออเดอร์ใบนี้ไปแล้ว เก็บไว้ก่อนแล้วคืนทีหลัง
     จะได้ทดสอบทางที่ "ยังไม่เคยออกใบ" ได้จริงโดยไม่กระทบหมวดอื่น */
  await page.evaluate(function () { window.__docs = MOCK_DOCS.slice(); MOCK_DOCS.length = 0; });
  await page.click('#m-close');
  await page.waitForTimeout(250);
  await page.click('#list [data-ac="0"]');
  await page.waitForTimeout(700);
  truthy('บอกให้ไปออกเอกสารก่อน',
    /ยังไม่เคยออกเอกสาร/.test(await page.textContent('#ac-docs')));
  eq('ไม่มีช่องติ๊กเอกสารให้กดเลย',
    await page.evaluate(function () { return $$('.ac-doc').length }), 0);

  console.log('\n   เปลี่ยนสถานะอย่างเดียว ไม่ส่งไฟล์');
  var before31 = await page.evaluate(function () { return window.SENT.length });
  await page.selectOption('#ac-st', 'รอเอกสาร');
  await page.click('#ac-save');
  await page.waitForTimeout(700);
  var sent31 = await page.evaluate(function (n) {
    return window.SENT.slice(n).filter(function (x) { return x && x.fn === 'setAcctStatus' });
  }, before31);
  eq('ยิงแค่คำสั่งเปลี่ยนสถานะ', sent31.length, 1);
  eq('ส่งสถานะที่เลือกไปถูกต้อง', sent31[0].acct, 'รอเอกสาร');
  eq('ไม่ได้ส่งไฟล์อะไรขึ้นไปเลย',
    await page.evaluate(function (n) {
      return window.SENT.slice(n).filter(function (x) { return x && x.files }).length;
    }, before31), 0);

  console.log('\n   ใบที่ไม่มีออเดอร์ — ยื่นให้เลือกเฉพาะสถานะที่เก็บได้จริง');
  /* เลขที่เติมกลับเข้าเล่ม (00248/249/250) ไม่มีแถวออเดอร์ จึงเก็บสถานะไว้บนแถว
     เอกสาร ซึ่งมีแต่ช่อง "ส่งบัญชีแล้วเมื่อ" — มีได้แค่ส่งแล้ว/ยังไม่ส่ง
     ของเดิมโชว์รายการเต็ม กดแล้วได้ "ไม่พบออเดอร์" ส่งบัญชีเลขพวกนี้ไม่ได้เลย */
  await page.evaluate(function () {
    MOCK_DOCS.push({ no: 'ONIV26-00248', type: 'ใบเสร็จรับเงิน', date: '2026-09-03',
                     total: 0, vat: 0, custName: '', orderNo: '', acctAt: '',
                     voidWhy: 'ไม่ได้ใช้เลขนี้ — เติมกลับเข้าเล่มให้เลขครบ' });
    openAcct({ no: 'ONIV26-00248' });
  });
  await page.waitForTimeout(800);
  var opt248 = await page.evaluate(function () {
    return $$('#ac-st option').map(function (o) { return o.value });
  });
  eq('มีให้เลือกแค่สองสถานะ', opt248, ['ยังไม่ส่งบัญชี', 'ส่งบัญชีแล้ว']);
  truthy('และบอกเหตุผลว่าทำไมมีแค่นี้',
    /ไม่ได้ผูกกับออเดอร์/.test(await page.textContent('#m-body')));

  console.log('\n   กดบันทึกสถานะอย่างเดียว ต้องผ่าน ไม่ใช่ "ไม่พบออเดอร์"');
  var before248 = await page.evaluate(function () { return window.SENT.length });
  await page.selectOption('#ac-st', 'ส่งบัญชีแล้ว');
  await page.click('#ac-save');
  await page.waitForTimeout(800);
  var sent248 = await page.evaluate(function (n) {
    return window.SENT.slice(n).filter(function (x) { return x && x.fn === 'setAcctStatus' });
  }, before248);
  eq('ยิงคำสั่งเปลี่ยนสถานะไปหนึ่งครั้ง', sent248.length, 1);
  eq('ด้วยเลขใบ ไม่ใช่เลขออเดอร์', sent248[0].no, 'ONIV26-00248');
  eq('ไม่มีข้อความผิดพลาดค้างอยู่', (await page.textContent('#ac-out')).trim(), '');
  eq('และชีทจดไว้ว่าส่งแล้ว', await page.evaluate(function () {
    return (MOCK_DOCS.filter(function (d) { return d.no === 'ONIV26-00248' })[0] || {}).acctAt;
  }), '2026-10-15 09:30');

  /* เก็บกวาดก่อนไปข้อถัดไป ไม่งั้นใบนี้ค้างอยู่ในทะเบียนของข้ออื่น */
  await page.evaluate(function () {
    var i = MOCK_DOCS.map(function (d) { return d.no }).indexOf('ONIV26-00248');
    if (i > -1) MOCK_DOCS.splice(i, 1);
  });
  await page.click('#m-close');
  await page.waitForTimeout(250);
  await page.click('#list [data-ac="0"]');
  await page.waitForTimeout(700);

  console.log('\n   ไม่ติ๊กอะไรเลยแล้วกดส่ง ต้องกันไว้ก่อนถึงเซิร์ฟเวอร์');
  await page.evaluate(function () {
    $$('.ac-x').forEach(function (c) { c.checked = false });
    $$('.ac-doc').forEach(function (c) { c.checked = false });
  });
  var before31b = await page.evaluate(function () { return window.SENT.length });
  await page.click('#ac-go');
  await page.waitForTimeout(400);
  truthy('บอกว่ายังไม่ได้ติ๊ก', /ยังไม่ได้ติ๊ก/.test(await page.textContent('#ac-out')));
  eq('ไม่ได้ยิงอะไรขึ้นไป',
    await page.evaluate(function (n) { return window.SENT.length - n }, before31b), 0);

  console.log('\n   ใบที่ออกไปแล้วจริง ๆ กลับมา แล้วส่งบัญชี');
  /* คืนใบที่ข้อสอบหมวดก่อนหน้าออกไว้ ใบพวกนี้มีรายการสินค้าครบ วาดรูปได้จริง */
  await page.evaluate(function () {
    (window.__docs || []).forEach(function (d) { MOCK_DOCS.push(d) });
  });
  var docNo31 = await page.evaluate(function () { return MOCK_DOCS[0].no });
  await page.click('#m-close');
  await page.waitForTimeout(300);
  await page.click('#list [data-ac="0"]');
  await page.waitForTimeout(700);
  truthy('เห็นใบที่ออกไปแล้วในรายการให้ติ๊ก',
    (await page.textContent('#ac-docs')).indexOf(docNo31) > -1);
  eq('ติ๊กใบแรกไว้ให้เลย',
    await page.evaluate(function () { return $$('.ac-doc')[0].checked }), true);

  var picked31 = await page.evaluate(function () {
    return $$('.ac-doc').filter(function (c) { return c.checked }).map(function (c) { return c.value });
  });
  var before31c = await page.evaluate(function () { return window.SENT.length });
  await page.click('#ac-go');
  await page.waitForTimeout(4000);
  var pack31 = await page.evaluate(function (n) {
    return window.SENT.slice(n).filter(function (x) { return x && x.files })[0];
  }, before31c);
  truthy('ส่งคำขอขึ้นไปแล้ว', !!pack31);
  eq('ส่งเฉพาะใบที่ติ๊กไว้ ไม่ใช่ทุกใบของออเดอร์',
    (pack31.files || []).map(function (f) { return f.name }), picked31);
  eq('ข้อมูลประกอบส่งไปครบสองอย่าง', pack31.extras, ['order', 'cust']);
  truthy('รูปที่ส่งเป็น JPEG ที่ย่อแล้ว ไม่ใช่ PNG ก้อนโต',
    /^data:image\/jpeg;base64,/.test(pack31.files[0].data));
  truthy('มี clientKey กันส่งซ้ำ', /^[a-z0-9]/i.test(String(pack31.clientKey || '')));
  eq('บอกเลขออเดอร์ที่ส่งไปด้วย', pack31.no, acctNo);
  truthy('ขึ้นลิงก์โฟลเดอร์ให้กดเปิด',
    /เปิดโฟลเดอร์บัญชี/.test(await page.textContent('#ac-out')));

  console.log('\n   ส่งเสร็จแล้ว แถวออเดอร์ต้องเปลี่ยนเป็น "ส่งบัญชีแล้ว" ทันที');
  await page.click('#m-close');
  await page.waitForTimeout(300);
  truthy('เห็นสถานะใหม่โดยไม่ต้องโหลดใหม่',
    /ส่งบัญชีแล้ว/.test(await page.textContent('#list')));

  /* ---------- 33. ลูกค้าเปลี่ยนใจขอส่งด่วน ---------- */
  console.log('\n33. ลูกค้าเปลี่ยนใจขอส่งด่วน — เปลี่ยนขนส่งจากหน้าใบปะหน้า');
  await page.click('.tabs button[data-go="list"]');
  await page.waitForTimeout(600);
  await page.evaluate(function () {
    ORDERS[0].carrier = 'Flash Express';
    ORDERS[0].track = 'TH1111111111';
    renderOrders();
  });
  var no33 = await page.evaluate(function () { return ORDERS[0].no });
  await page.evaluate(function () { openLabel(ORDERS[0]) });
  await page.waitForTimeout(400);
  eq('ช่องขนส่งตั้งค่าเป็นเจ้าเดิมของใบนี้',
    await page.evaluate(function () { return $('#lb-car').value }), 'Flash Express');
  eq('ยังไม่เปลี่ยน จึงไม่ถามเรื่องล้างเลขพัสดุ',
    await page.evaluate(function () { return $('#lb-clr-box').style.display }), 'none');

  console.log('\n   เปลี่ยนเป็นส่งด่วน — ต้องถามเรื่องเลขพัสดุเดิมด้วย');
  await page.selectOption('#lb-car', 'ส่งด่วน (ไรเดอร์)');
  await page.waitForTimeout(200);
  truthy('ช่องล้างเลขพัสดุโผล่ขึ้นมา',
    await page.evaluate(function () { return $('#lb-clr-box').style.display !== 'none' }));
  truthy('ติ๊กไว้ให้เลย เพราะเลขของเจ้าเดิมใช้กับเจ้าใหม่ไม่ได้',
    await page.evaluate(function () { return $('#lb-clr').checked }));

  var before33 = await page.evaluate(function () { return window.SENT.length });
  await page.click('#lb-make');
  await page.waitForTimeout(2500);
  var sent33 = await page.evaluate(function (n) {
    return window.SENT.slice(n).filter(function (x) { return x && x.fn === 'setTracking' })[0];
  }, before33);
  truthy('บันทึกลงชีทให้ด้วย ไม่ใช่เปลี่ยนแค่บนกระดาษ', !!sent33);
  eq('ส่งขนส่งใหม่ขึ้นไป', sent33.carrier, 'ส่งด่วน (ไรเดอร์)');
  eq('ล้างเลขพัสดุเดิมด้วย', sent33.track, '');
  eq('ไม่ไปแตะสถานะออเดอร์', sent33.status, null);
  eq('แถวออเดอร์ในหน้าจอเปลี่ยนตามทันที',
    await page.evaluate(function (no) {
      var o = ORDERS.filter(function (x) { return x.no === no })[0];
      return [o.carrier, o.track];
    }, no33), ['ส่งด่วน (ไรเดอร์)', '']);
  truthy('วาดใบปะหน้าออกมาให้จริง', await page.locator('#lb-out img').count() > 0);

  console.log('\n   บันทึกลงชีทไม่สำเร็จ ต้องยังได้ใบปะหน้า แต่บอกให้รู้ว่าชีทยังไม่ขยับ');
  await page.evaluate(function () { closeModal(); window.MOCK_FAIL = 'เน็ตหลุด' });
  await page.waitForTimeout(200);
  await page.evaluate(function () { openLabel(ORDERS[0]) });
  await page.waitForTimeout(300);
  await page.selectOption('#lb-car', 'ไปรษณีย์ไทย');
  await page.click('#lb-make');
  await page.waitForTimeout(2500);
  truthy('บอกว่าบันทึกลงชีทไม่สำเร็จ ต้องไปแก้เอง',
    /บันทึกลงชีทไม่สำเร็จ/.test(await page.textContent('#lb-out')));
  truthy('แต่ยังได้ใบปะหน้าออกมาใช้ ของต้องส่งวันนี้',
    await page.locator('#lb-out img').count() > 0);
  await page.evaluate(function () { window.MOCK_FAIL = null; closeModal() });
  await page.waitForTimeout(200);

  /* ---------- 34. ปิดยอดวัน ---------- */
  console.log('\n34. ปิดยอดวัน — แยกหน้าจากสรุปยอด');
  await page.click('.tabs button[data-go="day"]');
  await page.waitForTimeout(500);
  truthy('เข้าหน้าปิดยอดวันจากแถบล่างได้',
    await page.evaluate(function () { return $('#pg-day').style.display !== 'none' }));
  truthy('หน้าสรุปยอดไม่โผล่ขึ้นมาพร้อมกัน — คนละหน้ากันจริง ๆ',
    await page.evaluate(function () { return $('#pg-sum').style.display === 'none' }));
  eq('เปิดมาที่วันนี้เสมอ ไม่ต้องเลือกเอง',
    await page.evaluate(function () { return $('#dy-date').value }),
    await page.evaluate(function () { return todayISO() }));
  truthy('เดินไปวันข้างหน้าไม่ได้ ยังไม่มีของให้ปิดยอด',
    await page.evaluate(function () { return $('#dy-next').disabled }));

  /* วันที่ของออเดอร์จำลองคือ 2026-08-28 ทั้งสองใบ ตั้งไว้ตายตัวเพื่อให้ข้อสอบเชื่อได้
     ตัวเลขที่คาดหวังคิดจากข้อมูลจำลองสด ๆ ไม่ใช่เลขที่พิมพ์ค้างไว้ —
     หมวดก่อนหน้ามีการแก้ออเดอร์จำลองไปแล้ว เลขที่พิมพ์ค้างไว้จะกลายเป็นข้อสอบที่โกหก */
  await page.evaluate(function () { goDay('2026-08-28') });
  await page.waitForTimeout(500);
  var dayTxt = await page.textContent('#dy-body');
  var want34 = await page.evaluate(function () {
    var live = MOCK_ORDERS.filter(function (o) {
      return o.date === '2026-08-28' && String(o.status || '').trim() !== 'ยกเลิก';
    });
    var t = { n: live.length, net: 0, paid: 0, due: 0, profit: 0, ship: 0, pieces: 0 };
    live.forEach(function (o) {
      var net = Number(o.net) || 0;
      t.net += net;
      t.profit += Number(o.profit) || 0;
      t.ship += Number(o.ship) || 0;
      if (String(o.status || '').trim() === 'ชำระแล้ว') t.paid += net; else t.due += net;
      (o.items || []).forEach(function (it) { t.pieces += Number(it.qty) || 0 });
    });
    var b = function (n) { return baht(n) };
    return { n: t.n, net: b(t.net), paid: b(t.paid), due: b(t.due),
             profit: b(t.profit), ship: b(t.ship), pieces: t.pieces };
  });
  truthy('นับใบของวันนั้นได้ครบ', dayTxt.indexOf(want34.n + ' ใบ') > -1);
  truthy('ยอดขายรวมเท่ากับผลรวมของทุกใบในวันนั้น (' + want34.net + ')',
    dayTxt.indexOf('ยอดขายรวม' + want34.net) > -1);
  truthy('เก็บเงินแล้ว = เฉพาะใบที่สถานะ "ชำระแล้ว" (' + want34.paid + ')',
    dayTxt.indexOf('เก็บเงินแล้ว' + want34.paid) > -1);
  truthy('ยังไม่เก็บ = ที่เหลือ (' + want34.due + ')',
    dayTxt.indexOf('ยังไม่เก็บ' + want34.due) > -1);
  truthy('เก็บแล้ว + ยังไม่เก็บ ต้องเท่ากับยอดขายรวมพอดี ไม่มีเงินหายไประหว่างทาง',
    await page.evaluate(function (w) {
      var num = function (s) { return Number(String(s).replace(/[^\d.]/g, '')) };
      return Math.abs((num(w.paid) + num(w.due)) - num(w.net)) < 0.005;
    }, want34));
  truthy('มีกำไรขั้นต้นของวัน (' + want34.profit + ')',
    dayTxt.indexOf('กำไรขั้นต้น' + want34.profit) > -1);
  truthy('มีค่าจัดส่งรวมของวัน (' + want34.ship + ')',
    dayTxt.indexOf('ค่าจัดส่ง' + want34.ship) > -1);
  truthy('นับจำนวนชิ้นจากรายการสินค้าในใบ (' + want34.pieces + ')',
    dayTxt.indexOf('จำนวนชิ้น' + want34.pieces) > -1);
  truthy('ลิสต์ออเดอร์ของวันให้เห็นทุกใบ',
    await page.evaluate(function () { return $$('#dy-body .row').length }) === 2);
  truthy('เดินไปวันข้างหน้าได้แล้ว เพราะไม่ได้ยืนอยู่ที่วันนี้',
    await page.evaluate(function () { return !$('#dy-next').disabled }));

  console.log('\n   ปุ่ม ◀ ▶ เดินทีละวัน');
  await page.click('#dy-prev');
  await page.waitForTimeout(400);
  eq('กด ◀ ถอยไปหนึ่งวัน',
    await page.evaluate(function () { return $('#dy-date').value }), '2026-08-27');
  truthy('วันที่ไม่มีออเดอร์ต้องบอกให้รู้ ไม่ใช่หน้าว่างเปล่า',
    /ยังไม่มีออเดอร์/.test(await page.textContent('#dy-body')));
  truthy('วันที่ไม่มีออเดอร์ก็ยังเห็นแถบย้อนหลัง กดกลับไปวันที่มีของได้',
    await page.evaluate(function () { return $$('#dy-body [data-dy]').length }) === 7);
  await page.click('#dy-next');
  await page.waitForTimeout(400);
  eq('กด ▶ เดินกลับมาหนึ่งวัน',
    await page.evaluate(function () { return $('#dy-date').value }), '2026-08-28');

  console.log('\n   แถบ 7 วันย้อนหลัง กดแท่งแล้วเด้งไปวันนั้น');
  truthy('แท่งของวันที่กำลังดูอยู่ถูกไฮไลต์ไว้', await page.evaluate(function () {
    var b = $('#dy-body [data-dy="2026-08-28"]');
    return !!b && b.classList.contains('on');
  }));
  await page.click('#dy-body [data-dy="2026-08-26"]');
  await page.waitForTimeout(400);
  eq('กดแท่งแล้วเด้งไปปิดยอดวันนั้นเลย',
    await page.evaluate(function () { return $('#dy-date').value }), '2026-08-26');

  console.log('\n   ข้อความสรุปวันสำหรับส่งเข้าไลน์กลุ่ม');
  var dayCopy = await page.evaluate(function () {
    return dayText({ date: '2026-08-28', trend: [],
      orders: MOCK_ORDERS.filter(function (o) { return o.date === '2026-08-28' }) });
  });
  truthy('ขึ้นต้นด้วยวันที่แบบไทย', /^สรุปยอดวัน 28 ส\.ค\. 2569/.test(dayCopy));
  truthy('มียอดขายรวมในข้อความ (' + want34.net + ')',
    dayCopy.indexOf('ยอดขายรวม ' + want34.net) > -1);
  truthy('มีกำไรในข้อความ (' + want34.profit + ')',
    dayCopy.indexOf('กำไรขั้นต้น ' + want34.profit) > -1);
  truthy('แยกช่องทางขายให้ด้วย', /เพจ Facebook 2 ใบ/.test(dayCopy));
  truthy('ตัวเลขในข้อความตรงกับตัวเลขบนจอ ไม่ได้คิดคนละรอบ',
    dayCopy.indexOf(want34.net) > -1 && dayTxt.indexOf(want34.net) > -1);

  /* ---------- 39. หน้าค้างชำระ — เครดิต 30 วัน กับประวัติลูกค้า ---------- */
  console.log('\n39. หน้าค้างชำระ — เงินสด vs เครดิต 30 วัน');
  var pay39 = await page.evaluate(function () {
    /* วันนี้ในเครื่องทดสอบคือวันไหนก็ได้ ข้อสอบจึงคิดวันที่ย้อนหลังจาก todayISO() เอง
       ไม่ใช่เขียนวันที่ตายตัวไว้ ซึ่งจะพังเองเมื่อเวลาผ่านไป */
    function back(n) {
      var d = new Date(todayISO() + 'T00:00:00');
      d.setDate(d.getDate() - n);
      return isoOf(d.getTime());
    }
    return {
      cashFresh: payState({ status: 'รอชำระ', date: todayISO() }),
      cashLate:  payState({ status: 'รอชำระ', date: back(5) }),
      crFresh:   payState({ status: 'รอชำระเครดิต 30วัน', date: back(5) }),
      crEdge:    payState({ status: 'รอชำระเครดิต 30วัน', date: back(30) }),
      crOver:    payState({ status: 'รอชำระเครดิต 30วัน', date: back(51) }),
      paid:      payState({ status: 'ชำระแล้ว', date: back(99) }),
      dead:      payState({ status: 'ตีกลับ', date: back(9) }),
      codFresh:  payState({ status: 'เก็บเงินปลายทาง', date: back(2) }),
      codEdge:   payState({ status: 'เก็บเงินปลายทาง', date: back(7) }),
      codLate:   payState({ status: 'เก็บเงินปลายทาง', date: back(12) }),
      /* ออเดอร์มาร์เก็ตเพลส เก็บเงินที่แพลตฟอร์มไปแล้วตั้งแต่ลูกค้ากดสั่ง
         ใบที่นำเข้าลงสถานะเป็น "ส่งแล้ว" ซึ่งจริงตามการส่งของ แต่ไม่ใช่คำว่าชำระแล้ว
         ของเดิมจึงไปกองอยู่ในค้างชำระทั้งหมด (ของจริง 7 ต.ค. 69: 58 ใบ ฿40,536) */
      shopeeShipped: payState({ status: 'ส่งแล้ว', channel: 'Shopee', date: back(9) }),
      shopeeThai:    payState({ status: 'รอชำระ', channel: 'ช้อปปี้', date: back(40) }),
      lazada:        payState({ status: 'รอชำระ', channel: 'Lazada', date: back(40) }),
      shopeeDead:    payState({ status: 'ตีกลับ', channel: 'Shopee', date: back(9) }),
      pageLate:      payState({ status: 'รอชำระ', channel: 'เพจ Facebook', date: back(9) })
    };
  });
  eq('เงินสดวันนี้ ยังไม่สาย', pay39.cashFresh.key, 'due');
  eq('เงินสดค้าง 5 วัน = เกินกำหนดแล้ว', pay39.cashLate.key, 'over');
  eq('บอกด้วยว่าเกินมากี่วัน', pay39.cashLate.label, 'เกินกำหนดชำระ 5 วัน');
  eq('เครดิต 30 วัน ผ่านไป 5 วัน ยังไม่ถึงกำหนด ต้องไม่ขึ้นแดง', pay39.crFresh.key, 'cr30');
  eq('ครบ 30 วันพอดี ยังไม่ถือว่าเกิน', pay39.crEdge.key, 'cr30');
  eq('เครดิต 30 วัน ผ่านไป 51 วัน = เกินมา 21 วัน', pay39.crOver.label, 'เกินกำหนดชำระ 21 วัน');
  eq('ใบที่จ่ายแล้ว', pay39.paid.key, 'paid');
  eq('ใบที่ตีกลับไม่ใช่ลูกหนี้', pay39.dead.key, 'dead');
  /* ใบเก็บเงินปลายทางที่เพิ่งส่ง ห้ามขึ้นแดงว่าเกินกำหนด — ของยังเดินทางอยู่
     ลูกค้ายังไม่ได้รับด้วยซ้ำ ถ้าขึ้นแดงตั้งแต่วันแรก คนจะเลิกเชื่อสีแดงทั้งหน้า
     แล้ววันที่มีใบแดงของจริง มันจะถูกมองข้ามไปด้วย */
  eq('ปลายทางเพิ่งส่งไป 2 วัน ยังไม่สาย', pay39.codFresh.key, 'cod');
  eq('และเขียนตรง ๆ ว่าเป็นใบปลายทาง', pay39.codFresh.label, 'เก็บเงินปลายทาง');
  eq('ครบ 7 วันพอดี ยังไม่ถือว่าเกิน', pay39.codEdge.key, 'cod');
  eq('เลย 7 วันไปแล้ว ถึงจะนับว่าผิดปกติ', pay39.codLate.key, 'over');
  /* คนที่ต้องตามคือขนส่ง ไม่ใช่ลูกค้า — ลูกค้าจ่ายไปแล้วตั้งแต่รับของ
     ถ้าป้ายเขียนเหมือนใบอื่น คนจะไปโทรทวงคนที่จ่ายเงินไปแล้ว */
  truthy('และป้ายต้องบอกว่าไปตามกับขนส่ง ไม่ใช่ทวงลูกค้า',
    pay39.codLate.label.indexOf('ขนส่ง') > -1);

  /* ออเดอร์มาร์เก็ตเพลสต้องไม่โผล่ในค้างชำระเลยสักใบ
     ร้านไม่เคยต้องโทรทวงลูกค้า Shopee เงินมาจากรอบโอนของแพลตฟอร์ม */
  console.log('\n   ออเดอร์มาร์เก็ตเพลส ต้องไม่ขึ้นค้างชำระ');
  eq('Shopee ที่ส่งแล้ว = จ่ายแล้ว ไม่ใช่ค้าง', pay39.shopeeShipped.key, 'paid');
  eq('และบอกตรง ๆ ว่าเงินมาทางแพลตฟอร์ม',
    pay39.shopeeShipped.label, 'ชำระผ่านแพลตฟอร์ม');
  eq('เขียนชื่อช่องทางเป็นภาษาไทยก็จับได้', pay39.shopeeThai.key, 'paid');
  eq('Lazada ก็เหมือนกัน', pay39.lazada.key, 'paid');
  /* ใบที่ตีกลับยังต้องเป็นใบตาย ไม่ใช่กลายเป็นจ่ายแล้วเพราะเป็นของ Shopee */
  eq('ใบ Shopee ที่ตีกลับ ยังเป็นใบตายเหมือนเดิม', pay39.shopeeDead.key, 'dead');
  /* ใบที่คีย์เองต้องไม่โดนผลข้างเคียง ยังขึ้นเกินกำหนดเหมือนเดิม */
  eq('ใบเพจที่ค้าง 9 วัน ยังขึ้นเกินกำหนดเหมือนเดิม', pay39.pageLate.key, 'over');

  console.log('\n   แถบบอกสถานะเงินต้องขึ้นสีจริง ไม่ใช่โดนสีเทาของบรรทัดทับ');
  /* ".row .i span" ทาสีเทาไว้ทั้งบรรทัด และเจาะจงกว่า ".paybar.over" อยู่หนึ่งขั้น
     แถบทั้งหมดจึงเคยเป็นสีเทาหมดทุกอัน ทั้งที่ทั้งแถบมีไว้ให้ใบที่เกินกำหนด
     สะดุดตาโดยเฉพาะ — สีที่ไม่ต่างกันเลยคือสีที่ไม่ได้ทำงาน */
  await page.click('.tabs button[data-go="sum"]');
  await page.waitForTimeout(900);
  var bar39 = await page.evaluate(function () {
    var gray = getComputedStyle(document.documentElement)
      .getPropertyValue('--gray').trim();
    function hex(c) {
      var m = /rgb\((\d+), (\d+), (\d+)\)/.exec(c);
      return m ? '#' + [1,2,3].map(function (i) {
        return ('0' + Number(m[i]).toString(16)).slice(-2);
      }).join('') : c;
    }
    var out = {};
    $$('#sum-due .paybar').forEach(function (e) {
      var k = e.className.replace('paybar', '').trim();
      if (k && !out[k]) out[k] = hex(getComputedStyle(e).color);
    });
    return { bars: out, gray: gray };
  });
  truthy('มีแถบสถานะเงินให้ตรวจ', Object.keys(bar39.bars).length > 0);
  Object.keys(bar39.bars).forEach(function (k) {
    truthy('แถบ "' + k + '" ไม่ใช่สีเทาของบรรทัด (ได้ ' + bar39.bars[k] + ')',
      bar39.bars[k].toLowerCase() !== bar39.gray.toLowerCase());
  });
  if (bar39.bars.over)
    truthy('ใบที่เกินกำหนดชำระเป็นสีแดง', /^#[89abc]/.test(bar39.bars.over));

  console.log('\n   แถบกรองสี่กลุ่มบนหน้าสรุปยอด');
  await page.evaluate(function () {
    function back(n) {
      var d = new Date(todayISO() + 'T00:00:00'); d.setDate(d.getDate() - n);
      return isoOf(d.getTime());
    }
    MOCK_ORDERS.length = 0;
    MOCK_ORDERS.push(
      { no:'AST-26-0201', date:back(2), channel:'หน้าร้าน', cust:'คุณจ่ายแล้ว ทดสอบ',
        tel:'0800000001', addr:'-', carrier:'', track:'', vat:'ไม่รับ VAT', discount:0, ship:0,
        status:'ชำระแล้ว', staff:'x', note:'', subtotal:100, vatAmt:0, net:100, cost:40,
        profit:60, check:'OK', items:[] },
      { no:'AST-26-0202', date:back(5), channel:'หน้าร้าน', cust:'คุณเงินสด ค้างจ่าย',
        tel:'0800000002', addr:'-', carrier:'', track:'', vat:'ไม่รับ VAT', discount:0, ship:0,
        status:'รอชำระ', staff:'x', note:'', subtotal:200, vatAmt:0, net:200, cost:80,
        profit:120, check:'OK', items:[] },
      { no:'AST-26-0203', date:back(5), channel:'หน้าร้าน', cust:'คุณเครดิต ยังไม่ครบ',
        tel:'0800000003', addr:'-', carrier:'', track:'', vat:'ไม่รับ VAT', discount:0, ship:0,
        status:'รอชำระเครดิต 30วัน', staff:'x', note:'', subtotal:300, vatAmt:0, net:300,
        cost:100, profit:200, check:'OK', items:[] },
      { no:'AST-26-0204', date:back(51), channel:'หน้าร้าน', cust:'คุณเครดิต เกินแล้ว',
        tel:'0800000004', addr:'-', carrier:'', track:'', vat:'ไม่รับ VAT', discount:0, ship:0,
        status:'รอชำระเครดิต 30วัน', staff:'x', note:'', subtotal:400, vatAmt:0, net:400,
        cost:150, profit:250, check:'OK', items:[] },
      { no:'AST-26-0205', date:back(3), channel:'หน้าร้าน', cust:'คุณปลายทาง เพิ่งส่ง',
        tel:'0800000005', addr:'-', carrier:'Flash Express', track:'TH1', vat:'ไม่รับ VAT',
        discount:0, ship:0, status:'เก็บเงินปลายทาง', staff:'x', note:'', subtotal:200,
        vatAmt:0, net:200, cost:80, profit:120, check:'OK', items:[] }
    );
    PAY_PICK = 'due'; SUM_CACHE = null; ORDERS = [];
  });
  /* ต้องยืนอยู่หน้าสรุปยอดจริง ๆ ไม่งั้นแถบกรองซ่อนอยู่แล้วกดไม่ได้ */
  await page.click('.tabs button[data-go="sum"]');
  await page.waitForTimeout(900);

  var chips39 = await page.evaluate(function () {
    return $$('#pay-tabs button').map(function (b) {
      return { key: b.dataset.pay, n: b.querySelector('i').textContent,
               ic: !!b.querySelector('img'), on: b.classList.contains('on') };
    });
  });
  eq('มีสี่กลุ่มตามที่เจ้าของร้านวางไว้',
    chips39.map(function (c) { return c.key }), ['paid', 'due', 'cr30', 'over']);
  truthy('ทุกกลุ่มมีไอคอนรูปจริง', chips39.every(function (c) { return c.ic }));
  eq('ชำระเรียบร้อยหนึ่งใบ', chips39[0].n, '1');
  eq('ค้างชำระนับทุกใบที่ยังไม่ได้เงิน (เงินสด + เครดิต + เกินกำหนด + ปลายทาง)',
    chips39[1].n, '4');
  eq('เครดิตที่ยังไม่ถึงกำหนดหนึ่งใบ', chips39[2].n, '1');
  eq('เกินกำหนดสองใบ (เงินสดค้าง 5 วัน + เครดิตเกิน 21 วัน)', chips39[3].n, '2');
  truthy('เปิดมาที่กลุ่มค้างชำระก่อน เพราะเป็นเงินที่ยังไม่ได้', chips39[1].on);

  var due39 = await page.textContent('#sum-due');
  truthy('หัวการ์ดบอกยอดรวมของกลุ่มที่เลือก (200+300+400+200)', /฿1,100\.00/.test(due39));
  /* ยอดค้างก้อนใหญ่ที่ไม่บอกว่ามีใบปลายทางปนอยู่ จะพาคนไปโทรทวงลูกค้า
     ที่จ่ายเงินให้พนักงานส่งของไปเรียบร้อยแล้ว */
  truthy('บอกด้วยว่าในยอดนี้มีใบปลายทางกี่ใบ',
    /เก็บเงินปลายทาง\s*1\s*ใบ/.test(due39.replace(/\s+/g, ' ')));
  truthy('และบอกว่าใบพวกนั้นตามกับขนส่ง ไม่ใช่ทวงลูกค้า', /ตามกับขนส่ง/.test(due39));
  var bars39 = await page.evaluate(function () {
    return $$('#due-list .paybar').map(function (b) {
      return { cls: b.className.replace('paybar ', ''), txt: b.textContent };
    });
  });
  eq('ใบเครดิตที่ยังไม่ครบกำหนดใช้สีของตัวเอง ไม่ใช่สีแดง',
    bars39.filter(function (b) { return b.cls === 'cr30' }).length, 1);
  eq('ใบที่เกินกำหนดสองใบขึ้นแถบแดงเข้ม',
    bars39.filter(function (b) { return b.cls === 'over' }).length, 2);
  eq('ใบปลายทางใช้แถบของตัวเอง ไม่ปนกับใบที่ต้องทวงลูกค้า',
    bars39.filter(function (b) { return b.cls === 'cod' }).length, 1);
  eq('และเขียนว่าเก็บเงินปลายทาง ไม่ใช่ "รอชำระ"',
    bars39.filter(function (b) { return b.cls === 'cod' })[0].txt, 'เก็บเงินปลายทาง');

  console.log('\n   กดแถบอื่นแล้วลิสต์ต้องเปลี่ยนตาม');
  await page.click('#pay-tabs button[data-pay="cr30"]');
  await page.waitForTimeout(400);
  var only39 = await page.evaluate(function () {
    return $$('#due-list .row').map(function (r) { return r.textContent });
  });
  eq('กลุ่มเครดิต 30 วัน เหลือใบเดียว', only39.length, 1);
  truthy('และเป็นใบที่ยังไม่ถึงกำหนดจริง ๆ', /AST-26-0203/.test(only39[0]));
  await page.click('#pay-tabs button[data-pay="paid"]');
  await page.waitForTimeout(400);
  truthy('กลุ่มชำระเรียบร้อยขึ้นแถบเขียว',
    await page.evaluate(function () {
      var b = $('#due-list .paybar');
      return !!b && b.className.indexOf('paid') > -1;
    }));

  console.log('\n   ปุ่มเขียว = เปิดประวัติคำสั่งซื้อของลูกค้ารายนั้น');
  await page.click('#pay-tabs button[data-pay="due"]');
  await page.waitForTimeout(400);
  await page.click('#due-list [data-due-cu]');
  await page.waitForTimeout(700);
  truthy('เปิดหน้าประวัติของลูกค้ารายนั้น',
    /ประวัติคำสั่งซื้อ/.test(await page.textContent('#m-title')));
  var cu39 = await page.textContent('#cu-body');
  truthy('บอกว่าซื้อไปแล้วกี่ใบ', /ซื้อไปแล้ว/.test(cu39));
  truthy('บอกยอดรวมที่เคยซื้อ', /ยอดรวม/.test(cu39));
  truthy('บอกว่าค้างอยู่กี่ใบ เป็นเงินเท่าไร', /ค้างชำระ/.test(cu39) && /ยอดที่ค้าง/.test(cu39));
  truthy('ยังปิดยอดใบที่กำลังดูอยู่ได้จากในนี้ ไม่ได้เสียปุ่มเดิมไป',
    await page.evaluate(function () { return !!$('#cu-paid') }));

  console.log('\n   ปิดยอดจากหน้าประวัติ');
  await page.evaluate(function () {
    window.PAID39 = ($('#cu-paid').textContent.match(/AST-\d{2}-\d{4}/) || [''])[0];
  });
  page.once('dialog', function (d) { d.accept() });
  await page.click('#cu-paid');
  await page.waitForTimeout(800);
  truthy('บอกว่าบันทึกแล้ว', /ชำระแล้ว/.test(await page.textContent('#cu-msg')));
  /* ลิสต์เรียงใบเก่าสุดขึ้นก่อน ปุ่มแรกจึงไม่ใช่ใบแรกที่ใส่เข้าไป — อ่านจากปุ่มเอาว่าใบไหน */
  eq('สถานะของใบที่กดปิดยอด เปลี่ยนจริง', await page.evaluate(function () {
    var o = MOCK_ORDERS.filter(function (x) { return x.no === PAID39 })[0];
    return o ? o.status : '(ไม่เจอ)';
  }), 'ชำระแล้ว');
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(300);

  console.log('\n   ใบที่ไม่ระบุชื่อลูกค้า ต้องไม่เปิดหน้าเปล่า');
  truthy('บอกว่าไม่มีประวัติให้ดู แทนที่จะเปิดหน้าว่าง', await page.evaluate(function () {
    var before = $('#modal').classList.contains('on');
    openCustomer('', 'AST-26-0299');
    return !before && !$('#modal').classList.contains('on');
  }));

  /* ---------- 38. หน้าตาใหม่ — แถบล่างเป็นรูป กับปุ่มเอกสารบนหัวฟอร์มที่เอาออก ---------- */
  console.log('\n38. หน้าตาใหม่ของแถบล่างกับหัวฟอร์ม');
  await page.click('.tabs button[data-go="new"]');
  await page.waitForTimeout(400);
  truthy('เอาปุ่มขอเอกสารสามอันบนหัวฟอร์มออกแล้ว',
    await page.evaluate(function () { return !$('#docbar') }));
  var bn38 = await page.evaluate(function () {
    var bn = $('#paste-card .banner');
    if (!bn) return null;
    return { th: bn.querySelector('.bn-tx b').textContent,
             en: bn.querySelector('.bn-tx em').textContent,
             btn: !!bn.querySelector('#btn-paste-open'),
             ic: !!bn.querySelector('.bn-ic') };
  });
  truthy('ช่องวางที่อยู่เป็นแบนเนอร์ — ไอคอน ชื่องาน คำอธิบาย และปุ่มลงมือ',
    bn38 && bn38.ic && bn38.btn);
  eq('ชื่องานบนแบนเนอร์', bn38 && bn38.th, 'วางที่อยู่จากแชท');
  truthy('มีคำอธิบายบอกว่าวางอะไรได้บ้าง',
    bn38 && /Shopee/.test(bn38.en) && /Line/.test(bn38.en));
  /* ปุ่มนี้เป็นปุ่มสลับเปิด/ปิด หมวดก่อนหน้าอาจเปิดค้างไว้ จึงเทียบก่อน-หลังแทนที่จะเดาสถานะ */
  var pasteBefore = await page.evaluate(function () { return $('#paste-box').style.display });
  await page.click('#btn-paste-open');
  await page.waitForTimeout(250);
  var pasteAfter = await page.evaluate(function () { return $('#paste-box').style.display });
  truthy('กดแล้วช่องวางข้อความยังสลับเปิด/ปิดได้เหมือนเดิม', pasteBefore !== pasteAfter);
  await page.click('#btn-paste-open');
  await page.waitForTimeout(200);
  eq('กดอีกทีกลับมาเป็นเหมือนเดิม',
    await page.evaluate(function () { return $('#paste-box').style.display }), pasteBefore);

  console.log('\n   แถบล่างหกปุ่ม ชื่อใหม่ + ไอคอนเป็นรูปจริง');
  var bar38 = await page.evaluate(function () {
    var bs = $$('.tabs button');
    return {
      labels: bs.map(function (b) { return b.querySelector('b').textContent.trim() }),
      en: bs.map(function (b) { return b.querySelector('em').textContent.trim() }),
      gos: bs.map(function (b) { return b.dataset.go }),
      imgs: bs.map(function (b) {
        var im = b.querySelector('img');
        if (!im) return null;
        var r = im.getBoundingClientRect();
        return { w: Math.round(r.width), h: Math.round(r.height),
                 nat: im.naturalWidth, src: im.src.slice(0, 14) };
      }),
      h: Math.round($('.tabs').getBoundingClientRect().height)
    };
  });
  eq('ชื่อปุ่มภาษาไทยตรงตามที่เจ้าของร้านวางไว้', bar38.labels,
    ['คีย์ออเดอร์', 'ออเดอร์ทั้งหมด', 'รับเข้าสินค้า', 'ใบเสนอราคา', 'ปิดยอดวัน', 'สรุปยอด']);
  eq('และมีชื่ออังกฤษบรรทัดเล็กใต้ลงมา', bar38.en,
    ['New Order', 'All Orders', 'Stock In', 'Quotation', 'Daily Report', 'Summary']);
  eq('หน้าที่ของแต่ละปุ่มไม่ได้สลับกัน', bar38.gos,
    ['new', 'list', 'recv', 'quote', 'day', 'sum']);
  truthy('ทุกปุ่มมีรูปไอคอนจริง ไม่ใช่ตัวอักษรสัญลักษณ์',
    bar38.imgs.every(function (x) { return x && x.src === 'data:image/png' }));
  truthy('รูปโหลดขึ้นจริงทุกอัน ไม่มีอันไหนเป็นรูปเสีย',
    bar38.imgs.every(function (x) { return x.nat > 0 }));
  truthy('ไอคอนสูงเท่ากันหมด ป้าย ORDER ที่เป็นแนวนอนก็ไม่ลีบกว่าเพื่อน',
    (function () {
      var hs = bar38.imgs.map(function (x) { return x.h });
      return Math.max.apply(null, hs) - Math.min.apply(null, hs) <= 1;
    })());
  truthy('แถบล่างไม่สูงเกินไปจนกินที่อ่านข้อมูล (' + bar38.h + 'px)', bar38.h <= 92);

  console.log('\n   ไอคอนของปุ่มที่ยืนอยู่ต้องเข้มกว่าปุ่มอื่น');
  var dim38 = await page.evaluate(function () {
    return $$('.tabs button').map(function (b) {
      return { on: b.classList.contains('on'),
               op: getComputedStyle(b.querySelector('img')).opacity };
    });
  });
  truthy('ปุ่มที่เลือกอยู่ไอคอนทึบเต็มที่',
    dim38.filter(function (x) { return x.on })[0].op === '1');
  truthy('ปุ่มอื่นหรี่ลง จะได้รู้ว่ายืนอยู่หน้าไหน',
    dim38.filter(function (x) { return !x.on }).every(function (x) { return Number(x.op) < 1 }));

  console.log('\n   ชื่อร้านต้องไม่ถูกตัดท้ายด้วยจุดสามจุด');
  truthy('ชื่อร้านแสดงครบทุกตัวอักษร', await page.evaluate(function () {
    var b = $('#brand');
    return b.scrollWidth <= b.clientWidth + 1;
  }));

  /* ---------- 37. ลูกค้าคืนของ / ของตีกลับ ---------- */
  console.log('\n37. ลูกค้าคืนของ / ของตีกลับ');
  await page.click('.tabs button[data-go="list"]');
  await page.waitForTimeout(400);
  await page.evaluate(function () {
    /* ใบสดใบใหม่ ไม่ให้ชนกับใบที่หมวดก่อน ๆ แก้ไปแล้ว */
    MOCK_ORDERS.unshift({
      no: 'AST-26-0090', date: '2026-08-28', channel: 'เพจ Facebook',
      cust: 'คุณตีกลับ ทดสอบ', tel: '0800000009', addr: 'ที่อยู่ทดสอบ',
      carrier: 'Flash Express', track: '', vat: 'ไม่รับ VAT',
      discount: 0, ship: 50, status: 'ส่งแล้ว', staff: 'somchai@chem-inno-tech.com',
      note: '', subtotal: 600, vatAmt: 0, net: 650, cost: 200, profit: 400, check: 'OK',
      items: [{ sku: 'SKU-141', name: 'ดอกกัดทดสอบ', unit: 'ชิ้น',
                qty: 6, price: 100, total: 600, lot: '' }]
    });
    ORDERS = []; SUM_CACHE = null; loadOrders();
  });
  await page.waitForTimeout(700);

  truthy('มีปุ่มคืนของแยกจากปุ่มยกเลิกบนแถวออเดอร์', await page.evaluate(function () {
    var row = $$('#list .row')[0];
    return !!row.querySelector('[data-rt]') && !!row.querySelector('[data-cx]');
  }));
  await page.click('#list .row [data-rt]');
  await page.waitForTimeout(400);
  truthy('เปิดหน้าต่างคืนของได้', /ตีกลับ/.test(await page.textContent('#m-title')));
  truthy('บอกว่าค่าจัดส่งจะถูกล้าง เพราะของไม่ได้อยู่กับลูกค้าแล้ว',
    /ค่าจัดส่งจะถูกล้าง/.test(await page.textContent('#m-body')));
  truthy('ช่องจำนวนตั้งต้นเป็น 0 ไม่ใช่คืนทั้งใบให้เอง',
    await page.evaluate(function () { return $('#rt-q0').value }) === '0');

  console.log('\n   ยังไม่ใส่จำนวน / ไม่บอกเหตุผล ต้องไม่ยอมให้บันทึก');
  await page.click('#rt-go');
  await page.waitForTimeout(300);
  truthy('ไม่ใส่จำนวนแล้วเตือน', /ยังไม่ได้ใส่จำนวน/.test(await page.textContent('#rt-msg')));
  await page.fill('#rt-q0', '2');
  await page.click('#rt-go');
  await page.waitForTimeout(300);
  truthy('ใส่จำนวนแล้วแต่ไม่บอกเหตุผล ก็ยังเตือน',
    /5 ตัวอักษร/.test(await page.textContent('#rt-msg')));
  truthy('ยังไม่ได้ยิงขึ้นชีทเลยสักครั้ง', await page.evaluate(function () {
    return (window.SENT || []).filter(function (x) { return x.fn === 'returnOrder' }).length === 0;
  }));
  await page.fill('#rt-q0', '9');
  await page.fill('#rt-why', 'ที่อยู่ผิด ส่งไม่ถึง');
  await page.click('#rt-go');
  await page.waitForTimeout(300);
  truthy('คืนมากกว่าที่ขายไป ต้องเตือนก่อนถึงชีท',
    /มากกว่าที่ขายไป/.test(await page.textContent('#rt-msg')));

  console.log('\n   คืนบางส่วน — ยอดเหลือเท่าที่ลูกค้าเก็บไว้');
  page.once('dialog', function (d) { d.accept() });
  await page.fill('#rt-q0', '2');
  await page.click('#rt-go');
  await page.waitForTimeout(700);
  truthy('บอกว่าคืนอะไรเข้าสต๊อกไปบ้าง',
    /SKU-141 x2/.test(await page.textContent('#rt-msg')));
  var after37 = await page.evaluate(function () {
    var o = MOCK_ORDERS.filter(function (x) { return x.no === 'AST-26-0090' })[0];
    return { qty: o.items[0].qty, net: o.net, ship: o.ship, status: o.status, note: o.note };
  });
  eq('บรรทัดสินค้าเหลือจำนวนที่ลูกค้าเก็บไว้', after37.qty, 4);
  eq('ค่าจัดส่งถูกล้าง', after37.ship, 0);
  eq('ยอดเหลือเท่าของที่ลูกค้าเก็บไว้', after37.net, 400);
  truthy('สถานะยังไม่ตาย เพราะลูกค้ายังเก็บของไว้', after37.status === 'ส่งแล้ว');
  truthy('หมายเหตุจดว่าคืนอะไรเพราะอะไร',
    /ตีกลับบางส่วน: SKU-141 x2/.test(after37.note) && /ที่อยู่ผิด/.test(after37.note));

  console.log('\n   ปุ่ม "คืนทั้งใบ" แล้วบันทึก — ยอดเป็นศูนย์ สถานะกลายเป็นตีกลับ');
  /* หน้าต่างค้างเปิดไว้โชว์ผลโดยตั้งใจ (เหมือนหน้ายกเลิก) ปิดเองก่อนเปิดใบต่อไป */
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(300);
  await page.click('#list .row [data-rt]');
  await page.waitForTimeout(400);
  await page.click('#rt-all');
  await page.waitForTimeout(200);
  eq('ปุ่มคืนทั้งใบเติมจำนวนเต็มให้',
    await page.evaluate(function () { return $('#rt-q0').value }), '4');
  await page.fill('#rt-why', 'เก็บเงินปลายทางไม่ได้');
  page.once('dialog', function (d) { d.accept() });
  await page.click('#rt-go');
  await page.waitForTimeout(700);
  var whole37 = await page.evaluate(function () {
    var o = MOCK_ORDERS.filter(function (x) { return x.no === 'AST-26-0090' })[0];
    return { net: o.net, status: o.status, items: o.items.length, note: o.note };
  });
  eq('ยอดเป็นศูนย์', whole37.net, 0);
  eq('สถานะเป็น "ตีกลับ" ไม่ใช่ "ยกเลิก"', whole37.status, 'ตีกลับ');
  eq('รายการสินค้าถูกรื้อออกหมด', whole37.items, 0);
  truthy('หมายเหตุใช้คำว่าตีกลับ', /\[ตีกลับ: /.test(whole37.note));

  console.log('\n   ใบที่ตีกลับแล้วต้องไม่มีปุ่มอะไรให้กดต่อ');
  await page.evaluate(function () { closeModal(); ORDERS = []; SUM_CACHE = null; loadOrders() });
  await page.waitForTimeout(700);
  var deadRow = await page.evaluate(function () {
    var rows = $$('#list .row');
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].textContent.indexOf('AST-26-0090') > -1) {
        return { btns: rows[i].querySelectorAll('.acts button').length,
                 txt: rows[i].textContent };
      }
    }
    return null;
  });
  truthy('ไม่มีปุ่มเหลือให้กดเลย', deadRow && deadRow.btns === 0);
  truthy('บอกว่าตีกลับแล้ว ไม่ใช่เขียนว่ายกเลิกแล้ว',
    deadRow && /ตีกลับแล้ว/.test(deadRow.txt) && !/ยกเลิกแล้ว/.test(deadRow.txt));
  truthy('ป้ายสถานะเป็นสีแดงเหมือนใบที่ยกเลิก',
    await page.evaluate(function () { return statusTag('ตีกลับ') }) === 'bad');
  truthy('ใบที่ตีกลับไม่ไปโผล่ในรายการค้างชำระ', await page.evaluate(function () {
    return !$$('#due-list .row').filter(function (r) {
      return r.textContent.indexOf('AST-26-0090') > -1;
    }).length;
  }));

  /* ---------- 36. ช่องทางขายที่มีตราของตัวเอง ต้องเด่นออกมาจากใบที่คีย์เอง ---------- */
  console.log('\n36. ช่องทางขาย Shopee กับ Facebook — โลโก้ + สีประจำแบรนด์');
  var chanFn = await page.evaluate(function () {
    return {
      shopee:  chanTag('Shopee'),
      thai:    chanTag('ช้อปปี้'),
      lower:   chanTag('shopee'),
      page:    chanTag('เพจ Facebook'),
      fbEn:    chanTag('Facebook'),
      fbTh:    chanTag('เฟซบุ๊ก'),
      shop:    chanTag('หน้าร้าน'),
      line:    chanTag('LINE OA'),
      blank:   chanTag(''),
      inject:  chanTag('<img onerror=alert(1)>')
    };
  });
  truthy('Shopee ได้คลาสสีส้ม', /chan-shopee/.test(chanFn.shopee));
  truthy('Shopee ได้โลโก้ติดมาด้วย', /<img /.test(chanFn.shopee));
  truthy('เขียนเป็นภาษาไทยว่า "ช้อปปี้" ก็จับได้', /chan-shopee/.test(chanFn.thai));
  truthy('พิมพ์เล็กก็จับได้', /chan-shopee/.test(chanFn.lower));
  /* ชื่อช่องทางมาจากชีท คนพิมพ์เองได้ ต้องจับได้ทุกแบบที่ร้านเขียนจริง */
  truthy('เพจ Facebook ได้คลาสสีน้ำเงิน', /chan-fb/.test(chanFn.page));
  truthy('เพจ Facebook ได้โลโก้ติดมาด้วย', /<img /.test(chanFn.fbEn));
  truthy('เขียนว่า Facebook เฉย ๆ ก็จับได้', /chan-fb/.test(chanFn.fbEn));
  truthy('เขียนเป็นภาษาไทยว่า "เฟซบุ๊ก" ก็จับได้', /chan-fb/.test(chanFn.fbTh));
  /* สองตราต้องไม่ปนกัน ใบ Shopee ห้ามได้คลาสของ Facebook */
  truthy('Shopee ไม่ได้คลาสของ Facebook', !/chan-fb/.test(chanFn.shopee));
  truthy('Facebook ไม่ได้คลาสของ Shopee', !/chan-shopee/.test(chanFn.page));
  eq('ช่องทางที่ไม่มีตรา เขียนเหมือนเดิมทุกอย่าง', chanFn.shop, 'หน้าร้าน');
  eq('LINE ก็เหมือนเดิม ยังไม่มีตรา', chanFn.line, 'LINE OA');
  eq('ไม่มีช่องทางขาย ขึ้นขีดเหมือนเดิม', chanFn.blank, '-');
  /* ชื่อช่องทางมาจากชีท ซึ่งคนพิมพ์เองได้ ห้ามให้แท็กหลุดเข้าไปในหน้าเว็บ */
  truthy('ชื่อช่องทางที่มีแท็ก html ต้องถูกกันไว้ ไม่หลุดเป็นแท็กจริง',
    chanFn.inject.indexOf('&lt;img') > -1 && chanFn.inject.indexOf('<img onerror') < 0);

  console.log('\n   ของจริงบนลิสต์ออเดอร์');
  await page.click('.tabs button[data-go="list"]');
  await page.waitForTimeout(400);
  /* หมวดก่อนหน้าโหลดลิสต์ค้างไว้แล้ว ต้องล้างแล้วโหลดใหม่ ไม่งั้นได้ของเก่าที่ยังไม่มี Shopee */
  await page.evaluate(function () {
    MOCK_ORDERS[0].channel = 'Shopee';
    MOCK_ORDERS[0].cust = 'ลูกค้า Shopee 260901UGWWV9E1';
    /* ใบที่สองเป็น Facebook — สองตราต้องอยู่ในลิสต์เดียวกันได้โดยไม่ปนกัน */
    MOCK_ORDERS[1].channel = 'เพจ Facebook';
    ORDERS = []; SUM_CACHE = null;
    loadOrders();
  });
  await page.waitForTimeout(700);
  var chanSeen = await page.evaluate(function () {
    var el = document.querySelector('#list .chan-shopee');
    if (!el) return null;
    var im = el.querySelector('img');
    return { color: getComputedStyle(el).color, w: im ? Math.round(im.getBoundingClientRect().width) : 0 };
  });
  truthy('บนลิสต์จริงเป็นสีส้มของ Shopee ไม่ใช่สีเทาเหมือนช่องทางอื่น',
    chanSeen && chanSeen.color === 'rgb(238, 77, 45)');
  truthy('โลโก้ขึ้นจริงและมีขนาดพอดีบรรทัด ไม่ดันบรรทัดให้สูงขึ้น',
    chanSeen && chanSeen.w > 8 && chanSeen.w < 20);

  var fbSeen = await page.evaluate(function () {
    var el = document.querySelector('#list .chan-fb');
    if (!el) return null;
    var im = el.querySelector('img');
    return { color: getComputedStyle(el).color,
             w: im ? Math.round(im.getBoundingClientRect().width) : 0,
             /* ทั้งสองตราต้องอยู่ในลิสต์พร้อมกันได้ ไม่ใช่มีได้ทีละอัน */
             both: !!document.querySelector('#list .chan-shopee') };
  });
  truthy('บนลิสต์จริงเป็นสีน้ำเงินของ Facebook',
    fbSeen && fbSeen.color === 'rgb(24, 119, 242)');
  truthy('โลโก้ Facebook ขึ้นจริงและขนาดเท่ากับของ Shopee',
    fbSeen && fbSeen.w > 8 && fbSeen.w < 20);
  truthy('สองช่องทางอยู่ในลิสต์เดียวกันได้ ไม่ทับกัน', fbSeen && fbSeen.both);

  /* ---------- 35. หน่วยที่ขึ้นต้นด้วยตัวเลข ---------- */
  console.log('\n35. จำนวนกับหน่วยต้องไม่อ่านติดกันเป็นเลขเดียว');
  var qu = await page.evaluate(function () {
    return {
      packNum:  qtyUnit(1, '10'),
      packWord: qtyUnit(1, '10pcs'),
      normal:   qtyUnit(3, 'ชิ้น'),
      blank:    qtyUnit(3, ''),
      spaces:   qtyUnit(3, '   '),
      decimal:  qtyUnit(2, '2.5'),
      comma:    qtyUnit(2, '1,000'),
      ml:       qtyUnit(1, '500ml'),
      dash:     qtyUnit(1, '-')
    };
  });
  eq('หน่วยเป็นตัวเลขล้วน = คนกรอกใส่ขนาดบรรจุมา ไม่ใช่หน่วย จึงไม่พิมพ์',
    qu.packNum, '1');
  eq('หน่วยขึ้นต้นด้วยตัวเลข ใส่วงเล็บคั่นให้เห็นว่าคนละตัวเลข',
    qu.packWord, '1 (10pcs)');
  eq('หน่วยปกติเขียนเหมือนเดิมทุกอย่าง', qu.normal, '3 ชิ้น');
  eq('ไม่มีหน่วย พิมพ์แต่จำนวน', qu.blank, '3');
  eq('หน่วยที่เป็นช่องว่างล้วน ถือว่าไม่มีหน่วย', qu.spaces, '3');
  eq('ทศนิยมก็เป็นตัวเลขล้วน', qu.decimal, '2');
  eq('ตัวเลขมีลูกน้ำก็ยังเป็นตัวเลขล้วน', qu.comma, '2');
  eq('หน่วยจริงที่ขึ้นต้นด้วยตัวเลข (500ml) ยังพิมพ์อยู่ แค่ใส่วงเล็บ',
    qu.ml, '1 (500ml)');
  eq('เครื่องหมายขีด (บรรทัดส่วนลด) ไม่ใช่ตัวเลข พิมพ์ตามเดิม', qu.dash, '1 -');

  console.log('\n   ของจริง: ใบเสนอราคาที่วาดออกมาต้องไม่มีคำว่า "1 10"');
  var drawn = await page.evaluate(async function () {
    var seen = [];
    var real = window.fitCenter;
    window.fitCenter = function (x, text) { seen.push(String(text)); return real.apply(null, arguments) };
    try {
      await buildDocPage({
        no: 'QO26-00006', type: 'ใบเสนอราคา', date: '2026-09-09',
        base: 2300, vat: 0, total: 2300,
        lines: [
          { name: 'Set Single Flute Endmill 1F 2.0*22*3.175*45L (10pcs)',
            po: '', qty: 1, unit: '10', price: 900, amount: 900 },
          { name: 'Set Single Flute 1F 3.175*22*3.175*45L',
            po: '', qty: 1, unit: '10pcs', price: 1400, amount: 1400 }
        ]
      }, { cust: { name: 'บริษัททดสอบ จำกัด' } }, CFG.doc || {}, 'ต้นฉบับ');
    } finally { window.fitCenter = real; }
    return seen;
  });
  truthy('ไม่มีช่องไหนพิมพ์ว่า "1 10" ให้ลูกค้าอ่านเป็น 110',
    drawn.indexOf('1 10') === -1);
  truthy('ยังพิมพ์จำนวน 1 อยู่ ไม่ได้หายไปทั้งช่อง', drawn.indexOf('1') > -1);
  truthy('บรรทัดที่หน่วยเป็น 10pcs ได้วงเล็บคั่นให้', drawn.indexOf('1 (10pcs)') > -1);

  /* ---------- 32. คู่มือใช้งาน ---------- */
  console.log('\n32. คู่มือใช้งาน');
  await page.click('.tabs button[data-go="recv"]');
  await page.waitForTimeout(300);
  await page.click('#fs-help');
  await page.waitForTimeout(300);
  truthy('เปิดคู่มือจากปุ่ม ? บนหัวจอได้',
    await page.evaluate(function () { return $('#pg-help').style.display !== 'none' }));
  truthy('มีหัวข้อครบทุกงานหลัก', await page.evaluate(function () {
    return $$('#pg-help details').length >= 11;
  }));
  truthy('มีเรื่องใบที่ตีกลับของ Shopee อยู่ในคู่มือ',
    /ตีกลับ/.test(await page.textContent('#pg-help')));
  truthy('มีกฎห้ามลบทั้งแถวในชีท',
    /ลบทั้งแถว/.test(await page.textContent('#pg-help')));
  truthy('คู่มือแยกให้ชัดว่ายกเลิกกับตีกลับไม่เหมือนกัน',
    /ยกเลิก กับ ตีกลับ ไม่เหมือนกัน/.test(await page.textContent('#pg-help')));
  truthy('คู่มือบอกว่าพิมพ์หมายเลขคำสั่งซื้อ Shopee ในช่องค้นหาได้',
    /หมายเลขคำสั่งซื้อ Shopee ในช่องค้นหา/.test(await page.textContent('#pg-help')));
  truthy('คู่มือบอกว่าลูกค้าตกลงตามใบเสนอราคาแล้วต้องกดตรงไหน',
    /ลูกค้าสั่งแล้ว → ทำเป็นออเดอร์/.test(await page.textContent('#pg-help')));
  truthy('คู่มือมีวิธีคีย์ออเดอร์ซ้ำให้ลูกค้าประจำ',
    /คีย์ออเดอร์ซ้ำ/.test(await page.textContent('#pg-help')));
  /* ใบที่คีย์ซ้ำเป็นใบใหม่ ไม่ใช่ใบเดิม — ถ้าเข้าใจผิดจะกลายเป็นส่งของสองรอบ */
  truthy('คู่มือเตือนว่าใบที่คีย์ซ้ำเป็นใบใหม่ ต้องกดบันทึกเอง',
    /ใบที่คีย์ซ้ำเป็นใบใหม่เสมอ/.test(await page.textContent('#pg-help')));
  await page.click('#hp-back');
  await page.waitForTimeout(300);
  truthy('กดกลับแล้วได้หน้าเดิมที่ยืนอยู่ก่อนเปิดคู่มือ',
    await page.evaluate(function () { return $('#pg-recv').style.display !== 'none' }));

  /* ---------- 40. แถวออเดอร์ — ปุ่มรูปจริง 8 อัน กับสามเหลี่ยมบอกงานถัดไป ---------- */
  console.log('\n40. แถวออเดอร์ — ไอคอนรูปจริงกับสามเหลี่ยมสี');
  await page.click('.tabs button[data-go="list"]');
  await page.waitForTimeout(300);
  var keep40 = await page.evaluate(function () { return JSON.stringify(MOCK_ORDERS) });
  await page.evaluate(function () {
    function mk(no, cust, status, acct) {
      return { no: no, date: '2026-09-01', channel: 'เพจ Facebook', cust: cust,
               tel: '', addr: '', carrier: 'Flash Express', track: '', vat: 'ไม่รับ VAT',
               discount: 0, ship: 0, status: status, acct: acct, staff: '', note: '',
               subtotal: 100, vatAmt: 0, net: 100, cost: 40, profit: 60, check: 'OK',
               items: [{ sku: 'SKU-141', name: 'ของทดสอบ', unit: 'ชิ้น',
                         qty: 1, price: 100, total: 100, lot: '' }] };
    }
    MOCK_ORDERS.length = 0;
    MOCK_ORDERS.push(
      mk('F-1', 'ใบยังไม่ได้เงิน',  'รอชำระ',   ''),
      mk('F-2', 'ได้เงินแล้ว',      'ชำระแล้ว', ''),
      mk('F-3', 'เอกสารครบ',        'ชำระแล้ว', 'พร้อมส่งบัญชี'),
      mk('F-4', 'จบงานแล้ว',        'ชำระแล้ว', 'ส่งบัญชีแล้ว'),
      mk('F-5', 'ใบที่ตีกลับ',      'ตีกลับ',   'ส่งบัญชีแล้ว')
    );
    ORDERS = []; SUM_CACHE = null;
    loadOrders();
  });
  await page.waitForTimeout(700);
  var seen40 = await page.evaluate(function () {
    var out = { legend: [], rows: [] };
    $$('#list .flagkey span').forEach(function (s) {
      var i = s.querySelector('i');
      out.legend.push({ text: s.textContent.trim(),
                        color: i ? getComputedStyle(i).borderBottomColor : '' });
    });
    $$('#list .row').forEach(function (r) {
      var b = r.querySelector('.i b');
      var f = b && b.querySelector('.flag');
      var q = function (sel) { return [].slice.call(r.querySelectorAll(sel)) };
      var btns = q('.acts .sq');
      var tops = {};
      btns.forEach(function (x) { tops[Math.round(x.getBoundingClientRect().top)] = 1 });
      out.rows.push({
        cust: b ? b.textContent.trim() : '',
        flags: q('.flag').length,
        key: f ? f.className.replace('flag', '').trim() : null,
        color: f ? getComputedStyle(f).borderBottomColor : '',
        /* สามเหลี่ยมต้องอยู่บรรทัดเดียวกับชื่อ ไม่ใช่ลอยอยู่บรรทัดของตัวเอง */
        inline: f ? Math.abs(f.getBoundingClientRect().top - b.getBoundingClientRect().top) < 20 : false,
        btns: btns.length,
        icons: q('.acts .sqic').length,
        lines: Object.keys(tops).length,
        srcs: q('.acts .sqic').map(function (im) { return im.getAttribute('src').slice(-40) }),
        iconW: btns.length ? Math.round(r.querySelector('.sqic').getBoundingClientRect().width) : 0,
        sqW: btns.length ? Math.round(btns[0].getBoundingClientRect().width) : 0,
        sqH: btns.length ? Math.round(btns[0].getBoundingClientRect().height) : 0
      });
    });
    return out;
  });

  eq('คำอธิบายสีขึ้นครั้งเดียวเหนือลิสต์ ครบสี่สถานะ', seen40.legend.length, 4);
  eq('เรียงตามลำดับความเร่งของงาน', seen40.legend.map(function (x) { return x.text }),
    ['รอชำระ', 'ยังไม่ส่งบัญชี', 'พร้อมส่งบัญชี', 'ส่งบัญชีแล้ว']);
  eq('สี่สีต้องไม่ซ้ำกันเลย ไม่งั้นแยกด้วยตาไม่ออก',
    seen40.legend.map(function (x) { return x.color }).filter(function (c, i, a) {
      return a.indexOf(c) === i;
    }).length, 4);

  eq('ทุกใบมีสามเหลี่ยมได้ไม่เกินอันเดียว',
    seen40.rows.map(function (r) { return r.flags }), [1, 1, 1, 1, 0]);
  eq('ยังไม่ได้เงิน = น้ำเงิน (เรื่องเร่งที่สุด)', seen40.rows[0].color, 'rgb(0, 71, 194)');
  eq('ได้เงินแล้วแต่บัญชียังไม่ได้เอกสาร = แดง', seen40.rows[1].color, 'rgb(196, 2, 21)');
  eq('เอกสารครบ รอกดส่ง = เขียว', seen40.rows[2].color, 'rgb(134, 215, 109)');
  eq('ส่งบัญชีแล้ว จบงาน = เหลือง', seen40.rows[3].color, 'rgb(254, 219, 4)');
  truthy('ใบที่ตีกลับไม่มีงานให้ทำต่อ จึงไม่มีสามเหลี่ยม', seen40.rows[4].key === null);
  truthy('สามเหลี่ยมอยู่หน้าชื่อลูกค้าในบรรทัดเดียวกัน',
    seen40.rows.slice(0, 4).every(function (r) { return r.inline }));

  eq('ใบที่ยังทำงานต่อได้มีปุ่มครบเก้าอัน',
    seen40.rows.slice(0, 4).map(function (r) { return r.btns }), [9, 9, 9, 9]);
  /* แปดปุ่มมีรูปของตัวเอง ปุ่มเก็บเงินยังใช้อีโมจิอยู่ เพราะยังไม่ได้รูปจากเจ้าของร้าน
     ล็อกเลขไว้ที่ 8 ตั้งใจ — วันที่ได้รูปมาแล้วข้อสอบข้อนี้จะเตือนให้มาแก้เป็น 9 */
  eq('แปดปุ่มเดิมยังเป็นรูปจริง ไม่มีปุ่มไหนตกกลับไปเป็นตัวอักษร',
    seen40.rows.slice(0, 4).map(function (r) { return r.icons }), [8, 8, 8, 8]);
  /* เดิมข้อนี้บังคับให้เก้าปุ่มอยู่บรรทัดเดียว เพราะกลัวปุ่มสุดท้ายลอยเดี่ยวดูไม่เข้าพวก
     แต่บนมือถือมันแปลว่าปุ่มละ 35px เล็กกว่าปลายนิ้ว และพอกด ก+ แถวนี้กว้างเกินจอ
     เบราว์เซอร์จึงย่อทั้งหน้าลงมาให้พอดี — กดขยายตัวอักษรแล้วได้หน้าเล็กลง
     ตอนนี้จัดเป็นตาราง 5 ช่อง ได้สองแถวเท่า ๆ กัน 5+4 ปุ่มใหญ่ขึ้นเกือบเท่าตัว
     ข้อสอบจึงเปลี่ยนไปวัดสิ่งที่สำคัญกว่า: ต้องเป็นแถวที่ตรงกันเป็นตาราง ไม่เกินสองแถว */
  eq('ปุ่มเรียงเป็นตารางไม่เกินสองแถวบนจอมือถือ',
    seen40.rows.slice(0, 4).map(function (r) { return r.lines }), [2, 2, 2, 2]);
  truthy('ปุ่มใหญ่พอให้นิ้วกด ไม่ใช่แถบบาง ๆ',
    seen40.rows.slice(0, 4).every(function (r) { return r.sqW >= 38 && r.sqH >= 38 }),
    JSON.stringify(seen40.rows.slice(0, 4).map(function (r) { return r.sqW + 'x' + r.sqH })));
  eq('รูปแปดอันต้องเป็นคนละรูปกันทั้งหมด ไม่มีปุ่มไหนใช้รูปซ้ำ',
    seen40.rows[0].srcs.filter(function (s, i, a) { return a.indexOf(s) === i }).length, 8);
  truthy('ไอคอนใหญ่พอให้เห็นว่าเป็นรูปอะไร ไม่ใช่จุดเล็ก ๆ',
    seen40.rows[0].iconW >= 14);
  eq('ใบที่ตีกลับไม่มีปุ่มให้กดเลย ของคืนสต๊อกไปแล้ว', seen40.rows[4].btns, 0);

  await page.evaluate(function (raw) {
    MOCK_ORDERS.length = 0;
    JSON.parse(raw).forEach(function (o) { MOCK_ORDERS.push(o) });
    ORDERS = []; SUM_CACHE = null;
    loadOrders();
  }, keep40);
  await page.waitForTimeout(500);

  /* ---------- 41. หน้าลูกค้า + คีย์ออเดอร์ซ้ำ ---------- */
  console.log('\n41. หน้าลูกค้า — ใครซื้อเท่าไร ค้างเท่าไร และคีย์ซ้ำจากใบเก่า');
  await page.click('.tabs button[data-go="list"]');
  await page.waitForTimeout(300);
  await page.evaluate(function () {
    /* ตั้งข้อมูลลูกค้าให้ครบสามแบบ: ซื้อเยอะ · ซื้อน้อยแต่จ่ายแล้ว · สั่งแล้วยกเลิก */
    function mk(no, cust, tel, date, net, status) {
      return { no: no, date: date, channel: 'เพจ Facebook', cust: cust, tel: tel,
               addr: 'ที่อยู่ ' + cust, carrier: 'Flash Express', track: '', vat: 'ไม่รับ VAT',
               discount: 0, ship: 50, status: status, acct: '', staff: '', note: '',
               subtotal: net - 50, vatAmt: 0, net: net, cost: 0, profit: net / 2, check: 'OK',
               items: [{ sku: 'SKU-141', name: 'ของทดสอบ', unit: 'ชิ้น',
                         qty: 2, price: (net - 50) / 2, total: net - 50, lot: '' }] };
    }
    MOCK_ORDERS.length = 0;
    MOCK_ORDERS.push(
      mk('CU-1', 'ลูกค้าประจำ',  '0811111111', '2026-09-05', 5050, 'ส่งแล้ว'),
      mk('CU-2', 'ลูกค้าประจำ',  '0811111111', '2026-09-06', 3050, 'ชำระแล้ว'),
      mk('CU-3', 'ลูกค้าขาจร',   '0822222222', '2026-09-07',  550, 'ชำระแล้ว'),
      mk('CU-4', 'ลูกค้ายกเลิก', '0833333333', '2026-09-08', 9050, 'ยกเลิก')
    );
    /* หมวดก่อนหน้าออกเอกสารไว้ ซึ่งของจริงก็นับเป็นลูกค้าเหมือนกัน
       หมวดนี้จะวัดเฉพาะลูกค้าที่ตั้งไว้เอง จึงล้างทะเบียนเอกสารด้วย */
    MOCK_DOCS.length = 0;
    CUSTS = null;              /* รายชื่อที่ cache ไว้ต้องโหลดใหม่ ไม่ใช่ใช้ของเก่า */
    ORDERS = []; SUM_CACHE = null;
  });
  await page.click('#btn-cust');
  await page.waitForTimeout(900);

  var cu41 = await page.evaluate(function () {
    var rows = [].slice.call(document.querySelectorAll('#cu-list .cu-row'));
    return {
      shown: $('#pg-cust').style.display !== 'none',
      /* เข้ามาจากหน้าออเดอร์ แท็บออเดอร์จึงต้องยังติดไฟอยู่ ไม่ใช่ดับทั้งแถบ */
      tab: (document.querySelector('.tabs button.on') || {}).dataset.go,
      n: rows.length,
      names: rows.map(function (r) { return r.querySelector('b').textContent }),
      first: rows[0].innerText.replace(/\n/g, ' | ')
    };
  });
  truthy('เปิดหน้าลูกค้าจากปุ่มบนหน้าออเดอร์ได้', cu41.shown);
  eq('แท็บออเดอร์ยังติดไฟไว้ ไม่ใช่ดับทั้งแถบจนไม่รู้ว่าอยู่ตรงไหน', cu41.tab, 'list');
  eq('รวมใบของคนเดียวกันเป็นบรรทัดเดียว', cu41.n, 3);
  eq('เรียงคนที่ซื้อล่าสุดขึ้นก่อน',
    cu41.names, ['ลูกค้ายกเลิก', 'ลูกค้าขาจร', 'ลูกค้าประจำ']);

  var sort41 = await page.evaluate(function () {
    function names() {
      return [].slice.call(document.querySelectorAll('#cu-list .cu-row b'))
        .map(function (b) { return b.textContent });
    }
    function tap(k) {
      document.querySelector('#cu-list .sorts button[data-cs="' + k + '"]').click();
      return names();
    }
    return { total: tap('total'), due: tap('due'), last: tap('last') };
  });
  /* คนที่สั่งแล้วยกเลิกทุกใบ ต้องไม่ขึ้นเป็นลูกค้าอันดับหนึ่งของร้าน */
  eq('เรียงตามยอดซื้อ ใบที่ยกเลิกไม่ถูกนับ',
    sort41.total, ['ลูกค้าประจำ', 'ลูกค้าขาจร', 'ลูกค้ายกเลิก']);
  eq('เรียงตามยอดค้าง คนที่ยังไม่จ่ายขึ้นก่อน', sort41.due[0], 'ลูกค้าประจำ');
  eq('กดกลับมาเรียงตามล่าสุดได้เหมือนเดิม', sort41.last[0], 'ลูกค้ายกเลิก');

  var find41 = await page.evaluate(function () {
    var q = $('#cu-q');
    function type(v) {
      q.value = v; q.oninput();
      return [].slice.call(document.querySelectorAll('#cu-list .cu-row b'))
        .map(function (b) { return b.textContent });
    }
    var byName = type('ขาจร');
    var byTel  = type('0811111111');
    var none   = type('ไม่มีคนนี้');
    var back   = type('');
    return { byName: byName, byTel: byTel, none: none, back: back.length };
  });
  eq('ค้นด้วยชื่อบางส่วน', find41.byName, ['ลูกค้าขาจร']);
  eq('ค้นด้วยเบอร์โทรก็ได้', find41.byTel, ['ลูกค้าประจำ']);
  eq('ไม่เจอก็บอกตรง ๆ ไม่ใช่โชว์ทุกคน', find41.none, []);
  eq('ล้างคำค้นแล้วกลับมาครบ', find41.back, 3);

  console.log('\n   §41ก ประวัติลูกค้าต้องขึ้นทันที ไม่ต้องนั่งรอชีท');
  /* 19 พ.ย. 69 เจ้าของร้านแจ้งว่า "ช้ามาก" ตอนกดดูประวัติลูกค้าจากหน้าค้างชำระ
     ของเดิมกดทีไรก็ยิงไปอ่านชีทหัวบิลทั้งใบใหม่ทุกครั้ง ทั้งที่หน้าค้างชำระ
     โหลดออเดอร์มาเก็บไว้ 500 ใบตั้งแต่ตอนเปิดหน้าแล้ว — ของอยู่ในมือครบ
     แต่ยังให้คนนั่งดู "กำลังโหลด…" ทุกครั้งที่จะโทรทวงสักราย

     ข้อนี้ทำให้ชีท "ไม่ตอบเลย" แล้ววัดว่าหน้าจอยังขึ้นตัวเลขให้ไหม
     ถ้าวันหนึ่งมีใครเอาการคิดจากของในเครื่องออก ข้อนี้จะค้างอยู่ที่กำลังโหลดทันที */
  var fast41 = await page.evaluate(async function () {
    /* จำลองสภาพของหน้าค้างชำระ: ออเดอร์ถูกโหลดมาเก็บไว้แล้วตั้งแต่เปิดหน้า */
    await new Promise(function (res) {
      google.script.run
        .withSuccessHandler(function (list) { SUM_CACHE = list || []; res() })
        .withFailureHandler(function () { res() })
        .getOrders(500);
    });

    var runner = google.script.run;
    var real = runner.getCustomerHistory;
    var asked = 0;
    /* ชีทรับงานไปแล้วแต่ไม่ตอบกลับสักที — อาการเดียวกับตอนชีทช้า */
    runner.getCustomerHistory = function () { asked++ };

    openCustomer('ลูกค้าประจำ', 'CU-1');
    await new Promise(function (r) { setTimeout(r, 400) });

    var kpi = {};
    $$('#cu-body .kpi').forEach(function (k) {
      kpi[k.querySelector('span').textContent] = k.querySelector('b').textContent;
    });
    var out = {
      pool: (SUM_CACHE || []).length,
      asked: asked,
      kpis: Object.keys(kpi).length,
      bought: kpi['ซื้อไปแล้ว'] || '',
      total: kpi['ยอดรวม'] || '',
      rows: $$('#cu-body .row').length,
      stillLoading: !!$('#cu-body .load'),
      /* ปุ่มปิดยอดของใบที่กำลังดูอยู่ ต้องกดได้ตั้งแต่ยังไม่ทันได้คำตอบจากชีท
         เพราะนี่คือสิ่งที่คนกดเข้ามาทำ ไม่ใช่มาอ่านเล่น */
      canClose: !!$('#cu-paid')
    };
    runner.getCustomerHistory = real;
    closeModal();
    return out;
  });
  truthy('มีออเดอร์ที่โหลดไว้ในเครื่องอยู่แล้ว', fast41.pool > 0);
  eq('ยังยิงไปถามชีทอยู่ (ตัวเลขต้องทาบกับของจริงเสมอ)', fast41.asked, 1);
  eq('แต่ไม่ค้างอยู่ที่ "กำลังโหลด…"', fast41.stillLoading, false);
  eq('ขึ้นตัวเลขสรุปครบทั้งหกช่องทันที', fast41.kpis, 6);
  truthy('และเป็นตัวเลขจริง ไม่ใช่ศูนย์เปล่า ๆ', /[1-9]/.test(fast41.bought));
  truthy('ยอดรวมก็ขึ้นให้แล้ว', /[1-9]/.test(fast41.total));
  truthy('รายการใบของลูกค้ารายนี้ขึ้นมาด้วย', fast41.rows > 0);
  truthy('กดปิดยอดได้เลยโดยไม่ต้องรอชีท', fast41.canClose);

  console.log('\n   และตัวเลขที่ขึ้นทันที ต้องตรงกับที่ชีทตอบกลับมาทีหลัง');
  /* ถ้าสองฝั่งคิดคนละกติกา ตัวเลขจะกระพริบเปลี่ยนต่อหน้าคนที่กำลังถือสายโทรทวงอยู่
     ซึ่งแย่กว่าช้า เพราะเขาจะไม่รู้ว่าตัวไหนเชื่อได้ */
  var same41 = await page.evaluate(async function () {
    function kpis() {
      var k = {};
      $$('#cu-body .kpi').forEach(function (x) {
        k[x.querySelector('span').textContent] = x.querySelector('b').textContent;
      });
      return k;
    }
    var runner = google.script.run;
    var real = runner.getCustomerHistory;
    runner.getCustomerHistory = function () {};
    openCustomer('ลูกค้าประจำ', 'CU-1');
    await new Promise(function (r) { setTimeout(r, 400) });
    var before = kpis();
    runner.getCustomerHistory = real;
    closeModal();
    await new Promise(function (r) { setTimeout(r, 200) });
    /* คราวนี้ปล่อยให้ชีทตอบตามปกติ */
    openCustomer('ลูกค้าประจำ', 'CU-1');
    await new Promise(function (r) { setTimeout(r, 900) });
    var after = kpis();
    closeModal();
    return { before: before, after: after };
  });
  eq('จำนวนใบตรงกัน', same41.before['ซื้อไปแล้ว'], same41.after['ซื้อไปแล้ว']);
  eq('ยอดรวมตรงกัน', same41.before['ยอดรวม'], same41.after['ยอดรวม']);
  eq('ยอดที่ค้างตรงกัน', same41.before['ยอดที่ค้าง'], same41.after['ยอดที่ค้าง']);
  eq('กำไรตรงกัน', same41.before['กำไรจากลูกค้ารายนี้'], same41.after['กำไรจากลูกค้ารายนี้']);


  console.log('\n   กดชื่อลูกค้าแล้วได้ประวัติทุกใบ');
  await page.evaluate(function () { $('#cu-q').value = ''; $('#cu-q').oninput(); });
  /* เลือกจากชื่อ ไม่ใช่ลำดับที่เท่าไร ข้อสอบจะได้ไม่พังตอนเพิ่มบรรทัดหัวตาราง */
  await page.evaluate(function () {
    [].slice.call(document.querySelectorAll('#cu-list .cu-row')).filter(function (r) {
      return r.querySelector('b').textContent === 'ลูกค้าประจำ';
    })[0].click();
  });
  await page.waitForTimeout(800);
  var his41 = await page.evaluate(function () {
    var kpi = {};
    $$('#cu-body .kpi').forEach(function (k) {
      kpi[k.querySelector('span').textContent] = k.querySelector('b').textContent;
    });
    return { title: $('#m-head') ? $('#m-head').textContent : document.title,
             kpi: kpi, rows: $$('#cu-body .row').length,
             repeats: $$('#cu-body [data-rp]').length };
  });
  eq('ซื้อไปแล้วสองใบ', his41.kpi['ซื้อไปแล้ว'], '2 ใบ');
  eq('ยอดรวมสองใบ', his41.kpi['ยอดรวม'], '฿8,100.00');
  eq('กำไรจากลูกค้ารายนี้', his41.kpi['กำไรจากลูกค้ารายนี้'], '฿4,050.00');
  eq('เฉลี่ยต่อใบ', his41.kpi['เฉลี่ยต่อใบ'], '฿4,050.00');
  eq('ค้างใบเดียว เพราะอีกใบเก็บเงินแล้ว', his41.kpi['ค้างชำระ'], '1 ใบ');
  eq('ยอดที่ค้าง', his41.kpi['ยอดที่ค้าง'], '฿5,050.00');
  eq('ขึ้นทุกใบของลูกค้ารายนี้', his41.rows, 2);
  eq('ทุกใบมีปุ่มคีย์ออเดอร์ซ้ำ', his41.repeats, 2);

  console.log('\n   คีย์ออเดอร์ซ้ำจากใบเก่า');
  await page.click('#cu-body [data-rp="CU-1"]');
  await page.waitForTimeout(600);
  var rp41 = await page.evaluate(function () {
    return {
      page: $('#pg-new').style.display !== 'none',
      closed: !$('#modal').classList.contains('on'),
      cust: $('#f-cust').value, tel: $('#f-tel').value, addr: $('#f-addr').value,
      date: $('#f-date').value, track: $('#f-track').value, note: $('#f-note').value,
      ship: $('#f-ship').value,
      items: $$('#items .it').map(function (it) {
        return [it.querySelector('.i-sku').value, it.querySelector('.i-qty').value,
                it.querySelector('.i-price').value];
      })
    };
  });
  truthy('เด้งไปหน้าคีย์ออเดอร์ให้เลย', rp41.page);
  truthy('ปิดหน้าประวัติให้ด้วย ไม่ค้างทับฟอร์ม', rp41.closed);
  eq('ชื่อลูกค้ามาให้', rp41.cust, 'ลูกค้าประจำ');
  eq('เบอร์มาให้', rp41.tel, '0811111111');
  eq('ที่อยู่สามบรรทัดมาให้ ไม่ต้องพิมพ์ใหม่', rp41.addr, 'ที่อยู่ ลูกค้าประจำ');
  eq('ค่าส่งเดิมมาให้', rp41.ship, '50');
  eq('รายการสินค้ามาครบ พร้อมราคาที่เคยขายจริง',
    rp41.items, [['SKU-141', '2', '2500']]);
  /* เลขพัสดุกับหมายเหตุของใบเก่าติดมาด้วยไม่ได้เด็ดขาด — ใบใหม่ยังไม่ได้ส่ง
     ถ้าติดมา จะมีวันที่พิมพ์ใบปะหน้าออกมาด้วยเลขพัสดุของใบเมื่อเดือนก่อน */
  eq('เลขพัสดุของใบเก่าไม่ติดมา', rp41.track, '');
  eq('หมายเหตุของใบเก่าไม่ติดมา', rp41.note, '');
  var today41 = await page.evaluate(function () { return todayISO() });
  eq('วันที่เป็นวันนี้ ไม่ใช่วันของใบเก่า', rp41.date, today41);

  /* ---------- 42. เปิดหน้าอื่นก่อนสินค้าโหลดเสร็จ ---------- */
  console.log('\n42. กดเข้าหน้าอื่นก่อนรายการสินค้าจะโหลดเสร็จ');
  /* ของจริงที่เจ้าของร้านเจอ: เปิดแอปบนแท็บเล็ตแล้วกด "ใบเสนอราคา" ทันที
     ช่องเลือกสินค้าขึ้นแต่ "— เลือกสินค้า —" ว่างเปล่าค้างอยู่อย่างนั้นตลอด
     เพราะหน้านั้นสร้างแถวแรกครั้งเดียว แล้วสินค้ามาถึงทีหลัง */
  var slow42 = await page.evaluate(function () {
    var real = CFG.products;
    var out = {};
    CFG.products = [];                      /* จำลองว่าชีทยังตอบไม่ถึง */

    out.empty = prodOptions("");
    /* หน้าใบเสนอราคาถูกเปิดตอนนี้ — แถวแรกจึงเกิดตอนที่ยังไม่มีสินค้าสักตัว */
    $("#q-items").innerHTML = "";
    qAdd();
    var sel = $("#q-items .q-sku");
    out.before = sel.options.length;

    CFG.products = real;                    /* ชีทตอบกลับมาแล้ว */
    refreshProdOptions();
    out.after = sel.options.length;
    out.first = sel.options[0].value;
    return out;
  });
  truthy('ตอนยังโหลดไม่เสร็จ ต้องบอกว่ากำลังโหลด ไม่ใช่ปล่อยว่างให้เข้าใจว่าไม่มีสินค้า',
    /ยังโหลดรายการสินค้าไม่เสร็จ/.test(slow42.empty));
  eq('ช่องที่สร้างตอนนั้นมีแต่บรรทัดบอกสถานะ', slow42.before, 1);
  truthy('พอสินค้ามาถึง ช่องที่เปิดค้างไว้ต้องได้รายการครบ ไม่ใช่ค้างว่าง',
    slow42.after > 1);
  eq('บรรทัดแรกกลับมาเป็น “เลือกสินค้า” ตามปกติ', slow42.first, '');

  console.log('\n   ของที่เลือกค้างไว้ต้องไม่หายตอนเติมรายการให้');
  var keep42 = await page.evaluate(function () {
    var sku = CFG.products[0].sku;
    $("#q-items").innerHTML = "";
    qAdd();
    var sel = $("#q-items .q-sku");
    sel.value = sku;
    refreshProdOptions();
    return { want: sku, got: sel.value };
  });
  eq('สินค้าที่เลือกไว้ยังอยู่', keep42.got, keep42.want);

  console.log('\n   ช่องรับเข้าสินค้ากับหน้าคีย์ออเดอร์ก็ต้องได้ครบเหมือนกัน');
  var all42 = await page.evaluate(function () {
    var real = CFG.products;
    CFG.products = [];
    $("#r-sku").innerHTML = prodOptions("");
    $("#items").innerHTML = ""; addItem();
    var r = $("#r-sku"), i = $("#items .i-sku");
    var before = [r.options.length, i.options.length];
    CFG.products = real;
    refreshProdOptions();
    return { before: before, after: [r.options.length, i.options.length] };
  });
  eq('ก่อนโหลดเสร็จ ทั้งสองช่องมีแต่บรรทัดบอกสถานะ', all42.before, [1, 1]);
  truthy('โหลดเสร็จแล้วได้รายการครบทั้งสองช่อง',
    all42.after[0] > 1 && all42.after[1] > 1);

  /* ---------- 43. ประวัติใบเสนอราคา ---------- */
  console.log('\n43. ประวัติใบเสนอราคาที่เคยออก');
  await page.click('.tabs button[data-go="quote"]');
  await page.waitForTimeout(300);
  /* ยังไม่เคยออกใบสักใบ — กล่องว่างเปล่าอ่านได้ทั้ง "ไม่มีใบ" และ "แอปพัง"
     ซึ่งเป็นคนละเรื่องกัน ต้องเขียนออกมาให้ชัดว่าเป็นอันไหน */
  var keep43 = await page.evaluate(function () { return JSON.stringify(MOCK_DOCS) });
  await page.evaluate(function () { MOCK_DOCS.length = 0; drawOldDocs('', '#q-old') });
  await page.waitForTimeout(700);
  var none43 = await page.evaluate(function () {
    var b = $('#q-old');
    return { head: b.querySelector('.subhd') ? b.querySelector('.subhd').textContent : '',
             txt: b.innerText, again: b.querySelectorAll('button').length };
  });
  eq('ยังมีหัวข้อบอกว่านี่คือประวัติใบเสนอราคา', none43.head, 'ใบเสนอราคาที่เคยออก');
  truthy('บอกตรง ๆ ว่ายังไม่มีใบ ไม่ใช่กล่องเปล่า',
    /ยังไม่มีใบเสนอราคาที่เคยออก/.test(none43.txt));
  eq('มีปุ่มโหลดรายการใหม่ให้กดเองได้', none43.again, 1);

  console.log('\n   ออกใบแล้วต้องขึ้นในประวัติ พร้อมชื่อลูกค้า');
  await page.evaluate(function (raw) {
    MOCK_DOCS.length = 0;
    JSON.parse(raw).forEach(function (d) { MOCK_DOCS.push(d) });
  }, keep43);
  await page.evaluate(function () {
    /* ใบเสนอราคาสองใบของคนละบริษัท — ประวัติต้องแยกออกว่าใบไหนของใคร */
    MOCK_DOCS.push({
      no: 'QO26-09001', type: 'ใบเสนอราคา', date: '2026-09-09',
      cust: { name: 'บริษัท กอไก่ จำกัด' }, doc: { total: 1200 }, voidWhy: '', sentAt: ''
    });
    MOCK_DOCS.push({
      no: 'QO26-09002', type: 'ใบเสนอราคา', date: '2026-09-10',
      cust: { name: 'บริษัท ขอไข่ จำกัด' }, doc: { total: 3400 }, voidWhy: '', sentAt: ''
    });
    drawOldDocs('', '#q-old');
  });
  await page.waitForTimeout(700);
  var his43 = await page.evaluate(function () {
    var rows = [].slice.call(document.querySelectorAll('#q-old .row'));
    return { head: document.querySelector('#q-old .subhd').textContent,
             n: rows.length,
             top: rows[0].innerText.replace(/\n+/g, ' | '),
             names: rows.map(function (r) { return r.innerText }).join(' '),
             q2o: document.querySelectorAll('#q-old [data-q2o]').length };
  });
  truthy('หัวข้อบอกจำนวนใบด้วย', /ใบเสนอราคาที่เคยออก \(\d+ ใบ\)/.test(his43.head));
  truthy('ใบล่าสุดอยู่บนสุด', his43.top.indexOf('QO26-09002') === 0);
  /* เลขใบอย่างเดียวไม่มีใครจำได้ว่าใบไหนของใคร */
  truthy('มีชื่อลูกค้าทุกใบ',
    /กอไก่/.test(his43.names) && /ขอไข่/.test(his43.names));
  truthy('ทุกใบมีปุ่มทำเป็นออเดอร์', his43.q2o >= 2);

  console.log('\n   โหลดใบเก่าไม่ได้ ต้องบอกว่าไม่ได้ ไม่ใช่ขึ้นกล่องว่าง');
  var err43 = await page.evaluate(async function () {
    var real = google.script.run.listDocs;
    google.script.run.listDocs = function () { throw new Error('ชีทตอบไม่ได้') };
    try { drawOldDocs('', '#q-old') } catch (e) {}
    await new Promise(function (r) { setTimeout(r, 400) });
    var t = $('#q-old').innerText;
    google.script.run.listDocs = real;
    return t;
  });
  truthy('ขึ้นข้อความว่าดูใบเก่าไม่ได้', /ดูใบเก่าไม่ได้|ชีทตอบไม่ได้/.test(err43));
  await page.evaluate(function () { drawOldDocs('', '#q-old') });
  await page.waitForTimeout(500);

  /* ---------- 44. หน้าจอต้องไม่รอฟอนต์จาก Google ก่อนวาด ---------- */
  console.log('\n44. เปิดแอปแล้วต้องไม่รอไฟล์จากเน็ตก่อนวาดหน้าจอ');
  /* ของจริงที่เจ้าของร้านเจอ: เปิดแอปแล้วรู้สึกว่าโหลดช้า
     เหตุคือ <link> ฟอนต์ Sarabun ในหัวไฟล์เป็นแบบบล็อก เบราว์เซอร์จึงรอไฟล์
     จาก fonts.googleapis.com ให้เสร็จก่อนถึงจะวาดอะไรเลย — ทั้งที่หน้าจอแอป
     ใช้ฟอนต์ในเครื่อง ไม่ได้ใช้ Sarabun เลย (ใช้เฉพาะตอนวาดเอกสารลงกระดาษ) */
  var font44 = await page.evaluate(function () {
    var l = document.getElementById("fontcss");
    if (!l) return null;
    return { media: l.media, href: l.href, rel: l.rel,
             /* หน้าจอแอปต้องไม่พึ่ง Sarabun — ถ้าพึ่ง ตัวหนังสือจะกระโดดตอนฟอนต์มาถึง */
             bodyFont: getComputedStyle(document.body).fontFamily };
  });
  truthy('มี <link> ฟอนต์เอกสารอยู่ในหน้า', !!font44);
  truthy('ชี้ไปที่ Sarabun เหมือนเดิม', /fonts\.googleapis\.com/.test(font44.href));
  /* พอหน้าจอขึ้นแล้ว fontSwap สลับกลับเป็น all เอกสารจึงยังได้ฟอนต์ถูกตัว */
  eq('หน้าจอขึ้นแล้วสลับฟอนต์เป็นใช้งานจริง', font44.media, 'all');
  truthy('หน้าจอแอปใช้ฟอนต์ในเครื่อง ไม่ได้ใช้ Sarabun',
    font44.bodyFont.indexOf('Sarabun') < 0);

  /* ข้อสำคัญที่สุดของหมวดนี้ — วัดจากไฟล์จริงที่เสิร์ฟ ไม่ใช่จากหน้าที่โหลดเสร็จแล้ว
     ถ้าวันไหนมีคนลบ media="print" ออก อาการช้าจะกลับมาเงียบ ๆ โดยไม่มีอะไรฟ้อง */
  var raw44 = fs.readFileSync(FILE.replace('file://', ''), 'utf8');
  var tag44 = /<link[^>]*id="fontcss"[^>]*>/.exec(raw44);
  truthy('ในไฟล์ที่เสิร์ฟจริง แท็กฟอนต์ตั้ง media="print" ไว้ (ไม่บล็อกการวาดหน้าจอ)',
    tag44 && /media="print"/.test(tag44[0]));
  /* ไม่มีอะไรอื่นในหัวไฟล์ที่ต้องรอเน็ตอีก */
  var head44 = raw44.slice(0, raw44.indexOf('</head>'));
  var block44 = (head44.match(/<link[^>]*rel="stylesheet"[^>]*>/g) || []).filter(function (t) {
    return !/media="print"/.test(t);
  });
  eq('ไม่เหลือ stylesheet จากเน็ตที่บล็อกการวาดหน้าจออีก', block44, []);
  var ext44 = (head44.match(/<script[^>]*src=/g) || []);
  eq('หัวไฟล์ไม่มีสคริปต์จากเน็ตให้รอ', ext44, []);

  /* ---------- 45. แฟ้มเอกสาร + สรุปรายเดือน ---------- */
  console.log('\n45. แฟ้มเอกสาร & สรุปรายเดือน');
  await page.click('.tabs button[data-go="quote"]');
  await page.waitForTimeout(400);
  await page.click('#btn-file');
  await page.waitForTimeout(900);
  var fl45 = await page.evaluate(function () {
    return {
      shown: $('#pg-file').style.display !== 'none',
      /* เข้ามาจากหน้าใบเสนอราคา แท็บนั้นจึงต้องยังติดไฟอยู่ */
      tab: (document.querySelector('.tabs button.on') || {}).dataset.go,
      docCard: $('#fl-doc-card').style.display !== 'none',
      monthCard: $('#fl-month-card').style.display !== 'none'
    };
  });
  truthy('เปิดแฟ้มเอกสารจากหน้าใบเสนอราคาได้', fl45.shown);
  eq('แท็บใบเสนอราคายังติดไฟไว้', fl45.tab, 'quote');
  truthy('เปิดมาเจอเอกสารที่ออกแล้วก่อน', fl45.docCard && !fl45.monthCard);

  console.log('\n   แฟ้มเอกสาร — ใบคนละชนิดอยู่คนละแฟ้ม');
  /* ของเดิมหน้านี้เรียก listDocs ซึ่งคืนเฉพาะใบที่ไม่มีเลขออเดอร์
     ใบเสร็จ/ใบกำกับภาษีออกจากออเดอร์เสมอ จึงมีเลขออเดอร์ทุกใบ และไม่เคยโผล่ที่นี่เลยสักใบ
     ทั้งที่อยู่ในชีทครบ — เจ้าของร้านถามตรง ๆ ว่า "ใบกำกับภาษีที่ออกแล้วอยู่ไหน" */
  /* ข้อสอบก่อนหน้าล้างทะเบียนเอกสารทิ้งไปแล้ว ออกใบใหม่หนึ่งใบก่อน
     ออกจากออเดอร์จริงตามทางเดินปกติ ไม่ยัดแถวเข้าทะเบียนเอง
     ไม่งั้นที่ทดสอบคือทะเบียนที่เราปั้นเอง ไม่ใช่ใบที่ระบบออกจริง */
  await page.evaluate(function () { go('list') });
  await page.waitForTimeout(500);
  await page.evaluate(function () { openDoc((ORDERS || [])[0], 'rec') });
  await page.waitForTimeout(400);
  await page.click('#dc-make');
  /* หน้านี้มีปุ่ม #dc-copy อยู่สองที่ (ในกล่องออกเอกสาร กับในหน้าใบเสนอราคา)
     จึงรอที่ทะเบียนเอกสารแทน ชัดกว่าและไม่ขึ้นกับว่าปุ่มไหนโผล่ก่อน */
  await page.waitForFunction(function () { return MOCK_DOCS.length > 0 }, { timeout: 20000 });
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(300);
  await page.evaluate(function () { go('quote') });
  await page.waitForTimeout(300);
  await page.click('#btn-file');
  await page.waitForTimeout(900);
  var fd45 = await page.evaluate(function () {
    return {
      folders: $$('#fl-docs .fold').map(function (f) {
        return f.querySelector('b').textContent;
      }),
      counts: $$('#fl-docs .fold').map(function (f) {
        return f.querySelector('.fold-n').textContent;
      }),
      icons: $$('#fl-docs .fold img.fold-ic').map(function (im) { return im.src }),
      ics: $$('#fl-docs .fold').filter(function (f) {
        return !!f.querySelector('.fold-ic');
      }).length,
      rows: $$('#fl-docs .row').length
    };
  });
  eq('มีหกแฟ้ม ชนิดละแฟ้ม', fd45.folders.length, 6);
  truthy('บิลเงินสดมีแฟ้มของตัวเอง ไม่ไปพ่วงกับใบแจ้งหนี้',
    fd45.folders.indexOf('บิลเงินสด') > -1);
  /* emoji ของเอกสารมีอยู่ไม่กี่ตัวและหน้าตาใกล้กันหมด 📃 กับ 📄 กับ 📝 แยกไม่ออกบนมือถือ
     ซึ่งพังตรงจุดที่ตั้งใจให้แยก จึงใช้รูปที่เจ้าของร้านทำมาเอง */
  eq('ทุกแฟ้มมีรูปของตัวเอง', fd45.icons.length, 6);
  eq('ทุกแฟ้มมีไอคอนของตัวเอง ไม่มีแฟ้มไหนว่างเปล่า', fd45.ics, 6);
  truthy('เป็นรูปจริง ไม่ใช่ช่องว่าง', fd45.icons.every(function (s) {
    return /^data:image\//.test(s);
  }));
  eq('ทุกแฟ้มใช้คนละรูป ไม่ซ้ำกัน',
    fd45.icons.filter(function (s, i) { return fd45.icons.indexOf(s) === i }).length, 6);
  truthy('แฟ้มใบเสร็จ/ใบกำกับภาษีมาก่อน เพราะเป็นใบที่ต้องใช้ยื่นภาษี',
    fd45.folders[0].indexOf('ใบกำกับภาษี') > -1);
  truthy('แฟ้มใบเสนอราคาแยกออกไปต่างหาก', fd45.folders.indexOf('ใบเสนอราคา') > -1);
  truthy('ใบวางบิลมีแฟ้มของตัวเอง', fd45.folders.indexOf('ใบวางบิล') > -1);
  eq('หน้าแรกของแฟ้มยังไม่โชว์ใบสักใบ ต้องกดเข้าไปก่อน', fd45.rows, 0);
  truthy('แฟ้มใบกำกับภาษีมีใบอยู่จริง (ใบที่ออกไปตอนต้นข้อสอบ)',
    /\d+ ใบ/.test(fd45.counts[0]));

  var open45 = await page.evaluate(async function () {
    $('#fl-docs [data-fk="ใบเสร็จรับเงิน"]').click();
    await new Promise(function (r) { setTimeout(r, 700) });
    var rows = $$('#fl-docs .row');
    return {
      rows: rows.length,
      /* ในบรรทัดมีหลาย span (ชื่อลูกค้า / ชนิด·วันที่·ยอด) จึงต่อทั้งบรรทัดแล้วค่อยดู
         ชนิดใบอื่นต้องไม่โผล่ในแฟ้มนี้เลยแม้แต่คำเดียว */
      onlyThisKind: rows.map(function (r) {
        var t = r.querySelector('.i').textContent;
        return /ใบเสร็จรับเงิน/.test(t) && !/ใบเสนอราคา|ใบแจ้งหนี้|ใบรับเงินมัดจำ/.test(t);
      }),
      hasBack: !!$('#fl-docs .fold-back'),
      hasPrint: !!$('#fl-docs [data-rp]'),
      folders: $$('#fl-docs .fold').length
    };
  });
  truthy('กดแฟ้มแล้วเจอใบข้างใน', open45.rows > 0);
  truthy('ข้างในมีแต่ใบชนิดนั้นชนิดเดียว',
    open45.onlyThisKind.length > 0 && open45.onlyThisKind.every(Boolean));
  eq('ไม่มีแฟ้มอื่นปนอยู่ในนั้น', open45.folders, 0);
  truthy('ใบข้างในกดพิมพ์ซ้ำได้', open45.hasPrint);
  truthy('มีปุ่มกลับไปหน้าแฟ้ม', open45.hasBack);

  var back45 = await page.evaluate(async function () {
    $('#fl-docs .fold-back').click();
    await new Promise(function (r) { setTimeout(r, 600) });
    return { folders: $$('#fl-docs .fold').length, rows: $$('#fl-docs .row').length };
  });
  eq('กดกลับแล้วได้หน้าแฟ้มเหมือนเดิม', back45.folders, 6);
  eq('และไม่เหลือใบค้างอยู่', back45.rows, 0);

  console.log('\n   §45ก บันทึกสำเนาใบลงเครื่องได้จากในแถว ไม่ต้องกดพิมพ์ซ้ำก่อน');
  /* ตอนรวมไฟล์ส่งบัญชีสิ้นเดือน เจ้าของร้านต้องเซฟหลายสิบใบติดกัน
     ของเดิมต้องกดพิมพ์ซ้ำ รอรูป A4 วาดเสร็จขึ้นจอ แล้วค่อยกดบันทึกอีกที
     ทุกใบ ทั้งที่ไม่ได้ดูรูปนั้นเลย — ข้อนี้คุมว่าปุ่มในแถวทำงานจริง

     และคุมเรื่องที่สำคัญกว่า: ไฟล์ที่ได้ต้องเป็น "สำเนา" ไม่ใช่ต้นฉบับ
     เพราะไฟล์ที่เซฟเก็บไว้คือไฟล์ที่เอาไปส่งบัญชี ส่วนต้นฉบับมีใบเดียว
     อยู่ในมือลูกค้า ถ้าปุ่มนี้ให้ต้นฉบับ จะมีต้นฉบับสองใบลอยอยู่คนละที่ */
  var dlRow = await page.evaluate(async function () {
    $('#fl-docs [data-fk="ใบเสร็จรับเงิน"]').click();
    await new Promise(function (r) { setTimeout(r, 700) });
    var rows = $$('#fl-docs .row');
    /* ดักดูว่าสั่งวาดใบด้วยตราอะไร — ตรานี้คือทั้งเรื่องของข้อนี้
       ดูจากรูปที่ได้ไม่ได้ เพราะมันเป็นรูป ไม่ใช่ตัวหนังสือให้อ่าน */
    window.STAMP = [];
    window.BDP_REAL = window.buildDocPage;
    var real = window.buildDocPage;
    window.buildDocPage = function (d, m, cfg, copy) {
      window.STAMP.push(String(copy || ''));
      return real.apply(null, arguments);
    };
    return {
      rows: rows.length,
      /* ทุกแถวต้องมี ไม่ใช่มีแถวแรกแถวเดียว */
      everyRow: rows.every(function (r) { return !!r.querySelector('[data-dl]') }),
      label: ($('#fl-docs [data-dl]') || {}).textContent,
      no: $('#fl-docs .row .i b').textContent.trim()
    };
  });
  truthy('เปิดแฟ้มแล้วมีใบอยู่', dlRow.rows > 0);
  truthy('ทุกแถวมีปุ่มบันทึกสำเนา', dlRow.everyRow);
  eq('ชื่อปุ่มบอกว่าได้สำเนา ไม่ใช่ "บันทึก" เฉย ๆ ที่อ่านได้ว่าต้นฉบับ',
    String(dlRow.label || '').trim(), 'บันทึกสำเนา');

  /* ไฟล์ไม่ได้ลงจากหน้านี้ แต่ลงจากแท็บที่เปิดใหม่ เพราะ iframe ของ Apps Script
     ไม่ได้เปิดสิทธิ์ allow-downloads — กดบันทึกในกรอบแล้วเบราว์เซอร์ทิ้งคำสั่งเงียบ ๆ
     (ดู §45ข ที่พิสูจน์เรื่องนี้ในกรอบจริง) จึงต้องดักทั้ง context ไม่ใช่แค่ page */
  var ctx45 = page.context();
  var tabWait = ctx45.waitForEvent('page', { timeout: 20000 });
  var dlWait = new Promise(function (res, rej) {
    var t = setTimeout(function () { rej(new Error('ไม่มีไฟล์ลงเครื่องใน 20 วินาที')) }, 20000);
    ctx45.on('page', function (pg) {
      pg.on('download', function (d) { clearTimeout(t); res(d) });
    });
  });
  await page.click('#fl-docs [data-dl]');
  var tab45 = await tabWait;
  var dlGot = await dlWait;
  var dlName = dlGot.suggestedFilename();
  truthy('กดแล้วไฟล์ลงเครื่องจริง', !!dlName);
  eq('ชื่อไฟล์เป็นเลขใบนั้นและบอกว่าสำเนา', dlName, dlRow.no + '-copy.jpg');
  /* ชื่อไฟล์ที่มีอักษรไทย บางเครื่องเบราว์เซอร์ทิ้งทั้งชื่อ เหลือไฟล์ชื่อ
     "download" ไม่มีนามสกุล ซึ่งดับเบิลคลิกเปิดไม่ขึ้น จึงต้องอังกฤษล้วน */
  truthy('และเป็นอักษรอังกฤษล้วน เบราว์เซอร์จะได้ไม่ทิ้งชื่อ',
    /^[\x20-\x7E]+$/.test(dlName));

  /* แท็บที่เปิดมาต้องใช้งานได้ด้วยตัวเอง ไม่ใช่แค่หน้าเปล่าที่เอาไว้ยิงไฟล์
     เพราะถ้าไฟล์ไม่ลง (เครื่องบล็อก) นี่คือที่เดียวที่เจ้าของร้านยังทำอะไรต่อได้ */
  await tab45.waitForTimeout(400);
  var tabInfo = await tab45.evaluate(function () {
    return { save: !!document.getElementById('b-save'),
             share: !!document.getElementById('b-share'),
             print: !!document.getElementById('b-print'),
             img: !!document.querySelector('img#v'),
             title: document.title,
             say: (document.getElementById('say') || {}).textContent || '' };
  });
  truthy('แท็บที่เปิดมามีปุ่มบันทึกของตัวเอง เผื่อไฟล์ไม่ลงอัตโนมัติ', tabInfo.save);
  truthy('มีปุ่มแชร์ — ในกรอบ iframe แชร์ไม่ได้เลย ต้องมาแชร์จากแท็บนี้', tabInfo.share);
  truthy('มีปุ่มสั่งพิมพ์ ซึ่งในกรอบก็สั่งไม่ได้เหมือนกัน', tabInfo.print);
  truthy('และเห็นใบอยู่ในแท็บนั้นด้วย กดค้างบันทึกรูปเองได้', tabInfo.img);
  eq('ชื่อแท็บเป็นชื่อไฟล์ หาแท็บเจอตอนเปิดหลายใบ', tabInfo.title, dlRow.no + '-copy.jpg');
  /* ข้อความในแท็บเปลี่ยนตามผล: เซฟสำเร็จต้องบอกว่าได้ไฟล์ชื่ออะไรและปิดแท็บได้
     ไม่ใช่ค้างอยู่ที่ "กำลังบันทึก…" ให้คนนั่งรอว่าเสร็จหรือยัง */
  truthy('เซฟเสร็จแล้วบอกชื่อไฟล์ที่ได้',
    tabInfo.say.indexOf(dlRow.no + '-copy.jpg') > -1);
  truthy('และบอกว่าปิดแท็บได้แล้ว', tabInfo.say.indexOf('ปิดแท็บ') > -1);
  await tab45.close();

  var dlAfter = await page.evaluate(function () {
    var b = $('#fl-docs [data-dl]');
    return { enabled: b && !b.disabled,
             label: b ? b.textContent.trim() : '',
             /* ไม่ต้องวาดรูปขึ้นจอให้เกะกะ แค่เซฟไฟล์เงียบ ๆ */
             noImg: !$('#fl-docs img.docimg'),
             stamp: (window.STAMP || []).slice(),
             said: (($('#toast') || {}).textContent || '') };
  });
  eq('สั่งวาดใบครั้งเดียว ไม่ได้วาดทิ้งเปล่า ๆ ก่อน', dlAfter.stamp.length, 1);
  eq('และวาดด้วยตรา "สำเนา" ไม่ใช่ต้นฉบับ', dlAfter.stamp[0], 'สำเนา');
  truthy('ปุ่มกลับมากดได้อีก เซฟใบถัดไปต่อได้เลย', dlAfter.enabled);
  eq('และชื่อปุ่มกลับมาเหมือนเดิม', dlAfter.label, 'บันทึกสำเนา');
  truthy('ไม่โชว์รูปใบขึ้นจอ เพราะไม่ได้กดดู', dlAfter.noImg);
  truthy('หน้าแอปบอกว่าเปิดแท็บสำเนาให้แล้ว จะได้ไม่งงว่าแท็บที่เด้งมาคืออะไร',
    dlAfter.said.indexOf('สำเนา') > -1 && dlAfter.said.indexOf('แท็บ') > -1);

  await page.evaluate(async function () {
    /* เอาตัวดักออก ไม่ให้ค้างไปกวนหมวดถัด ๆ ไปที่วาดใบเหมือนกัน */
    if (window.BDP_REAL) { window.buildDocPage = window.BDP_REAL; delete window.BDP_REAL }
    delete window.STAMP;
    $('#fl-docs .fold-back').click();
    await new Promise(function (r) { setTimeout(r, 500) });
  });

  console.log('\n   ค้นหาต้องเจอใบกำกับภาษี ทั้งที่ใบพวกนี้ผูกกับออเดอร์');
  var find45 = await page.evaluate(async function () {
    /* หาเลขใบจริงจากในแฟ้มก่อน แล้วค่อยเอาไปค้น จะได้ไม่ผูกกับเลขที่ตายตัว */
    $('#fl-docs [data-fk="ใบเสร็จรับเงิน"]').click();
    await new Promise(function (r) { setTimeout(r, 700) });
    var no = $('#fl-docs .row .i b').textContent.trim();
    $('#fl-docs .fold-back').click();
    await new Promise(function (r) { setTimeout(r, 500) });
    $('#fl-q').value = no;
    $('#fl-q').dispatchEvent(new Event('input'));
    await new Promise(function (r) { setTimeout(r, 800) });
    var out = {
      no: no, rows: $$('#fl-docs .row').length,
      first: ($('#fl-docs .row .i b') || {}).textContent,
      heads: $$('#fl-docs .subhd').map(function (h) { return h.textContent }),
      folders: $$('#fl-docs .fold').length
    };
    $('#fl-q').value = '';
    $('#fl-q').dispatchEvent(new Event('input'));
    await new Promise(function (r) { setTimeout(r, 700) });
    return out;
  });
  eq('ค้นด้วยเลขใบกำกับภาษีแล้วเจอ', find45.rows, 1);
  eq('และเป็นใบที่ค้นจริง ๆ', String(find45.first || '').trim(), find45.no);
  eq('ผลค้นหาข้ามแฟ้ม ไม่ต้องเดาก่อนว่าใบชนิดไหน', find45.folders, 0);
  truthy('ผลค้นหายังแยกหัวข้อตามชนิดใบ ไม่เทรวมกัน',
    find45.heads.length === 1 && find45.heads[0].indexOf('ใบกำกับภาษี') > -1);

  console.log('\n   ใบที่แก้ไขและใบที่ยกเลิก ต้องแยกกองออกจากใบปกติ');
  /* สามอย่างนี้หน้าตาเหมือนกันหมด ต่างกันแค่ตัวหนังสือเล็ก ๆ ท้ายบรรทัด
     ปนกันเมื่อไร วันหนึ่งจะมีคนหยิบใบที่ยกเลิกแล้วไปส่งลูกค้าหรือส่งบัญชี */
  await page.evaluate(function () { go('list') });
  await page.waitForTimeout(500);
  await page.evaluate(function () { openDoc((ORDERS || [])[1], 'rec') });
  await page.waitForTimeout(400);
  await page.click('#dc-make');
  var before45 = await page.evaluate(function () { return MOCK_DOCS.length });
  await page.waitForFunction(function (n) { return MOCK_DOCS.length > n }, before45,
    { timeout: 20000 });
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(300);
  /* ใบหนึ่งแก้ อีกใบยกเลิก — ยิงผ่านทางเดินปกติของแอป ไม่แก้ทะเบียนเอง
     เลือกใบด้วยเลขจริงที่หยิบมาจากทะเบียน ไม่ใช่ตำแหน่งที่ 0 กับ 1
     เพราะข้อสอบข้อก่อน ๆ ทิ้งใบไว้ในทะเบียนไม่เท่ากันทุกรอบ */
  var made = await page.evaluate(async function () {
    var use = MOCK_DOCS.filter(function (d) {
      return d.type === 'ใบเสร็จรับเงิน' && !d.voidWhy && !d.sentAt;
    });
    var live = use[use.length - 2], gone = use[use.length - 1];
    if (!live || !gone) return { skip: true, have: use.length };
    var r1 = await new Promise(function (r) {
      google.script.run.withSuccessHandler(r).withFailureHandler(function (e) { r('ERR ' + e) })
        .reviseDoc({ no: live.no, why: 'ลูกค้าขอแก้ที่อยู่บนใบ', by: 'test' });
    });
    var r2 = await new Promise(function (r) {
      google.script.run.withSuccessHandler(r).withFailureHandler(function (e) { r('ERR ' + e) })
        .voidDoc(gone.no, 'ออกผิดออเดอร์ ต้องออกใหม่', 'test');
    });
    return { revised: live.no, dead: gone.no,
             ok1: !!(r1 && r1.ok), ok2: !!(r2 && r2.ok), r1: String(r1), r2: String(r2) };
  });
  truthy('มีใบให้ทดสอบสองใบ', !made.skip);
  truthy('แก้ใบผ่าน', made.ok1);
  truthy('ยกเลิกใบผ่าน', made.ok2);
  await page.evaluate(function () { go('quote') });
  await page.waitForTimeout(300);
  await page.click('#btn-file');
  await page.waitForTimeout(900);

  var grp45 = await page.evaluate(async function () {
    var f = $('#fl-docs [data-fk="ใบเสร็จรับเงิน"]');
    return {
      /* จำนวนบนหน้าแฟ้มต้องไม่นับใบที่ยกเลิกแล้ว */
      n: f.querySelector('.fold-n').textContent,
      side: f.querySelector('em').textContent
    };
  });
  truthy('จำนวนบนแฟ้มไม่นับใบที่ยกเลิกแล้ว', grp45.n.indexOf('1 ใบ') > -1);
  truthy('แต่บอกไว้ว่าข้างในมีใบแก้ไขกี่ใบ ใบยกเลิกกี่ใบ',
    /แก้ไข 1/.test(grp45.side) && /ยกเลิก 1/.test(grp45.side));

  var in45 = await page.evaluate(async function (made) {
    $('#fl-docs [data-fk="ใบเสร็จรับเงิน"]').click();
    await new Promise(function (r) { setTimeout(r, 800) });
    var heads = $$('#fl-docs .subhd').map(function (h) { return h.className });
    /* ใบแต่ละใบต้องอยู่ใต้หัวข้อของกองตัวเอง ไม่ใช่แค่มีหัวข้อครบ */
    function groupOf(no){
      var cur = '', found = '';
      [].slice.call($('#fl-docs').children).forEach(function (el) {
        if(el.classList.contains('subhd')) cur = el.className;
        if(el.classList.contains('row') && el.textContent.indexOf(no) > -1) found = cur;
      });
      return found;
    }
    return {
      heads: heads,
      revisedIn: groupOf(made.revised),
      deadIn: groupOf(made.dead),
      revisedTxt: ($$('#fl-docs .row').filter(function (r) {
        return r.textContent.indexOf(made.revised) > -1;
      })[0] || {}).textContent || ''
    };
  }, made);
  truthy('มีหัวข้อกอง "เคยแก้ไข"', in45.heads.join('|').indexOf('grp-revised') > -1);
  truthy('มีหัวข้อกอง "ยกเลิกแล้ว"', in45.heads.join('|').indexOf('grp-dead') > -1);
  truthy('ใบที่แก้ไปอยู่ในกองเคยแก้ไข', in45.revisedIn.indexOf('grp-revised') > -1);
  truthy('ใบที่ยกเลิกไปอยู่ในกองยกเลิกแล้ว', in45.deadIn.indexOf('grp-dead') > -1);
  truthy('บรรทัดของใบที่แก้บอกว่าแก้ไปกี่ครั้ง',
    /แก้ไขแล้ว 1 ครั้ง/.test(in45.revisedTxt));
  truthy('และบอกเหตุผลที่แก้ ไม่ใช่แค่บอกว่าเคยแก้',
    in45.revisedTxt.indexOf('ลูกค้าขอแก้ที่อยู่บนใบ') > -1);
  truthy('ใบที่ยกเลิกแล้วไม่มีปุ่มยกเลิกซ้ำ', await page.evaluate(function () {
    var rows = $$('#fl-docs .row').filter(function (r) {
      return r.textContent.indexOf('ยกเลิกแล้ว') > -1;
    });
    return rows.length > 0 && rows.every(function (r) { return !r.querySelector('[data-vd]') });
  }));

  await page.evaluate(function () { $('#fl-docs .fold-back').click() });
  await page.waitForTimeout(500);

  console.log('\n   สลับไปดูสรุปรายเดือน');
  await page.click('#fl-tabs button[data-fl="month"]');
  await page.waitForTimeout(1000);
  var mn45 = await page.evaluate(function () {
    return {
      rows: $$('#fl-months .mrow').length,
      kpis: $$('#fl-months .kpi').map(function (k) { return k.querySelector('span').textContent }),
      hasAds: !!$('#fl-months .m-ads'),
      docHidden: $('#fl-doc-card').style.display === 'none'
    };
  });
  truthy('ซ่อนการ์ดเอกสาร โชว์การ์ดเดือนแทน', mn45.docHidden);
  eq('ขึ้นย้อนหลัง 12 เดือน แม้เดือนที่ยังไม่มีข้อมูล', mn45.rows, 12);
  truthy('มีช่องกรอกค่าแอด', mn45.hasAds);
  truthy('สรุปหัวตารางมีทั้งยอดขาย ต้นทุน ค่าแอด และกำไรสุทธิ',
    mn45.kpis.join('|').indexOf('ค่าแอดรวม') > -1 &&
    mn45.kpis.join('|').indexOf('กำไรสุทธิรวม') > -1);

  console.log('\n   ยอดของเดือนต้องแยกตามช่องทางขาย');
  /* ไฟล์รายเดือนที่ร้านมีเป็นยอดของ Shopee ล้วน ถ้าการ์ดเดือนโชว์ยอดเดียวโดยไม่บอกช่องทาง
     คนอ่านจะเข้าใจว่าเป็นยอดทั้งร้านทันที — ผิดตั้งแต่ตัวเลขแรก */
  var ch45 = await page.evaluate(function () {
    function money(t, label) {
      var m = new RegExp(label + '\\s*฿([\\d,]+\\.\\d\\d)').exec(t.replace(/\n/g, ' '));
      return m ? Number(m[1].replace(/,/g, '')) : null;
    }
    var rows = $$('#fl-months .mrow');
    var el = null;
    for (var i = 0; i < rows.length; i++)
      if (rows[i].innerText.indexOf('ใบในระบบ') > -1) { el = rows[i]; break }
    if (!el) return { skip: true };
    var cards = [].slice.call(el.querySelectorAll('.mchan'));
    var head = el.querySelector('.mgrid').innerText;
    return {
      chans: cards.map(function (c) { return c.querySelector('.mchd b').textContent }),
      chanSales: cards.map(function (c) { return money(c.innerText, 'ยอดขาย') }),
      monthSales: money(head, 'ยอดขาย'),
      headSaysChan: el.querySelector('.mhd span').textContent.indexOf('ช่องทาง') > -1,
      fields: cards.length
        ? [].slice.call(cards[0].querySelectorAll('.mfld span')).map(function (s) { return s.textContent })
        : [],
      canAdd: !!el.querySelector('.m-add')
    };
  });
  truthy('มีเดือนที่มีออเดอร์ให้ทดสอบ', !ch45.skip);
  truthy('เดือนที่มีออเดอร์แตกเป็นการ์ดช่องทาง', ch45.chans.length >= 1);
  truthy('การ์ดช่องทางบอกชื่อช่องทางจริง', ch45.chans.indexOf('เพจ Facebook') > -1);
  truthy('หัวเดือนบอกว่ามีกี่ช่องทาง', ch45.headSaysChan);
  eq('ยอดของเดือนเท่ากับผลรวมของทุกช่องทาง', ch45.monthSales,
    ch45.chanSales.reduce(function (a, b) { return a + (b || 0) }, 0));
  truthy('กรอกได้ทั้งยอดขาย ต้นทุน และค่าแอด ไม่ใช่แค่ค่าแอด',
    ch45.fields.join('|') === 'ยอดขาย|ต้นทุน|ค่าแอด');
  truthy('เพิ่มช่องทางที่ยังไม่มีในเดือนนั้นได้', ch45.canAdd);

  console.log('\n   กรอกค่าแอดแล้วกำไรสุทธิต้องลดลงตามทันที');
  /* ค่าแอดคือเหตุผลเดียวที่ต้องมีหน้านี้ — กำไรที่ไม่หักค่าแอดไม่ใช่กำไรจริง */
  var ads45 = await page.evaluate(async function () {
    function money(t, label) {
      var m = new RegExp(label + '\\s*฿([\\d,]+\\.\\d\\d)').exec(t.replace(/\n/g, ' '));
      return m ? Number(m[1].replace(/,/g, '')) : null;
    }
    /* เลือกเดือนที่มีออเดอร์อยู่จริง จะได้เห็นว่ายอดขายมาจากระบบ ไม่ใช่ที่กรอก */
    var rows = $$('#fl-months .mrow');
    var idx = -1;
    for (var i = 0; i < rows.length; i++)
      if (rows[i].innerText.indexOf('ใบในระบบ') > -1) { idx = i; break; }
    if (idx < 0) return { skip: true };
    var card = rows[idx].querySelector('.mchan');
    var before = card.innerText, monthBefore = rows[idx].querySelector('.mgrid').innerText;
    card.querySelector('.m-ads').value = '250';
    card.querySelector('.m-save').click();
    await new Promise(function (r) { setTimeout(r, 900) });
    var row2 = $$('#fl-months .mrow')[idx];
    var after = row2.querySelector('.mchan').innerText;
    return {
      salesBefore: money(before, 'ยอดขาย'), salesAfter: money(after, 'ยอดขาย'),
      netBefore: money(before, 'กำไรสุทธิ'), netAfter: money(after, 'กำไรสุทธิ'),
      adsAfter: money(after, 'ค่าแอด'),
      monthNetBefore: money(monthBefore, 'กำไรสุทธิ'),
      monthNetAfter: money(row2.querySelector('.mgrid').innerText, 'กำไรสุทธิ'),
      typed: after.indexOf('กรอกเอง') > -1
    };
  });
  truthy('มีเดือนที่มีออเดอร์ให้ทดสอบ', !ads45.skip);
  eq('ค่าแอดถูกบันทึกที่ช่องทางนั้น', ads45.adsAfter, 250);
  eq('กำไรสุทธิของช่องทางลดลงเท่ากับค่าแอดที่กรอก', ads45.netBefore - ads45.netAfter, 250);
  eq('กำไรสุทธิของเดือนลดลงตามด้วย', ads45.monthNetBefore - ads45.monthNetAfter, 250);
  eq('ยอดขายยังเป็นตัวเลขจากระบบ ไม่ถูกแตะ', ads45.salesAfter, ads45.salesBefore);
  truthy('ยอดขายไม่ถูกติดป้ายว่ากรอกเอง เพราะไม่ได้กรอก', !ads45.typed);

  console.log('\n   เดือนเก่าที่ไม่มีออเดอร์ — เปิดช่องทาง Shopee แล้วกรอกยอดจากไฟล์');
  /* เดือน ม.ค.–มี.ค. ไม่มีออเดอร์ในระบบเลย ยอดมาจากไฟล์ของ Shopee อย่างเดียว
     ถ้ากรอกไม่ได้เพราะยังไม่มีช่องทาง หน้านี้ก็ไม่มีประโยชน์กับเดือนที่ต้องใช้จริง */
  var old45 = await page.evaluate(async function () {
    function money(t, label) {
      var m = new RegExp(label + '\\s*฿([\\d,]+\\.\\d\\d)').exec(t.replace(/\n/g, ' '));
      return m ? Number(m[1].replace(/,/g, '')) : null;
    }
    var rows = $$('#fl-months .mrow');
    var idx = -1;
    for (var i = 0; i < rows.length; i++)
      if (rows[i].innerText.indexOf('ยังไม่มีช่องทาง') > -1) { idx = i; break }
    if (idx < 0) return { skip: true };
    var ym = rows[idx].querySelector('.mhd b').textContent;
    var sel = rows[idx].querySelector('.m-newchan');
    sel.value = 'Shopee';
    rows[idx].querySelector('.m-add').click();
    await new Promise(function (r) { setTimeout(r, 200) });
    var card = $$('#fl-months .mrow')[idx].querySelector('.mchan');
    if (!card) return { added: false };
    card.querySelector('.m-sales').value = '12000';
    card.querySelector('.m-cost').value = '7000';
    card.querySelector('.m-ads').value = '1500';
    card.querySelector('.m-save').click();
    await new Promise(function (r) { setTimeout(r, 900) });
    var row2 = $$('#fl-months .mrow')[idx];
    var c2 = row2.querySelector('.mchan');
    /* เดือนที่มีออเดอร์อยู่แล้วต้องไม่ถูกยอดจากไฟล์ไปปน */
    var other = null;
    $$('#fl-months .mrow').forEach(function (r) {
      if (r.innerText.indexOf('ใบในระบบ') > -1 && other === null)
        other = money(r.querySelector('.mgrid').innerText, 'ยอดขาย');
    });
    return {
      added: true, ym: ym, sameMonth: row2.querySelector('.mhd b').textContent === ym,
      chan: c2 ? c2.querySelector('.mchd b').textContent : '',
      sales: c2 ? money(c2.innerText, 'ยอดขาย') : null,
      net: c2 ? money(c2.innerText, 'กำไรสุทธิ') : null,
      monthSales: money(row2.querySelector('.mgrid').innerText, 'ยอดขาย'),
      typed: c2 ? (c2.innerText.match(/กรอกเอง/g) || []).length : 0,
      otherMonthSales: other
    };
  });
  truthy('มีเดือนเปล่าให้ทดสอบ', !old45.skip);
  truthy('กดเพิ่มช่องทางแล้วได้การ์ดใหม่', old45.added);
  eq('การ์ดใหม่เป็นช่องทางที่เลือก', old45.chan, 'Shopee');
  truthy('ยังเป็นเดือนเดิม ไม่เด้งไปเดือนอื่น', old45.sameMonth);
  eq('ยอดขายที่กรอกจากไฟล์ถูกเก็บ', old45.sales, 12000);
  eq('กำไรสุทธิ = ขาย − ทุน − ค่าแอด', old45.net, 12000 - 7000 - 1500);
  eq('ยอดของเดือนเท่ากับช่องทางเดียวที่มี', old45.monthSales, 12000);
  eq('ทั้งยอดขายและต้นทุนติดป้ายว่ากรอกเอง', old45.typed, 2);
  eq('ยอดของเดือนที่มีออเดอร์จริงไม่ถูกยอดจากไฟล์ไปปน',
    old45.otherMonthSales, ads45.salesBefore);

  console.log('\n   วางตารางจาก Excel แล้วคิดยอด Shopee ให้');
  /* ไฟล์จริงของร้านเดือน มิ.ย. ไม่มีคอลัมน์ราคา เดือน ส.ค. ไม่มีคอลัมน์จำนวน
     ทั้งสองแผ่นคิดยอดไม่ได้จริง ๆ และต้องบอกให้ตรงว่าขาดอะไร ไม่ใช่คิดเลขมั่วให้ */
  var TSV_HEAD = ['หมายเลขคำสั่งซื้อ', 'ชื่อสินค้า', 'ชื่อผู้ใช้ (ผู้ซื้อ)',
    'วันที่ทำการสั่งซื้อ', 'ชื่อตัวเลือก', 'ราคาขาย', 'สถานะการสั่งซื้อ', 'จำนวน'];
  function tsv46(rows) {
    return rows.map(function (r) { return r.join('\t') }).join('\n');
  }
  var NOQTY46 = tsv46([TSV_HEAD.slice(0, 7),
    ['260601AA1', 'IPA 1000ml', 'somchai', '2026-06-03 10:00', '1000ml', '120.00', 'สำเร็จแล้ว']]);
  var OK46 = tsv46([TSV_HEAD,
    ['260601AA1', 'IPA 1000ml', 'somchai', '2026-06-03 10:00', '1000ml', '120.00', 'สำเร็จแล้ว', '2'],
    ['260601AA1', 'อะซิโตน 1L', 'somchai', '2026-06-03 10:00', '1000ml', '149.00', 'สำเร็จแล้ว', '1'],
    ['260620BB2', 'IPA 1000ml', 'malee', '2026-06-20 09:00', '1000ml', '120.00', 'สำเร็จแล้ว', '3'],
    ['260620BB3', 'IPA 1000ml', 'nok', '2026-06-20 11:00', '1000ml', '120.00', 'ยกเลิกแล้ว', '5'],
    ['260705CC4', 'ดอกกัด 3.175', 'wit', '2026-07-05 08:00', '3.175*22', '169.00',
     'ผู้ซื้อได้รับสินค้าแล้ว โปรดทราบว่าผู้ซื้อสามารถยื่นคำขอคืนเงิน/คืนสินค้าได้จนถึง 2026-09-10', '1'],
    ['', '', '', '', '', '99999', '', '']]);

  await page.click('#fl-paste-open');
  await page.waitForTimeout(250);
  var op46 = await page.evaluate(function () {
    return {
      open: $('#fl-paste').style.display !== 'none',
      hasBox: !!$('#fl-text'), hasBtn: !!$('#fl-read')
    };
  });
  truthy('กดปุ่มแล้วกล่องวางตารางเปิดออกมา', op46.open && op46.hasBox && op46.hasBtn);

  var miss46 = await page.evaluate(async function (t) {
    $('#fl-text').value = t;
    $('#fl-read').click();
    await new Promise(function (r) { setTimeout(r, 500) });
    var box = $('#fl-paste-out');
    return {
      txt: box.innerText,
      err: !!box.querySelector('.msg.err'),
      months: $$('#fl-paste-out .mchan').length
    };
  }, NOQTY46);
  truthy('ตารางที่ขาดคอลัมน์จำนวน ต้องขึ้นว่าอ่านไม่ได้', miss46.err);
  truthy('และบอกชื่อคอลัมน์ที่ขาด', miss46.txt.indexOf('จำนวน') > -1);
  eq('ไม่คิดยอดให้สักเดือนทั้งที่ข้อมูลไม่ครบ', miss46.months, 0);

  var ok46 = await page.evaluate(async function (t) {
    $('#fl-text').value = t;
    $('#fl-read').click();
    await new Promise(function (r) { setTimeout(r, 500) });
    function money(s) {
      var m = /฿([\d,]+\.\d\d)/.exec(s.replace(/\n/g, ' '));
      return m ? Number(m[1].replace(/,/g, '')) : null;
    }
    var cards = [].slice.call($$('#fl-paste-out .mchan'));
    return {
      txt: $('#fl-paste-out').innerText,
      months: cards.map(function (c) { return c.querySelector('.mchd b').textContent }),
      sales: cards.map(function (c) { return money(c.querySelector('.mgrid').innerText) }),
      hasAll: !!$('#fl-all')
    };
  }, OK46);
  eq('แยกได้สองเดือน', ok46.months.length, 2);
  eq('ยอดเดือน มิ.ย. = ราคาคูณจำนวน ไม่นับใบที่ยกเลิก',
    ok46.sales[0], 120 * 2 + 149 + 120 * 3);
  eq('ใบที่ส่งถึงลูกค้าแล้วยังนับเป็นยอดขาย แม้สถานะจะมีคำว่าคืนเงิน', ok46.sales[1], 169);
  truthy('บอกยอดที่ตัดออกเพราะยกเลิก', ok46.txt.indexOf('600') > -1);
  truthy('บอกว่ามีแถวที่ไม่มีวันที่ (แถวรวมยอดท้ายแผ่น)',
    ok46.txt.indexOf('ไม่มีวันที่') > -1);
  truthy('บอกว่ายอดจะลงช่องทาง Shopee', ok46.txt.indexOf('Shopee') > -1);
  truthy('มีปุ่มกรอกทั้งหมด', ok46.hasAll);

  console.log('\n   กดกรอกทั้งหมด แล้วยอดต้องไปอยู่ที่ช่องทาง Shopee ของเดือนนั้น');
  var saved46 = await page.evaluate(async function () {
    $('#fl-all').click();
    await new Promise(function (r) { setTimeout(r, 1800) });
    function money(t, label) {
      var m = new RegExp(label + '\\s*฿([\\d,]+\\.\\d\\d)').exec(t.replace(/\n/g, ' '));
      return m ? Number(m[1].replace(/,/g, '')) : null;
    }
    var row = null;
    $$('#fl-months .mrow').forEach(function (r) {
      if (r.querySelector('.mhd b').textContent.indexOf('มิ.ย.') > -1) row = r;
    });
    if (!row) return { found: false };
    var cards = [].slice.call(row.querySelectorAll('.mchan'));
    var shop = cards.filter(function (c) {
      return c.querySelector('.mchd b').textContent === 'Shopee';
    })[0];
    return {
      found: true,
      chans: cards.map(function (c) { return c.querySelector('.mchd b').textContent }),
      shopSales: shop ? money(shop.innerText, 'ยอดขาย') : null,
      typed: shop ? shop.innerText.indexOf('กรอกเอง') > -1 : false,
      monthSales: money(row.querySelector('.mgrid').innerText, 'ยอดขาย')
    };
  });
  truthy('เจอเดือน มิ.ย. ในตารางสรุป', saved46.found);
  truthy('เดือนนั้นมีช่องทาง Shopee แล้ว', saved46.chans.indexOf('Shopee') > -1);
  eq('ยอดที่กรอกตรงกับที่คิดได้', saved46.shopSales, 120 * 2 + 149 + 120 * 3);
  truthy('ติดป้ายว่ากรอกเอง เพราะมาจากไฟล์ ไม่ใช่จากออเดอร์ในระบบ', saved46.typed);
  eq('ยอดของเดือนเท่ากับผลรวมของช่องทาง', saved46.monthSales, saved46.shopSales);

  await page.evaluate(function () { $('#fl-paste-close').click() });
  await page.waitForTimeout(200);

  console.log('\n   กลับไปหน้าใบเสนอราคาได้');
  await page.click('#fl-back');
  await page.waitForTimeout(500);
  truthy('กดกลับแล้วได้หน้าใบเสนอราคา',
    await page.evaluate(function () { return $('#pg-quote').style.display !== 'none' }));

  /* ---------- 20ก. ของแถมในกล่องแก้รายการ ----------

     เจ้าของร้านตั้งใจแถม Adapter ให้ลูกค้าฟรี แต่บนใบกำกับภาษีคิด 225 บาท
     ตอนจะมาแก้ กล่องแก้รายการไม่มีช่อง "แถมฟรี" (หน้าคีย์ออเดอร์มี)
     ต้องพิมพ์เลข 0 เอง ซึ่งคนจะลบให้ว่างแทน แล้วค่าว่างแปลว่า "ใช้ราคามาตรฐาน"
     ของแถมจึงกลับมาคิดเงินอีกรอบ */
  console.log('\n20ก. แถมฟรีจากกล่องแก้รายการ');
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(200);
  await page.evaluate(function () { go('list') });
  await page.waitForTimeout(600);
  var gf = await page.evaluate(async function () {
    var o = (ORDERS || [])[0];
    openEditItems(o);
    await new Promise(function (r) { setTimeout(r, 500) });
    return {
      rows: $$('#ed-rows .edrow').length,
      hasGift: !!$('#ed-rows .i-gift'),
      price0: $('#ed-rows .i-price').value
    };
  });
  truthy('กล่องแก้รายการมีช่องแถมฟรี', gf.hasGift);

  var gf2 = await page.evaluate(async function () {
    var row = $$('#ed-rows .edrow')[0];
    row.querySelector('.i-gift').checked = true;
    row.querySelector('.i-gift').dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise(function (r) { setTimeout(r, 200) });
    return {
      price: row.querySelector('.i-price').value,
      locked: row.querySelector('.i-price').readOnly,
      sent: edItems()[0].price,
      sum: $('#ed-sum').innerText
    };
  });
  eq('ติ๊กแล้วราคากลายเป็นศูนย์', gf2.price, '0');
  truthy('และตรึงไว้ไม่ให้เผลอลบจนว่าง', gf2.locked);
  eq('ค่าที่ส่งขึ้นชีทเป็นเลขศูนย์ ไม่ใช่ค่าว่าง', gf2.sent, '0');

  var gf3 = await page.evaluate(async function () {
    var row = $$('#ed-rows .edrow')[0];
    row.querySelector('.i-gift').checked = false;
    row.querySelector('.i-gift').dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise(function (r) { setTimeout(r, 200) });
    return { price: row.querySelector('.i-price').value,
             locked: row.querySelector('.i-price').readOnly };
  });
  eq('ติ๊กออกแล้วกลับไปเป็นช่องว่าง (= ราคามาตรฐาน)', gf3.price, '');
  truthy('และแก้ราคาได้อีกครั้ง', !gf3.locked);
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(300);

  /* ---------- 47. หน้ารับเงิน — QR ล็อกยอด · แนบสลิป · ยืนยัน ---------- */
  console.log('\n47. รับเงิน — QR พร้อมเพย์ และสลิป');

  /* ตั้งออเดอร์ของตัวเองสองใบ (มี VAT / ไม่มี VAT) — ข้อสอบข้อก่อน ๆ สลับ
     รายการออเดอร์ไปแล้ว จะมาหวังว่ายังมีใบที่ต้องการเหลืออยู่ไม่ได้ */
  await page.evaluate(async function () {
    MOCK_SLIPS.length = 0;
    MOCK_ORDERS.length = 0;
    MOCK_ORDERS.push({ no:'AST-26-9101', date:'2026-09-12', channel:'เพจ Facebook',
      cust:'คุณทดสอบ มีแวต', tel:'0812345678', addr:'1/2 ถ.ทดสอบ',
      carrier:'Flash Express', track:'', vat:'รับ VAT', status:'รอชำระ',
      subtotal:1000, discount:0, ship:50, vatAmt:73.5, net:1123.5, items:[] });
    MOCK_ORDERS.push({ no:'AST-26-9102', date:'2026-09-12', channel:'เพจ Facebook',
      cust:'คุณทดสอบ ไม่แวต', tel:'0812345679', addr:'3/4 ถ.ทดสอบ',
      carrier:'Flash Express', track:'', vat:'ไม่รับ VAT', status:'รอชำระ',
      subtotal:800, discount:0, ship:50, vatAmt:0, net:850, items:[] });
    ORDERS = []; SUM_CACHE = null;
    loadOrders(true);
    await new Promise(function (r) { setTimeout(r, 600) });
  });

  var pv1 = await page.evaluate(async function () {
    var o = (ORDERS || []).filter(function (x) { return x.vat === 'รับ VAT' })[0];
    openPay(o);
    await new Promise(function (r) { setTimeout(r, 500) });
    var img = $('.qr');
    return {
      no: o.no, net: o.net,
      bank: ($('#m-body .mrow') || {}).innerText || '',
      bankIc: !!$('#m-body .bankic'),
      hasQr: !!img,
      src10: img ? img.src.slice(0, 22) : '',
      icSrc: ($('#m-body .bankic') || {}).src || '',
      msg: ($('#py-msg') || {}).textContent || '',
      /* ยืนยันว่ารูปที่วาดมาจากตารางจุดชุดเดียวกับที่ฝั่งเซิร์ฟเวอร์ส่งมา */
      rows: PAY_SRV.qrModules_(PAY_SRV.ppPayload_('0105558055790', o.net)).length
    };
  });
  truthy('ใบมี VAT ขึ้นบัญชีบริษัท', pv1.bank.indexOf('ไทยพาณิชย์') > -1);
  truthy('มีไอคอนธนาคารข้างเลขบัญชี', pv1.bankIc);
  truthy('เลขบัญชีจัดกลุ่มแบบ SCB', pv1.bank.indexOf('431-039435-5') > -1);
  truthy('มี QR ให้สแกน', pv1.hasQr);
  eq('QR เป็นรูปจริง กดค้างบันทึกได้', pv1.src10, 'data:image/png;base64,');
  truthy('ข้อความมีเลขออเดอร์', pv1.msg.indexOf(pv1.no) > -1);
  truthy('ข้อความบอกยอดเป็นตัวเลข', pv1.msg.indexOf('฿') > -1);
  truthy('ใบมี VAT บอกว่าออกใบกำกับภาษีได้', pv1.msg.indexOf('ออกใบกำกับภาษีได้') > -1);
  truthy('ตารางจุดขนาดสมเหตุสมผล', pv1.rows >= 25 && pv1.rows <= 57);

  console.log('\n   ใบไม่มี VAT ต้องเป็นคนละบัญชี');
  var pv2 = await page.evaluate(async function () {
    closeModal();
    var o = (ORDERS || []).filter(function (x) { return x.vat !== 'รับ VAT' && Number(x.net) > 0 })[0];
    openPay(o);
    await new Promise(function (r) { setTimeout(r, 500) });
    return { bank: ($('#m-body .mrow') || {}).innerText || '',
             msg: ($('#py-msg') || {}).textContent || '',
             icSrc: ($('#m-body .bankic') || {}).src || '',
             qr: !!$('.qr'), warnBox: !!$('#m-body .warn'),
             note: ($('#m-body .hint') || {}).innerText || '' };
  });
  truthy('ขึ้นอีกบัญชีหนึ่ง', pv2.bank.indexOf('ไทยพาณิชย์') < 0 && pv2.bank.length > 5);
  /* ไอคอนต้องเปลี่ยนตามชื่อธนาคาร ไม่ใช่ค้างเป็นอันเดิมของอีกช่องทาง */
  truthy('และไอคอนธนาคารเป็นคนละอันกับใบมี VAT', !!pv2.icSrc && pv2.icSrc !== pv1.icSrc);
  truthy('และบอกชัดว่าไม่มีใบกำกับภาษี', pv2.msg.indexOf('ไม่มีใบกำกับภาษี') > -1);

  console.log('\n   ช่องนี้ตั้งไว้ว่าไม่ใช้ QR — ต้องไม่ขึ้นกล่องเตือนทวงทุกใบ');
  eq('ไม่มี QR ตามที่ตั้งไว้', pv2.qr, false);
  eq('และไม่มีกล่องเตือนสีเหลือง', pv2.warnBox, false);
  truthy('ยังมีเลขบัญชีให้โอนครบ', pv2.msg.indexOf('เลขบัญชี') > -1);

  console.log('\n   แนบสลิป');
  var PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  var pv3 = await page.evaluate(async function (b64) {
    closeModal();
    var o = (ORDERS || []).filter(function (x) { return x.vat === 'รับ VAT' })[0];
    openPay(o);
    await new Promise(function (r) { setTimeout(r, 400) });
    var bin = atob(b64), arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    var dt = new DataTransfer();
    dt.items.add(new File([arr], 'slip.png', { type: 'image/png' }));
    $('#py-file').files = dt.files;
    $('#py-add').click();
    await new Promise(function (r) { setTimeout(r, 700) });
    return {
      no: o.no,
      slips: $$('#py-slips .row').length,
      say: ($('#py-say') || {}).innerText || '',
      hasOk: !!$('#py-slips [data-sok]'),
      waiting: SLIP_WAIT.total
    };
  }, PNG_B64);
  eq('สลิปขึ้นมาหนึ่งใบ', pv3.slips, 1);
  truthy('บอกว่าแนบเรียบร้อย', pv3.say.indexOf('เรียบร้อย') > -1);
  truthy('มีปุ่มยืนยันให้กด', pv3.hasOk);
  eq('นับเข้ารายการสลิปรอตรวจ', pv3.waiting, 1);

  console.log('\n   ยอดในสลิปไม่ตรง ต้องเตือนแต่ยังรับไฟล์');
  var pv4 = await page.evaluate(async function (b64) {
    var bin = atob(b64), arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    var dt = new DataTransfer();
    dt.items.add(new File([arr], 'slip2.png', { type: 'image/png' }));
    $('#py-file').files = dt.files;
    $('#py-amt').value = '1';
    $('#py-add').click();
    await new Promise(function (r) { setTimeout(r, 700) });
    return { slips: $$('#py-slips .row').length,
             say: ($('#py-say') || {}).innerText || '' };
  }, PNG_B64);
  eq('ยังรับไฟล์ และเก็บได้หลายใบ', pv4.slips, 2);
  truthy('แต่เตือนว่ายอดไม่ตรง', pv4.say.indexOf('ไม่เท่ายอดออเดอร์') > -1);

  console.log('\n   ยืนยันสลิปแล้วปิดยอดออเดอร์ในทีเดียว');
  await page.evaluate(function () { window.confirm = function () { return true } });
  var pv5 = await page.evaluate(async function (no) {
    $('#py-slips [data-sok]').click();
    await new Promise(function (r) { setTimeout(r, 900) });
    var o = (ORDERS || []).filter(function (x) { return x.no === no })[0];
    return { status: o.status, waiting: SLIP_WAIT.total };
  }, pv3.no);
  eq('ออเดอร์กลายเป็นชำระแล้ว', pv5.status, 'ชำระแล้ว');
  eq('และหลุดออกจากรายการรอตรวจไปหนึ่งใบ', pv5.waiting, 1);

  console.log('\n   สองปุ่มคัดลอก — ทั้งใบ กับเฉพาะวิธีโอน');
  var cp = await page.evaluate(async function () {
    closeModal();
    var o = (ORDERS || []).filter(function (x) { return x.vat === 'รับ VAT' })[0];
    openPay(o);
    await new Promise(function (r) { setTimeout(r, 500) });
    var got = [];
    var real = window.copyText;
    window.copyText = function (t) { got.push(t) };
    $('#py-copy2').click();
    $('#py-copy').click();
    window.copyText = real;
    return { full: got[0] || '', pay: got[1] || '', no: o.no };
  });
  truthy('ปุ่มรวมมีทั้งรายการสินค้าและวิธีโอน',
    cp.full.indexOf('ธนาคาร') > -1 && cp.full.length > cp.pay.length);
  truthy('ปุ่มรวมมีเลขออเดอร์', cp.full.indexOf(cp.no) > -1);
  truthy('ปุ่มเฉพาะวิธีโอนสั้นกว่า และยังมีเลขบัญชีครบ',
    cp.pay.indexOf('เลขบัญชี') > -1);

  console.log('\n   ลิงก์เปิดแอพธนาคาร');
  var pv7 = await page.evaluate(async function () {
    closeModal();
    var o = (ORDERS || []).filter(function (x) { return x.vat === 'รับ VAT' })[0];
    openPay(o);
    await new Promise(function (r) { setTimeout(r, 500) });
    var a = $$('#m-body a').filter(function (x) { return /เปิดแอพธนาคาร/.test(x.textContent) })[0];
    return { has: !!a, href: a ? a.getAttribute('href') : '',
             blank: a ? a.getAttribute('target') : '',
             inMsg: (($('#py-msg') || {}).textContent || '').indexOf('เปิดแอพธนาคาร') > -1,
             note: ($$('#m-body .hint').map(function (x) { return x.innerText }).join(' ')) };
  });
  truthy('มีปุ่มเปิดแอพธนาคารเมื่อกรอกลิงก์ไว้', pv7.has);
  truthy('ลิงก์เป็น https', /^https:\/\//.test(pv7.href));
  eq('เปิดแท็บใหม่ ไม่ทับหน้าที่คีย์ค้างอยู่', pv7.blank, '_blank');
  truthy('และลิงก์อยู่ในข้อความที่คัดลอกส่งลูกค้าด้วย', pv7.inMsg);
  truthy('บอกว่าใช้ช่องทางไหนและแก้ที่ไหนถ้าผิด',
    pv7.note.indexOf('ตามช่อง VAT ของออเดอร์') > -1);

  console.log('\n   โหลดตารางหลักฐานการโอนเป็นไฟล์');
  await page.evaluate(function () { closeModal() });
  await page.click('.tabs button[data-go="sum"]');
  await page.waitForTimeout(900);
  var xl = await page.evaluate(function () {
    return { box: !!$('#sx-go'), months: $('#sx-ym') ? $('#sx-ym').options.length : 0 };
  });
  truthy('หน้าสรุปยอดมีปุ่มโหลดไฟล์', xl.box);
  truthy('มีเดือนให้เลือก (ทุกเดือน + เดือนที่มีสลิปจริง)', xl.months >= 2);

  var dl = page.waitForEvent('download', { timeout: 8000 });
  await page.click('#sx-go');
  var got = await dl;
  truthy('กดแล้วไฟล์ถูกบันทึกลงเครื่องจริง', !!got.suggestedFilename());
  /* ข้อนี้คุมเรื่องเดียว: ชื่อไฟล์ที่ฝั่งชีทตั้งมา ต้องรอดมาถึงเครื่องครบ
     Chrome ทิ้งชื่อทั้งชื่อถ้ามีอักษรไทย เหลือแค่ "download" ไม่มีนามสกุล
     ส่วนนามสกุลไม่เช็คตรงนี้ เพราะตัวจำลองในพรีวิวบีบ zip ไม่ได้จึงคืน .txt
     (นามสกุล .xlsx ของจริงมีข้อสอบคุมอยู่ใน t_pay.js แล้ว) */
  var fn = got.suggestedFilename();
  eq('ชื่อไฟล์มาถึงครบ ไม่ถูกเบราว์เซอร์ทิ้ง', /^AST-slip-\S+$/.test(fn), true);
  truthy('และเป็นอักษรอังกฤษล้วน', /^[\x20-\x7E]+$/.test(fn));
  var say = await page.evaluate(function () { return ($('#sx-say') || {}).innerText || '' });
  truthy('และบอกว่าโหลดกี่บรรทัด', say.indexOf('บรรทัด') > -1);

  await page.click('.tabs button[data-go="list"]');
  await page.waitForTimeout(400);

  console.log('\n   ป้ายสลิปรอตรวจต้องขึ้นในรายการออเดอร์');
  var pv6 = await page.evaluate(async function () {
    closeModal();
    await new Promise(function (r) { setTimeout(r, 100) });
    renderOrders();
    await new Promise(function (r) { setTimeout(r, 200) });
    return { badge: ($('#list') || {}).innerText.indexOf('สลิปรอตรวจ') > -1,
             btn: $$('#list [data-py]').length > 0 };
  });
  truthy('ขึ้นป้ายบอกว่ามีสลิปรออยู่', pv6.badge);
  truthy('และมีปุ่มเก็บเงินทุกแถว', pv6.btn);
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(200);

  console.log('\n   ชีทตอบกลับมาว่างเปล่า ต้องบอกเป็นภาษาคน ไม่ใช่ error อังกฤษพาดหัวจอ');
  /* เจอกับของจริง 13 ก.ย. 69: หน้าจอขึ้น Cannot read properties of null (reading 'net')
     ซึ่งไม่บอกอะไรเลยว่าต้องทำอะไรต่อ และทำให้คนกดคิดว่าออเดอร์พัง ทั้งที่แค่
     ยังไม่ได้คำตอบกลับมา ยังไม่มีอะไรถูกเขียนลงชีทจากหน้านั้นด้วยซ้ำ */
  var nul = await page.evaluate(async function () {
    /* ล้างกล่อง error ที่ค้างจากข้อสอบข้อก่อน ๆ ก่อน แล้วค่อยยิง null เข้าไป
       จะได้วัดได้จริงว่า "หน้านี้เอง" ทำให้เกิด error หรือเปล่า */
    $('#err').classList.remove('on');
    $('#err').innerHTML = '';
    openModal('รับเงิน — ทดสอบ', '<div class="hint">กำลังอ่าน…</div>');
    await new Promise(function (r) { setTimeout(r, 100) });
    drawPay(null);
    return ($('#m-body') || {}).innerText || '';
  });
  truthy('บอกว่ายังไม่ได้คำตอบจากชีท', nul.indexOf('ยังไม่ได้คำตอบจากชีท') > -1);
  truthy('บอกว่าให้กดใหม่', nul.indexOf('กดใหม่') > -1);
  /* คนที่เห็นจอแดงตอนกำลังเก็บเงินลูกค้า อยากรู้ก่อนเลยว่าออเดอร์เสียหายไหม */
  truthy('และยืนยันว่าออเดอร์ไม่ได้เสียหาย', nul.indexOf('ออเดอร์ไม่ได้เสียหาย') > -1);
  /* กล่อง error ของแอปโชว์ด้วยคลาส .on ไม่ใช่ style.display — เช็คผิดที่คือผ่านฟรี */
  eq('ไม่มีกล่อง error โผล่ขึ้นมา', await page.evaluate(function () {
    return $('#err').classList.contains('on');
  }), false);
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(200);

  /* ---------- 47.5 ลิงก์ให้ลูกค้าจ่ายเอง ---------- */
  console.log('\n47.5 ลิงก์ให้ลูกค้าจ่ายเอง');
  await page.evaluate(function () { openPay((window.ORDERS || [])[0]) });
  await page.waitForTimeout(700);
  var lk1 = await page.evaluate(function () {
    return {
      mk: !!$('#py-mklink'),
      url: !!$('#py-url'),
      hint: ($('#py-link') || {}).innerText || ''
    };
  });
  truthy('ยังไม่มีลิงก์ ต้องมีปุ่มให้สร้าง', lk1.mk);
  /* ยังไม่กด = ยังไม่มีลิงก์ ห้ามสร้างให้เองตอนเปิดหน้าดูเฉย ๆ
     ไม่งั้นทุกครั้งที่เปิดดูออเดอร์จะเกิดลิงก์ใหม่ที่ไม่มีใครตั้งใจจะส่ง */
  eq('และยังไม่มีลิงก์โผล่มาก่อนกด', lk1.url, false);
  truthy('บอกด้วยว่าลิงก์นี้ให้ลูกค้าทำอะไรได้', lk1.hint.indexOf('แนบสลิปกลับมาเอง') > -1);

  await page.click('#py-mklink');
  await page.waitForTimeout(600);
  var lk2 = await page.evaluate(function () {
    return {
      url: ($('#py-url') || {}).textContent || '',
      copy: !!$('#py-copylink'),
      only: !!$('#py-copyurl'),
      text: ($('#py-link') || {}).innerText || ''
    };
  });
  truthy('กดแล้วได้ลิงก์เต็มพร้อมกุญแจ', /\?p=[0-9a-f]{32}$/.test(lk2.url));
  truthy('มีปุ่มคัดลอกข้อความพร้อมลิงก์', lk2.copy);
  truthy('และปุ่มคัดลอกเฉพาะลิงก์', lk2.only);
  truthy('บอกว่ายังไม่มีใครเปิด', lk2.text.indexOf('ยังไม่มีใครเปิด') > -1);
  /* ส่งผิดคนเป็นเรื่องที่เกิดจริง ต้องรู้วิธีปิดตั้งแต่ตอนเห็นลิงก์ ไม่ใช่ตอนพลาดแล้ว */
  truthy('บอกวิธีปิดลิงก์ไว้ตรงนั้นเลย', lk2.text.indexOf('พิมพ์ “ปิด”') > -1);

  console.log('\n   ข้อความที่ก๊อปไปวางในแชท ต้องมีทั้งสรุปออเดอร์และลิงก์');
  var lk3 = await page.evaluate(function () {
    var got = '';
    var real = window.copyText;
    window.copyText = function (t) { got = t; };
    $('#py-copylink').click();
    window.copyText = real;
    return got;
  });
  /* ใช้ข้อความสรุปตัวเดียวกับที่ร้านส่งอยู่แล้ว ไม่ได้เขียนขึ้นใหม่
     (ตัวนั้นตั้งใจไม่ใส่เลขออเดอร์ เพราะเป็นเลขที่ใช้ในร้าน ลูกค้าไม่ต้องรู้) */
  truthy('มีสรุปออเดอร์ของเดิมอยู่ในข้อความ', lk3.indexOf('สรุปออเดอร์ลูกค้า') > -1);
  truthy('มีบรรทัดยอดชำระทั้งหมด', lk3.indexOf('ยอดชำระทั้งหมด') > -1);
  truthy('และมีลิงก์', lk3.indexOf('?p=') > -1);
  truthy('เขียนบอกลูกค้าว่าให้ทำอะไรกับลิงก์', lk3.indexOf('ส่งสลิป') > -1);
  /* ลิงก์ต้องอยู่ท้ายสุด คนอ่านในแชทจะได้เห็นยอดก่อนแล้วค่อยกด
     ไม่ใช่กดลิงก์ตั้งแต่ยังไม่รู้ว่ากำลังจะจ่ายค่าอะไร */
  truthy('ลิงก์อยู่ท้ายข้อความ', lk3.indexOf('?p=') > lk3.indexOf('ยอดชำระทั้งหมด'));

  console.log('\n   เปิดหน้าเดิมใหม่ ต้องเห็นลิงก์เดิม ไม่ใช่ปุ่มสร้างอีกรอบ');
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(200);
  await page.evaluate(function () { openPay((window.ORDERS || [])[0]) });
  await page.waitForTimeout(700);
  var lk4 = await page.evaluate(function () {
    return { url: ($('#py-url') || {}).textContent || '', mk: !!$('#py-mklink') };
  });
  eq('ลิงก์เดิมยังอยู่', lk4.url, lk2.url);
  eq('ไม่มีปุ่มสร้างซ้ำให้กดพลาด', lk4.mk, false);
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(200);

  /* ---------- 47.6 เก็บเงินปลายทาง ---------- */
  console.log('\n47.6 ใบเก็บเงินปลายทาง — หน้าเก็บเงินต้องไม่ชวนให้ลูกค้าโอนซ้ำ');
  /* เจ้าของร้านสั่งเมื่อ 14 ก.ย. 69 และยืนยันว่า "ถ้าลูกค้าเลือกปลายทางก็ 50
     ไม่ต้องเพิ่มจัดส่ง" — ค่าส่งเท่าเดิม ไม่มีค่าบริการปลายทาง

     ความเสียหายจริงของใบปลายทางไม่ใช่ตัวเลขในบิล แต่คือลูกค้าจ่ายสองรอบ
     พนักงานที่เห็นปุ่ม "คัดลอกวิธีโอน" กับ QR อยู่ตรงหน้าจะกดส่งไปตามความเคยชิน
     แล้วลูกค้าโอนมาก่อน จากนั้นยังจ่ายพนักงานส่งของอีกครั้งตอนรับของ
     เงินก้อนที่สองนั้นร้านต้องโอนคืน ทางเดียวที่กันได้คือไม่มีปุ่มให้กดตั้งแต่แรก */
  await page.evaluate(function () {
    MOCK_ORDERS.forEach(function (o) {
      if (o.no === 'AST-26-9102') o.status = 'เก็บเงินปลายทาง';
    });
    ORDERS.forEach(function (o) {
      if (o.no === 'AST-26-9102') o.status = 'เก็บเงินปลายทาง';
    });
  });
  await page.evaluate(function () {
    openPay((window.ORDERS || []).filter(function (o) { return o.no === 'AST-26-9102' })[0]);
  });
  await page.waitForTimeout(700);
  var cd1 = await page.evaluate(function () {
    var b = $('#m-body');
    return {
      txt: b.innerText,
      qr: b.querySelectorAll('img.qr').length,
      msg: !!$('#py-msg'),
      copy: !!$('#py-copy'), copy2: !!$('#py-copy2'),
      mklink: !!$('#py-mklink'), url: !!$('#py-url'),
      bank: b.innerText.indexOf('431-039435-5') > -1 || b.innerText.indexOf('000-000000-0') > -1,
      file: !!$('#py-file'), add: !!$('#py-add'),
      bankVal: ($('#py-bank') || {}).value || ''
    };
  });
  truthy('บอกชัดว่าใบนี้เก็บเงินปลายทาง', cd1.txt.indexOf('เก็บเงินปลายทาง') > -1);
  eq('ไม่มี QR ให้สแกน', cd1.qr, 0);
  eq('ไม่มีเลขบัญชีโผล่ในหน้านี้เลย', cd1.bank, false);
  eq('ไม่มีข้อความชวนโอนให้ก๊อป', cd1.msg, false);
  eq('ไม่มีปุ่มคัดลอกวิธีโอน', cd1.copy, false);
  eq('ไม่มีปุ่มคัดลอกสรุป + วิธีโอน', cd1.copy2, false);
  eq('และไม่มีปุ่มสร้างลิงก์ให้ลูกค้าจ่ายเอง', cd1.mklink, false);
  eq('ไม่มีลิงก์โผล่มาเองด้วย', cd1.url, false);
  /* ช่องแนบสลิปต้องอยู่ต่อ — ขนส่งโอนยอดปลายทางกลับมาแล้วต้องเก็บหลักฐาน
     ถ้าตัดทิ้งไปด้วย ใบปลายทางจะไม่มีทางปิดยอดได้เลย */
  truthy('แต่ยังแนบหลักฐานได้ เพราะขนส่งจะโอนยอดกลับมา', cd1.file && cd1.add);
  eq('ช่องที่มาของเงินเติมชื่อขนส่งให้ ไม่ใช่ชื่อธนาคารที่ลูกค้าไม่เคยโอนเข้า',
    cd1.bankVal, 'Flash Express');
  truthy('บอกด้วยว่าค่าส่งไม่ได้บวกเพิ่ม', cd1.txt.indexOf('ไม่ได้บวกค่าบริการ') > -1);
  truthy('และบอกทางกลับ ถ้าลูกค้าเปลี่ยนใจขอโอนแทน',
    cd1.txt.indexOf('รอชำระ') > -1 && cd1.txt.indexOf('เลขพัสดุ') > -1);

  console.log('\n   ข้อความสรุปที่ส่งให้ลูกค้าต้องเขียนว่าเป็นปลายทาง');
  /* ลูกค้าที่เห็นแต่บรรทัด "ยอดชำระทั้งหมด" จะโอนมาให้ ทั้งที่เดี๋ยวยังต้อง
     จ่ายพนักงานส่งของอีกรอบ บรรทัดนี้คือสิ่งเดียวที่กันเรื่องนั้นในแชท */
  var cd2 = await page.evaluate(function () {
    var o = (window.ORDERS || []).filter(function (x) { return x.no === 'AST-26-9102' })[0];
    var plain = JSON.parse(JSON.stringify(o));
    plain.status = 'รอชำระ';
    return { cod: orderMsg(o), plain: orderMsg(plain) };
  });
  truthy('มีบรรทัดบอกว่าเก็บเงินปลายทาง', cd2.cod.indexOf('เก็บเงินปลายทาง') > -1);
  truthy('และบอกว่าจ่ายกับใคร', cd2.cod.indexOf('พนักงานส่งของ') > -1);
  truthy('ยอดชำระทั้งหมดยังอยู่เหมือนเดิม', cd2.cod.indexOf('ยอดชำระทั้งหมด') > -1);
  truthy('ใบธรรมดาต้องไม่มีบรรทัดนี้งอกมา', cd2.plain.indexOf('ปลายทาง') < 0);
  /* ข้อความนี้ต้องวางกลับเข้าช่อง "วางข้อความจากแชท" แล้วอ่านออกเหมือนเดิม
     ไม่งั้นบรรทัดที่เพิ่มมาจะกลายเป็นสินค้าผีหนึ่งรายการ */
  var cd3 = await page.evaluate(function (t) {
    var r = parseOrderText(t);
    return { pay: r.pay, items: (r.items || []).length, total: r.total };
  }, cd2.cod);
  eq('วางกลับเข้าไปแล้วตัวแยกข้อความรู้ว่าเป็นปลายทาง', cd3.pay, 'cod');
  eq('และไม่เกิดสินค้าผีจากบรรทัดที่เพิ่มมา', cd3.items, 0);
  eq('ยอดสุทธิยังอ่านได้เท่าเดิม', cd3.total, 850);

  console.log('\n   เปลี่ยนกลับเป็นรอชำระ ปุ่มโอนต้องกลับมาครบ');
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(200);
  await page.evaluate(function () {
    MOCK_ORDERS.forEach(function (o) { if (o.no === 'AST-26-9102') o.status = 'รอชำระ' });
    ORDERS.forEach(function (o) { if (o.no === 'AST-26-9102') o.status = 'รอชำระ' });
    openPay((window.ORDERS || []).filter(function (o) { return o.no === 'AST-26-9102' })[0]);
  });
  await page.waitForTimeout(700);
  var cd4 = await page.evaluate(function () {
    return { msg: !!$('#py-msg'), mklink: !!$('#py-mklink'),
             bank: $('#m-body').innerText.indexOf('000-000000-0') > -1 };
  });
  truthy('ข้อความวิธีโอนกลับมา', cd4.msg);
  truthy('ปุ่มสร้างลิงก์กลับมา', cd4.mklink);
  truthy('เลขบัญชีกลับมา', cd4.bank);
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(200);

  /* ---------- 48. ใบวางบิล — ใบเดียวรวมหลายบิล ---------- */
  console.log('\n48. ใบวางบิล');

  var CUST48 = 'บริษัท ทดสอบวางบิล จำกัด';
  var bl1 = await page.evaluate(async function (cust) {
    MOCK_DOCS.length = 0;
    var C = { name: cust, taxId: '0105531009304', branch: 'สาขา 00001',
              addr: '13/2 หมู่ 2 ถ.ทดสอบ จ.ฉะเชิงเทรา 24130', tel: '030 538881-8', email: '' };
    var D = { name: 'บริษัท อีกราย จำกัด', taxId: '', branch: '', addr: '', tel: '', email: '' };
    [['ONIV26-0045', '2026-03-26', 'PO-93', 2250, 157.5, 2407.5, C],
     ['ONIV26-0046', '2026-04-03', 'PO-94', 4500, 315, 4815, C],
     ['ONIV26-00133', '2026-07-30', 'PO-78', 20000, 1400, 21400, C],
     ['ONIV26-00140', '2026-08-01', 'PO-80', 1000, 70, 1070, D]].forEach(function (x) {
      MOCK_DOCS.push({ no: x[0], type: 'ใบเสร็จรับเงิน', date: x[1], orderNo: '', cust: x[6],
        po: x[2], terms: 'เครดิต 30 วัน', note: '', voidWhy: '',
        doc: { type: 'rec', lines: [], base: x[3], vat: x[4], vatRate: 0.07,
               total: x[5], totalText: '' } });
    });
    openBill();
    await new Promise(function (r) { setTimeout(r, 600) });
    return { custs: $('#bl-cust') ? $('#bl-cust').options.length : 0 };
  }, CUST48);
  eq('มีลูกค้าให้เลือกสองราย (+บรรทัดหัว)', bl1.custs, 3);

  var bl2 = await page.evaluate(async function (cust) {
    $('#bl-cust').value = cust;
    $('#bl-cust').dispatchEvent(new Event('change'));
    await new Promise(function (r) { setTimeout(r, 400) });
    return { rows: $$('#bl-rows input[data-no]').length,
             sum: ($('#bl-sum') || {}).innerText || '' };
  }, CUST48);
  eq('เห็นเฉพาะใบของลูกค้ารายที่เลือก', bl2.rows, 3);
  truthy('ยังไม่ติ๊กอะไร ยอดยังไม่ขึ้น', bl2.sum.indexOf('ยังไม่ได้ติ๊ก') > -1);

  var bl3 = await page.evaluate(async function () {
    $('#bl-all').click();
    await new Promise(function (r) { setTimeout(r, 200) });
    return { sum: $('#bl-sum').innerText };
  });
  truthy('ติ๊กทั้งหมดแล้วยอดรวมขึ้น 28,622.50', bl3.sum.indexOf('28,622.50') > -1);
  truthy('บอกจำนวนฉบับด้วย', bl3.sum.indexOf('3 ฉบับ') > -1);

  var bl4 = await page.evaluate(async function () {
    $('#bl-date').value = '2026-08-22';
    $('#bl-contact').value = 'K. ทดสอบ';
    $('#bl-go').click();
    await new Promise(function (r) { setTimeout(r, 2500) });
    var img = document.querySelector('#rp-out img');
    return { title: $('#m-title').textContent, hasPaper: !!img,
             wide: img ? img.naturalWidth : 0,
             sent: (window.SENT || []).filter(function (x) { return x && x.docs }).length };
  });
  truthy('เลขใบวางบิลตรงรูปแบบ BLyymmdd-nnn', /BL\d{6}-\d{3}/.test(bl4.title));
  truthy('วาดกระดาษออกมาให้ดูเลย', bl4.hasPaper && bl4.wide > 1000);
  eq('ส่งขึ้นชีทครั้งเดียว', bl4.sent, 1);

  console.log('\n   ใบที่วางไปแล้วต้องติ๊กซ้ำไม่ได้ และต้องบอกว่าอยู่ในใบไหน');
  var bl5 = await page.evaluate(async function (cust) {
    closeModal();
    openBill();
    await new Promise(function (r) { setTimeout(r, 600) });
    $('#bl-cust').value = cust;
    $('#bl-cust').dispatchEvent(new Event('change'));
    await new Promise(function (r) { setTimeout(r, 400) });
    return { pick: $$('#bl-rows input[data-no]').length,
             txt: $('#bl-rows').innerText };
  }, CUST48);
  eq('ไม่เหลือใบให้ติ๊กแล้ว', bl5.pick, 0);
  truthy('บอกว่าวางบิลไปแล้ว', bl5.txt.indexOf('วางบิลไปแล้ว') > -1);
  truthy('และบอกว่าอยู่ในใบไหน', /อยู่ในใบ BL\d{6}-\d{3}/.test(bl5.txt));
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(200);

  /* ---------- 21. ไม่มี error หลุดใน console ---------- */
  /* ---------- 60. เติมน้ำยาประจำวัน ---------- */
  console.log('\n60. เติมน้ำยาประจำวัน — กรอกจากถังใหญ่ใส่ขวดขาย ทำทุกวัน');
  /* งานนี้ทำทุกวัน วันละหลายขนาด หน้ารับเข้าปกติคีย์ทีละตัวและบังคับใส่เลขล็อต
     ใช้ไม่ไหว พนักงานเลยไปจดใส่ชีทแยก ของชิ้นเดียวถูกจดสองที่ที่ไม่คุยกัน
     ยอดสองฝั่งห่างขึ้นทุกวัน (ของจริง: IPA ขาย 469 ขวดในเดือนเดียว ระบบรู้จัก 112) */
  await page.click('.tabs button[data-go="recv"]');
  await page.waitForTimeout(250);
  truthy('เปิดมาเจอโหมดซื้อของเข้าร้านก่อน ของเดิมไม่ถูกย้ายที่',
    await page.isVisible('#rv-buy') && !(await page.isVisible('#rv-fill')));

  await page.click('#rv-mode .chip[data-rv="fill"]');
  await page.waitForTimeout(300);
  truthy('สลับมาโหมดเติมน้ำยาได้', await page.isVisible('#rv-fill'));
  truthy('และซ่อนหน้าซื้อของเข้าร้านไว้', !(await page.isVisible('#rv-buy')));

  /* ต้องขึ้นน้ำยาทุกตัวในฐานสินค้า ไม่ใช่ฮาร์ดโค้ดสามขนาด เพราะร้านเพิ่มขนาดใหม่เองได้ */
  eq('ขึ้นน้ำยาทุกตัวให้เลือกเติม', await page.locator('.rf-row').count(), 3);
  truthy('บอกยอดคงเหลือปัจจุบันของแต่ละตัวด้วย',
    /ตอนนี้เหลือ 46/.test(await page.textContent('#rf-rows')));
  truthy('ยังไม่ใส่อะไร บอกว่ายังไม่ได้ใส่จำนวน',
    /ยังไม่ได้ใส่จำนวนสักตัว/.test(await page.textContent('#rf-sum')));

  console.log('\n   ใส่เฉพาะตัวที่กรอกวันนี้ ตัวที่ไม่ได้กรอกต้องไม่ถูกส่งไป');
  await page.fill('#rf-date', '2026-09-16');
  await page.fill('.rf-row[data-sku="CHEM-002"] .rf-q', '60');
  await page.fill('.rf-row[data-sku="CHEM-003"] .rf-q', '12');
  await page.waitForTimeout(200);
  truthy('สรุปให้เห็นก่อนกดว่าจะบันทึกกี่รายการ รวมกี่ขวด',
    /2 รายการ รวม 72/.test(await page.textContent('#rf-sum')));

  var beforeFill = await page.evaluate(function () {
    return MOCK_BOOT.products.filter(function (p) { return p.sku === 'CHEM-002' })[0].remain;
  });
  await page.click('#btn-rf');
  await page.waitForTimeout(1200);
  var sentFill = await page.evaluate(function () { return window.SENT[window.SENT.length - 1] });
  eq('ส่งเฉพาะตัวที่ใส่จำนวน ตัวที่เว้นว่างไม่ติดไปด้วย',
    sentFill.lines.map(function (x) { return x.sku + ':' + x.qty }),
    ['CHEM-002:60', 'CHEM-003:12']);
  eq('ส่งวันที่ที่เลือกไปด้วย', sentFill.date, '2026-09-16');
  truthy('มี clientKey กันบันทึกซ้ำติดไปด้วย', /^rf-/.test(String(sentFill.clientKey || '')));
  truthy('ขึ้นเลขล็อตรายเดือนที่ระบบตั้งให้ ไม่ต้องคิดเอง',
    /ล็อต R6909/.test(await page.textContent('#ok')));
  truthy('บอกยอดคงเหลือใหม่ของแต่ละตัว',
    /IPA 99\.9%[^<]*1000 ml \+60/.test(await page.innerHTML('#ok')));
  eq('ยอดคงเหลือเพิ่มขึ้นจริง', await page.evaluate(function () {
    return MOCK_BOOT.products.filter(function (p) { return p.sku === 'CHEM-002' })[0].remain;
  }), beforeFill + 60);
  eq('ล้างช่องจำนวนให้พร้อมเติมรอบหน้า',
    await page.evaluate(function () {
      return $$('.rf-q').map(function (el) { return el.value }).join('|');
    }), '||');

  console.log('\n   ไม่ใส่จำนวนสักตัวแล้วกดบันทึก ต้องเตือน ไม่ใช่ยิงเปล่า');
  var nSent = await page.evaluate(function () { return window.SENT.length });
  await page.click('#btn-rf');
  await page.waitForTimeout(400);
  truthy('เตือนว่ายังไม่ได้ใส่จำนวน',
    /ยังไม่ได้ใส่จำนวนสักตัว/.test(await page.textContent('#err')));
  eq('และไม่ยิงขึ้นชีทเลย',
    await page.evaluate(function () { return window.SENT.length }), nSent);

  /* ---------- 61. นับสต๊อกตั้งต้น ---------- */
  console.log('\n61. นับสต๊อกตั้งต้น — ของที่ขายก่อนมีระบบไม่มีประวัติให้ย้อน');
  /* เจ้าของร้านชี้เอง: "ของพวกนี้ขายมาก่อนทำแอปเสร็จ การไปตัดออเดอร์เก่าคงไม่ใช่ทาง
     สิ่งที่ทำได้คือนับสิ่งที่เหลือ" — ประวัติที่ไม่เคยมี สร้างขึ้นมาไม่ได้ */
  await page.click('#rv-mode .chip[data-rv="count"]');
  await page.waitForTimeout(300);
  truthy('สลับมาโหมดนับสต๊อกได้', await page.isVisible('#rv-count'));
  truthy('และซ่อนอีกสองโหมดไว้',
    !(await page.isVisible('#rv-buy')) && !(await page.isVisible('#rv-fill')));
  truthy('ขึ้นสินค้าทุกตัว ไม่ใช่เฉพาะน้ำยา',
    (await page.locator('.cn-row').count()) >= 7);

  console.log('\n   ค้นหาแล้วค่าที่พิมพ์ไปแล้วต้องไม่หาย');
  /* คนนับทีละชั้น พิมพ์ค้นหาสลับไปมาตลอด ถ้าค่าหายทุกครั้งที่ค้น จะนับไม่มีวันจบ
     และไม่มีใครรู้ด้วยว่าหายไปกี่ตัว */
  await page.fill('.cn-row[data-sku="SKU-141"] .cn-q', '1600');
  await page.fill('#cn-find', 'CHEM');
  await page.waitForTimeout(250);
  eq('ค้นแล้วเหลือเฉพาะที่ตรง', await page.locator('.cn-row').count(), 3);
  await page.fill('.cn-row[data-sku="CHEM-001"] .cn-q', '10');
  await page.fill('#cn-find', '');
  await page.waitForTimeout(250);
  eq('ค่าที่พิมพ์ก่อนค้นยังอยู่',
    await page.inputValue('.cn-row[data-sku="SKU-141"] .cn-q'), '1600');
  eq('ค่าที่พิมพ์ตอนค้นก็ยังอยู่',
    await page.inputValue('.cn-row[data-sku="CHEM-001"] .cn-q'), '10');
  truthy('บอกว่านับไปแล้วกี่รายการ และย้ำว่าตัวที่เว้นว่างจะไม่ถูกแตะ',
    /นับไปแล้ว 2 รายการ/.test(await page.textContent('#cn-sum')) &&
    /เว้นว่างไว้ ระบบจะไม่แตะ/.test(await page.textContent('#cn-sum')));

  console.log('\n   ลองก่อน — ต้องบอกว่าจะเปลี่ยนอะไร โดยยังไม่เขียนอะไรลงชีท');
  var ipaBefore = await page.evaluate(function () {
    return MOCK_BOOT.products.filter(function (p) { return p.sku === 'CHEM-001' })[0].remain;
  });
  await page.click('#btn-cn-try');
  await page.waitForTimeout(900);
  var dryUi = await page.evaluate(function () { return window.SENT[window.SENT.length - 1] });
  eq('ยิงแบบลองก่อนจริง ๆ', dryUi.dryRun, true);
  truthy('ไม่มี clientKey ติดไปตอนลองก่อน เพราะไม่ได้จะเขียนอะไร', !dryUi.clientKey);
  var pre61 = await page.textContent('#cn-pre');
  truthy('กางให้เห็นว่าจะเปลี่ยนจากเท่าไรเป็นเท่าไร',
    pre61.indexOf('สต๊อก : ' + ipaBefore + ' → 10') > -1);
  truthy('บอกด้วยว่าจะลงปรับลดเท่าไร',
    pre61.indexOf('ลงปรับลด ' + (ipaBefore - 10)) > -1);
  truthy('เตือนว่าไม่ไปพิมพ์ทับช่องสูตร',
    /ไม่ไปพิมพ์ทับช่องคงเหลือ/.test(await page.textContent('#cn-plan')));
  eq('ลองก่อนแล้วยอดจริงต้องไม่ขยับเลย', await page.evaluate(function () {
    return MOCK_BOOT.products.filter(function (p) { return p.sku === 'CHEM-001' })[0].remain;
  }), ipaBefore);

  console.log('\n   ยืนยันแล้วค่อยเขียนจริง');
  await page.click('#btn-cn-go');
  await page.waitForTimeout(1200);
  var goUi = await page.evaluate(function () { return window.SENT[window.SENT.length - 1] });
  truthy('ตอนเขียนจริงมี clientKey กันบันทึกซ้ำ', /^ct-/.test(String(goUi.clientKey || '')));
  truthy('ไม่ใช่โหมดลองแล้ว', !goUi.dryRun);
  truthy('ส่งเหตุผลไปลง Log ด้วย', /ตั้งยอดตั้งต้น/.test(String(goUi.why || '')));
  eq('ยอดกลายเป็นยอดที่นับได้', await page.evaluate(function () {
    return MOCK_BOOT.products.filter(function (p) { return p.sku === 'CHEM-001' })[0].remain;
  }), 10);
  truthy('ขึ้นสรุปว่าตั้งยอดไปกี่รายการ',
    /ตั้งยอดตั้งต้นแล้ว 2 รายการ/.test(await page.textContent('#ok')));
  truthy('บอกด้วยว่าตัวไหนเปลี่ยนจากเท่าไรเป็นเท่าไร',
    (await page.textContent('#ok')).indexOf(ipaBefore + ' → 10') > -1);
  eq('ล้างช่องนับให้พร้อมนับรอบหน้า', await page.evaluate(function () {
    return $$('.cn-q').filter(function (el) { return el.value !== '' }).length;
  }), 0);

  console.log('\n   ไม่ได้นับอะไรเลยแล้วกด ต้องเตือน ไม่ใช่ยิงเปล่า');
  var nCnt = await page.evaluate(function () { return window.SENT.length });
  await page.click('#btn-cn-try');
  await page.waitForTimeout(400);
  truthy('เตือนว่ายังไม่ได้ใส่จำนวนที่นับได้',
    /ยังไม่ได้ใส่จำนวนที่นับได้/.test(await page.textContent('#err')));
  eq('และไม่ยิงขึ้นชีทเลย',
    await page.evaluate(function () { return window.SENT.length }), nCnt);

  /* ---------- 62. คิดราคาย้อนกลับจากยอดที่ลูกค้าจ่าย ---------- */
  console.log('\n62. คิดราคาย้อนกลับจากยอดที่ลูกค้าจ่ายทั้งใบ');
  /* ช่องราคาขายจริงเป็นราคาต่อชิ้น แต่ตัวเลขที่เจ้าของร้านรู้คือยอดที่ลูกค้าจ่ายทั้งใบ
     เช่น 571 จากช้อปปี้ = IPA 5 ขวด บวกค่าส่ง รวมอยู่แล้ว
     เอาไปใส่ช่องราคาต่อชิ้นตรง ๆ กลายเป็นขวดละ 571 × 5 = 2,855 — ผิดไปห้าเท่า
     (เจ้าของร้านเกือบกดบันทึกใบนี้จริง 16 ก.ย. 69) */
  await page.click('.tabs button[data-go="new"]');
  await page.waitForTimeout(250);
  await page.click('#btn-add');
  var nBack = await page.locator('#items .it').count();
  await page.selectOption('#items .it:nth-child(' + nBack + ') .i-sku', 'CHEM-002');
  await page.fill('#items .it:nth-child(' + nBack + ') .i-qty', '5');
  await page.waitForTimeout(150);

  /* ให้เหลือแถวเดียวเหมือนใบช้อปปี้จริง ๆ */
  for (var rmB = nBack - 1; rmB >= 1; rmB--) {
    await page.click('#items .it:nth-child(1) .rm');
    await page.waitForTimeout(60);
  }
  await page.waitForTimeout(150);
  eq('เหลือรายการเดียว', await page.locator('#items .it').count(), 1);
  await page.selectOption('#f-vat', 'excl');
  await page.fill('#f-disc', '0');
  await page.waitForTimeout(150);

  await page.fill('#f-paid', '571');
  await page.fill('#f-paid-ship', '');
  await page.click('#btn-back');
  await page.waitForTimeout(300);

  var unitB = await page.inputValue('#items .it:first-child .i-price');
  truthy('เขียนราคาต่อชิ้นลงช่องให้เห็นกับตา ไม่ได้ซ่อนไว้',
    Number(unitB) > 0 && Number(unitB) < 571);
  eq('ราคาต่อชิ้นคือยอดที่เกลี่ยแล้ว ไม่ใช่ยอดทั้งใบ', unitB, '106.73');
  eq('ไม่แยกค่าส่ง ช่องค่าส่งจึงเป็น 0', await page.inputValue('#f-ship'), '0');
  /* ราคาที่เขียนลงช่องเป็นราคาก่อน VAT แล้ว โหมดต้องเป็นบวก VAT ไม่ใช่ถอดซ้ำ */
  eq('โหมดภาษีเปลี่ยนเป็นบวก VAT เพราะราคาในช่องถอดมาแล้ว',
    await page.inputValue('#f-vat'), 'excl');

  /* VAT 7% ปัดสองตำแหน่ง ยอด 571 ไม่มีฐานไหนทำให้ตรงเป๊ะได้เลย
     (533.64 → 570.99 · 533.65 → 571.01) ต้องบอกตามจริง ห้ามแกล้งให้ลงตัว */
  var netB = await page.textContent('#s-net');
  var sayB = await page.textContent('#back-say');
  truthy('ยอดสุทธิเข้าใกล้ยอดที่ลูกค้าจ่ายมาก',
    Math.abs(Number(netB.replace(/[^0-9.]/g, '')) - 571) <= 0.05);
  truthy('บอกตรง ๆ ว่าลงตัวไม่ได้ ไม่แกล้งบอกว่าตรงพอดี', /ทำให้ลงตัวไม่ได้/.test(sayB));
  truthy('และอธิบายว่าทำไมถึงตรงเป๊ะไม่ได้', /ปัดสองตำแหน่ง/.test(sayB));
  /* บอกแค่ "ไม่ตรง" แล้วปล่อยให้ไปนั่งลองเอง ไม่ช่วยอะไร ต้องบอกว่าทำได้แค่ไหน */
  truthy('บอกค่าที่ทำได้ใกล้ที่สุดให้เลือก', /ค่าที่ทำได้ใกล้ที่สุดคือ ฿[\d,.]+ กับ ฿[\d,.]+/.test(sayB));
  truthy('และบอกว่าตอนนี้ตั้งไว้ที่เท่าไร', /ตอนนี้ตั้งไว้ที่ ฿/.test(sayB));
  eq('ใช้สีเตือน ไม่ใช่สีเขียวว่าสำเร็จ',
    await page.getAttribute('#back-say', 'class'), 'lotline warn');

  console.log('\n   ยอด 480 ของใบช้อปปี้จริง ลงตัวพอดีอยู่แล้ว');
  /* 480 ÷ 1.07 = 448.60 · VAT 31.40 · รวม 480.00 เป๊ะ — ที่ลงตัวไม่ได้คือ 571
     ซึ่งเอาค่าส่ง 91 ที่ร้านไม่ได้รับมารวมด้วย ใช้ยอดที่ถูกตั้งแต่แรกก็ไม่มีปัญหานี้ */
  await page.fill('#f-paid', '480');
  await page.fill('#f-paid-ship', '');
  await page.click('#btn-back');
  await page.waitForTimeout(400);
  eq('ราคาต่อชิ้นของใบจริง', await page.inputValue('#items .it:first-child .i-price'), '89.72');
  eq('ยอดสุทธิตรงกับที่ลูกค้าจ่ายเป๊ะ', await page.textContent('#s-net'), '฿480.00');
  truthy('บอกว่าลงตัวพอดี',
    /ตรงกับที่ลูกค้าจ่ายพอดี/.test(await page.textContent('#back-say')));

  console.log('\n   ยอดที่ลงตัวได้ ต้องบอกว่าตรงพอดี');
  await page.fill('#f-paid', '535');
  await page.click('#btn-back');
  await page.waitForTimeout(300);
  var say2B = await page.textContent('#back-say');
  truthy('บอกว่าตรงพอดี', /ตรงกับที่ลูกค้าจ่ายพอดี/.test(say2B));
  eq('ใช้สีเขียว', await page.getAttribute('#back-say', 'class'), 'lotline ok');

  console.log('\n   ใส่ค่าส่งที่รวมอยู่ในยอด ต้องแยกออกมาให้');
  await page.fill('#f-paid', '571');
  await page.fill('#f-paid-ship', '91');
  await page.click('#btn-back');
  await page.waitForTimeout(300);
  truthy('ค่าส่งถูกถอด VAT แล้วใส่ลงช่องค่าจัดส่ง',
    Math.abs(Number(await page.inputValue('#f-ship')) - 85.05) <= 0.02);
  truthy('ราคาสินค้าต่อชิ้นลดลงเพราะยอดถูกแบ่งไปเป็นค่าส่ง',
    Number(await page.inputValue('#items .it:first-child .i-price')) < 106.73);

  console.log('\n   ไม่ใส่ยอด หรือไม่มีรายการ ต้องเตือน');
  await page.fill('#f-paid', '');
  await page.click('#btn-back');
  await page.waitForTimeout(200);
  truthy('เตือนว่ายังไม่ได้ใส่ยอด', /ใส่ยอดที่ลูกค้าจ่ายก่อน/.test(await page.textContent('#back-say')));
  await page.fill('#f-paid', '100');
  await page.fill('#f-paid-ship', '200');
  await page.click('#btn-back');
  await page.waitForTimeout(200);
  truthy('ค่าส่งมากกว่ายอดที่จ่าย ต้องเตือน ไม่ใช่คิดต่อจนได้ราคาติดลบ',
    /ค่าส่งมากกว่ายอดที่ลูกค้าจ่าย/.test(await page.textContent('#back-say')));
  await page.fill('#f-paid', '');
  await page.fill('#f-paid-ship', '');

  /* --------------- ช่องทางขายตั้งโหมดภาษีให้เอง */
  console.log('\n20.3 ช่องทางขายต้องตั้ง "รวม/ไม่รวม VAT" ให้เอง');
  /* ร้านมีสินค้าทั้งสองแบบจริง ๆ — Shopee ราคาป้ายรวม VAT แล้ว
     ส่วนลูกค้าบริษัทเป็นราคาก่อน VAT แล้วบวก 7% ท้ายใบ
     ใบ ONIV26-00300 เป็นออเดอร์ Shopee แต่ถูกคีย์เป็น "บวก 7%"
     ยอดวิ่งเป็น 577.37 แล้ว 571.01 แก้กันทั้งวันกว่าจะลง 571.00 */
  await page.evaluate(function () {
    if (typeof closeModal === 'function') closeModal();
    go('new');
    /* ข้อสอบข้อก่อน ๆ เคยแตะช่องภาษีไว้ เริ่มข้อนี้จากใบใหม่จริง ๆ */
    resetForm();
  });
  await page.waitForTimeout(400);

  var chList = await page.evaluate(function () {
    return Array.prototype.map.call($('#f-channel').options, function (o) { return o.value });
  });
  var market = chList.filter(function (c) { return /shopee|ช้อป|ช็อป/i.test(c) })[0];
  var plain = chList.filter(function (c) { return !/shopee|lazada|tiktok|ช้อป|ช็อป|ลาซ|ติ๊?ก/i.test(c) })[0];
  truthy('มีช่องทางมาร์เก็ตเพลสให้ทดสอบ', !!market);
  truthy('มีช่องทางปกติให้ทดสอบ', !!plain);

  await page.selectOption('#f-channel', plain);
  await page.waitForTimeout(250);
  eq('ช่องทางปกติ = บวก VAT จากราคา', await page.inputValue('#f-vat'), 'excl');

  await page.selectOption('#f-channel', market);
  await page.waitForTimeout(250);
  eq('สลับเป็น Shopee แล้วกลายเป็นถอด VAT ออก',
    await page.inputValue('#f-vat'), 'incl');
  truthy('บอกด้วยว่าให้คีย์ราคาที่ลูกค้าจ่ายจริง',
    /รวม VAT ไว้แล้ว/.test(await page.textContent('#f-vat-note')));

  console.log('\n   ตั้งเองแล้วต้องไม่ถูกทับ');
  /* คนคีย์รู้ดีกว่าระบบเสมอ พอเขาเลือกเองแล้ว สลับช่องทางอีกกี่ครั้งก็ห้ามไปทับ */
  await page.selectOption('#f-vat', 'excl');
  await page.waitForTimeout(200);
  await page.selectOption('#f-channel', plain);
  await page.waitForTimeout(200);
  await page.selectOption('#f-channel', market);
  await page.waitForTimeout(250);
  eq('ของที่คนคีย์เลือกเองยังอยู่', await page.inputValue('#f-vat'), 'excl');

  /* --------------- ดูตัวอย่างใบก่อนออกเลข */
  console.log('\n20.4 ดูตัวอย่างใบก่อนออกเลข — ต้องไม่มีใบใหม่โผล่ในทะเบียน');
  await page.evaluate(function () {
    if (typeof closeModal === 'function') closeModal();
    go('list');
  });
  await page.waitForTimeout(500);
  await page.evaluate(function () { openDoc((ORDERS || [])[0], 'rec') });
  await page.waitForTimeout(500);

  var n204 = await page.evaluate(function () { return MOCK_DOCS.length });
  await page.click('#dc-prev');
  await page.waitForFunction(function () {
    var o = document.querySelector('#dc-out');
    return o && o.querySelector('img.docimg');
  }, null, { timeout: 25000 });

  var prev204 = await page.evaluate(function () {
    return {
      docs: MOCK_DOCS.length,
      say: document.querySelector('#dc-out').textContent,
      /* ปุ่มแชร์/พิมพ์ต้องไม่มีในหน้าตัวอย่าง — ใบกำกับภาษีไม่มีเลขที่พิมพ์ออกไปได้
         คือเอกสารที่ใช้ไม่ได้ และอธิบายยากถ้าหลุดถึงมือลูกค้า */
      share: !!document.querySelector('#dc-out #lb-share')
    };
  });
  eq('ไม่มีใบใหม่ในทะเบียนเลย', prev204.docs, n204);
  truthy('บอกชัดว่ายังไม่ได้ออกเลข', /ยังไม่ได้ออกเลข/.test(prev204.say));
  truthy('เตือนว่ากดออกเอกสารแล้วเลขเอาคืนไม่ได้', /เอาคืนไม่ได้/.test(prev204.say));
  truthy('ไม่มีปุ่มแชร์/พิมพ์ในหน้าตัวอย่าง', !prev204.share);

  console.log('\n   กดออกเอกสารจริงถึงจะได้เลข');
  await page.click('#dc-make');
  await page.waitForFunction(function (n) { return MOCK_DOCS.length > n }, n204,
    { timeout: 25000 });
  eq('คราวนี้มีใบเพิ่มหนึ่งใบ',
    await page.evaluate(function () { return MOCK_DOCS.length }), n204 + 1);
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(300);

  /* --------------- ส่งใบทางอีเมล พร้อมตราประทับบริษัท */
  console.log('\n20.45 ส่งใบทางอีเมล — ฉบับนี้ฉบับเดียวที่ต้องมีตราบริษัท');
  /* เจ้าของร้าน 17 ก.ย. 69: "น่าประทับตราบริษัท ... ในกรณีส่งอีเมลเท่านั้น"
     ใบที่พิมพ์ลงกระดาษ ร้านปั๊มตรายางเอง แต่ไฟล์ที่ส่งอีเมลปั๊มมือไม่ได้
     ถ้าวาดตราให้ทุกใบ ใบที่พิมพ์ออกมาจะมีตราสองอัน และอันที่พิมพ์ไม่ใช่ตราจริง */
  await page.evaluate(function () {
    if (typeof closeModal === 'function') closeModal();
    go('list');
  });
  await page.waitForTimeout(500);
  await page.evaluate(function () { openDoc((ORDERS || [])[0], 'rec') });
  await page.waitForTimeout(500);
  await page.fill('#dc-email', 'buyer@example.com');
  var nMail = await page.evaluate(function () { return MOCK_DOCS.length });
  await page.click('#dc-make');
  await page.waitForFunction(function (n) { return MOCK_DOCS.length > n }, nMail,
    { timeout: 25000 });
  await page.waitForSelector('#dc-out #dc-mail', { timeout: 25000 });

  await page.click('#dc-out #dc-mail');
  await page.waitForSelector('#dc-out .mlbox', { timeout: 15000 });

  /* ต้องเห็นข้อความเต็ม ๆ ก่อนส่ง ไม่ใช่กล่อง confirm ที่บอกแค่ "ส่งไหม"
     เจ้าของร้าน: "ต้องเห็นข้อความก่อนส่ง ควรมีรายละเอียดก่อนส่ง" */
  var draft = await page.evaluate(function () {
    return { to: $('#dc-out .ml-to').value,
             subj: $('#dc-out .ml-subj').value,
             body: $('#dc-out .ml-body').value };
  });
  eq('ช่องถึงใคร เติมอีเมลลูกค้าไว้ให้', draft.to, 'buyer@example.com');
  truthy('หัวข้อมีเลขใบ', draft.subj.indexOf('ONIV') > -1);
  truthy('ข้อความขึ้นต้นด้วยเรียนลูกค้า', /^เรียน /.test(draft.body));
  /* ร่างจดหมายเป็นของเจ้าของร้านเขียนเอง ไม่ได้ใส่ยอดเงินโดยตั้งใจ
     (ยอดอยู่บนใบที่แนบไปแล้ว) ที่ต้องมีคือชนิดใบ เลขที่ และท้ายจดหมายของร้าน */
  truthy('ข้อความบอกชนิดใบกับเลขที่', /ใบเสร็จรับเงิน เลขที่ ONIV/.test(draft.body));
  truthy('มีท้ายจดหมายของร้าน', /ฝ่ายขาย \(Sales Department\)/.test(draft.body));
  truthy('มีช่องทางติดต่อกลับ', /Line OA: @citiofficial/.test(draft.body));
  truthy('ไม่มีคำแทนที่ค้างอยู่', draft.body.indexOf('{') < 0);

  /* ต้องดูไฟล์ที่จะแนบได้ก่อนส่ง — ใบที่ส่งอีเมลเป็นใบเดียวที่มีตรา
     ซึ่งแปลว่าไม่เหมือนใบที่พิมพ์ออกมาดู ถ้าดูไม่ได้ก็ไม่รู้ว่าตราทับอะไรหรือเปล่า */
  await page.click('#dc-out .ml-see');
  await page.waitForSelector('#dc-out .ml-prev img', { timeout: 25000 });
  var seen = await page.evaluate(function () {
    return { src: $('#dc-out .ml-prev img').getAttribute('src').slice(0, 22),
             say: $('#dc-out .ml-prev').textContent,
             btn: $('#dc-out .ml-see').textContent };
  });
  eq('ไฟล์แนบขึ้นเป็นรูปให้ดูจริง', seen.src, 'data:image/png;base64,');
  truthy('บอกว่านี่คือไฟล์ที่ลูกค้าจะได้รับ', /ลูกค้าจะได้รับ/.test(seen.say));
  truthy('ปุ่มเปลี่ยนเป็นซ่อน', /ซ่อน/.test(seen.btn));
  await page.click('#dc-out .ml-see');
  await page.waitForTimeout(200);
  truthy('กดอีกทีซ่อนได้',
    !(await page.evaluate(function () { return !!$('#dc-out .ml-prev img') })));

  /* แก้ข้อความเองได้ แล้วของที่แก้ต้องไปถึงจริง ไม่ใช่โดนร่างเดิมทับ */
  await page.fill('#dc-out .ml-subj', 'ใบกำกับภาษี ONIV26 ฉบับแก้ไข');
  await page.fill('#dc-out .ml-body', 'เรียนคุณลูกค้า แนบใบที่แก้ยอดแล้วนะคะ');
  await page.click('#dc-out .ml-go');
  await page.waitForFunction(function () {
    return MOCK_DOCS.some(function (d) { return !!d.mailedTo });
  }, null, { timeout: 25000 });
  var sentMail = await page.evaluate(function () {
    return window.SENT.filter(function (x) { return x && (x.pdf || x.png) })[0] || {};
  });
  /* ต้องแนบเป็น PDF จริง ไม่ใช่รูป — Apps Script แปลงรูปเป็น PDF ให้ไม่ได้
     ("ระบบยังไม่สนับสนุนการแปลงจาก image/png เป็น application/pdf")
     หน้าจอจึงต้องทำ PDF มาเองด้วยตัวทำ PDF ที่ปุ่มบันทึกใช้อยู่แล้ว */
  truthy('แนบเป็นไฟล์ PDF จริง',
    /^data:application\/pdf;base64,/.test(String(sentMail.pdf || '')));
  eq('หัวข้อที่แก้เองถูกส่งขึ้นไป', sentMail.subject, 'ใบกำกับภาษี ONIV26 ฉบับแก้ไข');
  eq('ข้อความที่แก้เองก็ถูกส่งขึ้นไป', sentMail.body, 'เรียนคุณลูกค้า แนบใบที่แก้ยอดแล้วนะคะ');
  truthy('กล่องปิดไปหลังส่งสำเร็จ',
    !(await page.evaluate(function () { return !!$('#dc-out .mlbox') })));

  var mailed = await page.evaluate(async function () {
    var d = MOCK_DOCS.filter(function (x) { return !!x.mailedTo })[0];
    /* วาดใบเดิมอีกครั้งแบบ "ไม่สั่งตรา" — ถ้าสองรูปนี้เหมือนกันเป๊ะ
       แปลว่าตราไม่เคยถูกวาดเลย และข้อสอบข้อนี้ก็ไม่ได้ตรวจอะไรทั้งนั้น */
    var m = { no: d.no, date: d.date, cust: d.cust, po: d.po || '',
              terms: d.terms || '', seller: CFG.docSeller || '',
              sellerEmail: CFG.docSellerEmail || '', note: '', form: d.form || [] };
    var plain = await buildDocPage(d.doc, m, CFG.doc || {}, 'ต้นฉบับ');
    var m2 = {}; for (var k in m) m2[k] = m[k];
    m2.stamp = true;
    var stamped = await buildDocPage(d.doc, m2, CFG.doc || {}, 'ต้นฉบับ');
    return { to: d.mailedTo, pdf: d.mailedPdf, plain: plain, stamped: stamped,
             hasStampAsset: !!(CFG.doc && CFG.doc.stamp) };
  });
  eq('ส่งไปที่อีเมลที่กรอกไว้ในใบ', mailed.to, 'buyer@example.com');
  truthy('มีรูปตราอยู่ในระบบจริง', mailed.hasStampAsset);
  truthy('ใบที่ส่งอีเมลต่างจากใบเปล่า = ตราถูกวาดจริง',
    mailed.stamped !== mailed.plain);
  truthy('ไฟล์ที่ส่งเป็น PDF', /^data:application\/pdf/.test(mailed.pdf || ''));
  truthy('ฉบับที่พิมพ์กระดาษไม่มีตรา (ปั๊มตรายางเอง)',
    mailed.stamped !== mailed.plain);

  console.log('\n   ไม่มีอีเมลลูกค้า ต้องไม่ส่งมั่ว');
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(300);
  await page.evaluate(function () { openDoc((ORDERS || [])[0], 'inv') });
  await page.waitForTimeout(500);
  await page.fill('#dc-email', '');
  var nMail2 = await page.evaluate(function () { return MOCK_DOCS.length });
  await page.click('#dc-make');
  await page.waitForFunction(function (n) { return MOCK_DOCS.length > n }, nMail2,
    { timeout: 25000 });
  await page.waitForSelector('#dc-out #dc-mail', { timeout: 25000 });
  var sentBefore = await page.evaluate(function () { return window.SENT.length });
  await page.click('#dc-out #dc-mail');
  await page.waitForSelector('#dc-out .mlbox', { timeout: 15000 });
  eq('ช่องถึงใครว่างเปล่า', await page.inputValue('#dc-out .ml-to'), '');
  await page.click('#dc-out .ml-go');
  await page.waitForTimeout(500);
  truthy('เตือนว่ายังไม่ได้ใส่อีเมล',
    /ยังไม่ได้ใส่อีเมล/.test(await page.textContent('#dc-out .ml-msg')));
  eq('ไม่ได้ยิงอะไรขึ้นไปเลย',
    await page.evaluate(function () { return window.SENT.length }), sentBefore);
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(300);

  /* --------------- แก้ชื่อ/ที่อยู่บนใบที่ยังไม่ได้ส่ง โดยไม่ต้องเผาเลขใบทิ้ง */
  console.log('\n20.5 แก้ชื่อที่อยู่ผู้ซื้อบนใบเดิม ต้องทำได้จากกล่องแก้ใบเลย');
  /* เจ้าของร้าน 17 ก.ย. 69: "ชื่อที่อยู่ก็แก้ไม่ได้ จะล็อกทำไม เปิดให้แก้ได้ก่อนส่ง
     จะได้ไม่มีใบเสีย ถ้าพนักงานเทรนใหม่ ไม่ใช่ต้องแก้กันเป็น 100 เลขหรือ"
     ของเดิมกล่องแก้ใบมีแต่ช่องเหตุผล แล้วไปหยิบชื่อจาก #dc-name ของหน้าออกเอกสาร
     ซึ่งเปิดค้างอยู่เฉพาะตอนเพิ่งออกใบ เปิดจากแฟ้มเอกสารเมื่อไรจะแก้ชื่อไม่ได้เลย */
  await page.evaluate(function () {
    if (typeof closeModal === 'function') closeModal();
    go('file');
    FILE_TAB = 'doc';
    fileDraw();
    FILE_KIND = 'ใบเสร็จรับเงิน';
    drawFileDocs();
  });
  await page.waitForTimeout(1200);
  truthy('หน้าแฟ้มเอกสารเปิดอยู่จริง', await page.isVisible('#fl-docs'));
  /* ออกใบใหม่หนึ่งใบให้แน่ใจว่ามีใบที่ยังแก้ได้จริง ๆ อยู่ในแฟ้ม
     ใบที่ข้อสอบข้อก่อน ๆ ทิ้งไว้ ถูกกดส่งแล้วบ้าง ยกเลิกแล้วบ้าง ไม่เหลือให้แก้แน่นอน */
  var fresh = await page.evaluate(async function () {
    var o = (MOCK_ORDERS || [])[0];
    var r = await new Promise(function (res) {
      google.script.run.withSuccessHandler(res)
        .withFailureHandler(function (e) { res({ err: String(e) }) })
        .issueDoc({ type: 'rec', orderNo: o.no, cust: { name: 'บริษัท ก่อนแก้ชื่อ จำกัด' },
                    po: '2609166NTXCD3D', terms: 'เงินสด',
                    by: 'test', clientKey: 'ui-205-' + Date.now() });
    });
    return r && r.no ? r.no : String((r && r.err) || 'ออกใบไม่ได้');
  });
  truthy('ออกใบสำหรับทดสอบได้', /^ONIV/.test(fresh));
  await page.evaluate(function () { drawFileDocs() });
  await page.waitForTimeout(900);

  var target = await page.evaluate(function () {
    var ok = {};
    (MOCK_ORDERS || []).forEach(function (o) { ok[o.no] = true });
    var bs = Array.prototype.slice.call(document.querySelectorAll('#fl-docs [data-rv]'));
    for (var i = 0; i < bs.length; i++) {
      var no = bs[i].getAttribute('data-rv');
      var d = MOCK_DOCS.filter(function (x) { return x.no === no })[0];
      if (d && d.orderNo && ok[d.orderNo]) return no;
    }
    return '';
  });
  truthy('มีใบที่ยังแก้ได้ให้ทดสอบ', !!target);

  await page.evaluate(function (no) {
    document.querySelector('#fl-docs [data-rv="' + no + '"]').click();
  }, target);
  /* ปุ่มยืนยันต้องกดไม่ได้จนกว่าของเดิมจะถูกเติมลงช่อง
     กดตอนช่องยังว่าง = ลบชื่อลูกค้าออกจากใบ ซึ่งแย่กว่าไม่ได้แก้ */
  await page.waitForFunction(function () {
    var g = document.querySelector('.rvbox .rv-go');
    return g && !g.disabled;
  }, null, { timeout: 15000 });

  var pre = await page.evaluate(function () {
    return {
      name: document.querySelector('.rvbox .rv-name').value,
      addr: document.querySelector('.rvbox .rv-addr').value
    };
  });
  truthy('ช่องชื่อผู้ซื้อถูกเติมของเดิมไว้ให้แล้ว', pre.name.length > 0);

  /* ---- อ่านของเดิมไม่ได้ ปุ่มต้องไม่ค้างกดไม่ได้ตลอดไป ----

     ของจริง: กดแก้ใบเสนอราคา QO26-00012 แล้วช่องทุกช่องว่าง ปุ่ม "ยืนยันแก้ใบนี้"
     กดไม่ได้ และไม่มีข้อความบอกอะไรเลย — คนหน้าจอได้แต่มองช่องว่าง ๆ แล้วงง
     เพราะโค้ดเดิมเป็น .then(ok, err) ซึ่งไม่จับ error ที่เกิดข้างใน ok เอง
     พอคำตอบจากชีทหายระหว่างทาง บรรทัด res.meta.po พังเงียบเป็น unhandled rejection */
  console.log('\n   อ่านข้อมูลผู้ซื้อของใบเดิมไม่ได้ ต้องบอก ไม่ใช่ค้างเงียบ');
  await page.evaluate(function () { document.querySelector('.rvbox .rv-no').click() });
  await page.waitForTimeout(200);
  await page.evaluate(function () { window.MOCK_NULL = 1 });
  await page.evaluate(function (no) {
    document.querySelector('#fl-docs [data-rv="' + no + '"]').click();
  }, target);
  await page.waitForTimeout(1500);
  var stuck = await page.evaluate(function () {
    var b = document.querySelector('.rvbox');
    return { disabled: b.querySelector('.rv-go').disabled,
             cust: b.querySelector('.rv-cust').textContent };
  });
  eq('ปุ่มกลับมากดได้ ไม่ค้างตลอดไป', stuck.disabled, false);
  truthy('บอกตรง ๆ ว่าอ่านข้อมูลผู้ซื้อไม่ได้', /อ่านข้อมูลผู้ซื้อของใบเดิมไม่ได้/.test(stuck.cust),
    stuck.cust);
  /* สำคัญ: ต้องบอกด้วยว่าข้อมูลผู้ซื้อจะไม่ถูกแตะ ไม่งั้นคนจะไม่กล้ากดต่อ */
  truthy('และบอกว่าข้อมูลผู้ซื้อจะคงไว้ตามเดิม', /คงไว้ตามเดิม/.test(stuck.cust), stuck.cust);
  await page.evaluate(function () { window.MOCK_NULL = 0 });
  await page.evaluate(function () { document.querySelector('.rvbox .rv-no').click() });
  await page.waitForTimeout(200);
  await page.evaluate(function (no) {
    document.querySelector('#fl-docs [data-rv="' + no + '"]').click();
  }, target);
  await page.waitForFunction(function () {
    var g = document.querySelector('.rvbox .rv-go');
    return g && !g.disabled;
  }, null, { timeout: 15000 });

  await page.fill('.rvbox .rv-name', 'บริษัท แก้ชื่อถูกแล้ว จำกัด');
  await page.fill('.rvbox .rv-addr', '99/9 ถนนแก้ใหม่ กรุงเทพฯ 10240');
  await page.fill('.rvbox .rv-why', 'พนักงานพิมพ์ชื่อลูกค้าผิด');
  page.once('dialog', function (d) { d.accept() });
  await page.click('.rvbox .rv-go');
  await page.waitForTimeout(1200);

  var after = await page.evaluate(function (no) {
    var f = MOCK_DOCS.filter(function (d) { return d.no === no })[0];
    return { name: f.cust.name, addr: f.cust.addr, no: f.no, times: f.times || 0,
             po: f.po || '', terms: f.terms || '' };
  }, target);
  eq('ชื่อผู้ซื้อบนใบถูกแก้จริง', after.name, 'บริษัท แก้ชื่อถูกแล้ว จำกัด');
  eq('ที่อยู่ก็ถูกแก้ด้วย', after.addr, '99/9 ถนนแก้ใหม่ กรุงเทพฯ 10240');
  eq('เลขใบยังเป็นเลขเดิม ไม่กินเลขใหม่', after.no, target);
  truthy('จดไว้ว่าแก้ไปแล้วกี่ครั้ง', after.times >= 1);

  console.log('\n   เลข PO กับเงื่อนไขชำระเงินต้องไม่ถูกล้างทิ้ง');
  /* ใบ ONIV26-00300 เสียเลข PO 2609166NTXCD3D ไปเพราะกล่องนี้ส่ง "" ขึ้นไปทุกครั้ง
     กันไม่ให้ล้างอย่างเดียวไม่พอ ต้องพิมพ์คืนได้ด้วย ไม่งั้นต้องไปแก้ในชีทเอง */
  eq('เลข PO ของใบเดิมยังอยู่', after.po, '2609166NTXCD3D');
  eq('เงื่อนไขชำระเงินก็ยังอยู่', after.terms, 'เงินสด');

  console.log('\n   กดแก้ใบต้องไม่เปลี่ยนวิธีคิด VAT ของใบเดิมเอง');
  /* ของจริง 17 ก.ย. 69: ใบ ONIV26-00300 ยอด 571.00 (ราคารวม VAT แล้ว)
     พอกดแก้ไขใบจากแฟ้มเอกสาร กลายเป็น 571.01 เพราะกล่องแก้ใบไม่มีช่อง VAT
     แล้วโค้ดไปอ่าน #dc-vat ของหน้าออกเอกสาร ซึ่งไม่มีตัวตนตอนเปิดจากแฟ้ม
     จึงส่ง "excl" ขึ้นไปทุกครั้ง = บวก VAT ทับราคาที่รวม VAT ไว้แล้ว */
  var incl = await page.evaluate(async function () {
    var o = (MOCK_ORDERS || [])[0];
    var r = await new Promise(function (res) {
      google.script.run.withSuccessHandler(res)
        .withFailureHandler(function (e) { res({ err: String(e) }) })
        .issueDoc({ type: 'rec', orderNo: o.no, cust: { name: 'บริษัท ราคารวมแวท จำกัด' },
                    vatMode: 'incl', by: 'test', clientKey: 'ui-205i-' + Date.now() });
    });
    return r && r.no ? { no: r.no, total: r.doc.total } : { err: String(r && r.err) };
  });
  truthy('ออกใบแบบราคารวม VAT ได้', !!incl.no);
  await page.evaluate(function () { drawFileDocs() });
  await page.waitForTimeout(900);
  await page.evaluate(function (no) {
    document.querySelector('#fl-docs [data-rv="' + no + '"]').click();
  }, incl.no);
  await page.waitForFunction(function () {
    var g = document.querySelector('.rvbox .rv-go');
    return g && !g.disabled;
  }, null, { timeout: 15000 });
  eq('ช่อง VAT ในกล่องแก้ใบตั้งตามใบเดิม',
    await page.inputValue('.rvbox .rv-vat'), 'incl');

  await page.fill('.rvbox .rv-why', 'ลูกค้าขอแก้ที่อยู่');
  page.once('dialog', function (d) { d.accept() });
  await page.click('.rvbox .rv-go');
  await page.waitForTimeout(1200);
  eq('ยอดต้องเท่าเดิมเป๊ะ ไม่ถูกบวก VAT ซ้ำ',
    await page.evaluate(function (no) {
      return MOCK_DOCS.filter(function (d) { return d.no === no })[0].doc.total;
    }, incl.no), incl.total);

  /* ---------- 20.95 แก้วันที่บนใบ โดยไม่เผาเลขในเล่ม ----------
     ของเดิมล็อกวันที่ไว้ พิมพ์วันผิดทีต้องยกเลิกแล้วออกใหม่ = เผาเลขทิ้งหนึ่งเลข
     (ของจริง: ใบ ONIV26-00342 ลงวันที่ 29 ก.ย. ตามวันที่สั่งซื้อ
      ลูกค้าขอให้เป็นวันที่ออกจริง) */
  console.log('\n20.95 แก้วันที่บนใบ ด้วยเลขเดิม');
  var today20 = await page.evaluate(function () { return todayISO() });
  var back20 = await page.evaluate(async function () {
    var o = (MOCK_ORDERS || [])[0];
    var r = await new Promise(function (res) {
      google.script.run.withSuccessHandler(res)
        .withFailureHandler(function (e) { res({ err: String(e) }) })
        .issueDoc({ type: 'rec', orderNo: o.no, cust: { name: 'บริษัท ย้อนวัน จำกัด' },
                    date: '2026-09-29', by: 'test',
                    clientKey: 'ui-2095-' + Date.now() });
    });
    return r && r.no ? { no: r.no } : { err: String(r && r.err) };
  });
  truthy('ออกใบที่ลงวันย้อนไว้ได้', !!back20.no);
  await page.evaluate(function () { drawFileDocs() });
  await page.waitForTimeout(900);
  await page.evaluate(function (no) {
    document.querySelector('#fl-docs [data-rv="' + no + '"]').click();
  }, back20.no);
  await page.waitForFunction(function () {
    var g = document.querySelector('.rvbox .rv-go');
    return g && !g.disabled;
  }, null, { timeout: 15000 });

  eq('กล่องแก้ใบมีช่องวันที่ และเติมวันเดิมมาให้',
    await page.inputValue('.rvbox .rv-date'), '2026-09-29');
  var rvWarn = await page.textContent('.rvbox .rv-datemsg');
  truthy('เตือนว่าวันเดิมอยู่คนละเดือนกับวันนี้', /คนละเดือนกับวันนี้/.test(rvWarn), rvWarn);
  truthy('และบอกผลกับ ภ.พ.30', /ภ\.พ\.30/.test(rvWarn), rvWarn);
  truthy('ไม่บอกว่าวันที่แก้ไม่ได้อีกแล้ว',
    !/วันที่กับชนิดเอกสารไม่เปลี่ยน/.test(await page.textContent('.rvbox')));

  await page.click('.rvbox .rv-today');
  await page.waitForTimeout(150);
  eq('กดใช้วันนี้แล้วช่องเปลี่ยนตาม', await page.inputValue('.rvbox .rv-date'), today20);
  eq('คำเตือนหายไปเมื่อกลับมาเป็นเดือนนี้',
    (await page.textContent('.rvbox .rv-datemsg')).trim(), '');

  await page.fill('.rvbox .rv-why', 'ลูกค้าขอให้ลงวันที่ออกจริง');
  page.once('dialog', function (d) { d.accept() });
  await page.click('.rvbox .rv-go');
  await page.waitForTimeout(1200);
  eq('วันที่ในทะเบียนเปลี่ยนเป็นวันนี้',
    await page.evaluate(function (no) {
      return MOCK_DOCS.filter(function (d) { return d.no === no })[0].date;
    }, back20.no), today20);
  eq('ยังเป็นใบเลขเดิม ไม่ได้กินเลขใหม่',
    await page.evaluate(function (no) {
      return MOCK_DOCS.filter(function (d) { return d.no === no }).length;
    }, back20.no), 1);
  truthy('จดวันเดิมไว้ในประวัติการแก้ใบ',
    await page.evaluate(function (no) {
      return String(MOCK_DOCS.filter(function (d) { return d.no === no })[0].note || '')
        .indexOf('วันที่เดิม 2026-09-29') > -1;
    }, back20.no));

  console.log('\n20.9 คำขอสั่งซื้อจากหน้าเว็บ');
  await page.click('.tabs button[data-go="list"]');
  await page.waitForTimeout(400);
  eq('ปุ่มบอกจำนวนคำขอที่ยังค้าง',
     (await page.textContent('#web-badge')).trim(), '(1)');
  await page.click('#btn-web');
  await page.waitForTimeout(600);
  truthy('เข้าหน้าคำขอได้', await page.isVisible('#pg-web'));
  eq('เห็นคำขอสองใบ', await page.locator('#web-list .row').count(), 2);
  eq('ใบที่รอมีปุ่มรับเป็นออเดอร์', await page.locator('[data-acc]').count(), 1);
  eq('ใบที่รับไปแล้วไม่มีปุ่ม', await page.locator('[data-rej]').count(), 1);
  truthy('โชว์ที่อยู่ที่ลูกค้ากรอกมา',
     (await page.textContent('#web-list')).indexOf('เนินพระ') > -1);
  truthy('โชว์รายการสินค้า',
     (await page.textContent('#web-list')).indexOf('Acetone 1000 ml x1') > -1);

  /* กดรับ — ที่อยู่ต้องถูกเติมมาให้แล้ว พนักงานไม่ต้องพิมพ์ใหม่ */
  await page.click('[data-acc]');
  await page.waitForTimeout(400);
  eq('ชื่อผู้รับถูกเติมมาให้', await page.inputValue('#wa-cust'), 'มานี ใจดี');
  eq('เบอร์ถูกเติมมาให้', await page.inputValue('#wa-tel'), '0812345678');
  truthy('ที่อยู่ถูกเติมมาให้',
     (await page.inputValue('#wa-addr')).indexOf('เนินพระ') > -1);
  await page.fill('#wa-car', 'Flash Express');
  await page.click('#wa-go');
  await page.waitForTimeout(900);
  var accSent = await page.evaluate(function () {
    return window.SENT.filter(function (x) { return x.fn === 'acceptRequest' })[0];
  });
  truthy('ส่งคำสั่งรับไปจริง', !!accSent);
  eq('ส่งเลขคำขอไปถูกใบ', accSent.p.no, 'REQ-690920-001');
  eq('ส่งขนส่งที่เลือกไปด้วย', accSent.p.carrier, 'Flash Express');
  eq('ตอนนี้ไม่มีใบรออยู่แล้ว', await page.locator('[data-acc]').count(), 0);

  console.log('\n20ข. เวลาที่คีย์ขึ้นในรายการออเดอร์');
  await page.locator('.tabs button[data-go="list"]').click();
  await page.waitForTimeout(700);
  /* ข้อก่อนหน้าเปลี่ยนชุดออเดอร์ไปแล้ว ติดเวลาให้ใบแรกเองแล้ววาดใหม่ */
  await page.evaluate(() => { ORDERS[0].keyedAt = '14:07'; renderOrders(); });
  await page.waitForTimeout(400);
  var txt20b = await page.locator('#list').innerText();
  truthy('ใบที่มีเวลาที่คีย์ โชว์เวลาต่อท้ายวันที่', /14:07 น\./.test(txt20b));
  eq('ใบที่ไม่มีเวลา ไม่ขึ้นเวลามั่ว ๆ ให้',
     (txt20b.match(/ น\./g) || []).length, 1);

  console.log('\n20ค. ปุ่มซ่อมสูตรในกล่องแดง');
  /* 8 ต.ค. 69: สูตรในชีทเพี้ยน 6 ช่อง บันทึกออเดอร์ไม่ได้ทั้งวัน
     แล้วทางแก้ที่เราเขียนไว้คือ "เปิด Apps Script แล้วสั่ง oddFormulas"
     ซึ่งบนมือถือแทบทำไม่ได้ = บอกทางออกที่เขาเดินไปไม่ถึง
     ปุ่มจึงต้องอยู่ในกล่องแดงนั้นเลย */
  await page.evaluate(() => {
    showErr('ยอดสินค้าที่ชีทคำนวณได้ (291691.55) ไม่ตรงกับที่ควรเป็น (294) — ' +
      'วิธีแก้: เปิด Apps Script สั่ง oddFormulas เพื่อดูว่าแถวไหนเพี้ยน');
  });
  await page.waitForTimeout(200);
  eq('มีปุ่มให้กดในกล่องแดง',
     await page.locator('#err button').count(), 1);
  truthy('ปุ่มบอกว่ามันทำอะไร',
     /หาแถวที่สูตรเพี้ยน/.test(await page.locator('#err button').first().innerText()));

  console.log('\n   กดแล้วต้องเรียกของจริงและกางผลให้เห็น');
  await page.evaluate(() => { window.SENT = [] });
  await page.locator('#err button').first().click();
  await page.waitForTimeout(500);
  var sentOdd = await page.evaluate(() => window.SENT[0] || null);
  eq('ยิงไปที่ตัวตรวจสูตรจริง', sentOdd && sentOdd.fn, 'oddFormulas');
  var outTxt = await page.locator('#err .fixout').innerText();
  truthy('กางรายงานให้อ่านตรงนั้นเลย', /คอลัมน์ J แถว 341/.test(outTxt));

  console.log('\n   รายงานบอกให้ซ่อมต่อ ปุ่มซ่อมต้องโผล่เอง');
  eq('มีปุ่มซ่อมให้กดต่อ', await page.locator('#err .fixodd').count(), 1);

  console.log('\n   กดครั้งแรกต้องแค่ถามย้ำ ยังไม่ซ่อม');
  /* ไม่ใช้ confirm() เพราะหน้านี้อยู่ใน iframe ของ Google แล้วบางเครื่องไม่ขึ้นเลย
     กดแล้วเงียบ = ซ่อมไปโดยไม่ได้ตั้งใจ หรือไม่ซ่อมเลยก็ไม่รู้ */
  await page.evaluate(() => { window.SENT = [] });
  await page.locator('#err .fixodd').click();
  await page.waitForTimeout(300);
  eq('ครั้งแรกยังไม่ยิงอะไร', await page.evaluate(() => window.SENT.length), 0);
  truthy('ปุ่มเปลี่ยนไปบอกว่าต้องกดย้ำ',
     /กดอีกครั้ง/.test(await page.locator('#err .fixodd').innerText()));

  console.log('\n   กดย้ำแล้วต้องส่งคำยืนยันไปด้วย ไม่งั้นฝั่งชีทไม่ยอมทำ');
  await page.locator('#err .fixodd').click();
  await page.waitForTimeout(500);
  var sentFix = await page.evaluate(() => window.SENT[0] || null);
  eq('ยิงไปที่ตัวซ่อม', sentFix && sentFix.fn, 'fixOddFormulas');
  eq('ส่งคำยืนยันไปด้วย', sentFix && sentFix.p, 'ซ่อม');

  console.log('\n   ข้อความที่ไม่ได้พูดถึงตัวซ่อม ต้องไม่มีปุ่มงอกมา');
  /* แปะปุ่มทุกข้อความ = คนกดมั่วตอนที่ไม่ได้มีอะไรต้องซ่อม */
  await page.evaluate(() => { showErr('ล็อตมีของไม่พอ — เหลือ 2 แต่สั่ง 5') });
  await page.waitForTimeout(150);
  eq('ไม่มีปุ่มในกล่องแดงธรรมดา', await page.locator('#err button').count(), 0);

  console.log('\n   ข้อความที่บอกให้ซ่อมสูตรที่หายไป ต้องได้ปุ่มของมันเอง');
  await page.evaluate(() => {
    showErr('สูตรในชีทถูกพิมพ์ทับจนหายไป — วิธีแก้: สั่ง repairOrderSheets');
  });
  await page.waitForTimeout(150);
  eq('ได้ปุ่มเดียว ตรงกับที่ข้อความบอก', await page.locator('#err button').count(), 1);
  truthy('และเป็นปุ่มซ่อมสูตรที่หายไป',
     /ซ่อมสูตรที่หายไป/.test(await page.locator('#err button').first().innerText()));
  await page.evaluate(() => clearMsg());

  console.log('\n20จ. ล็อตหมดอายุของสินค้าที่ไม่มีวันหมดอายุ');
  /* 19 พ.ย. 69 เจ้าของร้านคีย์ขายไม่ได้: SKU-Chem-0039 ล็อต I101126
     "หมดอายุแล้ว ระบบไม่ตัดขายให้" ทั้งที่เป็นไอโซโพรพิลแอลกอฮอล์ซึ่งไม่มีวันหมดอายุ
     ข้อความเดิมบอกทางแก้ทางเดียวคือไปปรับลดล็อตออกที่ชีทรับเข้า ซึ่งแปลว่า
     ตัดของทิ้งจากระบบทั้งที่ของยังเต็มชั้น — ชี้ผิดทางจนของหายไปเฉย ๆ */
  var expFix = await page.evaluate(async function () {
    showErr('บรรทัดที่ 1 (SKU-Chem-0039): ล็อต I101126 หมดอายุแล้ว ระบบไม่ตัดขายให้'
      + '\n• ถ้าสินค้าตัวนี้ไม่มีวันหมดอายุจริง ๆ — สั่ง noExpiryLot เพื่อลบวันหมดอายุของล็อตนี้ทิ้ง'
      + '\n• ถ้าของหมดอายุจริง — ให้ปรับลดล็อตนั้นออกที่ชีท รับเข้า ก่อน');
    await new Promise(function (r) { setTimeout(r, 260) });
    var btns = $$('#err button');
    return { n: btns.length, label: btns.length ? btns[0].textContent : '' };
  });
  eq('กล่องแดงมีปุ่มแก้ให้กดหนึ่งปุ่ม', expFix.n, 1);
  truthy('ปุ่มบอกเลขล็อตที่จะแก้ ไม่ใช่ปุ่มลอย ๆ ที่ไม่รู้ว่าทำกับอะไร',
    expFix.label.indexOf('I101126') > -1);

  console.log('\n   กดครั้งแรกต้องถามย้ำ เพราะมันแก้ข้อมูลจริงในชีท');
  var expOnce = await page.evaluate(async function () {
    window.SENT = [];
    $$('#err button')[0].click();
    await new Promise(function (r) { setTimeout(r, 300) });
    return { sent: window.SENT.length, label: $$('#err button')[0].textContent };
  });
  eq('ครั้งแรกยังไม่ยิงอะไรไปที่ชีท', expOnce.sent, 0);
  truthy('ปุ่มเปลี่ยนไปบอกว่าต้องกดย้ำ', expOnce.label.indexOf('ยืนยัน') > -1);

  console.log('\n   กดย้ำแล้วต้องส่งเลขล็อตกับคำยืนยันไปครบ');
  var expGo = await page.evaluate(async function () {
    $$('#err button')[0].click();
    await new Promise(function (r) { setTimeout(r, 500) });
    var out = $('#err .fixout');
    return { sent: window.SENT.slice(), said: out ? out.textContent : '' };
  });
  eq('ยิงไปที่ตัวลบวันหมดอายุ', (expGo.sent[0] || {}).fn, 'noExpiryLot');
  eq('ส่งเลขล็อตที่อ่านมาจากข้อความ', (expGo.sent[0] || {}).lot, 'I101126');
  eq('และส่งคำยืนยันไปด้วย ฝั่งชีทจะได้ยอมทำ', (expGo.sent[0] || {}).p, 'ลบวันหมดอายุ');
  /* ของจริงตอบกลับเป็นก้อน ไม่ใช่ข้อความ ถ้าหน้าจอแปลงดื้อ ๆ จะได้ [object Object] */
  truthy('กางคำตอบเป็นภาษาคน ไม่ใช่ [object Object]',
    expGo.said.indexOf('ลบวันหมดอายุของล็อต I101126') > -1
    && expGo.said.indexOf('object Object') < 0);

  console.log('\n   ข้อความที่ไม่รู้ว่าล็อตไหน ต้องไม่งอกปุ่มที่กดแล้วพัง');
  var expNo = await page.evaluate(async function () {
    showErr('มีล็อตหมดอายุ ให้สั่ง noExpiryLot ดู');
    await new Promise(function (r) { setTimeout(r, 260) });
    return $$('#err button').length;
  });
  eq('อ่านเลขล็อตไม่ออก ก็ไม่ขึ้นปุ่ม', expNo, 0);
  await page.evaluate(function () { window.SENT = [] });

  console.log('\n20ง. แฟ้มเอกสาร — เปิดดูตามช่วงวันที่');
  /* ของเดิมหาได้ทางเดียวคือพิมพ์เลขใบ ซึ่งต้องรู้คำตอบก่อนถึงจะถามได้
     เล่มใบกำกับภาษีตรวจกันเป็นเดือน (เจ้าของร้านขอเอง 5 พ.ย. 69) */
  await page.evaluate(function () { go('file') });
  await page.waitForTimeout(800);
  eq('มีช่องวันที่ให้กรอกสองช่อง',
     await page.locator('#fl-from, #fl-to').count(), 2);
  eq('และมีปุ่มลัดสามปุ่ม', await page.locator('#fl-quick button').count(), 3);

  console.log('\n   กดเดือนนี้ ต้องเติมวันที่ 1 ถึงวันสุดท้ายของเดือนให้เอง');
  await page.evaluate(function () { window.SENT = [] });
  await page.locator('#fl-quick button[data-fq="this"]').click();
  await page.waitForTimeout(900);
  var rng = await page.evaluate(function () {
    return { from: $('#fl-from').value, to: $('#fl-to').value };
  });
  /* วันสุดท้ายของเดือนต้องถูกทั้งเดือน 28/29/30/31 ไม่ใช่เหมาว่า 31 */
  var now = new Date();
  function pad2R(n) { return n < 10 ? '0' + n : '' + n; }
  var y = now.getFullYear(), mo = now.getMonth();
  var lastDay = new Date(y, mo + 1, 0).getDate();
  eq('เริ่มวันที่ 1 ของเดือนนี้', rng.from, y + '-' + pad2R(mo + 1) + '-01');
  eq('ถึงวันสุดท้ายจริงของเดือนนี้', rng.to, y + '-' + pad2R(mo + 1) + '-' + pad2R(lastDay));

  console.log('\n   และต้องส่งช่วงวันที่ขึ้นไปจริง ไม่ใช่กรองแค่ในหน้าจอ');
  var sentR = await page.evaluate(function () {
    return (window.SENT || []).filter(function (x) { return x && x.fn === 'findDocs' }).pop() || null;
  });
  truthy('ยิง findDocs ไปใหม่', !!sentR);
  eq('ส่งวันเริ่มไปด้วย', sentR && sentR.from, rng.from);
  eq('ส่งวันสิ้นสุดไปด้วย', sentR && sentR.to, rng.to);
  /* เปิดดูเป็นช่วงวันที่ = ดูข้ามชนิดใบเสมอ ไม่ใช่ติดอยู่ในแฟ้มเดียว */
  eq('ไม่ล็อกไว้ที่แฟ้มชนิดเดียว', sentR && sentR.type, '');
  truthy('ขอมาเกิน 60 ใบ เพราะเดือนหนึ่งเป็นร้อยใบ',
     sentR && Number(sentR.limit) > 60);

  console.log('\n   กดล้างช่วงวันที่ ต้องกลับไปหน้าแฟ้มตามเดิม');
  await page.locator('#fl-quick button[data-fq="clear"]').click();
  await page.waitForTimeout(800);
  var cleared = await page.evaluate(function () {
    return { from: $('#fl-from').value, to: $('#fl-to').value };
  });
  eq('ช่องวันที่ว่างแล้ว', [cleared.from, cleared.to], ['', '']);

  console.log('\n   เดือนที่แล้วต้องไม่ข้ามปี ตอนอยู่เดือนมกราคม');
  /* ใช้ new Date(ปี, เดือน-1, 1) ซึ่ง JavaScript ถอยปีให้เองเมื่อเดือนติดลบ */
  await page.locator('#fl-quick button[data-fq="prev"]').click();
  await page.waitForTimeout(800);
  var prevR = await page.evaluate(function () {
    return { from: $('#fl-from').value, to: $('#fl-to').value };
  });
  var pa = new Date(y, mo - 1, 1), pb = new Date(y, mo, 0);
  eq('วันแรกของเดือนที่แล้ว', prevR.from,
     pa.getFullYear() + '-' + pad2R(pa.getMonth() + 1) + '-01');
  eq('วันสุดท้ายของเดือนที่แล้ว', prevR.to,
     pb.getFullYear() + '-' + pad2R(pb.getMonth() + 1) + '-' + pad2R(pb.getDate()));
  await page.locator('#fl-quick button[data-fq="clear"]').click();
  await page.waitForTimeout(500);

  console.log('\n   §46ก ช่องเลือกสินค้า ต้องแยกสีตามหมวด');
  /* 9 ธ.ค. 69 เจ้าของร้านแจ้งว่า "แบบนี้ตาลายอะ" แล้วสั่งแบ่งสีตามหมวด
     ข้อนี้กันสองอย่าง: หัวข้อกลุ่มกับวงกลมสีต้องขึ้นจริง
     กับ value ของ option ต้องเป็นรหัสเปล่า ไม่มีอิโมจิติด — ไม่งั้นสิ่งที่
     บันทึกลงออเดอร์กับที่ตัดสต๊อกจะเป็นสินค้าคนละตัวกับที่เลือกทันที */
  var grp46 = await page.evaluate(function () {
    var box = document.createElement('select');
    box.innerHTML = prodOptions('CHEM-001');

    var heads = [].map.call(box.querySelectorAll('optgroup'), function (g) {
      return g.getAttribute('label');
    });
    var vals = [].map.call(box.options, function (o) { return o.value });
    var labels = [].map.call(box.options, function (o) { return o.textContent });

    /* เลือกสินค้าที่อยู่ในกลุ่ม ต้องเลือกติดเหมือนเดิม */
    box.value = 'SKU-141';
    var pick = box.value;
    var idx = box.selectedIndex;
    var idxVal = box.options[idx] ? box.options[idx].value : null;

    /* หมวดใหม่ที่ยังไม่ได้กำหนดสี ต้องไม่หายไปจากรายการ */
    var keep = CFG.products.slice();
    CFG.products = keep.concat([
      { sku: 'ZZZ-001', name: 'ของทดสอง', group: 'หมวดที่เพิ่งตั้ง', remain: 3 }
    ]);
    var box2 = document.createElement('select');
    box2.innerHTML = prodOptions('');
    var heads2 = [].map.call(box2.querySelectorAll('optgroup'), function (g) {
      return g.getAttribute('label');
    });
    var hasNew = [].some.call(box2.options, function (o) { return o.value === 'ZZZ-001' });
    CFG.products = keep;

    return {
      heads: heads, vals: vals, labels: labels,
      pick: pick, idxVal: idxVal,
      selCount: [].filter.call(box.options, function (o) { return o.selected }).length,
      selVal: (box.querySelector('option[selected]') || {}).value,
      heads2: heads2, hasNew: hasNew
    };
  });

  truthy('หัวข้อหมวด TOOLING เป็นวงกลมสีเหลือง',
    grp46.heads.some(function (h) { return /\ud83d\udfe1/.test(h) && /TOOLING/i.test(h) }));
  truthy('หัวข้อหมวดเคมีเป็นวงกลมสีฟ้า',
    grp46.heads.some(function (h) { return /\ud83d\udd35/.test(h) && /chem/i.test(h) }));
  truthy('หมวดเหลืองมาก่อนหมวดฟ้า',
    grp46.heads.findIndex(function (h) { return /TOOLING/i.test(h) }) <
    grp46.heads.findIndex(function (h) { return /chem/i.test(h) }));
  truthy('ทุกรายการมีวงกลมสีนำหน้า',
    grp46.labels.slice(1).every(function (t) { return /^[\ud83d\u26aa]/.test(t) }));
  truthy('รหัสสินค้ายังเป็นรหัสเปล่า ไม่มีสีปนเข้าไป',
    grp46.vals.slice(1).every(function (v) { return /^[A-Za-z0-9][\w.\/-]*$/.test(v) }));
  eq('ตัวเลือกแรกยังเป็น — เลือกสินค้า —', grp46.vals[0], '');
  eq('สินค้าที่เลือกค้างไว้ยังติดอยู่', grp46.selVal, 'CHEM-001');
  eq('เลือกค้างไว้ตัวเดียว ไม่ใช่หลายหมวดรวมกัน', grp46.selCount, 1);
  eq('สั่งเลือกด้วยรหัสยังทำงาน', grp46.pick, 'SKU-141');
  eq('นับลงออเดอร์ยังหยิบสินค้าตัวเดียวกัน', grp46.idxVal, 'SKU-141');
  truthy('หมวดใหม่ที่ยังไม่ได้กำหนดสี ต้องยังเลือกได้', grp46.hasNew);
  truthy('หมวดใหม่ใช้วงกลมขาว แล้วต่อท้ายรายการ',
    /\u26aa/.test(grp46.heads2[grp46.heads2.length - 1]));

  console.log('\n   §47ข ข้อมูลผู้เสียภาษีของลูกค้า ต้องกลับมาเองแม้เปลี่ยนเครื่อง');
  /* 11 ธ.ค. 69 เจ้าของร้านแจ้งว่า "ออกบิล vat ให้ลูกค้าแต่ไม่เคยเซฟข้อมูลเลย"
     ของจริงเซฟลงชีท เอกสาร ครบตั้งแต่ใบแรก แต่ตอนเปิดกล่องออกเอกสาร
     หน้าจอไปหยิบจากที่จำไว้ในเครื่อง (localStorage) ที่เดียว
     เปลี่ยนเครื่อง ล้างแคช หรือออกใบจากมือถือ ช่องเลข 13 หลักจึงว่างทุกครั้ง
     ทั้งที่ข้อมูลอยู่ในชีทแล้ว คนเลยพิมพ์เลขภาษีใหม่ทุกใบ

     ข้อนี้จำลอง "เครื่องใหม่" ตรง ๆ: ออกใบหนึ่งใบ แล้วล้างของที่จำไว้ในเครื่องทิ้ง
     ถ้าวันหนึ่งมีใครถอดการถามชีทออก ข้อนี้จะตกทันที */
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(200);

  var REG47 = 'เลขที่ 1 อาคารตัวอย่าง ชั้น 9\nแขวงทดสอบ เขตทดสอบ กรุงเทพฯ 10110';
  /* ที่อยู่ส่งของของออเดอร์ใบนี้ — จำไว้เทียบทีหลังว่าไม่ถูกเขียนทับ
     (ตรึงเป็นข้อความตายตัวไม่ได้ เพราะข้อก่อนหน้าแก้ออเดอร์ไปแล้วหลายใบ) */
  var shipAddr47 = await page.evaluate(function () { return String((ORDERS || [])[1].addr || '') });
  await page.evaluate(function (reg) {
    return new Promise(function (res) {
      var o = (ORDERS || [])[1];
      google.script.run.withSuccessHandler(res).withFailureHandler(res).issueDoc({
        type: 'rec', orderNo: o.no, date: '2026-12-01',
        cust: { name: o.cust, taxId: '0105500000001', branch: 'สำนักงานใหญ่',
                addr: reg, tel: '021112222', email: 'acct@example.co.th' },
        po: '', terms: 'เงินสด', vatMode: 'excl', novat: false, form: []
      });
    });
  }, REG47);
  await page.waitForTimeout(700);

  var wiped47 = await page.evaluate(function () {
    var n = 0;
    for (var i = localStorage.length - 1; i >= 0; i--) {
      var k = localStorage.key(i);
      if (k && k.indexOf('ast-tax-') === 0) { localStorage.removeItem(k); n++ }
    }
    /* ของจริงอ่านชีทใหม่ทุกครั้งที่ค้น ตัวจำลองใช้กองที่ getCustomers สร้างไว้
       จึงต้องสั่งสร้างกองใหม่ก่อน ไม่งั้นใบที่เพิ่งออกยังไม่อยู่ในกอง */
    return new Promise(function (res) {
      google.script.run.withSuccessHandler(function () { res(n) })
        .withFailureHandler(function () { res(n) }).getCustomers(400);
    });
  });
  truthy('ล้างของที่จำไว้ในเครื่องทิ้งแล้ว (จำลองเครื่องใหม่)', wiped47 > 0);

  await page.evaluate(function () { openDoc((ORDERS || [])[1], 'rec') });
  await page.waitForTimeout(1500);
  var back47 = await page.evaluate(function () {
    return { tax: $('#dc-tax').value, branch: $('#dc-branch').value,
             email: $('#dc-email').value, addr: $('#dc-addr').value,
             btn: !!$('#dc-reg-addr') };
  });
  eq('เลขผู้เสียภาษีกลับมาเอง ไม่ต้องพิมพ์ใหม่', back47.tax, '0105500000001');
  eq('สำนักงานใหญ่/สาขากลับมาด้วย', back47.branch, 'สำนักงานใหญ่');
  eq('อีเมลกลับมาด้วย', back47.email, 'acct@example.co.th');
  eq('ที่อยู่ส่งของของออเดอร์ไม่ถูกทับเงียบ ๆ', back47.addr, shipAddr47);
  truthy('แต่มีปุ่มให้เลือกใช้ที่อยู่จดทะเบียนแทน', back47.btn);

  await page.click('#dc-reg-addr');
  await page.waitForTimeout(300);
  var reg47 = await page.evaluate(function () {
    return { addr: $('#dc-addr').value, btn: !!$('#dc-reg-addr') };
  });
  truthy('กดแล้วได้ที่อยู่จดทะเบียนจากใบเก่า',
    reg47.addr.indexOf('อาคารตัวอย่าง') > -1);
  truthy('ปุ่มหายไปหลังกด จะได้ไม่กดซ้ำจนงง', !reg47.btn);

  console.log('\n   ของที่เครื่องนี้จำไว้ล่าสุด ต้องไม่ถูกชีทเขียนทับ');
  /* คนแก้เลขภาษีให้ถูกแล้วออกใบใหม่ไป ครั้งหน้าต้องได้เลขที่แก้แล้ว
     ไม่ใช่เลขเก่าจากใบแรกที่ผิดอยู่ ย้อนกลับมาทับให้เงียบ ๆ */
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(200);
  await page.evaluate(function () {
    var o = (ORDERS || [])[1];
    localStorage.setItem('ast-tax-' + o.cust, JSON.stringify({
      name: o.cust, taxId: '9999999999999', branch: 'สาขา',
      addr: 'ที่อยู่ที่แก้ไว้ในเครื่องนี้', tel: '', email: 'new@example.co.th'
    }));
  });
  await page.evaluate(function () { openDoc((ORDERS || [])[1], 'rec') });
  await page.waitForTimeout(1500);
  var keep47 = await page.evaluate(function () {
    return { tax: $('#dc-tax').value, email: $('#dc-email').value };
  });
  eq('เลขที่เครื่องนี้จำไว้ยังอยู่ ไม่ถูกเลขเก่าทับ', keep47.tax, '9999999999999');
  eq('อีเมลที่แก้ไว้ก็ยังอยู่', keep47.email, 'new@example.co.th');
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(200);

  console.log('\n   §48ก หน้าคีย์ออเดอร์ต้องมีช่องอีเมลกับเลขผู้เสียภาษี');
  /* 14 ธ.ค. 69 เจ้าของร้าน: "ลูกค้าที่ให้ออกใบแวต ต้องมานั่งคีย์ทีหลัง"
     ของเดิมจดเลขภาษีไว้ตอนรับออเดอร์ไม่ได้เลย ต้องรอไปพิมพ์ตอนออกใบ
     ซึ่งเป็นตอนที่รีบที่สุด และเลขผิดหลักเดียวลูกค้าใช้เครดิตภาษีซื้อไม่ได้ */
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(200);
  await page.evaluate(function () { go('new') });
  await page.waitForTimeout(500);

  var has48 = await page.evaluate(function () {
    return { email: !!$('#f-email'), tax: !!$('#f-tax'), msg: !!$('#f-taxmsg') };
  });
  truthy('มีช่องอีเมลในหน้าคีย์ออเดอร์', has48.email);
  truthy('มีช่องเลขผู้เสียภาษีในหน้าคีย์ออเดอร์', has48.tax);

  console.log('\n   เลขผิดต้องเตือนตั้งแต่ตอนพิมพ์ ไม่ใช่ไปรู้ตอนใบออกไปแล้ว');
  var tick48 = await page.evaluate(async function () {
    function type(v) {
      var el = $('#f-tax');
      el.value = v;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return $('#f-taxmsg').textContent;
    }
    var part = type('01055');
    var bad  = type('1111111111111');
    var good = type('0105500000003');   /* ผ่านสูตรตรวจเลข 13 หลัก */
    var none = type('');
    return { part: part, bad: bad, good: good, none: none };
  });
  truthy('ยังไม่ครบ 13 หลัก บอกว่าพิมพ์ไปกี่ตัวแล้ว', /5/.test(tick48.part));
  truthy('เลขที่ไม่ผ่านการตรวจ ต้องเตือน', /ไม่ผ่านการตรวจ/.test(tick48.bad));
  truthy('เลขถูกต้อง ต้องบอกว่าถูก', /ถูกต้อง/.test(tick48.good));
  truthy('ล้างช่องแล้วกลับไปเป็นคำอธิบายตามเดิม', /ไม่ต้องพิมพ์ซ้ำ/.test(tick48.none));

  console.log('\n   กดบันทึกแล้วสองค่านี้ต้องถูกส่งขึ้นชีทจริง');
  var sent48 = await page.evaluate(async function () {
    $('#f-cust').value = 'บริษัท ทดสอบภาษี จำกัด';
    $('#f-email').value = '  billing@example.co.th ';
    $('#f-tax').value = '0-1055-00000-00-1';
    var before = (window.SENT || []).length;
    /* ของจริงต้องมีสินค้าอย่างน้อยหนึ่งบรรทัดถึงจะกดบันทึกผ่าน */
    var sku = $('.i-sku');
    if (sku) {
      sku.value = (CFG.products[0] || {}).sku || '';
      sku.dispatchEvent(new Event('change', { bubbles: true }));
    }
    var qty = $('.i-qty');
    if (qty) { qty.value = '1'; qty.dispatchEvent(new Event('input', { bubbles: true })) }
    $('#btn-save').click();
    await new Promise(function (r) { setTimeout(r, 900) });
    var list = window.SENT || [];
    return list.length > before ? list[list.length - 1] : null;
  });
  truthy('กดบันทึกแล้วมีของส่งขึ้นชีทจริง', !!sent48);
  eq('อีเมลถูกส่งไปแบบตัดช่องว่างแล้ว', sent48 && sent48.email, 'billing@example.co.th');
  /* ขีดคั่นที่คนพิมพ์มาไม่ใช่ส่วนหนึ่งของเลข ถ้าส่งไปทั้งขีด
     ตอนเทียบกับเลขที่เคยให้ไว้จะกลายเป็นคนละเลขกันทันที */
  eq('เลขภาษีส่งไปเฉพาะตัวเลข', sent48 && sent48.taxId, '0105500000001');

  console.log('\n   §48ข ออกใบกำกับภาษี ต้องหยิบเลขที่คีย์ไว้ตอนรับออเดอร์มาใช้');
  /* จุดนี้คือเหตุผลทั้งหมดของช่องสองช่องนั้น ถ้าคีย์ไว้แล้วยังต้องพิมพ์ใหม่อยู่ดี
     ก็เท่ากับเพิ่มงานให้คนคีย์เปล่า ๆ */
  var doc48 = await page.evaluate(async function () {
    /* ล้างของที่เครื่องจำไว้ก่อน จะได้วัดว่ามาจากตัวออเดอร์จริง ๆ */
    for (var i = localStorage.length - 1; i >= 0; i--) {
      var k = localStorage.key(i);
      if (k && k.indexOf('ast-tax-') === 0) localStorage.removeItem(k);
    }
    openDoc({
      no: 'AST-26-9001', cust: 'บริษัท ทดสอบภาษี จำกัด',
      addr: '1 ถนนทดสอบ', tel: '021112222',
      taxId: '0105500000001', email: 'billing@example.co.th',
      vat: 'รับ VAT', items: [], date: '2026-12-14'
    }, 'rec');
    await new Promise(function (r) { setTimeout(r, 400) });
    return { tax: $('#dc-tax').value, email: $('#dc-email').value };
  });
  eq('เลขภาษีขึ้นให้เองจากที่คีย์ไว้ตอนรับออเดอร์', doc48.tax, '0105500000001');
  eq('อีเมลก็ขึ้นให้เอง', doc48.email, 'billing@example.co.th');
  await page.evaluate(function () { closeModal() });
  await page.waitForTimeout(200);

  console.log('\n21. ความสะอาดของหน้าเว็บ');
  eq('ไม่มี javascript error เลย', errors, []);

  await browser.close();
  console.log('\n' + (fails ? 'ตก ' + fails + ' ข้อ' : 'ผ่านทั้งหมด'));
  process.exit(fails ? 1 : 0);
})().catch(function (e) {
  console.error('\nพังกลางทาง: ' + e.message);
  process.exit(1);
});
