const XML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
}

function escapeXml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => XML_ESCAPES[ch])
}

/**
 * Cegah Excel Formula Injection (CSV/DDE Injection) pada teks input user
 * yang diawali =, +, -, @, tab, atau CR.
 */
export function neutralizeFormula(value) {
  const str = String(value ?? '')
  return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str
}

function sanitizeSheetName(name, fallbackIndex) {
  const cleaned = String(name || `Sheet${fallbackIndex}`)
    .replace(/[\\/?*[\]:]/g, ' ')
    .trim()
    .slice(0, 31)
  return cleaned || `Sheet${fallbackIndex}`
}

function renderCell(value, isHeader = false) {
  const styleAttr = isHeader ? ' ss:StyleID="hdr"' : ''
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `<Cell${styleAttr}><Data ss:Type="Number">${value}</Data></Cell>`
  }
  const safeText = escapeXml(neutralizeFormula(value))
  return `<Cell${styleAttr}><Data ss:Type="String">${safeText}</Data></Cell>`
}

/**
 * Bangun XML SpreadsheetML multi-sheet yang terbuka native di Excel, LibreOffice, & Google Sheets.
 *
 * @param {Array<{ name: string, rows: Array<Array<string|number>> | Array<Record<string, any>> }>} sheets
 * @returns {string}
 */
export function buildSpreadsheetXml(sheets) {
  const worksheets = sheets.map((sheet, idx) => {
    const sheetName = escapeXml(sanitizeSheetName(sheet.name, idx + 1))
    const rawRows = Array.isArray(sheet.rows) ? sheet.rows : []
    let matrix = []
    let hasHeader = false

    if (rawRows.length > 0 && !Array.isArray(rawRows[0]) && typeof rawRows[0] === 'object' && rawRows[0] !== null) {
      const headers = Object.keys(rawRows[0])
      hasHeader = true
      matrix = [headers, ...rawRows.map(obj => headers.map(k => obj[k] ?? ''))]
    } else {
      matrix = rawRows.map(r => (Array.isArray(r) ? r : [r]))
    }

    const xmlRows = matrix
      .map((row, rowIdx) => `<Row>${row.map(cell => renderCell(cell, hasHeader && rowIdx === 0)).join('')}</Row>`)
      .join('')

    return `<Worksheet ss:Name="${sheetName}"><Table>${xmlRows}</Table></Worksheet>`
  }).join('')

  return '<?xml version="1.0" encoding="UTF-8"?>'
    + '<?mso-application progid="Excel.Sheet"?>'
    + '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"'
    + ' xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">'
    + '<Styles><Style ss:ID="hdr"><Font ss:Bold="1"/></Style></Styles>'
    + worksheets
    + '</Workbook>'
}

export function downloadSpreadsheet(sheets, filename) {
  const xml = buildSpreadsheetXml(sheets)
  const blob = new Blob(['\uFEFF', xml], { type: 'application/vnd.ms-excel;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename.endsWith('.xls') ? filename : `${filename.replace(/\.xlsx?$/i, '')}.xls`
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
