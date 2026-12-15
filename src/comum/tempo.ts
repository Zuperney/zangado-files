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
  // Menos de 1 min (ou valor inválido) não é uma apresentação: evita dividir por zero.
  const total = Math.max(1, Number.isFinite(duracaoMin) ? duracaoMin : 1) * 60
  const inicio = entrouEm === null ? NaN : Date.parse(entrouEm)

  if (Number.isNaN(inicio)) {
    return { estado: 'nao-comecou', segundos: total, fracao: 0, texto: formatarContagem(total) }
  }

  // Relógio do computador mudou (entrada no futuro): conta como se tivesse acabado de entrar.
  const decorrido = Math.max(0, (agoraMs - inicio) / 1000)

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
