import { useEffect, useState, type ReactNode } from 'react'
import { SeloArquivo } from './SeloArquivo'
import type { Arquivo } from '../../comum/tipos'

/**
 * Depois disto, um novo pedido volta a perguntar ao processo principal: a
 * primeira resposta pode ter sido a miniatura embutida no .pptx (às vezes em
 * branco) ou nada, porque o PowerPoint estava aberto. Com a capa já exportada,
 * perguntar de novo é só ler o cache do disco.
 */
const PERGUNTAR_DE_NOVO_MS = 60_000

interface Guardada {
  url: string | null
  pedidoEm: number
  /** Quem está na tela esperando a resposta. */
  ouvintes: Set<(url: string | null) => void>
}

/** Uma entrada por arquivo, para a linha, o botão e o detalhe dividirem o pedido. */
const capas = new Map<string, Guardada>()

function useCapa({ origem, tamanho, mtime }: Arquivo): string | null {
  const chave = `${origem}\n${tamanho}\n${mtime}`
  const [url, definirUrl] = useState<string | null>(() => capas.get(chave)?.url ?? null)

  useEffect(() => {
    let guardada = capas.get(chave)
    if (!guardada) {
      guardada = { url: null, pedidoEm: -Infinity, ouvintes: new Set() }
      capas.set(chave, guardada)
    }
    const g = guardada
    g.ouvintes.add(definirUrl)
    definirUrl(g.url)

    // Sem `await` na renderização: a capa entra quando chegar, pode demorar.
    const pedir = (): void => {
      if (Date.now() - g.pedidoEm < PERGUNTAR_DE_NOVO_MS) return
      g.pedidoEm = Date.now()
      void window.zangado
        .miniatura(origem)
        .catch(() => null)
        .then((nova) => {
          // Um "nada" depois não apaga a capa que já tínhamos.
          if (!nova) return
          g.url = nova
          g.ouvintes.forEach((avisar) => avisar(nova))
        })
    }
    pedir()
    // Voltar ao app (por exemplo, depois de fechar o PowerPoint) tenta de novo.
    window.addEventListener('focus', pedir)
    return () => {
      g.ouvintes.delete(definirUrl)
      window.removeEventListener('focus', pedir)
    }
  }, [chave, origem])

  return url
}

/**
 * A capa do primeiro slide (ou a própria imagem). Enquanto não há capa, o selo
 * da extensão, como antes — ou `reserva`, onde o selo já aparece ao lado.
 */
export function Capa({
  arquivo,
  ativo,
  reserva
}: {
  arquivo: Arquivo
  ativo?: boolean
  reserva?: ReactNode
}): JSX.Element {
  const url = useCapa(arquivo)
  if (!url) {
    return <>{reserva !== undefined ? reserva : <SeloArquivo nome={arquivo.nomeArquivo} ativo={ativo} />}</>
  }
  return <img className={`capa ${ativo ? 'ativo' : ''}`} src={url} alt="" width={64} height={36} />
}
