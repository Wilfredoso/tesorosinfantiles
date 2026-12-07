import React, { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { ArrowLeft, CalendarDays, CaseSensitive, CircleCheck, Droplet, Image as ImageIcon, ImagePlus, Info, Layers, LayoutGrid, LayoutTemplate, MousePointer2, Rocket, Save, Scan, Settings, Sparkles, Trash2, Type, Video, X } from 'lucide-react'
import { supabase } from '../../../lib/supabase.js'
import { removeBannerMediaIfUnused, uploadBannerMedia } from '../../../lib/bannerStorage.js'
import { MEDIA_RULES, getMediaKind, validateMediaFile } from '../../../lib/media.js'
import { HEX_COLOR_RE } from '../../../lib/storeSettings.js'
import { canActivateSlide } from '../../../hooks/useBannerSlides.js'
import { useCategories } from '../../../hooks/useProducts.js'
import { HERO_KINDS, STATUSES, pageOptions } from '../../../lib/heroPages.js'
import { normalizeButtons, serializeButtons, validateButtons, countLines } from '../../../lib/heroButtons.js'
import { DEFAULT_POSITION, TEXT_MODES, DEVICE_MODES, BUTTONS_MODES, PLACEMENT_DEVICES, isPosition, normalizePlacements, normalizeButtonPlacement, initButtonPerDevice } from '../../../lib/heroLayout.js'
import Modal from '../../UI/Modal.jsx'
import FormField from '../FormField.jsx'
import ColorField from '../ColorField.jsx'
import PlacementControl from '../hero/PlacementControl.jsx'
import { ElementAnimation } from '../hero/AnimationControls.jsx'
import usePrefersReducedMotion from '../../../hooks/usePrefersReducedMotion.js'
import PreviewFrame from '../hero/PreviewFrame.jsx'
import EditorSection from '../hero/EditorSection.jsx'
import HeroButtonsEditor from '../hero/HeroButtonsEditor.jsx'
import AddFontDialog from '../hero/AddFontDialog.jsx'
import ScheduleFields from '../hero/ScheduleFields.jsx'
import SimulateDialog from '../hero/SimulateDialog.jsx'
import { buildSchedule, scheduleStateFrom, successorOptions } from '../../../lib/heroSchedule.js'
import { ElementTypography, FocalControls, HeroSizeControls, OverlayControls, SpanToolbar, TitleImageControls, UppercaseToggle, isUppercase } from '../hero/DesignControls.jsx'
import { useAdminFonts } from '../../../hooks/useSiteFonts.js'
import { adjustSpans, compactDesign, validateDesign } from '../../../lib/heroDesign.js'

const TITLE_MAX = 120
const SUBTITLE_MAX = 240
const TEXT_MAX_LINES = 5 // V5-2 (antes 3); la base lo admite desde la migración 015
const DEFAULT_BG = '#61BBDB'
const NAME_MAX = 80
const LABEL_MAX = 60
const DESCRIPTION_MAX = 1000
const DESCRIPTION_MAX_LINES = 10

const IMAGE_ACCEPT = [...MEDIA_RULES.image.types, ...MEDIA_RULES.gif.types].join(',')
const VIDEO_ACCEPT = [...MEDIA_RULES.video.types, '.mov'].join(',')

// V5-3/V5-4: qué dispositivo se edita en modo «Distinta por dispositivo» (= el de la vista previa)
const DEVICE_OPTIONS = [
  ['desktop', 'Escritorio'],
  ['tablet', 'Tablet'],
  ['mobile', 'Móvil'],
]
function DeviceEditSwitch({ label, device, onChange }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl bg-sky-100 p-2 text-xs" role="status">
      <span className="font-semibold">Editando la posición de:</span>
      <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-full bg-white p-1">
        {DEVICE_OPTIONS.map(([id, text]) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={device === id}
            onClick={() => onChange(id)}
            className={`rounded-full px-3 py-1 font-semibold ${device === id ? 'bg-coral-500 text-white' : 'text-ink/60 hover:text-ink'}`}
          >
            {text}
          </button>
        ))}
      </div>
      <span className="text-ink/60">(es el mismo dispositivo que muestra la vista previa)</span>
    </div>
  )
}

// V6-1 — Secciones del panel «Configuración» (mismo orden que heroRediseñado.png). Los Slides del banner
// no tienen Identificación ni Tamaño (igual que en V5). Cada sección es desplegable (EditorSection).
const SECTION_META = {
  identificacion: ['Identificación', Info],
  tamano: ['Tamaño del Hero', Scan],
  medio: ['Medio (imagen o videos)', ImageIcon],
  fondo: ['Color de fondo', Droplet],
  capa: ['Capa de color y enfoque', Layers],
  textos: ['Textos (opcionales)', Type],
  tipografia: ['Tipografía de los textos', CaseSensitive],
  animaciones: ['Animaciones de los textos', Sparkles],
  posicion: ['Posición de los textos', LayoutGrid],
  botones: ['Botones', MousePointer2],
  publicacion: ['Publicación', CalendarDays],
  plantilla: ['Plantilla', LayoutTemplate],
}
const sectionIdsFor = (isHero) => Object.keys(SECTION_META).filter((id) => isHero || !['identificacion', 'tamano'].includes(id))
const Section = EditorSection

// Un texto de hasta 5 líneas: no deja escribir más líneas ni más caracteres que el límite.
// uppercase: el campo se ve en MAYÚSCULAS (solo CSS: el valor escrito no cambia).
function MultilineField({ id, label, value, onChange, max, error, placeholder, inputRef, extra, uppercase = false }) {
  return (
    <div className="space-y-2">
      <FormField id={id} label={label} hint={`${countLines(value)}/${TEXT_MAX_LINES} líneas · ${value.length}/${max} caracteres`} error={error}>
        {(a11y) => (
          <textarea
            {...a11y}
            ref={inputRef}
            rows={TEXT_MAX_LINES}
            value={value}
            placeholder={placeholder}
            onChange={(e) => {
              const next = e.target.value.replace(/\r\n?/g, '\n')
              if (countLines(next) > TEXT_MAX_LINES || next.length > max) return
              onChange(next)
            }}
            className={`input-field ${uppercase ? 'uppercase' : ''}`}
          />
        )}
      </FormField>
      {extra}
    </div>
  )
}

