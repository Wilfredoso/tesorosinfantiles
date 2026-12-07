// V7-1 — Guardado de store_settings (fila única id = 1), en un solo lugar.
// Misma lógica que usaban los controles de V6: update; si la fila aún no existe (instalaciones antiguas), insert.
import { supabase } from './supabase.js'

// Columna inexistente (falta una migración): Postgres 42703 / PostgREST PGRST204
export const MISSING_COLUMN_CODES = ['42703', 'PGRST204']
export const isMissingColumnError = (error) => MISSING_COLUMN_CODES.includes(error?.code)

// Devuelve { data, error }. data = fila completa actualizada (para applySettings).
export async function saveStoreSettings(payload, client = supabase) {
  let { data, error } = await client.from('store_settings').update(payload).eq('id', 1).select().maybeSingle()
  if (!error && !data) {
    ;({ data, error } = await client.from('store_settings').insert({ id: 1, ...payload }).select().single())
  }
  if (!error && !data) error = { message: 'Sin respuesta al guardar la configuración' }
  return { data: data || null, error: error || null }
}
