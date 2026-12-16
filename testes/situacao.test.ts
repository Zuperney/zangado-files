import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  contarParaCopiar,
  proporcaoForaDoPadrao,
  resumoDeSituacoes,
  rotuloDaVersao,
  situacaoDe,
  type Situacao
} from '../src/comum/situacao.ts'
import type { Apresentador, Arquivo, PreVoo } from '../src/comum/tipos.ts'

let n = 0
function arq(o: Partial<Arquivo> = {}): Arquivo {
  n++
  return {
    id: o.id ?? `a${n}`,
    grupo: o.grupo ?? `arquivo${n}.pptx`,
    origem: 'C:\\x.pptx',
    nomeArquivo: 'x.pptx',
    nomeNoCollect: 'x.pptx',
    tipo: 'pptx',
    tamanho: 1,
    mtime: '2026-12-15T10:00:00.000Z',
    trazidoEm: '2026-12-15T10:00:00.000Z',
    coletadoEm: '2026-12-15T10:00:00.000Z',
    liberado: true,
    ...o
  } as Arquivo
}
const ap = (arquivos: Arquivo[]): Apresentador => ({
  id: 'p', nome: 'Ana', inicioMin: 540, duracaoMin: 20, arquivos
})
function preVoo(arquivoId: string, o: Partial<PreVoo> = {}): PreVoo {
  return {
    arquivoId, nomeArquivo: 'x.pptx', analisadoEm: '2026-12-15T10:00:00.000Z', ok: true,
    totalSlides: 3, slidesOcultos: [], slidesComVideo: [], slidesComAudio: [],
    proporcao: '16:9', larguraPx: 1920, alturaPx: 1080, fontes: [], fontesExternas: [],
    midiaLinkada: [], bytesDeMidia: 0, achados: [], ...o
  }
}

test('sem nenhum arquivo', () => {
  const s = situacaoDe(ap([]), {}, null)
  assert.equal(s.tipo, 'sem-arquivo')
  assert.equal(s.rotulo, 'Sem arquivo')
})

test('só arquivos guardados: nada liberado, nunca pronto', () => {
  const s = situacaoDe(ap([arq({ liberado: false })]), {}, null)
  assert.equal(s.tipo, 'nada-liberado')
  assert.equal(s.rotulo, 'Nada liberado')
})

test('achado de atenção vira problema com o título como motivo', () => {
  const a = arq()
  const pv = preVoo(a.id, { achados: [{ gravidade: 'atencao', titulo: 'Vídeo linkado', detalhe: '' }] })
  const s = situacaoDe(ap([a]), { [a.id]: pv }, null)
  assert.equal(s.tipo, 'problema')
  assert.equal(s.rotulo, 'Problema no arquivo')
  assert.equal(s.motivo, 'Vídeo linkado')
})

test('fonte que falta neste computador é problema; instalada, não', () => {
  const a = arq()
  const pv = preVoo(a.id, { fontesExternas: ['Gotham'] })
  const falta = situacaoDe(ap([a]), { [a.id]: pv }, new Set(['arial']))
  assert.equal(falta.tipo, 'problema')
  assert.match(falta.motivo ?? '', /Gotham/)
  const ok = situacaoDe(ap([a]), { [a.id]: pv }, new Set(['gotham']))
  assert.notEqual(ok.tipo, 'problema')
})

test('só nota não conta como problema', () => {
  const a = arq()
  const pv = preVoo(a.id, { achados: [{ gravidade: 'nota', titulo: 'Slide oculto', detalhe: '' }] })
  assert.equal(situacaoDe(ap([a]), { [a.id]: pv }, null).tipo, 'pronto')
})

test('falta copiar e pronto', () => {
  const pendente = situacaoDe(ap([arq({ coletadoEm: null })]), {}, null)
  assert.equal(pendente.tipo, 'falta-copiar')
  assert.equal(pendente.rotulo, 'Falta copiar')
  const pronto = situacaoDe(ap([arq()]), {}, null)
  assert.equal(pronto.tipo, 'pronto')
  assert.equal(pronto.rotulo, 'Pronto')
})

test('problema vence falta copiar', () => {
  const a = arq({ coletadoEm: null })
  const pv = preVoo(a.id, { achados: [{ gravidade: 'erro', titulo: 'Quebrado', detalhe: '' }] })
  assert.equal(situacaoDe(ap([a]), { [a.id]: pv }, null).tipo, 'problema')
})

