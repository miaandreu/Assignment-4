import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { analyze } from './fem/analyze';
import { EXAMPLES, exampleById } from './examples';
import { modelFromHash, modelToHash, modelToJSON, parseModel } from './model/serialize';
import { emptyModel1D, emptyModel2D, type Model1D, type Model2D, type ThermalModel } from './model/types';
import { Editor1D, Editor2D } from './ui/Editor';
import { Conventions, Help } from './ui/Help';
import { Inspector } from './ui/Inspector';
import { STAGES } from './ui/Stages';
import { DisplayCtx } from './ui/Tex';
import { View1D } from './ui/View1D';
import { View2D, type EditMode } from './ui/View2D';
import { DEFAULT_VIEW, type ViewOpts } from './ui/viewopts';
import type { NumFmt } from './ui/format';
import { UNIT_INFO } from './model/units';

const LS_KEY = 'fem-thermal-tool/models/v1';
const LS_THEME = 'fem-thermal-tool/theme';
const QS = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);

interface Store { dim: '1D' | '2D'; m1: Model1D; m2: Model2D }

function initialStore(): { store: Store; note?: string } {
  const ex2B = exampleById('2B').build() as Model2D, ex1B = exampleById('1B').build() as Model1D;
  const base: Store = { dim: '2D', m1: ex1B, m2: ex2B };
  try {
    const ex = QS.get('ex'); // convenience for demos/links: ?ex=1B&step=7
    if (ex) { const b = exampleById(ex).build(); return { store: b.dim === '1D' ? { ...base, dim: '1D', m1: b } : { ...base, dim: '2D', m2: b } }; }
    const h = modelFromHash(location.hash);
    if (h) {
      if (!h.ok) return { store: base, note: `Shared link could not be opened: ${h.error}` };
      return { store: h.model.dim === '1D' ? { ...base, dim: '1D', m1: h.model } : { ...base, dim: '2D', m2: h.model } };
    }
    const s = localStorage.getItem(LS_KEY);
    if (s) {
      const j = JSON.parse(s) as { dim?: string; m1?: string; m2?: string };
      const r1 = j.m1 ? parseModel(j.m1) : null, r2 = j.m2 ? parseModel(j.m2) : null;
      return { store: { dim: j.dim === '1D' ? '1D' : '2D', m1: r1?.ok && r1.model.dim === '1D' ? r1.model : base.m1, m2: r2?.ok && r2.model.dim === '2D' ? r2.model : base.m2 } };
    }
  } catch { /* ignore a corrupt saved state */ }
  return { store: base };
}

