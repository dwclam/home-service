import {
  Briefcase, Compass, Droplets, GraduationCap, Hammer, Home, Layers, Paintbrush,
  PawPrint, Scissors, Shield, Sparkles, Truck, Wrench, Zap,
} from 'lucide-react'

const icons = {
  Sparkles: [Sparkles, 'Vệ sinh'],
  Home: [Home, 'Nhà ở'],
  Droplets: [Droplets, 'Nước'],
  Zap: [Zap, 'Điện'],
  Wrench: [Wrench, 'Sửa chữa'],
  Hammer: [Hammer, 'Lắp đặt'],
  Paintbrush: [Paintbrush, 'Sơn'],
  Truck: [Truck, 'Vận chuyển'],
  PawPrint: [PawPrint, 'Thú cưng'],
  Scissors: [Scissors, 'Cắt tỉa'],
  GraduationCap: [GraduationCap, 'Giáo dục'],
  Shield: [Shield, 'Bảo vệ'],
  Briefcase: [Briefcase, 'Công việc'],
  Compass: [Compass, 'Định hướng'],
}

export function CategoryIcon({ name }) {
  const Icon = icons[name]?.[0] ?? Layers
  return <Icon size={18} aria-hidden="true" />
}

export function CategoryIconPicker({ value, onChange }) {
  return (
    <fieldset className="cat-icons">
      <legend>Biểu tượng <span>{icons[value]?.[1] ?? value}</span></legend>
      <div>
        {Object.entries(icons).map(([key, [Icon, label]]) => (
          <button key={key} type="button" aria-pressed={value === key} title={label}
            aria-label={'Chọn biểu tượng ' + label} onClick={() => onChange(key)}>
            <Icon size={18} />
          </button>
        ))}
      </div>
    </fieldset>
  )
}
