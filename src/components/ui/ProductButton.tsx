import Link from 'next/link';
import type { ReactNode, ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'secondary' | 'outline' | 'danger';
type Size = 'small' | 'medium' | 'large';
type CommonProps = {
  children?: ReactNode;
  variant?: Variant;
  size?: Size;
  className?: string;
  loading?: boolean;
  startIcon?: ReactNode;
  endIcon?: ReactNode;
};
type IconLabel =
  | { iconOnly?: false; 'aria-label'?: string }
  | { iconOnly: true; 'aria-label': string };
type NativeButtonProps = CommonProps &
  IconLabel & {
    href?: never;
    type?: ButtonHTMLAttributes<HTMLButtonElement>['type'];
    disabled?: boolean;
    onClick?: ButtonHTMLAttributes<HTMLButtonElement>['onClick'];
    form?: string;
  };
type LinkButtonProps = CommonProps &
  IconLabel & {
    href: string;
    type?: never;
    disabled?: boolean;
  };
export type ProductButtonProps = NativeButtonProps | LinkButtonProps;

export function ProductButton(props: ProductButtonProps) {
  const {
    children,
    variant = 'primary',
    size = 'medium',
    className = '',
    loading = false,
    startIcon,
    endIcon,
    iconOnly = false,
    disabled = false,
  } = props;
  const classes = [
    'product-button',
    `product-button--${variant}`,
    `product-button--${size}`,
    iconOnly && 'product-button--icon-only',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  const content = (
    <>
      {loading && (
        <span className="product-button__spinner" aria-hidden="true" />
      )}
      {!iconOnly && startIcon && (
        <span className="product-button__icon" aria-hidden="true">
          {startIcon}
        </span>
      )}
      <span className={iconOnly ? 'product-button__icon-content' : undefined}>
        {children}
      </span>
      {!iconOnly && endIcon && (
        <span className="product-button__icon" aria-hidden="true">
          {endIcon}
        </span>
      )}
    </>
  );

  if ('href' in props && props.href) {
    const unavailable = disabled || loading;
    return (
      <Link
        href={props.href}
        className={classes}
        aria-label={props['aria-label']}
        aria-busy={loading || undefined}
        aria-disabled={unavailable || undefined}
        tabIndex={unavailable ? -1 : undefined}
        onClick={unavailable ? (event) => event.preventDefault() : undefined}
      >
        {content}
      </Link>
    );
  }

  const button = props as NativeButtonProps;
  return (
    <button
      type={button.type ?? 'button'}
      className={classes}
      aria-label={button['aria-label']}
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      onClick={button.onClick}
      form={button.form}
    >
      {content}
    </button>
  );
}
