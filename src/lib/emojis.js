// V7-M5d — Quitar emojis de un texto conservando sus saltos de línea y párrafos.
// Lo usan el panel (vista previa «Sin emojis») y el servidor (importación). Sin dependencias.
const EMOJI = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}\u{20E3}]/gu

export const hasEmojis = (text) => {
  EMOJI.lastIndex = 0
  return EMOJI.test(String(text ?? ''))
}

export function stripEmojis(text) {
  if (text === null || text === undefined) return text
  return String(text)
    .split('\n')
    .map((l) => l.replace(EMOJI, ' ').replace(/[ \t]{2,}/g, ' ').replace(/\s+([.,;:!?)])/g, '$1').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
