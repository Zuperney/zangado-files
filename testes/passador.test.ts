import assert from 'node:assert/strict'
import { test } from 'node:test'
import { comandoDaTecla, destinoDoPassador } from '../src/comum/passador.ts'

test('comandoDaTecla: setas e PageUp/PageDown avançam e voltam', () => {
  for (const t of ['ArrowRight', 'ArrowDown', 'PageDown']) assert.equal(comandoDaTecla(t), 'proximo')
  for (const t of ['ArrowLeft', 'ArrowUp', 'PageUp']) assert.equal(comandoDaTecla(t), 'anterior')
})

test('comandoDaTecla: B e ponto deixam o telão preto', () => {
  for (const t of ['b', 'B', '.']) assert.equal(comandoDaTecla(t), 'preto')
})

test('comandoDaTecla: outras teclas não valem nada', () => {
  for (const t of ['Enter', ' ', 'Escape', 'a', 'Home']) assert.equal(comandoDaTecla(t), null)
})

test('destinoDoPassador: vale o que entrou por último no telão', () => {
  assert.equal(destinoDoPassador(null, null), null)
  assert.equal(destinoDoPassador(10, null), 'visor')
  assert.equal(destinoDoPassador(null, 10), 'powerpoint')
  assert.equal(destinoDoPassador(10, 20), 'powerpoint')
  assert.equal(destinoDoPassador(30, 20), 'visor')
})
