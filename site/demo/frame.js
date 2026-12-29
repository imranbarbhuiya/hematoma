// The demo has the colours of the page around it.
const outer = parent === window ? null : parent.document.documentElement
const paint = () => { document.documentElement.style.colorScheme = outer?.dataset.theme ?? '' }
if (outer) {
  paint()
  new parent.MutationObserver(paint).observe(outer, { attributes: true, attributeFilter: ['data-theme'] })
}
