import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, ShieldAlert, Trash2 } from 'lucide-react';
import { ItemStatusBadge } from '../components/StatusBadge.jsx';
import {
  ITEM_STATUS,
  MENU_CATEGORY_LABELS,
  TABLE_STATUS,
  formatCurrency,
  formatTime,
} from '../constants/domainConstants.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { apiClient } from '../services/apiClient.js';

/**
 * UC-08 (Luồng phụ 3a – API_Contract mục 9):
 * Duyệt hủy ngoại lệ do MANAGER trực tiếp gọi POST /api/order-items/{id}/cancel kèm lý do không rỗng.
 * Màn hình này tổng hợp mọi dòng món đang PREPARING hoặc READY từ các bàn OCCUPIED để Quản lý xử lý nhanh.
 */
export function CancelApprovalsPage() {
  const { syncVersion, triggerRefresh } = useAuth();
  const { showToast } = useToast();

  const [items, setItems] = useState([]);
  const [pageError, setPageError] = useState('');
  const [selectedItem, setSelectedItem] = useState(null);
  const [reason, setReason] = useState('');
  const [modalError, setModalError] = useState('');

  const loadCandidates = useCallback(async () => {
    try {
      setPageError('');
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
      const list = [];
      orders.filter(Boolean).forEach(({ table, order }) => {
        (order.items || [])
          .filter((it) => [ITEM_STATUS.PREPARING, ITEM_STATUS.READY].includes(it.status))
          .forEach((it) => {
            list.push({
              ...it,
              table_code: table.code,
              area_name: table.area_name,
            });
          });
      });
      setItems(list);
    } catch (err) {
      setPageError(err.message);
    }
  }, []);

  useEffect(() => {
    loadCandidates();
    const timer = setInterval(loadCandidates, 2000);
    return () => clearInterval(timer);
  }, [loadCandidates, syncVersion]);

  const handleConfirmCancel = async (e) => {
    e.preventDefault();
    setModalError('');
    if (!reason.trim()) {
      setModalError('Bắt buộc nhập lý do hủy món theo quy tắc QT-03.');
      return;
    }
    try {
      await apiClient.cancelOrderItem(selectedItem.id, reason.trim());
      setSelectedItem(null);
      setReason('');
      await loadCandidates();
      triggerRefresh();
      showToast(
        `Quản lý đã duyệt hủy món "${selectedItem.name}" của bàn ${selectedItem.table_code} (UC-08 – 3a).`,
        'success'
      );
    } catch (err) {
      setModalError(err.message);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">
            <span className="uc-tag">UC-08 (3a)</span> Quản Lý Hủy Món Ngoại Lệ (Đang Làm / Đã Xong)
          </h1>
          <p className="page-subtitle">
            POST <code>/api/order-items/{'{id}'}/cancel</code> • Quy tắc QT-03: Món đã chuyển sang
            Đang làm hoặc Đã xong chỉ có Quản lý mới được duyệt hủy kèm lý do bắt buộc.
          </p>
        </div>
      </div>

      {pageError && <div className="alert alert-error">{pageError}</div>}

      {items.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '2.5rem 1rem' }}>
          <ShieldAlert size={32} color="#94a3b8" />
          <p style={{ fontWeight: 600, margin: '0.6rem 0 0.2rem' }}>
            Hiện không có dòng món nào đang ở trạng thái Đang làm (PREPARING) hoặc Đã xong (READY).
          </p>
          <p style={{ color: '#64748b', fontSize: '0.85rem', margin: 0 }}>
            Mọi món đang chế biến hoặc chờ bưng của các bàn đang mở sẽ hiển thị tự động tại đây.
          </p>
        </div>
      ) : (
        <div className="tables-grid">
          {items.map((item) => (
            <div key={item.id} className="card" style={{ borderLeft: '5px solid #dc2626', display: 'grid', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span className="table-code">Bàn {item.table_code}</span>
                <ItemStatusBadge status={item.status} />
              </div>

              <div>
                <div style={{ fontWeight: 700 }}>
                  {item.name} × {item.quantity} ({formatCurrency(item.quantity * item.unit_price)})
                </div>
                <div style={{ fontSize: '0.79rem', color: '#64748b' }}>
                  Đơn #{item.order_id} • Lượt {item.batch_no} • {MENU_CATEGORY_LABELS[item.category]} •{' '}
                  {formatTime(item.created_at)}
                </div>
              </div>

              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => {
                  setSelectedItem(item);
                  setReason('');
                  setModalError('');
                }}
              >
                <Trash2 size={14} /> Duyệt hủy món này (QT-03)
              </button>
            </div>
          ))}
        </div>
      )}

      {selectedItem && (
        <div className="modal-backdrop" onClick={() => setSelectedItem(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
                Duyệt Hủy Ngoại Lệ: {selectedItem.name} (Bàn {selectedItem.table_code})
              </h3>
            </div>
            {modalError && (
              <div className="alert alert-error">
                <AlertCircle size={18} />
                <div>{modalError}</div>
              </div>
            )}
            <form onSubmit={handleConfirmCancel}>
              <div className="form-group">
                <label className="form-label">Lý do hủy món (bắt buộc theo QT-03) *</label>
                <input
                  type="text"
                  className="input"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Ví dụ: Khách báo chờ quá lâu xin hủy / Món bị đổ vỡ..."
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setSelectedItem(null)}
                >
                  Đóng
                </button>
                <button type="submit" className="btn btn-danger">
                  Xác nhận Quản lý duyệt hủy
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
