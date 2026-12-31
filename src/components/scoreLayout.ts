import type { PageRange } from '../engine/types';

type Layout = (range: PageRange, zoom: number) => number;

// Measure actual engraving, since changing staff size can also change the
// number of systems. Keep the generator's safe breaks when a spread is needed.
// The last layout tried is always the one to paint.
export function fitScore(
  ranges: PageRange[], width: number, height: number, scale: number,
  pageIndex: number, layout: Layout, knownSplit = false
) {
  const base = width < 560 ? 0.78 : width < 940 ? 0.86 : 0.95;
  const zoom = Math.max(0.55, Math.min(1.45, Number((base * scale).toFixed(2))));
  const page = Math.min(pageIndex, ranges.length - 1);
  if (width < 560) {
    layout(ranges[page], zoom);
    return { page, pages: ranges.length };
  }

  function fits(range: PageRange, available: number) {
    const natural = layout(range, zoom);
    if (natural <= available) return true;
    // Respect enlarged notation. Only try one smaller setting per range.
    if (scale > 1 || natural > available * 1.9) return false;
    const floor = Math.max(0.55, 0.7 * scale);
    const compact = Math.max(floor, Math.floor(100 * zoom * available / natural) / 100);
    return layout(range, compact) <= available;
  }

  if (!knownSplit) {
    const whole = { startIdx: ranges[0].startIdx, endIdx: ranges[ranges.length - 1].endIdx };
    if (fits(whole, height) || ranges.length === 1) return { page: 0, pages: 1 };
  }

  // Reserve space for the page indicator. If this still overflows, keep
  // the music legible and allow scrolling.
  fits(ranges[page], height - 32);
  return { page, pages: ranges.length };
}
