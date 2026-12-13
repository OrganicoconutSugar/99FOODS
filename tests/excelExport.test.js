import test from 'node:test'
import assert from 'node:assert/strict'
import { buildSpreadsheetXml, neutralizeFormula } from '../src/lib/excelExport.js'

test('neutralizeFormula menetralkan prefix berbahaya (=, +, -, @)', () => {
  assert.equal(neutralizeFormula('=CMD|"/C calc"!A0'), "'=CMD|\"/C calc\"!A0")
  assert.equal(neutralizeFormula('+1+1'), "'+1+1")
  assert.equal(neutralizeFormula('-SUM(A1:A2)'), "'-SUM(A1:A2)")
  assert.equal(neutralizeFormula('@HYPERLINK'), "'@HYPERLINK")
  assert.equal(neutralizeFormula('Dimsum Mentai'), 'Dimsum Mentai')
})

test('buildSpreadsheetXml membuat multi-sheet Excel XML valid dan aman dari XSS/formula', () => {
  const xml = buildSpreadsheetXml([
    { name: 'Ringkasan', rows: [['Judul', 'Nilai'], ['Omset', 250000]] },
    { name: 'Transaksi/Detail:1', rows: [{ Kode: 'TRX-1', Catatan: '=HYPERLINK("http://evil") & <tag>' }] },
  ])

  assert.match(xml, /<Worksheet ss:Name="Ringkasan">/)
  assert.match(xml, /<Data ss:Type="Number">250000<\/Data>/)
  assert.match(xml, /<Worksheet ss:Name="Transaksi Detail 1">/)
  assert.match(xml, /&apos;=HYPERLINK\(&quot;http:\/\/evil&quot;\) &amp; &lt;tag&gt;/)
})
