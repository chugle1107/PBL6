import React, { useEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Navbar } from './Navbar';
import { Footer } from './Footer';
import { HighlightJobsProvider } from '../highlight/HighlightJobsContext';
import { HighlightTray } from '../highlight/HighlightTray';
import { ChatWidget } from '../chat/ChatWidget';
import { GuestCoachTeaser } from '../chat/GuestCoachTeaser';
import { Toaster } from '../ui/Toast';
import { toast } from '../ui/toastBus';
import { getAccessToken } from '../../auth/session';

// Pages in the light "court" identity: every client page (landing, library, players, scouting,
// the coach's matches, create, detail, replay, account and profile pages).
const COURT_ROUTES = [
  /^\/$/,
  /^\/public-matches(\/\d+\/replay)?\/?$/,
  /^\/players(\/[^/]+)?\/?$/,
  /^\/scouting(\/.*)?$/,
  /^\/notes\/shared\/.+$/,
  /^\/highlights\/?$/,
  /^\/my-matches\/?$/,
  /^\/matches\/create\/?$/,
  /^\/matches\/\d+(\/replay)?\/?$/,
  /^\/(login|register|forgot-password|reset-password|profile)\/?$/,
];

export const MainLayout: React.FC = () => {
  const location = useLocation();
  const isCourtPage = COURT_ROUTES.some(route => route.test(location.pathname));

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
        <Outlet />
      </main>
      {/* Only the landing page needs an ending; work pages stop where the work stops. */}
      {location.pathname === '/' && <Footer />}
      {/* Highlight renders keep running on the server; the tray follows them on every page. */}
      <HighlightTray />
      <Toaster />
      {/* The AI Coach is for signed-in users only; the backend also requires a token on /api/coach. */}
      {getAccessToken() ? <ChatWidget /> : <GuestCoachTeaser />}
    </div>
    </HighlightJobsProvider>
  );
};
