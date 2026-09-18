import { useCallback, useState, type DragEvent } from 'react'

/**
 * Prepara uma área para receber arquivos arrastados.
 *
 * O caminho real sai do preload (webUtils) — aqui só repassamos os File do
 * evento de drop e recebemos os caminhos de volta. Sem isso o arquivo chegaria
 * como conteúdo anônimo e perderíamos a origem, que é o dado que o Zangado
 * guarda até a hora do collect.
 */
export function useSoltar(aoReceber: (caminhos: string[]) => void) {
  const [pairando, definirPairando] = useState(false)

  const onDragOver = useCallback((e: DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = 'copy'
    definirPairando(true)
  }, [])

  const onDragLeave = useCallback((e: DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    definirPairando(false)
  }, [])

  const onDrop = useCallback(
    (e: DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
      definirPairando(false)
      const arquivos = Array.from(e.dataTransfer.files)
      if (arquivos.length === 0) return
      const caminhos = window.zangado.caminhosDe(arquivos)
      if (caminhos.length > 0) aoReceber(caminhos)
    },
    [aoReceber]
  )

  return { pairando, propsSoltar: { onDragOver, onDragLeave, onDrop } }
}
