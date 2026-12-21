export interface EmoticonItem {
  code: string;
  emoji: string;
  label: string;
}

export const CLASSIC_EMOTICONS: EmoticonItem[] = [
  { code: ':)', emoji: '😊', label: 'Happy' },
  { code: ':D', emoji: '😄', label: 'Big Grin' },
  { code: ';)', emoji: '😉', label: 'Wink' },
  { code: ':P', emoji: '😛', label: 'Tongue' },
  { code: 'B-)', emoji: '😎', label: 'Cool' },
  { code: ':-O', emoji: '😮', label: 'Surprised' },
  { code: ':((', emoji: '😭', label: 'Crying' },
  { code: '>:(', emoji: '😠', label: 'Mad' },
  { code: '<3', emoji: '💜', label: 'Heart' },
  { code: '=D>', emoji: '👏', label: 'Applause' },
  { code: ':-*', emoji: '😘', label: 'Kiss' },
  { code: ':-/', emoji: '😕', label: 'Confused' },
  { code: 'O:)', emoji: '😇', label: 'Angel' },
  { code: ':-$', emoji: '🤐', label: 'Zip It' },
  { code: ':-S', emoji: '😬', label: 'Worried' },
  { code: '~o)', emoji: '☕', label: 'Coffee' },
  { code: '(y)', emoji: '👍', label: 'Thumbs Up' },
  { code: '\\:D/', emoji: '🙌', label: 'Dancing' },
];

const SORTED_CODES = [...CLASSIC_EMOTICONS].sort(
  (a, b) => b.code.length - a.code.length
);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const EMOTICON_REGEX = new RegExp(
  `(${SORTED_CODES.map((e) => escapeRegex(e.code)).join('|')})`,
  'g'
);

const EMOTICON_MAP = new Map(CLASSIC_EMOTICONS.map((item) => [item.code, item]));

export interface MessageSegment {
  type: 'text' | 'emoticon';
  value: string;
  label?: string;
}

export function parseEmoticons(text: string): MessageSegment[] {
  const parts = text.split(EMOTICON_REGEX);
  const result: MessageSegment[] = [];
  for (const part of parts) {
    if (!part) continue;
    const match = EMOTICON_MAP.get(part);
    if (match) {
      result.push({ type: 'emoticon', value: match.emoji, label: `${match.label} (${match.code})` });
    } else {
      result.push({ type: 'text', value: part });
    }
  }
  return result;
}
