import React from 'react'
import { Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'

export default function Logo({ className = '', light = false }) {
  return (
    <Link to="/" className={`flex items-center gap-2 group ${className}`}>
      <span className="relative flex h-9 w-9 items-center justify-center rounded-blob bg-coral-500 text-white shrink-0 transition group-hover:rotate-6">
        <Sparkles size={18} strokeWidth={2.5} />
      </span>
      <span className="font-display font-bold text-lg sm:text-xl leading-none">
        <span className={light ? 'text-white' : 'text-coral-600'}>Tesoros</span>{' '}
        <span className={light ? 'text-sun-400' : 'text-mint-600'}>Infantiles</span>
      </span>
    </Link>
  )
}
