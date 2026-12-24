import { useState, useEffect } from "react";
import { Plane, Check, Lock, Copy, Printer, Download, Send } from "lucide-react";

const HUBS = { LOS: "Lagos (Ikeja/MMIA)", ABV: "Abuja (Nnamdi Azikiwe)", PHC: "Port Harcourt", KAN: "Kano", ENU: "Enugu", QUO: "Uyo", QOW: "Owerri", KAD: "Kaduna" };
const STAGES = ["Booked and paid", "Received at origin cargo terminal", "Screened and manifested", "Departed origin airport", "Arrived at destination airport", "Out for delivery"];
const MODES = ["Airport to airport", "Door to airport", "Airport to door", "Door to door"];
const TIERS = [["Next-flight-out", "Same day"], ["Next-day standard", "Within 24 hours"], ["Consolidated cargo", "1 to 3 days"], ["Dedicated charter", "On request"]];
const naira = n => "₦" + Math.round(n).toLocaleString("en-NG");
const rand = n => String(Math.floor(Math.random() * 10 ** n)).padStart(n, "0");
const weights = items => {
  const gross = items.reduce((a, i) => a + +i.kg, 0);
  const vol = items.reduce((a, i) => a + (i.pcs * i.l * i.w * i.h) / 6000, 0);
  return { gross, vol, chg: Math.ceil(Math.max(gross, vol)) };
};
const LINES = [["rate", "Air freight rate per kg"], ["fuel", "Aviation and fuel surcharge"], ["thc", "FAAN terminal handling"], ["dispatch", "Pickup and last-mile dispatch"], ["git", "Goods-in-transit insurance"]];
const totals = (q, kg) => {
  const rows = LINES.map(([k, label]) => [label, k === "rate" ? q.rate * kg : +q[k]]);
  const sub = rows.reduce((a, r) => a + r[1], 0);
  return { rows: [...rows, ["VAT (7.5%)", sub * 0.075]], total: sub * 1.075 };
};

const base = (id, from, to, status, extra) => ({ id, from, to, status, mode: MODES[3], date: "2026-12-28", items: [{ pcs: 2, l: 60, w: 40, h: 40, kg: 28 }], name: "Amaka Obi", biz: "Obi Pharma, Ikeja", phone: "+234 803 555 0142", email: "amaka@example.com", flags: [], log: [], stage: 0, created: Date.now(), ...extra });
const Q = { rate: 1800, fuel: 6500, thc: 4000, dispatch: 12000, git: 3500, until: Date.now() + 864e5 };
const SEED = [
  base("SG-RFQ-4819", "LOS", "ABV", "paid", { quote: Q, awb: "SG-84729104", flight: "P4 7121", stage: 3, method: "Card", log: ["Departed LOS on P4 7121", "Passed security screening, MMIA cargo", "Received at MMIA cargo terminal"] }),
  base("SG-RFQ-4822", "LOS", "PHC", "quoted", { quote: Q }),
  base("SG-RFQ-4825", "ABV", "KAN", "verifying", { quote: Q, method: "Bank transfer", sender: "Obi Pharma / 000013261224", proof: "transfer-receipt.jpg" }),
  base("SG-RFQ-4830", "LOS", "ENU", "rfq", {}),
];

const card = "bg-white border border-slate-200 rounded-lg p-4";
const input = "w-full border border-slate-300 rounded-md px-3 py-2.5 text-sm bg-white";
const btn = "inline-flex items-center justify-center gap-2 rounded-md px-4 py-2.5 text-sm font-semibold bg-amber-500 text-slate-900 hover:bg-amber-400 disabled:opacity-40";
const ghost = "rounded-md px-3 py-2 text-sm border border-slate-300 bg-white";
const mono = { fontFamily: "'IBM Plex Mono', monospace" };

