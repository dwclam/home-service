import { Link } from 'react-router-dom'
import logoMark from '../../assets/logo/nestify-mark.png'

const SIZES = {
  guest: {
    img: 'h-[27px] sm:h-8 lg:h-9 w-auto',
    text: 'font-sans text-2xl sm:text-[27px] lg:text-[31px] font-extrabold tracking-[-0.05em] text-[#1163ed]',
  },
  sm: {
    img: 'h-[28px] w-auto',
    text: 'text-[20px]',
  },
  md: {
    img: 'h-[34px] w-auto',
    text: 'text-[24px]',
  },
  lg: {
    img: 'h-[42px] w-auto',
    text: 'text-[28px]',
  },
}

export const BrandLogo = ({
  size = 'md',
  showText = true,
  to = '/',
  className = '',
}) => {
  const currentSize = SIZES[size] || SIZES.md

  const content = (
    <>
      <img
        src={logoMark}
        alt="Nestify"
        className={`${currentSize.img} object-contain shrink-0 transition-transform duration-200 group-hover:scale-105`}
      />
      {showText && (
        <span
          className={`leading-none select-none ${size === 'guest' ? '' : 'font-logo font-bold text-primary-600'} ${currentSize.text}`}
        >
          Nestify
        </span>
      )}
    </>
  )

  const combinedClasses = `group inline-flex items-center ${size === 'guest' ? 'shrink-0 gap-1.5 sm:gap-2' : 'gap-2.5'} ${className}`.trim()

  if (to) {
    return (
      <Link to={to} className={combinedClasses} aria-label="Nestify - Về trang chủ">
        {content}
      </Link>
    )
  }

  return <div className={combinedClasses}>{content}</div>
}

export default BrandLogo
