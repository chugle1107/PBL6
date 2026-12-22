import React, { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Navbar } from './Navbar';
import { Footer } from './Footer';
import { HighlightJobsProvider } from '../highlight/HighlightJobsContext';
import { HighlightTray } from '../highlight/HighlightTray';
import { ChatWidget } from '../chat/ChatWidget';
import { GuestCoachTeaser } from '../chat/GuestCoachTeaser';
import { Toaster } from '../ui/Toast';
import { toast } from '../ui/toastBus';
import { getMyProfile } from '../../api/auth';
import { can, getAccessToken, getSessionUser, isSignedIn, updateSessionUser } from '../../auth/session';

// Pages in the light "court" identity: every client page (landing, library, players, scouting,
// the coach's matches, create, detail, replay, account and profile pages).
const COURT_ROUTES = [
  /^\/$/,
  /^\/public-matches(\/\d+\/replay)?\/?$/,
  /^\/players(\/[^/]+)?\/?$/,
  /^\/compare\/?$/,
  /^\/scouting(\/.*)?$/,
  /^\/notes\/shared\/.+$/,
  /^\/highlights\/?$/,
  /^\/my-matches\/?$/,
  /^\/matches\/create\/?$/,
  /^\/matches\/\d+(\/replay)?\/?$/,
  /^\/(login|register|forgot-password|reset-password|profile)\/?$/,
];

const permissionsKey = () => {
  const user = getSessionUser();
  return `${user?.role}:${[...(user?.permissions ?? [])].sort().join()}`;
};

export const MainLayout: React.FC = () => {
  const location = useLocation();
  const isCourtPage = COURT_ROUTES.some(route => route.test(location.pathname));

  // The role may have changed since sign-in: fetch it again. The new key remounts the page only when
  // the permissions differ, so its buttons follow what the role allows now.
  const [pageKey, setPageKey] = useState(0);
  useEffect(() => {
    if (!isSignedIn()) return;
    getMyProfile()
      .then(me => {
        if (getSessionUser()?.id !== me.id) return; // signed out, or another account, in the meantime
        const before = permissionsKey();
        updateSessionUser({ role: me.role, roleName: me.roleName, permissions: me.permissions });
        if (permissionsKey() !== before) setPageKey(key => key + 1);
      })
      .catch(() => undefined);
  }, []);

  // A guard that redirected here may leave a reason (e.g. no permission): show it once as a toast.
  const notice = (location.state as { notice?: string } | null)?.notice;
  const shownNoticeKey = useRef<string | null>(null);
  useEffect(() => {
    if (!notice || shownNoticeKey.current === location.key) return;
    shownNoticeKey.current = location.key;
    toast.error(notice);
  }, [location.key, notice]);

  useEffect(() => {
    document.body.classList.toggle('theme-court', isCourtPage);
    return () => document.body.classList.remove('theme-court');
  }, [isCourtPage]);

  return (
    <HighlightJobsProvider>
    <div className="flex flex-col min-h-screen">
      <Navbar />
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <Outlet key={pageKey} />
      </main>
      {/* Only the landing page needs an ending; work pages stop where the work stops. */}
      {location.pathname === '/' && <Footer />}
      {/* Highlight renders keep running on the server; the tray follows them on every page. */}
      <HighlightTray />
      <Toaster />
      {/* The AI Coach is for signed-in users only; the backend also requires a token on /api/coach. */}
      {getAccessToken() ? can('COACH_CHAT') && <ChatWidget /> : <GuestCoachTeaser />}
    </div>
    </HighlightJobsProvider>
  );
};