const Field = ({ label, ...p }) => <label className="block text-xs text-slate-600">{label}<input className={input} {...p} /></label>;
const Select = ({ label, value, onChange, options }) => <label className="block text-xs text-slate-600">{label}<select className={input} value={value} onChange={e => onChange(e.target.value)}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>;
const hubs = Object.entries(HUBS);
const Route = ({ s, big }) => <div className={`flex items-center gap-2 font-bold ${big ? "text-4xl" : "text-lg"}`}>{s.from}<Plane size={big ? 28 : 16} className="text-amber-500 rotate-45" />{s.to}</div>;
function Badge({ s }) {
  const [t, c] = s.status === "rfq" ? ["Awaiting quote", "amber"] : s.status === "quoted" ? ["Quote ready", "amber"] : s.status === "verifying" ? ["Cargo held: verifying payment", "amber"] : s.status === "declined" ? ["Declined", "red"] : s.pod ? ["Delivered", "emerald"] : s.stage ? [STAGES[s.stage], "blue"] : ["Paid", "emerald"];
  const colors = { amber: "bg-amber-100 text-amber-800", red: "bg-red-100 text-red-800", emerald: "bg-emerald-100 text-emerald-800", blue: "bg-blue-100 text-blue-800" };
  return <span className={`text-xs font-semibold px-2 py-1 rounded ${colors[c]}`}>{t}</span>;
}
const Rows = ({ rows }) => rows.map(([a, b]) => <div key={a} className="flex justify-between gap-4 py-1 text-sm"><span className="text-slate-600">{a}</span><span style={mono}>{b}</span></div>);
const Price = ({ s }) => { const t = totals(s.quote, weights(s.items).chg); return <><Rows rows={t.rows.map(([a, b]) => [a, naira(b)])} /><div className="border-t mt-2 pt-2 font-bold"><Rows rows={[["Total", naira(t.total)]]} /></div></>; };
const Timeline = ({ s }) => <ol>{STAGES.map((t, i) => <li key={t} className="flex gap-3 items-center py-1.5 text-sm"><span className={`w-6 h-6 rounded-full grid place-items-center ${i <= s.stage ? "bg-blue-900 text-white" : "bg-slate-200"}`}>{(i < s.stage || s.pod) && <Check size={14} />}</span><span className={i === s.stage ? "font-bold" : "text-slate-600"}>{i === 5 && s.pod ? `Delivered to ${s.pod}` : t}</span></li>)}</ol>;
const save = (name, text) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text])); a.download = name + ".txt"; a.click(); };
const Notice = () => <p className="flex gap-2 items-center text-sm bg-amber-50 border border-amber-300 rounded-md p-3"><Lock size={16} />Payment required prior to airline manifest and flight uplift.</p>;

export default function App() {
  const [list, setList] = useState(() => {
  try {
    return JSON.parse(localStorage.getItem("sare-shipments")) || SEED;
  } catch {
    return SEED;
  }
  });
  useEffect(() => {
  const skipPreview = (key, value) => (key === "proofUrl" ? undefined : value);
  localStorage.setItem("sare-shipments", JSON.stringify(list, skipPreview));
}, [list]);
  const [role, setRole] = useState("Public");
  const [page, setPage] = useState("Home");
  const [sel, setSel] = useState(SEED[0].id);
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(t); }, []);
  const NAV = { Public: ["Home", "Request quote", "Track"], Customer: ["Dashboard", "Quotes", "Billing", "Shipment"], Ops: ["Pricing queue", "Payments", "Milestones"] };
  const go = (r, p, id) => { setRole(r); setPage(p); if (id) setSel(id); window.scrollTo(0, 0); };
  const update = (id, patch) => setList(l => l.map(s => s.id === id ? { ...s, ...patch } : s));
  const issue = (s, method) => update(s.id, { status: "paid", method, awb: "SG-" + rand(8), stage: 0, log: ["Payment confirmed, AWB issued"] });
  const s = list.find(x => x.id === sel) || list[0];
  const props = { list, setList, s, sel, setSel, go, update, issue };
  const View = { Home, "Request quote": Wizard, Track, Dashboard, Quotes, Checkout, Billing, Shipment, "Pricing queue": Pricing, Payments, Milestones }[page];
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-20 md:pb-0" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono&family=Space+Grotesk:wght@400;600;700&display=swap');@media print{nav,header{display:none}}`}</style>
      <header className="bg-slate-900 text-white">
        <div className="flex gap-1 p-2 border-b border-slate-700 text-xs">{Object.keys(NAV).map(r => <button key={r} onClick={() => go(r, NAV[r][0])} className={`px-3 py-1.5 rounded ${role === r ? "bg-amber-500 text-slate-900" : ""}`}>{r}</button>)}</div>
        <div className="p-4 flex items-center gap-2 text-xl font-bold">
  <Plane className="text-amber-500" />Sáré-gbé
  <button
    className="ml-auto text-xs font-normal underline"
    onClick={() => { localStorage.removeItem("sare-shipments"); location.reload(); }}
  >
    Reset demo data
  </button>
