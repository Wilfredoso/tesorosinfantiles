import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { PRODUCT_SELECT } from './useProducts.js'
import { applyAdminFilters, applyCategory, countsArgs, countsFromRows, sortOf } from '../lib/adminProducts.js'

// V7 · FASE 4: una página de productos del panel desde Supabase (filtros → total exacto → solo las filas de la
// página) y las cantidades por categoría (función 031, una sola consulta). Descarta respuestas viejas.
// Si la migración 031 aún no se ejecutó, las cantidades se calculan con una consulta liviana (solo category_id).
export function useAdminProducts(view, { pageSize, lowMax }) {
  const [state, setState] = useState({ products: [], total: 0, counts: { all: 0, byCategory: {} }, loading: true, error: null })
  const [version, setVersion] = useState(0)
  const reqId = useRef(0)
  const key = JSON.stringify([view.search?.trim(), view.category, view.status, view.condition, view.stock, view.sort, view.page, pageSize, lowMax, version])

  useEffect(() => {
    const id = ++reqId.current
    let cancelled = false
    setState((s) => ({ ...s, loading: true }))
    const from = (view.page - 1) * pageSize
    const sort = sortOf(view.sort)

    // Retardo breve para no consultar en cada tecla de la búsqueda
    const timer = setTimeout(async () => {
      let pageQuery = supabase.from('products').select(PRODUCT_SELECT, { count: 'exact' })
      pageQuery = applyCategory(applyAdminFilters(pageQuery, view, lowMax), view.category)
        .order(sort.column, { ascending: sort.ascending, nullsFirst: false })
        .order('id', { ascending: true }) // orden estable entre páginas
        .range(from, from + pageSize - 1)

      const countsQuery = supabase.rpc('admin_product_counts', countsArgs(view, lowMax)).then(async (res) => {
        if (!res.error) return countsFromRows(res.data || [])
        // Sin la migración 031: consulta liviana con los mismos filtros (solo la categoría de cada producto)
        const light = await applyAdminFilters(supabase.from('products').select('category_id'), view, lowMax)
        return countsFromRows(light.data || [])
      })

      const [pageRes, counts] = await Promise.all([pageQuery, countsQuery])
      if (cancelled || id !== reqId.current) return // llegó una respuesta más nueva
      setState({
        products: pageRes.data || [],
        total: pageRes.count ?? (pageRes.data || []).length,
        counts,
        loading: false,
        error: pageRes.error || null,
      })
    }, view.search ? 250 : 0)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const refetch = useCallback(() => setVersion((v) => v + 1), [])
  return { ...state, refetch }
}
