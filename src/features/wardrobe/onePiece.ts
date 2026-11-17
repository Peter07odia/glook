/**
 * One-piece garments (jumpsuits, rompers, playsuits, catsuits, unitards) are
 * worn alone like a dress, so the wardrobe files them under dresses.
 */
const ONE_PIECE = /\b(jump ?suits?|rompers?|play ?suits?|cat ?suits?|unitards?|boiler ?suits?)\b/i;

export function isOnePieceGarment(text: string | null | undefined): boolean {
  return typeof text === 'string' && ONE_PIECE.test(text);
}
