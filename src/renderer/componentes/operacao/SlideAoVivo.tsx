import { useEffect, useState } from 'react'
import { usarLoja } from '../../loja'
import { useDadosDoMonitor } from './MonitorSlides'
import { Icone } from '../Icone'
import type { ComandoVisor } from '../../../comum/tipos'

/** Com quadro chegando, um pedido a cada meio segundo; sem, a cada 2 s. */
const INTERVALO_MS = 500
const INTERVALO_SEM_QUADRO_MS = 2000

type Situacao =
  | { tipo: 'procurando' }
  | { tipo: 'quadro'; url: string }
  | { tipo: 'uma-tela' }
  | { tipo: 'falha' }

/** Falso com a janela minimizada ou escondida: aí ninguém está olhando. */
function useJanelaVisivel(): boolean {
  const [visivel, setVisivel] = useState(() => document.visibilityState === 'visible')
  useEffect(() => {
    const mudou = (): void => setVisivel(document.visibilityState === 'visible')
    document.addEventListener('visibilitychange', mudou)
    return () => document.removeEventListener('visibilitychange', mudou)
  }, [])
  return visivel
}

/**
 * O slide atual, ao vivo: foto pequena da tela do público, pedida ao processo
 * principal só enquanto este cartão está na tela.
 *
 * Captura com o visor aberto, com o PowerPoint em apresentação, ou quando não
 * dá para saber (monitor desligado ou sem sinal). Com o PowerPoint aberto mas
 * fora da apresentação, não há o que mostrar e a captura para.
 */
export function SlideAoVivo(): JSX.Element {
  const visorAberto = usarLoja((s) => s.visor.aberto)
  const ligado = usarLoja((s) => s.statusMonitor.ligado)
  const dados = useDadosDoMonitor(ligado)
  const visivel = useJanelaVisivel()

  const emApresentacao =
    visorAberto || !ligado || !dados || !dados.conectado || dados.estadoShow === 'running'
  const ativo = visivel && emApresentacao

  const [situacao, setSituacao] = useState<Situacao>({ tipo: 'procurando' })

  useEffect(() => {
    if (!ativo) return
    let vivo = true
    let relogio: ReturnType<typeof setTimeout> | undefined

    // Um pedido por vez: o próximo só sai depois que este voltou.
    const pedir = async (): Promise<void> => {
      const inicio = Date.now()
      let r: Awaited<ReturnType<typeof window.zangado.quadroAoVivo>>
      try {
        r = await window.zangado.quadroAoVivo()
      } catch {
        r = { motivo: 'falha' }
      }
      if (!vivo) return
      // Pausada (janela minimizada): volta a procurar em silêncio, sem texto de erro.
      if ('url' in r) setSituacao({ tipo: 'quadro', url: r.url })
      else setSituacao(r.motivo === 'pausada' ? { tipo: 'procurando' } : { tipo: r.motivo })
      const espera = 'url' in r || r.motivo === 'pausada' ? INTERVALO_MS : INTERVALO_SEM_QUADRO_MS
      relogio = setTimeout(() => void pedir(), Math.max(0, espera - (Date.now() - inicio)))
    }
    void pedir()

    return () => {
      vivo = false
      clearTimeout(relogio)
      // Ao voltar, nada de mostrar um quadro velho como se fosse o de agora.
      setSituacao({ tipo: 'procurando' })
    }
  }, [ativo])

  let conteudo: JSX.Element
  if (visorAberto && (situacao.tipo === 'procurando' || situacao.tipo === 'uma-tela')) {
    // O visor é janela do próprio app: o quadro vem dela mesmo com uma tela só.
    conteudo = <p className="op-slide-aviso">Carregando…</p>
  } else if (!emApresentacao) {
    conteudo = <p className="op-slide-aviso">Nada em apresentação.</p>
  } else if (situacao.tipo === 'quadro') {
    conteudo = (
      <div className="op-slide-quadro">
        <img src={situacao.url} alt="Slide atual na tela do público" />
      </div>
    )
  } else if (situacao.tipo === 'uma-tela') {
    conteudo = (
      <p className="op-slide-aviso">
        Só há uma tela conectada. O slide aparece aqui quando houver uma segunda tela para o público.
      </p>
    )
  } else if (situacao.tipo === 'falha') {
    conteudo = <p className="op-slide-aviso">Não foi possível ver a segunda tela agora. Tentando de novo.</p>
  } else {
    conteudo = <p className="op-slide-aviso">Procurando a segunda tela…</p>
  }

  if (visorAberto) return <ApresentadorDoVisor atual={conteudo} />

  return (
    <section className="op-preview cartao-op" aria-label="Slide atual">
      <span className="rotulo-op">Slide atual</span>
      {conteudo}
    </section>
  )
}

/**
 * O próximo do visor: pedido ao main só quando o visor muda de página, de
 * arquivo ou abre — nada de repetir em intervalo, porque o próximo só muda
 * quando o operador mexe.
 */
function useQuadroProximo(): { tipo: 'carregando' } | { tipo: 'quadro'; url: string } | { tipo: 'nenhum' } {
  const aberto = usarLoja((s) => s.visor.aberto)
  const caminho = usarLoja((s) => s.visor.caminho)
  const indice = usarLoja((s) => s.visor.indice)
  const pagina = usarLoja((s) => s.visor.pagina)
  const documento = usarLoja((s) => s.visor.documento)
  const [estado, setEstado] = useState<ReturnType<typeof useQuadroProximo>>({ tipo: 'carregando' })

  useEffect(() => {
    if (!aberto) return
    let vivo = true
    setEstado({ tipo: 'carregando' })
    window.zangado
      .quadroProximo()
      .catch(() => null)
      .then((r) => {
        if (vivo) setEstado(r ? { tipo: 'quadro', url: r.url } : { tipo: 'nenhum' })
      })
    return () => {
      vivo = false
    }
  }, [aberto, caminho, indice, pagina, documento])

  return estado
}

