import { basename, extname } from 'node:path'
import yauzl from 'yauzl'
import type { AchadoPreVoo, PreVoo } from '../../comum/tipos.js'

/**
 * Pré-voo do .pptx.
 *
 * Um .pptx é um zip de XMLs (OPC). Abrimos o índice, lemos só as partes de texto
 * — que são pequenas — e nunca descompactamos os vídeos embutidos, que podem ter
 * centenas de megabytes. O objetivo é pegar no chão o que hoje só aparece no
 * palco: vídeo que ficou no computador do palestrante, fonte que a máquina de
 * operação não tem, deck em 4:3 numa tela 16:9.
 *
 * Sobre extrair dados com regex de XML: normalmente é má ideia, mas aqui as
 * partes são OOXML gerado por máquina, com atributos sempre entre aspas e sem
 * as ambiguidades que quebram esse tipo de leitura. Trocar por um parser completo
 * custaria mais uma dependência sem ganho prático.
 */

const EXT_VIDEO = new Set(['.mp4', '.mov', '.wmv', '.avi', '.m4v', '.mkv', '.mpg', '.mpeg', '.webm'])
const EXT_AUDIO = new Set(['.mp3', '.wav', '.m4a', '.wma', '.aac', '.aiff', '.mid'])

/**
 * Fontes que praticamente toda máquina Windows com Office tem. Qualquer coisa
 * fora daqui é candidata a ser substituída na hora da apresentação — e uma
 * substituição de fonte reflui o texto e estoura layout.
 */
const FONTES_COMUNS = new Set(
  [
    'Arial', 'Arial Black', 'Arial Narrow', 'Calibri', 'Calibri Light', 'Cambria', 'Cambria Math',
    'Candara', 'Comic Sans MS', 'Consolas', 'Constantia', 'Corbel', 'Courier New', 'Ebrima',
    'Franklin Gothic Book', 'Franklin Gothic Medium', 'Gabriola', 'Gadugi', 'Georgia', 'Impact',
    'Ink Free', 'Javanese Text', 'Leelawadee UI', 'Lucida Console', 'Lucida Sans Unicode',
    'Malgun Gothic', 'Marlett', 'Microsoft Himalaya', 'Microsoft JhengHei', 'Microsoft New Tai Lue',
    'Microsoft PhagsPa', 'Microsoft Sans Serif', 'Microsoft Tai Le', 'Microsoft YaHei',
    'Microsoft Yi Baiti', 'MingLiU', 'Mongolian Baiti', 'MS Gothic', 'MV Boli', 'Myanmar Text',
    'Nirmala UI', 'Palatino Linotype', 'Segoe MDL2 Assets', 'Segoe Print', 'Segoe Script',
    'Segoe UI', 'Segoe UI Emoji', 'Segoe UI Historic', 'Segoe UI Symbol', 'Segoe UI Variable',
    'SimSun', 'Sitka', 'Sylfaen', 'Symbol', 'Tahoma', 'Times New Roman', 'Trebuchet MS',
    'Verdana', 'Webdings', 'Wingdings', 'Wingdings 2', 'Wingdings 3', 'Yu Gothic',
    'Aptos', 'Aptos Display', 'Aptos Narrow', 'Aptos Mono', 'Bahnschrift'
  ].map((f) => f.toLowerCase())
)

interface Zip {
  ler: (caminho: string) => Promise<string | null>
  existe: (caminho: string) => boolean
  tamanhoDe: (prefixo: string) => number
  listar: (prefixo: string) => string[]
  fechar: () => void
}

