import { liberados, tamanhoLegivel, usarLoja } from '../../loja'
import { usarSelecionado } from './usarSelecionado'

/** "2024-03-05T14:20:00Z" → "05/03/2024". */
function dataCurta(iso: string): string | null {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString('pt-BR')
}

/**
 * A faixa de fatos do arquivo principal de quem está escolhido: a apresentação,
 * ou o primeiro liberado. Cada item some quando não há o dado (PDF não tem
 * slides analisados, deck antigo não diz quando foi criado).
 */
export function Informacoes(): JSX.Element {
  const { p } = usarSelecionado()
  const preVoos = usarLoja((s) => s.preVoos)

  const doPalco = p ? liberados(p) : []
  const arquivo = doPalco.find((a) => a.tipo === 'apresentacao') ?? doPalco[0]
  const pv = arquivo ? preVoos[arquivo.id] : undefined
  const analisado = pv && !pv.erro ? pv : undefined

  const itens: Array<[string, string]> = []
  if (analisado && analisado.totalSlides > 0) {
    const ocultos = analisado.slidesOcultos.length
    itens.push([
      'Slides',
      `${analisado.totalSlides - ocultos}${ocultos > 0 ? ` (+${ocultos} oculto${ocultos > 1 ? 's' : ''})` : ''}`
    ])
  }
  if (analisado && analisado.proporcao !== 'desconhecida') itens.push(['Proporção', analisado.proporcao])
  if (analisado) {
    const n = analisado.slidesComVideo.length
    itens.push(['Vídeo', n === 0 ? 'nenhum' : `em ${n} slide${n > 1 ? 's' : ''}`])
  }
  if (arquivo && arquivo.tamanho > 0) itens.push(['Tamanho', tamanhoLegivel(arquivo.tamanho)])
  const criado = analisado?.criadoEm ? dataCurta(analisado.criadoEm) : null
  if (criado) itens.push(['Criado em', criado])

  return (
    <dl className="op-info" aria-label="Informações do arquivo">
      {itens.length === 0 ? (
        <span className="op-info-vazio">
          {arquivo ? 'Sem informações deste arquivo' : 'Nenhum arquivo liberado'}
        </span>
      ) : (
        itens.map(([rotulo, valor]) => (
          <div key={rotulo} className="op-info-item">
            <dt>{rotulo}</dt>
            <dd>{valor}</dd>
          </div>
        ))
      )}
    </dl>
  )
}
