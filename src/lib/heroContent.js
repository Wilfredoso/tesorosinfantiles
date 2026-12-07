// Campos de CONTENIDO de un slide/Hero (lo que se copia a plantillas y versiones; no incluye estado,
// página, orden ni fechas de publicación).
export const CONTENT_FIELDS = [
  'image_url', 'video_url', 'background_color', 'title', 'subtitle', 'label', 'description', 'title_color', 'subtitle_color',
  'text_position_mode', 'text_position', 'title_position', 'subtitle_position', 'buttons_position', 'buttons', 'design',
]

export function contentFrom(snapshot = {}) {
  return Object.fromEntries(CONTENT_FIELDS.filter((k) => snapshot[k] !== undefined).map((k) => [k, snapshot[k]]))
}
