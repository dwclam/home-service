import { useState } from 'react'
import { ArrowRight, Search } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { heroServices } from '../data/home'

const FEATURED_SHORTCUTS = [
  heroServices[1], // Vệ sinh nhà
  heroServices[4], // Điều hòa
  heroServices[0], // Sửa điện
  heroServices[2], // Sửa nước
  heroServices[9], // Máy giặt
  heroServices[7], // Nội thất
].filter(Boolean)

export function Hero() {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')

  const handleSubmit = (event) => {
    event.preventDefault()
    const trimmed = query.trim()
    if (trimmed) {
      navigate(`/services?keyword=${encodeURIComponent(trimmed)}`)
    } else {
      navigate('/services')
    }
  }

  return (
    <section className="bg-white border-b border-neutral-200/80">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Cột trái: Tiêu đề tĩnh sắc nét + thanh tìm kiếm theo nhu cầu */}
          <div className="lg:col-span-7">
            <h1 className="font-display text-3xl font-bold tracking-[-0.02em] leading-[1.15] text-ink sm:text-5xl lg:text-[52px]">
              Đặt dịch vụ tại nhà nhanh gọn, minh bạch
            </h1>

            <p className="mt-4 max-w-xl text-base leading-relaxed text-neutral-600 sm:text-[17px]">
              Tìm nhà cung cấp theo đúng khu vực, xem trực tiếp khung giờ trống và mức giá niêm yết trước khi đặt lịch.
            </p>

            {/* Thanh tìm kiếm nhu cầu ngay trong Hero */}
            <form
              onSubmit={handleSubmit}
              className="mt-7 max-w-2xl"
              role="search"
              aria-label="Tìm dịch vụ tại nhà"
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:rounded-lg sm:border sm:border-neutral-300 sm:bg-white sm:p-1.5 sm:focus-within:border-primary-500 sm:focus-within:ring-2 sm:focus-within:ring-primary-500/20">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Bạn cần dọn nhà, vệ sinh điều hòa hay sửa điện nước?"
                    aria-label="Nhập nhu cầu dịch vụ"
                    className="h-11 w-full rounded-md border border-neutral-300 bg-white pl-10 pr-3 text-sm text-ink placeholder:text-neutral-400 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 sm:h-10 sm:border-0 sm:focus:ring-0"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-md bg-primary-500 px-5 text-sm font-medium text-white transition-colors hover:bg-primary-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/30 sm:h-10 cursor-pointer"
                >
                  <span>Tìm dịch vụ</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </form>
          </div>

          {/* Cột phải: Lưới lối tắt nhu cầu trực quan */}
          <div className="lg:col-span-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {FEATURED_SHORTCUTS.map((service) => (
                <Link
                  key={service.title}
                  to={`/services?keyword=${encodeURIComponent(service.title.toLowerCase())}`}
                  className="group flex items-center gap-3 rounded-lg border border-neutral-200 bg-white p-3.5 transition-colors hover:border-neutral-300 hover:bg-neutral-50"
                >
                  <img
                    src={service.image}
                    alt=""
                    className="h-12 w-12 flex-none rounded-md bg-neutral-100 object-cover"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-ink transition-colors group-hover:text-primary-600">
                      {service.title}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-neutral-500">
                      {service.detail}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
