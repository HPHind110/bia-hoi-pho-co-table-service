import {
  MENU_CATEGORY,
  ROLES,
  TABLE_STATUS,
} from '../constants/domainConstants.js';

/**
 * Dữ liệu mẫu khớp 100% với backend/scripts/seed.py của B1:
 * - 6 tài khoản demo (mật khẩu chung "123456"): manager_demo, waiter_demo, waiter_demo2, kitchen_demo, bar_demo, cashier_demo
 * - 25 bàn: T1-01..T1-15 ("Tầng 1", id 1..15) và T2-01..T2-10 ("Tầng 2", id 16..25)
 * - 16 món ăn/đồ uống (id 1..7 DRINK, id 8..16 FOOD)
 */
export function createInitialSeedState() {
  const nowIso = new Date().toISOString();

  const users = [
    { id: 1, username: 'manager_demo', password: '123456', full_name: 'Quản lý Demo', role: ROLES.MANAGER, is_active: true, created_at: nowIso },
    { id: 2, username: 'waiter_demo', password: '123456', full_name: 'Phục vụ Demo 1', role: ROLES.WAITER, is_active: true, created_at: nowIso },
    { id: 3, username: 'waiter_demo2', password: '123456', full_name: 'Phục vụ Demo 2', role: ROLES.WAITER, is_active: true, created_at: nowIso },
    { id: 4, username: 'kitchen_demo', password: '123456', full_name: 'Bếp Demo', role: ROLES.KITCHEN, is_active: true, created_at: nowIso },
    { id: 5, username: 'bar_demo', password: '123456', full_name: 'Quầy bar Demo', role: ROLES.KITCHEN, is_active: true, created_at: nowIso },
    { id: 6, username: 'cashier_demo', password: '123456', full_name: 'Thu ngân Demo', role: ROLES.CASHIER, is_active: true, created_at: nowIso },
  ];

  const tables = [];
  let tableId = 1;
  for (let i = 1; i <= 15; i++) {
    tables.push({
      id: tableId++,
      code: `T1-${String(i).padStart(2, '0')}`,
      area_name: 'Tầng 1',
      capacity: [4, 6, 6, 8, 6][(i - 1) % 5],
      status: TABLE_STATUS.AVAILABLE,
    });
  }
  for (let i = 1; i <= 10; i++) {
    tables.push({
      id: tableId++,
      code: `T2-${String(i).padStart(2, '0')}`,
      area_name: 'Tầng 2',
      capacity: [4, 6, 6, 8, 6][(i - 1) % 5],
      status: TABLE_STATUS.AVAILABLE,
    });
  }

  const menuRows = [
    ['Bia hơi Hà Nội (cốc)', MENU_CATEGORY.DRINK, 15000],
    ['Bia hơi tháp 3 lít', MENU_CATEGORY.DRINK, 120000],
    ['Bia Trúc Bạch (chai)', MENU_CATEGORY.DRINK, 30000],
    ['Bia Sài Gòn (lon)', MENU_CATEGORY.DRINK, 20000],
    ['Coca-Cola', MENU_CATEGORY.DRINK, 15000],
    ['Nước suối', MENU_CATEGORY.DRINK, 10000],
    ['Trà đá', MENU_CATEGORY.DRINK, 5000],
    ['Lạc rang', MENU_CATEGORY.FOOD, 20000],
    ['Đậu phụ rán', MENU_CATEGORY.FOOD, 35000],
    ['Nem chua rán', MENU_CATEGORY.FOOD, 60000],
    ['Khoai tây chiên', MENU_CATEGORY.FOOD, 45000],
    ['Ngô chiên', MENU_CATEGORY.FOOD, 45000],
    ['Mực nướng', MENU_CATEGORY.FOOD, 150000],
    ['Gà rang muối', MENU_CATEGORY.FOOD, 180000],
    ['Lẩu thái hải sản', MENU_CATEGORY.FOOD, 250000],
    ['Rau muống xào tỏi', MENU_CATEGORY.FOOD, 40000],
  ];

  const menu_items = menuRows.map(([name, category, price], idx) => ({
    id: idx + 1,
    name,
    category,
    price,
    is_available: true,
    is_active: true,
  }));

  return {
    users,
    tables,
    menu_items,
    orders: [],
    order_items: [],
    invoices: [],
    payments: [],
    seq: {
      user: 7,
      order: 1,
      order_item: 1,
      invoice: 1,
      payment: 1,
    },
  };
}
