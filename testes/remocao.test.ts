import assert from 'node:assert/strict'
import { test } from 'node:test'
import { avisoDeRemocao } from '../src/comum/remocao.ts'

test('o aviso de remoção cita o nome', () => {
  assert.equal(avisoDeRemocao('Ana'), 'Ana saiu da programação.')
})

test('nome vazio ou só espaços vira "Apresentador sem nome"', () => {
  assert.equal(avisoDeRemocao(''), 'Apresentador sem nome saiu da programação.')
  assert.equal(avisoDeRemocao('   '), 'Apresentador sem nome saiu da programação.')
})
