import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  apiClient,
  clearStoredSession,
  getStoredToken,
  getStoredUser,
  onAuthRevoked,
} from '../services/apiClient.js';
import { useToast } from './ToastContext.jsx';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const { showToast } = useToast();
  const [user, setUser] = useState(() => (getStoredToken() ? getStoredUser() : null));
  const [syncVersion, setSyncVersion] = useState(0);

  const triggerRefresh = useCallback(() => {
    setSyncVersion((v) => v + 1);
  }, []);

  // Lắng nghe sự kiện 401 AUTH_UNAUTHORIZED hoặc 403 AUTH_ACCOUNT_LOCKED (HuongDan_KetNoi_API.md mục 2 & 8)
  useEffect(() => {
    return onAuthRevoked((err) => {
      setUser(null);
      if (err?.message) {
        showToast(err.message, 'error');
      }
    });
  }, [showToast]);

  // Đồng bộ nhanh giữa các tab khi dùng chế độ MOCK
  useEffect(() => {
    return apiClient.subscribeSync(() => {
      setSyncVersion((v) => v + 1);
    });
  }, []);

  const login = useCallback(async (username, password) => {
    const res = await apiClient.login({ username, password });
    setUser(res.user);
    setSyncVersion((v) => v + 1);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    await apiClient.logout();
    clearStoredSession();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, login, logout, syncVersion, triggerRefresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
