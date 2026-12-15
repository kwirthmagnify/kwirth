# PDF

A **dynamic core extension** (DCE) for [Kwirth](https://kwirthmagnify.dev): Shared PDF library for Kwirth extensions (jsPDF + jspdf-autotable): consumers build multi-page documents with tables via getDce(), without each bundling its own copy

A DCE brings **objects**, not data and not screens: Kwirth calls its factory **once**, keeps what it returns, and any other extension can ask for it by id.

## Consuming it

Declare the dependency in the consumer's `package.json`, with the minimum version:

```json
"requiresExtension": [{ "extensionType": "dce", "id": "pdf", "minVersion": "0.1.0" }]
```

Then, in the front end, take jsPDF and autoTable from the instance Kwirth keeps — never bundle your own copy:

```ts
import { getDce, hasDce } from '@kwirthmagnify/kwirth-common-front'
import type { IPdf } from '@kwirthmagnify/kwirth-dce-pdf'   // types only (devDependency)

if (hasDce('pdf')) {
    const { jsPDF, autoTable } = getDce<IPdf>('pdf')
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' })
    doc.text('Report', 40, 50)
    autoTable(doc, { startY: 70, head: [['Day', 'Value']], body: rows, showHead: 'everyPage' })
    doc.save('report.pdf')
}
```

`autoTable` adds the pages a long table needs, with its header repeated. jsPDF's `doc.html()` and SVG images are
**not** available: html2canvas, canvg and dompurify are left out of the bundle (they were half of its size).

## Building

```
npm install
npm run build      # typecheck + dist
npm run watch      # rebuild on every save
npm test
```

Install it from **☰ → Manage extensions → DCE** in Kwirth. Updating a DCE needs the Kwirth back end **restarted**.

Part of [Kwirth](https://github.com/kwirthmagnify/kwirth).
