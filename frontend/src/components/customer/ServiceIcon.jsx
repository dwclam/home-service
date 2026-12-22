import { Wrench } from 'lucide-react'

const drawings = {
  ac: (
    <>
      <rect x="4" y="9" width="46" height="23" rx="5"/>
      <path d="M10 32v-7h34v7M36 17h6M16 38q0 5-5 7m16-7v9m11-9q0 5 5 7"/>
    </>
  ),
  sofa: (
    <>
      <path d="M9 23v-6a7 7 0 0 1 7-7h22a7 7 0 0 1 7 7v6M27 10v19M14 30v-2a5 5 0 0 0-10 0v7q0 5 5 5h36q5 0 5-5v-7a5 5 0 0 0-10 0v2H14ZM10 40v5m34-5v5"/>
    </>
  ),
  wash: (
    <>
      <rect x="10" y="5" width="34" height="44" rx="4"/>
      <path d="M10 16h34m-28-5h7m11 0h.1m4 0h.1"/>
      <circle cx="27" cy="32" r="10.5"/>
      <path d="M17 32q5-4 10 0t10 0"/>
    </>
  ),
  plant: (
    <>
      <path d="M27 31v-6q-1-18 18-18 0 18-18 18Zm0 2Q26 14 9 15q0 16 18 16m0 0L17 22m10 3 10-10"/>
      <rect x="12" y="33" width="30" height="5.5" rx="2"/>
      <path d="m15 38.5 3 10h18l3-10"/>
    </>
  ),
  clean: (
    <>
      <path d="M3 19 22 5l15 11M8 16v6m23-10v7M8 27a5 5 0 0 1 7-5 7 7 0 0 1 13 5"/>
      <rect x="5" y="27" width="27" height="5.5" rx="2"/>
      <path d="m8 33 3 15h16l2-15m17-24-6 26m-9 13 5-11q4-4 9 0l5 11Z"/>
    </>
  ),
  light: (
    <>
      <path d="M27 4v7m-6 6v-2q0-4 4-4h4q4 0 4 4v2M8 31l11-14h16l11 14ZM20 31a7 7 0 0 0 14 0M17 40l-4 4m14-1v6m10-9 4 4"/>
    </>
  ),
}

// Bookings and payments share the service title snapshot.
const servicePatterns = [
  [/dieu hoa|may lanh/, drawings.ac],
  [/sofa|ghe boc|ghe ni/, drawings.sofa],
  [/may giat|giat say/, drawings.wash],
  [/cay canh|cham soc cay|lam vuon/, drawings.plant],
  [/\bden\b|chieu sang/, drawings.light],
  [/ve sinh|don dep|don nha|lau don|lam sach/, drawings.clean],
]

export function ServiceIcon({ title }) {
  const normalized = (title ?? '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd')
  const drawing = servicePatterns.find(([pattern]) => pattern.test(normalized))?.[1]
  return (
    <span className="ph-service-icon" aria-hidden="true">
      {drawing ? (
        <svg viewBox="0 0 54 54" fill="none" stroke="currentColor" strokeWidth="2.35" strokeLinecap="round" strokeLinejoin="round">
          {drawing}
        </svg>
      ) : (
        <Wrench strokeWidth={1.15} />
      )}
    </span>
  )
}