test('vários arquivos com problema: motivo do primeiro e (+N)', () => {
  const a = arq()
  const b = arq()
  const pre = {
    [a.id]: preVoo(a.id, { achados: [{ gravidade: 'atencao', titulo: 'Vídeo linkado', detalhe: '' }] }),
    [b.id]: preVoo(b.id, { achados: [{ gravidade: 'erro', titulo: 'Quebrado', detalhe: '' }] })
  }
  assert.equal(situacaoDe(ap([a, b]), pre, null).motivo, 'Vídeo linkado (+1)')
})

test('arquivo liberado sem pré-voo não é problema', () => {
  assert.equal(situacaoDe(ap([arq()]), {}, new Set()).tipo, 'pronto')
})

test('versão antiga do grupo não conta: vale a mais nova', () => {
  const nova = arq({ grupo: 'g' })
  const velha = arq({ grupo: 'g', coletadoEm: null })
  assert.equal(situacaoDe(ap([nova, velha]), {}, null).tipo, 'pronto')
})

test('versão antiga em uso: vale o pré-voo dela, não o da mais nova guardada', () => {
  const nova = arq({ id: 'nova', grupo: 'g', liberado: false })
  const velha = arq({ id: 'velha', grupo: 'g', liberado: true })
  const pre = {
    nova: preVoo('nova', { achados: [{ gravidade: 'erro', titulo: 'Fonte faltando', detalhe: '' }] })
  }
  assert.equal(situacaoDe(ap([nova, velha]), pre, null).tipo, 'pronto')
  const preVelha = {
    velha: preVoo('velha', { achados: [{ gravidade: 'erro', titulo: 'Quebrado', detalhe: '' }] })
  }
  const s = situacaoDe(ap([nova, velha]), preVelha, null)
  assert.equal(s.tipo, 'problema')
  assert.equal(s.motivo, 'Quebrado')
})

test('mais nova e antiga guardadas: nada liberado', () => {
  const nova = arq({ grupo: 'g', liberado: false })
  const velha = arq({ grupo: 'g', liberado: false })
  assert.equal(situacaoDe(ap([nova, velha]), {}, null).tipo, 'nada-liberado')
})

test('resumoDeSituacoes conta por tipo', () => {
  const s = (tipo: Situacao['tipo']): Situacao => ({ tipo, rotulo: '', motivo: null })
  const r = resumoDeSituacoes([s('pronto'), s('pronto'), s('problema'), s('sem-arquivo'), s('falta-copiar')])
  assert.deepEqual(r, { 'sem-arquivo': 1, 'nada-liberado': 0, problema: 1, 'falta-copiar': 1, pronto: 2 })
  assert.deepEqual(resumoDeSituacoes([]), {
    'sem-arquivo': 0, 'nada-liberado': 0, problema: 0, 'falta-copiar': 0, pronto: 0
  })
})

test('contarParaCopiar inclui guardados', () => {
  const r = contarParaCopiar([
    ap([arq({ coletadoEm: null }), arq({ coletadoEm: null, liberado: false }), arq()]),
    ap([arq({ coletadoEm: null })])
  ])
  assert.equal(r, 3)
})

test('rotuloDaVersao', () => {
  const agora = new Date(2026, 11, 15, 12, 0)
  const iso = (m: number, d: number, h: number, mi: number): string =>
    new Date(2026, m, d, h, mi).toISOString()
  assert.equal(rotuloDaVersao(1, iso(11, 15, 8, 40), agora), 'hoje, 08:40')
  assert.equal(rotuloDaVersao(2, iso(11, 15, 8, 40), agora), '2ª versão · hoje, 08:40')
  assert.equal(rotuloDaVersao(3, iso(11, 14, 17, 5), agora), '3ª versão · ontem, 17:05')
  assert.equal(rotuloDaVersao(1, iso(11, 12, 17, 5), agora), '12/12, 17:05')
  assert.equal(rotuloDaVersao(1, 'lixo', agora), '')
  // Em grupo com várias versões a 1ª também se numera.
  assert.equal(rotuloDaVersao(1, iso(11, 14, 17, 5), agora, true), '1ª versão · ontem, 17:05')
})

