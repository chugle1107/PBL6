import React, { useEffect, useState } from 'react';

/** A profile photo filling its frame, or the fallback when there is none or it no longer loads. */
export const AvatarImage: React.FC<{ src?: string | null; alt?: string; fallback: React.ReactNode }> = ({ src, alt = '', fallback }) => {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [src]);
  if (!src || broken) return <>{fallback}</>;
  // Google refuses many of its avatar images to pages that send a referrer.
  return (
    <img src={src} alt={alt} referrerPolicy="no-referrer" onError={() => setBroken(true)} className="w-full h-full object-cover" />
  );
};
