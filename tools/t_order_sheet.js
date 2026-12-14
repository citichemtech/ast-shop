/*
 * ทดสอบการเขียนออเดอร์ลงชีท — รัน Sheets.gs / Api.gs จริงบนชีทจำลอง
 *
 *   node tools/t_order_sheet.js
 *
 * สิ่งที่ต้องพิสูจน์ให้ได้ ไม่ใช่แค่ "บันทึกแล้วไม่ error"
 *   - ไม่มีสูตรของชีทถูกเขียนทับแม้แต่ช่องเดียว
 *   - บันทึกล้ม แล้วในชีทต้องไม่เหลือออเดอร์ครึ่งใบ
 *   - กดซ้ำ / เน็ตหลุดแล้วยิงใหม่ ต้องไม่ได้ออเดอร์สองใบ
 */
'use strict';
var FS = require('./fakesheet');
var DATA_ROW = FS.DATA_ROW;
var SH_TEL = 5;   // ออเดอร์_หัวบิล คอลัมน์ E = เบอร์โทรลูกค้า

/* วันหมดอายุของล็อตในชุดทดสอบ ต้องนับจากวันที่รันจริง ไม่ใช่เขียนปีตายตัว
   ของเดิมเขียน '2026-10-01' ไว้เป็นล็อต "หมดอายุก่อน แต่ยังขายได้"
   พอถึงวันนั้นจริง ด่านกันของหมดอายุก็เริ่มปัดล็อตนั้นออก ชุดทดสอบจึงตกเองทั้งชุด
   ทั้งที่โค้ดไม่ได้เปลี่ยนอะไรเลย — ซึ่งกลบของจริงที่อาจพังอยู่ */
function expIn(days) {
  var d = new Date();
  d.setDate(d.getDate() + days);
  function p(n) { return n < 10 ? '0' + n : '' + n; }
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
var EXP_SOON = expIn(30);    /* ใกล้หมดอายุ แต่ยังขายได้ — ตัวที่ FEFO ต้องหยิบก่อน */
var EXP_LATER = expIn(200);  /* ยังอีกนาน — ตัวที่ต้องถูกหยิบทีหลัง */

var fails = 0;
function eq(label, got, want) {
  var ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log((ok ? '  ok   ' : '  FAIL ') + label +
    '  ได้ ' + JSON.stringify(got) + (ok ? '' : '  ควรได้ ' + JSON.stringify(want)));
}
function truthy2(label, got) {
  if (!got) fails++;
  console.log((got ? '  ok   ' : '  FAIL ') + label + '  ได้ ' + JSON.stringify(got));
}
function throws(label, fn, needle) {
  var msg = null;
  try { fn(); } catch (e) { msg = e.message; }
  var ok = msg !== null && (!needle || msg.indexOf(needle) > -1);
  if (!ok) fails++;
  console.log((ok ? '  ok   ' : '  FAIL ') + label + '  ' +
    (msg === null ? 'ไม่ได้ error เลย' : 'error: ' + msg.slice(0, 110)));
  return msg;
}

function order(extra) {
  var o = {
    clientKey: 'k-' + Math.random(),
    date: '2026-08-29', channel: 'เพจ Facebook', cust: 'คุณทดสอบ ระบบ',
    tel: '0812345678', addr: '1/2 ถ.ทดสอบ ต.ในเมือง อ.เมือง เชียงใหม่ 50000',
    carrier: 'Flash Express', track: '', vat: false, discount: 0, ship: 50,
    status: 'รอชำระ', note: '',
    items: [{ sku: 'SKU-141', qty: 20, price: 110 }, { sku: 'SKU-143', qty: 5, price: '' }]
  };
  for (var k in (extra || {})) o[k] = extra[k];
  return o;
}

function rowsWith(sheet, col) {
  var out = [];
  for (var r = DATA_ROW; r <= sheet.getMaxRows(); r++) {
    var v = sheet.cell(r, col).v;
    if (v !== '' && v !== null && v !== undefined) out.push(r);
  }
  return out;
}

/* ============================================================ 1. บันทึกปกติ */
console.log('\n1. บันทึกออเดอร์ปกติ');
var fx = FS.build();
var api = FS.load(fx);
var r1 = api.createOrder(order());
eq('ได้เลขออเดอร์ใบแรก', r1.no, 'AST-26-0001');
eq('ยอดสินค้า = 20x110 + 5x149', r1.subtotal, 20 * 110 + 5 * 149);
eq('ยอดสุทธิ = ยอดสินค้า + ค่าส่ง 50', r1.net, 20 * 110 + 5 * 149 + 50);

var head = fx.sheets['ออเดอร์_หัวบิล'], item = fx.sheets['ออเดอร์_รายการ'];
eq('เขียนหัวบิล 1 แถว', rowsWith(head, 1), [6]);
eq('เขียนรายการ 2 แถว', rowsWith(item, 2), [6, 7]);
eq('ชื่อลูกค้าลงถูกช่อง', head.cell(6, 4).v, 'คุณทดสอบ ระบบ');
eq('ค่าจัดส่งลงถูกช่อง', head.cell(6, 12).v, 50);
eq('ราคาขายจริงบรรทัดแรก = 110', item.cell(6, 9).v, 110);
eq('บรรทัดที่ไม่ได้ตั้งราคาพิเศษ ต้องปล่อยว่างไว้ให้ชีทใช้ราคามาตรฐาน', item.cell(7, 9).v, '');

console.log('\n   ตรวจว่าไม่มีสูตรถูกเขียนทับ');
var over = [];
for (var n in fx.sheets) over = over.concat(fx.sheets[n].overwrittenFormulas);
eq('จำนวนช่องสูตรที่ถูกเขียนทับ', over, []);

/* ================================================== 2. เลขออเดอร์ไม่ซ้ำกัน */
console.log('\n2. เลขออเดอร์เดินต่อ ไม่ซ้ำ');
var r2 = api.createOrder(order());
eq('ใบที่สอง', r2.no, 'AST-26-0002');
var r3 = api.createOrder(order());
eq('ใบที่สาม', r3.no, 'AST-26-0003');
eq('หัวบิลมี 3 แถว', rowsWith(head, 1).length, 3);
eq('รายการมี 6 แถว', rowsWith(item, 2).length, 6);

/* ============================================== 3. กดซ้ำ ต้องไม่ได้สองใบ */
console.log('\n3. กดบันทึกซ้ำด้วย clientKey เดิม');
var same = order({ clientKey: 'ปุ่มเดิม-กดสองที' });
var a = api.createOrder(same);
var b = api.createOrder(same);
eq('ครั้งแรกได้เลขใหม่', a.no, 'AST-26-0004');
eq('ครั้งที่สองได้เลขเดิม', b.no, 'AST-26-0004');
eq('ครั้งที่สองบอกว่าซ้ำ', b.duplicate, true);
eq('หัวบิลยังมีแค่ 4 แถว ไม่ใช่ 5', rowsWith(head, 1).length, 4);

console.log('\n   ไม่ส่ง clientKey มา ต้องไม่ยอมบันทึก');
throws('ปฏิเสธคำขอที่ไม่มี clientKey', function () {
  api.createOrder(order({ clientKey: '' }));
}, 'clientKey');

/* ================================================================ 4. FEFO */
console.log('\n4. ตัดล็อตแบบ FEFO');
var fx4 = FS.build({
  lots: [
    { sku: 'CHEM-001', lotNo: 'L-2703', exp: EXP_LATER, recv: '2026-01-10', qty: 10 },
    { sku: 'CHEM-001', lotNo: 'L-2610', exp: EXP_SOON, recv: '2026-02-20', qty: 4 }
  ]
});
var api4 = FS.load(fx4);
var r4 = api4.createOrder(order({ items: [{ sku: 'CHEM-001', qty: 6, price: '' }] }));
var cut = fx4.sheets['ตัดล็อต'], lot = fx4.sheets['ล็อตสินค้า'];
eq('ตัดสองล็อต', rowsWith(cut, 2).length, 2);
eq('ล็อตที่หมดอายุก่อน ถูกตัดก่อนและตัดหมด 4', [cut.cell(6, 5).v, cut.cell(6, 6).v], ['L-2610', 4]);
eq('ที่เหลือ 2 ไปเอาจากล็อตถัดไป', [cut.cell(7, 5).v, cut.cell(7, 6).v], ['L-2703', 2]);
eq('คงเหลือล็อต L-2703 = 8', lot.cell(6, 9).v, 8);
eq('คงเหลือล็อต L-2610 = 0', lot.cell(7, 9).v, 0);
eq('บอกกลับไปให้หน้าจอเห็นว่าตัดล็อตไหน', r4.lots, ['CHEM-001: L-2610 x4, L-2703 x2']);

console.log('\n   สินค้าที่ไม่ได้คุมล็อต ต้องบันทึกได้ตามปกติ');
var r4b = api4.createOrder(order({ items: [{ sku: 'SKU-141', qty: 3, price: '' }] }));
eq('บันทึกผ่าน', r4b.ok, true);
eq('ไม่มีบรรทัดตัดล็อตเพิ่ม', rowsWith(cut, 2).length, 2);

console.log('\n   สินค้าตัวเดียวกันสองบรรทัดในใบเดียว ต้องไม่แย่งล็อตเดียวกัน');
var fx4c = FS.build({
  lots: [{ sku: 'CHEM-001', lotNo: 'L-A', exp: EXP_SOON, recv: '2026-01-01', qty: 5 },
         { sku: 'CHEM-001', lotNo: 'L-B', exp: EXP_LATER, recv: '2026-01-01', qty: 5 }]
});
var api4c = FS.load(fx4c);
api4c.createOrder(order({ items: [{ sku: 'CHEM-001', qty: 3, price: '' }, { sku: 'CHEM-001', qty: 4, price: '' }] }));
var cut4c = fx4c.sheets['ตัดล็อต'];
var picks = rowsWith(cut4c, 2).map(function (r) { return cut4c.cell(r, 5).v + 'x' + cut4c.cell(r, 6).v; });
eq('รวมกันต้องไม่เกินของที่มี', picks, ['L-Ax3', 'L-Ax2', 'L-Bx2']);
eq('ล็อต L-A ถูกตัดหมดพอดี ไม่ติดลบ', fx4c.sheets['ล็อตสินค้า'].cell(6, 9).v, 0);

/* ================================================= 5. ของไม่พอ ต้องไม่เขียน */
console.log('\n5. ล็อตมีของไม่พอ');
var fx5 = FS.build({ lots: [{ sku: 'CHEM-001', lotNo: 'L-1', exp: '2027-01-01', recv: '2026-01-01', qty: 2 }] });
var api5 = FS.load(fx5);
throws('บอกตัวเลขจริงว่าเหลือเท่าไร', function () {
  api5.createOrder(order({ items: [{ sku: 'CHEM-001', qty: 9, price: '' }] }));
}, 'เหลือรวม 2');
eq('ไม่เขียนหัวบิลเลย', rowsWith(fx5.sheets['ออเดอร์_หัวบิล'], 1), []);
eq('ไม่เขียนรายการเลย', rowsWith(fx5.sheets['ออเดอร์_รายการ'], 2), []);
eq('ไม่เขียนบรรทัดตัดล็อตเลย', rowsWith(fx5.sheets['ตัดล็อต'], 2), []);

console.log('\n   ล็อตหมดอายุแล้ว ต้องไม่ยอมตัดขาย');
var fx5b = FS.build({ lots: [{ sku: 'CHEM-001', lotNo: 'L-เก่า', exp: '2020-01-01', recv: '2019-01-01', qty: 50 }] });
var api5b = FS.load(fx5b);
throws('ปฏิเสธพร้อมบอกเลขล็อต', function () {
  api5b.createOrder(order({ items: [{ sku: 'CHEM-001', qty: 1, price: '' }] }));
}, 'L-เก่า');
eq('ไม่เขียนอะไรลงชีท', rowsWith(fx5b.sheets['ออเดอร์_หัวบิล'], 1), []);

/* ====================================== 6. ข้อมูลไม่ถูกต้อง ต้องกันตั้งแต่ต้น */
console.log('\n6. ข้อมูลไม่ถูกต้อง');
var fx6 = FS.build();
var api6 = FS.load(fx6);
throws('ไม่มีชื่อลูกค้า', function () { api6.createOrder(order({ cust: '' })); }, 'ชื่อลูกค้า');
throws('ไม่มีรายการสินค้า', function () { api6.createOrder(order({ items: [] })); }, 'รายการสินค้า');
throws('SKU ไม่มีในฐานสินค้า', function () {
  api6.createOrder(order({ items: [{ sku: 'SKU-ไม่มีจริง', qty: 1 }] }));
}, 'ไม่พบ SKU');
throws('จำนวนเป็น 0', function () {
  api6.createOrder(order({ items: [{ sku: 'SKU-141', qty: 0 }] }));
}, 'จำนวน');
throws('จำนวนเป็นทศนิยม', function () {
  api6.createOrder(order({ items: [{ sku: 'SKU-141', qty: 2.5 }] }));
}, 'จำนวนเต็ม');
throws('ช่องทางขายที่ไม่มีในชีท ตั้งค่า', function () {
  api6.createOrder(order({ channel: 'TikTok' }));
}, 'ไม่มีในตัวเลือก');
eq('ทั้งหมดนี้ไม่ทิ้งอะไรไว้ในชีทเลย', rowsWith(fx6.sheets['ออเดอร์_หัวบิล'], 1), []);

/* =============================================== 7. ชีทเต็ม ต้องบอกตรง ๆ */
console.log('\n7. ชีทเต็ม (สูตรลากมาไม่ถึง)');
var fx7 = FS.build({ headLimit: 7 });   // มีที่ว่างแค่ 2 แถว
var api7 = FS.load(fx7);
api7.createOrder(order());
api7.createOrder(order());
var m7 = throws('ใบที่สามต้องถูกปฏิเสธพร้อมบอกวิธีแก้', function () { api7.createOrder(order()); }, 'เต็มแล้ว');
eq('บอกด้วยว่าสูตรมีถึงแถวไหน', /แถว 7/.test(m7 || ''), true);
eq('หัวบิลยังมี 2 แถวเท่าเดิม', rowsWith(fx7.sheets['ออเดอร์_หัวบิล'], 1).length, 2);
eq('ไม่มีรายการค้างจากใบที่บันทึกไม่สำเร็จ', rowsWith(fx7.sheets['ออเดอร์_รายการ'], 2).length, 4);

/* ============================ 8. ชีทคำนวณไม่ตรง ต้องถอยทั้งใบ ไม่ทิ้งครึ่งใบ */
console.log('\n8. สูตรในชีทถูกแก้จนยอดไม่ตรง');
var fx8 = FS.build();
var api8 = FS.load(fx8);
var realRecalc = fx8.recalc;
fx8.recalc = function () { realRecalc(); fx8.sheets['ออเดอร์_หัวบิล'].cell(6, 10).v = 1; };
throws('ต้องจับได้ว่ายอดไม่ตรง', function () { api8.createOrder(order()); }, 'ไม่ตรงกับที่ควรเป็น');
eq('ถอยหัวบิลออกหมด', rowsWith(fx8.sheets['ออเดอร์_หัวบิล'], 1), []);
eq('ถอยรายการออกหมด ไม่เหลือออเดอร์ครึ่งใบ', rowsWith(fx8.sheets['ออเดอร์_รายการ'], 2), []);
var over8 = [];
for (var n8 in fx8.sheets) over8 = over8.concat(fx8.sheets[n8].overwrittenFormulas);
eq('ตอนถอยกลับ ต้องไม่ไปล้างสูตรทิ้งด้วย', over8, []);

/* ==================================================== 9. สิทธิ์เข้าใช้งาน */
console.log('\n9. สิทธิ์เข้าใช้งาน');
var fx9 = FS.build();
throws('อีเมลนอกบริษัท ที่ไม่ได้ถูกแชร์ชีท เข้าไม่ได้', function () {
  FS.load(fx9, { email: 'someone@gmail.com', canOpen: false }).createOrder(order());
}, 'ไม่มีสิทธิ์');
throws('ระบบไม่รู้ว่าใคร ต้องปฏิเสธไว้ก่อน', function () {
  FS.load(fx9, { email: '' }).createOrder(order());
}, 'ไม่ทราบว่าคุณเป็นใคร');
eq('คนนอกยิงมาแล้วไม่มีอะไรลงชีท', rowsWith(fx9.sheets['ออเดอร์_หัวบิล'], 1), []);

console.log('\n   ชื่อคนบันทึกต้องเป็นอีเมลจริงของคนที่กด ไม่ใช่ค่าที่หน้าจอส่งมา');
var fx9b = FS.build();
var api9b = FS.load(fx9b, { email: 'malee@chem-inno-tech.com' });
api9b.createOrder(order({ staff: 'คนอื่น' }));
eq('ช่องพนักงาน', fx9b.sheets['ออเดอร์_หัวบิล'].cell(6, 19).v, 'malee@chem-inno-tech.com');

/* ================================== 10. คนสองคนกดพร้อมกัน ต้องไม่ทับกัน */
console.log('\n10. คนสองคนกดบันทึกพร้อมกัน');
var fx10 = FS.build();
var api10 = FS.load(fx10);
var lock = api10.LockService.getScriptLock();
lock.tryLock();   // จำลองว่าอีกคนถือ lock อยู่
throws('คนที่สองต้องถูกบอกให้รอ ไม่ใช่เขียนทับ', function () { api10.createOrder(order()); }, 'ลองกดใหม่');
eq('ไม่มีอะไรลงชีทระหว่างที่ถูกบล็อก', rowsWith(fx10.sheets['ออเดอร์_หัวบิล'], 1), []);
lock.releaseLock();
eq('พอปล่อย lock แล้วบันทึกได้ตามปกติ', api10.createOrder(order()).no, 'AST-26-0001');

/* ======================== 11. มีช่องว่างกลางตาราง ต้องไม่เขียนทับของเดิม */
console.log('\n11. มีคนลบข้อมูลไว้กลางตาราง');
var fx11 = FS.build();
var api11 = FS.load(fx11);
api11.createOrder(order({ items: [{ sku: 'SKU-141', qty: 1 }] }));
api11.createOrder(order({ items: [{ sku: 'SKU-141', qty: 2 }] }));
api11.createOrder(order({ items: [{ sku: 'SKU-141', qty: 3 }] }));
// ลบใบกลางทิ้งด้วยมือ เหลือช่องว่างที่แถว 7
fx11.sheets['ออเดอร์_หัวบิล'].cell(7, 1).v = '';
fx11.sheets['ออเดอร์_รายการ'].cell(7, 2).v = '';
fx11.recalc();
var r11 = api11.createOrder(order({ items: [{ sku: 'SKU-141', qty: 9 }] }));
eq('ใบใหม่ไปลงช่องว่างกลางตาราง', fx11.sheets['ออเดอร์_หัวบิล'].cell(7, 1).v, r11.no);
eq('ใบที่สามที่อยู่แถว 8 ต้องยังอยู่ครบ', fx11.sheets['ออเดอร์_หัวบิล'].cell(8, 1).v, 'AST-26-0003');
eq('รายการของใบที่สามก็ยังอยู่', fx11.sheets['ออเดอร์_รายการ'].cell(8, 7).v, 3);
eq('เลขใหม่ไม่ซ้ำกับที่มีอยู่', r11.no, 'AST-26-0004');

/* ============================================== 12. ข้อมูลตั้งต้นของหน้าจอ */
console.log('\n12. ข้อมูลตั้งต้นที่ส่งให้หน้าจอ');
var fx12 = FS.build({ lots: [{ sku: 'CHEM-001', lotNo: 'L-9', exp: '2027-05-01', recv: '2026-01-01', qty: 7 }] });
var api12 = FS.load(fx12);
fx12.recalc();
var boot = api12.getBootstrap();
eq('ส่งสินค้าครบทุกตัว', boot.products.length, 3);
eq('มีราคาขายมาด้วย', boot.products[0].price, 129);
eq('มีตัวเลือกช่องทางขาย', boot.lists.channel, ['หน้าร้าน', 'Shopee', 'เพจ Facebook']);
eq('มีตัวเลือกขนส่ง', boot.lists.carrier.length, 5);
eq('บอกเลขออเดอร์ถัดไป', boot.nextNo, 'AST-26-0001');
eq('บอกว่า SKU ไหนคุมล็อตและเหลือเท่าไร', boot.lots['CHEM-001'].total, 7);
eq('บอกล็อตที่จะถูกตัดก่อน', boot.lots['CHEM-001'].next.lotNo, 'L-9');
eq('สินค้าที่ไม่ได้คุมล็อต ต้องไม่โผล่มา', boot.lots['SKU-141'], undefined);

/* ================================================= 13. setup() สั่งซ้ำได้ */
console.log('\n13. setup() สั่งซ้ำแล้วต้องไม่ทำข้อมูลหาย');
var fx13 = FS.build({ lots: [{ sku: 'CHEM-001', lotNo: 'L-เดิม', exp: '2027-01-01', recv: '2026-01-01', qty: 40 }] });
var api13 = FS.load(fx13);
api13.createOrder(order({ items: [{ sku: 'CHEM-001', qty: 5, price: '' }] }));
api13.setup();
api13.setup();   // สั่งซ้ำ
fx13.recalc();
eq('ล็อตเดิมยังอยู่', fx13.sheets['ล็อตสินค้า'].cell(6, 4).v, 'L-เดิม');
eq('จำนวนรับยังเท่าเดิม', fx13.sheets['ล็อตสินค้า'].cell(6, 7).v, 40);
eq('บรรทัดตัดล็อตยังอยู่', fx13.sheets['ตัดล็อต'].cell(6, 6).v, 5);
eq('ออเดอร์เดิมยังอยู่', fx13.sheets['ออเดอร์_หัวบิล'].cell(6, 1).v, 'AST-26-0001');
eq('บันทึกออเดอร์ต่อได้หลัง setup', api13.createOrder(order({ items: [{ sku: 'CHEM-001', qty: 1, price: '' }] })).no, 'AST-26-0002');

console.log('\n   ถ้าคอลัมน์ Q มีคนใช้ไปแล้ว ต้องหยุด ไม่เขียนทับ');
var fx13b = FS.build();
var api13b = FS.load(fx13b);
fx13b.sheets['ออเดอร์_รายการ'].cell(5, 17).v = 'คอลัมน์ที่เจ้าของร้านเพิ่มเอง';
throws('หยุดพร้อมบอกว่าเจออะไร', function () { api13b.setup(); }, 'มีหัวข้อ');
eq('ไม่เขียนทับหัวข้อเดิม', fx13b.sheets['ออเดอร์_รายการ'].cell(5, 17).v, 'คอลัมน์ที่เจ้าของร้านเพิ่มเอง');

/* ============================================ 14. อ่านออเดอร์กลับมาใช้งาน */
console.log('\n14. อ่านออเดอร์กลับมา (ใบปะหน้า / ข้อความแจ้งพัสดุ)');
var fx14 = FS.build();
var api14 = FS.load(fx14);
api14.setup();
api14.createOrder(order({ date: '2026-08-27', cust: 'ลูกค้าคนแรก' }));
api14.createOrder(order({ date: '2026-08-29', cust: 'ลูกค้าคนที่สอง', items: [{ sku: 'SKU-143', qty: 2 }] }));
var list = api14.getOrders(10);
eq('ได้ออเดอร์ครบ', list.length, 2);
eq('ใบล่าสุดอยู่บนสุด', list[0].cust, 'ลูกค้าคนที่สอง');
eq('มีรายการสินค้าติดมาด้วย', list[0].items.length, 1);
eq('รายการของแต่ละใบไม่ปนกัน', list[1].items.length, 2);
eq('ยอดสุทธิมาจากสูตรในชีท', list[1].net, 20 * 110 + 5 * 149 + 50);
eq('บรรทัดที่ไม่ตั้งราคาพิเศษ ใช้ราคามาตรฐาน', list[0].items[0].price, 149);
eq('ที่อยู่ครบสำหรับพิมพ์ใบปะหน้า', list[0].addr.indexOf('เชียงใหม่') > -1, true);

console.log('\n   ใส่เลขพัสดุย้อนหลัง');
var t14 = api14.setTracking(list[0].no, 'TH0011223344', 'ส่งแล้ว');
eq('บันทึกสำเร็จ', t14.changed, true);
var list2 = api14.getOrders(10);
eq('เลขพัสดุขึ้นแล้ว', list2[0].track, 'TH0011223344');
eq('สถานะเปลี่ยนแล้ว', list2[0].status, 'ส่งแล้ว');
eq('ยอดเงินของใบนั้นไม่ถูกแตะ', list2[0].net, list[0].net);
eq('ลง Log ไว้สองบรรทัด (เลขพัสดุ + สถานะ)', rowsWith(fx14.sheets['Log'], 2).length >= 2, true);
throws('ออเดอร์ที่ไม่มีจริง', function () { api14.setTracking('AST-26-9999', 'X'); }, 'ไม่พบออเดอร์');
throws('สถานะที่ไม่มีในชีท ตั้งค่า', function () {
  api14.setTracking(list[0].no, 'TH1', 'ส่งไปแล้วมั้ง');
}, 'ไม่มีในตัวเลือก');

var over14 = [];
for (var n14 in fx14.sheets) over14 = over14.concat(fx14.sheets[n14].overwrittenFormulas);
eq('ยังไม่มีสูตรถูกเขียนทับเลย', over14, []);

console.log('\n   เบอร์ผู้ส่งที่ชีทเก็บเป็นตัวเลข ต้องได้ศูนย์นำหน้าคืน');
var fx14b = FS.build();
var api14b = FS.load(fx14b, {});
api14b.setup();
/* ชีทของจริงแปลง '0961929993' เป็นตัวเลข 961929993 — จำลองให้เหมือนกัน */
fx14b.sheets['ตั้งค่าแอป'].cell(8, 2).v = 961929993;
eq('ใบปะหน้าต้องได้ 0961929993 ไม่ใช่ 961929993',
  api14b.getBootstrap().app.sender.tel, '0961929993');

console.log('\n   ค่าตั้งต้นสำหรับใบปะหน้า');
var boot14 = api14.getBootstrap();
eq('มีชื่อผู้ส่ง', boot14.app.sender.name, 'AST Chem-Tooling');
eq('มีค่าจัดส่งเริ่มต้น', boot14.app.shipFee, 50);
eq('มีลิงก์ติดตามของ Flash', /flashexpress/.test(boot14.app.track['Flash Express'] || ''), true);

/* ====================== 14.5 ใครเป็นคนคีย์ (ใช้บัญชี Google เดียวทั้งร้าน) */
console.log('\n14.5 ชื่อคนคีย์ออเดอร์');
var fx145 = FS.build();
var api145 = FS.load(fx145, { email: 'citisales01@chem-inno-tech.com' });
api145.setup();
var o145 = order(); o145.by = 'น้องบี';
api145.createOrder(o145);
eq('ช่องพนักงานเก็บชื่อคนคีย์ ไม่ใช่อีเมล',
  fx145.sheets['ออเดอร์_หัวบิล'].cell(6, 19).v, 'น้องบี');
eq('Log ยังเก็บอีเมลจริงไว้เป็นหลักฐาน',
  /citisales01@chem-inno-tech\.com/.test(
    rowsWith(fx145.sheets['Log'], 2).map(function (r) {
      return String(fx145.sheets['Log'].cell(r, 3).v) + ' ' +
             String(fx145.sheets['Log'].cell(r, 10).v);
    }).join(' ')), true);

var fx146 = FS.build();
var api146 = FS.load(fx146, { email: 'citisales01@chem-inno-tech.com' });
api146.setup();
api146.createOrder(order());
eq('ไม่ได้เลือกชื่อ ก็ใช้อีเมลไปก่อน ไม่ปล่อยว่าง',
  fx146.sheets['ออเดอร์_หัวบิล'].cell(6, 19).v, 'citisales01@chem-inno-tech.com');

/* ============================== 15. เปิดชีทได้ = ใช้แอปได้ */
console.log('\n15. สิทธิ์เดินตามการแชร์ชีท');
var fx15 = FS.build();
var api15 = FS.load(fx15, { email: 'freelance@gmail.com' });
eq('อีเมลนอกบริษัทแต่ถูกแชร์ชีทให้ ใช้ได้', api15.createOrder(order()).ok, true);
eq('ชื่อผู้บันทึกเป็นอีเมลจริง', fx15.sheets['ออเดอร์_หัวบิล'].cell(6, 19).v, 'freelance@gmail.com');

var fx15b = FS.build();
throws('เปิดชีทไม่ได้ และไม่ใช่โดเมนบริษัท → เข้าไม่ได้', function () {
  FS.load(fx15b, { email: 'stranger@gmail.com', canOpen: false }).createOrder(order());
}, 'ยังไม่มีสิทธิ์');
eq('คนนอกยิงมาแล้วไม่มีอะไรลงชีท', rowsWith(fx15b.sheets['ออเดอร์_หัวบิล'], 1), []);

// ข้อที่ทำให้เจ้าของร้านเข้าไม่ได้ทั้งที่แชร์ชีทแล้ว: เคยจำคำว่า "ไม่มีสิทธิ์" ไว้ 5 นาที
var fx15c = FS.build();
var denied = FS.load(fx15c, { email: 'newstaff@gmail.com', canOpen: false });
throws('ครั้งแรกยังไม่ได้แชร์ → ปฏิเสธ', function () { denied.createOrder(order()); }, 'ยังไม่มีสิทธิ์');
eq('พอแชร์ชีทให้แล้ว เข้าได้ทันที ไม่ต้องรอแคชหมดอายุ',
  FS.load(fx15c, { email: 'newstaff@gmail.com' }).createOrder(order()).ok, true);

throws('อ่านอีเมลไม่ออก → ปฏิเสธไว้ก่อน', function () {
  FS.load(FS.build(), { email: '' }).createOrder(order());
}, 'ไม่ทราบว่าคุณเป็นใคร');

/* =========================== 16. สินค้าซื้อมาขายไป (พิมพ์ชื่อเอง ไม่มี SKU) */
console.log('\n16. สินค้าซื้อมาขายไป');

var fx16 = FS.build();
var api16 = FS.load(fx16);
var p16 = fx16.sheets['ฐานสินค้า'], rc16 = fx16.sheets['รับเข้า'];
var it16 = fx16.sheets['ออเดอร์_รายการ'], hd16 = fx16.sheets['ออเดอร์_หัวบิล'];

console.log('\n   ใส่ต้นทุนมาด้วย → ลงฐานสินค้าและลงรับเข้าให้ครบ');
var f1 = api16.createOrder(order({
  items: [{ free: true, name: 'สายลมร้อน 2000W', qty: 3, price: 1200, cost: 820 }]
}));
eq('บันทึกผ่าน', f1.ok, true);
eq('ยอดสินค้า = 3 x 1200', f1.subtotal, 3600);

var newRow = rowsWith(p16, 2).slice(-1)[0];
eq('เพิ่มสินค้าเข้าฐานสินค้าหนึ่งแถว', rowsWith(p16, 2).length, fx16.demo.length + 1);
eq('รหัสที่ออกให้เป็นชุด SKU-X', p16.cell(newRow, 2).v, 'SKU-X001');
eq('อยู่หมวดซื้อมาขายไป ไม่ปนกับของในสต๊อกจริง', p16.cell(newRow, 3).v, 'ซื้อมาขายไป');
eq('ชื่อสินค้าเก็บตามที่พิมพ์', p16.cell(newRow, 4).v, 'สายลมร้อน 2000W');
eq('เก็บต้นทุนและราคาขายไว้ครบ', [p16.cell(newRow, 7).v, p16.cell(newRow, 8).v], [820, 1200]);
eq('ยอดยกมาเป็นศูนย์ ของยังไม่เคยเข้าสต๊อก', p16.cell(newRow, 9).v, 0);

var rcRow = rowsWith(rc16, 6).slice(-1)[0];
eq('ลงรับเข้าให้หนึ่งแถว', rowsWith(rc16, 6).length, 1);
eq('รับเข้าอ้างรหัสเดียวกับที่เพิ่งเพิ่ม', rc16.cell(rcRow, 6).v, 'SKU-X001');
eq('รับเข้าเท่าจำนวนที่ขายพอดี สต๊อกจึงสุทธิเป็นศูนย์ ไม่ติดลบ', rc16.cell(rcRow, 8).v, 3);
eq('ต้นทุนต่อหน่วยลงตามที่กรอก', rc16.cell(rcRow, 9).v, 820);
eq('ประเภทเลือกจากรายการในชีท ไม่ใช่คำที่คิดเอง', rc16.cell(rcRow, 4).v, 'ซื้อเข้า');
eq('อ้างเลขออเดอร์ไว้ ตามรอยกลับได้', rc16.cell(rcRow, 3).v, f1.no);

eq('บรรทัดในออเดอร์อ้างรหัสที่เพิ่งออก ไม่ใช่ชื่อดิบ', it16.cell(6, 4).v, 'SKU-X001');
eq('ชีทคิดยอดของบรรทัดนี้ได้ถูก', it16.cell(6, 10).v, 3600);
eq('ลง Log ว่าสินค้าตัวนี้มาจากไหน',
  rowsWith(fx16.sheets['Log'], 2).map(function (r) { return fx16.sheets['Log'].cell(r, 4).v; })
    .indexOf('เพิ่มสินค้า') > -1, true);

console.log('\n   ขายชื่อเดิมซ้ำที่ต้นทุนเดิม → ใช้รหัสเดิม ไม่สร้างรหัสใหม่');
var f2 = api16.createOrder(order({
  items: [{ free: true, name: '  สายลมร้อน 2000W ', qty: 1, price: 1250, cost: 820 }]
}));
eq('ไม่มีสินค้าใหม่เพิ่มอีก', rowsWith(p16, 2).length, fx16.demo.length + 1);
eq('ยังใช้รหัสเดิม', it16.cell(7, 4).v, 'SKU-X001');
eq('แต่ลงรับเข้าเพิ่มตามจำนวนที่ขายรอบนี้', rowsWith(rc16, 6).length, 2);
eq('ราคาขายรอบนี้ต่างจากเดิมได้ ไม่ไปแก้ราคาในฐานสินค้า', p16.cell(newRow, 8).v, 1200);
eq('ยอดใบนี้ใช้ราคาที่กรอกรอบนี้', f2.subtotal, 1250);

console.log('\n   ชื่อเดิมแต่ต้นทุนเปลี่ยน → แยกรหัสใหม่ กำไรของใบเก่าจะได้ไม่เพี้ยนตาม');
api16.createOrder(order({
  items: [{ free: true, name: 'สายลมร้อน 2000W', qty: 2, price: 1300, cost: 900 }]
}));
var newRow2 = rowsWith(p16, 2).slice(-1)[0];
eq('ได้รหัสใหม่', p16.cell(newRow2, 2).v, 'SKU-X002');
eq('ต้นทุนของรหัสเดิมไม่ถูกแก้', p16.cell(newRow, 7).v, 820);
eq('รหัสใหม่เก็บต้นทุนรอบนี้', p16.cell(newRow2, 7).v, 900);

/* ไม่ใส่ต้นทุนก็ต้องลงฐานสินค้า

   ของเดิมไม่ลง แล้วเขียนชื่อลงช่องรหัสแทน ยอดเงินถูกก็จริง แต่ช่องชื่อสินค้าในชีท
   เป็นสูตร VLOOKUP หารหัสในฐานสินค้า หาไม่เจอจึงได้คำว่า "ไม่พบ SKU"
   แล้วคำนั้นไปพิมพ์บนใบกำกับภาษีที่ส่งลูกค้าจริง (ONIV26-00245)
   ชื่อสินค้าบนใบภาษีผิด = ใบใช้ไม่ได้ทั้งใบ */
console.log('\n   ไม่ใส่ต้นทุน → ยังลงฐานสินค้า แค่เว้นช่องต้นทุนไว้');
var before = rowsWith(p16, 2).length, beforeRecv = rowsWith(rc16, 6).length;
var f4 = api16.createOrder(order({
  items: [{ free: true, name: 'ขาตั้งชั่วคราว', qty: 2, price: 500, cost: '' }]
}));
eq('ยอดยังคิดถูก', f4.subtotal, 1000);
eq('เพิ่มสินค้าเข้าฐานให้หนึ่งตัว', rowsWith(p16, 2).length, before + 1);
eq('ลงรับเข้าเท่าที่ขาย สต๊อกจึงไม่ติดลบ', rowsWith(rc16, 6).length, beforeRecv + 1);

var pr4 = rowsWith(p16, 2).slice(-1)[0];
eq('ได้รหัสชุดซื้อมาขายไป', String(p16.cell(pr4, 2).v).slice(0, 5), 'SKU-X');
eq('ชื่อในฐานสินค้าคือชื่อที่พิมพ์', p16.cell(pr4, 4).v, 'ขาตั้งชั่วคราว');
eq('ช่องต้นทุนเว้นว่างไว้ ไม่ใช่เดาเป็นศูนย์', p16.cell(pr4, 7).v, '');

var ir4 = rowsWith(it16, 2).slice(-1)[0];
eq('ช่องรหัสสินค้าเป็นรหัสจริง ไม่ใช่ชื่อ', String(it16.cell(ir4, 4).v).slice(0, 5), 'SKU-X');

/* ข้อสอบสำคัญของหมวดนี้: ชื่อที่จะไปพิมพ์บนใบ ต้องเป็นชื่อสินค้าจริง */
var got4 = api16.getOrders(0).filter(function (o) { return o.no === f4.no })[0];
eq('ชื่อที่จะพิมพ์บนใบคือชื่อสินค้าจริง', got4.items[0].name, 'ขาตั้งชั่วคราว');

console.log('\n   ชื่อเดิม ต้นทุนว่างเหมือนกัน ต้องใช้รหัสเดิม ไม่สร้างรหัสใหม่ทุกใบ');
var beforeAgain = rowsWith(p16, 2).length;
var f4b = api16.createOrder(order({
  items: [{ free: true, name: 'ขาตั้งชั่วคราว', qty: 1, price: 500, cost: '' }]
}));
eq('ไม่มีรหัสใหม่เพิ่ม', rowsWith(p16, 2).length, beforeAgain);
eq('ใช้รหัสเดิม', it16.cell(rowsWith(it16, 2).slice(-1)[0], 4).v, p16.cell(pr4, 2).v);

console.log('\n   ชื่อเดิมแต่ครั้งนี้ใส่ต้นทุน = คนละตัว ต้องแยกรหัส');
/* ต้นทุนว่าง (ยังไม่รู้) กับต้นทุน 0 (รู้ว่าไม่มีทุน) ไม่ใช่เรื่องเดียวกัน
   ถ้าตีรวมกัน ของที่ยังไม่รู้ต้นทุนจะไปเกาะรหัสเดิม แล้วกำไรของใบเก่าเปลี่ยนตามเงียบ ๆ */
api16.createOrder(order({
  items: [{ free: true, name: 'ขาตั้งชั่วคราว', qty: 1, price: 500, cost: 0 }]
}));
eq('ได้รหัสใหม่แยกจากตัวที่ต้นทุนว่าง', rowsWith(p16, 2).length, beforeAgain + 1);

/* พิมพ์ซ้ำใบที่คีย์ไปแล้วก่อนแก้ ต้องได้ชื่อจริง ไม่ใช่คำว่า "ไม่พบ SKU"
   จำลองแถวแบบเดิม: ช่องรหัสเป็นชื่อสินค้า ช่องชื่อเป็นผลลัพธ์สูตรที่หาไม่เจอ */
console.log('\n   ใบที่คีย์ไปแล้วก่อนแก้ ต้องพิมพ์ซ้ำได้ชื่อจริง');
var oldRow = rowsWith(it16, 2).slice(-1)[0] + 1;
it16.cell(oldRow, 2).v = f4.no;
it16.cell(oldRow, 4).v = 'เหล็กฉากสั่งพิเศษ';
it16.cell(oldRow, 5).v = 'ไม่พบ SKU';
it16.cell(oldRow, 7).v = 3;
it16.cell(oldRow, 9).v = 120;
var got5 = api16.getOrders(0).filter(function (o) { return o.no === f4.no })[0];
var line5 = got5.items.filter(function (i) { return i.sku === 'เหล็กฉากสั่งพิเศษ' })[0];
truthy2('เจอบรรทัดเก่า', !!line5);
eq('พิมพ์ชื่อจริงแทนคำว่า "ไม่พบ SKU"', line5.name, 'เหล็กฉากสั่งพิเศษ');

console.log('\n   กรอกไม่ครบ ต้องปฏิเสธตั้งแต่ยังไม่เขียนอะไรลงชีท');
var rows16 = rowsWith(hd16, 1).length;
throws('พิมพ์ชื่อเองแต่ไม่ใส่ชื่อ', function () {
  api16.createOrder(order({ items: [{ free: true, name: '  ', qty: 1, price: 100 }] }));
}, 'ยังไม่ได้ใส่ชื่อ');
throws('พิมพ์ชื่อเองแต่ไม่ใส่ราคาขาย', function () {
  api16.createOrder(order({ items: [{ free: true, name: 'ของไม่มีราคา', qty: 1, price: '' }] }));
}, 'ต้องใส่ราคาขายด้วย');
throws('ต้นทุนติดลบ', function () {
  api16.createOrder(order({ items: [{ free: true, name: 'ของทุนติดลบ', qty: 1, price: 10, cost: -5 }] }));
}, 'ต้นทุนไม่ถูกต้อง');
eq('ใบที่ปฏิเสธไม่ทิ้งหัวบิลไว้เลย', rowsWith(hd16, 1).length, rows16);

console.log('\n   ล้มกลางทางหลังเขียนสินค้าไปแล้ว ต้องถอยให้เกลี้ยง');
var fx16b = FS.build();
var api16b = FS.load(fx16b);
var p16b = fx16b.sheets['ฐานสินค้า'], rc16b = fx16b.sheets['รับเข้า'];
var realRecalc16 = fx16b.recalc;
fx16b.recalc = function () { realRecalc16(); fx16b.sheets['ออเดอร์_หัวบิล'].cell(6, 10).v = 1; };
throws('บันทึกล้มกลางทาง', function () {
  api16b.createOrder(order({
    items: [{ free: true, name: 'ของที่บันทึกไม่สำเร็จ', qty: 1, price: 900, cost: 600 }]
  }));
});
eq('ไม่มีหัวบิลค้าง', rowsWith(fx16b.sheets['ออเดอร์_หัวบิล'], 1), []);
eq('ไม่มีสินค้าแปลกหน้าค้างในฐานสินค้า', rowsWith(p16b, 2).length, fx16b.demo.length);
eq('ไม่มีแถวรับเข้าค้าง ทำให้สต๊อกเกินจริง', rowsWith(rc16b, 6), []);

var over16 = [];
for (var n16 in fx16.sheets) over16 = over16.concat(fx16.sheets[n16].overwrittenFormulas);
for (var n16b in fx16b.sheets) over16 = over16.concat(fx16b.sheets[n16b].overwrittenFormulas);
eq('ยังไม่มีสูตรถูกเขียนทับเลย', over16, []);

/* ================ 17. ล้างออเดอร์เก่า เก็บของวันนี้ไว้ (เลิกทดลอง เริ่มของจริง) */
console.log('\n17. ล้างออเดอร์เก่า เก็บของวันนี้');

function isoToday() {
  var d = new Date();
  function p(n) { return n < 10 ? '0' + n : '' + n; }
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

var fx17 = FS.build({
  lots: [{ sku: 'CHEM-001', lotNo: 'L-2610', exp: EXP_SOON, recv: '2026-08-01', qty: 50 }]
});
var api17 = FS.load(fx17);
var TODAY = isoToday();

/* สามใบของเมื่อวาน (ใบทดลอง) + สองใบของวันนี้ (ของจริงที่เพิ่งคีย์) */
api17.createOrder(order({ date: '2026-08-20', cust: 'ทดลอง ก' }));
api17.createOrder(order({ date: '2026-08-21', cust: 'ทดลอง ข',
  items: [{ sku: 'CHEM-001', qty: 4, price: '' }] }));
api17.createOrder(order({ date: '2026-08-22', cust: 'ทดลอง ค' }));
var keepA = api17.createOrder(order({ date: TODAY, cust: 'ลูกค้าจริง ก' }));
var keepB = api17.createOrder(order({ date: TODAY, cust: 'ลูกค้าจริง ข',
  items: [{ sku: 'CHEM-001', qty: 6, price: '' }] }));

var h17 = fx17.sheets['ออเดอร์_หัวบิล'], i17 = fx17.sheets['ออเดอร์_รายการ'];
var c17 = fx17.sheets['ตัดล็อต'], lot17 = fx17.sheets['ล็อตสินค้า'];
eq('ตั้งต้นมีห้าใบ', rowsWith(h17, 1).length, 5);
eq('ล็อตถูกตัดไปแล้ว 10 ชิ้น เหลือ 40', lot17.cell(DATA_ROW, 9).v, 40);

console.log('\n   ดูก่อน ต้องยังไม่ลบอะไรเลย');
var pv17 = api17.previewClearOldOrders();
truthy2('บอกว่ายังไม่ได้ลบ', /ยังไม่ได้ลบอะไรเลย/.test(pv17));
truthy2('บอกว่าเก็บของวันนี้ไว้ 2 ใบ', /เก็บไว้ \(ของวันนี้\): 2 ใบ/.test(pv17));
truthy2('บอกว่าจะล้าง 3 ใบ', /จะล้าง \(ก่อนวันนี้\): 3 ใบ/.test(pv17));
eq('พรีวิวแล้วออเดอร์ยังอยู่ครบห้าใบ', rowsWith(h17, 1).length, 5);

console.log('\n   สั่งจริงต้องพิมพ์คำยืนยันให้ตรง');
throws('พิมพ์คำยืนยันผิด ต้องไม่ลบอะไร', function () { api17.clearOldOrders('ลบเลย'); }, 'กันกดพลาด');
eq('ยังอยู่ครบห้าใบ', rowsWith(h17, 1).length, 5);

console.log('\n   ล้างจริง');
var msg17 = api17.clearOldOrders('ล้างออเดอร์เก่า');
eq('เหลือเฉพาะของวันนี้ 2 ใบ', rowsWith(h17, 1).length, 2);
eq('ใบที่เหลือคือใบจริงทั้งคู่',
  rowsWith(h17, 1).map(function (r) { return h17.cell(r, 4).v; }).sort(),
  ['ลูกค้าจริง ก', 'ลูกค้าจริง ข']);
eq('เลขใบที่เหลือไม่ถูกแตะ',
  rowsWith(h17, 1).map(function (r) { return h17.cell(r, 1).v; }).sort(),
  [keepA.no, keepB.no].sort());

var leftNos = {};
rowsWith(h17, 1).forEach(function (r) { leftNos[h17.cell(r, 1).v] = true; });
eq('บรรทัดสินค้าที่เหลือ อ้างเฉพาะใบที่ยังอยู่',
  rowsWith(i17, 2).filter(function (r) { return !leftNos[i17.cell(r, 2).v]; }), []);
eq('แถวตัดล็อตที่เหลือ อ้างเฉพาะใบที่ยังอยู่',
  rowsWith(c17, 2).filter(function (r) { return !leftNos[c17.cell(r, 2).v]; }), []);

eq('ของในล็อตที่ใบทดลองตัดไป คืนกลับมาแล้ว', lot17.cell(DATA_ROW, 9).v, 50 - 6);
truthy2('รายงานบอกว่าชีทเอกสารไม่ถูกแตะ', /เอกสาร: ไม่แตะเลย/.test(msg17));
eq('ลง Log ไว้ว่าใครล้าง',
  rowsWith(fx17.sheets['Log'], 2).map(function (r) { return fx17.sheets['Log'].cell(r, 4).v; })
    .indexOf('ล้างออเดอร์') > -1, true);

console.log('\n   สั่งซ้ำอีกรอบ ต้องไม่ไปกินใบของวันนี้');
api17.clearOldOrders('ล้างออเดอร์เก่า');
eq('ยังเหลือสองใบเท่าเดิม', rowsWith(h17, 1).length, 2);

var over17 = [];
for (var n17 in fx17.sheets) over17 = over17.concat(fx17.sheets[n17].overwrittenFormulas);
eq('ล้างแล้วสูตรของชีทยังอยู่ครบ ไม่โดนล้างไปด้วย', over17, []);

/* ============ 18. ปุ่ม Run ในหน้า Apps Script ส่งค่าเข้าฟังก์ชันไม่ได้ */
console.log('\n18. สั่งล้างจากปุ่ม Run (กดสองครั้ง)');

var fx18 = FS.build();
var api18 = FS.load(fx18);
api18.createOrder(order({ date: '2026-08-20' }));
api18.createOrder(order({ date: isoToday() }));
var h18 = fx18.sheets['ออเดอร์_หัวบิล'];

console.log('\n   กดครั้งแรก ต้องได้แต่ตัวเลข ยังไม่ลบ');
var first = api18.clearOldOrdersNow();
truthy2('บอกว่ายังไม่ได้ลบอะไร', /ยังไม่ได้ลบอะไรเลย/.test(first));
truthy2('บอกให้กดซ้ำถึงจะล้างจริง', /กด Run ที่ clearOldOrdersNow อีกครั้ง/.test(first));
truthy2('เห็นตัวเลขก่อนว่าจะหายกี่ใบ', /จะล้าง \(ก่อนวันนี้\): 1 ใบ/.test(first));
eq('ออเดอร์ยังอยู่ครบสองใบ', rowsWith(h18, 1).length, 2);

console.log('\n   ปลดล็อกของคนละฟังก์ชันต้องไม่ทะลุถึงกัน');
var firstAll = api18.clearAllOrdersNow();
truthy2('กดตัวล้างทั้งหมดครั้งแรก ก็ยังไม่ลบเหมือนกัน', /ยังไม่ได้ลบอะไรเลย/.test(firstAll));
eq('ยังอยู่ครบสองใบ', rowsWith(h18, 1).length, 2);

console.log('\n   กดซ้ำครั้งที่สอง ถึงล้างจริง');
api18.clearOldOrdersNow();
eq('ล้างของเก่าไป เหลือของวันนี้', rowsWith(h18, 1).length, 1);

console.log('\n   ปลดล็อกหมดไปกับการกดครั้งที่สอง กด Run ซ้ำต้องไม่ล้างซ้ำ');
truthy2('กลับไปเป็นแค่รายงานอีกครั้ง',
  /ยังไม่ได้ลบอะไรเลย/.test(api18.clearOldOrdersNow()));
eq('ใบของวันนี้ยังอยู่', rowsWith(h18, 1).length, 1);

console.log('\n   armClear ปลดล็อกล่วงหน้าให้ทั้งสองตัว กดครั้งเดียวก็ล้างเลย');
api18.armClear();
api18.clearAllOrdersNow();
eq('ล้างทั้งหมดแล้ว', rowsWith(h18, 1), []);

var over18 = [];
for (var n18 in fx18.sheets) over18 = over18.concat(fx18.sheets[n18].overwrittenFormulas);
eq('สูตรของชีทยังอยู่ครบ', over18, []);

/* ================= 19. เอกสารออกผิด — ยกเลิกใบเดิม แล้วออกใบใหม่แทน */
console.log('\n19. ยกเลิกเอกสารที่ออกผิด');

var fx19 = FS.build();
var api19 = FS.load(fx19);
api19.setup();
var o19 = api19.createOrder(order({ cust: 'ลูกค้าที่พิมพ์ชื่อผิด' }));
var doc19 = fx19.sheets['เอกสาร'];
var DC = 5;   // E = เลขที่ออเดอร์
var DV = 20;  // T = เหตุผลที่ยกเลิก

var d1 = api19.issueDoc({
  clientKey: 'dk-1', type: 'rec', orderNo: o19.no,
  cust: { name: 'ชื่อที่พิมพ์ผิด', taxId: '0105500000000' }, by: 'น้องบี'
});
eq('ออกใบเสร็จ/ใบกำกับภาษีได้', d1.ok, true);

console.log('\n   ยังไม่ยกเลิก ต้องออกใบชนิดเดิมซ้ำไม่ได้');
throws('กันออกใบกำกับภาษีสองใบให้การขายครั้งเดียว', function () {
  api19.issueDoc({ clientKey: 'dk-2', type: 'rec', orderNo: o19.no, cust: { name: 'ชื่อที่ถูก' } });
}, 'ไปแล้วเป็นใบ');

console.log('\n   เหตุผลสั้นไป ต้องไม่ยอมให้ยกเลิก');
throws('บังคับให้บอกเหตุผล', function () { api19.voidDoc(d1.no, 'ผิด'); }, 'อย่างน้อย 5 ตัวอักษร');
throws('ไม่บอกเลยก็ไม่ได้', function () { api19.voidDoc(d1.no, ''); }, 'อย่างน้อย 5 ตัวอักษร');
throws('ใบที่ไม่มีจริง', function () { api19.voidDoc('ONIV26-99999', 'ออกผิดชนิดเอกสาร'); }, 'ไม่พบเอกสาร');

var row19 = 0;
for (var r19 = DATA_ROW; r19 <= doc19.getMaxRows(); r19++) {
  if (doc19.cell(r19, 2).v === d1.no) { row19 = r19; break; }
}
eq('ยังไม่ถูกยกเลิก เพราะเหตุผลไม่ผ่าน', doc19.cell(row19, DV).v, '');

console.log('\n   ยกเลิกจริง');
var vd = api19.voidDoc(d1.no, 'ชื่อลูกค้าบนใบผิด ออกใบใหม่แทน', 'น้องบี');
eq('บอกกลับมาว่ายกเลิกใบไหน', vd.no, d1.no);
truthy2('เขียนเหตุผลลงชีทจริง', /ชื่อลูกค้าบนใบผิด/.test(String(doc19.cell(row19, DV).v)));
truthy2('ติดชื่อคนกดยกเลิกไว้ด้วย', /ยกเลิกโดย น้องบี/.test(String(doc19.cell(row19, DV).v)));

eq('แถวเดิมยังอยู่ ไม่ได้ถูกลบทิ้ง', doc19.cell(row19, 2).v, d1.no);
eq('ยอดของใบเดิมไม่ถูกแตะ', doc19.cell(row19, 17).v > 0, true);
eq('ยังอ้างออเดอร์เดิมอยู่', doc19.cell(row19, DC).v, o19.no);
truthy2('ยังมีภาพถ่ายของใบไว้พิมพ์ย้อนหลัง', String(doc19.cell(row19, 21).v).length > 10);

var back = api19.getDoc(d1.no);
truthy2('ดึงใบที่ยกเลิกกลับมาดูได้', back.ok);
truthy2('และบอกว่าถูกยกเลิกแล้ว', /ชื่อลูกค้าบนใบผิด/.test(back.meta.voidWhy));

console.log('\n   ยกเลิกซ้ำใบเดิมไม่ได้ เหตุผลครั้งแรกจะได้ไม่ถูกทับ');
var keep = String(doc19.cell(row19, DV).v);
throws('บอกว่ายกเลิกไปแล้ว', function () { api19.voidDoc(d1.no, 'ลองยกเลิกซ้ำดู'); }, 'ถูกยกเลิกไปแล้ว');
eq('เหตุผลเดิมยังอยู่ครบ', String(doc19.cell(row19, DV).v), keep);

console.log('\n   ยกเลิกแล้วออกใบใหม่ให้ออเดอร์เดิมได้ทันที');
var d2 = api19.issueDoc({
  clientKey: 'dk-3', type: 'rec', orderNo: o19.no, cust: { name: 'ชื่อที่ถูกต้อง' }
});
eq('ออกใบใหม่ได้โดยไม่ต้องยืนยันซ้ำ', d2.ok, true);
truthy2('เป็นเลขใบใหม่ ไม่เอาเลขเดิมมาใช้ซ้ำ', d2.no !== d1.no);

var docs19 = api19.listDocs(o19.no);
eq('ออเดอร์นี้มีสองใบในทะเบียน', docs19.length, 2);
eq('ใบที่ยกเลิกยังอยู่ในรายการ พร้อมเหตุผล',
  docs19.filter(function (d) { return d.voidWhy; }).length, 1);
eq('และมีใบที่ยังใช้ได้อยู่หนึ่งใบ',
  docs19.filter(function (d) { return !d.voidWhy; }).map(function (d) { return d.no; }), [d2.no]);

eq('ลง Log ว่ายกเลิกใบไหน',
  rowsWith(fx19.sheets['Log'], 2).map(function (r) { return fx19.sheets['Log'].cell(r, 4).v; })
    .indexOf('ยกเลิกเอกสาร') > -1, true);

var over19 = [];
for (var n19 in fx19.sheets) over19 = over19.concat(fx19.sheets[n19].overwrittenFormulas);
eq('ยกเลิกแล้วไม่มีสูตรถูกเขียนทับ', over19, []);

/* ========== 20. ตรวจว่าแอปอ่านไฟล์ไหน และในไฟล์นั้นมีรหัสอะไรอยู่จริง */
console.log('\n20. ตัวตรวจว่าแอปอ่านไฟล์ไหน');

var fx20 = FS.build({ products: [
  { sku: 'SKU-141', name: 'End Mill 3.0', price: 129, cost: 35 },
  { sku: 'SKU-Chem-99', name: 'ล้างคราบน้ำมัน So Cleaner O-014 (1000ml)', price: 250, cost: 120 },
  { sku: 'SKU-Chem-104', name: 'Acetone 99.9% (20 ลิตร)', price: 1200, cost: 800 }
] });
var api20 = FS.load(fx20);
var chk = api20.checkSheet();

truthy2('บอกชื่อไฟล์ที่แอปกำลังอ่าน', /AST_ระบบออเดอร์และสต๊อก3008/.test(chk));
truthy2('บอกลิงก์ไฟล์ให้กดเทียบได้', /docs\.google\.com\/spreadsheets/.test(chk));
truthy2('นับสินค้าทั้งหมด', /ฐานสินค้า: 3 รายการ/.test(chk));
truthy2('แยกเฉพาะเคมีออกมา', /เป็นเคมี 2 รายการ/.test(chk));
truthy2('โชว์รหัสเคมีที่อยู่ในชีทจริง', /SKU-Chem-99/.test(chk) && /SKU-Chem-104/.test(chk));
truthy2('ไม่เอาสินค้าที่ไม่ใช่เคมีมาปน', chk.indexOf('SKU-141  End Mill') < 0);
truthy2('บอกทั้งยอดยกมาและยอดคงเหลือ', /ยกมา 1000/.test(chk) && /คงเหลือ 1000/.test(chk));
truthy2('รายงานอาการของชีทสต๊อกด้วย', /สูตรที่ถูกพิมพ์ทับเป็นเลขนิ่ง/.test(chk));

console.log('\n   ยังไม่มีออเดอร์ ต้องบอกตรง ๆ ว่าอาจเขียนลงคนละไฟล์');
truthy2('บอกว่าไม่มีออเดอร์เลย', /ออเดอร์ในไฟล์นี้: 0 ใบ/.test(chk));
truthy2('เตือนว่าอาจเป็นคนละไฟล์กับที่เปิดดูอยู่', /คนละไฟล์/.test(chk));

console.log('\n   พอมีออเดอร์แล้ว ต้องโชว์เลขใบให้เอาไปกรอกในใบสรุปได้');
var only141 = [{ sku: 'SKU-141', qty: 1, price: '' }];
api20.createOrder(order({ cust: 'ลูกค้าใบแรก', items: only141 }));
api20.createOrder(order({ cust: 'ลูกค้าใบสอง', items: only141 }));
var chk3 = api20.checkSheet();
truthy2('นับออเดอร์ถูก', /ออเดอร์ในไฟล์นี้: 2 ใบ/.test(chk3));
truthy2('โชว์เลขใบล่าสุดให้เอาไปใช้ได้', /AST-26-0001, AST-26-0002/.test(chk3));
truthy2('บอกเลขใบต่อไป', /ใบต่อไปจะเป็น: AST-26-0003/.test(chk3));
truthy2('อธิบายว่าใบสรุปออเดอร์โชว์ทีละใบ', /ใบสรุปออเดอร์ โชว์ทีละใบ/.test(chk3));
truthy2('และบอกว่า #N\/A เป็นเรื่องปกติ ไม่ใช่ของเสีย', /ไม่ใช่ของเสีย/.test(chk3));
truthy2('ชีทดี ต้องบอกว่ายอดที่เห็นเชื่อได้', /ยอดคงเหลือที่เห็นในแอปเชื่อได้/.test(chk));

console.log('\n   ชีทสต๊อกพัง ต้องเตือนว่ายอดที่เห็นยังเชื่อไม่ได้');
var st20 = fx20.sheets['สต๊อกคงเหลือ'];
st20.cell(8, 9).v = 1234; st20.cell(8, 9).f = '';   // สูตรถูกพิมพ์ทับเป็นเลขนิ่ง
var chk2 = api20.checkSheet();
truthy2('จับได้ว่ามีสูตรถูกพิมพ์ทับ', /เป็นเลขนิ่ง [1-9]/.test(chk2));
truthy2('และบอกให้ไปซ่อมก่อน', /repairStockSheet/.test(chk2));

eq('ตัวตรวจอ่านอย่างเดียว ไม่แก้อะไรในชีทเลย',
  (function () {
    var o = [];
    for (var k in fx20.sheets) o = o.concat(fx20.sheets[k].overwrittenFormulas);
    return o;
  })(), []);

/* ============ 21. เบอร์ผู้รับที่ชีทเก็บเป็นตัวเลข ศูนย์หน้าต้องไม่หาย */
console.log('\n21. เบอร์โทรผู้รับบนใบปะหน้า');

var fx21 = FS.build();
var api21 = FS.load(fx21);
api21.createOrder(order({ cust: 'ลูกค้าเบอร์ศูนย์นำหน้า' }));

/* ชีทจริงตั้งช่องเบอร์เป็นตัวเลข พอคีย์ 0812345678 ลงไปจะเหลือ 812345678
   จำลองอาการนั้นตรง ๆ ด้วยการเขียนค่าเป็นตัวเลขทับลงไป */
fx21.sheets['ออเดอร์_หัวบิล'].cell(DATA_ROW, SH_TEL).v = 812345678;
var got21 = api21.getOrders(5)[0];
eq('เติมศูนย์หน้าคืนให้ คนส่งของจะได้โทรหาผู้รับได้', got21.tel, '0812345678');

fx21.sheets['ออเดอร์_หัวบิล'].cell(DATA_ROW, SH_TEL).v = '0812345678';
eq('เบอร์ที่เก็บเป็นข้อความอยู่แล้ว ต้องไม่ถูกแก้', api21.getOrders(5)[0].tel, '0812345678');

fx21.sheets['ออเดอร์_หัวบิล'].cell(DATA_ROW, SH_TEL).v = '02-123-4567';
eq('เบอร์บ้านที่มีขีดคั่น ต้องไม่ถูกแตะ', api21.getOrders(5)[0].tel, '02-123-4567');

/* ====== 22. เปิดชีทไม่ได้ ต้องบอกว่าบัญชีไหนและต้องแชร์ให้ใคร */
console.log('\n22. เปิดชีทไม่ได้ ต้องบอกทางแก้ให้ครบ');

var fx22 = FS.build();
var api22 = FS.load(fx22);
truthy2('เปิดได้ปกติ ต้องบอกว่าใช้งานได้เลย', /ใช้งานได้เลย/.test(api22.whoAmI()));
truthy2('บอกบัญชีที่รันสคริปต์', /citisales01@chem-inno-tech\.com/.test(api22.whoAmI()));

/* ====== 22ข. หาสินค้าซ้ำในฐานสินค้า และบอกว่าตัวไหนลบได้จริง */
console.log('\n22ข. สินค้าชื่อซ้ำ ต้องแยกให้ออกว่าตัวไหนลบได้ ตัวไหนลบแล้วพัง');
/* 9 ธ.ค. 69 เจ้าของร้านถามว่า "ฐานข้อมูลสินค้าซ้ำ ลบได้ไหม"
   ตอบรวม ๆ ว่าได้หรือไม่ได้ ล้วนผิดทั้งคู่ — ตัวที่ไม่เคยขายลบได้สบาย
   แต่ตัวที่เคยขายแล้ว ลบไปใบเก่าทุกใบจะขึ้น "ไม่พบ SKU" แทนชื่อสินค้า
   เพราะชื่อในชีทออเดอร์เป็นสูตร VLOOKUP หารหัสในฐานสินค้า */

var fx23 = FS.build();
var api23 = FS.load(fx23);
var P23 = fx23.sheets['ฐานสินค้า'];
/* คอลัมน์ของชีท ฐานสินค้า: B=รหัส C=หมวด D=ชื่อ F=หน่วย H=ราคาขาย */
var PC = { sku: 2, group: 3, name: 4, unit: 6, price: 8 };

/* วางสินค้าสามตัว: สองตัวแรกชื่อซ้ำกันต่างแค่ช่องว่าง (เจอจริงในชีทของร้าน)
   ตัวที่สองไม่เคยขายและไม่มีล็อต ตัวที่สามไม่ซ้ำกับใคร */
function put23(row, sku, name) {
  P23.cell(row, PC.sku).v = sku;
  P23.cell(row, PC.name).v = name;
  P23.cell(row, PC.group).v = 'TOOLING';
  P23.cell(row, PC.unit).v = 'ชิ้น';
  P23.cell(row, PC.price).v = 100;
}
put23(DATA_ROW,     'SKU-A1', 'Endmill Corn Cut 2F 3.175 *17*3.175*38L');
put23(DATA_ROW + 1, 'SKU-A2', 'Endmill Corn Cut 2F 3.175*17*3.175*38L');
put23(DATA_ROW + 2, 'SKU-B1', 'String end mill 2F 6.0-22-6.0');

/* SKU-A1 เคยถูกขายไปแล้วหนึ่งบรรทัด — ตัวนี้ห้ามลบ */
fx23.sheets['ออเดอร์_รายการ'].cell(DATA_ROW, 4).v = 'SKU-A1';   /* D = รหัสสินค้า */

var rep23 = api23.dupProducts();

truthy2('บอกว่าเจอกลุ่มที่ชื่อซ้ำกัน', /ชื่อซ้ำกัน 1 กลุ่ม/.test(rep23), rep23);
truthy2('ชื่อที่ต่างแค่ช่องว่าง ต้องนับว่าซ้ำ', rep23.indexOf('SKU-A1') > -1 &&
        rep23.indexOf('SKU-A2') > -1);
truthy2('สินค้าที่ไม่ซ้ำกับใคร ต้องไม่ถูกลากมาด้วย', rep23.indexOf('SKU-B1') < 0);

/* อ่านบรรทัดของแต่ละตัวออกมาดูคำตัดสิน */
function verdict23(sku) {
  var line = rep23.split('\n').filter(function (l) { return l.indexOf(sku) > -1 })[0] || '';
  return /ห้ามลบ/.test(line) ? 'ห้ามลบ' : (/ลบได้/.test(line) ? 'ลบได้' : '(ไม่เจอ)');
}
truthy2('ตัวที่เคยขายไปแล้ว ต้องบอกว่าห้ามลบ', verdict23('SKU-A1') === 'ห้ามลบ',
        verdict23('SKU-A1'));
truthy2('ตัวที่ไม่เคยขายและไม่มีของ ต้องบอกว่าลบได้', verdict23('SKU-A2') === 'ลบได้',
        verdict23('SKU-A2'));
truthy2('บอกเลขแถวในชีทให้ไปลบถูกแถว', new RegExp('แถว ' + (DATA_ROW + 1)).test(rep23));
truthy2('และอธิบายว่าทำไมตัวที่ห้ามลบถึงลบไม่ได้', /ไม่พบ SKU/.test(rep23));
truthy2('พร้อมบอกทางออกแทนการลบ', /เลิกใช้/.test(rep23));

/* ของที่ยังค้างในล็อต ก็ห้ามลบเหมือนกัน ถึงจะไม่เคยขาย */
var fx24 = FS.build();
var api24 = FS.load(fx24);
var P24 = fx24.sheets['ฐานสินค้า'];
P24.cell(DATA_ROW, PC.sku).v = 'SKU-C1';
P24.cell(DATA_ROW, PC.name).v = 'ของซ้ำมีสต๊อก';
P24.cell(DATA_ROW + 1, PC.sku).v = 'SKU-C2';
P24.cell(DATA_ROW + 1, PC.name).v = 'ของซ้ำมีสต๊อก';
/* ชีท ล็อตสินค้า: B=รหัส D=เลขล็อต I=คงเหลือ */
var L24 = fx24.sheets['ล็อตสินค้า'];
L24.cell(DATA_ROW, 2).v = 'SKU-C2';
L24.cell(DATA_ROW, 4).v = 'L-001';
L24.cell(DATA_ROW, 9).v = 5;

var rep24 = api24.dupProducts();
var lineC2 = rep24.split('\n').filter(function (l) { return l.indexOf('SKU-C2') > -1 })[0] || '';
truthy2('ไม่เคยขายแต่ยังมีของในล็อต ก็ต้องห้ามลบ', /ห้ามลบ/.test(lineC2), lineC2);
truthy2('และบอกจำนวนที่เหลือให้เห็น', /เหลือในล็อต 5/.test(lineC2), lineC2);

/* ====== 22ก. สิทธิ์ "ผู้อ่าน" — เปิดได้ อ่านได้ แต่บันทึกไม่ได้ */
console.log('\n22ก. บัญชีที่มีสิทธิ์ผู้อ่านอย่างเดียว ต้องบอกตั้งแต่แรก');
/* 25 พ.ย. 69 เจ้าของร้านคีย์ออเดอร์ไม่ได้ ขึ้น "คุณไม่มีสิทธิ์เข้าถึงเอกสารที่ต้องการ"
   ทั้งที่หน้าจอเปิดได้ ค้นลูกค้าเจอ ดูออเดอร์เก่าได้หมด — เพราะสิทธิ์ผู้อ่าน
   เปิดชีทได้และอ่านได้ครบ จะพังก็ต่อเมื่อถึงวินาทีที่เขียน
   ด่านเดิมถามแค่ "เปิดได้ไหม" จึงปล่อยผ่าน แล้วไปล้มตอนบันทึกด้วยข้อความดิบของกูเกิล
   ที่ไม่บอกเลยว่าต้องทำอะไรต่อ เสียเวลาไล่หาสาเหตุกันทั้งวัน */

var fx22r = FS.build();
var api22r = FS.load(fx22r);
api22r.__setAccess('VIEW');

var sawRead = null, sawWrite = null;
try { api22r.getOrders(5); } catch (e) { sawRead = e.message || String(e); }
truthy2('อ่านอย่างเดียวก็ยังต้องไม่ผ่านด่าน ไม่ใช่ปล่อยไปล้มตอนเขียน', sawRead !== null);
truthy2('บอกว่าเป็นสิทธิ์ผู้อ่าน ไม่ใช่ข้อความดิบของกูเกิล',
  /ผู้อ่าน/.test(String(sawRead)));
truthy2('บอกวิธีแก้ว่าต้องเปลี่ยนเป็นผู้แก้ไข', /ผู้แก้ไข/.test(String(sawRead)));
truthy2('และบอกลิงก์ไฟล์ที่ต้องไปแชร์', /spreadsheets\/d\//.test(String(sawRead)));

truthy2('whoAmI ต้องไม่ตอบว่าใช้งานได้เลย ทั้งที่บันทึกอะไรไม่ได้',
  !/ใช้งานได้เลย/.test(api22r.whoAmI()));
truthy2('แต่ต้องบอกว่าเปิดไฟล์ได้ จะได้ไม่ไปไล่หาเรื่องแชร์ผิดทาง',
  /เปิดไฟล์ได้ปกติ/.test(api22r.whoAmI()));
truthy2('และบอกว่าติดตรงสิทธิ์ผู้อ่าน', /ผู้อ่าน/.test(api22r.whoAmI()));

/* ถามสิทธิ์ไม่ได้ (ยังไม่ได้อนุญาตไดรฟ์) ต้องไม่ล็อกคนออกจากระบบ
   ด่านนี้มีไว้อธิบาย ไม่ได้มีไว้กันคนเพิ่ม — ตรวจไม่ได้ต้องปล่อยผ่านเหมือนเดิม */
var fx22u = FS.build();
var api22u = FS.load(fx22u);
api22u.__denyAccessCheck();
var okUnknown = true;
try { api22u.getOrders(5); } catch (e) { okUnknown = false; }
truthy2('ตรวจสิทธิ์ไม่ได้ ต้องยังใช้งานได้ตามเดิม ไม่ใช่ล็อกคนออก', okUnknown);
truthy2('และ whoAmI บอกให้ไปกด authDrive ก่อน', /authDrive/.test(api22u.whoAmI()));
truthy2('บอกลิงก์ไฟล์ที่ผูกอยู่', /spreadsheets\/d\//.test(api22.whoAmI()));

var blocked = FS.load(FS.build(), { canOpen: false, owner: 'robot@chem-inno-tech.com' });
var w22 = blocked.whoAmI();
truthy2('เปิดไม่ได้ ต้องบอกตรง ๆ', /เปิดไฟล์นี้ไม่ได้/.test(w22));
truthy2('บอกอีเมลที่ต้องเอาไปแชร์', /robot@chem-inno-tech\.com/.test(w22));
truthy2('บอกว่าต้องให้สิทธิ์ระดับไหน', /ผู้แก้ไข/.test(w22));

var msg22 = throws('งานอื่นที่ต้องเปิดชีท ต้องได้ข้อความเดียวกัน ไม่ใช่ error ดิบของ Google',
  function () { blocked.getBootstrap(); }, 'เปิดชีทไม่ได้ด้วยบัญชี');
truthy2('ในข้อความมีอีเมลที่ต้องแชร์ให้', /robot@chem-inno-tech\.com/.test(msg22));
truthy2('และมีลิงก์ไฟล์ให้กดเปิดไปแชร์ได้เลย', /spreadsheets\/d\//.test(msg22));

/* ====== 23. สูตรของชีทออเดอร์ถูกพิมพ์ทับ ต้องซ่อมได้โดยไม่กินข้อมูลที่คนกรอก */
console.log('\n23. ซ่อมสูตรของชีทออเดอร์');

var fx23 = FS.build();
var api23 = FS.load(fx23);
api23.createOrder(order({ cust: 'ลูกค้าที่ต้องไม่หาย' }));
var i23 = fx23.sheets['ออเดอร์_รายการ'], h23 = fx23.sheets['ออเดอร์_หัวบิล'];

/* จำลองอาการจริง: วางทับจนสูตรของแถวต้น ๆ กลายเป็นค่านิ่ง
   (ชีทจริงเสีย 333 ช่อง ราว 28 แถวแรก ส่วนแถวลึก ๆ ยังดี) */
var CALC_ITEM = [1, 3, 5, 6, 8, 10, 11, 12, 13, 14, 15, 16];
for (var r23 = DATA_ROW; r23 < DATA_ROW + 20; r23++) {
  CALC_ITEM.forEach(function (c) { i23.cell(r23, c).f = ''; i23.cell(r23, c).v = ''; });
}
var keepNo = i23.cell(DATA_ROW, 2).v, keepSku = i23.cell(DATA_ROW, 4).v, keepQty = i23.cell(DATA_ROW, 7).v;
truthy2('ก่อนซ่อม ข้อมูลออเดอร์ยังอยู่', !!keepNo && !!keepSku);

var msg23 = api23.repairOrderSheets();
truthy2('รายงานบอกว่าซ่อมชีทออเดอร์_รายการ', /ออเดอร์_รายการ: ซ่อม \d+ ช่อง/.test(msg23));
truthy2('บอกว่าใช้แถวไหนเป็นต้นแบบ', /ใช้แถว \d+ เป็นต้นแบบ/.test(msg23));
truthy2('บอกว่าไม่แตะคอลัมน์ที่คนกรอกเอง', /ไม่ถูกแตะเลย/.test(msg23));

eq('สูตรกลับมาครบ ไม่เหลือช่องที่เป็นค่านิ่ง',
  (function () {
    var n = 0;
    for (var r = DATA_ROW; r < DATA_ROW + 20; r++)
      CALC_ITEM.forEach(function (c) { if (String(i23.cell(r, c).f || '').charAt(0) !== '=') n++; });
    return n;
  })(), 0);

console.log('\n   ข้อมูลที่คนกรอกเองต้องอยู่ครบเป๊ะ ห้ามถูกสูตรทับ');
eq('เลขออเดอร์ในบรรทัดยังอยู่', i23.cell(DATA_ROW, 2).v, keepNo);
eq('รหัสสินค้ายังอยู่', i23.cell(DATA_ROW, 4).v, keepSku);
eq('จำนวนยังอยู่', i23.cell(DATA_ROW, 7).v, keepQty);
eq('ชื่อลูกค้าในหัวบิลยังอยู่', h23.cell(DATA_ROW, 4).v, 'ลูกค้าที่ต้องไม่หาย');

console.log('\n   ชีทที่ดีอยู่แล้ว ต้องไม่ไปแตะ');
var msg23b = api23.repairOrderSheets();
truthy2('สั่งซ้ำแล้วบอกว่าปกติดีอยู่แล้ว', /ปกติดีอยู่แล้ว/.test(msg23b));
truthy2('และไม่ได้ซ่อมอะไรเพิ่ม', /รวมซ่อม 0 ช่อง/.test(msg23b));

console.log('\n   ไม่มีแถวไหนสูตรครบเลย ต้องบอกตรง ๆ ไม่ใช่เดาสูตรเอง');
var fx23c = FS.build();
var api23c = FS.load(fx23c);
var i23c = fx23c.sheets['ออเดอร์_รายการ'];
for (var r = DATA_ROW; r <= 1200; r++) i23c.cell(r, 15).f = '';
truthy2('บอกว่าไม่มีต้นแบบให้คัดลอก',
  /ไม่มีแถวไหนสูตรครบเลย/.test(api23c.repairOrderSheets()));

console.log('\n   คอลัมน์ที่ใช้วัดถูกล้างหมด ต้องไม่ข้ามไปเงียบ ๆ');
var fx23d = FS.build();
var api23d = FS.load(fx23d);
var i23d = fx23d.sheets['ออเดอร์_รายการ'];
for (var r = DATA_ROW; r <= 1200; r++) i23d.cell(r, 10).f = '';
truthy2('บอกว่าไม่เหลือสูตรเลย และให้ไปกู้จากประวัติเวอร์ชัน',
  /ไม่เหลือสูตรเลยแม้แต่แถวเดียว/.test(api23d.repairOrderSheets()));

/* ====== 24. ยอดไม่ตรง ต้องบอกสาเหตุและปุ่มที่ต้องกด ไม่ใช่แค่ "สูตรอาจถูกแก้" */
console.log('\n24. ยอดไม่ตรง ต้องบอกทางแก้');

console.log('\n   กรณีสูตรหายจริง ต้องชี้ชีทและบอกให้สั่งตัวซ่อม');
var fx24 = FS.build();
var api24 = FS.load(fx24);
var i24 = fx24.sheets['ออเดอร์_รายการ'];
/* สูตรยอดรวมของแถวต้น ๆ หาย ยอดของบิลจึงรวมได้ 0 — อาการเดียวกับที่เจอจริง */
for (var r24 = DATA_ROW; r24 < DATA_ROW + 10; r24++) i24.cell(r24, 10).f = '';
var realRecalc24 = fx24.recalc;
fx24.recalc = function () { realRecalc24(); fx24.sheets['ออเดอร์_หัวบิล'].cell(6, 10).v = 0; };

var m24 = throws('บันทึกไม่ผ่านเพราะยอดไม่ตรง',
  function () { api24.createOrder(order()); }, 'ไม่ตรงกับที่ควรเป็น');
truthy2('บอกว่าเป็นเพราะสูตรถูกพิมพ์ทับ', /สูตรในชีทถูกพิมพ์ทับจนหายไป/.test(m24));
truthy2('ชี้ชื่อชีทที่เสียพร้อมจำนวนช่อง', /ออเดอร์_รายการ \d+ ช่อง/.test(m24));
truthy2('บอกชื่อฟังก์ชันที่ต้องกด', /repairOrderSheets/.test(m24));
truthy2('บอกว่าข้อมูลในฟอร์มยังอยู่', /ยังอยู่ครบ/.test(m24));
eq('และยังถอยออเดอร์ออกหมดเหมือนเดิม', rowsWith(fx24.sheets['ออเดอร์_หัวบิล'], 1), []);

console.log('\n   กรณีสูตรครบแต่ยอดยังไม่ตรง ต้องไม่โทษว่าสูตรหาย');
var fx24b = FS.build();
var api24b = FS.load(fx24b);
var realRecalc24b = fx24b.recalc;
fx24b.recalc = function () { realRecalc24b(); fx24b.sheets['ออเดอร์_หัวบิล'].cell(6, 10).v = 1; };
var m24b = throws('บันทึกไม่ผ่าน', function () { api24b.createOrder(order()); }, 'ไม่ตรงกับที่ควรเป็น');
truthy2('บอกว่าสูตรยังครบดี', /สูตรของชีทยังครบดี/.test(m24b));
/* สูตรครบ และทุกแถวหน้าตาเหมือนกันหมด = ไม่เหลืออะไรให้สงสัยที่สูตรแล้ว
   ของเดิมส่งไปสั่ง checkFormulas ซึ่งจะรายงานว่าปกติดี แล้วก็จบแค่นั้น
   ต้องชี้ไปที่ข้อมูลในช่องกรอกแทน ไม่ใช่ส่งไปเดินทางตัน */
truthy2('ไม่ส่งไปสั่งอะไรที่รู้อยู่แล้วว่าจะตอบว่าปกติดี',
  m24b.indexOf('checkFormulas') < 0 && m24b.indexOf('oddFormulas') < 0);
truthy2('ชี้ไปที่ข้อมูลในช่องกรอกแทน', /เลขออเดอร์ซ้ำ/.test(m24b));
truthy2('ไม่ไปแนะนำตัวซ่อมทั้งที่ไม่มีอะไรให้ซ่อม', m24b.indexOf('repairOrderSheets') < 0);

console.log('\n   กรณีสูตรครบ แต่มีแถวที่เนื้อในถูกแก้ ต้องชี้ไปที่ตัวหาแถวเพี้ยน');
/* ของจริง 8 ต.ค. 69: ชีทคำนวณยอดได้ 291,691.55 ทั้งที่ควรได้ 294
   ไม่มีช่องไหนหายและไม่มี #REF! ข้อความเดิมจึงส่งไปสั่ง checkFormulas
   ซึ่งตอบว่าปกติดี แล้วเจ้าของร้านก็ไปต่อไม่ถูก */
var fx24c = FS.build();
var api24c = FS.load(fx24c);
fx24c.sheets['ออเดอร์_หัวบิล'].cell(200, 10).f = "=SUM('ออเดอร์_รายการ'!$J:$J)";
var realRecalc24c = fx24c.recalc;
fx24c.recalc = function () { realRecalc24c(); fx24c.sheets['ออเดอร์_หัวบิล'].cell(6, 10).v = 291691.55; };
var m24c = throws('บันทึกไม่ผ่าน', function () { api24c.createOrder(order()); }, 'ไม่ตรงกับที่ควรเป็น');
truthy2('บอกว่าสูตรยังเป็นสูตร แต่บางแถวหน้าตาไม่เหมือนแถวอื่น',
  /หน้าตาไม่เหมือนแถวอื่น/.test(m24c));
truthy2('ชี้ชื่อชีทที่มีแถวเพี้ยน', /ออเดอร์_หัวบิล \d+ ช่อง/.test(m24c));
truthy2('บอกชื่อตัวที่ต้องสั่งเพื่อดูว่าแถวไหน', /oddFormulas/.test(m24c));
truthy2('และบอกตัวซ่อมที่กดจากเมนูได้เลย', /fixOddFormulasNow/.test(m24c));
eq('ยังถอยออเดอร์ออกหมดเหมือนเดิม',
  rowsWith(fx24c.sheets['ออเดอร์_หัวบิล'], 1), []);

/* ====== 25. ชีทต้องไม่ตีความเบอร์โทรเป็นตัวเลข และวันที่ต้องไม่เลื่อนวัน */
console.log('\n25. เบอร์โทรกับวันที่ที่ชีทชอบตีความเอง');

var fx25 = FS.build();
var api25 = FS.load(fx25);
api25.createOrder(order({ date: '2026-09-01', tel: '0812345678', track: '0012345678' }));
var h25 = fx25.sheets['ออเดอร์_หัวบิล'];

console.log('\n   เบอร์โทร: ของจริงเคยกลายเป็น -932592583 บนใบปะหน้า');
eq('ช่องเบอร์ถูกตั้งเป็นข้อความก่อนเขียน', h25.cell(DATA_ROW, 5).fmt, '@');
eq('เบอร์เก็บครบทุกหลัก ศูนย์หน้าไม่หาย', h25.cell(DATA_ROW, 5).v, '0812345678');
eq('เลขพัสดุก็เป็นข้อความเหมือนกัน', h25.cell(DATA_ROW, 8).fmt, '@');
eq('ชื่อลูกค้าเป็นข้อความอยู่แล้ว ไม่ต้องไปตั้งรูปแบบให้',
  h25.cell(DATA_ROW, 4).fmt, undefined);

console.log('\n   วันที่: ของจริงคีย์ 1 ก.ย. แต่ชีทลง 31 ส.ค. 10:00');
var d25 = h25.cell(DATA_ROW, 2).v;
truthy2('เก็บเป็นวันที่จริง ไม่ใช่ข้อความ', d25 instanceof Date);
eq('ตรงวันที่คีย์ ไม่เลื่อนไปวันก่อนหน้า',
  [d25.getFullYear(), d25.getMonth() + 1, d25.getDate()], [2026, 9, 1]);
eq('ตั้งเป็นเที่ยงวัน ห่างเส้นวันทั้งสองฝั่ง 12 ชั่วโมง', d25.getHours(), 12);

console.log('\n   เบอร์ที่มีขีดคั่นก็ต้องอยู่ครบ ไม่กลายเป็นการลบเลข');
api25.createOrder(order({ tel: '081-234-5678' }));
eq('เก็บตามที่พิมพ์ทุกตัวอักษร', h25.cell(DATA_ROW + 1, 5).v, '081-234-5678');

/* ====== 26. เขตเวลาของชีทกับของสคริปต์ต้องตรงกัน ไม่งั้นวันที่เลื่อน */
console.log('\n26. ตั้งเขตเวลาให้ตรงกัน');

var fx26 = FS.build();
fx26.tz = 'America/Los_Angeles';   // ค่าตั้งต้นของบัญชีที่สมัครแบบสหรัฐฯ
var api26 = FS.load(fx26);

truthy2('checkSheet บอกว่าเขตเวลาไม่ตรงกัน', /ไม่ตรงกัน! ให้ Run ที่ fixTimeZone/.test(api26.checkSheet()));

var m26 = api26.fixTimeZone();
truthy2('บอกเขตเวลาเดิมก่อนแก้', /America\/Los_Angeles/.test(m26));
truthy2('บอกว่าตั้งให้ตรงกันแล้ว', /ตั้งให้ตรงกันแล้ว/.test(m26));
eq('เปลี่ยนเป็นเวลาไทยจริง', fx26.tz, 'Asia/Bangkok');
truthy2('บอกว่าออเดอร์เก่าจะแสดงวันที่ถูกเอง', /แสดงวันที่ถูกเองทันที/.test(m26));
truthy2('บอกว่าสูตร TODAY จะนับถูกด้วย', /TODAY\(\)/.test(m26));

console.log('\n   สั่งซ้ำต้องไม่แก้อะไรอีก');
truthy2('บอกว่าตรงกันดีอยู่แล้ว', /ตรงกันดีอยู่แล้ว/.test(api26.fixTimeZone()));
truthy2('checkSheet ไม่เตือนแล้ว', /ตรงกันดี/.test(api26.checkSheet()));

/* ====== 27. ล้างออเดอร์แล้วเลขต้องไม่วนกลับไปชนใบที่ลูกค้าถืออยู่

   ของจริง: ล้างออเดอร์ทดลองทิ้ง เลขวนกลับไป 0001 แต่ชีทเอกสารยังเก็บใบที่
   ออกให้ลูกค้าไปแล้วถึง AST-26-0014 — ค้น AST-26-0002 ทีเดียวเจอลูกค้าสองราย
   และพอจะออกใบชนิดเดิมให้ออเดอร์ใหม่ ระบบจะปฏิเสธโดยชี้ไปที่ใบของอีกคน */
console.log('\n27. เลขออเดอร์ต้องเดินต่อจากใบที่ออกไปแล้ว ไม่ใช่แค่จากชีทออเดอร์');

var fx27 = FS.build();
var api27 = FS.load(fx27);
var d27 = fx27.sheets['เอกสาร'];

/* ใบที่ออกให้ลูกค้าไปแล้ว แล้วออเดอร์ถูกล้างทีหลัง — เหลือแต่ใบ */
d27.cell(DATA_ROW, 2).v = 'ONIV26-00235';
d27.cell(DATA_ROW, 3).v = 'ใบเสร็จรับเงิน';
d27.cell(DATA_ROW, 5).v = 'AST-26-0014';
d27.cell(DATA_ROW + 1, 2).v = 'IV26-00001';
d27.cell(DATA_ROW + 1, 3).v = 'ใบแจ้งหนี้';
d27.cell(DATA_ROW + 1, 5).v = 'AST-26-0006';

eq('ชีทออเดอร์ว่าง แต่เลขถัดไปเดินต่อจากใบที่ออกไปแล้ว',
  api27.getBootstrap().nextNo, 'AST-26-0015');

var r27 = api27.createOrder(order());
eq('ใบที่คีย์จริงได้เลขนั้น ไม่ทับของเก่า', r27.no, 'AST-26-0015');
eq('ใบต่อไปเดินต่อตามปกติ', api27.getBootstrap().nextNo, 'AST-26-0016');

console.log('\n   ช่องที่ไม่ใช่เลขออเดอร์ในชีทเอกสารต้องไม่ถูกนับ');
d27.cell(DATA_ROW + 2, 2).v = 'QO26-00001';
d27.cell(DATA_ROW + 2, 3).v = 'ใบเสนอราคา';
d27.cell(DATA_ROW + 2, 5).v = '';              // ใบเสนอราคายังไม่ผูกออเดอร์
eq('ใบเสนอราคาที่ยังไม่ผูกออเดอร์ไม่ดันเลข', api27.getBootstrap().nextNo, 'AST-26-0016');

console.log('\n   ชีทเอกสารว่างเปล่าก็ยังเริ่มที่ 0001 เหมือนเดิม');
var api27b = FS.load(FS.build());
eq('ไม่มีทั้งออเดอร์และเอกสาร → เริ่มที่ใบแรก',
  api27b.getBootstrap().nextNo, 'AST-26-0001');

/* ====== 28. ยกยอดเลขเอกสารจากเล่มเดิม */
console.log('\n28. ยกยอดเลขใบแจ้งหนี้มาจากเล่มกระดาษ');

var fx28 = FS.build();
var api28 = FS.load(fx28, {});
api28.setup();

/* เล่มใบแจ้งหนี้ที่ร้านใช้อยู่เดินมาถึง 240 แล้ว เล่มใหม่ต้องต่อจากนั้น ไม่ใช่เริ่มหนึ่ง */
var rec28 = api28.peekDocNos().rec;
var cfg28 = fx28.sheets['ตั้งค่าแอป'], found28 = false;
for (var i28 = 1; i28 < 80; i28++) {
  if (String(cfg28.cell(i28, 1).v || '') === 'ยกยอดเลขใบแจ้งหนี้มาจาก') {
    cfg28.cell(i28, 2).v = 240; found28 = true;
  }
}
truthy2('ชีทตั้งค่าแอปมีช่องยกยอดเลขใบแจ้งหนี้ให้กรอก', found28);
eq('ใบแจ้งหนี้ใบแรกเดินต่อจากเล่มเดิม', api28.peekDocNos().inv, 'IV26-00241');
eq('แก้เล่มใบแจ้งหนี้แล้วเล่มใบเสร็จไม่ขยับตาม', api28.peekDocNos().rec, rec28);

/* ====== 29. ลายเซ็น

   สองที่เก็บ ตั้งใจให้แยกกัน
     ตั้งค่าแอป  ลายเซ็นฝั่งร้าน เซ็นครั้งเดียวใช้ทุกใบ
     เอกสาร     ลายเซ็นผู้รับของ เป็นของใบนั้นใบเดียว และมาทีหลังตอนของถึงมือ
   ห้ามเขียนปนกับช่อง snap เพราะ snap คือ "ใบตอนที่ออก" ที่ต้องพิมพ์ซ้ำได้เหมือนเดิม */
console.log('\n29. ลายเซ็น');

/* คอลัมน์ของชีท เอกสาร — ต้องตรงกับ SH.doc.IN ใน Sheets.gs
   ถ้าคอลัมน์ขยับแล้วลืมแก้ตรงนี้ ข้อสอบจะฟ้องทันทีเพราะค่าที่อ่านได้ไม่ตรง */
var DOC_TOTAL = 17, DOC_SNAP = 21, DOC_SIGN = 22;

var fx29 = FS.build();
var api29 = FS.load(fx29, {});
api29.setup();
var cfg29 = fx29.sheets['ตั้งค่าแอป'];

function cfgVal29(name) {
  for (var r = 1; r < 80; r++) {
    if (String(cfg29.cell(r, 1).v || '') === name) return cfg29.cell(r, 2);
  }
  return null;
}

truthy2('setup เติมแถวลายเซ็นผู้มีอำนาจลงนามให้', !!cfgVal29('ลายเซ็นผู้มีอำนาจลงนาม'));
truthy2('setup เติมแถวลายเซ็นผู้รับเงินให้', !!cfgVal29('ลายเซ็นผู้รับเงิน/พนักงานขาย'));
eq('ยังไม่ได้เซ็น ช่องต้องว่าง ไม่ใช่ค่าเดา', cfgVal29('ลายเซ็นผู้มีอำนาจลงนาม').v, '');

var SIG = JSON.stringify({ w: 600, h: 200, s: [[10, 20, 300, 40, 590, 180]] });
api29.saveSignature('auth', SIG);
eq('เก็บลายเซ็นลงชีทตั้งค่าแอปจริง', cfgVal29('ลายเซ็นผู้มีอำนาจลงนาม').v, SIG);
eq('ตั้งช่องเป็นข้อความก่อนเขียน ไม่ให้ชีทเดาชนิดเอง',
  cfgVal29('ลายเซ็นผู้มีอำนาจลงนาม').fmt, '@');
eq('แอปอ่านกลับไปใช้ได้', api29.getBootstrap().app.sign.auth, SIG);
eq('อีกช่องไม่ถูกแตะ', api29.getBootstrap().app.sign.cashier, '');

console.log('\n   ลบลายเซ็นทิ้งได้ ไม่ใช่เซ็นแล้วเซ็นตลอดไป');
api29.saveSignature('auth', '');
eq('ลบแล้วช่องว่างจริง', cfgVal29('ลายเซ็นผู้มีอำนาจลงนาม').v, '');

console.log('\n   ค่าที่ไม่ใช่ลายเซ็นต้องไม่ถูกเก็บลงชีท');
throws('ไม่ใช่ JSON', function(){ api29.saveSignature('auth', 'ลายเซ็นของฉัน') }, 'รูปแบบลายเซ็น');
throws('JSON ที่ไม่มีเส้น', function(){ api29.saveSignature('auth', '{"w":600,"h":200,"s":[]}') }, 'ว่างเปล่า');
throws('ไม่รู้ว่าเป็นลายเซ็นของใคร', function(){ api29.saveSignature('somebody', SIG) }, 'ลายเซ็นของใคร');
var HUGE = '{"w":600,"h":200,"s":[[' + new Array(30000).join('1,') + '1]]}';
throws('ยาวเกินช่องในชีท', function(){ api29.saveSignature('auth', HUGE) }, 'ยาวเกินไป');
eq('ของที่ล้มเหลวไม่ทิ้งอะไรไว้ในชีท', cfgVal29('ลายเซ็นผู้มีอำนาจลงนาม').v, '');

console.log('\n   รูปลายเซ็นที่สแกนมาก็ใช้ได้ แต่ลิงก์จากเน็ตห้าม');
var IMG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==';
api29.saveSignature('cashier', IMG);
eq('เก็บรูปลายเซ็นได้', api29.getBootstrap().app.sign.cashier, IMG);
throws('ลิงก์รูปจากเน็ตไม่รับ',
  function(){ api29.saveSignature('cashier', 'https://example.com/sig.png') }, 'รูปแบบลายเซ็น');

console.log('\n   ลูกค้าเซ็นรับของบนใบที่ออกไปแล้ว');
var d29 = fx29.sheets['เอกสาร'];
d29.cell(DATA_ROW, 2).v = 'ONIV26-00243';
d29.cell(DATA_ROW, 3).v = 'ใบเสร็จรับเงิน';
d29.cell(DATA_ROW, 5).v = 'AST-26-0015';
d29.cell(DATA_ROW, DOC_SNAP).v = '{"v":1,"no":"ONIV26-00243"}';

api29.signDoc('ONIV26-00243', SIG, 'น้องบี');
eq('ลายเซ็นลงคอลัมน์ของตัวเอง', d29.cell(DATA_ROW, DOC_SIGN).v, SIG);
eq('ภาพถ่ายของใบตอนที่ออกไม่ถูกแตะแม้แต่ตัวอักษรเดียว',
  d29.cell(DATA_ROW, DOC_SNAP).v, '{"v":1,"no":"ONIV26-00243"}');
eq('เลขที่เอกสารไม่ถูกแตะ', d29.cell(DATA_ROW, 2).v, 'ONIV26-00243');
eq('ยอดเงินไม่ถูกแตะ', d29.cell(DATA_ROW, DOC_TOTAL).v, '');
throws('ใบที่ไม่มีจริง', function(){ api29.signDoc('ONIV26-99999', SIG) }, 'ไม่พบเอกสาร');

console.log('\n   ใบที่ยกเลิกไปแล้วเซ็นรับของไม่ได้ — เป็นหลักฐานที่ขัดกันเอง');
api29.voidDoc('ONIV26-00243', 'ออกผิดชนิดเอกสาร', 'น้องบี');
throws('เซ็นบนใบที่ยกเลิกแล้ว',
  function(){ api29.signDoc('ONIV26-00243', SIG) }, 'ถูกยกเลิกไปแล้ว');

console.log('\n   ไม่มีสูตรถูกเขียนทับเลยตลอดหมวดนี้');
var over29 = [];
for (var nm29 in fx29.sheets) over29 = over29.concat(fx29.sheets[nm29].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over29, []);

/* ====== 30. แก้รายการสินค้าของออเดอร์ที่คีย์ไปแล้ว

   ลูกค้าขอเพิ่มของก่อนร้านแพ็คส่ง — ของเดิมทำได้ทางเดียวคือยกเลิกใบแล้วคีย์ใหม่
   สิ่งที่ต้องถูกทั้งหมด: หัวบิลไม่ขยับ · ล็อตเก่าคืนเข้าสต๊อก · ล็อตใหม่ตัดตาม FEFO
   และถ้าออกใบกำกับภาษีไปแล้วต้องแก้ไม่ได้ เพราะใบที่ลูกค้าถืออยู่จะไม่ตรงกับของจริง */
console.log('\n30. แก้รายการสินค้าของออเดอร์ที่คีย์ไปแล้ว');

/* คอลัมน์ของ ออเดอร์_หัวบิล — ต้องตรงกับ SH.head.IN ใน Sheets.gs */
var SH_HEAD_CUST = 4, SH_HEAD_SHIP = 12;

var fx30 = FS.build({
  lots: [
    { sku: 'CHEM-001', lotNo: 'L-EARLY', exp: EXP_SOON, recv: '2026-08-01', qty: 3 },
    { sku: 'CHEM-001', lotNo: 'L-LATE',  exp: EXP_LATER, recv: '2026-08-01', qty: 50 }
  ]
});
var api30 = FS.load(fx30, {});
api30.setup();
var hd30 = fx30.sheets['ออเดอร์_หัวบิล'];
var it30 = fx30.sheets['ออเดอร์_รายการ'];
var ct30 = fx30.sheets['ตัดล็อต'];

var made = api30.createOrder(order({
  items: [{ sku: 'SKU-141', qty: 2, price: 100 }]
}));
var hRow30 = rowsWith(hd30, 1)[0];
eq('ตั้งต้นมีบรรทัดเดียว', linesOf30(made.no).length, 1);
eq('ยอดสินค้าตั้งต้น', made.subtotal, 200);

function linesOf30(no) {
  return rowsWith(it30, 2).filter(function (r) { return it30.cell(r, 2).v === no });
}

var custBefore = hd30.cell(hRow30, SH_HEAD_CUST).v;
var shipBefore = hd30.cell(hRow30, SH_HEAD_SHIP).v;

console.log('\n   ลูกค้าขอเพิ่มของอีกอย่าง');
var r30 = api30.editOrderItems(made.no, [
  { sku: 'SKU-141', qty: 2, price: 100 },
  { sku: 'SKU-143', qty: 3, price: 50 }
], 'น้องบี', 'ck-edit-1');

eq('บอกว่าจากกี่รายการเป็นกี่รายการ', [r30.before, r30.after], [1, 2]);
eq('ยอดสินค้าใหม่', r30.subtotal, 350);
eq('ชีทมีสองบรรทัดแล้ว', linesOf30(made.no).length, 2);

console.log('\n   หัวบิลต้องไม่ถูกแตะเลย');
eq('ยังมีหัวบิลใบเดียว', rowsWith(hd30, 1).length, 1);
eq('เลขออเดอร์เดิม', hd30.cell(hRow30, 1).v, made.no);
eq('ชื่อลูกค้าเดิม', hd30.cell(hRow30, SH_HEAD_CUST).v, custBefore);
eq('ค่าจัดส่งเดิม', hd30.cell(hRow30, SH_HEAD_SHIP).v, shipBefore);

console.log('\n   ลดจำนวนแล้วล็อตต้องคืนเข้าสต๊อก ไม่ใช่ค้างตัดไว้');
var api30b = FS.load(fx30, {});
var mk = api30b.createOrder(order({ items: [{ sku: 'CHEM-001', qty: 3, price: 1200 }] }));
var cutOf = function (no) {
  return rowsWith(ct30, 2).filter(function (r) { return ct30.cell(r, 2).v === no })
    .map(function (r) { return ct30.cell(r, 5).v + ' x' + ct30.cell(r, 6).v });
};
eq('ตัดล็อตที่หมดอายุก่อนจนหมดล็อต', cutOf(mk.no), ['L-EARLY x3']);

api30b.editOrderItems(mk.no, [{ sku: 'CHEM-001', qty: 1, price: 1200 }], 'น้องบี', 'ck-edit-2');
eq('ตัดใหม่เหลือหนึ่งชิ้น จากล็อตที่หมดอายุก่อนเหมือนเดิม', cutOf(mk.no), ['L-EARLY x1']);

console.log('\n   เพิ่มจนเกินล็อตแรก ต้องไหลไปล็อตถัดไปตามวันหมดอายุ');
api30b.editOrderItems(mk.no, [{ sku: 'CHEM-001', qty: 5, price: 1200 }], 'น้องบี', 'ck-edit-3');
eq('ล็อตหมดอายุก่อนหมดแล้วค่อยไปล็อตหลัง', cutOf(mk.no), ['L-EARLY x3', 'L-LATE x2']);

console.log('\n   ออกใบกำกับภาษีไปแล้ว ห้ามแก้ของในใบ');
var d30 = fx30.sheets['เอกสาร'];
d30.cell(DATA_ROW, 2).v = 'ONIV26-00250';
d30.cell(DATA_ROW, 3).v = 'ใบเสร็จรับเงิน';
d30.cell(DATA_ROW, 5).v = made.no;
throws('มีใบที่ยังไม่ยกเลิกอยู่',
  function () { api30.editOrderItems(made.no, [{ sku: 'SKU-141', qty: 1, price: 100 }], 'บี', 'ck-x1') },
  'ออกเอกสารไปแล้ว');
eq('ของเดิมยังอยู่ครบ ไม่ถูกรื้อทิ้ง', linesOf30(made.no).length, 2);

console.log('\n   ยกเลิกใบนั้นแล้วแก้ได้');
d30.cell(DATA_ROW, 20).v = 'ออกผิด ยกเลิกเพื่อแก้รายการ';
var r30c = api30.editOrderItems(made.no, [{ sku: 'SKU-141', qty: 1, price: 100 }], 'บี', 'ck-x2');
eq('แก้ผ่านแล้ว', r30c.after, 1);

console.log('\n   สิ่งที่ต้องปฏิเสธ');
throws('ออเดอร์ที่ไม่มีจริง',
  function () { api30.editOrderItems('AST-26-9999', [{ sku: 'SKU-141', qty: 1 }], 'บี', 'ck-x3') },
  'ไม่พบออเดอร์');
throws('รายการว่างเปล่า',
  function () { api30.editOrderItems(made.no, [], 'บี', 'ck-x4') }, 'อย่างน้อยหนึ่งบรรทัด');

console.log('\n   กดซ้ำเพราะเน็ตช้า ต้องไม่ได้ผลสองรอบ');
var beforeDup = linesOf30(made.no).length;
var dup = api30.editOrderItems(made.no,
  [{ sku: 'SKU-141', qty: 1, price: 100 }, { sku: 'SKU-143', qty: 1, price: 50 }], 'บี', 'ck-x2');
truthy2('ตอบว่าเป็นการกดซ้ำ', !!dup.duplicate);
eq('ไม่มีบรรทัดงอกเพิ่ม', linesOf30(made.no).length, beforeDup);

console.log('\n   แก้ไม่สำเร็จ ต้องเขียนรายการเดิมคืน ไม่ทิ้งหัวบิลเปล่า');
var beforeFail = linesOf30(made.no).map(function (r) {
  return it30.cell(r, 4).v + '|' + it30.cell(r, 7).v;
});
throws('สินค้าที่ไม่มีในฐาน',
  function () {
    api30.editOrderItems(made.no, [{ sku: 'SKU-ไม่มีจริง', qty: 1, price: 10 }], 'บี', 'ck-x5');
  }, 'ไม่พบ SKU');
eq('รายการเดิมกลับมาเหมือนเดิมทุกบรรทัด',
  linesOf30(made.no).map(function (r) { return it30.cell(r, 4).v + '|' + it30.cell(r, 7).v }),
  beforeFail);

console.log('\n   ไม่มีสูตรถูกเขียนทับเลยตลอดหมวดนี้');
var over30 = [];
for (var nm30 in fx30.sheets) over30 = over30.concat(fx30.sheets[nm30].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over30, []);

/* ====== 31. ยกเลิกทั้งออเดอร์ — ลูกค้าเปลี่ยนใจไม่รับของ

   ข้อสอบข้อสำคัญที่สุดของหมวดนี้คือ "ของกลับเข้าสต๊อกจริงไหม"
   ไม่ใช่แค่ช่องสถานะเปลี่ยนเป็นคำว่ายกเลิก เพราะถ้าของไม่คืน
   ยอดในชีทจะน้อยกว่าของบนชั้นตลอดไป และรอบหน้าระบบจะบอกว่าของไม่พอทั้งที่พอ */
console.log('\n31. ยกเลิกทั้งออเดอร์');

var SH_HEAD_STATUS = 17, SH_HEAD_NOTE = 20, SH_HEAD_DISC = 11, SH_HEAD_NET = 14;

var fx31 = FS.build({
  lots: [
    { sku: 'CHEM-001', lotNo: 'L-A', exp: EXP_SOON, recv: '2026-08-01', qty: 10 },
    { sku: 'CHEM-001', lotNo: 'L-B', exp: EXP_LATER, recv: '2026-08-01', qty: 10 }
  ]
});
var api31 = FS.load(fx31, {});
api31.setup();
var hd31 = fx31.sheets['ออเดอร์_หัวบิล'];
var it31 = fx31.sheets['ออเดอร์_รายการ'];
var ct31 = fx31.sheets['ตัดล็อต'];
var lt31 = fx31.sheets['ล็อตสินค้า'];
var rc31 = fx31.sheets['รับเข้า'];

function lotLeft31(lotNo) {
  var rows = rowsWith(lt31, 2);
  for (var i = 0; i < rows.length; i++) {
    if (lt31.cell(rows[i], 4).v === lotNo) return lt31.cell(rows[i], 9).v;
  }
  return null;
}

var c31 = api31.createOrder(order({
  cust: 'คุณเปลี่ยนใจ ไม่รับของ', ship: 50, discount: 20,
  items: [{ sku: 'CHEM-001', qty: 4, price: 1200 }]
}));
var row31 = rowsWith(hd31, 1).filter(function (r) { return hd31.cell(r, 1).v === c31.no })[0];
eq('ตัดล็อตที่หมดอายุก่อนไป 4 ชิ้น', lotLeft31('L-A'), 6);
eq('ยอดสุทธิก่อนยกเลิก', hd31.cell(row31, SH_HEAD_NET).v, 4 * 1200 - 20 + 50);

console.log('\n   เหตุผลสั้นเกินไป ต้องไม่ยอมให้ยกเลิก');
throws('เหตุผลว่างเปล่า', function () { api31.cancelOrder(c31.no, '', 'บี', 'x1') },
  'อย่างน้อย 5 ตัวอักษร');
eq('ของยังไม่คืน สถานะยังไม่เปลี่ยน', lotLeft31('L-A'), 6);

console.log('\n   ยกเลิกจริง');
var x31 = api31.cancelOrder(c31.no, 'ลูกค้าเปลี่ยนใจไม่รับของ', 'น้องบี', 'x2');
eq('บอกจำนวนบรรทัดที่รื้อออก', [x31.items, x31.cuts], [1, 1]);
eq('บอกยอดเดิมของใบที่ยกเลิก', x31.netBefore, 4 * 1200 - 20 + 50);
eq('ของคืนเข้าล็อตครบ', lotLeft31('L-A'), 10);
eq('รายการสินค้าของใบนี้ถูกรื้อออกหมด',
  rowsWith(it31, 2).filter(function (r) { return it31.cell(r, 2).v === c31.no }).length, 0);
eq('แถวตัดล็อตของใบนี้ถูกรื้อออกหมด',
  rowsWith(ct31, 2).filter(function (r) { return ct31.cell(r, 2).v === c31.no }).length, 0);

console.log('\n   หัวบิลยังอยู่ แต่ยอดต้องเป็นศูนย์');
eq('หัวบิลไม่ถูกลบทิ้ง', hd31.cell(row31, 1).v, c31.no);
eq('ชื่อลูกค้ายังอยู่', hd31.cell(row31, SH_HEAD_CUST).v, 'คุณเปลี่ยนใจ ไม่รับของ');
eq('สถานะเป็นยกเลิก', hd31.cell(row31, SH_HEAD_STATUS).v, 'ยกเลิก');
eq('ยอดสินค้าเป็นศูนย์', hd31.cell(row31, 10).v, 0);
eq('ค่าส่งกับส่วนลดถูกล้าง ยอดสุทธิจึงเป็นศูนย์', hd31.cell(row31, SH_HEAD_NET).v, 0);
eq('ส่วนลดเดิมถูกล้าง', hd31.cell(row31, SH_HEAD_DISC).v, 0);
truthy2('เหตุผลถูกจดไว้ในหมายเหตุ',
  String(hd31.cell(row31, SH_HEAD_NOTE).v).indexOf('ลูกค้าเปลี่ยนใจไม่รับของ') > -1);
truthy2('หมายเหตุบอกด้วยว่าใครเป็นคนยกเลิก',
  String(hd31.cell(row31, SH_HEAD_NOTE).v).indexOf('น้องบี') > -1);

console.log('\n   Log ต้องจดของที่คืนเข้าสต๊อกไว้ ไม่ใช่หายไปเฉย ๆ');
var log31 = fx31.sheets['Log'];
var logLine31 = rowsWith(log31, 2).map(function (r) {
  return [log31.cell(r, 4).v, log31.cell(r, 6).v, log31.cell(r, 10).v].join(' ');
}).filter(function (t) { return t.indexOf('ยกเลิกออเดอร์') === 0 })[0] || '';
truthy2('Log บอกว่าเป็นการยกเลิกใบไหน', logLine31.indexOf(c31.no) > -1);
truthy2('Log บอกว่าของอะไรคืนเข้าสต๊อก', logLine31.indexOf('CHEM-001 x4') > -1);
truthy2('Log บอกล็อตที่คืน', logLine31.indexOf('L-A x4') > -1);

console.log('\n   กดซ้ำเพราะเน็ตช้า ต้องไม่ทำงานสองรอบ');
var dup31 = api31.cancelOrder(c31.no, 'ลูกค้าเปลี่ยนใจไม่รับของ', 'น้องบี', 'x2');
truthy2('ตอบว่าเป็นการกดซ้ำ', !!dup31.duplicate);

console.log('\n   ยกเลิกซ้ำใบเดิมด้วยกุญแจใหม่ ต้องปฏิเสธ');
throws('ยกเลิกไปแล้ว', function () { api31.cancelOrder(c31.no, 'กดผิด กดซ้ำอีกที', 'บี', 'x3') },
  'ขึ้นสถานะ ยกเลิก ไปแล้ว');

console.log('\n   ของซื้อมาขายไป — ขารับต้องถูกรื้อพร้อมขาขาย');
var f31 = api31.createOrder(order({
  cust: 'คุณซื้อมาขายไป', ship: 0, discount: 0,
  items: [{ free: true, name: 'ดอกกัดพิเศษสั่งทำ', qty: 2, price: 500, cost: 300 }]
}));
function recvOf31(no) {
  return rowsWith(rc31, 6).filter(function (r) { return rc31.cell(r, 3).v === no; });
}
eq('ตอนขายมีแถวรับเข้าคู่ไว้หนึ่งแถว', recvOf31(f31.no).length, 1);
var xf31 = api31.cancelOrder(f31.no, 'ลูกค้ายกเลิกของสั่งทำ', 'บี', 'x4');
eq('บอกว่ารื้อแถวรับเข้าไปด้วย', xf31.recv, 1);
eq('แถวรับเข้าถูกรื้อออก ไม่เหลือของผีในสต๊อก', recvOf31(f31.no).length, 0);

console.log('\n   ออกใบกำกับภาษีไปแล้ว ยกเลิกออเดอร์เฉย ๆ ไม่ได้');
var g31 = api31.createOrder(order({ cust: 'คุณมีใบแล้ว', items: [{ sku: 'SKU-141', qty: 1, price: 100 }] }));
var doc31 = fx31.sheets['เอกสาร'];
doc31.cell(DATA_ROW, 2).v = 'ONIV26-00300';
doc31.cell(DATA_ROW, 3).v = 'ใบเสร็จรับเงิน/ใบกำกับภาษี';
doc31.cell(DATA_ROW, 5).v = g31.no;
throws('มีใบที่ยังไม่ยกเลิกอยู่',
  function () { api31.cancelOrder(g31.no, 'ลูกค้าเปลี่ยนใจไม่รับของ', 'บี', 'x5') },
  'ออกเอกสารไปแล้ว');
eq('ของยังไม่ถูกรื้อ ใบยังอยู่ครบ',
  rowsWith(it31, 2).filter(function (r) { return it31.cell(r, 2).v === g31.no }).length, 1);

console.log('\n   ยกเลิกใบเอกสารก่อน แล้วจึงยกเลิกออเดอร์ได้');
doc31.cell(DATA_ROW, 20).v = 'ลูกค้าไม่รับของ ยกเลิกทั้งใบ';
var g31x = api31.cancelOrder(g31.no, 'ลูกค้าเปลี่ยนใจไม่รับของ', 'บี', 'x6');
eq('ยกเลิกผ่านแล้ว', g31x.items, 1);

console.log('\n   ออเดอร์ที่ไม่มีจริง');
throws('ไม่มีเลขนี้ในชีท',
  function () { api31.cancelOrder('AST-26-9999', 'ลูกค้าเปลี่ยนใจไม่รับของ', 'บี', 'x7') },
  'ไม่พบออเดอร์');

console.log('\n   ใบที่ยกเลิกแล้วต้องไม่ถูกแก้รายการต่อ');
throws('แก้ของในใบที่ยกเลิกไปแล้ว',
  function () { api31.editOrderItems(c31.no, [{ sku: 'SKU-141', qty: 1, price: 10 }], 'บี', 'x8') },
  'ขึ้นสถานะ ยกเลิก ไปแล้ว');

console.log('\n   ไม่มีสูตรถูกเขียนทับเลยตลอดหมวดนี้');
var over31 = [];
for (var nm31 in fx31.sheets) over31 = over31.concat(fx31.sheets[nm31].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over31, []);

/* ====== 32. รายชื่อลูกค้าเก่า — คีย์ออเดอร์ซ้ำลูกค้าเดิมไม่ต้องพิมพ์ที่อยู่ใหม่ */
console.log('\n32. รายชื่อลูกค้าเก่า');

var fx32 = FS.build();
var api32 = FS.load(fx32, {});
api32.setup();

var o32a = api32.createOrder(order({
  cust: 'บริษัท ทดสอบ จำกัด', tel: '021234567', date: '2026-08-01',
  addr: 'ที่อยู่เก่า 1 ถ.เก่า', items: [{ sku: 'SKU-141', qty: 1, price: 100 }]
}));
api32.createOrder(order({
  cust: 'บริษัท ทดสอบ จำกัด', tel: '0812223333', date: '2026-09-01',
  addr: 'ที่อยู่ใหม่ 99 ถ.ใหม่', items: [{ sku: 'SKU-141', qty: 1, price: 100 }]
}));
api32.createOrder(order({
  cust: 'คุณอีกคน', tel: '0899999999', date: '2026-08-15',
  addr: 'บ้านเลขที่ 5', items: [{ sku: 'SKU-141', qty: 1, price: 100 }]
}));

var cs32 = api32.getCustomers();
eq('รวมชื่อซ้ำเป็นคนเดียว ไม่ขึ้นสองบรรทัด', cs32.length, 2);
eq('เรียงคนที่ซื้อล่าสุดขึ้นก่อน', cs32[0].name, 'บริษัท ทดสอบ จำกัด');
eq('นับจำนวนครั้งที่ซื้อ', cs32[0].n, 2);
eq('ใช้ที่อยู่ของครั้งล่าสุด ไม่ใช่ครั้งแรก', cs32[0].addr, 'ที่อยู่ใหม่ 99 ถ.ใหม่');
eq('ใช้เบอร์ของครั้งล่าสุด', cs32[0].tel, '0812223333');

console.log('\n   เบอร์ที่ขึ้นต้นด้วยศูนย์ต้องไม่หายไปกับการเป็นตัวเลข');
eq('ศูนย์หน้ายังอยู่', cs32[1].tel, '0899999999');

console.log('\n   ข้อมูลผู้เสียภาษีมาจากชีทเอกสาร');
var doc32 = fx32.sheets['เอกสาร'];
doc32.cell(DATA_ROW, 2).v = 'ONIV26-00400';
doc32.cell(DATA_ROW, 3).v = 'ใบเสร็จรับเงิน/ใบกำกับภาษี';
doc32.cell(DATA_ROW, 4).v = new Date('2026-09-02T00:00:00');
doc32.cell(DATA_ROW, 6).v = 'บริษัท ทดสอบ จำกัด';
doc32.cell(DATA_ROW, 7).v = '0105511000011';
doc32.cell(DATA_ROW, 8).v = 'สำนักงานใหญ่';
doc32.cell(DATA_ROW, 9).v = 'ที่อยู่ตามใบกำกับภาษี 77';
doc32.cell(DATA_ROW, 11).v = 'acc@test.co.th';
var cs32b = api32.getCustomers();
var one32 = cs32b.filter(function (c) { return c.name === 'บริษัท ทดสอบ จำกัด' })[0];
eq('ได้เลขผู้เสียภาษีมาด้วย', one32.taxId, '0105511000011');
eq('ได้อีเมลมาด้วย', one32.email, 'acc@test.co.th');
eq('ได้สาขามาด้วย', one32.branch, 'สำนักงานใหญ่');
eq('ที่อยู่ตามใบกำกับภาษีเก็บแยก', one32.taxAddr, 'ที่อยู่ตามใบกำกับภาษี 77');
eq('ที่อยู่ส่งของไม่ถูกที่อยู่จดทะเบียนทับ', one32.addr, 'ที่อยู่ใหม่ 99 ถ.ใหม่');

console.log('\n   ยอดซื้อ กำไร และยอดค้าง ของลูกค้าแต่ละราย');
/* ใบที่ยกเลิกไปแล้ว ของกลับเข้าสต๊อกและเงินไม่เคยเข้าร้าน จึงต้องไม่ถูกนับเป็นยอดซื้อ
   ถ้านับรวม ลูกค้าที่สั่งแล้วยกเลิกทุกใบจะขึ้นเป็นลูกค้าชั้นดีของร้าน */
var o32x = api32.createOrder(order({
  cust: 'คุณยกเลิก', tel: '0855555555', date: '2026-09-03',
  items: [{ sku: 'SKU-141', qty: 2, price: 500 }]
}));
api32.cancelOrder(o32x.no, 'ลูกค้าเปลี่ยนใจ', 'เอ๋', 'ck32x');

function cust32(name) {
  return api32.getCustomers().filter(function (c) { return c.name === name })[0];
}

var t32 = cust32('บริษัท ทดสอบ จำกัด');
/* 100 + ค่าส่ง 50 สองใบ = 300 — ยอดซื้อคือยอดสุทธิที่ลูกค้าจ่ายจริง ค่าส่งรวมอยู่ด้วย */
eq('ยอดซื้อรวมของลูกค้ารายนี้', t32.total, 300);
eq('นับใบที่เป็นยอดขายจริง แยกจากจำนวนใบทั้งหมด', [t32.n, t32.okN, t32.deadN], [2, 2, 0]);
eq('ยังไม่ได้ชำระทั้งสองใบ จึงค้างทั้งยอด', [t32.dueN, t32.due], [2, 300]);
/* กำไรต้องตรงกับตัวอ่านอีกตัวที่คิดคนละทาง — หน้าประวัติลูกค้าอ่านทีละใบ
   ส่วนหน้ารายชื่ออ่านรวดเดียวทั้งคอลัมน์ ถ้าสองทางไม่ตรงกันแปลว่ามีทางหนึ่งผิด */
var h32 = api32.getCustomerHistory('บริษัท ทดสอบ จำกัด');
eq('กำไรตรงกับที่หน้าประวัติลูกค้าคิดได้', t32.profit, h32.profit);
eq('ยอดรวมก็ตรงกันสองทาง', t32.total, h32.total);
eq('กำไรเป็นตัวเลขเสมอ ไม่ใช่ค่าว่างหรือข้อความจากช่องสูตร',
  typeof t32.profit, 'number');

var x32 = cust32('คุณยกเลิก');
eq('ใบที่ยกเลิกยังนับว่าเคยเจอชื่อนี้', x32.n, 1);
eq('แต่ไม่ใช่ยอดซื้อ และไม่ใช่ยอดค้าง', [x32.okN, x32.total, x32.dueN, x32.due], [0, 0, 0, 0]);
eq('และบอกได้ว่ายกเลิกไปกี่ใบ', x32.deadN, 1);
eq('ใบที่ยกเลิกไม่มีกำไรให้นับ', x32.profit, 0);

/* ช่องกำไรเป็นสูตรของชีท ในชีทจำลองจึงอ่านได้ 0 ตลอด ซึ่งพิสูจน์ไม่ได้ว่า
   อ่านถูกคอลัมน์หรือเปล่า — ใส่ตัวเลขลงช่องนั้นตรง ๆ แล้วดูว่ามันโผล่ออกมาไหม
   ถ้าเลขคอลัมน์เพี้ยนไปหนึ่งช่อง ข้อนี้จะจับได้ทันที */
fx32.sheets['ออเดอร์_หัวบิล'].cell(DATA_ROW, 16).v = 37;
eq('อ่านกำไรจากคอลัมน์ P ของแถวนั้นจริง', cust32('บริษัท ทดสอบ จำกัด').profit, 37);
eq('หน้าประวัติลูกค้าอ่านช่องเดียวกัน',
  api32.getCustomerHistory('บริษัท ทดสอบ จำกัด').profit, 37);

console.log('\n   ใบที่เก็บเงินได้แล้วต้องหลุดออกจากยอดค้าง');
api32.setTracking(o32a.no, undefined, 'ชำระแล้ว');
var t32b = cust32('บริษัท ทดสอบ จำกัด');
eq('เหลือค้างใบเดียว', [t32b.dueN, t32b.due], [1, 150]);
eq('แต่ยอดซื้อรวมเท่าเดิม เพราะเงินเข้าแล้วยังเป็นยอดขายอยู่', t32b.total, 300);

console.log('\n   อ่านอย่างเดียว ต้องไม่เขียนอะไรลงชีทเลย');
var over32 = [];
for (var nm32 in fx32.sheets) over32 = over32.concat(fx32.sheets[nm32].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over32, []);

/* ====== 33. ซ่อมใบเก่าที่คีย์ของซื้อมาขายไปโดยไม่ใส่ต้นทุน

   ของจริงคือใบ AST-26-0018 — ชื่อสินค้าไปอยู่ในช่องรหัส ช่องชื่อจึงขึ้นว่า "ไม่พบ SKU"
   (ช่องชื่อเป็นสูตร VLOOKUP) ต้นทุนเป็น 0 กำไรจึงเท่ากับยอดขายทั้งก้อน

   ทางซ่อมที่จะบอกให้เจ้าของร้านกด คือกดแก้รายการแล้วใส่ต้นทุนลงไป
   หมวดนี้พิสูจน์ว่ากดแล้วได้ครบทั้งสี่อย่าง ไม่ใช่แค่ตัวเลขต้นทุนเปลี่ยน
     ลงฐานสินค้าให้เป็นรหัสจริง · ช่องชื่อเลิกขึ้น "ไม่พบ SKU" ·
     ลงรับเข้าเท่าที่ขายจึงไม่มีสต๊อกผี · ยอดขายไม่ขยับแม้แต่สตางค์ */
console.log('\n33. ซ่อมใบเก่าที่ไม่ได้ใส่ต้นทุน (แบบใบ AST-26-0018)');

var fx33 = FS.build();
var api33 = FS.load(fx33, {});
api33.setup();
var hd33 = fx33.sheets['ออเดอร์_หัวบิล'];
var it33 = fx33.sheets['ออเดอร์_รายการ'];
var pd33 = fx33.sheets['ฐานสินค้า'];
var rc33 = fx33.sheets['รับเข้า'];

/* สร้างใบให้เหมือนของจริง: 2 ขวด ขาย 247 แล้วเขียนชื่อสินค้าลงช่องรหัส
   ซึ่งคือรูปร่างที่โค้ดรุ่นก่อนทิ้งไว้ในชีทจริง */
var NAME33 = 'น้ำยาหล่อเย็นชนิดน้ำนม 1000ml';
var b33 = api33.createOrder(order({
  cust: 'ลูกค้าใบซื้อมาขายไป', ship: 50, discount: 0,
  items: [{ sku: 'SKU-141', qty: 2, price: 247 }]
}));
var iRow33 = rowsWith(it33, 2).filter(function (r) { return it33.cell(r, 2).v === b33.no })[0];
var hRow33 = rowsWith(hd33, 1).filter(function (r) { return hd33.cell(r, 1).v === b33.no })[0];
it33.cell(iRow33, 4).v = NAME33;      /* ช่องรหัส = ชื่อสินค้า (อาการของจริง) */
fx33.recalc();

eq('ตั้งต้น: ช่องชื่อสินค้าขึ้นว่าไม่พบ SKU', it33.cell(iRow33, 5).v, 'ไม่พบ SKU');
eq('ตั้งต้น: ยอดขายถูกอยู่แล้ว', hd33.cell(hRow33, 10).v, 494);

console.log('\n   กดแก้รายการแล้วใส่ต้นทุน 210 ต่อขวด');
var pd33Before = rowsWith(pd33, 2).length;
var r33 = api33.editOrderItems(b33.no,
  [{ free: true, name: NAME33, qty: 2, price: 247, cost: 210 }], 'AEY', 'ck-fix-18');
eq('ยอดสินค้าไม่ขยับ ยังเป็น 494 เท่าเดิม', r33.subtotal, 494);
eq('ยอดสินค้าในชีทก็ยัง 494', hd33.cell(hRow33, 10).v, 494);
eq('ยอดสุทธิยังรวมค่าส่ง 50 เหมือนเดิม', hd33.cell(hRow33, 14).v, 544);

console.log('\n   สินค้าต้องเข้าฐานสินค้าเป็นรหัสจริง');
eq('ฐานสินค้าได้สินค้าใหม่หนึ่งตัว', rowsWith(pd33, 2).length, pd33Before + 1);
var pRow33 = rowsWith(pd33, 2).filter(function (r) { return pd33.cell(r, 4).v === NAME33 })[0];
truthy2('หารหัสของสินค้าตัวนั้นได้', !!pRow33);
eq('รหัสเป็นชุดซื้อมาขายไป', String(pd33.cell(pRow33, 2).v).slice(0, 6), 'SKU-X0');
eq('หมวดเป็นซื้อมาขายไป', pd33.cell(pRow33, 3).v, 'ซื้อมาขายไป');
eq('ต้นทุนต่อหน่วยลงเป็น 210', pd33.cell(pRow33, 7).v, 210);
eq('ราคาขายลงเป็น 247', pd33.cell(pRow33, 8).v, 247);

console.log('\n   ช่องชื่อบนใบกำกับภาษีต้องเลิกขึ้นว่าไม่พบ SKU');
var iRow33b = rowsWith(it33, 2).filter(function (r) { return it33.cell(r, 2).v === b33.no })[0];
eq('ช่องรหัสเป็นรหัสจริงแล้ว', it33.cell(iRow33b, 4).v, pd33.cell(pRow33, 2).v);
eq('ช่องชื่อขึ้นชื่อสินค้าจริง', it33.cell(iRow33b, 5).v, NAME33);

console.log('\n   ต้องลงรับเข้าคู่ไว้ ไม่งั้นสต๊อกติดลบ');
var rRow33 = rowsWith(rc33, 6).filter(function (r) { return rc33.cell(r, 3).v === b33.no })[0];
truthy2('มีแถวรับเข้าของใบนี้', !!rRow33);
eq('รับเข้าเท่าจำนวนที่ขายพอดี', rc33.cell(rRow33, 8).v, 2);
eq('ต้นทุนในแถวรับเข้าตรงกัน', rc33.cell(rRow33, 9).v, 210);

console.log('\n   กดซ่อมสองรอบต้องไม่ได้สินค้าซ้ำสองรหัส');
api33.editOrderItems(b33.no,
  [{ free: true, name: NAME33, qty: 2, price: 247, cost: 210 }], 'AEY', 'ck-fix-18b');
eq('ฐานสินค้าไม่งอกรหัสใหม่', rowsWith(pd33, 2).length, pd33Before + 1);
eq('แถวรับเข้าก็ไม่งอกเป็นสองแถว',
  rowsWith(rc33, 6).filter(function (r) { return rc33.cell(r, 3).v === b33.no }).length, 1);

console.log('\n   ต้นทุนคนละราคาถือเป็นคนละรหัส กำไรใบเก่าจะได้ไม่เปลี่ยนตาม');
api33.editOrderItems(b33.no,
  [{ free: true, name: NAME33, qty: 2, price: 247, cost: 356 }], 'AEY', 'ck-fix-18c');
eq('ได้รหัสใหม่เพราะต้นทุนไม่เท่าเดิม', rowsWith(pd33, 2).length, pd33Before + 2);

console.log('\n   ไม่มีสูตรถูกเขียนทับเลยตลอดหมวดนี้');
var over33 = [];
for (var nm33 in fx33.sheets) over33 = over33.concat(fx33.sheets[nm33].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over33, []);

/* ====== 34. ออเดอร์เก่ากว่า 40 ใบล่าสุด ต้องยังออกเอกสารและแก้รายการได้

   ที่ร้านคีย์วันละ 8-10 ใบ ใบที่ 41 มาถึงในไม่กี่วัน
   ถ้าตัวหาออเดอร์มองเห็นแค่ 40 ใบล่าสุด ใบเก่ากว่านั้นจะขึ้นว่า "ไม่พบออเดอร์"
   ทั้งที่อยู่ในชีทครบ — ออกใบกำกับภาษีย้อนหลังไม่ได้ ซึ่งเป็นงานที่ต้องทำได้เสมอ */
console.log('\n34. ออเดอร์เก่ากว่า 40 ใบล่าสุด');

var fx34 = FS.build();
var api34 = FS.load(fx34, {});
api34.setup();
var hd34 = fx34.sheets['ออเดอร์_หัวบิล'];

var old34 = api34.createOrder(order({
  cust: 'ลูกค้าใบเก่า', date: '2026-08-01',
  items: [{ sku: 'SKU-141', qty: 1, price: 100 }]
}));

/* ดันใบนั้นให้ตกอันดับ ด้วยหัวบิลอีก 44 ใบที่วันที่ใหม่กว่า */
var pad34 = rowsWith(hd34, 1).length;
for (var i34 = 0; i34 < 44; i34++) {
  var r34 = DATA_ROW + pad34 + i34;
  hd34.cell(r34, 1).v = 'AST-26-9' + (100 + i34);
  hd34.cell(r34, 2).v = new Date('2026-09-10T12:00:00');
  hd34.cell(r34, 4).v = 'ลูกค้าใบใหม่ ' + i34;
  hd34.cell(r34, 17).v = 'รอชำระ';
}
fx34.recalc();

eq('ในชีทมีออเดอร์ทั้งหมด 45 ใบ', rowsWith(hd34, 1).length, 45);
eq('หน้าจอยังโหลดมาแค่ 40 ใบล่าสุดตามที่ขอ', api34.getOrders(40).length, 40);
eq('ขอ 0 = เอาทั้งชีท ไม่ใช่ตกกลับไปเป็น 40', api34.getOrders(0).length, 45);

console.log('\n   ใบเก่าที่ตกอันดับไปแล้ว ต้องยังทำงานได้ทุกอย่าง');
var r34 = api34.editOrderItems(old34.no,
  [{ sku: 'SKU-141', qty: 3, price: 100 }], 'บี', 'ck-old-1');
eq('แก้รายการใบเก่าได้', r34.subtotal, 300);

var d34 = api34.issueDoc({
  type: 'rec', orderNo: old34.no, cust: { name: 'ลูกค้าใบเก่า' },
  date: '2026-08-01', by: 'บี', vatMode: 'excl', clientKey: 'dk-old-1'
});
truthy2('ออกใบเสร็จย้อนหลังให้ใบเก่าได้', !!d34.no);
/* 300 + ค่าส่ง 50 = 350 แล้วบวก VAT 7% ตามที่สั่งออกใบแบบ excl */
eq('ยอดบนใบตรงกับที่แก้ไว้', d34.doc.total, 374.5);

console.log('\n   ไม่มีสูตรถูกเขียนทับเลยตลอดหมวดนี้');
var over34 = [];
for (var nm34 in fx34.sheets) over34 = over34.concat(fx34.sheets[nm34].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over34, []);

/* ====== 35. แก้เนื้อใบที่ออกผิดแต่ยังไม่ได้ส่งลูกค้า — เลขใบเดิม

   ของเดิมมีทางเดียวคือยกเลิกแล้วออกใหม่ ซึ่งเผาเลขทิ้งใบหนึ่งทุกครั้งที่พิมพ์ผิด
   เล่มจริงของร้านจึงเต็มไปด้วยใบยกเลิก และเจ้าของร้านตามเลขไม่ทัน

   สิ่งที่ต้องถูกทั้งหมด: เลขไม่เปลี่ยน · วันที่ไม่ขยับ · ยอดใหม่ตรงกับออเดอร์ตอนนี้
   ภาพถ่ายของใบถูกเขียนใหม่ด้วย (ไม่งั้นพิมพ์ซ้ำจะได้ใบเก่า) และยอดเดิมต้องตามย้อนได้ */
console.log('\n35. แก้เนื้อใบที่ยังไม่ได้ส่งลูกค้า');

var DOC_NO = 2, DOC_DATE = 4, DOC_BASE = 15, DOC_VAT = 16, DOC_TOTAL = 17,
    DOC_NOTE = 19, DOC_VOID = 20, DOC_SNAP = 21, DOC_REV = 24;

var fx35 = FS.build();
var api35 = FS.load(fx35, {});
api35.setup();
var doc35 = fx35.sheets['เอกสาร'];

var o35 = api35.createOrder(order({
  cust: 'บริษัท ทดสอบแก้ใบ จำกัด', ship: 0, discount: 0,
  items: [{ sku: 'SKU-141', qty: 10, price: 100 }]
}));
var d35 = api35.issueDoc({
  type: 'rec', orderNo: o35.no, cust: { name: 'บริษัท ทดสอบแก้ใบ จำกัด', taxId: '0105511000011' },
  date: '2026-09-03', by: 'AEY', vatMode: 'excl', clientKey: 'dk-35-1'
});
var row35 = rowsWith(doc35, DOC_NO).filter(function (r) { return doc35.cell(r, DOC_NO).v === d35.no })[0];
eq('ออกใบแรกได้ ยอด 1,000 + VAT', doc35.cell(row35, DOC_TOTAL).v, 1070);
var date35 = doc35.cell(row35, DOC_DATE).v;

console.log('\n   แก้รายการทั้งที่ออกใบแล้ว ต้องเตือนก่อน ไม่แก้ให้เงียบ ๆ');
throws('ไม่ได้ติ๊กว่าให้แก้ใบตาม',
  function () { api35.editOrderItems(o35.no, [{ sku: 'SKU-141', qty: 10, price: 80 }], 'AEY', 'ck-35-0') },
  'ออกเอกสารไปแล้ว');
eq('ใบยังเป็นยอดเดิม ยังไม่ถูกแตะ', doc35.cell(row35, DOC_TOTAL).v, 1070);

console.log('\n   ลูกค้าขอลดราคา แก้ออเดอร์แล้วแก้ใบด้วยเลขเดิม');
api35.editOrderItems(o35.no, [{ sku: 'SKU-141', qty: 10, price: 80 }], 'AEY', 'ck-35-1',
  { reviseDocs: true });
eq('ใบถูกแก้ตามให้เลยตอนแก้ออเดอร์', doc35.cell(row35, DOC_TOTAL).v, 856);
eq('ยังเป็นใบเดียว ไม่มีใบใหม่งอก', rowsWith(doc35, DOC_NO).length, 1);
console.log('\n   กดปุ่มแก้ใบตรง ๆ ก็ได้ ใช้เลขเดิมเหมือนกัน');
var r35 = api35.reviseDoc({
  no: d35.no, why: 'ตรวจแล้วชื่อผู้เสียภาษีตกหล่น', by: 'AEY',
  cust: { name: 'บริษัท ทดสอบแก้ใบ จำกัด', taxId: '0105511000011' },
  vatMode: 'excl', clientKey: 'rk-35-1'
});
eq('ยังเป็นใบเลขเดิม', r35.no, d35.no);
eq('นับต่อเป็นครั้งที่ 2', r35.times, 2);
eq('ยอดยังเป็นยอดที่ตรงกับออเดอร์', doc35.cell(row35, DOC_TOTAL).v, 856);
eq('ฐานภาษีใหม่', doc35.cell(row35, DOC_BASE).v, 800);
eq('วันที่บนใบไม่ขยับ', doc35.cell(row35, DOC_DATE).v, date35);
eq('ไม่มีแถวใบใหม่งอกขึ้นมา', rowsWith(doc35, DOC_NO).length, 1);
truthy2('ชื่อผู้เสียภาษีที่ส่งมาใหม่ถูกเขียนลงใบ',
  String(doc35.cell(row35, 7).v) === '0105511000011');

console.log('\n   ภาพถ่ายของใบต้องถูกเขียนใหม่ ไม่งั้นพิมพ์ซ้ำได้ใบเก่า');
truthy2('ภาพถ่ายเก็บยอดใหม่', String(doc35.cell(row35, DOC_SNAP).v).indexOf('856') > -1);
var got35 = api35.getDoc(d35.no);
eq('พิมพ์ซ้ำแล้วได้ยอดใหม่', got35.doc.total, 856);
truthy2('ยังเป็นใบที่มีภาพถ่ายจริง ไม่ใช่ประกอบใหม่แบบเดา', got35.exact);

console.log('\n   ยอดเดิมต้องตามย้อนได้ ไม่ใช่หายไปกับการเขียนทับ');
var rev35 = String(doc35.cell(row35, DOC_REV).v);
truthy2('ประวัติการแก้ใบบอกว่าแก้ครั้งที่ 1', rev35.indexOf('แก้ไขครั้งที่ 1') > -1);
truthy2('จดยอดเดิมไว้', rev35.indexOf('1070') > -1);
truthy2('บอกเหตุผล', rev35.indexOf('แก้รายการสินค้าในออเดอร์') > -1);
/* ช่องหมายเหตุถูกพิมพ์ลงกระดาษที่ส่งให้ลูกค้าจริง (Doc.html วาดใต้หัวข้อ "หมายเหตุ:")
   ถ้าร่องรอยการแก้ไปโผล่ตรงนั้น ทุกใบที่เคยถูกแก้จะพ่นเรื่องหลังบ้านใส่หน้าลูกค้า
   — ใครแก้ เมื่อไร ยอดเดิมเท่าไร — แล้วคนใช้ต้องมานั่งลบเองทีละใบก่อนส่งทุกครั้ง
   ของเดิมเป็นแบบนั้นจริง และเจ้าของร้านเจอเข้ากับใบ ONIV26-00289 เมื่อ 15 ก.ย. 69 */
truthy2('และหมายเหตุที่พิมพ์ลงใบต้องสะอาด ไม่มีเรื่องหลังบ้านปน',
  String(doc35.cell(row35, DOC_NOTE).v).indexOf('แก้ไขครั้งที่') < 0);
var log35 = fx35.sheets['Log'];
var lg35 = rowsWith(log35, 2).map(function (r) {
  return [log35.cell(r, 4).v, log35.cell(r, 6).v, log35.cell(r, 8).v, log35.cell(r, 9).v].join(' ');
}).filter(function (t) { return t.indexOf('แก้ไขเอกสาร') === 0 })[0] || '';
truthy2('Log จดทั้งยอดเดิมและยอดใหม่', /1070/.test(lg35) && /856/.test(lg35));

console.log('\n   แก้รอบสามต้องนับต่อ ไม่ทับร่องรอยเดิม');
api35.editOrderItems(o35.no, [{ sku: 'SKU-141', qty: 10, price: 90 }], 'AEY', 'ck-35-2',
  { reviseDocs: true });
var note35b = String(doc35.cell(row35, DOC_REV).v);
truthy2('ร่องรอยครั้งแรกยังอยู่', note35b.indexOf('แก้ไขครั้งที่ 1') > -1);
truthy2('และมีครั้งที่สามต่อท้าย', note35b.indexOf('แก้ไขครั้งที่ 3') > -1);
truthy2('หมายเหตุยังสะอาดอยู่เหมือนเดิม',
  String(doc35.cell(row35, DOC_NOTE).v).indexOf('แก้ไขครั้งที่') < 0);
eq('ยอดตามออเดอร์ล่าสุด', doc35.cell(row35, DOC_TOTAL).v, 963);

console.log('\n   กดปุ่ม "ส่งแล้ว" เมื่อไร แก้ไม่ได้อีก');
var ms35 = api35.markSent(d35.no, 'AEY');
truthy2('บันทึกเวลาที่ส่งไว้', !!ms35.at);
eq('ช่องในชีทมีค่าแล้ว', doc35.cell(row35, 23).v, ms35.at);
throws('แก้ใบที่ส่งไปแล้ว',
  function () { api35.reviseDoc({ no: d35.no, why: 'ขอแก้อีกนิด', clientKey: 'rk-35-9' }) },
  'ส่งให้ลูกค้าแล้ว');
throws('แก้ออเดอร์แล้วให้ใบตามก็ไม่ได้',
  function () {
    api35.editOrderItems(o35.no, [{ sku: 'SKU-141', qty: 9, price: 90 }], 'AEY', 'ck-35-3',
      { reviseDocs: true });
  }, 'ส่งให้ลูกค้าแล้ว');
eq('ใบยังเป็นยอดเดิมทุกบาท', doc35.cell(row35, DOC_TOTAL).v, 963);

console.log('\n   ปลดเครื่องหมายส่งแล้วในชีท กลับมาแก้ได้เหมือนเดิม');
doc35.cell(row35, 23).v = '';
var r35c = api35.reviseDoc({ no: d35.no, why: 'ปลดแล้วแก้ต่อได้', by: 'AEY',
  vatMode: 'excl', clientKey: 'rk-35-10' });
eq('แก้ได้แล้ว นับเป็นครั้งที่ 4', r35c.times, 4);

console.log('\n   กดซ้ำเพราะเน็ตหลุด ต้องไม่แก้สองรอบ');
var dup35 = api35.reviseDoc({ no: d35.no, why: 'ปลดแล้วแก้ต่อได้', by: 'AEY',
  vatMode: 'excl', clientKey: 'rk-35-10' });
truthy2('ตอบว่าเป็นการกดซ้ำ', !!dup35.repeat);
eq('ยังนับเป็นครั้งที่ 4 อยู่',
  (String(doc35.cell(row35, DOC_REV).v).match(/แก้ไขครั้งที่ /g) || []).length, 4);

console.log('\n   หมายเหตุที่คนพิมพ์เองต้องรอดทุกรอบที่แก้ใบ');
/* ช่องนี้เป็นของคนใช้ ไม่ใช่ของระบบ ถ้าการแก้ใบไปกินข้อความที่เขาพิมพ์ไว้
   เขาจะรู้อีกทีตอนใบพิมพ์ออกมาแล้วข้อความที่ตั้งใจสั่งไว้หายไป */
doc35.cell(row35, DOC_NOTE).v = 'ส่งของเช้าวันจันทร์ ติดต่อคุณเอก 081-000-0000';
api35.reviseDoc({ no: d35.no, why: 'ลูกค้าขอเพิ่มเบอร์ติดต่อ', by: 'AEY',
  vatMode: 'excl', clientKey: 'rk-35-11' });
eq('ข้อความของคนใช้ยังอยู่ครบไม่ถูกแตะ',
  String(doc35.cell(row35, DOC_NOTE).v), 'ส่งของเช้าวันจันทร์ ติดต่อคุณเอก 081-000-0000');
eq('และร่องรอยไปอยู่ช่องของมันเอง ครบห้าครั้ง',
  (String(doc35.cell(row35, DOC_REV).v).match(/แก้ไขครั้งที่ /g) || []).length, 5);

console.log('\n   ใบเก่าที่ร่องรอยค้างอยู่ในหมายเหตุ ต้องย้ายออกให้เองไม่ต้องลบเอง');
/* ของจริง 15 ก.ย. 69: เจ้าของร้านเปิดชีทเจอ [แก้ไขครั้งที่ 1: …] อยู่ในช่องหมายเหตุ
   ของใบ ONIV26-00289 แล้วต้องมานั่งลบเองทีละใบ ซึ่งไม่ควรต้องทำ */
doc35.cell(row35, DOC_NOTE).v =
  'ส่งของเช้าวันจันทร์ [แก้ไขครั้งที่ 9: ของเก่า · ยอดเดิม 111 โดย AEY 01/01/2026 09:00]';
doc35.cell(row35, DOC_REV).v = '';
var fx35n = api35.fixDocNotes();
truthy2('บอกว่าย้ายให้กี่ใบ', /ย้ายร่องรอยการแก้ใบ/.test(fx35n) && fx35n.indexOf(d35.no) > -1);
eq('หมายเหตุเหลือแต่ข้อความที่ควรอยู่บนกระดาษ',
  String(doc35.cell(row35, DOC_NOTE).v), 'ส่งของเช้าวันจันทร์');
truthy2('ร่องรอยไม่ได้หายไปไหน ย้ายไปช่องใหม่',
  String(doc35.cell(row35, DOC_REV).v).indexOf('แก้ไขครั้งที่ 9') > -1);
truthy2('ยอดเดิมที่จดไว้ก็ตามไปด้วย',
  String(doc35.cell(row35, DOC_REV).v).indexOf('111') > -1);

console.log('\n   สั่งซ้ำต้องไม่ทำอะไรเพิ่ม และไม่จดซ้ำ');
var fx35b = api35.fixDocNotes();
truthy2('บอกว่าไม่มีอะไรให้ย้ายแล้ว', /ไม่มีใบไหน/.test(fx35b));
eq('ร่องรอยไม่ถูกจดซ้ำเป็นสองก้อน',
  (String(doc35.cell(row35, DOC_REV).v).match(/แก้ไขครั้งที่ 9/g) || []).length, 1);

console.log('\n   แก้ต่อหลังย้ายแล้ว ต้องนับต่อจากของเดิม ไม่ใช่เริ่มหนึ่งใหม่');
var r35d = api35.reviseDoc({ no: d35.no, why: 'แก้ต่อหลังย้ายร่องรอย', by: 'AEY',
  vatMode: 'excl', clientKey: 'rk-35-12' });
eq('นับต่อเป็นครั้งที่ 10', r35d.times, 10);

console.log('\n   สิ่งที่ต้องปฏิเสธ');
throws('ไม่บอกเหตุผล',
  function () { api35.reviseDoc({ no: d35.no, why: '', by: 'AEY', clientKey: 'rk-35-3' }) },
  'อย่างน้อย 5 ตัวอักษร');
throws('ใบที่ไม่มีจริง',
  function () { api35.reviseDoc({ no: 'ONIV26-99999', why: 'ยอดผิดต้องแก้', clientKey: 'rk-35-4' }) },
  'ไม่พบใบเลขที่');

console.log('\n   ใบที่ยกเลิกไปแล้วต้องแก้ไม่ได้ — ต้องออกใบใหม่แทน');
api35.voidDoc(d35.no, 'ยกเลิกเพื่อทดสอบ', 'AEY');
throws('ใบที่ยกเลิกแล้ว',
  function () { api35.reviseDoc({ no: d35.no, why: 'ขอแก้ยอดอีกที', clientKey: 'rk-35-5' }) },
  'ถูกยกเลิกไปแล้ว');

console.log('\n   แก้ค่าส่งกับส่วนลดพร้อมรายการได้ในทีเดียว');
var fx35b = FS.build();
var api35b = FS.load(fx35b, {});
api35b.setup();
var hd35 = fx35b.sheets['ออเดอร์_หัวบิล'];
var o35b = api35b.createOrder(order({
  cust: 'คุณค่าส่ง', ship: 50, discount: 0, vat: true,
  items: [{ sku: 'SKU-141', qty: 2, price: 100 }]
}));
var r35h = rowsWith(hd35, 1)[0];
/* ค่าส่งอยู่ในฐานภาษีด้วย ตามสูตรจริงในชีท (ยืนยันกับใบที่ออกให้ลูกค้าไปแล้วห้าใบ)
   ตัวเลข 264 ที่เคยเขียนไว้ตรงนี้คิด VAT จากยอดสินค้าอย่างเดียว ซึ่งเป็นกฎของ
   ชีทจำลองที่เขียนผิด ไม่ใช่กฎของชีทจริง */
eq('ตั้งต้น ค่าส่ง 50 ยอดสุทธิ 267.50', hd35.cell(r35h, 14).v, 267.5);  /* (200+50)×1.07 */

api35b.editOrderItems(o35b.no, [{ sku: 'SKU-141', qty: 2, price: 100 }], 'AEY', 'ck-ship-1',
  { ship: 0 });
eq('ค่าส่งถูกล้างเป็นศูนย์', hd35.cell(r35h, 12).v, 0);
eq('ยอดสุทธิลดลงตาม', hd35.cell(r35h, 14).v, 214);                  /* 200 + VAT 14 */

api35b.editOrderItems(o35b.no, [{ sku: 'SKU-141', qty: 2, price: 100 }], 'AEY', 'ck-ship-2',
  { discount: 20 });
eq('ใส่ส่วนลดได้', hd35.cell(r35h, 11).v, 20);
eq('ค่าส่งที่ไม่ได้ส่งมาไม่ถูกแตะ', hd35.cell(r35h, 12).v, 0);
eq('ยอดสุทธิคิดส่วนลดแล้ว', hd35.cell(r35h, 14).v, 192.6);          /* 180 + VAT 12.60 */

console.log('\n   ไม่ส่งค่าส่ง/ส่วนลดมา ต้องไม่ไปแตะของเดิม');
api35b.editOrderItems(o35b.no, [{ sku: 'SKU-141', qty: 3, price: 100 }], 'AEY', 'ck-ship-3');
eq('ส่วนลดเดิมยังอยู่', hd35.cell(r35h, 11).v, 20);
eq('ค่าส่งเดิมยังอยู่', hd35.cell(r35h, 12).v, 0);

console.log('\n   แก้ไม่สำเร็จ ค่าส่งที่เพิ่งเขียนต้องคืนค่าเดิม');
throws('สินค้าที่ไม่มีในฐาน',
  function () {
    api35b.editOrderItems(o35b.no, [{ sku: 'SKU-ไม่มีจริง', qty: 1, price: 10 }], 'AEY', 'ck-ship-4',
      { ship: 999, discount: 888 });
  }, 'ไม่พบ SKU');
eq('ค่าส่งกลับเป็นของเดิม', hd35.cell(r35h, 12).v, 0);
eq('ส่วนลดกลับเป็นของเดิม', hd35.cell(r35h, 11).v, 20);

console.log('\n   ไม่มีสูตรถูกเขียนทับเลยตลอดหมวดนี้');
var over35b = [];
for (var nb in fx35b.sheets) over35b = over35b.concat(fx35b.sheets[nb].overwrittenFormulas);
eq('ชีทของหมวดค่าส่งก็ไม่มีช่องสูตรถูกแตะ', over35b, []);
var over35 = [];
for (var nm35 in fx35.sheets) over35 = over35.concat(fx35.sheets[nm35].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over35, []);

/* ====== 36. เลขเอกสารที่หายไปจากเล่ม ต้องเติมกลับได้

   เกิดขึ้นจริงกับร้านนี้สองทาง
     ตั้งช่องยกยอดสูงกว่าเลขที่ออกไปแล้ว ระบบเลยข้ามหนึ่งเลข (ONIV26-00241)
     ลบแถวใบที่ยกเลิกทิ้งทั้งแถว แทนที่จะปล่อยไว้พร้อมเหตุผล (00248-00250)

   สิ่งที่สรรพากรถามคือ "เลขนี้ไปไหน" เลขหายเฉย ๆ ตอบไม่ได้
   ใบยกเลิกที่ยังอยู่ในเล่มพร้อมเหตุผล ตอบได้ทันที */
console.log('\n36. เติมเลขเอกสารที่หายไปกลับเข้าเล่ม');

var fx36 = FS.build();
var api36 = FS.load(fx36, {});
api36.setup();
var doc36 = fx36.sheets['เอกสาร'];

/* วางเล่มให้เหมือนของจริง: มี 231-233 แล้วข้าม 234 ไป 235-236 */
[['ONIV26-00231', 'ใบเสร็จรับเงิน'],
 ['ONIV26-00232', 'ใบเสร็จรับเงิน'],
 ['ONIV26-00233', 'ใบเสร็จรับเงิน'],
 ['ONIV26-00235', 'ใบเสร็จรับเงิน'],
 ['ONIV26-00236', 'ใบเสร็จรับเงิน']].forEach(function (d, i) {
  doc36.cell(DATA_ROW + i, 2).v = d[0];
  doc36.cell(DATA_ROW + i, 3).v = d[1];
  doc36.cell(DATA_ROW + i, 17).v = 1000;
});
fx36.recalc();

console.log('\n   ดูก่อนว่าขาดเลขอะไร โดยยังไม่เขียนอะไรลงชีท');
var before36 = rowsWith(doc36, 2).length;
var pv36 = api36.previewDocGaps();
truthy2('บอกว่าเลข 00234 หายไป', pv36.indexOf('ONIV26-00234') > -1);
eq('ยังไม่เขียนแถวใหม่เลย', rowsWith(doc36, 2).length, before36);

console.log('\n   เติมจริง');
var r36 = api36.fillDocGaps();
truthy2('รายงานว่าเติมเลขไหน', r36.indexOf('ONIV26-00234') > -1);
eq('ได้แถวเพิ่มมาหนึ่งแถว', rowsWith(doc36, 2).length, before36 + 1);

var row36 = rowsWith(doc36, 2).filter(function (r) {
  return doc36.cell(r, 2).v === 'ONIV26-00234';
})[0];
truthy2('เลขที่เติมอยู่ในเล่มแล้ว', !!row36);
eq('ชนิดเอกสารถูกชุด', doc36.cell(row36, 3).v, 'ใบเสร็จรับเงิน');
truthy2('มีเหตุผลกำกับไว้ ไม่ใช่แถวเปล่า',
  String(doc36.cell(row36, 20).v).indexOf('ไม่ได้ใช้เลขนี้') > -1);
eq('ไม่ใส่ยอดเงิน จะได้ไม่กลายเป็นยอดขายผี', doc36.cell(row36, 17).v, '');
eq('ไม่ใส่วันที่ เพราะใบนี้ไม่ได้ออกจริง', doc36.cell(row36, 4).v, '');

console.log('\n   ของเดิมต้องไม่ถูกแตะแม้แต่แถวเดียว');
eq('ใบเดิมยังอยู่ครบ', rowsWith(doc36, 2).map(function (r) { return doc36.cell(r, 2).v }).sort(),
  ['ONIV26-00231', 'ONIV26-00232', 'ONIV26-00233', 'ONIV26-00234',
   'ONIV26-00235', 'ONIV26-00236']);
eq('ยอดของใบเดิมไม่ขยับ', doc36.cell(DATA_ROW, 17).v, 1000);

console.log('\n   เลขใบถัดไปต้องไม่เปลี่ยน เพราะเลขที่เติมต่ำกว่าเลขล่าสุด');
var peek36 = api36.peekDocNos();
eq('ใบเสร็จใบถัดไปยังเป็น 00237', peek36.rec, 'ONIV26-00237');

console.log('\n   สั่งซ้ำต้องไม่เติมซ้ำ');
var again36 = api36.fillDocGaps();
truthy2('บอกว่าเรียงครบแล้ว', again36.indexOf('เรียงครบ') > -1);
eq('จำนวนแถวเท่าเดิม', rowsWith(doc36, 2).length, before36 + 1);

console.log('\n   ไม่มีสูตรถูกเขียนทับเลยตลอดหมวดนี้');
var over36 = [];
for (var nm36 in fx36.sheets) over36 = over36.concat(fx36.sheets[nm36].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over36, []);

/* ====== 37. ค้นหาออเดอร์ทั้งชีท + จุดสั่งซื้อรายสินค้า

   หน้าจอโหลดใบล่าสุด 40 ใบ ซึ่งพอสำหรับงานประจำวัน
   แต่ตอนลูกค้าโทรมาถามใบเมื่อเดือนก่อน ต้องค้นเจอทั้งที่ไม่ได้อยู่ใน 40 ใบนั้น
   และการค้นต้องยิงไปที่ชีท ไม่ใช่กรองเฉพาะที่โหลดมาแล้ว ไม่งั้นก็ยังหาไม่เจอเหมือนเดิม */
console.log('\n37. ค้นหาออเดอร์ทั้งชีท');

var fx37 = FS.build();
var api37 = FS.load(fx37, {});
api37.setup();
var hd37 = fx37.sheets['ออเดอร์_หัวบิล'];

var old37 = api37.createOrder(order({
  cust: 'คุณสมหญิง ใบเก่า', tel: '081-999-8877', date: '2026-07-02',
  track: 'TH99001122', note: 'ลูกค้าเก่าโทรตามใบนี้',
  items: [{ sku: 'SKU-141', qty: 1, price: 100 }]
}));

/* ดันใบนั้นให้ตกอันดับด้วยใบใหม่อีก 44 ใบ เหมือนของจริงที่คีย์วันละ 8-10 ใบ */
var pad37 = rowsWith(hd37, 1).length;
for (var i37 = 0; i37 < 44; i37++) {
  var r37 = DATA_ROW + pad37 + i37;
  hd37.cell(r37, 1).v = 'AST-26-8' + (100 + i37);
  hd37.cell(r37, 2).v = new Date('2026-09-10T12:00:00');
  hd37.cell(r37, 4).v = 'ลูกค้าใบใหม่ ' + i37;
  hd37.cell(r37, 17).v = 'รอชำระ';
}
fx37.recalc();

eq('ใบเก่าตกอันดับไปแล้วจริง',
  api37.getOrders(40).filter(function (o) { return o.no === old37.no }).length, 0);

console.log('\n   ค้นด้วยชื่อลูกค้า');
var byName37 = api37.searchOrders('สมหญิง', 30);
eq('เจอใบเดียว', byName37.length, 1);
eq('และเป็นใบที่ตกอันดับไปแล้ว', byName37[0].no, old37.no);
truthy2('ได้รายการสินค้ามาด้วย พร้อมกดดูต่อได้ทันที', byName37[0].items.length > 0);

console.log('\n   ค้นด้วยเบอร์โทร — ลูกค้าโทรมามักบอกเบอร์ ไม่บอกเลขออเดอร์');
eq('พิมพ์เบอร์ติดกันก็เจอ ทั้งที่ในชีทมีขีดคั่น',
  api37.searchOrders('0819998877', 30).length, 1);
eq('พิมพ์เฉพาะท้ายเบอร์ก็เจอ', api37.searchOrders('98877', 30).length, 1);

console.log('\n   ค้นด้วยเลขพัสดุ เลขออเดอร์ และข้อความในหมายเหตุ');
eq('เลขพัสดุ', api37.searchOrders('TH99001122', 30).length, 1);
eq('เลขออเดอร์', api37.searchOrders(old37.no, 30).length, 1);
eq('ข้อความในหมายเหตุ', api37.searchOrders('โทรตามใบนี้', 30).length, 1);

console.log('\n   คำที่ไม่มีจริง ต้องได้ศูนย์ใบ ไม่ใช่คืนใบล่าสุดมาหลอกตา');
eq('ไม่เจอก็คือไม่เจอ', api37.searchOrders('ไม่มีลูกค้าคนนี้', 30).length, 0);

console.log('\n   คำสั้นเกินไปต้องไม่ยิงทั้งชีทกลับมา');
eq('ตัวอักษรเดียว = ไม่ค้น', api37.searchOrders('ส', 30).length, 0);
eq('ค่าว่าง = ไม่ค้น', api37.searchOrders('', 30).length, 0);

console.log('\n   จำนวนที่ขอต้องถูกจำกัดจริง');
truthy2('ค้นคำที่ตรงหลายใบแล้วยังจำกัดจำนวนได้',
  api37.searchOrders('ลูกค้าใบใหม่', 5).length === 5);

console.log('\n   จุดสั่งซื้อรายสินค้า — หน้าจอเอาไปเตือนของใกล้หมด');
var boot37 = api37.getBootstrap();
eq('ส่งจุดสั่งซื้อกลางไปให้หน้าจอด้วย', typeof boot37.reorderDefault, 'number');
var p37 = boot37.products.filter(function (p) { return p.sku === 'SKU-141' })[0];
truthy2('สินค้าแต่ละตัวมีช่องจุดสั่งซื้อของตัวเอง', 'reorder' in p37);

/* สินค้าที่เว้นจุดสั่งซื้อไว้ต้องได้ null ไม่ใช่ 0
   เพราะ 0 แปลว่า "ไม่ต้องเตือนเลย" ซึ่งคนละความหมายกับ "ยังไม่ได้ตั้ง" */
var prod37 = fx37.sheets['ฐานสินค้า'];
var row37 = rowsWith(prod37, 2).filter(function (r) {
  return prod37.cell(r, 2).v === 'SKU-141';
})[0];
prod37.cell(row37, 10).v = '';
fx37.recalc();
var blank37 = api37.getBootstrap().products.filter(function (p) {
  return p.sku === 'SKU-141';
})[0];
eq('เว้นว่างไว้ = null ไม่ใช่ 0', blank37.reorder, null);

prod37.cell(row37, 10).v = 25;
fx37.recalc();
eq('ตั้งไว้เท่าไรก็ส่งไปเท่านั้น',
  api37.getBootstrap().products.filter(function (p) {
    return p.sku === 'SKU-141';
  })[0].reorder, 25);

console.log('\n   ค้นหาแล้วต้องไม่มีอะไรถูกเขียนลงชีทเลย');
var over37 = [];
for (var nm37 in fx37.sheets) over37 = over37.concat(fx37.sheets[nm37].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over37, []);

/* ====== 38. ย้ายไฟล์ชีทได้โดยไม่ต้องแก้โค้ด

   6 ก.ย. ไฟล์ชีทถูกลบโดยไม่ตั้งใจ กู้จากถังขยะไม่ทัน ต้องย้ายไปไฟล์ที่กู้มาแทน
   ตอนนั้นการเปลี่ยนไอดีต้องแก้โค้ด รวมไฟล์ ส่งให้เจ้าของร้านวางทับ แล้ว deploy
   ทั้งหมดนั้นเพื่อเปลี่ยนข้อความ 44 ตัวอักษร ระหว่างนั้นร้านคีย์ออเดอร์ไม่ได้เลย

   ตอนนี้ตั้งไอดีที่ Script Properties ได้ ครั้งหน้าย้ายไฟล์จบใน 1 นาที */
console.log('\n38. ตั้งไอดีไฟล์ชีทจากคุณสมบัติสคริปต์');

var DEFAULT_ID = '1AcV0rYN6Mb_T3Z9e4mPaP6LsT1sP34Lop1l-22sSWCQ';

eq('ไม่ได้ตั้งไว้ = ใช้ค่าตั้งต้นในโค้ด',
  FS.load(FS.build(), {}).SHEET_ID, DEFAULT_ID);

eq('ตั้งไว้ = ใช้ค่าที่ตั้ง',
  FS.load(FS.build(), { props: { SHEET_ID: '1TEST_ไอดีที่ตั้งเอง' } }).SHEET_ID,
  '1TEST_ไอดีที่ตั้งเอง');

/* คนก๊อปไอดีจากแถบที่อยู่มาวาง มักติดช่องว่างหัวท้ายมาด้วย
   ถ้าไม่ตัดทิ้ง จะได้ error "ไม่พบไฟล์" ทั้งที่ไอดีถูกทุกตัวอักษร */
eq('ก๊อปมาแล้วติดช่องว่าง ต้องตัดให้',
  FS.load(FS.build(), { props: { SHEET_ID: '  1TEST_ไอดีที่ตั้งเอง\n' } }).SHEET_ID,
  '1TEST_ไอดีที่ตั้งเอง');

/* ลบค่าทิ้งแล้วเว้นช่องว่างไว้ ต้องถือว่าไม่ได้ตั้ง ไม่ใช่ตั้งเป็นค่าว่าง
   ไม่งั้นแอปจะไปเปิดไฟล์ชื่อ "" แล้วล่มทั้งระบบ */
eq('ตั้งเป็นช่องว่างล้วน = ถือว่าไม่ได้ตั้ง',
  FS.load(FS.build(), { props: { SHEET_ID: '   ' } }).SHEET_ID, DEFAULT_ID);

console.log('\n   ตั้งไอดีแล้วต้องทำงานได้จริงทั้งเล่ม ไม่ใช่แค่ค่าตัวแปรเปลี่ยน');
var fx38 = FS.build();
var api38 = FS.load(fx38, { props: { SHEET_ID: 'ไฟล์ที่ย้ายมาใหม่' } });
api38.setup();
var made38 = api38.createOrder(order({ cust: 'ลูกค้าหลังย้ายไฟล์' }));
truthy2('คีย์ออเดอร์บนไฟล์ใหม่ได้', !!made38.no);
eq('อ่านกลับมาเจอ',
  api38.getOrders(0).filter(function (o) { return o.no === made38.no }).length, 1);

console.log('\n   ไม่มีสูตรถูกเขียนทับเลยตลอดหมวดนี้');
var over38 = [];
for (var nm38 in fx38.sheets) over38 = over38.concat(fx38.sheets[nm38].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over38, []);


/* ====== 39. ชื่อชีทเพี้ยนไปหนึ่งช่องว่าง ต้องไม่ทำให้ทั้งร้านคีย์ออเดอร์ไม่ได้

   6 ก.ย. หลังกู้ไฟล์ชีทมาใหม่ เจ้าของร้านพิมพ์ชื่อแท็บเองทั้ง 13 แท็บ
   แล้ว setup() ล้มด้วย 'ไม่พบชีท "ตั้งค่า"' ทั้งที่บนจอชื่อเหมือนกันทุกตัวอักษร
   — ต่างกันแค่ช่องว่างท้ายชื่อที่มองไม่เห็น

   ของแบบนี้ห้ามหยุดร้านได้อีก ตัวโปรแกรมต้องยอมชื่อที่ต่างกันแค่ช่องว่างหรือตัวพิมพ์ */
console.log('\n39. ชื่อชีทเพี้ยนเรื่องช่องว่างกับตัวพิมพ์ ต้องยังหาเจอ');

/** เปลี่ยนชื่อแท็บในชีทจำลอง เหมือนคนดับเบิลคลิกแล้วพิมพ์ใหม่ */
function renameTab(fx, from, to) {
  var sh = fx.sheets[from];
  if (!sh) throw new Error('ไม่มีแท็บชื่อ ' + from + ' ในชีทจำลอง');
  delete fx.sheets[from];
  sh.name = to;
  fx.sheets[to] = sh;
}

var fx39 = FS.build();
renameTab(fx39, 'ตั้งค่า', 'ตั้งค่า ');          // ช่องว่างท้ายชื่อ — ตัวที่ทำร้านล่มจริง
renameTab(fx39, 'Log', 'log');                  // ตัวพิมพ์เล็กหมด
renameTab(fx39, 'ล็อตสินค้า', ' ล็อตสินค้า');    // ช่องว่างหน้าชื่อ
var api39 = FS.load(fx39, {});

api39.setup();
console.log('  ok   setup() ผ่านทั้งที่ชื่อสามแท็บเพี้ยน');

var made39 = api39.createOrder(order({ cust: 'ลูกค้าชื่อแท็บเพี้ยน' }));
truthy2('คีย์ออเดอร์ได้', !!made39.no);
eq('อ่านกลับมาเจอ',
  api39.getOrders(0).filter(function (o) { return o.no === made39.no }).length, 1);

/* ลง Log ที่แท็บชื่อ log ตัวเล็ก ไม่ใช่สร้างแท็บ Log ใบใหม่ทิ้งไว้ */
truthy2('ไม่ได้สร้างแท็บซ้ำขึ้นมาอีกใบ', !fx39.sheets['Log'] && !fx39.sheets['ตั้งค่า']);
truthy2('ประวัติลงที่แท็บเดิมที่ชื่อตัวเล็ก',
  rowsWith(fx39.sheets['log'], api39.SH.log.IN.type).length > 0);

/* ------ สะกดคนละแบบแต่คนไทยอ่านออกว่าอันเดียวกัน

   6 ก.ย. รอบสอง: ไฟล์ตัวใช้งานจริงสะกดแท็บว่า "สต๊อคคงเหลือ" (ค ควาย)
   "ล๊อตสินค้า" และ "ตัดล๊อต" (ไม้ตรี) ส่วนโค้ดสะกด สต๊อก · ล็อต (ไม้เอก)
   ทั้งสองแบบไม่ผิดสักแบบ จะให้ร้านหยุดเพราะ ก ไก่ กับ ค ควาย ไม่ได้ */
console.log('\n   สะกดคนละแบบ (ก/ค · ไม้เอก/ไม้ตรี) ต้องหาเจอ');
var fx39c = FS.build();
renameTab(fx39c, 'สต๊อกคงเหลือ', 'สต๊อคคงเหลือ');
renameTab(fx39c, 'ล็อตสินค้า', 'ล๊อตสินค้า');
renameTab(fx39c, 'ตัดล็อต', 'ตัดล๊อต');
var api39c = FS.load(fx39c, {});
var made39c = api39c.createOrder(order({ cust: 'ลูกค้าสะกดคนละแบบ' }));
truthy2('คีย์ออเดอร์ได้ทั้งที่สะกดคนละแบบ', !!made39c.no);
truthy2('ไม่ได้สร้างแท็บสะกดแบบโค้ดขึ้นมาซ้ำ',
  !fx39c.sheets['สต๊อกคงเหลือ'] && !fx39c.sheets['ล็อตสินค้า'] && !fx39c.sheets['ตัดล็อต']);
truthy2('อ่านยอดคงเหลือจากแท็บที่สะกดอีกแบบได้',
  api39c.getBootstrap().products.length > 0);

/* ชื่อตรงตัวต้องชนะชื่อสำรองเสมอ ถึงแท็บชื่อสำรองจะอยู่หน้ากว่าในไฟล์ */
console.log('\n   มีทั้งสองแบบในไฟล์เดียวกัน ต้องใช้แท็บที่สะกดตรงกับโค้ด');
var fx39d = FS.build();
fx39d.sheets['สต๊อคคงเหลือ'] = new (fx39d.sheets['สต๊อกคงเหลือ'].constructor)('สต๊อคคงเหลือ', 15, 151);
var api39d = FS.load(fx39d, {});
eq('เลือกแท็บชื่อตรงตัว',
  api39d.findSheet_(api39d.ss_(), 'สต๊อกคงเหลือ').getName(), 'สต๊อกคงเหลือ');

console.log('\n   ชื่อที่ต่างกันจริง ๆ ยังต้องฟ้องเหมือนเดิม และต้องบอกด้วยว่าในไฟล์มีแท็บอะไรบ้าง');
var fx39b = FS.build();
renameTab(fx39b, 'ตั้งค่า', 'ค่าเริ่มต้นของร้าน');   // คนละชื่อ ไม่ใช่แค่สะกดต่าง
var api39b = FS.load(fx39b, {});
var msg39 = throws('ไม่พบชีทจริง ๆ ต้อง error', function () { api39b.setup(); }, 'ไม่พบชีท "ตั้งค่า"');
truthy2('บอกรายชื่อแท็บที่มีอยู่ให้ด้วย', /ชีทที่มีอยู่ในไฟล์นี้: .*ค่าเริ่มต้นของร้าน/.test(msg39 || ''));

console.log('\n   ไม่มีสูตรถูกเขียนทับเลยตลอดหมวดนี้');
var over39 = [];
for (var nm39 in fx39.sheets) over39 = over39.concat(fx39.sheets[nm39].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over39, []);


/* ====== 40. ช่องสูตรเสียใบเดียว ต้องไม่ทำให้ดูออเดอร์ไม่ได้ทั้งจอ

   6 ก.ย. รอบสาม: ใบ AST-26-0020 ในชีทจริง ช่อง VAT เป็น #REF!
   อ่านมาผ่าน Number() ได้ NaN ซึ่งส่งข้ามไปหน้าจอไม่ได้
   google.script.run เลยส่ง null มาให้ทั้งก้อน หน้าออเดอร์ค้างที่ "กำลังโหลด…"
   ทั้งที่อีก 20 กว่าใบไม่ได้เสียอะไรเลย */
console.log('\n40. ช่องสูตรเสีย (#REF!) ในออเดอร์ใบเดียว');

var fx40 = FS.build();
var api40 = FS.load(fx40, {});
api40.setup();
var okNo = api40.createOrder(order({ cust: 'ใบที่ดี' })).no;
var badNo = api40.createOrder(order({ cust: 'ใบที่ช่องสูตรเสีย' })).no;

/* ทำให้ช่อง VAT ของใบหลังเป็น #REF! เหมือนที่เกิดในชีทจริง */
var head40 = fx40.sheets['ออเดอร์_หัวบิล'];
var badRow = rowsWith(head40, api40.SH.head.IN.no).filter(function (r) {
  return head40.cell(r, api40.SH.head.IN.no).v === badNo;
})[0];
head40.cell(badRow, api40.SH.head.vatAmt).v = '#REF!';

var got40 = api40.getOrders(40);
truthy2('ยังได้ออเดอร์กลับมา ไม่ใช่ null', !!got40 && got40.length === 2);

/* ข้อสอบตัวจริง: ทุกตัวเลขที่ส่งกลับต้องส่งข้ามไปหน้าจอได้ ไม่มี NaN หลงเหลือ */
function anyNaN(v) {
  if (typeof v === 'number') return !isFinite(v);
  if (v && typeof v === 'object') {
    for (var k in v) if (anyNaN(v[k])) return true;
  }
  return false;
}
truthy2('ไม่มี NaN หลงไปกับข้อมูล', !anyNaN(got40));

var bad40 = got40.filter(function (o) { return o.no === badNo })[0];
var good40 = got40.filter(function (o) { return o.no === okNo })[0];
truthy2('ใบที่เสียถูกตีตราว่าช่องสูตรเสีย', /ช่องสูตรเสียในชีท: .*VAT/.test(bad40.check || ''));
eq('ช่องที่เสียส่งเป็น 0 ไม่ใช่ NaN', bad40.vatAmt, 0);
truthy2('ใบที่ไม่ได้เสียไม่ถูกตีตราไปด้วย', !/ช่องสูตรเสีย/.test(good40.check || ''));
truthy2('ใบที่ไม่ได้เสีย ยอดยังครบเหมือนเดิม', good40.net > 0);

console.log('\n   หน้าเปิดแอปก็ต้องรอด ไม่ใช่แค่หน้ารายการออเดอร์');
fx40.sheets['สต๊อกคงเหลือ'].cell(DATA_ROW, api40.SH.stock.remain).v = '#N/A';
var boot40 = api40.getBootstrap();
truthy2('เปิดแอปได้ทั้งที่ยอดคงเหลือช่องหนึ่งเสีย', !!boot40 && !!boot40.products.length);
truthy2('ไม่มี NaN ในข้อมูลตอนเปิดแอป', !anyNaN(boot40));

console.log('\n   ไม่มีสูตรถูกเขียนทับเลยตลอดหมวดนี้');
var over40 = [];
for (var nm40 in fx40.sheets) over40 = over40.concat(fx40.sheets[nm40].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over40, []);


/* ====== 41. ซ่อมสูตรที่ยังเป็นสูตรอยู่ แต่ชี้ไปหาช่องที่ถูกลบ

   7 ก.ย. 69: ช่อง VAT (M) กับ ยอดชำระสุทธิ (N) ของใบที่ "รับ VAT" เป็น #REF! ทั้งคอลัมน์
   repairOrderSheets เดิมมองแค่ว่า "ขึ้นต้นด้วย = ไหม" ก็เลยนับว่าปกติ ไม่ซ่อมให้
   เจ้าของร้านต้องมาก๊อปสูตรเองแล้ววางผิดเป็นเลขนิ่ง 542.50 เท่ากันทั้งคอลัมน์
   ทั้งสองอาการต้องซ่อมได้ด้วยคำสั่งเดียว */
console.log('\n41. ซ่อมสูตรที่เป็น #REF! และสูตรที่ถูกวางทับเป็นเลขนิ่ง');

var fx41 = FS.build();
var api41 = FS.load(fx41, {});
api41.setup();
api41.createOrder(order({ cust: 'ใบที่หนึ่ง' }));
api41.createOrder(order({ cust: 'ใบที่สอง' }));

var H41 = fx41.sheets['ออเดอร์_หัวบิล'];
var VAT_COL = api41.SH.head.vatAmt;   /* M */
var NET_COL = api41.SH.head.net;      /* N */

/* ฐานภาษีของชีทรวมค่าจัดส่งด้วย — ล็อกไว้เป็นตัวเลขจริง ไม่ใช่เชื่อคอมเมนต์
   หน้าคีย์ออเดอร์เคยคิดจาก (ยอดสินค้า − ส่วนลด) เฉย ๆ ไม่รวมค่าส่ง
   ยอดบนจอจึงน้อยกว่าที่ชีทบันทึกทุกใบที่มีค่าส่ง แล้วคนคีย์เอาไปบอกลูกค้า
   ข้อนี้คือหลักฐานฝั่งชีทว่าเลขที่ถูกคือเลขไหน (เจอเอง 16 ก.ย. 69) */
var vatOrd41 = api41.createOrder(order({
  cust: 'ใบที่มีค่าส่งและรับ VAT', vat: true, discount: 0, ship: 50,
  items: [{ sku: 'SKU-141', qty: 10, price: 100 }]
}));
var vg41 = api41.getOrders(0).filter(function (o) { return o.no === vatOrd41.no })[0];
eq('ยอดสินค้าไม่รวมค่าส่ง', vg41.subtotal, 1000);
eq('VAT คิดจาก (สินค้า − ส่วนลด + ค่าส่ง) = 1050 × 7%', vg41.vatAmt, 73.5);
eq('ยอดสุทธิ = 1000 + 50 + 73.50', vg41.net, 1123.5);

/* ราคาที่พิมพ์รวม VAT มาแล้ว ต้องถอดก่อนลงชีท ไม่งั้นชีทบวก 7% ทับเข้าไปอีกชั้น
   เจ้าของร้านตกลงกับลูกค้าเป็นยอดรวม VAT ตลอด (เช่น 471 บาท) ของเดิมต้อง
   หารเจ็ดเองก่อนพิมพ์ ซึ่งเป็นจุดที่คิดเลขผิดได้ทุกใบ */
var inclOrd = api41.createOrder(order({
  cust: 'ใบที่พิมพ์ราคารวม VAT', vat: true, vatMode: 'incl', discount: 0, ship: 50,
  items: [{ sku: 'SKU-141', qty: 5, price: 94.20 }]     /* 5 × 94.20 = 471 รวม VAT */
}));
var ig = api41.getOrders(0).filter(function (o) { return o.no === inclOrd.no })[0];
eq('ราคาถูกถอด VAT ก่อนลงชีท (94.20 → 88.04 × 5)', ig.subtotal, 440.2);
eq('ค่าส่งก็ถูกถอดด้วย เพราะอยู่ในฐานภาษีเหมือนกัน (50 → 46.73)',
  api41.getOrders(0).filter(function (o) { return o.no === inclOrd.no })[0].ship, 46.73);
/* พิมพ์เข้ามา 471 + 50 = 521 รวม VAT แล้ว ยอดสุทธิจึงต้องกลับมาที่ 521
   คลาดได้ระดับสตางค์เพราะชีทเก็บราคาต่อหน่วยแล้วคูณจำนวนเอง
   จึงต้องปัดทีละบรรทัดก่อน ไม่ใช่หารยอดรวมทีเดียว */
truthy2('ยอดสุทธิกลับมาเท่ากับที่พิมพ์เข้าไป (521 ± 5 สตางค์) ได้ ' + ig.net,
  Math.abs(ig.net - 521) <= 0.05);

/* ยอดจากมาร์เก็ตเพลสไม่มีค่าส่ง ร้านไม่ได้เก็บ แพลตฟอร์มคิดกับลูกค้าของเขาเอง
   ไม่มีค่าส่งก็ไม่มีการปัดเศษรอบสอง ยอดสุทธิจึงต้องกลับมาตรงกับที่ลูกค้าจ่ายเป๊ะ
   471 ÷ 1.07 = 440.19 · VAT = 30.81 · รวม 471.00 พอดี ไม่ขาดไม่เกินสตางค์ */
var inclNoShip = api41.createOrder(order({
  cust: 'ใบช้อปปี้ ไม่มีค่าส่ง', vat: true, vatMode: 'incl', discount: 0, ship: 0,
  items: [{ sku: 'SKU-141', qty: 1, price: 471 }]
}));
var ns = api41.getOrders(0).filter(function (o) { return o.no === inclNoShip.no })[0];
eq('ถอด VAT จากยอด 471', ns.subtotal, 440.19);
eq('ไม่มีค่าส่งก็ไม่งอกค่าส่งขึ้นมา', ns.ship, 0);
eq('VAT ที่ถอดได้', ns.vatAmt, 30.81);
eq('ยอดสุทธิเท่ากับยอดที่ลูกค้าจ่ายพอดี', ns.net, 471);

/* ใบเดียวกันแต่ไม่บอกว่ารวม VAT ต้องถูกบวก 7% ทับตามปกติ — สองโหมดต้องต่างกันจริง */
var exclOrd = api41.createOrder(order({
  cust: 'ใบเดียวกันแบบบวก VAT', vat: true, vatMode: 'excl', discount: 0, ship: 50,
  items: [{ sku: 'SKU-141', qty: 5, price: 94.20 }]
}));
var eg = api41.getOrders(0).filter(function (o) { return o.no === exclOrd.no })[0];
eq('แบบบวก VAT ราคาไม่ถูกแตะ', eg.subtotal, 471);
truthy2('และยอดสุทธิสูงกว่าแบบถอด VAT จริง', eg.net > ig.net);

/* ไม่รับ VAT ต้องไม่ถอดอะไรเลย แม้จะส่ง vatMode: incl มาด้วย
   เพราะไม่มี VAT ให้ถอดตั้งแต่แรก ถ้าเผลอถอดจะกลายเป็นขายถูกลง 7% เงียบ ๆ */
var noVat = api41.createOrder(order({
  cust: 'ใบไม่มี VAT', vat: false, vatMode: 'incl', discount: 0, ship: 50,
  items: [{ sku: 'SKU-141', qty: 5, price: 94.20 }]
}));
var ng = api41.getOrders(0).filter(function (o) { return o.no === noVat.no })[0];
eq('ใบไม่มี VAT ราคาไม่ถูกถอด', ng.subtotal, 471);
eq('และไม่มี VAT', ng.vatAmt, 0);
eq('ค่าส่งไม่ถูกถอดด้วย', ng.ship, 50);

/* อาการที่ 1 — ยังเป็นสูตร แต่ข้างในมี #REF! (ตัวที่หลุดมาของจริง) */
H41.cell(DATA_ROW + 1, VAT_COL).f = "=IF($I7=\"รับ VAT\",ROUND($J7*#REF!,2),0)";
/* อาการที่ 2 — ถูกวางทับด้วยเลขนิ่ง 542.50 เท่ากันทุกแถว */
H41.cell(DATA_ROW + 1, NET_COL).f = null;
H41.cell(DATA_ROW + 1, NET_COL).v = 542.5;

var scanBefore = api41.scanCalc_('head');
eq('ตรวจเจอทั้งสองอาการ แยกชนิดถูก',
  [scanBefore.ref, scanBefore.flat, scanBefore.bad], [1, 1, 2]);
truthy2('มีแถวต้นแบบที่ยังดีให้ใช้', scanBefore.good === DATA_ROW);

var msg41 = api41.repairOrderSheets();
truthy2('รายงานบอกจำนวนที่ซ่อมและชนิดของอาการ',
  /ออเดอร์_หัวบิล: ซ่อม 2 ช่อง \(เหลือ 0\).*เลขนิ่ง 1 · #REF! 1/.test(msg41));

var tmplF = H41.cell(DATA_ROW, VAT_COL).f;
eq('ช่อง #REF! ได้สูตรจากแถวต้นแบบกลับมา', H41.cell(DATA_ROW + 1, VAT_COL).f, tmplF);
eq('ช่องที่เป็นเลขนิ่งได้สูตรกลับมาด้วย',
  H41.cell(DATA_ROW + 1, NET_COL).f, H41.cell(DATA_ROW, NET_COL).f);
eq('ซ่อมแล้วไม่เหลืออะไรเสีย', api41.scanCalc_('head').bad, 0);

console.log('\n   สั่งซ้ำต้องไม่มีอะไรให้ซ่อมอีก และห้ามแตะช่องที่คนกรอกเอง');
truthy2('สั่งซ้ำบอกว่าปกติดีอยู่แล้ว', /ออเดอร์_หัวบิล: ปกติดีอยู่แล้ว/.test(api41.repairOrderSheets()));
eq('ชื่อลูกค้าที่คนกรอกยังอยู่ครบ',
  H41.cell(DATA_ROW + 1, api41.SH.head.IN.cust).v, 'ใบที่สอง');

console.log('\n   เลขนิ่งที่วางเลยแถวที่มีสูตรลงไป ต้องฟ้อง แต่ห้ามลบให้เอง');
var lim41 = api41.formulaLimit_('head');
H41.cell(lim41 + 1, VAT_COL).v = 542.5;
H41.cell(lim41 + 2, VAT_COL).v = 542.5;
var msg41b = api41.repairOrderSheets();
truthy2('ฟ้องว่ามีเลขนิ่งค้างใต้แถวสุดท้าย พร้อมบอกช่วงแถว',
  new RegExp('มีเลขนิ่งค้างอยู่ใต้แถวสุดท้ายที่มีสูตร 2 ช่อง \\(แถว ' +
    (lim41 + 1) + '-' + (lim41 + 2) + '\\)').test(msg41b));
eq('ไม่ลบให้เอง ปล่อยไว้ให้เจ้าของร้านตัดสินใจ', H41.cell(lim41 + 1, VAT_COL).v, 542.5);

console.log('\n   ไม่มีต้นแบบให้ก๊อป ต้องบอกตรง ๆ ไม่ใช่เดาสูตรเอง');
var fx41b = FS.build();
var api41b = FS.load(fx41b, {});
api41b.setup();
api41b.createOrder(order({ cust: 'ใบเดียวที่มี' }));
var H41b = fx41b.sheets['ออเดอร์_หัวบิล'];
var lim41b = api41b.formulaLimit_('head');
for (var r41 = DATA_ROW; r41 <= lim41b; r41++) H41b.cell(r41, VAT_COL).f = '=#REF!';
truthy2('บอกว่าไม่มีต้นแบบ ต้องซ่อมด้วยมือ',
  /ออเดอร์_หัวบิล: เสีย \d+ ช่อง แต่ไม่มีแถวไหนสูตรครบเลย/.test(api41b.repairOrderSheets()));
eq('ไม่ไปเดาสูตรใส่ให้เอง', H41b.cell(DATA_ROW, VAT_COL).f, '=#REF!');


/* ====== 42. เขียนสูตร VAT คืน ตอนที่ไม่เหลือแถวต้นแบบให้ก๊อปแล้ว

   7 ก.ย. 69 รอบสาม: สูตร #REF! ถูกก๊อปไปทับทั้งคอลัมน์ M กับ N
   repairOrderSheets จึงช่วยไม่ได้ เพราะไม่เหลือแถวดีให้เป็นต้นแบบสักแถว
   ทางเดียวที่เหลือคือเขียนสูตรลงไปเอง ซึ่งปกติเป็นสิ่งที่ห้ามทำ
   จึงต้องกันไว้ให้แน่นที่สุด: แตะแค่สองคอลัมน์ และไม่ยอมทับของที่ยังดี */
console.log('\n42. เขียนสูตร VAT / ยอดสุทธิ คืนเมื่อไม่เหลือต้นแบบ');

var fx42 = FS.build();
var api42 = FS.load(fx42, {});
api42.setup();
api42.createOrder(order({ cust: 'ใบก่อนพัง' }));
var H42 = fx42.sheets['ออเดอร์_หัวบิล'];
var M42 = api42.SH.head.vatAmt, N42 = api42.SH.head.net;
var lim42 = api42.formulaLimit_('head');

console.log('\n   สูตรยังดีอยู่ ต้องไม่ยอมเขียนทับ');
truthy2('ปฏิเสธและบอกวิธียืนยัน',
  /ไม่มี #REF! เลยสักช่อง จึงไม่เขียนทับให้[\s\S]*writeVatFormulas\('เขียนทับ'\)/
    .test(api42.writeVatFormulas()));
eq('ไม่ได้แตะสูตรเดิมเลย', H42.cell(DATA_ROW, M42).f, '=headcalc');

console.log('\n   พังทั้งคอลัมน์แล้ว ต้องเขียนคืนให้');
for (var r42 = DATA_ROW; r42 <= lim42; r42++) {
  H42.cell(r42, M42).f = '=IF($I' + r42 + '="รับ VAT",ROUND($J' + r42 + '*#REF!,2),0)';
  H42.cell(r42, N42).f = '=$J' + r42 + '-$K' + r42 + '+$L' + r42 + '+#REF!';
}
var rows42 = lim42 - DATA_ROW + 1;
var msg42 = api42.writeVatFormulas();
truthy2('รายงานว่าซ่อม #REF! หมดแล้ว',
  new RegExp('#REF! ก่อนซ่อม ' + (rows42 * 2) + ' ช่อง → เหลือ 0 ช่อง').test(msg42));

/* สูตรที่เขียนต้องอ้างแถวของตัวเอง ไม่ใช่ลอกแถวแรกไปทั้งคอลัมน์ */
eq('แถว 6 อ้างแถว 6', H42.cell(DATA_ROW, M42).f,
  '=IF($A6="","",IF($I6="รับ VAT",ROUND(($J6-$K6+$L6)*ตั้งค่า!$B$8,2),0))');
/* ค่าส่งต้องอยู่ในฐานภาษีด้วย — ใบเสร็จที่ออกให้ลูกค้าคิดรวมค่าส่งมาตลอด
   ตัวเลขเก่าในชีทที่คิดจากยอดสินค้าอย่างเดียวคือตัวที่เพี้ยน ไม่ใช่ใบ */
truthy2('ฐานภาษีรวมค่าจัดส่ง', H42.cell(DATA_ROW, M42).f.indexOf('$J6-$K6+$L6') > -1);
eq('แถว 7 อ้างแถว 7', H42.cell(DATA_ROW + 1, N42).f,
  '=IF($A7="","",$J7-$K7+$L7+$M7)');
truthy2('อัตรา VAT อ่านจากชีท ตั้งค่า ไม่ฝัง 7% ไว้ในสูตร',
  H42.cell(lim42, M42).f.indexOf('ตั้งค่า!$B$8') > -1);

console.log('\n   แตะแค่สองคอลัมน์นี้ คอลัมน์อื่นห้ามขยับ');
eq('ยอดสินค้า (J) ยังเป็นสูตรเดิม', H42.cell(DATA_ROW, api42.SH.head.subtotal).f, '=headcalc');
eq('ชื่อลูกค้าที่คีย์ไว้ยังอยู่',
  H42.cell(DATA_ROW, api42.SH.head.IN.cust).v, 'ใบก่อนพัง');
eq('ไม่เขียนเลยแถวที่มีสูตร', H42.cell(lim42 + 1, M42).f, null);

console.log('\n   ต้องลงบันทึกไว้ว่าใครสั่งและซ่อมอะไร');
var logRows42 = rowsWith(fx42.sheets['Log'], api42.SH.log.IN.type);
truthy2('มีแถวบันทึกการซ่อมสูตร', logRows42.some(function (r) {
  return String(fx42.sheets['Log'].cell(r, api42.SH.log.IN.field).v).indexOf('VAT') > -1;
}));


/* ====== 43. รับของเข้าสต๊อก — ต้องลงสองชีทพร้อมกันเสมอ

   7 ก.ย. 69 คีย์ออเดอร์ IPA ไม่ได้ เพราะในล็อตเหลือ 0 ทั้งที่ของมาถึงร้านแล้ว
   ตอนนั้นการรับของต้องเปิดชีทลงเอง 2 ที่ (รับเข้า + ล็อตสินค้า)
   ลืมอันใดอันหนึ่งคือพังเงียบ ๆ ทั้งคู่:
     ลงแต่ล็อต    → ยอดคงเหลือเป็นศูนย์
     ลงแต่รับเข้า → ขายไม่ได้เพราะ FEFO ไม่มีล็อตให้ตัด                     */
console.log('\n43. รับของเข้าสต๊อก');

function recvPayload(extra) {
  var o = {
    clientKey: 'rk-' + Math.random(), sku: 'CHEM-001', qty: 10, cost: 800,
    date: '2026-09-07', type: 'ซื้อเข้า', doc: 'PO-26-005', ref: 'ร้านเคมีภัณฑ์',
    note: '', staff: 'AEY', lotNo: 'L-กันยา', exp: '2027-09-07'
  };
  for (var k in (extra || {})) o[k] = extra[k];
  return o;
}

var fx43 = FS.build({ lots: [{ sku: 'CHEM-001', lotNo: 'L-เดิม', exp: EXP_SOON, recv: '2026-08-01', qty: 3 }] });
var api43 = FS.load(fx43, {});
api43.setup();

var R43 = fx43.sheets['รับเข้า'], L43 = fx43.sheets['ล็อตสินค้า'];
var got43 = api43.receiveStock(recvPayload());

truthy2('บันทึกสำเร็จ', got43.ok === true);
var rRow = rowsWith(R43, api43.SH.recv.IN.sku).slice(-1)[0];
eq('ลงชีท รับเข้า ครบทุกช่อง',
  [R43.cell(rRow, api43.SH.recv.IN.sku).v, R43.cell(rRow, api43.SH.recv.IN.qty).v,
   R43.cell(rRow, api43.SH.recv.IN.cost).v, R43.cell(rRow, api43.SH.recv.IN.type).v,
   R43.cell(rRow, api43.SH.recv.IN.doc).v, R43.cell(rRow, api43.SH.recv.IN.staff).v],
  ['CHEM-001', 10, 800, 'ซื้อเข้า', 'PO-26-005', 'AEY']);

var lRows = rowsWith(L43, api43.SH.lot.IN.lotNo);
var lRow = lRows.slice(-1)[0];
eq('ลงชีท ล็อตสินค้า ให้ด้วยในครั้งเดียว',
  [L43.cell(lRow, api43.SH.lot.IN.sku).v, L43.cell(lRow, api43.SH.lot.IN.lotNo).v,
   L43.cell(lRow, api43.SH.lot.IN.qty).v],
  ['CHEM-001', 'L-กันยา', 10]);
eq('จำนวนสองชีทมาจากเลขเดียวกัน ไม่มีทางกรอกไม่ตรง',
  R43.cell(rRow, api43.SH.recv.IN.qty).v, L43.cell(lRow, api43.SH.lot.IN.qty).v);
eq('ยอดในล็อตรวมเพิ่มขึ้นจริง (3 เดิม + 10 ใหม่)', got43.lotRemain, 13);

console.log('\n   ขายของที่เพิ่งรับเข้าได้ทันที ไม่ต้องรออะไร');
var made43 = api43.createOrder(order({
  cust: 'ลูกค้าหลังรับของ', items: [{ sku: 'CHEM-001', qty: 12, price: 1200 }]
}));
truthy2('คีย์ออเดอร์ 12 ชิ้นผ่าน (ก่อนรับของมีแค่ 3)', !!made43.no);

console.log('\n   กดซ้ำ / เน็ตหลุดแล้วยิงใหม่ ต้องไม่ได้ของสองก้อน');
var key43 = 'rk-กันซ้ำ';
var a43 = api43.receiveStock(recvPayload({ clientKey: key43, lotNo: 'L-ซ้ำ' }));
var b43 = api43.receiveStock(recvPayload({ clientKey: key43, lotNo: 'L-ซ้ำ' }));
eq('ยิงซ้ำได้คำตอบเดิม ไม่เขียนเพิ่ม', [a43.recvRow, a43.lotRow], [b43.recvRow, b43.lotRow]);
eq('มีล็อต L-ซ้ำ อยู่ใบเดียว', rowsWith(L43, api43.SH.lot.IN.lotNo).filter(function (r) {
  return L43.cell(r, api43.SH.lot.IN.lotNo).v === 'L-ซ้ำ';
}).length, 1);

console.log('\n   ของที่คุมล็อตอยู่แล้ว ห้ามรับเข้าโดยไม่ใส่เลขล็อต');
throws('ไม่ใส่ล็อตต้องไม่ยอม',
  function () { api43.receiveStock(recvPayload({ lotNo: '' })); }, 'เป็นสินค้าที่คุมล็อต');
throws('เลขล็อตซ้ำต้องไม่ยอม',
  function () { api43.receiveStock(recvPayload({ lotNo: 'L-เดิม' })); }, 'มีอยู่แล้วในชีท');
throws('จำนวนติดลบต้องไม่ยอม',
  function () { api43.receiveStock(recvPayload({ qty: -5, lotNo: 'L-ลบ' })); }, 'ต้องมากกว่า 0');
throws('รหัสสินค้าที่ไม่มีในฐานต้องไม่ยอม',
  function () { api43.receiveStock(recvPayload({ sku: 'SKU-ไม่มีจริง', lotNo: 'L-x' })); }, 'ไม่มีรหัส');
throws('ประเภทรับเข้าที่ไม่มีในชีท ตั้งค่า ต้องไม่ยอม',
  function () { api43.receiveStock(recvPayload({ type: 'ยกเมฆ', lotNo: 'L-y' })); }, 'ไม่มีในตัวเลือก');
throws('ไม่มี clientKey ต้องไม่ยอมบันทึก',
  function () { api43.receiveStock(recvPayload({ clientKey: '', lotNo: 'L-z' })); }, 'clientKey');

console.log('\n   ที่ปฏิเสธไปทั้งหมด ต้องไม่ทิ้งแถวค้างไว้ในชีทเลยสักแถว');
eq('ไม่มีล็อตของใบที่ถูกปฏิเสธ', rowsWith(L43, api43.SH.lot.IN.lotNo).filter(function (r) {
  return /^L-(ลบ|x|y|z)$/.test(String(L43.cell(r, api43.SH.lot.IN.lotNo).v));
}).length, 0);

console.log('\n   ของที่ไม่เคยคุมล็อต รับเข้าโดยไม่ใส่ล็อตได้');
var plain43 = api43.receiveStock(recvPayload({ sku: 'SKU-141', qty: 25, cost: 35, lotNo: '', exp: '' }));
truthy2('ผ่าน และบอกว่าไม่ได้ลงล็อต', plain43.ok && !plain43.lotNo && plain43.lotRemain === null);

console.log('\n   ต้องลงบันทึกว่าใครรับของเข้า');
truthy2('มีแถวรับของเข้าใน Log', rowsWith(fx43.sheets['Log'], api43.SH.log.IN.type).some(function (r) {
  return String(fx43.sheets['Log'].cell(r, api43.SH.log.IN.type).v) === 'รับของเข้า';
}));

/* ------------------------------------ 43ข. ของที่เพิ่งซื้อเข้ามา ยังไม่มีในฐานสินค้า

   ของจริง: เจ้าของร้านสั่งของล็อตใหม่เข้ามา แล้วในดรอปดาวน์ไม่มีตัวนั้น
   เพราะยังไม่เคยขาย ก่อนหน้านี้ต้องไปเปิดชีท ฐานสินค้า พิมพ์แถวเองก่อน
   แล้วค่อยกลับมารับเข้า — ขั้นตอนที่คนข้ามแล้วของหายเข้าระบบไม่ได้

   ด่านที่สำคัญที่สุดของหมวดนี้คือ "ห้ามไปทับแถวเดิม" เพราะช่องต้นทุนกับราคา
   ใน ฐานสินค้า ถูกสูตรของ ออเดอร์_รายการ ดึงไปคิดกำไรของทุกใบที่ใช้รหัสนั้น */
console.log('\n43ข. พิมพ์ชื่อกับรหัสสินค้าใหม่ตอนรับของเข้า');

var P43 = fx43.sheets['ฐานสินค้า'];
function skuRows43() { return rowsWith(P43, api43.SH.prod.IN.sku) }
var before43 = skuRows43().length;

var new43 = api43.receiveStock(recvPayload({
  sku: '', lotNo: '', exp: '',
  newProd: { sku: 'AB-900', name: 'จารบีทนความร้อน 1kg', group: 'เคมีภัณฑ์',
             unit: 'กระปุก', price: 450 },
  qty: 6, cost: 300
}));
truthy2('บันทึกผ่าน', new43.ok === true);
eq('ได้รหัสตามที่พิมพ์', new43.newProd.sku, 'AB-900');
eq('ฐานสินค้าเพิ่มมาหนึ่งแถว ไม่ใช่ทับของเดิม', skuRows43().length, before43 + 1);

var nRow43 = new43.newProd.row;
eq('เขียนครบทุกช่องที่ต้องมี',
  [P43.cell(nRow43, api43.SH.prod.IN.sku).v, P43.cell(nRow43, api43.SH.prod.IN.name).v,
   P43.cell(nRow43, api43.SH.prod.IN.group).v, P43.cell(nRow43, api43.SH.prod.IN.unit).v,
   P43.cell(nRow43, api43.SH.prod.IN.price).v, P43.cell(nRow43, api43.SH.prod.IN.perPack).v],
  ['AB-900', 'จารบีทนความร้อน 1kg', 'เคมีภัณฑ์', 'กระปุก', 450, 1]);
eq('ต้นทุนในฐานสินค้าใช้ต้นทุนของก้อนที่รับเข้ามานี่แหละ',
   P43.cell(nRow43, api43.SH.prod.IN.cost).v, 300);
/* ของก้อนนี้เข้าทางแถว รับเข้า ถ้าใส่ยอดยกมาด้วยจะถูกนับสองรอบ */
eq('ยอดยกมาเป็นศูนย์ ไม่นับของก้อนเดียวกันสองรอบ',
   P43.cell(nRow43, api43.SH.prod.IN.opening).v, 0);
/* เจ้าของร้านสั่งไว้ว่า "ลูกค้าดูแค่สินค้าที่อยากให้เห็นเท่านั้น"
   ของที่เพิ่งรับเข้ายังไม่มีรูป ยังไม่ได้ตั้งราคาจริง ไม่ควรโผล่หน้าร้านเอง */
eq('ไม่ขึ้นหน้าร้านให้เอง', P43.cell(nRow43, api43.SH.prod.IN.web).v, 'ไม่');
eq('และบอกหน้าจอไปด้วยว่ายังไม่ขึ้นหน้าร้าน', new43.newProd.onWeb, false);

var rNew43 = rowsWith(R43, api43.SH.recv.IN.sku).slice(-1)[0];
eq('แถวรับเข้าอ้างรหัสใหม่ถูกต้อง',
  [R43.cell(rNew43, api43.SH.recv.IN.sku).v, R43.cell(rNew43, api43.SH.recv.IN.qty).v],
  ['AB-900', 6]);

console.log('\n   ขายตัวที่เพิ่งสร้างได้ทันที ไม่ต้องรอเปิดชีทไปเพิ่มเอง');
truthy2('คีย์ออเดอร์ของรหัสใหม่ผ่าน', !!api43.createOrder(order({
  cust: 'ลูกค้าของใหม่', items: [{ sku: 'AB-900', qty: 2, price: 450 }]
})).no);

console.log('\n   เว้นรหัสว่าง ระบบตั้งให้เอง — ต้องเดินตามชุดของหมวดนั้น');
/* เจ้าของร้านสั่งว่าของ TOOLING กับเคมีอยากให้เรียงติดกัน ซึ่งชีทก็ทำแบบนั้นอยู่
   เครื่องมือใช้ SKU-nnn เคมีใช้ CHEM-nnn ถ้าตั้ง SKU-nnn ให้ทุกตัวไม่ว่าหมวดไหน
   เคมีตัวใหม่จะไปแทรกกลางกองเครื่องมือ แล้วเรียงตามรหัสในชีทก็หาไม่เจอ */
var series43 = [
  { sku: 'SKU-141', group: 'TOOLING' }, { sku: 'SKU-143', group: 'TOOLING' },
  { sku: 'SKU-148', group: 'TOOLING' },
  { sku: 'CHEM-001', group: 'เคมีภัณฑ์' }, { sku: 'CHEM-007', group: 'เคมีภัณฑ์' },
  { sku: 'AB-900', group: 'จารบีและน้ำมัน' }
];
eq('หมวดเครื่องมือ ต่อจาก SKU-148', api43.nextSkuForGroup_(series43, 'TOOLING'), 'SKU-149');
eq('หมวดเคมี ต่อจาก CHEM-007 ไม่ใช่ SKU-149',
   api43.nextSkuForGroup_(series43, 'เคมีภัณฑ์'), 'CHEM-008');
eq('พิมพ์หมวดตัวเล็กตัวใหญ่ไม่ตรงกัน ก็ยังรู้ว่าหมวดเดียวกัน',
   api43.nextSkuForGroup_(series43, 'tooling'), 'SKU-149');
eq('หมวดที่ใช้หัวรหัสของตัวเอง ก็เดินตามหัวนั้น',
   api43.nextSkuForGroup_(series43, 'จารบีและน้ำมัน'), 'AB-901');
/* หมวดใหม่ที่ยังไม่มีของสักตัว ไม่มีอะไรให้เรียนรู้ ใช้ชุดกลางไปก่อน */
eq('หมวดใหม่ที่ยังไม่มีของ ใช้ชุดกลาง SKU-nnn',
   api43.nextSkuForGroup_(series43, 'หมวดที่เพิ่งตั้ง'), 'SKU-149');
eq('ไม่ระบุหมวด ก็ใช้ชุดกลาง', api43.nextSkuForGroup_(series43, ''), 'SKU-149');
/* เลขต้องนับต่อจากทั้งชีทที่ใช้หัวเดียวกัน ไม่ใช่นับแค่ในหมวด
   หัวเดียวกันข้ามหมวดได้ ถ้านับแค่ในหมวดจะได้รหัสชนของเดิม */
eq('หัวเดียวกันอยู่คนละหมวด ต้องไม่ตั้งรหัสชนกัน',
   api43.nextSkuForGroup_(series43.concat([{ sku: 'CHEM-020', group: 'น้ำยาล้าง' }]),
     'เคมีภัณฑ์'), 'CHEM-021');
/* รหัสที่เติมศูนย์หน้าไว้กี่หลัก ต้องรักษาความกว้างเดิม ไม่งั้นเรียงในชีทสลับ */
eq('รักษาจำนวนหลักตามของเดิม',
   api43.nextSkuForGroup_([{ sku: 'CH-0009', group: 'ก' }], 'ก'), 'CH-0010');

console.log('\n   เว้นรหัสว่าง ระบบตั้งให้เอง');
var auto43 = api43.receiveStock(recvPayload({
  sku: '', lotNo: '', exp: '',
  newProd: { name: 'ผ้าเช็ดอเนกประสงค์ แพ็ค 50' }, qty: 4, cost: 90
}));
truthy2('ได้รหัสแบบ SKU-nnn มาให้', /^SKU-\d{3,}$/.test(auto43.newProd.sku));
eq('หมวดตั้งต้นหาเจอง่ายตอนไล่จัดหมวดทีหลัง', auto43.newProd.group, 'ยังไม่จัดหมวด');
eq('รหัสที่ตั้งให้ต้องไม่ชนของเดิม', skuRows43().filter(function (r) {
  return String(P43.cell(r, api43.SH.prod.IN.sku).v) === auto43.newProd.sku;
}).length, 1);

console.log('\n   รหัสซ้ำของเดิม = ห้ามเด็ดขาด ไม่มีทางให้ยืนยันทับ');
/* ทับรหัสเดิม = เขียนทับต้นทุนกับราคาของสินค้าที่ขายไปแล้ว
   กำไรของออเดอร์ที่ปิดไปแล้วจะเปลี่ยนตามทันทีโดยไม่มีอะไรฟ้อง */
var costWas43 = P43.cell(nRow43, api43.SH.prod.IN.cost).v;
throws('รหัสซ้ำต้องไม่ยอม', function () {
  api43.receiveStock(recvPayload({ sku: '', lotNo: '', exp: '',
    newProd: { sku: 'AB-900', name: 'ของคนละตัวแต่รหัสชน', price: 9999, sure: 1 } }));
}, 'มีอยู่แล้วในชีท');
eq('แถวเดิมต้องไม่ถูกแตะแม้แต่ช่องเดียว',
   [P43.cell(nRow43, api43.SH.prod.IN.cost).v, P43.cell(nRow43, api43.SH.prod.IN.price).v],
   [costWas43, 450]);
throws('ติ๊กยืนยันมาก็ยังทับไม่ได้อยู่ดี', function () {
  api43.receiveStock(recvPayload({ sku: '', lotNo: '', exp: '',
    newProd: { sku: 'ab-900', name: 'พิมพ์ตัวเล็กก็คือรหัสเดียวกัน', sure: 1 } }));
}, 'มีอยู่แล้วในชีท');

console.log('\n   ชื่อซ้ำ = เตือน ไม่ห้าม แต่ต้องกดยืนยันก่อน');
/* เผลอสร้างซ้ำ = สต๊อกของตัวเดียวกันแตกเป็นสองแถว ยอดไม่มีวันตรงอีกเลย
   แต่ของคนละขนาดชื่อเหมือนกันก็มีจริง คนหน้าจอเป็นคนตัดสิน ไม่ใช่โค้ด */
throws('ชื่อซ้ำครั้งแรกต้องเตือนก่อน', function () {
  api43.receiveStock(recvPayload({ sku: '', lotNo: '', exp: '',
    newProd: { sku: 'AB-901', name: 'จารบีทนความร้อน 1kg' } }));
}, 'DUP_NAME|');
eq('เตือนแล้วต้องไม่มีแถวใหม่หลุดลงชีท', skuRows43().filter(function (r) {
  return String(P43.cell(r, api43.SH.prod.IN.sku).v) === 'AB-901';
}).length, 0);
var sure43 = api43.receiveStock(recvPayload({ sku: '', lotNo: '', exp: '',
  newProd: { sku: 'AB-901', name: 'จารบีทนความร้อน 1kg', sure: 1 }, qty: 2, cost: 310 }));
eq('กดยืนยันแล้วสร้างได้', sure43.newProd.sku, 'AB-901');

console.log('\n   ติ๊กให้ขึ้นหน้าร้านได้ ถ้าตั้งใจ');
var web43 = api43.receiveStock(recvPayload({ sku: '', lotNo: '', exp: '',
  newProd: { sku: 'AB-902', name: 'น้ำยาล้างคราบ 5L', price: 590, web: 1 }, qty: 3, cost: 380 }));
eq('ช่องขายบนเว็บว่างไว้ = ลูกค้าเห็น',
   String(P43.cell(web43.newProd.row, api43.SH.prod.IN.web).v || ''), '');
eq('และบอกหน้าจอว่าขึ้นหน้าร้านแล้ว', web43.newProd.onWeb, true);

console.log('\n   ชื่อสั้นเกินไป ไม่รับ');
throws('ชื่อว่างต้องไม่ยอม', function () {
  api43.receiveStock(recvPayload({ sku: '', lotNo: '', exp: '', newProd: { sku: 'AB-903' } }));
}, 'ใส่ชื่อสินค้าใหม่');
eq('และไม่ทิ้งแถวค้างไว้', skuRows43().filter(function (r) {
  return String(P43.cell(r, api43.SH.prod.IN.sku).v) === 'AB-903';
}).length, 0);

console.log('\n   สินค้าใหม่ที่คุมล็อต ลงล็อตให้พร้อมกันในครั้งเดียว');
var lot43 = api43.receiveStock(recvPayload({
  sku: '', newProd: { sku: 'AB-904', name: 'ไอโซโพรพิล 5L' },
  qty: 8, cost: 700, lotNo: 'L-ใหม่เอี่ยม', exp: '2028-01-31'
}));
eq('ได้ล็อตมาด้วย', lot43.lotNo, 'L-ใหม่เอี่ยม');
eq('ยอดในล็อตตรงกับที่รับเข้า', lot43.lotRemain, 8);

console.log('\n   ลง Log ไว้ว่าใครเพิ่มสินค้าตัวไหน');
truthy2('มีแถว "เพิ่มสินค้าใหม่" ใน Log',
  rowsWith(fx43.sheets['Log'], api43.SH.log.IN.type).some(function (r) {
    return String(fx43.sheets['Log'].cell(r, api43.SH.log.IN.type).v) === 'เพิ่มสินค้าใหม่';
  }));

console.log('\n   ไม่มีสูตรถูกเขียนทับเลยตลอดหมวดนี้');
var over43 = [];
for (var nm43 in fx43.sheets) over43 = over43.concat(fx43.sheets[nm43].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over43, []);


/* ====== 44. นำเข้าออเดอร์จาก Shopee — ขั้นตรวจก่อนนำเข้า

   ตัวตรวจนี้ตั้งใจให้ "อ่านอย่างเดียว" การบันทึกจริงยังใช้ createOrder ตัวเดิม
   ที่ผ่านการตัดล็อต FEFO · ถอยกลับตอนล้ม · กันบันทึกซ้ำ มาแล้วทั้งหมด
   ของใหม่จึงมีแค่จับคู่สินค้ากับดูว่าเคยนำเข้าหรือยัง ซึ่งพลาดแล้วไม่ทำข้อมูลเสีย */
console.log('\n44. ตรวจออเดอร์ Shopee ก่อนนำเข้า');

var fx44 = FS.build();
var api44 = FS.load(fx44, {});
api44.setup();

var P141 = 'End Mill Corn cut 2F 3.0*15*3.175*38L (1pcs)';
var pre44 = api44.shopeeMatch([
  { sn: '2609ABCDEF', date: '2026-09-08', cust: 'ลูกค้าช้อปปี้', tel: '0812345678',
    addr: '1/2 ถ.ทดสอบ', carrier: 'Shopee Express', track: 'SPX123', ship: 0,
    lines: [{ sku: 'SKU-141', name: 'อะไรก็ได้', qty: 2, price: 110 }] },
  /* จับด้วยชื่อล้วน — ของจริงคอลัมน์ SKU ของ Shopee มักว่าง */
  { sn: '2609GHIJKL', date: '2026-09-08', cust: 'ลูกค้าที่สอง', tel: '0898888888',
    addr: '3/4 ถ.ทดสอบ', ship: 0,
    lines: [{ sku: '', name: P141, qty: 1, price: '' }] },
  /* ชื่อไม่มีในฐาน ต้องบอกตรง ๆ ไม่เดาให้ */
  { sn: '2609MNOPQR', date: '2026-09-08', cust: 'ลูกค้าที่สาม', ship: 0,
    lines: [{ sku: '', name: 'ของที่ร้านไม่เคยขาย', qty: 1, price: 50 }] }
]);

eq('ตรวจครบทุกใบ', pre44.orders.length, 3);
eq('จับด้วยรหัสได้', [pre44.orders[0].items[0].sku, pre44.orders[0].ok], ['SKU-141', true]);
eq('คิดยอดสินค้าจากราคาที่ Shopee ส่งมา', pre44.orders[0].subtotal, 220);
eq('จับด้วยชื่อล้วนได้ตอนคอลัมน์รหัสว่าง', pre44.orders[1].items[0].sku, 'SKU-141');
eq('ราคาว่าง = ใช้ราคาในฐานสินค้า', pre44.orders[1].subtotal, 129);
eq('ของที่ไม่มีในฐาน ต้องไม่ผ่าน', pre44.orders[2].ok, false);
truthy2('และบอกชื่อที่จับไม่ได้มาตรง ๆ',
  /จับคู่สินค้าไม่ได้: "ของที่ร้านไม่เคยขาย"/.test(pre44.orders[2].issues.join(' ')));

console.log('\n   ตรวจแล้วต้องไม่มีอะไรถูกเขียนลงชีทเลย');
eq('ยังไม่มีออเดอร์ในชีทสักใบ',
  rowsWith(fx44.sheets['ออเดอร์_หัวบิล'], api44.SH.head.IN.no).length, 0);

console.log('\n   นำเข้าจริงด้วย createOrder ตัวเดิม แล้วต้องรู้ว่าเคยนำเข้าไปแล้ว');
var o44 = pre44.orders[0];
var made44 = api44.createOrder({
  clientKey: 'sp-' + o44.sn, date: o44.date, channel: 'Shopee', cust: o44.cust,
  tel: o44.tel, addr: o44.addr, carrier: 'Flash Express', track: o44.track,
  vat: false, discount: 0, ship: 0, status: 'ชำระแล้ว',
  note: 'Shopee ' + o44.sn,
  items: [{ sku: 'SKU-141', qty: 2, price: 110 }]
});
truthy2('บันทึกผ่าน', !!made44.no);

var pre44b = api44.shopeeMatch([
  { sn: '2609ABCDEF', cust: 'ลูกค้าช้อปปี้', ship: 0,
    lines: [{ sku: 'SKU-141', name: '', qty: 2, price: 110 }] }
]);
eq('ใบเดิมถูกตีตราว่านำเข้าไปแล้ว',
  [pre44b.orders[0].already, pre44b.orders[0].existingNo, pre44b.already],
  [true, made44.no, 1]);
eq('และไม่ให้นำเข้าซ้ำ', pre44b.orders[0].ok, false);

console.log('\n   ยิง createOrder ซ้ำด้วยคีย์เดิม ต้องได้ใบเดิม ไม่ใช่ใบใหม่');
var again44 = api44.createOrder({
  clientKey: 'sp-2609ABCDEF', date: o44.date, channel: 'Shopee', cust: o44.cust,
  tel: o44.tel, addr: o44.addr, carrier: 'Flash Express', vat: false,
  discount: 0, ship: 0, status: 'ชำระแล้ว', note: 'Shopee 2609ABCDEF',
  items: [{ sku: 'SKU-141', qty: 2, price: 110 }]
});
eq('ได้เลขใบเดิม', [again44.no, again44.duplicate], [made44.no, true]);
eq('มีออเดอร์ในชีทใบเดียว',
  rowsWith(fx44.sheets['ออเดอร์_หัวบิล'], api44.SH.head.IN.no).length, 1);

console.log('\n   ใบที่ไม่มีหมายเลข Shopee ต้องไม่ยอม เพราะกันซ้ำไม่ได้');
var pre44c = api44.shopeeMatch([
  { sn: '', cust: 'ไม่มีเลขที่', ship: 0, lines: [{ sku: 'SKU-141', qty: 1, price: 1 }] }
]);
truthy2('บอกว่ากันนำเข้าซ้ำไม่ได้',
  /ไม่มีหมายเลขคำสั่งซื้อของ Shopee/.test(pre44c.orders[0].issues.join(' ')));
eq('และไม่ผ่าน', pre44c.orders[0].ok, false);

/* ====================================== 45. ช่องขนส่งเว้นว่างได้ */
console.log('\n45. ออเดอร์ที่ไม่ระบุขนส่ง — ต้องเว้นช่องไว้ ไม่ใช่เดาเป็นตัวแรกในรายการ');
var fx45 = FS.build();
var api45 = FS.load(fx45, {});
api45.setup();
var head45 = fx45.sheets['ออเดอร์_หัวบิล'];
var G = api45.SH.head.IN.carrier;

var no45 = api45.createOrder(order({ clientKey: 'k45', carrier: '' })).no;
var row45 = api45.findOrderRow_(no45).row;
eq('ช่องขนส่งในชีทว่างจริง ๆ', head45.cell(row45, G).v, '');
eq('หน้าออเดอร์ก็เห็นเป็นค่าว่าง',
  api45.getOrders(40).filter(function (o) { return o.no === no45 })[0].carrier, '');

console.log('\n   ระบุมาแล้วยังต้องตรวจเหมือนเดิม ไม่ใช่ปล่อยผ่านทุกค่า');
var no45b = api45.createOrder(order({ clientKey: 'k45b', carrier: 'Kerry Express' })).no;
eq('ค่าที่ถูกต้องลงชีทตามเดิม',
  head45.cell(api45.findOrderRow_(no45b).row, G).v, 'Kerry Express');
throws('ขนส่งที่ไม่มีในรายการยังไม่ผ่าน',
  function () { api45.createOrder(order({ clientKey: 'k45c', carrier: 'ขนส่งลุงสมชาย' })) },
  'ไม่มีในตัวเลือก');

console.log('\n   setup เติมขนส่งของ Shopee ให้ในชีท ตั้งค่า');
var cfg45 = fx45.sheets['ตั้งค่า'];
var carr45 = api45.cfgLists_().carrier;
truthy2('มี Shopee Xpress (SPX)', carr45.indexOf('Shopee Xpress (SPX)') > -1);
truthy2('มี J&T Express', carr45.indexOf('J&T Express') > -1);
truthy2('ของเดิมยังอยู่ครบ ไม่ถูกทับ',
  carr45.indexOf('Flash Express') > -1 && carr45.indexOf('รับเองที่ร้าน') > -1);
var before45 = carr45.length;
api45.setup();
eq('สั่ง setup ซ้ำไม่เติมซ้ำ', api45.cfgLists_().carrier.length, before45);

console.log('\n   ลูกค้าเปลี่ยนใจขอส่งด่วน — เปลี่ยนขนส่งของใบที่คีย์ไปแล้ว');
var G45 = api45.SH.head.IN;
var row45c = api45.findOrderRow_(no45b).row;
api45.setTracking(no45b, 'TH123456', null, null);
eq('ใส่เลขพัสดุอย่างเดียว ขนส่งไม่ขยับ',
  [head45.cell(row45c, G45.track).v, head45.cell(row45c, G45.carrier).v],
  ['TH123456', 'Kerry Express']);

var r45d = api45.setTracking(no45b, '', null, 'ส่งด่วน (ไรเดอร์)');
eq('เปลี่ยนขนส่งพร้อมล้างเลขพัสดุเดิมของเจ้าเก่า',
  [head45.cell(row45c, G45.carrier).v, head45.cell(row45c, G45.track).v],
  ['ส่งด่วน (ไรเดอร์)', '']);
eq('คืนค่าที่ลงจริงกลับมาให้หน้าจอ', [r45d.carrier, r45d.track], ['ส่งด่วน (ไรเดอร์)', '']);
truthy2('ลง Log ว่าเปลี่ยนขนส่งจากอะไรเป็นอะไร', (function () {
  var log = fx45.sheets['Log'];
  for (var r = DATA_ROW; r <= log.getMaxRows(); r++) {
    if (String(log.cell(r, 4).v || '') === 'เปลี่ยนขนส่ง' &&
        String(log.cell(r, 8).v || '') === 'Kerry Express' &&
        String(log.cell(r, 9).v || '') === 'ส่งด่วน (ไรเดอร์)') return true;
  }
  return false;
})());

api45.setTracking(no45b, null, null, '');
eq('ตั้งเป็นไม่ระบุขนส่งก็ได้ (ออเดอร์ที่แพลตฟอร์มส่งเอง)',
  head45.cell(row45c, G45.carrier).v, '');
throws('ขนส่งที่ไม่มีในรายการยังไม่ผ่านเหมือนเดิม',
  function () { api45.setTracking(no45b, null, null, 'ขนส่งลุงสมชาย') }, 'ไม่มีในตัวเลือก');

console.log('\n   ไม่มีสูตรถูกเขียนทับเลยตลอดหมวดนี้');
var over44 = [];
for (var nm45 in fx45.sheets) over44 = over44.concat(fx45.sheets[nm45].overwrittenFormulas);
for (var nm44 in fx44.sheets) over44 = over44.concat(fx44.sheets[nm44].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over44, []);

/* ==================================== 46. ปิดยอดวัน — getDayReport

   หน้าปิดยอดวันถามชีทด้วยวันที่ตรง ๆ ไม่ได้คิดจากใบล่าสุดที่จอโหลดไว้
   สิ่งที่ต้องพิสูจน์คือ "ครบทุกใบของวันนั้น" และ "ใบที่ยกเลิกไม่เข้าไปปนในยอด" */
console.log('\n46. ปิดยอดวัน (getDayReport)');
var fx46 = FS.build();
var api46 = FS.load(fx46);
api46.setup();

function ord46(date, status, qty, chan) {
  return order({
    date: date, status: status, channel: chan || 'หน้าร้าน', ship: 0,
    items: [{ sku: 'SKU-141', qty: qty, price: 100 }]
  });
}
api46.createOrder(ord46('2026-09-09', 'ชำระแล้ว', 2, 'Shopee'));
api46.createOrder(ord46('2026-09-09', 'รอชำระ', 3, 'หน้าร้าน'));
api46.createOrder(ord46('2026-09-09', 'ยกเลิก', 9, 'หน้าร้าน'));
api46.createOrder(ord46('2026-09-08', 'ชำระแล้ว', 1, 'หน้าร้าน'));
api46.createOrder(ord46('2026-08-20', 'ชำระแล้ว', 7, 'หน้าร้าน'));

var rep46 = api46.getDayReport('2026-09-09', 7);
eq('คืนวันที่ที่ถามกลับมาด้วย', rep46.date, '2026-09-09');
eq('ได้ทุกใบของวันนั้น รวมใบที่ยกเลิก (ให้หน้าจอบอกได้ว่ามีกี่ใบ)', rep46.orders.length, 3);
eq('ใบของวันอื่นไม่ติดมา',
  rep46.orders.filter(function (o) { return o.date !== '2026-09-09' }).length, 0);
eq('ใบแรกของวันขึ้นก่อน ไม่ใช่ย้อนจากใบล่าสุด',
  rep46.orders.map(function (o) { return o.no }),
  rep46.orders.map(function (o) { return o.no }).slice().sort());
eq('รายการสินค้าติดมาด้วย เพื่อให้นับจำนวนชิ้นได้',
  rep46.orders[0].items.length > 0, true);

eq('แถบย้อนหลังยาว 7 วันเสมอ แม้วันที่ไม่มีออเดอร์', rep46.trend.length, 7);
eq('เรียงจากเก่าไปใหม่ วันสุดท้ายคือวันที่ถาม',
  [rep46.trend[0].date, rep46.trend[6].date], ['2026-09-03', '2026-09-09']);
eq('วันที่ถาม นับเฉพาะใบที่ไม่ยกเลิก', rep46.trend[6].n, 2);
eq('เมื่อวานนับแยกของมันเอง', rep46.trend[5].n, 1);
eq('วันที่ไม่มีออเดอร์เป็นศูนย์ ไม่ใช่หายไปจากแถบ',
  [rep46.trend[0].n, rep46.trend[0].net], [0, 0]);
eq('ใบที่ยกเลิกไม่เข้าไปปนในยอดของวัน', rep46.trend[6].net, 500);
eq('ยอดของวันที่ถาม เท่ากับผลรวมใบที่ไม่ยกเลิก',
  rep46.trend[6].net,
  rep46.orders.filter(function (o) { return o.status !== 'ยกเลิก' })
    .reduce(function (a, o) { return a + Number(o.net || 0) }, 0));
eq('ออเดอร์เดือนก่อนไม่หลุดเข้ามาในแถบ 7 วัน',
  rep46.trend.reduce(function (a, d) { return a + d.n }, 0), 3);

var rep46b = api46.getDayReport('2026-08-20', 7);
eq('ย้อนไปวันไกล ๆ ก็ยังได้ใบของวันนั้นครบ', rep46b.orders.length, 1);
eq('ย้อนไปวันไกล ๆ ยอดยังถูก', rep46b.trend[6].net, 700);

var rep46c = api46.getDayReport('2026-09-10');
eq('วันที่ไม่มีออเดอร์เลย ต้องได้ศูนย์ ไม่ใช่ error', rep46c.orders.length, 0);
eq('ไม่ส่ง days มา ให้ถือว่า 7 วัน', rep46c.trend.length, 7);

throws('วันที่มั่ว ๆ ต้องถูกปฏิเสธ ไม่ใช่ตอบยอดเปล่า ๆ กลับไป',
  function () { api46.getDayReport('เมื่อวาน') }, 'วันที่ไม่ถูกต้อง');
throws('ไม่ส่งวันที่มาเลยก็ต้องถูกปฏิเสธ',
  function () { api46.getDayReport('') }, 'วันที่ไม่ถูกต้อง');
throws('คนนอกบริษัทดูยอดขายรายวันไม่ได้', function () {
  FS.load(fx46, { email: 'someone@gmail.com', canOpen: false }).getDayReport('2026-09-09');
});

var over46 = [];
for (var nm46 in fx46.sheets) over46 = over46.concat(fx46.sheets[nm46].overwrittenFormulas);
eq('อ่านยอดรายวันแล้วไม่มีช่องสูตรถูกแตะ', over46, []);

/* ============== 47. สูตรข้ามชีทต้องไม่อ้างเลยขอบชีทปลายทาง

   ของจริงที่เจอในชีทใช้งาน: ล็อตสินค้า คอลัมน์ "ตัดออกแล้ว" ขึ้น error ทุกแถว
   คอลัมน์ "คงเหลือ" เลยว่างหมด ซึ่งแปลว่าระบบตัดล็อต FEFO ใช้ไม่ได้ทั้งชีท
   ต้นเหตุคือสูตรอ้างช่วงในชีทอื่นเลยจำนวนแถวจริงของชีทนั้นไป           */
console.log('\n47. สูตรข้ามชีทต้องไม่อ้างเลยขอบชีทปลายทาง');
var fx47 = FS.build();
/* จำลองชีทปลายทางที่เตี้ยกว่าที่โค้ดคาดไว้ (เจ้าของร้านลบแถวออกเอง / ชีทเก่า) */
fx47.sheets['สต๊อกคงเหลือ'].maxRows = 120;
FS.load(fx47).setup();

var lot47 = fx47.sheets['ล็อตสินค้า'];
var sum47 = lot47.cell(3, 9).f || '';
truthy2('สูตรตรวจยอดไม่อ้าง สต๊อกคงเหลือ เลยแถวที่ชีทมีจริง',
  sum47.indexOf("'สต๊อกคงเหลือ'!$B$6:$B$120") > -1);
eq('ไม่มีที่ไหนในสูตรยังอ้างถึงแถว 150 ที่ไม่มีอยู่จริง',
  sum47.indexOf('$150') > -1, false);

var cut47 = lot47.cell(DATA_ROW, 8).f || '';
truthy2('อ้างทั้งคอลัมน์ ไม่ใส่เลขแถว — จะได้ไม่มีทางอ้างพลาดขอบชีทปลายทาง',
  cut47.indexOf("'ตัดล็อต'!$I:$I") > -1 && cut47.indexOf("'ตัดล็อต'!$F:$F") > -1);
truthy2('ไม่เหลือการอ้างแบบระบุแถวไว้ในสูตรนี้อีก', !/\$[FI]\$6:/.test(cut47));
truthy2('ใช้ SUMIF ไม่ใช่ SUMIFS — SUMIFS พังทั้งคอลัมน์ถ้าสองช่วงสูงไม่เท่ากัน',
  /SUMIF\(/.test(cut47) && !/SUMIFS\(/.test(cut47));
truthy2('ช่องตรวจสอบแปล error ของช่องตัดออกแล้วเป็นคำ ไม่ปล่อย #N/A ลอยไว้เฉย ๆ',
  (lot47.cell(DATA_ROW, 13).f || '').indexOf('ISERROR($H6)') > -1);

var it47 = fx47.sheets['ออเดอร์_รายการ'].cell(DATA_ROW, 17).f || '';
truthy2('คอลัมน์ "ล็อตที่ตัด" ก็อ้างช่วงเดียวกัน ไม่หลุดขอบเหมือนกัน',
  it47.indexOf("'ตัดล็อต'!$H$6:$H$3005") > -1);

console.log('\n   ชีท ตัดล็อต ต้องถูกสร้างก่อนที่ ล็อตสินค้า จะอ้างถึง');
var fx47b = FS.build();
delete fx47b.sheets['ตัดล็อต'];
FS.load(fx47b).setup();
truthy2('setup สร้างชีท ตัดล็อต ให้ครบก่อน', !!fx47b.sheets['ตัดล็อต']);
truthy2('สูตรของ ล็อตสินค้า จึงอ้างชีทที่มีอยู่จริงได้',
  (fx47b.sheets['ล็อตสินค้า'].cell(DATA_ROW, 8).f || '').indexOf("'ตัดล็อต'!$I:$I") > -1);

console.log('\n   checkSheets — บอกได้ว่าพังตรงไหน โดยไม่แก้อะไรเลย');
var fx47c = FS.build();
var api47c = FS.load(fx47c);
api47c.setup();
eq('ชีทที่ดีอยู่แล้ว ต้องบอกว่าไม่มีปัญหา',
  api47c.checkSheets().indexOf('ทุกชีทปกติดี') > -1, true);

fx47c.sheets['ล็อตสินค้า'].cell(DATA_ROW, 8).v = '#N/A';
fx47c.sheets['ล็อตสินค้า'].cell(DATA_ROW + 1, 8).v = '#N/A';
fx47c.sheets['ล็อตสินค้า'].cell(3, 9).v = '#REF!';
var rep47 = api47c.checkSheets();
truthy2('เจอช่องที่ขึ้น error แล้วบอกว่าชีทไหน', rep47.indexOf('ล็อตสินค้า') > -1);
truthy2('บอกจำนวนช่องที่พัง', rep47.indexOf('เจอ 3 ช่อง') > -1);
truthy2('บอกตำแหน่งช่องเป็น A1 ให้กดไปดูได้เลย', rep47.indexOf('H6 = #N/A') > -1);
truthy2('บอกสูตรที่อยู่ในช่องนั้นด้วย จะได้รู้ว่ามันไปอ้างอะไร',
  rep47.indexOf('สูตร: =IF($L6=') > -1);
truthy2('บอกวิธีแก้ต่อ ไม่ใช่แค่บอกว่าพัง', rep47.indexOf('สั่ง setup อีกครั้ง') > -1);

eq('ตรวจแล้วต้องไม่แก้อะไรในชีทเลยแม้แต่ช่องเดียว',
  (function () {
    var over = [];
    for (var nm in fx47c.sheets) over = over.concat(fx47c.sheets[nm].overwrittenFormulas);
    return over;
  })(), []);

/* ======= 48. ช่องคงเหลือเสีย ต้องบอกว่าสูตรพัง ไม่ใช่บอกว่าของหมด

   สองอย่างนี้คนละเรื่องกันคนละทาง: ของหมดคือไปสั่งของเข้ามาเพิ่ม
   สูตรพังคือของเต็มชั้นอยู่แต่ระบบมองไม่เห็น ถ้าข้อความบอกผิด
   คนจะไปนั่งหาของที่ไม่ได้หาย แทนที่จะไปซ่อมสูตร               */
console.log('\n48. ช่องคงเหลือเสีย ต้องบอกว่าสูตรพัง ไม่ใช่บอกว่าของหมด');
var fx48 = FS.build();
var api48 = FS.load(fx48);
api48.setup();
api48.receiveStock({
  clientKey: 'rs-48', sku: 'CHEM-001', qty: 40, cost: 100,
  lotNo: 'L48-001', exp: '2027-12-31', by: 'น้องเอ', type: 'ซื้อเข้า'
});

var lot48 = fx48.sheets['ล็อตสินค้า'];
var row48 = 0;
for (var r48 = DATA_ROW; r48 <= lot48.getMaxRows(); r48++) {
  if (String(lot48.cell(r48, 4).v || '') === 'L48-001') { row48 = r48; break }
}
truthy2('มีแถวล็อตให้ทดสอบ', row48 > 0);
eq('ปกติแล้วขายได้', api48.createOrder(order({
  items: [{ sku: 'CHEM-001', qty: 2, price: 100 }]
})).ok, true);

/* จำลองอาการที่เจอในชีทจริง — ช่องคงเหลือขึ้น error จนไม่มีตัวเลข */
lot48.cell(row48, 9).v = '#N/A';
var msg48 = throws('ต้องไม่บันทึกออเดอร์ทั้งที่อ่านยอดล็อตไม่ได้', function () {
  api48.createOrder(order({ items: [{ sku: 'CHEM-001', qty: 2, price: 100 }] }));
}, 'สูตรในชีทเสีย');
truthy2('บอกด้วยว่าแถวไหนเสีย จะได้กดไปดูถูกที่', msg48.indexOf('แถว ' + row48) > -1);
truthy2('บอกวิธีแก้ต่อ ไม่ใช่บอกแค่ว่าพัง', msg48.indexOf('checkSheets') > -1);
truthy2('ห้ามพูดว่าของไม่พอ เพราะของยังอยู่ครบบนชั้น',
  msg48.indexOf('ไม่พอ') < 0);

lot48.cell(row48, 9).v = '';
truthy2('ช่องว่างเปล่าก็ถือว่าเสียเหมือนกัน — แถวที่มีเลขล็อตต้องมีตัวเลขเสมอ',
  throws('ช่องคงเหลือว่าง', function () {
    api48.createOrder(order({ items: [{ sku: 'CHEM-001', qty: 1, price: 100 }] }));
  }, 'สูตรในชีทเสีย') !== null);

lot48.cell(row48, 9).v = 38;
eq('ซ่อมสูตรแล้วกลับมาขายได้ตามเดิม', api48.createOrder(order({
  items: [{ sku: 'CHEM-001', qty: 1, price: 100 }]
})).ok, true);

var over48 = [];
for (var nm48 in fx48.sheets) over48 = over48.concat(fx48.sheets[nm48].overwrittenFormulas);
eq('ตลอดหมวดนี้ไม่มีช่องสูตรถูกเขียนทับ', over48, []);

/* ===== 49. สูตรต้องเขียน "ชื่อแท็บจริง" ไม่ใช่ชื่อที่เขียนไว้ในโค้ด

   findSheet_ หาแท็บแบบไม่ถือสา — "สต๊อกคงเหลือ" กับ "สต๊อคคงเหลือ" ถือเป็นชีทเดียวกัน
   แต่สูตรในชีทถือสาเป๊ะทุกตัวอักษร ถ้าเอาชื่อในโค้ดไปเขียนลงสูตรตรง ๆ
   สูตรจะชี้ไปแท็บที่ไม่มีอยู่จริงแล้วขึ้น #REF! ทั้งที่โปรแกรมอ่านเขียนชีทนั้นได้ปกติ
   (ของจริง: ช่องตรวจยอดบนหัวชีทล็อตสินค้าขึ้น #REF! ทั้งที่ checkSheets บอกว่าชีทสต๊อกดี) */
console.log('\n49. สูตรต้องเขียนชื่อแท็บจริง ไม่ใช่ชื่อในโค้ด');
var fx49 = FS.build();
/* เปลี่ยนชื่อแท็บเป็นตัวสะกดสำรองที่เจ้าของร้านใช้จริง — ก. ไก่ เป็น ค. ควาย */
fx49.sheets['สต๊อคคงเหลือ'] = fx49.sheets['สต๊อกคงเหลือ'];
fx49.sheets['สต๊อคคงเหลือ'].name = 'สต๊อคคงเหลือ';
delete fx49.sheets['สต๊อกคงเหลือ'];
fx49.sheets['ตัดล๊อต'] = fx49.sheets['ตัดล็อต'];
fx49.sheets['ตัดล๊อต'].name = 'ตัดล๊อต';
delete fx49.sheets['ตัดล็อต'];

var api49 = FS.load(fx49);
api49.setup();

var lot49 = fx49.sheets['ล็อตสินค้า'];
var sum49 = lot49.cell(3, 9).f || '';
truthy2('ช่องตรวจยอดอ้างชื่อแท็บจริง (สต๊อคคงเหลือ)', sum49.indexOf("'สต๊อคคงเหลือ'!") > -1);
eq('ไม่เหลือชื่อในโค้ดที่แท็บนั้นไม่มีอยู่จริง', sum49.indexOf("'สต๊อกคงเหลือ'!") > -1, false);

var cut49 = lot49.cell(DATA_ROW, 8).f || '';
truthy2('สูตร "ตัดออกแล้ว" อ้างชื่อแท็บจริง (ตัดล๊อต)', cut49.indexOf("'ตัดล๊อต'!") > -1);
eq('ไม่เหลือชื่อในโค้ดที่แท็บนั้นไม่มีอยู่จริง (ตัดล็อต)', cut49.indexOf("'ตัดล็อต'!") > -1, false);

truthy2('คอลัมน์ "ล็อตที่ตัด" ก็ใช้ชื่อแท็บจริงเหมือนกัน',
  (fx49.sheets['ออเดอร์_รายการ'].cell(DATA_ROW, 17).f || '').indexOf("'ตัดล๊อต'!") > -1);

truthy2('ชื่อสินค้าใน ล็อตสินค้า ก็ดึงจากแท็บฐานสินค้าด้วยชื่อจริง',
  (lot49.cell(DATA_ROW, 3).f || '').indexOf("'ฐานสินค้า'!") > -1);

console.log('\n   checkSheets ต้องเตือนว่าชื่อแท็บไม่ตรงกับชื่อในโค้ด');
var rep49 = api49.checkSheets();
truthy2('บอกว่าชื่อแท็บจริงคืออะไร', rep49.indexOf('ชื่อแท็บจริงคือ "สต๊อคคงเหลือ"') > -1);
truthy2('บอกของชีทตัดล็อตด้วย', rep49.indexOf('ชื่อแท็บจริงคือ "ตัดล๊อต"') > -1);

console.log('\n   ชื่อแท็บที่มีเครื่องหมายคำพูดเดี่ยว ต้องไม่ทำให้สูตรขาดกลางคัน');
var fx49b = FS.build();
fx49b.sheets["ตัดล็อต'x"] = fx49b.sheets['ตัดล็อต'];
fx49b.sheets["ตัดล็อต'x"].name = "ตัดล็อต'x";
delete fx49b.sheets['ตัดล็อต'];
/* ชื่อแบบนี้ findSheet_ หาไม่เจอ จึงต้องสร้างแท็บใหม่ตามชื่อในโค้ด ไม่ใช่ไปยุ่งกับแท็บนั้น */
FS.load(fx49b).setup();
truthy2('หาไม่เจอก็สร้างแท็บตามชื่อในโค้ด ไม่ไปเขียนทับแท็บที่ชื่อคล้ายกัน',
  !!fx49b.sheets['ตัดล็อต']);
eq('สูตรที่เขียนออกมาอ้างแท็บที่สร้างใหม่นั้น',
  (fx49b.sheets['ล็อตสินค้า'].cell(DATA_ROW, 8).f || '').indexOf("'ตัดล็อต'!$I:$I") > -1, true);

/* ================================ 50. ลูกค้าคืนของ / ของตีกลับ

   ยกเลิก = ยังไม่ได้ส่ง · ตีกลับ = ส่งไปแล้วของเดินทางกลับมา
   ผลต่อสต๊อกเหมือนกัน แต่ในสายตาเจ้าของร้านคนละเรื่อง เพราะตีกลับคือ
   เสียค่าส่งไปแล้วสองเที่ยว ถ้านับรวมกันจะไม่มีวันรู้ว่าเดือนนี้เสียไปกี่ใบ

   ข้อสอบสำคัญเหมือนหมวดยกเลิก: ของกลับเข้าล็อตจริงไหม ไม่ใช่แค่คำในช่องสถานะ */
console.log('\n50. ลูกค้าคืนของ / ของตีกลับ');

var fx50 = FS.build({
  lots: [
    { sku: 'CHEM-001', lotNo: 'R-A', exp: EXP_SOON, recv: '2026-08-01', qty: 10 },
    { sku: 'CHEM-001', lotNo: 'R-B', exp: EXP_LATER, recv: '2026-08-01', qty: 10 }
  ]
});
var api50 = FS.load(fx50, {});
api50.setup();
var hd50 = fx50.sheets['ออเดอร์_หัวบิล'];
var it50 = fx50.sheets['ออเดอร์_รายการ'];
var ct50 = fx50.sheets['ตัดล็อต'];
var lt50 = fx50.sheets['ล็อตสินค้า'];

truthy2('setup เพิ่มสถานะ "ตีกลับ" ลงชุดตัวเลือกให้แล้ว', (function () {
  var cfg = fx50.sheets['ตั้งค่า'];
  for (var r = DATA_ROW + 1; r <= DATA_ROW + 20; r++) {
    if (String(cfg.cell(r, 7).v || '').trim() === 'ตีกลับ') return true;
  }
  return false;
})());

function lotLeft50(lotNo) {
  var rows = rowsWith(lt50, 2);
  for (var i = 0; i < rows.length; i++) {
    if (lt50.cell(rows[i], 4).v === lotNo) return lt50.cell(rows[i], 9).v;
  }
  return null;
}
function headRow50(no) {
  return rowsWith(hd50, 1).filter(function (r) { return hd50.cell(r, 1).v === no })[0] || 0;
}
function itemsOf50(no) {
  return rowsWith(it50, 2).filter(function (r) { return it50.cell(r, 2).v === no });
}

console.log('\n   คืนบางส่วน — ยอดเหลือเท่าที่ลูกค้าเก็บไว้ ของที่คืนกลับเข้าล็อต');
var o50 = api50.createOrder(order({
  cust: 'คุณคืนของ บางส่วน', ship: 50, discount: 0,
  items: [{ sku: 'CHEM-001', qty: 6, price: 1200 }]
}));
eq('ขายไปก่อน ตัดล็อตที่หมดอายุก่อน 6 ชิ้น', lotLeft50('R-A'), 4);

var r50 = api50.returnOrder({
  no: o50.no, why: 'ลูกค้าไม่รับของ ที่อยู่ผิด', by: 'น้องเอ', clientKey: 'rt-1',
  lines: [{ sku: 'CHEM-001', qty: 2 }]
});
eq('บอกว่าคืนอะไรไปบ้าง', r50.returned, ['CHEM-001 x2']);
eq('บอกจำนวนรวมที่คืน', r50.qtyBack, 2);
eq('ไม่ใช่การคืนทั้งใบ', r50.whole, false);
eq('ของที่คืนกลับเข้าล็อตจริง เหลือตัดอยู่ 4', lotLeft50('R-A'), 6);
eq('บรรทัดสินค้าเหลือจำนวนที่ลูกค้าเก็บไว้', (function () {
  var rows = itemsOf50(o50.no);
  return rows.length === 1 ? it50.cell(rows[0], 7).v : rows.length;
})(), 4);

var row50 = headRow50(o50.no);
truthy2('หมายเหตุบอกว่าตีกลับอะไรไป',
  String(hd50.cell(row50, SH_HEAD_NOTE).v || '').indexOf('[ตีกลับบางส่วน: CHEM-001 x2') > -1);
truthy2('เหตุผลติดอยู่ในหมายเหตุด้วย',
  String(hd50.cell(row50, SH_HEAD_NOTE).v || '').indexOf('ที่อยู่ผิด') > -1);
truthy2('สถานะยังไม่ตาย เพราะลูกค้ายังเก็บของที่เหลือไว้',
  ['ยกเลิก', 'ตีกลับ'].indexOf(String(hd50.cell(row50, SH_HEAD_STATUS).v || '').trim()) < 0);
eq('ค่าส่งถูกล้าง เพราะของเดินทางกลับมาแล้ว', hd50.cell(row50, 12).v, 0);
truthy2('ลง Log ว่าตีกลับบางส่วน พร้อมของที่คืน', (function () {
  var log = fx50.sheets['Log'];
  var rows = rowsWith(log, 2);
  for (var i = 0; i < rows.length; i++) {
    if (String(log.cell(rows[i], 4).v || '') === 'ตีกลับบางส่วน' &&
        String(log.cell(rows[i], 10).v || '').indexOf('CHEM-001 x2') > -1) return true;
  }
  return false;
})());

console.log('\n   กดซ้ำด้วยกุญแจเดิม ต้องไม่คืนของสองรอบ');
var again50 = api50.returnOrder({
  no: o50.no, why: 'ลูกค้าไม่รับของ ที่อยู่ผิด', by: 'น้องเอ', clientKey: 'rt-1',
  lines: [{ sku: 'CHEM-001', qty: 2 }]
});
truthy2('บอกว่าเป็นงานเดิม', !!again50.duplicate);
eq('ล็อตไม่ขยับเพิ่มอีก', lotLeft50('R-A'), 6);

console.log('\n   คืนหมดทั้งใบ — ยอดเป็นศูนย์ สถานะกลายเป็นตีกลับ');
var o50b = api50.createOrder(order({
  cust: 'คุณตีกลับ ทั้งใบ', ship: 50, discount: 0,
  items: [{ sku: 'CHEM-001', qty: 3, price: 1200 }]
}));
var beforeB = lotLeft50('R-A');
var r50b = api50.returnOrder({
  no: o50b.no, why: 'เก็บเงินปลายทางไม่ได้ ลูกค้าไม่รับสาย', by: 'น้องบี', clientKey: 'rt-2'
});
truthy2('รู้ว่าเป็นการคืนทั้งใบ', r50b.whole);
eq('เดินทางเดียวกับยกเลิก แต่ใช้คำว่าตีกลับ', r50b.kind, 'ตีกลับ');
eq('ของกลับเข้าล็อตครบทุกชิ้น', lotLeft50('R-A'), beforeB + 3);
eq('รายการสินค้าของใบนี้ถูกรื้อออกหมด', itemsOf50(o50b.no).length, 0);
eq('แถวตัดล็อตของใบนี้ถูกรื้อออกหมด',
  rowsWith(ct50, 2).filter(function (r) { return ct50.cell(r, 2).v === o50b.no }).length, 0);

var row50b = headRow50(o50b.no);
eq('สถานะในชีทเป็น "ตีกลับ" ไม่ใช่ "ยกเลิก"',
  String(hd50.cell(row50b, SH_HEAD_STATUS).v || '').trim(), 'ตีกลับ');
truthy2('หมายเหตุขึ้นคำว่าตีกลับ ไม่ใช่ยกเลิก',
  String(hd50.cell(row50b, SH_HEAD_NOTE).v || '').indexOf('[ตีกลับ:') > -1);
eq('ยอดสุทธิเป็นศูนย์', hd50.cell(row50b, SH_HEAD_NET).v, 0);
eq('หัวบิลไม่ถูกลบทิ้ง ชื่อลูกค้ายังอยู่ให้ย้อนดู',
  hd50.cell(row50b, SH_HEAD_CUST).v, 'คุณตีกลับ ทั้งใบ');
truthy2('Log ใช้คำว่าตีกลับออเดอร์ ไม่ใช่ยกเลิกออเดอร์', (function () {
  var log = fx50.sheets['Log'];
  var rows = rowsWith(log, 2);
  for (var i = 0; i < rows.length; i++) {
    if (String(log.cell(rows[i], 4).v || '') === 'ตีกลับออเดอร์' &&
        String(log.cell(rows[i], 6).v || '') === o50b.no) return true;
  }
  return false;
})());

console.log('\n   ใบที่ตีกลับไปแล้ว ต้องแตะต่อไม่ได้');
throws('คืนซ้ำใบเดิม', function () {
  api50.returnOrder({ no: o50b.no, why: 'ลองคืนซ้ำดูว่าจะยอมไหม', clientKey: 'rt-3' });
}, 'ขึ้นสถานะ ตีกลับ ไปแล้ว');
throws('แก้รายการใบที่ตีกลับแล้ว', function () {
  api50.editOrderItems(o50b.no, [{ sku: 'CHEM-001', qty: 1, price: 10 }], 'บี', 'rt-4');
}, 'ขึ้นสถานะ ตีกลับ ไปแล้ว');
throws('ยกเลิกใบที่ตีกลับแล้ว', function () {
  api50.cancelOrder(o50b.no, 'ลองยกเลิกซ้ำดู', 'บี', 'rt-5');
}, 'ขึ้นสถานะ ตีกลับ ไปแล้ว');

console.log('\n   กรอกผิดต้องถูกปฏิเสธ ไม่ใช่ทำให้สต๊อกบวกลม');
var o50c = api50.createOrder(order({
  cust: 'คุณกรอกผิด ทดสอบ', ship: 0, discount: 0,
  items: [{ sku: 'CHEM-001', qty: 2, price: 1200 }]
}));
var keep50 = lotLeft50('R-A');
throws('คืนมากกว่าที่ขายไป', function () {
  api50.returnOrder({ no: o50c.no, why: 'ลูกค้าคืนของเยอะกว่าที่ซื้อ',
    lines: [{ sku: 'CHEM-001', qty: 5 }] });
}, 'คืนกลับมา 5 ชิ้นไม่ได้');
throws('คืนสินค้าที่ไม่ได้อยู่ในใบ', function () {
  api50.returnOrder({ no: o50c.no, why: 'ลูกค้าคืนของที่ไม่ได้ซื้อจากใบนี้',
    lines: [{ sku: 'SKU-141', qty: 1 }] });
}, 'ไม่มีสินค้า SKU-141');
throws('ไม่บอกเหตุผล', function () {
  api50.returnOrder({ no: o50c.no, why: 'สั้น', lines: [{ sku: 'CHEM-001', qty: 1 }] });
}, 'อย่างน้อย 5 ตัวอักษร');
throws('เลือกจำนวนเป็นศูนย์ทุกบรรทัด', function () {
  api50.returnOrder({ no: o50c.no, why: 'ลูกค้าโทรมาแต่ยังไม่ส่งกลับ',
    lines: [{ sku: 'CHEM-001', qty: 0 }] });
}, 'ยังไม่ได้เลือก');
throws('จำนวนคืนเป็นเศษ', function () {
  api50.returnOrder({ no: o50c.no, why: 'ลูกค้าคืนครึ่งชิ้น',
    lines: [{ sku: 'CHEM-001', qty: 1.5 }] });
}, 'จำนวนเต็ม');
throws('ไม่มีออเดอร์นี้', function () {
  api50.returnOrder({ no: 'AST-26-9999', why: 'ลองใบที่ไม่มีอยู่จริง' });
}, 'ไม่พบออเดอร์');
throws('ไม่บอกว่าใบไหน', function () {
  api50.returnOrder({ why: 'ลืมใส่เลขออเดอร์มา' });
}, 'ไม่ได้บอกว่าจะคืนของออเดอร์ไหน');
eq('กรอกผิดทุกรอบแล้วล็อตต้องไม่ขยับเลย', lotLeft50('R-A'), keep50);
eq('รายการสินค้าของใบนั้นยังอยู่ครบ', itemsOf50(o50c.no).length, 1);

console.log('\n   คนนอกบริษัทคืนของแทนไม่ได้');
throws('บัญชีนอกบริษัท', function () {
  FS.load(fx50, { email: 'someone@gmail.com', canOpen: false })
    .returnOrder({ no: o50c.no, why: 'ลองคืนของจากบัญชีนอกบริษัท' });
});

console.log('\n   ยอดขายรายวันต้องไม่นับใบที่ตีกลับ');
var day50 = api50.getDayReport(order().date, 7);
eq('ใบที่ตีกลับไม่เข้ายอดของวัน',
  day50.trend[6].net,
  day50.orders.filter(function (o) {
    return ['ยกเลิก', 'ตีกลับ'].indexOf(String(o.status).trim()) < 0;
  }).reduce(function (a, o) { return a + Number(o.net || 0) }, 0));
truthy2('แต่ยังส่งใบที่ตีกลับกลับไปให้หน้าจอเห็นว่ามีอยู่',
  day50.orders.filter(function (o) { return String(o.status).trim() === 'ตีกลับ' }).length > 0);

var over50 = [];
for (var nm50 in fx50.sheets) over50 = over50.concat(fx50.sheets[nm50].overwrittenFormulas);
eq('ตลอดหมวดนี้ไม่มีช่องสูตรถูกเขียนทับ', over50, []);

/* ====== 51. ช่องวันที่ในชีทที่ไม่ใช่วันที่ — ต้องไม่ทำให้ทั้งรายการล้ม

   ของจริง: เจ้าของร้านเปิดหน้าใบเสนอราคาแล้วขึ้น
   "ดูใบเก่าไม่ได้: TypeError: d.getFullYear is not a function"
   ประวัติใบเสนอราคาจึงหายไปทั้งหน้า ทั้งที่ใบทุกใบยังอยู่ในชีทครบ

   เหตุคือช่องวันที่ในชีท เอกสาร ไม่ได้เป็นวันที่จริงทุกแถว — ว่างก็มี
   เป็นข้อความก็มี (คนพิมพ์เองในช่องที่ตั้งรูปแบบเป็นข้อความไว้)
   แต่โค้ดเรียก d.getFullYear() ตรง ๆ โดยเชื่อว่าเป็น Date เสมอ            */
console.log('\n51. วันที่ในชีทที่ไม่ใช่วันที่ ต้องไม่ทำให้ประวัติล้มทั้งหน้า');

var fx51 = FS.build();
var api51 = FS.load(fx51, {});
api51.setup();
var d51 = fx51.sheets['เอกสาร'];

/* สี่แถว สี่แบบที่เจอได้จริงในชีท */
var rows51 = [
  ['QO26-00001', new Date('2026-09-01T00:00:00'), 'วันที่จริง'],
  ['QO26-00002', '', 'ช่องว่าง'],
  ['QO26-00003', '2026-09-03', 'ข้อความรูปแบบสากล'],
  ['QO26-00004', '4/9/2569', 'ข้อความแบบไทย ปี พ.ศ.']
];
rows51.forEach(function (r, i) {
  d51.cell(DATA_ROW + i, 2).v = r[0];
  d51.cell(DATA_ROW + i, 3).v = 'ใบเสนอราคา';
  d51.cell(DATA_ROW + i, 4).v = r[1];
  d51.cell(DATA_ROW + i, 6).v = 'ลูกค้าที่ ' + (i + 1);
  d51.cell(DATA_ROW + i, 17).v = 100 * (i + 1);
});

var got51 = null, err51 = '';
try { got51 = api51.listDocs(''); } catch (e) { err51 = e.message; }
eq('อ่านประวัติได้ ไม่โยน error ทิ้งทั้งรายการ', err51, '');
eq('ได้ใบครบทุกแถว ไม่ใช่หายไปทั้งหน้า', (got51 || []).length, 4);

/* listDocs เรียงใบล่าสุดขึ้นก่อน จึงกลับด้านจากที่เขียนลงชีท */
var by51 = {};
(got51 || []).forEach(function (d) { by51[d.no] = d });
eq('วันที่จริงแปลงเป็นข้อความตามปกติ', by51['QO26-00001'].date, '2026-09-01');
eq('ช่องว่างได้ค่าว่าง ไม่ใช่ error', by51['QO26-00002'].date, '');
eq('ข้อความรูปแบบสากลอ่านได้', by51['QO26-00003'].date, '2026-09-03');
/* ปี พ.ศ. ต้องกลายเป็น ค.ศ. ไม่งั้นใบจะไปโผล่ปี 2569 */
eq('ข้อความแบบไทยอ่านได้ และแปลง พ.ศ. เป็น ค.ศ. ให้', by51['QO26-00004'].date, '2026-09-04');
eq('ชื่อลูกค้ามาครบ ไว้ให้หน้าจอบอกว่าใบไหนของใคร',
  by51['QO26-00004'].custName, 'ลูกค้าที่ 4');

console.log('\n   ช่องวันที่อ่านไม่ออกจริง ๆ ก็ยังต้องไม่ล้ม');
d51.cell(DATA_ROW + 4, 2).v = 'QO26-00005';
d51.cell(DATA_ROW + 4, 3).v = 'ใบเสนอราคา';
d51.cell(DATA_ROW + 4, 4).v = 'พรุ่งนี้';
d51.cell(DATA_ROW + 4, 6).v = 'ลูกค้าที่ 5';
var got51b = null, err51b = '';
try { got51b = api51.listDocs(''); } catch (e) { err51b = e.message; }
eq('ยังอ่านได้', err51b, '');
eq('ได้ครบห้าใบ', (got51b || []).length, 5);
/* คืนข้อความเดิมไป ให้คนเห็นว่าช่องนั้นมีอะไรอยู่ จะได้ตามไปแก้ในชีทถูก */
eq('ช่องที่อ่านไม่ออก คืนข้อความเดิมให้เห็น',
  got51b.filter(function (d) { return d.no === 'QO26-00005' })[0].date, 'พรุ่งนี้');

var over51 = [];
for (var nm51 in fx51.sheets) over51 = over51.concat(fx51.sheets[nm51].overwrittenFormulas);
eq('อ่านอย่างเดียว ไม่มีช่องสูตรถูกแตะ', over51, []);

/* ====== 52. ช่องสูตรที่ถูกพิมพ์ทับ — หาให้เจอ แล้วเอาสูตรกลับมา

   กฎ "ช่องพื้นเทาคือสูตร ห้ามพิมพ์ทับ" ไม่มีอะไรบังคับ พิมพ์ทับได้เงียบ ๆ
   แล้วเลขในช่องนั้นก็นิ่งอยู่อย่างนั้นตลอดไป ไม่มีอะไรเตือนสักอย่าง
   ของจริง: ชีท รับเข้า แถว 401 มีเลขนิ่งค้างอยู่ในคอลัมน์สูตร              */
console.log('\n52. ช่องสูตรที่ถูกพิมพ์ทับ');

var fx52 = FS.build();
var api52 = FS.load(fx52, {});
api52.setup();
api52.createOrder(order({ items: [{ sku: 'SKU-141', qty: 2, price: 100 }] }));

var recv52 = fx52.sheets['รับเข้า'];
var head52 = fx52.sheets['ออเดอร์_หัวบิล'];

/* แบบที่ 1 — แถวที่มีข้อมูลจริง แต่ช่องสูตรถูกพิมพ์ทับด้วยเลขนิ่ง */
var liveRow52 = DATA_ROW;
head52.cell(liveRow52, 14).f = '';       /* N = ยอดสุทธิ เป็นสูตร */
head52.cell(liveRow52, 14).v = 9999;     /* คนพิมพ์ทับ */

/* แบบที่ 2 — เศษที่ค้างอยู่ในแถวว่าง แบบเดียวกับ รับเข้า แถว 401 */
var junkRow52 = DATA_ROW + 20;
recv52.cell(junkRow52, 7).f = '';
recv52.cell(junkRow52, 7).v = 123;

console.log('\n   ตรวจอย่างเดียวต้องไม่แตะอะไรเลย');
var rep52 = api52.checkStaticCells();
truthy2('บอกว่าเจอช่องที่ถูกพิมพ์ทับ', /เจอ \d+ ช่องที่ถูกพิมพ์ทับ/.test(rep52));
truthy2('บอกชื่อชีทกับช่องที่เจอ', /ออเดอร์_หัวบิล/.test(rep52) && /N6/.test(rep52));
truthy2('เจอเศษในชีทรับเข้าด้วย', /รับเข้า/.test(rep52) && /G26/.test(rep52));
eq('ตรวจแล้วเลขนิ่งยังอยู่ ไม่ได้ถูกแก้', head52.cell(liveRow52, 14).v, 9999);
eq('เศษก็ยังอยู่', recv52.cell(junkRow52, 7).v, 123);

console.log('\n   สั่งซ่อมแล้วต้องได้สูตรกลับมา และเศษต้องหายไป');
var logRows52 = function () {
  var lg = fx52.sheets['Log'], n = 0;
  for (var r = DATA_ROW; r <= lg.maxRows; r++) if (String(lg.cell(r, 2).v || '')) n++;
  return n;
};
var before52 = logRows52();
var fix52 = api52.fixStaticCells();

truthy2('บอกว่าซ่อมไปกี่ช่อง ล้างทิ้งกี่ช่อง',
  /ซ่อมแล้ว \d+ ช่อง · ล้างเศษทิ้ง \d+ ช่อง/.test(fix52));
truthy2('ช่องที่ถูกพิมพ์ทับในแถวที่มีข้อมูล ได้สูตรกลับมา',
  !!head52.cell(liveRow52, 14).f);
/* สูตรที่วางคืนต้องเป็นสูตรเดียวกับที่แถวอื่นใช้ ไม่ใช่สูตรที่คิดขึ้นใหม่ */
eq('เป็นสูตรชุดเดียวกับแถวที่ยังดีอยู่',
  head52.cell(liveRow52, 14).f, head52.cell(DATA_ROW + 1, 14).f);
eq('เศษในแถวว่างถูกล้างทิ้ง', String(recv52.cell(junkRow52, 7).v || ''), '');
truthy2('ไม่ไปใส่สูตรให้แถวว่าง', !recv52.cell(junkRow52, 7).f);

/* ค่าเดิมต้องตามกลับได้ ไม่ใช่หายไปเงียบ ๆ */
eq('ลง Log ครบทั้งสองช่อง', logRows52() - before52, 2);
var lg52 = fx52.sheets['Log'], seen52 = [];
for (var r52 = DATA_ROW; r52 <= lg52.maxRows; r52++) {
  if (String(lg52.cell(r52, 4).v || '') === 'ซ่อมช่องสูตร') {
    seen52.push([String(lg52.cell(r52, 5).v), String(lg52.cell(r52, 6).v),
                 String(lg52.cell(r52, 8).v)]);
  }
}
eq('Log บอกชีท ช่อง และค่าเดิมที่ถูกทับ', seen52,
  [['ออเดอร์_หัวบิล', 'N6', '9999'], ['รับเข้า', 'G26', '123']]);

console.log('\n   ซ่อมเสร็จแล้วตรวจซ้ำต้องสะอาด');
truthy2('ตรวจซ้ำแล้วไม่เหลือช่องไหนถูกพิมพ์ทับ',
  /ไม่มีช่องสูตรไหนถูกพิมพ์ทับเลย/.test(api52.checkStaticCells()));

/* ตัวซ่อมเองห้ามไปเขียนทับสูตรที่ยังดีอยู่ ไม่งั้นซ่อมทีก็พังเพิ่มที */
var over52 = [];
for (var nm52 in fx52.sheets) over52 = over52.concat(fx52.sheets[nm52].overwrittenFormulas);
eq('ตลอดการซ่อม ไม่มีช่องสูตรดี ๆ ถูกแตะ', over52, []);

/* ====== 53. สรุปยอดรายเดือน แยกตามช่องทางขาย

   เจ้าของร้านอยากตอบให้ได้ว่าเดือนนี้เหลือกำไรเท่าไรหลังหักค่าแอด
   และต้องแยกช่องทาง เพราะไฟล์สรุปที่มีอยู่เป็นของ Shopee ล้วน ถ้าเก็บรวมเป็นก้อนเดียว
   ยอดของ Shopee จะกลายเป็นยอดทั้งร้านโดยไม่มีอะไรบอก · ค่าแอดก็แยกแพลตฟอร์มอยู่แล้วจริง ๆ */
console.log('\n53. สรุปยอดรายเดือน แยกตามช่องทาง');

var fx53 = FS.build();
var api53 = FS.load(fx53, {});
api53.setup();

api53.createOrder(order({ date: '2026-09-02', channel: 'Shopee',
  items: [{ sku: 'SKU-141', qty: 2, price: 500 }] }));
api53.createOrder(order({ date: '2026-09-05', channel: 'เพจ Facebook',
  items: [{ sku: 'SKU-141', qty: 1, price: 300 }] }));
/* ใบที่ยกเลิกต้องไม่นับเป็นยอดขายของช่องทางไหนเลย */
var o53x = api53.createOrder(order({ date: '2026-09-06', channel: 'Shopee',
  items: [{ sku: 'SKU-141', qty: 5, price: 900 }] }));
api53.cancelOrder(o53x.no, 'ลูกค้าเปลี่ยนใจ', 'เอ๋', 'ck53x');

function m53(ym) {
  return api53.getMonthReport(0).filter(function (r) { return r.ym === ym })[0];
}
function c53(ym, chan) {
  var m = m53(ym);
  return m && m.chans.filter(function (c) { return c.chan === chan })[0];
}

console.log('\n   เดือนหนึ่งแยกได้หลายช่องทาง ยอดของเดือนคือผลรวมของช่องทาง');
var sep53 = m53('2026-09');
truthy2('มีเดือน 2026-09 ในตาราง', !!sep53);
eq('เจอสองช่องทางที่มีออเดอร์จริง',
  sep53.chans.map(function (c) { return c.chan }), ['Shopee', 'เพจ Facebook']);
/* 500*2 + ค่าส่ง 50 = 1050 · 300 + 50 = 350 */
eq('ยอดของ Shopee', c53('2026-09', 'Shopee').sales, 1050);
eq('ยอดของเพจ Facebook', c53('2026-09', 'เพจ Facebook').sales, 350);
eq('ยอดของเดือนเท่ากับผลรวมของช่องทาง', sep53.sales, 1400);
eq('ใบที่ยกเลิกไม่ถูกนับให้ช่องทางไหนเลย', c53('2026-09', 'Shopee').orders, 1);
eq('ช่องทางที่ทำเงินมากสุดขึ้นก่อน', sep53.chans[0].chan, 'Shopee');

console.log('\n   ค่าแอดแยกตามแพลตฟอร์ม ยิงคนละที่คนละบิล');
api53.saveMonth({ ym: '2026-09', chan: 'Shopee', ads: 300, by: 'เอ๋', clientKey: 'mn53a' });
api53.saveMonth({ ym: '2026-09', chan: 'เพจ Facebook', ads: 100, by: 'เอ๋', clientKey: 'mn53b' });
eq('ค่าแอด Shopee', c53('2026-09', 'Shopee').ads, 300);
eq('ค่าแอด Facebook', c53('2026-09', 'เพจ Facebook').ads, 100);
eq('ค่าแอดของเดือนคือผลรวม', m53('2026-09').ads, 400);
eq('กำไรสุทธิของ Shopee หักค่าแอดของ Shopee เท่านั้น',
  c53('2026-09', 'Shopee').net, c53('2026-09', 'Shopee').gross - 300);
eq('กำไรสุทธิของเดือนหักค่าแอดรวม', m53('2026-09').net, m53('2026-09').gross - 400);

console.log('\n   เดือนก่อนเริ่มใช้ระบบ กรอกยอดของช่องทางนั้นเอง');
/* ไฟล์ที่เจ้าของร้านมีคือ "สรุปยอด Shopee รายเดือน" ไม่ใช่ยอดทั้งร้าน */
api53.saveMonth({ ym: '2026-01', chan: 'Shopee', sales: 120000, cost: 70000, ads: 9000,
                  note: 'จากไฟล์สรุป Shopee', by: 'เอ๋', clientKey: 'mn53c' });
var jan53 = c53('2026-01', 'Shopee');
eq('ยอดขายที่กรอกเอง', jan53.sales, 120000);
eq('กำไรสุทธิหลังหักค่าแอด', jan53.net, 120000 - 70000 - 9000);
eq('ไม่มีออเดอร์ในระบบสักใบ', jan53.orders, 0);
eq('บอกได้ว่าเลขนี้กรอกมาเอง', [jan53.typedSales, jan53.typedCost], [true, true]);
eq('หมายเหตุถูกเก็บไว้ด้วย', jan53.note, 'จากไฟล์สรุป Shopee');
eq('ยอดของเดือนมกราคมมาจากช่องทางเดียว', m53('2026-01').sales, 120000);

console.log('\n   ตัวเลขที่กรอกเองต้องชนะตัวเลขที่ระบบคิดได้ เฉพาะช่องทางนั้น');
api53.saveMonth({ ym: '2026-09', chan: 'Shopee', sales: 2000, by: 'เอ๋', clientKey: 'mn53d' });
eq('Shopee ใช้ยอดที่กรอกเอง', c53('2026-09', 'Shopee').sales, 2000);
eq('และบอกว่ามาจากการกรอกเอง', c53('2026-09', 'Shopee').typedSales, true);
eq('Facebook ไม่ถูกกระทบ ยังคิดจากระบบ', c53('2026-09', 'เพจ Facebook').sales, 350);
eq('ยอดของเดือนขยับตามช่องทางที่แก้', m53('2026-09').sales, 2350);

console.log('\n   ล้างช่องที่กรอกไว้ ต้องกลับไปใช้ตัวเลขของระบบ');
api53.saveMonth({ ym: '2026-09', chan: 'Shopee', sales: '', by: 'เอ๋', clientKey: 'mn53e' });
eq('กลับมาเป็นยอดจากระบบ', c53('2026-09', 'Shopee').sales, 1050);
eq('และไม่ใช่เลขที่กรอกเองแล้ว', c53('2026-09', 'Shopee').typedSales, false);
eq('ค่าแอดที่ไม่ได้ส่งมาด้วย ต้องไม่หายไปเอง', c53('2026-09', 'Shopee').ads, 300);

console.log('\n   เดือน+ช่องทางเดิมต้องไม่กลายเป็นสองแถว');
var rows53 = 0, mSheet53 = fx53.sheets['สรุปเดือน'];
for (var r53 = DATA_ROW; r53 <= mSheet53.maxRows; r53++) {
  if (String(mSheet53.cell(r53, 2).v || '')) rows53++;
}
eq('สามคู่เดือน-ช่องทาง = สามแถว', rows53, 3);

console.log('\n   ช่องทางที่ไม่ได้กรอกชื่อ ต้องมีชื่อของตัวเอง ไม่ปนกับของจริง');
api53.saveMonth({ ym: '2026-02', ads: 500, by: 'เอ๋', clientKey: 'mn53f' });
truthy2('ตกไปอยู่ช่อง "อื่น ๆ"', !!c53('2026-02', 'อื่น ๆ'));
eq('และยอดของเดือนนับค่าแอดก้อนนั้นด้วย', m53('2026-02').ads, 500);

console.log('\n   เดือนที่ยังไม่มีอะไรเลย ก็ต้องขึ้นให้เห็นว่ายังไม่ได้กรอกค่าแอด');
truthy2('ขอย้อนหลัง 12 เดือนแล้วได้ครบ 12 เดือน',
  api53.getMonthReport(12).length >= 12);

console.log('\n   เดือนที่ส่งมาอ่านไม่ออก ต้องไม่เขียนอะไรลงชีท');
throws('เดือนที่อ่านไม่ออก', function () { api53.saveMonth({ ym: 'มกราคม' }) },
  'ต้องเป็นแบบ 2026-01');

console.log('\n   ไม่มีช่องสูตรถูกเขียนทับเลยตลอดหมวดนี้');
var over53 = [];
for (var nm53 in fx53.sheets) over53 = over53.concat(fx53.sheets[nm53].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over53, []);

/* ====== 54. ค้นเอกสารทุกชนิด และแยกใบที่แก้/ใบที่ยกเลิกออกจากใบปกติ

   listDocs คืนเฉพาะใบที่ไม่มีเลขออเดอร์ ตั้งใจไว้ให้เป็นรายการใบเสนอราคาที่ยังไม่ได้ขาย
   แต่ใบเสร็จ/ใบกำกับภาษี ใบแจ้งหนี้ ใบมัดจำ ออกจากออเดอร์เสมอ จึงมีเลขออเดอร์ทุกใบ
   แปลว่าใบกำกับภาษีที่ออกไปแล้วไม่เคยโผล่ในรายการนั้นเลยสักใบ ทั้งที่อยู่ในชีทครบ

   และใบที่เคยแก้ยอด กับใบที่ยกเลิกไปแล้ว ต้องแยกออกจากใบที่ใช้ได้ตามปกติ
   สามอย่างนี้หน้าตาเหมือนกันหมด หยิบผิดไปส่งลูกค้าหรือส่งบัญชีคือปัญหาที่รู้ตัวตอนสาย */
console.log('\n54. ค้นเอกสารทุกชนิด · แยกใบแก้ไข/ใบยกเลิก');

var fx54 = FS.build();
var api54 = FS.load(fx54, {});
api54.setup();

var o54 = api54.createOrder(order({ cust: 'บริษัท ค้นเอกสาร จำกัด',
  items: [{ sku: 'SKU-141', qty: 2, price: 100 }] }));
var rec54 = api54.issueDoc({ type: 'rec', orderNo: o54.no,
  cust: { name: 'บริษัท ค้นเอกสาร จำกัด' }, by: 'AEY', clientKey: 'dk-54-1' });
var inv54 = api54.issueDoc({ type: 'inv', orderNo: o54.no,
  cust: { name: 'บริษัท ค้นเอกสาร จำกัด' }, by: 'AEY', clientKey: 'dk-54-2' });
var qo54 = api54.issueDoc({ type: 'quote', cust: { name: 'ลูกค้าถามราคา' },
  items: [{ sku: 'SKU-141', qty: 1, price: 120 }], by: 'AEY', clientKey: 'dk-54-3' });

console.log('\n   ใบที่ผูกกับออเดอร์ต้องค้นเจอ (ของเดิมหายไปทั้งกอง)');
eq('listDocs แบบเดิมเห็นแต่ใบเสนอราคา',
  api54.listDocs('').map(function (d) { return d.no }), [qo54.no]);
var all54 = api54.findDocs({});
eq('findDocs เห็นครบทั้งสามใบ', all54.rows.length, 3);
truthy2('ใบกำกับภาษีอยู่ในนั้นด้วย',
  all54.rows.filter(function (d) { return d.no === rec54.no }).length === 1);
eq('ใบล่าสุดขึ้นก่อน', all54.rows[0].no, qo54.no);

console.log('\n   กรองตามชนิด และค้นด้วยเลขออเดอร์');
eq('ขอเฉพาะใบแจ้งหนี้',
  api54.findDocs({ type: 'ใบแจ้งหนี้' }).rows.map(function (d) { return d.no }), [inv54.no]);
eq('ค้นด้วยเลขออเดอร์แล้วได้ใบที่ผูกกับออเดอร์นั้น',
  api54.findDocs({ q: o54.no }).rows.length, 2);
eq('ค้นด้วยเลขใบตรง ๆ', api54.findDocs({ q: rec54.no }).rows.length, 1);
eq('ค้นด้วยชื่อลูกค้า', api54.findDocs({ q: 'ค้นเอกสาร' }).rows.length, 2);
eq('คำที่ไม่มีจริง ต้องได้ศูนย์ใบ ไม่ใช่คืนทั้งกอง',
  api54.findDocs({ q: 'ไม่มีใบนี้แน่นอน' }).rows.length, 0);

console.log('\n   แก้ใบหนึ่ง ยกเลิกอีกใบ แล้วต้องแยกกองได้');
api54.reviseDoc({ no: rec54.no, why: 'ลูกค้าขอแก้ชื่อบนใบ', by: 'AEY', clientKey: 'rk-54-1' });
api54.voidDoc(inv54.no, 'ออกผิดออเดอร์', 'AEY');
var after54 = api54.findDocs({});
function d54(no) {
  return after54.rows.filter(function (d) { return d.no === no })[0];
}
eq('ใบที่แก้แล้วบอกว่าแก้ไปกี่ครั้ง', d54(rec54.no).revised, 1);
truthy2('และบอกเหตุผลล่าสุดที่แก้',
  d54(rec54.no).lastRevise.indexOf('ลูกค้าขอแก้ชื่อบนใบ') > -1);
eq('ใบที่ไม่เคยแก้ ต้องเป็นศูนย์ ไม่ใช่ค่าว่าง', d54(qo54.no).revised, 0);
eq('ใบที่ยกเลิกยังอยู่ในรายการ ไม่ได้หายไป', !!d54(inv54.no), true);
truthy2('พร้อมเหตุผลที่ยกเลิก', d54(inv54.no).voidWhy.indexOf('ออกผิดออเดอร์') > -1);
eq('ใบที่ยกเลิกไม่ถูกนับว่าเคยแก้', d54(inv54.no).revised, 0);

console.log('\n   จำนวนต่อชนิดต้องแยกสามกอง ใบยกเลิกไม่นับว่ามีอยู่');
var c54 = after54.counts;
eq('ใบเสร็จ: หนึ่งใบ อยู่ในกองเคยแก้', [c54['ใบเสร็จรับเงิน'].live,
  c54['ใบเสร็จรับเงิน'].revised, c54['ใบเสร็จรับเงิน'].dead], [0, 1, 0]);

console.log('\n   ใบเสร็จที่ไม่มีเลขออเดอร์ ต้องไม่ไปโผล่ในรายการใบเสนอราคา');
/* issueDoc บังคับว่าใบที่ไม่ใช่ใบเสนอราคาต้องอ้างออเดอร์เสมอ แอปจึงสร้างใบแบบนี้ไม่ได้
   แต่แถวแบบนี้เกิดขึ้นได้จริงจากทางอื่น — ใบที่นำเข้ามาจากระบบเก่า
   หรือคนไปลบเลขออเดอร์ในชีททิ้ง จึงเขียนแถวลงชีทตรง ๆ เพื่อจำลองของจริง

   ของเดิม listDocs กรองด้วย "ไม่มีเลขออเดอร์" อย่างเดียว ซึ่งไม่ใช่เรื่องเดียวกับ
   "เป็นใบเสนอราคา" ใบแบบนี้จึงไปกองปนอยู่ในหน้าใบเสนอราคา ทั้งที่ไม่ใช่ใบเสนอราคา */
var docSh54 = fx54.sheets['เอกสาร'];
var free54 = 0;
for (var r54 = DATA_ROW; r54 <= docSh54.getMaxRows(); r54++) {
  if (!String(docSh54.cell(r54, 2).v || '').trim()) { free54 = r54; break; }
}
truthy2('หาแถวว่างในชีทเอกสารเจอ', free54 > 0);
docSh54.cell(free54, 2).v = 'ONIV26-09999';          /* เลขที่เอกสาร */
docSh54.cell(free54, 3).v = 'ใบเสร็จรับเงิน';         /* ชนิดเอกสาร */
docSh54.cell(free54, 4).v = '2026-09-10';            /* วันที่ */
docSh54.cell(free54, 6).v = 'ลูกค้านำเข้าจากระบบเก่า'; /* ชื่อลูกค้า */
docSh54.cell(free54, 17).v = 205;                    /* รวมทั้งสิ้น */

eq('แถวนั้นไม่มีเลขออเดอร์จริง ๆ',
  api54.findDocs({ q: 'ONIV26-09999' }).rows[0].orderNo, '');
eq('แต่หน้าใบเสนอราคายังเห็นแต่ใบเสนอราคา',
  api54.listDocs('').map(function (d) { return d.no }), [qo54.no]);
truthy2('ส่วนใบเสร็จใบนั้นยังหาเจอในแฟ้มใบเสร็จ ไม่ได้หายไปไหน',
  api54.findDocs({ type: 'ใบเสร็จรับเงิน' }).rows
    .filter(function (d) { return d.no === 'ONIV26-09999' }).length === 1);

console.log('\n   เปิดแฟ้มชนิดเดียว เลขต้องเรียงกัน ไม่ใช่เรียงตามแถวในชีท');
/* เล่มใบกำกับภาษีต้องเรียงต่อกันไม่ขาด และเป็นสิ่งที่สรรพากรตรวจ
   คนเปิดแฟ้มนี้เปิดมาเพื่อไล่สายตาดูว่าเลขครบไหม ถ้าเลขกระโดดสลับไปมา
   ไล่ไม่ได้เลย — เจ้าของร้านสั่งเมื่อ 15 ก.ย. 69 ว่า "เลขต้องเรียงกัน" */
var seqNos = api54.findDocs({ type: 'ใบเสร็จรับเงิน' }).rows
  .map(function (d) { return d.no });
truthy2('มีใบเสร็จให้เรียงมากกว่าหนึ่งใบ', seqNos.length >= 2);
var sorted54 = seqNos.slice().sort(function (a, b) {
  return Number(String(b).replace(/\D/g, '')) - Number(String(a).replace(/\D/g, ''));
});
eq('เรียงจากเลขมากไปน้อย ใบล่าสุดอยู่บนสุด', seqNos, sorted54);
/* เทียบเป็นตัวเลข ไม่ใช่เทียบสตริง ไม่งั้น 00099 จะมาอยู่หลัง 00100 */
eq('ใบล่าสุดที่เพิ่งใส่เข้าไปอยู่บนสุด', seqNos[0], 'ONIV26-09999');

/* ต้องเทียบเป็น "ตัวเลข" ไม่ใช่เทียบตัวอักษร
   ตราบใดที่เลขเติมศูนย์หน้าเท่ากันทุกใบ สองวิธีให้ผลเหมือนกัน จึงแยกไม่ออก
   ที่ต่างกันคือตอนจำนวนหลักไม่เท่ากัน ซึ่งเกิดได้จริงเมื่อเจ้าของร้านแก้
   คำนำหน้าหรือจำนวนหลักของเล่มเองในชีทตั้งค่า (ช่อง docPrefix / docStart)
   ตอนนั้น '99' จะมากกว่า '100' เมื่อเทียบตัวอักษร แล้วเล่มจะสลับกันเงียบ ๆ */
/* ใส่ 100 ลงชีทก่อน แล้วค่อยใส่ 99 — ลำดับแถวในชีทจึงตรงข้ามกับลำดับเลข
   ถ้าโค้ดเลิกเรียงเมื่อไร รายการจะออกมาตามแถว (99 ก่อน) แล้วข้อสอบตกทันที
   ถ้าใส่เรียงตามเลขอยู่แล้ว การถอดโค้ดเรียงออกจะไม่มีอะไรฟ้องเลย */
[['ONIV26-100', 100], ['ONIV26-99', 99]].forEach(function (x) {
  var row = 0;
  for (var rr = DATA_ROW; rr <= docSh54.getMaxRows(); rr++) {
    if (!String(docSh54.cell(rr, 2).v || '').trim()) { row = rr; break; }
  }
  docSh54.cell(row, 2).v = x[0];
  docSh54.cell(row, 3).v = 'ใบเสร็จรับเงิน';
  docSh54.cell(row, 4).v = '2026-09-01';
  docSh54.cell(row, 17).v = x[1];
});
var seq99 = api54.findDocs({ type: 'ใบเสร็จรับเงิน' }).rows
  .map(function (d) { return d.no })
  .filter(function (n) { return n === 'ONIV26-99' || n === 'ONIV26-100' });
eq('100 ต้องมาก่อน 99 (เทียบเป็นตัวเลข ไม่ใช่เทียบตัวอักษร)',
  seq99, ['ONIV26-100', 'ONIV26-99']);
eq('ใบแจ้งหนี้: หนึ่งใบ อยู่ในกองยกเลิก', [c54['ใบแจ้งหนี้'].live,
  c54['ใบแจ้งหนี้'].revised, c54['ใบแจ้งหนี้'].dead], [0, 0, 1]);
eq('ใบเสนอราคา: ใช้ได้ตามปกติ', [c54['ใบเสนอราคา'].live,
  c54['ใบเสนอราคา'].revised, c54['ใบเสนอราคา'].dead], [1, 0, 0]);

console.log('\n   ไม่มีช่องสูตรถูกเขียนทับเลยตลอดหมวดนี้');
var over54 = [];
for (var nm54 in fx54.sheets) over54 = over54.concat(fx54.sheets[nm54].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over54, []);

/* ====== 55. บิลเงินสด — เอกสารคนละชนิด คนละชุดเลข ไม่มี VAT

   เจ้าของร้านเจอสามเรื่องพร้อมกัน: กด "เสีย VAT" ผิดทั้งที่ขายแบบไม่มีภาษี ·
   เลขใบไปปนกับชุดใบกำกับภาษี · และหาบิลเงินสดในแอปไม่เจอ
   ทั้งสามเรื่องมีรากเดียวกัน — บิลเงินสดเคยไม่ใช่ชนิดเอกสาร เป็นแค่ติ๊ก "ไม่คิด VAT"
   บนใบเสร็จ/ใบกำกับภาษี ซึ่งกินเลขชุด ONIV และยังพิมพ์คำว่าใบกำกับภาษีบนหัวใบ */
console.log('\n55. บิลเงินสด แยกชนิด แยกชุดเลข');

var fx55 = FS.build();
var api55 = FS.load(fx55, {});
api55.setup();

var o55 = api55.createOrder(order({ cust: 'ลูกค้าเงินสด',
  items: [{ sku: 'SKU-141', qty: 1, price: 1000 }] }));
var rec55 = api55.issueDoc({ type: 'rec', orderNo: o55.no,
  cust: { name: 'ลูกค้าเงินสด' }, by: 'AEY', clientKey: 'dk-55-1' });
var cash55 = api55.issueDoc({ type: 'cash', orderNo: o55.no,
  cust: { name: 'ลูกค้าเงินสด' }, by: 'AEY', clientKey: 'dk-55-2' });

console.log('\n   เลขต้องมาคนละชุด ห้ามปนกับเล่มใบกำกับภาษี');
truthy2('ใบกำกับภาษีใช้ชุด ONIV', rec55.no.indexOf('ONIV26-') === 0);
truthy2('บิลเงินสดใช้ชุด CS', cash55.no.indexOf('CS26-') === 0);
eq('บิลเงินสดเริ่มนับของตัวเองจากหนึ่ง', cash55.no, 'CS26-00001');
truthy2('เลขสองใบไม่เท่ากัน', rec55.no !== cash55.no);

console.log('\n   ออกบิลเงินสดใบที่สองแล้วเลขต้องเดินในชุดตัวเอง ไม่ไปแตะ ONIV');
var o55b = api55.createOrder(order({ cust: 'ลูกค้าเงินสดสอง',
  items: [{ sku: 'SKU-141', qty: 1, price: 500 }] }));
var cash55b = api55.issueDoc({ type: 'cash', orderNo: o55b.no,
  cust: { name: 'ลูกค้าเงินสดสอง' }, by: 'AEY', clientKey: 'dk-55-3' });
eq('บิลเงินสดใบถัดไป', cash55b.no, 'CS26-00002');
var rec55b = api55.issueDoc({ type: 'rec', orderNo: o55b.no,
  cust: { name: 'ลูกค้าเงินสดสอง' }, by: 'AEY', clientKey: 'dk-55-4' });
eq('ชุด ONIV เดินต่อของตัวเอง ไม่ถูกบิลเงินสดกินเลข',
   Number(rec55b.no.replace('ONIV26-', '')), Number(rec55.no.replace('ONIV26-', '')) + 1);

console.log('\n   บิลเงินสดต้องไม่มีภาษีบนใบ');
eq('ไม่มีภาษี', cash55.doc.vat, 0);
eq('ยอดรวมเท่ากับยอดสินค้า', cash55.doc.total, cash55.doc.base);
eq('ชื่อชนิดที่ลงชีท', api55.findDocs({ q: cash55.no }).rows[0].type, 'บิลเงินสด');

console.log('\n   ใบกำกับภาษีที่กด VAT ผิด แก้ให้เป็นไม่มี VAT ไม่ได้');
/* เลขใบนั้นมาจากเล่มใบกำกับภาษี ถ้าแก้ให้กลายเป็นใบไม่มีภาษีทั้งที่ยังถือเลขเล่มนั้น
   เล่มจะมีใบที่ไม่ใช่ใบกำกับภาษีปนอยู่ตรงกลาง อธิบายตอนถูกตรวจไม่ได้ */
throws('แก้ใบภาษีให้ไม่มี VAT', function () {
  api55.reviseDoc({ no: rec55.no, why: 'ลูกค้าไม่เอาใบกำกับภาษี', novat: true,
    by: 'AEY', clientKey: 'rk-55-1' });
}, 'บิลเงินสด');
eq('ใบเดิมยังเป็นใบภาษีเหมือนเดิม ไม่ถูกแก้ค้างไว้ครึ่งทาง',
   api55.findDocs({ q: rec55.no }).rows[0].type, 'ใบเสร็จรับเงิน');

console.log('\n   แก้ใบปกติ (ไม่ยุ่งกับ VAT) ยังทำได้เหมือนเดิม');
var rv55 = api55.reviseDoc({ no: rec55.no, why: 'ลูกค้าขอแก้ชื่อบนใบ',
  cust: { name: 'ลูกค้าเงินสด (แก้ชื่อ)' }, by: 'AEY', clientKey: 'rk-55-2' });
eq('ยังเป็นเลขเดิม', rv55.no, rec55.no);

console.log('\n   แก้สถานะ VAT ของออเดอร์ได้ พร้อมคิดยอดใหม่ทั้งใบ');
/* กดรับ VAT ผิดตอนคีย์ออเดอร์ ของเดิมแก้ได้ทางเดียวคือเปิดชีทแก้เอง
   แล้วยอดสุทธิก็ไม่ได้คิดใหม่ตามให้ */
var o55c = api55.createOrder(order({ cust: 'ลูกค้ากด VAT ผิด', vat: true, ship: 0, discount: 0,
  items: [{ sku: 'SKU-141', qty: 1, price: 1000 }] }));
var hd55 = fx55.sheets['ออเดอร์_หัวบิล'];
var row55 = rowsWith(hd55, api55.SH.head.IN.no).filter(function (r) {
  return hd55.cell(r, api55.SH.head.IN.no).v === o55c.no;
})[0];
eq('ตอนแรกเป็นรับ VAT', String(hd55.cell(row55, api55.SH.head.IN.vat).v), 'รับ VAT');
var ed55 = api55.editOrderItems(o55c.no, [{ sku: 'SKU-141', qty: 1, price: 1000 }],
  'AEY', 'ck-55-vat', { vat: 'ไม่รับ VAT' });
eq('ระบบตอบกลับว่าเปลี่ยนเป็นไม่รับ VAT', ed55.vat, 'ไม่รับ VAT');
eq('ช่อง VAT ในชีทเปลี่ยนตาม', String(hd55.cell(row55, api55.SH.head.IN.vat).v), 'ไม่รับ VAT');
eq('ยอดสุทธิคิดใหม่ ไม่มีภาษีแล้ว', ed55.net, 1000);

console.log('\n   ไม่ส่ง vat มาก็ต้องไม่ไปแตะของเดิม');
var ed55b = api55.editOrderItems(o55c.no, [{ sku: 'SKU-141', qty: 2, price: 1000 }],
  'AEY', 'ck-55-vat2', {});
eq('ยังเป็นไม่รับ VAT เหมือนเดิม', String(hd55.cell(row55, api55.SH.head.IN.vat).v), 'ไม่รับ VAT');
eq('ยอดใหม่ยังไม่มีภาษี', ed55b.net, 2000);

console.log('\n   ไม่มีช่องสูตรถูกเขียนทับเลยตลอดหมวดนี้');
var over55 = [];
for (var nm55 in fx55.sheets) over55 = over55.concat(fx55.sheets[nm55].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over55, []);

/* ====== 56. ชีท ตั้งค่าแอป — เพิ่มค่าใหม่ต้องต่อท้าย ห้ามแทรกกลาง

   ตัวเขียนจับคู่ "ป้ายกับค่า" ด้วยลำดับแถว และไม่ทับค่าที่เจ้าของร้านกรอกไว้แล้ว
   แทรกแถวกลางรายการเมื่อไร ป้ายที่อยู่ต่ำกว่าเลื่อนลงหนึ่งแถว แต่ค่าอยู่ที่เดิม —
   ทุกค่าตั้งแต่จุดนั้นลงไปจับคู่กับป้ายผิดตัวทันที และไม่มีอะไรฟ้องเลย
   เกือบเกิดจริงตอนเพิ่มค่าของบิลเงินสด (230 ที่เป็นยกยอดเลขใบกำกับภาษี
   เกือบกลายเป็นคำนำหน้าเลขบิลเงินสด) */
console.log('\n56. ตั้งค่าแอป — ค่าที่กรอกไว้ต้องไม่เลื่อนไปอยู่ใต้ป้ายอื่น');

var fx56 = FS.build();
var api56 = FS.load(fx56, {});
api56.setup();
var app56 = fx56.sheets['ตั้งค่าแอป'];

/** อ่านชีทตั้งค่าเป็นคู่ ป้าย→ค่า ตามที่คนเปิดชีทจะอ่านเห็น */
function cfgPairs56() {
  var out = {};
  for (var r = DATA_ROW; r <= app56.getMaxRows(); r++) {
    var k = String(app56.cell(r, 1).v || '').trim();
    if (k) out[k] = app56.cell(r, 2).v;
  }
  return out;
}

var before56 = cfgPairs56();
truthy2('มีค่าตั้งต้นของยกยอดเลขใบกำกับภาษี', before56['ยกยอดเลขใบเสร็จ/ใบกำกับภาษีมาจาก'] === 230);
truthy2('มีคำนำหน้าเลขบิลเงินสด', before56['คำนำหน้าเลขบิลเงินสด'] === 'CS26-');
truthy2('มียกยอดเลขบิลเงินสด', before56['ยกยอดเลขบิลเงินสดมาจาก'] === 0);

console.log('\n   ลำดับป้ายต้องเป็นแบบ "ต่อท้ายเท่านั้น" เทียบกับของที่เคยปล่อยไปแล้ว');
/* ข้อสอบนี้เป็นรูปถ่ายของลำดับป้ายที่เคยส่งให้เจ้าของร้านไปแล้ว
   ของใหม่ต่อท้ายได้ไม่จำกัด แต่ห้ามแทรก ห้ามสลับ ห้ามลบของเดิม
   ทดสอบด้วยการ "กรอกค่าแล้วสั่ง setup ซ้ำ" ไม่พอ เพราะความเสียหายเกิดตอน
   โค้ดคนละรุ่นเจอกัน คือชีทถูกเขียนด้วยลำดับเก่า แล้วมาสั่ง setup ด้วยลำดับใหม่
   ในการรันเดียวมีโค้ดรุ่นเดียว จึงต้องล็อกที่ตัวลำดับตรง ๆ */
var SHIPPED56 = ["ชื่อผู้ส่ง","ที่อยู่ผู้ส่ง","เบอร์โทรผู้ส่ง","ค่าจัดส่งเริ่มต้น","ส่งฟรีเมื่อยอดถึง",
  "ค่าธรรมเนียมเก็บปลายทาง","ลิงก์ LINE ของร้าน","รายชื่อพนักงาน","หัวใบปะหน้า บรรทัด 1",
  "หัวใบปะหน้า บรรทัด 2","ชื่อบริษัท (ใบกำกับภาษี)","ชื่อบริษัท ภาษาอังกฤษ",
  "ชื่อบริษัท แบบสั้น (ช่องเซ็น)","ที่อยู่บริษัท (ใบกำกับภาษี)","เลขประจำตัวผู้เสียภาษีบริษัท",
  "สำนักงานใหญ่ / สาขา","เบอร์โทรบริษัท","แฟกซ์บริษัท","มือถือบริษัท","อีเมลบริษัท",
  "เว็บไซต์บริษัท","ชื่อผู้เสนอ/พนักงานขาย บนเอกสาร","อีเมลผู้เสนอ บนเอกสาร","เลขที่บัญชีธนาคาร",
  "ข้อความขอบคุณท้ายหัวเอกสาร","ข้อความในช่องหมายเหตุ","ราคาสินค้ารวม VAT แล้วหรือยัง",
  "คำนำหน้าเลขใบเสร็จ/ใบกำกับภาษี","คำนำหน้าเลขใบแจ้งหนี้","คำนำหน้าเลขใบเสนอราคา",
  "คำนำหน้าเลขใบรับเงินมัดจำ","ยกยอดเลขใบเสร็จ/ใบกำกับภาษีมาจาก","ยกยอดเลขใบแจ้งหนี้มาจาก",
  "ยกยอดเลขใบเสนอราคามาจาก","ยกยอดเลขใบรับเงินมัดจำมาจาก","ใบเสนอราคายืนราคากี่วัน",
  "ลายเซ็นผู้รับเงิน/พนักงานขาย","ลายเซ็นผู้มีอำนาจลงนาม",
  "คำนำหน้าเลขบิลเงินสด","ยกยอดเลขบิลเงินสดมาจาก"];

var labels56 = [];
for (var rl56 = DATA_ROW; rl56 <= app56.getMaxRows(); rl56++) {
  var kl56 = String(app56.cell(rl56, 1).v || '').trim();
  if (kl56) labels56.push(kl56);
}
eq('ป้ายเดิมทุกตัวยังอยู่ที่แถวเดิมเป๊ะ', labels56.slice(0, SHIPPED56.length), SHIPPED56);
truthy2('ของใหม่ต่อท้าย ไม่ได้แทรกกลาง', labels56.length >= SHIPPED56.length);
eq('บัญชีรับเงินอยู่ท้ายรายการ', labels56.slice(SHIPPED56.length),
   ['ธนาคารที่รับเงิน บิลมี VAT', 'ชื่อบัญชี บิลมี VAT', 'เลขบัญชี บิลมี VAT',
    'พร้อมเพย์ บิลมี VAT', 'ธนาคารที่รับเงิน บิลไม่มี VAT', 'ชื่อบัญชี บิลไม่มี VAT',
    'เลขบัญชี บิลไม่มี VAT', 'พร้อมเพย์ บิลไม่มี VAT',
    'ลิงก์แอพธนาคาร บิลมี VAT', 'ลิงก์แอพธนาคาร บิลไม่มี VAT',
    'คำนำหน้าเลขใบวางบิล', 'เครดิตกี่วัน (ใบวางบิล)',
    'ลิงก์เว็บแอปสำหรับลูกค้า',
    /* แถวตั้งค่าหน้าร้าน เดิมมีแต่ setupShopPages ที่สร้างให้ setup ไม่เคยเรียก
       คนที่สั่ง setup ตามที่บอกจึงไม่ได้แถวเหล่านี้เลย ต่อท้ายให้ setup ด้วยแล้ว */
    'เปิดรับออเดอร์หน้าเว็บ', 'ออเดอร์จากเว็บ', 'โลโก้ร้าน (ลิงก์รูป)',
    'ภาพหัวหน้าร้าน (ลิงก์รูป)', 'ลิงก์แผนที่ร้าน',
    'อีเมลแจ้งเตือนออเดอร์จากเว็บ', 'วงเงินสูงสุดเก็บเงินปลายทาง']);

/* บัญชีชื่อบุคคลต้องไม่หลุดขึ้นโค้ดที่เปิดดูได้จากข้างนอก
   ค่าตั้งต้นของชุด "ไม่มี VAT" จึงต้องว่างทั้งสี่ช่อง ให้ไปกรอกในชีทเอา */
var novat56 = {};
for (var rn56 = DATA_ROW; rn56 <= app56.getMaxRows(); rn56++) {
  var kn56 = String(app56.cell(rn56, 1).v || '').trim();
  if (/บิลไม่มี VAT$/.test(kn56)) novat56[kn56] = app56.cell(rn56, 2).v;
}
eq('บัญชีที่ไม่มี VAT เว้นว่างไว้ ไม่ฝังลงโค้ด',
   Object.keys(novat56).map(function (k) { return novat56[k]; }), ['', '', '', '', '']);
/* ลิงก์ธนาคารก็ต้องว่างทั้งคู่ ธนาคารเปลี่ยนลิงก์เองได้ตลอด ฝังไว้แล้วตายเงียบ */
var lk56 = [];
for (var rk56 = DATA_ROW; rk56 <= app56.getMaxRows(); rk56++) {
  if (/^ลิงก์แอพธนาคาร/.test(String(app56.cell(rk56, 1).v || '').trim())) {
    lk56.push(app56.cell(rk56, 2).v);
  }
}
eq('ลิงก์แอพธนาคารเว้นว่างไว้ ไม่ฝังลงโค้ด', lk56, ['', '']);

console.log('\n   เจ้าของร้านกรอกค่าเอง แล้วสั่ง setup ซ้ำ ค่าต้องอยู่ใต้ป้ายเดิม');
/* ค่าที่คนกรอกเองคือค่าที่เสียหายที่สุดถ้าเลื่อน เพราะไม่มีใครจำได้ว่าเดิมกรอกอะไรไว้ */
var mark56 = {
  'ที่อยู่ผู้ส่ง': '99/9 ถนนทดสอบ',
  'ยกยอดเลขใบเสร็จ/ใบกำกับภาษีมาจาก': 277,
  'คำนำหน้าเลขใบแจ้งหนี้': 'IVX26-',
  'ใบเสนอราคายืนราคากี่วัน': 15,
  'ลายเซ็นผู้มีอำนาจลงนาม': '[[1,2],[3,4]]'
};
for (var r56 = DATA_ROW; r56 <= app56.getMaxRows(); r56++) {
  var lab56 = String(app56.cell(r56, 1).v || '').trim();
  if (Object.prototype.hasOwnProperty.call(mark56, lab56)) app56.cell(r56, 2).v = mark56[lab56];
}
api56.setup();
var after56 = cfgPairs56();
var moved56 = [];
for (var k56 in mark56) if (after56[k56] !== mark56[k56]) moved56.push(k56 + '→' + after56[k56]);
eq('ไม่มีค่าไหนเลื่อนไปอยู่ใต้ป้ายอื่น', moved56, []);

console.log('\n   และค่าตั้งต้นอื่น ๆ ก็ต้องไม่ขยับตาม');
var drift56 = [];
for (var k56b in before56) {
  if (Object.prototype.hasOwnProperty.call(mark56, k56b)) continue;
  if (after56[k56b] !== before56[k56b]) drift56.push(k56b);
}
eq('ป้ายทุกตัวยังคู่กับค่าเดิมของมัน', drift56, []);

console.log('\n   ค่าที่ระบบอ่านไปใช้จริงต้องตรงกับที่เห็นในชีท');
var cfg56 = api56.appCfg_();
eq('คำนำหน้าเลขบิลเงินสด', cfg56.docPrefix.cash, 'CS26-');
eq('คำนำหน้าเลขใบกำกับภาษีไม่ถูกสลับ', cfg56.docPrefix.rec, 'ONIV26-');
eq('ยกยอดเลขใบกำกับภาษีคือที่กรอกไว้', cfg56.docStart.rec, 277);
eq('คำนำหน้าเลขใบแจ้งหนี้คือที่กรอกไว้', cfg56.docPrefix.inv, 'IVX26-');

console.log('\n   ไม่มีช่องสูตรถูกเขียนทับเลยตลอดหมวดนี้');
var over56 = [];
for (var nm56 in fx56.sheets) over56 = over56.concat(fx56.sheets[nm56].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over56, []);

/* ====== 57. ของแถม ราคา 0 ต้องเป็นศูนย์จริงทุกที่ที่อ่านออเดอร์

   เกิดขึ้นจริงกับใบ ONIV26-00279: Adapter ER-11mm ที่ตั้งใจแจกฟรี
   ยอดในชีทถูก (ชีทคิดจากช่องราคาขายจริงตรง ๆ) แต่บนใบกำกับภาษีคิด 225 บาท
   เพราะตัวอ่านออเดอร์เขียนว่า (ราคาขายจริง || ราคามาตรฐาน) — 0 เป็นค่าเท็จ
   ในจาวาสคริปต์ ของแถมจึงถูกอ่านกลับมาเป็นราคาป้ายทุกครั้ง

   "ช่องว่าง" กับ "เลขศูนย์" ไม่ใช่เรื่องเดียวกัน และนี่คือที่ที่ความต่างนั้นเป็นเงินจริง */
console.log('\n57. ของแถมราคา 0 ต้องไม่ถูกคิดเงินย้อนหลัง');

var fx57 = FS.build();
var api57 = FS.load(fx57, {});
api57.setup();

/* SKU-143 มีราคามาตรฐานในฐานสินค้า ตั้งราคาขายจริงเป็น 0 = แจกฟรี */
var o57 = api57.createOrder(order({ cust: 'ลูกค้าได้ของแถม', ship: 0, discount: 0, vat: false,
  items: [{ sku: 'SKU-141', qty: 2, price: 79 }, { sku: 'SKU-143', qty: 1, price: 0 }] }));
eq('ยอดสินค้าในชีทคิดของแถมเป็นศูนย์', o57.subtotal, 158);

console.log('\n   อ่านออเดอร์กลับมา ของแถมต้องยังเป็นศูนย์');
var read57 = api57.getOrders(0).filter(function (x) { return x.no === o57.no })[0];
eq('ราคาของแถมที่อ่านกลับมา',
   read57.items.filter(function (i) { return i.sku === 'SKU-143' })[0].price, 0);
eq('ราคาบรรทัดปกติไม่ถูกแตะ',
   read57.items.filter(function (i) { return i.sku === 'SKU-141' })[0].price, 79);

console.log('\n   ออกใบกำกับภาษี ของแถมต้องขึ้นเป็น 0 บนกระดาษ');
var d57 = api57.issueDoc({ type: 'rec', orderNo: o57.no, cust: { name: 'ลูกค้าได้ของแถม' },
  by: 'AEY', clientKey: 'dk-57-1' });
var free57 = d57.doc.lines.filter(function (l) { return /Endmill|End Mill|SKU-143/.test(l.name) });
/* ใบเสร็จ/ใบกำกับภาษีบวก VAT ตอนออกใบ (158 × 1.07) — ที่ตรวจตรงนี้คือ
   "ของแถมไม่ถูกคิดเงิน" ไม่ใช่เรื่องภาษี จึงดูที่ผลรวมของบรรทัดก่อนภาษี */
eq('ผลรวมบรรทัดบนใบ = ยอดสินค้าจริง ไม่รวมของแถม',
   d57.doc.lines.reduce(function (a, l) { return a + l.amount }, 0), 158);
eq('ฐานภาษีบนใบคือ 158 ไม่ใช่ 158 + ราคาป้ายของแถม', d57.doc.base, 158);

console.log('\n   แก้บรรทัดที่คิดเงินมาแล้วให้เป็นของแถม แล้วแก้ใบตามด้วย');
/* นี่คือทางที่เจ้าของร้านต้องเดินจริงตอนเจอปัญหา */
var o57b = api57.createOrder(order({ cust: 'ลูกค้าคิดเงินผิด', ship: 0, discount: 0, vat: false,
  items: [{ sku: 'SKU-141', qty: 2, price: 79 }, { sku: 'SKU-143', qty: 1, price: 225 }] }));
var d57b = api57.issueDoc({ type: 'rec', orderNo: o57b.no, cust: { name: 'ลูกค้าคิดเงินผิด' },
  by: 'AEY', clientKey: 'dk-57-2' });
eq('ใบแรกคิดเงินของแถมไปด้วย', d57b.doc.base, 383);
var ed57 = api57.editOrderItems(o57b.no,
  [{ sku: 'SKU-141', qty: 2, price: 79 }, { sku: 'SKU-143', qty: 1, price: 0 }],
  'AEY', 'ck-57-1', { reviseDocs: true });
eq('ยอดสินค้าใหม่ไม่รวมของแถม', ed57.subtotal, 158);
eq('แก้ใบเลขเดิมให้ ไม่ได้กินเลขใหม่', ed57.docs, [d57b.no + ' → 169.06']);
var got57 = api57.getDoc(d57b.no);
eq('ยอดบนใบลดลงเหลือเฉพาะของที่คิดเงินจริง', got57.doc.base, 158);
eq('บรรทัดของแถมบนใบเป็นศูนย์',
   got57.doc.lines.filter(function (l) { return l.amount === 0 }).length, 1);
eq('และยังเป็นใบที่มีภาพถ่ายจริง พิมพ์ซ้ำได้ใบเดิม', got57.exact, true);

console.log('\n   เว้นช่องราคาว่างไว้ ต้องยังใช้ราคามาตรฐานเหมือนเดิม');
/* ความต่างระหว่างว่างกับศูนย์ต้องยังอยู่ ไม่ใช่แก้อันหนึ่งแล้วพังอีกอัน */
var o57c = api57.createOrder(order({ cust: 'ลูกค้าราคาป้าย', ship: 0, discount: 0, vat: false,
  items: [{ sku: 'SKU-143', qty: 1, price: '' }] }));
var read57c = api57.getOrders(0).filter(function (x) { return x.no === o57c.no })[0];
truthy2('เว้นว่างแล้วได้ราคามาตรฐาน ไม่ใช่ศูนย์', read57c.items[0].price > 0);
eq('และยอดสินค้าเท่ากับราคามาตรฐาน', o57c.subtotal, read57c.items[0].price);

console.log('\n   ไม่มีช่องสูตรถูกเขียนทับเลยตลอดหมวดนี้');
var over57 = [];
for (var nm57 in fx57.sheets) over57 = over57.concat(fx57.sheets[nm57].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over57, []);

/* ====== 58. ใบวางบิล — ใบเดียวรวมหลายบิลของลูกค้ารายเดียว ====== */
console.log('\n58. ใบวางบิล');

var fx58 = FS.build();
var api58 = FS.load(fx58, {});
api58.setup();

function bill58(cust, price, key) {
  var o = api58.createOrder(order({ cust: cust, ship: 0, discount: 0, vat: true,
    items: [{ sku: 'SKU-141', qty: 1, price: price }] }));
  return api58.issueDoc({ type: 'rec', orderNo: o.no, cust: { name: cust },
    po: 'PO-' + key, terms: 'เครดิต 30 วัน', by: 'AEY', clientKey: 'dk-58-' + key }).no;
}
var A58 = bill58('บริษัท ก จำกัด', 1000, 'a');
var B58 = bill58('บริษัท ก จำกัด', 2000, 'b');
var C58 = bill58('บริษัท ข จำกัด', 3000, 'c');

var cand58 = api58.billCandidates('บริษัท ก จำกัด');
eq('เห็นเฉพาะใบของลูกค้ารายที่เลือก', cand58.rows.map(function (r) { return r.no }).sort(),
   [A58, B58].sort());
truthy2('มีรายชื่อลูกค้าให้เลือกครบทุกราย', cand58.custs.length >= 2);
eq('ยังไม่มีใบไหนถูกวางบิล',
   cand58.rows.filter(function (r) { return r.billedOn }).length, 0);
truthy2('เลข PO ติดมาด้วย ใบวางบิลต้องใช้', !!cand58.rows[0].po);

/* เช็คก่อนออกใบแรก ตอนที่ยังไม่มีใบไหนถูกวางบิล ไม่งั้นจะไปติดด่านกันวางซ้ำก่อน
   แล้วข้อสอบจะผ่านด้วยเหตุผลผิด ๆ โดยที่ด่านกันลูกค้าปนกันไม่เคยถูกทดสอบเลย */
console.log('\n   ใบวางบิลใบเดียวต้องเป็นของลูกค้ารายเดียว');
throws('เลือกข้ามลูกค้าไม่ได้', function () {
  api58.issueBill({ docs: [C58, A58], by: 'AEY', clientKey: 'bl-58-3' });
}, 'ลูกค้าหลายราย');

console.log('\n   ออกใบวางบิล');
var made58 = api58.issueBill({ docs: [A58, B58], cust: 'บริษัท ก จำกัด',
  contact: 'K. ทดสอบ', contactTel: '02-000-0000', by: 'AEY', clientKey: 'bl-58-1' });
truthy2('เลขใบวางบิลรูปแบบ BLyymmdd-nnn', /^BL\d{6}-\d{3}$/.test(made58.no));
eq('รวมสองใบ', made58.doc.count, 2);
eq('ยอดรวมเท่าผลบวกของสองใบ', made58.doc.total,
   Math.round((cand58.rows[0].total + cand58.rows[1].total) * 100) / 100);

var docSheet58 = fx58.sheets['เอกสาร'];
var billRow58 = 0;
for (var r58 = DATA_ROW; r58 <= docSheet58.getMaxRows(); r58++) {
  if (String(docSheet58.cell(r58, 2).v || '') === made58.no) { billRow58 = r58; break; }
}
truthy2('ใบวางบิลถูกจดในทะเบียนเอกสารด้วย', billRow58 > 0);
eq('ชนิดเอกสารเขียนว่าใบวางบิล', docSheet58.cell(billRow58, 3).v, 'ใบวางบิล');
eq('ไม่ผูกกับออเดอร์ใบใดใบหนึ่ง', String(docSheet58.cell(billRow58, 5).v || ''), '');

console.log('\n   ห้ามวางบิลใบเดิมซ้ำ — ลูกค้าจ่ายซ้ำคือความเสียหายจริง');
var cand58b = api58.billCandidates('บริษัท ก จำกัด');
eq('ใบที่วางไปแล้วถูกติดธงว่าอยู่ในใบไหน',
   cand58b.rows.filter(function (r) { return r.billedOn === made58.no }).length, 2);
throws('วางซ้ำไม่ได้', function () {
  api58.issueBill({ docs: [A58], cust: 'บริษัท ก จำกัด', by: 'AEY', clientKey: 'bl-58-2' });
}, 'ถูกวางบิลไปแล้ว');

console.log('\n   ยกเลิกใบวางบิลแล้ว ใบข้างในต้องกลับมาวางใหม่ได้');
api58.voidDoc(made58.no, 'ลูกค้าขอให้แยกใบใหม่', 'AEY');
var cand58c = api58.billCandidates('บริษัท ก จำกัด');
eq('ธงหลุดออกหมด', cand58c.rows.filter(function (r) { return r.billedOn }).length, 0);
var made58d = api58.issueBill({ docs: [A58, B58], cust: 'บริษัท ก จำกัด',
  by: 'AEY', clientKey: 'bl-58-4' });
truthy2('วางใหม่ได้', !!made58d.no);

console.log('\n   เลือกใบที่ไม่มีจริง ต้องล้ม ไม่ใช่ข้ามเงียบ ๆ');
throws('ใบที่ไม่มีในทะเบียน', function () {
  api58.issueBill({ docs: ['ONIV26-99999'], by: 'AEY', clientKey: 'bl-58-5' });
}, 'ไม่พบใบพวกนี้');
throws('ไม่เลือกอะไรเลย', function () {
  api58.issueBill({ docs: [], by: 'AEY', clientKey: 'bl-58-6' });
}, 'ยังไม่ได้เลือก');

console.log('\n   กดสองครั้งด้วยกุญแจเดิม ต้องได้ใบเดิม ไม่ใช่ใบใหม่');
/* ------------------------------------------ แก้ใบวางบิลที่ยังไม่ได้ส่ง

   ของจริง: เจ้าของร้านกด "แก้ไขใบ" กับ BL260928-001 แล้วขึ้น
   "ใบ BL260928-001 ไม่ได้อ้างออเดอร์ไว้ จึงประกอบใหม่ให้ไม่ได้"
   เพราะตัวแก้ใบวิ่งไปหาออเดอร์เสมอ แต่ใบวางบิลไม่ได้ผูกกับออเดอร์ใบเดียว
   มันรวมใบขายหลายใบไว้ ทั้งที่ทุกอย่างที่ต้องใช้อยู่ในตัวใบเองอยู่แล้ว      */
console.log('\n   แก้ใบวางบิลที่ยังไม่ได้ส่ง — เลขใบเดิม ยอดต้องไม่ขยับ');
var docS58 = fx58.sheets['เอกสาร'];
function docRowOf58(no) {
  return rowsWith(docS58, api58.SH.doc.IN.no).filter(function (r) {
    return String(docS58.cell(r, api58.SH.doc.IN.no).v) === no;
  })[0];
}
var blRow58 = docRowOf58(made58d.no);
var blTotalWas = Number(docS58.cell(blRow58, api58.SH.doc.IN.total).v);

var rev58 = api58.reviseDoc({
  no: made58d.no, why: 'เลข PO พิมพ์ตกไปหนึ่งหลัก',
  po: 'PO26/08-0092', contact: 'K. จีรยา', contactTel: '038-538997-8',
  by: 'AEY'
});
eq('แก้ได้ ไม่ตายเพราะไม่มีออเดอร์', rev58.no, made58d.no);
eq('เลขใบไม่เปลี่ยน ไม่กินเลขใหม่',
   String(docS58.cell(blRow58, api58.SH.doc.IN.no).v), made58d.no);
/* ใบวางบิลต้องเท่ากับใบขายที่ลูกค้าถืออยู่เป๊ะ คิดใหม่จากออเดอร์เมื่อไรคือพัง */
eq('ยอดไม่ขยับแม้แต่สตางค์เดียว',
   Number(docS58.cell(blRow58, api58.SH.doc.IN.total).v), blTotalWas);
eq('เลข PO ที่แก้ลงชีทจริง',
   String(docS58.cell(blRow58, api58.SH.doc.IN.po).v), 'PO26/08-0092');
truthy2('จดไว้ว่าแก้ครั้งที่เท่าไร เพราะอะไร',
   /แก้ไขครั้งที่ 1/.test(String(docS58.cell(blRow58, api58.SH.doc.IN.revise).v)) &&
   /พิมพ์ตกไปหนึ่งหลัก/.test(String(docS58.cell(blRow58, api58.SH.doc.IN.revise).v)));

console.log('\n   แก้แล้วต้องยังพิมพ์ซ้ำได้ — ภาพถ่ายใบต้องเป็นรูปเดิม');
/* เขียนภาพถ่ายผิดรูปเมื่อไร พิมพ์ซ้ำจะพัง และจะรู้ตอนลูกค้ารออยู่แล้ว */
var back58 = api58.getDoc(made58d.no);
eq('พิมพ์ซ้ำได้ และยังเป็นใบวางบิล', back58.doc.type, 'bill');
eq('รายการใบที่รวมไว้ยังครบเหมือนเดิม', back58.doc.lines.length, 2);
eq('ยอดในภาพถ่ายตรงกับที่บันทึกไว้', back58.doc.total, blTotalWas);
eq('ผู้ติดต่อที่เพิ่งแก้ติดมากับใบด้วย', back58.meta.contact, 'K. จีรยา');

console.log('\n   แก้เงื่อนไขชำระเงิน วันครบกำหนดต้องขยับตาม');
var due58was = back58.doc.lines[0].due;
api58.reviseDoc({ no: made58d.no, why: 'ลูกค้าขอเครดิต 60 วัน',
                  terms: 'เครดิต 60 วัน', by: 'AEY' });
var back58b = api58.getDoc(made58d.no);
truthy2('วันครบกำหนดเลื่อนออกไปจริง', String(back58b.doc.lines[0].due) > String(due58was));
eq('แต่ยอดยังเท่าเดิม', back58b.doc.total, blTotalWas);

var again58 = api58.issueBill({ docs: [A58, B58], cust: 'บริษัท ก จำกัด',
  by: 'AEY', clientKey: 'bl-58-4' });
eq('ได้เลขเดิม', again58.no, made58d.no);
eq('และบอกว่าเป็นการกดซ้ำ', again58.repeat, true);

console.log('\n   พิมพ์ซ้ำใบวางบิลได้จากภาพถ่าย ไม่ต้องพึ่งออเดอร์');
/* ใบวางบิลไม่ผูกกับออเดอร์ใบใดใบหนึ่ง ถ้าพิมพ์ซ้ำต้องไปหาออเดอร์ จะพิมพ์ไม่ได้ตลอดกาล */
var rp58 = api58.getDoc(made58d.no);
eq('ได้ใบเดิมเป๊ะจากภาพถ่าย', rp58.exact, true);
eq('เนื้อในเป็นรายการเอกสารสองบรรทัด', rp58.doc.lines.length, 2);
eq('ชนิดยังเป็นใบวางบิล', rp58.doc.type, 'bill');
eq('ยอดรวมเท่าตอนออกใบ', rp58.doc.total, made58d.doc.total);
truthy2('บรรทัดมีวันครบกำหนดติดมาด้วย', !!rp58.doc.lines[0].due);

console.log('\n   ไม่มีช่องสูตรถูกเขียนทับ');
var over58 = [];
for (var nm58 in fx58.sheets) over58 = over58.concat(fx58.sheets[nm58].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over58, []);

/* ------------------------------------------------ 59. ยอดล็อตไม่ตรงกับสต๊อก */
console.log('\n59. บอกให้ได้ว่า SKU ไหนยอดล็อตไม่ตรงกับสต๊อก และไม่ตรงเพราะอะไร');
/* ช่อง I3 ของชีท ล็อตสินค้า นับจำนวน SKU ที่เพี้ยนไว้ แต่บอกแค่ตัวเลข
   เจ้าของร้านเห็นเลข 4 ก็รู้แค่ว่ามีปัญหา ไม่รู้ว่าตัวไหน ต้องไล่ดูเองร้อยกว่าแถว
   คำเตือนที่ไม่บอกว่าตัวไหนคือคำเตือนที่ลงมือแก้ไม่ได้ (เจอของจริง 16 ก.ย. 69) */
var fx59 = FS.build({ lots: [
  { sku: 'CHEM-001', lotNo: 'L-59a', exp: '2027-01-01', recv: '2026-01-01', qty: 100 },
  { sku: 'SKU-141', lotNo: 'L-59b', exp: '2027-01-01', recv: '2026-01-01', qty: 40 },
  { sku: 'CHEM-999', lotNo: 'L-59c', exp: '2027-01-01', recv: '2026-01-01', qty: 7 }
] });
var api59 = FS.load(fx59);
var st59 = fx59.sheets['สต๊อกคงเหลือ'];
function setStock59(sku, open, got, adj, sold) {
  for (var r = DATA_ROW; r <= 150; r++) {
    if (String(st59.cell(r, 2).v || '') !== sku) continue;
    st59.cell(r, 5).v = open; st59.cell(r, 6).v = got;
    st59.cell(r, 7).v = adj;  st59.cell(r, 8).v = sold;
    st59.cell(r, 9).v = open + got - adj - sold;
    return true;
  }
  return false;
}
/* CHEM-001 — ลงล็อต 100 ไว้ แต่ยังไม่ได้ลง รับเข้า คู่กัน (อาการที่เจอจริง) */
truthy2('ตั้งฉากทดสอบที่ CHEM-001 ได้', setStock59('CHEM-001', 0, 0, 0, 0));
/* SKU-141 — ของเข้าตรงกัน แต่ขายไปแล้ว 5 โดยล็อตไม่ถูกตัด */
truthy2('ตั้งฉากทดสอบที่ SKU-141 ได้', setStock59('SKU-141', 40, 0, 0, 5));
/* CHEM-999 — มีล็อตแต่ไม่มีตัวนี้ในชีทสต๊อกเลย ต้องไม่เงียบ */

var rep59 = api59.checkLotStock();
truthy2('บอกจำนวน SKU ที่เพี้ยน', /ไม่ตรงกับสต๊อก 3 SKU/.test(rep59));
truthy2('เรียกชื่อ SKU ตัวที่เพี้ยนออกมาเลย', /CHEM-001/.test(rep59) && /SKU-141/.test(rep59));
truthy2('กางตัวเลขทั้งสองฝั่งให้ดู', /ล็อต   : รับ 100/.test(rep59) && /ยกมา 0 \+ รับเข้า 0/.test(rep59));
truthy2('บอกว่าต่างกันกี่ชิ้น', /ต่างกัน : 100 ชิ้น/.test(rep59));
truthy2('ชี้ว่า CHEM-001 ยังไม่ได้ลงรับเข้า', /ยังไม่ได้ลง รับเข้า/.test(rep59));
truthy2('ชี้ว่า SKU-141 ขายไปแล้วแต่ล็อตไม่ถูกตัด', /ขายไปแล้วแต่ล็อตไม่ถูกตัด/.test(rep59));
truthy2('ล็อตที่ไม่มี SKU ในชีทสต๊อกก็ต้องฟ้อง',
  /CHEM-999 : มีล็อต 1 ล็อต คงเหลือ 7 แต่ไม่มี SKU นี้ในชีท/.test(rep59));
truthy2('เตือนไม่ให้ไปพิมพ์ทับช่องสูตร', /ไม่ต้องไปพิมพ์ทับช่องคงเหลือ/.test(rep59));

console.log('\n   สต๊อกติดลบต้องฟ้อง แม้ SKU นั้นจะไม่มีล็อตเลยสักล็อต');
/* ของจริง: SKU-169 กับ SKU-170 รับมาพร้อมกัน 6,000 ชิ้น แต่เปิดล็อตไว้ตัวเดียว
   ตัวที่ไม่ได้เปิดล็อตไม่มีอะไรให้เทียบกับทะเบียนล็อต จึงหลุดรายงานไปเงียบ ๆ
   ทั้งที่ยอดพังหนักกว่า — สต๊อกติดลบคือหลักฐานว่าขายของที่ระบบไม่รู้ว่ามี */
truthy2('ตั้งฉากสินค้าที่ไม่มีล็อตเลยแต่สต๊อกติดลบ', setStock59('SKU-143', 0, 0, 0, 6));
truthy2('และตัวที่มีล็อตแต่ติดลบด้วย', setStock59('CHEM-001', 0, 0, 0, 5));
var neg59 = api59.checkLotStock();
truthy2('ฟ้องว่าสต๊อกติดลบ', /สต๊อกติดลบ/.test(neg59));
truthy2('เรียกชื่อตัวที่ติดลบออกมา', /SKU-143 : คงเหลือ -6/.test(neg59));
truthy2('บอกด้วยว่าตัวนี้ไม่มีล็อตเลย', /SKU-143[^\n]*ไม่มีล็อตในทะเบียนเลย/.test(neg59));
/* กล่อง Log ของ Apps Script เปิดมาให้ดูบรรทัดท้ายสุด ของยาวต้องเลื่อนขึ้นไปหาเอง
   เรื่องด่วนอยู่แต่หัวอย่างเดียวคือคนเปิดดูแล้วไม่เห็น เท่ากับไม่ได้เตือน */
truthy2('มีสรุปปิดท้ายให้เห็นโดยไม่ต้องเลื่อน', /── สรุป ──/.test(neg59));
truthy2('สรุปท้ายบอกจำนวนและชื่อ SKU ที่ติดลบ',
  /⚠ สต๊อกติดลบ 2 SKU \([^)]*SKU-143[^)]*\)/.test(neg59));
truthy2('และบอกให้เลื่อนขึ้นไปดูรายละเอียด', /เลื่อนขึ้นไปบนสุด/.test(neg59));
truthy2('สรุปอยู่ท้ายสุดจริง ๆ', neg59.trim().indexOf('── สรุป ──') > neg59.length / 2);
truthy2('ขึ้นก่อนเรื่องยอดล็อตไม่ตรง เพราะต้องแก้ก่อน',
  neg59.indexOf('สต๊อกติดลบ') < neg59.indexOf('ยอดล็อตไม่ตรงกับสต๊อก'));
truthy2('ตัวที่มีล็อตและติดลบก็ยังอยู่ในรายการติดลบด้วย', /CHEM-001 : คงเหลือ -5/.test(neg59));
truthy2('แต่ไม่ไปติดป้ายว่าไม่มีล็อตให้ตัวที่มีล็อต',
  !/CHEM-001[^\n]*ไม่มีล็อตในทะเบียนเลย/.test(neg59));
setStock59('SKU-143', 6, 0, 0, 6);

console.log('\n   ชีทที่ยอดตรงกันต้องไม่ฟ้องผิด ๆ');
setStock59('CHEM-001', 100, 0, 0, 0);
setStock59('SKU-141', 40, 0, 0, 0);
fx59.sheets['ล็อตสินค้า'].cell(DATA_ROW + 2, 2).v = '';   /* เอาล็อตที่ไม่มีในฐานสินค้าออก */
fx59.sheets['ล็อตสินค้า'].cell(DATA_ROW + 2, 9).v = '';
var ok59 = api59.checkLotStock();
truthy2('บอกว่าตรงกันหมด', /ตรงกับยอดสต๊อกทุก SKU/.test(ok59));
truthy2('ไม่มีปัญหาแล้วสรุปท้ายก็ต้องบอกว่าไม่มี',
  /ไม่มี SKU ไหนสต๊อกติดลบ/.test(ok59) && /ยอดล็อตตรงกับสต๊อกทุกตัว/.test(ok59));
truthy2('ไม่หลงเรียกชื่อ SKU ที่ไม่ได้เพี้ยน', !/CHEM-001|SKU-141/.test(ok59));

console.log('\n   ไม่มีช่องสูตรถูกเขียนทับ');
var over59 = [];
for (var nm59 in fx59.sheets) over59 = over59.concat(fx59.sheets[nm59].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over59, []);

/* ----------------------------------------------- 60. เติมน้ำยาประจำวัน */
console.log('\n60. เติมน้ำยา — กรอกจากถัง 200 ลิตรใส่ขวดขาย ทำทุกวัน หลายขนาด');
/* ที่ร้านกรอกน้ำยาใส่ขวดทุกวัน แต่หน้ารับเข้าเดิมคีย์ได้ทีละตัวและบังคับใส่เลขล็อต
   ใช้กับงานประจำวันไม่ไหว พนักงานเลยไปจดใส่ชีทแยก กลายเป็นของชิ้นเดียวถูกจดสองที่
   ที่ไม่คุยกัน ยอดสองฝั่งห่างขึ้นทุกวัน (ของจริง: IPA ขาย 469 ขวดในเดือนเดียว
   ระบบรู้จักแค่ 112) หน้านี้จึงต้องเติมทีเดียวหลายตัวและไม่ต้องคิดเลขล็อตเอง */
var fx60 = FS.build({ products: [
  { sku: 'CH-1000', name: 'IPA 99.9% 1000ml', price: 129, cost: 60 },
  { sku: 'CH-5000', name: 'IPA 99.9% 5000ml', price: 690, cost: 300 },
  { sku: 'CH-20L',  name: 'IPA 99.9% 20 ลิตร', price: 1890, cost: 900 }
] });
var api60 = FS.load(fx60);
var recv60 = fx60.sheets['รับเข้า'], lot60 = fx60.sheets['ล็อตสินค้า'];

var r60 = api60.refillChem({ clientKey: 'rf-1', date: '2026-09-16', staff: 'น้องบี',
  lines: [{ sku: 'CH-1000', qty: 60 }, { sku: 'CH-5000', qty: 12 }, { sku: 'CH-20L', qty: '' }] });
eq('เขียนเฉพาะตัวที่ใส่จำนวนมา ตัวที่เว้นว่างไม่ถูกแตะ', r60.lines.length, 2);
eq('เลขล็อตเป็นรายเดือน ไม่ใช่รายครั้ง', r60.lotNo, 'R6909');
eq('ลงชีทรับเข้าสองแถว', rowsWith(recv60, api60.SH.recv.IN.sku), [6, 7]);
eq('เปิดล็อตให้สองแถว', rowsWith(lot60, api60.SH.lot.IN.sku), [6, 7]);
eq('ประเภทตกลงมาใช้คำที่มีในชีทได้ ไม่ทำให้บันทึกล้ม',
  recv60.cell(6, api60.SH.recv.IN.type).v, 'ปรับเพิ่ม');
eq('จำนวนในล็อตตรงกับที่เติม', lot60.cell(6, api60.SH.lot.IN.qty).v, 60);

/* เจ้าของร้านบอกว่าน้ำยาอยู่ได้ 1 ปี ระบบจึงคิดวันหมดอายุเองได้ ไม่ต้องพิมพ์ทุกวัน */
var exp60 = lot60.cell(6, api60.SH.lot.IN.exp).v;
eq('วันหมดอายุ = วันที่เติม + 1 ปี ไม่ต้องพิมพ์เอง',
  [exp60.getFullYear(), exp60.getMonth() + 1, exp60.getDate()], [2027, 9, 16]);

console.log('\n   เติมซ้ำในเดือนเดียวกันต้องรวมล็อตเดิม ไม่เปิดล็อตใหม่');
/* เติมทุกวัน 14 ตัว ถ้าเปิดล็อตใหม่ทุกครั้งจะได้เดือนละ ~400 แถว
   ทะเบียนล็อตมี 1,000 แถว เต็มในสองเดือนแล้วทั้งระบบเติมไม่ได้อีกเลย */
api60.refillChem({ clientKey: 'rf-2', date: '2026-09-17', staff: 'น้องบี',
  lines: [{ sku: 'CH-1000', qty: 40 }] });
eq('ไม่มีล็อตแถวใหม่เพิ่ม', rowsWith(lot60, api60.SH.lot.IN.sku), [6, 7]);
eq('จำนวนรับในล็อตเดิมถูกบวกเพิ่ม', lot60.cell(6, api60.SH.lot.IN.qty).v, 100);
eq('แต่ชีทรับเข้ายังเก็บรายครั้งไว้ครบ', rowsWith(recv60, api60.SH.recv.IN.sku), [6, 7, 8]);
var exp60b = lot60.cell(6, api60.SH.lot.IN.exp).v;
eq('วันหมดอายุคงไว้ตามครั้งแรกของเดือน ซึ่งใกล้ที่สุดในกลุ่ม',
  [exp60b.getFullYear(), exp60b.getMonth() + 1, exp60b.getDate()], [2027, 9, 16]);

console.log('\n   ข้ามเดือนต้องเป็นล็อตใหม่ เพราะวันหมดอายุคนละวัน');
api60.refillChem({ clientKey: 'rf-3', date: '2026-10-02', staff: 'น้องบี',
  lines: [{ sku: 'CH-1000', qty: 25 }] });
eq('เปิดล็อตใหม่ให้เดือนใหม่', rowsWith(lot60, api60.SH.lot.IN.sku), [6, 7, 8]);
eq('เลขล็อตเป็นของเดือนตุลา', lot60.cell(8, api60.SH.lot.IN.lotNo).v, 'R6910');
eq('ล็อตเดือนกันยาไม่ถูกแตะ', lot60.cell(6, api60.SH.lot.IN.qty).v, 100);

console.log('\n   กันกดซ้ำและกันคีย์ผิด');
var again60 = api60.refillChem({ clientKey: 'rf-3', date: '2026-10-02', staff: 'น้องบี',
  lines: [{ sku: 'CH-1000', qty: 25 }] });
eq('กดซ้ำได้ผลเดิม ไม่เขียนเพิ่ม', again60.lotNo, 'R6910');
eq('จำนวนแถวรับเข้าเท่าเดิม', rowsWith(recv60, api60.SH.recv.IN.sku).length, 4);

var recvBefore = rowsWith(recv60, api60.SH.recv.IN.sku).length;
var lotBefore = rowsWith(lot60, api60.SH.lot.IN.sku).length;
throws('จำนวนติดลบไม่ได้', function () {
  api60.refillChem({ clientKey: 'rf-4', date: '2026-10-02',
    lines: [{ sku: 'CH-1000', qty: 10 }, { sku: 'CH-5000', qty: -3 }] });
}, 'ติดลบ');
throws('รหัสที่ไม่มีในฐานสินค้าไม่ได้', function () {
  api60.refillChem({ clientKey: 'rf-5', date: '2026-10-02',
    lines: [{ sku: 'CH-1000', qty: 10 }, { sku: 'CH-ไม่มีจริง', qty: 5 }] });
}, 'ไม่มีรหัส');
throws('ใส่ตัวเดียวกันสองแถวไม่ได้', function () {
  api60.refillChem({ clientKey: 'rf-6', date: '2026-10-02',
    lines: [{ sku: 'CH-1000', qty: 10 }, { sku: 'CH-1000', qty: 5 }] });
}, 'สองแถว');
throws('ไม่ใส่จำนวนสักตัวก็ไม่บันทึก', function () {
  api60.refillChem({ clientKey: 'rf-7', date: '2026-10-02',
    lines: [{ sku: 'CH-1000', qty: '' }] });
}, 'จำนวน');
throws('ไม่มี clientKey ไม่บันทึกให้', function () {
  api60.refillChem({ date: '2026-10-02', lines: [{ sku: 'CH-1000', qty: 10 }] });
}, 'clientKey');
/* ล้มแล้วต้องไม่เหลือของครึ่งใบ — ตัวที่ถูกต้องในใบเดียวกันก็ต้องไม่ถูกเขียน */
eq('ล้มแล้วไม่มีแถวรับเข้างอกขึ้นมา',
  rowsWith(recv60, api60.SH.recv.IN.sku).length, recvBefore);
eq('ล้มแล้วไม่มีล็อตงอกขึ้นมา',
  rowsWith(lot60, api60.SH.lot.IN.sku).length, lotBefore);
eq('และจำนวนในล็อตเดิมไม่ถูกบวกค้างไว้', lot60.cell(6, api60.SH.lot.IN.qty).v, 100);

console.log('\n   ชีทที่มีตัวเลือก "เติมน้ำยา" แล้ว ต้องใช้คำนั้น ไม่ใช่ปรับเพิ่ม');
fx60.sheets['ตั้งค่า'].cell(12, 8).v = 'เติมน้ำยา';
api60.refillChem({ clientKey: 'rf-8', date: '2026-10-03',
  lines: [{ sku: 'CH-5000', qty: 6 }] });
var lastRecv = rowsWith(recv60, api60.SH.recv.IN.sku).pop();
eq('ใช้ประเภท เติมน้ำยา', recv60.cell(lastRecv, api60.SH.recv.IN.type).v, 'เติมน้ำยา');
truthy2('อ้างเลขล็อตไว้ในช่องอ้างอิง จะได้ตามกลับได้',
  /เติมน้ำยา R6910/.test(String(recv60.cell(lastRecv, api60.SH.recv.IN.ref).v || '')));

console.log('\n   ไม่มีช่องสูตรถูกเขียนทับ');
var over60 = [];
for (var nm60 in fx60.sheets) over60 = over60.concat(fx60.sheets[nm60].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over60, []);

/* -------------------------------------------- 60ข. เวลาที่คีย์เข้าระบบ */
console.log('\n60ข. เวลาที่คีย์เข้าระบบ — คนละช่องกับวันที่ของออเดอร์');
var fx60t = FS.build();
var api60t = FS.load(fx60t);
var head60t = fx60t.sheets['ออเดอร์_หัวบิล'];
var C60t = api60t.SH.head.IN;

var before60t = new Date();
var r60t = api60t.createOrder({
  clientKey: 'kt-1', date: '2026-09-01', channel: 'หน้าร้าน', cust: 'ลูกค้าทดสอบ',
  tel: '0812345678', addr: 'ที่อยู่ทดสอบ 10000', staff: 'เอ๋',
  items: [{ sku: 'SKU-141', qty: 1 }]
});
truthy2('บันทึกออเดอร์ผ่าน', r60t.ok === true);

var row60t = 0;
for (var q60 = DATA_ROW; q60 <= 400; q60++) {
  if (String(head60t.cell(q60, C60t.no).v || '') === r60t.no) { row60t = q60; break; }
}
truthy2('เจอแถวของออเดอร์', row60t > 0);
var at60t = head60t.cell(row60t, C60t.keyedAt).v;
truthy2('ช่องเวลาที่คีย์ถูกเขียนเป็นวันเวลาจริง', at60t instanceof Date);
truthy2('และเป็นเวลาตอนกดบันทึก ไม่ใช่วันที่ของออเดอร์',
  at60t.getTime() >= before60t.getTime() - 2000);
truthy2('วันที่ของออเดอร์ยังเป็นวันที่คนคีย์เลือก ไม่ถูกทับด้วยเวลาปัจจุบัน',
  String(head60t.cell(row60t, C60t.date).v).indexOf('2026-09-01') > -1 ||
  (head60t.cell(row60t, C60t.date).v instanceof Date &&
   head60t.cell(row60t, C60t.date).v.getMonth() === 8));

var got60t = api60t.getOrders().filter(function (o) { return o.no === r60t.no })[0];
truthy2('อ่านกลับมาได้เป็น ชม.:นาที', /^\d{2}:\d{2}$/.test(got60t.keyedAt));

/* ออเดอร์เก่าที่ยังไม่มีเวลา ต้องได้ค่าว่าง ไม่ใช่เที่ยงคืน */
head60t.cell(row60t, C60t.keyedAt).v = '';
var old60t = api60t.getOrders().filter(function (o) { return o.no === r60t.no })[0];
eq('ช่องว่าง = ไม่รู้เวลา ไม่ใช่ 00:00', old60t.keyedAt, '');
head60t.cell(row60t, C60t.keyedAt).v = '22/09/2569 10:23';
var txt60t = api60t.getOrders().filter(function (o) { return o.no === r60t.no })[0];
eq('ช่องที่ถูกพิมพ์ทับเป็นข้อความ ก็ยังอ่านเวลาออก', txt60t.keyedAt, '10:23');
head60t.cell(row60t, C60t.keyedAt).v = 'อะไรก็ไม่รู้';
var bad60t = api60t.getOrders().filter(function (o) { return o.no === r60t.no })[0];
eq('อ่านไม่ออกคืนค่าว่าง ไม่เดา', bad60t.keyedAt, '');

var over60t = [];
for (var n60 in fx60t.sheets) over60t = over60t.concat(fx60t.sheets[n60].overwrittenFormulas);
eq('เพิ่มช่องเวลาแล้วไม่มีช่องสูตรถูกเขียนทับ', over60t, []);

/* -------------------------------------------- 61. นับสต๊อกตั้งต้น */
console.log('\n61. นับสต๊อกตั้งต้น — ของที่ขายไปก่อนมีแอปไม่มีประวัติให้กู้');
/* เจ้าของร้านชี้เอง: "ของพวกนี้ขายมาก่อนทำแอปเสร็จ การไปตัดออเดอร์เก่าคงไม่ใช่ทาง
   สิ่งที่ทำได้คือนับสิ่งที่เหลือ" — ถูกต้อง ประวัติที่ไม่เคยมีสร้างขึ้นมาไม่ได้
   ตัวเลขเดียวที่เชื่อได้คือของที่นับได้ตอนนี้ (16 ก.ย. 69) */
/* ยอดยกมาตั้งให้ตรงกับของจริงที่เจอ: 169 ไม่เคยลงรับเข้าเลย · 170 ยกมาไว้ 1 */
var fx61 = FS.build({
  products: [
    { sku: 'SKU-169', name: 'Adapter For Trimmer 6.35-3.175mm', price: 225, cost: 35,
      opening: 0 },
    { sku: 'SKU-170', name: 'Adapter For Trimmer 6.35-4.0mm', price: 225, cost: 35,
      opening: 1000 }
  ],
  lots: [{ sku: 'SKU-170', lotNo: 'L-170', exp: '', recv: '2026-08-01', qty: 3600 }]
});
var api61 = FS.load(fx61);
var recv61 = fx61.sheets['รับเข้า'], lot61 = fx61.sheets['ล็อตสินค้า'];
eq('ตั้งต้น: 169 ไม่มีของในระบบเลย', api61.getBootstrap().products
  .filter(function (x) { return x.sku === 'SKU-169' })[0].remain, 0);

console.log('\n   โหมดลองก่อน — ต้องบอกว่าจะทำอะไร โดยไม่แตะชีทเลยสักช่อง');
var dry61 = api61.countStock({ dryRun: true, date: '2026-09-16',
  lines: [{ sku: 'SKU-169', counted: 1600 }, { sku: 'SKU-170', counted: 900 }] });
truthy2('บอกว่าเป็นการลองก่อน', dry61.dryRun === true);
truthy2('กางให้เห็นว่าสต๊อกจะเปลี่ยนจากเท่าไรเป็นเท่าไร',
  /สต๊อก : 0 → 1600/.test(dry61.preview) && /สต๊อก : 1000 → 900/.test(dry61.preview));
truthy2('บอกด้วยว่าตัวไหนไม่มีล็อตในทะเบียน',
  /SKU-169[\s\S]*ไม่มีล็อตในทะเบียน/.test(dry61.preview));
truthy2('และตัวที่มีล็อตจะถูกปรับยอดล็อตด้วย', /ล็อต  : 3600 → 900/.test(dry61.preview));
eq('ลองก่อนแล้วต้องไม่มีแถวรับเข้างอกขึ้นมา',
  rowsWith(recv61, api61.SH.recv.IN.sku), []);
eq('และจำนวนในล็อตต้องไม่ถูกแตะ', lot61.cell(DATA_ROW, api61.SH.lot.IN.qty).v, 3600);

console.log('\n   บันทึกจริง');
var run61 = api61.countStock({ clientKey: 'ct-1', date: '2026-09-16', staff: 'เอ๋',
  lines: [{ sku: 'SKU-169', counted: 1600 }, { sku: 'SKU-170', counted: 900 }] });
truthy2('บันทึกผ่าน', run61.ok === true);
eq('ลงแถวปรับยอดสองแถว', rowsWith(recv61, api61.SH.recv.IN.sku), [6, 7]);
eq('ตัวที่ขาดใช้ปรับเพิ่ม', recv61.cell(6, api61.SH.recv.IN.type).v, 'ปรับเพิ่ม');
eq('จำนวนที่ปรับคือส่วนต่าง ไม่ใช่ยอดที่นับได้', recv61.cell(6, api61.SH.recv.IN.qty).v, 1600);
eq('ตัวที่เกินใช้ปรับลด', recv61.cell(7, api61.SH.recv.IN.type).v, 'ปรับลด');
eq('ส่วนต่างของตัวที่เกิน ไม่ใช่ยอดที่นับได้', recv61.cell(7, api61.SH.recv.IN.qty).v, 100);
truthy2('เขียนคำว่าตรวจนับไว้ในช่องอ้างอิง อ่านย้อนได้',
  /ตรวจนับ 2026-09-16/.test(String(recv61.cell(6, api61.SH.recv.IN.ref).v || '')));
eq('ยอดในชีทสต๊อกกลายเป็นยอดที่นับได้', api61.getBootstrap().products
  .filter(function (x) { return x.sku === 'SKU-169' })[0].remain, 1600);
eq('จำนวนรับในล็อตถูกลดลงให้ยอดล็อตตรงกับที่นับได้',
  lot61.cell(DATA_ROW, api61.SH.lot.IN.qty).v, 900);

console.log('\n   นับแล้วต้องไม่เหลือความไม่ตรงกันอีก');
truthy2('ตัวตรวจไม่ฟ้องอะไรแล้ว', /ตรงกับยอดสต๊อกทุก SKU/.test(api61.checkLotStock()));

console.log('\n   กันกดซ้ำและกันคีย์ผิด');
var again61 = api61.countStock({ clientKey: 'ct-1', date: '2026-09-16',
  lines: [{ sku: 'SKU-169', counted: 1600 }, { sku: 'SKU-170', counted: 900 }] });
eq('กดซ้ำไม่เขียนเพิ่ม', rowsWith(recv61, api61.SH.recv.IN.sku), [6, 7]);
truthy2('และคืนผลเดิม', again61.ok === true);
throws('นับได้ติดลบไม่ได้', function () {
  api61.countStock({ clientKey: 'ct-2', lines: [{ sku: 'SKU-169', counted: -5 }] });
}, 'ติดลบ');
throws('ไม่มี clientKey ตอนบันทึกจริงไม่ได้', function () {
  api61.countStock({ lines: [{ sku: 'SKU-169', counted: 5 }] });
}, 'clientKey');
/* เว้นว่าง = ยังไม่ได้นับตัวนั้น ต้องข้ามไป ไม่ใช่ตั้งเป็นศูนย์แล้วล้างสต๊อกทิ้ง */
throws('เว้นว่างทุกตัวคือยังไม่ได้นับ ไม่ใช่ให้ตั้งเป็นศูนย์', function () {
  api61.countStock({ clientKey: 'ct-3', lines: [{ sku: 'SKU-169', counted: '' }] });
}, 'ยังไม่ได้ใส่จำนวนที่นับได้');

/* ---------- ของจริง 21 ก.ย. 69: สูตรของชีทไม่ได้นับคำว่า "ปรับเพิ่ม" ----------
   เจ้าของร้านนับ SKU-134 ตั้งไว้ 2,500 แต่ชีทคิดออกมาเป็น −2
   เพราะช่องรับเข้าของชีทนับแต่ "ซื้อเข้า" กับ "คืนจากลูกค้า" ไม่มี "ปรับเพิ่ม"
   ลงแถวไปเท่าไรยอดก็ไม่ขึ้น ด่านตรวจถอยคืนทุกครั้ง นับสต๊อกจึงทำไม่ได้เลยสักที
   ระบบต้องถามชีทว่านับคำไหน แล้วใช้คำนั้น ไม่ใช่ยืนกรานใช้คำที่เราคิดว่าน่าจะใช่ */
console.log('\n   สูตรของชีทไม่ได้นับคำที่ระบบชอบ — ต้องเปลี่ยนไปใช้คำที่สูตรนับ');
var fx62 = FS.build({
  products: [{ sku: 'SKU-134', name: 'Endmill Corn 3.0', price: 96, cost: 40, opening: 0 }]
});
var stock62 = fx62.sheets['สต๊อกคงเหลือ'];
/* ตัด "ปรับเพิ่ม" ออกจากสูตร เหลือแต่ ซื้อเข้า กับ คืนจากลูกค้า — ตรงกับชีทของร้าน */
for (var sr62 = DATA_ROW; sr62 <= 150; sr62++) {
  stock62.cell(sr62, 6).f =
    '=IF($B6="","",SUMIFS(\'รับเข้า\'!$H$6:$H,\'รับเข้า\'!$F$6:$F,$B6,' +
    '\'รับเข้า\'!$D$6:$D,"ซื้อเข้า")+SUMIFS(\'รับเข้า\'!$H$6:$H,\'รับเข้า\'!$F$6:$F,$B6,' +
    '\'รับเข้า\'!$D$6:$D,"คืนจากลูกค้า"))';
}
var api62 = FS.load(fx62);
var recv62 = fx62.sheets['รับเข้า'];

var fxw62 = api62.stockTypeWords_();
truthy2('อ่านสูตรออกว่าช่องรับเข้านับคำไหน',
  fxw62.up.indexOf('ซื้อเข้า') > -1 && fxw62.up.indexOf('ปรับเพิ่ม') < 0);
truthy2('และช่องปรับลดนับคำว่าปรับลด', fxw62.down.indexOf('ปรับลด') > -1);

var run62 = api62.countStock({ clientKey: 'ct62', date: '2026-09-21', staff: 'เอ๋',
  lines: [{ sku: 'SKU-134', counted: 2500 }] });
truthy2('นับสต๊อกผ่าน ไม่ถอยคืนอีกแล้ว', run62.ok === true);
eq('ใช้คำที่สูตรนับ ไม่ใช่คำที่ระบบชอบ',
  recv62.cell(6, api62.SH.recv.IN.type).v, 'ซื้อเข้า');
eq('ยอดในชีทกลายเป็นยอดที่นับได้จริง', api62.getBootstrap().products
  .filter(function (x) { return x.sku === 'SKU-134' })[0].remain, 2500);
eq('และยังคงไม่มีช่องสูตรถูกเขียนทับ',
  [].concat.apply([], Object.keys(fx62.sheets).map(function (n) {
    return fx62.sheets[n].overwrittenFormulas;
  })), []);

/* ตัวตรวจต้องบอกให้ครบว่าสูตรนับคำไหน และคำไหนลงไปแล้วยอดไม่ขยับ */
var chk62 = api62.checkStockTypes();
truthy2('ตัวตรวจบอกคำที่สูตรนับ', /ซื้อเข้า/.test(chk62));
truthy2('และเตือนว่าประเภทไหนลงไปแล้วยอดไม่ขยับ',
  /ยอดไม่ขยับ|ไม่มีสูตรไหนนับเลย/.test(chk62));
truthy2('และบอกว่าตอนนับสต๊อกจะใช้คำไหน', /เพิ่มยอด : ซื้อเข้า/.test(chk62));

/* ---------- สูตรแถวนั้นพัง (#REF!) — ยอดไม่มีวันขยับ ต้องฟ้องให้เห็น ----------
   ของจริงเคยเกิดกับชีทนี้แล้ว ตอนลบแถวออกจาก ฐานสินค้า สูตรของ สต๊อกคงเหลือ พังไป 38 แถว
   แถวแบบนั้นลงอะไรไปยอดก็นิ่งค้าง — เจ้าของร้านลองสองรอบได้เลขเดิมเป๊ะทั้งสองรอบ */
console.log('\n   แถวที่สูตรพัง ต้องบอกให้ชัด ไม่ใช่ปล่อยให้เดาเอง');
var fx64 = FS.build({
  products: [{ sku: 'SKU-134', name: 'Endmill Corn 3.0', price: 96, cost: 40, opening: 0 }]
});
var stock64 = fx64.sheets['สต๊อกคงเหลือ'];
for (var sr64 = DATA_ROW; sr64 <= 150; sr64++) {
  /* สูตรพังทั้งช่องรับเข้าและช่องคงเหลือ แบบเดียวกับที่เจอในชีทจริง */
  stock64.cell(sr64, 6).f = '=IF(#REF!="","",#REF!)';
  stock64.cell(sr64, 9).f = '=IF(#REF!="","",#REF!)';
}
/* ชีทที่พังจะนิ่งค้างที่ค่าเดิม ไม่ว่าจะลงแถวอะไรลงไป */
stock64.cell(DATA_ROW, 9).v = -2;
var api64 = FS.load(fx64);
fx64.__freezeStock = true;
var msg64 = '';
try {
  api64.countStock({ clientKey: 'ct64', date: '2026-09-21', staff: 'เอ๋',
    lines: [{ sku: 'SKU-134', counted: 1500 }] });
} catch (e64) { msg64 = e64.message; }
truthy2('นับไม่ผ่านแล้วถอยคืน', /ถอยคืนให้หมดแล้ว/.test(msg64));
truthy2('บอกว่าลงประเภทอะไรจำนวนเท่าไร', /ประเภท "/.test(msg64) && /1500/.test(msg64));
truthy2('บอกว่าสูตรของชีทนับคำไหน', /สูตรของชีท สต๊อกคงเหลือ นับคำพวกนี้/.test(msg64));
truthy2('และฟ้องว่าแถวนั้นสูตรพังอยู่', /สูตรพัง/.test(msg64) && /SKU-134/.test(msg64));
truthy2('พร้อมบอกวิธีแก้', /ลากสูตรจากแถวที่ยังดี/.test(msg64));
eq('และไม่เหลือแถวค้างในชีทรับเข้า',
  rowsWith(fx64.sheets['รับเข้า'], api64.SH.recv.IN.sku), []);

/* สูตรอ่านไม่ออก ต้องถอยไปใช้ค่าเดาเหมือนเดิม ไม่ใช่ล้ม */
var fx63 = FS.build({
  products: [{ sku: 'SKU-134', name: 'Endmill Corn 3.0', price: 96, cost: 40, opening: 0 }]
});
var stock63 = fx63.sheets['สต๊อกคงเหลือ'];
for (var sr63 = DATA_ROW; sr63 <= 150; sr63++) {
  stock63.cell(sr63, 6).f = '';
  stock63.cell(sr63, 7).f = '';
}
var api63 = FS.load(fx63);
eq('อ่านสูตรไม่ออก คืนชุดว่าง ไม่ล้ม', api63.stockTypeWords_(), { up: [], down: [] });
var run63 = api63.countStock({ clientKey: 'ct63', date: '2026-09-21', staff: 'เอ๋',
  lines: [{ sku: 'SKU-134', counted: 500 }] });
truthy2('และยังนับสต๊อกได้ด้วยค่าเดาเหมือนเดิม', run63.ok === true);
eq('ถอยไปใช้ ปรับเพิ่ม ตามเดิม',
  fx63.sheets['รับเข้า'].cell(6, api63.SH.recv.IN.type).v, 'ปรับเพิ่ม');

console.log('\n   ของที่ขายไปแล้วต้องไม่หายไปจากประวัติ ตอนลดยอดล็อต');
/* ล็อตคงเหลือ = จำนวนรับ − ตัดออกแล้ว · ลดจำนวนรับต่ำกว่าที่ตัดขายไปแล้ว
   คงเหลือจะติดลบ และประวัติว่าเคยขายไปเท่าไรก็เพี้ยนตาม */
var fx61b = FS.build({
  products: [{ sku: 'CHEM-001', name: 'น้ำยาหล่อเย็น 20L', price: 1200, cost: 800,
    opening: 0 }],
  lots: [{ sku: 'CHEM-001', lotNo: 'L-b', exp: '2027-01-01', recv: '2026-01-01', qty: 10 }]
});
var api61b = FS.load(fx61b);
api61b.createOrder(order({ items: [{ sku: 'CHEM-001', qty: 8, price: 1200 }] }));
var lotB = fx61b.sheets['ล็อตสินค้า'];
eq('ขายไป 8 ล็อตเหลือ 2', lotB.cell(DATA_ROW, api61b.SH.lot.remain).v, 2);

api61b.countStock({ clientKey: 'ct-b', lines: [{ sku: 'CHEM-001', counted: 0 }] });
eq('นับได้ 0 จำนวนรับถูกลดลงเหลือเท่าที่ขายไปแล้ว ไม่ต่ำกว่านั้น',
  lotB.cell(DATA_ROW, api61b.SH.lot.IN.qty).v, 8);
eq('ล็อตคงเหลือเป็น 0 พอดี ไม่ติดลบ', lotB.cell(DATA_ROW, api61b.SH.lot.remain).v, 0);
eq('และยอดที่ขายไปแล้ว 8 ยังอยู่ในประวัติครบ',
  lotB.cell(DATA_ROW, 8).v, 8);

console.log('\n   ไม่มีช่องสูตรถูกเขียนทับ');
var over61 = [];
for (var nm61 in fx61.sheets) over61 = over61.concat(fx61.sheets[nm61].overwrittenFormulas);
for (var nb61 in fx61b.sheets) over61 = over61.concat(fx61b.sheets[nb61].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over61, []);

/* ------------------------------- 62. ค่าธรรมเนียมแพลตฟอร์มลงชีท */
console.log('\n62. ค่าธรรมเนียมที่แพลตฟอร์มหัก ต้องลงชีทแยกจากยอดขาย');
/* ของจริงจากไฟล์ช้อปปี้วันเดียว: ขาย 13,182 โดนหักค่าธรรมเนียม 2,591
   บวกค่าส่งที่ร้านออกเองอีก 300 = 21.9% ของยอดขาย
   ถ้าเอาไปลดยอดขาย ใบกำกับภาษีกับภาษีขายจะต่ำกว่าความจริงทันที
   ถ้าไม่เก็บเลย กำไรก็สูงกว่าความจริงหนึ่งในห้า — ต้องอยู่คนละช่องกันคนละเรื่อง */
var fx62 = FS.build();
var api62 = FS.load(fx62);
var head62 = fx62.sheets['ออเดอร์_หัวบิล'];
var o62 = api62.createOrder(order({
  cust: 'ใบขายผ่านช้อปปี้', discount: 0, ship: 0, fee: 95, shipCost: 48,
  items: [{ sku: 'SKU-141', qty: 5, price: 96 }]
}));
var row62 = rowsWith(head62, 1)[0];
eq('ค่าธรรมเนียมลงช่องของตัวเอง',
  head62.cell(row62, api62.SH.head.IN.fee).v, 95);
eq('ค่าส่งที่ร้านออกเองลงอีกช่อง',
  head62.cell(row62, api62.SH.head.IN.shipCost).v, 48);
eq('ยอดขายไม่ถูกหักด้วยค่าธรรมเนียม', o62.subtotal, 480);
eq('ยอดสุทธิก็ไม่ถูกหัก — ลูกค้าจ่ายเท่าเดิม', o62.net, 480);
var g62 = api62.getOrders(0).filter(function (x) { return x.no === o62.no })[0];
eq('อ่านกลับมาได้ครบ', [g62.fee, g62.shipCost], [95, 48]);

console.log('\n   ใบที่ไม่ได้ขายผ่านแพลตฟอร์ม ต้องเป็นศูนย์ ไม่ใช่เดาเอา');
var o62b = api62.createOrder(order({ cust: 'ใบขายหน้าร้าน', discount: 0, ship: 50 }));
var g62b = api62.getOrders(0).filter(function (x) { return x.no === o62b.no })[0];
eq('ไม่มีค่าธรรมเนียม', [g62b.fee, g62b.shipCost], [0, 0]);

console.log('\n   ไม่มีช่องสูตรถูกเขียนทับ');
var over62 = [];
for (var nm62 in fx62.sheets) over62 = over62.concat(fx62.sheets[nm62].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over62, []);

/* --------------------------------- 63. รายงานของ setup ต้องตรงกับของที่ทำจริง */
console.log('\n63. ชื่อคอลัมน์ในรายงานต้องคิดจากเลขคอลัมน์จริง ไม่ใช่พิมพ์ทิ้งไว้');
/* ของเดิมเขียน "V W X" ไว้ตายตัวในข้อความ พอเพิ่มคอลัมน์ Y Z เข้ามา
   รายงานก็ยังบอกว่า V W X เจ้าของร้านอ่านแล้วนึกว่าคอลัมน์ใหม่ไม่ได้ถูกสร้าง
   ทั้งที่สร้างไปแล้ว (เจอจริง 16 ก.ย. 69) */
var CL = FS.load(FS.build()).colLetter_;
eq('คอลัมน์แรกของชีท', CL(1), 'A');
eq('สถานะบัญชีคือ V', CL(api.SH.head.IN.acct), 'V');
eq('ค่าธรรมเนียมคือ Y', CL(api.SH.head.IN.fee), 'Y');
eq('ค่าส่งที่ร้านออกเองคือ Z', CL(api.SH.head.IN.shipCost), 'Z');
eq('เกิน Z แล้วต้องเป็นสองตัวอักษร', CL(27), 'AA');

/* ------------------------------ 64. ฐานสินค้าเต็ม — ต้องบอกวิธีแก้ที่กดได้ */
console.log('\n64. ฐานสินค้าเต็มแล้วคีย์ของซื้อมาขายไปไม่ได้ ต้องบอกวิธีแก้ที่กดได้');
/* ของจริง 17 ก.ย. 69: เจ้าของร้านคีย์ออเดอร์ที่มีสินค้าพิมพ์ชื่อเอง แล้วเจอ
   "ชีท ฐานสินค้า เหลือที่ว่างไม่พอ (สูตรมีถึงแถว 119) — ต้องลากสูตรลงเพิ่มก่อน"
   ซึ่งสั่งให้ไปทำงานในชีทด้วยมือ และการแก้แถวด้วยมือในชีทนี้เคยทำให้สูตรของ
   สต๊อกคงเหลือ พังเป็น #REF! ไป 38 แถวมาแล้ว — ต้องมีปุ่มให้กดแทน */
var fx64 = FS.build();
var api64 = FS.load(fx64);
var prod64 = fx64.sheets['ฐานสินค้า'];

/* ถมฐานสินค้าให้เต็มทุกแถวที่มีสูตร */
var lim64 = api64.formulaLimit_('prod');
for (var r64 = DATA_ROW; r64 <= lim64; r64++) {
  if (!prod64.cell(r64, api64.SH.prod.IN.sku).v) {
    prod64.cell(r64, api64.SH.prod.IN.sku).v = 'FILL-' + r64;
  }
}
function formulaLimit64(name) {
  var sh = fx64.sheets[name];
  var last = 0;
  for (var r = DATA_ROW; r <= sh.maxRows; r++) if (sh.cell(r, 1).f) last = r;
  return last;
}
var msg64 = throws('ฐานสินค้าเต็มแล้วต้องไม่บันทึกครึ่ง ๆ กลาง ๆ', function () {
  api64.createOrder(order({
    items: [{ free: true, name: 'ของซื้อมาขายไปชิ้นใหม่', qty: 1, price: 100, cost: 60 }]
  }));
}, 'เหลือที่ว่างไม่พอ');
truthy2('บอกชื่อฟังก์ชันที่กดแก้ได้เลย', /growProducts/.test(msg64 || ''));
truthy2('ไม่สั่งให้ไปลากสูตรเองในชีท', !/ลากสูตรลงเพิ่มก่อน/.test(msg64 || ''));
truthy2('บอกด้วยว่าข้อมูลในฟอร์มยังอยู่', /ยังอยู่ครบ/.test(msg64 || ''));
/* 14 ธ.ค. 69 เจ้าของร้านทำตามข้อความนี้แล้ววนอยู่สามรอบ เพราะ growProducts
   ขยาย ฐานสินค้า ได้ไม่เกินความยาวของ สต๊อกคงเหลือ พอสองชีทยาวเท่ากัน
   มันก็บอกให้ไปสั่ง repairStockSheet ซึ่งต่อแถวไม่เป็น แล้วเด้งกลับมาที่เดิม
   ข้อความที่บอกชื่อฟังก์ชันถูกแต่ผิดลำดับ แย่กว่าข้อความที่ไม่บอกอะไรเลย */
var short64 = formulaLimit64('สต๊อกคงเหลือ') <= formulaLimit64('ฐานสินค้า');
truthy2('สองชีทยาวเท่ากัน = ต้องบอกให้สั่ง growStock ก่อน',
  !short64 || /growStock[\s\S]*growProducts/.test(msg64 || ''));
truthy2('ไม่สั่ง repairStockSheet ซึ่งต่อแถวไม่เป็น', !/repairStockSheet/.test(msg64 || ''));

console.log('\n   ล้มแล้วต้องไม่เหลือออเดอร์ครึ่งใบ');
eq('ไม่มีหัวบิลงอกขึ้นมา', rowsWith(fx64.sheets['ออเดอร์_หัวบิล'], 1), []);
eq('ไม่มีรายการสินค้างอกขึ้นมา', rowsWith(fx64.sheets['ออเดอร์_รายการ'], 2), []);

console.log('\n   ไม่มีช่องสูตรถูกเขียนทับ');
var over64 = [];
for (var nm64 in fx64.sheets) over64 = over64.concat(fx64.sheets[nm64].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over64, []);

/* ------------- 65. สูตรที่มองมาที่ ฐานสินค้า ต้องมองถึงแถวสุดท้ายเสมอ */
console.log('\n65. สินค้าที่อยู่เลยช่วงที่ VLOOKUP มองถึง ต้องไม่ได้ขึ้นใบกำกับภาษี');
/* ของจริง 17 ก.ย. 69: ใบ ONIV26-00296 ที่ส่งถึงมือลูกค้าไปแล้ว มีบรรทัดหนึ่ง
   พิมพ์ว่า "SKU-X020" ตรงช่องรายการสินค้า แทนที่จะเป็นชื่อสินค้า
   ต้นเหตุคือ growProducts() ลากสูตรของ ฐานสินค้า ลงไปแล้ว แต่ VLOOKUP ในชีท
   ออเดอร์_รายการ ที่ชี้กลับมายังมองอยู่แค่ช่วงเดิม สินค้าที่ลงแถวเลยขอบจึงไม่มีชื่อ
   แล้วตัวสำรองก็หยิบ "รหัส" มาพิมพ์แทน "ชื่อ" ลงบนใบภาษี
   ยอดเงินถูกทุกบาท ผิดแค่ช่องเดียว — ช่องที่ลูกค้าอ่าน */
var fx65 = FS.build({ nameLookupLast: 8 });   /* มองถึงแค่แถว 8 */
var api65 = FS.load(fx65);
var prod65 = fx65.sheets['ฐานสินค้า'];

/* สินค้าตัวที่สามจะไปลงแถวที่เลยช่วงที่สูตรมองถึง */
var o65 = api65.createOrder(order({
  cust: 'บริษัท ช้อยส์ อินทีเรียส จำกัด',
  items: [
    { sku: 'SKU-141', qty: 2, price: 123 },
    { free: true, name: 'Single Flute 1F / D4*22*4.0*45Lmm (1pcs)', qty: 2, price: 225, cost: 100 },
    { free: true, name: 'ของซื้อมาขายไปที่อยู่เลยขอบ', qty: 1, price: 297, cost: 200 }
  ]
}));

var made65 = [];
for (var r65 = DATA_ROW; r65 <= 150; r65++) {
  if (String(prod65.cell(r65, 2).v || '').indexOf('SKU-X') === 0) made65.push(r65);
}
truthy2('มีสินค้าใหม่ที่ลงแถวเลยช่วงที่สูตรมองถึง',
  made65.filter(function (r) { return r > 8 }).length > 0);

var ord65 = api65.getOrders(0).filter(function (o) { return o.no === o65.no })[0];
var lost65 = ord65.items.filter(function (i) { return i.nameOk === false });
eq('ระบบรู้ตัวว่าบรรทัดไหนไม่มีชื่อ', lost65.length, 2);
eq('และชื่อที่ได้มาคือรหัส ไม่ใช่ชื่อสินค้า', lost65[0].name, lost65[0].sku);

console.log('\n   ใบกำกับภาษีต้องออกไม่ได้ ตั้งแต่ก่อนจองเลขใบ');
var before65 = api65.peekDocNos().rec;
var err65 = throws('ออกใบไม่ได้', function () {
  api65.issueDoc({ type: 'rec', orderNo: o65.no,
    cust: { name: 'บริษัท ช้อยส์ อินทีเรียส จำกัด' }, by: 'AEY', clientKey: 'dk-65-1' });
}, 'ไม่มีชื่อสินค้า');
truthy2('บอกด้วยว่าผิดกฎหมายข้อไหน', /86\/4/.test(err65 || ''));
truthy2('บอกวิธีแก้ที่กดได้', /fixProductLinks/.test(err65 || ''));
/* เลขในเล่มใบกำกับภาษีต้องเรียงไม่ขาด ถ้าจองเลขไปก่อนแล้วค่อยล้ม จะเหลือเลขโหว่ */
eq('ยังไม่ได้กินเลขในเล่มไปแม้แต่เลขเดียว', api65.peekDocNos().rec, before65);

console.log('\n   ตัวตรวจต้องชี้ได้ว่าคอลัมน์ไหนมองสั้นไป');
var rep65 = api65.checkProductLinks();
truthy2('บอกชื่อชีทกับคอลัมน์', /ออเดอร์_รายการ คอลัมน์ E/.test(rep65));
truthy2('บอกว่ามองถึงแค่แถว 8', /แค่ถึงแถว 8/.test(rep65));
truthy2('บอกแถวที่ไม่มีชื่อสินค้าด้วย', /ไม่มีชื่อสินค้า/.test(rep65));

console.log('\n   ซ่อมแล้วต้องออกใบได้จริง');
var fix65 = api65.fixProductLinks();
truthy2('บอกว่าแก้ให้แล้ว', /แก้ให้แล้ว/.test(fix65));
var f65 = fx65.sheets['ออเดอร์_รายการ'].cell(DATA_ROW, 5).f;
truthy2('ช่วงถูกขยายถึงแถวที่ฐานสินค้ามีสูตรถึง', /\$D\$150/.test(f65));
truthy2('ส่วนอื่นของสูตรไม่ถูกแตะ',
  /IFERROR\(VLOOKUP\(\$D6,/.test(f65) && /"ไม่พบ SKU"/.test(f65));
truthy2('ลากลงครบทั้งคอลัมน์',
  /\$D\$150/.test(fx65.sheets['ออเดอร์_รายการ'].cell(200, 5).f || ''));

var ord65b = api65.getOrders(0).filter(function (o) { return o.no === o65.no })[0];
eq('ทุกบรรทัดมีชื่อสินค้าแล้ว',
  ord65b.items.filter(function (i) { return i.nameOk === false }).length, 0);
eq('และเป็นชื่อจริง ไม่ใช่รหัส', ord65b.items[2].name, 'ของซื้อมาขายไปที่อยู่เลยขอบ');

var rec65 = api65.issueDoc({ type: 'rec', orderNo: o65.no,
  cust: { name: 'บริษัท ช้อยส์ อินทีเรียส จำกัด' }, by: 'AEY', clientKey: 'dk-65-2' });
truthy2('ออกใบกำกับภาษีได้แล้ว', !!rec65.no);
var got65 = api65.getDoc(rec65.no);
truthy2('ช่องรายการบนใบเป็นชื่อสินค้า ไม่ใช่รหัส',
  got65.doc.lines.filter(function (l) { return /^SKU-/.test(l.name) }).length === 0);

console.log('\n   ตรวจซ้ำต้องสะอาด');
truthy2('ไม่เหลือคอลัมน์ที่มองสั้นไป', /ครบแล้ว/.test(api65.checkProductLinks()));

console.log('\n   growProducts ต้องเตือนเรื่องนี้เอง ไม่ปล่อยให้ไปเจอบนใบภาษี');
/* รอบแรกที่เจ้าของร้านสั่ง growProducts มันขยายฐานสินค้าให้แล้วบอกว่าเสร็จ
   ทั้งที่งานยังไม่จบ — สูตรของชีทอื่นยังมองไม่ถึงแถวใหม่ อีกไม่กี่ชั่วโมงต่อมา
   "SKU-X020" ก็ไปนั่งอยู่บนใบกำกับภาษีที่ส่งลูกค้า */
var fx66 = FS.build({ nameLookupLast: 8 });
var prod66 = fx66.sheets['ฐานสินค้า'];
/* ฐานสินค้ามีสูตรแค่ถึงแถว 20 ส่วน สต๊อกคงเหลือ ถึง 150 — สภาพเดียวกับชีทจริง
   ตอนเช้าวันที่ 17 ก.ย. ที่ทำให้ growProducts มีงานให้ทำ */
[1, 11, 12, 13].forEach(function (c) {
  for (var rr = 21; rr <= 150; rr++) prod66.cell(rr, c).f = null;
});
var api66 = FS.load(fx66);
var grow66 = api66.growProducts();
truthy2('บอกว่ายังไม่จบ ต้องสั่ง fixProductLinks ต่อ', /fixProductLinks/.test(grow66));
truthy2('บอกเหตุผลว่าจะเกิดอะไรถ้าไม่ทำ', /ไม่มีชื่อ/.test(grow66));

console.log('\n   ไม่มีช่องสูตรถูกเขียนทับ');
var over65 = [];
for (var nm65 in fx65.sheets) over65 = over65.concat(fx65.sheets[nm65].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over65, []);

/* ------------------- 66ข. อีเมลกับเลขผู้เสียภาษี ต้องลงชีทตั้งแต่ตอนคีย์ออเดอร์ */
console.log('\n66ข. อีเมลกับเลขผู้เสียภาษีของลูกค้า ต้องเก็บไว้ตั้งแต่ตอนรับออเดอร์');
/* 14 ธ.ค. 69 เจ้าของร้าน: "ลูกค้าที่ให้ออกใบแวต ต้องมานั่งคีย์ทีหลัง"
   ของเดิมสองค่านี้มีที่อยู่แค่ในชีท เอกสาร ซึ่งเขียนตอนออกใบกำกับภาษีแล้วเท่านั้น
   ลูกค้าที่บอกตั้งแต่สั่งว่าจะเอาใบกำกับภาษี จึงไม่มีที่ให้จดไว้ก่อนเลย */
var fx70 = FS.build();
var api70 = FS.load(fx70);
api70.setup();
var o70 = api70.createOrder(order({
  cust: 'บริษัท ตัวอย่าง จำกัด',
  email: '  acct@example.co.th  ',
  taxId: '0-1055-00000-00-1',
  items: [{ sku: 'SKU-141', qty: 1 }]
}));
truthy2('บันทึกออเดอร์ได้', !!o70.no);

var head70 = fx70.sheets['ออเดอร์_หัวบิล'];
var row70 = 0;
for (var r70 = DATA_ROW; r70 <= head70.maxRows; r70++) {
  if (String(head70.cell(r70, 1).v || '') === o70.no) { row70 = r70; break; }
}
truthy2('หาแถวหัวบิลเจอ', row70 > 0);
eq('อีเมลลงช่อง AB แบบตัดช่องว่างหัวท้ายแล้ว',
   head70.cell(row70, 28).v, 'acct@example.co.th');
/* ขีดคั่นที่ลูกค้าพิมพ์มาไม่ใช่ส่วนหนึ่งของเลข ถ้าเก็บไปทั้งขีด
   ตอนเทียบว่าลูกค้าคนนี้เคยให้เลขอะไรไว้ จะกลายเป็นคนละเลขกันทันที */
eq('เลขผู้เสียภาษีเก็บเฉพาะตัวเลข', head70.cell(row70, 29).v, '0105500000001');

console.log('\n   ศูนย์หน้าของเลขภาษีต้องไม่หาย');
/* 0105500000003 ถ้าชีทเดาชนิดเองจะกลายเป็น 105500000003
   แล้วใบกำกับภาษีที่พิมพ์ออกไปลูกค้าใช้เครดิตภาษีซื้อไม่ได้ทั้งใบ */
eq('ช่องเลขภาษีถูกตั้งเป็นข้อความก่อนเขียน', head70.cell(row70, 29).fmt, '@');
truthy2('ค่าที่เก็บยังขึ้นต้นด้วยศูนย์',
   String(head70.cell(row70, 29).v).charAt(0) === '0');

console.log('\n   แล้วต้องส่งกลับไปให้หน้าจอด้วย');
var back70 = api70.getOrders(50).filter(function (x) { return x.no === o70.no })[0];
eq('อีเมลกลับไปถึงหน้าจอ', back70 && back70.email, 'acct@example.co.th');
eq('เลขภาษีกลับไปถึงหน้าจอ', back70 && back70.taxId, '0105500000001');

console.log('\n   สมุดลูกค้าต้องเห็นด้วย ทั้งที่ยังไม่เคยออกใบกำกับภาษีให้สักใบ');
/* ถ้าสมุดลูกค้าอ่านแต่ชีทเอกสาร ข้อมูลที่อุตส่าห์จดไว้ตอนรับออเดอร์
   ก็จะไม่ถูกเอามาใช้สักครั้ง จนกว่าจะออกใบไปแล้วหนึ่งใบ ซึ่งสายไปแล้ว */
var book70 = api70.findCustomers('บริษัท ตัวอย่าง', 10);
var hit70 = (book70 || []).filter(function (c) { return c.name === 'บริษัท ตัวอย่าง จำกัด' })[0];
eq('สมุดลูกค้าจำเลขภาษีไว้ให้', hit70 && hit70.taxId, '0105500000001');
eq('สมุดลูกค้าจำอีเมลไว้ให้', hit70 && hit70.email, 'acct@example.co.th');

console.log('\n   ออเดอร์ที่ไม่ได้ให้เลขมา ต้องว่างไว้เฉย ๆ ไม่ใช่งอกค่าขึ้นมา');
var o71 = api70.createOrder(order({
  cust: 'ลูกค้าเงินสด', items: [{ sku: 'SKU-141', qty: 1 }]
}));
var back71 = api70.getOrders(50).filter(function (x) { return x.no === o71.no })[0];
eq('อีเมลว่าง', back71 && back71.email, '');
eq('เลขภาษีว่าง', back71 && back71.taxId, '');

/* ------------------- 66ก. สองชีทยาวเท่ากัน = ตันพร้อมกัน ต้องมีทางต่อแถว */
console.log('\n66ก. ฐานสินค้า เต็ม แต่ สต๊อกคงเหลือ ยาวเท่ากัน — ต้องขยายต่อได้');
/* 14 ธ.ค. 69 เจ้าของร้านรับสินค้าตัวที่ 152 เข้าระบบไม่ได้ ขึ้นว่า ฐานสินค้า เต็มแล้ว
   สั่ง growProducts มันบอกให้สั่ง repairStockSheet ก่อน แต่ repairStockSheet
   แค่ซ่อมสูตรในช่วงเดิม ไม่ได้ต่อแถวให้ยาวขึ้นเลย แถม STOCK_LAST ยังตรึงไว้ที่ 150
   ทั้งที่ชีทจริงยาวถึงแถว 156 ไปแล้ว — สั่งกี่รอบก็วนกลับมาที่เดิม
   ไม่มีทางออกในระบบเลยสักทาง นอกจากลากสูตรเองในชีท ซึ่งลากผิดแถวเดียว
   ยอดสต๊อกจะไปผูกกับสินค้าคนละตัวแบบไม่มีอะไรฟ้อง */
function lastFormulaRow68(sh, col) {
  var last = 0;
  for (var r = DATA_ROW; r <= sh.maxRows; r++) if (sh.cell(r, col).f) last = r;
  return last;
}
var fx68 = FS.build();
var api68 = FS.load(fx68);
var stock68 = fx68.sheets['สต๊อกคงเหลือ'];
var prod68 = fx68.sheets['ฐานสินค้า'];

var before68 = { stock: lastFormulaRow68(stock68, 1), prod: lastFormulaRow68(prod68, 1) };
eq('ตั้งต้นสองชีทยาวเท่ากันจริง ๆ', before68.stock, before68.prod);

console.log('\n   สภาพที่เจอจริง: growProducts ไปต่อไม่ได้');
var stuck68 = api68.growProducts();
truthy2('บอกว่าต้องขยาย สต๊อกคงเหลือ ก่อน', /สต๊อกคงเหลือ/.test(stuck68 || ''));
eq('และยังไม่ได้ต่อแถวให้ ฐานสินค้า', lastFormulaRow68(prod68, 1), before68.prod);

console.log('\n   growStock ต้องต่อแถวให้ชีทสต๊อกได้จริง');
var grew68 = api68.growStock();
var afterStock68 = lastFormulaRow68(stock68, 1);
truthy2('ชีทสต๊อกยาวขึ้นจริง', afterStock68 > before68.stock);
truthy2('บอกขั้นต่อไปว่าให้สั่ง growProducts', /growProducts/.test(grew68 || ''));
/* ชีทนี้ผูกกับ ฐานสินค้า แบบแถวต่อแถว ลอกผิดแถวแล้วยอดจะไปอยู่กับสินค้าคนละตัว
   โดยตัวเลขยังดูปกติทุกช่อง เป็นอาการที่หาสาเหตุยากที่สุดของชีทนี้ */
var skew68 = 0;
for (var r68 = DATA_ROW; r68 <= afterStock68; r68++) {
  var m68 = /ฐานสินค้า'!\$B(\d+)/.exec(stock68.cell(r68, 2).f || '');
  if (m68 && Number(m68[1]) !== r68) skew68++;
}
eq('ไม่มีแถวไหนชี้ผิดตัวสินค้า', skew68, 0);

console.log('\n   แล้ว growProducts ถึงจะไปต่อได้');
var go68 = api68.growProducts();
truthy2('คราวนี้ลากสูตรให้จริง', /ลากสูตรจากแถว/.test(go68 || ''));
truthy2('ฐานสินค้ายาวขึ้นตาม', lastFormulaRow68(prod68, 1) > before68.prod);

console.log('\n   แถวต้นแบบพังอยู่ ต้องไม่ลอกของพังลงไปทั้งชีท');
/* ลอกแถวที่ขึ้น #REF! ลงไปอีกร้อยแถว คือการแพร่ของพังให้เต็มชีท
   ซึ่งแย่กว่าชีทที่สั้นไปเฉย ๆ เพราะซ่อมคืนยากกว่ากันมาก */
var fx69 = FS.build();
var stock69 = fx69.sheets['สต๊อกคงเหลือ'];
var api69 = FS.load(fx69);
var before69 = lastFormulaRow68(stock69, 1);
stock69.cell(before69, 3).f = '=#REF!';
var refuse69 = api69.growStock();
truthy2('บอกให้ไปสั่ง repairStockSheet ก่อน', /repairStockSheet/.test(refuse69 || ''));
eq('และไม่ต่อแถวให้เลยสักแถว', lastFormulaRow68(stock69, 1), before69);

/* ------------------- 67. ดูใบก่อนออกเลข ต้องไม่กินเลขและไม่แตะชีท */
console.log('\n67. ดูตัวอย่างใบก่อนออกเลข — ต้องไม่กินเลขในเล่ม ไม่ลงทะเบียน');
/* เจ้าของร้าน 17 ก.ย. 69: "ต้องกลับไปแก้อีก" — วันเดียวสามรอบ
   ทุกรอบเป็นเรื่องที่มองเห็นได้ทันทีถ้าได้เห็นกระดาษก่อน (ชื่อผิด · ค่าส่งไม่แยกบรรทัด)
   แต่ของเดิมกดออกเอกสารทีเดียวคือจองเลขทันที แล้วค่อยได้เห็นใบ
   เลขในเล่มใบกำกับภาษีเอาคืนไม่ได้ ต้องยกเลิกแล้วออกใหม่ทุกครั้ง */
var fx67 = FS.build();
var api67 = FS.load(fx67);
api67.setup();
var o67 = api67.createOrder(order({
  cust: 'บริษัท ขอดูก่อน จำกัด',
  ship: 91,
  items: [{ sku: 'SKU-141', qty: 5, price: 96 }]
}));

var noBefore67 = api67.peekDocNos().rec;
var docRows67 = rowsWith(fx67.sheets['เอกสาร'], api67.SH.doc.IN.no).length;

var pv67 = api67.previewDoc({ type: 'rec', orderNo: o67.no, vatMode: 'incl' });
truthy2('บอกว่าเป็นตัวอย่าง', pv67.preview === true);
eq('ตัวอย่างไม่มีเลขใบ', pv67.no, '');
eq('ยังไม่กินเลขในเล่ม', api67.peekDocNos().rec, noBefore67);
eq('ไม่มีแถวใหม่ในชีท เอกสาร',
  rowsWith(fx67.sheets['เอกสาร'], api67.SH.doc.IN.no).length, docRows67);

console.log('\n   ค่าจัดส่งต้องแยกบรรทัดให้เอง ไม่ต้องรอลูกค้าทัก');
/* ลูกค้าจริงทักมาว่า "แยกราคาค่าสินค้า กับค่าขนส่งค่ะ รบกวนแก้ไขให้ใหม่ได้มั้ยคะ" */
eq('มีสองบรรทัด สินค้ากับค่าจัดส่ง', pv67.doc.lines.length, 2);
eq('บรรทัดที่สองคือค่าจัดส่ง', pv67.doc.lines[1].name, 'ค่าจัดส่ง');
eq('ค่าจัดส่งเท่าที่คีย์ไว้', pv67.doc.lines[1].amount, 91);
eq('ยอดรวมเท่ากับที่ลูกค้าจ่าย', pv67.doc.total, 571);
eq('ฐานภาษีบวก VAT ต้องเท่ายอดรวมพอดี',
  Math.round((pv67.doc.base + pv67.doc.vat) * 100) / 100, 571);

console.log('\n   ตัวอย่างกับใบจริงต้องออกมาเหมือนกันเป๊ะ');
var real67 = api67.issueDoc({ type: 'rec', orderNo: o67.no, vatMode: 'incl',
  cust: { name: 'บริษัท ขอดูก่อน จำกัด' }, by: 'AEY', clientKey: 'dk-67-1' });
eq('ยอดรวมตรงกัน', real67.doc.total, pv67.doc.total);
eq('ฐานภาษีตรงกัน', real67.doc.base, pv67.doc.base);
eq('VAT ตรงกัน', real67.doc.vat, pv67.doc.vat);
eq('จำนวนบรรทัดตรงกัน', real67.doc.lines.length, pv67.doc.lines.length);
truthy2('คราวนี้ถึงจะกินเลข', api67.peekDocNos().rec !== noBefore67);

console.log('\n   ตัวอย่างต้องติดด่านชื่อสินค้าเหมือนใบจริง');
/* ถ้าตัวอย่างวาดได้แต่ใบจริงออกไม่ได้ คนจะรู้ตัวตอนกดออกเอกสารอยู่ดี
   ซึ่งคือปัญหาเดิมที่ตัวอย่างตั้งใจจะแก้ */
var fx67b = FS.build({ nameLookupLast: 8 });
var api67b = FS.load(fx67b);
var o67b = api67b.createOrder(order({
  items: [{ free: true, name: 'ของเลยขอบ', qty: 1, price: 100, cost: 50 }]
}));
throws('ตัวอย่างก็ต้องไม่ยอมวาดให้', function () {
  api67b.previewDoc({ type: 'rec', orderNo: o67b.no });
}, 'ไม่มีชื่อสินค้า');

console.log('\n   ไม่มีช่องสูตรถูกเขียนทับ');
var over67 = [];
for (var nm67 in fx67.sheets) over67 = over67.concat(fx67.sheets[nm67].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกแตะ', over67, []);

/* ============================================================ 68
   ช่วงแถวในสูตรสั้นกว่าข้อมูล — ของที่กรอกใหม่หายเงียบ

   ของจริงที่ร้านเจอ: เจ้าของร้านนับสต๊อกทุกวัน กรอกทุกวัน แล้วบอกว่า
   "ใส่แล้วไม่ตัดให้ เลขมั่วไปหมด" ไล่ดูชีทจริงพบว่าแอปเขียนครบทุกแถว
   แต่สูตรในชีท สต๊อกคงเหลือ เขียนช่วงไว้ตายตัวถึงแถว 16 ของชีท รับเข้า
   ตั้งแต่ตอนที่ชีทยังมีข้อมูลไม่กี่แถว แถว 17 เป็นต้นไปจึงไม่ถูกนับเลย
   รวมของที่หายไป 5,435 ชิ้น และยอดคงเหลือออกมาติดลบทั้งที่ของเต็มชั้น

   อาการนี้เงียบกว่าทุกอย่างที่เคยเจอ — ไม่ error ไม่มี #REF! ไม่มีเลขนิ่ง
   ตัวเลขยังดูปกติทุกช่อง แค่ "ไม่นับ" ของใหม่เท่านั้น                      */
console.log('\n68. ช่วงแถวในสูตรสั้นกว่าข้อมูล — ของที่กรอกใหม่หายเงียบ');
var fx68 = FS.build();
var api68 = FS.load(fx68);
api68.setup();
var st68 = fx68.sheets['สต๊อกคงเหลือ'];
var rv68 = fx68.sheets['รับเข้า'];
var sku68 = fx68.sheets['ฐานสินค้า'].cell(DATA_ROW, 2).v;

/* จำลองสูตรของเจ้าของร้านที่เขียนช่วงไว้ตายตัวถึงแถว 16 */
var CUT = 16;
[6, 7].forEach(function (c) {
  for (var r = DATA_ROW; r <= 150; r++) {
    var f = String(st68.cell(r, c).f || '');
    st68.cell(r, c).f = f.replace(/(!\$[A-Z]{1,3}\$6:\$[A-Z]{1,3})(?!\d)/g, '$1' + CUT);
  }
});
truthy2('ตั้งสูตรให้สั้นถึงแถว 16 ได้',
  String(st68.cell(DATA_ROW, 6).f).indexOf('$H$6:$H16') > -1);

/* กรอกรับเข้าจนเลยแถว 16 ไป — แถวก่อนหน้านั้นต้องนับได้ แถวหลังต้องหาย */
function recvAt(row, sku, qty, type) {
  rv68.cell(row, 2).v = new Date();
  rv68.cell(row, 3).v = 'PO-' + row;
  rv68.cell(row, 4).v = type || 'ซื้อเข้า';
  rv68.cell(row, 6).v = sku;
  rv68.cell(row, 8).v = qty;
}
recvAt(CUT, sku68, 40);        /* แถวสุดท้ายที่สูตรเห็น */
recvAt(CUT + 1, sku68, 1500);  /* แถวแรกที่สูตรมองไม่เห็น */
recvAt(CUT + 2, sku68, 230, 'ปรับเพิ่ม');
fx68.recalc();

function stockOf(sku) {
  for (var r = DATA_ROW; r <= 150; r++) {
    if (st68.cell(r, 2).v === sku) {
      return { got: Number(st68.cell(r, 6).v || 0), left: Number(st68.cell(r, 9).v || 0) };
    }
  }
  return null;
}
var bad68 = stockOf(sku68);
eq('ก่อนซ่อม: นับได้แค่แถวที่สูตรเอื้อมถึง 40 ชิ้น', bad68.got, 40);
truthy2('อีก 1,730 ชิ้นหายเงียบ ไม่มีอะไรฟ้อง', bad68.got < 40 + 1730);

console.log('\n   สั่งซ่อมแล้วต้องนับครบ โดยไม่แตะเงื่อนไขในสูตรเดิม');
var wordsBefore = String(st68.cell(DATA_ROW, 6).f).match(/"[^"]*"/g).join(',');
var out68 = api68.fixStockSumRange();
truthy2('บอกว่าขยายช่วงให้กี่คอลัมน์', /ขยายช่วงแถว/.test(out68));
fx68.recalc();

var good68 = stockOf(sku68);
eq('หลังซ่อม: นับครบทั้ง 1,770 ชิ้น', good68.got, 40 + 1500 + 230);
eq('เงื่อนไขในสูตรยังเป็นของเดิมทุกคำ ไม่ได้เขียนสูตรใหม่ทับ',
  String(st68.cell(DATA_ROW, 6).f).match(/"[^"]*"/g).join(','), wordsBefore);
truthy2('ขยายลงครบทุกแถว ไม่ใช่แค่แถว 6',
  String(st68.cell(DATA_ROW + 40, 6).f).indexOf('$H16,') < 0 &&
  String(st68.cell(DATA_ROW + 40, 6).f).indexOf('SUMIFS') > -1);

console.log('\n   สั่งซ้ำต้องไม่ขยายซ้ำ และไม่มีช่องสูตรของเจ้าของร้านถูกเขียนใหม่');
var again68 = api68.fixStockSumRange();
truthy2('สั่งซ้ำแล้วบอกว่าครบอยู่แล้ว', /ครบอยู่แล้ว/.test(again68));

/* ของจริงเข้าทาง setup ได้ด้วย เจ้าของร้านจะได้ไม่ต้องจำชื่อฟังก์ชันเพิ่มอีกตัว */
var fx68b = FS.build();
var api68b = FS.load(fx68b);
api68b.setup();
var st68b = fx68b.sheets['สต๊อกคงเหลือ'];
for (var r68 = DATA_ROW; r68 <= 150; r68++) {
  var f68 = String(st68b.cell(r68, 6).f || '');
  st68b.cell(r68, 6).f = f68.replace(/(!\$[A-Z]{1,3}\$6:\$[A-Z]{1,3})(?!\d)/g, '$1' + CUT);
}
var rep68 = api68b.repairStockSheet();
truthy2('สั่ง repairStockSheet ก็ขยายช่วงให้ด้วย', /ขยายช่วงแถว/.test(rep68));

/* ============================================================ 69
   ประเภทที่มีในดรอปดาวน์ แต่ไม่มีสูตรไหนนับ

   ของจริง: ร้านกรอกน้ำยาจากถัง 200 ลิตรใส่ขวดขายทุกวัน ลงแถวประเภท "เติมน้ำยา"
   คำนี้ระบบเป็นคนเติมเข้าดรอปดาวน์เองเพื่อไม่ให้ช่องขึ้นสามเหลี่ยมเตือน
   แต่ไม่เคยมีใครเพิ่มเข้าไปในสูตรของชีท สต๊อกคงเหลือ ซึ่งนับแค่สามคำเดิม
   น้ำยาทุกขวดที่เติมมาตลอดจึงไม่เคยถูกนับเข้าสต๊อกเลย IPA เติมไป 230 ขวด
   ชีทแสดง รับเข้า = 0 คงเหลือ −19 แล้วหน้าร้านขึ้นว่าสินค้าหมด               */
console.log('\n69. ประเภทที่มีให้เลือก แต่ไม่มีสูตรไหนนับ');
var fx69 = FS.build();
var api69 = FS.load(fx69);
api69.setup();
var st69 = fx69.sheets['สต๊อกคงเหลือ'];
var rv69 = fx69.sheets['รับเข้า'];
var sku69 = fx69.sheets['ฐานสินค้า'].cell(DATA_ROW, 2).v;

truthy2('ดรอปดาวน์มีคำว่า เติมน้ำยา ให้เลือก',
  JSON.stringify(api69.getBootstrap().lists.recvType).indexOf('เติมน้ำยา') > -1);

/* setup เพิ่งซ่อมให้ไปแล้ว ถอดคำออกก่อนเพื่อจำลองชีทของจริงที่ยังไม่เคยซ่อม
   (สูตรของร้านเขียนไว้ตั้งแต่ก่อนที่คำว่า "เติมน้ำยา" จะมีในดรอปดาวน์) */
function dropTerm(col, word) {
  for (var r = DATA_ROW; r <= 150; r++) {
    var f = String(st69.cell(r, col).f || '');
    if (f.indexOf(word) < 0) continue;
    var at = f.indexOf('+SUMIFS(');
    while (at > -1) {
      var d = 0, e = -1;
      for (var j = at + 7; j < f.length; j++) {
        if (f.charAt(j) === '(') d++;
        else if (f.charAt(j) === ')') { d--; if (!d) { e = j; break } }
      }
      if (e < 0) break;
      if (f.slice(at, e + 1).indexOf(word) > -1) { f = f.slice(0, at) + f.slice(e + 1); at = f.indexOf('+SUMIFS('); }
      else at = f.indexOf('+SUMIFS(', e);
    }
    st69.cell(r, col).f = f;
  }
}
dropTerm(6, 'เติมน้ำยา');
truthy2('แต่สูตรของร้านไม่ได้นับคำนี้',
  String(st69.cell(DATA_ROW, 6).f).indexOf('เติมน้ำยา') < 0);

rv69.cell(DATA_ROW, 2).v = new Date();
rv69.cell(DATA_ROW, 4).v = 'เติมน้ำยา';
rv69.cell(DATA_ROW, 6).v = sku69;
rv69.cell(DATA_ROW, 8).v = 230;
fx69.recalc();

function got69() {
  for (var r = DATA_ROW; r <= 150; r++) {
    if (st69.cell(r, 2).v === sku69) return Number(st69.cell(r, 6).v || 0);
  }
  return null;
}
eq('ก่อนซ่อม: เติมน้ำยา 230 ขวด แต่สต๊อกนับได้ 0', got69(), 0);

console.log('\n   สั่งซ่อมแล้วต้องนับให้ โดยไม่ประกอบสูตรใหม่ทับ');
var rangeBefore = String(st69.cell(DATA_ROW, 6).f).match(/\$[A-Z]{1,3}\$6:\$[A-Z]{1,3}/g).join(',');
var out69 = api69.fixStockRecvTypes();
truthy2('บอกว่าเพิ่มคำไหนเข้าไป', /เติมน้ำยา/.test(out69));
fx69.recalc();
eq('หลังซ่อม: นับครบ 230 ขวด', got69(), 230);
eq('ช่วงและคอลัมน์ที่อ้างยังเหมือนเดิมเป๊ะ ก๊อปก้อนเดิมมาไม่ได้เขียนใหม่',
  String(st69.cell(DATA_ROW, 6).f).match(/\$[A-Z]{1,3}\$6:\$[A-Z]{1,3}/g).join(',').indexOf(rangeBefore), 0);
truthy2('ลากลงครบทุกแถว',
  String(st69.cell(DATA_ROW + 40, 6).f).indexOf('เติมน้ำยา') > -1);

console.log('\n   ตรวจนับ ต้องไม่ถูกเติมเข้าสูตรบวก ไม่งั้นยอดเด้งสองเท่า');
truthy2('สูตรไม่มีคำว่า ตรวจนับ',
  String(st69.cell(DATA_ROW, 6).f).indexOf('ตรวจนับ') < 0);
truthy2('และบอกไว้ว่าข้ามให้ตั้งใจ เพราะอะไร', /ข้ามให้ตั้งใจ/.test(out69));

truthy2('สั่งซ้ำแล้วบอกว่าครบอยู่แล้ว',
  /ครบอยู่แล้ว|มีสูตรนับให้อยู่แล้ว/.test(api69.fixStockRecvTypes()));

var over69 = [];
for (var n69 in fx69.sheets) over69 = over69.concat(fx69.sheets[n69].overwrittenFormulas);
eq('ไม่มีช่องสูตรอื่นถูกเขียนทับ', over69, []);

/* ============================= 70. หน่วยนับที่แก้ในแอป ต้องไปถึงกระดาษ

   หน่วยนับถูกพิมพ์ลงใบกำกับภาษีในช่อง "จำนวน (Quantity)" ตรง ๆ
   เจ้าของร้านแจ้ง 4 ต.ค. 69 ว่าใบขึ้นว่า "1 ขวด/แกลลอน" อยากให้เป็น "can"
   เส้นทางที่ต้องถูกทั้งเส้น: ฐานสินค้า → ออเดอร์_รายการ (สูตร) → ใบที่พิมพ์

   และข้อสำคัญที่สุด: ใบที่ออกไปแล้ว ต้องไม่เปลี่ยนตาม
   ใบที่ลูกค้าถืออยู่กับใบที่พิมพ์ซ้ำ ต้องเป็นกระดาษใบเดียวกันเสมอ     */
console.log('\n70. หน่วยนับที่แก้ในแอป ต้องไปโผล่บนใบที่พิมพ์');
var fx70 = FS.build();
var api70 = FS.load(fx70, {});
api70.setup();
api70.setupShopColumns();

/* ออกใบก่อนเปลี่ยนหน่วย — ใบนี้คือใบที่ลูกค้าถืออยู่แล้ว */
var o70a = api70.createOrder(order({ items: [{ sku: 'SKU-141', qty: 2, price: 100 }] }));
var d70a = api70.issueDoc({ clientKey: 'u70a', type: 'rec', orderNo: o70a.no,
                            cust: { name: 'บริษัท ทดสอบ จำกัด' } });
var unitBefore = api70.getDoc(d70a.no).doc.lines[0].unit;
truthy2('ใบแรกใช้หน่วยเดิมของสินค้า', !!unitBefore);

console.log('\n   เปลี่ยนหน่วยเป็น can จากโหมดแก้ไขร้าน');
var u70 = api70.setShopUnit({ unit: 'can', skus: ['SKU-141'] });
eq('เปลี่ยนให้หนึ่งตัว', u70.changed, 1);

/* ชีทออเดอร์_รายการ ดึงหน่วยมาจาก ฐานสินค้า ด้วยสูตร ของเก่าจึงขยับตามไปด้วย
   ซึ่งถูกแล้วสำหรับหน้าจอ แต่กระดาษที่ออกไปแล้วต้องไม่ขยับ */
console.log('\n   ใบที่ออกใหม่ ต้องขึ้นว่า can');
var o70b = api70.createOrder(order({ items: [{ sku: 'SKU-141', qty: 2, price: 100 }] }));
var d70b = api70.issueDoc({ clientKey: 'u70b', type: 'rec', orderNo: o70b.no,
                            cust: { name: 'บริษัท ทดสอบ จำกัด' } });
eq('บรรทัดสินค้าบนใบใหม่ใช้หน่วย can', api70.getDoc(d70b.no).doc.lines[0].unit, 'can');
eq('ค่าจัดส่งยังเป็น ครั้ง ไม่ได้โดนเปลี่ยนตามไปด้วย',
   api70.getDoc(d70b.no).doc.lines.filter(function (l) { return l.name === 'ค่าจัดส่ง' })[0].unit,
   'ครั้ง');

console.log('\n   แต่ใบเก่าที่ออกไปแล้ว ต้องพิมพ์ซ้ำได้เหมือนเดิมเป๊ะ');
var again70 = api70.getDoc(d70a.no);
eq('พิมพ์ซ้ำได้จากภาพถ่ายของใบ ไม่ได้ประกอบใหม่', again70.exact, true);
eq('หน่วยบนใบเก่าไม่เปลี่ยนตาม', again70.doc.lines[0].unit, unitBefore);

var over70 = [];
for (var n70 in fx70.sheets) over70 = over70.concat(fx70.sheets[n70].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกเขียนทับตลอดข้อนี้', over70, []);

/* ===================== 71. แก้วันที่บนใบ โดยไม่เผาเลขในเล่ม

   ของเดิมล็อกวันที่ไว้ แก้ไม่ได้เลย เหตุผลคือ "วันที่คือจุดตั้งต้นทางภาษี"
   ซึ่งจริง แต่ยอดเงินก็เป็นจุดตั้งต้นทางภาษีเหมือนกัน และยอดแก้ได้มาตลอด
   เส้นแบ่งจริงของระบบคือ "ใบออกจากร้านไปหรือยัง" (ช่อง ส่งแล้ว)

   ของจริง 4 ต.ค. 69: ใบ ONIV26-00342 ลงวันที่ 29 ก.ย. ตามวันที่สั่งซื้อ
   ลูกค้าขอให้เป็นวันที่ออกจริง ถ้าแก้วันไม่ได้ ต้องยกเลิกแล้วออกใหม่
   = เผาเลขในเล่มทิ้งหนึ่งเลขเพราะวันที่ ซึ่งปุ่มแก้ใบมีไว้เพื่อไม่ให้เกิด  */
console.log('\n71. แก้วันที่บนใบ โดยใช้เลขเดิม');
var fx71 = FS.build();
var api71 = FS.load(fx71, {});
api71.setup();
var doc71 = fx71.sheets['เอกสาร'];

var o71 = api71.createOrder(order({
  cust: 'บริษัท เรือนเอกดีไซน์', ship: 0, discount: 0,
  items: [{ sku: 'SKU-141', qty: 5, price: 75 }]
}));
var d71 = api71.issueDoc({
  type: 'rec', orderNo: o71.no, cust: { name: 'บริษัท เรือนเอกดีไซน์' },
  date: '2026-09-29', by: 'AEY', vatMode: 'excl', clientKey: 'dk-71-1'
});
var row71 = rowsWith(doc71, DOC_NO).filter(function (r) {
  return doc71.cell(r, DOC_NO).v === d71.no;
})[0];
function date71() {
  var v = doc71.cell(row71, DOC_DATE).v;
  return api71.isoDate_(v);
}
eq('ใบออกมาลงวันที่ 29 ก.ย. ตามที่สั่ง', date71(), '2026-09-29');

console.log('\n   ไม่ได้สั่งแก้วัน ต้องไม่ขยับเอง');
api71.reviseDoc({ no: d71.no, why: 'แก้ชื่อผู้ซื้อให้ตรงทะเบียน', by: 'AEY',
                  cust: { name: 'บริษัท เรือนเอกดีไซน์ จำกัด' }, clientKey: 'rk-71-0' });
eq('วันที่ยังเป็นวันเดิม', date71(), '2026-09-29');

console.log('\n   ลูกค้าขอให้เป็นวันที่ออกจริง — เลขใบต้องไม่เปลี่ยน');
var today71 = api71.isoDate_(new Date());
var r71 = api71.reviseDoc({
  no: d71.no, why: 'ลูกค้าขอให้ลงวันที่ออกจริง ไม่ใช่วันที่สั่งซื้อ', by: 'AEY',
  date: today71, clientKey: 'rk-71-1'
});
eq('ยังเป็นใบเลขเดิม ไม่ได้กินเลขใหม่', r71.no, d71.no);
eq('ไม่มีแถวใบใหม่งอกขึ้นมา', rowsWith(doc71, DOC_NO).length, 1);
eq('วันที่ในชีทเปลี่ยนแล้ว', date71(), today71);
eq('บอกกลับไปว่าวันที่ขยับ', r71.dateMoved, true);
eq('และบอกวันเดิมด้วย', r71.dateBefore, '2026-09-29');

console.log('\n   วันเดิมต้องตามย้อนได้ ไม่ใช่หายไปกับการเขียนทับ');
var rev71 = String(doc71.cell(row71, DOC_REV).v);
truthy2('ประวัติการแก้ใบจดวันเดิมไว้', rev71.indexOf('วันที่เดิม 2026-09-29') > -1);
truthy2('และจดวันใหม่ไว้ด้วย', rev71.indexOf(today71) > -1);
truthy2('Log จดวันที่เปลี่ยนไว้ด้วย', (function () {
  var lg = fx71.sheets['Log'];
  for (var r = DATA_ROW; r <= lg.getMaxRows(); r++) {
    if (String(lg.cell(r, 10).v || '').indexOf('2026-09-29 → ' + today71) > -1) return true;
  }
  return false;
})());

console.log('\n   ภาพถ่ายของใบต้องลงวันใหม่ด้วย ไม่งั้นพิมพ์ซ้ำได้วันเก่า');
eq('พิมพ์ซ้ำแล้วได้วันใหม่', api71.getDoc(d71.no).meta.date, today71);
truthy2('ยังเป็นใบที่มีภาพถ่ายจริง', api71.getDoc(d71.no).exact);

console.log('\n   สิ่งที่ยังต้องห้าม');
throws('ลงวันที่ล่วงหน้าไม่ได้', function () {
  api71.reviseDoc({ no: d71.no, why: 'ลองลงวันหน้า', date: '2027-01-01',
                    clientKey: 'rk-71-2' });
}, 'ล่วงหน้า');
throws('วันที่อ่านไม่ออก ต้องฟ้อง ไม่ใช่เงียบแล้วใช้ของเดิม', function () {
  api71.reviseDoc({ no: d71.no, why: 'ลองวันมั่ว', date: 'เมื่อวาน',
                    clientKey: 'rk-71-3' });
}, 'อ่านไม่ออก');
eq('ใบไม่ถูกแตะเลยหลังสองข้อที่ต้องห้าม', date71(), today71);

console.log('\n   ใบที่ส่งให้ลูกค้าแล้ว ห้ามแก้วัน ต้องยกเลิกแล้วออกใหม่');
api71.markSent(d71.no, 'AEY');
throws('กดส่งแล้ว แก้วันไม่ได้อีก', function () {
  api71.reviseDoc({ no: d71.no, why: 'ขอแก้วันอีกที', date: '2026-10-01',
                    clientKey: 'rk-71-4' });
}, 'ส่งให้ลูกค้าแล้ว');
eq('วันที่ยังเป็นวันที่แก้ไว้ก่อนกดส่ง', date71(), today71);

var over71 = [];
for (var n71 in fx71.sheets) over71 = over71.concat(fx71.sheets[n71].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกเขียนทับตลอดข้อนี้', over71, []);

/* ================== 72. แก้ชื่อ/เบอร์/ที่อยู่ผู้รับ จากหน้าใบปะหน้าพัสดุ

   จุดที่คนรู้ตัวว่าที่อยู่ผิดคือตอนกำลังจะพิมพ์ใบปะหน้าแปะกล่อง ไม่ใช่ตอนนั่งหน้าคอม
   ของเดิมแก้ได้ทางเดียวคือเปิดชีท ออเดอร์_หัวบิล เลื่อนไปคอลัมน์ F บนมือถือ
   ซึ่งทำไม่ได้จริงตอนยืนแพ็คของ ผลคือของไปผิดบ้าน เสียค่าส่งสองเที่ยวและเสียลูกค้า
   (เจ้าของร้านถามเอง 6 ต.ค. 69: "จะกดแก้ที่อยู่บนใบปะหน้ายังไง")              */
console.log('\n72. แก้ที่อยู่ผู้รับจากหน้าใบปะหน้าพัสดุ');
var fx72 = FS.build();
var api72 = FS.load(fx72, {});
api72.setup();
var hd72 = fx72.sheets['ออเดอร์_หัวบิล'];
var IN72 = api72.SH.head.IN;

var o72 = api72.createOrder(order({
  cust: 'คุณ ศุภชัย ทองอนันต์', tel: '0980692519',
  addr: '134 ม.1 ต.พรุเตียว อ.เขาพนม จ.กระบี่ 81140'
}));
var row72 = rowsWith(hd72, IN72.no).filter(function (r) {
  return hd72.cell(r, IN72.no).v === o72.no;
})[0];
function to72() {
  return [String(hd72.cell(row72, IN72.cust).v || ''),
          String(hd72.cell(row72, IN72.tel).v || ''),
          String(hd72.cell(row72, IN72.addr).v || '')];
}
eq('ออเดอร์ตั้งต้นมีผู้รับครบ', to72(),
   ['คุณ ศุภชัย ทองอนันต์', '0980692519', '134 ม.1 ต.พรุเตียว อ.เขาพนม จ.กระบี่ 81140']);

console.log('\n   แก้ที่อยู่อย่างเดียว ช่องอื่นต้องไม่ขยับ');
var r72 = api72.setShipTo({ no: o72.no,
  addr: '99/2 หมู่ 8 ต.บางปลา อ.บางพลี จ.สมุทรปราการ 10540' });
eq('บอกว่าแก้ไปกี่ช่อง', r72.changed, 1);
eq('ที่อยู่เปลี่ยน ชื่อกับเบอร์คงเดิม', to72(),
   ['คุณ ศุภชัย ทองอนันต์', '0980692519',
    '99/2 หมู่ 8 ต.บางปลา อ.บางพลี จ.สมุทรปราการ 10540']);

console.log('\n   ไม่ส่งช่องไหนมา = ไม่ได้จะแก้ช่องนั้น ห้ามล้างทิ้ง');
api72.setShipTo({ no: o72.no, cust: 'คุณ ศุภชัย ทองอนันต์ (บ้านใหม่)' });
eq('แก้ชื่ออย่างเดียว ที่อยู่กับเบอร์ยังอยู่ครบ', to72(),
   ['คุณ ศุภชัย ทองอนันต์ (บ้านใหม่)', '0980692519',
    '99/2 หมู่ 8 ต.บางปลา อ.บางพลี จ.สมุทรปราการ 10540']);
eq('ไม่ส่งอะไรมาเลย ไม่นับว่าแก้', api72.setShipTo({ no: o72.no }).changed, 0);
eq('ส่งค่าเดิมซ้ำ ก็ไม่นับว่าแก้',
   api72.setShipTo({ no: o72.no, tel: '0980692519' }).changed, 0);

console.log('\n   เบอร์โทรเว้นว่างได้ แต่ชื่อกับที่อยู่เว้นไม่ได้');
eq('ลบเบอร์ทิ้งได้ (บางออเดอร์ไม่มีเบอร์จริง ๆ)',
   api72.setShipTo({ no: o72.no, tel: '' }).changed, 1);
eq('เบอร์ว่างแล้ว', to72()[1], '');
throws('ชื่อผู้รับว่างไม่ได้', function () {
  api72.setShipTo({ no: o72.no, cust: '   ' });
}, 'ว่างไม่ได้');
throws('ที่อยู่ผู้รับว่างไม่ได้', function () {
  api72.setShipTo({ no: o72.no, addr: '' });
}, 'ว่างไม่ได้');
eq('สองข้อที่ต้องห้ามไม่ได้แตะชีทเลย', to72()[0], 'คุณ ศุภชัย ทองอนันต์ (บ้านใหม่)');

console.log('\n   ของเดิมต้องตามย้อนได้');
truthy2('Log จดที่อยู่เดิมกับที่อยู่ใหม่ไว้', (function () {
  var lg = fx72.sheets['Log'];
  for (var r = DATA_ROW; r <= lg.getMaxRows(); r++) {
    if (String(lg.cell(r, 4).v || '') !== 'แก้ที่อยู่ผู้รับ') continue;
    if (String(lg.cell(r, 8).v || '').indexOf('134 ม.1') > -1) return true;
  }
  return false;
})());

console.log('\n   สิ่งที่ห้ามแตะ');
throws('ออเดอร์ที่ไม่มีจริง ต้องฟ้อง', function () {
  api72.setShipTo({ no: 'AST-26-9999', addr: 'ที่ไหนสักแห่ง' });
}, 'ไม่พบออเดอร์');
throws('ลูกค้าเรียกเองไม่ได้', function () {
  FS.load(fx72, { email: '' }).setShipTo({ no: o72.no, addr: 'x' });
});
/* ใบกำกับภาษีที่ออกไปแล้วเก็บที่อยู่ของตัวเอง ห้ามขยับตามที่อยู่ส่งของ
   ใบที่ลูกค้าถืออยู่กับใบที่พิมพ์ซ้ำ ต้องเป็นกระดาษใบเดียวกันเสมอ */
var d72 = api72.issueDoc({ clientKey: 'st72', type: 'rec', orderNo: o72.no,
  cust: { name: 'บริษัท ตามใบกำกับ จำกัด', addr: 'ที่อยู่จดทะเบียน 1/2' } });
api72.setShipTo({ no: o72.no, addr: 'ย้ายไปส่งที่ใหม่ 77/7 กรุงเทพฯ 10100' });
eq('ที่อยู่บนใบกำกับภาษีไม่ขยับตาม',
   api72.getDoc(d72.no).meta.cust.addr, 'ที่อยู่จดทะเบียน 1/2');

var over72 = [];
for (var n72 in fx72.sheets) over72 = over72.concat(fx72.sheets[n72].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกเขียนทับตลอดข้อนี้', over72, []);

/* ===================== 73. ออเดอร์ที่ไม่ตัดสต๊อก

   ออเดอร์ Shopee ที่ลูกค้าติ๊ก "ขอใบกำกับภาษี" — เจ้าของร้านลงของเองอีกทางหนึ่ง
   อยู่แล้วเพื่อออกใบ ถ้านำเข้าแล้วตัดสต๊อกอีก ของจะถูกตัดสองรอบ
   (เจ้าของร้านสั่งเอง 7 ต.ค. 69: "ถ้าอันมีคำว่า yes ไม่ต้องตัดสต๊อก")

   ยอดขายกับกำไรยังต้องลงครบ ต่างกันแค่ไม่มีบรรทัดในชีท ตัดล็อต         */
console.log('\n73. ออเดอร์ที่ไม่ตัดสต๊อก (ลูกค้าขอใบกำกับภาษี)');
var fx73 = FS.build({
  lots: [{ sku: 'CHEM-001', lotNo: 'L-73', exp: EXP_LATER, recv: '2026-08-01', qty: 10 }]
});
var api73 = FS.load(fx73, {});
api73.setup();
var lt73 = fx73.sheets['ล็อตสินค้า'];
var ct73 = fx73.sheets['ตัดล็อต'];
var hd73 = fx73.sheets['ออเดอร์_หัวบิล'];
var it73 = fx73.sheets['ออเดอร์_รายการ'];
var IN73 = api73.SH.head.IN;

function left73() {
  for (var r = DATA_ROW; r <= lt73.getMaxRows(); r++) {
    if (lt73.cell(r, 4).v === 'L-73') return lt73.cell(r, 9).v;
  }
  return null;
}
eq('ตั้งต้นล็อตมี 10', left73(), 10);

console.log('\n   ใบปกติ ตัดสต๊อกเหมือนเดิม');
var a73 = api73.createOrder(order({ clientKey: 'k73a', ship: 0, discount: 0,
  items: [{ sku: 'CHEM-001', qty: 2, price: 100 }] }));
eq('ล็อตลดลง 2', left73(), 8);
eq('มีบรรทัดตัดล็อต', rowsWith(ct73, 2).length, 1);

console.log('\n   ใบที่สั่งไม่ตัดสต๊อก — ของต้องไม่หายจากชั้น');
var b73 = api73.createOrder(order({ clientKey: 'k73b', ship: 0, discount: 0,
  noStock: true, items: [{ sku: 'CHEM-001', qty: 3, price: 100 }] }));
eq('บันทึกผ่าน', b73.ok, true);
eq('ล็อตไม่ขยับเลย', left73(), 8);
eq('ไม่มีบรรทัดตัดล็อตเพิ่ม', rowsWith(ct73, 2).length, 1);

console.log('\n   แต่ยอดขายกับรายการสินค้าต้องลงครบเหมือนใบปกติ');
var row73 = rowsWith(hd73, IN73.no).filter(function (r) {
  return hd73.cell(r, IN73.no).v === b73.no;
})[0];
eq('ยอดสินค้าลงครบ 300', hd73.cell(row73, 10).v, 300);
eq('มีบรรทัดสินค้าในใบ', rowsWith(it73, 2).filter(function (r) {
  return it73.cell(r, 2).v === b73.no;
}).length, 1);
truthy2('หมายเหตุบอกไว้ว่าใบนี้ไม่ตัดสต๊อก',
  String(hd73.cell(row73, IN73.note).v || '').indexOf('ไม่ตัดสต๊อก') > -1);

console.log('\n   ของไม่พอ หรือล็อตหมดอายุ ก็ยังบันทึกได้ เพราะไม่ได้ไปแตะล็อต');
var c73 = api73.createOrder(order({ clientKey: 'k73c', ship: 0, discount: 0,
  noStock: true, items: [{ sku: 'CHEM-001', qty: 999, price: 10 }] }));
eq('สั่งเกินของที่มี ก็ยังบันทึกได้', c73.ok, true);
eq('และล็อตยังไม่ขยับ', left73(), 8);
throws('แต่ใบปกติยังกันของไม่พอเหมือนเดิม', function () {
  api73.createOrder(order({ clientKey: 'k73d', ship: 0, discount: 0,
    items: [{ sku: 'CHEM-001', qty: 999, price: 10 }] }));
}, 'ไม่พอ');

console.log('\n   ไม่ส่ง noStock มา = ตัดตามปกติ ห้ามเปลี่ยนพฤติกรรมเดิม');
api73.createOrder(order({ clientKey: 'k73e', ship: 0, discount: 0,
  items: [{ sku: 'CHEM-001', qty: 1, price: 100 }] }));
eq('ล็อตลดลงอีก 1', left73(), 7);

var over73 = [];
for (var n73 in fx73.sheets) over73 = over73.concat(fx73.sheets[n73].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกเขียนทับตลอดข้อนี้', over73, []);

/* ===================== 74. สูตรที่ยังเป็นสูตร แต่เนื้อในถูกแก้

   ของจริง 8 ต.ค. 69: คีย์ออเดอร์แล้วขึ้นว่าชีทคำนวณยอดสินค้าได้ 291,691.55
   ทั้งที่ควรได้ 294 — ด่านตรวจยอดถอยใบนั้นออก (ถูกแล้ว) แล้วบอกให้ไปสั่ง
   checkFormulas ต่อ แต่ checkFormulas ดูแค่สองอย่าง: แถวต้นแบบ กับช่องที่
   "ไม่ใช่สูตรแล้ว" ช่องที่ยังเป็นสูตรอยู่แต่เนื้อในถูกแก้ มันบอกว่าปกติดี
   เจ้าของร้านจึงเดินไปสุดทางแล้วไม่เจออะไรเลย = ทางตันในระบบของเราเอง   */
console.log('\n74. หาแถวที่สูตรหน้าตาไม่เหมือนแถวอื่น');
var fx74 = FS.build({
  lots: [{ sku: 'CHEM-001', lotNo: 'L-74', exp: EXP_LATER, recv: '2026-08-01', qty: 50 }]
});
var api74 = FS.load(fx74, {});
api74.setup();
var hd74 = fx74.sheets['ออเดอร์_หัวบิล'];

console.log('\n   ชีทที่ยังดี ต้องไม่ฟ้องอะไรเลย');
var clean74 = api74.oddFormulas();
truthy2('บอกว่าไม่มีแถวไหนผิดรูป',
  clean74.indexOf('ไม่มีแถวไหนผิดรูป') > -1);

console.log('\n   พอมีแถวเดียวที่สูตรถูกแก้ ต้องชี้ได้ว่าแถวไหน');
/* เลียนของจริง: สูตรยังเป็นสูตร ใช้งานได้ ไม่ใช่ #REF! และไม่ใช่ค่านิ่ง
   แต่ไปรวมทั้งคอลัมน์แทนที่จะรวมเฉพาะใบของแถวตัวเอง */
hd74.cell(200, 10).f = "=SUM('ออเดอร์_รายการ'!$J:$J)";
var found74 = api74.oddFormulas();
truthy2('ชี้ชื่อชีทที่มีปัญหา', found74.indexOf('ออเดอร์_หัวบิล') > -1);
truthy2('ชี้เลขแถวที่เพี้ยน', found74.indexOf('200') > -1);
truthy2('กางสูตรที่เป็นอยู่ให้ดูด้วย', found74.indexOf('SUM(') > -1);
truthy2('บอกทางไปต่อว่าให้สั่งอะไร', found74.indexOf('fixOddFormulasNow') > -1);
/* เมนูของ Apps Script ส่งคำยืนยันเข้าไปไม่ได้ ต้องมีตัวที่กดเฉย ๆ แล้วทำงานเลย */
truthy2('และตัวที่บอกต้องกดจากเมนูได้จริง ไม่ต้องพิมพ์อาร์กิวเมนต์',
  typeof api74.fixOddFormulasNow === 'function');

console.log('\n   ตัวซ่อมต้องไม่ลงมือเองจนกว่าจะยืนยัน');
var ask74 = api74.fixOddFormulas();
truthy2('ยังไม่ได้ซ่อมอะไร', ask74.indexOf('ยังไม่ได้ซ่อม') > -1);
eq('สูตรที่เพี้ยนยังอยู่ที่เดิม', hd74.cell(200, 10).f, "=SUM('ออเดอร์_รายการ'!$J:$J)");

console.log('\n   ยืนยันแล้วค่อยคัดลอกสูตรจากแถวเสียงข้างมากไปทับ');
api74.fixOddFormulasNow();
eq('แถวที่เพี้ยนได้สูตรเดียวกับแถวอื่นแล้ว',
  hd74.cell(200, 10).f, hd74.cell(DATA_ROW, 10).f);
truthy2('สั่งซ้ำแล้วบอกว่าไม่มีอะไรต้องซ่อม',
  api74.fixOddFormulas('ซ่อม').indexOf('ไม่มีสูตรแถวไหนผิดรูป') > -1);

console.log('\n   เลขแถวของตัวเองต้องไม่ถูกนับว่าต่างกัน');
/* $J6 ของแถว 6 กับ $J7 ของแถว 7 คือสูตรเดียวกัน ถ้าไม่ถอดเลขแถวออกก่อนเทียบ
   ทุกแถวจะดูต่างกันหมด แล้วรายงานจะยาวเป็นพันบรรทัดจนอ่านไม่ได้ */
eq('ถอดเลขแถวของตัวเองออกก่อนเทียบ',
  api74.oddShape_('=IF($A6="","",$J6-$K6)', 6),
  api74.oddShape_('=IF($A99="","",$J99-$K99)', 99));
console.log('   ok   ถอดเลขแถวของตัวเองออกก่อนเทียบ');

/* แต่ช่องที่ตรึงแถวไว้จริง ๆ ($B$8 = อัตรา VAT) ห้ามถอด ไม่งั้นแถว 8
   จะดูต่างจากชาวบ้านทั้งที่เขียนเหมือนกันเป๊ะ */
eq('ช่องที่ตรึงแถวไว้ ($B$8) ไม่ถูกถอด',
  api74.oddShape_('=ตั้งค่า!$B$8*$J8', 8), '=ตั้งค่า!$B$8*$J{r}');

console.log('\n   ช่องที่ไม่ใช่สูตรแล้ว เป็นงานของ repairOrderSheets ไม่ใช่ของตัวนี้');
/* ถ้านับช่องว่างเข้ามาด้วย เสียงข้างมากจะกลายเป็น "ว่าง" แล้วรายงานกลับหัว
   คือไปบอกว่าแถวที่สูตรยังดีต่างหากที่ผิด */
hd74.cell(201, 10).f = null;
hd74.cell(201, 10).v = 999;
truthy2('ไม่ไปฟ้องช่องที่ถูกลบสูตรทิ้ง',
  api74.oddFormulas().indexOf('ไม่มีแถวไหนผิดรูป') > -1);

/* ===================== 75. แถวรวมยอดท้ายตาราง กับชีทที่เต็ม

   ของจริง 8 ต.ค. 69 — เรื่องเดียวที่ทำให้ร้านบันทึกออเดอร์ไม่ได้ทั้งวัน
   เจ้าของร้านวางแถวรวมยอดไว้ใต้ข้อมูล (J501 = SUM($J$6:$J$500))
   แถวนั้นมีสูตร formulaLimit_ จึงนับรวม และช่องกรอกของมันว่าง
   nextRows_ เลยแจกแถว 501 ออกไปเป็นที่ว่างของออเดอร์ใหม่

   ผล: ออเดอร์ถูกเขียนทับแถวรวมยอด ด่านตรวจยอดอ่าน J501 ได้ 291,691.55
   (ยอดรวมทั้งชีท) แทน 294 ของใบนั้น แล้วถอยใบออก — ทุกใบ ตลอดไป

   ที่อันตรายกว่า: ตัวหาแถวเพี้ยนรายงานแถวรวมยอดว่า "เพี้ยน" เพราะหน้าตาต่างจริง
   ถ้ากดซ่อม จะเอาสูตรของแถวข้อมูลไปทับยอดรวมของเจ้าของร้านทิ้งทั้งชีท      */
console.log('\n75. แถวรวมยอดท้ายตาราง ห้ามแตะและห้ามแจกเป็นที่ว่าง');

function fx75() {
  var fx = FS.build({
    headLimit: 20, itemLimit: 40,
    lots: [{ sku: 'CHEM-001', lotNo: 'L-75', exp: EXP_LATER, recv: '2026-08-01', qty: 999 }]
  });
  var api = FS.load(fx, {});
  api.setup();
  return { fx: fx, api: api };
}

var t75 = fx75();
var hd75 = t75.fx.sheets['ออเดอร์_หัวบิล'];
var it75 = t75.fx.sheets['ออเดอร์_รายการ'];
var lim75 = t75.api.formulaLimit_('head');

/* วางแถวรวมยอดไว้แถวสุดท้ายเหมือนชีทจริง */
hd75.cell(lim75, 10).f = '=SUM($J$6:$J$' + (lim75 - 1) + ')';
t75.api.LIMIT_CACHE_ = {};

console.log('\n   ระบบต้องรู้ว่าแถวสุดท้ายเป็นแถวรวมยอด');
eq('ชี้แถวรวมยอดได้ถูก', t75.api.footerRow_('head'), lim75);
eq('ที่ว่างจริงจึงน้อยกว่าแถวที่มีสูตรอยู่หนึ่งแถว',
  t75.api.lastUsableRow_('head'), lim75 - 1);

console.log('\n   ห้ามแจกแถวรวมยอดให้ออเดอร์ใหม่');
var rows75 = [];
for (var q75 = DATA_ROW; q75 <= lim75 - 1; q75++) rows75.push(q75);
/* จองทุกแถวข้อมูลไว้จนเหลือแต่แถวรวมยอด */
rows75.forEach(function (r) { hd75.cell(r, 1).v = 'กันไว้-' + r; });
eq('ไม่มีที่ว่างเหลือ ต้องตอบว่าเต็ม ไม่ใช่ยื่นแถวรวมยอดให้',
  t75.api.nextRow_('head', 1), 0);

console.log('\n   และต้องบอกทางออกที่กดได้จริง ไม่ใช่ให้ไปลากสูตรเอง');
var m75 = throws('บันทึกไม่ผ่านเพราะชีทเต็ม',
  function () { t75.api.createOrder(order({ clientKey: 'k75' })); }, 'เต็มแล้ว');
truthy2('บอกชื่อตัวที่ต้องสั่ง', /growOrders/.test(m75));
truthy2('ไม่ไล่ให้ไปลากสูตรเองในชีท', m75.indexOf('ลากสูตรลงเพิ่ม') < 0);
truthy2('บอกว่าข้อมูลในฟอร์มยังอยู่', /ยังอยู่ครบ/.test(m75));

console.log('\n   ตัวหาแถวเพี้ยนต้องไม่ฟ้องแถวรวมยอด');
/* ฟ้องเมื่อไร = ชวนให้กดซ่อมทับยอดรวมของเจ้าของร้านทิ้ง */
var rep75 = t75.api.oddFormulas();
truthy2('ไม่นับแถวรวมยอดเป็นของเสีย', rep75.indexOf('ไม่มีแถวไหนผิดรูป') > -1);
truthy2('แต่บอกไว้ว่ารู้จักแถวนั้นและตั้งใจไม่แตะ',
  rep75.indexOf('เป็นแถวรวมยอดของชีท') > -1);

console.log('\n   ตัวซ่อมก็ต้องไม่ทับแถวรวมยอด แม้จะสั่งซ่อมจริง ๆ');
var before75 = hd75.cell(lim75, 10).f;
/* ใส่แถวเพี้ยนของจริงไว้หนึ่งแถว ตัวซ่อมจะได้มีงานทำ แล้วดูว่ามันแตะอะไรบ้าง */
hd75.cell(8, 10).f = "=SUM('ออเดอร์_รายการ'!$J:$J)";
t75.api.fixOddFormulasNow();
eq('แถวเพี้ยนถูกซ่อม', hd75.cell(8, 10).f, hd75.cell(DATA_ROW, 10).f);
eq('แต่แถวรวมยอดยังเป็นของเดิมเป๊ะ', hd75.cell(lim75, 10).f, before75);

console.log('\n   ขยายที่ว่าง — ต้องแทรกเหนือแถวข้อมูลแถวสุดท้าย ไม่ใช่ต่อท้าย');
/* ต่อท้ายเมื่อไร ช่วงของ SUM จะไม่ขยายตาม ยอดรวมจะหยุดนับที่แถวเดิมเงียบ ๆ */
var t75b = fx75();
var hd75b = t75b.fx.sheets['ออเดอร์_หัวบิล'];
var limB = t75b.api.formulaLimit_('head');
hd75b.cell(limB, 10).f = '=SUM($J$6:$J$' + (limB - 1) + ')';
t75b.api.LIMIT_CACHE_ = {}; t75b.api.FOOTER_CACHE_ = {};
for (var r75b = DATA_ROW; r75b <= limB - 1; r75b++) hd75b.cell(r75b, 1).v = 'กันไว้';
var grow75 = t75b.api.growOrders();
truthy2('บอกว่าแทรกแถวให้แล้ว', /แทรก \d+ แถวเหนือแถว/.test(grow75));
truthy2('และเตือนให้ไปดูว่ายอดรวมยังถูก', /แถวรวมยอดเลื่อนไปอยู่แถว/.test(grow75));
truthy2('ที่ว่างเพิ่มขึ้นจริง', t75b.api.lastUsableRow_('head') > limB);

console.log('\n   แล้วต้องบันทึกออเดอร์ได้จริง ไม่ใช่แค่ข้อความสวย');
var ok75 = t75b.api.createOrder(order({ clientKey: 'k75b', ship: 0, discount: 0,
  items: [{ sku: 'CHEM-001', qty: 2, price: 147 }] }));
eq('บันทึกผ่านแล้ว', ok75.ok, true);

console.log('\n   ยังว่างอยู่เยอะ ไม่ต้องขยายซ้ำ ไม่งั้นชีทบวมทุกครั้งที่กด');
truthy2('บอกว่ายังว่างอยู่ ไม่ขยายให้',
  t75b.api.growOrders().indexOf('ไม่ต้องขยาย') > -1);

console.log('\n   ชีทที่ไม่มีแถวรวมยอด ต้องทำงานเหมือนเดิมทุกอย่าง');
/* ร้านที่ไม่ได้วางแถวรวมยอดไว้ ต้องไม่โดนตัดที่ว่างทิ้งไปหนึ่งแถวฟรี ๆ */
var t75c = fx75();
eq('ไม่มีแถวรวมยอดก็ตอบ 0', t75c.api.footerRow_('head'), 0);
eq('ที่ว่างเท่ากับแถวสุดท้ายที่มีสูตร',
  t75c.api.lastUsableRow_('head'), t75c.api.formulaLimit_('head'));

var over75 = [];
for (var n75 in t75b.fx.sheets) over75 = over75.concat(t75b.fx.sheets[n75].overwrittenFormulas);
eq('ไม่มีช่องสูตรถูกเขียนทับตลอดข้อนี้', over75, []);

/* ===================== 76. เปิดแฟ้มเอกสารตามช่วงวันที่

   ของเดิมหาได้ทางเดียวคือพิมพ์เลขใบ/ชื่อลูกค้า ซึ่งแปลว่าต้องรู้คำตอบก่อนถึงจะถามได้
   แต่เล่มใบกำกับภาษีตรวจกันเป็นเดือน — เปิดมาเพื่อไล่ดูว่าเลขเรียงครบไหม
   (เจ้าของร้านขอเอง 5 พ.ย. 69: "อยากให้ค้นหาตั้งแต่วันที่ 1-31")            */
console.log('\n76. เปิดแฟ้มเอกสารตามช่วงวันที่');
var fx76 = FS.build();
var api76 = FS.load(fx76, {});
api76.setup();
var IN76 = api76.SH.doc.IN;

function put76(no, date, extra) {
  var r = api76.nextRow_('doc', IN76.no);
  var o = { no: no, type: 'ใบเสร็จรับเงิน', custName: 'ลูกค้า ' + no, total: 100 };
  if (date) o.date = date;
  for (var k in (extra || {})) o[k] = extra[k];
  api76.writeRow_('doc', r, o);
}
function nos76(res) { return (res.rows || []).map(function (d) { return d.no }); }

put76('ONIV26-00401', '2026-09-30');
put76('ONIV26-00402', '2026-10-01');
put76('ONIV26-00403', '2026-10-15');
put76('ONIV26-00404', '2026-10-31');
put76('ONIV26-00405', '2026-11-01');
/* ใบที่ไม่มีวันที่ — เลขที่เติมกลับเข้าเล่ม */
put76('ONIV26-00406', '', { voidWhy: 'ไม่ได้ใช้เลขนี้' });

console.log('\n   ขอทั้งเดือนตุลาคม ต้องได้เฉพาะใบของเดือนนั้น');
var oct76 = api76.findDocs({ from: '2026-10-01', to: '2026-10-31' });
eq('ได้ครบ 3 ใบ ไม่ขาดใบวันที่ 1 และวันที่ 31',
   nos76(oct76), ['ONIV26-00402', 'ONIV26-00403', 'ONIV26-00404']);
eq('บอกจำนวนทั้งหมดด้วย', oct76.total, 3);
eq('สะท้อนช่วงที่ใช้กรองกลับมา', [oct76.from, oct76.to], ['2026-10-01', '2026-10-31']);

console.log('\n   ใบที่ไม่มีวันที่ ห้ามหลุดเข้ามาในช่วง');
/* หลุดเข้ามาเมื่อไร ยอดของเดือนจะมีใบที่ไม่ใช่ของเดือนนั้นปนอยู่ */
truthy2('ไม่มีใบที่ไม่มีวันที่ปนมา', nos76(oct76).indexOf('ONIV26-00406') < 0);
truthy2('แต่ตอนไม่กรองวันที่ ยังเห็นเหมือนเดิม',
   nos76(api76.findDocs({ limit: 200 })).indexOf('ONIV26-00406') > -1);

console.log('\n   เรียงจากเลขน้อยไปมาก เพราะคนไล่เล่มอ่านจากเลขแรกของเดือน');
eq('เลขแรกอยู่บนสุด', nos76(oct76)[0], 'ONIV26-00402');

console.log('\n   ใส่แค่ข้างเดียวก็ได้');
eq('ตั้งแต่ 2026-10-31 เป็นต้นไป',
   nos76(api76.findDocs({ from: '2026-10-31' })), ['ONIV26-00404', 'ONIV26-00405']);
eq('ถึง 2026-09-30', nos76(api76.findDocs({ to: '2026-09-30' })), ['ONIV26-00401']);

console.log('\n   สลับวันที่มาให้ ต้องเข้าใจว่าหมายถึงช่วงเดียวกัน');
/* คนกดปฏิทินผิดลำดับเป็นเรื่องปกติ ตอบว่า "ไม่พบ" คือโยนความผิดให้คนใช้ */
eq('from > to ก็ยังได้ผลเหมือนสลับถูก',
   nos76(api76.findDocs({ from: '2026-10-31', to: '2026-10-01' })),
   ['ONIV26-00402', 'ONIV26-00403', 'ONIV26-00404']);

console.log('\n   วันที่อ่านไม่ออก ถือว่าไม่ได้กรอง ดีกว่ากรองมั่ว');
eq('ข้อความมั่วไม่ทำให้ผลหายไป',
   nos76(api76.findDocs({ from: 'เมื่อวาน', limit: 200 })).length, 6);

console.log('\n   ใช้คู่กับคำค้นได้ — หาเฉพาะในเดือนนั้น');
eq('ได้ใบเดียวที่ทั้งเลขตรงและอยู่ในเดือน',
   nos76(api76.findDocs({ q: '00403', from: '2026-10-01', to: '2026-10-31' })),
   ['ONIV26-00403']);
eq('เลขตรงแต่อยู่นอกเดือน ต้องไม่ติดมา',
   nos76(api76.findDocs({ q: '00405', from: '2026-10-01', to: '2026-10-31' })), []);

console.log('\n   เพดานต้องสูงพอสำหรับทั้งเดือน');
/* เดือนหนึ่งเป็นร้อยใบ ถ้าเพดานเตี้ย เล่มจะขาดเลขโดยไม่มีใครรู้
   ของเดิมหน้าจอขอมา 60 ใบ และฝั่งชีทเพดาน 200 */
for (var i76 = 1; i76 <= 120; i76++) {
  var r76 = api76.nextRow_('doc', IN76.no);
  api76.writeRow_('doc', r76, { no: 'CS26-' + (1000 + i76), type: 'บิลเงินสด',
                                date: '2026-10-20', custName: 'ก', total: 10 });
}
var big76 = api76.findDocs({ from: '2026-10-01', to: '2026-10-31', limit: 1000 });
eq('ได้ครบทั้ง 123 ใบ ไม่ถูกตัดที่ 60 หรือ 200', big76.rows.length, 123);
eq('และบอกจำนวนจริงตรงกัน', big76.total, 123);

console.log('\n   ไม่ส่ง limit มา ยังได้ค่าเริ่มต้นเท่าเดิม ไม่ลากทั้งชีทขึ้นมา');
/* เปิดแฟ้มเฉย ๆ ไม่ใช่การไล่เล่ม จึงไม่ควรดึงทุกแถวมาทุกครั้ง
   (ตอนนี้ในชีทมี 126 ใบ ถ้าค่าเริ่มต้นหายไปจะได้มาทั้งหมด) */
var def76 = api76.findDocs({});
eq('ได้ 30 ใบตามค่าเริ่มต้น', def76.rows.length, 30);
eq('แต่ยังบอกจำนวนจริงทั้งหมด', def76.total, 126);

console.log('\n' + (fails ? 'ตก ' + fails + ' ข้อ' : 'ผ่านทั้งหมด'));
process.exit(fails ? 1 : 0);