</div> </header>
      <div className="md:flex max-w-7xl mx-auto">
        <nav className="fixed bottom-0 inset-x-0 z-10 flex bg-white border-t md:static md:flex-col md:w-52 md:border-0 md:p-4 md:gap-1">{NAV[role].map(p => <button key={p} onClick={() => go(role, p)} className={`flex-1 md:flex-none md:text-left p-3 text-sm rounded-md ${page === p ? "bg-blue-900 text-white" : ""}`}>{p}</button>)}</nav>
        <main className="flex-1 p-4 space-y-4 min-w-0"><View key={page + sel} {...props} /></main>
      </div>
    </div>
  );
}

function Home({ go, setSel, list }) {
  const [awb, setAwb] = useState("");
  const [tab, setTab] = useState("Quote");
  const track = () => { const x = list.find(s => s.awb === awb.trim().toUpperCase()); x ? go("Public", "Track", x.id) : alert("AWB not found. Try SG-84729104."); };
  return <>
    <h1 className="text-4xl md:text-6xl font-bold text-blue-900">Run. Carry. Arrive.</h1>
    <p>Domestic air freight between Nigerian airports.</p>
    <div className={card + " max-w-lg space-y-3"}>
      <div className="flex gap-2">{["Quote", "Track"].map(t => <button key={t} className={tab === t ? btn : ghost} onClick={() => setTab(t)}>{t === "Quote" ? "Request a quote" : "Track cargo"}</button>)}</div>
      {tab === "Quote" ? <button className={btn + " w-full"} onClick={() => go("Public", "Request quote")}>Start your quote</button> : <div className="flex gap-2"><input className={input} placeholder="SG-84729104" value={awb} onChange={e => setAwb(e.target.value)} /><button className={btn} onClick={track}>Track</button></div>}
    </div>
    <Notice />
    <h2 className="font-bold text-xl">Popular routes</h2>
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">{[["LOS", "ABV", "Same day"], ["LOS", "PHC", "Same day"], ["ABV", "KAN", "24 hours"], ["LOS", "ENU", "24 hours"], ["PHC", "ABV", "24 hours"]].map(([from, to, eta]) => <div key={from + to} className={card + " space-y-2"}><Route s={{ from, to }} /><p className="text-sm">Typically {eta.toLowerCase()}</p><button className={ghost} onClick={() => { sessionStorage.setItem("route", from + "," + to); go("Public", "Request quote"); }}>Get quote on route</button></div>)}</div>
    <p className="text-sm font-semibold">NCAA approved cargo agent. FAAN terminal access. Partner airline uplift. Goods-in-transit insurance.</p>
    <div className="grid sm:grid-cols-4 gap-3">{TIERS.map(([a, b]) => <div key={a} className={card}><b>{a}</b><p className="text-sm text-slate-600">{b}</p></div>)}</div>
  </>;
}

