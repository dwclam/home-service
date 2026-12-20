function searchable(value) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd')
}

export function buildCategoryTree(categories) {
  const byId = new Map(categories.map(category => [category.id, category]))
  const groups = new Map()
  for (const category of categories) {
    const parent = byId.has(category.parentId) ? category.parentId : null
    if (!groups.has(parent)) groups.set(parent, [])
    groups.get(parent).push(category)
  }
  for (const siblings of groups.values()) {
    siblings.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.id - b.id)
  }

  const rows = []
  const visited = new Set()
  function visit(category, ancestors) {
    if (visited.has(category.id)) return
    visited.add(category.id)
    const children = groups.get(category.id) ?? []
    rows.push({ category, ancestors, children })
    for (const child of children) visit(child, [...ancestors, category])
  }
  for (const root of groups.get(null) ?? []) visit(root, [])
  // Vẫn cho phép sửa dữ liệu cũ nếu có nhánh bị mất gốc.
  for (const category of categories) visit(category, [])

  return {
    rows,
    byId,
    branches: rows.filter(row => row.children.length).map(row => row.category.id),
    rootCount: rows.filter(row => !row.ancestors.length).length,
    activeCount: categories.filter(category => category.active).length,
  }
}

export function categoryFilter(status, keyword) {
  const query = searchable(keyword.trim())
  if (status === 'ALL' && !query) return null
  return category => {
    if (status !== 'ALL' && category.active !== (status === 'ACTIVE')) return false
    return !query || searchable(category.name).includes(query) || category.slug.toLowerCase().includes(query)
  }
}
