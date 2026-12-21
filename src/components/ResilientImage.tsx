import {Monitor} from 'lucide-react';
import {useState} from 'react';

interface ResilientImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  dark?: boolean;
}

export function ResilientImage({
  src,
  alt,
  className = '',
  fallbackLabel,
  dark = false,
}: ResilientImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center gap-3 p-6 text-center ${
          dark
            ? 'bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 text-slate-400'
            : 'bg-gradient-to-br from-slate-100 via-slate-200 to-slate-100 text-slate-500'
        } ${className}`}
      >
        <Monitor className="h-8 w-8 opacity-60" strokeWidth={1.5} />
        <span className="text-xs font-medium">{fallbackLabel || alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
