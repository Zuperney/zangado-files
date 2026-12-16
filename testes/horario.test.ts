import assert from 'node:assert/strict'
import { test } from 'node:test'
import { conflitosDeHorario } from '../src/comum/horario.ts'
import { ordenarPorInicio } from '../src/comum/horario.ts'
import type { Apresentador } from '../src/comum/tipos.ts'

const p = (id: string, inicioMin: number): Apresentador => ({
  id,
  nome: id,
  inicioMin,
  duracaoMin: 20,
  arquivos: []
})

test('lista já em ordem: nada muda', () => {
  const lista = [p('a', 540), p('b', 600), p('c', 660)]
  const r = ordenarPorInicio(lista, { indice: 1, entrouEm: 'x' })
  assert.deepEqual(r.apresentadores.map((x) => x.id), ['a', 'b', 'c'])
  assert.deepEqual(r.palco, { indice: 1, entrouEm: 'x' })
  assert.deepEqual(r.mudaram, [])
})

test('horário antes do primeiro vai para o nº 1', () => {
  const lista = [p('a', 540), p('b', 600), p('c', 510)]
  const r = ordenarPorInicio(lista, { indice: 0, entrouEm: null })
  assert.deepEqual(r.apresentadores.map((x) => x.id), ['c', 'a', 'b'])
  assert.deepEqual(r.mudaram[0], { id: 'c', nome: 'c', de: 3, para: 1 })
  assert.equal(r.mudaram.length, 3)
})

test('mesmo horário: a ordem original é mantida', () => {
  const lista = [p('a', 600), p('b', 600), p('c', 600)]
  const r = ordenarPorInicio(lista, { indice: 0, entrouEm: null })
  assert.deepEqual(r.apresentadores.map((x) => x.id), ['a', 'b', 'c'])
  assert.deepEqual(r.mudaram, [])
})

test('o palco segue a pessoa e o relógio de entrada vale', () => {
  const lista = [p('a', 540), p('b', 600), p('c', 510)]
  const r = ordenarPorInicio(lista, { indice: 1, entrouEm: 'x' })
  assert.equal(r.apresentadores[r.palco.indice].id, 'b')
  assert.deepEqual(r.palco, { indice: 2, entrouEm: 'x' })
})

test('lista vazia', () => {
  assert.deepEqual(ordenarPorInicio([], { indice: 3, entrouEm: 'x' }), {
    apresentadores: [],
    palco: { indice: 0, entrouEm: null },
    mudaram: []
  })
})

test('a lista de entrada não é alterada', () => {
  const lista = [p('a', 600), p('b', 540)]
  ordenarPorInicio(lista, { indice: 0, entrouEm: null })
  assert.deepEqual(lista.map((x) => x.id), ['a', 'b'])
})

const h = (id: string, inicioMin: number, duracaoMin: number) => ({ id, nome: id.toUpperCase(), inicioMin, duracaoMin })

test('conflitosDeHorario: quem começa antes de o anterior terminar', () => {
  const c = conflitosDeHorario([h('a', 600, 30), h('b', 615, 30), h('c', 645, 30)])
  assert.deepEqual([...c], [['b', { comNome: 'A', minutos: 15 }]])
})

test('conflitosDeHorario: mesmo horário conflita; um longo cobre vários; a ordem da lista não importa', () => {
  assert.equal(conflitosDeHorario([h('a', 600, 30), h('b', 600, 30)]).get('b')?.minutos, 30)
  const c = conflitosDeHorario([h('c', 640, 10), h('a', 600, 90), h('b', 610, 10)])
  assert.deepEqual(c.get('b'), { comNome: 'A', minutos: 80 })
  assert.deepEqual(c.get('c'), { comNome: 'A', minutos: 50 })
  assert.equal(c.has('a'), false)
})
