import { usePoll, useAction } from '../context/Operations.jsx';
import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Beer,
  Check,
  Edit3,
  Plus,
  Send,
  ShieldAlert,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import { ItemStatusBadge, TableStatusBadge } from '../components/StatusBadge.jsx';
import {
  ERROR_CODES,
  ITEM_STATUS,
  MENU_CATEGORY,
  MENU_CATEGORY_LABELS,
  ORDER_STATUS,
  ROLES,
  formatCurrency,
  formatTime,
} from '../constants/domainConstants.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { apiClient } from '../services/apiClient.js';

export function TableOrderPage() {
  const { orderId } = useParams();
  return <OrderView key={orderId} orderId={orderId} />;
}

function OrderView({ orderId }) {
  const { user, triggerRefresh } = useAuth();
  const { showToast } = useToast();

  const [order, setOrder] = useState(null);
  const [table, setTable] = useState(null);
  const [menu, setMenu] = useState([]);
  const [categoryTab, setCategoryTab] = useState('ALL');
  const [searchMenu, setSearchMenu] = useState('');
  const [pageError, setPageError] = useState('');

  // Giỏ gọi món lượt mới (UC-07)
  const cartKey = 'bhpc_cart_' + user.id + '_' + orderId;
  const [cart, setCart] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(cartKey)) || []; } catch { return []; }
  });
  useEffect(() => {
    try {
      if (cart.length) sessionStorage.setItem(cartKey, JSON.stringify(cart));
      else sessionStorage.removeItem(cartKey);
    } catch { /* Keep in-memory cart when storage is full. */ }
  }, [cartKey, cart]);
  const [cartError, setCartError] = useState('');
  const [submittingOrder, setSubmittingOrder] = useState(false);

  // Modal sửa số lượng dòng món PENDING (UC-08)
  const [editingItem, setEditingItem] = useState(null);
  const [editQty, setEditQty] = useState('1');
  const [editNote, setEditNote] = useState('');
  const [editError, setEditError] = useState('');

  // Modal hủy món (UC-08)
  const [cancellingItem, setCancellingItem] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState('');

  const run = useAction();
  const loadData = async (active) => {
    try {
      setPageError('');
      const [ord, menuList, tables] = await Promise.all([
        apiClient.getOrder(orderId),
        apiClient.listMenu(),
        apiClient.listTables(),
      ]);
      if (!active()) return;
      if (ord.status !== 'OPEN' || (table && table.id !== ord.table_id)) {
        setEditingItem(null);
        setCancellingItem(null);
      }
      const stillCurrent = prev => prev && ord.items.find(item =>
        item.id === prev.id && item.status === prev.status && item.quantity === prev.quantity) || null;
      setEditingItem(stillCurrent);
      setCancellingItem(stillCurrent);
      setOrder(ord);
      setMenu(menuList);
      setTable(tables.find((t) => t.id === ord.table_id) || null);
    } catch (err) {
      if (active()) setPageError(err.message);
    }
  };
  usePoll(loadData, orderId);

  const addToCart = (menuItem, deltaQty = 1) => {
    if (!menuItem.is_available || !menuItem.is_active) {
      setCartError(`Món "${menuItem.name}" đang ở trạng thái Tạm hết.`);
      return;
    }
    setCartError('');
    setCart((prev) => {
      const existing = prev.find((c) => c.menu_item_id === menuItem.id);
      if (existing) {
        return prev.map((c) =>
          c.menu_item_id === menuItem.id ? { ...c, quantity: c.quantity + deltaQty } : c
        );
      }
      return [
        ...prev,
        {
          menu_item_id: menuItem.id,
          name: menuItem.name,
          category: menuItem.category,
          price: menuItem.price,
          quantity: deltaQty,
          note: '',
        },
      ];
    });
  };

  const updateCartItem = (menuItemId, patch) => {
    setCart((prev) =>
      prev.map((c) => (c.menu_item_id === menuItemId ? { ...c, ...patch } : c))
    );
  };

  const removeFromCart = (menuItemId) => {
    setCart((prev) => prev.filter((c) => c.menu_item_id !== menuItemId));
  };

  // UC-07: Gọi món & gọi thêm
  const handleConfirmOrderBatch = () => run(async () => {
    if (!order) return;
    setCartError('');
    if (cart.length === 0) {
      setCartError('Vui lòng chọn ít nhất 1 món trước khi gửi.');
      return;
    }
    for (const c of cart) {
      const q = Number(c.quantity);
      if (!Number.isInteger(q) || q <= 0) {
        setCartError(`Số lượng của món "${c.name}" phải là số nguyên dương (> 0).`);
        return;
      }
    }

    setSubmittingOrder(true);
    try {
      const payload = cart.map((c) => ({
        menu_item_id: c.menu_item_id,
        quantity: Number(c.quantity),
        note: c.note,
      }));
      const res = await apiClient.addOrderItems(order.id, payload);
      try { sessionStorage.removeItem(cartKey); } catch { /* storage unavailable */ }
      setCart([]);
      triggerRefresh();
      showToast(
        `Đã gửi lượt gọi #${res.batch_no} (${res.created_items.length} món) tới Bếp/Quầy bar.`,
        'success'
      );
    } catch (err) {
      setCartError(err.message);
      if (err.code === ERROR_CODES.QT10_MENU_UNAVAILABLE || err.status === 409) {
        triggerRefresh();
      }
    } finally {
      setSubmittingOrder(false);
    }
  });

  // UC-08: Sửa số lượng món PENDING
  const openEditItemModal = (item) => {
    setEditingItem(item);
    setEditQty(String(item.quantity));
    setEditNote(item.note || '');
    setEditError('');
  };

  const handleSaveEditItem = (e) => run(async () => {
    e.preventDefault();
    setEditError('');
    const q = Number(editQty);
    if (!Number.isInteger(q) || q <= 0) {
      setEditError('Số lượng mới phải là số nguyên dương (> 0).');
      return;
    }
    try {
      await apiClient.updateOrderItem(editingItem.id, { quantity: q, note: editNote });
      setEditingItem(null);
      triggerRefresh();
      showToast('Đã cập nhật số lượng món thành công.', 'success');
    } catch (err) {
      setEditError(err.message);
      if (err.status === 409) triggerRefresh();
    }
  });

  // UC-08: Hủy dòng món (WAITER: PENDING; MANAGER: PENDING/PREPARING/READY có lý do)
  const openCancelModal = (item) => {
    setCancellingItem(item);
    setCancelReason('');
    setCancelError('');
  };

  const handleConfirmCancel = (e) => run(async () => {
    e.preventDefault();
    setCancelError('');
    const needsReason =
      user.role === ROLES.MANAGER &&
      [ITEM_STATUS.PREPARING, ITEM_STATUS.READY].includes(cancellingItem.status);

    if (needsReason && !cancelReason.trim()) {
      setCancelError('Quản lý hủy món đang làm/đã xong bắt buộc phải nhập lý do.');
      return;
    }
    try {
      await apiClient.cancelOrderItem(cancellingItem.id, cancelReason);
      setCancellingItem(null);
      triggerRefresh();
      showToast(`Đã hủy món "${cancellingItem.name}" thành công.`, 'info');
    } catch (err) {
      setCancelError(err.message);
      if (err.status === 409) triggerRefresh();
    }
  });

  // UC-10: Xác nhận Đã phục vụ
  const handleServeItem = (item) => run(async () => {
    try {
      await apiClient.serveItem(item.id);
      triggerRefresh();
      showToast(`Đã xác nhận phục vụ "${item.name}" ra bàn ${table?.code || ''}.`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
      if (err.status === 409) triggerRefresh();
    }
  });

  const filteredMenu = menu.filter((m) => {
    if (categoryTab !== 'ALL' && m.category !== categoryTab) return false;
    if (searchMenu.trim()) {
      const q = searchMenu.trim().toLowerCase();
      if (!m.name.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const biaHoiItem = menu.find(
    (m) => m.category === MENU_CATEGORY.DRINK && m.name.toLowerCase().includes('bia hơi') && m.is_available
  );
  const nextBatchNo =
    (order?.items || []).reduce((max, i) => Math.max(max, i.batch_no || 0), 0) + 1;
  const isOrderOpen = order?.status === ORDER_STATUS.OPEN && table?.active_order_id === order.id;
  const canWaiterOrder = isOrderOpen && user.role === ROLES.WAITER;

  const estimatedActiveTotal = (order?.items || [])
    .filter((i) => i.status !== ITEM_STATUS.CANCELLED)
    .reduce((sum, i) => sum + i.quantity * i.unit_price, 0);

  if (pageError && !order) {
    return (
      <div>
        <div className="alert alert-error">{pageError}</div>
        <Link to="/tables" className="btn btn-outline">
          <ArrowLeft size={16} /> Quay về Sơ đồ bàn
        </Link>
      </div>
    );
  }

  if (!order) {
    return <div className="card">Đang tải chi tiết đơn hàng #{orderId}...</div>;
  }

  return (
    <div>
      {pageError && <div className="alert alert-error">{pageError}</div>}
      <div className="page-header">
        <div>
          <div style={{ marginBottom: 6 }}>
            <Link to="/tables" className="btn btn-outline btn-sm">
              <ArrowLeft size={14} /> Sơ đồ bàn
            </Link>
          </div>
          <h1 className="page-title">

            Đơn #{order.id} — Bàn {table?.code || `#${order.table_id}`}{' '}
            {table && order.status !== ORDER_STATUS.MERGED && <TableStatusBadge status={table.status} />}
          </h1>
          <p className="page-subtitle">
            Số khách: <strong>{order.guest_count}</strong> • Mở lúc:{' '}
            <strong>{formatTime(order.opened_at)}</strong> • Trạng thái đơn:{' '}
            <strong>{{ OPEN: 'Đang phục vụ', CHECKOUT: 'Chờ thanh toán', PAID: 'Đã thanh toán', MERGED: 'Đã gộp bàn' }[order.status]}</strong>
            {order.note ? ` • Ghi chú: ${order.note}` : ''}
          </p>
        </div>

        {canWaiterOrder && biaHoiItem && (
          <div className="card" style={{ padding: '0.6rem 0.9rem', background: '#fffbeb' }}>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#92400e', marginBottom: 4 }}>
              <Beer size={14} style={{ verticalAlign: 'middle' }} /> Gọi nhanh {biaHoiItem.name}:
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              {[2, 4, 6, 10].map((n) => (
                <button
                  key={n}
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => addToCart(biaHoiItem, n)}
                >
                  +{n}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {canWaiterOrder && (
        <div className="order-jump no-print">
          <strong>{table?.code}</strong>
          <button type="button" onClick={() => document.getElementById('menu').scrollIntoView()}>Thực đơn</button>
          <button type="button" onClick={() => document.getElementById('cart').scrollIntoView()}>
            Giỏ ({cart.reduce((sum, item) => sum + Number(item.quantity || 0), 0)})
          </button>
          <button type="button" onClick={() => document.getElementById('ordered').scrollIntoView()}>Đã gọi</button>
        </div>
      )}
      <div className="split-grid" id="menu">
        {/* CỘT TRÁI: THỰC ĐƠN (UC-07) */}
        <div className="card">
          <h2 style={{ margin: '0 0 0.75rem', fontSize: '1.05rem' }}>
            Thực đơn · Lượt #{nextBatchNo}
          </h2>

          {!canWaiterOrder && (
            <div className="alert alert-warning">
              {!isOrderOpen
                ? 'Đơn đã gộp hoặc đã chốt. Về sơ đồ bàn để xem đơn hiện tại.'
                : 'Bạn đang xem ở chế độ tra cứu/duyệt hủy; chỉ Nhân viên Phục vụ mới gửi lượt gọi món mới.'}
            </div>
          )}

          <div className="toolbar">
            <div className="filter-group">
              <button
                type="button"
                className={`btn btn-outline btn-sm ${categoryTab === 'ALL' ? 'active' : ''}`}
                onClick={() => setCategoryTab('ALL')}
              >
                Tất cả ({menu.length})
              </button>
              <button
                type="button"
                className={`btn btn-outline btn-sm ${
                  categoryTab === MENU_CATEGORY.DRINK ? 'active' : ''
                }`}
                onClick={() => setCategoryTab(MENU_CATEGORY.DRINK)}
              >
                <Beer size={14} /> Đồ uống (Quầy bar)
              </button>
              <button
                type="button"
                className={`btn btn-outline btn-sm ${
                  categoryTab === MENU_CATEGORY.FOOD ? 'active' : ''
                }`}
                onClick={() => setCategoryTab(MENU_CATEGORY.FOOD)}
              >
                <UtensilsCrossed size={14} /> Đồ ăn (Bếp)
              </button>
            </div>
            <input
              type="text"
              className="input"
              style={{ maxWidth: 210 }}
              placeholder="Tìm tên món..."
              value={searchMenu}
              onChange={(e) => setSearchMenu(e.target.value)}
            />
          </div>

          <div className="menu-grid">
            {filteredMenu.map((item) => (
              <div
                key={item.id}
                className={`menu-card ${!item.is_available ? 'out-of-stock' : ''}`}
              >
                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: 6,
                    }}
                  >
                    <strong style={{ fontSize: '0.9rem' }}>{item.name}</strong>
                    {!item.is_available && (
                      <span className="badge badge-item-cancelled">Tạm hết</span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: 2 }}>
                    {MENU_CATEGORY_LABELS[item.category]}
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginTop: 4,
                  }}
                >
                  <span className="menu-price">{formatCurrency(item.price)}</span>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={!canWaiterOrder || !item.is_available}
                    title={
                      !item.is_available
                        ? 'Món tạm hết bị khóa thêm vào đơn'
                        : 'Thêm vào lượt gọi'
                    }
                    onClick={() => addToCart(item, 1)}
                  >
                    <Plus size={14} /> Chọn
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* CỘT PHẢI: GIỎ LƯỢT MỚI & CÁC DÒNG MÓN TRONG ĐƠN */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {canWaiterOrder && (
            <div id="cart" className="card" style={{ borderColor: '#f59e0b' }}>
              <h3 style={{ margin: '0 0 0.65rem', fontSize: '1rem' }}>
                Bàn {table?.code} · Lượt #{nextBatchNo} chưa gửi
              </h3>

              {cartError && (
                <div className="alert alert-error">
                  <AlertCircle size={17} />
                  <div>{cartError}</div>
                </div>
              )}

              {cart.length === 0 ? (
                <div style={{ fontSize: '0.84rem', color: '#64748b' }}>
                  Chọn món trong thực đơn để thêm vào lượt gọi. Đồ ăn sẽ tự chuyển sang{' '}
                  <strong>Bếp</strong>, đồ uống sang <strong>Quầy bar</strong>.
                </div>
              ) : (
                <div>
                  {cart.map((c) => (
                    <div
                      key={c.menu_item_id}
                      style={{
                        borderBottom: '1px solid #e2e8f0',
                        padding: '0.55rem 0',
                        display: 'grid',
                        gap: 6,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                      >
                        <div>
                          <strong>{c.name}</strong>{' '}
                          <span style={{ fontSize: '0.76rem', color: '#64748b' }}>
                            ({formatCurrency(c.price)})
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <input
                            type="number"
                            className="input"
                            style={{ width: 68, padding: '0.25rem 0.45rem' }}
                            value={c.quantity}
                            onChange={(e) =>
                              updateCartItem(c.menu_item_id, { quantity: e.target.value })
                            }
                          />
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => removeFromCart(c.menu_item_id)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                      <input
                        type="text"
                        className="input"
                        style={{ fontSize: '0.8rem', padding: '0.3rem 0.55rem' }}
                        placeholder="Ghi chú món (vd: ít đá, không hành...)"
                        value={c.note}
                        onChange={(e) => updateCartItem(c.menu_item_id, { note: e.target.value })}
                      />
                    </div>
                  ))}

                  <div
                    style={{
                      marginTop: 10,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <strong>
                      Cộng lượt này:{' '}
                      {formatCurrency(
                        cart.reduce((s, c) => s + Number(c.quantity || 0) * c.price, 0)
                      )}
                    </strong>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={submittingOrder}
                      onClick={handleConfirmOrderBatch}
                    >
                      <Send size={15} /> Xác nhận gọi món
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Danh sách dòng món đã gọi trong đơn */}
          <div className="card" id="ordered">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 6,
                marginBottom: 8,
              }}
            >
              <h3 style={{ margin: 0, fontSize: '1rem' }}>
                Món đã gọi ({order.items.length} dòng)
              </h3>
              <div style={{ fontSize: '0.85rem', textAlign: 'right' }}>
                <div>
                  Đã phục vụ: <strong style={{ color: '#065f46' }}>{formatCurrency(order.subtotal_served)}</strong>
                </div>
                <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                  Dự kiến chưa hủy: {formatCurrency(estimatedActiveTotal)}
                </div>
              </div>
            </div>

            {order.items.length === 0 ? (
              <div style={{ fontSize: '0.85rem', color: '#64748b' }}>
                Đơn chưa có dòng món nào được gửi xuống Bếp/Quầy bar.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {order.items.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      border: '1px solid #e2e8f0',
                      borderRadius: 10,
                      padding: '0.7rem',
                      background:
                        item.status === ITEM_STATUS.READY
                          ? '#f0fdf4'
                          : item.status === ITEM_STATUS.CANCELLED
                          ? '#fef2f2'
                          : '#fff',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: 8,
                      }}
                    >
                      <div>
                        <span className="badge badge-cleaning" style={{ marginRight: 6 }}>
                          Lượt {item.batch_no}
                        </span>
                        <strong>
                          {item.name} × {item.quantity}
                        </strong>
                        <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 2 }}>
                          Đơn giá chốt: {formatCurrency(item.unit_price)} • Thành tiền:{' '}
                          <strong>{formatCurrency(item.quantity * item.unit_price)}</strong> •{' '}
                          {MENU_CATEGORY_LABELS[item.category]}
                        </div>
                        {item.note && (
                          <div style={{ fontSize: '0.78rem', color: '#1e40af', marginTop: 2 }}>
                            Ghi chú: {item.note}
                          </div>
                        )}
                        {item.served_at && (
                          <div style={{ fontSize: '0.76rem', color: '#047857' }}>
                            Đã phục vụ lúc: {formatTime(item.served_at)}
                          </div>
                        )}
                        {item.status === ITEM_STATUS.CANCELLED && (
                          <div style={{ fontSize: '0.78rem', color: '#991b1b' }}>
                            Lý do hủy: {item.cancel_reason || 'Không ghi chú'}
                            {item.approved_by ? ` (Quản lý #${item.approved_by} duyệt)` : ''}
                          </div>
                        )}
                      </div>
                      <ItemStatusBadge status={item.status} />
                    </div>

                    {isOrderOpen && (
                      <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                        {/* UC-10: Xác nhận Đã phục vụ (WAITER khi món READY) */}
                        {item.status === ITEM_STATUS.READY && user.role === ROLES.WAITER && (
                          <button
                            type="button"
                            className="btn btn-green btn-sm"
                            onClick={() => handleServeItem(item)}
                          >
                            <Check size={14} /> Xác nhận Đã phục vụ
                          </button>
                        )}

                        {/* UC-08: Sửa số lượng (WAITER khi món PENDING) */}
                        {item.status === ITEM_STATUS.PENDING && user.role === ROLES.WAITER && (
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => openEditItemModal(item)}
                          >
                            <Edit3 size={13} /> Sửa SL
                          </button>
                        )}

                        {/* UC-08: Hủy món */}
                        {canWaiterOrder && [ITEM_STATUS.PREPARING, ITEM_STATUS.READY].includes(item.status) && (
                          <small>Muốn hủy món này, hãy liên hệ quản lý và nêu lý do.</small>
                        )}
                        {(item.status === ITEM_STATUS.PENDING || user.role === ROLES.MANAGER) &&
                          [ITEM_STATUS.PENDING, ITEM_STATUS.PREPARING, ITEM_STATUS.READY].includes(
                          item.status
                        ) &&
                          [ROLES.WAITER, ROLES.MANAGER].includes(user.role) && (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              style={{ color: '#dc2626', borderColor: '#fca5a5' }}
                              onClick={() => openCancelModal(item)}
                            >
                              <Trash2 size={13} />{' '}
                              {item.status === ITEM_STATUS.PENDING
                                ? 'Hủy món'
                                : 'Quản lý duyệt hủy'}
                            </button>
                          )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modal UC-08: Sửa số lượng */}
      {editingItem && (
        <div className="modal-backdrop" onClick={() => setEditingItem(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Điều chỉnh món {editingItem.name}</h3>
            </div>
            {editError && (
              <div className="alert alert-error">
                <AlertCircle size={17} />
                <div>{editError}</div>
              </div>
            )}
            <form onSubmit={handleSaveEditItem}>
              <div className="form-group">
                <label className="form-label">Số lượng mới *</label>
                <input
                  type="number"
                  className="input"
                  value={editQty}
                  onChange={(e) => setEditQty(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Ghi chú món</label>
                <input
                  type="text"
                  className="input"
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setEditingItem(null)}
                >
                  Đóng
                </button>
                <button type="submit" className="btn btn-primary">
                  Lưu điều chỉnh
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal UC-08: Hủy món */}
      {cancellingItem && (
        <div className="modal-backdrop" onClick={() => setCancellingItem(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Bàn {table?.code} · Hủy {cancellingItem.name}</h3>
            </div>

            {cancelError && (
              <div className="alert alert-error">
                <AlertCircle size={18} />
                <div>{cancelError}</div>
              </div>
            )}

            <form onSubmit={handleConfirmCancel}>
              {cancellingItem.status !== ITEM_STATUS.PENDING && (
                <div className="alert alert-warning">
                  <ShieldAlert size={18} style={{ flexShrink: 0 }} />
                  <div>
                    Món này đang ở trạng thái{' '}
                    <strong>
                      {cancellingItem.status === ITEM_STATUS.PREPARING ? 'Đang làm' : 'Đã xong'}
                    </strong>
                    . Quản lý trực tiếp hủy món tại bàn {table?.code}. Hãy kiểm tra lại và ghi rõ lý do.
                  </div>
                </div>
              )}

              <div className="form-group">
                <label className="form-label">
                  Lý do hủy món{' '}
                  {user.role === ROLES.MANAGER && cancellingItem.status !== ITEM_STATUS.PENDING
                    ? '*'
                    : '(tùy chọn)'}
                </label>
                <input
                  type="text"
                  className="input"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Ví dụ: Khách đổi ý / Bếp báo quá tải..."
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setCancellingItem(null)}
                >
                  Đóng
                </button>
                <button type="submit" className="btn btn-danger">
                  Xác nhận hủy món
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