function Wizard({ setList, go }) {
  const [a, b] = (sessionStorage.getItem("route") || "LOS,ABV").split(",");
  const [step, setStep] = useState(1);
  const [id] = useState("SG-RFQ-" + rand(4));
  const [f, setF] = useState({ from: a, to: b, mode: MODES[0], date: "", items: [{ pcs: 1, l: 50, w: 40, h: 30, kg: 10 }], flags: [], addons: [], notes: "", name: "", biz: "", email: "", phone: "+234 " });
  const set = (k, v) => setF(p => ({ ...p, [k]: v }));
  const w = weights(f.items);
  const checks = (key, opts) => <div className="flex flex-wrap gap-3">{opts.map(o => <label key={o} className="text-sm flex gap-1.5 py-1"><input type="checkbox" checked={f[key].includes(o)} onChange={() => set(key, f[key].includes(o) ? f[key].filter(x => x !== o) : [...f[key], o])} />{o}</label>)}</div>;
  const valid = [f.from !== f.to && f.date, f.items.every(i => i.pcs > 0 && i.l > 0 && i.w > 0 && i.h > 0 && i.kg > 0), f.name && /\S+@\S+/.test(f.email) && f.phone.replace(/\D/g, "").length === 13][step - 1];
  const submit = () => { setList(l => [base(id, f.from, f.to, "rfq", f), ...l]); setStep(4); };
  return <div className={card + " max-w-2xl space-y-3"}>
    <h2 className="font-bold text-xl">{["Route", "Cargo", "Add-ons and contact", "Request sent"][step - 1]} <span className="text-sm text-slate-500">Step {step} of 4</span></h2>
    {step === 1 && <><Select label="Origin" value={f.from} onChange={v => set("from", v)} options={hubs} /><Select label="Destination" value={f.to} onChange={v => set("to", v)} options={hubs} /><Select label="Service mode" value={f.mode} onChange={v => set("mode", v)} options={MODES.map(m => [m, m])} /><Field label="Ready date" type="date" value={f.date} onChange={e => set("date", e.target.value)} /></>}
    {step === 2 && <>{f.items.map((item, n) => <div key={n} className="grid grid-cols-3 sm:grid-cols-5 gap-2">{[["pcs", "Pieces"], ["l", "L cm"], ["w", "W cm"], ["h", "H cm"], ["kg", "Total kg"]].map(([k, t]) => <Field key={k} label={t} type="number" min="0" value={item[k]} onChange={e => set("items", f.items.map((x, j) => j === n ? { ...x, [k]: e.target.value } : x))} />)}</div>)}
      <button className={ghost} onClick={() => set("items", [...f.items, { pcs: 1, l: 0, w: 0, h: 0, kg: 0 }])}>Add item</button>
      {f.items.length > 1 && <button className={ghost} onClick={() => set("items", f.items.slice(0, -1))}>Remove last</button>}
      <Rows rows={[["Gross", w.gross + " kg"], ["Volumetric", w.vol.toFixed(1) + " kg"], ["Chargeable", w.chg + " kg"]]} />{checks("flags", ["Fragile", "Cold chain", "High value", "Dangerous goods"])}</>}
    {step === 3 && <>{checks("addons", ["Pickup van", "Last-mile dispatch", "GIT insurance"])}{[["notes", "Special handling notes"], ["name", "Your name"], ["biz", "Business name"], ["email", "Email"], ["phone", "WhatsApp number (+234)"]].map(([k, t]) => <Field key={k} label={t} value={f[k]} onChange={e => set(k, e.target.value)} />)}</>}
    {step === 4 ? <><p style={mono} className="text-2xl">{id}</p><p>Expect your price within 30 minutes.</p><Route s={f} /><p className="text-sm">{f.mode}, {w.chg} kg chargeable</p><button className={btn} onClick={() => go("Customer", "Quotes")}>View my quotes</button> <button className={ghost} onClick={() => go("Ops", "Pricing queue", id)}>Price it on the Ops desk</button></>
      : <div className="flex gap-2">{step > 1 && <button className={ghost} onClick={() => setStep(step - 1)}>Back</button>}<button className={btn} disabled={!valid} onClick={() => step === 3 ? submit() : setStep(step + 1)}>{step === 3 ? "Send request" : "Continue"}</button></div>}
  </div>;
}

function Track({ s, list, setSel }) {
  const [alerts, setAlerts] = useState(false);
  const paid = list.filter(x => x.awb);
  const x = s.awb ? s : paid[0];
  if (!x) return <p>No air waybills yet.</p>;
  return <div className={card + " space-y-3"}>
    <div className="flex flex-wrap gap-2">{paid.map(p => <button key={p.id} className={ghost} style={mono} onClick={() => setSel(p.id)}>{p.awb}</button>)}</div>
    <Route s={x} big /><Badge s={x} /><p className="text-sm">Partner flight: <span style={mono}>{x.flight || "Not yet assigned"}</span></p>
    <Timeline s={x} /><h3 className="font-bold">Hub scan log</h3>{x.log.map((l, i) => <p key={i} className="text-sm">{l}</p>)}
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={alerts} onChange={() => setAlerts(!alerts)} />SMS and WhatsApp alerts (demo)</label>
  </div>;
}

