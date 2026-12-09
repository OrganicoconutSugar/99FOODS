import test from 'node:test'
import assert from 'node:assert/strict'
import {
  refundTimeRange,
  jakartaDate,
  netOmset,
  isPreorderTransaction,
  splitOmsetBySource,
} from '../src/lib/cashLedger.js'

test('refund masuk ke tanggal Jakarta dan mengurangi kas pada hari refund', () => {
  const range = refundTimeRange('2026-10-26', '2026-10-26')
  assert.equal(range.from, '2026-10-25T17:00:00.000Z')
  assert.equal(range.through, '2026-10-26T17:00:00.000Z')
  assert.equal(jakartaDate('2026-10-25T18:00:00.000Z'), '2026-10-26')
  assert.equal(netOmset([{ total_omset: 50000 }], [{ total_omset: 20000 }]), 30000)
})

test('splitOmsetBySource memisahkan omset kasir langsung dan omset Pre-Order termasuk refund', () => {
  assert.equal(isPreorderTransaction({ kode: 'TRX-PO-20261208-ABC123' }), true)
  assert.equal(isPreorderTransaction({ kode: 'TRX-20261208-ABC123' }), false)

  const sales = [
    { kode: 'TRX-20261208-1', total_omset: 100000 },
    { kode: 'TRX-20261208-2', total_omset: 50000 },
    { kode: 'TRX-PO-20261208-1', total_omset: 75000 },
  ]
  const refunds = [
    { kode: 'TRX-20261208-2', total_omset: 20000 },
    { kode: 'TRX-PO-20261208-1', total_omset: 25000 },
  ]

  const result = splitOmsetBySource(sales, refunds)
  assert.equal(result.kasirOmset, 130000)
  assert.equal(result.kasirCount, 2)
  assert.equal(result.poOmset, 50000)
  assert.equal(result.poCount, 1)
  assert.equal(result.totalOmset, 180000)
})
