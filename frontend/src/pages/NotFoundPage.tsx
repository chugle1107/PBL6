import React, { useEffect } from 'react';
import { SearchX } from 'lucide-react';
import { EmptyState } from '../components/ui/EmptyState';

/** An address that leads nowhere: say so instead of silently showing the home page. */
export const NotFoundPage: React.FC<{ home?: { label: string; to: string } }> = ({ home = { label: 'Về trang chủ', to: '/' } }) => {
  useEffect(() => {
    document.title = 'Không tìm thấy trang · BadmintonAI';
  }, []);
  return (
    <div className="font-vn max-w-xl mx-auto py-16">
      <EmptyState
        icon={SearchX}
        title="Không tìm thấy trang này"
        description="Địa chỉ có thể bị gõ sai, hoặc trang đã được chuyển đi."
        action={home}
      />
    </div>
  );
};
