import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pedidoDePreparo } from '../src/comum/preparo.ts'
import type { Apresentador, Arquivo, EstadoPreparo } from '../src/comum/tipos.ts'

const arq = (id: string, mais: Partial<Arquivo> = {}) =>
  ({ id, grupo: id, nomeArquivo: `${id}.pdf`, liberado: true, ...mais }) as Arquivo
const pessoa = (id: string, ...arquivos: Arquivo[]) => ({ id, arquivos }) as Apresentador
const feito: EstadoPreparo = { situacao: 'pronto', feitas: 1, total: 1, avisos: [] }

const lista = [
  pessoa('ana', arq('a')),
  pessoa('bia', arq('deck', { nomeArquivo: 'deck.pptx' }), arq('b')),
  pessoa('caio', arq('c2', { grupo: 'c' }), arq('c1', { grupo: 'c', liberado: false }), arq('g', { liberado: false }))
]

test('pedido de preparo: só PDF em uso e liberado, na ordem do evento', () => {
  assert.deepEqual(pedidoDePreparo(lista, 0, null, {}).ids, ['a', 'b', 'c2'])
  // Voltou à versão antiga: é ela que se prepara.
  const voltou = [pessoa('caio', arq('c2', { grupo: 'c', liberado: false }), arq('c1', { grupo: 'c' }))]
  assert.deepEqual(pedidoDePreparo(voltou, 0, null, {}).ids, ['c1'])
})

test('pedido de preparo: quem está no palco passa na frente; senão o selecionado', () => {
  assert.equal(pedidoDePreparo(lista, 1, 'caio', {}).prioridadeId, 'b')
  // O do palco já passou (ou não tem como): a vez é do selecionado.
  assert.equal(pedidoDePreparo(lista, 1, 'caio', { b: feito }).prioridadeId, 'c2')
  assert.equal(pedidoDePreparo(lista, 1, 'caio', { b: { ...feito, situacao: 'sem-preparo' } }).prioridadeId, 'c2')
  assert.equal(pedidoDePreparo(lista, 1, null, { b: feito }).prioridadeId, null)
  assert.equal(pedidoDePreparo([pessoa('x'), ...lista], 0, 'bia', {}).prioridadeId, 'b')
  assert.deepEqual(pedidoDePreparo([], 0, null, {}), { ids: [], prioridadeId: null })
})
