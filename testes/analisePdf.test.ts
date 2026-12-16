import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  criarLeitorPdf,
  dataDoPdf,
  preVooDePdf,
  preVooDeErroPdf,
  tamanhoGirado,
  type LeituraPdf,
  type ResultadoLeituraPdf
} from '../src/main/analisePdf.ts'
import { escolherArquivoDoMonitor, ehPdf, proporcaoForaDoPadrao, situacaoDe } from '../src/comum/situacao.ts'
import type { Apresentador, Arquivo } from '../src/comum/tipos.ts'

test('PDF 16:9 (1280x720): proporção 16:9, páginas no total e sem achado', () => {
  const pv = preVooDePdf('a1', 'Ana.pdf', { total: 8, largura: 1280, altura: 720 })
  assert.equal(pv.proporcao, '16:9')
  assert.equal(pv.totalSlides, 8)
  assert.equal(pv.arquivoId, 'a1')
  assert.equal(pv.nomeArquivo, 'Ana.pdf')
  assert.deepEqual(pv.achados, [])
  assert.equal(pv.ok, true)
  assert.equal(pv.erro, undefined)
  assert.equal(pv.criadoEm, undefined)
})

test('PDF 4:3 (1024x768): proporção 4:3, achado de atenção e o selo da situação acusa', () => {
  const pv = preVooDePdf('d1', 'Diana.pdf', { total: 6, largura: 1024, altura: 768, criadoEm: '2024-03-05T14:20:00.000Z' })
  assert.equal(pv.proporcao, '4:3')
  assert.equal(pv.criadoEm, '2024-03-05T14:20:00.000Z')
  assert.equal(pv.achados.length, 1)
  assert.equal(pv.achados[0].gravidade, 'atencao')

  const arquivo = {
    id: 'd1', grupo: 'diana.pdf', origem: 'C:\\Diana.pdf', nomeArquivo: 'Diana.pdf', nomeNoCollect: 'Diana.pdf',
    tipo: 'documento', tamanho: 1, mtime: '2026-12-15T10:00:00.000Z', trazidoEm: '2026-12-15T10:00:00.000Z',
    coletadoEm: '2026-12-15T10:00:00.000Z', liberado: true
  } as Arquivo
  const p = { id: 'p', nome: 'Diana', arquivos: [arquivo] } as unknown as Apresentador
  assert.equal(proporcaoForaDoPadrao(p, { d1: pv }), '4:3')
  // Proporção é selo, não "problema no arquivo".
  assert.equal(situacaoDe(p, { d1: pv }, new Set()).tipo, 'pronto')
})

test('página girada: largura e altura trocam em 90 e 270 graus', () => {
  assert.deepEqual(tamanhoGirado(720, 1280, 90), { largura: 1280, altura: 720 })
  assert.deepEqual(tamanhoGirado(720, 1280, 270), { largura: 1280, altura: 720 })
  assert.deepEqual(tamanhoGirado(720, 1280, -90), { largura: 1280, altura: 720 })
  assert.deepEqual(tamanhoGirado(1280, 720, 180), { largura: 1280, altura: 720 })
  assert.deepEqual(tamanhoGirado(1280, 720, 0), { largura: 1280, altura: 720 })
  const girada = tamanhoGirado(540, 960, 90)
  assert.equal(preVooDePdf('g', 'g.pdf', { total: 1, ...girada }).proporcao, '16:9')
})

test('data do PDF: D:AAAAMMDDHHmmSS com fuso vira ISO; lixo vira undefined', () => {
  assert.equal(dataDoPdf("D:20240305142000-03'00'"), '2024-03-05T17:20:00.000Z')
  assert.equal(dataDoPdf('D:20240305142000Z'), '2024-03-05T14:20:00.000Z')
  assert.equal(dataDoPdf("D:20240305142000+01'30"), '2024-03-05T12:50:00.000Z')
  assert.equal(dataDoPdf('D:2024'), '2024-01-01T00:00:00.000Z')
  assert.equal(dataDoPdf('ontem'), undefined)
  assert.equal(dataDoPdf(''), undefined)
  assert.equal(dataDoPdf(undefined), undefined)
  assert.equal(dataDoPdf('D:20241345000000Z'), undefined)
})

test('PDF com senha ou estragado: pré-voo com erro, sem achados', () => {
  assert.match(preVooDeErroPdf('x', 'x.pdf', 'senha').erro ?? '', /senha/)
  assert.match(preVooDeErroPdf('x', 'x.pdf', 'falha').erro ?? '', /Não consegui abrir este PDF/)
  assert.equal(preVooDeErroPdf('x', 'x.pdf', 'falha').proporcao, 'desconhecida')
})

