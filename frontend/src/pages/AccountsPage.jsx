import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Edit3, Lock, Unlock, UserPlus } from 'lucide-react';
import { ROLES, ROLE_LABELS } from '../constants/domainConstants.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { apiClient } from '../services/apiClient.js';

export function AccountsPage() {
  const { user, syncVersion, triggerRefresh } = useAuth();
  const { showToast } = useToast();

  const [accounts, setAccounts] = useState([]);
  const [pageError, setPageError] = useState('');
  const [modalMode, setModalMode] = useState(null); // 'CREATE' | 'EDIT' | null
  const [editingAccount, setEditingAccount] = useState(null);
  const [formError, setFormError] = useState('');

  const [form, setForm] = useState({
    full_name: '',
    username: '',
    password: '',
    role: ROLES.WAITER,
  });

  const loadAccounts = useCallback(async () => {
    try {
      setPageError('');
      const list = await apiClient.listUsers();
      setAccounts(list);
    } catch (err) {
      setPageError(err.message);
    }
  }, []);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts, syncVersion]);

  const openCreateModal = () => {
    setForm({ full_name: '', username: '', password: '', role: ROLES.WAITER });
    setEditingAccount(null);
    setFormError('');
    setModalMode('CREATE');
  };

  const openEditModal = (acc) => {
    setForm({
      full_name: acc.full_name,
      username: acc.username,
      password: '',
      role: acc.role,
    });
    setEditingAccount(acc);
    setFormError('');
    setModalMode('EDIT');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    try {
      if (modalMode === 'CREATE') {
        if (form.password.length < 6) {
          setFormError('Mật khẩu phải có ít nhất 6 ký tự theo chuẩn API B1.');
          return;
        }
        await apiClient.createUser({
          username: form.username.trim(),
          password: form.password,
          full_name: form.full_name.trim(),
          role: form.role,
        });
        showToast(`Đã tạo tài khoản "${form.username}" thành công (UC-03).`, 'success');
      } else if (modalMode === 'EDIT' && editingAccount) {
        // PATCH /api/users/{id} theo API_Contract: full_name?, role?, is_active?
        const patch = {};
        if (form.full_name.trim() !== editingAccount.full_name) {
          patch.full_name = form.full_name.trim();
        }
        if (form.role !== editingAccount.role) {
          patch.role = form.role;
        }
        if (Object.keys(patch).length === 0) {
          setFormError('Vui lòng thay đổi ít nhất họ tên hoặc vai trò trước khi lưu.');
          return;
        }
        await apiClient.updateUser(editingAccount.id, patch);
        showToast(`Đã cập nhật tài khoản "${editingAccount.username}".`, 'success');
      }
      setModalMode(null);
      triggerRefresh();
    } catch (err) {
      setFormError(err.message);
    }
  };

  const handleToggleActive = async (acc) => {
    const nextActive = !acc.is_active;
    try {
      await apiClient.updateUser(acc.id, { is_active: nextActive });
      showToast(
        nextActive
          ? `Đã mở khóa tài khoản "${acc.username}".`
          : `Đã khóa tài khoản "${acc.username}" (áp dụng ngay ở request kế tiếp — QT-09).`,
        'info'
      );
      triggerRefresh();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">
            <span className="uc-tag">UC-03</span> Quản Lý Tài Khoản & Phân Quyền
          </h1>
          <p className="page-subtitle">
            GET/POST/PATCH <code>/api/users</code> • Tạo mới, cập nhật vai trò và khóa/mở khóa tài
            khoản (QT-09).
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreateModal}>
          <UserPlus size={16} /> Thêm tài khoản mới
        </button>
      </div>

      {pageError && <div className="alert alert-error">{pageError}</div>}

      <div className="card" style={{ overflowX: 'auto' }}>
        <table className="data-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Tên đăng nhập</th>
              <th>Họ và tên</th>
              <th>Vai trò hệ thống</th>
              <th>Trạng thái</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((acc) => (
              <tr key={acc.id}>
                <td>#{acc.id}</td>
                <td>
                  <code>{acc.username}</code>
                  {acc.id === user?.id && (
                    <span className="badge badge-occupied" style={{ marginLeft: 6 }}>
                      Bạn
                    </span>
                  )}
                </td>
                <td>
                  <strong>{acc.full_name}</strong>
                </td>
                <td>{ROLE_LABELS[acc.role]}</td>
                <td>
                  <span
                    className={`badge ${
                      acc.is_active ? 'badge-available' : 'badge-item-cancelled'
                    }`}
                  >
                    {acc.is_active ? 'Hoạt động' : 'Đã khóa'}
                  </span>
                </td>
                <td>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => openEditModal(acc)}
                    >
                      <Edit3 size={14} /> Sửa
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${acc.is_active ? 'btn-danger' : 'btn-green'}`}
                      disabled={acc.id === user?.id}
                      onClick={() => handleToggleActive(acc)}
                    >
                      {acc.is_active ? (
                        <>
                          <Lock size={14} /> Khóa
                        </>
                      ) : (
                        <>
                          <Unlock size={14} /> Mở khóa
                        </>
                      )}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modalMode && (
        <div className="modal-backdrop" onClick={() => setModalMode(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
                {modalMode === 'CREATE'
                  ? 'Thêm Tài Khoản Nhân Viên Mới (UC-03)'
                  : `Cập Nhật Tài Khoản: ${editingAccount?.username}`}
              </h3>
            </div>

            {formError && (
              <div className="alert alert-error">
                <AlertCircle size={18} />
                <div>{formError}</div>
              </div>
            )}

            <form onSubmit={handleSubmit}>
              <div className="form-group">
                <label className="form-label">Họ và tên nhân viên *</label>
                <input
                  type="text"
                  className="input"
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  placeholder="Ví dụ: Nguyễn Văn Hùng"
                />
              </div>

              <div className="form-group">
                <label className="form-label">Tên đăng nhập (≥ 3 ký tự, không dấu) *</label>
                <input
                  type="text"
                  className="input"
                  value={form.username}
                  disabled={modalMode === 'EDIT'}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  placeholder="Ví dụ: waiter_03"
                />
              </div>

              {modalMode === 'CREATE' && (
                <div className="form-group">
                  <label className="form-label">Mật khẩu (tối thiểu 6 ký tự) *</label>
                  <input
                    type="password"
                    className="input"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    placeholder="Nhập tối thiểu 6 ký tự"
                  />
                </div>
              )}

              <div className="form-group">
                <label className="form-label">Vai trò phân quyền *</label>
                <select
                  className="select"
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                >
                  {Object.values(ROLES).map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]} ({r})
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setModalMode(null)}
                >
                  Hủy
                </button>
                <button type="submit" className="btn btn-primary">
                  Lưu tài khoản
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
