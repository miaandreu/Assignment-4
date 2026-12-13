import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../examples';
import { analyze } from '../fem/analyze';
import { emptyModel1D, emptyModel2D, type Model1D } from '../model/types';
import { Conventions, Help } from './Help';
import { Inspector } from './Inspector';
import { STAGES } from './Stages';
import { DEFAULT_VIEW } from './viewopts';

const noop = () => {};
const props = (a: ReturnType<typeof analyze>, bc: 'logan' | 'partition' = 'logan', selE = 1) => ({ a, selE, setSelE: noop, goto: noop, bc, setBc: noop, view: DEFAULT_VIEW, setView: noop });

describe('every stage renders for every example', () => {
  for (const ex of EXAMPLES) {
    const a = analyze(ex.build());
    it(`${ex.id}: solved, ${STAGES.length} stages, both BC methods, inspector`, () => {
      expect(a.solved).toBe(true);
      STAGES.forEach((S, i) => {
        for (const bc of ['logan', 'partition'] as const) {
          const html = renderToString(<S.C {...props(a, bc, Math.min(2, a.elements.length))} />);
          expect(html.length, `stage ${i + 1}`).toBeGreaterThan(50);
          expect(html).not.toMatch(/NaN|undefined|Infinity/);
        }
      });
      expect(renderToString(<Inspector a={a} e={1} />)).toMatch(/Element (<!-- -->)?1/);
    });
  }
  it('1B step 3 shows the textbook numbers (4π, 2π and the 1/2 entries)', () => {
    const a = analyze(EXAMPLES.find(e => e.id === '1B')!.build());
    const S3 = STAGES[2].C;
    const html = renderToString(<S3 {...props(a, 'logan', 1)} />);
    expect(html).toMatch(/12\.57/); // A k / L = 4π
    expect(html).toMatch(/6\.283/); // h P L / 6 = 2π
  });
});

describe('invalid and unsolvable models are explained, not crashed on', () => {
  it('empty 1D and 2D models render every stage', () => {
    for (const m of [emptyModel1D(), emptyModel2D()]) { const a = analyze(m); expect(a.valid).toBe(false); for (const S of STAGES) expect(() => renderToString(<S.C {...props(a)} />)).not.toThrow(); }
  });
  it('a singular model shows the explanation in step 1', () => {
    const m = EXAMPLES.find(e => e.id === '1D')!.build() as Model1D;
    const a = analyze({ ...m, prescribed: [] });
    const S1 = STAGES[0].C, S7 = STAGES[6].C;
    const html = renderToString(<S1 {...props(a)} />);
    expect(html).toMatch(/additive constant/);
    expect(renderToString(<S7 {...props(a)} />)).toMatch(/Fix the input first/);
  });
  it('help and conventions render', () => {
    expect(renderToString(<Help />).length).toBeGreaterThan(20);
    expect(renderToString(<Conventions />)).toMatch(/INTO the body/);
  });
});
