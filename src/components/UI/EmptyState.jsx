import React from 'react'
import { PackageSearch } from 'lucide-react'

export default function EmptyState({ title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-center px-4">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-sky-100 text-sky-600">
        <PackageSearch size={28} />
      </div>
      <h3 className="font-display font-semibold text-lg text-ink">{title}</h3>
      {description && <p className="text-ink/60 max-w-sm">{description}</p>}
      {action}
    </div>
  )
}