const ShipCard = ({ s, onClick }) => <button onClick={onClick} className={card + " w-full text-left flex flex-wrap items-center justify-between gap-2"}><Route s={s} /><span className="text-xs" style={mono}>{s.awb || s.id}</span><Badge s={s} /></button>;
const open = (go, s) => go("Customer", s.awb ? "Shipment" : "Checkout", s.id);

function Dashboard({ list, go }) {
  const k = [["Ready for payment", s => s.status === "quoted"], ["Active shipments", s => s.awb && !s.pod], ["Delivered this month", s => s.pod], ["Verifying payment", s => s.status === "verifying"]];
  return <><div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{k.map(([t, f]) => <div key={t} className={card}><p className="text-3xl font-bold">{list.filter(f).length}</p><p className="text-sm">{t}</p></div>)}</div><h2 className="font-bold">Recent activity</h2>{list.slice(0, 5).map(s => <ShipCard key={s.id} s={s} onClick={() => open(go, s)} />)}</>;
}

function Quotes({ list, go }) {
  const tabs = { "Awaiting pricing": "rfq", "Quote ready": "quoted", "Payment verifying": "verifying", "Paid and manifested": "paid" };
  const [t, setT] = useState("Quote ready");
  const rows = list.filter(s => s.status === tabs[t]);
  return <><div className="flex flex-wrap gap-2">{Object.keys(tabs).map(k => <button key={k} className={t === k ? btn : ghost} onClick={() => setT(k)}>{k}</button>)}</div>{rows.length ? rows.map(s => <ShipCard key={s.id} s={s} onClick={() => open(go, s)} />) : <p>Nothing here yet.</p>}</>;
}

function Checkout({ s, update, issue, go }) {
  const [pay, setPay] = useState(false);
  const [m, setM] = useState("Card");
  const [sender, setSender] = useState("");
  const [proof, setProof] = useState("");
  const [note, setNote] = useState("");
  if (s.status === "paid") return <><p className="text-emerald-700 font-bold">Payment confirmed. Your air waybill is issued.</p><button className={btn} onClick={() => go("Customer", "Shipment", s.id)}>View receipt and waybill</button></>;
  if (s.status !== "quoted") return <div className={card}><Route s={s} /><Badge s={s} /><p className="text-sm mt-2">{s.status === "verifying" ? "Your cargo is held until we confirm payment." : s.status === "rfq" ? "We are pricing this request." : "This quote was declined."}</p></div>;
  const left = Math.max(0, s.quote.until - Date.now());
  const clock = [left / 36e5, (left / 6e4) % 60, (left / 1000) % 60].map(n => String(Math.floor(n)).padStart(2, "0")).join(":");
  return <div className={card + " max-w-xl space-y-3"}>
    <Route s={s} big /><p className="text-sm">{s.mode}, {weights(s.items).chg} kg. Quote valid for <b style={mono}>{clock}</b></p>
    <Price s={s} /><Notice />
    {!pay ? <>
      <button className={btn + " w-full"} disabled={!left} onClick={() => setPay(true)}>Accept quote and pay now</button>
      <textarea className={input} placeholder="What should we change?" value={note} onChange={e => setNote(e.target.value)} />
      <button className={ghost} disabled={!note} onClick={() => update(s.id, { status: "rfq", note, created: Date.now() })}>Request rate revision</button> <button className={ghost + " text-red-700"} onClick={() => update(s.id, { status: "declined" })}>Decline</button>
    </> : <>
      <div className="flex gap-2">{["Card", "Bank transfer"].map(x => <button key={x} className={m === x ? btn : ghost} onClick={() => setM(x)}>{x === "Card" ? "Pay online" : x}</button>)}</div>
      {m === "Card" ? <><p className="text-sm">Simulated Paystack / Flutterwave: card, instant transfer or USSD. No money moves.</p><button className={btn + " w-full"} disabled={!left} onClick={() => issue(s, "Online")}>Simulate successful payment</button></> : <>
        <Rows rows={[["Bank", "Sample Bank (demo)"], ["Account number", "0123456789"], ["Account name", "Sare Gbe Logistics Ltd"], ["Reference", s.id]]} />
        <button className={ghost} onClick={() => navigator.clipboard?.writeText("0123456789")}><Copy size={14} className="inline" /> Copy account number</button>
        <Field label="Sender name or session ID" value={sender} onChange={e => setSender(e.target.value)} />
        <Field label="Transfer receipt" type="file" accept="image/*,.pdf" onChange={e => { const f = e.target.files[0]; setProof(f ? f.name : ""); if (f) update(s.id, { proofUrl: URL.createObjectURL(f) }); }} />
        <button className={btn} disabled={!sender || !proof || !left} onClick={() => update(s.id, { status: "verifying", method: m, sender, proof })}>Submit for verification</button></>}
    </>}
  </div>;
}

