import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCircle2 } from 'lucide-react';
import {
  ITEM_STATUS,
  MENU_CATEGORY_LABELS,
  TABLE_STATUS,
  formatTime,
} from '../constants/domainConstants.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { apiClient } from '../services/apiClient.js';

/**
 * UC-10: Danh sách món đã xong (READY) chờ Phục vụ mang ra bàn.
 * Theo API_Contract mục 5 & HuongDan_KetNoi_API mục 6:
 * Món READY không nằm trong /api/kitchen/items -> Phục vụ tổng hợp từ các bàn OCCUPIED qua GET /api/orders/{id}.
 */
export function ReadyItemsPage() {
  const { syncVersion, triggerRefresh } = useAuth();
  const { showToast } = useToast();

  const [readyItems, setReadyItems] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');

  const loadReady = useCallback(async () => {
    try {
      setErrorMsg('');
      const tables = await apiClient.listTables({ status: TABLE_STATUS.OCCUPIED });
      const withOrders = tables.filter((t) => t.active_order_id);
      const orders = await Promise.all(
        withOrders.map((t) =>
          apiClient
            .getOrder(t.active_order_id)
            .then((ord) => ({ table: t, order: ord }))
            .catch(() => null)
        )
      );
      const collected = [];
      orders.filter(Boolean).forEach(({ table, order }) => {
        (order.items || [])
          .filter((it) => it.status === ITEM_STATUS.READY)
          .forEach((it) => {
            collected.push({
              ...it,
              table_code: table.code,
              area_name: table.area_name,
            });
          });
      });
      collected.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
      setReadyItems(collected);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }, []);

  useEffect(() => {
    loadReady();
    const timer = setInterval(loadReady, 2000);
    return () => clearInterval(timer);
  }, [loadReady, syncVersion]);

  const handleConfirmServed = async (item) => {
    try {
      await apiClient.serveItem(item.id);
      triggerRefresh();
      await loadReady();
      showToast(
        `Đã xác nhận mang "${item.name}" ra bàn ${item.table_code} (UC-10).`,
        'success'
      );
    } catch (err) {
      showToast(err.message, 'error');
      loadReady();
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">
            <span className="uc-tag">UC-10</span> Món Đã Xong Chờ Mang Ra Bàn
          </h1>
          <p className="page-subtitle">
            Tự động tổng hợp mọi món trạng thái <strong>READY</strong> từ các bàn đang phục vụ
            (đồng bộ mỗi 2 giây).
          </p>
        </div>
      </div>

      {errorMsg && <div className="alert alert-error">{errorMsg}</div>}

      {readyItems.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '2.5rem 1rem' }}>
          <Bell size={32} color="#94a3b8" />
          <p style={{ fontWeight: 600, margin: '0.6rem 0 0.25rem' }}>
            Hiện không có món nào đang chờ bưng ra bàn.
          </p>
          <p style={{ color: '#64748b', fontSize: '0.86rem', margin: 0 }}>
            Khi Bếp hoặc Quầy bar bấm &ldquo;Đã xong (READY)&rdquo; ở UC-09, món sẽ tự động hiển thị tại đây.
          </p>
        </div>
      ) : (
        <div className="tables-grid">
          {readyItems.map((item) => (
            <div
              key={item.id}
              className="card"
              style={{ borderLeft: '5px solid #059669', display: 'grid', gap: 8 }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span className="table-code">Bàn {item.table_code}</span>
                <span className="badge badge-item-ready">Đã xong</span>
              </div>

              <div>
                <div style={{ fontWeight: 700, fontSize: '0.98rem' }}>
                  {item.name} × {item.quantity}
                </div>
                <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                  {MENU_CATEGORY_LABELS[item.category]} • Lượt {item.batch_no} • Gọi lúc{' '}
                  {formatTime(item.created_at)}
                </div>
                {item.note && (
                  <div style={{ fontSize: '0.8rem', color: '#1d4ed8', marginTop: 3 }}>
                    Ghi chú: {item.note}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-green btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => handleConfirmServed(item)}
                >
                  <CheckCircle2 size={15} /> Xác nhận Đã phục vụ
                </button>
                <Link to={`/orders/${item.order_id}`} className="btn btn-outline btn-sm">
                  Xem đơn
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
