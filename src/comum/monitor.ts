/**
 * O que o monitor de slides da Operação mostra, a partir do mesmo pacote da TV
 * do backstage. As regras são as de `main/monitor/painel.ts` — lá elas vivem no
 * script da página, que não importa nada; mudou aqui, muda lá.
 */
import type { DadosPainel } from './tipos'

export interface LeituraMonitor {
  sinal: { texto: string; tom: 'ok' | 'espera' | 'erro' }
  /** null fora do slideshow: número velho parece apresentação rodando. */
  slide: number | null
  total: number | null
  trecho: { texto: string; fora: boolean } | null
  video: { rotulo: string; valor: string; nota: string }
  /** Uma casa por slide; `grupo` é a cor de quem é dono dele num deck dividido. */
  barra: { n: number; video: boolean; passou: boolean; agora: boolean; grupo: number | null }[]
  legenda: { nome: string; faixa: string }[]
  aviso: string | null
  arquivo: string
  noSlide: string
}

const dois = (n: number): string => String(n).padStart(2, '0')

/** MM:SS, ou H:MM:SS a partir de uma hora — o `relogio` da TV. */
const relogio = (s: number): string => {
  const base = `${dois(Math.floor((s % 3600) / 60))}:${dois(s % 60)}`
  return s >= 3600 ? `${Math.floor(s / 3600)}:${base}` : base
}

export function lerMonitor(d: DadosPainel): LeituraMonitor {
  const vivo = d.conectado && d.slideAtual != null
  const slide = vivo ? d.slideAtual : null
  const total = d.totalVisiveis ?? d.totalSlides
  const n = total || Math.max(0, ...d.slidesComVideo)

  // "(none)" com o PowerPoint aberto quase sempre é o Modo de Exibição Protegido.
  const oculto = d.conectado && (d.apresentacao === '(none)' || d.apresentacao === '')

  let sinal: LeituraMonitor['sinal']
  if (d.suplementoAusente) sinal = { texto: 'Suplemento não carregou', tom: 'erro' }
  else if (oculto) sinal = { texto: 'Exibição protegida', tom: 'erro' }
  else if (!d.conectado) {
    const ha = d.segundosSemSinal != null ? ` · ${d.segundosSemSinal} s` : ''
    sinal = { texto: `Sem sinal${ha}`, tom: 'erro' }
  } else if (d.estadoShow === 'running') sinal = { texto: 'Apresentando', tom: 'ok' }
  else {
    sinal = { texto: d.estadoShow === 'paused' ? 'Pausado' : 'PowerPoint aberto', tom: 'espera' }
  }

  let aviso: string | null = null
  if (d.suplementoAusente) {
    aviso =
      'O OSCPoint não está escutando. Feche todas as janelas do PowerPoint (confira se não sobrou ' +
      'POWERPNT no Gerenciador de Tarefas) e abra de novo.'
  } else if (oculto) {
    aviso =
      'O PowerPoint não está expondo a apresentação — provavelmente Modo de Exibição Protegido. ' +
      'Clique em "Habilitar Edição" e reabra.'
  } else if (d.divergenciaArquivo) {
    aviso = d.donoDaApresentacao
      ? `O PowerPoint está com o arquivo de ${d.donoDaApresentacao} — no palco está ${d.apresentador || 'ninguém'}`
      : `No PowerPoint está "${d.apresentacao}", que não é de ninguém da lista`
  }

  let trecho: LeituraMonitor['trecho'] = null
  if (d.faixaInicio > 0 || d.faixaFim > 0) {
    const ini = d.faixaInicio > 0 ? d.faixaInicio : 1
    const fim = d.faixaFim > 0 ? d.faixaFim : null
    if (slide != null && fim != null && slide > fim) {
      const chame = d.proximoApresentador ? ` — chame ${d.proximoApresentador}` : ''
      trecho = { texto: `passou do trecho de ${d.apresentador || 'quem está no palco'}${chame}`, fora: true }
    } else if (slide != null && slide < ini) {
      trecho = { texto: `ainda antes do trecho (começa no ${ini})`, fora: true }
    } else {
      trecho = { texto: `trecho ${ini}${fim ? `–${fim}` : ' em diante'}`, fora: false }
    }
  }

  // Com vídeo tocando, a contagem vale mais que o próximo.
  let video: LeituraMonitor['video']
  if (d.conectado && d.midiaEstado === 'playing' && d.midiaRestanteMs != null) {
    const s = Math.max(0, Math.round(d.midiaRestanteMs / 1000))
    video = { rotulo: 'Vídeo tocando · falta', valor: `${Math.floor(s / 60)}:${dois(s % 60)}`, nota: '' }
  } else {
    const proximo = vivo ? d.proximoVideo : null
    video = {
      rotulo: 'Próximo com vídeo',
      valor: proximo != null ? String(proximo) : '—',
      nota:
        proximo != null
          ? d.distanciaVideo === 1
            ? 'é o próximo'
            : `daqui a ${d.distanciaVideo}`
          : vivo && d.slidesComVideo.length
            ? 'nenhum até o fim'
            : ''
    }
  }

  const barra: LeituraMonitor['barra'] = []
  for (let i = 1; i <= n; i++) {
    const temVideo = d.slidesComVideo.includes(i)
    const agora = slide === i
    const dono = d.trechos.findLastIndex((t) => i >= t.inicio && i <= (t.fim > 0 ? t.fim : n))
    barra.push({
      n: i,
      video: temVideo,
      passou: slide != null && i < slide,
      agora,
      // Vídeo e slide atual são estado, e estado ganha de identidade.
      grupo: temVideo || agora || dono < 0 ? null : dono
    })
  }

  const s = Math.floor((d.tempoNoSlideMs ?? 0) / 1000)
  return {
    sinal,
    slide,
    total,
    trecho,
    video,
    barra,
    legenda:
      d.trechos.length > 1
        ? d.trechos.map((t) => ({ nome: t.nome, faixa: `${t.inicio}–${t.fim > 0 ? t.fim : n || ''}` }))
        : [],
    aviso,
    arquivo: d.apresentacao || d.arquivoEsperado || '—',
    noSlide: vivo && s > 20 ? `no mesmo slide há ${relogio(s)}` : ''
  }
}
