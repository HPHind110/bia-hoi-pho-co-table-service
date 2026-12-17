import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CreditCard,
  FileText,
  Printer,
  Receipt,
} from 'lucide-react';
import { InvoicePrintModal } from '../components/InvoicePrintModal.jsx';
import { ItemStatusBadge, TableStatusBadge } from '../components/StatusBadge.jsx';
import {
  INVOICE_STATUS,
  INVOICE_STATUS_LABELS,
  ITEM_STATUS,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  TABLE_STATUS,
  formatCurrency,
  formatDateTime,
} from '../constants/domainConstants.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { apiClient } from '../services/apiClient.js';

export function BillingPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { syncVersion, triggerRefresh } = useAuth();
  const { showToast } = useToast();

  const [billableTables, setBillableTables] = useState([]);
  const [selectedTableId, setSelectedTableId] = useState(
    searchParams.get('tableId') ? Number(searchParams.get('tableId')) : null
  );
  const [order, setOrder] = useState(null);
  const [invoice, setInvoice] = useState(null);

  // Lưu lịch sử hóa đơn vừa thanh toán trong phiên Thu ngân để xem/in lại tiện lợi
  const [sessionPaidReceipts, setSessionPaidReceipts] = useState([]);

  const [discountInput, setDiscountInput] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState(PAYMENT_METHODS.CASH);
  const [paidAmountInput, setPaidAmountInput] = useState('');
  const [actionError, setActionError] = useState('');
  const [receiptModalData, setReceiptModalData] = useState(null);

  const loadBillableTables = useCallback(async () => {
    try {
      const tables = await apiClient.listTables();
      const active = tables.filter((t) =>
        [TABLE_STATUS.OCCUPIED, TABLE_STATUS.WAITING_PAYMENT].includes(t.status)
      );
      setBillableTables(active);
      setSelectedTableId((prev) => {
        if (prev && active.some((t) => t.id === prev)) return prev;
        return active[0]?.id || null;
      });
    } catch (err) {
      setActionError(err.message);
    }
  }, []);

  const selectedTable = billableTables.find((t) => t.id === selectedTableId) || null;

  const loadSelectedDetails = useCallback(async () => {
    if (!selectedTable || !selectedTable.active_order_id) {
      setOrder(null);
      setInvoice(null);
      return;
    }
    try {
      const ord = await apiClient.getOrder(selectedTable.active_order_id);
      setOrder(ord);
      const invId = selectedTable.invoice_id || ord.invoice_id;
      if (invId) {
        const inv = await apiClient.getInvoice(invId);
        setInvoice(inv);
        setPaidAmountInput((prev) => (prev === '' ? String(inv.total_amount) : prev));
      } else {
        setInvoice(null);
      }
    } catch (err) {
      setActionError(err.message);
    }
  }, [selectedTable]);

  useEffect(() => {
    loadBillableTables();
    const timer = setInterval(loadBillableTables, 2000);
    return () => clearInterval(timer);
  }, [loadBillableTables, syncVersion]);

  useEffect(() => {
    loadSelectedDetails();
  }, [loadSelectedDetails, syncVersion]);

  const handleSelectTable = (tblId) => {
    setSelectedTableId(tblId);
    setSearchParams({ tableId: String(tblId) });
    setActionError('');
    setDiscountInput('0');
    setPaidAmountInput('');
  };

  // UC-12: Lập hóa đơn (POST /api/orders/{id}/invoice)
  const handleCreateInvoice = async (e) => {
    e.preventDefault();
    if (!order) return;
    setActionError('');
    const discount = Number(discountInput || 0);
    if (!Number.isInteger(discount) || discount < 0) {
      setActionError('Mức giảm giá phải là số nguyên không âm.');
      return;
    }
    try {
      const createdInv = await apiClient.createInvoice(order.id, discount);
      setInvoice(createdInv);
      setPaidAmountInput(String(createdInv.total_amount));
      await loadBillableTables();
      triggerRefresh();
      showToast(
        `Đã lập hóa đơn ${createdInv.invoice_code} — Bàn ${selectedTable?.code} chuyển sang Chờ thanh toán (UC-12).`,
        'success'
      );
    } catch (err) {
      setActionError(err.message);
      if (err.status === 409) {
        loadBillableTables();
        loadSelectedDetails();
      }
    }
  };

  // UC-13: Ghi nhận thanh toán (POST /api/invoices/{id}/pay)
  const handlePayInvoice = async (e) => {
    e.preventDefault();
    if (!invoice) return;
    setActionError('');
    const amount = Number(paidAmountInput);
    if (!Number.isInteger(amount) || amount < 0) {
      setActionError('Số tiền thực thu phải là số nguyên không âm.');
      return;
    }
    try {
      const paidResult = await apiClient.payInvoice(invoice.id, {
        method: paymentMethod,
        amount,
      });
      const paidTableCode = selectedTable?.code || `#${paidResult.table_id}`;
      setSessionPaidReceipts((prev) => [
        { tableCode: paidTableCode, invoice: paidResult, order },
        ...prev,
      ]);
      setReceiptModalData({
        order,
        invoice: paidResult,
        tableCode: paidTableCode,
      });
      setInvoice(null);
      setOrder(null);
      setPaidAmountInput('');
      await loadBillableTables();
      triggerRefresh();
      showToast(
        `Thanh toán thành công ${paidResult.invoice_code}! Bàn ${paidTableCode} chuyển sang Đang dọn (UC-13 / QT-08).`,
        'success'
      );
    } catch (err) {
      setActionError(err.message);
      if (err.status === 409) {
        loadBillableTables();
        loadSelectedDetails();
      }
    }
  };

  const blockingItems = (order?.items || []).filter(
    (i) => ![ITEM_STATUS.SERVED, ITEM_STATUS.CANCELLED].includes(i.status)
  );
  const previewSubtotal = order?.subtotal_served || 0;
  const previewTotal = Math.max(0, previewSubtotal - Number(discountInput || 0));

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">
            <span className="uc-tag">UC-12</span>
            <span className="uc-tag">UC-13</span>
            Kiểm Tra Đơn, Lập Hóa Đơn & Thanh Toán
          </h1>
          <p className="page-subtitle">
            Quy tắc QT-06 & QT-08: Chỉ lập hóa đơn khi mọi món đã Đã phục vụ/Đã hủy; thu khớp tổng
            hóa đơn và chuyển bàn sang Đang dọn.
          </p>
        </div>
      </div>

      <div className="split-grid" style={{ gridTemplateColumns: '330px 1fr' }}>
        {/* CỘT TRÁI: DANH SÁCH BÀN */}
        <div style={{ display: 'grid', gap: '1rem' }}>
          <div className="card">
            <h3 style={{ margin: '0 0 0.7rem', fontSize: '0.98rem' }}>
              Bàn Đang Phục Vụ & Chờ Thanh Toán ({billableTables.length})
            </h3>
            {billableTables.length === 0 ? (
              <div style={{ fontSize: '0.85rem', color: '#64748b' }}>
                Hiện không có bàn nào đang mở hoặc chờ thanh toán.
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 8 }}>
                {billableTables.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleSelectTable(t.id)}
                    style={{
                      textAlign: 'left',
                      padding: '0.7rem',
                      borderRadius: 10,
                      border:
                        selectedTableId === t.id ? '2px solid #d97706' : '1px solid #e2e8f0',
                      background: selectedTableId === t.id ? '#fffbeb' : '#fff',
                      cursor: 'pointer',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <strong>{t.code}</strong>
                      <TableStatusBadge status={t.status} />
                    </div>
                    <div style={{ fontSize: '0.79rem', color: '#475569', marginTop: 4 }}>
                      {t.area_name} • Đơn #{t.active_order_id}
                      {t.invoice_id ? ` • HĐ #${t.invoice_id}` : ''}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="card">
            <h3 style={{ margin: '0 0 0.7rem', fontSize: '0.95rem' }}>
              Hóa Đơn Đã Xuất Trong Phiên ({sessionPaidReceipts.length})
            </h3>
            {sessionPaidReceipts.length === 0 ? (
              <div style={{ fontSize: '0.83rem', color: '#64748b' }}>
                Hóa đơn sau khi thu tiền sẽ hiển thị tại đây để in lại khi cần.
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 6 }}>
                {sessionPaidReceipts.map((entry) => (
                  <div
                    key={entry.invoice.id}
                    style={{
                      padding: '0.55rem',
                      borderRadius: 8,
                      background: '#f8fafc',
                      fontSize: '0.8rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <strong>
                        {entry.invoice.invoice_code} — Bàn {entry.tableCode}
                      </strong>
                      <span className="badge badge-available">
                        {INVOICE_STATUS_LABELS[entry.invoice.status]}
                      </span>
                    </div>
                    <div style={{ color: '#475569', marginTop: 2 }}>
                      {formatCurrency(entry.invoice.total_amount)} (
                      {PAYMENT_METHOD_LABELS[entry.invoice.payment?.method]})
                    </div>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      style={{ marginTop: 6 }}
                      onClick={() => setReceiptModalData(entry)}
                    >
                      <Printer size={13} /> Xem / In lại
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* CỘT PHẢI: CHI TIẾT ĐƠN, LẬP HÓA ĐƠN (UC-12) & THANH TOÁN (UC-13) */}
        <div className="card">
          {!selectedTable || !order ? (
            <div style={{ textAlign: 'center', padding: '2rem 1rem', color: '#64748b' }}>
              <Receipt size={32} />
              <p style={{ marginTop: 8 }}>
                Chọn một bàn bên trái để kiểm tra đơn, lập hóa đơn (UC-12) và thanh toán (UC-13).
              </p>
            </div>
          ) : (
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 8,
                  marginBottom: 12,
                }}
              >
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.15rem' }}>
                    Đơn #{order.id} — Bàn {selectedTable.code}{' '}
                    <TableStatusBadge status={selectedTable.status} />
                  </h2>
                  <div style={{ fontSize: '0.83rem', color: '#64748b' }}>
                    Số khách: {order.guest_count} • Mở bàn: {formatDateTime(order.opened_at)}
                  </div>
                </div>

                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() =>
                    setReceiptModalData({
                      order,
                      invoice,
                      tableCode: selectedTable.code,
                      discountPreview: Number(discountInput || 0),
                    })
                  }
                >
                  <FileText size={15} /> Xem / In phiếu tạm tính (UC-12 – 3a)
                </button>
              </div>

              {actionError && (
                <div className="alert alert-error">
                  <AlertCircle size={18} style={{ flexShrink: 0 }} />
                  <div>{actionError}</div>
                </div>
              )}

              {blockingItems.length > 0 && !invoice && (
                <div className="alert alert-warning">
                  <AlertCircle size={18} style={{ flexShrink: 0 }} />
                  <div>
                    <strong>Cảnh báo (QT-06 / UC-12 Ngoại lệ 4a):</strong> Đơn còn{' '}
                    <strong>{blockingItems.length} dòng món</strong> chưa ở trạng thái{' '}
                    <em>Đã phục vụ</em> hoặc <em>Đã hủy</em> (
                    {blockingItems.map((b) => `${b.name} [${b.status}]`).join(', ')}). Phục vụ cần
                    xác nhận phục vụ hoặc hủy hợp lệ trước khi lập hóa đơn.
                  </div>
                </div>
              )}

              <div style={{ overflowX: 'auto', marginBottom: 16 }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Lượt</th>
                      <th>Tên món</th>
                      <th>SL</th>
                      <th>Đơn giá chốt (QT-07)</th>
                      <th>Trạng thái</th>
                      <th style={{ textAlign: 'right' }}>Thành tiền tính HĐ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {order.items.map((item) => {
                      const billable = item.status === ITEM_STATUS.SERVED;
                      return (
                        <tr key={item.id}>
                          <td>#{item.batch_no}</td>
                          <td>
                            <strong>{item.name}</strong>
                            {item.note && (
                              <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
                                Ghi chú: {item.note}
                              </div>
                            )}
                          </td>
                          <td>{item.quantity}</td>
                          <td>{formatCurrency(item.unit_price)}</td>
                          <td>
                            <ItemStatusBadge status={item.status} />
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 700 }}>
                            {billable ? formatCurrency(item.quantity * item.unit_price) : '0 đ'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="split-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
                {/* BƯỚC 1: LẬP HÓA ĐƠN (UC-12) */}
                <form
                  onSubmit={handleCreateInvoice}
                  style={{
                    padding: '1rem',
                    borderRadius: 12,
                    border: '1px solid #e2e8f0',
                    background: '#f8fafc',
                    opacity: invoice ? 0.72 : 1,
                  }}
                >
                  <h3 style={{ margin: '0 0 0.7rem', fontSize: '0.98rem' }}>
                    Bước 1: Lập Hóa Đơn (UC-12)
                  </h3>

                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                    <span>Tổng tạm tính (món Đã phục vụ):</span>
                    <strong>{formatCurrency(invoice ? invoice.subtotal : previewSubtotal)}</strong>
                  </div>

                  <div className="form-group">
                    <label className="form-label">Giảm giá (VND — số nguyên 0..tạm tính)</label>
                    <input
                      type="number"
                      className="input"
                      disabled={Boolean(invoice)}
                      value={invoice ? invoice.discount_amount : discountInput}
                      onChange={(e) => setDiscountInput(e.target.value)}
                    />
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '1rem',
                      marginBottom: 12,
                    }}
                  >
                    <strong>Tổng phải trả:</strong>
                    <strong style={{ color: '#b45309' }}>
                      {formatCurrency(invoice ? invoice.total_amount : previewTotal)}
                    </strong>
                  </div>

                  {invoice ? (
                    <div className="alert alert-info" style={{ marginBottom: 0 }}>
                      Đã lập hóa đơn <strong>{invoice.invoice_code}</strong>. Mời Thu ngân thu tiền
                      ở Bước 2 (không lập hóa đơn trùng).
                    </div>
                  ) : (
                    <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                      <Receipt size={16} /> Lập hóa đơn (UC-12)
                    </button>
                  )}
                </form>

                {/* BƯỚC 2: GHI NHẬN THANH TOÁN (UC-13) */}
                <form
                  onSubmit={handlePayInvoice}
                  style={{
                    padding: '1rem',
                    borderRadius: 12,
                    border: invoice ? '2px solid #059669' : '1px solid #e2e8f0',
                    background: invoice ? '#f0fdf4' : '#f8fafc',
                    opacity: invoice ? 1 : 0.7,
                  }}
                >
                  <h3 style={{ margin: '0 0 0.7rem', fontSize: '0.98rem' }}>
                    Bước 2: Ghi Nhận Thanh Toán (UC-13)
                  </h3>

                  {!invoice ? (
                    <div style={{ fontSize: '0.84rem', color: '#64748b' }}>
                      Thực hiện <strong>Bước 1: Lập hóa đơn (UC-12)</strong> trước để chuyển bàn
                      sang <em>Chờ thanh toán (WAITING_PAYMENT)</em>.
                    </div>
                  ) : (
                    <>
                      <div style={{ fontSize: '0.84rem', marginBottom: 8 }}>
                        Hóa đơn: <strong>{invoice.invoice_code}</strong> • Phải thu:{' '}
                        <strong style={{ color: '#065f46', fontSize: '0.98rem' }}>
                          {formatCurrency(invoice.total_amount)}
                        </strong>
                      </div>

                      <div className="form-group">
                        <label className="form-label">Phương thức thanh toán *</label>
                        <select
                          className="select"
                          value={paymentMethod}
                          onChange={(e) => setPaymentMethod(e.target.value)}
                        >
                          <option value={PAYMENT_METHODS.CASH}>
                            {PAYMENT_METHOD_LABELS[PAYMENT_METHODS.CASH]} (CASH)
                          </option>
                          <option value={PAYMENT_METHODS.TRANSFER}>
                            {PAYMENT_METHOD_LABELS[PAYMENT_METHODS.TRANSFER]} (TRANSFER — xác nhận thủ công)
                          </option>
                        </select>
                      </div>

                      <div className="form-group">
                        <label className="form-label">
                          Số tiền thực thu (QT-08: phải bằng {formatCurrency(invoice.total_amount)}) *
                        </label>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <input
                            type="number"
                            className="input"
                            value={paidAmountInput}
                            onChange={(e) => setPaidAmountInput(e.target.value)}
                          />
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => setPaidAmountInput(String(invoice.total_amount))}
                          >
                            Điền đủ
                          </button>
                        </div>
                      </div>

                      <button
                        type="submit"
                        className="btn btn-green"
                        style={{ width: '100%' }}
                        disabled={invoice.status === INVOICE_STATUS.PAID}
                      >
                        <CreditCard size={16} /> Xác nhận thanh toán & Xuất HĐ
                      </button>
                    </>
                  )}
                </form>
              </div>
            </div>
          )}
        </div>
      </div>

      {receiptModalData && (
        <InvoicePrintModal
          order={receiptModalData.order}
          invoice={receiptModalData.invoice}
          tableCode={receiptModalData.tableCode}
          discountPreview={receiptModalData.discountPreview}
          onClose={() => setReceiptModalData(null)}
        />
      )}
    </div>
  );
}
