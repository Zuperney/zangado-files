import { useEffect, useState } from 'react'
import { usarLoja } from '../../loja'
import { useDadosDoMonitor } from './MonitorSlides'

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
  if (!emApresentacao) {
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

  return (
    <section className="op-preview cartao-op" aria-label="Slide atual">
      <span className="rotulo-op">Slide atual</span>
      {conteudo}
    </section>
  )
}
