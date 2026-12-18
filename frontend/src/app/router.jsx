import { createBrowserRouter, Navigate } from 'react-router-dom'

import { PublicLayout } from '../layouts/PublicLayout'
import { AdminLayout } from '../layouts/AdminLayout'
import { ProviderLayout } from '../layouts/ProviderLayout'
import { HomePage } from '../pages/public/HomePage'
import { LoginPage } from '../pages/auth/LoginPage'
import { RegisterPage } from '../pages/auth/RegisterPage'
import { VerifyOtpPage } from '../pages/auth/VerifyOtpPage'
import { ForgotPasswordPage } from '../pages/auth/ForgotPasswordPage'
import { ProviderApplyPage } from '../pages/provider/ProviderApplyPage'
import { ProviderVerifyOtpPage } from '../pages/provider/ProviderVerifyOtpPage'
import { ProviderLoginPage } from '../pages/provider/ProviderLoginPage'
import { ProviderDashboardPage } from '../pages/provider/ProviderDashboardPage'
import { ProviderProfilePage } from '../pages/provider/ProviderProfilePage'
import { ProviderServicesPage } from '../pages/provider/ProviderServicesPage'
import { ProviderAvailabilityPage } from '../pages/provider/ProviderAvailabilityPage'
import { ProviderBookingsPage } from '../pages/provider/ProviderBookingsPage'
import { ProviderReviewsPage } from '../pages/provider/ProviderReviewsPage'
import { ProviderChatPage } from '../pages/provider/ProviderChatPage'
import { ProviderEarningsPage } from '../pages/provider/ProviderEarningsPage'
import { AdminLoginPage } from '../pages/admin/AdminLoginPage'
import { AdminDashboardPage } from '../pages/admin/AdminDashboardPage'
import { AdminCategoriesPage } from '../pages/admin/AdminCategoriesPage'
import { AdminProviderApplicationsPage } from '../pages/admin/AdminProviderApplicationsPage'
import { AdminBookingsPage } from '../pages/admin/AdminBookingsPage'
import { AdminBookingDetailPage } from '../pages/admin/AdminBookingDetailPage'
import { AdminPaymentsPage } from '../pages/admin/AdminPaymentsPage'
import { AdminPaymentDetailPage } from '../pages/admin/AdminPaymentDetailPage'
import { AdminRefundsPage } from '../pages/admin/AdminRefundsPage'
import { AdminRefundDetailPage } from '../pages/admin/AdminRefundDetailPage'
import { AdminPayoutsPage } from '../pages/admin/AdminPayoutsPage'
import { AdminPayoutDetailPage } from '../pages/admin/AdminPayoutDetailPage'
import { AdminComplaintsPage } from '../pages/admin/AdminComplaintsPage'
import { AdminComplaintDetailPage } from '../pages/admin/AdminComplaintDetailPage'
import { AdminReviewsPage } from '../pages/admin/AdminReviewsPage'
import { AdminReportsPage } from '../pages/admin/AdminReportsPage'
import { AdminUsersPage } from '../pages/admin/AdminUsersPage'
import { CreateBookingPage } from '../pages/booking/CreateBookingPage'
import { BookingDetailPage } from '../pages/booking/BookingDetailPage'
import { PaymentResultPage } from '../pages/payment/PaymentResultPage'
import { CustomerBookingsPage } from '../pages/customer/CustomerBookingsPage'
import { CustomerPaymentHistoryPage } from '../pages/customer/CustomerPaymentHistoryPage'
import { CustomerComplaintsPage } from '../pages/customer/CustomerComplaintsPage'
import { CustomerComplaintDetailPage } from '../pages/customer/CustomerComplaintDetailPage'
import { CustomerProfilePage } from '../pages/customer/CustomerProfilePage'
import { CustomerAddressesPage } from '../pages/customer/CustomerAddressesPage'
import { CustomerFavoritesPage } from '../pages/customer/CustomerFavoritesPage'
import { CustomerMessagesPage } from '../pages/customer/CustomerMessagesPage'
import { ServiceSearchPage } from '../pages/catalog/ServiceSearchPage'
import { ServiceDetailPage } from '../pages/catalog/ServiceDetailPage'
import { ProviderPublicProfilePage } from '../pages/catalog/ProviderPublicProfilePage'
import { NotFoundPage } from '../pages/public/NotFoundPage'
import { PublicRoute } from '../routes/PublicRoute'
import { ProtectedRoute } from '../routes/ProtectedRoute'
import { AdminRoute } from '../routes/AdminRoute'
import { ProviderRoute } from '../routes/ProviderRoute'
import { ROLES } from '../constants/roles'

