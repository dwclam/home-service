const pad2 = (n) => String(n).padStart(2, '0')

export const toIsoLocalDate = (date) =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`

export const parseIsoLocalDate = (iso) => {
  if (!iso || typeof iso !== 'string') return null
  const parts = iso.split('-').map(Number)
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null
  const [y, m, d] = parts
  const dt = new Date(y, m - 1, d)
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    return null
  }
  return dt
}

export const formatIsoToViDate = (iso) => {
  const dt = parseIsoLocalDate(iso)
  if (!dt) return ''
  return `${pad2(dt.getDate())}/${pad2(dt.getMonth() + 1)}/${dt.getFullYear()}`
}

const getMonthBounds = (year, monthIndex0) => {
  const start = new Date(year, monthIndex0, 1)
  const end = new Date(year, monthIndex0 + 1, 0)
  return {
    from: toIsoLocalDate(start),
    to: toIsoLocalDate(end),
    label: `Tháng ${start.getMonth() + 1}/${start.getFullYear()}`,
  }
}

const getQuarterBounds = (year, quarterIndex0) => {
  const startMonth = quarterIndex0 * 3
  const start = new Date(year, startMonth, 1)
  const end = new Date(year, startMonth + 3, 0)
  const qNum = Math.floor(start.getMonth() / 3) + 1
  return {
    from: toIsoLocalDate(start),
    to: toIsoLocalDate(end),
    label: `Quý ${qNum}/${start.getFullYear()}`,
  }
}

const getYearBounds = (year) => ({
  from: `${year}-01-01`,
  to: `${year}-12-31`,
  label: `Năm ${year}`,
})

export const EARNINGS_PERIOD_KEYS = {
  THIS_MONTH: 'THIS_MONTH',
  LAST_MONTH: 'LAST_MONTH',
  THIS_QUARTER: 'THIS_QUARTER',
  THIS_YEAR: 'THIS_YEAR',
  LAST_YEAR: 'LAST_YEAR',
  ALL_TIME: 'ALL_TIME',
  CUSTOM: 'CUSTOM',
}

export const EARNINGS_PERIOD_PRESETS = [
  { key: EARNINGS_PERIOD_KEYS.THIS_MONTH, label: 'Tháng này' },
  { key: EARNINGS_PERIOD_KEYS.LAST_MONTH, label: 'Tháng trước' },
  { key: EARNINGS_PERIOD_KEYS.THIS_QUARTER, label: 'Quý này' },
  { key: EARNINGS_PERIOD_KEYS.THIS_YEAR, label: 'Năm nay' },
  { key: EARNINGS_PERIOD_KEYS.LAST_YEAR, label: 'Năm trước' },
  { key: EARNINGS_PERIOD_KEYS.ALL_TIME, label: 'Toàn thời gian' },
]

/**
 * Trả về khoảng thời gian hiện tại và khoảng kỳ liền trước tương ứng để so sánh.
 */
export const resolvePresetPeriod = (presetKey, nowDate = new Date()) => {
  const y = nowDate.getFullYear()
  const m = nowDate.getMonth()
  const q = Math.floor(m / 3)

  switch (presetKey) {
    case EARNINGS_PERIOD_KEYS.THIS_MONTH: {
      const current = getMonthBounds(y, m)
      const previous = getMonthBounds(y, m - 1)
      return {
        presetKey,
        from: current.from,
        to: current.to,
        currentLabel: current.label,
        comparison: {
          from: previous.from,
          to: previous.to,
          shortRef: 'so với tháng trước',
          periodLabel: previous.label,
        },
      }
    }

    case EARNINGS_PERIOD_KEYS.LAST_MONTH: {
      const current = getMonthBounds(y, m - 1)
      const previous = getMonthBounds(y, m - 2)
      return {
        presetKey,
        from: current.from,
        to: current.to,
        currentLabel: current.label,
        comparison: {
          from: previous.from,
          to: previous.to,
          shortRef: 'so với tháng trước đó',
          periodLabel: previous.label,
        },
      }
    }

    case EARNINGS_PERIOD_KEYS.THIS_QUARTER: {
      const current = getQuarterBounds(y, q)
      const previous = getQuarterBounds(y, q - 1)
      return {
        presetKey,
        from: current.from,
        to: current.to,
        currentLabel: current.label,
        comparison: {
          from: previous.from,
          to: previous.to,
          shortRef: 'so với quý trước',
          periodLabel: previous.label,
        },
      }
    }

    case EARNINGS_PERIOD_KEYS.THIS_YEAR: {
      const current = getYearBounds(y)
      const previous = getYearBounds(y - 1)
      return {
        presetKey,
        from: current.from,
        to: current.to,
        currentLabel: current.label,
        comparison: {
          from: previous.from,
          to: previous.to,
          shortRef: 'so với năm trước',
          periodLabel: previous.label,
        },
      }
    }

    case EARNINGS_PERIOD_KEYS.LAST_YEAR: {
      const current = getYearBounds(y - 1)
      const previous = getYearBounds(y - 2)
      return {
        presetKey,
        from: current.from,
        to: current.to,
        currentLabel: current.label,
        comparison: {
          from: previous.from,
          to: previous.to,
          shortRef: 'so với năm trước đó',
          periodLabel: previous.label,
        },
      }
    }

    case EARNINGS_PERIOD_KEYS.ALL_TIME:
    default:
      return {
        presetKey: EARNINGS_PERIOD_KEYS.ALL_TIME,
        from: '',
        to: '',
        currentLabel: 'Toàn thời gian',
        comparison: null,
      }
  }
}

/**
 * Xây dựng kỳ tùy chọn và tự động tính kỳ liền trước có cùng số ngày (nếu đủ cả from và to).
 */
export const resolveCustomPeriod = (fromIso, toIso) => {
  if (!fromIso && !toIso) {
    return resolvePresetPeriod(EARNINGS_PERIOD_KEYS.ALL_TIME)
  }

  const fromDate = parseIsoLocalDate(fromIso)
  const toDate = parseIsoLocalDate(toIso)

  if (fromDate && toDate && fromDate <= toDate) {
    const msPerDay = 24 * 60 * 60 * 1000
    const inclusiveDays =
      Math.round(
        (Date.UTC(toDate.getFullYear(), toDate.getMonth(), toDate.getDate()) -
          Date.UTC(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate())) /
          msPerDay
      ) + 1

    const prevEnd = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate() - 1)
    const prevStart = new Date(
      prevEnd.getFullYear(),
      prevEnd.getMonth(),
      prevEnd.getDate() - (inclusiveDays - 1)
    )
    const prevFromIso = toIsoLocalDate(prevStart)
    const prevToIso = toIsoLocalDate(prevEnd)

    return {
      presetKey: EARNINGS_PERIOD_KEYS.CUSTOM,
      from: fromIso,
      to: toIso,
      currentLabel: `${formatIsoToViDate(fromIso)} – ${formatIsoToViDate(toIso)}`,
      comparison: {
        from: prevFromIso,
        to: prevToIso,
        shortRef: `so với ${inclusiveDays} ngày trước`,
        periodLabel: `${formatIsoToViDate(prevFromIso)} – ${formatIsoToViDate(prevToIso)}`,
      },
    }
  }

  return {
    presetKey: EARNINGS_PERIOD_KEYS.CUSTOM,
    from: fromIso || '',
    to: toIso || '',
    currentLabel: fromIso
      ? `Từ ${formatIsoToViDate(fromIso)}`
      : `Đến ${formatIsoToViDate(toIso)}`,
    comparison: null,
  }
}

/**
 * Tính chênh lệch tuyệt đối và phần trăm tăng/giảm giữa kỳ hiện tại và kỳ trước.
 */
export const computePeriodDelta = (currentRaw, previousRaw) => {
  const current = Number(currentRaw || 0)
  const previous = Number(previousRaw || 0)
  const diffVnd = current - previous

  if (previous === 0 && current === 0) {
    return {
      direction: 'flat',
      diffVnd: 0,
      percent: 0,
      badgeText: '0%',
      isNewBaseline: false,
      previousVnd: 0,
    }
  }

  if (previous === 0 && current > 0) {
    return {
      direction: 'up',
      diffVnd,
      percent: null,
      badgeText: 'Mới phát sinh',
      isNewBaseline: true,
      previousVnd: 0,
    }
  }

  if (previous === 0 && current < 0) {
    return {
      direction: 'down',
      diffVnd,
      percent: null,
      badgeText: 'Giảm mới',
      isNewBaseline: true,
      previousVnd: 0,
    }
  }

  const rawPercent = (diffVnd / Math.abs(previous)) * 100
  const rounded = Math.round(rawPercent * 10) / 10
  const absFormatted = Number.isInteger(Math.abs(rounded))
    ? String(Math.abs(rounded))
    : Math.abs(rounded).toFixed(1).replace('.', ',')

  if (rounded > 0) {
    return {
      direction: 'up',
      diffVnd,
      percent: rounded,
      badgeText: `+${absFormatted}%`,
      isNewBaseline: false,
      previousVnd: previous,
    }
  }

  if (rounded < 0) {
    return {
      direction: 'down',
      diffVnd,
      percent: rounded,
      badgeText: `-${absFormatted}%`,
      isNewBaseline: false,
      previousVnd: previous,
    }
  }

  return {
    direction: 'flat',
    diffVnd,
    percent: 0,
    badgeText: '0%',
    isNewBaseline: false,
    previousVnd: previous,
  }
}
