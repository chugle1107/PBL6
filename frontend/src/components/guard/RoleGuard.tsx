import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { can, isSignedIn } from '../../auth/session';

interface RoleGuardProps {
  children: React.ReactNode;
  /** The permission the page needs, from the permission catalog. */
  permission: string;
}

export const RoleGuard: React.FC<RoleGuardProps> = ({ children, permission }) => {
  const location = useLocation();
  const signedIn = isSignedIn();
  const allowed = signedIn && can(permission);

  if (!signedIn) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!allowed) {
    // Sent home with a reason: MainLayout shows it, instead of the page switching silently.
    return <Navigate to="/" replace state={{ notice: 'Bạn không có quyền truy cập trang quản trị.' }} />;
  }

  return <>{children}</>;
};

