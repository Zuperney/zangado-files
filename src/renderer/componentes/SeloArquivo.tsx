import { extensaoDe } from '../loja'

/**
 * Identificação do arquivo pela extensão escrita, não por um desenho.
 *
 * Um ícone genérico de "documento" não diz se o que chegou foi o deck ou o PDF
 * de apoio; "PPTX" diz. As cores são de baixa saturação de propósito — âmbar,
 * verde e vermelho estão reservados para palco e status de collect, e não podem
 * competir com tipo de arquivo.
 */

const FAMILIA: Record<string, string> = {
  PPTX: 'apresentacao',
  PPT: 'apresentacao',
  PPTM: 'apresentacao',
  PPSX: 'apresentacao',
  KEY: 'apresentacao',
  ODP: 'apresentacao',
  PDF: 'documento',
  DOC: 'documento',
  DOCX: 'documento',
  TXT: 'documento',
  PNG: 'imagem',
  JPG: 'imagem',
  JPEG: 'imagem',
  GIF: 'imagem',
  WEBP: 'imagem',
  BMP: 'imagem',
  SVG: 'imagem',
  TIF: 'imagem',
  TIFF: 'imagem',
  MP4: 'video',
  MOV: 'video',
  WMV: 'video',
  AVI: 'video',
  MKV: 'video',
  M4V: 'video',
  MP3: 'audio',
  WAV: 'audio',
  M4A: 'audio'
}

export function SeloArquivo({ nome, ativo }: { nome: string; ativo?: boolean }): JSX.Element {
  const ext = extensaoDe(nome)
  const familia = FAMILIA[ext] ?? 'outro'
  return (
    <span className={`selo-ext ${familia} ${ativo ? 'ativo' : ''}`} title={ext}>
      {ext}
    </span>
  )
}

/** Selo de versão anterior, usado nas linhas abaixo da versão atual. */
export function SeloVersao({ n }: { n: number }): JSX.Element {
  return <span className="selo-ext versao">v{n}</span>
}
