import { Icone } from './Icone'
import { PreVooCartao } from './PreVooCartao'
import { achadosDe, piorGravidade } from '../../comum/fontes'
import { ehDeProporcao } from '../../comum/situacao'
import { SeloVersao } from './SeloArquivo'
import { Capa } from './Capa'
import {
  CORES_GRUPO,
  agrupar,
  grupoDoArquivo,
  horaCurta,
  tamanhoLegivel,
  usarLoja,
  type MembroDoGrupo
} from '../loja'
import { rotuloDaVersao } from '../../comum/situacao'
import { posicaoDaVersao, versaoEmUso } from '../../comum/versoes.ts'
import type { Arquivo } from '../../comum/tipos'

/**
 * O grupo: um deck dividido entre vários apresentadores.
 *
 * A régua mostra o deck inteiro com o trecho de cada um na sua cor, e a linha de
 * cada pessoa diz onde o trecho dela acaba. Só o fim é digitado — o começo é o
 * fim do anterior mais um, e o último vai até o final do deck. Pedir os dois
 * números seria pedir a mesma informação duas vezes.
 */
function Grupo({
  membros,
  totalSlides,
  destaque
}: {
  membros: MembroDoGrupo[]
  totalSlides?: number
  destaque: string
}): JSX.Element {
  const total = totalSlides && totalSlides > 0 ? totalSlides : 0
  const fimDe = (m: MembroDoGrupo): number => (m.fim > 0 ? m.fim : total || m.inicio)

  return (
    <div className="grupo-bloco">
      <div className="grupo-titulo">
        <Icone.Grupo tamanho={13} />
        Grupo · {membros.length} apresentadores no mesmo arquivo
      </div>

      {total > 0 && (
        <div className="regua" title={`${total} slides`}>
          {membros.map((m) => {
            const largura = ((fimDe(m) - m.inicio + 1) / total) * 100
            return (
              <span
                key={m.arquivoId}
                className={`regua-trecho ${m.arquivoId === destaque ? 'meu' : ''}`}
                style={{
                  width: `${Math.max(0, largura)}%`,
                  background: `var(--grupo-${(m.indice % CORES_GRUPO) + 1})`
                }}
                title={`${m.nome}: slides ${m.inicio}–${fimDe(m)}`}
              />
            )
          })}
        </div>
      )}

      <div className="grupo-membros">
        {membros.map((m, i) => {
          const ultimo = i === membros.length - 1
          return (
            <div
              key={m.arquivoId}
              className={`grupo-membro ${m.arquivoId === destaque ? 'meu' : ''}`}
            >
              <span
                className="grupo-cor"
                style={{ background: `var(--grupo-${(m.indice % CORES_GRUPO) + 1})` }}
              />
              <span className="grupo-nome">{m.nome}</span>
              <span className="grupo-faixa">
                {m.inicio}–{m.fim > 0 ? m.fim : total || '…'}
              </span>
              {ultimo ? (
                <span className="faixa-dica">até o fim do deck</span>
              ) : (
                <label className="grupo-fim">
                  termina no slide
                  <input
                    className="campo-discreto faixa-campo"
                    type="number"
                    min={m.inicio}
                    max={total || undefined}
                    placeholder="—"
                    value={m.fim > 0 ? m.fim : ''}
                    onChange={(e) =>
                      usarLoja
                        .getState()
                        .definirFimDoTrecho(m.apresentadorId, m.arquivoId, Number(e.target.value) || 0)
                    }
                  />
                </label>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/**
 * A lista de arquivos de um apresentador, nos dois modos.
 *
 * Na montagem ela é editável: libera, remove, vê as versões antigas. Na operação
 * ela é só o gatilho — aparece o que foi liberado e clicar abre. O operador no
 * dia do evento não deveria ter que decidir qual dos três PDFs é o certo.
 */
export function ListaArquivos({
  apresentadorId,
  arquivos,
  modo
}: {
  apresentadorId: string
  arquivos: Arquivo[]
  modo: 'montagem' | 'operacao'
}): JSX.Element {
  const preVoos = usarLoja((s) => s.preVoos)
  const instaladas = usarLoja((s) => s.fontesInstaladas)
  const apresentadores = usarLoja((s) => s.apresentadores)
  const grupos = agrupar(modo === 'operacao' ? arquivos.filter((a) => a.liberado) : arquivos)

  if (grupos.length === 0) {
    return (
      <div className="sem-liberado">
        <Icone.Info tamanho={14} />
        <span>
          {modo === 'operacao'
            ? 'Nenhum arquivo liberado para o palco. Libere na montagem.'
            : 'Nenhum arquivo ainda.'}
        </span>
      </div>
    )
  }

  return (
    <div className="grupos">
      {grupos.map((grupo) => (
        <div className="grupo" key={grupo[0].grupo}>
          {grupo.map((a) => {
            const preVoo = preVoos[a.id]
            const gravidade = piorGravidade(
              // Proporção não marca a linha do arquivo: o selo dela fica na Situação.
              preVoo ? achadosDe(preVoo, instaladas).filter((x) => !ehDeProporcao(x)) : []
            )
            const pendente = a.coletadoEm === null
            // "Atual" é a versão em uso (a liberada), não a mais nova: quem voltou à 1ª
            // versão tem o pré-voo e o grupo de apresentadores nela.
            const atual = a === versaoEmUso(grupo)
            const rotulo = rotuloDaVersao(posicaoDaVersao(grupo, a), a.trazidoEm, new Date(), true)
            // Versão regravada no mesmo caminho: o disco só tem o conteúdo novo, e
            // a capa dele na linha antiga enganaria.
            const sobrescrita = grupo.some((b) => b.origem === a.origem && b.trazidoEm > a.trazidoEm)

            return (
              <div key={a.id}>
                <div className={`arquivo-linha ${a.liberado ? 'liberado' : 'guardado'}`}>
                  {modo === 'montagem' && (
                    <button
                      className={`trava ${a.liberado ? 'on' : ''}`}
                      title={
                        a.liberado
                          ? 'Liberado para o palco — clique para guardar'
                          : 'Guardado — clique para liberar para o palco'
                      }
                      onClick={() => usarLoja.getState().alternarLiberado(apresentadorId, a.id)}
                    >
                      {a.liberado ? <Icone.Check tamanho={12} /> : <span className="vazio-marca" />}
                    </button>
                  )}

                  <button
                    className="arquivo-abrir"
                    onClick={() => void usarLoja.getState().dispararArquivo(a.id)}
                    title={a.origem}
                  >
                    {/* Na versão guardada o número dela fica; a capa entra ao lado. */}
                    {!atual && <SeloVersao n={posicaoDaVersao(grupo, a)} />}
                    {atual ? (
                      <Capa arquivo={a} ativo={a.liberado} />
                    ) : (
                      !sobrescrita && <Capa arquivo={a} reserva={null} />
                    )}
                    <span className="arquivo-nome">{a.nomeArquivo}</span>
                    {gravidade && gravidade !== 'nota' && (
                      <span className={`selo-prevoo ${gravidade}`}>
                        <Icone.Alerta tamanho={12} />
                      </span>
                    )}
                    <span className={`arquivo-meta ${pendente ? 'pendente' : ''}`}>
                      {pendente
                        ? 'não coletado'
                        : `${horaCurta(a.trazidoEm)} · ${tamanhoLegivel(a.tamanho)}`}
                    </span>
                  </button>

                  {modo === 'montagem' && !atual && (
                    <button
                      className="usar-versao"
                      aria-label={`Usar ${a.nomeArquivo} (${rotulo}) no palco`}
                      onClick={() => usarLoja.getState().usarVersao(apresentadorId, a.id)}
                    >
                      Usar esta versão
                    </button>
                  )}

                  {modo === 'montagem' && (
                    <button
                      className="acao-arquivo"
                      title="Tirar este arquivo da linha"
                      onClick={() => usarLoja.getState().removerArquivo(apresentadorId, a.id)}
                    >
                      <Icone.Lixeira tamanho={13} />
                    </button>
                  )}
                </div>
                {modo === 'montagem' && atual && (() => {
                  const membros = grupoDoArquivo(apresentadores, a.origem)
                  return membros.length > 1 ? (
                    <Grupo
                      membros={membros}
                      totalSlides={preVoo?.totalSlides}
                      destaque={a.id}
                    />
                  ) : null
                })()}
                {atual && preVoo && <PreVooCartao preVoo={preVoo} />}
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}
