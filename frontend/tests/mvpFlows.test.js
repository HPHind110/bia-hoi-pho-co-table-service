import test from 'node:test';
import assert from 'node:assert/strict';
import { saveApiConfig } from '../src/config/apiConfig.js';
import { apiClient } from '../src/services/apiClient.js';
import {
  ERROR_CODES,
  INVOICE_STATUS,
  ITEM_STATUS,
  MENU_CATEGORY,
  PAYMENT_METHODS,
  ROLES,
  TABLE_STATUS,
} from '../src/constants/domainConstants.js';

// Cho phép chạy cùng bộ test với MOCK (mặc định) hoặc LIVE Backend B1 (khi đặt LIVE_TEST_URL)
const liveUrl = process.env.LIVE_TEST_URL;
if (liveUrl) {
  saveApiConfig({ mode: 'LIVE_API', baseUrl: liveUrl });
}

test('TC-B2-01 (UC-01, UC-02, QT-09): Đăng nhập 4 vai trò chuẩn B1, bắt lỗi sai MK & Đăng xuất', async () => {
  if (!liveUrl) await apiClient.resetDemoData();

  await assert.rejects(
    () => apiClient.login({ username: 'waiter_demo', password: 'wrong_password' }),
    (err) => err.status === 401 && err.code === ERROR_CODES.AUTH_INVALID_CREDENTIALS
  );

  const loginRes = await apiClient.login({ username: 'waiter_demo', password: '123456' });
  assert.equal(loginRes.user.role, ROLES.WAITER);
  assert.equal(loginRes.user.is_active, true);
  assert.ok(loginRes.token);

  await apiClient.logout();
  await assert.rejects(
    () => apiClient.listTables(),
    (err) => err.status === 401 && err.code === ERROR_CODES.AUTH_UNAUTHORIZED
  );
});

test('TC-B2-02 (UC-03, QT-09): Quản lý tạo/khóa tài khoản, bắt lỗi trùng username & chặn truy cập trái quyền', async () => {
  if (!liveUrl) await apiClient.resetDemoData();

  await apiClient.login({ username: 'waiter_demo', password: '123456' });
  await assert.rejects(
    () => apiClient.listUsers(),
    (err) => err.status === 403 && err.code === ERROR_CODES.FORBIDDEN
  );

  await apiClient.login({ username: 'manager_demo', password: '123456' });
  const uniqueUser = `waiter_test_${Date.now()}`;
  const created = await apiClient.createUser({
    username: uniqueUser,
    password: 'password123',
    full_name: 'Phục vụ Kiểm thử',
    role: ROLES.WAITER,
  });
  assert.equal(created.username, uniqueUser);
  assert.equal(created.is_active, true);

  // Trùng tên đăng nhập -> 409 USERNAME_TAKEN
  await assert.rejects(
    () =>
      apiClient.createUser({
        username: uniqueUser,
        password: 'password123',
        full_name: 'Trùng tên',
        role: ROLES.CASHIER,
      }),
    (err) => err.status === 409 && err.code === ERROR_CODES.USERNAME_TAKEN
  );

  // Khóa tài khoản vừa tạo -> bị chặn 403 AUTH_ACCOUNT_LOCKED khi đăng nhập
  await apiClient.updateUser(created.id, { is_active: false });
  await assert.rejects(
    () => apiClient.login({ username: uniqueUser, password: 'password123' }),
    (err) => err.status === 403 && err.code === ERROR_CODES.AUTH_ACCOUNT_LOCKED
  );
});

