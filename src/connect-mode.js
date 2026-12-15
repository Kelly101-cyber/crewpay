// Which wallet path the single top-right connect button uses.
//
// - "extension": Freighter browser extension (desktop, or a mobile
//   browser that runs extensions like Mises — the proven route).
// - "phone": Varial mobile app over WalletConnect (normal mobile
//   Chrome, which cannot run extensions).
//
// Pure function so the decision can be unit-checked outside a browser.
// Extension presence always wins, whatever the screen size: a phone
// browser with the Freighter extension installed must keep using it.
export function chooseConnectMode({
  extensionPresent = false,
  coarsePointer = false,
  maxTouchPoints = 0,
  viewportWidth = 1024,
} = {}) {
  if (extensionPresent) return "extension";
  // Phones/tablets: touch-first pointer, or a narrow touch screen.
  if (coarsePointer && viewportWidth <= 900) return "phone";
  if (maxTouchPoints > 0 && viewportWidth <= 640) return "phone";
  // Desktop-width / mouse-driven: extension path (with an install
  // message if Freighter isn't there yet).
  return "extension";
}
