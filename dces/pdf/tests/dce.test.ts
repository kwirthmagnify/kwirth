// DCE `pdf`: the object it hands out — jsPDF and autoTable, shared by all consumers.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPdfFront } from '../src/front/PdfDceImpl'

test('createPdfFront returns an object with the DCE id', () => {
    assert.equal(createPdfFront('pdf').id, 'pdf')
})

test('two calls share the same libraries (singleton modules)', () => {
    const a = createPdfFront('pdf')
    const b = createPdfFront('pdf')
    assert.equal(a.jsPDF, b.jsPDF)
    assert.equal(a.autoTable, b.autoTable)
})

test('🔴 a table longer than a page splits across pages, and the document is a real PDF', () => {
    const { jsPDF, autoTable } = createPdfFront('pdf')
    const doc = new jsPDF({ unit: 'pt', format: 'a4' })
    const body = Array.from({ length: 200 }, (_, i) => [`row ${i}`, String(i)])
    autoTable(doc, { head: [['Name', 'Value']], body })
    assert.ok(doc.getNumberOfPages() > 1, `${doc.getNumberOfPages()} pages`)
    const bytes = doc.output('arraybuffer')
    assert.equal(new TextDecoder().decode(bytes.slice(0, 5)), '%PDF-')
})