test('TC-B2-03 (UC-04, UC-05, UC-06, QT-01, QT-05): Sơ đồ 25 bàn, Mở bàn, Chuyển bàn & Gộp bàn', async () => {
  if (!liveUrl) await apiClient.resetDemoData();
  await apiClient.login({ username: 'waiter_demo', password: '123456' });

  const tables = await apiClient.listTables();
  assert.equal(tables.length, 25);
  assert.equal(tables.reduce((sum, t) => sum + t.capacity, 0), 150);
  assert.deepEqual(tables.slice().sort((a,b) => a.id - b.id).map(t => t.capacity),
    Array.from({length:25}, (_,i) => [4,6,6,8,6][i % 5]));
  assert.equal(tables.filter((t) => t.area_name === 'Tầng 1').length, 15);
  assert.equal(tables.filter((t) => t.area_name === 'Tầng 2').length, 10);

  const avail = tables.filter((t) => t.status === TABLE_STATUS.AVAILABLE);
  assert.ok(avail.length >= 3);
  const [t1, t2, t3] = avail;

  // Ngoại lệ 3b: số khách <= 0 -> 400 VALIDATION_ERROR
  await assert.rejects(
    () => apiClient.openTable(t1.id, { guest_count: 0 }),
    (err) => err.status === 400 && err.code === ERROR_CODES.VALIDATION_ERROR
  );

  // UC-05: Mở bàn t1
  const open1 = await apiClient.openTable(t1.id, { guest_count: 4, note: 'Nhóm test' });
  assert.equal(open1.table_status, TABLE_STATUS.OCCUPIED);

  // Ngoại lệ 3a: mở lại t1 -> 409 QT01_TABLE_OCCUPIED
  await assert.rejects(
    () => apiClient.openTable(t1.id, { guest_count: 2 }),
    (err) => err.status === 409 && err.code === ERROR_CODES.QT01_TABLE_OCCUPIED
  );

  // UC-06: Chuyển bàn t1 -> t2 (trống)
  const transferred = await apiClient.transferTable({ from_table_id: t1.id, to_table_id: t2.id });
  assert.equal(transferred.new_table_id, t2.id);

  // Mở t3, gọi 1 món trên t2 và 1 món trên t3 rồi Gộp t2 vào t3
  const open3 = await apiClient.openTable(t3.id, { guest_count: 2 });
  const menu = await apiClient.listMenu();
  const drink = menu.find((m) => m.category === MENU_CATEGORY.DRINK && m.is_available);
  await apiClient.addOrderItems(transferred.order_id, [{ menu_item_id: drink.id, quantity: 2 }]);
  await apiClient.addOrderItems(open3.order_id, [{ menu_item_id: drink.id, quantity: 3 }]);

  const merged = await apiClient.mergeTables({ source_table_id: t2.id, target_table_id: t3.id });
  assert.equal(merged.target_order_id, open3.order_id);

  const mergedOrder = await apiClient.getOrder(open3.order_id);
  assert.equal(mergedOrder.guest_count, 6);
  assert.equal(mergedOrder.items.length, 2);

  // Dọn lại 2 dòng món về CANCELLED rồi lập hóa đơn 0đ -> thanh toán -> dọn bàn nếu chạy LIVE để giữ DB sạch
  for (const it of mergedOrder.items) {
    await apiClient.cancelOrderItem(it.id, 'Dọn test');
  }
  await apiClient.login({ username: 'cashier_demo', password: '123456' });
  const inv0 = await apiClient.createInvoice(open3.order_id, 0);
  await apiClient.payInvoice(inv0.id, { method: PAYMENT_METHODS.CASH, amount: 0 });
  await apiClient.login({ username: 'waiter_demo', password: '123456' });
  await apiClient.cleanTable(t3.id);
});