test('sem lista de fontes instaladas, fonte incomum sozinha não vira problema', () => {
  const a = arq()
  const pv = preVoo(a.id, { fontesExternas: ['Gotham'] })
  const s = situacaoDe(ap([a]), { [a.id]: pv }, null)
  assert.notEqual(s.tipo, 'problema')
  assert.equal(s.tipo, 'pronto')
  const b = arq({ coletadoEm: null })
  const s2 = situacaoDe(ap([b]), { [b.id]: preVoo(b.id, { fontesExternas: ['Gotham'] }) }, null)
  assert.equal(s2.tipo, 'falta-copiar')
})

test('sem lista de fontes, erro já gravado no pré-voo continua sendo problema', () => {
  const a = arq()
  const pv = preVoo(a.id, { achados: [{ gravidade: 'erro', titulo: 'Arquivo corrompido', detalhe: '' }] })
  const s = situacaoDe(ap([a]), { [a.id]: pv }, null)
  assert.equal(s.tipo, 'problema')
  assert.equal(s.motivo, 'Arquivo corrompido')
})

test('com lista real de fontes, fonte faltando continua sendo problema', () => {
  const a = arq()
  const pv = preVoo(a.id, { fontesExternas: ['Gotham'] })
  const s = situacaoDe(ap([a]), { [a.id]: pv }, new Set(['calibri']))
  assert.equal(s.tipo, 'problema')
})

const achado43 = { gravidade: 'atencao' as const, titulo: 'Deck em 4:3', detalhe: '' }
const achado1610 = { gravidade: 'atencao' as const, titulo: 'Proporção fora do comum (16:10)', detalhe: '' }

test('pré-voo salvo só com aviso de proporção não é problema', () => {
  for (const x of [achado43, achado1610]) {
    const a = arq()
    const pv = preVoo(a.id, { achados: [x] })
    assert.equal(situacaoDe(ap([a]), { [a.id]: pv }, null).tipo, 'pronto')
    assert.equal(situacaoDe(ap([a]), { [a.id]: pv }, new Set()).tipo, 'pronto')
    const b = arq({ coletadoEm: null })
    const pvB = preVoo(b.id, { achados: [x] })
    assert.equal(situacaoDe(ap([b]), { [b.id]: pvB }, null).tipo, 'falta-copiar')
  }
})

test('proporção com mídia linkada: motivo da mídia, sem (+1)', () => {
  const a = arq()
  const pv = preVoo(a.id, {
    achados: [achado43, { gravidade: 'erro', titulo: 'Uma mídia está linkada, não embutida', detalhe: '' }]
  })
  const s = situacaoDe(ap([a]), { [a.id]: pv }, null)
  assert.equal(s.tipo, 'problema')
  assert.equal(s.motivo, 'Uma mídia está linkada, não embutida')
  // Outro arquivo só em 4:3 não entra na contagem.
  const b = arq()
  const dois = { [a.id]: pv, [b.id]: preVoo(b.id, { achados: [achado43] }) }
  assert.equal(situacaoDe(ap([a, b]), dois, null).motivo, 'Uma mídia está linkada, não embutida')
})

test('proporcaoForaDoPadrao: só a versão em uso, liberada e conhecida', () => {
  const de = (proporcao: string, o: Partial<Arquivo> = {}): string | null => {
    const a = arq(o)
    return proporcaoForaDoPadrao(ap([a]), { [a.id]: preVoo(a.id, { proporcao }) })
  }
  assert.equal(de('4:3'), '4:3')
  assert.equal(de('16:10'), '16:10')
  assert.equal(de('16:9'), null)
  assert.equal(de('desconhecida'), null)
  assert.equal(de('4:3', { liberado: false }), null)
  assert.equal(proporcaoForaDoPadrao(ap([arq()]), {}), null)

  const nova = arq({ grupo: 'g', liberado: false })
  const velha = arq({ grupo: 'g' })
  const pre = { [nova.id]: preVoo(nova.id, { proporcao: '4:3' }), [velha.id]: preVoo(velha.id) }
  assert.equal(proporcaoForaDoPadrao(ap([nova, velha]), pre), null)

  const x = arq()
  const y = arq()
  const varios = {
    [x.id]: preVoo(x.id),
    [y.id]: preVoo(y.id, { proporcao: '4:3' })
  }
  assert.equal(proporcaoForaDoPadrao(ap([x, y]), varios), '4:3')
})