function abrirZip(caminho: string): Promise<Zip> {
  return new Promise((resolver, rejeitar) => {
    yauzl.open(caminho, { lazyEntries: true, autoClose: false }, (erro, zip) => {
      if (erro || !zip) {
        rejeitar(erro ?? new Error('Não foi possível abrir o arquivo'))
        return
      }

      const entradas = new Map<string, yauzl.Entry>()

      zip.on('entry', (entrada: yauzl.Entry) => {
        // Normaliza para barra comum: alguns geradores usam contrabarra.
        entradas.set(entrada.fileName.replace(/\\/g, '/'), entrada)
        zip.readEntry()
      })

      zip.on('error', rejeitar)

      zip.on('end', () => {
        resolver({
          existe: (c) => entradas.has(c),
          listar: (prefixo) => [...entradas.keys()].filter((k) => k.startsWith(prefixo)),
          tamanhoDe: (prefixo) =>
            [...entradas.entries()]
              .filter(([k]) => k.startsWith(prefixo))
              .reduce((soma, [, e]) => soma + e.uncompressedSize, 0),
          fechar: () => zip.close(),
          ler: (c) =>
            new Promise((ok, falha) => {
              const entrada = entradas.get(c)
              if (!entrada) {
                ok(null)
                return
              }
              zip.openReadStream(entrada, (e, fluxo) => {
                if (e || !fluxo) {
                  falha(e ?? new Error(`Não foi possível ler ${c}`))
                  return
                }
                const pedacos: Buffer[] = []
                fluxo.on('data', (d: Buffer) => pedacos.push(d))
                fluxo.on('error', falha)
                fluxo.on('end', () => ok(Buffer.concat(pedacos).toString('utf8')))
              })
            })
        })
      })

      zip.readEntry()
    })
  })
}

function todos(texto: string, expressao: RegExp): string[] {
  return [...texto.matchAll(expressao)].map((m) => m[1])
}

/** Em OOXML as medidas vêm em EMU: 914400 por polegada, 9525 por pixel a 96 dpi. */
function proporcaoDe(cx: number, cy: number): string {
  if (!cx || !cy) return 'desconhecida'
  const r = cx / cy
  if (Math.abs(r - 16 / 9) < 0.02) return '16:9'
  if (Math.abs(r - 4 / 3) < 0.02) return '4:3'
  if (Math.abs(r - 16 / 10) < 0.02) return '16:10'
  if (Math.abs(r - 1) < 0.02) return '1:1'
  return `${r.toFixed(2)}:1`
}

