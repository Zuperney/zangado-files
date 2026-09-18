import type { MensagemOsc } from './osc.js'

/**
 * O que sabemos do PowerPoint neste instante, montado a partir dos feedbacks do
 * OSCPoint. Cada endereço chega isolado e na hora que muda — o estado completo
 * é a soma do que já chegou, e por isso pedimos um refresh ao ligar.
 */
export interface EstadoAoVivo {
  /** Epoch ms da última mensagem de qualquer tipo. */
  ultimoSinalEm: number | null
  apresentacao: string
  estadoShow: 'edit' | 'running' | 'paused' | 'desconhecido'
  slideAtual: number | null
  /** Epoch ms de quando o slide atual entrou. Serve para "ha quanto tempo nele". */
  slideDesde: number | null
  totalSlides: number | null
  totalVisiveis: number | null
  slidesRestantes: number | null
  secao: string
  notas: string
  midiaEstado: 'playing' | 'paused' | 'stopped' | 'notready' | null
  midiaDuracaoMs: number | null
  midiaRestanteMs: number | null
}

export function estadoVazio(): EstadoAoVivo {
  return {
    ultimoSinalEm: null,
    apresentacao: '',
    estadoShow: 'desconhecido',
    slideAtual: null,
    slideDesde: null,
    totalSlides: null,
    totalVisiveis: null,
    slidesRestantes: null,
    secao: '',
    notas: '',
    midiaEstado: null,
    midiaDuracaoMs: null,
    midiaRestanteMs: null
  }
}

/**
 * Texto do OSCPoint vem em duas formas: uma ASCII e uma blob UTF-8. Nomes em
 * português passam pela segunda — "Corrêa" vira lixo na primeira. Quando as duas
 * vêm na mesma mensagem, a blob ganha.
 */
function texto(args: MensagemOsc['args']): string {
  const blob = args.find((a): a is Buffer => Buffer.isBuffer(a))
  if (blob) return blob.toString('utf8')
  const s = args.find((a): a is string => typeof a === 'string')
  return s ?? ''
}

function inteiro(args: MensagemOsc['args']): number | null {
  const n = args.find((a): a is number => typeof a === 'number')
  return n === undefined ? null : Math.trunc(n)
}

/** Aplica uma mensagem sobre o estado e devolve o novo. Não muta o anterior. */
export function aplicar(atual: EstadoAoVivo, msg: MensagemOsc): EstadoAoVivo {
  const e: EstadoAoVivo = { ...atual, ultimoSinalEm: Date.now() }

  switch (msg.endereco) {
    case '/oscpoint/presentation/name': {
      const nome = texto(msg.args)
      // Trocar a apresentacao ativa invalida tudo que era da anterior. Sem isto
      // o painel mostraria "slide 14 de 42" de um arquivo que nem esta mais na
      // frente — numero plausivel e errado, que e o pior tipo de erro no palco.
      if (nome && e.apresentacao && nome !== e.apresentacao) {
        e.slideAtual = null
        e.slideDesde = null
        e.totalSlides = null
        e.totalVisiveis = null
        e.slidesRestantes = null
        e.notas = ''
        e.secao = ''
        e.midiaEstado = null
        e.midiaRestanteMs = null
        e.midiaDuracaoMs = null
      }
      e.apresentacao = nome
      break
    }

    case '/oscpoint/presentation/slides/count':
      e.totalSlides = inteiro(msg.args)
      break

    case '/oscpoint/presentation/slides/count/visible':
      e.totalVisiveis = inteiro(msg.args)
      break

    case '/oscpoint/slideshow/state': {
      const v = texto(msg.args)
      e.estadoShow =
        v === 'edit' || v === 'running' || v === 'paused' ? v : 'desconhecido'
      // Fora do slideshow não existe slide atual: zerar evita o painel mostrar
      // um número velho como se a apresentação ainda estivesse rodando.
      if (v === 'edit') {
        e.slideAtual = null
        e.slideDesde = null
        e.midiaEstado = null
        e.midiaRestanteMs = null
        e.notas = ''
      }
      break
    }

    case '/oscpoint/slideshow/currentslide': {
      const n = inteiro(msg.args)
      // So reinicia o relogio quando o slide realmente muda: o batimento
      // reenvia o mesmo numero a cada 2 s e zeraria a conta sem parar.
      if (n !== e.slideAtual) e.slideDesde = Date.now()
      e.slideAtual = n
      break
    }

    case '/oscpoint/slideshow/slidesremaining':
      e.slidesRestantes = inteiro(msg.args)
      break

    case '/oscpoint/slideshow/section/name':
      e.secao = texto(msg.args)
      break

    case '/oscpoint/slideshow/notes':
      // Só aceitamos a versão ASCII se ainda não temos a UTF-8, que é melhor.
      if (!e.notas) e.notas = texto(msg.args)
      break

    case '/oscpoint/slideshow/notes-utf8':
      e.notas = texto(msg.args)
      break

    case '/oscpoint/slideshow/media/state': {
      const v = texto(msg.args)
      e.midiaEstado =
        v === 'playing' || v === 'paused' || v === 'stopped' || v === 'notready' ? v : null
      break
    }

    case '/oscpoint/slideshow/media/duration':
      e.midiaDuracaoMs = inteiro(msg.args)
      break

    case '/oscpoint/slideshow/media/remaining':
      e.midiaRestanteMs = inteiro(msg.args)
      break

    default:
      break
  }

  return e
}

/** Quantos slides faltam até o próximo com vídeo, ou null se não houver. */
export function proximoComVideo(
  slideAtual: number | null,
  slidesComVideo: number[]
): number | null {
  if (slideAtual === null) return null
  for (const n of slidesComVideo) {
    if (n > slideAtual) return n
  }
  return null
}
