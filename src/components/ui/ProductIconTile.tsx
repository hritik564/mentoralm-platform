import type { ReactNode } from 'react';

export type ProductIconTone = 'blue' | 'cyan' | 'gold' | 'coral';
export type ProductIconSize = 'small' | 'medium' | 'large';

export function ProductIconTile({
  children,
  tone = 'blue',
  size = 'medium',
  className = '',
}: {
  children: ReactNode;
  tone?: ProductIconTone;
  size?: ProductIconSize;
  className?: string;
}) {
  return (
    <span
      className={`product-icon-tile product-icon-tile--${tone} product-icon-tile--${size} ${className}`.trim()}
      aria-hidden="true"
    >
      {children}
    </span>
  );
}
