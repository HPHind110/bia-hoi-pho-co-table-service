import { usePoll, useAction } from '../context/Operations.jsx';
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRightLeft,
  CheckCircle2,
  Eye,
  GitMerge,
  PlusCircle,
  Receipt,
  Search,
  Sparkles,
  Users,
} from 'lucide-react';
import { InvoicePrintModal } from '../components/InvoicePrintModal.jsx';
import { ItemStatusBadge, TableStatusBadge } from '../components/StatusBadge.jsx';
import {
  AREAS,
  ROLES,
  TABLE_STATUS,
  TABLE_STATUS_LABELS,
  formatCurrency,
  formatTime,
} from '../constants/domainConstants.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { apiClient } from '../services/apiClient.js';

export function FloorMapPage() {
  const { user, triggerRefresh } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [allTables, setAllTables] = useState([]);
  const [areaFilter, setAreaFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Modal Mở bàn (UC-05)
  const [openModalTable, setOpenModalTable] = useState(null);
  const [guestCount, setGuestCount] = useState('4');
  const [openNote, setOpenNote] = useState('');
  const [openError, setOpenError] = useState('');

  // Modal Chuyển bàn / Gộp bàn (UC-06)
  const [transferModal, setTransferModal] = useState(null); // { mode: 'TRANSFER' | 'MERGE', sourceTable }
  const [targetTableId, setTargetTableId] = useState('');
  const [transferError, setTransferError] = useState('');

  // Modal Xem nhanh đơn (UC-04 3a) hoặc xem hóa đơn (MANAGER)
  const [previewOrderData, setPreviewOrderData] = useState(null);
  const [previewInvoiceData, setPreviewInvoiceData] = useState(null);

  const run = useAction();
  const loadTables = async (active) => {
    try {
      setErrorMsg('');
      const list = await apiClient.listTables();
      if (!active()) return;
      setAllTables(list);
      setTransferModal(prev => {
        if (!prev) return prev;
        const source = list.find(t => t.id === prev.sourceTable.id);
        return source?.status === TABLE_STATUS.OCCUPIED &&
          source.active_order_id === prev.sourceTable.active_order_id ? prev : null;
      });
      setOpenModalTable(prev => prev && list.find(t => t.id === prev.id && t.status === TABLE_STATUS.AVAILABLE) || null);
      setPreviewInvoiceData(prev => prev && list.some(t => t.id === prev.table.id &&
        t.invoice_id === prev.invoice.id) ? prev : null);
      setPreviewOrderData(prev => prev && list.some(t => t.id === prev.table.id &&
        t.active_order_id === prev.order.id) ? prev : null);
    } catch (err) {
      if (active()) setErrorMsg(err.message);
    }
  };
  usePoll(loadTables, null);

  const filteredTables = allTables.filter((t) => {
    if (areaFilter !== 'ALL' && t.area_name !== areaFilter) return false;
    if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      if (!t.code.toLowerCase().includes(q) && !t.area_name.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const stats = {
    ALL: allTables.length,
    [TABLE_STATUS.AVAILABLE]: allTables.filter((t) => t.status === TABLE_STATUS.AVAILABLE).length,
    [TABLE_STATUS.OCCUPIED]: allTables.filter((t) => t.status === TABLE_STATUS.OCCUPIED).length,
    [TABLE_STATUS.WAITING_PAYMENT]: allTables.filter(
      (t) => t.status === TABLE_STATUS.WAITING_PAYMENT
    ).length,
    [TABLE_STATUS.CLEANING]: allTables.filter((t) => t.status === TABLE_STATUS.CLEANING).length,
  };

  // UC-05: Mở bàn tiếp nhận khách
  const startOpenTable = (table) => {
    setOpenModalTable(table);
    setGuestCount(String(Math.min(4, table.capacity)));
    setOpenNote('');
    setOpenError('');
  };

  const handleOpenTableSubmit = (e) => run(async () => {
    e.preventDefault();
    setOpenError('');
    const parsedGuest = Number(guestCount);
    if (!Number.isInteger(parsedGuest) || parsedGuest <= 0) {
      setOpenError('Số lượng khách phải là số nguyên dương lớn hơn 0.');
      return;
    }
    try {
      const res = await apiClient.openTable(openModalTable.id, {
        guest_count: parsedGuest,
        note: openNote,
      });
      const openedCode = openModalTable.code;
      setOpenModalTable(null);
      triggerRefresh();
      showToast(`Đã mở bàn ${openedCode} (Đơn #${res.order_id}).`, 'success');
      navigate(`/orders/${res.order_id}`);
    } catch (err) {
      setOpenError(err.message);
      if (err.status === 409) triggerRefresh();
    }
  });

  // UC-06: Chuyển bàn & Gộp bàn
  const startTransferModal = (mode, sourceTable) => {
    setTransferModal({ mode, sourceTable });
    setTargetTableId('');
    setTransferError('');
  };

  const handleTransferSubmit = (e) => run(async () => {
    e.preventDefault();
    setTransferError('');
    if (!targetTableId) {
      setTransferError('Vui lòng chọn bàn đích trước khi xác nhận.');
      return;
    }
    try {
      const targetIdNum = Number(targetTableId);
      const targetTbl = allTables.find((t) => t.id === targetIdNum);
      if (!candidateTargetTables.some(t => t.id === targetIdNum)) {
        setTransferError('Bàn đích đã thay đổi. Vui lòng chọn lại.');
        setTargetTableId('');
        return;
      }
      if (transferModal.mode === 'TRANSFER') {
        await apiClient.transferTable({
          from_table_id: transferModal.sourceTable.id,
          to_table_id: targetIdNum,
        });
        showToast(
          `Đã chuyển đơn từ ${transferModal.sourceTable.code} sang ${targetTbl?.code || targetIdNum}.`,
          'success'
        );
      } else {
        await apiClient.mergeTables({
          source_table_id: transferModal.sourceTable.id,
          target_table_id: targetIdNum,
        });
        showToast(
          `Đã gộp toàn bộ món từ ${transferModal.sourceTable.code} sang ${targetTbl?.code || targetIdNum}.`,
          'success'
        );
      }
      setTransferModal(null);
      triggerRefresh();
    } catch (err) {
      setTransferError(err.message);
      if (err.status === 409) triggerRefresh();
    }
  });

  // UC-14: Xác nhận dọn bàn
  const handleConfirmClean = (table) => run(async () => {
    try {
      await apiClient.cleanTable(table.id);
      triggerRefresh();
      showToast(`Bàn ${table.code} đã dọn xong và trở về trạng thái Trống.`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
      if (err.status === 409) triggerRefresh();
    }
  });

  // UC-04 (3a): Xem nhanh chi tiết đơn
  const handleQuickPreview = (table) => run(async () => {
    if (!table.active_order_id) return;
    try {
      const order = await apiClient.getOrder(table.active_order_id);
      setPreviewOrderData({ table, order });
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // MANAGER xem hóa đơn (API_Contract mục 3: GET /api/invoices/{id})
  const handleViewInvoice = (table) => run(async () => {
    if (!table.invoice_id) return;
    try {
      const invoice = await apiClient.getInvoice(table.invoice_id);
      setPreviewInvoiceData({ table, invoice });
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  const renderTableCard = (table) => (
    <div key={table.id} className={`table-card status-${table.status}`}>
      <div>
        <div className="table-card-top">
          <span className="table-code">{table.code}</span>
          <TableStatusBadge status={table.status} />
        </div>

        <div className="table-meta" style={{ marginTop: 6 }}>
          <div>
            <Users size={13} style={{ verticalAlign: 'middle' }} /> Sức chứa:{' '}
            <strong>{table.capacity} khách</strong> • {table.area_name}
          </div>

          {table.active_order_id ? (
            <>
              <div>
                Đơn hiện tại: <strong>#{table.active_order_id}</strong> • Mở lúc{' '}
                <strong>{formatTime(table.opened_at)}</strong>
              </div>
              {table.invoice_id && (
                <div style={{ color: '#92400e', fontWeight: 600 }}>
                  Đã lập hóa đơn #{table.invoice_id} (Chờ thu tiền)
                </div>
              )}
            </>
          ) : (
            <div>
              {table.status === TABLE_STATUS.CLEANING
                ? 'Khách đã thanh toán — chờ Phục vụ thu dọn.'
                : 'Sẵn sàng tiếp nhận khách mới.'}
            </div>
          )}
        </div>
      </div>

      <div className="table-actions">
        {/* UC-05: Mở bàn (WAITER trên bàn AVAILABLE) */}
        {table.status === TABLE_STATUS.AVAILABLE && user.role === ROLES.WAITER && (
          <button
            type="button"
            className="btn btn-green btn-sm"
            style={{ flex: 1 }}
            onClick={() => startOpenTable(table)}
          >
            <PlusCircle size={14} /> Mở bàn
          </button>
        )}

        {/* Khi bàn OCCUPIED hoặc WAITING_PAYMENT */}
        {table.active_order_id && (
          <>
            {[ROLES.WAITER, ROLES.MANAGER].includes(user.role) && (
              <button
                type="button"
                className="btn btn-blue btn-sm"
                style={{ flex: 1 }}
                onClick={() => navigate(`/orders/${table.active_order_id}`)}
              >
                {user.role === ROLES.WAITER ? 'Gọi món / Chi tiết' : 'Xem đơn / Duyệt hủy'}
              </button>
            )}

            {user.role === ROLES.CASHIER && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ flex: 1 }}
                onClick={() => navigate(`/billing?tableId=${table.id}`)}
              >
                <Receipt size={14} />{' '}
                {table.status === TABLE_STATUS.WAITING_PAYMENT ? 'Thu tiền' : 'Lập HĐ'}
              </button>
            )}

            {user.role === ROLES.MANAGER && table.invoice_id && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                title="Xem hóa đơn đã lập"
                onClick={() => handleViewInvoice(table)}
              >
                <Receipt size={14} />
              </button>
            )}

            <button
              type="button"
              className="btn btn-outline btn-sm"
              title="Xem nhanh danh sách món hiện tại"
              onClick={() => handleQuickPreview(table)}
            >
              <Eye size={14} />
            </button>
          </>
        )}

        {/* UC-06: Chuyển bàn & Gộp bàn (WAITER & CASHIER trên bàn OCCUPIED) */}
        {table.status === TABLE_STATUS.OCCUPIED &&
          [ROLES.WAITER, ROLES.CASHIER].includes(user.role) && (
            <>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                title="Chuyển sang bàn trống"
                onClick={() => startTransferModal('TRANSFER', table)}
              >
                <ArrowRightLeft size={13} /> Chuyển
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                title="Gộp vào bàn đang phục vụ khác"
                onClick={() => startTransferModal('MERGE', table)}
              >
                <GitMerge size={13} /> Gộp
              </button>
            </>
          )}

        {/* UC-14: Xác nhận dọn bàn (WAITER trên bàn CLEANING) */}
        {table.status === TABLE_STATUS.CLEANING && user.role === ROLES.WAITER && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            style={{ flex: 1 }}
            onClick={() => handleConfirmClean(table)}
          >
            <Sparkles size={14} /> Xác nhận đã dọn
          </button>
        )}
      </div>
    </div>
  );

  const areasToRender = areaFilter === 'ALL' ? AREAS : [areaFilter];

  const candidateTargetTables = transferModal
    ? allTables.filter((t) => {
        if (t.id === transferModal.sourceTable.id) return false;
        return transferModal.mode === 'TRANSFER'
          ? t.status === TABLE_STATUS.AVAILABLE
          : t.status === TABLE_STATUS.OCCUPIED;
      })
    : [];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">

            Sơ đồ 25 bàn
          </h1>
          <p className="page-subtitle">Chọn tầng và trạng thái để tìm bàn. Mở bàn khi khách đến, xác nhận dọn khi khách rời đi.</p>
        </div>
      </div>

      {errorMsg && <div className="alert alert-error">{errorMsg}</div>}

      <div className="stats-row">
        {['ALL', ...Object.values(TABLE_STATUS)].map(st => (
          <button type="button" key={st} aria-pressed={statusFilter === st}
            className={`stat-card ${statusFilter === st ? 'selected' : ''}`}
            onClick={() => setStatusFilter(st)}>
            <span className="stat-label">{st === 'ALL' ? 'Tất cả' : TABLE_STATUS_LABELS[st]}</span>
            <span className="stat-value">{stats[st]}</span>
          </button>
        ))}
      </div>

      <div className="card toolbar">
        <div className="filter-group">
          <span style={{ fontSize: '0.84rem', fontWeight: 600, color: '#475569' }}>Khu vực:</span>
          <button
            type="button"
            className={`btn btn-outline btn-sm ${areaFilter === 'ALL' ? 'active' : ''}`}
            onClick={() => setAreaFilter('ALL')}
          >
            Tất cả (25)
          </button>
          {AREAS.map((area) => (
            <button
              key={area}
              type="button"
              className={`btn btn-outline btn-sm ${areaFilter === area ? 'active' : ''}`}
              onClick={() => setAreaFilter(area)}
            >
              {area} ({allTables.filter((t) => t.area_name === area).length})
            </button>
          ))}
        </div>

        <div className="filter-group" style={{ minWidth: 250 }}>
          <div style={{ position: 'relative', width: '100%' }}>
            <Search
              size={15}
              style={{ position: 'absolute', left: 10, top: 10, color: '#94a3b8' }}
            />
            <input
              type="text"
              className="input"
              style={{ paddingLeft: 32 }}
              placeholder="Tìm mã bàn (vd: T1-01, T2-05)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>
      </div>

      {filteredTables.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '2.5rem 1rem' }}>
          <p style={{ margin: '0 0 0.75rem', fontWeight: 600 }}>
            Không có bàn nào khớp với điều kiện lọc hiện tại.
          </p>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => {
              setAreaFilter('ALL');
              setStatusFilter('ALL');
              setSearchQuery('');
            }}
          >
            Xóa bộ lọc để xem toàn bộ 25 bàn
          </button>
        </div>
      ) : (
        areasToRender.map((area) => {
          const tablesInArea = filteredTables.filter((t) => t.area_name === area);
          if (tablesInArea.length === 0) return null;
          return (
            <section key={area} className="zone-section">
              <h2 className="zone-title">
                <span>
                  {area === 'Tầng 1' ? 'Tầng 1 – Sảnh chính' : 'Tầng 2 – Khu phòng/sân'}
                </span>
                <span className="badge badge-cleaning">{tablesInArea.length} bàn</span>
              </h2>
              <div className="tables-grid">{tablesInArea.map(renderTableCard)}</div>
            </section>
          );
        })
      )}

      {/* Modal UC-05: Mở bàn */}
      {openModalTable && (
        <div className="modal-backdrop" onClick={() => setOpenModalTable(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Mở Bàn {openModalTable.code}</h3>
            </div>
            {openError && (
              <div className="alert alert-error">
                <AlertCircle size={18} />
                <div>{openError}</div>
              </div>
            )}
            <form onSubmit={handleOpenTableSubmit}>
              <div className="form-group">
                <label className="form-label">
                  Số lượng khách (Sức chứa bàn: {openModalTable.capacity} người) *
                </label>
                <input
                  type="number"
                  className="input"
                  value={guestCount}
                  onChange={(e) => setGuestCount(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Ghi chú (tùy chọn)</label>
                <input
                  type="text"
                  className="input"
                  value={openNote}
                  onChange={(e) => setOpenNote(e.target.value)}
                  placeholder="Ví dụ: Khách nhóm công ty..."
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setOpenModalTable(null)}
                >
                  Hủy
                </button>
                <button type="submit" className="btn btn-green">
                  <CheckCircle2 size={16} /> Xác nhận Mở bàn
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal UC-06: Chuyển bàn / Gộp bàn */}
      {transferModal && (
        <div className="modal-backdrop" onClick={() => setTransferModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
                {transferModal.mode === 'TRANSFER'
                  ? `Chuyển Bàn Từ ${transferModal.sourceTable.code} Sang Bàn Trống`
                  : `Gộp Bàn ${transferModal.sourceTable.code} Vào Bàn Đang Phục Vụ`}
              </h3>
            </div>
            {transferError && (
              <div className="alert alert-error">
                <AlertCircle size={18} />
                <div>{transferError}</div>
              </div>
            )}
            <form onSubmit={handleTransferSubmit}>
              <div className="alert alert-info">
                {transferModal.mode === 'TRANSFER' ? (
                  <div>
                    <strong>Lưu ý</strong> Chuyển đơn hàng từ{' '}
                    <strong>{transferModal.sourceTable.code}</strong> sang bàn đích đang{' '}
                    <strong>Trống</strong>; bàn nguồn trở về Trống.
                  </div>
                ) : (
                  <div>
                    <strong>Lưu ý</strong> Chuyển toàn bộ dòng món và cộng số khách từ{' '}
                    <strong>{transferModal.sourceTable.code}</strong> sang đơn của bàn đích đang{' '}
                    <strong>Đang phục vụ</strong>; đóng đơn nguồn (MERGED) và trả bàn nguồn về Trống.
                  </div>
                )}
              </div>

              <div className="form-group">
                <label className="form-label">Chọn bàn đích *</label>
                <select
                  className="select"
                  value={targetTableId}
                  onChange={(e) => setTargetTableId(e.target.value)}
                >
                  <option value="">-- Chọn bàn đích --</option>
                  {candidateTargetTables.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.code} ({t.area_name} • Sức chứa {t.capacity})
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setTransferModal(null)}
                >
                  Hủy
                </button>
                <button type="submit" className="btn btn-primary">
                  Xác nhận {transferModal.mode === 'TRANSFER' ? 'Chuyển bàn' : 'Gộp bàn'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal UC-04 (3a): Xem nhanh đơn hiện tại */}
      {previewOrderData && (
        <div className="modal-backdrop" onClick={() => setPreviewOrderData(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
                Thông Tin Nhanh Bàn {previewOrderData.table.code}
              </h3>
            </div>
            <div style={{ fontSize: '0.86rem', marginBottom: 10 }}>
              Mã đơn: <strong>#{previewOrderData.order.id}</strong> • Số khách:{' '}
              <strong>{previewOrderData.order.guest_count}</strong> • Mở lúc:{' '}
              <strong>{formatTime(previewOrderData.order.opened_at)}</strong>
            </div>

            {previewOrderData.order.items.length === 0 ? (
              <div className="alert alert-warning">Bàn mới mở, chưa gọi món nào.</div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Lượt</th>
                    <th>Món</th>
                    <th>SL</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {previewOrderData.order.items.map((item) => (
                    <tr key={item.id}>
                      <td>#{item.batch_no}</td>
                      <td>{item.name}</td>
                      <td>{item.quantity}</td>
                      <td>
                        <ItemStatusBadge status={item.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <div
              style={{
                marginTop: 12,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <span>
                Tạm tính (món Đã phục vụ):{' '}
                <strong style={{ color: '#b45309' }}>
                  {formatCurrency(previewOrderData.order.subtotal_served)}
                </strong>
              </span>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setPreviewOrderData(null)}
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal MANAGER xem hóa đơn */}
      {previewInvoiceData && (
        <InvoicePrintModal
          invoice={previewInvoiceData.invoice}
          tableCode={previewInvoiceData.table.code}
          onClose={() => setPreviewInvoiceData(null)}
        />
      )}
    </div>
  );
}
