import React from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ROLE_DEFAULT_ROUTES, ROLE_LABELS } from '../constants/domainConstants.js';
import { useAuth } from '../context/AuthContext.jsx';

export function ProtectedRoute({ allowedRoles, children }) {
  const { user } = useAuth();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    const homeRoute = ROLE_DEFAULT_ROUTES[user.role] || '/login';
    return (
      <div className="main-container">
        <div className="card" style={{ maxWidth: 560, margin: '2rem auto' }}>
          <div className="alert alert-error">
            <div>
              <strong>Truy cập bị từ chối (QT-09 – Phân quyền vai trò)</strong>
              <p style={{ margin: '0.35rem 0 0' }}>
                Tài khoản <strong>{user.full_name}</strong> ({ROLE_LABELS[user.role]}) không có
                quyền truy cập chức năng này.
              </p>
            </div>
          </div>
          <Link to={homeRoute} className="btn btn-primary">
            Quay về màn hình chính của vai trò
          </Link>
        </div>
      </div>
    );
  }

  return children;
}
