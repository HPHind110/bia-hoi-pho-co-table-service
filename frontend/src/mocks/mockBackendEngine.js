import {
  ERROR_CODES,
  INVOICE_STATUS,
  ITEM_STATUS,
  MENU_CATEGORY,
  ORDER_STATUS,
  PAYMENT_METHODS,
  ROLES,
  TABLE_STATUS,
} from '../constants/domainConstants.js';
import { createInitialSeedState } from './seedData.js';

const DB_STORAGE_KEY = 'bia_hoi_pho_co_mock_db_v2';
const SESSION_MAP_KEY = 'bia_hoi_pho_co_mock_sessions_v2';
const SYNC_CHANNEL_NAME = 'bia_hoi_pho_co_sync_v2';

export class ApiError extends Error {
  constructor(status, error_code, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = error_code;
    this.error_code = error_code;
  }
}

let memoryDb = null;
let memorySessions = {};

const syncListeners = new Set();
let broadcastChannel = null;

if (typeof window !== 'undefined' && typeof window.BroadcastChannel !== 'undefined') {
  broadcastChannel = new window.BroadcastChannel(SYNC_CHANNEL_NAME);
  broadcastChannel.onmessage = () => {
    syncListeners.forEach((fn) => fn());
  };
}

if (typeof globalThis !== 'undefined' && typeof globalThis.addEventListener === 'function') {
  globalThis.addEventListener('storage', (e) => {
    if (e.key === DB_STORAGE_KEY) {
      syncListeners.forEach((fn) => fn());
    }
  });
}

export function subscribeMockSync(listener) {
  syncListeners.add(listener);
  return () => syncListeners.delete(listener);
}

function notifySync() {
  syncListeners.forEach((fn) => fn());
  if (broadcastChannel) {
    try {
      broadcastChannel.postMessage({ updatedAt: Date.now() });
    } catch {
      // ignore
    }
  }
}

function getStorage() {
  if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
    return globalThis.localStorage;
  }
  return null;
}

function loadDb() {
  const storage = getStorage();
  if (!storage) {
    if (!memoryDb) memoryDb = createInitialSeedState();
    return structuredClone(memoryDb);
  }
  try {
    const raw = storage.getItem(DB_STORAGE_KEY);
    if (!raw) {
      const initial = createInitialSeedState();
      storage.setItem(DB_STORAGE_KEY, JSON.stringify(initial));
      return structuredClone(initial);
    }
    return JSON.parse(raw);
  } catch {
    const initial = createInitialSeedState();
    storage.setItem(DB_STORAGE_KEY, JSON.stringify(initial));
    return structuredClone(initial);
  }
}

function saveDb(db) {
  const storage = getStorage();
  if (!storage) {
    memoryDb = structuredClone(db);
  } else {
    storage.setItem(DB_STORAGE_KEY, JSON.stringify(db));
  }
  notifySync();
}

