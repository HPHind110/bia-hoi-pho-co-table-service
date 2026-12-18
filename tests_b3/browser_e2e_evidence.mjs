/**
 * Kiểm thử E2E xuyên suốt 4 vai trò trên trình duyệt Chrome thật (Playwright)
 * - Kiểm chứng giao diện Desktop (1366x768) và Mobile (390x844) theo NFR-04
 * - Đo độ trễ đồng bộ trạng thái tự động (polling 2s) giữa các tab trình duyệt theo NFR-02
 * - Chụp 10 ảnh minh chứng màn hình thực tế lưu vào b3_deliverables/MinhChung_KiemThu/AnhChup_GiaoDien/
 *
 * Chạy: node browser_e2e_evidence.mjs [BASE_URL]
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const EVIDENCE_DIR = process.env.B3_EVIDENCE_DIR || path.join(ROOT_DIR, 'b3_deliverables', 'MinhChung_KiemThu');
const SCREENSHOT_DIR = path.join(EVIDENCE_DIR, 'AnhChup_GiaoDien');
const BASE_URL = (process.argv[2] || process.env.B3_BASE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
const DEMO_PW = process.env.DEMO_PASSWORD || '123456';

fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

function findChromeExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Không tìm thấy Chrome/Edge trên hệ thống');
}

const logs = [];
function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  logs.push(line);
  console.log(line);
}

async function loginUI(page, username, password = DEMO_PW) {
  await page.goto(`${BASE_URL}/#/login`, { waitUntil: 'networkidle' });
  await page.locator('#login-username').fill(username);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: 'Đăng nhập hệ thống' }).click();
}

async function main() {
  const chromePath = findChromeExecutable();
  log(`Khởi chạy trình duyệt thật: ${chromePath}`);
  log(`URL hệ thống tích hợp: ${BASE_URL}`);

  const browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu'],
  });

  const consoleErrors = [];
  const pageErrors = [];
  const server5xx = [];
  const uiSyncMetrics = [];

  const attachMonitors = (page, roleLabel) => {
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        const url = msg.location()?.url || '';
        // Bỏ qua lỗi 401 khi test sai mật khẩu và 404 /favicon.ico mặc định của trình duyệt
        if (!text.includes('401') && !text.includes('403') && !text.includes('409') && !url.endsWith('/favicon.ico')) {
          consoleErrors.push(`[${roleLabel}] console.error: ${text} (${url})`);
        }
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(`[${roleLabel}] pageerror: ${err.message}`);
    });
    page.on('response', (res) => {
      if (res.status() >= 500) {
        server5xx.push(`[${roleLabel}] HTTP ${res.status()} ${res.url()}`);
      }
    });
  };

  try {
    // 4 ngữ cảnh trình duyệt song song (Mobile cho Phục vụ; Desktop cho Bếp, Quầy bar, Thu ngân, Quản lý)
    const waiterCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const kitchenCtx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const barCtx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const cashierCtx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const managerCtx = await browser.newContext({ viewport: { width: 1366, height: 768 } });

    const waiterPage = await waiterCtx.newPage();
    const kitchenPage = await kitchenCtx.newPage();
    const barPage = await barCtx.newPage();
    const cashierPage = await cashierCtx.newPage();
    const managerPage = await managerCtx.newPage();

    attachMonitors(waiterPage, 'WAITER_MOBILE');
    attachMonitors(kitchenPage, 'KITCHEN');
    attachMonitors(barPage, 'BAR');
    attachMonitors(cashierPage, 'CASHIER');
    attachMonitors(managerPage, 'MANAGER');

    // 1. Kiểm tra màn hình Login (Desktop) + lỗi sai mật khẩu (UC-01)
    await loginUI(managerPage, 'manager_demo', 'wrong_pass');
    await managerPage.locator('.alert-error').waitFor({ state: 'visible', timeout: 5000 });
    await managerPage.locator('#login-password').fill(DEMO_PW);
    await managerPage.screenshot({ path: path.join(SCREENSHOT_DIR, '01_login_desktop.png'), fullPage: true });
    log('01. Đã kiểm tra đăng nhập lỗi và chụp 01_login_desktop.png');

    await managerPage.getByRole('button', { name: 'Đăng nhập hệ thống' }).click();
    await managerPage.waitForURL('**/#/tables');

    // Đăng nhập 4 vai trò còn lại song song
    await Promise.all([
      loginUI(waiterPage, 'waiter_demo').then(() => waiterPage.waitForURL('**/#/tables')),
      loginUI(kitchenPage, 'kitchen_demo').then(() => kitchenPage.waitForURL('**/#/kitchen-bar')),
      loginUI(barPage, 'bar_demo').then(() => barPage.waitForURL('**/#/kitchen-bar')),
      loginUI(cashierPage, 'cashier_demo').then(() => cashierPage.waitForURL('**/#/billing')),
    ]);
    log('02. Đã đăng nhập đồng thời 5 phiên (Phục vụ Mobile, Bếp, Quầy bar, Thu ngân, Quản lý)');

    // Kiểm tra ProtectedRoute: Waiter thử vào #/accounts phải bị chặn theo QT-09
    await waiterPage.goto(`${BASE_URL}/#/accounts`, { waitUntil: 'networkidle' });
    await waiterPage.getByText('Truy cập bị từ chối').waitFor({ state: 'visible', timeout: 5000 });
    await waiterPage.getByRole('link', { name: 'Quay về màn hình chính của vai trò' }).click();
    await waiterPage.waitForURL('**/#/tables');
    log('03. Đã kiểm chứng ProtectedRoute chặn WAITER truy cập #/accounts (QT-09)');

    // 2. Waiter (Mobile 390x844): Xem sơ đồ 25 bàn & kiểm tra không tràn ngang
    await waiterPage.getByText('T1-01').first().waitFor({ state: 'visible' });
    const mobileOverflowTables = await waiterPage.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    assert.equal(mobileOverflowTables, false, 'Màn hình Sơ đồ bàn bị tràn ngang trên Mobile 390px');
    await waiterPage.screenshot({ path: path.join(SCREENSHOT_DIR, '02_waiter_tables_mobile.png') });
    log('04. Đã chụp 02_waiter_tables_mobile.png (Mobile 390x844, không tràn layout)');

    // Mở bàn T1-01 (4 khách)
    const t1Card = waiterPage.locator('.table-card', { hasText: 'T1-01' }).first();
    await t1Card.getByRole('button', { name: 'Mở bàn' }).click();
    const modal = waiterPage.locator('.modal-box');
    await modal.locator('input[type="number"]').fill('4');
    await modal.locator('input[type="text"]').fill('Nhóm khách E2E');
    await modal.getByRole('button', { name: 'Xác nhận Mở bàn' }).click();
    await waiterPage.waitForURL('**/#/orders/*');
    await waiterPage.getByText('Đơn #').first().waitFor({ state: 'visible' });
    log('05. Phục vụ đã mở bàn T1-01 thành công');

    // 3. Waiter (Mobile): Gọi 3 món (Bia hơi, Lạc rang, Đậu phụ rán)
    const addMenuByName = async (name) => {
      const card = waiterPage.locator('.menu-card', { hasText: name }).first();
      await card.getByRole('button', { name: 'Chọn' }).click();
    };
    await addMenuByName('Bia hơi Hà Nội (cốc)');
    await addMenuByName('Lạc rang');
    await addMenuByName('Đậu phụ rán');
    await waiterPage.screenshot({ path: path.join(SCREENSHOT_DIR, '03_waiter_order_mobile.png') });

    // Bấm Xác nhận gọi món & ĐO NFR-02 trực tiếp trên tab Kitchen (tự động xuất hiện qua polling 2s)
    const tSendOrder = Date.now();
    await waiterPage.getByRole('button', { name: 'Xác nhận gọi món' }).click();
    await Promise.all([
      kitchenPage.locator('.card', { hasText: 'Lạc rang' }).first().waitFor({ state: 'visible', timeout: 10000 }),
      barPage.locator('.card', { hasText: 'Bia hơi Hà Nội (cốc)' }).first().waitFor({ state: 'visible', timeout: 10000 }),
    ]);
    const syncOrderToKitchenMs = Date.now() - tSendOrder;
    uiSyncMetrics.push(`Phục vụ gọi món (Mobile) -> Bếp & Quầy bar tự động nhận phiếu: ${syncOrderToKitchenMs} ms`);
    assert.ok(syncOrderToKitchenMs <= 3000, `Độ trễ đồng bộ Bếp vượt 3000ms: ${syncOrderToKitchenMs}ms`);
    log(`06. [NFR-02 UI] Đồng bộ gọi món -> Bếp/Quầy bar: ${syncOrderToKitchenMs} ms`);

    // Waiter sửa số lượng Bia hơi từ 1 -> 4 khi còn PENDING (UC-08)
    const beerRow = waiterPage.locator('div', { hasText: 'Bia hơi Hà Nội (cốc) × 1' }).filter({ hasText: 'Sửa SL' }).last();
    await beerRow.getByRole('button', { name: 'Sửa SL' }).click();
    const editModal = waiterPage.locator('.modal-box');
    await editModal.locator('input[type="number"]').fill('4');
    await editModal.getByRole('button', { name: 'Lưu điều chỉnh' }).click();
    await waiterPage.getByText('Bia hơi Hà Nội (cốc) × 4').waitFor({ state: 'visible', timeout: 5000 });
    log('07. Phục vụ đã sửa SL Bia hơi 1 -> 4 khi PENDING (UC-08)');

    // 4. Bếp & Quầy bar chế biến (UC-09)
    // Quầy bar: Bia hơi -> PREPARING -> READY
    const barCard = barPage.locator('.card', { hasText: 'Bia hơi Hà Nội (cốc)' }).first();
    await barCard.getByRole('button', { name: /Bắt đầu làm/ }).click();
    await barCard.getByRole('button', { name: /Đã xong/ }).waitFor({ state: 'visible' });
    await barCard.getByRole('button', { name: /Đã xong/ }).click();

    // Bếp: Lạc rang -> PREPARING -> READY; Đậu phụ rán -> PREPARING (giữ lại cho Quản lý hủy ngoại lệ)
    const tofuCard = kitchenPage.locator('.card', { hasText: 'Đậu phụ rán' }).first();
    await tofuCard.getByRole('button', { name: /Bắt đầu làm/ }).click();
    await kitchenPage.locator('.card', { hasText: 'Lạc rang' }).first().getByRole('button', { name: /Bắt đầu làm/ }).click();
    await kitchenPage.screenshot({ path: path.join(SCREENSHOT_DIR, '04_kitchen_bar_queue_desktop.png') });
    log('08. Đã chụp 04_kitchen_bar_queue_desktop.png');

    // Chuyển Waiter sang #/ready-items và đo đồng bộ khi Bếp bấm Đã xong (READY) cho Lạc rang
    await waiterPage.goto(`${BASE_URL}/#/ready-items`, { waitUntil: 'networkidle' });
    await waiterPage.getByText('Bia hơi Hà Nội (cốc) × 4').waitFor({ state: 'visible', timeout: 5000 });

    const tKitchenReady = Date.now();
    await kitchenPage.locator('.card', { hasText: 'Lạc rang' }).first().getByRole('button', { name: /Đã xong/ }).click();
    await waiterPage.getByText('Lạc rang × 1').waitFor({ state: 'visible', timeout: 10000 });
    const syncReadyToWaiterMs = Date.now() - tKitchenReady;
    uiSyncMetrics.push(`Bếp bấm Đã xong (READY) -> Phục vụ (Mobile) tự động thấy món: ${syncReadyToWaiterMs} ms`);
    assert.ok(syncReadyToWaiterMs <= 3000, `Độ trễ đồng bộ READY vượt 3000ms: ${syncReadyToWaiterMs}ms`);
    log(`09. [NFR-02 UI] Đồng bộ Bếp READY -> Phục vụ: ${syncReadyToWaiterMs} ms`);

    await waiterPage.screenshot({ path: path.join(SCREENSHOT_DIR, '05_waiter_ready_items_mobile.png') });
    // Phục vụ xác nhận Đã phục vụ cả 2 món READY (UC-10)
    await waiterPage.locator('.card', { hasText: 'Bia hơi Hà Nội (cốc)' }).first().getByRole('button', { name: 'Xác nhận Đã phục vụ' }).click();
    await waiterPage.locator('.card', { hasText: 'Lạc rang' }).first().getByRole('button', { name: 'Xác nhận Đã phục vụ' }).click();
    await waiterPage.getByText('Hiện không có món nào đang chờ bưng ra bàn').waitFor({ state: 'visible', timeout: 5000 });
    log('10. Phục vụ đã xác nhận Đã phục vụ cả 2 món (Bia hơi, Lạc rang)');

    // 5. Quản lý (Desktop): Duyệt hủy ngoại lệ Đậu phụ rán đang PREPARING (UC-08 – 3a)
    await managerPage.goto(`${BASE_URL}/#/cancel-approvals`, { waitUntil: 'networkidle' });
    const cancelCard = managerPage.locator('.card', { hasText: 'Đậu phụ rán' }).first();
    await cancelCard.waitFor({ state: 'visible', timeout: 5000 });
    await managerPage.screenshot({ path: path.join(SCREENSHOT_DIR, '06_manager_cancel_approval_desktop.png') });
    await cancelCard.getByRole('button', { name: /Duyệt hủy món này/ }).click();
    const cancelModal = managerPage.locator('.modal-box');
    await cancelModal.locator('input[type="text"]').fill('Khách báo hủy do chờ lâu');
    await cancelModal.getByRole('button', { name: 'Xác nhận Quản lý duyệt hủy' }).click();
    await managerPage.getByText('Hiện không có dòng món nào').waitFor({ state: 'visible', timeout: 5000 });
    log('11. Quản lý đã duyệt hủy ngoại lệ Đậu phụ rán (UC-08)');

    // 6. Thu ngân (Desktop): Lập hóa đơn giảm 10.000đ -> Thanh toán TRANSFER -> Xuất hóa đơn (UC-12, UC-13)
    await cashierPage.goto(`${BASE_URL}/#/billing`, { waitUntil: 'networkidle' });
    await cashierPage.locator('button', { hasText: 'T1-01' }).first().click();
    await cashierPage.getByText('Tổng tạm tính').waitFor({ state: 'visible', timeout: 5000 });
    // Giảm giá 10.000 (Subtotal = 4*15000 + 20000 = 80.000 -> Total = 70.000)
    await cashierPage.locator('form').first().locator('input[type="number"]').fill('10000');
    await cashierPage.screenshot({ path: path.join(SCREENSHOT_DIR, '07_cashier_billing_desktop.png') });
    await cashierPage.getByRole('button', { name: /Lập hóa đơn/ }).click();
    await cashierPage.getByText('Đã lập hóa đơn').first().waitFor({ state: 'visible', timeout: 5000 });

    // Đưa Waiter về #/tables để đo đồng bộ chuyển sang CLEANING ngay khi Thu ngân thanh toán
    await waiterPage.goto(`${BASE_URL}/#/tables`, { waitUntil: 'networkidle' });
    await waiterPage.locator('.table-card', { hasText: 'T1-01' }).first().waitFor({ state: 'visible' });

    const payForm = cashierPage.locator('form').nth(1);
    await payForm.locator('select').selectOption('TRANSFER');
    await payForm.getByRole('button', { name: 'Điền đủ' }).click();

    // DEF-01: no waiting for the toast to disappear.
    assert.equal(await cashierPage.locator('.toast-item').evaluate(el => getComputedStyle(el).pointerEvents), 'none');
    assert.equal(await payForm.locator('input[type="number"]').inputValue(), '70000');

    const tPay = Date.now();
    await payForm.getByRole('button', { name: /Xác nhận thanh toán/ }).click();
    const t1WaiterCard = waiterPage.locator('.table-card', { hasText: 'T1-01' }).first();
    await Promise.all([
      cashierPage.locator('.receipt-paper').waitFor({ state: 'visible', timeout: 5000 }),
      t1WaiterCard.getByRole('button', { name: 'Xác nhận đã dọn' }).waitFor({ state: 'visible', timeout: 10000 }),
    ]);
    const syncPaidToWaiterMs = Date.now() - tPay;
    uiSyncMetrics.push(`Thu ngân thanh toán -> Phục vụ (Mobile) tự động thấy bàn Đang dọn (CLEANING): ${syncPaidToWaiterMs} ms`);
    assert.ok(syncPaidToWaiterMs <= 3000, `Độ trễ đồng bộ CLEANING vượt 3000ms: ${syncPaidToWaiterMs}ms`);
    log(`12. [NFR-02 UI] Đồng bộ Thu ngân thanh toán -> Phục vụ dọn bàn: ${syncPaidToWaiterMs} ms`);
    const paper = await cashierPage.locator('.receipt-paper').innerText();
    for (const expected of ['T1-01', 'Bia hơi Hà Nội', 'Lạc rang', '80.000', '10.000', '70.000', 'Chuyển khoản']) {
      assert.ok(paper.includes(expected), expected);
    }
    assert.ok(!paper.includes('Đậu phụ rán'));
    await cashierPage.emulateMedia({ media: 'print' });
    assert.ok(await cashierPage.locator('.printable-receipt').isVisible());
    await cashierPage.pdf({ path: path.join(EVIDENCE_DIR, 'receipt.pdf'), format: 'A5' });
    await cashierPage.emulateMedia({ media: 'screen' });
    await cashierPage.screenshot({ path: path.join(SCREENSHOT_DIR, '08_cashier_invoice_print_desktop.png') });

    // 7. Phục vụ (Mobile) xác nhận dọn bàn (UC-14)
    await t1WaiterCard.getByRole('button', { name: 'Xác nhận đã dọn' }).click();
    await t1WaiterCard.getByRole('button', { name: 'Mở bàn' }).waitFor({ state: 'visible', timeout: 5000 });
    log('13. Phục vụ đã xác nhận dọn bàn T1-01 -> Trống (AVAILABLE)');

    // 8. Quản lý chụp màn hình Tài khoản (UC-03) & Tình trạng món (UC-11)
    await managerPage.goto(`${BASE_URL}/#/accounts`, { waitUntil: 'networkidle' });
    await managerPage.getByText('manager_demo').waitFor({ state: 'visible', timeout: 5000 });
    await managerPage.screenshot({ path: path.join(SCREENSHOT_DIR, '09_manager_accounts_desktop.png') });

    await managerPage.goto(`${BASE_URL}/#/menu-availability`, { waitUntil: 'networkidle' });
    await managerPage.getByText('Bia hơi Hà Nội (cốc)').waitFor({ state: 'visible', timeout: 5000 });
    await managerPage.screenshot({ path: path.join(SCREENSHOT_DIR, '10_menu_availability_desktop.png') });
    log('14. Đã chụp 09_manager_accounts_desktop.png và 10_menu_availability_desktop.png');

    assert.equal(consoleErrors.length, 0, `Có console.error: ${consoleErrors.join('; ')}`);
    assert.equal(pageErrors.length, 0, `Có pageerror: ${pageErrors.join('; ')}`);
    assert.equal(server5xx.length, 0, `Có lỗi HTTP 5xx: ${server5xx.join('; ')}`);

    log('=== TỔNG HỢP ĐO ĐỒNG BỘ TRÊN TRÌNH DUYỆT THẬT (NFR-02 UI) ===');
    for (const m of uiSyncMetrics) log(`  * ${m}`);
    log('KẾT LUẬN: Toàn bộ luồng E2E 4 vai trò trên Chromium (Desktop + Mobile) ĐẠT 100%, 0 lỗi console/5xx.');

    fs.writeFileSync(path.join(EVIDENCE_DIR, 'log_b3_browser_e2e.txt'), logs.join('\n') + '\n', 'utf-8');

    // Cập nhật số đo UI thực tế vào log_b3_nfr02_sync.txt (tránh ghi trùng lặp)
    const nfr02Path = path.join(EVIDENCE_DIR, 'log_b3_nfr02_sync.txt');
    if (fs.existsSync(nfr02Path)) {
      const marker = '\n[Đo đồng bộ thực tế giữa các tab trình duyệt Chrome';
      let current = fs.readFileSync(nfr02Path, 'utf-8');
      const idx = current.indexOf(marker);
      if (idx !== -1) current = current.slice(0, idx) + '\n';
      const extra =
        '\n[Đo đồng bộ thực tế giữa các tab trình duyệt Chrome (Playwright + Polling 2 giây)]\n' +
        uiSyncMetrics.map((m, i) => `  ${i + 1}. ${m}`).join('\n') +
        '\n';
      fs.writeFileSync(nfr02Path, current.trimEnd() + '\n' + extra, 'utf-8');
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('BROWSER E2E FAILED:', err);
  fs.writeFileSync(path.join(EVIDENCE_DIR, 'log_b3_browser_e2e.txt'), logs.join('\n') + `\nERROR: ${err.stack}\n`, 'utf-8');
  process.exit(1);
});