test('leitor: um por vez, e o mesmo arquivo na mesma versão é lido uma vez só', async () => {
  let rodando = 0
  let maximo = 0
  const lidos: string[] = []
  const leitor = criarLeitorPdf({
    assinatura: async (c) => `v1:${c}`,
    ler: async (c): Promise<LeituraPdf> => {
      rodando++
      maximo = Math.max(maximo, rodando)
      lidos.push(c)
      await new Promise((r) => setTimeout(r, 10))
      rodando--
      return { total: 1, largura: 4, altura: 3, capa: null }
    }
  })
  await Promise.all([leitor.ler('C:\\a.pdf'), leitor.ler('C:\\b.pdf'), leitor.ler('C:\\a.pdf')])
  await leitor.ler('C:\\a.pdf')
  assert.equal(maximo, 1)
  assert.deepEqual(lidos, ['C:\\a.pdf', 'C:\\b.pdf'])
})

test('leitor: arquivo trocado no disco é lido de novo; leitura que lança vira falha', async () => {
  let versao = 'v1'
  let n = 0
  const leitor = criarLeitorPdf({
    assinatura: async () => versao,
    ler: async (): Promise<LeituraPdf> => {
      n++
      if (n === 1) throw new Error('quebrou')
      return { total: 2, largura: 16, altura: 9, capa: null }
    }
  })
  assert.deepEqual(await leitor.ler('C:\\a.pdf'), { erro: 'falha' })
  // Mesma versão: a falha não é repetida.
  assert.deepEqual(await leitor.ler('C:\\a.pdf'), { erro: 'falha' })
  assert.equal(n, 1)
  versao = 'v2'
  assert.equal((await leitor.ler('C:\\a.pdf')).erro, undefined)
  assert.equal(n, 2)
})

test('leitor: arquivo que não existe não chama a janela', async () => {
  let n = 0
  const leitor = criarLeitorPdf({
    assinatura: async () => null,
    ler: async (): Promise<LeituraPdf> => {
      n++
      return { total: 1, largura: 1, altura: 1, capa: null }
    }
  })
  assert.deepEqual(await leitor.ler('C:\\sumiu.pdf'), { erro: 'falha' })
  assert.equal(n, 0)
})

function arq(o: Partial<Arquivo>): Arquivo {
  return {
    id: 'x', grupo: 'x', origem: 'C:\\x', nomeArquivo: 'x', nomeNoCollect: 'x', tipo: 'outro', tamanho: 1,
    mtime: '', trazidoEm: '', coletadoEm: null, liberado: true, ...o
  } as Arquivo
}

test('monitor: PDF no palco não vira o deck esperado (sem aviso de divergência)', () => {
  const pdf = arq({ id: 'p', nomeArquivo: 'Ana.PDF', tipo: 'documento' })
  const png = arq({ id: 'i', nomeArquivo: 'qr.png', tipo: 'imagem' })
  const deck = arq({ id: 'd', nomeArquivo: 'Ana.pptx', tipo: 'apresentacao' })
  assert.equal(escolherArquivoDoMonitor([pdf]), undefined)
  assert.equal(escolherArquivoDoMonitor([pdf, png])?.id, 'i')
  assert.equal(escolherArquivoDoMonitor([pdf, deck])?.id, 'd')
  assert.equal(escolherArquivoDoMonitor([]), undefined)
  assert.equal(ehPdf('a.Pdf'), true)
  assert.equal(ehPdf('a.pdf.pptx'), false)
})

test('leitor: prazo estourado não fica guardado (a próxima vez lê de novo)', async () => {
  let n = 0
  const leitor = criarLeitorPdf({
    assinatura: async () => 'v1',
    ler: async (): Promise<ResultadoLeituraPdf> => {
      n++
      return n === 1 ? { erro: 'prazo' } : { total: 1, largura: 16, altura: 9, capa: null }
    }
  })
  assert.deepEqual(await leitor.ler('C:\\lento.pdf'), { erro: 'prazo' })
  assert.equal((await leitor.ler('C:\\lento.pdf')).erro, undefined)
  assert.equal(n, 2)
})

test('PDF que estourou o prazo: pré-voo com erro que diz isso', () => {
  assert.match(preVooDeErroPdf('x', 'x.pdf', 'prazo').erro ?? '', /demorou/)
})
