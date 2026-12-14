import type { TranscriptDocument, TranscriptWord } from '../types';

export function remapEditedTranscriptText(
  original: TranscriptDocument,
  editedText: string
): TranscriptDocument {
  const tokens = editedText.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return original;
  }

  if (tokens.length === original.words.length) {
    return {
      ...original,
      words: original.words.map((orig, idx) => ({
        ...orig,
        word: tokens[idx]
      }))
    };
  }

  const origFirstStart = original.words[0]?.start ?? 0;
  const origLastEnd =
    original.words[original.words.length - 1]?.end ??
    Math.max(0.5, original.durationSeconds);
  const totalSpan = Math.max(0.4, origLastEnd - origFirstStart);

  // Weight duration proportionally by token character length so timing stays natural
  const weights = tokens.map((t) => Math.max(2, t.length));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);

  let cursor = origFirstStart;
  const mappedWords: TranscriptWord[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const share = (weights[i] / totalWeight) * totalSpan;
    const minWordDur = 0.08;
    const start = Number(cursor.toFixed(3));
    const rawEnd =
      i === tokens.length - 1
        ? Math.max(start + minWordDur, origLastEnd)
        : Math.max(start + minWordDur, cursor + share);
    const end = Number(rawEnd.toFixed(3));

    mappedWords.push({
      word: tokens[i],
      start,
      end
    });
    cursor = end;
  }

  return {
    ...original,
    durationSeconds: Number(
      Math.max(original.durationSeconds, mappedWords[mappedWords.length - 1].end).toFixed(3)
    ),
    words: mappedWords
  };
}
