import { Check } from 'lucide-react'

const steps = ['Liên hệ', 'Dịch vụ', 'Xác thực']

export function ApplicationSteps({ current }) {
  return (
    <ol aria-label="Các bước đăng ký đối tác" className="flex items-center justify-between gap-1 text-[12px] font-medium sm:text-xs">
      {steps.map((label, index) => {
        const number = index + 1
        return (
          <li
            key={label}
            aria-current={number === current ? 'step' : undefined}
            className={`flex items-center gap-1 whitespace-nowrap sm:gap-2 ${number <= current ? 'text-primary-600' : 'text-neutral-500'}`}
          >
            {index > 0 && <span className="mr-1 hidden h-px w-4 bg-neutral-300 min-[370px]:block sm:w-7" />}
            <span className={`grid size-6 place-items-center rounded-full font-semibold ${number <= current ? 'bg-primary-600 text-white' : 'bg-neutral-100'}`}>
              {number < current ? <Check size={15} aria-label="Đã xong" /> : number}
            </span>
            {label}
          </li>
        )
      })}
    </ol>
  )
}
