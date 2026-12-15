import type { AchadoPreVoo, Gravidade, PreVoo } from './tipos.js'

/**
 * O veredito sobre fontes não fica salvo no pré-voo, e é de propósito.
 *
 * O que o deck pede é um fato do arquivo e não muda. O que falta é um fato do
 * computador, e muda no meio da montagem: o operador instala a fonte e o aviso
 * tem de sumir. Guardar "falta a Gotham" junto do deck seria uma segunda
 * verdade, velha, discordando da primeira. Então o pré-voo guarda só o que o
 * deck pede, e a comparação acontece na hora de mostrar.
 */

/** Fontes que praticamente todo Windows com Office tem. */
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

/**
 * Famílias da Microsoft que nem todo computador tem: o Office baixa da nuvem
 * quando um deck pede. Comparadas pelo começo do nome, para pegar os pesos. A
 * Cascadia está aqui porque vem com o Terminal do Windows, numa pasta que o
 * sistema não deixa listar.
 */
const FAMILIAS_MICROSOFT = [
  'Aptos', 'Avenir Next LT Pro', 'Bahnschrift', 'Bierstadt', 'Book Antiqua', 'Bookman Old Style',
  'Cascadia Code', 'Cascadia Mono', 'Century Gothic', 'Century Schoolbook', 'Dubai',
  'Franklin Gothic', 'Garamond', 'Gill Sans MT', 'Grandview', 'Meiryo', 'Perpetua', 'Rockwell',
  'Seaford', 'Segoe', 'Sitka', 'Skeena', 'Tenorite', 'Tw Cen MT'
].map((f) => f.toLowerCase())

function ehDaMicrosoft(fonte: string): boolean {
  const f = fonte.toLowerCase()
  return FONTES_COMUNS.has(f) || FAMILIAS_MICROSOFT.some((m) => f === m || f.startsWith(`${m} `))
}

export interface ConferenciaDeFontes {
  /** Só o cliente resolve: instalar, ou receber o deck com elas dentro. */
  faltando: string[]
  /** Faltam, mas são da Microsoft — não adianta pedir ao cliente. */
  daMicrosoft: string[]
  /** Falso quando não deu para ler as fontes do computador e isto é palpite. */
  certeza: boolean
}

/** `instaladas` em minúsculas; `null` quando o computador não pôde ser lido. */
export function conferirFontes(
  pedidas: string[],
  instaladas: ReadonlySet<string> | null
): ConferenciaDeFontes {
  if (!instaladas) {
    return {
      faltando: pedidas.filter((f) => !FONTES_COMUNS.has(f.toLowerCase())),
      daMicrosoft: [],
      certeza: false
    }
  }
  const ausentes = pedidas.filter((f) => !instaladas.has(f.trim().toLowerCase()))
  return {
    faltando: ausentes.filter((f) => !ehDaMicrosoft(f)),
    daMicrosoft: ausentes.filter(ehDaMicrosoft),
    certeza: true
  }
}

function enumerar(nomes: string[]): string {
  const resto = nomes.length - 6
  return nomes.slice(0, 6).join(', ') + (resto > 0 ? ` e mais ${resto}` : '')
}

export function achadosDeFonte(c: ConferenciaDeFontes): AchadoPreVoo[] {
  const achados: AchadoPreVoo[] = []
  const { faltando, daMicrosoft } = c

  if (faltando.length > 0) {
    const uma = faltando.length === 1
    const quem = uma ? `A fonte ${faltando[0]}` : `${faltando.length} fontes`
    achados.push({
      gravidade: 'atencao',
      titulo: c.certeza
        ? `${quem} não ${uma ? 'está instalada' : 'estão instaladas'} neste computador`
        : `${quem} ${uma ? 'pode' : 'podem'} não existir neste computador`,
      detalhe:
        'O PowerPoint troca por outra, o texto reflui e o layout sai do lugar. ' +
        `Instale ou peça o deck com as fontes incorporadas: ${enumerar(faltando)}.`
    })
  }

  if (daMicrosoft.length > 0) {
    achados.push({
      gravidade: 'nota',
      titulo:
        daMicrosoft.length === 1
          ? `A fonte ${daMicrosoft[0]} é da Microsoft e ainda não está neste computador`
          : `${daMicrosoft.length} fontes da Microsoft ainda não estão neste computador`,
      detalhe:
        'Com internet o PowerPoint costuma baixar sozinho. Abra o deck uma vez ' +
        `antes do evento: ${enumerar(daMicrosoft)}.`
    })
  }

  return achados
}

/** O texto que o operador cola no WhatsApp ou no e-mail do cliente. */
export function recadoDasFontes(nomeArquivo: string, fontes: string[]): string {
  const uma = fontes.length === 1
  return [
    `Olá! A apresentação "${nomeArquivo}" usa ${uma ? 'uma fonte' : 'fontes'} que o computador do evento não tem:`,
    '',
    ...fontes.map((f) => `- ${f}`),
    '',
    `Sem ${uma ? 'ela' : 'elas'}, o PowerPoint usa outra no lugar e o texto pode sair da posição. Dá para resolver de um destes jeitos:`,
    '',
    `1. Enviar ${uma ? 'o arquivo da fonte' : 'os arquivos das fontes'} (.ttf ou .otf).`,
    '2. No PowerPoint para Windows, ir em Arquivo > Opções > Salvar, marcar "Incorporar fontes no arquivo", salvar e enviar a apresentação de novo.',
    '',
    'Desde já agradeço!'
  ].join('\n')
}

/**
 * Eventos salvos antes desta mudança trazem o aviso de fonte já escrito, feito
 * com a lista de fontes comuns. Ele sai, e as fontes suspeitas daquela época
 * passam a ser conferidas contra o computador como as outras.
 */
export function atualizarPreVoo(p: PreVoo): PreVoo {
  if (p.fontesExternas) return p
  const { fontesIncomuns, ...resto } = p as PreVoo & { fontesIncomuns?: string[] }
  return {
    ...resto,
    fontesExternas: fontesIncomuns ?? [],
    achados: (p.achados ?? []).filter(
      (a) => !/pode(m)? não existir na máquina de operação$/.test(a.titulo)
    )
  }
}

const ORDEM_GRAVIDADE: Record<Gravidade, number> = { erro: 0, atencao: 1, nota: 2 }

/** O que o arquivo tem de errado, mais o que falta neste computador para ele. */
export function achadosDe(p: PreVoo, instaladas: ReadonlySet<string> | null): AchadoPreVoo[] {
  return [...p.achados, ...achadosDeFonte(conferirFontes(p.fontesExternas, instaladas))]
}

export function piorGravidade(achados: AchadoPreVoo[]): Gravidade | null {
  if (achados.length === 0) return null
  return achados.reduce<Gravidade>(
    (pior, a) => (ORDEM_GRAVIDADE[a.gravidade] < ORDEM_GRAVIDADE[pior] ? a.gravidade : pior),
    'nota'
  )
}
