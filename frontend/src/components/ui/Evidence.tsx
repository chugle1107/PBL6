import React from 'react';
import { Database } from 'lucide-react';

/** "Căn cứ: 3 trận, 142 pha": how much data stands behind the claim next to it. */
export const Evidence: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <p className={`flex items-start gap-1 text-[11px] leading-snug text-ink/65 tabular-nums ${className}`}>
    <Database className="w-3 h-3 mt-px shrink-0" aria-hidden />
    <span>Căn cứ: {children}</span>
  </p>
);
