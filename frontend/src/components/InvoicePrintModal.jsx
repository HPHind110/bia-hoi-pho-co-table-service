import React from 'react';
import { Printer, X } from 'lucide-react';
import {
  INVOICE_STATUS,
  INVOICE_STATUS_LABELS,
  ITEM_STATUS,
  PAYMENT_METHOD_LABELS,
  formatCurrency,
  formatDateTime,
} from '../constants/domainConstants.js';

/**
 * Hỗ trợ hiển thị & in:
 * - UC-12 (3a): Phiếu tạm tính trước khi lập hóa đơn (từ OrderDetail)
 * - UC-12/UC-13: Hóa đơn chính thức (từ InvoiceDetail — chỉ gồm items SERVED theo API Contract mục 5)
 */
export function InvoicePrintModal({ order, invoice, tableCode, discountPreview = 0, onClose }) {
  if (!order && !invoice) return null;

  const rawItems = invoice
    ? invoice.items || []
    : (order?.items || []).filter((i) => i.status === ITEM_STATUS.SERVED);

  // Gộp dòng cùng menu_item_id + unit_price để phiếu in rõ ràng (QT-07 giữ nguyên unit_price snapshot)
  const groupedMap = new Map();
  rawItems.forEach((item) => {
    const key = `${item.menu_item_id}-${item.unit_price}`;
    if (!groupedMap.has(key)) {
      groupedMap.set(key, {
        name: item.name,
        unit_price: item.unit_price,
        quantity: 0,
      });
    }
    groupedMap.get(key).quantity += item.quantity;
  });
  const groupedItems = Array.from(groupedMap.values());

  const subtotal = invoice ? invoice.subtotal : order?.subtotal_served || 0;
  const discount = invoice ? invoice.discount_amount : Number(discountPreview || 0);
  const totalAmount = invoice ? invoice.total_amount : Math.max(0, subtotal - discount);
  const isPaid = invoice?.status === INVOICE_STATUS.PAID;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header no-print">
          <h3 className="modal-title">
            {isPaid
              ? 'Hóa Đơn Thanh Toán Chính Thức (UC-13)'
              : invoice
              ? 'Hóa Đơn Chưa Thanh Toán (UC-12)'
              : 'Phiếu Tạm Tính (UC-12 – 3a)'}
          </h3>
          <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="receipt-paper printable-receipt">
          <div style={{ textAlign: 'center', borderBottom: '1px dashed #94a3b8', paddingBottom: 10 }}>
            <div style={{ fontWeight: 800, fontSize: '1.08rem' }}>NHÀ HÀNG BIA HƠI PHỐ CỔ</div>
            <div style={{ fontSize: '0.78rem', color: '#475569' }}>
              Tầng 1 – Sảnh chính & Tầng 2 – Khu phòng/sân • 10:00 – 22:30
            </div>
            <div style={{ fontWeight: 700, marginTop: 8, fontSize: '0.98rem' }}>
              {isPaid ? 'HÓA ĐƠN BÁN HÀNG' : 'PHIẾU TẠM TÍNH'}
            </div>
          </div>

          <div style={{ margin: '10px 0', fontSize: '0.82rem', display: 'grid', gap: 3 }}>
            <div>
              <strong>Bàn:</strong> {tableCode || `#${invoice?.table_id || order?.table_id}`} •{' '}
              <strong>Mã đơn:</strong> #{invoice?.order_id || order?.id}
              {order?.guest_count ? ` (${order.guest_count} khách)` : ''}
            </div>
            {invoice && (
              <div>
                <strong>Số hóa đơn:</strong> {invoice.invoice_code} • <strong>Trạng thái:</strong>{' '}
                {INVOICE_STATUS_LABELS[invoice.status]}
              </div>
            )}
            {order?.opened_at && (
              <div>
                <strong>Giờ mở bàn:</strong> {formatDateTime(order.opened_at)}
              </div>
            )}
            {invoice?.created_at && (
              <div>
                <strong>Giờ lập hóa đơn:</strong> {formatDateTime(invoice.created_at)}
              </div>
            )}
            {invoice?.payment && (
              <div>
                <strong>Thanh toán lúc:</strong> {formatDateTime(invoice.payment.paid_at)} (
                {PAYMENT_METHOD_LABELS[invoice.payment.method]})
              </div>
            )}
          </div>

          <table className="data-table" style={{ fontSize: '0.82rem' }}>
            <thead>
              <tr>
                <th>Tên món</th>
                <th>SL</th>
                <th>Đơn giá</th>
                <th style={{ textAlign: 'right' }}>Thành tiền</th>
              </tr>
            </thead>
            <tbody>
              {groupedItems.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', color: '#64748b' }}>
                    Không có dòng món đã phục vụ (tổng = 0 đ)
                  </td>
                </tr>
              ) : (
                groupedItems.map((g, idx) => (
                  <tr key={idx}>
                    <td>{g.name}</td>
                    <td>{g.quantity}</td>
                    <td>{formatCurrency(g.unit_price)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 600 }}>
                      {formatCurrency(g.quantity * g.unit_price)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          <div style={{ marginTop: 12, display: 'grid', gap: 4, fontSize: '0.88rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Tổng tiền món Đã phục vụ:</span>
              <strong>{formatCurrency(subtotal)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Giảm giá:</span>
              <strong>- {formatCurrency(discount)}</strong>
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '1.05rem',
                borderTop: '1px solid #cbd5e1',
                paddingTop: 6,
              }}
            >
              <strong>TỔNG PHẢI TRẢ:</strong>
              <strong style={{ color: '#b45309' }}>{formatCurrency(totalAmount)}</strong>
            </div>
            {invoice?.payment && (
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#065f46' }}>
                <span>Thực thu ({PAYMENT_METHOD_LABELS[invoice.payment.method]}):</span>
                <strong>{formatCurrency(invoice.payment.amount)}</strong>
              </div>
            )}
          </div>

          <div
            style={{
              textAlign: 'center',
              marginTop: 14,
              paddingTop: 8,
              borderTop: '1px dashed #94a3b8',
              fontSize: '0.78rem',
              color: '#64748b',
            }}
          >
            Xin cảm ơn Quý khách & Hẹn gặp lại tại Bia Hơi Phố Cổ!
          </div>
        </div>

        <div
          className="no-print"
          style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}
        >
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Đóng
          </button>
          <button type="button" className="btn btn-primary" onClick={() => window.print()}>
            <Printer size={16} /> In hóa đơn / Xuất PDF
          </button>
        </div>
      </div>
    </div>
  );
}
