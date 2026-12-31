import {
  CanvasVexFlowBackend,
  EngravingRules,
  GraphicalMusicSheet,
  OpenSheetMusicDisplay,
  VexFlowMeasure,
  VexFlowMusicSheetCalculator
} from 'opensheetmusicdisplay';

const COLUMNS = 6;
const MEASURES_PER_SHEET = 36;
const CELL_HEIGHT = 300;
const MEASURE_NUMBER_GAP = 0.4;
// The stylesheet raises .measure-number by 18px, which is 1.8 staff spaces.
const MEASURE_NUMBER_LIFT = 1.8;

// OSMD spaces staves by drawing every measure to a canvas and finding its
// topmost and bottommost ink. That was about half of all engraving time. This
// yields the same outlines, but reads pixels in memory order, copies only the
// used part of the canvas and reuses one canvas.
class ScoreCalculator extends VexFlowMusicSheetCalculator {
  protected calculateSkyBottomLines(): void {
    const staffLines = this.musicSystems.flatMap(system => system.StaffLines);
    const measures = staffLines.flatMap(line => line.Measures as VexFlowMeasure[]);
    if (measures.length === 0) return;

    const cellWidth = Math.ceil(Math.max(...measures.map(staveWidth)));
    const outlines: ReturnType<typeof traceOutline>[] = [];
    for (let start = 0; start < measures.length; start += MEASURES_PER_SHEET) {
      outlines.push(...this.traceSheet(measures.slice(start, start + MEASURES_PER_SHEET), cellWidth));
    }

    let next = 0;
    for (const line of staffLines) {
      line.SkyBottomLineCalculator.updateLines(outlines.slice(next, next += line.Measures.length));
    }
  }

  // OSMD places measure numbers before it knows where the slurs run.
  protected calculateSlurs(): void {
    super.calculateSlurs();
    for (const system of this.musicSystems) {
      const staffLine = system.StaffLines[0];
      for (const label of system.MeasureNumberLabels) {
        const { RelativePosition: position, BorderLeft, BorderRight } = label.PositionAndShape;
        const left = position.x - staffLine.PositionAndShape.RelativePosition.x;
        const ink = staffLine.SkyBottomLineCalculator.getSkyLineMinInRange(left + BorderLeft, left + BorderRight);
        position.y = Math.min(position.y, ink - MEASURE_NUMBER_GAP + MEASURE_NUMBER_LIFT);
      }
    }
  }

  private traceSheet(measures: VexFlowMeasure[], cellWidth: number) {
    const width = cellWidth * COLUMNS;
    const height = CELL_HEIGHT * Math.ceil(measures.length / COLUMNS);
    const canvas = prepareCanvas(this.rules, width, height);
    const context = canvas.getContext();
    const context2d = context as unknown as CanvasRenderingContext2D;

    measures.forEach((measure, index) => {
      const x = (index % COLUMNS) * cellWidth;
      const y = Math.floor(index / COLUMNS) * CELL_HEIGHT;
      const stave = measure.getVFStave();
      const originalWidth = stave.getWidth();
      measure.PositionAndShape.calculateAbsolutePositionsRecursive(0, 0);
      stave.setX(0);
      stave.setY((stave as unknown as { y: number }).y + 100);
      stave.setWidth(Math.floor(staveWidth(measure)));
      measure.format();
      stave.setWidth(originalWidth);
      context2d.translate(x, y);
      try {
        measure.draw(context);
      } catch (err) {
        console.warn('Could not measure the outline of a bar:', err);
      }
      context2d.translate(-x, -y);
    });

    const pixels = new Uint32Array(context2d.getImageData(0, 0, width, height).data.buffer);
    return measures.map((measure, index) => traceOutline(
      pixels, width,
      (index % COLUMNS) * cellWidth,
      Math.floor(index / COLUMNS) * CELL_HEIGHT,
      Math.floor(measure.getVFStave().getWidth()),
      Math.max(Math.ceil(measure.PositionAndShape.Size.width * this.rules.SamplingUnit), 1)
    ));
  }
}

// One canvas serves every score, since engraving never overlaps.
let sharedCanvas: CanvasVexFlowBackend | undefined;

function prepareCanvas(rules: EngravingRules, width: number, height: number) {
  const element = sharedCanvas?.getCanvas() as HTMLCanvasElement | undefined;
  if (sharedCanvas && element && element.width >= width && element.height >= height) {
    sharedCanvas.getContext().clear();
    return sharedCanvas;
  }
  sharedCanvas?.free();
  sharedCanvas = new CanvasVexFlowBackend(rules);
  sharedCanvas.initializeHeadless(width, height);
  return sharedCanvas;
}

function staveWidth(measure: VexFlowMeasure) {
  const width = measure.getVFStave().getWidth();
  return width > 0 || measure.IsExtraGraphicalMeasure ? width : 50;
}

function traceOutline(
  pixels: Uint32Array, stride: number, left: number, top: number, width: number, sampledWidth: number
) {
  const skyLine: number[] = new Array(Math.max(width, sampledWidth)).fill(0);
  const bottomLine: number[] = new Array(Math.max(width, sampledWidth)).fill(0);
  bottomLine.fill(CELL_HEIGHT, 0, width);
  for (let y = 0; y < CELL_HEIGHT; y++) {
    const row = (top + y) * stride + left;
    for (let x = 0; x < width; x++) {
      // A fully transparent canvas pixel is always zero.
      if (pixels[row + x] === 0) continue;
      if (skyLine[x] === 0) skyLine[x] = y;
      bottomLine[x] = y;
    }
  }

  // Columns without ink take the innermost outline of the measure.
  const lowestSky = Math.max(...skyLine);
  const highestBottom = Math.min(...bottomLine);
  for (let x = 0; x < width; x++) {
    if (skyLine[x] === 0) skyLine[x] = lowestSky;
    if (bottomLine[x] === CELL_HEIGHT) bottomLine[x] = highestBottom;
  }
  return { skyLine, bottomLine };
}

/** Splits OSMD's render() so that trying a page size does not draw the score. */
export class ScoreDisplay extends OpenSheetMusicDisplay {
  updateGraphic(): void {
    this.graphic = new GraphicalMusicSheet(this.sheet, new ScoreCalculator(this.rules));
  }

  /** Directs the next layout to an empty element, leaving earlier pages intact. */
  useContainer(container: HTMLElement): void {
    this.container = container;
    this.drawer = undefined as unknown as typeof this.drawer;
  }

  /** Engraves the selected measures, sizes the blank page and returns its height. */
  layout(): number {
    this.sheet.pageWidth = this.container.offsetWidth / this.zoom / 10;
    this.rules.PageHeight = 100001; // Endless page
    this.graphic.reCalculate();
    this.createOrRefreshRenderBackend();
    return this.container.offsetHeight;
  }

  /** Draws the result of the latest layout(). */
  paint(): void {
    this.drawer.setZoom(this.zoom);
    this.drawer.drawSheet(this.graphic);
  }
}
