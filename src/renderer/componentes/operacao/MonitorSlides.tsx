import { useEffect, useState } from 'react'
import { CueLight } from './CueLight'
import { usarLoja } from '../../loja'
import { lerMonitor } from '../../../comum/monitor.ts'
import type { DadosPainel } from '../../../comum/tipos'

/** O mesmo pacote da TV, pedido 1×/s — só com a Operação aberta e o monitor ligado. */
export function useDadosDoMonitor(ligado: boolean): DadosPainel | null {
  const [dados, setDados] = useState<DadosPainel | null>(null)
  useEffect(() => {
    if (!ligado) return
    let vivo = true
    const ler = (): void =>
      void window.zangado.monitorDados().then((d) => {
        if (vivo) setDados(d)
      })
    ler()
    const relogio = setInterval(ler, 1000)
    return () => {
      vivo = false
      clearInterval(relogio)
      setDados(null)
    }
  }, [ligado])
  return dados
}

/**
 * O monitor de slides do backstage dentro da Operação. Segue quem está no palco,
 * não quem está escolhido na lista.
 */
export function MonitorSlides(): JSX.Element {
  const status = usarLoja((s) => s.statusMonitor)
  const dados = useDadosDoMonitor(status.ligado)
  const m = status.ligado && dados ? lerMonitor(dados) : null

  return (
    <section className="op-monitor cartao-op" aria-label="Monitor de slides">
      <div className="mon-topo">
        <span className="rotulo-op">Monitor de slides</span>
        {m && (
          <span className={`mon-sinal ${m.sinal.tom}`} role="status">
            {m.sinal.texto}
          </span>
        )}
      </div>

      <CueLight />

      {!status.ligado && (
        <div className="mon-desligado">
          <p className="op-vazio">
            Monitor desligado. Ligue para acompanhar os slides do PowerPoint aqui e na TV do backstage.
          </p>
          {status.erro && <p className="mon-aviso">{status.erro}</p>}
          <button className="btn" onClick={() => void usarLoja.getState().ligarMonitor()}>
            Ligar monitor
          </button>
        </div>
      )}

      {m && (
        <>
          <div className="mon-numeros">
            <div className={`mon-bloco ${m.trecho?.fora ? 'fora' : ''}`}>
              <span className="mon-rotulo">Slide atual</span>
              <span className={`mon-num ${m.slide == null ? 'vazio' : ''}`}>{m.slide ?? '—'}</span>
            </div>
            <div className="mon-bloco">
              <span className="mon-rotulo">Total</span>
              <span className="mon-num secundario">{m.total ?? '—'}</span>
            </div>
            <div className="mon-bloco video">
              <span className="mon-rotulo" title={m.video.rotulo}>
                {m.video.rotulo}
              </span>
              <span className={`mon-num ${m.video.valor === '—' ? 'vazio' : ''}`}>{m.video.valor}</span>
              <span className="mon-nota">{m.video.nota}</span>
            </div>
          </div>

          {m.trecho && <p className={`mon-trecho ${m.trecho.fora ? 'fora' : ''}`}>{m.trecho.texto}</p>}
          {m.aviso && (
            <p className="mon-aviso" role="alert">
              {m.aviso}
            </p>
          )}

          <div className="mon-pe">
            {m.barra.length > 0 && (
              <div
                className={`mon-barra ${m.barra.length > 120 ? 'densa' : m.barra.length > 50 ? 'media' : ''}`}
                role="img"
                aria-label={`Slide ${m.slide ?? '—'} de ${m.total ?? '—'}`}
              >
                {m.barra.map((c) => (
                  <i
                    key={c.n}
                    className={`${c.video ? 'video' : ''} ${c.passou ? 'passou' : ''} ${c.agora ? 'agora' : ''}`}
                    style={c.grupo == null ? undefined : { background: `var(--grupo-${(c.grupo % 6) + 1})` }}
                  />
                ))}
              </div>
            )}
            <div className="mon-legenda">
              {m.legenda.map((g, i) => (
                <span key={i}>
                  <b style={{ background: `var(--grupo-${(i % 6) + 1})` }} />
                  {g.nome} · {g.faixa}
                </span>
              ))}
              <span>
                <b className="agora" /> atual
              </span>
              <span>
                <b className="video" /> com vídeo
              </span>
            </div>
            <div className="mon-arquivo">
              {!m.aviso && (
                <span className="mon-arquivo-nome" title={m.arquivo}>
                  {m.arquivo}
                </span>
              )}
              {m.noSlide && <span className="mon-no-slide">{m.noSlide}</span>}
            </div>
          </div>
        </>
      )}
    </section>
  )
}
