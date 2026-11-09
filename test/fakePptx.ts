/* A stand-in for PptxGenJS that records what each slide says, so the deck's
   content can be snapshotted without building a .pptx. Layout (positions,
   colours) isn't recorded: the snapshots are about the numbers and words. */

type Run = string | {text?: string}[];
const textOf = (t: Run) => typeof t === 'string' ? t : t.map(r => r.text ?? '').join('');

export interface FakeSlide { texts: string[]; shapes: number }

export function fakePptx(){
  const slides: FakeSlide[] = [];
  const pptx = {
    layout: '', title: '',
    // pptx.ShapeType.rect etc.: any name will do.
    ShapeType: new Proxy({}, {get: (_, k) => String(k)}),
    addSlide(){
      const rec: FakeSlide = {texts: [], shapes: 0};
      slides.push(rec);
      return {
        background: undefined as unknown,
        addText(t: Run){ rec.texts.push(textOf(t)); return this; },
        addShape(){ rec.shapes++; return this; },
        addImage(){ return this; },
      };
    },
  };
  return {pptx, slides};
}
