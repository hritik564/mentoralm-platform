import type { ReactNode } from 'react';

export function ProductCardHeading({
  title,
  titleId,
  description,
  icon,
  action,
  className = '',
}: {
  title: string;
  titleId?: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <header className={`product-card-heading ${className}`.trim()}>
      {icon && (
        <span className="product-card-heading__icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <div className="product-card-heading__copy">
        <h2 id={titleId}>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {action && <div className="product-card-heading__action">{action}</div>}
    </header>
  );
}
