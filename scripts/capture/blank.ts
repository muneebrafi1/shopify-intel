/**
 * How much of a page picture is empty. A page whose pictures never loaded shows as one long band of
 * a single colour; a calm design has short ones. Shared by the capture run, which tries again when
 * a picture looks half loaded, and by scripts/ops/check-live.mjs.
 */
import sharp from 'sharp';

export interface Blankness {
  /** One entry per row of the reduced picture: true when the row has a single colour. */
  rows: boolean[];
  /** CSS pixels per row. */
  scale: number;
  /** Longest empty band and where it starts, in CSS pixels. */
  band: number;
  start: number;
  /** Grid cells without any drawing, percent. */
  empty: number;
  height: number;
}

const deviation = (values: ArrayLike<number>): number => {
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i]!;
  const mean = sum / values.length;
  let squares = 0;
  for (let i = 0; i < values.length; i++) squares += (values[i]! - mean) ** 2;
  return Math.sqrt(squares / values.length);
};

export async function measureBlank(picture: Buffer, cssWidth: number): Promise<Blankness> {
  const width = cssWidth > 800 ? 180 : 130;
  const { data, info } = await sharp(picture, { limitInputPixels: false })
    .greyscale()
    .resize({ width })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const scale = cssWidth / width;
  const rows: boolean[] = [];
  for (let y = 0; y < info.height; y++)
    rows.push(deviation(data.subarray(y * width, (y + 1) * width)) < 2.5);
  let run = 0;
  let longest = 0;
  let start = 0;
  rows.forEach((flat, y) => {
    run = flat ? run + 1 : 0;
    if (run > longest) [longest, start] = [run, y - run + 1];
  });
  const cell = Math.round(width / 6);
  let cells = 0;
  let flat = 0;
  for (let y = 0; y + cell <= info.height; y += cell)
    for (let x = 0; x + cell <= width; x += cell) {
      const values = new Uint8Array(cell * cell);
      for (let j = 0; j < cell; j++)
        values.set(data.subarray((y + j) * width + x, (y + j) * width + x + cell), j * cell);
      cells++;
      if (deviation(values) < 1.5) flat++;
    }
  return {
    rows,
    scale,
    band: Math.round(longest * scale),
    start: Math.round(start * scale),
    empty: Math.round((100 * flat) / Math.max(1, cells)),
    height: Math.round(info.height * scale),
  };
}
