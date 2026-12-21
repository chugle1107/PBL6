import React from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';

/** Fills a page whose data could not be loaded because the server did not answer. */
export const ConnectionError: React.FC<{ onRetry: () => void }> = ({ onRetry }) => (
  <div className="min-h-[calc(100vh-140px)] flex flex-col items-center justify-center px-4 text-center" role="alert">
    <div className="w-12 h-12 rounded-full bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-700 mb-4">
      <WifiOff className="w-6 h-6" />
    </div>
    <h2 className="text-xl font-bold text-ink mb-2">Không kết nối được máy chủ</h2>
    <p className="text-ink/70 text-sm max-w-md mb-6">Trận đấu của bạn vẫn còn. Hãy kiểm tra mạng rồi thử lại sau ít phút.</p>
    <button
      type="button"
      onClick={onRetry}
      className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-pitch hover:bg-pitch-deep text-white text-sm font-semibold transition-colors"
    >
      <RefreshCw className="w-4 h-4" />
      Thử lại
    </button>
  </div>
);
