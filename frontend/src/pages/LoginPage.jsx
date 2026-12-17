import React, { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, Beer, CheckCircle2, Database, LogIn, WifiOff } from 'lucide-react';
import { getApiConfig, saveApiConfig } from '../config/apiConfig.js';
import { ROLE_DEFAULT_ROUTES, ROLE_LABELS } from '../constants/domainConstants.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { apiClient } from '../services/apiClient.js';

// Khớp 100% tài khoản seed của B1 (backend/scripts/seed.py, mật khẩu demo: 123456)
const DEMO_ACCOUNTS = [
  { label: 'Phục vụ 1', username: 'waiter_demo', password: '123456' },
  { label: 'Phục vụ 2', username: 'waiter_demo2', password: '123456' },
  { label: 'Bếp (Đồ ăn)', username: 'kitchen_demo', password: '123456' },
  { label: 'Quầy bar (Đồ uống)', username: 'bar_demo', password: '123456' },
  { label: 'Thu ngân', username: 'cashier_demo', password: '123456' },
  { label: 'Quản lý nhà hàng', username: 'manager_demo', password: '123456' },
];

export function LoginPage() {
  const { user, login } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [apiCfg, setApiCfg] = useState(getApiConfig());
  const [backendStatus, setBackendStatus] = useState('checking'); // 'online' | 'offline' | 'mock' | 'checking'
  const [showServerConfig, setShowServerConfig] = useState(false);

  useEffect(() => {
    let active = true;
    async function probe() {
      if (apiCfg.mode === 'MOCK') {
        setBackendStatus('mock');
        return;
      }
      setBackendStatus('checking');
      try {
        await apiClient.checkHealth();
        if (active) setBackendStatus('online');
      } catch {
        if (active) setBackendStatus('offline');
      }
    }
    probe();
    return () => {
      active = false;
    };
  }, [apiCfg]);

  if (user) {
    return <Navigate to={ROLE_DEFAULT_ROUTES[user.role] || '/tables'} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!username.trim() || !password) {
      setErrorMsg('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.');
      return;
    }

    setSubmitting(true);
    try {
      const loggedInUser = await login(username.trim(), password);
      showToast(
        `Xin chào ${loggedInUser.full_name} (${ROLE_LABELS[loggedInUser.role]})`,
        'success'
      );
      navigate(ROLE_DEFAULT_ROUTES[loggedInUser.role] || '/tables', { replace: true });
    } catch (err) {
      setErrorMsg(err.message || 'Đăng nhập thất bại. Vui lòng thử lại.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApplyServer = (nextMode, nextUrl = apiCfg.baseUrl) => {
    const saved = saveApiConfig({ mode: nextMode, baseUrl: nextUrl });
    setApiCfg(saved);
    setErrorMsg('');
  };

  return (
    <div className="login-screen">
      <div className="login-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.9rem' }}>
          <div className="brand-icon" style={{ width: 46, height: 46 }}>
            <Beer size={26} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.25rem' }}>Nhà Hàng Bia Hơi Phố Cổ</h1>
            <div style={{ fontSize: '0.82rem', color: '#64748b' }}>
              Hệ thống quản lý phục vụ bàn • <span className="uc-tag">UC-01</span>
            </div>
          </div>
        </div>

        {/* Trạng thái kết nối Backend B1 */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0.5rem 0.7rem',
            borderRadius: 8,
            marginBottom: '0.9rem',
            fontSize: '0.8rem',
            background:
              backendStatus === 'online'
                ? '#ecfdf5'
                : backendStatus === 'offline'
                ? '#fef2f2'
                : '#eff6ff',
            border: `1px solid ${
              backendStatus === 'online'
                ? '#6ee7b7'
                : backendStatus === 'offline'
                ? '#fca5a5'
                : '#93c5fd'
            }`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {backendStatus === 'online' && <CheckCircle2 size={15} color="#059669" />}
            {backendStatus === 'offline' && <WifiOff size={15} color="#dc2626" />}
            {(backendStatus === 'mock' || backendStatus === 'checking') && (
              <Database size={15} color="#2563eb" />
            )}
            <span>
              {backendStatus === 'online' &&
                `Đã kết nối Backend B1 (${apiCfg.baseUrl || 'cùng origin'})`}
              {backendStatus === 'offline' &&
                `Chưa thấy Backend B1 tại ${apiCfg.baseUrl || 'cùng origin'}`}
              {backendStatus === 'mock' && 'Đang chạy chế độ MOCK DATA độc lập'}
              {backendStatus === 'checking' && 'Đang kiểm tra kết nối Backend B1...'}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{ padding: '0.18rem 0.5rem', fontSize: '0.74rem' }}
            onClick={() => setShowServerConfig((v) => !v)}
          >
            Cấu hình
          </button>
        </div>

        {showServerConfig && (
          <div
            style={{
              padding: '0.75rem',
              borderRadius: 8,
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              marginBottom: '0.9rem',
              fontSize: '0.82rem',
            }}
          >
            <div className="form-group" style={{ marginBottom: 8 }}>
              <label className="form-label">Địa chỉ Backend B1</label>
              <input
                type="text"
                className="input"
                value={apiCfg.baseUrl}
                onChange={(e) => setApiCfg({ ...apiCfg, baseUrl: e.target.value })}
                placeholder="http://localhost:8000"
              />
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className={`btn btn-sm ${apiCfg.mode === 'LIVE_API' ? 'btn-green' : 'btn-outline'}`}
                onClick={() => handleApplyServer('LIVE_API', apiCfg.baseUrl)}
              >
                Kết nối Live API (B1)
              </button>
              <button
                type="button"
                className={`btn btn-sm ${apiCfg.mode === 'MOCK' ? 'btn-blue' : 'btn-outline'}`}
                onClick={() => handleApplyServer('MOCK', apiCfg.baseUrl)}
              >
                Dùng MOCK DATA
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="alert alert-error" role="alert">
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>{errorMsg}</div>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="login-username">
              Tên đăng nhập
            </label>
            <input
              id="login-username"
              type="text"
              className="input"
              placeholder="Nhập tên đăng nhập (vd: waiter_demo)"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="login-password">
              Mật khẩu
            </label>
            <input
              id="login-password"
              type="password"
              className="input"
              placeholder="Nhập mật khẩu (mẫu: 123456)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', padding: '0.65rem' }}
            disabled={submitting}
          >
            <LogIn size={17} />
            <span>{submitting ? 'Đang xác thực...' : 'Đăng nhập hệ thống'}</span>
          </button>
        </form>

        <div
          style={{
            marginTop: '1.15rem',
            paddingTop: '0.9rem',
            borderTop: '1px solid #e2e8f0',
            fontSize: '0.79rem',
          }}
        >
          <div style={{ fontWeight: 700, color: '#475569', marginBottom: 4 }}>
            Điền nhanh tài khoản demo của B1 (mật khẩu chung <code>123456</code>):
          </div>
          <div className="quick-accounts">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.username}
                type="button"
                className="btn btn-outline btn-sm"
                style={{ justifyContent: 'flex-start' }}
                onClick={() => {
                  setUsername(acc.username);
                  setPassword(acc.password);
                  setErrorMsg('');
                }}
              >
                <span>
                  {acc.label} (<code>{acc.username}</code>)
                </span>
              </button>
            ))}
          </div>
          <div style={{ marginTop: 8, color: '#64748b', fontSize: '0.76rem' }}>
            Mẹo demo đa vai trò: Mở nhiều tab trình duyệt — mỗi tab lưu phiên riêng qua{' '}
            <code>sessionStorage</code> nên có thể chạy song song Phục vụ, Bếp, Quầy bar và Thu ngân.
          </div>
        </div>
      </div>
    </div>
  );
}
