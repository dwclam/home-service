import { useEffect, useMemo, useRef, useState } from 'react'
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react'

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const VI_DATE_RE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/
const WEEKDAY_HEADERS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']

const isValidCalendarDate = (year, month, day) => {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false
  }
  const date = new Date(year, month - 1, day)
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  )
}

const parseIsoParts = (isoStr) => {
  if (typeof isoStr !== 'string') return null
  const match = ISO_DATE_RE.exec(isoStr.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (!isValidCalendarDate(year, month, day)) return null
  return { year, month, day }
}

const formatIsoToVi = (isoStr) => {
  const parts = parseIsoParts(isoStr)
  if (!parts) return ''
  return `${String(parts.day).padStart(2, '0')}/${String(parts.month).padStart(2, '0')}/${parts.year}`
}

const parseViToIso = (rawText) => {
  if (typeof rawText !== 'string') return null
  const match = VI_DATE_RE.exec(rawText.trim())
  if (!match) return null
  const day = Number(match[1])
  const month = Number(match[2])
  const year = Number(match[3])
  if (!isValidCalendarDate(year, month, day)) return null
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

const getTodayIso = () => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

const resolveInitialViewMonth = (value, min) => {
  const fromValue = parseIsoParts(value)
  if (fromValue) return { year: fromValue.year, month: fromValue.month - 1 }
  const fromMin = parseIsoParts(min)
  if (fromMin) return { year: fromMin.year, month: fromMin.month - 1 }
  const now = new Date()
  return { year: now.getFullYear(), month: now.getMonth() }
}

/**
 * Ô nhập & chọn ngày theo chuẩn Việt Nam (dd/MM/yyyy) có Popover lịch tháng tiếng Việt.
 * Giá trị vào/ra luôn là chuỗi ISO `YYYY-MM-DD` (hoặc `""`).
 */
export const DateInputVi = ({
  id,
  value = '',
  onChange,
  onBlur,
  min = '',
  max = '',
  allowClear = false,
  size = 'md',
  popoverAlign = 'left',
  dialogLabel = 'Chọn ngày thực hiện',
  highlightedDates,
  hasError = false,
  error = false,
  disabled = false,
  placeholder = 'dd/mm/yyyy',
  className = '',
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
}) => {
  const isError = Boolean(hasError || error)
  const containerRef = useRef(null)
  const [todayIso] = useState(getTodayIso)

  const [inputText, setInputText] = useState(() => formatIsoToVi(value))
  const [prevValue, setPrevValue] = useState(value)
  const [isOpen, setIsOpen] = useState(false)
  const [viewMonth, setViewMonth] = useState(() =>
    resolveInitialViewMonth(value, min)
  )

  if (value !== prevValue) {
    setPrevValue(value)
    setInputText(formatIsoToVi(value))
  }

  const highlightedSet = useMemo(() => {
    if (!highlightedDates) return new Set()
    if (highlightedDates instanceof Set) return highlightedDates
    return new Set(highlightedDates)
  }, [highlightedDates])

  const minParts = useMemo(() => parseIsoParts(min), [min])
  const maxParts = useMemo(() => parseIsoParts(max), [max])

  useEffect(() => {
    if (!isOpen) return undefined

    const handleMouseDown = (event) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target)
      ) {
        setIsOpen(false)
      }
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsOpen(false)
      }
    }

    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  const openPopover = () => {
    if (disabled) return
    setViewMonth(resolveInitialViewMonth(value, min))
    setIsOpen(true)
  }

  const togglePopover = () => {
    if (disabled) return
    if (isOpen) {
      setIsOpen(false)
    } else {
      openPopover()
    }
  }

  const isWithinBounds = (isoDate) =>
    (!min || isoDate >= min) && (!max || isoDate <= max)

  const handleInputChange = (event) => {
    const raw = event.target.value
    setInputText(raw)

    if (allowClear && raw.trim() === '') {
      onChange?.('')
      return
    }

    const parsedIso = parseViToIso(raw)
    if (parsedIso && isWithinBounds(parsedIso)) {
      const parts = parseIsoParts(parsedIso)
      if (parts) {
        setViewMonth({ year: parts.year, month: parts.month - 1 })
      }
      onChange?.(parsedIso)
    }
  }

  const handleInputBlur = (event) => {
    if (allowClear && inputText.trim() === '') {
      if (value !== '') {
        onChange?.('')
      }
      onBlur?.(event)
      return
    }

    const parsedIso = parseViToIso(inputText)
    if (parsedIso && isWithinBounds(parsedIso)) {
      setInputText(formatIsoToVi(parsedIso))
      if (parsedIso !== value) {
        onChange?.(parsedIso)
      }
    } else {
      setInputText(formatIsoToVi(value))
    }
    onBlur?.(event)
  }

  const handleSelectDay = (isoDate) => {
    if (disabled || !isWithinBounds(isoDate)) return
    setInputText(formatIsoToVi(isoDate))
    onChange?.(isoDate)
    onBlur?.()
    setIsOpen(false)
  }

  const canGoPrevMonth = useMemo(() => {
    if (!minParts) return true
    if (viewMonth.year > minParts.year) return true
    return viewMonth.year === minParts.year && viewMonth.month > minParts.month - 1
  }, [minParts, viewMonth])

  const canGoNextMonth = useMemo(() => {
    if (!maxParts) return true
    if (viewMonth.year < maxParts.year) return true
    return viewMonth.year === maxParts.year && viewMonth.month < maxParts.month - 1
  }, [maxParts, viewMonth])

  const handlePrevMonth = () => {
    if (!canGoPrevMonth) return
    setViewMonth((prev) =>
      prev.month === 0
        ? { year: prev.year - 1, month: 11 }
        : { year: prev.year, month: prev.month - 1 }
    )
  }

  const handleNextMonth = () => {
    if (!canGoNextMonth) return
    setViewMonth((prev) =>
      prev.month === 11
        ? { year: prev.year + 1, month: 0 }
        : { year: prev.year, month: prev.month + 1 }
    )
  }

  const calendarCells = useMemo(() => {
    const { year, month } = viewMonth
    const firstWeekday = new Date(year, month, 1).getDay()
    const leadingBlanks = (firstWeekday + 6) % 7
    const daysInMonth = new Date(year, month + 1, 0).getDate()

    const cells = []
    for (let i = 0; i < leadingBlanks; i += 1) {
      cells.push({ type: 'blank', key: `blank-${i}` })
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
      cells.push({ type: 'day', key: iso, day, iso })
    }
    return cells
  }, [viewMonth])

  const stateClasses = isError
    ? 'border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20'
    : 'border-[#dce7f5] focus:border-primary-500 focus:ring-2 focus:ring-primary-500/15'

  const sizeClasses =
    size === 'sm' ? 'h-9 text-sm pl-3 pr-9' : 'h-10 text-[15px] pl-3 pr-10'

  const popoverAlignClass = popoverAlign === 'right' ? 'right-0' : 'left-0'

  return (
    <div ref={containerRef} className={`relative w-full font-sans ${className}`.trim()}>
      <div className="relative flex items-center w-full">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={inputText}
          disabled={disabled}
          placeholder={placeholder}
          aria-invalid={ariaInvalid ?? (isError ? 'true' : 'false')}
          aria-describedby={ariaDescribedBy}
          onFocus={openPopover}
          onClick={openPopover}
          onChange={handleInputChange}
          onBlur={handleInputBlur}
          className={`w-full font-sans tabular-nums text-ink bg-white rounded-[6px] border outline-none transition-colors duration-150 placeholder:text-neutral-400 disabled:bg-neutral-50 disabled:text-neutral-400 disabled:cursor-not-allowed ${sizeClasses} ${stateClasses}`}
        />

        <button
          type="button"
          disabled={disabled}
          onClick={togglePopover}
          aria-label="Mở lịch chọn ngày"
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          className="absolute right-1.5 flex h-7 w-7 items-center justify-center rounded text-neutral-500 hover:bg-neutral-100 hover:text-ink transition-colors cursor-pointer disabled:text-neutral-300 disabled:cursor-not-allowed outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25"
        >
          <Calendar className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {isOpen && !disabled && (
        <div
          role="dialog"
          aria-label={dialogLabel}
          className={`nestify-modal-pop absolute ${popoverAlignClass} top-full mt-1.5 z-40 w-72 max-w-[calc(100vw-2rem)] bg-white rounded-[8px] border border-[#dce7f5] shadow-lg p-3`}
        >
          <div className="flex items-center justify-between mb-2.5">
            <button
              type="button"
              disabled={!canGoPrevMonth}
              onClick={handlePrevMonth}
              aria-label="Tháng trước"
              className="flex h-8 w-8 items-center justify-center rounded-md text-neutral-600 hover:bg-neutral-100 hover:text-ink transition-colors cursor-pointer disabled:text-neutral-300 disabled:hover:bg-transparent disabled:cursor-not-allowed outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>

            <span className="text-sm font-semibold text-ink tabular-nums">
              Tháng {String(viewMonth.month + 1).padStart(2, '0')} / {viewMonth.year}
            </span>

            <button
              type="button"
              disabled={!canGoNextMonth}
              onClick={handleNextMonth}
              aria-label="Tháng sau"
              className="flex h-8 w-8 items-center justify-center rounded-md text-neutral-600 hover:bg-neutral-100 hover:text-ink transition-colors cursor-pointer disabled:text-neutral-300 disabled:hover:bg-transparent disabled:cursor-not-allowed outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 mb-1 text-center">
            {WEEKDAY_HEADERS.map((label) => (
              <span
                key={label}
                className="text-[11px] font-medium text-neutral-400 py-1 select-none"
              >
                {label}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {calendarCells.map((cell) => {
              if (cell.type === 'blank') {
                return <span key={cell.key} aria-hidden="true" />
              }

              const isDayDisabled = Boolean(
                (min && cell.iso < min) || (max && cell.iso > max)
              )
              const isSelected = value === cell.iso
              const isHighlighted =
                !isDayDisabled && highlightedSet.has(cell.iso)
              const isToday = cell.iso === todayIso

              let dayClasses =
                'text-ink hover:bg-neutral-100 cursor-pointer'
              if (isDayDisabled) {
                dayClasses = 'text-neutral-300 cursor-not-allowed'
              } else if (isSelected) {
                dayClasses =
                  'bg-primary-500 text-white font-semibold cursor-pointer'
              } else if (isHighlighted) {
                dayClasses =
                  'font-semibold text-primary-700 hover:bg-primary-50 cursor-pointer'
              }

              return (
                <button
                  key={cell.key}
                  type="button"
                  disabled={isDayDisabled}
                  onClick={() => handleSelectDay(cell.iso)}
                  aria-label={`Ngày ${formatIsoToVi(cell.iso)}`}
                  aria-pressed={isSelected}
                  className={`relative h-9 w-full rounded-md text-xs tabular-nums flex flex-col items-center justify-center transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25 ${dayClasses} ${
                    isToday && !isSelected && !isDayDisabled
                      ? 'ring-1 ring-inset ring-neutral-200'
                      : ''
                  }`}
                >
                  <span>{cell.day}</span>
                  {isHighlighted && !isSelected && (
                    <span
                      className="w-1 h-1 rounded-full bg-primary-500 mt-0.5"
                      aria-hidden="true"
                    />
                  )}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

export default DateInputVi
