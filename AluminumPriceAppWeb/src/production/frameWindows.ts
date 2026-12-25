// Which windows of the job still need a frame (משקוף עיוור / פריקסט), for the window pickers. Pure functions, no UI.
type FrameLink = { id: string; lineId?: string; qty: number };
export type FreeWindow<W> = W & { left: number };

/**
 * The windows with a size that are not (fully) linked to a frame yet; `left` = how many of the window's units are still
 * without one. `sizeCm` puts the windows closest to a typed size first. The frame `except` does not count.
 */
export function freeWindows<W extends { id: string; widthCm: number; heightCm: number; qty: number }>(
  windows: W[],
  frames: FrameLink[],
  { except, sizeCm }: { except?: string; sizeCm?: { width: number; height: number } } = {}
): FreeWindow<W>[] {
  const linked = new Map<string, number>();
  for (const f of frames) if (f.lineId && f.id !== except) linked.set(f.lineId, (linked.get(f.lineId) ?? 0) + Math.max(1, f.qty));
  const free = windows.flatMap((w) => {
    const left = w.qty - (linked.get(w.id) ?? 0);
    return w.widthCm > 0 && w.heightCm > 0 && left > 0 ? [{ ...w, left }] : [];
  });
  if (!sizeCm || !(sizeCm.width > 0 || sizeCm.height > 0)) return free;
  const far = (w: W) => (sizeCm.width > 0 ? Math.abs(w.widthCm - sizeCm.width) : 0) + (sizeCm.height > 0 ? Math.abs(w.heightCm - sizeCm.height) : 0);
  return free.sort((a, b) => far(a) - far(b));
}
