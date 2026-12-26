import React from 'react';

type Props = { songId: string | null; children: React.ReactNode };

/** Refreshed records can add, move or resize cards above the open song; the line being read must not move with them. */
export class KeepReadingPlace extends React.Component<Props> {
  private lyricsTop() {
    return document.querySelector('[data-open-lyrics]')?.getBoundingClientRect().top;
  }

  getSnapshotBeforeUpdate(previous: Props): number | null {
    if (!this.props.songId || previous.songId !== this.props.songId) return null;
    const top = this.lyricsTop();
    const headerHeight = document.querySelector('[data-app-header]')?.getBoundingClientRect().height ?? 56;
    // Only while the lyrics are scrolled under the header: controls above them keep their normal behavior.
    return top !== undefined && top < headerHeight ? top : null;
  }

  componentDidUpdate(_props: Props, _state: unknown, before: number | null) {
    if (before === null) return;
    const after = this.lyricsTop();
    if (after === undefined || Math.abs(after - before) <= 0.5) return;
    window.scrollTo({ top: Math.max(0, window.scrollY + after - before), behavior: 'instant' });
  }

  render() { return this.props.children; }
}
