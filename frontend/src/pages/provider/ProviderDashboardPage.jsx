import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Star } from 'lucide-react'
import { ProviderPageHeading } from '../../features/provider/components/ProviderPageHeading'
import { getMyServicesPage } from '../../features/catalog/api'
import { getProviderReviewSummary } from '../../features/review/providerReviewApi'
import { getProviderEarningsSummary } from '../../features/provider/earningsApi'
import { formatVndShort } from '../../features/provider/utils/availabilityTimeline'
import { useDashboardBookings } from '../../features/provider/dashboard/useDashboardBookings'
import { AppointmentCalendar, BookingRequests } from '../../features/provider/dashboard/BookingPanels'
import { BookingDialog } from '../../features/provider/dashboard/BookingDialog'

function Metric({ label, to, query, children }) {
  const unavailable = query.isError && query.data == null
  return (
    <Link to={to} className="np-number">
      <span>{label} <ArrowUpRight /></span>
      <b>{unavailable ? <small>Chưa tải được</small> : query.isPending ? '…' : children}</b>
    </Link>
  )
}

function Summary() {
  const earnings = useQuery({
    queryKey: ['earnings'],
    queryFn: ({ signal }) => getProviderEarningsSummary({}, { signal }),
  })
  const reviews = useQuery({ queryKey: ['reviews'], queryFn: () => getProviderReviewSummary() })
  const services = useQuery({
    queryKey: ['publishedServices'],
    queryFn: async () => {
      const { pageData } = await getMyServicesPage({ status: 'PUBLISHED', size: 1 })
      return pageData.totalElements
    },
  })

  return (
    <section className="np-summary" aria-label="Tình hình cơ sở">
      <Metric label="Đã nhận" to="/provider/earnings" query={earnings}>
        {formatVndShort(earnings.data?.paidVnd)}
      </Metric>
      <Metric label="Dự kiến nhận" to="/provider/earnings" query={earnings}>
        {formatVndShort(earnings.data?.expectedVnd)}
      </Metric>
      <Metric label="Đánh giá" to="/provider/reviews" query={reviews}>
        {reviews.data?.totalReviews > 0 ? (
          <>
            {Number(reviews.data.averageRating).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}
            <Star /><small>{reviews.data.totalReviews} lượt</small>
          </>
        ) : <small>Chưa có đánh giá</small>}
      </Metric>
      <Metric label="Gói đang bán" to="/provider/services" query={services}>
        {services.data} <small>gói dịch vụ</small>
      </Metric>
    </section>
  )
}

export function ProviderDashboardPage() {
  const { calendar, pending, deposits, sunday, selected, setPicked, now } = useDashboardBookings()
  const [booking, setBooking] = useState(null)

  return (
    <main className="np-main">
      <ProviderPageHeading title="Tổng quan" now={now} linkLabel="Quản lý giờ rảnh" />
      <div className="np-grid">
        <AppointmentCalendar calendar={calendar} sunday={sunday} selected={selected} setPicked={setPicked}
          now={now} onOpen={setBooking} />
        <BookingRequests pending={pending} deposits={deposits} now={now} onOpen={setBooking} />
      </div>
      <Summary />
      {booking && <BookingDialog booking={booking} now={now} onClose={() => setBooking(null)} />}
    </main>
  )
}

export default ProviderDashboardPage
