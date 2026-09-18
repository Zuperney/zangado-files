import { Icone } from './Icone'
import { tamanhoLegivel } from '../loja'
import type { Gravidade, PreVoo } from '../../comum/tipos'

const ORDEM: Record<Gravidade, number> = { erro: 0, atencao: 1, nota: 2 }

export function piorGravidade(p: PreVoo | undefined): Gravidade | null {
  if (!p || p.achados.length === 0) return null
  return p.achados.reduce<Gravidade>(
    (pior, a) => (ORDEM[a.gravidade] < ORDEM[pior] ? a.gravidade : pior),
    'nota'
  )
}

function IconeGravidade({ g }: { g: Gravidade }): JSX.Element {
  return g === 'nota' ? <Icone.Info tamanho={13} /> : <Icone.Alerta tamanho={13} />
}

/** Resumo do que o pré-voo encontrou dentro do .pptx, mostrado sob o arquivo. */
export function PreVooCartao({ preVoo }: { preVoo: PreVoo }): JSX.Element {
  if (preVoo.erro) {
    return (
      <div className="prevoo">
        <div className="prevoo-achado nota">
          <IconeGravidade g="nota" />
          <div>
            <div className="prevoo-titulo">Pré-voo não pôde ser feito</div>
            <div className="prevoo-detalhe">{preVoo.erro}</div>
          </div>
        </div>
      </div>
    )
  }

  const visiveis = preVoo.totalSlides - preVoo.slidesOcultos.length
  const achados = [...preVoo.achados].sort((a, b) => ORDEM[a.gravidade] - ORDEM[b.gravidade])

  return (
    <div className="prevoo">
      <div className="prevoo-fatos">
        <span>
          <b>{visiveis}</b> slides
          {preVoo.slidesOcultos.length > 0 && (
            <span className="prevoo-fraco"> (+{preVoo.slidesOcultos.length} ocultos)</span>
          )}
        </span>
        <span className="prevoo-sep">·</span>
        <span>{preVoo.proporcao}</span>
        <span className="prevoo-sep">·</span>
        <span>
          {preVoo.slidesComVideo.length === 0
            ? 'sem vídeo'
            : `vídeo em ${preVoo.slidesComVideo.length} slide${preVoo.slidesComVideo.length === 1 ? '' : 's'}`}
        </span>
        {preVoo.bytesDeMidia > 0 && (
          <>
            <span className="prevoo-sep">·</span>
            <span className="prevoo-fraco">{tamanhoLegivel(preVoo.bytesDeMidia)} de mídia</span>
          </>
        )}
      </div>

      {achados.map((a, i) => (
        <div key={i} className={`prevoo-achado ${a.gravidade}`}>
          <IconeGravidade g={a.gravidade} />
          <div>
            <div className="prevoo-titulo">{a.titulo}</div>
            <div className="prevoo-detalhe">{a.detalhe}</div>
          </div>
        </div>
      ))}
    </div>
  )
}
