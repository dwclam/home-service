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
              className="nestify-card-interactive group flex items-center gap-3.5 p-4"
            >
              <img
                src={service.image}
                alt=""
                className="h-14 w-14 flex-none rounded-xl bg-[#f4f8ff] object-cover ring-1 ring-[#e1ebf7]"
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
    <section className="relative overflow-hidden border-b border-[#e1ebf7]/80">
      <div className="mx-auto max-w-7xl px-4 pb-16 pt-14 sm:px-6 lg:px-8 lg:pb-24 lg:pt-20">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-10">
          {/* Cột trái: Tiêu đề typewriter + mô tả + thanh tìm kiếm + CTA */}
          <div className="lg:col-span-6">
            <h1
              className={`typewriter font-display font-bold text-[40px] leading-[1.14] tracking-[-0.025em] text-ink sm:text-[56px] lg:text-[68px] ${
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
              className="hero-fade mt-8 max-w-xl"
              style={{ animationDelay: '.75s' }}
              role="search"
              aria-label="Tìm dịch vụ tại nhà"
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:rounded-2xl sm:border sm:border-[#d9e7fb] sm:bg-white sm:p-2 sm:shadow-[0_14px_34px_-14px_rgba(17,63,142,0.18)] sm:transition-all sm:duration-200 sm:focus-within:border-primary-500 sm:focus-within:ring-4 sm:focus-within:ring-primary-500/10">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-primary-500/75"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Bạn cần dọn nhà, vệ sinh điều hòa hay sửa điện nước?"
                    aria-label="Nhập nhu cầu dịch vụ"
                    className="h-11 w-full rounded-xl border border-[#dce7f5] bg-white pl-10 pr-3 text-sm text-ink placeholder:text-neutral-400 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 sm:h-11 sm:border-0 sm:focus:ring-0"
                  />
                </div>
                <button
                  type="submit"
                  className="group inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary-600 px-5 text-sm font-semibold text-white shadow-[0_8px_18px_-6px_rgba(17,99,237,0.45)] transition-all duration-200 hover:bg-primary-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/30 cursor-pointer"
                >
                  <span>Tìm dịch vụ</span>
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
                </button>
              </div>
            </form>

            <div
              className="hero-fade mt-6 flex flex-wrap items-center gap-6"
              style={{ animationDelay: '.95s' }}
            >
              <Link
                to="/services"
                className="group inline-flex h-10 items-center gap-1.5 text-sm font-semibold text-primary-700 transition-colors hover:text-primary-800"
              >
                <span>Khám phá tất cả dịch vụ</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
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
