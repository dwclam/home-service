import { useEffect, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Info, X } from 'lucide-react'
import { FormField } from '../../../components/ui/FormField'
import { Input } from '../../../components/ui/Input'
import { ChoiceMenu } from '../bookings/BookingToolbar'
import { createAdminCategory, updateAdminCategory } from '../categoryApi'
import { categorySchema, slugifyVietnamese } from '../categorySchemas'
import { CategoryIcon, CategoryIconPicker } from './CategoryIcon'

function CategoryDialog({ title, children, footer, busy, onClose, cancelLabel = 'Hủy' }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    dialog.querySelector('input')?.focus()
    return () => dialog.close()
  }, [])

  return (
    <dialog className="ov-dialog cat-dialog" ref={ref} aria-label={title}
      onCancel={event => {
        event.preventDefault()
        if (!busy) onClose()
      }}
      onClick={event => {
        if (!busy && event.target === ref.current) onClose()
      }}>
      <div>
        <div className="ov-cap">
          <h2 className="font-display">{title}</h2>
          <button aria-label="Đóng hộp thoại" onClick={onClose} disabled={busy}><X size={19} /></button>
        </div>
        <div className="cat-body">{children}</div>
        <footer>
          <button className="ov-btn" disabled={busy} onClick={onClose}>{cancelLabel}</button>
          {footer}
        </footer>
      </div>
    </dialog>
  )
}

function ParentPicker({ rows, category, selected, onSelect }) {
  const options = rows
    .filter(({ category: item, ancestors }) => !category ||
      (item.id !== category.id && !ancestors.some(parent => parent.id === category.id)))
    .map(({ category: item, ancestors }) => [
      item.id,
      <span style={{ paddingLeft: Math.min(ancestors.length, 3) * 15 }}>
        {item.name}{!item.active && ' · Tạm ẩn'}
      </span>,
    ])
  const parent = rows.find(row => row.category.id === selected)
  const hidden = parent && [...parent.ancestors, parent.category].find(item => !item.active)
  return (
    <div onKeyDown={event => {
      if (event.key === 'Escape' && event.currentTarget.querySelector('[role=menu]')) event.preventDefault()
    }}>
      <p className="mb-1.5 font-medium text-ink">Danh mục cha</p>
      <ChoiceMenu className="cat-parent" buttonClassName="ov-btn" label="Danh mục cha"
        options={[[null, 'Không có'], ...options]} selected={selected} onSelect={onSelect}>
        <span><span className="sr-only">Danh mục cha </span>{parent?.category.name ?? 'Không có'}</span>
      </ChoiceMenu>
      {hidden && (
        <p className="cat-warning" role="status">
          <Info size={16} /> “{hidden.name}” đang tạm ẩn. Khách chưa thấy danh mục này trong danh sách dịch vụ.
        </p>
      )}
    </div>
  )
}

export function CategoryEditor({ tree, category, parentId = null, onClose, onSaved }) {
  const [autoSlug, setAutoSlug] = useState(!category)
  const { register, handleSubmit, control, setValue, getValues, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(categorySchema),
    mode: 'onTouched',
    defaultValues: {
      name: category?.name ?? '',
      slug: category?.slug ?? '',
      description: category?.description ?? '',
      iconName: category?.iconName || 'Zap',
      parentId: category?.parentId ?? parentId,
      sortOrder: category ? category.sortOrder ?? 0 : tree.rows.length + 1,
    },
  })
  const [selected, icon, description] = useWatch({ control, name: ['parentId', 'iconName', 'description'] })
  const title = category ? 'Chỉnh sửa danh mục' : parentId ? 'Thêm danh mục con' : 'Thêm danh mục'

  function generateSlug(name) {
    setValue('slug', slugifyVietnamese(name), { shouldValidate: true })
  }

  async function submit(values) {
    try {
      const saved = category
        ? await updateAdminCategory(category.id, values)
        : await createAdminCategory(values)
      onSaved(saved)
    } catch (error) {
      setError('root', { message: error.response?.data?.message || 'Không thể lưu danh mục. Vui lòng thử lại.' })
    }
  }

  return (
    <CategoryDialog title={title} onClose={onClose} busy={isSubmitting} footer={
      <button className="ov-btn ov-primary" type="submit" form="cat-editor" disabled={isSubmitting}>
        {isSubmitting ? 'Đang lưu…' : category ? 'Lưu thay đổi' : 'Tạo danh mục'}
      </button>
    }>
      <form id="cat-editor" onSubmit={handleSubmit(submit)} noValidate>
        <fieldset disabled={isSubmitting} className="space-y-3.5">
          <FormField label="Tên danh mục" htmlFor="cat-name" required error={errors.name?.message}>
            <Input {...register('name', { onChange: event => {
              if (autoSlug) generateSlug(event.target.value)
            } })} placeholder="Vệ sinh điều hòa" maxLength={100} />
          </FormField>
          <FormField label="Slug" htmlFor="cat-slug" required error={errors.slug?.message} labelAction={
            <button type="button" className="cat-regen" onClick={() => {
              setAutoSlug(true)
              generateSlug(getValues('name'))
            }}>Tạo lại từ tên</button>
          }>
            <Input {...register('slug', { onChange: () => setAutoSlug(false) })}
              spellCheck={false} placeholder="ve-sinh-dieu-hoa" maxLength={120} />
          </FormField>
          <ParentPicker rows={tree.rows} category={category} selected={selected}
            onSelect={id => setValue('parentId', id)} />
          <CategoryIconPicker value={icon} onChange={name => setValue('iconName', name)} />
          <FormField label="Mô tả" htmlFor="cat-description" error={errors.description?.message}
            labelAction={<span className="text-xs text-neutral-500">{description.length}/500</span>}>
            <textarea {...register('description')} rows={2} maxLength={500}
              placeholder="Các dịch vụ trong danh mục này" />
          </FormField>
        </fieldset>
        {errors.root && <p className="mt-3 text-red-600" role="alert">{errors.root.message}</p>}
      </form>
    </CategoryDialog>
  )
}

export function CategoryBlockedDialog({ category, blockers, onReveal, onClose }) {
  const hiding = category.active
  return (
    <CategoryDialog title={hiding ? 'Còn danh mục con đang hoạt động' : 'Danh mục cha đang tạm ẩn'}
      onClose={onClose} cancelLabel="Đóng" footer={
        <button className="ov-btn ov-primary" onClick={() => onReveal(hiding ? category : blockers[0])}>
          {hiding ? 'Xem danh mục con' : 'Xem danh mục cha'}
        </button>
      }>
      <p>{hiding ? 'Hãy tạm ẩn các danh mục con đang hoạt động trước khi ẩn ' : 'Hãy kích hoạt danh mục cha trước khi bật '}
        <strong>{category.name}</strong>.
      </p>
      <ul className="cat-blocked">
        {blockers.map(item => <li key={item.id}><CategoryIcon name={item.iconName} />{item.name}</li>)}
      </ul>
    </CategoryDialog>
  )
}
