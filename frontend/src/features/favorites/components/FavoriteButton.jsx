import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Heart } from 'lucide-react'
import toast from 'react-hot-toast'

import { useAuthStore } from '../../auth/authStore'
import { ROLES } from '../../../constants/roles'
import { useFavoriteStore } from '../favoriteStore'

/**
 * Nút tim lưu Dịch vụ / Thợ yêu thích (Airbnb / TaskRabbit UX pattern):
 * - Optimistic toggle tức thì kèm hiệu ứng nhịp tim (scale pop).
 * - Khách chưa đăng nhập: nhắc nhẹ và điều hướng /login giữ nguyên trang hiện tại.
 * - Vai trò không phải CUSTOMER (Admin / Provider): tự ẩn gọn gàng.
 */
export const FavoriteButton = ({
  type = 'service',
  itemId,
  variant = 'overlay',
  className = '',
  onToggled,
  notifyOnRemove = true,
}) => {
  const navigate = useNavigate()
  const location = useLocation()
  const { isAuthenticated, account } = useAuthStore()
  const serviceIds = useFavoriteStore((s) => s.serviceIds)
  const providerIds = useFavoriteStore((s) => s.providerIds)
  const toggleServiceFavorite = useFavoriteStore((s) => s.toggleServiceFavorite)
  const toggleProviderFavorite = useFavoriteStore((s) => s.toggleProviderFavorite)

  const [isPopping, setIsPopping] = useState(false)
  const [isPending, setIsPending] = useState(false)

  const numericId = Number(itemId)
  if (!Number.isFinite(numericId) || numericId <= 0) return null

  if (isAuthenticated && account?.accountType !== ROLES.CUSTOMER) {
    return null
  }

  const isSaved =
    type === 'provider'
      ? providerIds.includes(numericId)
      : serviceIds.includes(numericId)

  const handleClick = async (event) => {
    event.preventDefault()
    event.stopPropagation()

    if (!isAuthenticated) {
      toast('Đăng nhập để lưu dịch vụ & thợ yêu thích của bạn.', {
        icon: '❤️',
      })
      navigate('/login', { state: { from: location } })
      return
    }

    if (isPending) return
    setIsPending(true)
    setIsPopping(true)
    window.setTimeout(() => setIsPopping(false), 260)

    try {
      const result =
        type === 'provider'
          ? await toggleProviderFavorite(numericId)
          : await toggleServiceFavorite(numericId)

      onToggled?.(result.saved)

      if (result.saved) {
        toast.success(
          type === 'provider'
            ? 'Đã lưu vào danh sách thợ quen.'
            : 'Đã lưu vào Dịch vụ yêu thích.'
        )
      } else if (notifyOnRemove) {
        toast(
          type === 'provider'
            ? 'Đã bỏ lưu khỏi danh sách thợ quen.'
            : 'Đã bỏ lưu khỏi Dịch vụ yêu thích.',
          { duration: 2200 }
        )
      }
    } catch (error) {
      toast.error(
        error?.response?.data?.message ||
          'Không thể cập nhật danh sách yêu thích lúc này.'
      )
    } finally {
      setIsPending(false)
    }
  }

  const label =
    type === 'provider'
      ? isSaved
        ? 'Đã lưu thợ quen'
        : 'Lưu thợ quen'
      : isSaved
        ? 'Đã lưu yêu thích'
        : 'Lưu yêu thích'

  if (variant === 'button') {
    return (
      <button
        type="button"
        onClick={handleClick}
        aria-pressed={isSaved}
        aria-label={label}
        title={label}
        className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg border px-3.5 text-sm font-semibold transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-rose-500/30 ${
          isSaved
            ? 'border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100/80'
            : 'border-[#dce7f5] bg-white text-neutral-700 hover:border-rose-200 hover:bg-rose-50/50 hover:text-rose-600'
        } ${className}`}
      >
        <Heart
          className={`h-4 w-4 shrink-0 transition-transform duration-200 ${
            isPopping ? 'scale-125' : 'scale-100'
          } ${isSaved ? 'fill-rose-500 text-rose-500' : ''}`}
          aria-hidden="true"
        />
        <span>{isSaved ? (type === 'provider' ? 'Đã lưu thợ' : 'Đã lưu') : (type === 'provider' ? 'Lưu thợ quen' : 'Lưu')}</span>
      </button>
    )
  }

  // Default: Airbnb-style high-contrast floating overlay heart on media cards
  return (
    <button
      type="button"
      onClick={handleClick}
      aria-pressed={isSaved}
      aria-label={label}
      title={label}
      className={`group/fav flex h-8 w-8 items-center justify-center rounded-full border transition-all duration-200 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40 ${
        isSaved
          ? 'border-white/90 bg-white/95 text-rose-500 shadow-sm hover:scale-105'
          : 'border-white/40 bg-ink/40 text-white backdrop-blur-xs hover:bg-ink/60 hover:scale-105'
      } ${className}`}
    >
      <Heart
        className={`h-4 w-4 transition-transform duration-200 ${
          isPopping ? 'scale-125' : 'scale-100'
        } ${isSaved ? 'fill-rose-500 text-rose-500' : 'stroke-[2.1]'}`}
        aria-hidden="true"
      />
    </button>
  )
}

export default FavoriteButton