function loadSessions() {
  const storage = getStorage();
  if (!storage) return { ...memorySessions };
  try {
    const raw = storage.getItem(SESSION_MAP_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveSessions(sessions) {
  const storage = getStorage();
  if (!storage) {
    memorySessions = { ...sessions };
  } else {
    storage.setItem(SESSION_MAP_KEY, JSON.stringify(sessions));
  }
}

export function resetMockDatabase() {
  const fresh = createInitialSeedState();
  saveDb(fresh);
  return fresh;
}

function isPosInt(v) {
  return typeof v === 'number' && Number.isInteger(v) && v > 0;
}

function isNonNegInt(v) {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0;
}

function userView(u) {
  return {
    id: u.id,
    username: u.username,
    full_name: u.full_name,
    role: u.role,
    is_active: Boolean(u.is_active),
  };
}

function menuView(m) {
  return {
    id: m.id,
    name: m.name,
    category: m.category,
    price: m.price,
    is_available: Boolean(m.is_available),
    is_active: Boolean(m.is_active),
  };
}

function itemView(db, item) {
  const menu = db.menu_items.find((m) => m.id === item.menu_item_id);
  return {
    id: item.id,
    order_id: item.order_id,
    menu_item_id: item.menu_item_id,
    name: menu ? menu.name : item.name,
    category: menu ? menu.category : item.category,
    batch_no: item.batch_no,
    quantity: item.quantity,
    unit_price: item.unit_price,
    note: item.note ?? null,
    status: item.status,
    created_at: item.created_at,
    served_at: item.served_at ?? null,
    cancel_reason: item.cancel_reason ?? null,
    approved_by: item.approved_by ?? null,
  };
}

function getActiveOrderForTable(db, tableId) {
  return (
    db.orders.find(
      (o) =>
        o.table_id === tableId &&
        (o.status === ORDER_STATUS.OPEN || o.status === ORDER_STATUS.CHECKOUT)
    ) || null
  );
}

function tableView(db, t) {
  const activeOrder = getActiveOrderForTable(db, t.id);
  const inv = activeOrder ? db.invoices.find((i) => i.order_id === activeOrder.id) : null;
  return {
    id: t.id,
    code: t.code,
    area_name: t.area_name,
    capacity: t.capacity,
    status: t.status,
    active_order_id: activeOrder ? activeOrder.id : null,
    opened_at: activeOrder ? activeOrder.opened_at : null,
    invoice_id: inv ? inv.id : null,
  };
}

function orderDetailView(db, order) {
  const items = db.order_items
    .filter((i) => i.order_id === order.id)
    .sort((a, b) => a.batch_no - b.batch_no || a.id - b.id)
    .map((i) => itemView(db, i));
  const subtotal_served = items
    .filter((i) => i.status === ITEM_STATUS.SERVED)
    .reduce((sum, i) => sum + i.quantity * i.unit_price, 0);
  const inv = db.invoices.find((i) => i.order_id === order.id);
  return {
    id: order.id,
    table_id: order.table_id,
    guest_count: order.guest_count,
    note: order.note ?? null,
    status: order.status,
    opened_at: order.opened_at,
    items,
    subtotal_served,
    invoice_id: inv ? inv.id : null,
  };
}

function invoiceDetailView(db, inv) {
  const served = db.order_items
    .filter((i) => i.order_id === inv.order_id && i.status === ITEM_STATUS.SERVED)
    .sort((a, b) => a.batch_no - b.batch_no || a.id - b.id)
    .map((i) => itemView(db, i));
  const payment = db.payments.find((p) => p.invoice_id === inv.id) || null;
  return {
    id: inv.id,
    invoice_code: inv.invoice_code,
    order_id: inv.order_id,
    table_id: inv.table_id,
    cashier_id: inv.cashier_id,
    subtotal: inv.subtotal,
    discount_amount: inv.discount_amount,
    total_amount: inv.total_amount,
    status: inv.status,
    created_at: inv.created_at,
    items: served,
    payment: payment
      ? {
          method: payment.method,
          amount: payment.amount,
          confirmed_by: payment.confirmed_by,
          paid_at: payment.paid_at,
        }
      : null,
  };
}

function requireAuth(db, token, allowedRoles = null) {
  if (!token) {
    throw new ApiError(401, ERROR_CODES.AUTH_UNAUTHORIZED, 'Thiếu token xác thực');
  }
  const sessions = loadSessions();
  const sess = sessions[token];
  if (!sess || new Date(sess.expires_at).getTime() <= Date.now()) {
    throw new ApiError(401, ERROR_CODES.AUTH_UNAUTHORIZED, 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn');
  }
  const user = db.users.find((u) => u.id === sess.user_id);
  if (!user) {
    throw new ApiError(401, ERROR_CODES.AUTH_UNAUTHORIZED, 'Tài khoản không tồn tại');
  }
  if (!user.is_active) {
    throw new ApiError(403, ERROR_CODES.AUTH_ACCOUNT_LOCKED, 'Tài khoản đã bị khóa, vui lòng liên hệ Quản lý');
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    throw new ApiError(403, ERROR_CODES.FORBIDDEN, 'Bạn không có quyền thực hiện thao tác này');
  }
  return user;
}

function isOrderEditable(db, order) {
  if (!order || order.status !== ORDER_STATUS.OPEN) return false;
  const table = db.tables.find((t) => t.id === order.table_id);
  if (!table || table.status !== TABLE_STATUS.OCCUPIED) return false;
  const inv = db.invoices.find((i) => i.order_id === order.id);
  return !inv;
}

/**
 * Mock Backend khớp 100% 22 endpoint & mã lỗi của B1 (FastAPI)
 */
export const mockBackend = {
  // 1. POST /api/auth/login
  login({ username, password }) {
    const db = loadDb();
    const cleanUser = String(username || '').trim();
    const cleanPass = String(password || '');
    if (!cleanUser || !cleanPass) {
      throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu');
    }
    const user = db.users.find((u) => u.username === cleanUser);
    if (!user || user.password !== cleanPass) {
      throw new ApiError(401, ERROR_CODES.AUTH_INVALID_CREDENTIALS, 'Sai tên đăng nhập hoặc mật khẩu');
    }
    if (!user.is_active) {
      throw new ApiError(403, ERROR_CODES.AUTH_ACCOUNT_LOCKED, 'Tài khoản đang bị khóa, vui lòng liên hệ Quản lý');
    }
    const token = `mock-tok-${user.id}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    const expires_at = new Date(Date.now() + 8 * 3600 * 1000).toISOString();
    const sessions = loadSessions();
    sessions[token] = { user_id: user.id, expires_at };
    saveSessions(sessions);
    return { token, user: userView(user), expires_at };
  },

  // 2. POST /api/auth/logout
  logout(token) {
    const db = loadDb();
    requireAuth(db, token);
    const sessions = loadSessions();
    delete sessions[token];
    saveSessions(sessions);
    return { logged_out: true };
  },

  // 3. GET /api/users
  listUsers(token) {
    const db = loadDb();
    requireAuth(db, token, [ROLES.MANAGER]);
    return db.users.map(userView);
  },

  // 4. POST /api/users
  createUser(token, { username, password, full_name, role }) {
    const db = loadDb();
    requireAuth(db, token, [ROLES.MANAGER]);
    const u = String(username || '').trim();
    const p = String(password || '');
    const fn = String(full_name || '').trim();
    if (u.length < 3 || !/^[A-Za-z0-9_.-]+$/.test(u) || p.length < 6 || !fn || !Object.values(ROLES).includes(role)) {
      throw new ApiError(
        400,
        ERROR_CODES.VALIDATION_ERROR,
        'Dữ liệu không hợp lệ: tên đăng nhập ≥ 3 ký tự (không dấu/khoảng trắng), mật khẩu ≥ 6 ký tự, họ tên và vai trò bắt buộc'
      );
    }
    if (db.users.some((x) => x.username.toLowerCase() === u.toLowerCase())) {
      throw new ApiError(409, ERROR_CODES.USERNAME_TAKEN, `Tên đăng nhập '${u}' đã tồn tại`);
    }
    const created = {
      id: db.seq.user++,
      username: u,
      password: p,
      full_name: fn,
      role,
      is_active: true,
      created_at: new Date().toISOString(),
    };
    db.users.push(created);
    saveDb(db);
    return userView(created);
  },

  // 5. PATCH /api/users/{id}
  updateUser(token, userId, payload) {
    const db = loadDb();
    const actor = requireAuth(db, token, [ROLES.MANAGER]);
    const target = db.users.find((u) => u.id === userId);
    if (!target) throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy tài khoản');

    const { full_name, role, is_active } = payload || {};
    if (full_name === undefined && role === undefined && is_active === undefined) {
      throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'Cần ít nhất một trường: full_name, role hoặc is_active');
    }
    if (target.id === actor.id && (is_active === false || (role !== undefined && role !== ROLES.MANAGER))) {
      throw new ApiError(409, ERROR_CODES.USER_SELF_LOCK, 'Quản lý không thể tự khóa hoặc tự đổi vai trò của chính mình');
    }
    if (full_name !== undefined) {
      const fn = String(full_name).trim();
      if (!fn) throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'Họ tên không được để trống');
      target.full_name = fn;
    }
    if (role !== undefined) {
      if (!Object.values(ROLES).includes(role)) {
        throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'Vai trò không hợp lệ');
      }
      target.role = role;
    }
    if (is_active !== undefined) {
      if (typeof is_active !== 'boolean') {
        throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'is_active phải là true/false');
      }
      target.is_active = is_active;
    }
    saveDb(db);
    return userView(target);
  },

  // 6. GET /api/tables?area=&status=
  listTables(token, { area, status } = {}) {
    const db = loadDb();
    requireAuth(db, token, [ROLES.WAITER, ROLES.CASHIER, ROLES.MANAGER]);
    if (status && !Object.values(TABLE_STATUS).includes(status)) {
      throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'Trạng thái bàn không hợp lệ');
    }
    let rows = db.tables;
    if (area) rows = rows.filter((t) => t.area_name === area);
    if (status) rows = rows.filter((t) => t.status === status);
    return rows.map((t) => tableView(db, t));
  },

  // 7. POST /api/tables/{id}/open
  openTable(token, tableId, { guest_count, note = null }) {
    const db = loadDb();
    const actor = requireAuth(db, token, [ROLES.WAITER]);
    if (!isPosInt(guest_count)) {
      throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'Số lượng khách phải là số nguyên dương (> 0)');
    }
    const table = db.tables.find((t) => t.id === tableId);
    if (!table) throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy bàn');
    if (table.status !== TABLE_STATUS.AVAILABLE || getActiveOrderForTable(db, table.id)) {
      throw new ApiError(409, ERROR_CODES.QT01_TABLE_OCCUPIED, `Bàn ${table.code} không còn trống`);
    }
    const order = {
      id: db.seq.order++,
      table_id: table.id,
      guest_count,
      note: note ? String(note).trim() || null : null,
      status: ORDER_STATUS.OPEN,
      opened_by: actor.id,
      opened_at: new Date().toISOString(),
      closed_at: null,
    };
    table.status = TABLE_STATUS.OCCUPIED;
    db.orders.push(order);
    saveDb(db);
    return { order_id: order.id, table_status: table.status };
  },

  // 8. POST /api/tables/transfer
  transferTable(token, { from_table_id, to_table_id }) {
    const db = loadDb();
    requireAuth(db, token, [ROLES.WAITER, ROLES.CASHIER]);
    if (!isPosInt(from_table_id) || !isPosInt(to_table_id)) {
      throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'ID bàn phải là số nguyên dương');
    }
    if (from_table_id === to_table_id) {
      throw new ApiError(409, ERROR_CODES.QT05_TRANSFER_INVALID, 'Bàn nguồn và bàn đích không được trùng nhau');
    }
    const fromTable = db.tables.find((t) => t.id === from_table_id);
    const toTable = db.tables.find((t) => t.id === to_table_id);
    if (!fromTable || !toTable) throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy bàn');
    const order = getActiveOrderForTable(db, fromTable.id);
    if (
      fromTable.status !== TABLE_STATUS.OCCUPIED ||
      !order ||
      order.status !== ORDER_STATUS.OPEN ||
      toTable.status !== TABLE_STATUS.AVAILABLE
    ) {
      throw new ApiError(
        409,
        ERROR_CODES.QT05_TRANSFER_INVALID,
        'Chuyển bàn yêu cầu bàn nguồn Đang phục vụ (đơn OPEN) và bàn đích đang Trống'
      );
    }
    order.table_id = toTable.id;
    toTable.status = TABLE_STATUS.OCCUPIED;
    fromTable.status = TABLE_STATUS.AVAILABLE;
    saveDb(db);
    return { order_id: order.id, new_table_id: toTable.id };
  },

  // 9. POST /api/tables/merge
  mergeTables(token, { source_table_id, target_table_id }) {
    const db = loadDb();
    requireAuth(db, token, [ROLES.WAITER, ROLES.CASHIER]);
    if (!isPosInt(source_table_id) || !isPosInt(target_table_id)) {
      throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'ID bàn phải là số nguyên dương');
    }
    if (source_table_id === target_table_id) {
      throw new ApiError(409, ERROR_CODES.QT05_TRANSFER_INVALID, 'Bàn nguồn và bàn đích không được trùng nhau');
    }
    const srcTable = db.tables.find((t) => t.id === source_table_id);
    const dstTable = db.tables.find((t) => t.id === target_table_id);
    if (!srcTable || !dstTable) throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy bàn');
    const srcOrder = getActiveOrderForTable(db, srcTable.id);
    const dstOrder = getActiveOrderForTable(db, dstTable.id);
    if (
      srcTable.status !== TABLE_STATUS.OCCUPIED ||
      dstTable.status !== TABLE_STATUS.OCCUPIED ||
      !srcOrder ||
      !dstOrder ||
      srcOrder.status !== ORDER_STATUS.OPEN ||
      dstOrder.status !== ORDER_STATUS.OPEN
    ) {
      throw new ApiError(
        409,
        ERROR_CODES.QT05_TRANSFER_INVALID,
        'Gộp bàn yêu cầu cả hai bàn đều đang ở trạng thái Đang phục vụ và đơn còn mở'
      );
    }
    const dstMaxBatch = db.order_items
      .filter((i) => i.order_id === dstOrder.id)
      .reduce((m, i) => Math.max(m, i.batch_no), 0);
    const srcItems = db.order_items
      .filter((i) => i.order_id === srcOrder.id)
      .sort((a, b) => a.batch_no - b.batch_no || a.id - b.id);
    const batchMap = new Map();
    let nextBatch = dstMaxBatch;
    srcItems.forEach((it) => {
      if (!batchMap.has(it.batch_no)) {
        nextBatch += 1;
        batchMap.set(it.batch_no, nextBatch);
      }
      it.order_id = dstOrder.id;
      it.batch_no = batchMap.get(it.batch_no);
    });
    dstOrder.guest_count += srcOrder.guest_count;
    srcOrder.status = ORDER_STATUS.MERGED;
    srcOrder.closed_at = new Date().toISOString();
    srcTable.status = TABLE_STATUS.AVAILABLE;
    saveDb(db);
    return { target_order_id: dstOrder.id };
  },

  // 10. PATCH /api/tables/{id}/clean
  cleanTable(token, tableId) {
    const db = loadDb();
    requireAuth(db, token, [ROLES.WAITER]);
    const table = db.tables.find((t) => t.id === tableId);
    if (!table) throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy bàn');
    if (table.status !== TABLE_STATUS.CLEANING) {
      throw new ApiError(
        409,
        ERROR_CODES.QT01_TABLE_NOT_CLEANING,
        `Bàn ${table.code} chưa ở trạng thái Đang dọn (CLEANING)`
      );
    }
    table.status = TABLE_STATUS.AVAILABLE;
    saveDb(db);
    return { table_status: table.status };
  },

  // 11. GET /api/menu?category=&available=
  listMenu(token, { category, available } = {}) {
    const db = loadDb();
    requireAuth(db, token);
    if (category && !Object.values(MENU_CATEGORY).includes(category)) {
      throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'category phải là FOOD hoặc DRINK');
    }
    let rows = db.menu_items.filter((m) => m.is_active);
    if (category) rows = rows.filter((m) => m.category === category);
    if (typeof available === 'boolean') rows = rows.filter((m) => m.is_available === available);
    return rows.map(menuView);
  },

  // 12. PATCH /api/menu/{id}/availability
  setMenuAvailability(token, itemId, { is_available }) {
    const db = loadDb();
    requireAuth(db, token, [ROLES.KITCHEN, ROLES.MANAGER]);
    if (typeof is_available !== 'boolean') {
      throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'is_available phải là true/false');
    }
    const item = db.menu_items.find((m) => m.id === itemId);
    if (!item) throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy món trong thực đơn');
    item.is_available = is_available;
    saveDb(db);
    return menuView(item);
  },

  // 13. GET /api/orders/{id}
  getOrderDetail(token, orderId) {
    const db = loadDb();
    requireAuth(db, token, [ROLES.WAITER, ROLES.CASHIER, ROLES.MANAGER]);
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy đơn hàng');
    return orderDetailView(db, order);
  },

  // 14. POST /api/orders/{id}/items
  addItems(token, orderId, { items }) {
    const db = loadDb();
    requireAuth(db, token, [ROLES.WAITER]);
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy đơn hàng');
    if (!isOrderEditable(db, order)) {
      throw new ApiError(409, ERROR_CODES.QT02_ORDER_LOCKED, 'Đơn đã chốt hóa đơn hoặc không còn đang phục vụ');
    }
    if (!Array.isArray(items) || items.length === 0) {
      throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'Danh sách món gọi không được rỗng');
    }
    const prepared = items.map((it) => {
      if (!isPosInt(it.menu_item_id) || !isPosInt(it.quantity)) {
        throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'Mã món và số lượng phải là số nguyên dương');
      }
      const m = db.menu_items.find((x) => x.id === it.menu_item_id);
      if (!m) throw new ApiError(404, ERROR_CODES.NOT_FOUND, `Không tìm thấy món id=${it.menu_item_id}`);
      if (!m.is_active || !m.is_available) {
        throw new ApiError(
          409,
          ERROR_CODES.QT10_MENU_UNAVAILABLE,
          `Món '${m.name}' tạm hết hoặc không kinh doanh`
        );
      }
      return { menu: m, quantity: it.quantity, note: it.note ? String(it.note).trim() || null : null };
    });

    const maxBatch = db.order_items
      .filter((i) => i.order_id === order.id)
      .reduce((m, i) => Math.max(m, i.batch_no), 0);
    const batch_no = maxBatch + 1;
    const nowIso = new Date().toISOString();

    const created = prepared.map(({ menu, quantity, note }) => {
      const row = {
        id: db.seq.order_item++,
        order_id: order.id,
        menu_item_id: menu.id,
        name: menu.name,
        category: menu.category,
        batch_no,
        quantity,
        unit_price: menu.price,
        note,
        status: ITEM_STATUS.PENDING,
        created_at: nowIso,
        served_at: null,
        cancel_reason: null,
        approved_by: null,
      };
      db.order_items.push(row);
      return itemView(db, row);
    });

    saveDb(db);
    return { batch_no, created_items: created };
  },

  // 15. PATCH /api/order-items/{id}
  updateItem(token, itemId, { quantity, note }) {
    const db = loadDb();
    requireAuth(db, token, [ROLES.WAITER]);
    if (!isPosInt(quantity)) {
      throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'Số lượng phải là số nguyên dương');
    }
    const item = db.order_items.find((i) => i.id === itemId);
    if (!item) throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy dòng món');
    const order = db.orders.find((o) => o.id === item.order_id);
    if (!isOrderEditable(db, order)) {
      throw new ApiError(409, ERROR_CODES.QT03_ITEM_LOCKED, 'Đơn đã chốt, không được sửa món');
    }
    if (item.status !== ITEM_STATUS.PENDING) {
      throw new ApiError(409, ERROR_CODES.QT03_ITEM_LOCKED, 'Chỉ sửa số lượng món đang chờ chế biến (PENDING)');
    }
    item.quantity = quantity;
    if (note !== undefined) {
      item.note = note ? String(note).trim() || null : null;
    }
    saveDb(db);
    return itemView(db, item);
  },

  // 16. POST /api/order-items/{id}/cancel
  cancelItem(token, itemId, { reason } = {}) {
    const db = loadDb();
    const actor = requireAuth(db, token, [ROLES.WAITER, ROLES.MANAGER]);
    const item = db.order_items.find((i) => i.id === itemId);
    if (!item) throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy dòng món');
    const order = db.orders.find((o) => o.id === item.order_id);
    if (!isOrderEditable(db, order)) {
      throw new ApiError(409, ERROR_CODES.QT03_ITEM_LOCKED, 'Đơn đã chốt, không được hủy món');
    }
    if ([ITEM_STATUS.SERVED, ITEM_STATUS.CANCELLED].includes(item.status)) {
      throw new ApiError(409, ERROR_CODES.QT03_ITEM_LOCKED, 'Món đã phục vụ hoặc đã hủy, không thể hủy');
    }
    const cleanReason = String(reason || '').trim() || null;
    let approved_by = null;
    if ([ITEM_STATUS.PREPARING, ITEM_STATUS.READY].includes(item.status)) {
      if (actor.role !== ROLES.MANAGER) {
        throw new ApiError(
          403,
          ERROR_CODES.QT03_APPROVAL_REQUIRED,
          'Món đang làm/đã xong: cần Quản lý duyệt hủy'
        );
      }
      if (!cleanReason) {
        throw new ApiError(
          400,
          ERROR_CODES.VALIDATION_ERROR,
          'Quản lý hủy món đang làm/đã xong phải nhập lý do'
        );
      }
      approved_by = actor.id;
    }
    item.status = ITEM_STATUS.CANCELLED;
    item.cancel_reason = cleanReason;
    item.approved_by = approved_by;
    saveDb(db);
    return itemView(db, item);
  },

  // 17. GET /api/kitchen/items?category=FOOD|DRINK
  listKitchenItems(token, { category } = {}) {
    const db = loadDb();
    requireAuth(db, token, [ROLES.KITCHEN]);
    if (category && !Object.values(MENU_CATEGORY).includes(category)) {
      throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'category phải là FOOD hoặc DRINK');
    }
    return db.order_items
      .filter((i) => {
        const ord = db.orders.find((o) => o.id === i.order_id);
        if (!ord || ord.status !== ORDER_STATUS.OPEN) return false;
        if (![ITEM_STATUS.PENDING, ITEM_STATUS.PREPARING].includes(i.status)) return false;
        if (category && i.category !== category) return false;
        return true;
      })
      .sort((a, b) => new Date(a.created_at) - new Date(b.created_at) || a.id - b.id)
      .map((i) => {
        const ord = db.orders.find((o) => o.id === i.order_id);
        const tbl = ord ? db.tables.find((t) => t.id === ord.table_id) : null;
        return {
          ...itemView(db, i),
          table_code: tbl ? tbl.code : '—',
        };
      });
  },

  // 18. PATCH /api/order-items/{id}/status
  updateItemStatus(token, itemId, { status }) {
    const db = loadDb();
    requireAuth(db, token, [ROLES.KITCHEN]);
    if (![ITEM_STATUS.PREPARING, ITEM_STATUS.READY].includes(status)) {
      throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'status phải là PREPARING hoặc READY');
    }
    const item = db.order_items.find((i) => i.id === itemId);
    if (!item) throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy dòng món');
    const order = db.orders.find((o) => o.id === item.order_id);
    if (!order || order.status !== ORDER_STATUS.OPEN) {
      throw new ApiError(409, ERROR_CODES.QT03_ITEM_LOCKED, 'Đơn không còn mở');
    }
    const expected = { [ITEM_STATUS.PENDING]: ITEM_STATUS.PREPARING, [ITEM_STATUS.PREPARING]: ITEM_STATUS.READY };
    if (expected[item.status] !== status) {
      throw new ApiError(
        409,
        ERROR_CODES.QT04_INVALID_TRANSITION,
        `Không thể chuyển ${item.status} -> ${status}`
      );
    }
    item.status = status;
    saveDb(db);
    return itemView(db, item);
  },

  // 19. PATCH /api/order-items/{id}/serve
  serveItem(token, itemId) {
    const db = loadDb();
    requireAuth(db, token, [ROLES.WAITER]);
    const item = db.order_items.find((i) => i.id === itemId);
    if (!item) throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy dòng món');
    if (item.status !== ITEM_STATUS.READY) {
      throw new ApiError(
        409,
        ERROR_CODES.QT04_INVALID_TRANSITION,
        'Chỉ xác nhận phục vụ món đã chế biến xong (READY)'
      );
    }
    item.status = ITEM_STATUS.SERVED;
    item.served_at = new Date().toISOString();
    saveDb(db);
    return itemView(db, item);
  },

  // 20. POST /api/orders/{id}/invoice
  createInvoice(token, orderId, { discount_amount = 0 } = {}) {
    const db = loadDb();
    const cashier = requireAuth(db, token, [ROLES.CASHIER]);
    if (!isNonNegInt(discount_amount)) {
      throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'Giảm giá phải là số nguyên không âm');
    }
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy đơn hàng');
    if (db.invoices.some((i) => i.order_id === order.id)) {
      throw new ApiError(409, ERROR_CODES.QT06_INVOICE_BLOCKED, 'Đơn đã được lập hóa đơn');
    }
    const table = db.tables.find((t) => t.id === order.table_id);
    if (order.status !== ORDER_STATUS.OPEN || !table || table.status !== TABLE_STATUS.OCCUPIED) {
      throw new ApiError(409, ERROR_CODES.QT06_INVOICE_BLOCKED, 'Đơn đã chốt hoặc không còn đang phục vụ');
    }
    const unfinished = db.order_items.filter(
      (i) => i.order_id === order.id && ![ITEM_STATUS.SERVED, ITEM_STATUS.CANCELLED].includes(i.status)
    );
    if (unfinished.length > 0) {
      throw new ApiError(
        409,
        ERROR_CODES.QT06_INVOICE_BLOCKED,
        'Còn món chưa phục vụ hoặc chưa hủy (PENDING/PREPARING/READY)'
      );
    }
    const subtotal = db.order_items
      .filter((i) => i.order_id === order.id && i.status === ITEM_STATUS.SERVED)
      .reduce((sum, i) => sum + i.quantity * i.unit_price, 0);
    if (discount_amount > subtotal) {
      throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'Giảm giá phải trong khoảng 0 đến tạm tính');
    }
    const id = db.seq.invoice++;
    const inv = {
      id,
      invoice_code: `HD-${String(id).padStart(4, '0')}`,
      order_id: order.id,
      table_id: table.id,
      cashier_id: cashier.id,
      subtotal,
      discount_amount,
      total_amount: subtotal - discount_amount,
      status: INVOICE_STATUS.UNPAID,
      created_at: new Date().toISOString(),
    };
    db.invoices.push(inv);
    order.status = ORDER_STATUS.CHECKOUT;
    table.status = TABLE_STATUS.WAITING_PAYMENT;
    saveDb(db);
    return invoiceDetailView(db, inv);
  },

  // 21. GET /api/invoices/{id}
  getInvoice(token, invoiceId) {
    const db = loadDb();
    requireAuth(db, token, [ROLES.CASHIER, ROLES.MANAGER]);
    const inv = db.invoices.find((i) => i.id === invoiceId);
    if (!inv) throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy hóa đơn');
    return invoiceDetailView(db, inv);
  },

  // 22. POST /api/invoices/{id}/pay
  payInvoice(token, invoiceId, { method, amount }) {
    const db = loadDb();
    const cashier = requireAuth(db, token, [ROLES.CASHIER]);
    if (!Object.values(PAYMENT_METHODS).includes(method) || !isNonNegInt(amount)) {
      throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'Phương thức thanh toán hoặc số tiền không hợp lệ');
    }
    const inv = db.invoices.find((i) => i.id === invoiceId);
    if (!inv) throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy hóa đơn');
    if (inv.status !== INVOICE_STATUS.UNPAID || db.payments.some((p) => p.invoice_id === inv.id)) {
      throw new ApiError(409, ERROR_CODES.QT08_ALREADY_PAID, 'Hóa đơn đã được thanh toán');
    }
    const order = db.orders.find((o) => o.id === inv.order_id);
    const table = db.tables.find((t) => t.id === inv.table_id);
    if (!order || order.status !== ORDER_STATUS.CHECKOUT || !table || table.status !== TABLE_STATUS.WAITING_PAYMENT) {
      throw new ApiError(409, ERROR_CODES.QT08_PAYMENT_MISMATCH, 'Trạng thái đơn/bàn không hợp lệ để thanh toán');
    }
    if (amount !== inv.total_amount) {
      throw new ApiError(
        409,
        ERROR_CODES.QT08_PAYMENT_MISMATCH,
        `Số tiền thu (${amount}) phải bằng tổng hóa đơn (${inv.total_amount})`
      );
    }
    const nowIso = new Date().toISOString();
    db.payments.push({
      id: db.seq.payment++,
      invoice_id: inv.id,
      method,
      amount,
      confirmed_by: cashier.id,
      paid_at: nowIso,
    });
    inv.status = INVOICE_STATUS.PAID;
    order.status = ORDER_STATUS.PAID;
    order.closed_at = nowIso;
    table.status = TABLE_STATUS.CLEANING;
    saveDb(db);
    return {
      ...invoiceDetailView(db, inv),
      table_status: table.status,
    };
  },
};