export const router = createBrowserRouter([
  {
    path: '/',
    element: <PublicLayout />,
    children: [
      {
        index: true,
        element: <HomePage />,
      },
      {
        path: 'services',
        element: <ServiceSearchPage />,
      },
      {
        path: 'services/:serviceId',
        element: <ServiceDetailPage />,
      },
      {
        path: 'providers/:providerId',
        element: <ProviderPublicProfilePage />,
      },
      {
        path: 'booking/new',
        element: (
          <ProtectedRoute allowedRoles={[ROLES.CUSTOMER]}>
            <CreateBookingPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'payments/result',
        element: (
          <ProtectedRoute allowedRoles={[ROLES.CUSTOMER]}>
            <PaymentResultPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'customer/profile',
        element: (
          <ProtectedRoute allowedRoles={[ROLES.CUSTOMER]}>
            <CustomerProfilePage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'customer/addresses',
        element: (
          <ProtectedRoute allowedRoles={[ROLES.CUSTOMER]}>
            <CustomerAddressesPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'customer/favorites',
        element: (
          <ProtectedRoute allowedRoles={[ROLES.CUSTOMER]}>
            <CustomerFavoritesPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'customer/bookings',
        element: (
          <ProtectedRoute allowedRoles={[ROLES.CUSTOMER]}>
            <CustomerBookingsPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'customer/bookings/new',
        element: (
          <ProtectedRoute allowedRoles={[ROLES.CUSTOMER]}>
            <CreateBookingPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'customer/bookings/:bookingId',
        element: (
          <ProtectedRoute allowedRoles={[ROLES.CUSTOMER]}>
            <BookingDetailPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'customer/payments',
        element: (
          <ProtectedRoute allowedRoles={[ROLES.CUSTOMER]}>
            <CustomerPaymentHistoryPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'customer/messages',
        element: (
          <ProtectedRoute allowedRoles={[ROLES.CUSTOMER]}>
            <CustomerMessagesPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'customer/messages/:conversationId',
        element: (
          <ProtectedRoute allowedRoles={[ROLES.CUSTOMER]}>
            <CustomerMessagesPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'customer/complaints',
        element: (
          <ProtectedRoute allowedRoles={[ROLES.CUSTOMER]}>
            <CustomerComplaintsPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'customer/complaints/:complaintId',
        element: (
          <ProtectedRoute allowedRoles={[ROLES.CUSTOMER]}>
            <CustomerComplaintDetailPage />
          </ProtectedRoute>
        ),
      },
    ],
  },
  {
    path: '/login',
    element: (
      <PublicRoute>
        <LoginPage />
      </PublicRoute>
    ),
  },
  {
    path: '/register',
    element: (
      <PublicRoute>
        <RegisterPage />
      </PublicRoute>
    ),
  },
  {
    path: '/verify-otp',
    element: (
      <PublicRoute>
        <VerifyOtpPage />
      </PublicRoute>
    ),
  },
  {
    path: '/forgot-password',
    element: (
      <PublicRoute>
        <ForgotPasswordPage />
      </PublicRoute>
    ),
  },
  {
    path: '/provider/apply',
    element: <ProviderApplyPage />,
  },
  {
    path: '/provider/verify-otp',
    element: <ProviderVerifyOtpPage />,
  },
  {
    path: '/provider/login',
    element: <ProviderLoginPage />,
  },
  {
    path: '/provider',
    element: (
      <ProviderRoute>
        <ProviderLayout />
      </ProviderRoute>
    ),
    children: [
      {
        index: true,
        element: <ProviderDashboardPage />,
      },
      {
        path: 'bookings',
        element: <ProviderBookingsPage />,
      },
      {
        path: 'services',
        element: <ProviderServicesPage />,
      },
      {
        path: 'availability',
        element: <ProviderAvailabilityPage />,
      },
      {
        path: 'reviews',
        element: <ProviderReviewsPage />,
      },
      {
        path: 'messages',
        element: <ProviderChatPage />,
      },
      {
        path: 'earnings',
        element: <ProviderEarningsPage />,
      },
      {
        path: 'profile',
        element: <ProviderProfilePage />,
      },
    ],
  },
  {
    path: '/admin/login',
    element: <AdminLoginPage />,
  },
  {
    path: '/admin',
    element: (
      <AdminRoute>
        <AdminLayout />
      </AdminRoute>
    ),
    children: [
      {
        index: true,
        element: <Navigate to="/admin/dashboard" replace />,
      },
      {
        path: 'dashboard',
        element: <AdminDashboardPage />,
      },
      {
        path: 'bookings',
        element: <AdminBookingsPage />,
      },
      {
        path: 'bookings/:bookingId',
        element: <AdminBookingDetailPage />,
      },
      {
        path: 'payments',
        element: <AdminPaymentsPage />,
      },
      {
        path: 'payments/:paymentId',
        element: <AdminPaymentDetailPage />,
      },
      {
        path: 'refunds',
        element: <AdminRefundsPage />,
      },
      {
        path: 'refunds/:refundId',
        element: <AdminRefundDetailPage />,
      },
      {
        path: 'payouts',
        element: <AdminPayoutsPage />,
      },
      {
        path: 'payouts/:payoutId',
        element: <AdminPayoutDetailPage />,
      },
      {
        path: 'complaints',
        element: <AdminComplaintsPage />,
      },
      {
        path: 'complaints/:complaintId',
        element: <AdminComplaintDetailPage />,
      },
      {
        path: 'reviews',
        element: <AdminReviewsPage />,
      },
      {
        path: 'reports',
        element: <AdminReportsPage />,
      },
      {
        path: 'categories',
        element: <AdminCategoriesPage />,
      },
      {
        path: 'provider-applications',
        element: <AdminProviderApplicationsPage />,
      },
      {
        path: 'users',
        element: <AdminUsersPage />,
      },
    ],
  },
  {
    path: '*',
    element: <NotFoundPage />,
  },
])

export default router