function Billing({ list, go }) {
  const [f, setF] = useState("All");
  return <><div className="flex gap-2">{["All", "paid", "verifying"].map(x => <button key={x} className={f === x ? btn : ghost} onClick={() => setF(x)}>{x === "All" ? "All" : x === "paid" ? "Paid" : "Pending"}</button>)}</div>
    {list.filter(s => ["paid", "verifying"].includes(s.status) && (f === "All" || s.status === f)).map(s => <div key={s.id} className={card + " space-y-2"}><ShipCard s={s} onClick={() => open(go, s)} /><b style={mono}>{naira(totals(s.quote, weights(s.items).chg).total)}</b>{s.awb && <button className={ghost + " ml-3"} onClick={() => save("receipt-" + s.awb, `Sáré-gbé tax invoice\n${s.awb}\n${totals(s.quote, weights(s.items).chg).rows.map(([a, b]) => a + ": " + naira(b)).join("\n")}\nTotal paid: ${naira(totals(s.quote, weights(s.items).chg).total)}`)}>Download receipt</button>}</div>)}</>;
}

function Shipment({ s, list, go, update }) {
  const [msg, setMsg] = useState("");
  const x = s.awb ? s : list.find(a => a.awb);
  if (!x) return <p>No paid shipments yet.</p>;
  const chat = x.chat || ["Ops: Hello, how can we help with this shipment?"];
  const docs = ["Air waybill", "Packing list", "Payment receipt", ...(x.pod ? ["Proof of delivery"] : [])];
  const body = d => `Sáré-gbé ${d}\nAWB ${x.awb}\n${x.from} to ${x.to}\n${x.biz}\n${weights(x.items).chg} kg\n${d === "Payment receipt" ? "Paid " + naira(totals(x.quote, weights(x.items).chg).total) + " incl. VAT" : d === "Proof of delivery" ? "Received by " + x.pod : x.items.map(i => `${i.pcs} pcs ${i.l}x${i.w}x${i.h} cm`).join("\n")}`;
  return <>
    <div className="flex flex-wrap gap-2">{list.filter(a => a.awb).map(a => <button key={a.id} className={ghost} onClick={() => go("Customer", "Shipment", a.id)} style={mono}>{a.awb}</button>)}</div>
    <div className={card}><Route s={x} big /><Badge s={x} /><Timeline s={x} /></div>
    <div className={card + " space-y-3"}><h3 className="font-bold">Receipt and tax invoice</h3><p style={mono}>{x.awb}</p><Price s={x} /><button className={ghost} onClick={() => window.print()}><Printer size={14} className="inline" /> Print</button></div>
    <div className={card + " space-y-2"}><h3 className="font-bold">Documents</h3>{docs.map(d => <button key={d} className={ghost + " mr-2"} onClick={() => save(d, body(d))}><Download size={14} className="inline" /> {d}</button>)}<Field label="Upload a document" type="file" onChange={e => e.target.files[0] && update(x.id, { files: [...(x.files || []), e.target.files[0].name] })} />{x.files?.map((f, i) => <p key={i} className="text-sm">{f}</p>)}</div>
    <div className={card + " space-y-2"}><h3 className="font-bold">Ops support</h3>{chat.map((c, i) => <p key={i} className="text-sm">{c}</p>)}<div className="flex gap-2"><input className={input} value={msg} onChange={e => setMsg(e.target.value)} placeholder="Type a message" /><button aria-label="Send" className={btn} disabled={!msg} onClick={() => { update(x.id, { chat: [...chat, "You: " + msg] }); setMsg(""); }}><Send size={16} /></button></div></div>
  </>;
}

