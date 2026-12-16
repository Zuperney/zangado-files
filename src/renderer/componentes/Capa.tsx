import { useEffect, useState, type ReactNode } from 'react'
import { SeloArquivo } from './SeloArquivo'
import { usarLoja } from '../loja'
import type { Arquivo } from '../../comum/tipos'

/**
 * Intervalo mínimo entre dois pedidos da mesma capa. A primeira resposta pode
 * ter sido a miniatura embutida no .pptx (às vezes em branco) ou nada, porque o
 * PowerPoint estava aberto; uma capa exportada (`definitiva`) não é pedida de novo.
 */
const PERGUNTAR_DE_NOVO_MS = 60_000

interface Guardada {
  url: string | null
  definitiva: boolean
  pedidoEm: number
  /** Nova tentativa marcada para quando o intervalo acabar. */
  agendada: ReturnType<typeof setTimeout> | null
  /** Quem está na tela esperando a resposta. */
  ouvintes: Set<(url: string | null) => void>
}

/** Uma entrada por versão, para a linha, o botão e o detalhe dividirem o pedido. */
const capas = new Map<string, Guardada>()

function useCapa({ id, origem, tamanho, mtime, coletadoEm }: Arquivo): string | null {
  // Coletar de novo muda `coletadoEm` e faz perguntar outra vez: agora há cópia.
  const chave = `${id}\n${origem}\n${tamanho}\n${mtime}\n${coletadoEm ?? ''}`
  const [url, definirUrl] = useState<string | null>(() => capas.get(chave)?.url ?? null)

  useEffect(() => {
    let guardada = capas.get(chave)
    if (!guardada) {
      guardada = { url: null, definitiva: false, pedidoEm: -Infinity, agendada: null, ouvintes: new Set() }
      capas.set(chave, guardada)
    }
    const g = guardada
    g.ouvintes.add(definirUrl)
    definirUrl(g.url)

    // Sem `await` na renderização: a capa entra quando chegar, pode demorar.
    const pedir = (): void => {
      if (g.definitiva) return
      const falta = g.pedidoEm + PERGUNTAR_DE_NOVO_MS - Date.now()
      if (falta > 0) {
        // Cedo demais: em vez de descartar o pedido, marca UMA tentativa para depois.
        g.agendada ??= setTimeout(() => {
          g.agendada = null
          pedir()
        }, falta)
        return
      }
      g.pedidoEm = Date.now()
      void usarLoja
        .getState()
        .capaDe(id)
        .catch(() => null)
        .then((nova) => {
          // Um "nada" depois não apaga a capa que já tínhamos.
          if (!nova) return
          g.url = nova.url
          g.definitiva = nova.definitiva
          g.ouvintes.forEach((avisar) => avisar(nova.url))
        })
    }
    pedir()
    // Voltar ao app (por exemplo, depois de fechar o PowerPoint) tenta de novo.
    window.addEventListener('focus', pedir)
    return () => {
      g.ouvintes.delete(definirUrl)
      window.removeEventListener('focus', pedir)
    }
  }, [chave, id])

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
