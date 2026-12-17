import React, { useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Beer,
  Bell,
  ChefHat,
  ClipboardCheck,
  Database,
  LayoutGrid,
  LogOut,
  Receipt,
  RotateCcw,
  ShieldAlert,
  ToggleLeft,
  Users,
} from 'lucide-react';
import { getApiConfig, saveApiConfig } from '../config/apiConfig.js';
import {
  ITEM_STATUS,
  ROLES,
  ROLE_LABELS,
  TABLE_STATUS,
} from '../constants/domainConstants.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { apiClient } from '../services/apiClient.js';

export function AppShell({ children }) {
  const { user, logout, syncVersion, triggerRefresh } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [counts, setCounts] = useState({
    readyToServe: 0,
    cookingQueue: 0,
    waitingPayment: 0,
    cleaningTables: 0,
    cancelableExceptionItems: 0,
  });
  const [showApiModal, setShowApiModal] = useState(false);
  const [apiCfg, setApiCfg] = useState(getApiConfig());

  useEffect(() => {
    let active = true;

    async function loadBadges() {
      if (!user) return;
      const next = {
        readyToServe: 0,
        cookingQueue: 0,
        waitingPayment: 0,
        cleaningTables: 0,
        cancelableExceptionItems: 0,
      };
      try {
        if ([ROLES.WAITER, ROLES.CASHIER, ROLES.MANAGER].includes(user.role)) {
          const tables = await apiClient.listTables();
          next.waitingPayment = tables.filter(
            (t) => t.status === TABLE_STATUS.WAITING_PAYMENT
          ).length;
          next.cleaningTables = tables.filter((t) => t.status === TABLE_STATUS.CLEANING).length;

          // Tra cứu món READY (cho WAITER) hoặc PREPARING/READY (cho MANAGER) từ các bàn đang OCCUPIED đúng API Contract mục 5
          const occupiedWithOrder = tables.filter(
            (t) => t.status === TABLE_STATUS.OCCUPIED && t.active_order_id
          );
          if (occupiedWithOrder.length > 0 && [ROLES.WAITER, ROLES.MANAGER].includes(user.role)) {
            const orders = await Promise.all(
              occupiedWithOrder.map((t) => apiClient.getOrder(t.active_order_id).catch(() => null))
            );
            orders.filter(Boolean).forEach((ord) => {
              (ord.items || []).forEach((it) => {
                if (it.status === ITEM_STATUS.READY) next.readyToServe += 1;
                if ([ITEM_STATUS.PREPARING, ITEM_STATUS.READY].includes(it.status)) {
                  next.cancelableExceptionItems += 1;
                }
              });
            });
          }
        }
        if (user.role === ROLES.KITCHEN) {
          const defaultCat = user.username.toLowerCase().includes('bar') ? 'DRINK' : 'FOOD';
          const queue = await apiClient.listKitchenItems(defaultCat);
          next.cookingQueue = queue.length;
        }
        if (active) setCounts(next);
      } catch {
        // Bỏ qua lỗi badge nền
      }
    }

    loadBadges();
    // Polling nhẹ 3 giây cho badge điều hướng (cùng chuẩn NFR-02)
    const timer = setInterval(loadBadges, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [user, syncVersion]);

  const handleLogout = async () => {
    await logout();
    showToast('Đã đăng xuất khỏi hệ thống (UC-02).', 'info');
    navigate('/login', { replace: true });
  };

  const handleSaveApiConfig = (e) => {
    e.preventDefault();
    const saved = saveApiConfig(apiCfg);
    setApiCfg(saved);
    setShowApiModal(false);
    triggerRefresh();
    showToast(
      saved.mode === 'LIVE_API'
        ? `Đã kết nối Live API Backend B1: ${saved.baseUrl || window.location.origin}`
        : 'Đã chuyển sang chế độ MOCK DATA (độc lập, đồng bộ đa tab).',
      'success'
    );
  };

  const handleResetDemo = async () => {
    await apiClient.resetDemoData();
    triggerRefresh();
    showToast('Đã khôi phục dữ liệu mẫu Mock về trạng thái ban đầu (25 bàn Trống).', 'info');
  };

  if (!user) return children;

  return (
    <div className="app-shell">
      <header className="topbar no-print">
        <div className="brand">
          <div className="brand-icon">
            <Beer size={22} />
          </div>
          <div>
            <div className="brand-title">Bia Hơi Phố Cổ</div>
            <div className="brand-sub">Quản lý phục vụ bàn • 25 Bàn (Tầng 1 & Tầng 2)</div>
          </div>
        </div>

        <nav className="nav-links" aria-label="Điều hướng theo vai trò">
          {[ROLES.WAITER, ROLES.CASHIER, ROLES.MANAGER].includes(user.role) && (
            <NavLink
              to="/tables"
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
            >
              <LayoutGrid size={16} />
              <span>Sơ đồ bàn</span>
              {user.role === ROLES.WAITER && counts.cleaningTables > 0 && (
                <span className="nav-badge" title="Bàn đang chờ dọn (UC-14)">
                  {counts.cleaningTables}
                </span>
              )}
            </NavLink>
          )}

          {user.role === ROLES.WAITER && (
            <NavLink
              to="/ready-items"
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
            >
              <Bell size={16} />
              <span>Món xong chờ bưng</span>
              {counts.readyToServe > 0 && (
                <span className="nav-badge">{counts.readyToServe}</span>
              )}
            </NavLink>
          )}

          {user.role === ROLES.KITCHEN && (
            <NavLink
              to="/kitchen-bar"
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
            >
              <ChefHat size={16} />
              <span>Hàng đợi Bếp/Quầy</span>
              {counts.cookingQueue > 0 && (
                <span className="nav-badge">{counts.cookingQueue}</span>
              )}
            </NavLink>
          )}

          {[ROLES.KITCHEN, ROLES.MANAGER].includes(user.role) && (
            <NavLink
              to="/menu-availability"
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
            >
              <ToggleLeft size={16} />
              <span>Báo hết / Mở bán</span>
            </NavLink>
          )}

          {user.role === ROLES.CASHIER && (
            <NavLink
              to="/billing"
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
            >
              <Receipt size={16} />
              <span>Hóa đơn & Thanh toán</span>
              {counts.waitingPayment > 0 && (
                <span className="nav-badge">{counts.waitingPayment}</span>
              )}
            </NavLink>
          )}

          {user.role === ROLES.MANAGER && (
            <>
              <NavLink
                to="/cancel-approvals"
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              >
                <ShieldAlert size={16} />
                <span>Hủy món ngoại lệ</span>
                {counts.cancelableExceptionItems > 0 && (
                  <span className="nav-badge">{counts.cancelableExceptionItems}</span>
                )}
              </NavLink>
              <NavLink
                to="/accounts"
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              >
                <Users size={16} />
                <span>Tài khoản & Phân quyền</span>
              </NavLink>
            </>
          )}
        </nav>

        <div className="topbar-right">
          <button
            type="button"
            className={`mode-pill ${apiCfg.mode === 'LIVE_API' ? 'live' : ''}`}
            onClick={() => setShowApiModal(true)}
            title="Cấu hình địa chỉ Backend B1 hoặc chuyển chế độ Mock Data"
          >
            <Database size={13} />
            <span>{apiCfg.mode === 'LIVE_API' ? 'LIVE API (B1)' : 'MOCK DATA'}</span>
          </button>

          <div className="user-chip">
            <span className="user-chip-name">{user.full_name}</span>
            <span className="user-chip-role">{ROLE_LABELS[user.role]}</span>
          </div>

          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={handleLogout}
            title="UC-02: Đăng xuất hệ thống"
          >
            <LogOut size={15} />
            <span>Đăng xuất</span>
          </button>
        </div>
      </header>

      <main className="main-container">{children}</main>

      {showApiModal && (
        <div className="modal-backdrop" onClick={() => setShowApiModal(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Cấu Hình Kết Nối Backend B1 (API_Contract)</h3>
            </div>
            <form onSubmit={handleSaveApiConfig}>
              <div className="form-group">
                <label className="form-label">Chế độ nguồn dữ liệu</label>
                <select
                  className="select"
                  value={apiCfg.mode}
                  onChange={(e) => setApiCfg({ ...apiCfg, mode: e.target.value })}
                >
                  <option value="LIVE_API">
                    LIVE REST API — Kết nối máy chủ FastAPI của B1 (khuyên dùng)
                  </option>
                  <option value="MOCK">
                    MOCK DATA — Dữ liệu mẫu độc lập trên trình duyệt (khi chưa bật B1)
                  </option>
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">
                  Base URL máy chủ B1 (để trống nếu phục vụ cùng origin qua FRONTEND_DIR)
                </label>
                <input
                  type="text"
                  className="input"
                  value={apiCfg.baseUrl}
                  onChange={(e) => setApiCfg({ ...apiCfg, baseUrl: e.target.value })}
                  placeholder="http://localhost:8000"
                />
              </div>

              {apiCfg.mode === 'MOCK' && (
                <div className="alert alert-info">
                  <div>
                    Đang dùng <strong>MOCK DATA</strong> (khớp 22 endpoint của B1).
                    <div style={{ marginTop: 8 }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={handleResetDemo}
                      >
                        <RotateCcw size={14} /> Khôi phục dữ liệu mẫu Mock
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setShowApiModal(false)}
                >
                  Đóng
                </button>
                <button type="submit" className="btn btn-primary">
                  <ClipboardCheck size={16} /> Lưu cấu hình
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
