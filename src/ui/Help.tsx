import guide from '../../USER_GUIDE.md?raw';
import { Markdown } from './markdown';

export function Help() { return <Markdown text={guide} />; }

export function Conventions() {
  return (
    <div className="md">
      <h2>Conventions</h2>
      <h3>Degrees of freedom</h3>
      <p>Each node has one unknown: its temperature. Node n owns global DOF n, called <code>t_n</code>. The ID array of an element lists the global DOFs of its nodes in element order and tells assembly where to add each entry.</p>
      <h3>Sign conventions</h3>
      <ul>
        <li><b>Fourier’s law:</b> q = −k ∇T. A positive q_x means heat flows toward +x. A 1D element with t₂ &lt; t₁ has positive q: heat flows from node 1 to node 2 (Logan Eq. 13.4.53).</li>
        <li><b>Applied heat flux q*</b> and <b>point heat rates</b> are entered <b>positive INTO the body</b>. (Logan writes the surface term with his own sign; the tool uses the loads exactly as written in the equivalent-nodal-load formulas q*·P·L/2, q*·A, q*·t·L_s/2 with this “into the body” meaning.) A negative q* means heat is leaving.</li>
        <li><b>Heat flow at a prescribed-temperature node:</b> R = K·T − F is the heat that must be <i>supplied</i> at that node to hold its temperature. Negative R means heat leaves the body there.</li>
        <li><b>Convection:</b> heat leaving the body is h·(T − T∞) per unit area. It adds h terms to [K] and h·T∞ terms to {'{F}'}. Where a node also has a prescribed temperature, the prescribed value wins.</li>
      </ul>
      <h3>Units</h3>
      <p>The unit system is a <b>label</b> only (SI; Btu–h–in–°F; Btu–h–ft–°F; Btu–s–ft–°F). Nothing is converted: enter all numbers in the same system. The inches-to-feet helper is for problems like the furnace wall, where lengths are in inches but k and h are per foot. The tool warns when k or h look implausible for the chosen label.</p>
      <h3>Node order</h3>
      <p>1D elements need x<sub>i</sub> &lt; x<sub>j</sub>; 2D triangles need nodes i, j, m counterclockwise (2A &gt; 0). Input in the other order is fixed automatically and a notice says so.</p>
    </div>
  );
}
