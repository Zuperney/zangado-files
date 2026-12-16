import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatarContagem, tempoDaPessoa, tempoDePalco, tempoPorDecorrido } from '../src/comum/tempo.ts'

const ENTROU = '2026-12-15T10:00:00.000Z'
const t0 = Date.parse(ENTROU)
const seg = (n: number): number => t0 + n * 1000

test('sem entrouEm: não começou, mostra a duração inteira', () => {
  for (const entrou of [null, 'isso não é data']) {
    const t = tempoDePalco(entrou, 20, seg(0))
    assert.deepEqual(t, { estado: 'nao-comecou', segundos: 1200, fracao: 0, texto: '20:00' })
  }
})

test('5 min depois de entrar num slot de 20 min: correndo, faltam 15:00', () => {
  const t = tempoDePalco(ENTROU, 20, seg(300))
  assert.equal(t.estado, 'correndo')
  assert.equal(t.segundos, 900)
  assert.equal(t.fracao, 0.25)
  assert.equal(t.texto, '15:00')
})

test('o restante arredonda para cima: nunca mostra 00:00 enquanto corre', () => {
  const t = tempoDePalco(ENTROU, 20, seg(1199.5))
  assert.equal(t.estado, 'correndo')
  assert.equal(t.segundos, 1)
  assert.equal(t.texto, '00:01')
})

test('exatamente no fim: estourou com excesso zero', () => {
  const t = tempoDePalco(ENTROU, 20, seg(1200))
  assert.equal(t.estado, 'estourou')
  assert.equal(t.segundos, 0)
  assert.equal(t.texto, '+00:00')
  assert.equal(t.fracao, 1)
})

test('2 min 10 s depois do fim: estourou em +02:10', () => {
  const t = tempoDePalco(ENTROU, 20, seg(1200 + 130))
  assert.equal(t.estado, 'estourou')
  assert.equal(t.segundos, 130)
  assert.equal(t.texto, '+02:10')
  assert.equal(t.fracao, 1)
})

test('entrouEm no futuro (relógio mudou): decorrido zero, nunca negativo', () => {
  const t = tempoDePalco(ENTROU, 20, seg(-3600))
  assert.equal(t.estado, 'correndo')
  assert.equal(t.segundos, 1200)
  assert.equal(t.fracao, 0)
  assert.equal(t.texto, '20:00')
})

test('duração 0 é tratada como 1 minuto', () => {
  assert.equal(tempoDePalco(null, 0, seg(0)).segundos, 60)
  assert.equal(tempoDePalco(ENTROU, 0, seg(30)).segundos, 30)
  assert.equal(tempoDePalco(ENTROU, 0, seg(60)).estado, 'estourou')
})

test('formatarContagem', () => {
  assert.equal(formatarContagem(0), '00:00')
  assert.equal(formatarContagem(65), '01:05')
  assert.equal(formatarContagem(600), '10:00')
  assert.equal(formatarContagem(3725), '1:02:05')
  assert.equal(formatarContagem(-5), '00:00')
})

// --- tempo de cada pessoa, para a lista e o cronômetro da Operação ---

const pessoa = (usadoMs?: number) =>
  ({ id: 'a', nome: 'Ana', inicioMin: 600, duracaoMin: 20, arquivos: [], usadoMs }) as const

test('tempoPorDecorrido: null é quem nunca falou e mostra a duração inteira', () => {
  assert.deepEqual(tempoPorDecorrido(null, 20), tempoDePalco(null, 20, 0))
  assert.equal(tempoPorDecorrido(300_000, 20).texto, '15:00')
  assert.equal(tempoPorDecorrido(1_330_000, 20).texto, '+02:10')
})

test('tempoDaPessoa: no palco com relógio andando conta a partir de entrouEm', () => {
  const t = tempoDaPessoa({ ...pessoa() }, true, { indice: 0, entrouEm: ENTROU }, seg(300))
  assert.equal(t.correndo, true)
  assert.equal(t.estado, 'correndo')
  assert.equal(t.texto, '15:00')
})

test('tempoDaPessoa: fora do palco com tempo guardado mostra o restante, parado', () => {
  const t = tempoDaPessoa({ ...pessoa(300_000) }, false, { indice: 1, entrouEm: ENTROU }, seg(9999))
  assert.equal(t.correndo, false)
  assert.equal(t.estado, 'correndo')
  assert.equal(t.texto, '15:00')
})

test('tempoDaPessoa: no palco com relógio parado e tempo guardado não volta a "não começou"', () => {
  const t = tempoDaPessoa({ ...pessoa(300_000) }, true, { indice: 0, entrouEm: null }, seg(0))
  assert.equal(t.correndo, false)
  assert.equal(t.estado, 'correndo')
  assert.equal(t.texto, '15:00')
})

test('tempoDaPessoa: quem estourou e saiu continua com +MM:SS', () => {
  const t = tempoDaPessoa({ ...pessoa(1_330_000) }, false, { indice: 3, entrouEm: ENTROU }, seg(0))
  assert.equal(t.estado, 'estourou')
  assert.equal(t.texto, '+02:10')
})

test('tempoDaPessoa: quem nunca falou não começou, mesmo com o relógio de outro andando', () => {
  const t = tempoDaPessoa({ ...pessoa() }, false, { indice: 0, entrouEm: ENTROU }, seg(300))
  assert.equal(t.estado, 'nao-comecou')
  assert.equal(t.correndo, false)
  assert.equal(t.texto, '20:00')
})
