import type { SubtitlePreset } from '../types';

export const DEFAULT_SUBTITLE_PRESETS: SubtitlePreset[] = [
  {
    id: 'hormozi',
    name: 'Impacto Viral',
    subtitle: 'Estilo Hormozi',
    description:
      'Tipografía bold en mayúsculas, bloques de 2 a 3 palabras, micro-animación pop y palabra activa en ámbar dorado.',
    fontWeight: 800,
    uppercase: true,
    wordsPerChunk: 3,
    activeWordColor: '#FACC15',
    textColor: '#F5F3FF',
    animation: 'pop',
    layoutByAspect: {
      '9:16': {
        fontSizePx: 54,
        safeMarginBottomPct: 22,
        safeMarginXPercent: 10,
        maxWordsPerLine: 3
      },
      '16:9': {
        fontSizePx: 44,
        safeMarginBottomPct: 12,
        safeMarginXPercent: 16,
        maxWordsPerLine: 4
      }
    },
    sampleWords: ['ESTO', 'CAMBIA', 'TODO'],
    activeSampleIndex: 1
  },
  {
    id: 'apple-minimal',
    name: 'Minimalista Limpio',
    subtitle: 'Estilo Apple',
    description:
      'Tipografía sans-serif estilizada en blanco suave con sombra sutil y transiciones limpias para vlogs e historias.',
    fontWeight: 500,
    uppercase: false,
    wordsPerChunk: 5,
    activeWordColor: '#F5F3FF',
    textColor: '#F5F3FF',
    animation: 'fade',
    layoutByAspect: {
      '9:16': {
        fontSizePx: 38,
        safeMarginBottomPct: 20,
        safeMarginXPercent: 11,
        maxWordsPerLine: 4
      },
      '16:9': {
        fontSizePx: 34,
        safeMarginBottomPct: 10,
        safeMarginXPercent: 18,
        maxWordsPerLine: 6
      }
    },
    sampleWords: ['Menos', 'edición,', 'más', 'historias'],
    activeSampleIndex: 3
  },
  {
    id: 'neon-karaoke',
    name: 'Karaoke Neón',
    subtitle: 'Ritmo Progresivo',
    description:
      'Iluminación palabra por palabra al ritmo exacto de la voz con resplandor lavanda y acento dorado en palabras clave.',
    fontWeight: 700,
    uppercase: false,
    wordsPerChunk: 4,
    activeWordColor: '#FACC15',
    textColor: '#F5F3FF',
    glowColor: '#A78BFA',
    animation: 'karaoke',
    layoutByAspect: {
      '9:16': {
        fontSizePx: 46,
        safeMarginBottomPct: 22,
        safeMarginXPercent: 10,
        maxWordsPerLine: 3
      },
      '16:9': {
        fontSizePx: 40,
        safeMarginBottomPct: 11,
        safeMarginXPercent: 16,
        maxWordsPerLine: 5
      }
    },
    sampleWords: ['Tu', 'voz', 'marca', 'el ritmo'],
    activeSampleIndex: 2
  },
  {
    id: 'editorial-capsule',
    name: 'Cápsula Editorial',
    subtitle: 'Máxima Lectura',
    description:
      'Texto limpio sobre cápsula oscura translúcida con bordes redondeados y desenfoque de fondo para tomas luminosas.',
    fontWeight: 600,
    uppercase: false,
    wordsPerChunk: 4,
    activeWordColor: '#FACC15',
    textColor: '#F5F3FF',
    backdropBlur: true,
    animation: 'slide',
    layoutByAspect: {
      '9:16': {
        fontSizePx: 40,
        safeMarginBottomPct: 21,
        safeMarginXPercent: 10,
        maxWordsPerLine: 4
      },
      '16:9': {
        fontSizePx: 35,
        safeMarginBottomPct: 11,
        safeMarginXPercent: 17,
        maxWordsPerLine: 5
      }
    },
    sampleWords: ['Claridad', 'sobre', 'cualquier', 'fondo'],
    activeSampleIndex: 0
  }
];
