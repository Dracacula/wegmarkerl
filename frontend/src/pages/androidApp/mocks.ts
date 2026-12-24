import { vi } from 'vitest';

const auth = vi.hoisted(() => ({ refresh: vi.fn(async () => {}) }));
export const refresh = auth.refresh;

vi.mock('@/components/layout/AuthLayout', () => ({
  AuthLayout: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('@/app/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/lib/offline', () => ({ clearAllOfflineData: vi.fn(async () => {}) }));