// V5-5: asPage = el MISMO editor como página administrativa (/admin/hero/nuevo, /admin/hero/:id/editar…).
// Toda la lógica (vista previa, diseño, botones, posiciones, programación, publicación, plantillas) es la misma;
// solo cambia el contenedor: sin ventana superpuesta y con «← Volver al Editor Hero» (backLabel) en vez de la X.
export default function BannerSlideModal({ kind = HERO_KINDS.BANNER, slide, defaultPage = 'inicio', nextOrderFor, allSlides = [], onClose, onSaved, asPage = false, backLabel = 'Volver' }) {
  const isEditing = Boolean(slide)
  const isHero = kind === HERO_KINDS.HERO
  const noun = isHero ? 'Hero' : 'slide'
  const { categories } = useCategories({ includeInactive: true })
  const [form, setForm] = useState({
    title: slide?.title || '',
    subtitle: slide?.subtitle || '',
    title_color: slide?.title_color || '#FFFFFF',
    subtitle_color: slide?.subtitle_color || '#FFFFFF',
    background_color: slide?.background_color || (isEditing ? '' : DEFAULT_BG),
    text_position_mode: slide?.text_position_mode || TEXT_MODES.GROUP,
    text_position: slide?.text_position || DEFAULT_POSITION,
    title_position: slide?.title_position || DEFAULT_POSITION,
    subtitle_position: slide?.subtitle_position || DEFAULT_POSITION,
    buttons_position: slide?.buttons_position || DEFAULT_POSITION,
    is_active: slide?.is_active ?? true,
    // Hero: nace como Borrador (nada se publica solo). Banner: se conserva el comportamiento de V3 (Publicado).
    status: slide?.status || (isHero ? 'draft' : 'published'),
    name: slide?.name || '',
    page_key: slide?.page_key || (isHero ? defaultPage : 'inicio'),
    label: slide?.label || '',
    description: slide?.description || '',
  })
  const [templateName, setTemplateName] = useState('')
  const [schedule, setSchedule] = useState(() => scheduleStateFrom(slide))
  const [scheduleErrors, setScheduleErrors] = useState({})
  const [simulating, setSimulating] = useState(null)
  const [savingTemplate, setSavingTemplate] = useState(false)
  const [buttons, setButtons] = useState(() => normalizeButtons(slide?.buttons))
  const [imageUrl, setImageUrl] = useState(slide?.image_url || '')
  const [videoUrl, setVideoUrl] = useState(slide?.video_url || '')
  const [device, setDevice] = useState('desktop')
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState({})
  const [buttonErrors, setButtonErrors] = useState([])
  const sessionUploads = useRef([]) // medios subidos en esta ventana (se limpian si se cancela)

  // Diseño visual (columna design): tipografía, overlay, enfoque, imagen del título, partes coloreadas y tamaño
  const [design, setDesign] = useState(() => JSON.parse(JSON.stringify(slide?.design || {})))
  const [designErrors, setDesignErrors] = useState({})
  const [uploadingTitleImage, setUploadingTitleImage] = useState(false)
  const [addingFont, setAddingFont] = useState(false)
  const { fonts: allFonts, refetch: refetchFonts } = useAdminFonts()
  const fonts = allFonts.filter((f) => f.is_active)
  const labelRef = useRef(null)
  const titleRef = useRef(null)
  const subtitleRef = useRef(null)
  const descriptionRef = useRef(null)
  const textRefs = { label: labelRef, title: titleRef, subtitle: subtitleRef, description: descriptionRef }
  const [replay, setReplay] = useState(0) // V5-3: «Reproducir animaciones» en la vista previa
  const reducedMotion = usePrefersReducedMotion()

  // V6-1 — Secciones desplegables: se abre la primera; al guardar con errores se abren las que los contienen
  const sectionIds = sectionIdsFor(isHero)
  const [openSections, setOpenSections] = useState(() => new Set([sectionIds[0]]))
  const [errorSections, setErrorSections] = useState([])
  const [revealTick, setRevealTick] = useState(0)
  const formRef = useRef(null)
  const toggleSection = (id) =>
    setOpenSections((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const sec = (id) => ({
    id,
    title: SECTION_META[id][0],
    icon: SECTION_META[id][1],
    open: openSections.has(id),
    onToggle: toggleSection,
    hasError: errorSections.includes(id),
  })
  // Qué secciones muestran hoy un error (campos aria-invalid o mensajes role="alert"), leído del propio DOM:
  // así no hay que mantener una tabla campo → sección y cualquier validación existente queda cubierta.
  const sectionsWithErrors = () => {
    const root = formRef.current
    if (!root) return []
    return [...root.querySelectorAll('[data-section]')]
      .filter((el) => el.querySelector('[aria-invalid="true"], [role="alert"]'))
      .map((el) => el.dataset.section)
  }
  useEffect(() => {
    const found = sectionsWithErrors()
    setErrorSections((prev) => (prev.length === found.length && prev.every((x, i) => x === found[i]) ? prev : found))
  }, [errors, designErrors, buttonErrors, scheduleErrors]) // eslint-disable-line react-hooks/exhaustive-deps
  const [focusError, setFocusError] = useState(false)
  useEffect(() => {
    if (!revealTick) return
    const found = sectionsWithErrors()
    if (!found.length) return
    setOpenSections((prev) => new Set([...prev, ...found]))
    setFocusError(true)
  }, [revealTick]) // eslint-disable-line react-hooks/exhaustive-deps
  // Se ejecuta después del render que abrió las secciones: el campo ya es visible y puede recibir el foco
  useEffect(() => {
    if (!focusError) return
    setFocusError(false)
    const root = formRef.current
    const target = root?.querySelector('[data-section] [aria-invalid="true"]') || root?.querySelector('[data-section] [role="alert"]')
    if (!target || target.closest('[hidden]')) return
    target.scrollIntoView?.({ block: 'center', behavior: reducedMotion ? 'auto' : 'smooth' })
    if (target.matches('input, select, textarea, button')) target.focus({ preventScroll: true })
  }, [focusError, openSections]) // eslint-disable-line react-hooks/exhaustive-deps

  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  // Color de respaldo de etiqueta y descripción (como en V4: si no tienen color propio usan el del texto secundario)
  const subtitleColor = HEX_COLOR_RE.test(form.subtitle_color) ? form.subtitle_color : '#FFFFFF'
  const upper = (el) => isUppercase(design.typography?.[el], el)
  const independent = form.text_position_mode === TEXT_MODES.INDEPENDENT

  const handleClose = async () => {
    if (saving || uploading) return
    // Cancelar: borrar lo subido durante esta sesión (solo si nadie más lo usa)
    await Promise.all(sessionUploads.current.map((u) => removeBannerMediaIfUnused(u)))
    onClose()
  }

  const dropSessionUpload = async (url) => {
    if (url && sessionUploads.current.includes(url)) {
      await removeBannerMediaIfUnused(url)
      sessionUploads.current = sessionUploads.current.filter((u) => u !== url)
    }
  }

  const handleFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploading(true)
    try {
      const { kind, url } = await uploadBannerMedia(file)
      sessionUploads.current.push(url)
      if (kind === 'video') {
        await dropSessionUpload(videoUrl)
        setVideoUrl(url)
      } else {
        await dropSessionUpload(imageUrl)
        setImageUrl(url)
      }
      setErrors((er) => ({ ...er, content: undefined, background_color: undefined }))
    } catch (err) {
      console.error(err)
      toast.error(err.message || 'No se pudo subir el archivo')
    }
    setUploading(false)
  }

  // Quitar un medio NO borra el color de fondo; el archivo original solo se borra al guardar
  const removeImage = async () => {
    await dropSessionUpload(imageUrl)
    setImageUrl('')
  }
  const removeVideo = async () => {
    await dropSessionUpload(videoUrl)
    setVideoUrl('')
  }

  const changeMode = (mode) => {
    if (mode === TEXT_MODES.INDEPENDENT && !independent) {
      // Al pasar a independiente, todos los textos parten de donde estaba el grupo (nada salta)
      set({ text_position_mode: mode, title_position: form.text_position, subtitle_position: form.text_position })
      setDesign((d) => {
        const next = { ...d, positions: { ...(d.positions || {}), ...(isHero ? { label: form.text_position, description: form.text_position } : {}) } }
        // V5-3: también la posición personalizada y la de cada dispositivo
        if (!d.placements) return next
        const raw = JSON.parse(JSON.stringify(d.placements))
        for (const scope of ['shared', ...PLACEMENT_DEVICES]) {
          const g = raw[scope]?.text
          if (!g) continue
          for (const el of ['title', 'subtitle', ...(isHero ? ['label', 'description'] : [])]) raw[scope][el] = g
        }
        return { ...next, placements: raw }
      })
    } else {
      set({ text_position_mode: mode })
    }
  }

  const patchDesign = (changes) => setDesign((d) => ({ ...d, ...changes }))
  const setTypography = (element, value) => setDesign((d) => ({ ...d, typography: { ...(d.typography || {}), [element]: value } }))
  const setPosition = (element, value) => setDesign((d) => ({ ...d, positions: { ...(d.positions || {}), [element]: value } }))

  // Al editar un texto, las partes coloreadas se desplazan o se descartan (adjustSpans)
  // V5-3: las partes animadas son rangos igual que las coloreadas y se ajustan de la misma forma
  const setText = (element, next) => {
    setDesign((d) => {
      let out = d
      if (d.spans?.[element]?.length) out = { ...out, spans: { ...d.spans, [element]: adjustSpans(form[element], next, d.spans[element]) } }
      const parts = d.animations?.[element]?.parts
      if (parts?.length) out = { ...out, animations: { ...d.animations, [element]: { ...d.animations[element], parts: adjustSpans(form[element], next, parts) } } }
      return out
    })
    set({ [element]: next })
  }

  // ---------------------------------------------------------------------------------------------
  // V5-3 — Posiciones: predefinidas (columnas V4) o personalizadas {x, y}; compartidas o por dispositivo.
  //   Compartido + predefinida  -> columnas V4 de siempre (text_position, title_position…, design.positions)
  //   Compartido + personalizada -> design.placements.shared[clave]
  //   Por dispositivo            -> design.placements[dispositivo][clave] (el dispositivo de la vista previa)
  // ---------------------------------------------------------------------------------------------
  const placements = normalizePlacements(design.placements)
  const perDevice = placements.deviceMode === DEVICE_MODES.PER_DEVICE
  const v4Value = (key) =>
    ({
      text: form.text_position,
      title: form.title_position,
      subtitle: form.subtitle_position,
      label: design.positions?.label,
      description: design.positions?.description,
      buttons: form.buttons_position,
    })[key]
  const sharedValue = (key) => placements.shared[key] ?? v4Value(key)
  const placementValue = (key) => {
    const own = perDevice ? placements[device][key] ?? sharedValue(key) : sharedValue(key)
    if (own) return own
    // Etiqueta y descripción sin posición propia siguen al título y al subtítulo (como en V4)
    if (key === 'label') return placementValue('title')
    if (key === 'description') return placementValue('subtitle')
    return DEFAULT_POSITION
  }
  const writePlacements = (fn) =>
    setDesign((d) => {
      const raw = d.placements ? JSON.parse(JSON.stringify(d.placements)) : {}
      fn(raw)
      return { ...d, placements: raw }
    })
  const setPlacementValue = (key, value) => {
    if (perDevice) return writePlacements((r) => (r[device] = { ...(r[device] || {}), [key]: value }))
    if (isPosition(value)) {
      if (key === 'text') set({ text_position: value })
      else if (key === 'title') set({ title_position: value })
      else if (key === 'subtitle') set({ subtitle_position: value })
      else if (key === 'buttons') set({ buttons_position: value })
      else setPosition(key, value)
      return writePlacements((r) => {
        if (r.shared) delete r.shared[key]
      })
    }
    return writePlacements((r) => (r.shared = { ...(r.shared || {}), [key]: value }))
  }
  // ---------------------------------------------------------------------------------------------
  // V5-4 — Botones: posición grupal (como V4) o independiente (cada botón en button.placement).
  //   Independiente + compartido -> button.placement.shared; por dispositivo -> button.placement[dispositivo]
  // ---------------------------------------------------------------------------------------------
  const buttonsIndependent = placements.buttonsMode === BUTTONS_MODES.INDEPENDENT
  const buttonPlacementValue = (b) => {
    const bp = normalizeButtonPlacement(b.placement)
    return (perDevice ? bp[device] ?? bp.shared : bp.shared) ?? placementValue('buttons')
  }
  const setButtonPlacement = (id, value) =>
    setButtons((list) => list.map((b) => (b.id === id ? { ...b, placement: { ...normalizeButtonPlacement(b.placement), [perDevice ? device : 'shared']: value } } : b)))
  const changeButtonsMode = (mode) => {
    if (mode === placements.buttonsMode) return
    if (mode === BUTTONS_MODES.INDEPENDENT) {
      // Cada botón parte de donde estaba el grupo (nada salta); los que ya tenían posición la conservan
      setButtons((list) =>
        list.map((b) => {
          const p = { ...normalizeButtonPlacement(b.placement) }
          if (!p.shared) p.shared = sharedValue('buttons') || DEFAULT_POSITION
          if (perDevice) for (const dev of PLACEMENT_DEVICES) if (!p[dev]) p[dev] = placements[dev].buttons ?? p.shared
          return { ...b, placement: p }
        })
      )
    }
    writePlacements((r) => (r.buttons_mode = mode))
  }

  // Arrastre/teclado en la vista previa: mueve uno o varios bloques a la vez ('btn:<id>' = un botón)
  const onPointDrag = (keys, point) => keys.forEach((k) => (k.startsWith('btn:') ? setButtonPlacement(k.slice(4), point) : setPlacementValue(k, point)))

  // Modo por dispositivo: la PRIMERA vez cada dispositivo parte de la configuración compartida actual
  const changeDeviceMode = (mode) => {
    if (mode === placements.deviceMode) return
    const textKeys = ['text', 'title', 'subtitle', ...(isHero ? ['label', 'description'] : [])]
    writePlacements((r) => {
      r.device_mode = mode
      if (mode !== DEVICE_MODES.PER_DEVICE) return
      for (const dev of PLACEMENT_DEVICES) {
        if (r[dev] && Object.keys(r[dev]).length) continue // ya tenía su configuración: se conserva
        r[dev] = Object.fromEntries([...textKeys, ...(buttons.length ? ['buttons'] : [])].map((k) => [k, placementValue(k)]))
      }
    })
    // V5-4: cada botón con posición propia también parte de su posición compartida
    if (mode === DEVICE_MODES.PER_DEVICE) setButtons((list) => list.map((b) => (b.placement && Object.keys(b.placement).length ? { ...b, placement: initButtonPerDevice(b.placement) } : b)))
  }
  const setSpans = (element) => (spans, message) => {
    if (message) toast.error(message)
    if (spans) setDesign((d) => ({ ...d, spans: { ...(d.spans || {}), [element]: spans } }))
  }

  // Diseño tal como se guarda: textos recortados (como en el payload) y sin claves vacías
  const buildFinalDesign = () => {
    const t = { label: isHero ? form.label.trim() : '', title: form.title.trim(), subtitle: form.subtitle.trim(), description: isHero ? form.description.trim() : '' }
    const spans = {}
    for (const el of ['title', 'subtitle', 'description']) {
      const raw = el === 'description' && !isHero ? '' : form[el]
      spans[el] = adjustSpans(raw, t[el], design.spans?.[el] || [])
    }
    // V5: las partes animadas son rangos como las coloreadas y se desplazan igual al recortar el texto
    const animations = {}
    for (const [el, a] of Object.entries(design.animations || {})) {
      const raw = ['label', 'description'].includes(el) && !isHero ? '' : form[el] || ''
      animations[el] = a?.parts?.length ? { ...a, parts: adjustSpans(raw, t[el] ?? '', a.parts) } : a
    }
    return compactDesign({ ...design, spans, animations }, { kind, ...t })
  }

  const handleTitleImage = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploadingTitleImage(true)
    try {
      // Se valida el tipo ANTES de subir: un vídeo no debe llegar al Storage para luego rechazarse
      const check = validateMediaFile(file)
      if (check.ok && check.kind === 'video') throw new Error('Para el título sube una imagen (PNG, JPG, WebP o GIF).')
      const { url } = await uploadBannerMedia(file)
      sessionUploads.current.push(url)
      await dropSessionUpload(design.title_image?.url)
      patchDesign({ title_image: { url, mode: 'replace', width_pct: 60 } })
    } catch (err) {
      console.error(err)
      toast.error(err.message || 'No se pudo subir la imagen del título')
    }
    setUploadingTitleImage(false)
  }
  const removeTitleImage = async () => {
    await dropSessionUpload(design.title_image?.url)
    setDesign((d) => {
      const { title_image, ...rest } = d // eslint-disable-line no-unused-vars
      return rest
    })
  }

  const handleSubmit = async (e, forcedStatus) => {
    e?.preventDefault()
    const status = forcedStatus || form.status
    if (forcedStatus) set({ status: forcedStatus })
    const next = {}
    if (form.title.length > TITLE_MAX || countLines(form.title) > TEXT_MAX_LINES) next.title = `Máximo ${TEXT_MAX_LINES} líneas y ${TITLE_MAX} caracteres`
    if (form.subtitle.length > SUBTITLE_MAX || countLines(form.subtitle) > TEXT_MAX_LINES) next.subtitle = `Máximo ${TEXT_MAX_LINES} líneas y ${SUBTITLE_MAX} caracteres`
    if (!HEX_COLOR_RE.test(form.title_color)) next.title_color = 'Usa el formato #RRGGBB'
    if (!HEX_COLOR_RE.test(form.subtitle_color)) next.subtitle_color = 'Usa el formato #RRGGBB'
    const bg = form.background_color.trim()
    if (bg && !HEX_COLOR_RE.test(bg)) next.background_color = 'Usa el formato #RRGGBB'
    const visualOk = canActivateSlide({ image_url: imageUrl, video_url: videoUrl, background_color: bg })
    // Solo un Borrador puede quedar sin imagen, GIF, vídeo ni color de fondo (la base de datos lo exige igual)
    if (status !== 'draft' && !visualOk) {
      next.background_color = 'Elige un color de fondo: es obligatorio si no hay imagen, GIF ni vídeo'
      next.content = `Para marcarlo como Preparado o Publicado necesita una imagen, GIF, vídeo o un color de fondo. Si aún no está listo, déjalo como Borrador.`
    }
    if (isHero) {
      if (!form.name.trim()) next.name = 'El nombre interno es obligatorio'
      else if (form.name.trim().length > NAME_MAX) next.name = `Máximo ${NAME_MAX} caracteres`
      if (form.label.length > LABEL_MAX || form.label.includes('\n')) next.label = `Una sola línea de hasta ${LABEL_MAX} caracteres`
      if (form.description.length > DESCRIPTION_MAX || countLines(form.description) > DESCRIPTION_MAX_LINES)
        next.description = `Máximo ${DESCRIPTION_MAX_LINES} líneas y ${DESCRIPTION_MAX} caracteres`
    }
    // Programación: solo cuenta si queda Publicado; en Borrador/Preparado se limpia (sin fechas ni sucesor)
    const sched = status === 'published' ? buildSchedule(schedule, slide || {}) : { errors: {}, fields: { publish_at: null, unpublish_at: null, then_publish_id: null } }
    setScheduleErrors(sched.errors)
    if (Object.keys(sched.errors).length) next.schedule = 'Revisa las fechas de publicación'
    const dErr = validateDesign(design, { kind })
    if (design.title_image?.mode === 'replace' && !form.title.trim()) dErr.titleImage = 'Escribe también el texto principal: se usa como texto alternativo'
    setDesignErrors(dErr)
    if (Object.keys(dErr).length) next.design = 'Revisa los valores de diseño marcados'
    const btn = validateButtons(buttons)
    setButtonErrors(btn.errors)
    if (!btn.valid) next.buttons = 'Revisa los botones marcados'
    setErrors(next)
    if (Object.keys(next).length) {
      toast.error('Revisa los campos marcados')
      setRevealTick((n) => n + 1)
      return
    }

    setSaving(true)
    const payload = {
      image_url: imageUrl || null,
      video_url: videoUrl || null,
      background_color: bg ? bg.toUpperCase() : null,
      title: form.title.trim() || null,
      subtitle: form.subtitle.trim() || null,
      title_color: form.title_color.toUpperCase(),
      subtitle_color: form.subtitle_color.toUpperCase(),
      text_position_mode: form.text_position_mode,
      text_position: form.text_position,
      title_position: form.title_position,
      subtitle_position: form.subtitle_position,
      buttons_position: form.buttons_position,
      buttons: serializeButtons(buttons),
      design: buildFinalDesign(),
      is_active: form.is_active,
      status,
      ...sched.fields,
      page_key: isHero ? form.page_key : 'inicio',
      name: form.name.trim() || null,
      label: isHero ? form.label.trim() || null : null,
      description: isHero ? form.description.trim() || null : null,
    }
    const pageChanged = isEditing && payload.page_key !== slide.page_key
    const { error } = isEditing
      ? await supabase
          .from('banner_slides')
          .update(pageChanged ? { ...payload, sort_order: nextOrderFor(payload.page_key) } : payload)
          .eq('id', slide.id)
      : await supabase.from('banner_slides').insert({ ...payload, kind, sort_order: nextOrderFor(payload.page_key) })
    if (error) {
      console.error(error)
      toast.error(
        ['42703', 'PGRST204'].includes(error.code)
          ? 'Falta ejecutar la migración 011_v4_hero_infrastructure.sql, 012_v4_hero_design_fonts.sql o 013_v4_hero_scheduling.sql en Supabase'
          : error.code === '23514'
          ? 'Los datos del slide no son válidos (color, textos, botones o medio)'
          : 'No se pudo guardar el slide'
      )
      setSaving(false)
      return
    }
    // Medios reemplazados o quitados: se borran del storage SOLO si ningún otro registro los usa
    if (isEditing) {
      if (slide.image_url && slide.image_url !== imageUrl) await removeBannerMediaIfUnused(slide.image_url, { excludeSlideId: slide.id })
      if (slide.video_url && slide.video_url !== videoUrl) await removeBannerMediaIfUnused(slide.video_url, { excludeSlideId: slide.id })
    }
    sessionUploads.current = []
    toast.success(isEditing ? (isHero ? 'Hero actualizado' : 'Slide actualizado') : isHero ? 'Hero creado' : 'Slide creado')
    onSaved()
  }

  // Plantilla: copia independiente del contenido actual del formulario (aunque sea un borrador incompleto)
  const saveAsTemplate = async () => {
    const tname = templateName.trim()
    if (!tname) {
      toast.error('Escribe un nombre para la plantilla')
      return
    }
    const btn = validateButtons(buttons)
    setButtonErrors(btn.errors)
    if (!btn.valid) {
      toast.error('Revisa los botones marcados antes de guardar la plantilla')
      return
    }
    setSavingTemplate(true)
    const snapshot = {
      image_url: imageUrl || null,
      video_url: videoUrl || null,
      background_color: form.background_color.trim() ? form.background_color.trim().toUpperCase() : null,
      title: form.title.trim() || null,
      subtitle: form.subtitle.trim() || null,
      label: isHero ? form.label.trim() || null : null,
      description: isHero ? form.description.trim() || null : null,
      title_color: form.title_color.toUpperCase(),
      subtitle_color: form.subtitle_color.toUpperCase(),
      text_position_mode: form.text_position_mode,
      text_position: form.text_position,
      title_position: form.title_position,
      subtitle_position: form.subtitle_position,
      buttons_position: form.buttons_position,
      buttons: serializeButtons(buttons),
      design: buildFinalDesign(),
    }
    const { error } = await supabase.from('hero_templates').insert({ name: tname, kind, snapshot })
    setSavingTemplate(false)
    if (error) {
      console.error(error)
      toast.error(['42P01', 'PGRST205'].includes(error.code) ? 'Falta ejecutar la migración 011_v4_hero_infrastructure.sql en Supabase' : 'No se pudo guardar la plantilla')
      return
    }
    setTemplateName('')
    toast.success('Plantilla guardada')
  }

  // Simular la publicación de lo que hay en el formulario (sin guardar nada): como si estuviera Publicado con esta programación
  const openSimulation = () => {
    const { errors: e, fields } = buildSchedule(schedule, slide || {})
    setScheduleErrors(e)
    if (Object.keys(e).length) {
      toast.error('Revisa las fechas de publicación antes de simular')
      return
    }
    setSimulating({
      ...preview,
      id: slide?.id || 'candidate-new',
      kind,
      page_key: isHero ? form.page_key : 'inicio',
      name: form.name || (slide?.name ?? 'Este elemento'),
      status: 'published',
      is_active: true,
      ...fields,
      sort_order: slide?.sort_order ?? 9999,
      created_at: slide?.created_at || new Date().toISOString(),
    })
  }

  // Lo que se pinta en la vista previa: sin guardar, y con la misma regla pública
  const preview = {
    image_url: imageUrl,
    video_url: videoUrl,
    background_color: HEX_COLOR_RE.test(form.background_color) ? form.background_color : '',
    title: form.title,
    subtitle: form.subtitle,
    label: isHero ? form.label : '',
    description: isHero ? form.description : '',
    title_color: HEX_COLOR_RE.test(form.title_color) ? form.title_color : '#FFFFFF',
    subtitle_color: HEX_COLOR_RE.test(form.subtitle_color) ? form.subtitle_color : '#FFFFFF',
    text_position_mode: form.text_position_mode,
    text_position: form.text_position,
    title_position: form.title_position,
    subtitle_position: form.subtitle_position,
    buttons_position: form.buttons_position,
    buttons,
    kind,
    design: buildFinalDesign(),
  }
  const mediaKind = getMediaKind(preview)

  return (
    <EditorFrame asPage={asPage} onClose={handleClose} dismissible={!saving && !uploading}>
      {asPage ? (
        <div className="mb-4 space-y-2">
          <button type="button" onClick={handleClose} disabled={saving || uploading} className="inline-flex items-center gap-1 text-sm font-semibold text-coral-700 hover:underline disabled:opacity-50">
            <ArrowLeft size={16} aria-hidden="true" /> {backLabel}
          </button>
          <h1 id="slide-modal-title" className="font-display text-2xl font-bold text-navy-500 sm:text-3xl">
            {isEditing ? `Editar ${noun}` : `Crear ${noun}`}
            {isEditing && slide?.name ? <span className="font-normal text-ink/60"> · {slide.name}</span> : null}
          </h1>
          <p className="text-sm text-ink/60">Configura tu {noun} y visualiza los cambios en tiempo real.</p>
        </div>
      ) : (
        <div className="mb-4 flex items-center justify-between">
          <h2 id="slide-modal-title" className="font-display text-xl font-bold">
            {isEditing ? `Editar ${noun}` : `Nuevo ${noun}`}
          </h2>
          <button type="button" onClick={handleClose} aria-label="Cerrar" className="rounded-full p-2 hover:bg-ink/5">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      )}

      <form ref={formRef} onSubmit={handleSubmit} noValidate className={asPage ? '' : 'space-y-5'}>
        {/* V6-1: en página, dos paneles en escritorio (configuración a la izquierda, vista previa amplia a la
            derecha); en tablet y móvil una columna con la vista previa arriba. La ventana (V4) sigue apilada. */}
        <div className={asPage ? 'grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(320px,400px)_minmax(0,1fr)] xl:grid-cols-[minmax(360px,440px)_minmax(0,1fr)]' : 'space-y-5'}>
        <div
          className={
            asPage
              ? 'sticky top-0 z-20 -mx-1 bg-cream px-1 pb-2 pt-1 lg:order-2 lg:top-4 lg:mx-0 lg:bg-transparent lg:p-0'
              : 'sticky -top-5 z-20 -mx-1 bg-white px-1 pb-3 pt-1 sm:-top-6'
          }
        >
          <div className={asPage ? 'rounded-3xl border border-coral-100 bg-white p-3 shadow-[0_6px_24px_-12px_rgba(46,42,38,0.25)] sm:p-4' : ''}>
            <PreviewFrame
              slide={preview}
              device={device}
              onDeviceChange={setDevice}
              onPointDrag={onPointDrag}
              animationKey={`${replay}-${JSON.stringify(design.animations || {})}`}
              variant={asPage ? 'panel' : 'default'}
            />
          </div>
        </div>

        <div className={asPage ? 'overflow-hidden rounded-3xl border border-ink/10 bg-white/70 lg:order-1' : 'space-y-5'}>
          {asPage && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-coral-700 px-4 py-3 text-white">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold">
                <Settings size={20} aria-hidden="true" /> Configuración del {noun}
              </h2>
              <div className="flex gap-1 text-xs font-semibold">
                <button type="button" onClick={() => setOpenSections(new Set(sectionIds))} className="rounded-full px-2 py-1 hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
                  Abrir todo
                </button>
                <button type="button" onClick={() => setOpenSections(new Set())} className="rounded-full px-2 py-1 hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
                  Cerrar todo
                </button>
              </div>
            </div>
          )}
          <div className={asPage ? 'space-y-2 p-3' : 'space-y-2'}>

        {isHero && (
          <Section {...sec('identificacion')}>
            <FormField id="slide-name" label="Nombre interno" hint={`Solo para administradores. ${form.name.length}/${NAME_MAX}`} error={errors.name}>
              {(a11y) => (
                <input {...a11y} type="text" value={form.name} maxLength={NAME_MAX} onChange={(e) => set({ name: e.target.value })} placeholder="Ej.: Libros – campaña de regreso a clases" className="input-field" />
              )}
            </FormField>
            <div>
              <label htmlFor="slide-page" className="mb-1 block text-sm font-semibold">
                Página donde se muestra
              </label>
              <select id="slide-page" value={form.page_key} onChange={(e) => set({ page_key: e.target.value })} className="input-field">
                {pageOptions(categories).map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                    {p.inactive ? ' (inactiva: no se mostrará)' : ''}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-ink/50">Si la categoría está inactiva, su Hero no se muestra en la tienda.</p>
            </div>
          </Section>
        )}

        {isHero && (
          <Section {...sec('tamano')}>
            <HeroSizeControls size={design.size} onChange={(size) => setDesign((d) => { const { size: _old, ...rest } = d; return size ? { ...rest, size } : rest })} errors={designErrors} />
          </Section>
        )}

        <Section {...sec('medio')}>
          <div className="flex flex-wrap items-center gap-2">
            <label className="btn-secondary cursor-pointer !py-2 text-sm focus-within:outline focus-within:outline-[3px] focus-within:outline-coral-500">
              <ImagePlus size={16} aria-hidden="true" />
              {uploading ? 'Subiendo…' : imageUrl ? 'Cambiar imagen' : 'Subir imagen'}
              <input type="file" accept={IMAGE_ACCEPT} onChange={handleFile} disabled={uploading} className="sr-only" />
            </label>
            {imageUrl && (
              <button type="button" onClick={removeImage} className="btn-secondary !py-2 text-sm">
                <Trash2 size={16} aria-hidden="true" /> Quitar
              </button>
            )}
            <label className="btn-secondary cursor-pointer !py-2 text-sm focus-within:outline focus-within:outline-[3px] focus-within:outline-coral-500">
              <Video size={16} aria-hidden="true" />
              {uploading ? 'Subiendo…' : videoUrl ? 'Cambiar vídeo' : 'Subir vídeo'}
              <input type="file" accept={VIDEO_ACCEPT} onChange={handleFile} disabled={uploading} className="sr-only" />
            </label>
            {videoUrl && (
              <button type="button" onClick={removeVideo} className="btn-secondary !py-2 text-sm">
                <Trash2 size={16} aria-hidden="true" /> Quitar vídeo
              </button>
            )}
          </div>
          <p className="text-xs text-ink/50">
            {MEDIA_RULES.image.label}; {MEDIA_RULES.gif.label}; {MEDIA_RULES.video.label}. Recomendado: horizontal, 1600 × 600 px.
            Para vídeo se recomienda MP4 (H.264): el MOV solo se acepta si este navegador puede reproducirlo.
            {mediaKind === 'video' && imageUrl && ' La imagen se usa como portada y respaldo del vídeo.'}
            {mediaKind === 'video' && !imageUrl && ' Puedes subir también una imagen como portada y respaldo.'}
            {mediaKind === 'gif' && ' Con «reducir movimiento» activado en el dispositivo se mostrará un fotograma fijo cuando el navegador lo permita.'}
          </p>
          {errors.content && (
            <p role="alert" className="text-xs font-semibold text-coral-700">
              {errors.content}
            </p>
          )}
        </Section>

        <Section {...sec('fondo')}>
          <ColorField
            id="slide-bg-color"
            label="Color de fondo"
            value={form.background_color}
            onChange={(background_color) => set({ background_color })}
            error={errors.background_color}
            fallback={DEFAULT_BG}
          />
          <p className="text-xs text-ink/50">
            Obligatorio si el slide no tiene imagen, GIF ni vídeo. Con medio es opcional: se ve mientras carga o si el medio falla,
            y se conserva aunque quites el medio.
          </p>
        </Section>

        <Section {...sec('capa')}>
          <OverlayControls overlay={design.overlay} onChange={(overlay) => patchDesign({ overlay })} />
          {imageUrl || videoUrl ? (
            <FocalControls focal={design.focal} imageUrl={imageUrl} onChange={(focal) => patchDesign({ focal })} />
          ) : (
            <p className="text-xs text-ink/50">El punto de enfoque aparece cuando el slide tiene imagen, GIF o vídeo.</p>
          )}
        </Section>

        <Section {...sec('textos')}>
          {isHero && (
            <div className="space-y-2">
              <FormField id="slide-label" label="Etiqueta" hint={`Una línea corta sobre el título. ${form.label.length}/${LABEL_MAX}`} error={errors.label}>
                {(a11y) => (
                  <input
                    {...a11y}
                    type="text"
                    value={form.label}
                    maxLength={LABEL_MAX}
                    ref={labelRef}
                    onChange={(e) => setText('label', e.target.value.replace(/\n/g, ' '))}
                    placeholder="Ej.: Nueva colección"
                    className={`input-field ${upper('label') ? 'uppercase' : ''}`}
                  />
                )}
              </FormField>
              <UppercaseToggle id="slide-label-upper" element="label" typography={design.typography?.label} onChange={(v) => setTypography('label', v)} />
              <ColorField id="typo-label-color" label="Color de etiqueta" value={design.typography?.label?.color || subtitleColor} onChange={(color) => setTypography('label', { ...(design.typography?.label || {}), color })} fallback={subtitleColor} />
            </div>
          )}

          <MultilineField
            id="slide-title"
            label="Texto principal"
            value={form.title}
            onChange={(v) => setText('title', v)}
            max={TITLE_MAX}
            error={errors.title}
            placeholder="Ej.: Nueva colección de temporada"
            inputRef={titleRef}
            uppercase={upper('title')}
            extra={
              <>
                <UppercaseToggle id="slide-title-upper" element="title" typography={design.typography?.title} onChange={(v) => setTypography('title', v)} />
                <ColorField id="slide-title-color" label="Color del texto principal" value={form.title_color} onChange={(title_color) => set({ title_color })} error={errors.title_color} />
                <SpanToolbar id="slide-title" label="el texto principal" text={form.title} spans={design.spans?.title || []} onChange={setSpans('title')} inputRef={titleRef} />
              </>
            }
          />

          <div className="rounded-2xl border border-ink/10 p-3">
            <TitleImageControls
              titleImage={design.title_image}
              onUpload={handleTitleImage}
              uploading={uploadingTitleImage}
              onChange={(title_image) => patchDesign({ title_image })}
              onRemove={removeTitleImage}
              hasTitle={Boolean(form.title.trim())}
            />
            {designErrors.titleImage && (
              <p role="alert" className="mt-2 text-xs font-semibold text-coral-700">
                {designErrors.titleImage}
              </p>
            )}
          </div>

          <MultilineField
            id="slide-subtitle"
            label="Texto secundario"
            value={form.subtitle}
            onChange={(v) => setText('subtitle', v)}
            max={SUBTITLE_MAX}
            error={errors.subtitle}
            placeholder="Ej.: Juguetes y libros para cada etapa"
            inputRef={subtitleRef}
            uppercase={upper('subtitle')}
            extra={
              <>
                <UppercaseToggle id="slide-subtitle-upper" element="subtitle" typography={design.typography?.subtitle} onChange={(v) => setTypography('subtitle', v)} />
                <ColorField id="slide-subtitle-color" label="Color del texto secundario" value={form.subtitle_color} onChange={(subtitle_color) => set({ subtitle_color })} error={errors.subtitle_color} />
                <SpanToolbar id="slide-subtitle" label="el texto secundario" text={form.subtitle} spans={design.spans?.subtitle || []} onChange={setSpans('subtitle')} inputRef={subtitleRef} />
              </>
            }
          />

          {isHero && (
            <div className="space-y-2">
              <FormField id="slide-description" label="Descripción" hint={`${countLines(form.description)}/${DESCRIPTION_MAX_LINES} líneas · ${form.description.length}/${DESCRIPTION_MAX} caracteres`} error={errors.description}>
                {(a11y) => (
                  <textarea
                    {...a11y}
                    ref={descriptionRef}
                    rows={4}
                    value={form.description}
                    onChange={(e) => {
                      const next = e.target.value.replace(/\r\n?/g, '\n')
                      if (countLines(next) > DESCRIPTION_MAX_LINES || next.length > DESCRIPTION_MAX) return
                      setText('description', next)
                    }}
                    className={`input-field ${upper('description') ? 'uppercase' : ''}`}
                  />
                )}
              </FormField>
              <UppercaseToggle id="slide-description-upper" element="description" typography={design.typography?.description} onChange={(v) => setTypography('description', v)} />
              <ColorField
                id="typo-description-color"
                label="Color general del texto"
                value={design.typography?.description?.color || subtitleColor}
                onChange={(color) => setTypography('description', { ...(design.typography?.description || {}), color })}
                fallback={subtitleColor}
              />
              <SpanToolbar id="slide-description" label="la descripción" text={form.description} spans={design.spans?.description || []} onChange={setSpans('description')} inputRef={descriptionRef} />
            </div>
          )}
        </Section>

        <Section {...sec('tipografia')}>
          <p className="text-xs text-ink/50">Tamaños numéricos en rem o em por dispositivo, tipo de letra y peso. Los tipos de letra de Google Fonts que añadas aparecen aquí y en los botones.</p>
          {(isHero ? ['label', 'title', 'subtitle', 'description'] : ['title', 'subtitle']).map((el) => (
            <ElementTypography
              key={el}
              element={el}
              typography={design.typography?.[el]}
              onChange={(value) => setTypography(el, value)}
              fonts={fonts}
              errors={designErrors}
              onAddFont={() => setAddingFont(true)}
            />
          ))}
          {errors.design && (
            <p role="alert" className="text-xs font-semibold text-coral-700">
              {errors.design}
            </p>
          )}
        </Section>

        <Section {...sec('animaciones')}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-ink/50">Animación inicial al aparecer el Hero y animación continua mientras se ve, para todo el texto o solo para algunas palabras.</p>
            <button type="button" onClick={() => setReplay((n) => n + 1)} className="btn-secondary !px-3 !py-1 text-xs">
              Reproducir animaciones
            </button>
          </div>
          {reducedMotion && (
            <p role="status" className="rounded-xl bg-sun-100 p-2 text-xs text-ink/70">
              Tu dispositivo tiene activado «reducir movimiento»: la vista previa no muestra animaciones, igual que la verán los visitantes con esa preferencia.
            </p>
          )}
          {(isHero ? ['label', 'title', 'subtitle', 'description'] : ['title', 'subtitle']).map((el) => (
            <ElementAnimation
              key={el}
              id={`anim-${el}`}
              element={el}
              animation={design.animations?.[el]}
              text={form[el] || ''}
              inputRef={textRefs[el]}
              onMessage={(m) => toast.error(m)}
              onChange={(value) =>
                setDesign((d) => {
                  const animations = { ...(d.animations || {}) }
                  if (value) animations[el] = value
                  else delete animations[el]
                  return { ...d, animations }
                })
              }
            />
          ))}
        </Section>

        <Section {...sec('posicion')}>
          <div role="radiogroup" aria-label="Modo de posición de los textos" className="grid gap-2 sm:grid-cols-2">
            {[
              [TEXT_MODES.GROUP, 'Grupal', 'Todos los textos se mueven juntos como un bloque.'],
              [TEXT_MODES.INDEPENDENT, 'Independiente', 'Cada texto tiene su propia posición y mover uno no mueve los demás.'],
            ].map(([value, title, desc]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={form.text_position_mode === value}
                onClick={() => changeMode(value)}
                className={`rounded-2xl border-2 p-3 text-left transition focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-coral-500 ${
                  form.text_position_mode === value ? 'border-coral-500 bg-coral-50' : 'border-ink/10 hover:border-coral-400'
                }`}
              >
                <span className="block text-sm font-bold">{title}</span>
                <span className="block text-xs text-ink/60">{desc}</span>
              </button>
            ))}
          </div>

          <div role="radiogroup" aria-label="Posición según el dispositivo" className="grid gap-2 sm:grid-cols-2">
            {[
              [DEVICE_MODES.SHARED, 'Igual en todos los dispositivos', 'Una sola configuración para escritorio, tablet y móvil.'],
              [DEVICE_MODES.PER_DEVICE, 'Distinta por dispositivo', 'Escritorio, tablet y móvil conservan cada uno su propia posición.'],
            ].map(([value, title, desc]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={placements.deviceMode === value}
                onClick={() => changeDeviceMode(value)}
                className={`rounded-2xl border-2 p-3 text-left transition focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-coral-500 ${
                  placements.deviceMode === value ? 'border-coral-500 bg-coral-50' : 'border-ink/10 hover:border-coral-400'
                }`}
              >
                <span className="block text-sm font-bold">{title}</span>
                <span className="block text-xs text-ink/60">{desc}</span>
              </button>
            ))}
          </div>
          {perDevice && <DeviceEditSwitch label="Dispositivo que se edita" device={device} onChange={setDevice} />}

          {independent ? (
            <div className="grid gap-5 sm:grid-cols-2">
              {isHero && <PlacementControl id="pos-label" label="Posición de la etiqueta" value={placementValue('label')} onChange={(v) => setPlacementValue('label', v)} />}
              <PlacementControl id="pos-title" label="Posición del texto principal" value={placementValue('title')} onChange={(v) => setPlacementValue('title', v)} />
              <PlacementControl id="pos-subtitle" label="Posición del texto secundario" value={placementValue('subtitle')} onChange={(v) => setPlacementValue('subtitle', v)} />
              {isHero && <PlacementControl id="pos-description" label="Posición de la descripción" value={placementValue('description')} onChange={(v) => setPlacementValue('description', v)} />}
            </div>
          ) : (
            <PlacementControl id="pos-group" label="Posición de los textos (grupo)" value={placementValue('text')} onChange={(v) => setPlacementValue('text', v)} />
          )}
        </Section>

        <Section {...sec('botones')}>
          <HeroButtonsEditor buttons={buttons} onChange={setButtons} categories={categories} errors={buttonErrors} idPrefix="slide-btn" fonts={fonts} />
          {errors.buttons && (
            <p role="alert" className="text-xs font-semibold text-coral-700">
              {errors.buttons}
            </p>
          )}
          {buttons.length > 0 && (
            <div className="space-y-3">
              <div role="radiogroup" aria-label="Modo de posición de los botones" className="grid gap-2 sm:grid-cols-2">
                {[
                  [BUTTONS_MODES.GROUP, 'Botones juntos', 'Todos los botones se mueven juntos, en una fila.'],
                  [BUTTONS_MODES.INDEPENDENT, 'Cada botón por separado', 'Cada botón tiene su propia posición; mover uno no mueve los demás.'],
                ].map(([value, title, desc]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={placements.buttonsMode === value}
                    onClick={() => changeButtonsMode(value)}
                    className={`rounded-2xl border-2 p-3 text-left transition focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-coral-500 ${
                      placements.buttonsMode === value ? 'border-coral-500 bg-coral-50' : 'border-ink/10 hover:border-coral-400'
                    }`}
                  >
                    <span className="block text-sm font-bold">{title}</span>
                    <span className="block text-xs text-ink/60">{desc}</span>
                  </button>
                ))}
              </div>
              {perDevice && <DeviceEditSwitch label="Dispositivo que se edita (botones)" device={device} onChange={setDevice} />}
              {buttonsIndependent ? (
                <div className="grid gap-5 sm:grid-cols-2">
                  {buttons.map((b, i) => (
                    <PlacementControl
                      key={b.id}
                      id={`pos-btn-${i}`}
                      label={`Posición del botón ${i + 1}${b.label?.trim() ? `: «${b.label.trim().split('\n')[0]}»` : ''}`}
                      value={buttonPlacementValue(b)}
                      onChange={(v) => setButtonPlacement(b.id, v)}
                      subject="el botón"
                    />
                  ))}
                </div>
              ) : (
                <PlacementControl id="pos-buttons" label="Posición de los botones" value={placementValue('buttons')} onChange={(v) => setPlacementValue('buttons', v)} subject="los botones" />
              )}
            </div>
          )}
        </Section>

        <Section {...sec('publicacion')}>
          <div>
            <label htmlFor="slide-status" className="mb-1 block text-sm font-semibold">
              Estado de publicación
            </label>
            <select id="slide-status" value={form.status} onChange={(e) => set({ status: e.target.value })} className="input-field">
              {STATUSES.map((st) => (
                <option key={st.value} value={st.value}>
                  {st.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-ink/50" aria-live="polite">
              {STATUSES.find((st) => st.value === form.status)?.help}
            </p>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={form.is_active} onChange={(e) => set({ is_active: e.target.checked })} className="h-4 w-4 accent-coral-500" />
            {isHero ? 'Hero activo' : 'Slide activo'} (se muestra cuando está Publicado)
          </label>

          {form.status === 'published' && (
            <ScheduleFields
              state={schedule}
              onChange={(s2) => setSchedule(s2)}
              errors={scheduleErrors}
              successors={successorOptions(allSlides, { id: slide?.id, kind, page_key: isHero ? form.page_key : 'inicio' })}
              idPrefix="ed"
            />
          )}
          {errors.schedule && (
            <p role="alert" className="text-xs font-semibold text-coral-700">
              {errors.schedule}
            </p>
          )}
          <button type="button" onClick={openSimulation} className="btn-secondary !py-2 text-sm">
            Simular publicación
          </button>
        </Section>

        <Section {...sec('plantilla')}>
          <p className="text-xs text-ink/50">
            Guarda este contenido como plantilla reutilizable. La plantilla es una copia independiente: no se publica y no cambia si después editas este {noun}.
          </p>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[12rem] flex-1">
              <label htmlFor="slide-template-name" className="mb-1 block text-xs font-semibold">
                Nombre de la plantilla
              </label>
              <input id="slide-template-name" type="text" value={templateName} maxLength={NAME_MAX} onChange={(e) => setTemplateName(e.target.value)} className="input-field" />
            </div>
            <button type="button" onClick={saveAsTemplate} disabled={savingTemplate || saving} className="btn-secondary !py-2 text-sm">
              {savingTemplate ? 'Guardando…' : 'Guardar como plantilla'}
            </button>
          </div>
        </Section>

          </div>
        </div>
        </div>

        {/* V6-1: barra de acciones. Mismas acciones y estados que V5: Borrador (draft), Preparado (ready) y
            «Crear / Guardar cambios», que guarda con el estado elegido en «Publicación». */}
        <div
          className={
            asPage
              ? 'sticky bottom-0 z-30 mt-5 rounded-3xl border border-ink/10 bg-white/95 p-2 sm:p-3 shadow-[0_-6px_24px_-14px_rgba(46,42,38,0.35)] backdrop-blur supports-[backdrop-filter]:bg-white/85'
              : 'border-t border-ink/10 pt-4'
          }
        >
          <div className={asPage ? 'grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end sm:gap-3' : 'flex gap-3'}>
            <button type="button" onClick={handleClose} disabled={saving || uploading} className={`btn-secondary ${asPage ? '!px-3 !py-2 text-sm leading-tight sm:!py-2.5 sm:text-base sm:!px-4 sm:min-w-[9rem]' : 'flex-1'}`}>
              <X size={17} aria-hidden="true" className="text-coral-700" /> Cancelar
            </button>
            <button
              type="button"
              onClick={() => handleSubmit(null, 'draft')}
              disabled={saving || uploading}
              className={`btn-secondary ${asPage ? '!border-coral-400 !px-3 text-coral-700 !py-2 text-sm leading-tight sm:!py-2.5 sm:text-base sm:!px-4 sm:min-w-[11rem]' : 'flex-1'}`}
            >
              {asPage && <Save size={17} aria-hidden="true" />} Guardar como borrador
            </button>
            <button
              type="button"
              onClick={() => handleSubmit(null, 'ready')}
              disabled={saving || uploading}
              className={
                asPage
                  ? 'btn-primary !bg-coral-700 !px-3 hover:!bg-coral-700 !py-2 text-sm leading-tight sm:!py-2.5 sm:text-base sm:!px-4 sm:min-w-[11rem]'
                  : 'btn-secondary flex-1'
              }
            >
              {asPage && <CircleCheck size={17} aria-hidden="true" />} Guardar como preparado
            </button>
            <button
              type="submit"
              disabled={saving || uploading}
              className={asPage ? 'btn-primary !bg-green-700 !px-3 hover:!bg-green-800 !py-2 text-sm leading-tight sm:!py-2.5 sm:text-base sm:!px-4 sm:min-w-[9rem]' : 'btn-primary flex-1'}
            >
              {asPage && <Rocket size={17} aria-hidden="true" />}
              {saving ? 'Guardando…' : isEditing ? 'Guardar cambios' : `Crear ${noun}`}
            </button>
          </div>
        </div>
      </form>

      {addingFont && <AddFontDialog onClose={() => setAddingFont(false)} onAdded={() => refetchFonts()} />}
      {simulating && <SimulateDialog slides={allSlides} categories={categories} kind={kind} pageKey={simulating.page_key} candidate={simulating} onClose={() => setSimulating(null)} />}
    </EditorFrame>
  )
}

// Contenedor del editor: ventana (V4) o página (V5-5)
function EditorFrame({ asPage, onClose, dismissible, children }) {
  if (!asPage) {
    return (
      <Modal onClose={onClose} labelledBy="slide-modal-title" size="max-w-3xl" dismissible={dismissible}>
        {children}
      </Modal>
    )
  }
  return (
    <section aria-labelledby="slide-modal-title" className="mx-auto w-full max-w-[1600px]">
      {children}
    </section>
  )
}
