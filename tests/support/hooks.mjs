const STUB = new URL('./supabaseStub.mjs', import.meta.url).href
export async function resolve(specifier, context, next) {
  if (/(^|\/)lib\/supabase(\.js)?$/.test(specifier) || (/^\.\.?\/supabase(\.js)?$/.test(specifier) && context.parentURL?.includes('/src/lib/'))) {
    return { url: STUB, shortCircuit: true }
  }
  try {
    return await next(specifier, context)
  } catch (err) {
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && !/\.[cm]?jsx?$/.test(specifier)) return next(`${specifier}.js`, context)
    throw err
  }
}
