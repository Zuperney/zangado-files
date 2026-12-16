import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lerMonitor } from '../src/comum/monitor.ts'
import type { DadosPainel } from '../src/comum/tipos.ts'

const base: DadosPainel = {
  evento: 'E', apresentador: 'Ana', proximoApresentador: 'Bia', horario: '', arquivoEsperado: 'a.pptx',
  arquivoNoCollect: 'a.pptx', donos: {}, faixaInicio: 0, faixaFim: 0, trechos: [], nomes: [], cueNoPalco: 1,
  slidesComVideo: [3, 8], palcoEntrouEm: null, palcoDuracaoMin: 0, conectado: true, segundosSemSinal: 0,
  estadoShow: 'running', apresentacao: 'a.pptx', slideAtual: 5, totalSlides: 12, totalVisiveis: 10,
  proximoVideo: 8, distanciaVideo: 3, midiaEstado: null, midiaRestanteMs: null, divergenciaArquivo: false,
  donoDaApresentacao: '', suplementoAusente: false, palcoDecorridoMs: null, palcoPrevistoMs: 0, tempoNoSlideMs: 1000
}
const ler = (m: Partial<DadosPainel> = {}) => lerMonitor({ ...base, ...m })

test('apresentando: slide, total visível, próximo vídeo e barra', () => {
  const r = ler()
  assert.deepEqual([r.sinal.texto, r.sinal.tom, r.slide, r.total], ['Apresentando', 'ok', 5, 10])
  assert.deepEqual(r.video, { rotulo: 'Próximo com vídeo', valor: '8', nota: 'daqui a 3' })
  assert.equal(r.barra.length, 10)
  assert.deepEqual(r.barra[2], { n: 3, video: true, passou: true, agora: false, grupo: null })
  assert.equal(r.barra[4].agora, true)
  assert.equal(r.aviso, null)
  assert.equal(r.noSlide, '')
})

test('sem sinal: nenhum número passa por válido', () => {
  const r = ler({ conectado: false, segundosSemSinal: 20, midiaEstado: 'playing', midiaRestanteMs: 9000 })
  assert.deepEqual([r.sinal.texto, r.sinal.tom], ['Sem sinal · 20 s', 'erro'])
  assert.equal(r.slide, null)
  assert.deepEqual(r.video, { rotulo: 'Próximo com vídeo', valor: '—', nota: '' })
  assert.equal(r.barra.some((c) => c.agora || c.passou), false)
})

test('vídeo tocando mostra a contagem', () => {
  const r = ler({ midiaEstado: 'playing', midiaRestanteMs: 65_400 })
  assert.deepEqual(r.video, { rotulo: 'Vídeo tocando · falta', valor: '1:05', nota: '' })
})

test('avisos: suplemento ganha de exibição protegida, que ganha da divergência', () => {
  const tudo = { suplementoAusente: true, apresentacao: '(none)', divergenciaArquivo: true }
  assert.equal(ler(tudo).sinal.texto, 'Suplemento não carregou')
  assert.match(ler(tudo).aviso ?? '', /OSCPoint não está escutando/)
  assert.equal(ler({ ...tudo, suplementoAusente: false }).sinal.texto, 'Exibição protegida')
  assert.match(ler({ divergenciaArquivo: true, donoDaApresentacao: 'Carla' }).aviso ?? '', /arquivo de Carla — no palco está Ana/)
  assert.match(ler({ divergenciaArquivo: true, apresentacao: 'x.pptx' }).aviso ?? '', /"x.pptx", que não é de ninguém/)
})

test('deck dividido: trecho, fora do trecho e cor de cada um', () => {
  const trechos = [{ nome: 'Ana', inicio: 1, fim: 4 }, { nome: 'Bia', inicio: 5, fim: 0 }]
  const dentro = ler({ faixaInicio: 1, faixaFim: 4, trechos, slideAtual: 2 })
  assert.deepEqual(dentro.trecho, { texto: 'trecho 1–4', fora: false })
  assert.deepEqual(dentro.barra.map((c) => c.grupo), [0, null, null, 0, 1, 1, 1, null, 1, 1])
  assert.deepEqual(dentro.legenda, [{ nome: 'Ana', faixa: '1–4' }, { nome: 'Bia', faixa: '5–10' }])
  assert.deepEqual(ler({ faixaInicio: 1, faixaFim: 4, trechos }).trecho, {
    texto: 'passou do trecho de Ana — chame Bia', fora: true
  })
  assert.deepEqual(ler({ faixaInicio: 5, trechos, slideAtual: 2 }).trecho, {
    texto: 'ainda antes do trecho (começa no 5)', fora: true
  })
})

test('parado no mesmo slide há mais de 20 s', () => {
  assert.equal(ler({ tempoNoSlideMs: 75_000 }).noSlide, 'no mesmo slide há 01:15')
  assert.equal(ler({ tempoNoSlideMs: 3_700_000 }).noSlide, 'no mesmo slide há 1:01:40')
})
