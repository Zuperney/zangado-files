import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { CSP_PDF, lerAnalisePdf, lerRespostaPdf, mesmoDocumento, rotaDoPdf, urlDaPaginaPdf, urlDePreparo } from '../src/main/protocoloPdf.ts'

const BASE = join('C:', 'app', 'out', 'visor-pdf')
const ID = '3f2b8c1e-0d4a-4b7e-9c11-2a6f0e5d9b10'
const PDF = 'D:\\MEDIA DESK\\Evento\\Ana - 14h10.pdf'
const registrados = new Map([[ID, PDF]])

const rota = (url: string) => rotaDoPdf(url, registrados, BASE)

test('rotaDoPdf: entrega a página e o pdf.js da lista fixa', () => {
  assert.deepEqual(rota('visorpdf://pdf/index.html'), { arquivo: join(BASE, 'index.html'), tipo: 'text/html; charset=utf-8' })
  assert.deepEqual(rota('visorpdf://pdf/pagina.js#pagina=2&pedido=7'), {
    arquivo: join(BASE, 'pagina.js'),
    tipo: 'text/javascript; charset=utf-8'
  })
  assert.equal(rota('visorpdf://pdf/pdf.min.mjs')?.arquivo, join(BASE, 'pdf.min.mjs'))
  assert.equal(rota('visorpdf://pdf/pdf.worker.min.mjs')?.arquivo, join(BASE, 'pdf.worker.min.mjs'))
})

test('rotaDoPdf: entrega cmaps e fontes padrão pelo nome simples', () => {
  assert.equal(rota('visorpdf://pdf/cmaps/UniJIS-UCS2-H.bcmap')?.arquivo, join(BASE, 'cmaps', 'UniJIS-UCS2-H.bcmap'))
  assert.equal(rota('visorpdf://pdf/standard_fonts/FoxitSerif.pfb')?.arquivo, join(BASE, 'standard_fonts', 'FoxitSerif.pfb'))
})

test('rotaDoPdf: entrega o PDF registrado pelo id, nunca pelo caminho', () => {
  assert.deepEqual(rota(`visorpdf://pdf/doc/${ID}.pdf?x=1`), { arquivo: PDF, tipo: 'application/pdf' })
})

test('rotaDoPdf: recusa id não registrado', () => {
  assert.equal(rota('visorpdf://pdf/doc/0000-nao-existe.pdf'), null)
  assert.equal(rota(`visorpdf://pdf/doc/${ID}`), null)
  assert.equal(rotaDoPdf(`visorpdf://pdf/doc/${ID}.pdf`, new Map(), BASE), null)
})

test('rotaDoPdf: recusa `..` e `%2e%2e` em qualquer lugar', () => {
  for (const url of [
    'visorpdf://pdf/../main/index.js',
    'visorpdf://pdf/cmaps/../../main/index.js',
    'visorpdf://pdf/cmaps/..',
    'visorpdf://pdf/%2e%2e/main/index.js',
    'visorpdf://pdf/cmaps/%2e%2e/%2e%2e/main/index.js',
    'visorpdf://pdf/cmaps/%2E%2E%2F%2E%2E%2Fmain%2Findex.js',
    'visorpdf://pdf/cmaps/..%2f..%2fmain%2findex.js',
    'visorpdf://pdf/cmaps/..%5c..%5cmain%5cindex.js',
    'visorpdf://pdf/doc/..%2f..%2fsegredo.pdf',
    'visorpdf://pdf/standard_fonts/.oculto'
  ]) {
    assert.equal(rota(url), null, url)
  }
})

test('rotaDoPdf: recusa nome fora da lista, outra pasta, outro host e outro esquema', () => {
  for (const url of [
    'visorpdf://pdf/',
    'visorpdf://pdf/package.json',
    'visorpdf://pdf/pdf.mjs',
    'visorpdf://pdf/pdf.sandbox.min.mjs',
    'visorpdf://pdf/web/viewer.html',
    'visorpdf://pdf/cmaps/sub/arquivo.bcmap',
    'visorpdf://pdf/cmaps/',
    'visorpdf://pdf/toString',
    'visorpdf://pdf/__proto__',
    'visorpdf://outro/index.html',
    'file:///C:/app/out/visor-pdf/index.html',
    'nao é url'
  ]) {
    assert.equal(rota(url), null, url)
  }
})

test('lerRespostaPdf: lê a resposta da página e ignora outros títulos', () => {
  assert.deepEqual(lerRespostaPdf('{"pedido":3,"pagina":2,"total":8}'), { pedido: 3, pagina: 2, total: 8 })
  assert.deepEqual(lerRespostaPdf('{"pedido":4,"pagina":0,"total":0,"erro":"senha"}'), {
    pedido: 4,
    pagina: 0,
    total: 0,
    erro: 'senha'
  })
  for (const t of ['{}', 'Visor', '', '{"pedido":1,"pagina":"2","total":3}', '{"pedido":1,"pagina":1,"total":3,"erro":"x"}']) {
    assert.equal(lerRespostaPdf(t), null, t)
  }
})

test('urlDaPaginaPdf: documento na query, página e pedido no hash', () => {
  assert.equal(urlDaPaginaPdf(ID, 3, 9), `visorpdf://pdf/index.html?doc=${ID}#pagina=3&pedido=9`)
  assert.equal(rota(urlDaPaginaPdf(ID, 3, 9, '2'))?.arquivo, join(BASE, 'index.html'))
})

