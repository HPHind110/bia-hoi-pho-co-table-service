import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Beer, Check, ChefHat, Play, ToggleLeft } from 'lucide-react';
import { ItemStatusBadge } from '../components/StatusBadge.jsx';
import {
  ITEM_STATUS,
  MENU_CATEGORY,
  MENU_CATEGORY_LABELS,
  formatTime,
} from '../constants/domainConstants.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { apiClient } from '../services/apiClient.js';

export function KitchenBarPage() {
  const { user, syncVersion, triggerRefresh } = useAuth();
  const { showToast } = useToast();

  // Theo HuongDan_KetNoi_API.md mục 2: kitchen_demo mặc định FOOD, bar_demo mặc định DRINK
  const defaultCategory = user?.username?.toLowerCase().includes('bar')
    ? MENU_CATEGORY.DRINK
    : MENU_CATEGORY.FOOD;

  const [categoryFilter, setCategoryFilter] = useState(defaultCategory); // 'FOOD' | 'DRINK' | ''
  const [queueItems, setQueueItems] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');

  const loadQueue = useCallback(async () => {
    try {
      setErrorMsg('');
      const list = await apiClient.listKitchenItems(categoryFilter || null);
      setQueueItems(list);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }, [categoryFilter]);

  useEffect(() => {
    loadQueue();
    // Đồng bộ hàng đợi Bếp/Quầy mỗi 2 giây (HuongDan_KetNoi_API.md mục 7)
    const timer = setInterval(loadQueue, 2000);
    return () => clearInterval(timer);
  }, [loadQueue, syncVersion]);

  const handleAdvanceStatus = async (item, nextStatus) => {
    try {
      await apiClient.updateCookingStatus(item.id, nextStatus);
      await loadQueue();
      triggerRefresh();
      showToast(
        nextStatus === ITEM_STATUS.PREPARING
          ? `Bắt đầu làm "${item.name}" cho bàn ${item.table_code} (UC-09).`
          : `Đã xong "${item.name}" — chuyển sang Phục vụ bàn ${item.table_code} (UC-09).`,
        'success'
      );
    } catch (err) {
      showToast(err.message, 'error');
      loadQueue();
    }
  };

  const pendingList = queueItems.filter((i) => i.status === ITEM_STATUS.PENDING);
  const preparingList = queueItems.filter((i) => i.status === ITEM_STATUS.PREPARING);

  const renderTicket = (item) => (
    <div
      key={item.id}
      className="card"
      style={{
        borderLeft: `5px solid ${item.category === MENU_CATEGORY.DRINK ? '#d97706' : '#2563eb'}`,
        display: 'grid',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <span className="table-code">Bàn {item.table_code}</span>{' '}
          <span className="badge badge-cleaning">Lượt {item.batch_no}</span>
        </div>
        <ItemStatusBadge status={item.status} />
      </div>

      <div>
        <div style={{ fontSize: '1.02rem', fontWeight: 700 }}>
          {item.name} × {item.quantity}
        </div>
        <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: 2 }}>
          Nhóm: <strong>{MENU_CATEGORY_LABELS[item.category]}</strong> • Gọi lúc:{' '}
          <strong>{formatTime(item.created_at)}</strong>
        </div>
        {item.note && (
          <div
            style={{
              marginTop: 5,
              padding: '0.35rem 0.55rem',
              background: '#fef3c7',
              borderRadius: 6,
              fontSize: '0.82rem',
              color: '#92400e',
              fontWeight: 600,
            }}
          >
            Ghi chú: {item.note}
          </div>
        )}
      </div>

      <div>
        {item.status === ITEM_STATUS.PENDING ? (
          <button
            type="button"
            className="btn btn-blue"
            style={{ width: '100%' }}
            onClick={() => handleAdvanceStatus(item, ITEM_STATUS.PREPARING)}
          >
            <Play size={15} /> Bắt đầu làm (PREPARING)
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-green"
            style={{ width: '100%' }}
            onClick={() => handleAdvanceStatus(item, ITEM_STATUS.READY)}
          >
            <Check size={16} /> Đã xong (READY — Báo Phục vụ)
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">
            <span className="uc-tag">UC-09</span> Hàng Đợi Chế Biến Bếp & Quầy Bar
          </h1>
          <p className="page-subtitle">
            GET <code>/api/kitchen/items</code> • Tự động phân luồng FOOD (Bếp) / DRINK (Quầy bar)
            theo thứ tự thời gian gọi (tự làm mới mỗi 2 giây).
          </p>
        </div>
        <Link to="/menu-availability" className="btn btn-outline">
          <ToggleLeft size={16} /> Báo tạm hết / Mở bán món (UC-11)
        </Link>
      </div>

      {errorMsg && <div className="alert alert-error">{errorMsg}</div>}

      <div className="card toolbar">
        <div className="filter-group">
          <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>Phân luồng hiển thị (QT-04):</span>
          <button
            type="button"
            className={`btn btn-outline btn-sm ${
              categoryFilter === MENU_CATEGORY.FOOD ? 'active' : ''
            }`}
            onClick={() => setCategoryFilter(MENU_CATEGORY.FOOD)}
          >
            <ChefHat size={14} /> Bếp — Đồ ăn (FOOD)
          </button>
          <button
            type="button"
            className={`btn btn-outline btn-sm ${
              categoryFilter === MENU_CATEGORY.DRINK ? 'active' : ''
            }`}
            onClick={() => setCategoryFilter(MENU_CATEGORY.DRINK)}
          >
            <Beer size={14} /> Quầy bar — Đồ uống (DRINK)
          </button>
          <button
            type="button"
            className={`btn btn-outline btn-sm ${categoryFilter === '' ? 'active' : ''}`}
            onClick={() => setCategoryFilter('')}
          >
            Xem cả Bếp & Quầy ({queueItems.length})
          </button>
        </div>
      </div>

      <div className="split-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <div>
          <h2 className="zone-title">
            <span>1. Chờ Chế Biến (PENDING)</span>
            <span className="badge badge-item-pending">{pendingList.length} món</span>
          </h2>
          {pendingList.length === 0 ? (
            <div className="card" style={{ color: '#64748b', fontSize: '0.88rem' }}>
              Không có phiếu món nào đang chờ nhận làm.
            </div>
          ) : (
            <div style={{ display: 'grid', gap: '0.8rem' }}>{pendingList.map(renderTicket)}</div>
          )}
        </div>

        <div>
          <h2 className="zone-title">
            <span>2. Đang Chế Biến / Đang Rót (PREPARING)</span>
            <span className="badge badge-item-preparing">{preparingList.length} món</span>
          </h2>
          {preparingList.length === 0 ? (
            <div className="card" style={{ color: '#64748b', fontSize: '0.88rem' }}>
              Chưa có món nào đang trong quá trình làm.
            </div>
          ) : (
            <div style={{ display: 'grid', gap: '0.8rem' }}>{preparingList.map(renderTicket)}</div>
          )}
        </div>
      </div>
    </div>
  );
}
