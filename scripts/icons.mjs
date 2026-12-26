import { readFileSync, writeFileSync, copyFileSync } from 'node:fs'
const icons =
  'undo-2 redo-2 folder-open download pencil audio-lines chevron-down maximize minimize play pause rotate-ccw volume-2 volume-x blend shuffle sliders-horizontal sparkles cloud waves drum arrow-up-right message-circle-plus arrow-up x check loader circle-stop'.split(
    ' ',
  )
const root = 'node_modules/lucide-static/'
const body = icons
  .map((id) => {
    const svg = readFileSync(root + 'icons/' + id + '.svg', 'utf8')
    return (
      '<symbol id="' +
      id +
      '" viewBox="0 0 24 24">' +
      svg.slice(svg.indexOf('>', svg.indexOf('<svg')) + 1, svg.indexOf('</svg>')) +
      '</symbol>'
    )
  })
  .join('\n')
writeFileSync('web/icons.svg', '<svg xmlns="http://www.w3.org/2000/svg">' + body + '</svg>')
copyFileSync(root + 'LICENSE', 'LUCIDE-LICENSE')
