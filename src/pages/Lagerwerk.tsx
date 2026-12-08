import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, ReactNode } from "react";
import { Helmet } from "react-helmet-async";
import "./lagerwerk/lagerwerk.css";

/* ------------------------------------------------------------------
 * Asset locations
 * The portal's photos, 3D hall pages, preview images, top views, renders,
 * brochure page sheets and PDFs are separate files. Put them under
 * /public/lagerwerk/ (or change ASSET_BASE to wherever you host them).
 * Photos referenced as "/_blob/<id>" in the data are served from
 * ASSET_BASE + "_blob/<id>".
 * ------------------------------------------------------------------ */
const ASSET_BASE = "/lagerwerk/";
const asset = (p: string) => ASSET_BASE + p.replace(/^\/+/, "");
const photo = (u: string) => (u ? (u.startsWith("/_blob/") ? asset(u.slice(1)) : /^(https?:|data:|blob:|\/)/.test(u) ? u : asset(u)) : "");

/* ---------- data types ---------- */
type Kind = "ok" | "alt" | "bundled" | "suggest" | "shared" | "na";
interface Factory { key: string; no: number; name: string; place: string; short: string; desc: string; source: string; halls: string[]; tag: string; short_name: string }
interface HallLine { name: string; sub?: string }
interface Hall { key: string; name: string; short: string; desc: string; lines: HallLine[]; top?: { w: number; h: number; W: number; D: number }; no3d?: boolean }
interface Row { hall: string; line?: number | null; step?: number | null; station: string; kind: Kind; lot: string; name: string; year: string; serial: string; supply: string; weight: string; note: string; f: string; ph: string[]; lots: string[] }
interface Model { f: string; hall: string; name: string; station: string; kind: Kind; refs: string[]; lines: number[]; year: string; supply: string; weight: string; note: string; ph: string[]; img?: string; qty: number }
interface Lot { f: string; lot: string; title: string; year: string; desc: string; cat: string; qty?: number; ph: string[]; sheet?: string; use: string[] }
interface Cat { name: string; group: string; lots: string[]; units: number }
interface SheetMeta { pages: number; per: number; sheets: { file: string; count: number; w: number; h: number; id?: string }[] }
interface Map2D { schematic?: boolean; floor?: { x0: number; x1: number; z0: number; z1: number }; items: [number, number, number, number, number, string?][] }
interface PortalData {
  D: { factories: Factory[]; halls: Record<string, Hall>; rows: Row[]; models: Model[]; catalog: Lot[]; cats: Record<string, Cat[]> };
  FILES: { xlsx: Record<string, string>; pdf: Record<string, { name: string; pages: number; mb: string }> };
  SHEETS: Record<string, SheetMeta>;
  MAP2D: Record<string, Map2D>;
  HOMEIMG: Record<string, string>;
}

/* ---------- constants ---------- */
const ST: Record<Kind, [string, string]> = {
  ok: ["ok", "Machine placed"], alt: ["alt", "Alternate machine"], bundled: ["bundled", "Part of a machine group"],
  suggest: ["suggest", "Suggested machine"], shared: ["shared", "Shared with another line"], na: ["na", "Not available"],
};
const SUBS: [string, string][] = [
  ["overview", "Overview"], ["layout", "Plant layout"], ["map", "2D station map"], ["flow", "Flow"], ["3d", "3D halls"],
  ["categories", "Equipment categories"], ["machines", "Machines & photos"], ["list", "Machine list"], ["brochure", "Brochure"],
];
const HERO: Record<string, string[]> = { f0: ["BOR-01", "BOR-05", "BOR-08"], f1: ["8060018", "8060005", "8060250"], f2: ["6022004", "6022010", "6022017"], f3: ["HF-1", "HF-2", "LC-1"] };
const HOME: Record<string, { img: string; ref: [string, number]; cap: string; line: string }> = {
  f0: { img: "", ref: ["BOR-01", 0], cap: "Europlacer iineo placement machine", line: "Two SMT lines (Europlacer and Assembleon), 3D AOI, X-ray counting, wave soldering, rework, component stores and a test lab." },
  f1: { img: "f1_main", ref: ["8060018", 0], cap: "Heller 1910 DCO reflow oven", line: "SMT lines, injection molding, LED module lines, IC programming, test and quality labs, robot cells and packing." },
  f2: { img: "hero_f2", ref: ["6022004", 0], cap: "Cosma side-panel forming line", line: "Panel forming, extrusion and liner thermoforming, evaporators, powder coating, cabinet and door foaming, and packing." },
  f3: { img: "f3_main", ref: ["HF-3", 0], cap: "Müller-Weingarten blanking line", line: "Press hardening lines with furnaces, blanking, 3D laser trimming, shot blasting, CMM inspection and a full tool shop." },
};
const VIEWS: { n: string; d: string; href: string; map?: string }[] = [
  { n: "Plant layout", d: "The site plan, with every hall seen from above as built in 3D", href: "#f2-layout" },
  { n: "2D station map", d: "Each hall drawn to scale, stations numbered in process order", href: "#f1-map", map: "led" },
  { n: "Flow", d: "Every line as a row of stations with the original machine photographs", href: "#f1-flow" },
  { n: "Live 3D halls", d: "Walk each hall, run the process tour and tap any machine", href: "#f1-3d" },
  { n: "Machine sheets", d: "Photographs, catalogue sheets, specifications, machine list and brochure", href: "#f1-machines" },
];
const SOURCE_NOTE =
  "Machine data and photographs come from the plants' public equipment listings. Line groupings, station assignments, equipment categories and the not-available list are an engineering assessment, not part of the listings. Availability, condition and terms are to be confirmed with each seller.";

const H3D: Record<string, string> = { bsmt: "bordon/smt3d.html" };
const HPREV: Record<string, string> = { bsmt: "bordon/img/smt3d-preview.jpg" };
const HTOP: Record<string, string> = { bsmt: "bordon/img/smt3d-top.jpg" };
const PAGE3D = (h: string, l?: number | null) => asset((H3D[h] || h + ".html") + (l ? "#L" + l : ""));
const PREV = (h: string) => asset(HPREV[h] || h + "-preview.jpg");
const TOPV = (h: string) => asset(HTOP[h] || "top/" + h + "-top.jpg");
const RENDER = (img: string) => asset("img/" + img + ".jpg");
const pad2 = (n: number | string | null | undefined) => String(n ?? "").padStart(2, "0");
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const placed = (r: Row) => r.kind !== "na" && r.kind !== "shared";

/* ---------- derived helpers built once the data has loaded ---------- */
function buildModel(data: PortalData) {
  const { D } = data;
  const F: Record<string, Factory> = Object.fromEntries(D.factories.map((f) => [f.key, f]));
  const H = D.halls;
  const lineRows = D.rows.filter((r) => r.line);
  const catBy: Record<string, Lot> = {};
  D.catalog.forEach((c) => (catBy[c.f + ":" + c.lot] = c));
  const lineName = (h: string, l: number) => (H[h].lines[l - 1] || ({} as HallLine)).name || "Line " + l;
  const fStats = (fk: string) => {
    const rs = lineRows.filter((r) => r.f === fk);
    const hs = F[fk].halls;
    const cs = D.catalog.filter((c) => c.f === fk);
    return {
      halls: hs.length, lines: hs.reduce((a, h) => a + H[h].lines.length, 0), stations: rs.length,
      placed: rs.filter(placed).length, shared: rs.filter((r) => r.kind === "shared").length, na: rs.filter((r) => r.kind === "na").length,
      lots: cs.length, units: cs.reduce((a, c) => a + (c.qty || 1), 0), photos: cs.reduce((a, c) => a + c.ph.length, 0),
      models: D.models.filter((m) => m.f === fk).length, cats: D.cats[fk].length,
    };
  };
  const heroPh = (fk: string) => HERO[fk].map((l) => catBy[fk + ":" + l]?.ph[0]).filter(Boolean) as string[];
  const lotPh = (fk: string, [l, i]: [string, number]) => { const c = catBy[fk + ":" + l]; return c ? c.ph[i] || c.ph[0] || "" : ""; };
  const has3D = (h: string) => !H[h].no3d;
  const hallPhoto = (h: string) => D.rows.find((r) => r.hall === h && r.ph && r.ph.length)?.ph[0] || "";
  return { ...data, F, H, lineRows, catBy, lineName, fStats, heroPh, lotPh, has3D, hallPhoto };
}
type PM = ReturnType<typeof buildModel>;

