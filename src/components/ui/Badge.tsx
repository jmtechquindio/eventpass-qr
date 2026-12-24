import React from 'react';

export function Badge({
  children,
  className = 'bg-slate-100 text-slate-700 border-slate-200',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${className}`}
    >
      {children}
    </span>
  );
}
