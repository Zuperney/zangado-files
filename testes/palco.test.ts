import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ancorarPalco,
  decorridoMs,
  inserirNaPosicao,
  removerDaLista,
  trocarPalco,
  zerarTempos
} from '../src/comum/palco.ts'
import type { Palco } from '../src/comum/palco.ts'
import { ordenarPorInicio } from '../src/comum/horario.ts'
import type { Apresentador } from '../src/comum/tipos.ts'

const p = (id: string): Apresentador => ({ id, nome: id, inicioMin: 0, duracaoMin: 20, arquivos: [] })
const [ana, beto, caio, duda] = ['ana', 'beto', 'caio', 'duda'].map(p)

test('remover quem já falou mantém o palco em quem está falando', () => {
  const r = ancorarPalco([ana, beto, caio, duda], [beto, caio, duda], { indice: 2, entrouEm: 'x' })
  assert.deepEqual(r, { indice: 1, entrouEm: 'x' })
})

test('remover quem está no palco passa para quem tomou o lugar', () => {
  const depois = [ana, beto, duda]
  const r = ancorarPalco([ana, beto, caio, duda], depois, { indice: 2, entrouEm: 'x' })
  assert.equal(r.indice, 2)
  assert.equal(depois[r.indice].id, 'duda')
  assert.equal(r.entrouEm, null)
})

test('remover o último da lista com ele no palco recua um', () => {
  const r = ancorarPalco([ana, beto, caio, duda], [ana, beto, caio], { indice: 3, entrouEm: 'x' })
  assert.deepEqual(r, { indice: 2, entrouEm: null })
})

test('lista vazia zera o palco', () => {
  assert.deepEqual(ancorarPalco([ana], [], { indice: 0, entrouEm: 'x' }), { indice: 0, entrouEm: null })
})

test('reordenar acompanha a pessoa', () => {
  const r = ancorarPalco([ana, beto, caio], [caio, ana, beto], { indice: 1, entrouEm: 'x' })
  assert.deepEqual(r, { indice: 2, entrouEm: 'x' })
})

test('inserirNaPosicao devolve cópia e limita o índice ao tamanho', () => {
  const lista = [1, 2, 3]
  const r = inserirNaPosicao(lista, 9, 1)
  assert.deepEqual(r, [1, 9, 2, 3])
  assert.notEqual(r, lista)
  assert.deepEqual(lista, [1, 2, 3])
  assert.deepEqual(inserirNaPosicao(lista, 9, 99), [1, 2, 3, 9])
  assert.deepEqual(inserirNaPosicao(lista, 9, -5), [9, 1, 2, 3])
})

const MIN = 60_000
const T0 = Date.parse('2026-12-15T12:00:00.000Z')
const iso = (ms: number): string => new Date(ms).toISOString()
const parado: Palco = { indice: 0, entrouEm: null }

test('A fala 10 min, B entra, volta a A: cada um retoma o próprio tempo', () => {
  let r = trocarPalco([ana, beto], parado, 0, T0)
  r = trocarPalco(r.apresentadores, r.palco, 1, T0 + 10 * MIN)
  assert.equal(r.apresentadores[0].usadoMs, 10 * MIN)
  assert.equal(r.palco.entrouEm, iso(T0 + 10 * MIN))
  r = trocarPalco(r.apresentadores, r.palco, 0, T0 + 13 * MIN)
  assert.equal(r.apresentadores[1].usadoMs, 3 * MIN)
  assert.equal(r.palco.entrouEm, iso(T0 + 3 * MIN))
  assert.equal(decorridoMs(r.apresentadores[0], true, r.palco, T0 + 14 * MIN), 11 * MIN)
  assert.equal(decorridoMs(r.apresentadores[1], false, r.palco, T0 + 14 * MIN), 3 * MIN)
})

