# PDF DCE

A **library** [dynamic core extension](index): it shares [jsPDF](https://github.com/parallax/jsPDF) and its tables add-on, [jspdf-autotable](https://github.com/simonbengtsson/jsPDF-AutoTable), with every extension that lets the user download a PDF.

| | |
|---|---|
| id | `pdf` |
| package | `@kwirthmagnify/kwirth-dce-pdf` |
| sides | front only |
| source | `dces/pdf` in the kwirth repo |

The PDF is built **in the browser**: nothing is sent to the back end to make it. A kwirth where no extension makes PDFs does not need this DCE, and one where several do loads the libraries once.

## What it provides

```ts
interface IPdf {
    readonly id: string
    readonly jsPDF: typeof import('jspdf')['jsPDF']
    readonly autoTable: typeof import('jspdf-autotable')['autoTable']
}
```

- **`jsPDF`** is the document's class: `new jsPDF({ orientation, unit, format })`.
- **`autoTable(doc, options)`** draws a table and adds the pages a long one needs, with the header repeated on each.

## Consuming it

```json
"requiresExtension": [{ "extensionType": "dce", "id": "pdf", "minVersion": "0.1.0" }]
```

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

Take both from the instance, and never bundle your own copy: sharing one is the point of the DCE.

## What it leaves out

jsPDF's **`doc.html()`** and **SVG images** do not work. They need three more libraries (html2canvas, canvg and dompurify) that were half of the bundle's size, so they are not in it. Build the document with text, tables and PNG or JPEG images.
