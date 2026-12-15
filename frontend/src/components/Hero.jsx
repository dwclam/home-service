import { useEffect, useState } from 'react'
import { ArrowRight, Search } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { heroServices } from '../data/home'

const heading = 'Đặt dịch vụ\ntại nhà trong\nvài giây'

function useTypewriter(text) {
  const [state, setState] = useState({ length: 0, fading: false })

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let timer
    const tick = (length, fading = false) => {
      setState({ length, fading })
      if (fading) {
        timer = setTimeout(() => tick(0), 450)
      } else if (length === text.length) {
        timer = setTimeout(() => tick(length, true), 2400)
      } else {
        timer = setTimeout(() => tick(length + 1), length === 0 ? 500 : 90)
      }
    }
    timer = setTimeout(() => tick(1), 500)
    return () => clearTimeout(timer)
  }, [text])

  if (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return [text, false]
  }
  return [text.slice(0, state.length), state.fading]
}

function ServiceColumn({ services, reverse = false }) {
  return (
    <div className="overflow-hidden">
      <div className={`v-marquee ${reverse ? 'reverse' : ''}`}>
        {[...services, ...services].map((service, index) => {
          const isDuplicate = index >= services.length
          return (
            <Link
              key={`${service.title}-${index}`}
              to={`/services?keyword=${encodeURIComponent(service.title.toLowerCase())}`}
              aria-hidden={isDuplicate || undefined}
              tabIndex={isDuplicate ? -1 : undefined}
              className="group flex items-center gap-3 rounded-lg border border-neutral-200 bg-white p-4 shadow-sm transition-colors hover:border-neutral-300 hover:bg-neutral-50"
            >
              <img
                src={service.image}
                alt=""
                className="h-14 w-14 flex-none rounded-md bg-neutral-100 object-cover"
              />
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold leading-tight text-ink transition-colors group-hover:text-primary-600">
                  {service.title}
                </p>
                <p className="mt-1 truncate text-xs text-neutral-500">
                  {service.detail}
                </p>
              </div>
            </Link>
          )
        })}
      </div>
    </div>
  )
}

export function Hero() {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [typed, fading] = useTypewriter(heading)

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
    <section className="relative overflow-hidden bg-white border-b border-neutral-200/80">
      <div className="mx-auto max-w-7xl px-4 pb-16 pt-14 sm:px-6 lg:px-8 lg:pb-20 lg:pt-20">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-8">
          {/* Cột trái: Tiêu đề typewriter + mô tả + thanh tìm kiếm + CTA */}
          <div className="lg:col-span-6">
            <h1
              className={`typewriter font-display font-bold text-[40px] leading-[1.15] tracking-[-0.02em] text-ink sm:text-[56px] lg:text-[72px] ${
                fading ? 'is-fading' : ''
              }`}
              aria-label={heading.replaceAll('\n', ' ')}
            >
              {typed}
            </h1>

            <p
              className="hero-fade mt-5 max-w-lg text-[16px] leading-relaxed text-neutral-600 sm:text-[17px]"
              style={{ animationDelay: '.5s' }}
            >
              Tìm nhà cung cấp theo đúng khu vực, xem trực tiếp khung giờ trống và mức giá niêm yết trước khi đặt lịch.
            </p>

            {/* Thanh tìm kiếm nhu cầu ngay trong Hero */}
            <form
              onSubmit={handleSubmit}
              className="hero-fade mt-7 max-w-xl"
              style={{ animationDelay: '.75s' }}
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

            <div
              className="hero-fade mt-6 flex flex-wrap items-center gap-4"
              style={{ animationDelay: '.95s' }}
            >
              <Link
                to="/services"
                className="inline-flex h-10 items-center gap-1.5 text-sm font-semibold text-ink transition-colors hover:text-primary-600"
              >
                <span>Khám phá tất cả dịch vụ</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <a
                href="/#how-it-works"
                className="inline-flex h-10 items-center text-sm font-medium text-neutral-600 transition-colors hover:text-primary-600"
              >
                Tìm hiểu cách hoạt động
              </a>
            </div>
          </div>

          {/* Cột phải: Marquee dọc 2 cột chạy ngược chiều */}
          <div className="relative lg:col-span-6">
            <div className="v-mask relative grid h-[420px] grid-cols-2 gap-4 sm:h-[540px] lg:h-[600px]">
              <ServiceColumn services={heroServices.slice(0, 6)} />
              <ServiceColumn services={heroServices.slice(6)} reverse />
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
