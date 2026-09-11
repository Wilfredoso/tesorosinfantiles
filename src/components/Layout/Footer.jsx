import React from 'react'
import { MessageCircle, Instagram, Facebook, MapPin } from 'lucide-react'
import Logo from '../UI/Logo.jsx'
import { WHATSAPP_NUMBER } from '../../lib/whatsapp.js'

export default function Footer() {
  return (
    <footer className="mt-20 bg-ink text-cream/90">
      <div className="container-page py-12 grid gap-10 sm:grid-cols-2 md:grid-cols-4">
        <div>
          <Logo className="[&_span]:text-cream" />
          <p className="mt-3 text-sm text-cream/60 max-w-xs">
            Juguetes, libros, material escolar y experiencias de aprendizaje para acompañar a
            cada niño y niña en su desarrollo.
          </p>
        </div>

        <div>
          <h4 className="font-display font-semibold mb-3 text-sm tracking-wide">Categorías</h4>
          <ul className="space-y-2 text-sm text-cream/60">
            <li><a href="/tienda?categoria=juguetes" className="hover:text-coral-400">Juguetes</a></li>
            <li><a href="/tienda?categoria=libros" className="hover:text-coral-400">Libros</a></li>
            <li><a href="/tienda?categoria=material-escolar" className="hover:text-coral-400">Material escolar</a></li>
            <li><a href="/tienda?categoria=aprendizaje-y-desarrollo" className="hover:text-coral-400">Aprendizaje y desarrollo</a></li>
          </ul>
        </div>

        <div>
          <h4 className="font-display font-semibold mb-3 text-sm tracking-wide">Ayuda</h4>
          <ul className="space-y-2 text-sm text-cream/60">
            <li><a href="/tienda" className="hover:text-coral-400">Ver catálogo</a></li>
            <li><a href="/carrito" className="hover:text-coral-400">Mi carrito</a></li>
            <li><a href="/admin/login" className="hover:text-coral-400">Panel admin</a></li>
          </ul>
        </div>

        <div>
          <h4 className="font-display font-semibold mb-3 text-sm tracking-wide">Contacto</h4>
          <ul className="space-y-3 text-sm text-cream/60">
            <li className="flex items-center gap-2">
              <MessageCircle size={16} /> +591 {WHATSAPP_NUMBER.slice(3)}
            </li>
            <li className="flex items-center gap-2">
              <MapPin size={16} /> Cochabamba, Bolivia
            </li>
          </ul>
          <div className="flex gap-3 mt-4">
            <a href="#" aria-label="Instagram" className="h-9 w-9 flex items-center justify-center rounded-full bg-white/10 hover:bg-coral-500 transition"><Instagram size={16} /></a>
            <a href="#" aria-label="Facebook" className="h-9 w-9 flex items-center justify-center rounded-full bg-white/10 hover:bg-coral-500 transition"><Facebook size={16} /></a>
          </div>
        </div>
      </div>
      <div className="border-t border-white/10 py-4 text-center text-xs text-cream/40">
        © {new Date().getFullYear()} Tesoros Infantiles. Todos los derechos reservados.
      </div>
    </footer>
  )
}
