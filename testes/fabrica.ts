/**
 * Fabrica de arquivos para os testes: uma fonte e um .pptx mínimos, montados
 * byte a byte a partir da especificação. Não usam o código do app para se
 * montar — senão um erro de entendimento passaria pelos dois lados.
 */
import { crc32 } from 'node:zlib'

interface Nome {
  id: number
  texto: string
  /** 3 = Windows (UTF-16BE), 1 = Macintosh (um byte por letra). */
  plataforma?: 1 | 3
}

function utf16be(texto: string): Buffer {
  return Buffer.from(texto, 'utf16le').swap16()
}

function tabelaName(nomes: Nome[]): Buffer {
  const textos = nomes.map((n) =>
    n.plataforma === 1 ? Buffer.from(n.texto, 'latin1') : utf16be(n.texto)
  )
  const cabecalho = Buffer.alloc(6 + nomes.length * 12)
  cabecalho.writeUInt16BE(nomes.length, 2)
  cabecalho.writeUInt16BE(cabecalho.length, 4)
  let posicao = 0
  nomes.forEach((n, i) => {
    const r = 6 + i * 12
    const plataforma = n.plataforma ?? 3
    cabecalho.writeUInt16BE(plataforma, r)
    cabecalho.writeUInt16BE(plataforma === 3 ? 1 : 0, r + 2)
    cabecalho.writeUInt16BE(plataforma === 3 ? 0x409 : 0, r + 4)
    cabecalho.writeUInt16BE(n.id, r + 6)
    cabecalho.writeUInt16BE(textos[i].length, r + 8)
    cabecalho.writeUInt16BE(posicao, r + 10)
    posicao += textos[i].length
  })
  return Buffer.concat([cabecalho, ...textos])
}

/** Uma fvar com um eixo e uma instância nomeada para cada id recebido. */
function tabelaFvar(idsDasInstancias: number[]): Buffer {
  const b = Buffer.alloc(16 + 20 + idsDasInstancias.length * 8)
  b.writeUInt16BE(1, 0)
  b.writeUInt16BE(16, 4)
  b.writeUInt16BE(2, 6)
  b.writeUInt16BE(1, 8)
  b.writeUInt16BE(20, 10)
  b.writeUInt16BE(idsDasInstancias.length, 12)
  b.writeUInt16BE(8, 14)
  idsDasInstancias.forEach((id, i) => b.writeUInt16BE(id, 36 + i * 8))
  return b
}

/** `base` é onde a fonte começa no arquivo: num .ttc os offsets são absolutos. */
export function fonte(nomes: Nome[], instancias: number[] = [], base = 0): Buffer {
  const tabelas: Array<[string, Buffer]> = [['name', tabelaName(nomes)]]
  if (instancias.length > 0) tabelas.unshift(['fvar', tabelaFvar(instancias)])

  const cabecalho = Buffer.alloc(12 + tabelas.length * 16)
  cabecalho.writeUInt32BE(0x00010000, 0)
  cabecalho.writeUInt16BE(tabelas.length, 4)
  let posicao = base + cabecalho.length
  tabelas.forEach(([tag, dados], i) => {
    const r = 12 + i * 16
    cabecalho.write(tag, r, 'latin1')
    cabecalho.writeUInt32BE(posicao, r + 8)
    cabecalho.writeUInt32BE(dados.length, r + 12)
    posicao += dados.length
  })
  return Buffer.concat([cabecalho, ...tabelas.map(([, d]) => d)])
}

/** Um .ttc: várias fontes no mesmo arquivo, como o Windows guarda a Cambria. */
export function colecao(fontes: Nome[][]): Buffer {
  const cabecalho = Buffer.alloc(12 + fontes.length * 4)
  cabecalho.write('ttcf', 0, 'latin1')
  cabecalho.writeUInt32BE(0x00010000, 4)
  cabecalho.writeUInt32BE(fontes.length, 8)
  const partes: Buffer[] = []
  let posicao = cabecalho.length
  fontes.forEach((nomes, i) => {
    cabecalho.writeUInt32BE(posicao, 12 + i * 4)
    const f = fonte(nomes, [], posicao)
    partes.push(f)
    posicao += f.length
  })
  return Buffer.concat([cabecalho, ...partes])
}

/** Zip sem compressão: é o suficiente para o yauzl ler. */
function zip(arquivos: Record<string, string | Buffer>): Buffer {
  const locais: Buffer[] = []
  const indice: Buffer[] = []
  let posicao = 0
  for (const [nome, conteudo] of Object.entries(arquivos)) {
    const n = Buffer.from(nome)
    const d = Buffer.from(conteudo)
    const soma = crc32(d)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt32LE(soma, 14)
    local.writeUInt32LE(d.length, 18)
    local.writeUInt32LE(d.length, 22)
    local.writeUInt16LE(n.length, 26)
    locais.push(local, n, d)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt32LE(soma, 16)
    central.writeUInt32LE(d.length, 20)
    central.writeUInt32LE(d.length, 24)
    central.writeUInt16LE(n.length, 28)
    central.writeUInt32LE(posicao, 42)
    indice.push(central, n)
    posicao += local.length + n.length + d.length
  }
  const tamanhoIndice = indice.reduce((s, b) => s + b.length, 0)
  const fim = Buffer.alloc(22)
  fim.writeUInt32LE(0x06054b50, 0)
  fim.writeUInt16LE(Object.keys(arquivos).length, 8)
  fim.writeUInt16LE(Object.keys(arquivos).length, 10)
  fim.writeUInt32LE(tamanhoIndice, 12)
  fim.writeUInt32LE(posicao, 16)
  return Buffer.concat([...locais, ...indice, fim])
}

/** Um deck 16:9 de um slide que usa `fontes`; `embutidas` viajam no arquivo. */
export function pptx(fontes: string[], embutidas: string[] = []): Buffer {
  const runs = fontes.map((f) => `<a:latin typeface="${f}"/>`).join('')
  const lista = embutidas
    .map((f) => `<p:embeddedFont><p:font typeface="${f}"/></p:embeddedFont>`)
    .join('')
  return zip({
    'ppt/presentation.xml':
      '<p:presentation><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst>' +
      '<p:sldSz cx="12192000" cy="6858000"/>' +
      (lista ? `<p:embeddedFontLst>${lista}</p:embeddedFontLst>` : '') +
      '</p:presentation>',
    'ppt/_rels/presentation.xml.rels':
      '<Relationships><Relationship Id="rId1" Type="x/slide" Target="slides/slide1.xml"/></Relationships>',
    'ppt/slides/slide1.xml': `<p:sld><a:latin typeface="+mn-lt"/>${runs}</p:sld>`
  })
}

/** Um deck com a miniatura que o PowerPoint grava em `docProps/thumbnail.jpeg`. */
export function pptxComMiniatura(miniatura: Buffer): Buffer {
  return zip({
    'ppt/presentation.xml': '<p:presentation><p:sldSz cx="12192000" cy="6858000"/></p:presentation>',
    'docProps/thumbnail.jpeg': miniatura
  })
}

/** Um deck com `docProps/core.xml`, onde o Office grava quando o arquivo foi criado. */
export function pptxComCore(core: string): Buffer {
  return zip({
    'ppt/presentation.xml': '<p:presentation><p:sldSz cx="12192000" cy="6858000"/></p:presentation>',
    'docProps/core.xml': core
  })
}
