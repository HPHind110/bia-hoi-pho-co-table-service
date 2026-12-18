import { getApiConfig } from '../config/apiConfig.js';
import { ERROR_CODES } from '../constants/domainConstants.js';
import { ApiError } from './ApiError.js';
import { mockBackend, resetMockDatabase, subscribeMockSync } from '../mocks/mockBackendEngine.js';

const TOKEN_KEY = 'bhpc_token';
const USER_KEY = 'bhpc_user';
const EXPIRES_KEY = 'bhpc_expires_at';

// Dùng sessionStorage theo HuongDan_KetNoi_API.md mục 2 để mỗi tab trình duyệt có thể đăng nhập 1 vai trò khác nhau khi demo
function getSessionStorage() {
  if (typeof globalThis !== 'undefined' && globalThis.sessionStorage) {
    return globalThis.sessionStorage;
  }
  return null;
}

let offline = false;
const listeners = new Set();
export function subscribeConnection(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export const isOffline = () => offline;
function markOffline(value) {
  if (offline === value) return;
  offline = value;
  listeners.forEach(fn => fn());
}

let memorySession = { token: null, user: null, expires_at: null };
const authRevokedListeners = new Set();

export function onAuthRevoked(listener) {
  authRevokedListeners.add(listener);
  return () => authRevokedListeners.delete(listener);
}

function emitAuthRevoked(err) {
  clearStoredSession(true);
  authRevokedListeners.forEach((fn) => fn(err));
}

export function getStoredToken() {
  const ss = getSessionStorage();
  return ss ? ss.getItem(TOKEN_KEY) : memorySession.token;
}

export function getStoredUser() {
  const ss = getSessionStorage();
  if (!ss) return memorySession.user;
  try {
    const raw = ss.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveStoredSession({ token, user, expires_at }) {
  const ss = getSessionStorage();
  if (ss) {
    ss.setItem(TOKEN_KEY, token);
    ss.setItem(USER_KEY, JSON.stringify(user));
    if (expires_at) ss.setItem(EXPIRES_KEY, expires_at);
  } else {
    memorySession = { token, user, expires_at };
  }
}

export function clearStoredSession(keepDrafts = false) {
  const ss = getSessionStorage();
  if (ss) {
    for (const key of Object.keys(ss)) {
      if (key.startsWith('bhpc_receipts_') || (!keepDrafts && key.startsWith('bhpc_cart_'))) ss.removeItem(key);
    }
    ss.removeItem(TOKEN_KEY);
    ss.removeItem(USER_KEY);
    ss.removeItem(EXPIRES_KEY);
  } else {
    memorySession = { token: null, user: null, expires_at: null };
  }
}

function isLiveMode() {
  return getApiConfig().mode === 'LIVE_API';
}

function handleAuthErrorIfNeeded(err, isLoginRequest) {
  if (isLoginRequest) return;
  if (err.status === 401 || err.code === ERROR_CODES.AUTH_ACCOUNT_LOCKED) {
    emitAuthRevoked(err);
  }
}

async function httpRequest(
  path,
  { method = 'GET', body = undefined, skipAuthHeader = false, skipAuthRedirect = false, signal } = {}
) {
  const { baseUrl } = getApiConfig();
  const token = getStoredToken();
  const headers = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token && !skipAuthHeader) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response, text;
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => controller.abort(), method === 'GET' ? 5000 : 15000);
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      signal: controller.signal,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    text = await response.text();
    if ([502, 503, 504].includes(response.status)) throw new Error();
    markOffline(false);
  } catch {
    if (signal?.aborted) throw new ApiError(0, 'CANCELLED', 'Đã chuyển màn hình.');
    markOffline(true);
    throw new ApiError(503, 'NETWORK_UNREACHABLE', method === 'GET' || skipAuthHeader
      ? 'Mất kết nối máy chủ. Đang thử kết nối lại…'
      : 'Chưa biết thao tác đã thành công chưa. Kiểm tra dữ liệu trước khi gửi lại.');
  } finally {
    signal?.removeEventListener('abort', cancel);
    clearTimeout(timer);
  }

  let payload = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { message: text };
    }
  }

  if (!response.ok) {
    const err = new ApiError(
      response.status,
      payload?.error_code || `HTTP_${response.status}`,
      String(payload?.message || 'Máy chủ không thể xử lý yêu cầu.').replace(/ \((PENDING|PREPARING|READY|SERVED|CANCELLED)\)/g, '')
    );
    if (token === getStoredToken()) handleAuthErrorIfNeeded(err, skipAuthRedirect);
    throw err;
  }

  // Envelope chuẩn A2/B1: { data: ..., message: "..." }
  return payload && Object.prototype.hasOwnProperty.call(payload, 'data') ? payload.data : payload;
}