/* ---------- machine sheet (dialog) ---------- */
interface SheetData {
  eb: string; title: string; pill: ReactNode; rows: [string, string | number | null | undefined][];
  note?: string; naNote?: boolean; desc?: string; ph: string[]; sheet?: string | null; render?: string | null; link?: { href: string; label: string };
}

function openRowSheet(pm: PM, i: number): SheetData {
  const { D, F, H, lineName, catBy } = pm;
  const r = D.rows[i];
  const m = D.models.find((x) => x.hall === r.hall && x.name === r.name);
  const lots = r.lots || [];
  const c = catBy[r.f + ":" + lots[0]];
  return {
    eb: `${F[r.f].short_name} · ${H[r.hall].name} · ${r.line ? lineName(r.hall, r.line) + " · step " + r.step : "Support"}`,
    title: r.station,
    pill: <span className={`pill ${ST[r.kind][0]}`}>{ST[r.kind][1]}</span>,
    rows: [
      ["Machine", r.name],
      ["Lots", r.lot + (lots.length && lots.join(", ") !== r.lot ? " (lot " + lots.join(", ") + ")" : "")],
      ["Year", r.year], ["Serial", r.serial], ["Key specs", r.supply], ["Size / weight", r.weight],
    ],
    note: r.note, desc: c ? c.desc : "", ph: r.ph, sheet: c?.sheet, render: m?.img ? RENDER(m.img) : null,
    link: pm.has3D(r.hall) ? { href: PAGE3D(r.hall, r.line || undefined), label: `Open ${r.line ? "line" : "hall"} in 3D →` } : undefined,
  };
}
function openModelSheet(pm: PM, i: number): SheetData {
  const { D, F, H, lineName, catBy } = pm;
  const m = D.models[i];
  const row = D.rows.find((r) => r.hall === m.hall && r.name === m.name) || ({ lots: [] } as unknown as Row);
  const c = catBy[m.f + ":" + row.lots[0]];
  return {
    eb: `${F[m.f].short_name} · ${H[m.hall].name}`,
    title: m.name,
    pill: <span className={`pill ${ST[m.kind] ? ST[m.kind][0] : "ok"}`}>{m.qty > 1 ? m.qty + " lots" : "1 lot"}</span>,
    rows: [
      ["Station", m.station], ["Lots", m.refs.join(", ")],
      ["Lines", m.lines.length ? m.lines.map((l) => lineName(m.hall, l)).join(", ") : "Support equipment"],
      ["Year", m.year], ["Key specs", m.supply], ["Size / weight", m.weight],
    ],
    note: m.note, desc: c ? c.desc : "", ph: m.ph, sheet: c?.sheet, render: m.img ? RENDER(m.img) : null,
    link: pm.has3D(m.hall) ? { href: PAGE3D(m.hall, m.lines[0]), label: "Open in 3D →" } : undefined,
  };
}
function openLotSheet(pm: PM, i: number): SheetData {
  const c = pm.D.catalog[i];
  return {
    eb: `${pm.F[c.f].short_name} · ${c.cat}`,
    title: c.title,
    pill: c.use.length ? <span className="pill ok">In {c.use.length > 1 ? c.use.length + " lines" : "a line"}</span> : <span className="pill">Not in a line</span>,
    rows: [["Lot", c.lot], ["Category", c.cat], ["Year", c.year], ["Units", c.qty || 1], ["Photos", c.ph.length], ["Used in", c.use.join("; ")]],
    desc: c.desc, ph: c.ph, sheet: c.sheet, render: null,
  };
}

function MachineDialog({ sheet, onClose }: { sheet: SheetData | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (sheet) { setIdx(0); if (!d.open) d.showModal(); } else if (d.open) d.close();
  }, [sheet]);
  const items = useMemo(() => {
    if (!sheet) return [];
    const it: { u: string; c: string; s?: boolean; r?: boolean }[] = sheet.ph.map((u) => ({ u: photo(u), c: "Original photograph from the plant listing" }));
    if (sheet.sheet) it.push({ u: photo(sheet.sheet), c: "Catalogue sheet from the plant equipment catalogue", s: true });
    if (sheet.render) it.push({ u: sheet.render, c: "3D render from the plant model", r: true });
    return it;
  }, [sheet]);
  const cur = items[idx];
  return (
    <dialog ref={ref} aria-labelledby="d-title" onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
      {sheet && (
        <div className="sheet">
          <div className="gal">
            <img className="main" src={cur ? cur.u : undefined} alt={cur ? (cur.r ? "3D render of " : cur.s ? "Catalogue sheet of " : "Photo of ") + sheet.title : ""} />
            <div className="gthumbs">
              {items.map((it, i) => (
                <button key={i} aria-label={it.r ? "3D render" : it.s ? "Catalogue sheet" : "Photo " + (i + 1)} aria-current={i === idx} onClick={() => setIdx(i)}>
                  <img src={it.u} alt="" />
                  {it.r ? <em>3D</em> : it.s ? <em>SHEET</em> : null}
                </button>
              ))}
            </div>
            <div className="cap">{cur ? cur.c : "No photograph in the listing"}</div>
          </div>
          <div className="sb">
            <button className="close" aria-label="Close" onClick={() => ref.current?.close()}>×</button>
            <div className="eyebrow">{sheet.eb}</div>
            <h3 id="d-title">{sheet.title}</h3>
            <div className="row">{sheet.pill}</div>
            <dl>
              {sheet.rows.filter((r) => r[1] !== "" && r[1] != null).map(([a, b]) => (
                <Fragment key={a}><dt>{a}</dt><dd>{String(b)}</dd></Fragment>
              ))}
            </dl>
            {sheet.note ? <div className={"note" + (sheet.naNote ? " na" : "")}>{sheet.note}</div> : null}
            {sheet.desc ? (
              <div><div className="eyebrow" style={{ marginBottom: 6 }}>Description</div><p className="desc">{sheet.desc}</p></div>
            ) : null}
            {sheet.link ? <div className="row"><a className="btn" href={sheet.link.href}>{sheet.link.label}</a></div> : null}
          </div>
        </div>
      )}
    </dialog>
  );
}

/* ---------- downloads ---------- */
const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
function b64blob(b64: string, type: string) {
  const bin = atob(b64);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Blob([u], { type });
}
function useDownload(pm: PM) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ cls: string; text: string }>({ cls: "", text: "" });
  const run = useCallback(async (kind: "xlsx" | "pdf", fk: string) => {
    const name = kind === "xlsx" ? pm.FILES.xlsx[fk] : pm.FILES.pdf[fk].name;
    setStatus({ cls: "", text: "Preparing " + name + "…" });
    setBusy(true);
    try {
      let blob: Blob;
      if (kind === "xlsx") {
        const X = (await import("./lagerwerk/lagerwerk-xlsx")).default;
        blob = b64blob(X[fk], XLSX_MIME);
      } else {
        const res = await fetch(asset(name));
        if (!res.ok) throw new Error("fetch");
        blob = await res.blob();
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      setStatus({ cls: "ok", text: "Saved " + name + "." });
    } catch {
      setStatus({ cls: "err", text: "Could not save the file. Try again." });
    } finally {
      setBusy(false);
    }
  }, [pm]);
  return { run, busy, status };
}
function DlButton({ pm, kind, fk, label, small, children }: { pm: PM; kind: "xlsx" | "pdf"; fk: string; label: string; small?: boolean; children?: ReactNode }) {
  const { run, busy, status } = useDownload(pm);
  return (
    <>
      <div className="row">{children}<button className={"btn" + (small ? " sm" : "")} disabled={busy} onClick={() => run(kind, fk)}>{label}</button></div>
      <div className={"status " + status.cls}>{status.text}</div>
    </>
  );
}

