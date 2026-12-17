/**
 * Cấu hình kết nối API (không hard-code địa chỉ triển khai theo API_Contract.md mục 1 & HuongDan_KetNoi_API.md mục 1).
 *
 * - Khi phục vụ tĩnh từ chính Backend B1 (FRONTEND_DIR=... python run.py): baseUrl mặc định là "" (cùng origin /api/...).
 * - Khi chạy Vite dev server (localhost:5173): baseUrl mặc định là "http://localhost:8000" (hoặc VITE_API_BASE_URL).
 * - Hỗ trợ chuyển đổi trực tiếp giữa LIVE_API (kết nối B1 thật) và MOCK (chạy độc lập không cần backend).
 */

const CONFIG_STORAGE_KEY = 'bia_hoi_pho_co_api_config_v2';

function detectDefaultBaseUrl() {
  if (typeof globalThis !== 'undefined' && typeof globalThis.API_BASE === 'string') {
    return globalThis.API_BASE.replace(/\/+$/, '');
  }
  const envUrl = typeof import.meta !== 'undefined' ? import.meta.env?.VITE_API_BASE_URL : undefined;
  if (typeof envUrl === 'string') {
    return envUrl.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined') {
    const port = window.location.port;
    // Nếu đang chạy dev server Vite (5173 / 4173) -> trỏ sang Backend B1 mặc định cổng 8000 cùng hostname
    if (port === '5173' || port === '4173') {
      return `${window.location.protocol}//${window.location.hostname}:8000`;
    }
    // Ngược lại (được B1 mount qua FRONTEND_DIR tại cổng 8000 hoặc reverse proxy) -> dùng cùng origin
    return '';
  }
  return 'http://localhost:8000';
}

function detectDefaultMode() {
  const envMode = typeof import.meta !== 'undefined' ? import.meta.env?.VITE_DATA_MODE : undefined;
  if (envMode === 'MOCK' || envMode === 'LIVE_API') return envMode;
  // Trong môi trường Node test không có window -> mặc định MOCK để test độc lập
  if (typeof window === 'undefined') return 'MOCK';
  // Trên trình duyệt -> mặc định LIVE_API kết nối thẳng Backend B1 (cổng 8000)
  return 'LIVE_API';
}

let memoryConfig = null;

function getStorage() {
  if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
    return globalThis.localStorage;
  }
  return null;
}

export function getApiConfig() {
  const defaultCfg = {
    mode: detectDefaultMode(),
    baseUrl: detectDefaultBaseUrl(),
  };
  const storage = getStorage();
  if (!storage) return memoryConfig ? { ...memoryConfig } : defaultCfg;
  try {
    const raw = storage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return defaultCfg;
    const parsed = JSON.parse(raw);
    return {
      mode: parsed.mode === 'MOCK' ? 'MOCK' : 'LIVE_API',
      baseUrl:
        typeof parsed.baseUrl === 'string'
          ? parsed.baseUrl.trim().replace(/\/+$/, '')
          : defaultCfg.baseUrl,
    };
  } catch {
    return defaultCfg;
  }
}

export function saveApiConfig(nextConfig) {
  const normalized = {
    mode: nextConfig.mode === 'MOCK' ? 'MOCK' : 'LIVE_API',
    baseUrl:
      typeof nextConfig.baseUrl === 'string'
        ? nextConfig.baseUrl.trim().replace(/\/+$/, '')
        : detectDefaultBaseUrl(),
  };
  const storage = getStorage();
  if (storage) {
    storage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(normalized));
  } else {
    memoryConfig = normalized;
  }
  return normalized;
}
