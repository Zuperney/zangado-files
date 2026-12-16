import { Icone } from './Icone'
import { tamanhoLegivel, usarLoja } from '../loja'
import { achadosDe, conferirFontes, recadoDasFontes } from '../../comum/fontes'
import { ehPdf } from '../../comum/situacao'
import type { Gravidade, PreVoo } from '../../comum/tipos'

const ORDEM: Record<Gravidade, number> = { erro: 0, atencao: 1, nota: 2 }

function IconeGravidade({ g }: { g: Gravidade }): JSX.Element {
  return g === 'nota' ? <Icone.Info tamanho={13} /> : <Icone.Alerta tamanho={13} />
}

/** Resumo do que o pré-voo encontrou dentro do .pptx, mostrado sob o arquivo. */
export function PreVooCartao({ preVoo }: { preVoo: PreVoo }): JSX.Element {
  const instaladas = usarLoja((s) => s.fontesInstaladas)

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
  const achados = achadosDe(preVoo, instaladas).sort(
    (a, b) => ORDEM[a.gravidade] - ORDEM[b.gravidade]
  )
  const { faltando, certeza } = conferirFontes(preVoo.fontesExternas, instaladas)

  async function copiarRecado(): Promise<void> {
    const { mostrarAviso } = usarLoja.getState()
    try {
      await navigator.clipboard.writeText(recadoDasFontes(preVoo.nomeArquivo, faltando))
      mostrarAviso('Recado copiado. É só colar na conversa com o cliente.')
    } catch {
      mostrarAviso('Não foi possível copiar.')
    }
  }

  const pdf = ehPdf(preVoo.nomeArquivo)
  const criado = preVoo.criadoEm ? new Date(preVoo.criadoEm) : null

  return (
    <div className="prevoo">
      {pdf ? (
        <div className="prevoo-fatos">
          <span>
            <b>{preVoo.totalSlides}</b> {preVoo.totalSlides === 1 ? 'página' : 'páginas'}
          </span>
          {preVoo.proporcao !== 'desconhecida' && (
            <>
              <span className="prevoo-sep">·</span>
              <span>{preVoo.proporcao}</span>
            </>
          )}
          {criado && !Number.isNaN(criado.getTime()) && (
            <>
              <span className="prevoo-sep">·</span>
              <span>criado em {criado.toLocaleDateString('pt-BR')}</span>
            </>
          )}
        </div>
      ) : (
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
      )}

      {achados.map((a, i) => (
        <div key={i} className={`prevoo-achado ${a.gravidade}`}>
          <IconeGravidade g={a.gravidade} />
          <div>
            <div className="prevoo-titulo">{a.titulo}</div>
            <div className="prevoo-detalhe">{a.detalhe}</div>
          </div>
        </div>
      ))}

      {/* Só com certeza: o recado afirma ao cliente que a fonte não está aqui. */}
      {certeza && faltando.length > 0 && (
        <button className="btn prevoo-recado" onClick={() => void copiarRecado()}>
          Copiar recado para o cliente
        </button>
      )}
    </div>
  )
}
