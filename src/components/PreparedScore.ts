import type { GeneratedResult } from '../engine/generator';
import type { PageRange } from '../engine/types';
import { ScoreDisplay } from './ScoreDisplay';
import { fitScore } from './scoreLayout';

export interface PageSize {
  width: number;
  height: number;
  scale: number;
}

interface EngravedPage {
  element: HTMLElement;
  page: number;
  pages: number;
}

function createDisplay() {
  const osmd = new ScoreDisplay(document.createElement('div'), {
    autoResize: false,
    disableCursor: true,
    drawTitle: false,
    drawSubtitle: false,
    drawComposer: false,
    drawCredits: false,
    drawPartNames: false,
    drawMetronomeMarks: true,
    backend: 'svg',
    pageFormat: 'Endless',
    stretchLastSystemLine: false,
    spacingFactorSoftmax: 8,
    pageBackgroundColor: '#fdfcf8',
    defaultFontFamily: "'Playfair Display', Georgia, 'Times New Roman', serif"
  });

  const rules = osmd.EngravingRules;
  rules.PageBackgroundColor = '#fdfcf8';
  rules.DefaultFontFamily = "'Playfair Display', Georgia, 'Times New Roman', serif";
  rules.PageTopMargin = 2.2;
  rules.PageBottomMargin = 3.5;
  rules.PageLeftMargin = 2.2;
  rules.PageRightMargin = 2.2;
  rules.TitleTopDistance = 1.8;
  rules.TitleBottomDistance = 1.5;
  rules.StaffDistance = 6.5;
  rules.BetweenStaffDistance = 5.5;
  // OSMD gates long-slur flattening on the starting tangent alone. A
  // shallow start with a steep end can otherwise push the bass staff down.
  rules.SlurHeightFlattenLongSlursCutoffAngle = rules.SlurTangentMinAngle - 1;
  rules.SlurHeightFlattenLongSlursFactorByWidth = 1.2;
  rules.MinimumDistanceBetweenSystems = 7.5;
  rules.MinNoteDistance = 2.2;
  rules.StretchLastSystemLine = false;
  rules.LastSystemMaxScalingFactor = 1.4;
  rules.RenderMeasureNumbersOnlyAtSystemStart = true;
  rules.MetronomeMarkXShift = 0;
  rules.MetronomeMarkYShift = -3.2;
  rules.TempoYSpacing = 1.5;
  return osmd;
}

/** One piece and its finished pages, ready to be put on the music stand. */
export class PreparedScore {
  private readonly osmd = createDisplay();
  private readonly pageRanges: PageRange[];
  private readonly engraved = new Map<number, EngravedPage>();
  private size: PageSize = { width: 0, height: 0, scale: 0 };
  ready = false;
  readonly loaded: Promise<void>;

  constructor({ piece, musicXml }: GeneratedResult) {
    this.pageRanges = piece.pageRanges;
    this.loaded = this.osmd.load(musicXml).then(() => { this.ready = true; });
  }

  /** Returns a detached page. The host only lends its width and styles while engraving. */
  getPage(index: number, size: PageSize, host: HTMLElement): EngravedPage {
    const { width, height, scale } = size;
    if (width !== this.size.width || height !== this.size.height || scale !== this.size.scale) {
      this.engraved.clear();
      this.size = size;
    }
    const finished = this.engraved.get(index);
    if (finished) return finished;

    const element = document.createElement('div');
    element.style.cssText = `position: absolute; visibility: hidden; width: ${width}px`;
    host.append(element);
    try {
      const knownSplit = [...this.engraved.values()].some(({ pages }) => pages > 1);
      const { page, pages } = this.engrave(element, index, knownSplit);
      const result = { element, page, pages };
      this.engraved.set(page, result);
      return result;
    } finally {
      element.remove();
      element.removeAttribute('style');
    }
  }

  private engrave(element: HTMLElement, index: number, knownSplit: boolean) {
    const { osmd, size: { width, height, scale } } = this;
    const rules = osmd.EngravingRules;
    osmd.useContainer(element);
    rules.RenderXMeasuresPerLineAkaSystem = width < 560 ? 2 : 0;
    // Use zero-based indices even for pieces with a pickup.
    rules.MinMeasureToDrawNumber = 0;
    rules.MaxMeasureToDrawNumber = 0;
    const layout = (range: PageRange, zoom: number) => {
      rules.MinMeasureToDrawIndex = range.startIdx;
      rules.MaxMeasureToDrawIndex = range.endIdx;
      const compact = zoom < 0.8 && width >= 560;
      rules.MinimumDistanceBetweenSystems = compact ? 5 : 7.5;
      rules.PageBottomMargin = compact ? 1.5 : 3.5;
      osmd.zoom = zoom;
      return osmd.layout();
    };
    const fitted = fitScore(this.pageRanges, width, height, scale, index, layout, knownSplit);
    osmd.paint();
    return fitted;
  }
}
