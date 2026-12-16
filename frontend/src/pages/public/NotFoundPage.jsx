import { Link } from 'react-router-dom'
import { BrandLogo } from '../../components/ui/BrandLogo'

export const NotFoundPage = () => {
  return (
    <div className="min-h-screen nestify-page-bg flex flex-col items-center justify-center p-6 font-sans text-center">
      <div className="nestify-card nestify-section-enter w-full max-w-md px-8 py-10">
        <BrandLogo size="lg" className="mb-6 justify-center" />

        <h1 className="font-display text-6xl font-bold text-primary-600 mb-2 tabular-nums">404</h1>
        <h2 className="text-xl font-bold text-ink mb-2">Không tìm thấy trang</h2>
        <p className="text-neutral-500 text-sm leading-relaxed mb-7">
          Đường dẫn bạn truy cập không tồn tại hoặc đã được di chuyển sang vị trí khác.
        </p>

        <Link
          to="/"
          className="inline-flex h-11 px-6 items-center justify-center rounded-xl bg-primary-600 hover:bg-primary-700 active:bg-primary-800 text-white text-sm font-semibold shadow-[0_8px_18px_-6px_rgba(17,99,237,0.45)] transition-colors whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25"
        >
          Quay về Trang chủ
        </Link>
      </div>
    </div>
  )
}

export default NotFoundPage
