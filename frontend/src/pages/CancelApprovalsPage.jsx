import { usePoll, useAction, occupiedOrders } from '../context/Operations.jsx';
import React, { useState } from 'react';
import { AlertCircle, ShieldAlert, Trash2 } from 'lucide-react';
import { ItemStatusBadge } from '../components/StatusBadge.jsx';
import {
  ITEM_STATUS,
  MENU_CATEGORY_LABELS,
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
  const { triggerRefresh } = useAuth();
  const { showToast } = useToast();

  const [items, setItems] = useState([]);
  const [pageError, setPageError] = useState('');
  const [selectedItem, setSelectedItem] = useState(null);
  const [reason, setReason] = useState('');
  const [modalError, setModalError] = useState('');

  const run = useAction();
  const loadCandidates = async (active) => {
    try {
      setPageError('');
      const orders = await occupiedOrders(active);
      const list = [];
      orders.forEach(({ table, order }) => {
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
      if (!active()) return;
      setSelectedItem(prev => prev && list.find(i => i.id === prev.id && i.table_code === prev.table_code && i.status === prev.status) || null);
      setItems(list);
    } catch (err) {
      if (active()) setPageError(err.message);
    }
  };
  usePoll(loadCandidates, null);

  const handleConfirmCancel = (e) => run(async () => {
    e.preventDefault();
    setModalError('');
    if (!reason.trim()) {
      setModalError('Bắt buộc nhập lý do hủy món.');
      return;
    }
    try {
      await apiClient.cancelOrderItem(selectedItem.id, reason.trim());
      setSelectedItem(null);
      setReason('');
      triggerRefresh();
      showToast(
        `Quản lý đã duyệt hủy món "${selectedItem.name}" của bàn ${selectedItem.table_code}.`,
        'success'
      );
    } catch (err) {
      setModalError(err.message);
    }
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">
            Hủy món ngoại lệ
          </h1>
          <p className="page-subtitle">Đây là các món đang làm hoặc đã xong. Khi phục vụ báo hủy, kiểm tra đúng bàn và nhập lý do để hủy trực tiếp.</p>
        </div>
      </div>

      {pageError && <div className="alert alert-error">{pageError}</div>}

      {items.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '2.5rem 1rem' }}>
          <ShieldAlert size={32} color="#94a3b8" />
          <p style={{ fontWeight: 600, margin: '0.6rem 0 0.2rem' }}>
            Hiện không có dòng món nào đang ở trạng thái Đang làm hoặc Đã xong.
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
                <Trash2 size={14} /> Duyệt hủy món này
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
                Duyệt hủy ngoại lệ · {selectedItem.name} (Bàn {selectedItem.table_code})
              </h3>
            </div>
            {modalError && (
              <div className="alert alert-error">
                <AlertCircle size={18} />
                <div>{modalError}</div>
              </div>
            )}
            <form onSubmit={handleConfirmCancel}>
              <p><ItemStatusBadge status={selectedItem.status} /> × {selectedItem.quantity} · Thao tác này hủy trực tiếp món trên đơn.</p>
              <div className="form-group">
                <label className="form-label">Lý do hủy món (bắt buộc) *</label>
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
