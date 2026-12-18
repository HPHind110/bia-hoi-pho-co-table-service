// Vite replaces the development adapter in both live builds.
export const mockBackend = null;
export const resetMockDatabase = () => { throw new Error('Chỉ dùng dữ liệu trực tuyến.'); };
export const subscribeMockSync = () => () => {};
export const DEMO_ACCOUNTS = [];
