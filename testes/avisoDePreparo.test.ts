import assert from 'node:assert/strict'
import { test } from 'node:test'
import { criarLimitador, estadosPorArquivo, tamanhoDaTela } from '../src/main/avisoDePreparo.ts'

const dorme = (ms: number) => new Promise((r) => setTimeout(r, ms))

test('tamanhoDaTela: pixels físicos da segunda tela; sem ela, 1920x1080', () => {
  assert.deepEqual(tamanhoDaTela({ bounds: { width: 2560, height: 1440 }, scaleFactor: 1.5 }), { largura: 3840, altura: 2160 })
  assert.deepEqual(tamanhoDaTela(null), { largura: 1920, altura: 1080 })
})

test('estadosPorArquivo: cada id recebe o estado do caminho dele', () => {
  const pronto = { situacao: 'pronto' as const, feitas: 1, total: 1, avisos: [] }
  const ids = new Map([
    ['D:\\a.pdf', ['1', '2']],
    ['D:\\b.pdf', ['3']]
  ])
  assert.deepEqual(estadosPorArquivo(new Map([['D:\\a.pdf', pronto]]), ids), { '1': pronto, '2': pronto })
})

test('criarLimitador: avisa na hora, junta os seguintes e não perde o último', async () => {
  let vezes = 0
  const aviso = criarLimitador(() => vezes++, 40)
  aviso()
  aviso()
  aviso()
  assert.equal(vezes, 1)
  await dorme(70)
  assert.equal(vezes, 2)
  await dorme(70)
  assert.equal(vezes, 2)
  aviso()
  assert.equal(vezes, 3)
})
