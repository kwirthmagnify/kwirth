import { jsPDF } from 'jspdf'
import { autoTable } from 'jspdf-autotable'
import type { IPdf } from '../common/index'

/*
    The front-end implementation of DCE `pdf`.

    jspdf and jspdf-autotable are bundled INTO this DCE's front.js — they are the content. At runtime the core calls
    create() once and stores the result at window.__kwirth_dce__['pdf'], where consumers read it with
    getDce<IPdf>('pdf').
*/
export const createPdfFront = (id: string): IPdf => ({
    id,
    jsPDF,
    autoTable
})
