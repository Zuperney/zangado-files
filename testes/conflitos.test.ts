import assert from 'node:assert/strict'
import { test } from 'node:test'
import { arquivoRepetido, avisoDeCancelamento, resolverRepetido, separarConflitos } from '../src/comum/conflitos.ts'
import type { Arquivo } from '../src/comum/tipos.ts'

const arq = (nomeArquivo: string) => ({ nomeArquivo })
const no = (grupo: string, nomeArquivo = grupo) => ({ grupo, nomeArquivo })

test('sem repetidos, tudo entra', () => {
  const r = separarConflitos([no('deck.pptx')], [arq('apoio.pdf'), arq('qrcode.png')])
  assert.deepEqual(r.livres, [arq('apoio.pdf'), arq('qrcode.png')])
  assert.deepEqual(r.conflitantes, [])
})

test('repetido vai para conflitantes e o resto para livres', () => {
  const r = separarConflitos(
    [no('deck.pptx')],
    [arq('Deck.PPTX'), arq('apoio.pdf'), arq('qrcode.png')]
  )
  assert.deepEqual(r.livres, [arq('apoio.pdf'), arq('qrcode.png')])
  assert.deepEqual(r.conflitantes, [arq('Deck.PPTX')])
})

test('só conflitos', () => {
  const r = separarConflitos([no('a.pdf'), no('b.pdf')], [arq('A.pdf'), arq('b.pdf')])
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

const a = (id: string, nomeArquivo: string, liberado: boolean, extra: Partial<Arquivo> = {}) =>
  ({
    id,
    grupo: 'deck.pptx',
    nomeArquivo,
    nomeNoCollect: nomeArquivo,
    liberado,
    coletadoEm: 'ontem',
    ...extra
  }) as Arquivo

const nomes = (l: Arquivo[]) => l.map((x) => `${x.id}:${x.nomeNoCollect}:${x.liberado ? 'palco' : 'guardado'}`)

test('nome que entrou como nova versão também é repetido, mesmo fora do grupo', () => {
  const r = separarConflitos([no('deck_v3.pptx', 'Palestra final.pptx')], [arq('palestra FINAL.pptx')])
  assert.deepEqual(r.livres, [])
  assert.equal(r.conflitantes.length, 1)
})

test('repetido compara com o arquivo de mesmo nome, não com o primeiro do grupo', () => {
  const lista = [a('p', 'Palestra final.pptx', true), a('d', 'deck.pptx', false)]
  assert.equal(arquivoRepetido(lista, 'Deck.pptx')?.id, 'd')
  assert.equal(arquivoRepetido(lista, 'Palestra final.pptx')?.id, 'p')
})

test('entre os de mesmo nome, repetido é o que está no palco', () => {
  const lista = [a('nova', 'deck.pptx', false), a('velha', 'deck.pptx', true)]
  assert.equal(arquivoRepetido(lista, 'deck.pptx')?.id, 'velha')
  assert.equal(arquivoRepetido(lista.map((x) => ({ ...x, liberado: false })), 'deck.pptx')?.id, 'nova')
})

test('sem o nome, cai no grupo', () => {
  assert.equal(arquivoRepetido([a('p', 'Outra.pptx', true)], 'deck.pptx')?.id, 'p')
  assert.equal(arquivoRepetido([], 'deck.pptx'), undefined)
})

test('manter o que está no palco: a entrante fica guardada com sufixo', () => {
  const r = resolverRepetido([a('d', 'deck.pptx', true)], a('n', 'deck.pptx', true), 'd', false)
  assert.deepEqual(nomes(r), ['n:deck_v1.pptx:guardado', 'd:deck.pptx:palco'])
  assert.equal(r[1].coletadoEm, 'ontem')
})

test('a solta vence: fica com o nome e vai para o palco', () => {
  const r = resolverRepetido([a('d', 'deck.pptx', true)], a('n', 'deck.pptx', true), 'd', true)
  assert.deepEqual(nomes(r), ['n:deck.pptx:palco', 'd:deck_v1.pptx:guardado'])
  assert.equal(r[1].coletadoEm, null)
})

test('manter arquivo guardado não mexe no palco', () => {
  const lista = [a('p', 'Palestra final.pptx', true), a('d', 'deck.pptx', false)]
  const r = resolverRepetido(lista, a('n', 'deck.pptx', true), 'd', false)
  assert.deepEqual(nomes(r), ['n:deck_v2.pptx:guardado', 'p:Palestra final.pptx:palco', 'd:deck.pptx:guardado'])
})

const duasHomonimas = () => [
  a('nova', 'deck.pptx', false),
  a('velha', 'deck.pptx', true, { nomeNoCollect: 'deck_v1.pptx' })
]

test('manter a antiga no palco: nenhum nome se repete no collect', () => {
  const r = resolverRepetido(duasHomonimas(), a('n', 'deck.pptx', true), 'velha', false)
  assert.deepEqual(nomes(r), ['n:deck_v3.pptx:guardado', 'nova:deck_v2.pptx:guardado', 'velha:deck.pptx:palco'])
})

test('a solta vence sobre a antiga: sufixo existente fica, quem tinha o nome ganha outro', () => {
  const r = resolverRepetido(duasHomonimas(), a('n', 'deck.pptx', true), 'velha', true)
  assert.deepEqual(nomes(r), ['n:deck.pptx:palco', 'nova:deck_v2.pptx:guardado', 'velha:deck_v1.pptx:guardado'])
})

test('sufixo pula o que já existe', () => {
  const lista = [a('d', 'deck.pptx', true), a('o', 'deck_v2.pptx', false, { grupo: 'x' })]
  const com = [...lista, a('e', 'e.pptx', false)]
  const r = resolverRepetido(com, a('n', 'deck.pptx', true), 'd', false)
  assert.equal(r[0].nomeNoCollect, 'deck_v3.pptx')
})
