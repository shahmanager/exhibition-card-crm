export type CaptureAsset = {
  kind: 'CARD_IMAGE' | 'VOICE_NOTE';
};

/** One conversation belongs to one visitor, never every card in a gallery batch. */
export function groupCaptureAssets<Card extends CaptureAsset, Voice extends CaptureAsset>(
  cards: Card[],
  voice: Voice | null,
): Array<Array<Card | Voice>> {
  const groups: Array<Array<Card | Voice>> = cards.length ? cards.map((card) => [card]) : [[]];
  if (groups.length === 1 && voice) groups[0].push(voice);
  return groups;
}
