// Cliente simulado mínimo: las pruebas que necesitan datos pasan su propio cliente.
export const supabase = new Proxy({}, { get: () => () => { throw new Error('supabase no disponible en pruebas unitarias') } })
