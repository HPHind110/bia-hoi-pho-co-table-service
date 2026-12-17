import React, { useCallback, useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import {
  MENU_CATEGORY,
  MENU_CATEGORY_LABELS,
  formatCurrency,
} from '../constants/domainConstants.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { apiClient } from '../services/apiClient.js';

export function MenuAvailabilityPage() {
  const { syncVersion, triggerRefresh } = useAuth();
  const { showToast } = useToast();

  const [menu, setMenu] = useState([]);
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const loadMenu = useCallback(async () => {
    try {
      setErrorMsg('');
      const list = await apiClient.listMenu();
      setMenu(list);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }, []);

  useEffect(() => {
    loadMenu();
  }, [loadMenu, syncVersion]);

  const handleToggle = async (item) => {
    try {
      const updated = await apiClient.setMenuAvailability(item.id, !item.is_available);
      await loadMenu();
      triggerRefresh();
      showToast(
        updated.is_available
          ? `Đã mở bán lại món "${updated.name}" (UC-11).`
          : `Đã đánh dấu "${updated.name}" Tạm hết — khóa gọi mới theo QT-10 (UC-11).`,
        updated.is_available ? 'success' : 'info'
      );
    } catch (err) {
      showToast(err.message, 'error');
      loadMenu();
    }
  };

  const filtered = menu.filter((m) => {
    if (categoryFilter !== 'ALL' && m.category !== categoryFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      if (!m.name.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">
            <span className="uc-tag">UC-11</span> Báo Tạm Hết / Mở Bán Món
          </h1>
          <p className="page-subtitle">
            PATCH <code>/api/menu/{'{id}'}/availability</code> • Quy tắc QT-10: Món tạm hết vẫn
            hiển thị để tra cứu nhưng bị khóa thêm vào đơn mới.
          </p>
        </div>
      </div>

      {errorMsg && <div className="alert alert-error">{errorMsg}</div>}

      <div className="card toolbar">
        <div className="filter-group">
          <button
            type="button"
            className={`btn btn-outline btn-sm ${categoryFilter === 'ALL' ? 'active' : ''}`}
            onClick={() => setCategoryFilter('ALL')}
          >
            Tất cả ({menu.length})
          </button>
          <button
            type="button"
            className={`btn btn-outline btn-sm ${
              categoryFilter === MENU_CATEGORY.DRINK ? 'active' : ''
            }`}
            onClick={() => setCategoryFilter(MENU_CATEGORY.DRINK)}
          >
            {MENU_CATEGORY_LABELS[MENU_CATEGORY.DRINK]}
          </button>
          <button
            type="button"
            className={`btn btn-outline btn-sm ${
              categoryFilter === MENU_CATEGORY.FOOD ? 'active' : ''
            }`}
            onClick={() => setCategoryFilter(MENU_CATEGORY.FOOD)}
          >
            {MENU_CATEGORY_LABELS[MENU_CATEGORY.FOOD]}
          </button>
        </div>

        <div style={{ position: 'relative', minWidth: 250 }}>
          <Search
            size={15}
            style={{ position: 'absolute', left: 10, top: 10, color: '#94a3b8' }}
          />
          <input
            type="text"
            className="input"
            style={{ paddingLeft: 32 }}
            placeholder="Tìm tên món..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      <div className="card" style={{ overflowX: 'auto' }}>
        <table className="data-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Tên món</th>
              <th>Nhóm chế biến</th>
              <th>Đơn giá</th>
              <th>Trạng thái hiện tại</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((item) => (
              <tr key={item.id}>
                <td>#{item.id}</td>
                <td>
                  <strong>{item.name}</strong>
                </td>
                <td>{MENU_CATEGORY_LABELS[item.category]}</td>
                <td>{formatCurrency(item.price)}</td>
                <td>
                  <span
                    className={`badge ${
                      item.is_available ? 'badge-available' : 'badge-item-cancelled'
                    }`}
                  >
                    {item.is_available ? 'Còn hàng' : 'Tạm hết'}
                  </span>
                </td>
                <td>
                  <button
                    type="button"
                    className={`btn btn-sm ${item.is_available ? 'btn-danger' : 'btn-green'}`}
                    onClick={() => handleToggle(item)}
                  >
                    {item.is_available ? 'Đánh dấu Tạm hết' : 'Mở bán lại'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
