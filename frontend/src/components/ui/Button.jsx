import { forwardRef } from 'react'
import { Loader2 } from 'lucide-react'

const VARIANTS = {
  primary:
    'nestify-btn-sheen bg-primary-600 text-white hover:bg-primary-700 active:bg-primary-800 shadow-[0_6px_16px_-6px_rgba(17,99,237,0.45)] hover:shadow-[0_10px_20px_-8px_rgba(17,99,237,0.55)] focus-visible:ring-2 focus-visible:ring-primary-500/30',
  secondary:
    'bg-white text-ink border border-[#d7e3f4] hover:bg-[#f4f8ff] hover:border-primary-300 active:bg-[#eaf2ff] shadow-xs focus-visible:ring-2 focus-visible:ring-primary-500/20',
  ghost:
    'bg-transparent text-neutral-600 hover:bg-[#f4f8ff] hover:text-primary-700 active:bg-[#eaf2ff] focus-visible:ring-2 focus-visible:ring-primary-500/20',
  danger:
    'bg-red-500 text-white hover:bg-red-600 active:bg-red-700 shadow-sm focus-visible:ring-2 focus-visible:ring-red-500/25',
  link:
    'bg-transparent text-primary-600 hover:text-primary-700 underline-offset-4 hover:underline p-0 h-auto shadow-none focus-visible:ring-0',
}

const SIZES = {
  sm: 'h-9 px-3.5 text-xs gap-1.5',
  md: 'h-10 px-4 text-[14px] gap-2',
  lg: 'h-12 px-6 text-base gap-2.5',
}

const SPINNER_SIZES = {
  sm: 'w-3.5 h-3.5',
  md: 'w-4 h-4',
  lg: 'w-5 h-5',
}

export const Button = forwardRef(
  (
    {
      type = 'button',
      variant = 'primary',
      size = 'md',
      isLoading = false,
      disabled = false,
      fullWidth = false,
      leftIcon = null,
      rightIcon = null,
      className = '',
      children,
      ...props
    },
    ref
  ) => {
    const isLink = variant === 'link'
    const variantStyles = VARIANTS[variant] || VARIANTS.primary
    const sizeStyles = isLink ? '' : SIZES[size] || SIZES.md
    const spinnerSize = SPINNER_SIZES[size] || SPINNER_SIZES.md

    const baseStyles =
      'inline-flex items-center justify-center font-sans font-semibold rounded-[6px] transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:scale-[0.985] select-none outline-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none'

    const classes = [
      baseStyles,
      variantStyles,
      sizeStyles,
      fullWidth ? 'w-full' : '',
      className,
    ]
      .filter(Boolean)
      .join(' ')
      .trim()
      .replace(/\s+/g, ' ')

    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || isLoading}
        aria-busy={isLoading}
        className={classes}
        {...props}
      >
        {isLoading ? (
          <Loader2 className={`${spinnerSize} animate-spin shrink-0`} />
        ) : (
          leftIcon && <span className="shrink-0 flex items-center">{leftIcon}</span>
        )}

        {children && <span>{children}</span>}

        {!isLoading && rightIcon && (
          <span className="shrink-0 flex items-center">{rightIcon}</span>
        )}
      </button>
    )
  }
)

Button.displayName = 'Button'
export default Button
