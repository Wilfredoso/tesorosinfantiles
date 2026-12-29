import { useEffect, useState, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabase'

// category:categories(*) — si la categoría es inactiva, la RLS (migración 008) no la expone al
// público y el producto llega con category = null (sigue visible, sin etiqueta de categoría).
export const PRODUCT_SELECT = '*, category:categories(*)'

export function useProducts({ onlyActive = true } = {}) {
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const fetchProducts = useCallback(async () => {
    setLoading(true)
    let query = supabase
      .from('products')
      .select(PRODUCT_SELECT)
      .order('created_at', { ascending: false })

    if (onlyActive) query = query.eq('is_active', true)

    const { data, error } = await query
    if (error) setError(error)
    else setProducts(data || [])
    setLoading(false)
  }, [onlyActive])

  useEffect(() => {
    fetchProducts()
  }, [fetchProducts])

  return { products, loading, error, refetch: fetchProducts }
}

export function useProduct(id) {
  const [product, setProduct] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [version, setVersion] = useState(0) // V7 · FASE 3: refetch() tras editar desde el detalle
  const loadedId = useRef(null)

  useEffect(() => {
    let active = true
    // Al volver a cargar el MISMO producto (refetch) no se muestra el indicador de carga: la página no parpadea
    if (loadedId.current !== id) setLoading(true)
    supabase
      .from('products')
      .select(PRODUCT_SELECT)
      .eq('id', id)
      .single()
      .then(({ data, error }) => {
        if (!active) return
        if (error) setError(error)
        else {
          setProduct(data)
          loadedId.current = id
        }
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [id, version])

  const refetch = useCallback(() => setVersion((v) => v + 1), [])
  return { product, loading, error, refetch }
}

// ---------------------------------------------------------------------------
// Categorías
// Público: SOLO activas (el filtro se aplica también en la consulta porque un admin con
// sesión abierta ve las inactivas por RLS). Home, Tienda y Footer comparten una caché en
// memoria de 60 s para no repetir la misma consulta; se invalida al guardar en administración.
// Admin: includeInactive = true, sin caché.
// ---------------------------------------------------------------------------
const CACHE_TTL_MS = 60_000
let publicCache = null // { at, data }
let publicInflight = null

export function invalidateCategoriesCache() {
  publicCache = null
  publicInflight = null
}

async function queryCategories(includeInactive) {
  let query = supabase.from('categories').select('*').order('name', { ascending: true })
  if (!includeInactive) query = query.eq('is_active', true)
  return query
}

async function fetchPublicCategories() {
  if (publicCache && Date.now() - publicCache.at < CACHE_TTL_MS) return { data: publicCache.data }
  if (!publicInflight) {
    publicInflight = queryCategories(false)
      .then(({ data, error }) => {
        if (!error) publicCache = { at: Date.now(), data: data || [] }
        return { data: data || [], error }
      })
      .finally(() => {
        publicInflight = null
      })
  }
  return publicInflight
}

export function useCategories({ includeInactive = false } = {}) {
  const fresh = !includeInactive && publicCache && Date.now() - publicCache.at < CACHE_TTL_MS
  const [categories, setCategories] = useState(fresh ? publicCache.data : [])
  const [loading, setLoading] = useState(!fresh)
  const [error, setError] = useState(null)

  const fetchCategories = useCallback(async () => {
    setLoading(true)
    const result = includeInactive ? await queryCategories(true) : await fetchPublicCategories()
    if (result.error) {
      console.error('No se pudieron cargar las categorías:', result.error)
      setError(result.error)
    } else {
      setError(null)
      setCategories(result.data || [])
    }
    setLoading(false)
  }, [includeInactive])

  useEffect(() => {
    fetchCategories()
  }, [fetchCategories])

  return { categories, loading, error, refetch: fetchCategories }
}
