import { useCallback } from 'react'
import { Icone } from '../componentes/Icone'
import { useSoltar } from '../ganchos/useSoltar'
import { usarLoja } from '../loja'

/**
 * Primeira tela do dia. Soltar arquivos aqui cria um apresentador por arquivo —
 * é mais rápido que cadastrar seis nomes antes de ter os decks em mãos, e o
 * operador renomeia depois, na montagem.
 */
export function Vazio(): JSX.Element {
  const receber = useCallback(async (caminhos: string[]) => {
    const inspecionados = await window.zangado.inspecionar(caminhos)
    const loja = usarLoja.getState()
    for (const arquivo of inspecionados) {
      if (arquivo.erro) continue
      const semExtensao = arquivo.nomeArquivo.replace(/\.[^.]+$/, '')
      const id = loja.adicionarApresentador(semExtensao)
      usarLoja.getState().receberArquivos(id, [arquivo])
    }
  }, [])

  const { pairando, propsSoltar } = useSoltar(receber)

  async function escolher(): Promise<void> {
    const caminhos = await window.zangado.escolherArquivos()
    if (caminhos.length > 0) await receber(caminhos)
  }

  return (
    <div className="vazio" {...propsSoltar}>
      <div className={`vazio-caixa ${pairando ? 'pairando' : ''}`}>
        <span style={{ color: 'var(--linha-forte)', display: 'flex' }}>
          <Icone.Soltar tamanho={44} />
        </span>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center' }}>
          <span className="vazio-titulo">Nenhum apresentador ainda</span>
          <span className="vazio-texto">
            Arraste os arquivos para cá e o Zangado cria um apresentador para cada um. Em seguida
            você acerta nomes, horários e ordem na montagem.
          </span>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn btn-primario" onClick={escolher}>
            <Icone.Mais />
            Procurar arquivos
          </button>
          <button
            className="btn"
            onClick={() => usarLoja.getState().adicionarApresentador()}
          >
            Adicionar apresentador vazio
          </button>
        </div>

        <div style={{ width: '100%', height: 1, background: 'var(--linha)' }} />

        <div className="vazio-nota">
          <Icone.Info tamanho={15} />
          <span>
            Os arquivos ficam onde estão — Downloads, Área de Trabalho, pen drive. O Zangado guarda
            o caminho de origem e só copia de fato quando você roda o <b>Collect Files</b>.
          </span>
        </div>
      </div>
    </div>
  )
}
