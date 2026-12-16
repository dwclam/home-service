import { ChevronDown, Clock } from 'lucide-react'

/**
 * Ô chọn khung giờ chuẩn 24 giờ (`HH:mm`), đồng bộ thiết kế với `<Input>` và không phụ thuộc `<input type="time">` gốc của trình duyệt.
 */
export const TimeSelect24h = ({
  id,
  value = '',
  onChange,
  onBlur,
  options = [],
  hasError = false,
  error = false,
  disabled = false,
  placeholder = 'Chọn khung giờ (24h)',
  emptyLabel = 'Không có giờ rảnh trong ngày này',
  className = '',
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
}) => {
  const isError = Boolean(hasError || error)
  const normalizedOptions = Array.isArray(options) ? options : []
  const hasOptions = normalizedOptions.length > 0
  const isSelectDisabled = Boolean(disabled || !hasOptions)
  const selectValue =
    hasOptions && normalizedOptions.includes(value) ? value : ''

  const stateClasses = isError
    ? 'border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20'
    : 'border-[#dce7f5] focus:border-primary-500 focus:ring-2 focus:ring-primary-500/15'

  const selectClasses = [
    'w-full h-10 pl-10 pr-9 text-[15px] font-sans tabular-nums bg-white rounded-[6px] border outline-none appearance-none cursor-pointer',
    'transition-colors duration-150',
    'disabled:bg-neutral-50 disabled:text-neutral-400 disabled:cursor-not-allowed',
    selectValue ? 'text-ink' : 'text-neutral-400',
    stateClasses,
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className="relative flex items-center w-full font-sans">
      <Clock
        className="w-4 h-4 text-neutral-400 pointer-events-none absolute left-3 shrink-0"
        aria-hidden="true"
      />

      <select
        id={id}
        value={selectValue}
        disabled={isSelectDisabled}
        aria-invalid={ariaInvalid ?? (isError ? 'true' : 'false')}
        aria-describedby={ariaDescribedBy}
        onChange={(event) => onChange?.(event.target.value)}
        onBlur={onBlur}
        className={selectClasses}
      >
        <option value="">
          {hasOptions ? placeholder : emptyLabel}
        </option>
        {normalizedOptions.map((timeStr) => (
          <option key={timeStr} value={timeStr} className="text-ink">
            {timeStr}
          </option>
        ))}
      </select>

      <ChevronDown
        className="w-4 h-4 text-neutral-400 pointer-events-none absolute right-3 shrink-0"
        aria-hidden="true"
      />
    </div>
  )
}

export default TimeSelect24h
