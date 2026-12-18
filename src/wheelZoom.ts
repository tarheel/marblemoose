/**
 * How far one desktop wheel event zooms the camera: a factor for View.zoom (below 1 is nearer).
 *
 * A mouse notch is about 100 pixels in Chrome and Safari, but Firefox counts it in lines (3) and some
 * mice in pages, so the delta is turned into pixels first. A trackpad pinch arrives as a wheel event
 * with ctrlKey set and small deltas, so it gets a stronger rate, close to how a pinch feels on the iPad.
 * One event never zooms by more than 1.6 times, so a fast flick of a free-spinning wheel stays in hand.
 */
export function wheelZoomFactor(e: { deltaY: number; deltaMode: number; ctrlKey: boolean }, pageHeight = 800): number {
  const px = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? pageHeight : 1);
  const k = Math.max(-0.47, Math.min(0.47, px * (e.ctrlKey ? 0.012 : 0.0035)));
  return Math.exp(k);
}
