import assert from 'node:assert/strict'
import { test } from 'node:test'
import { avisoDeCancelamento, separarConflitos } from '../src/comum/conflitos.ts'

const arq = (nomeArquivo: string) => ({ nomeArquivo })

test('sem repetidos, tudo entra', () => {
  const r = separarConflitos([{ grupo: 'deck.pptx' }], [arq('apoio.pdf'), arq('qrcode.png')])
  assert.deepEqual(r.livres, [arq('apoio.pdf'), arq('qrcode.png')])
  assert.deepEqual(r.conflitantes, [])
})

test('repetido vai para conflitantes e o resto para livres', () => {
  const r = separarConflitos(
    [{ grupo: 'deck.pptx' }],
    [arq('Deck.PPTX'), arq('apoio.pdf'), arq('qrcode.png')]
  )
  assert.deepEqual(r.livres, [arq('apoio.pdf'), arq('qrcode.png')])
  assert.deepEqual(r.conflitantes, [arq('Deck.PPTX')])
})

test('só conflitos', () => {
  const r = separarConflitos([{ grupo: 'a.pdf' }, { grupo: 'b.pdf' }], [arq('A.pdf'), arq('b.pdf')])
  assert.deepEqual(r.livres, [])
  assert.deepEqual(r.conflitantes, [arq('A.pdf'), arq('b.pdf')])
})

test('dois com o mesmo nome no mesmo drop', () => {
  const r = separarConflitos([], [arq('deck.pptx'), arq('Deck.pptx')])
  assert.deepEqual(r.livres, [arq('deck.pptx')])
  assert.deepEqual(r.conflitantes, [arq('Deck.pptx')])
})

test('aviso de cancelamento: singular e plural', () => {
  assert.equal(avisoDeCancelamento(1, 'repetido'), '1 arquivo repetido não foi trazido.')
  assert.equal(avisoDeCancelamento(3, 'repetido'), '3 arquivos repetidos não foram trazidos.')
})

test('aviso de cancelamento da pergunta de versão não diz "repetido"', () => {
  assert.equal(avisoDeCancelamento(1, 'versao'), '1 arquivo não foi trazido.')
  assert.equal(avisoDeCancelamento(2, 'versao'), '2 arquivos não foram trazidos.')
})
