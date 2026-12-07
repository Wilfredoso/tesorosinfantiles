import React, { useCallback, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { Image, Upload, Trash2, RefreshCw, Eye } from 'lucide-react'
import { supabase } from '../../../lib/supabase.js'
import { useStoreSettings } from '../../../context/StoreSettingsContext.jsx'
import { isSafeSvg } from '../../../lib/storeSettings.js'

const BUCKET = 'product-images'

// Límites de archivo
const LOGO_MAX_BYTES = 2 * 1024 * 1024         // 2 MB
const FAVICON_MAX_BYTES = 512 * 1024            // 512 KB
const OG_MAX_BYTES = 1 * 1024 * 1024            // 1 MB
const OG_WARN_BYTES = 300 * 1024                // 300 KB

const LOGO_ACCEPT = '.png,.svg,.webp'
const FAVICON_ACCEPT = '.png,.svg'
const OG_ACCEPT = '.png,.jpg,.jpeg,.webp'

// Tipos MIME que corresponden a cada extensión
const MIME_BY_EXT = {
  png: 'image/png', svg: 'image/svg+xml', webp: 'image/webp',
  jpg: 'image/jpeg', jpeg: 'image/jpeg',
}

function getExtension(name) {
  return (name || '').split('.').pop().toLowerCase()
}

async function uploadSiteAsset(file, folder, maxBytes, allowedExts) {
  if (file.size > maxBytes) {
    throw new Error(`El archivo pesa ${(file.size / 1024).toFixed(0)} KB. Máximo: ${(maxBytes / 1024).toFixed(0)} KB.`)
  }
  const ext = getExtension(file.name)
  if (!allowedExts.includes(ext)) {
    throw new Error(`Formato no admitido. Usa: ${allowedExts.join(', ')}.`)
  }
  // SVG: validar contenido
  if (ext === 'svg') {
    const text = await file.text()
    if (!isSafeSvg(text)) {
      throw new Error('El SVG contiene elementos no seguros (<script>, handlers on*, referencias externas).')
    }
  }
  const mime = MIME_BY_EXT[ext] || file.type
  const path = `site/${folder}/${Date.now()}-${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, file, { cacheControl: '31536000', upsert: false, contentType: mime })
  if (error) throw error
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path)
  return data.publicUrl
}

async function saveSettingsField(field, value, applySettings) {
  const payload = { [field]: value }
  let { data, error } = await supabase
    .from('store_settings')
    .update(payload)
    .eq('id', 1)
    .select()
    .maybeSingle()
  if (!error && !data) {
    ;({ data, error } = await supabase
      .from('store_settings')
      .insert({ id: 1, ...payload })
      .select()
      .single())
  }
  if (error) throw error
  applySettings(data)
  return data
}

// Genera un favicon 512×512 desde el logo usando canvas
function generateFaviconFromLogo(logoUrl) {
  return new Promise((resolve, reject) => {
    const img = new window.Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const size = 512
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d')
        // Escalar manteniendo aspecto y centrar (crop cuadrado)
        const scale = Math.max(size / img.width, size / img.height)
        const w = img.width * scale
        const h = img.height * scale
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h)
        canvas.toBlob((blob) => {
          if (!blob) return reject(new Error('No se pudo generar la imagen'))
          resolve(new File([blob], 'favicon.png', { type: 'image/png' }))
        }, 'image/png')
      } catch (err) {
        reject(err)
      }
    }
    img.onerror = () => reject(new Error('No se pudo cargar el logo para generar el favicon'))
    img.src = logoUrl
  })
}

// Genera una imagen OG 1200×630 con el logo centrado sobre un color de fondo
function generateOgFromLogo(logoUrl, bgColor = '#FFFFFF') {
  return new Promise((resolve, reject) => {
    const img = new window.Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const W = 1200, H = 630
        const canvas = document.createElement('canvas')
        canvas.width = W
        canvas.height = H
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = bgColor
        ctx.fillRect(0, 0, W, H)
        // Logo centrado, max 60% del alto
        const maxH = H * 0.6
        const maxW = W * 0.6
        const scale = Math.min(maxW / img.width, maxH / img.height, 1)
        const w = img.width * scale
        const h = img.height * scale
        ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h)
        canvas.toBlob((blob) => {
          if (!blob) return reject(new Error('No se pudo generar la imagen'))
          resolve(new File([blob], 'og.png', { type: 'image/png' }))
        }, 'image/png')
      } catch (err) {
        reject(err)
      }
    }
    img.onerror = () => reject(new Error('No se pudo cargar el logo para generar la imagen OG'))
    img.src = logoUrl
  })
}

// ─── Componente para cada tarjeta de asset ───
function AssetCard({ title, hint, currentUrl, field, accept, maxBytes, allowedExts, onSaved, children }) {
  const { applySettings } = useStoreSettings()
  const inputRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [removing, setRemoving] = useState(false)

  const handleFile = useCallback(async (file) => {
    setUploading(true)
    try {
      const url = await uploadSiteAsset(file, field.replace('site_', '').replace('_url', ''), maxBytes, allowedExts)
      await saveSettingsField(field, url, applySettings)
      toast.success(`${title} actualizado`)
      onSaved?.()
    } catch (err) {
      console.error(err)
      toast.error(err.message || `No se pudo subir el ${title.toLowerCase()}`)
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }, [field, maxBytes, allowedExts, title, applySettings, onSaved])

  const handleChange = (e) => {
    const file = e.target.files?.[0]
    if (file) handleFile(file)
  }

  const handleRemove = async () => {
    if (!currentUrl) return
    setRemoving(true)
    try {
      await saveSettingsField(field, null, applySettings)
      toast.success(`${title} restaurado al original`)
    } catch (err) {
      console.error(err)
      toast.error('No se pudo quitar')
    } finally {
      setRemoving(false)
    }
  }

  return (
    <div className="card p-5 sm:p-6 space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-display font-semibold">{title}</h3>
          <p className="text-sm text-ink/60 mt-1">{hint}</p>
        </div>
        {currentUrl && (
          <a href={currentUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary !py-1 !px-2 text-xs shrink-0">
            <Eye size={14} aria-hidden="true" /> Ver actual
          </a>
        )}
      </div>

      {currentUrl && (
        <div className="rounded-xl border border-ink/10 bg-ink/5 p-3 flex items-center justify-center min-h-[80px]">
          <img src={currentUrl} alt={`${title} actual`} className="max-h-24 max-w-full object-contain" />
        </div>
      )}

      {children}

      <div className="flex flex-wrap gap-2">
        <label className={`btn-primary cursor-pointer ${uploading ? 'opacity-60 pointer-events-none' : ''}`}>
          <Upload size={15} aria-hidden="true" /> {uploading ? 'Subiendo…' : currentUrl ? 'Cambiar' : 'Subir'}
          <input
            ref={inputRef}
            type="file"
            accept={accept}
            onChange={handleChange}
            disabled={uploading}
            className="sr-only"
          />
        </label>
        {currentUrl && (
          <button
            type="button"
            onClick={handleRemove}
            disabled={removing}
            className="btn-secondary text-red-600 hover:text-red-700"
          >
            <Trash2 size={15} aria-hidden="true" /> {removing ? 'Quitando…' : 'Restablecer al original'}
          </button>
        )}
      </div>
    </div>
  )
}

export default function LogoSection() {
  const { settings, applySettings } = useStoreSettings()
  const [generatingFavicon, setGeneratingFavicon] = useState(false)
  const [generatingOg, setGeneratingOg] = useState(false)
  const [ogBgColor, setOgBgColor] = useState('#FFFFFF')

  const handleGenerateFavicon = async () => {
    const logoUrl = settings.site_logo_url
    if (!logoUrl) {
      toast.error('Primero sube un logo para generar el favicon')
      return
    }
    setGeneratingFavicon(true)
    try {
      const file = await generateFaviconFromLogo(logoUrl)
      const url = await uploadSiteAsset(file, 'favicon', FAVICON_MAX_BYTES, ['png'])
      await saveSettingsField('site_favicon_url', url, applySettings)
      toast.success('Favicon generado desde el logo')
    } catch (err) {
      console.error(err)
      toast.error(err.message || 'No se pudo generar el favicon')
    } finally {
      setGeneratingFavicon(false)
    }
  }

  const handleGenerateOg = async () => {
    const logoUrl = settings.site_logo_url
    if (!logoUrl) {
      toast.error('Primero sube un logo para generar la imagen Open Graph')
      return
    }
    setGeneratingOg(true)
    try {
      const file = await generateOgFromLogo(logoUrl, ogBgColor)
      if (file.size > OG_MAX_BYTES) {
        toast.error('La imagen generada pesa más de 1 MB. Usa una imagen más pequeña.')
        return
      }
      if (file.size > OG_WARN_BYTES) {
        toast('La imagen pesa más de 300 KB. Puede tardar en cargar en WhatsApp.', { icon: '⚠️' })
      }
      const url = await uploadSiteAsset(file, 'og', OG_MAX_BYTES, ['png'])
      await saveSettingsField('site_og_image_url', url, applySettings)
      toast.success('Imagen Open Graph generada')
    } catch (err) {
      console.error(err)
      toast.error(err.message || 'No se pudo generar la imagen OG')
    } finally {
      setGeneratingOg(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Logo del encabezado */}
      <AssetCard
        title="Logo del encabezado"
        hint="PNG, SVG o WebP. Se muestra en la barra superior de la tienda. Máximo 2 MB."
        currentUrl={settings.site_logo_url}
        field="site_logo_url"
        accept={LOGO_ACCEPT}
        maxBytes={LOGO_MAX_BYTES}
        allowedExts={['png', 'svg', 'webp']}
      />

      {/* Favicon */}
      <AssetCard
        title="Favicon"
        hint="PNG o SVG. El icono de la pestaña del navegador. Máximo 512 KB. También puedes generarlo desde el logo."
        currentUrl={settings.site_favicon_url}
        field="site_favicon_url"
        accept={FAVICON_ACCEPT}
        maxBytes={FAVICON_MAX_BYTES}
        allowedExts={['png', 'svg']}
      >
        {settings.site_logo_url && (
          <button
            type="button"
            onClick={handleGenerateFavicon}
            disabled={generatingFavicon}
            className="btn-secondary text-sm"
          >
            <RefreshCw size={14} className={generatingFavicon ? 'animate-spin' : ''} aria-hidden="true" />
            {generatingFavicon ? 'Generando…' : 'Generar desde el logo'}
          </button>
        )}
      </AssetCard>

      {/* OG Image */}
      <AssetCard
        title="Imagen Open Graph"
        hint="PNG, JPG o WebP. Se muestra al compartir la tienda en WhatsApp, Facebook, etc. Tamaño ideal: 1200×630. Máximo 1 MB."
        currentUrl={settings.site_og_image_url}
        field="site_og_image_url"
        accept={OG_ACCEPT}
        maxBytes={OG_MAX_BYTES}
        allowedExts={['png', 'jpg', 'jpeg', 'webp']}
      >
        {settings.site_logo_url && (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleGenerateOg}
              disabled={generatingOg}
              className="btn-secondary text-sm"
            >
              <Image size={14} className={generatingOg ? 'animate-spin' : ''} aria-hidden="true" />
              {generatingOg ? 'Generando…' : 'Crear desde el logo'}
            </button>
            <label className="flex items-center gap-1.5 text-sm text-ink/60">
              Fondo:
              <input
                type="color"
                value={ogBgColor}
                onChange={(e) => setOgBgColor(e.target.value)}
                className="h-7 w-9 rounded border border-ink/20 cursor-pointer"
              />
            </label>
          </div>
        )}
      </AssetCard>

      <p className="text-xs text-ink/50">
        Los archivos anteriores <strong>no se borran del Storage</strong> al reemplazarlos, así los enlaces
        compartidos siguen funcionando. Solo los archivos subidos y nunca guardados se eliminan.
      </p>
    </div>
  )
}