/* ---------- brochure viewer (pages are stored 10 per sprite sheet) ---------- */
function BrochureViewer({ meta, label }: { meta: SheetMeta; label: string }) {
  const [pg, setPg] = useState(1);
  useEffect(() => setPg(1), [meta]);
  const loc = (n: number) => {
    const i = n - 1, si = Math.floor(i / meta.per), s = meta.sheets[si];
    return { src: photo(s.id ? "/_blob/" + s.id : s.file), y: `${(-100 * (i - si * meta.per)) / s.count}%` };
  };
  const cur = loc(Math.min(meta.pages, Math.max(1, pg)));
  return (
    <div className="viewer">
      <div className="thumbs" aria-label={label}>
        {Array.from({ length: meta.pages }, (_, i) => {
          const l = loc(i + 1);
          return (
            <button key={i} aria-label={"Page " + (i + 1)} aria-current={i + 1 === pg} onClick={() => setPg(i + 1)}>
              <span className="pv"><img loading="lazy" src={l.src} style={{ "--y": l.y } as CSSProperties} alt="" /></span>
              <span>{i + 1}</span>
            </button>
          );
        })}
      </div>
      <div className="stage">
        <div className="pv" role="img" aria-label={"Brochure page " + pg}><img src={cur.src} style={{ "--y": cur.y } as CSSProperties} alt="" /></div>
        <div className="pager">
          <button className="btn2" aria-label="Previous page" disabled={pg === 1} onClick={() => setPg(pg - 1)}>←</button>
          <span>{pg} / {meta.pages}</span>
          <button className="btn2" aria-label="Next page" disabled={pg === meta.pages} onClick={() => setPg(pg + 1)}>→</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- home ---------- */
function HomePage({ pm, goMap }: { pm: PM; goMap: (fk: string, h: string) => void }) {
  const { D, HOMEIMG, lotPh } = pm;
  const viewClick = (v: (typeof VIEWS)[number]) => (e: ReactMouseEvent) => { if (v.map) { e.preventDefault(); goMap("f1", v.map); } };
  return (
    <section className="page col" id="p-home">
      <header className="mhero">
        <div className="mhero-main">
          <div className="eyebrow mk"><i />Machinery analysis · four production plants</div>
          <h1>Four production plants. <span>Every machine in its line.</span></h1>
          <p className="lede">Each plant's equipment listing is mapped into halls and complete process lines, with the original photographs of every machine and the missing stations clearly marked.</p>
          <div className="mcta">
            <button className="btn lg" onClick={() => document.getElementById("h-plants")?.scrollIntoView({ behavior: "smooth", block: "start" })}>Explore the plants</button>
            <a className="btn2 lg" href="#f1-3d">Walk the 3D halls →</a>
          </div>
        </div>
        <dl className="mfacts" aria-label="At a glance">
          <div><dt>Locations</dt><dd>Bordon, United Kingdom · Slovakia · Jászberény, Hungary · Luleå, Sweden</dd></div>
          <div><dt>Industries</dt><dd>SMT &amp; electronics test · Display electronics · Domestic refrigerators · Automotive hot stamping</dd></div>
          <div><dt>Source</dt><dd>Public equipment listings, with the original photographs of each machine</dd></div>
        </dl>
      </header>

      <section className="msec" id="h-plants" aria-labelledby="mp-title">
        <div className="mbar"><h2 className="eyebrow" id="mp-title">The plants</h2></div>
        <div className="mplants">
          {D.factories.map((f, i) => {
            const h = HOME[f.key];
            const src = HOMEIMG[h.img] || lotPh(f.key, h.ref);
            return (
              <a key={f.key} className="mplant" href={"#" + f.key}>
                <span className="mimg"><img src={photo(src)} alt={`${h.cap}, ${f.name}`} loading="lazy" /><span className="mcap">{h.cap}</span></span>
                <span className="mmeta"><span className="mno">{pad2(i + 1)}</span><span className="mloc">{f.place}</span></span>
                <span className="mname">{f.name}</span>
                <span className="mdesc">{h.line}</span>
                <span className="mgo">Open plant <i aria-hidden="true">→</i></span>
              </a>
            );
          })}
        </div>
      </section>

      <section className="mviews mband" aria-labelledby="mv-title">
        <div className="mvh"><div className="eyebrow">Inside every plant</div><h2 id="mv-title">Five connected views</h2><p>The same machines, from the site plan down to a single station.</p></div>
        <nav className="mvlist" aria-label="Plant views">
          {VIEWS.map((v, i) => (
            <a key={v.n} className="mv" href={v.href} onClick={viewClick(v)}><em>{pad2(i + 1)}</em><b>{v.n}</b><span>{v.d}</span><i aria-hidden="true">→</i></a>
          ))}
        </nav>
      </section>

      <footer className="hfoot">
        <div className="hf-top">
          <div className="hf-brand"><div className="brand2"><i />Plant Machinery Portal</div><p>Four complete production plants, documented hall by hall and line by line with the original photographs of their machines.</p></div>
          <nav className="hf-col" aria-label="Plants"><b>Plants</b><span className="hf-col">
            {D.factories.map((f) => <a key={f.key} href={"#" + f.key}>{f.name}{f.key === "f0" ? ", Bordon" : ""}</a>)}
          </span></nav>
          <nav className="hf-col" aria-label="Views"><b>Views</b><span className="hf-col">
            {VIEWS.map((v) => <a key={v.n} href={v.href} onClick={viewClick(v)}>{v.n}</a>)}
          </span></nav>
        </div>
        <div className="hf-bot"><p>{SOURCE_NOTE}</p></div>
      </footer>
    </section>
  );
}

/* ---------- 2D station map (footprints from the 3D hall models, drawn to scale) ---------- */
function wrap2(s: string, max: number, lines: number) {
  const w = s.split(/\s+/); const out: string[] = []; let cur = "";
  for (const x of w) { const nx = cur ? cur + " " + x : x; if (nx.length <= max) cur = nx; else { if (cur) out.push(cur); cur = x; } }
  if (cur) out.push(cur);
  const res = out.slice(0, lines).map((l) => (l.length > max ? l.slice(0, Math.max(2, max - 1)) + "…" : l));
  if (out.length > lines) { const l = res[lines - 1]; res[lines - 1] = (l.length >= max ? l.slice(0, max - 1) : l) + "…"; }
  return res;
}
const KCLS = (r: Row | null) => (!r ? "sup" : r.kind === "na" ? "na" : r.kind === "shared" ? "shared" : !r.line ? "sup" : "ok");

function StationMap({ pm, h, onRow }: { pm: PM; h: string; onRow: (i: number) => void }) {
  const { D, H, MAP2D, lineName } = pm;
  const m = H[h], M = MAP2D[h];
  if (!M || !M.floor) return <p className="count" style={{ padding: 16 }}>No floor plan for this hall.</p>;
  const fl = M.floor;
  const ext = { x0: Math.min(...M.items.map((i) => i[1])), x1: Math.max(...M.items.map((i) => i[2])), z0: Math.min(...M.items.map((i) => i[3])), z1: Math.max(...M.items.map((i) => i[4])) };
  const cb = { x0: Math.max(fl.x0, ext.x0 - 2.5), x1: Math.min(fl.x1, ext.x1 + 2.5), z0: Math.max(fl.z0, ext.z0 - 3), z1: Math.min(fl.z1, ext.z1 + 2.5) };
  const rot = cb.z1 - cb.z0 > (cb.x1 - cb.x0) * 1.3;
  const Wm = rot ? cb.z1 - cb.z0 : cb.x1 - cb.x0, Dm = rot ? cb.x1 - cb.x0 : cb.z1 - cb.z0, HW = fl.x1 - fl.x0, HD = fl.z1 - fl.z0;
  const S = Math.max(15, Math.min(60, 1240 / Wm)), PX = 40, PT = 66, PB = 50;
  const P = (x: number, z: number): [number, number] => (rot ? [PX + (z - cb.z0) * S, PT + (cb.x1 - x) * S] : [PX + (x - cb.x0) * S, PT + (z - cb.z0) * S]);
  const VW = Math.round(PX * 2 + Wm * S), VH = Math.round(PT + Dm * S + PB);
  const fx = (v: number) => v.toFixed(1);

  const its = M.items.map(([ri, x0, x1, z0, z1, nm]) => {
    const a = P(x0, z0), c = P(x1, z1);
    const x = Math.min(a[0], c[0]) + 1.5, y = Math.min(a[1], c[1]) + 1.5, w = Math.max(6, Math.abs(c[0] - a[0]) - 3), hh = Math.max(6, Math.abs(c[1] - a[1]) - 3);
    const r = ri >= 0 ? D.rows[ri] : null;
    return { ri, r, nm: r ? r.station : nm || "", x, y, w, h: hh, cx: x + w / 2, cy: y + hh / 2, k: KCLS(r) };
  });
  type It = (typeof its)[number];

  const flA = P(fl.x0, fl.z0), flC = P(fl.x1, fl.z1);
  const ax: [number, number, number] = rot ? [fl.z0, cb.z0, cb.z1] : [fl.x0, cb.x0, cb.x1];
  const ay: [number, number, number] = rot ? [fl.x0, cb.x0, cb.x1] : [fl.z0, cb.z0, cb.z1];
  const gx: number[] = [], gy: number[] = [];
  for (let g = Math.ceil((ax[1] - ax[0]) / 5) * 5; ax[0] + g < ax[2] - 0.3; g += 5) gx.push(g);
  for (let g = Math.ceil((ay[1] - ay[0]) / 5) * 5; ay[0] + g < ay[2] - 0.3; g += 5) gy.push(g);
  const sb = PT + Dm * S + 26;

  const segHits = (p: number[], q: number[], o: It) => {
    for (let k = 1; k < 10; k++) {
      const x = p[0] + ((q[0] - p[0]) * k) / 10, y = p[1] + ((q[1] - p[1]) * k) / 10;
      if (x > o.x + 1 && x < o.x + o.w - 1 && y > o.y + 1 && y < o.y + o.h - 1) return true;
    }
    return false;
  };
  const exitPt = (b: It, dx: number, dy: number) => {
    const tx = dx ? b.w / 2 / Math.abs(dx) : 1e9, ty = dy ? b.h / 2 / Math.abs(dy) : 1e9, t = Math.min(tx, ty);
    return [b.cx + dx * t, b.cy + dy * t];
  };
  const lines: Record<number, It[]> = {};
  its.forEach((it) => { if (it.r && it.r.line) (lines[it.r.line] = lines[it.r.line] || []).push(it); });

  const flowEls: ReactNode[] = [];
  Object.entries(lines).forEach(([ln, arr]) => {
    arr.sort((a, b) => (a.r!.step || 0) - (b.r!.step || 0));
    for (let i = 0; i < arr.length - 1; i++) {
      const a = arr[i], b = arr[i + 1];
      let dx = b.cx - a.cx, dy = b.cy - a.cy;
      const L = Math.hypot(dx, dy);
      if (L < 1) continue;
      dx /= L; dy /= L;
      const p = exitPt(a, dx, dy), q = exitPt(b, -dx, -dy);
      const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
      const gap = (q[0] - p[0]) * dx + (q[1] - p[1]) * dy;
      if (gap < -2) continue;
      if (gap > 10 && its.some((o) => o !== a && o !== b && segHits(p, q, o))) continue;
      if (gap > 10) flowEls.push(<line key={`l${ln}-${i}`} className="ar" x1={fx(p[0] + dx * 2)} y1={fx(p[1] + dy * 2)} x2={fx(q[0] - dx * 7)} y2={fx(q[1] - dy * 7)} />);
      const tip = gap > 10 ? [q[0] - dx * 1.5, q[1] - dy * 1.5] : [mx + dx * 5, my + dy * 5], nx = -dy, ny = dx;
      flowEls.push(
        <path key={`h${ln}-${i}`} className="ah" d={`M${fx(tip[0])},${fx(tip[1])}L${fx(tip[0] - dx * 8 + nx * 4.5)},${fx(tip[1] - dy * 8 + ny * 4.5)}L${fx(tip[0] - dx * 8 - nx * 4.5)},${fx(tip[1] - dy * 8 - ny * 4.5)}Z`} />,
      );
    }
    const x0 = Math.min(...arr.map((a) => a.x)), y0 = Math.min(...arr.map((a) => a.y));
    const nm = lineName(h, +ln), tw = nm.length * 7 + 14, ly = Math.max(PT + 2, y0 - 21);
    const lb = (<><rect className="lnb" x={fx(x0)} y={fx(ly)} width={tw} height={17} rx={8.5} /><text className="ln" x={fx(x0 + 7)} y={fx(ly + 12.5)}>{nm}</text></>);
    flowEls.push(pm.has3D(h)
      ? <a key={`n${ln}`} href={PAGE3D(h, +ln)}><title>{`Open ${nm} in 3D`}</title>{lb}</a>
      : <g key={`n${ln}`}>{lb}</g>);
  });

  const stationEls = its.slice().sort((a, b) => b.w * b.h - a.w * a.h).map((it, idx) => {
    const r = it.r;
    const n = r && r.line ? pad2(r.step) : "S";
    const fs = Math.max(9, Math.min(13, Math.min(it.w, it.h) * 0.3)), fs2 = Math.max(8.5, Math.min(11, fs * 0.86));
    const room = it.w - 8, maxc = Math.floor(room / (fs2 * 0.6));
    const showName = it.h >= fs + fs2 + 10 && maxc >= 4;
    const nm = it.k === "na" ? (maxc >= 13 ? "NOT AVAILABLE" : "N/A") : it.nm || "";
    const nl = showName ? Math.max(1, Math.min(3, Math.floor((it.h - fs - 8) / (fs2 * 1.2)))) : 0;
    const [l1 = "", l2 = "", l3 = ""] = showName ? wrap2(nm, maxc, nl) : [];
    const ty = showName ? it.y + fs + 4 : it.cy + fs * 0.36;
    const tip = r
      ? `${r.line ? lineName(r.hall, r.line) + " · step " + r.step : "Support equipment"}: ${r.station}\n${r.kind === "na" ? "NOT AVAILABLE" : r.name + (r.lot ? " (" + r.lot + ")" : "")}`
      : it.nm || "Support equipment";
    const clk = !!r && r.kind !== "na";
    const go = () => onRow(it.ri);
    const key = (e: ReactKeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } };
    const fsS = { fontSize: fs.toFixed(1) + "px" }, fs2S = { fontSize: fs2.toFixed(1) + "px" };
    return (
      <g key={idx} className={`st ${it.k}`} {...(clk ? { "data-r": it.ri, tabIndex: 0, role: "button", "aria-label": tip.replace("\n", " — "), onClick: go, onKeyDown: key } : {})}>
        <title>{tip}</title>
        <rect x={fx(it.x)} y={fx(it.y)} width={fx(it.w)} height={fx(it.h)} rx={3} />
        <text className="sn" x={fx(showName ? it.x + 5 : it.cx)} y={fx(ty)} textAnchor={showName ? undefined : "middle"} style={fsS}>{n}</text>
        {showName && <text className="sx" x={fx(it.x + 5)} y={fx(ty + fs2 + 3)} style={fs2S}>{l1}</text>}
        {showName && l2 && <text className="sx" x={fx(it.x + 5)} y={fx(ty + 2 * fs2 + 5)} style={fs2S}>{l2}</text>}
        {showName && l3 && <text className="sx" x={fx(it.x + 5)} y={fx(ty + 3 * fs2 + 7)} style={fs2S}>{l3}</text>}
      </g>
    );
  });

  return (
    <svg className="m2" width={VW} height={VH} viewBox={`0 0 ${VW} ${VH}`} role="img" aria-label={`2D station map of ${m.name}`}>
      <defs>
        <pattern id="hatch2d" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect className="hp1" width="7" height="7" /><line className="hp2" x1="0" y1="0" x2="0" y2="7" />
        </pattern>
      </defs>
      <text className="t2" x={PX} y={28}>{m.name}</text>
      <text className="dm" x={PX} y={48}>{`${M.schematic ? "Schematic layout in process order (no 3D model of this area)" : `Hall ${HW.toFixed(1)} m × ${HD.toFixed(1)} m · drawn to scale from the 3D model`} · grid 5 m${rot ? " · turned 90° to fit the page" : ""}`}</text>
      <svg x={PX} y={PT} width={fx(Wm * S)} height={fx(Dm * S)} overflow="hidden">
        <rect className="fl" x={fx(Math.min(flA[0], flC[0]) - PX)} y={fx(Math.min(flA[1], flC[1]) - PT)} width={fx(Math.abs(flC[0] - flA[0]))} height={fx(Math.abs(flC[1] - flA[1]))} rx={2} />
      </svg>
      {gx.map((g) => { const x = PX + (ax[0] + g - ax[1]) * S; return (
        <Fragment key={"gx" + g}><line className="gd" x1={fx(x)} y1={PT} x2={fx(x)} y2={fx(PT + Dm * S)} /><text className="gl" x={fx(x)} y={PT - 5} textAnchor="middle">{g} m</text></Fragment>
      ); })}
      {gy.map((g) => { const y = rot ? PT + (ay[2] - (ay[0] + g)) * S : PT + (ay[0] + g - ay[1]) * S; return (
        <Fragment key={"gy" + g}><line className="gd" x1={PX} y1={fx(y)} x2={fx(PX + Wm * S)} y2={fx(y)} /><text className="gl" x={PX - 5} y={fx(y + 3)} textAnchor="end">{g}</text></Fragment>
      ); })}
      <line className="sc" x1={PX} y1={fx(sb)} x2={fx(PX + 10 * S)} y2={fx(sb)} />
      <line className="sc" x1={PX} y1={fx(sb - 5)} x2={PX} y2={fx(sb + 5)} />
      <line className="sc" x1={fx(PX + 5 * S)} y1={fx(sb - 4)} x2={fx(PX + 5 * S)} y2={fx(sb + 4)} />
      <line className="sc" x1={fx(PX + 10 * S)} y1={fx(sb - 5)} x2={fx(PX + 10 * S)} y2={fx(sb + 5)} />
      <text className="dm" x={fx(PX + 10 * S + 8)} y={fx(sb + 4)}>10 m</text>
      {stationEls}
      {flowEls}
    </svg>
  );
}

/* ---------- flow tile ---------- */
function Tile({ r, i, support, onRow }: { r: Row; i: number; support?: boolean; onRow: (i: number) => void }) {
  const stepLabel = support ? "SUPPORT" : "STEP " + pad2(r.step);
  if (r.kind === "na")
    return (
      <div className="tile na"><div className="nai">NOT AVAILABLE</div>
        <div className="tb"><span className="n">{stepLabel}</span><span className="t">{r.station}</span><span className="m">No machine in the listing</span></div>
      </div>
    );
  const lot = r.lot || "";
  return (
    <button className={"tile " + (r.kind === "shared" ? "shared" : "")} onClick={() => onRow(i)}>
      {r.ph[0] ? <img className="ti" src={photo(r.ph[0])} alt="" loading="lazy" /> : <span className="ti" />}
      <span className="tb">
        <span className="n">{stepLabel}</span><span className="t">{r.station}</span><span className="m">{r.name}</span>
        <span className="l">{r.kind === "shared" ? "SHARED · " : ""}{lot.split(/[,+]/)[0]}{/[,+]/.test(lot) ? " +" : ""}</span>
      </span>
    </button>
  );
}

/* ---------- plant page ---------- */
interface PlantProps {
  pm: PM; fk: string; sub: string;
  mapHall: string | null; setMapHall: (h: string) => void;
  flowHall: string | null; setFlowHall: (h: string) => void;
  onSheet: (s: SheetData) => void;
}
function PlantPage({ pm, fk, sub, mapHall, setMapHall, flowHall, setFlowHall, onSheet }: PlantProps) {
  const { D, F, H, FILES, SHEETS, lineRows, catBy, lineName, fStats, heroPh, has3D, hallPhoto } = pm;
  const f = F[fk];
  const s = useMemo(() => fStats(fk), [fStats, fk]);
  const mh = mapHall && f.halls.includes(mapHall) ? mapHall : f.halls[0];
  const fh = flowHall && f.halls.includes(flowHall) ? flowHall : f.halls[0];
  const openRow = (i: number) => onSheet(openRowSheet(pm, i));
  const openModel = (i: number) => onSheet(openModelSheet(pm, i));
  const openLot = (i: number) => onSheet(openLotSheet(pm, i));
  const nav = (k: string, id?: string) => {
    window.location.hash = fk + "-" + k;
    if (id) setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };

  // machines
  const [mQ, setMQ] = useState("");
  const [mHall, setMHall] = useState("");
  const [shown, setShown] = useState(36);
  const machines = useMemo(() => {
    const q = mQ.trim().toLowerCase();
    return D.models.map((m, i) => [m, i] as const).filter(([m]) =>
      m.f === fk && (!mHall || m.hall === mHall) && (!q || (m.name + " " + m.station + " " + m.refs.join(" ") + " " + H[m.hall].name).toLowerCase().includes(q)));
  }, [D.models, H, fk, mHall, mQ]);

  // categories
  const [curCat, setCurCat] = useState<number | null>(null);
  const cs = D.cats[fk];
  const catLots = D.catalog.filter((c) => c.f === fk);
  const groups = [...new Set(cs.map((c) => c.group))];

  // machine list
  const [listType, setListType] = useState<"st" | "lots">("st");
  const [lHall, setLHall] = useState("");
  const [lKind, setLKind] = useState("");
  const [lQ, setLQ] = useState("");
  const listRows = useMemo(() => {
    const q = lQ.trim().toLowerCase();
    return D.rows.map((r, i) => [r, i] as const).filter(([r]) =>
      r.f === fk && (!lHall || r.hall === lHall) && (!lKind || (lKind === "placed" ? placed(r) : r.kind === lKind)) &&
      (!q || (r.station + " " + r.name + " " + r.lot + " " + r.supply).toLowerCase().includes(q)));
  }, [D.rows, fk, lHall, lKind, lQ]);
  const listLots = useMemo(() => {
    const q = lQ.trim().toLowerCase();
    const out = D.catalog.map((c, i) => [c, i] as const).filter(([c]) =>
      c.f === fk && (!lHall || D.rows.some((r) => r.hall === lHall && r.lots.includes(c.lot))) &&
      (!q || (c.lot + " " + c.title + " " + c.cat + " " + c.desc).toLowerCase().includes(q)));
    out.sort((a, b) => (a[0].cat === b[0].cat ? 0 : cs.findIndex((x) => x.name === a[0].cat) - cs.findIndex((x) => x.name === b[0].cat)));
    return out;
  }, [D.catalog, D.rows, cs, fk, lHall, lQ]);

  const hallOptions = f.halls.map((h) => <option key={h} value={h}>{H[h].name}</option>);
  const xf = FILES.xlsx[fk], bf = FILES.pdf[fk];

  const hallCard = (h: string, mode: "ov" | "3d") => {
    const m = H[h];
    const rs = lineRows.filter((r) => r.hall === h);
    const na = rs.filter((r) => r.kind === "na").length;
    return (
      <article key={h} className="card hc">
        <a className="shot" href={has3D(h) ? PAGE3D(h) : `#${fk}-flow`} onClick={has3D(h) ? undefined : () => setFlowHall(h)}>
          {has3D(h) ? <img src={PREV(h)} alt={`3D view of ${m.name}`} loading="lazy" /> : <img src={photo(hallPhoto(h))} alt={m.name} loading="lazy" />}
          <span className="tag">{m.lines.length} line{m.lines.length > 1 ? "s" : ""} · {rs.length} stations</span>
          {na ? <span className="tag r">{na} not available</span> : null}
        </a>
        <div className="hb">
          <h3>{m.name}</h3>
          <p>{mode === "3d" ? m.desc : m.short}</p>
          <div className="row">
            {has3D(h) && <a className="btn" href={PAGE3D(h)}>Open in 3D →</a>}
            {mode === "ov" && (
              <>
                <button className="btn2" onClick={() => { setFlowHall(h); nav("flow", "s-flow"); }}>Flow</button>
                <button className="btn2" onClick={() => { setMapHall(h); nav("map", "s-map"); }}>2D map</button>
                <button className="btn2" onClick={() => { setMHall(h); setShown(36); nav("machines"); }}>Machines</button>
              </>
            )}
          </div>
        </div>
      </article>
    );
  };

  const M = pm.MAP2D[mh];
  const unplaced = useMemo(() => {
    if (!M || !M.floor) return [];
    const placedIdx = new Set(M.items.map((i) => i[0]));
    return D.rows.map((r, i) => [r, i] as const).filter(([r, i]) => r.hall === mh && !placedIdx.has(i));
  }, [D.rows, M, mh]);

  const flowHallData = H[fh];
  const flowSupport = D.rows.map((r, i) => [r, i] as const).filter(([r]) => r.hall === fh && !r.line);
  const selCat = curCat !== null ? cs[curCat] : null;

  return (
    <section className="page col" id="p-plant">
      <div className="fhead">
        <div>
          <div className="eyebrow">{f.tag} · {f.place}</div>
          <h1>{f.name}</h1>
          <p className="lede">{f.desc}</p>
          <div className="kpis" style={{ marginTop: 16 }}>
            {([[s.halls, "Halls"], [s.lines, "Lines & areas"], [s.stations, "Stations"], [s.placed, "Machines placed"], [s.lots, "Catalogue lots"], [s.units, "Units"], [s.photos, "Original photos"], [s.na, "Not available", "miss"]] as [number, string, string?][]).map(([b, t, c]) => (
              <div key={t} className={"kpi " + (c || "")}><b>{b}</b><span>{t}</span></div>
            ))}
          </div>
        </div>
        <div className="fmos">{heroPh(fk).map((u) => <img key={u} src={photo(u)} alt="" loading="lazy" />)}</div>
      </div>

      <nav className="subtabs" aria-label="Plant sections">
        {SUBS.map(([k, t]) => <a key={k} href={"#" + fk + (k === "overview" ? "" : "-" + k)} aria-current={k === sub ? "true" : "false"}>{t}</a>)}
      </nav>

      {sub === "overview" && (
        <div className="sub col" id="s-overview">
          <div className="sechead"><h2>Halls and departments</h2><p className="lede">{`${f.source}. ${s.halls} halls with ${s.lines} lines and areas; ${s.placed} stations have a listed machine and ${s.na} are not available.`}</p></div>
          <div className="halls">{f.halls.map((h) => hallCard(h, "ov"))}</div>
          <div className="sechead" style={{ marginTop: 8 }}><h2>Production lines</h2><p className="lede">Every line of the plant. Open a line in 3D to see it built station by station, follow its flow with the original machine photos, or find it on the 2D station map.</p></div>
          <div className="card ltable">
            {f.halls.map((h) => (
              <Fragment key={h}>
                <div className="lhall"><span>{H[h].name}</span>{has3D(h) && <a className="btn2 sm" href={PAGE3D(h)}>Hall in 3D</a>}</div>
                {H[h].lines.map((l, i) => {
                  const rs = lineRows.filter((r) => r.hall === h && r.line === i + 1);
                  const na = rs.filter((r) => r.kind === "na").length;
                  return (
                    <div key={i} className="lrow">
                      <div><b>{l.name}</b></div>
                      <div className="s">{l.sub || ""}</div>
                      <div className="st">{rs.length} stations{na ? <> · <em>{na} n/a</em></> : null}</div>
                      <div className="row">
                        {has3D(h) && <a className="btn sm" href={PAGE3D(h, i + 1)}>Open line in 3D</a>}
                        <button className="btn2 sm" onClick={() => { setFlowHall(h); nav("flow", "s-flow"); }}>Flow</button>
                        <button className="btn2 sm" onClick={() => { setMapHall(h); nav("map", "s-map"); }}>2D map</button>
                      </div>
                    </div>
                  );
                })}
              </Fragment>
            ))}
          </div>
        </div>
      )}

      {sub === "layout" && (
        <div className="sub col" id="s-layout">
          <div className="sechead"><h2>Plant layout</h2><p className="lede">Site plan of the plant: every hall is shown as a top-down view of its 3D model, with its lines listed underneath. Tap a hall or a line to open it in 3D; the 2D station map and the flow tabs show each hall station by station.</p></div>
          <div className="site">
            <div className="sl"><span>{f.name} · {f.place} · site plan from the 3D models (not to scale)</span><span>Goods in ← → Dispatch</span></div>
            <div className="sgrid">
              {f.halls.map((h) => {
                const m = H[h]; const t = m.top;
                if (!has3D(h)) return (
                  <div key={h} className="hall2">
                    <div className="hh"><b>{m.name}</b><a href={`#${fk}-map`} onClick={() => setMapHall(h)}>2D MAP ↗</a></div>
                    <div className="nt">
                      {lineRows.filter((r) => r.hall === h).map((r, i) => (
                        <span key={i} className={r.kind === "na" ? "na" : ""}><i className={"k " + (r.kind === "na" ? "na" : r.kind === "shared" ? "sh" : "ok")} />{r.station} · {r.kind === "na" ? "NOT AVAILABLE" : r.name}</span>
                      ))}
                    </div>
                    <div className="ll">{m.lines.map((l, i) => <span key={i}>{l.name}</span>)}</div>
                  </div>
                );
                return (
                  <div key={h} className="hall2">
                    <div className="hh"><b>{m.name}</b><a href={PAGE3D(h)}>OPEN 3D ↗</a></div>
                    <a className="tv" href={PAGE3D(h)} aria-label={`Plan view of ${m.name}`}>
                      <img src={TOPV(h)} alt={`Plan view of ${m.name}`} loading="lazy" />
                      {t?.W ? <span className="dim">≈ {t.W} × {t.D} m</span> : null}
                    </a>
                    <div className="ll">
                      {m.lines.map((l, i) => {
                        const na = lineRows.filter((r) => r.hall === h && r.line === i + 1 && r.kind === "na").length;
                        return <a key={i} href={PAGE3D(h, i + 1)} className={na ? "na" : ""} title={`Open ${l.name} in 3D`}>{l.name}{na ? ` · ${na} n/a` : ""}</a>;
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="aisle">MAIN AISLE · GOODS IN ← → DISPATCH</div>
          </div>
        </div>
      )}

      {sub === "map" && (
        <div className="sub col" id="s-map">
          <div className="sechead"><h2>2D station map</h2><p className="lede">Floor plan of each hall drawn to scale from its 3D model: every station sits where its machine stands, numbered in process order, with arrows showing the flow along each line. Tap a station for the machine sheet with its photos.</p></div>
          <div className="chips" role="group" aria-label="Hall">
            {f.halls.map((h) => <button key={h} className="chip" aria-pressed={h === mh} onClick={() => setMapHall(h)}>{H[h].name}</button>)}
          </div>
          <div className="mapbar">
            <div className="legend"><span><i className="pl" />Machine placed</span><span><i className="sh" />Shared with another line</span><span><i className="na" />Not available</span><span><i className="sp" />Support equipment</span><span><i className="fw" />Flow direction</span></div>
            {has3D(mh) && <a className="btn2 sm" href={PAGE3D(mh)}>Open {H[mh].name} in 3D →</a>}
          </div>
          <p className="count maphint">Scroll sideways to see the whole hall.</p>
          <div className="map2d"><StationMap pm={pm} h={mh} onRow={openRow} /></div>
          {unplaced.length > 0 && (
            <div className="unplaced">
              <span>Not drawn on the floor:</span>
              {unplaced.map(([r, i]) => <button key={i} onClick={() => openRow(i)}>{r.station}{r.name ? " · " + r.name.slice(0, 40) : ""}</button>)}
            </div>
          )}
        </div>
      )}

      {sub === "flow" && (
        <div className="sub col" id="s-flow">
          <div className="sechead"><h2>Flow</h2><p className="lede">Each line as a row of stations in process order, with the original photograph of the machine at every step. Tap a station for the machine sheet with all its photos, or open the line in 3D.</p></div>
          <div className="chips" role="group" aria-label="Hall">
            {f.halls.map((h) => <button key={h} className="chip" aria-pressed={h === fh} onClick={() => setFlowHall(h)}>{H[h].name}</button>)}
          </div>
          <div className="lines">
            {flowHallData.lines.map((l, li) => {
              const rs = D.rows.map((r, i) => [r, i] as const).filter(([r]) => r.hall === fh && r.line === li + 1).sort((a, b) => (a[0].step || 0) - (b[0].step || 0));
              const na = rs.filter(([r]) => r.kind === "na").length;
              return (
                <article key={li} className="card line">
                  <div className="lhead">
                    <b>{l.name}</b><span className="s">{l.sub || ""}</span>
                    {na ? <span className="c">{na} not available</span> : null}
                    {has3D(fh) && <a className="btn2 sm" href={PAGE3D(fh, li + 1)}>Open line in 3D →</a>}
                  </div>
                  <div className="flow">
                    {rs.map(([r, i], k) => (
                      <Fragment key={i}><Tile r={r} i={i} onRow={openRow} />{k < rs.length - 1 && <span className="arrow" aria-hidden="true">→</span>}</Fragment>
                    ))}
                  </div>
                </article>
              );
            })}
            {flowSupport.length > 0 && (
              <article className="card line">
                <div className="lhead"><b>Support equipment</b><span className="s">shared by the hall</span></div>
                <div className="flow">
                  {flowSupport.map(([r, i], k) => (
                    <Fragment key={i}>{k > 0 && <span className="arrow" />}<Tile r={r} i={i} support onRow={openRow} /></Fragment>
                  ))}
                </div>
              </article>
            )}
            {has3D(fh) && <div className="row"><a className="btn" href={PAGE3D(fh)}>Open {flowHallData.name} in 3D →</a></div>}
          </div>
        </div>
      )}

      {sub === "3d" && (
        <div className="sub col" id="s-3d">
          <div className="sechead"><h2>3D halls</h2><p className="lede">Each hall opens as a live 3D floor with its lines set up station by station. Drag to orbit, tap any machine for its details and original photo, and run the process tour for a line. Red bays mark stations that are not available.</p></div>
          <div className="halls">{f.halls.filter(has3D).map((h) => hallCard(h, "3d"))}</div>
          {f.halls.some((h) => !has3D(h)) && <p className="count">{f.halls.filter((h) => !has3D(h)).map((h) => H[h].name).join(", ")}: no 3D model yet; see the 2D station map and the flow view.</p>}
        </div>
      )}

      {sub === "categories" && (
        <div className="sub col" id="s-categories">
          <div className="sechead"><h2>Equipment categories</h2><p className="lede">
            {fk === "f1"
              ? "Category-wise machinery summary of the plant catalogue: the 10 SMT / PCB equipment categories list every lot with its catalogue sheet and photographs; the other plant equipment follows in 9 further categories."
              : "Every lot of the plant grouped by equipment category. Tap a category to list its lots with photographs."}
          </p></div>
          <div className="kpis">
            {([[cs.length, "Categories"], [catLots.length, "Lots"], [catLots.reduce((a, c) => a + (c.qty || 1), 0), "Units"], [catLots.filter((c) => c.sheet).length, "Catalogue sheets"]] as [number, string][]).map(([b, t]) => (
              <div key={t} className="kpi"><b>{b}</b><span>{t}</span></div>
            ))}
          </div>
          <div>
            {groups.map((g) => (
              <div key={g} className="col" style={{ gap: 10 }}>
                <div className="cgroup">{g}</div>
                <div className="cats">
                  {cs.map((c, i) => [c, i] as const).filter(([c]) => c.group === g).map(([c, i]) => {
                    const ph = c.lots.map((l) => catBy[fk + ":" + l]).filter((x) => x && x.ph[0]).slice(0, 3).map((x) => x.ph[0]);
                    return (
                      <button key={i} className="cc" aria-pressed={i === curCat} onClick={() => { setCurCat(i); setTimeout(() => document.getElementById("cat-sel-head")?.scrollIntoView({ behavior: "smooth", block: "start" }), 30); }}>
                        <div className="strip">{ph.map((u) => <img key={u} src={photo(u)} alt="" loading="lazy" />)}</div>
                        <div className="cb"><b>{c.name}</b><span>{plural(c.lots.length, "lot")} · {plural(c.units, "unit")}</span></div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          {selCat && (
            <>
              <div className="sechead" id="cat-sel-head"><h2>{selCat.name}</h2><p className="lede">{selCat.lots.length} lots · {selCat.units} units · {selCat.group}</p></div>
              <div className="catlist">
                {selCat.lots.map((l) => {
                  const x = catBy[fk + ":" + l];
                  if (!x) return null;
                  const i = D.catalog.indexOf(x);
                  const q = x.qty || 1;
                  return (
                    <button key={l} className="lot" onClick={() => openLot(i)}>
                      {x.ph[0] ? <img src={photo(x.ph[0])} alt="" loading="lazy" /> : <span />}
                      <span className="lb"><b>{x.title}</b><span>{x.desc}</span><span className="u">{x.lot}{x.year ? " · " + x.year : ""}{x.use.length ? " · " + x.use.join("; ") : ""}</span></span>
                      <span className="q">{plural(q, "unit")}<br />{plural(x.ph.length, "photo")}{x.sheet ? <><br />+ sheet</> : null}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {sub === "machines" && (
        <div className="sub col" id="s-machines">
          <div className="sechead"><h2>Machines and photos</h2><p className="lede">Every machine model in this plant with its original listing photographs. Tap a card for all photos, the 3D render, specifications, lots and the lines it serves.</p></div>
          <div className="filters">
            <input type="search" placeholder="Search machine, maker, model or lot" aria-label="Search machines" value={mQ} onChange={(e) => { setMQ(e.target.value); setShown(36); }} />
            <select aria-label="Hall" value={mHall} onChange={(e) => { setMHall(e.target.value); setShown(36); }}><option value="">All halls</option>{hallOptions}</select>
            <span className="count">{machines.length} machine models</span>
          </div>
          <div className="grid">
            {machines.length ? machines.slice(0, shown).map(([m, i]) => (
              <button key={i} className="mc" onClick={() => openModel(i)}>
                <div className="im">
                  {m.ph[0] ? <img src={photo(m.ph[0])} alt={`Photo of ${m.name}`} loading="lazy" /> : m.img ? <img src={RENDER(m.img)} alt={`3D render of ${m.name}`} loading="lazy" /> : null}
                  <span className="lt">{(m.refs[0] || "").split(" ")[0]}</span>
                  <span className="np">{plural(m.ph.length, "photo")}{m.img ? " · 3D" : ""}</span>
                </div>
                <div className="b">
                  <div className="t">{m.name}</div>
                  <div className="s">{H[m.hall].name} · {m.station}{m.year ? " · " + m.year : ""}</div>
                  <div className="f">
                    <span className={`pill ${ST[m.kind] ? ST[m.kind][0] : "ok"}`}>{m.qty > 1 ? m.qty + " lots" : "1 lot"}</span>
                    {m.lines.length ? <span className="pill">{m.lines.length > 1 ? m.lines.length + " lines" : "Line " + m.lines[0]}</span> : <span className="pill">Support</span>}
                  </div>
                </div>
              </button>
            )) : <p className="count">No machines match these filters.</p>}
          </div>
          {machines.length > shown && <div className="more"><button className="btn2" onClick={() => setShown(shown + 36)}>Show more machines</button></div>}
        </div>
      )}

      {sub === "list" && (
        <div className="sub col" id="s-list">
          <div className="card dl">
            <div className="fi"><div className="fileicon">XLSX</div><div><b>{xf}</b><span>7 sheets: Summary (live counts per line), Plant, Stations, Machine models, Categories, Not available, Lot index</span></div></div>
            <DlButton pm={pm} kind="xlsx" fk={fk} label="Download Excel" />
          </div>
          <div className="sechead"><h2>Machine list</h2><p className="lede">Every station of every line with the machine placed or NOT AVAILABLE, and the full lot list of the plant. The Excel workbook holds the same data with live summary counts.</p></div>
          <div className="filters">
            <div className="chips" role="group" aria-label="List type">
              <button className="chip" aria-pressed={listType === "st"} onClick={() => setListType("st")}>Stations by line</button>
              <button className="chip" aria-pressed={listType === "lots"} onClick={() => setListType("lots")}>All lots by category</button>
            </div>
            <select aria-label="Hall" value={lHall} onChange={(e) => setLHall(e.target.value)}><option value="">All halls</option>{hallOptions}</select>
            {listType === "st" && (
              <select aria-label="Status" value={lKind} onChange={(e) => setLKind(e.target.value)}>
                <option value="">All statuses</option><option value="placed">Machine placed</option><option value="shared">Shared</option><option value="na">Not available</option>
              </select>
            )}
            <input type="search" placeholder="Search" aria-label="Search list" value={lQ} onChange={(e) => setLQ(e.target.value)} />
            <span className="count">{listType === "st" ? listRows.length + " rows" : listLots.length + " lots"}</span>
          </div>
          <div className="tbl">
            <table>
              {listType === "st" ? (
                <>
                  <thead><tr><th>Hall</th><th>Line</th><th>#</th><th>Station</th><th>Status</th><th>Lots</th><th>Machine</th><th>Year</th><th>Key specs</th></tr></thead>
                  <tbody>
                    {listRows.map(([r, i]) => (
                      <tr key={i} className={r.kind === "na" ? "na" : "clk"} onClick={r.kind === "na" ? undefined : () => openRow(i)}>
                        <td>{H[r.hall].name}</td>
                        <td>{r.line ? lineName(r.hall, r.line) : "Support"}</td>
                        <td className="mono">{r.step ?? ""}</td>
                        <td><b>{r.station}</b></td>
                        <td><span className={`pill ${ST[r.kind][0]}`}>{ST[r.kind][1]}</span></td>
                        <td className="mono">{r.lot}</td>
                        <td>{r.kind === "na" ? <b style={{ color: "var(--miss)" }}>NOT AVAILABLE</b> : r.name}</td>
                        <td className="mono">{r.year}</td>
                        <td>{[r.supply, r.weight].filter(Boolean).join(" · ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </>
              ) : (
                <>
                  <thead><tr><th>Category</th><th>Lot</th><th>Machine / item</th><th>Year</th><th>Units</th><th>Photos</th><th>Used in</th></tr></thead>
                  <tbody>
                    {listLots.map(([c, i]) => (
                      <tr key={i} className="clk" onClick={() => openLot(i)}>
                        <td>{c.cat}</td><td className="mono">{c.lot}</td><td><b>{c.title}</b></td><td className="mono">{c.year}</td>
                        <td className="mono">{c.qty || 1}</td><td className="mono">{c.ph.length}</td>
                        <td>{c.use.length ? c.use.join("; ") : <span style={{ color: "var(--muted)" }}>Not in a line</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </>
              )}
            </table>
          </div>
        </div>
      )}

      {sub === "brochure" && (
        <div className="sub col" id="s-brochure">
          <div className="card dl">
            <div className="fi"><div className="fileicon p">PDF</div><div><b>{bf.name}</b><span>{bf.pages} pages · A4 landscape · {bf.mb} MB</span></div></div>
            <DlButton pm={pm} kind="pdf" fk={fk} label="Download PDF" />
          </div>
          <p className="count">The complete brochure and Excel workbook for the Slovakia, Jászberény and Luleå plants are under <a href="#downloads">all downloads</a>.</p>
          <BrochureViewer meta={SHEETS[fk]} label="Brochure pages" />
        </div>
      )}
    </section>
  );
}

/* ---------- downloads page ---------- */
function DownloadsPage({ pm }: { pm: PM }) {
  const { D, FILES, SHEETS } = pm;
  return (
    <section className="page col" id="p-downloads">
      <div className="sechead"><div className="eyebrow">Downloads</div><h1>Machine lists and brochures</h1><p className="lede">One Excel machine list and one PDF brochure for each of the four plants, and a complete brochure and workbook covering the Slovakia, Jászberény and Luleå plants. Each Excel file has the stations of every line with live summary counts, the machine models, the equipment categories, the not-available stations and the full lot index.</p></div>
      <div className="dlgrid">
        {D.factories.map((f) => (
          <div key={f.key} className="card dlc">
            <div className="eyebrow">{f.name}</div>
            <div className="fi"><div className="fileicon">XLSX</div><div><b>{FILES.xlsx[f.key]}</b><span>Machine list · 7 sheets with live summary counts</span></div></div>
            <DlButton pm={pm} kind="xlsx" fk={f.key} label="Download Excel" small><a className="btn2 sm" href={`#${f.key}-list`}>View list</a></DlButton>
            <div className="fi"><div className="fileicon p">PDF</div><div><b>{FILES.pdf[f.key].name}</b><span>Brochure · {FILES.pdf[f.key].pages} pages · {FILES.pdf[f.key].mb} MB</span></div></div>
            <DlButton pm={pm} kind="pdf" fk={f.key} label="Download PDF" small><a className="btn2 sm" href={`#${f.key}-brochure`}>View brochure</a></DlButton>
          </div>
        ))}
        <div className="card dlc">
          <div className="eyebrow">Slovakia, Jászberény and Luleå plants</div>
          <div className="fi"><div className="fileicon">XLSX</div><div><b>{FILES.xlsx.all}</b><span>Complete machine list · all plants in one workbook</span></div></div>
          <DlButton pm={pm} kind="xlsx" fk="all" label="Download Excel" small />
          <div className="fi"><div className="fileicon p">PDF</div><div><b>{FILES.pdf.all.name}</b><span>Complete brochure · {FILES.pdf.all.pages} pages · {FILES.pdf.all.mb} MB</span></div></div>
          <DlButton pm={pm} kind="pdf" fk="all" label="Download PDF" small />
        </div>
      </div>
      <div className="sechead" style={{ marginTop: 8 }}><h2>Complete brochure</h2><p className="lede">The Slovakia, Jászberény and Luleå plants in one document: plant overviews, plant layouts, every production line with its 3D view and machines, the equipment catalogue with photographs, and the not-available list.</p></div>
      <div className="card dl">
        <div className="fi"><div className="fileicon p">PDF</div><div><b>All_Plants_Brochure.pdf</b><span>{FILES.pdf.all.pages} pages · A4 landscape · {FILES.pdf.all.mb} MB</span></div></div>
        <DlButton pm={pm} kind="pdf" fk="all" label="Download complete brochure" />
      </div>
      <BrochureViewer meta={SHEETS.all} label="Complete brochure pages" />
    </section>
  );
}

/* ---------- routing (hash based: #home, #f1, #f1-map, #downloads …) ---------- */
function parseRoute(hash: string) {
  const h = (hash || "#home").slice(1);
  const m = h.match(/^(f[0-3])(?:-(layout|map|flow|3d|categories|machines|list|brochure))?$/);
  if (m) return { page: "plant" as const, fk: m[1], sub: m[2] || "overview", explicitSub: !!m[2] };
  if (h === "downloads") return { page: "downloads" as const, fk: null, sub: "overview", explicitSub: false };
  return { page: "home" as const, fk: null, sub: "overview", explicitSub: false };
}

const Lagerwerk = () => {
  const [pm, setPm] = useState<PM | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [hash, setHash] = useState(() => (typeof window !== "undefined" ? window.location.hash : ""));
  const [mapHall, setMapHall] = useState<string | null>(null);
  const [flowHall, setFlowHall] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetData | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const lastPage = useRef<string | null>(null);

  // load the portal data (kept out of the main bundle)
  useEffect(() => {
    let alive = true;
    import("./lagerwerk/lagerwerk-data.json")
      .then((mod) => { if (alive) setPm(buildModel((mod.default ?? mod) as unknown as PortalData)); })
      .catch(() => alive && setLoadErr(true));
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const on = () => setHash(window.location.hash);
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  const route = parseRoute(hash);
  const pageKey = route.page === "plant" ? route.fk! : route.page;

  // scroll to the top on page change (same rules as the original portal)
  useEffect(() => {
    const newPage = pageKey !== lastPage.current;
    lastPage.current = pageKey;
    if (route.page !== "plant" || !route.explicitSub || newPage) window.scrollTo(0, 0);
  }, [hash]); // eslint-disable-line react-hooks/exhaustive-deps

  // retry photos that fail to load (busy image server or network hiccup)
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const tries = new WeakMap<HTMLImageElement, number>();
    const onErr = (e: Event) => {
      const im = e.target as HTMLImageElement;
      if (!im || im.tagName !== "IMG") return;
      const src = im.getAttribute("src");
      if (!src || /^(data|blob):/.test(src)) return;
      const n = (tries.get(im) || 0) + 1;
      if (n > 4) return;
      tries.set(im, n);
      setTimeout(() => {
        if (im.getAttribute("src") !== src) return;
        fetch(src, { cache: "reload" })
          .then((r) => { if (!r.ok) throw 0; return r.blob(); })
          .then((b) => { if (im.getAttribute("src") === src) im.src = URL.createObjectURL(b); })
          .catch(() => { if (im.getAttribute("src") === src) { im.removeAttribute("src"); im.src = src; } });
      }, 700 * n * n);
    };
    root.addEventListener("error", onErr, true);
    return () => root.removeEventListener("error", onErr, true);
  }, [pm]);

  const goMap = (fk: string, h: string) => { setMapHall(h); window.location.hash = fk + "-map"; };
  const isHome = route.page === "home";

  return (
    <div ref={rootRef} className={"lwp" + (isHome ? " is-home" : "")}>
      <Helmet>
        <title>Lagerwerk Plant Machinery Portal | IndustriVerse</title>
        <meta name="description" content="Plant machinery portal for four production plants: SMT and electronics test in Bordon, display electronics in Slovakia, refrigerators in Jászberény and hot stamping in Luleå. Halls, lines, 2D station maps, 3D halls and machine records with original photographs." />
        <meta name="keywords" content="Lagerwerk, plant machinery portal, production plants, machinery listings, used manufacturing equipment, SMT lines, refrigerator plant, press hardening, industrial plant layouts" />
        <meta property="og:title" content="Lagerwerk Plant Machinery Portal" />
        <meta property="og:description" content="Four production plants, every machine in its line: halls, process lines, stations and machine records with the original photographs." />
        <meta property="og:type" content="website" />
        <meta property="og:url" content="https://industriverse.in/lagerwerkfullpkant" />
        <meta name="twitter:card" content="summary" />
        <link rel="canonical" href="https://industriverse.in/lagerwerkfullpkant" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@500;600&family=IBM+Plex+Sans+Condensed:wght@600;700&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </Helmet>

      <nav className="nav" aria-label="Site">
        <div className="navin">
          <a className="brand" href="#home"><i /><span>Plant Machinery Portal</span></a>
          <div className="tabs">
            <a href="#home" aria-current={isHome ? "page" : undefined}>Home</a>
            {pm?.D.factories.map((f) => (
              <a key={f.key} href={"#" + f.key} aria-current={route.fk === f.key ? "page" : undefined}>{f.short_name}</a>
            ))}
          </div>
        </div>
      </nav>

      <main className="wrap">
        {!pm ? (
          <p className="count" style={{ padding: "40px 0" }}>{loadErr ? "The plant data could not be loaded. Refresh the page to try again." : "Loading plant data…"}</p>
        ) : route.page === "plant" ? (
          <PlantPage key={route.fk!} pm={pm} fk={route.fk!} sub={route.sub} mapHall={mapHall} setMapHall={setMapHall} flowHall={flowHall} setFlowHall={setFlowHall} onSheet={setSheet} />
        ) : route.page === "downloads" ? (
          <DownloadsPage pm={pm} />
        ) : (
          <HomePage pm={pm} goMap={goMap} />
        )}
        {!isHome && <p className="foot">{SOURCE_NOTE}</p>}
      </main>

      <MachineDialog sheet={sheet} onClose={() => setSheet(null)} />
    </div>
  );
};

export default Lagerwerk;
