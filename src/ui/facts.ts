import { escapeHtml } from './chat';

/** What is known of real places, tools and journeys, and where to check it: the same small card under everything the game tells. */
export interface Fact {
  when: string;
  fact: string;
  sources: ReadonlyArray<{ label: string; url: string }>;
}

/** Where a card's evidence can be checked: opens in a new tab, away from the game. */
export function sourceAnchor(source: { label: string; url: string } | undefined): string {
  // Only a web address may become a link, whatever ends up in the data.
  if (!source || !/^https?:\/\//i.test(source.url)) return '';
  return `<a class="source" href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">Source : ${escapeHtml(source.label)}</a>`;
}

export const factHtml = (card: Fact): string => `<p class="fact"><strong>${escapeHtml(card.when)}</strong><br>${escapeHtml(card.fact)}${card.sources.map(sourceAnchor).join('')}</p>`;

/** The same, folded until asked for: beside what moves, history waits. */
export const foldedFact = (title: string, card: Fact): string => `<details class="history"><summary>${escapeHtml(title)}</summary>${factHtml(card)}</details>`;
