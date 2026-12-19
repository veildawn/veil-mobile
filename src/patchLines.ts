import { reviewText } from './requests.ts';

export type FilePreview = {
  path?: string; patch?: string; truncated?: boolean;
  turnFile?: {
    additions?: number; deletions?: number; binary?: boolean; bodyOmitted?: boolean;
    hunks?: { oldStart?: number; newStart?: number; lines?: { kind?: string; text?: string; noNewline?: boolean }[] }[];
  };
};

// Zeroes are proto defaults when a provider omits counts. Never present
// those as measured additions and deletions or sum an incomplete group.
export function hasLineCounts(file: { additions?: number; deletions?: number }) {
  return !!(file.additions || file.deletions);
}

export function patchLines(file: FilePreview, net: boolean) {
  if (net) return (file.turnFile?.hunks ?? []).flatMap(hunk => [
    '@@ −' + (hunk.oldStart ?? 0) + ' +' + (hunk.newStart ?? 0) + ' @@',
    ...(hunk.lines ?? []).map(line => {
      const sign = line.kind === 'DIFF_LINE_KIND_ADDED' ? '+' : line.kind === 'DIFF_LINE_KIND_REMOVED' ? '-' : ' ';
      return sign + reviewText(line.text ?? '') + (line.noNewline ? ' ⏎̸' : '');
    }),
  ]);
  if (!file.patch) return [];
  const lines = reviewText(file.patch.replace(/\r\n/g, '\n')).split('\n');
  // OpenCode repeats the same path three times before the first hunk.
  // Retain rename headers, unknown formats and literal +/- lines in hunks.
  const path = lines[0]?.startsWith('Index: ') ? lines[0].slice(7) : '';
  if (path && file.path && (path === file.path || path.endsWith('/' + file.path)) &&
      /^=+$/.test(lines[1] ?? '') && lines[2] === '--- ' + path && lines[3] === '+++ ' + path &&
      lines[4]?.startsWith('@@ ')) return lines.slice(4);
  return lines;
}