test('TC-B2-04 (UC-07..UC-14, QT-02..QT-10): Luồng xuyên suốt từ Mở bàn -> Gọi món -> Bếp/Quầy -> Phục vụ -> Hóa đơn -> Thanh toán -> Dọn bàn', async () => {
  if (!liveUrl) await apiClient.resetDemoData();

  // 1. Phục vụ mở bàn trống
  await apiClient.login({ username: 'waiter_demo', password: '123456' });
  const availTables = await apiClient.listTables({ status: TABLE_STATUS.AVAILABLE });
  const table = availTables[0];
  const { order_id } = await apiClient.openTable(table.id, { guest_count: 5 });

  // 2. Gọi lượt 1 (1 đồ uống + 1 đồ ăn) và gọi thêm lượt 2
  const menu = await apiClient.listMenu();
  const beer = menu.find((m) => m.category === MENU_CATEGORY.DRINK && m.is_available);
  const food = menu.find((m) => m.category === MENU_CATEGORY.FOOD && m.is_available);

  const batch1 = await apiClient.addOrderItems(order_id, [
    { menu_item_id: beer.id, quantity: 4, note: 'Ít đá' },
    { menu_item_id: food.id, quantity: 1, note: 'Ít cay' },
  ]);
  assert.equal(batch1.batch_no, 1);

  const beerItem = batch1.created_items.find((i) => i.menu_item_id === beer.id);
  const foodItem = batch1.created_items.find((i) => i.menu_item_id === food.id);

  // UC-08: Sửa số lượng khi còn PENDING (4 -> 6)
  const updatedBeer = await apiClient.updateOrderItem(beerItem.id, { quantity: 6, note: 'Rót lạnh' });
  assert.equal(updatedBeer.quantity, 6);

  // 3. UC-11 & QT-10: Bếp báo tạm hết food -> Phục vụ không gọi thêm food được (409 QT10_MENU_UNAVAILABLE)
  await apiClient.login({ username: 'kitchen_demo', password: '123456' });
  await apiClient.setMenuAvailability(food.id, false);

  await apiClient.login({ username: 'waiter_demo', password: '123456' });
  await assert.rejects(
    () => apiClient.addOrderItems(order_id, [{ menu_item_id: food.id, quantity: 1 }]),
    (err) => err.status === 409 && err.code === ERROR_CODES.QT10_MENU_UNAVAILABLE
  );

  // Mở bán lại món food và chế biến cả 2 món (UC-09)
  await apiClient.login({ username: 'kitchen_demo', password: '123456' });
  await apiClient.setMenuAvailability(food.id, true);

  const foodQueue = await apiClient.listKitchenItems(MENU_CATEGORY.FOOD);
  assert.ok(foodQueue.some((q) => q.id === foodItem.id));
  const drinkQueue = await apiClient.listKitchenItems(MENU_CATEGORY.DRINK);
  assert.ok(drinkQueue.some((q) => q.id === beerItem.id));

  await apiClient.updateCookingStatus(beerItem.id, ITEM_STATUS.PREPARING);
  await apiClient.updateCookingStatus(beerItem.id, ITEM_STATUS.READY);
  await apiClient.updateCookingStatus(foodItem.id, ITEM_STATUS.PREPARING);

  // 4. UC-08 Ngoại lệ 3b: Phục vụ tự hủy món đang PREPARING -> bị chặn 403 QT03_APPROVAL_REQUIRED
  await apiClient.login({ username: 'waiter_demo', password: '123456' });
  await assert.rejects(
    () => apiClient.cancelOrderItem(foodItem.id, 'Khách đổi ý'),
    (err) => err.status === 403 && err.code === ERROR_CODES.QT03_APPROVAL_REQUIRED
  );

  // UC-10: Phục vụ xác nhận phục vụ món bia đã READY
  const servedBeer = await apiClient.serveItem(beerItem.id);
  assert.equal(servedBeer.status, ITEM_STATUS.SERVED);
  assert.ok(servedBeer.served_at);

  // 5. UC-12 Ngoại lệ 4a (QT-06): Thu ngân cố lập hóa đơn khi foodItem vẫn PREPARING -> 409 QT06_INVOICE_BLOCKED
  await apiClient.login({ username: 'cashier_demo', password: '123456' });
  await assert.rejects(
    () => apiClient.createInvoice(order_id, 0),
    (err) => err.status === 409 && err.code === ERROR_CODES.QT06_INVOICE_BLOCKED
  );

  // 6. UC-08 (3a): Quản lý duyệt hủy foodItem đang PREPARING (không nhập lý do bị 400, nhập lý do thì thành công)
  await apiClient.login({ username: 'manager_demo', password: '123456' });
  await assert.rejects(
    () => apiClient.cancelOrderItem(foodItem.id, ''),
    (err) => err.status === 400 && err.code === ERROR_CODES.VALIDATION_ERROR
  );
  const cancelledFood = await apiClient.cancelOrderItem(foodItem.id, 'Khách chờ lâu xin hủy');
  assert.equal(cancelledFood.status, ITEM_STATUS.CANCELLED);
  assert.ok(cancelledFood.approved_by);

  // 7. UC-12: Thu ngân lập hóa đơn hợp lệ (giảm giá 10,000 VND)
  await apiClient.login({ username: 'cashier_demo', password: '123456' });
  const expectedSubtotal = 6 * beer.price;
  await assert.rejects(
    () => apiClient.createInvoice(order_id, expectedSubtotal + 1000),
    (err) => err.status === 400 && err.code === ERROR_CODES.VALIDATION_ERROR
  );

  const invoice = await apiClient.createInvoice(order_id, 10000);
  assert.equal(invoice.status, INVOICE_STATUS.UNPAID);
  assert.equal(invoice.subtotal, expectedSubtotal);
  assert.equal(invoice.total_amount, expectedSubtotal - 10000);

  // 8. UC-13: Thu ngân thanh toán (sai tiền bị 409 QT08_PAYMENT_MISMATCH, đúng tiền thành công -> CLEANING)
  await assert.rejects(
    () =>
      apiClient.payInvoice(invoice.id, {
        method: PAYMENT_METHODS.CASH,
        amount: invoice.total_amount - 5000,
      }),
    (err) => err.status === 409 && err.code === ERROR_CODES.QT08_PAYMENT_MISMATCH
  );

  const paid = await apiClient.payInvoice(invoice.id, {
    method: PAYMENT_METHODS.TRANSFER,
    amount: invoice.total_amount,
  });
  assert.equal(paid.status, INVOICE_STATUS.PAID);
  assert.equal(paid.table_status, TABLE_STATUS.CLEANING);

  // 9. UC-14: Phục vụ xác nhận dọn bàn -> bàn về AVAILABLE
  await apiClient.login({ username: 'waiter_demo', password: '123456' });
  const cleaned = await apiClient.cleanTable(table.id);
  assert.equal(cleaned.table_status, TABLE_STATUS.AVAILABLE);
});
