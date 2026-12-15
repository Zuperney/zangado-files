import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ancorarPalco, inserirNaPosicao } from '../src/comum/palco.ts'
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