export async function preVoo(arquivoId: string, caminho: string): Promise<PreVoo> {
  const nomeArquivo = basename(caminho)
  const vazio: PreVoo = {
    arquivoId,
    nomeArquivo,
    analisadoEm: new Date().toISOString(),
    ok: true,
    totalSlides: 0,
    slidesOcultos: [],
    slidesComVideo: [],
    slidesComAudio: [],
    proporcao: 'desconhecida',
    larguraPx: 0,
    alturaPx: 0,
    fontes: [],
    fontesIncomuns: [],
    midiaLinkada: [],
    bytesDeMidia: 0,
    achados: []
  }

  const ext = extname(caminho).toLowerCase()
  if (ext !== '.pptx' && ext !== '.pptm' && ext !== '.ppsx') {
    return {
      ...vazio,
      erro:
        ext === '.ppt'
          ? 'Formato antigo (.ppt) não pode ser analisado. Peça ao palestrante para salvar como .pptx.'
          : 'O pré-voo só analisa apresentações do PowerPoint (.pptx).'
    }
  }

  let zip: Zip
  try {
    zip = await abrirZip(caminho)
  } catch (e) {
    return { ...vazio, erro: `Não foi possível abrir o arquivo: ${(e as Error).message}` }
  }

  try {
    const apresentacao = await zip.ler('ppt/presentation.xml')
    if (!apresentacao) {
      return { ...vazio, erro: 'O arquivo não parece um .pptx válido (falta ppt/presentation.xml).' }
    }

    // --- tamanho do slide ---
    // A ordem dos atributos em XML não é garantida, e não é teórico: os decks do
    // Slidesgo trazem `cy` antes de `cx`. Ler um exigindo o outro na frente dava
    // "proporção desconhecida" em deck 16:9 perfeitamente normal.
    const tamanho = /<p:sldSz[^>]*>/.exec(apresentacao)?.[0] ?? ''
    const cx = Number(/\bcx="(\d+)"/.exec(tamanho)?.[1] ?? 0)
    const cy = Number(/\bcy="(\d+)"/.exec(tamanho)?.[1] ?? 0)
    const proporcao = proporcaoDe(cx, cy)
    const larguraPx = Math.round(cx / 9525)
    const alturaPx = Math.round(cy / 9525)

    // --- ordem real dos slides ---
    // O número que o operador vê é a posição no sldIdLst, que não é
    // necessariamente a ordem numérica de slide1.xml, slide2.xml...
    const rels = (await zip.ler('ppt/_rels/presentation.xml.rels')) ?? ''
    const alvoPorId = new Map<string, string>()
    for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
      const tag = m[0]
      const id = /\bId="([^"]+)"/.exec(tag)?.[1]
      const alvo = /\bTarget="([^"]+)"/.exec(tag)?.[1]
      if (id && alvo) alvoPorId.set(id, alvo.replace(/^\.\.\//, '').replace(/^\//, ''))
    }

    const ordem: string[] = []
    for (const m of apresentacao.matchAll(/<p:sldId\b[^>]*\br:id="([^"]+)"/g)) {
      const alvo = alvoPorId.get(m[1])
      if (alvo) ordem.push(alvo.startsWith('ppt/') ? alvo : `ppt/${alvo}`)
    }

    // Se o sldIdLst não puder ser lido, cai para a ordem numérica dos arquivos.
    if (ordem.length === 0) {
      ordem.push(
        ...zip
          .listar('ppt/slides/slide')
          .filter((c) => c.endsWith('.xml'))
          .sort((a, b) => {
            const na = Number(/slide(\d+)\.xml$/.exec(a)?.[1] ?? 0)
            const nb = Number(/slide(\d+)\.xml$/.exec(b)?.[1] ?? 0)
            return na - nb
          })
      )
    }

    // --- varredura slide a slide ---
    const slidesOcultos: number[] = []
    const slidesComVideo: number[] = []
    const slidesComAudio: number[] = []
    const midiaLinkada: string[] = []
    const fontes = new Set<string>()

    for (let i = 0; i < ordem.length; i++) {
      const numero = i + 1
      const caminhoSlide = ordem[i]
      const xml = await zip.ler(caminhoSlide)
      if (xml) {
        // show="0" no elemento raiz marca slide oculto — ele não entra na
        // contagem que o PowerPoint mostra durante a apresentação.
        if (/<p:sld\b[^>]*\bshow="0"/.test(xml)) slidesOcultos.push(numero)
      }

      const nomeSlide = caminhoSlide.split('/').pop() ?? ''
      const relsSlide =
        (await zip.ler(caminhoSlide.replace(nomeSlide, `_rels/${nomeSlide}.rels`))) ?? ''

      let temVideo = false
      let temAudio = false

      for (const m of relsSlide.matchAll(/<Relationship\b[^>]*>/g)) {
        const tag = m[0]
        const tipo = /\bType="([^"]+)"/.exec(tag)?.[1] ?? ''
        const alvo = /\bTarget="([^"]+)"/.exec(tag)?.[1] ?? ''
        const externo = /\bTargetMode="External"/.test(tag)
        const extAlvo = extname(alvo.split(/[?#]/)[0]).toLowerCase()

        const ehVideo = tipo.endsWith('/video') || EXT_VIDEO.has(extAlvo)
        const ehAudio = tipo.endsWith('/audio') || EXT_AUDIO.has(extAlvo)

        if (ehVideo) temVideo = true
        if (ehAudio) temAudio = true

        // Mídia externa é o caso clássico: o arquivo ficou na máquina do
        // palestrante e o slide fica com um retângulo preto no palco.
        if (externo && (ehVideo || ehAudio || tipo.endsWith('/image'))) {
          midiaLinkada.push(`slide ${numero}: ${alvo}`)
        }
      }

      if (temVideo) slidesComVideo.push(numero)
      if (temAudio) slidesComAudio.push(numero)
    }

    // --- fontes ---
    // Uma varredura so, sobre tudo que pode declarar fonte: slides, layouts,
    // masters e temas. A fonte de verdade quase nunca esta no run do slide —
    // costuma vir do layout ou do esquema do tema.
    //
    // So <a:latin> entra. Os irmaos <a:ea>, <a:cs> e <a:font script=...> sao a
    // tabela de fallback por idioma que acompanha todo deck do Office; conta-los
    // enchia a lista com trinta nomes de tailandes e devanagari.
    const partesComFonte = [
      ...ordem,
      ...zip.listar('ppt/theme/'),
      ...zip.listar('ppt/slideLayouts/'),
      ...zip.listar('ppt/slideMasters/')
    ].filter((c) => c.endsWith('.xml'))

    for (const parte of partesComFonte) {
      const xml = await zip.ler(parte)
      if (!xml) continue
      for (const f of todos(xml, /<a:latin[^>]*typeface="([^"]+)"/g)) fontes.add(f)
    }

    // Fonte embutida no proprio arquivo renderiza em qualquer maquina, mesmo
    // sem estar instalada. Avisar sobre ela seria alarme falso — e nos decks
    // reais de teste era justamente isso que gerava trinta avisos inuteis.
    const embutidas = new Set(
      todos(apresentacao, /<p:embeddedFont><p:font[^>]*typeface="([^"]+)"/g).map((f) =>
        f.toLowerCase()
      )
    )

    const listaFontes = [...fontes]
      // +mn-lt / +mj-lt sao referencias ao tema, nao fontes de verdade.
      .filter((f) => f && !f.startsWith('+'))
      .sort((a, b) => a.localeCompare(b))

    const fontesIncomuns = listaFontes.filter(
      (f) => !FONTES_COMUNS.has(f.toLowerCase()) && !embutidas.has(f.toLowerCase())
    )

    const bytesDeMidia = zip.tamanhoDe('ppt/media/')

    // --- achados ---
    const achados: AchadoPreVoo[] = []

    if (midiaLinkada.length > 0) {
      achados.push({
        gravidade: 'erro',
        titulo:
          midiaLinkada.length === 1
            ? 'Uma mídia está linkada, não embutida'
            : `${midiaLinkada.length} mídias estão linkadas, não embutidas`,
        detalhe:
          'O arquivo não está dentro do .pptx — ficou na máquina de quem montou. ' +
          'No palco vira um retângulo vazio. Peça para reinserir usando Inserir → Vídeo → Este dispositivo. ' +
          midiaLinkada.slice(0, 4).join(' · ')
      })
    }

    if (proporcao === '4:3') {
      achados.push({
        gravidade: 'atencao',
        titulo: 'Deck em 4:3',
        detalhe: `O slide mede ${larguraPx}×${alturaPx}. Numa tela 16:9 vai sobrar tarja preta dos dois lados.`
      })
    } else if (proporcao !== '16:9' && proporcao !== 'desconhecida') {
      achados.push({
        gravidade: 'atencao',
        titulo: `Proporção fora do comum (${proporcao})`,
        detalhe: `O slide mede ${larguraPx}×${alturaPx}. Confira como vai ficar na tela do evento.`
      })
    }

    if (fontesIncomuns.length > 0) {
      achados.push({
        gravidade: 'atencao',
        titulo:
          fontesIncomuns.length === 1
            ? `A fonte ${fontesIncomuns[0]} pode não existir na máquina de operação`
            : `${fontesIncomuns.length} fontes podem não existir na máquina de operação`,
        detalhe:
          'Se o Windows substituir, o texto reflui e o layout sai do lugar. ' +
          `Instale ou peça o deck com as fontes incorporadas: ${fontesIncomuns.slice(0, 6).join(', ')}`
      })
    }

    if (slidesOcultos.length > 0) {
      achados.push({
        gravidade: 'nota',
        titulo:
          slidesOcultos.length === 1
            ? '1 slide oculto'
            : `${slidesOcultos.length} slides ocultos`,
        detalhe: `Não entram na apresentação: ${slidesOcultos.join(', ')}. A contagem no palco vai ser ${ordem.length - slidesOcultos.length}, não ${ordem.length}.`
      })
    }

    if (slidesComVideo.length > 0) {
      achados.push({
        gravidade: 'nota',
        titulo:
          slidesComVideo.length === 1
            ? 'Vídeo em 1 slide'
            : `Vídeo em ${slidesComVideo.length} slides`,
        detalhe: `Slides ${slidesComVideo.join(', ')}. Prepare o áudio para esses momentos.`
      })
    }

    return {
      arquivoId,
      nomeArquivo,
      analisadoEm: new Date().toISOString(),
      ok: achados.every((a) => a.gravidade !== 'erro'),
      totalSlides: ordem.length,
      slidesOcultos,
      slidesComVideo,
      slidesComAudio,
      proporcao,
      larguraPx,
      alturaPx,
      fontes: listaFontes,
      fontesIncomuns,
      midiaLinkada,
      bytesDeMidia,
      achados
    }
  } catch (e) {
    return { ...vazio, erro: `Falha ao analisar: ${(e as Error).message}` }
  } finally {
    try {
      zip.fechar()
    } catch {
      /* já fechado */
    }
  }
}
