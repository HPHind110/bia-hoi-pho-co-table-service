// Node tests use the development adapter. Vite sets MODE at build time.
const mode = import.meta.env?.MODE ?? 'development';
export const DEVELOPMENT = mode === 'development';
export const DEMO = mode === 'demo';