test('vários vai e volta não perdem nem criam tempo', () => {
  let r = trocarPalco([ana, beto], parado, 0, T0)
  for (let i = 1; i <= 6; i++) r = trocarPalco(r.apresentadores, r.palco, i % 2, T0 + i * MIN)
  assert.equal(decorridoMs(r.apresentadores[0], true, r.palco, T0 + 6 * MIN), 3 * MIN)
  assert.equal(r.apresentadores[1].usadoMs, 3 * MIN)
})

test('trocar para quem já está falando não altera o relógio', () => {
  const r = trocarPalco([ana], { indice: 0, entrouEm: iso(T0) }, 0, T0 + 5 * MIN)
  assert.equal(r.palco.entrouEm, iso(T0))
})

test('índice fora da lista não muda nada', () => {
  const palco = { indice: 0, entrouEm: iso(T0) }
  assert.deepEqual(trocarPalco([ana], palco, 3, T0 + MIN), { apresentadores: [ana], palco })
})

test('evento sem usadoMs funciona', () => {
  assert.equal(decorridoMs(ana, false, parado, T0), 0)
  assert.equal(decorridoMs(ana, true, parado, T0), 0)
  assert.equal(decorridoMs(ana, true, { indice: 0, entrouEm: iso(T0) }, T0 + MIN), MIN)
})

test('relógio parado no palco mostra o tempo guardado, e retoma dele', () => {
  const comTempo = { ...ana, usadoMs: 4 * MIN }
  assert.equal(decorridoMs(comTempo, true, parado, T0), 4 * MIN)
  assert.equal(trocarPalco([comTempo], parado, 0, T0).palco.entrouEm, iso(T0 - 4 * MIN))
})

test('zerarTempos apaga os tempos e volta ao primeiro, parado', () => {
  const r = zerarTempos([{ ...ana, usadoMs: MIN }, { ...beto, usadoMs: 2 * MIN }])
  assert.deepEqual(r, { apresentadores: [ana, beto], palco: { indice: 0, entrouEm: null } })
})

test('remover quem está no palco não passa o tempo a ninguém, e desfazer devolve', () => {
  const falando = { indice: 0, entrouEm: iso(T0) }
  const r = removerDaLista([ana, beto], falando, 0, T0 + 7 * MIN)
  assert.equal(r.removido.usadoMs, 7 * MIN)
  assert.deepEqual(r.restantes, [beto])
  assert.deepEqual(r.palco, parado)

  const volta = inserirNaPosicao(r.restantes, r.removido, 0)
  const palco = ancorarPalco(r.restantes, volta, r.palco)
  assert.equal(decorridoMs(volta[0], false, palco, T0 + 9 * MIN), 7 * MIN)
  assert.equal(volta[1].usadoMs, undefined)
  assert.equal(trocarPalco(volta, palco, 0, T0 + 9 * MIN).palco.entrouEm, iso(T0 + 2 * MIN))
})

test('remover quem não está no palco não mexe no relógio nem no tempo guardado', () => {
  const guardado = { ...beto, usadoMs: 2 * MIN }
  const r = removerDaLista([ana, guardado], { indice: 0, entrouEm: iso(T0) }, 1, T0 + MIN)
  assert.equal(r.removido, guardado)
  assert.deepEqual(r.palco, { indice: 0, entrouEm: iso(T0) })
})

test('reordenar por horário mantém cada tempo com o dono e o relógio de quem fala', () => {
  const lista = [
    { ...ana, inicioMin: 600, usadoMs: 5 * MIN },
    { ...beto, inicioMin: 540, usadoMs: MIN }
  ]
  const r = ordenarPorInicio(lista, { indice: 0, entrouEm: iso(T0) })
  assert.deepEqual(r.apresentadores.map((x) => [x.id, x.usadoMs]), [['beto', MIN], ['ana', 5 * MIN]])
  assert.deepEqual(r.palco, { indice: 1, entrouEm: iso(T0) })
})
