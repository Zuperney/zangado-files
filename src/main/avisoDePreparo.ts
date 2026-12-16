/**
 * O que liga o preparador ao resto do app e é conta pura: o tamanho das
 * imagens, o estado por arquivo que a interface recebe e o ritmo dos avisos.
 * Não importa `electron`.
 */

import type { EstadoPreparo } from '../comum/tipos.js'

/** Pixels físicos da tela do público; sem segunda tela, 1920×1080. */
export function tamanhoDaTela(
  tela: { bounds: { width: number; height: number }; scaleFactor: number } | null
): { largura: number; altura: number } {
  if (!tela) return { largura: 1920, altura: 1080 }
  return {
    largura: Math.round(tela.bounds.width * tela.scaleFactor),
    altura: Math.round(tela.bounds.height * tela.scaleFactor)
  }
}

/** O preparador guarda por caminho; a interface conhece o id do arquivo. */
export function estadosPorArquivo(
  porCaminho: ReadonlyMap<string, EstadoPreparo>,
  ids: ReadonlyMap<string, readonly string[]>
): Record<string, EstadoPreparo> {
  const porArquivo: Record<string, EstadoPreparo> = {}
  for (const [caminho, lista] of ids) {
    const estado = porCaminho.get(caminho)
    if (estado) for (const id of lista) porArquivo[id] = estado
  }
  return porArquivo
}

/**
 * No máximo um `enviar` a cada `intervalo`: o primeiro sai na hora, o que chegar
 * no meio vira um só no fim do intervalo.
 */
export function criarLimitador(enviar: () => void, intervalo: number): () => void {
  let relogio: ReturnType<typeof setTimeout> | undefined
  let pendente = false
  function avisar(): void {
    if (relogio !== undefined) {
      pendente = true
      return
    }
    relogio = setTimeout(() => {
      relogio = undefined
      if (!pendente) return
      pendente = false
      avisar()
    }, intervalo)
    enviar()
  }
  return avisar
}