/**
 * O total de páginas e o erro do PDF vêm da página do telão, que responde
 * depois de o comando já ter voltado: com um PDF no ar, o estado é relido.
 */
function useEstadoDoPdf(ehPdf: boolean): void {
  useEffect(() => {
    if (!ehPdf) return
    let vivo = true
    const relogio = setInterval(() => {
      const reler = window.zangado.visorEstado().then((novo) => {
        const velho = usarLoja.getState().visor
        const mudou = (Object.keys(novo) as (keyof typeof novo)[]).some((k) => novo[k] !== velho[k])
        if (vivo && mudou) usarLoja.setState({ visor: novo })
      })
      // Falhou uma leitura: a próxima tenta de novo.
      reler.catch(() => {})
    }, INTERVALO_MS)
    return () => {
      vivo = false
      clearInterval(relogio)
    }
  }, [ehPdf])
}

/**
 * Com PDF ou imagem no visor, o cartão vira o modo apresentador que esses
 * formatos não têm: o que o público vê agora, o que entra no próximo clique e
 * os controles. Fica aqui, na tela do operador, e nunca na janela do telão.
 */
function ApresentadorDoVisor({ atual }: { atual: JSX.Element }): JSX.Element {
  const visor = usarLoja((s) => s.visor)
  const proximo = useQuadroProximo()
  useEstadoDoPdf(visor.ehPdf)
  const mandar = (c: ComandoVisor): void => void usarLoja.getState().comandarVisor(c)

  const ultimaImagem = !visor.ehPdf && visor.indice >= visor.total - 1
  const erro = visor.ehPdf ? visor.erroPdf : null
  const ultimaPagina = visor.ehPdf && visor.totalPaginas > 0 && visor.pagina >= visor.totalPaginas
  const posicao = (pdf: boolean, pagina: number, indice: number): string => {
    if (!pdf) return visor.total > 1 ? `${indice + 1} de ${visor.total}` : 'imagem'
    return visor.totalPaginas > 0 ? `página ${pagina} de ${visor.totalPaginas}` : `página ${pagina}`
  }

  let quadroProximo: JSX.Element
  if (erro) {
    quadroProximo = <p className="op-slide-aviso">Sem prévia do próximo.</p>
  } else if (ultimaPagina) {
    quadroProximo = <p className="op-slide-aviso">Última página. Depois dela não há mais nada.</p>
  } else if (ultimaImagem) {
    quadroProximo = <p className="op-slide-aviso">Última imagem. Depois dela não há mais nada.</p>
  } else if (proximo.tipo === 'quadro') {
    quadroProximo = (
      <div className="op-slide-quadro">
        <img src={proximo.url} alt="Próximo slide" />
      </div>
    )
  } else if (proximo.tipo === 'nenhum') {
    quadroProximo = <p className="op-slide-aviso">Sem prévia do próximo.</p>
  } else {
    quadroProximo = <p className="op-slide-aviso">Carregando…</p>
  }

  return (
    <section className="op-preview op-visor cartao-op" aria-label="No telão">
      <div className="op-visor-topo">
        <span className="rotulo-op">No telão</span>
        <span className="op-visor-nome" title={visor.nome}>
          {visor.nome}
        </span>
        <div className="op-visor-botoes">
          <button className="btn btn-icone" onClick={() => mandar('anterior')} title="Anterior" aria-label="Anterior">
            <Icone.ChevronEsquerda tamanho={18} />
          </button>
          <button className="btn btn-icone" onClick={() => mandar('proximo')} title="Próximo" aria-label="Próximo">
            <Icone.ChevronDireita tamanho={18} />
          </button>
          <button
            className={`btn ${visor.preto ? 'op-visor-no-preto' : ''}`}
            onClick={() => mandar('preto')}
            aria-pressed={visor.preto}
            title={visor.preto ? 'Voltar a mostrar o arquivo no telão' : 'Apagar o telão sem fechar o arquivo'}
          >
            {visor.preto ? 'No preto' : 'Preto'}
          </button>
          <button className="btn" onClick={() => mandar('fechar')} title="Fechar o visor">
            <Icone.Fechar tamanho={13} />
            Fechar
          </button>
        </div>
      </div>

      {!visor.noSegundoMonitor && (
        <p className="op-visor-nota">Só um monitor: o arquivo abriu numa janela, sem tela cheia.</p>
      )}

      <div className="op-visor-quadros">
        <div className="op-visor-lado atual">
          <span className="op-visor-legenda">
            Atual
            {visor.preto ? ' · no preto' : !erro && ` · ${posicao(visor.ehPdf, visor.pagina, visor.indice)}`}
          </span>
          {erro ? (
            <p className="op-slide-aviso" role="alert">
              {erro === 'senha' ? 'Não consegui abrir este PDF: ele tem senha.' : 'Não consegui abrir este PDF.'}
            </p>
          ) : (
            atual
          )}
        </div>
        <div className="op-visor-lado">
          <span className="op-visor-legenda">
            Próximo
            {!erro &&
              !ultimaPagina &&
              !ultimaImagem &&
              ` · ${posicao(visor.ehPdf, visor.pagina + 1, visor.indice + 1)}`}
          </span>
          {quadroProximo}
        </div>
      </div>
    </section>
  )
}
