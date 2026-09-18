/**
 * Ícones em SVG traçado, grade de 24, para escalarem e recolorirem com o texto.
 * Nada de emoji: num app de operação eles quebram a densidade e não recolorem.
 */

type Props = { tamanho?: number; className?: string }

const base = (t: number) => ({
  width: t,
  height: t,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  style: { flexShrink: 0 }
})

export const Icone = {
  Marca: ({ tamanho = 18, className }: Props) => (
    <svg {...base(tamanho)} className={className}>
      <rect x="3" y="4" width="18" height="13" rx="1.5" />
      <path d="M8 21h8M12 17v4" />
    </svg>
  ),
  Pasta: ({ tamanho = 15, className }: Props) => (
    <svg {...base(tamanho)} className={className}>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </svg>
  ),
  Caixa: ({ tamanho = 15, className }: Props) => (
    <svg {...base(tamanho)} className={className}>
      <path d="M3 8.5h18V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <path d="M2.5 4h19v4.5h-19zM10 13h4" />
    </svg>
  ),
  Mais: ({ tamanho = 15, className }: Props) => (
    <svg {...base(tamanho)} className={className}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
  Engrenagem: ({ tamanho = 16, className }: Props) => (
    <svg {...base(tamanho)} className={className}>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.2 5.2l2.1 2.1M16.7 16.7l2.1 2.1M18.8 5.2 16.7 7.3M7.3 16.7l-2.1 2.1" />
    </svg>
  ),
  Alerta: ({ tamanho = 16, className }: Props) => (
    <svg {...base(tamanho)} className={className}>
      <path d="M12 3.6 2 20.4h20z" />
      <path d="M12 9.6v4.6M12 17.4v.01" />
    </svg>
  ),
  Info: ({ tamanho = 15, className }: Props) => (
    <svg {...base(tamanho)} className={className}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5M12 7.6v.01" />
    </svg>
  ),
  Relogio: ({ tamanho = 13, className }: Props) => (
    <svg {...base(tamanho)} className={className}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5.2l3.2 2" />
    </svg>
  ),
  Documento: ({ tamanho = 14, className }: Props) => (
    <svg {...base(tamanho)} className={className}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
    </svg>
  ),
  Imagem: ({ tamanho = 14, className }: Props) => (
    <svg {...base(tamanho)} className={className}>
      <rect x="3" y="4.5" width="18" height="15" rx="2" />
      <circle cx="8.5" cy="10" r="1.4" />
      <path d="M21 15.5 16 10.5l-4.5 4.5-2-2L3 19" />
    </svg>
  ),
  Video: ({ tamanho = 14, className }: Props) => (
    <svg {...base(tamanho)} className={className}>
      <rect x="2.5" y="5.5" width="13" height="13" rx="2" />
      <path d="M15.5 10.5 21.5 7v10l-6-3.5z" />
    </svg>
  ),
  Soltar: ({ tamanho = 14, className }: Props) => (
    <svg {...base(tamanho)} className={className}>
      <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M4 19.5h16" />
    </svg>
  ),
  Check: ({ tamanho = 14, className }: Props) => (
    <svg {...base(tamanho)} className={className} strokeWidth={2.3}>
      <path d="M4.5 12.5 9.5 17.5 19.5 6.5" />
    </svg>
  ),
  Baixo: ({ tamanho = 15, className }: Props) => (
    <svg {...base(tamanho)} className={className} strokeWidth={2}>
      <path d="M5 9l7 7 7-7" />
    </svg>
  ),
  Cima: ({ tamanho = 15, className }: Props) => (
    <svg {...base(tamanho)} className={className} strokeWidth={2}>
      <path d="M5 15l7-7 7 7" />
    </svg>
  ),
  Anterior: ({ tamanho = 13, className }: Props) => (
    <svg {...base(tamanho)} className={className} strokeWidth={2.1}>
      <path d="M18 5l-8 7 8 7" />
      <path d="M6 5v14" />
    </svg>
  ),
  Proximo: ({ tamanho = 13, className }: Props) => (
    <svg {...base(tamanho)} className={className} strokeWidth={2.1}>
      <path d="M6 5l8 7-8 7M18 5v14" />
    </svg>
  ),
  Lixeira: ({ tamanho = 15, className }: Props) => (
    <svg {...base(tamanho)} className={className}>
      <path d="M4 7h16M9 7V4.5h6V7M6 7l1 13h10l1-13" />
    </svg>
  ),
  Fechar: ({ tamanho = 13, className }: Props) => (
    <svg {...base(tamanho)} className={className} strokeWidth={2.1}>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  ),
  Alca: ({ tamanho = 14, className }: Props) => (
    <svg width={tamanho} height={tamanho} viewBox="0 0 24 24" fill="currentColor" className={className} style={{ flexShrink: 0 }}>
      <circle cx="9" cy="6" r="1.4" />
      <circle cx="15" cy="6" r="1.4" />
      <circle cx="9" cy="12" r="1.4" />
      <circle cx="15" cy="12" r="1.4" />
      <circle cx="9" cy="18" r="1.4" />
      <circle cx="15" cy="18" r="1.4" />
    </svg>
  ),
  Grupo: ({ tamanho = 14, className }: Props) => (
    <svg {...base(tamanho)} className={className}>
      <circle cx="8" cy="8.5" r="3.1" />
      <circle cx="16.5" cy="8.5" r="3.1" />
      <path d="M2.8 19.2a5.4 5.4 0 0 1 10.4 0M13.6 19.2a5.4 5.4 0 0 1 7.6-4.6" />
    </svg>
  ),
  Ponto: ({ tamanho = 9, className }: Props) => (
    <svg width={tamanho} height={tamanho} viewBox="0 0 24 24" className={className} style={{ flexShrink: 0 }}>
      <circle cx="12" cy="12" r="7" fill="currentColor" />
    </svg>
  )
}
