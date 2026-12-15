import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  achadosDeFonte,
  atualizarPreVoo,
  conferirFontes,
  recadoDasFontes
} from '../src/comum/fontes.ts'
import type { PreVoo } from '../src/comum/tipos.ts'

const PC = new Set(['arial', 'calibri', 'gotham'])

test('fonte instalada não gera aviso, mesmo sendo incomum', () => {
  const c = conferirFontes(['Gotham', 'Arial'], PC)
  assert.deepEqual(c, { faltando: [], daMicrosoft: [], certeza: true })
  assert.deepEqual(achadosDeFonte(c), [])
})

test('fonte que não está no computador é cobrada, com certeza', () => {
  const c = conferirFontes(['Gotham', 'Proxima Nova'], PC)
  assert.deepEqual(c, { faltando: ['Proxima Nova'], daMicrosoft: [], certeza: true })
  const [a] = achadosDeFonte(c)
  assert.equal(a.gravidade, 'atencao')
  assert.equal(a.titulo, 'A fonte Proxima Nova não está instalada neste computador')
})

test('fonte da Microsoft que falta vira nota, e não cobrança ao cliente', () => {
  const c = conferirFontes(['Aptos Display', 'Cascadia Code', 'Verdana'], PC)
  assert.deepEqual(c.faltando, [])
  assert.deepEqual(c.daMicrosoft, ['Aptos Display', 'Cascadia Code', 'Verdana'])
  assert.deepEqual(
    achadosDeFonte(c).map((a) => a.gravidade),
    ['nota']
  )
})

test('nome que só começa igual a uma fonte da Microsoft continua sendo cobrado', () => {
  assert.deepEqual(conferirFontes(['Impact Label'], PC).faltando, ['Impact Label'])
})

test('sem a lista do computador volta ao palpite, e diz que é palpite', () => {
  const c = conferirFontes(['Proxima Nova', 'Calibri'], null)
  assert.deepEqual(c, { faltando: ['Proxima Nova'], daMicrosoft: [], certeza: false })
  assert.match(achadosDeFonte(c)[0].titulo, /pode não existir/)
})

test('lista comprida mostra seis nomes e conta o resto', () => {
  const nomes = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8']
  const [a] = achadosDeFonte(conferirFontes(nomes, PC))
  assert.equal(a.titulo, '8 fontes não estão instaladas neste computador')
  assert.match(a.detalhe, /A1, A2, A3, A4, A5, A6 e mais 2\.$/)
})

test('o recado cita o arquivo, todas as fontes e o caminho no PowerPoint', () => {
  const r = recadoDasFontes('abertura.pptx', ['Proxima Nova', 'Gotham'])
  assert.match(r, /"abertura\.pptx" usa fontes que/)
  assert.match(r, /^- Proxima Nova$/m)
  assert.match(r, /^- Gotham$/m)
  assert.match(r, /Arquivo > Opções > Salvar/)
  assert.match(r, /Incorporar fontes no arquivo/)
})

test('o recado fala no singular quando é uma fonte só', () => {
  const r = recadoDasFontes('abertura.pptx', ['Gotham'])
  assert.match(r, /usa uma fonte que/)
  assert.match(r, /o arquivo da fonte/)
})

test('evento salvo antes troca o aviso fixo pela lista conferida na hora', () => {
  const antigo = {
    fontes: ['Arial', 'Gotham'],
    fontesIncomuns: ['Gotham'],
    achados: [
      { gravidade: 'atencao', titulo: 'Deck em 4:3', detalhe: '' },
      {
        gravidade: 'atencao',
        titulo: 'A fonte Gotham pode não existir na máquina de operação',
        detalhe: ''
      }
    ]
  } as unknown as PreVoo
  const novo = atualizarPreVoo(antigo)
  assert.deepEqual(novo.fontesExternas, ['Gotham'])
  assert.deepEqual(
    novo.achados.map((a) => a.titulo),
    ['Deck em 4:3']
  )
  assert.equal('fontesIncomuns' in novo, false)
})

test('pré-voo já no formato novo passa sem mudança', () => {
  const atual = { fontesExternas: ['Arial'], achados: [] } as unknown as PreVoo
  assert.equal(atualizarPreVoo(atual), atual)
})
