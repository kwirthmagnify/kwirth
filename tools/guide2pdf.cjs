// A guide page (Markdown) → PDF with headless Chromium, as the other IRIA PDFs are made. Uses the back's `marked` and the Playwright of
// the guide's own project (the nearest e2e/node_modules/playwright or node_modules/playwright above the page).
// From the project's folder:
//   node ../../tools/guide2pdf.cjs docs/guide/user/00-beginners.md docs/pdf/LLM-Router-BEGINNERS-en.pdf "IRIA LLM Router for beginners" "<subtitle>"
const fs = require('fs'), path = require('path')
const [mdPath, outPath, title, subtitle] = process.argv.slice(2)
if (!mdPath || !outPath || !title) {
  console.error('usage: node tools/guide2pdf.cjs <page.md> <out.pdf> "<title>" ["<subtitle>"]')
  process.exit(1)
}
const marked = require(path.resolve(__dirname, '../back/node_modules/marked'))
const playwrightFrom = (start) => {
  for (let d = path.resolve(start); ; d = path.dirname(d)) {
    for (const c of [path.join(d, 'e2e/node_modules/playwright'), path.join(d, 'node_modules/playwright')]) if (fs.existsSync(c)) return c
    if (d === path.dirname(d)) throw new Error(`no Playwright found above ${start}: install the e2e of the guide's project`)
  }
}
const { chromium } = require(playwrightFrom(path.dirname(mdPath)))
const dir = path.dirname(mdPath)
let md = fs.readFileSync(mdPath, 'utf8')
// docsify callouts '!> text' (possibly over several lines) → a marked blockquote with a class marker
md = md.split(/\n{2,}/).map(block => block.startsWith('!> ') ? `<div class="callout">${marked(block.slice(3).replace(/\n/g, ' '))}</div>` : block).join('\n\n')
let html = marked(md)
// images: SVGs inlined (they carry their own dark background), others as file URLs
html = html.replace(/<p>(<img [^>]*>)<\/p>/g, '$1')
html = html.replace(/<img src="([^"]+)" alt="([^"]*)"[^>]*>/g, (_, src, alt) => {
  const file = path.resolve(dir, src)
  if (file.endsWith('.svg')) return `<figure>${fs.readFileSync(file, 'utf8').replace(/width="\d+" height="\d+"/, 'width="100%"')}<figcaption>${alt}</figcaption></figure>`
  return `<figure><img src="file://${file}" alt="${alt}"><figcaption>${alt}</figcaption></figure>`
})
// links inside the guide lead nowhere on paper: kept as text
html = html.replace(/<a href="(?!https?:)[^"]*">([\s\S]*?)<\/a>/g, '<span class="ref">$1</span>')
const css = `
@page { size: A4; margin: 18mm 16mm 18mm 16mm; }
body { font-family: Roboto, 'Segoe UI', Helvetica, Arial, sans-serif; font-size: 10.5pt; line-height: 1.5; color: #1d1f23; }
.cover { border-left: 6px solid #f5820a; padding: 4mm 0 4mm 6mm; margin-bottom: 8mm; }
.cover .brand { color: #f5820a; font-weight: 700; letter-spacing: .08em; font-size: 9pt; }
.cover h1 { margin: 2mm 0 1mm; font-size: 22pt; border: 0; }
.cover .sub { color: #5b6270; font-size: 10pt; }
h1 { font-size: 18pt; } h2 { font-size: 14pt; color: #1d1f23; border-bottom: 2px solid #f5820a; padding-bottom: 1mm; margin-top: 8mm; page-break-after: avoid; }
h3 { font-size: 11.5pt; margin-top: 5mm; page-break-after: avoid; }
table { border-collapse: collapse; width: 100%; margin: 3mm 0; font-size: 9pt; page-break-inside: avoid; }
th, td { border: 1px solid #d6d9de; padding: 1.5mm 2mm; vertical-align: top; text-align: left; }
th { background: #f3f4f6; }
code { font-family: 'JetBrains Mono', Consolas, monospace; font-size: 9pt; background: #f3f4f6; padding: 0 1mm; border-radius: 2px; }
figure { margin: 4mm 0; page-break-inside: avoid; } figcaption { font-size: 8.5pt; color: #5b6270; text-align: center; margin-top: 1mm; }
.callout { border-left: 4px solid #f5820a; background: #fff6ec; padding: 2mm 4mm; margin: 3mm 0; page-break-inside: avoid; }
.callout p { margin: 1mm 0; }
.ref { font-weight: 500; }
h2:has(+ figure) { break-before: page; }
p:has(+ table) { break-after: avoid; }
ul, ol { padding-left: 6mm; } li { margin: .8mm 0; }`
// the page's own first heading becomes the cover
html = html.replace(/<h1[^>]*>[\s\S]*?<\/h1>/, '')
const doc = `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>${css}</style></head><body>
<div class="cover"><div class="brand">IRIA OPERAE</div><h1>${title}</h1><div class="sub">${subtitle ?? ''}</div></div>${html}</body></html>`
;(async () => {
  const b = await chromium.launch(); const p = await b.newPage()
  await p.setContent(doc, { waitUntil: 'load' })
  await p.pdf({ path: outPath, format: 'A4', printBackground: true, displayHeaderFooter: true,
    headerTemplate: '<div></div>',
    footerTemplate: `<div style="font-size:7pt;color:#8a909b;width:100%;padding:0 16mm;display:flex;justify-content:space-between"><span>${title}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
    margin: { top: '18mm', bottom: '18mm', left: '16mm', right: '16mm' } })
  await b.close()
})()
