/*
    What DCE `pdf` hands its consumers.

    Consumers import THIS file for the types only: at runtime they get the instance the core keeps, through
    getDce<IPdf>('pdf'). The instance exposes jsPDF and jspdf-autotable, so every consumer shares a single copy of
    the libraries instead of each bundling its own: a document of several pages, and tables that split across them
    by themselves, with the header repeated on each page.
*/

/** The jspdf module namespace, as a type. */
export type TJsPdf = typeof import('jspdf')
/** The jspdf-autotable module namespace, as a type. */
export type TAutoTable = typeof import('jspdf-autotable')

export interface IPdf {
    /** The DCE's id, as the core installed it. */
    readonly id: string
    /** The jsPDF class: `new jsPDF({ orientation, unit, format })`. */
    readonly jsPDF: TJsPdf['jsPDF']
    /** autoTable(doc, options): draws a table, adding the pages it needs. */
    readonly autoTable: TAutoTable['autoTable']
}
