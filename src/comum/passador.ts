/**
 * O passador de slides (Cue Light e afins) é um teclado: manda setas ou
 * PageUp/PageDown, e B ou ponto para o preto. Aqui fica o que cada tecla faz e
 * para onde ela vai; não importa nada, para os testes rodarem no Node puro.
 */

export type TeclaDoPassador = 'proximo' | 'anterior' | 'preto'

const TECLAS: Record<string, TeclaDoPassador> = {
  ArrowRight: 'proximo',
  ArrowDown: 'proximo',
  PageDown: 'proximo',
  ArrowLeft: 'anterior',
  ArrowUp: 'anterior',
  PageUp: 'anterior',
  b: 'preto',
  B: 'preto',
  '.': 'preto'
}

export function comandoDaTecla(tecla: string): TeclaDoPassador | null {
  return Object.hasOwn(TECLAS, tecla) ? TECLAS[tecla] : null
}

/**
 * Visor (PDF e imagens) ou PowerPoint: vale o que entrou por último no telão.
 * Os dois valores são o instante em que cada um entrou, ou `null` se não está.
 */
export function destinoDoPassador(visorDesde: number | null, showDesde: number | null): 'visor' | 'powerpoint' | null {
  if (visorDesde === null) return showDesde === null ? null : 'powerpoint'
  return showDesde !== null && showDesde > visorDesde ? 'powerpoint' : 'visor'
}

/** Códigos de tecla do Windows (PageUp, PageDown, setas) que acendem o cue. */
const CUE_POR_CODIGO: Record<number, 'proximo' | 'anterior'> = {
  33: 'anterior',
  34: 'proximo',
  37: 'anterior',
  38: 'anterior',
  39: 'proximo',
  40: 'proximo'
}

export function cueDoCodigo(codigo: number): 'proximo' | 'anterior' | null {
  return CUE_POR_CODIGO[codigo] ?? null
}