async function callMock(fn, { isLogin = false } = {}) {
  try {
    return fn();
  } catch (err) {
    handleAuthErrorIfNeeded(err, isLogin);
    throw err;
  }
}

export const apiClient = {
  subscribeSync: subscribeMockSync,
  resetDemoData: async () => resetMockDatabase(),

  // Health check (B1 ngoài hợp đồng, dùng hiển thị trạng thái kết nối)
  async checkHealth() {
    if (!isLiveMode()) return { status: 'mock' };
    return httpRequest('/api/health', { skipAuthHeader: true, skipAuthRedirect: true });
  },

  // 1. UC-01: POST /api/auth/login
  async login({ username, password }) {
    const data = isLiveMode()
      ? await httpRequest('/api/auth/login', {
          method: 'POST',
          body: { username, password },
          skipAuthHeader: true,
          skipAuthRedirect: true,
        })
      : await callMock(() => mockBackend.login({ username, password }), { isLogin: true });
    saveStoredSession(data);
    return data;
  },

  // 2. UC-02: POST /api/auth/logout
  async logout() {
    const token = getStoredToken();
    try {
      if (token) {
        if (isLiveMode()) {
          await httpRequest('/api/auth/logout', { method: 'POST', skipAuthRedirect: true });
        } else {
          mockBackend.logout(token);
        }
      }
    } catch {
      // UC-02 2a: Phiên hết hạn trước đó vẫn xóa phiên phía client và về trang đăng nhập
    } finally {
      clearStoredSession();
    }
    return { logged_out: true };
  },

  // 3. UC-03: GET /api/users
  async listUsers() {
    if (isLiveMode()) return httpRequest('/api/users');
    return callMock(() => mockBackend.listUsers(getStoredToken()));
  },

  // 4. UC-03: POST /api/users
  async createUser({ username, password, full_name, role }) {
    const body = { username, password, full_name, role };
    if (isLiveMode()) return httpRequest('/api/users', { method: 'POST', body });
    return callMock(() => mockBackend.createUser(getStoredToken(), body));
  },

  // 5. UC-03: PATCH /api/users/{id}
  async updateUser(userId, patch) {
    const id = Number(userId);
    if (isLiveMode()) return httpRequest(`/api/users/${id}`, { method: 'PATCH', body: patch });
    return callMock(() => mockBackend.updateUser(getStoredToken(), id, patch));
  },

  // 6. UC-04: GET /api/tables?area=&status=
  async listTables({ area, status } = {}) {
    if (isLiveMode()) {
      const params = new URLSearchParams();
      if (area) params.set('area', area);
      if (status) params.set('status', status);
      const qs = params.toString();
      return httpRequest(`/api/tables${qs ? `?${qs}` : ''}`);
    }
    return callMock(() => mockBackend.listTables(getStoredToken(), { area, status }));
  },

  // 7. UC-05: POST /api/tables/{id}/open
  async openTable(tableId, { guest_count, note }) {
    const id = Number(tableId);
    const body = { guest_count: Number(guest_count) };
    if (note !== undefined && String(note).trim() !== '') {
      body.note = String(note).trim();
    }
    if (isLiveMode()) return httpRequest(`/api/tables/${id}/open`, { method: 'POST', body });
    return callMock(() => mockBackend.openTable(getStoredToken(), id, body));
  },

  // 8. UC-06: POST /api/tables/transfer
  async transferTable({ from_table_id, to_table_id }) {
    const body = {
      from_table_id: Number(from_table_id),
      to_table_id: Number(to_table_id),
    };
    if (isLiveMode()) return httpRequest('/api/tables/transfer', { method: 'POST', body });
    return callMock(() => mockBackend.transferTable(getStoredToken(), body));
  },

  // 9. UC-06: POST /api/tables/merge
  async mergeTables({ source_table_id, target_table_id }) {
    const body = {
      source_table_id: Number(source_table_id),
      target_table_id: Number(target_table_id),
    };
    if (isLiveMode()) return httpRequest('/api/tables/merge', { method: 'POST', body });
    return callMock(() => mockBackend.mergeTables(getStoredToken(), body));
  },

  // 10. UC-14: PATCH /api/tables/{id}/clean
  async cleanTable(tableId) {
    const id = Number(tableId);
    if (isLiveMode()) return httpRequest(`/api/tables/${id}/clean`, { method: 'PATCH' });
    return callMock(() => mockBackend.cleanTable(getStoredToken(), id));
  },

  // 11. UC-07/11: GET /api/menu?category=&available=
  async listMenu({ category, available } = {}) {
    if (isLiveMode()) {
      const params = new URLSearchParams();
      if (category) params.set('category', category);
      if (typeof available === 'boolean') params.set('available', String(available));
      const qs = params.toString();
      return httpRequest(`/api/menu${qs ? `?${qs}` : ''}`);
    }
    return callMock(() => mockBackend.listMenu(getStoredToken(), { category, available }));
  },

  // 12. UC-11: PATCH /api/menu/{id}/availability
  async setMenuAvailability(itemId, is_available) {
    const id = Number(itemId);
    const body = { is_available: Boolean(is_available) };
    if (isLiveMode()) {
      return httpRequest(`/api/menu/${id}/availability`, { method: 'PATCH', body });
    }
    return callMock(() => mockBackend.setMenuAvailability(getStoredToken(), id, body));
  },

  // 13. UC-07/08/10/12: GET /api/orders/{id}
  async getOrder(orderId, signal) {
    const id = Number(orderId);
    if (isLiveMode()) return httpRequest(`/api/orders/${id}`, { signal });
    return callMock(() => mockBackend.getOrderDetail(getStoredToken(), id));
  },

  // 14. UC-07: POST /api/orders/{id}/items
  async addOrderItems(orderId, items) {
    const id = Number(orderId);
    const body = {
      items: items.map((it) => {
        const clean = {
          menu_item_id: Number(it.menu_item_id),
          quantity: Number(it.quantity),
        };
        if (it.note !== undefined && String(it.note).trim() !== '') {
          clean.note = String(it.note).trim();
        }
        return clean;
      }),
    };
    if (isLiveMode()) return httpRequest(`/api/orders/${id}/items`, { method: 'POST', body });
    return callMock(() => mockBackend.addItems(getStoredToken(), id, body));
  },

  // 15. UC-08: PATCH /api/order-items/{id}
  async updateOrderItem(itemId, { quantity, note }) {
    const id = Number(itemId);
    const body = { quantity: Number(quantity) };
    if (note !== undefined) {
      body.note = String(note).trim() || null;
    }
    if (isLiveMode()) return httpRequest(`/api/order-items/${id}`, { method: 'PATCH', body });
    return callMock(() => mockBackend.updateItem(getStoredToken(), id, body));
  },

  // 16. UC-08: POST /api/order-items/{id}/cancel
  async cancelOrderItem(itemId, reason) {
    const id = Number(itemId);
    const cleanReason = String(reason || '').trim();
    const body = cleanReason ? { reason: cleanReason } : undefined;
    if (isLiveMode()) {
      return httpRequest(`/api/order-items/${id}/cancel`, { method: 'POST', body });
    }
    return callMock(() => mockBackend.cancelItem(getStoredToken(), id, { reason: cleanReason || null }));
  },

  // 17. UC-09: GET /api/kitchen/items?category=FOOD|DRINK
  async listKitchenItems(category = null) {
    if (isLiveMode()) {
      const qs = category ? `?category=${encodeURIComponent(category)}` : '';
      return httpRequest(`/api/kitchen/items${qs}`);
    }
    return callMock(() => mockBackend.listKitchenItems(getStoredToken(), { category }));
  },

  // 18. UC-09: PATCH /api/order-items/{id}/status
  async updateCookingStatus(itemId, status) {
    const id = Number(itemId);
    const body = { status };
    if (isLiveMode()) {
      return httpRequest(`/api/order-items/${id}/status`, { method: 'PATCH', body });
    }
    return callMock(() => mockBackend.updateItemStatus(getStoredToken(), id, body));
  },

  // 19. UC-10: PATCH /api/order-items/{id}/serve
  async serveItem(itemId) {
    const id = Number(itemId);
    if (isLiveMode()) return httpRequest(`/api/order-items/${id}/serve`, { method: 'PATCH' });
    return callMock(() => mockBackend.serveItem(getStoredToken(), id));
  },

  // 20. UC-12: POST /api/orders/{id}/invoice
  async createInvoice(orderId, discount_amount = 0) {
    const id = Number(orderId);
    const body = { discount_amount: Number(discount_amount) };
    if (isLiveMode()) return httpRequest(`/api/orders/${id}/invoice`, { method: 'POST', body });
    return callMock(() => mockBackend.createInvoice(getStoredToken(), id, body));
  },

  // 21. UC-12/13: GET /api/invoices/{id}
  async getInvoice(invoiceId, signal) {
    const id = Number(invoiceId);
    if (isLiveMode()) return httpRequest(`/api/invoices/${id}`, { signal });
    return callMock(() => mockBackend.getInvoice(getStoredToken(), id));
  },

  // 22. UC-13: POST /api/invoices/{id}/pay
  async payInvoice(invoiceId, { method, amount }) {
    const id = Number(invoiceId);
    const body = { method, amount: Number(amount) };
    if (isLiveMode()) return httpRequest(`/api/invoices/${id}/pay`, { method: 'POST', body });
    return callMock(() => mockBackend.payInvoice(getStoredToken(), id, body));
  },
};
