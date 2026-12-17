/**
 * Hằng số miền nghiệp vụ chuẩn hóa 100% theo API_Contract.md (A2) và Backend B1 (FastAPI)
 * Phạm vi: UC-01..UC-14, QT-01..QT-10
 */

export const ROLES = {
  MANAGER: 'MANAGER',
  WAITER: 'WAITER',
  KITCHEN: 'KITCHEN',
  CASHIER: 'CASHIER',
};

export const ROLE_LABELS = {
  [ROLES.MANAGER]: 'Quản lý nhà hàng',
  [ROLES.WAITER]: 'Nhân viên Phục vụ',
  [ROLES.KITCHEN]: 'Nhân viên Bếp / Quầy bar',
  [ROLES.CASHIER]: 'Nhân viên Thu ngân',
};

export const ROLE_DEFAULT_ROUTES = {
  [ROLES.WAITER]: '/tables',
  [ROLES.KITCHEN]: '/kitchen-bar',
  [ROLES.CASHIER]: '/billing',
  [ROLES.MANAGER]: '/tables',
};

export const AREAS = ['Tầng 1', 'Tầng 2'];

/**
 * QT-01: Vòng đời trạng thái bàn (đúng enum A2/B1)
 * AVAILABLE -> OCCUPIED -> WAITING_PAYMENT -> CLEANING -> AVAILABLE
 */
export const TABLE_STATUS = {
  AVAILABLE: 'AVAILABLE',
  OCCUPIED: 'OCCUPIED',
  WAITING_PAYMENT: 'WAITING_PAYMENT',
  CLEANING: 'CLEANING',
};

export const TABLE_STATUS_LABELS = {
  [TABLE_STATUS.AVAILABLE]: 'Trống',
  [TABLE_STATUS.OCCUPIED]: 'Đang phục vụ',
  [TABLE_STATUS.WAITING_PAYMENT]: 'Chờ thanh toán',
  [TABLE_STATUS.CLEANING]: 'Đang dọn',
};

/**
 * QT-04: Phân loại nhóm món (FOOD -> Bếp, DRINK -> Quầy bar)
 */
export const MENU_CATEGORY = {
  DRINK: 'DRINK',
  FOOD: 'FOOD',
};

export const MENU_CATEGORY_LABELS = {
  [MENU_CATEGORY.DRINK]: 'Đồ uống (Quầy bar)',
  [MENU_CATEGORY.FOOD]: 'Đồ ăn (Bếp)',
};

export const ORDER_STATUS = {
  OPEN: 'OPEN',
  CHECKOUT: 'CHECKOUT',
  PAID: 'PAID',
  MERGED: 'MERGED',
};

/**
 * QT-03 & QT-06: Trạng thái dòng món (ItemView.status)
 */
export const ITEM_STATUS = {
  PENDING: 'PENDING',
  PREPARING: 'PREPARING',
  READY: 'READY',
  SERVED: 'SERVED',
  CANCELLED: 'CANCELLED',
};

export const ITEM_STATUS_LABELS = {
  [ITEM_STATUS.PENDING]: 'Chờ chế biến',
  [ITEM_STATUS.PREPARING]: 'Đang làm',
  [ITEM_STATUS.READY]: 'Đã xong',
  [ITEM_STATUS.SERVED]: 'Đã phục vụ',
  [ITEM_STATUS.CANCELLED]: 'Đã hủy',
};

export const INVOICE_STATUS = {
  UNPAID: 'UNPAID',
  PAID: 'PAID',
};

export const INVOICE_STATUS_LABELS = {
  [INVOICE_STATUS.UNPAID]: 'Chưa thanh toán',
  [INVOICE_STATUS.PAID]: 'Đã thanh toán',
};

export const PAYMENT_METHODS = {
  CASH: 'CASH',
  TRANSFER: 'TRANSFER',
};

export const PAYMENT_METHOD_LABELS = {
  [PAYMENT_METHODS.CASH]: 'Tiền mặt',
  [PAYMENT_METHODS.TRANSFER]: 'Chuyển khoản',
};

/**
 * Mã lỗi nghiệp vụ chuẩn theo HuongDan_KetNoi_API.md mục 4 (B1)
 */
export const ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  AUTH_INVALID_CREDENTIALS: 'AUTH_INVALID_CREDENTIALS',
  AUTH_UNAUTHORIZED: 'AUTH_UNAUTHORIZED',
  AUTH_ACCOUNT_LOCKED: 'AUTH_ACCOUNT_LOCKED',
  FORBIDDEN: 'FORBIDDEN',
  QT03_APPROVAL_REQUIRED: 'QT03_APPROVAL_REQUIRED',
  NOT_FOUND: 'NOT_FOUND',
  QT01_TABLE_OCCUPIED: 'QT01_TABLE_OCCUPIED',
  QT01_TABLE_NOT_CLEANING: 'QT01_TABLE_NOT_CLEANING',
  QT02_ORDER_LOCKED: 'QT02_ORDER_LOCKED',
  QT03_ITEM_LOCKED: 'QT03_ITEM_LOCKED',
  QT04_INVALID_TRANSITION: 'QT04_INVALID_TRANSITION',
  QT05_TRANSFER_INVALID: 'QT05_TRANSFER_INVALID',
  QT06_INVOICE_BLOCKED: 'QT06_INVOICE_BLOCKED',
  QT08_PAYMENT_MISMATCH: 'QT08_PAYMENT_MISMATCH',
  QT08_ALREADY_PAID: 'QT08_ALREADY_PAID',
  QT10_MENU_UNAVAILABLE: 'QT10_MENU_UNAVAILABLE',
  USERNAME_TAKEN: 'USERNAME_TAKEN',
  USER_SELF_LOCK: 'USER_SELF_LOCK',
  DB_CONFLICT: 'DB_CONFLICT',
};

export function formatCurrency(amount) {
  return new Intl.NumberFormat('vi-VN').format(Number(amount || 0)) + ' đ';
}

export function formatTime(isoString) {
  if (!isoString) return '—';
  const d = new Date(isoString);
  return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

export function formatDateTime(isoString) {
  if (!isoString) return '—';
  const d = new Date(isoString);
  return d.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}
