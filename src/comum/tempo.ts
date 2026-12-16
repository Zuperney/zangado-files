import { decorridoMs, type Palco } from './palco.ts'
import type { Apresentador } from './tipos.js'

export type TempoDePalco = {
  estado: 'nao-comecou' | 'correndo' | 'estourou'
  /** Duração inteira (não começou), restante (correndo) ou excesso (estourou). */
  segundos: number
  /** Decorrido / total, de 0 a 1. */
  fracao: number
  texto: string
}

/** 0 → "00:00", 65 → "01:05", 3725 → "1:02:05". Negativo vira "00:00". */
export function formatarContagem(segundos: number): string {
  const total = Math.max(0, Math.floor(segundos))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const dois = (n: number): string => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${dois(m)}:${dois(s)}` : `${dois(m)}:${dois(s)}`
}

/**
 * A conta do cronômetro do palco, sem relógio próprio: quem chama passa `agoraMs`.
 * O restante arredonda para cima para o slot nunca mostrar 00:00 enquanto ainda corre;
 * o estouro começa quando o decorrido alcança o total.
 */
export function tempoDePalco(
  entrouEm: string | null,
  duracaoMin: number,
  agoraMs: number
): TempoDePalco {
  const inicio = entrouEm === null ? NaN : Date.parse(entrouEm)
  // Relógio do computador mudou (entrada no futuro): conta como se tivesse acabado de entrar.
  return tempoPorDecorrido(Number.isNaN(inicio) ? null : Math.max(0, agoraMs - inicio), duracaoMin)
}

/** A mesma conta a partir do tempo já usado; `null` = o relógio dessa pessoa nunca andou. */
export function tempoPorDecorrido(decorridoMs: number | null, duracaoMin: number): TempoDePalco {
  // Menos de 1 min (ou valor inválido) não é uma apresentação: evita dividir por zero.
  const total = Math.max(1, Number.isFinite(duracaoMin) ? duracaoMin : 1) * 60

  if (decorridoMs === null) {
    return { estado: 'nao-comecou', segundos: total, fracao: 0, texto: formatarContagem(total) }
  }

  const decorrido = Math.max(0, decorridoMs / 1000)

  if (decorrido >= total) {
    const excesso = Math.floor(decorrido - total)
    return { estado: 'estourou', segundos: excesso, fracao: 1, texto: `+${formatarContagem(excesso)}` }
  }

  const restante = Math.ceil(total - decorrido)
  return {
    estado: 'correndo',
    segundos: restante,
    fracao: Math.min(1, Math.max(0, decorrido / total)),
    texto: formatarContagem(restante)
  }
}

/**
 * O tempo de qualquer pessoa da lista, falando ou não. `correndo` diz se o relógio
 * dela anda agora; estado 'correndo' com `correndo: false` é quem já falou e parou
 * (saiu do palco, ou voltou e não recomeçou): mostra o restante, não a duração cheia.
 */
export function tempoDaPessoa(
  p: Apresentador,
  noPalco: boolean,
  palco: Palco,
  agoraMs: number
): TempoDePalco & { correndo: boolean } {
  const correndo = noPalco && palco.entrouEm !== null && !Number.isNaN(Date.parse(palco.entrouEm))
  const usado = decorridoMs(p, noPalco, palco, agoraMs)
  return { ...tempoPorDecorrido(correndo || usado > 0 ? usado : null, p.duracaoMin), correndo }
}
