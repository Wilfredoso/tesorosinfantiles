// Pruebas unitarias (node:test) — V6. Cargador de módulos solo para pruebas:
//  · reemplaza src/lib/supabase.js por un cliente simulado (sin red ni variables de entorno);
//  · acepta las importaciones relativas sin extensión que Vite permite (p. ej. '../lib/supabase').
import { register } from 'node:module'
register('./hooks.mjs', import.meta.url)
