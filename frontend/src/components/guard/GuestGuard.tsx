import React from 'react';
import { Navigate } from 'react-router-dom';
import { isAdmin, isSignedIn } from '../../auth/session';

/**
 * Pages only a signed-out visitor needs (sign in, sign up, forgot password): a signed-in user is sent to
 * their own start page instead of being offered to create another account.
 */
export const GuestGuard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  if (isSignedIn()) {
    return <Navigate to={isAdmin() ? '/admin' : '/my-matches'} replace />;
  }
  return <>{children}</>;
};