test('mesmoDocumento: mesmo caminho e mesmo arquivo no disco mantém o documento', () => {
  assert.equal(mesmoDocumento({ caminho: 'a.pdf', assinatura: '10:500', erro: null }, 'a.pdf', '10:500'), true)
})

test('mesmoDocumento: outro caminho, arquivo trocado no disco ou erro anterior pedem documento novo', () => {
  assert.equal(mesmoDocumento(null, 'a.pdf', '10:500'), false)
  assert.equal(mesmoDocumento({ caminho: 'a.pdf', assinatura: '10:500', erro: null }, 'b.pdf', '10:500'), false)
  assert.equal(mesmoDocumento({ caminho: 'a.pdf', assinatura: '10:500', erro: null }, 'a.pdf', '11:500'), false)
  assert.equal(mesmoDocumento({ caminho: 'a.pdf', assinatura: '10:500', erro: null }, 'a.pdf', '10:501'), false)
  assert.equal(mesmoDocumento({ caminho: 'a.pdf', assinatura: '10:500', erro: 'falha' }, 'a.pdf', '10:500'), false)
  assert.equal(mesmoDocumento({ caminho: 'a.pdf', assinatura: '10:500', erro: 'senha' }, 'a.pdf', '10:500'), false)
  // Sem como ler o arquivo: nunca reaproveita.
  assert.equal(mesmoDocumento({ caminho: 'a.pdf', assinatura: null, erro: null }, 'a.pdf', null), false)
})

test('lerAnalisePdf: tamanho, giro, caixa e data; recusa erro e campo faltando', () => {
  const ok = '{"pedido":1,"pagina":1,"total":6,"largura":720,"altura":540,"giro":0,"caixa":[120,0,720,540],"criado":"D:2024"}'
  assert.deepEqual(lerAnalisePdf(ok), {
    pedido: 1, pagina: 1, total: 6, largura: 720, altura: 540, giro: 0, caixa: [120, 0, 720, 540], criado: 'D:2024'
  })
  assert.equal(lerAnalisePdf('{"pedido":1,"pagina":0,"total":0,"erro":"falha"}'), null)
  assert.equal(lerAnalisePdf('{"pedido":1,"pagina":1,"total":6}'), null)
  assert.equal(lerAnalisePdf(ok.replace('"largura":720', '"largura":0')), null)
  assert.equal(lerAnalisePdf(ok.replace('[120,0,720,540]', '[1,2]')), null)
  assert.match(urlDaPaginaPdf(ID, 1, 2, '2', true), /[?&]a=1/)
  assert.doesNotMatch(urlDaPaginaPdf(ID, 1, 2, '2'), /[?&]a=/)
})

test('CSP_PDF: libera só o WebAssembly (imagens JPEG2000), igual no cabeçalho e na página', () => {
  const scripts = CSP_PDF.split('; ').find((d) => d.startsWith('script-src'))
  assert.equal(scripts, "script-src 'self' 'wasm-unsafe-eval'")
  const html = readFileSync(new URL('../src/visor-pdf/index.html', import.meta.url), 'utf8')
  assert.ok(html.includes(`content="${CSP_PDF}"`))
})

const PASTA_PRONTA = join('C:', 'dados', 'paginas', 'abc')
const pastas = new Map([[ID, PASTA_PRONTA]])

test('rotaDoPdf: entrega a imagem pronta de uma pasta registrada', () => {
  assert.deepEqual(rotaDoPdf(`visorpdf://pdf/pronta/${ID}/3.jpg`, registrados, BASE, pastas), {
    arquivo: join(PASTA_PRONTA, '3.jpg'),
    tipo: 'image/jpeg'
  })
  assert.equal(rotaDoPdf(`visorpdf://pdf/pronta/${ID}/120.jpg`, registrados, BASE, pastas)?.arquivo, join(PASTA_PRONTA, '120.jpg'))
})

test('rotaDoPdf: recusa imagem pronta de id não registrado, número ou nome inválido', () => {
  for (const url of [
    'visorpdf://pdf/pronta/0000-nao-existe/3.jpg',
    `visorpdf://pdf/pronta/${ID}/0.jpg`,
    `visorpdf://pdf/pronta/${ID}/03.jpg`,
    `visorpdf://pdf/pronta/${ID}/3.tmp`,
    `visorpdf://pdf/pronta/${ID}/3.png`,
    `visorpdf://pdf/pronta/${ID}/estado.json`,
    `visorpdf://pdf/pronta/${ID}/..`,
    `visorpdf://pdf/pronta/${ID}/%2e%2e%2f3.jpg`,
    `visorpdf://pdf/pronta/${ID}/3%2ejpg`,
    `visorpdf://pdf/pronta/${ID}/sub/3.jpg`,
    `visorpdf://pdf/pronta/${ID}`,
    `visorpdf://pdf/outra/${ID}/3.jpg`
  ]) {
    assert.equal(rotaDoPdf(url, registrados, BASE, pastas), null, url)
  }
  assert.equal(rota(`visorpdf://pdf/pronta/${ID}/3.jpg`), null)
})

test('urlDaPaginaPdf: a pasta pronta vai na query como `p`', () => {
  assert.equal(urlDaPaginaPdf(ID, 3, 9, '', false, ID), `visorpdf://pdf/index.html?doc=${ID}&p=${ID}#pagina=3&pedido=9`)
})

test('urlDePreparo: só o documento e a marca de preparo, sem ordem no `#`', () => {
  assert.equal(urlDePreparo(ID), `visorpdf://pdf/index.html?doc=${ID}&preparo=1`)
})
