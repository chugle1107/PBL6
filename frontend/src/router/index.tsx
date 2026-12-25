import React from 'react';
import { Routes, Route, useParams } from 'react-router-dom';
import { MainLayout } from '../components/layout/MainLayout';
import { AdminLayout } from '../components/layout/AdminLayout';
import { AuthGuard } from '../components/guard/AuthGuard';
import { RoleGuard } from '../components/guard/RoleGuard';
import { GuestGuard } from '../components/guard/GuestGuard';

import { HomePage } from '../pages/HomePage';
import { PublicMatchesPage } from '../pages/PublicMatchesPage';
import { LoginPage } from '../pages/LoginPage';
import { RegisterPage } from '../pages/RegisterPage';
import { MyMatchesPage } from '../pages/MyMatchesPage';
import { MatchReplayPage } from '../pages/MatchReplayPage';
import { AdminDashboardPage } from '../pages/AdminDashboardPage';
import { ProfilePage } from '../pages/ProfilePage';
import { ForgotPasswordPage } from '../pages/ForgotPasswordPage';
import { ResetPasswordPage } from '../pages/ResetPasswordPage';
import { VerifyEmailPage } from '../pages/VerifyEmailPage';
import { CreateMatchPage } from '../pages/CreateMatchPage';
import { MatchDetailPage } from '../pages/MatchDetailPage';
import { PlayersPage } from '../pages/PlayersPage';
import { PlayerProfilePage } from '../pages/PlayerProfilePage';
import { ScoutingListPage } from '../pages/ScoutingListPage';
import { ScoutingReportPage } from '../pages/ScoutingReportPage';
import { HighlightsPage } from '../pages/HighlightsPage';
import { SharedNotesPage } from '../pages/SharedNotesPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { PrivacyPage } from '../pages/PrivacyPage';
import { PlayerComparePage } from '../pages/PlayerComparePage';
import { RouteTitle } from './RouteTitle';
import { ScrollToTop } from './ScrollToTop';

/**
 * A new match id gets a fresh Replay page: the player, the playing state and a running rally list of the
 * previous match must not carry over (a list started from the AI Coach would be cancelled at once).
 */
const ReplayRoute: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  return <MatchReplayPage key={id} />;
};

export const AppRouter: React.FC = () => {
  return (
    <>
    <RouteTitle />
    <ScrollToTop />
    <Routes>
      {/* GIAO DIỆN QUẢN TRỊ VIÊN ĐỘC LẬP HOÀN TOÀN VỚI CLIENT */}
      <Route
        path="/admin"
        element={
          <RoleGuard permission="ADMIN_ACCESS">
            <AdminLayout />
          </RoleGuard>
        }
      >
        <Route index element={<AdminDashboardPage />} />
        <Route path="matches" element={<AdminDashboardPage />} />
        <Route path="users" element={<AdminDashboardPage />} />
        <Route path="ai-monitor" element={<AdminDashboardPage />} />
        <Route path="content" element={<AdminDashboardPage />} />
        <Route path="audit" element={<AdminDashboardPage />} />
        <Route path="roles" element={<AdminDashboardPage />} />
        <Route path="*" element={<NotFoundPage home={{ label: 'Về trang quản trị', to: '/admin' }} />} />
      </Route>

      {/* GIAO DIỆN NGƯỜI DÙNG & KHÁCH (CLIENT PORTAL) */}
      <Route path="/" element={<MainLayout />}>
        {/* Public Routes (Guest & All) */}
        <Route index element={<HomePage />} />
        <Route path="privacy" element={<PrivacyPage />} />
        <Route path="public-matches" element={<PublicMatchesPage />} />
        <Route path="public-matches/:id/replay" element={<ReplayRoute />} />
        <Route path="players" element={<PlayersPage />} />
        <Route path="compare" element={<PlayerComparePage />} />
        <Route path="players/:name" element={<PlayerProfilePage />} />
        <Route path="notes/shared/:token" element={<SharedNotesPage />} />
        <Route path="scouting/shared/:token" element={<ScoutingReportPage />} />
        <Route
          path="scouting"
          element={
            <AuthGuard>
              <ScoutingListPage />
            </AuthGuard>
          }
        />
        <Route
          path="scouting/:id"
          element={
            <AuthGuard>
              <ScoutingReportPage />
            </AuthGuard>
          }
        />
        <Route
          path="highlights"
          element={
            <AuthGuard>
              <HighlightsPage />
            </AuthGuard>
          }
        />
        <Route path="login" element={<GuestGuard><LoginPage /></GuestGuard>} />
        <Route path="register" element={<GuestGuard><RegisterPage /></GuestGuard>} />
        <Route path="forgot-password" element={<GuestGuard><ForgotPasswordPage /></GuestGuard>} />
        <Route path="reset-password" element={<ResetPasswordPage />} />
        <Route path="verify-email" element={<VerifyEmailPage />} />

        {/* Protected User Routes */}
        <Route
          path="profile"
          element={
            <AuthGuard>
              <ProfilePage />
            </AuthGuard>
          }
        />
        <Route
          path="matches/create"
          element={
            <AuthGuard>
              <CreateMatchPage />
            </AuthGuard>
          }
        />
        <Route
          path="matches/:id"
          element={
            <AuthGuard>
              <MatchDetailPage />
            </AuthGuard>
          }
        />
        <Route
          path="my-matches"
          element={
            <AuthGuard>
              <MyMatchesPage />
            </AuthGuard>
          }
        />
        <Route
          path="matches/:id/replay"
          element={
            <AuthGuard>
              <ReplayRoute />
            </AuthGuard>
          }
        />

        {/* Fallback */}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
    </>
  );
};

