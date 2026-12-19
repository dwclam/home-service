import { getAdminBookings } from '../../booking/api'
import { getAdminComplaints, getCompletedBookingsReport, getMoneyTransactionsReport } from '../operationsApi'
import { getProviderApplications } from '../providerApplicationApi'
import { getAdminPayments } from '../paymentReconciliationApi'
import { getAdminRefunds } from '../refundApi'
import { getAdminPayouts } from '../settlementAndPayoutApi'
import { getAdminCategories } from '../categoryApi'
import { getAdminUsers } from '../userApi'
import { getAdminReviews } from '../reviewModerationApi'
import { ROLE_LABELS } from '../../../constants/roles'
import { PAYMENT_STATUS_CONFIG, PAYOUT_STATUS_CONFIG, ADMIN_REFUND_STATUS_CONFIG } from '../../../constants/status'
import { formatDateTimeVi } from '../../../lib/date'
import { bookingDates, money, statusLabel } from './dashboard'

const transactionLabels = {
  DEPOSIT: 'Tiền cọc', BALANCE: 'Thanh toán phần còn lại', REFUND: 'Hoàn tiền', PAYOUT: 'Chi trả đối tác',
}
const transactionPages = { PAYMENT: 'payments', REFUND: 'refunds', PAYOUT: 'payouts' }

function transactions(title, type) {
  return {
    title, page: transactionPages[type], scoped: true,
    load: async (params, range) => (await getMoneyTransactionsReport({ ...params, ...range, type })).rows,
    row: r => ({
      title: transactionLabels[r.detail] || r.reference,
      detail: formatDateTimeVi(r.occurredAt),
      value: money(r.amountVnd),
      to: '/admin/' + transactionPages[r.type] + '/' + r.id,
    }),
  }
}

const refunds = {
  title: 'Hoàn tiền khách hàng',
  load: params => getAdminRefunds(params),
  row: r => ({
    title: r.bookingCode, detail: ADMIN_REFUND_STATUS_CONFIG[r.status]?.label,
    value: money(r.amountVnd), to: '/admin/refunds/' + r.id,
  }),
}

// Chỉ tải danh sách khi mở bảng xem nhanh. Các thao tác ghi vẫn ở trang nghiệp vụ.
export const previews = {
  bookings: {
    title: 'Đơn đặt lịch', scoped: true,
    load: async (params, range, status) => (await getAdminBookings({
      ...params, status, ...bookingDates(range),
    })).pageData,
    row: r => ({
      title: r.service?.serviceTitleSnapshot || r.bookingCode,
      detail: r.bookingCode + ' · ' + statusLabel(r.status),
      value: money(r.totalAmountVnd), to: '/admin/bookings/' + r.id,
    }),
  },
  'provider-applications': {
    title: 'Hồ sơ chờ duyệt',
    load: params => getProviderApplications({ ...params, status: 'PENDING_REVIEW' }),
    row: r => ({ title: r.businessName, detail: r.city, value: r.applicantName }),
  },
  complaints: {
    title: 'Khiếu nại mới',
    load: async params => (await getAdminComplaints({ ...params, status: 'OPEN' })).pageData,
    row: r => ({ title: r.subject, detail: formatDateTimeVi(r.createdAt), to: '/admin/complaints/' + r.id }),
  },
  reviews: {
    title: 'Đánh giá',
    load: params => getAdminReviews(params),
    row: r => ({ title: r.serviceTitle, detail: r.providerName, value: r.rating + ' / 5' }),
  },
  payments: {
    title: 'Giao dịch thanh toán',
    load: params => getAdminPayments(params),
    row: r => ({
      title: r.bookingCode, detail: PAYMENT_STATUS_CONFIG[r.status]?.label,
      value: money(r.receivedAmountVnd ?? r.expectedAmountVnd), to: '/admin/payments/' + r.id,
    }),
  },
  refunds,
  'pending-refunds': {
    ...refunds, title: 'Phiếu hoàn tiền chờ xử lý', page: 'refunds',
    load: params => getAdminRefunds({ ...params, status: 'PENDING' }),
  },
  payouts: {
    title: 'Chi trả đối tác',
    load: params => getAdminPayouts(params),
    row: r => ({
      title: r.providerBusinessName, detail: r.bookingCode + ' · ' + PAYOUT_STATUS_CONFIG[r.status]?.label,
      value: money(r.amountVnd), to: '/admin/payouts/' + r.id,
    }),
  },
  categories: {
    title: 'Danh mục dịch vụ',
    load: async () => ({ items: await getAdminCategories() }),
    row: r => ({ title: r.name, value: r.active ? 'Đang hiển thị' : 'Tạm ẩn' }),
  },
  users: {
    title: 'Người dùng',
    load: params => getAdminUsers(params),
    row: r => ({ title: r.displayName || r.email, value: ROLE_LABELS[r.accountType] }),
  },
  completed: {
    title: 'Đơn hoàn thành', scoped: true, page: 'reports',
    load: async (params, range) => (await getCompletedBookingsReport({ ...params, ...range })).rows,
    row: r => ({
      title: r.serviceTitle, detail: r.bookingCode + ' · ' + formatDateTimeVi(r.completedAt),
      value: money(r.totalAmountVnd), to: '/admin/bookings/' + r.bookingId,
    }),
  },
  received: transactions('Khách đã trả', 'PAYMENT'),
  returned: transactions('Đã hoàn cho khách', 'REFUND'),
  paid: transactions('Đã chi cho đối tác', 'PAYOUT'),
}
