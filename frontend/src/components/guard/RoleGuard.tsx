import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { getSessionUser, isSignedIn } from '../../auth/session';

interface RoleGuardProps {
  children: React.ReactNode;
  allowedRoles: string[];
}

export const RoleGuard: React.FC<RoleGuardProps> = ({ children, allowedRoles }) => {
  const user = getSessionUser();
  const location = useLocation();
  const signedIn = isSignedIn();
  const allowed = signedIn && !!user && allowedRoles.includes(user.role);

  if (!signedIn) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!allowed) {
    // Sent home with a reason: MainLayout shows it, instead of the page switching silently.
    return <Navigate to="/" replace state={{ notice: 'Bạn không có quyền truy cập trang quản trị.' }} />;
  }

  return <>{children}</>;
};

