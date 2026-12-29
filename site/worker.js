// The site is static. Decided here: everybody gets HTTPS, and an agent that asks for Markdown gets the page as Markdown.
export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.protocol === 'http:' && url.hostname !== 'localhost') return Response.redirect(url.href.replace('http:', 'https:'), 301)
    const isPage = !/\.\w+$/.test(url.pathname)
    if (!isPage) return env.ASSETS.fetch(request)
    if ((request.headers.get('accept') ?? '').includes('text/markdown')) {
      const markdown = await env.ASSETS.fetch(new URL(`${url.pathname.replace(/\/$/, '') || '/index'}.md`, url))
      if (markdown.ok) return untouched(markdown, request)
    }
    return untouched(await env.ASSETS.fetch(request), request)
  },
}

/** `no-transform`, or Cloudflare adds its analytics to the page. It doesn't compress the page then either, so that is done here. */
function untouched(answer, request) {
  const headers = new Headers(answer.headers)
  headers.set('Cache-Control', 'public, max-age=0, must-revalidate, no-transform')
  headers.set('Vary', 'Accept, Accept-Encoding')
  const { status } = answer
  // The header of the request always says gzip here, whatever the browser takes.
  if (!answer.body || !/\bgzip\b/.test(request.cf?.clientAcceptEncoding ?? '')) return new Response(answer.body, { status, headers })
  headers.set('Content-Encoding', 'gzip')
  headers.delete('Content-Length')
  return new Response(answer.body.pipeThrough(new CompressionStream('gzip')), { status, headers, encodeBody: 'manual' })
}