export function App() {
  const init = useRef(initialStore()).current;
  const [store, setStore] = useState<Store>(init.store);
  const [flash, setFlash] = useState<string | undefined>(init.note);
  const [stage, setStage] = useState(() => Math.max(0, Math.min(9, (parseInt(QS.get('step') ?? '1', 10) || 1) - 1)));
  const [selE, setSelE] = useState(() => parseInt(QS.get('el') ?? '1', 10) || 1);
  const [selNode, setSelNode] = useState<number | null>(null);
  const [selEdge, setSelEdge] = useState<[number, number] | null>(null);
  const [rightTab, setRightTab] = useState<'steps' | 'inspector'>('steps');
  const [modal, setModal] = useState<null | 'help' | 'conv'>(null);
  const [mode, setMode] = useState<EditMode>('select');
  const [snap, setSnap] = useState(0);
  const [bc, setBc] = useState<'logan' | 'partition'>('logan');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => (localStorage.getItem(LS_THEME) as 'light' | 'dark') ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  const [fmt, setFmt] = useState<NumFmt>({ mode: 'sig', digits: 4 });
  const [factor, setFactor] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [view, setView] = useState<ViewOpts>(() => ({ ...DEFAULT_VIEW, contour: QS.get('step') === '10' }));
  const fileRef = useRef<HTMLInputElement>(null);

  const model: ThermalModel = store.dim === '1D' ? store.m1 : store.m2;
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem(LS_THEME, theme); }, [theme]);
  useEffect(() => {
    const t = setTimeout(() => { try { localStorage.setItem(LS_KEY, JSON.stringify({ dim: store.dim, m1: modelToJSON(store.m1, false), m2: modelToJSON(store.m2, false) })); } catch { /* storage full */ } }, 400);
    return () => clearTimeout(t);
  }, [store]);

  // analysis runs on a deferred copy so typing in the editor stays responsive for large models
  const deferred = useDeferredValue(model);
  // when the dimension just changed (1D <-> 2D) the deferred copy is the OTHER kind of model: analyse the current one directly
  const shown = deferred.dim === model.dim ? deferred : model;
  const a = useMemo(() => analyze(shown), [shown]);
  useEffect(() => { if (selE > model.elements.length) setSelE(Math.max(1, model.elements.length)); }, [model.elements.length, selE]);

  const upd = useCallback((f: (m: ThermalModel) => ThermalModel) => setStore(s => (s.dim === '1D' ? { ...s, m1: f(s.m1) as Model1D } : { ...s, m2: f(s.m2) as Model2D })), []);
  const load = (m: ThermalModel) => { setStore(s => (m.dim === '1D' ? { ...s, dim: '1D', m1: m } : { ...s, dim: '2D', m2: m })); setSelE(1); setSelNode(null); setSelEdge(null); setMode('select'); setView(v => ({ ...v, contour: false })); history.replaceState(null, '', location.pathname); };
  const go = useCallback((s: number) => {
    const n = Math.max(0, Math.min(STAGES.length - 1, s));
    setStage(n); setRightTab('steps');
    if (n === 9) setView(o => ({ ...o, contour: true }));
  }, []);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || e.altKey || e.ctrlKey || e.metaKey || modal) return;
      if (e.key === 'ArrowRight') { go(stage + 1); e.preventDefault(); }
      if (e.key === 'ArrowLeft') { go(stage - 1); e.preventDefault(); }
    };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, [stage, go, modal]);

  const exportJSON = () => {
    const blob = new Blob([modelToJSON(model)], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const el = document.createElement('a');
    el.href = url; el.download = `${model.name.replace(/[^\w.-]+/g, '_') || 'model'}.json`; el.click(); URL.revokeObjectURL(url);
  };
  const share = async () => {
    const h = modelToHash(model);
    if (!h) { setFlash('This model is too large for a link. Use Export JSON instead.'); return; }
    history.replaceState(null, '', h);
    try { await navigator.clipboard.writeText(location.href); setFlash('Link copied to the clipboard.'); } catch { setFlash('The link is now in the address bar: copy it from there.'); }
  };
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    const r = parseModel(await f.text());
    if (r.ok) { load(r.model); setFlash(`Imported “${r.model.name}”.`); } else setFlash(`Could not import: ${r.error}`);
  };

  const S = STAGES[stage];
  const errors = a.issues.filter(i => i.severity === 'error').length, warns = a.issues.filter(i => i.severity === 'warning').length;
  const disp = useMemo(() => ({ fmt, factor, zoom }), [fmt, factor, zoom]);
  const selEc = Math.max(1, Math.min(selE, model.elements.length || 1));
  const U = UNIT_INFO[model.units];

  return (
    <DisplayCtx.Provider value={disp}>
      <div className="app">
        <header className="top">
          <h1>Thermal FEM Learning Tool</h1>
          <div className="seg" role="group" aria-label="Dimension">
            <button className={store.dim === '1D' ? 'active' : ''} onClick={() => { setStore(s => ({ ...s, dim: '1D' })); setSelE(1); setSelNode(null); }} aria-pressed={store.dim === '1D'}>1D</button>
            <button className={store.dim === '2D' ? 'active' : ''} onClick={() => { setStore(s => ({ ...s, dim: '2D' })); setSelE(1); setSelNode(null); }} aria-pressed={store.dim === '2D'}>2D</button>
          </div>
          <select aria-label="Examples" value="" onChange={e => { if (e.target.value) { load(exampleById(e.target.value).build()); setStage(0); } }}>
            <option value="">Examples…</option>{EXAMPLES.map(x => <option key={x.id} value={x.id} title={x.blurb}>{x.title}</option>)}</select>
          <button onClick={() => { load(store.dim === '1D' ? { ...emptyModel1D(), units: model.units } : { ...emptyModel2D(), units: model.units }); setStage(0); }}>New</button>
          <button onClick={exportJSON}>Export JSON</button>
          <button onClick={() => fileRef.current?.click()}>Import JSON</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={e => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
          <button onClick={share}>Share link</button>
          <span className="spacer" />
          <label title="significant figures">digits <input type="number" min={2} max={10} value={fmt.digits} onChange={e => setFmt({ ...fmt, digits: Math.max(2, Math.min(10, +e.target.value || 4)) })} style={{ width: 46 }} /></label>
          <label><input type="checkbox" checked={fmt.mode === 'sci'} onChange={e => setFmt({ ...fmt, mode: e.target.checked ? 'sci' : 'sig' })} /> sci</label>
          <label title="show matrices as scalar × simple matrix, like the textbook (4π [[2, −½], [−½, 2]])"><input type="checkbox" checked={factor} onChange={e => setFactor(e.target.checked)} /> factor out</label>
          <label title="matrix size">size <input type="range" min={0.7} max={1.4} step={0.1} value={zoom} onChange={e => setZoom(+e.target.value)} style={{ width: 60 }} /></label>
          <button onClick={() => setModal('conv')}>Conventions</button>
          <button onClick={() => setModal('help')}>Help</button>
          <button onClick={() => setTheme(t => (t === 'dark' ? 'light' : 'dark'))} aria-label="toggle dark mode">{theme === 'dark' ? '☀' : '☾'}</button>
        </header>
        {flash && <div className="banner info flash" role="status">{flash} <button className="link" onClick={() => setFlash(undefined)}>dismiss</button></div>}
        <main className="cols">
          <aside className="left" aria-label="Model editor">
            {store.dim === '1D'
              ? <Editor1D model={model} upd={upd} issues={a.issues} mode={mode} setMode={setMode} snap={snap} setSnap={setSnap} selE={selEc} selNode={selNode} selEdge={selEdge} setSelEdge={setSelEdge} />
              : <Editor2D model={model} upd={upd} issues={a.issues} mode={mode} setMode={setMode} snap={snap} setSnap={setSnap} selE={selEc} selNode={selNode} selEdge={selEdge} setSelEdge={setSelEdge} />}
            <div className="status">{errors > 0 ? <span className="err">{errors} error{errors > 1 ? 's' : ''}</span> : <span className="ok">no errors</span>}{warns > 0 && <span className="warn"> · {warns} warning{warns > 1 ? 's' : ''}</span>} (details in step 1) · units: {U.label}</div>
          </aside>
          <section className="center" aria-label="Model view">
            {store.dim === '1D'
              ? <View1D a={a} opts={view} setOpts={setView} selE={model.elements.length ? selEc : null} setSelE={setSelE} selNode={selNode} setSelNode={setSelNode} />
              : <View2D a={a} opts={view} setOpts={setView} selE={model.elements.length ? selEc : null} setSelE={setSelE} selNode={selNode} setSelNode={setSelNode} mode={mode} snap={snap} selEdge={selEdge} setSelEdge={setSelEdge}
                  onAddNode={(x, y) => upd(m => ({ ...(m as Model2D), nodes: [...(m as Model2D).nodes, { x, y }] }))}
                  onAddElement={n => upd(m => ({ ...(m as Model2D), elements: [...(m as Model2D).elements, { nodes: n, mat: 0 }] }))} />}
          </section>
          <section className="right" aria-label="Step-by-step solution">
            <nav className="stagebar" aria-label="Solution stages">
              {STAGES.map((s, i) => <button key={i} className={i === stage && rightTab === 'steps' ? 'active' : ''} onClick={() => go(i)} title={s.title} aria-current={i === stage ? 'step' : undefined}>{i + 1}. {s.short}</button>)}
              <button className={rightTab === 'inspector' ? 'active' : ''} onClick={() => setRightTab('inspector')}>🔍 Element inspector</button>
            </nav>
            <div className="stagebody">
              {rightTab === 'steps' ? <>
                <h2>Step {stage + 1} of {STAGES.length}: {S.title}</h2>
                <S.C a={a} selE={selEc} setSelE={setSelE} goto={go} bc={bc} setBc={setBc} view={view} setView={setView} />
                <div className="navrow"><button onClick={() => go(stage - 1)} disabled={stage === 0}>◀ Back</button> <span className="muted">← → keys also work</span> <button className="primary" onClick={() => go(stage + 1)} disabled={stage === STAGES.length - 1}>Next ▶</button></div>
              </> : <>
                <h2>Element inspector</h2>
                <Inspector a={a} e={selEc} />
              </>}
            </div>
          </section>
        </main>
        {modal && <div className="modal" role="dialog" aria-modal="true" onClick={() => setModal(null)}><div className="modal-card" onClick={e => e.stopPropagation()}>
          <button className="close" onClick={() => setModal(null)} aria-label="close">✕</button>{modal === 'help' ? <Help /> : <Conventions />}</div></div>}
      </div>
    </DisplayCtx.Provider>
  );
}