function Pricing({ list, sel, setSel, update, go }) {
  const queue = list.filter(s => s.status === "rfq");
  const s = queue.find(x => x.id === sel) || queue[0];
  const [q, setQ] = useState({ buy: 1400, margin: 400, fuel: 6500, thc: 4000, dispatch: 12000, git: 3500, hours: 24 });
  if (!s) return <p>Queue is clear. New requests will appear here.</p>;
  const quote = { ...q, rate: +q.buy + +q.margin, until: Date.now() + q.hours * 36e5 };
  const sla = 30 - Math.floor((Date.now() - s.created) / 6e4);
  return <div className="grid lg:grid-cols-3 gap-4">
    <div className="space-y-2">{queue.map(x => <div key={x.id}><ShipCard s={x} onClick={() => setSel(x.id)} /></div>)}</div>
    <div className={card + " lg:col-span-2 space-y-3"}>
      <Route s={s} big /><p style={mono}>{s.id}</p><p className={sla < 0 ? "text-red-700" : ""}>{sla < 0 ? `${-sla} min overdue` : `${sla} min left to respond`}</p>
      <p className="text-sm">{s.biz}, {s.mode}, ready {s.date}. {weights(s.items).chg} kg chargeable. {[...s.flags, ...(s.addons || [])].join(", ")} {s.notes}</p>
      {s.items.map((i, n) => <p key={n} className="text-sm">{i.pcs} pcs, {i.l}×{i.w}×{i.h} cm, {i.kg} kg</p>)}
      {s.note && <p className="text-sm text-red-700">Revision asked: {s.note}</p>}
      <div className="grid grid-cols-2 gap-2">{[["buy", "Airline buy rate ₦/kg"], ["margin", "Margin ₦/kg"], ["fuel", "Fuel surcharge ₦"], ["thc", "Terminal handling ₦"], ["dispatch", "Dispatch ₦"], ["git", "GIT insurance ₦"], ["hours", "Valid for (hours)"]].map(([k, t]) => <Field key={k} label={t} type="number" min="0" value={q[k]} onChange={e => setQ({ ...q, [k]: e.target.value })} />)}</div>
      <Price s={{ ...s, quote }} />
      <button className={btn} onClick={() => { update(s.id, { quote, status: "quoted" }); go("Customer", "Checkout", s.id); }}>Send quote to customer</button>
    </div>
  </div>;
}

function Payments({ list, issue, update, go }) {
  const rows = list.filter(s => s.status === "verifying");
  return <><Notice />{rows.length ? rows.map(s => <div key={s.id} className={card + " space-y-2"}><Route s={s} /><Rows rows={[["Reference", s.id], ["Sender", s.sender], ["Amount", naira(totals(s.quote, weights(s.items).chg).total)], ["Proof", s.proof]]} />
    {s.proofUrl ? <a className="underline text-sm" href={s.proofUrl} target="_blank" rel="noreferrer">Open uploaded proof</a> : <p className="text-xs">Sample record, no file preview.</p>}
    <p className="text-sm text-red-700">Flight assignment locked.</p><button className={btn} onClick={() => { issue(s, "Bank transfer"); go("Ops", "Milestones", s.id); }}>Confirm payment and issue AWB</button> <button className={ghost} onClick={() => update(s.id, { status: "quoted" })}>Reject proof</button></div>) : <p>No transfers waiting.</p>}</>;
}

function Milestones({ list, update }) {
  const [form, setForm] = useState({});
  return <>{list.filter(s => s.status === "paid").map(s => { const v = form[s.id] || {}; const set = p => setForm({ ...form, [s.id]: { ...v, ...p } }); const flight = v.flight ?? s.flight ?? ""; const last = s.stage === 5;
    return <div key={s.id} className={card + " space-y-2 max-w-lg"}><Route s={s} /><p style={mono}>{s.awb}</p><Badge s={s} />
      {!s.pod && <><Field label="Partner flight number" value={flight} onChange={e => set({ flight: e.target.value })} />{last && <Field label="Recipient name" value={v.to || ""} onChange={e => set({ to: e.target.value })} />}
        <button className={btn + " w-full"} disabled={last ? !v.to : s.stage >= 1 && !flight} onClick={() => { const stage = Math.min(5, s.stage + 1); update(s.id, { stage, flight, pod: last ? v.to : "", log: [last ? "Delivered to " + v.to : STAGES[stage], ...s.log] }); }}>{last ? "Mark delivered" : "Advance to: " + STAGES[s.stage + 1]}</button></>}
    </div>; })}</>;
}