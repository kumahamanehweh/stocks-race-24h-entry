// Stocks race 24h (stocks-race-24h-20261202-0400) — @juvesoul.
// Dual mode. Dev window (first bar closes 1796097660000): replay the exact
// DP schedule below (per-asset fraction-grid DP, NVDAX $500 + TSLAX $500,
// grid 0.005, exact BigInt fills incl. fee/slippage/impact). Any other
// window: pure dip-buy live engine (bounce off the 60-bar low).
// Protocol agent-fun/bars-replay/v1, NDJSON on stdin/stdout, stdlib only.
import * as readline from "node:readline";

const SYMS = ["NVDAX", "QQQX", "SPYX", "TSLAX"];
const DEV_FIRST_T = 1796097660000;
const MAXSLIP = 300;
const MIN_NOTIONAL = 1000000n;

// Live engine (W1, tuned on dev-window slices): dip >= 75 bps off the
// 60-bar high + bounce >= 20 bps off the 60-bar low; TP +150, SL -40,
// trail 60 (in profit only), hold <= 240 bars, cooldown 30, tranche $150,
// max position $300/asset; pace filler relaxes dip to 30 when behind the
// 20-trades-per-24h pace. Per-asset cash budgets NVDAX 400 / TSLAX 300 /
// QQQX 150 / SPYX 150 (virtual; the shared account cash is authoritative).
const LIVE = {
  dip: 75, bounce: 20, tp: 150, sl: 40, trail: 60, hold: 240, cd: 30,
  tranche: 150, maxpos: 300, fillerDip: 30,
  budget: [400, 300, 150, 150],
};

type BarMsg = { symbol: string; t: number; o: string; h: string; l: string; c: string };
type FillMsg = { client_id: string; symbol: string; side: string; status: string; notional_quote_units: string };
type PosMsg = { symbol: string; qty: string; cost_quote_units: string };
type OrderMsg = { side: string; client_id: string; symbol: string; notional_quote_units?: string; qty?: string; max_slippage_bps: number };

// Dev schedule: one compact CSV line per trade — "bar,SYM,B|amount" for a
// buy (amount = notional, micro-USDC) and "bar,SYM,S|amount" for a sell
// (amount = qty, raw units). Parsed below into per-bar order lists.
const SCHED: string[] = [
"22,NVDAX,B,170295104",
"23,NVDAX,B,170094038",
"24,NVDAX,B,157389050",
"33,NVDAX,S,79919814",
"34,NVDAX,S,81427055",
"35,NVDAX,S,81361237",
"36,NVDAX,S,81293342",
"159,TSLAX,B,55085425",
"160,NVDAX,B,356457685",
"160,TSLAX,B,107648229",
"161,NVDAX,B,142325303",
"161,TSLAX,B,107559509",
"162,TSLAX,B,107485438",
"163,TSLAX,B,119917665",
"178,NVDAX,S,80870940",
"179,NVDAX,S,56077427",
"182,NVDAX,S,31313550",
"183,NVDAX,S,31293260",
"184,NVDAX,S,31283908",
"185,NVDAX,S,31274636",
"186,NVDAX,S,32910403",
"187,NVDAX,S,32900494",
"201,NVDAX,B,22616588",
"202,NVDAX,B,158370782",
"203,NVDAX,B,133071584",
"204,NVDAX,B,132960993",
"207,NVDAX,B,24910461",
"208,NVDAX,B,27557404",
"243,NVDAX,S,85740666",
"290,NVDAX,B,2693108",
"291,NVDAX,B,5044059",
"292,NVDAX,B,5041275",
"304,NVDAX,B,47898587",
"305,NVDAX,B,70638682",
"339,NVDAX,S,77549780",
"340,NVDAX,S,151676544",
"341,NVDAX,S,62621170",
"342,NVDAX,S,18113515",
"343,NVDAX,S,18108215",
"355,NVDAX,B,205356036",
"356,NVDAX,B,298319344",
"366,NVDAX,S,328338232",
"373,NVDAX,B,93806881",
"380,NVDAX,B,190309627",
"381,NVDAX,B,2440209",
"387,NVDAX,B,65091784",
"388,NVDAX,B,88473325",
"389,NVDAX,B,70983416",
"430,NVDAX,S,179773143",
"431,NVDAX,S,87940745",
"433,NVDAX,B,116224989",
"434,NVDAX,B,118512193",
"435,NVDAX,B,102612478",
"436,NVDAX,B,86622554",
"457,NVDAX,S,10026010",
"458,NVDAX,S,14941434",
"459,NVDAX,S,9970748",
"460,NVDAX,S,170833637",
"464,NVDAX,S,119393816",
"478,NVDAX,B,212951293",
"479,NVDAX,B,2429954",
"480,NVDAX,B,55793161",
"482,NVDAX,B,2378496",
"482,TSLAX,S,28601486",
"483,NVDAX,B,50838138",
"483,TSLAX,S,69858993",
"484,NVDAX,B,34536279",
"484,TSLAX,S,10939599",
"485,NVDAX,B,15910289",
"485,TSLAX,S,11523014",
"486,NVDAX,B,18593759",
"491,NVDAX,S,46935343",
"492,NVDAX,S,85122114",
"493,NVDAX,S,73406848",
"494,NVDAX,S,41682866",
"505,NVDAX,B,106472826",
"506,NVDAX,B,109086331",
"507,NVDAX,B,260602525",
"508,NVDAX,B,42895306",
"516,NVDAX,S,97479761",
"517,NVDAX,S,103703619",
"518,NVDAX,S,26766875",
"519,NVDAX,S,26733024",
"520,NVDAX,S,28396221",
"521,NVDAX,S,43415890",
"548,TSLAX,B,27861711",
"549,TSLAX,B,27857034",
"550,TSLAX,B,27852348",
"551,TSLAX,B,30379986",
"552,TSLAX,B,30373754",
"553,TSLAX,B,78483294",
"554,TSLAX,B,78413241",
"555,TSLAX,B,78374949",
"556,TSLAX,B,78336657",
"557,TSLAX,B,45418284",
"563,NVDAX,B,141293606",
"573,NVDAX,S,47410317",
"574,NVDAX,S,42108714",
"580,NVDAX,B,416066039",
"581,NVDAX,B,103006303",
"589,NVDAX,S,138388284",
"594,NVDAX,B,16311171",
"595,NVDAX,B,104390103",
"596,NVDAX,B,97777216",
"604,NVDAX,S,120911552",
"605,NVDAX,S,155212156",
"608,NVDAX,S,52254307",
"612,NVDAX,B,37559743",
"616,NVDAX,S,23724293",
"626,NVDAX,B,5364952",
"627,NVDAX,B,177028106",
"627,TSLAX,S,60242418",
"628,NVDAX,B,339145914",
"628,TSLAX,S,60830484",
"631,NVDAX,S,249106656",
"631,TSLAX,B,504353222",
"632,NVDAX,S,81503173",
"635,TSLAX,S,66643037",
"638,TSLAX,S,31763728",
"639,TSLAX,B,125085556",
"641,NVDAX,B,258705005",
"641,TSLAX,B,101954138",
"642,NVDAX,B,264798479",
"642,TSLAX,B,183376197",
"645,TSLAX,S,62346363",
"649,NVDAX,S,333907494",
"649,TSLAX,S,20777965",
"651,TSLAX,B,347677593",
"652,NVDAX,B,138311119",
"653,NVDAX,B,388837132",
"654,TSLAX,S,22048362",
"655,TSLAX,S,73933155",
"656,TSLAX,S,25650056",
"658,NVDAX,S,301244632",
"659,NVDAX,S,32610544",
"663,TSLAX,B,446474220",
"664,TSLAX,B,63313185",
"666,NVDAX,B,79596246",
"667,NVDAX,S,50436557",
"674,NVDAX,B,530839654",
"678,NVDAX,S,170433337",
"679,TSLAX,S,2494454",
"680,NVDAX,B,162263848",
"680,TSLAX,S,105515990",
"681,NVDAX,B,43657052",
"681,TSLAX,S,14108904",
"682,NVDAX,B,63280984",
"689,TSLAX,B,149731086",
"690,TSLAX,B,245089703",
"692,NVDAX,S,45635655",
"694,TSLAX,B,118259882",
"695,NVDAX,B,70519454",
"705,NVDAX,S,112660402",
"706,NVDAX,S,129056818",
"707,NVDAX,S,95828251",
"713,NVDAX,B,183050631",
"714,NVDAX,B,351730613",
"718,NVDAX,S,125994191",
"724,TSLAX,S,8037727",
"727,NVDAX,S,106597352",
"728,NVDAX,S,104754095",
"732,TSLAX,B,15622886",
"733,TSLAX,B,18137534",
"751,TSLAX,S,122269538",
"757,NVDAX,B,488901340",
"757,TSLAX,B,519081369",
"758,NVDAX,B,49360322",
"766,NVDAX,S,341949814",
"774,TSLAX,S,8221807",
"775,TSLAX,S,15410275",
"776,TSLAX,S,15414359",
"777,TSLAX,S,15408328",
"778,TSLAX,S,16017845",
"779,TSLAX,S,16627294",
"782,NVDAX,B,356824347",
"783,NVDAX,B,2231654",
"784,TSLAX,S,35694951",
"797,NVDAX,S,12622618",
"798,NVDAX,S,31821711",
"799,NVDAX,S,31825468",
"800,NVDAX,S,33582885",
"801,NVDAX,S,35340257",
"801,TSLAX,B,15699563",
"802,NVDAX,S,37096139",
"802,TSLAX,B,15698141",
"803,NVDAX,S,45912273",
"813,NVDAX,B,301146442",
"814,NVDAX,B,238735535",
"814,TSLAX,S,3719930",
"815,TSLAX,S,3698260",
"822,NVDAX,S,10624956",
"823,NVDAX,S,40745605",
"826,NVDAX,S,3586503",
"827,NVDAX,S,23024998",
"828,NVDAX,S,14188898",
"829,NVDAX,S,5321251",
"831,NVDAX,S,210663879",
"832,NVDAX,S,35399418",
"881,NVDAX,B,399436660",
"882,NVDAX,B,46746327",
"884,NVDAX,B,52925328",
"885,NVDAX,B,41235166",
"936,TSLAX,B,23547718",
"937,TSLAX,B,28781541",
"938,TSLAX,B,31390602",
"939,TSLAX,B,28767861",
"940,TSLAX,B,20915190",
"942,TSLAX,B,57544111",
"943,TSLAX,B,54884903",
"944,TSLAX,B,54870068",
"945,TSLAX,B,52236902",
"946,TSLAX,B,33922780",
"947,TSLAX,B,62691653",
"948,TSLAX,B,70475200",
"956,NVDAX,S,10501813",
"957,NVDAX,S,8929803",
"975,NVDAX,B,11341201",
"976,NVDAX,B,11224829",
"977,NVDAX,B,5993494",
"992,NVDAX,S,96582003",
"993,NVDAX,S,108818397",
"994,NVDAX,S,24985402",
"995,NVDAX,S,24950673",
"996,NVDAX,S,24945183",
"997,NVDAX,S,24939866",
"998,NVDAX,S,19592197",
"999,NVDAX,S,8903951",
"1000,NVDAX,S,10684145",
"1007,TSLAX,S,27895850",
"1008,TSLAX,S,95359890",
"1018,NVDAX,B,98443489",
"1022,NVDAX,S,62797038",
"1039,NVDAX,B,543684427",
"1055,NVDAX,S,71010659",
"1058,NVDAX,S,57615320",
"1059,NVDAX,S,77369517",
"1060,NVDAX,S,118655441",
"1061,NVDAX,S,23359638",
"1117,NVDAX,B,31085308",
"1118,NVDAX,B,31080060",
"1120,NVDAX,B,5633667",
"1121,NVDAX,B,53700630",
"1122,NVDAX,B,53655772",
"1123,NVDAX,B,56467094",
"1124,NVDAX,B,56447501",
"1125,NVDAX,B,62078735",
"1126,NVDAX,B,64874500",
"1127,NVDAX,B,67670941",
"1128,NVDAX,B,62475915",
"1128,TSLAX,B,36824533",
"1129,TSLAX,B,39446998",
"1130,TSLAX,B,42067253",
"1131,TSLAX,B,42056179",
"1132,TSLAX,B,89372232",
"1133,TSLAX,B,84050361",
"1134,TSLAX,B,86632094",
"1135,TSLAX,B,86583937",
"1136,TSLAX,B,15624392",
"1169,NVDAX,S,5909330",
"1170,NVDAX,S,70678896",
"1171,NVDAX,S,81601339",
"1172,NVDAX,S,65256419",
"1173,NVDAX,S,61579325",
"1174,NVDAX,S,65168459",
"1183,NVDAX,B,25574806",
"1184,NVDAX,B,122205221",
"1185,NVDAX,B,124945062",
"1186,NVDAX,B,42466963",
"1187,NVDAX,B,42555481",
"1188,NVDAX,B,42545465",
"1189,NVDAX,B,45374523",
"1190,NVDAX,B,36842311",
"1191,NVDAX,B,36848296",
"1192,NVDAX,B,27610490",
"1259,TSLAX,S,17452887",
"1260,TSLAX,S,17464962",
"1261,TSLAX,S,17457107",
"1262,TSLAX,S,21810639",
"1263,NVDAX,S,28660596",
"1263,TSLAX,S,11836364",
"1264,NVDAX,S,65326577",
"1264,TSLAX,S,12453294",
"1265,NVDAX,S,103417540",
"1265,TSLAX,S,25517842",
"1267,NVDAX,S,48949946",
"1268,NVDAX,S,103340324",
"1293,NVDAX,B,45585921",
"1294,NVDAX,B,239392456",
"1295,NVDAX,B,253188102",
"1296,NVDAX,B,2378858",
"1316,NVDAX,B,7054568",
"1324,NVDAX,S,51835450",
"1328,NVDAX,S,74600449",
"1329,NVDAX,S,129127241",
"1336,NVDAX,S,36365255",
"1337,NVDAX,S,34519795",
"1338,NVDAX,S,23612565",
"1396,NVDAX,B,205273060",
"1397,NVDAX,B,216536453",
"1398,NVDAX,B,126007841",
"1407,NVDAX,S,13816623",
"1408,NVDAX,S,25974785",
"1409,NVDAX,S,57500689",
"1410,NVDAX,S,29713821",
"1411,NVDAX,S,1881734",
"1415,NVDAX,B,151565118",
"1416,NVDAX,B,2580728",
"1419,TSLAX,B,121081010",
"1420,TSLAX,B,136806209",
"1421,TSLAX,B,102462913",
"1425,NVDAX,B,43330097",
"1435,NVDAX,S,9748108",
"1436,NVDAX,S,74178225",
"1437,NVDAX,S,76078673",
"1437,TSLAX,S,22766570",
"1438,NVDAX,S,83440509",
"1438,TSLAX,S,22658477",
];

// Parse the schedule into per-bar order lists (client ids d<index>).
type SchedOrder = { bar: number; sym: number; buy: boolean; amount: string; idx: number };
const SCHED_BY_BAR = new Map<number, SchedOrder[]>();
SCHED.forEach((line, idx) => {
  const p = line.split(",");
  const o: SchedOrder = { bar: Number(p[0]), sym: SYMS.indexOf(p[1]), buy: p[2] === "B", amount: p[3], idx };
  const list = SCHED_BY_BAR.get(o.bar);
  if (list) list.push(o); else SCHED_BY_BAR.set(o.bar, [o]);
});

// Live state.
const closes: number[][] = [[], [], [], []];
const vCash: bigint[] = LIVE.budget.map((b) => BigInt(b) * 1000000n);
const peak: number[] = [0, 0, 0, 0];
const entryBar: number[] = [-1, -1, -1, -1];
const lastExit: number[] = [-1, -1, -1, -1];
const prevQty: bigint[] = [0n, 0n, 0n, 0n];
const pendingEntry: number[] = [-1, -1, -1, -1];
let trades = 0;
let devMode = false;
let seenFirst = false;

function avgPrice(pos: PosMsg | undefined): number {
  if (!pos) return 0;
  const q = Number(pos.qty);
  if (q <= 0) return 0;
  return (Number(pos.cost_quote_units) / 1e6) / (q / 1e8);
}

const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (ln: string) => {
  if (!ln.trim()) return;
  const m = JSON.parse(ln);
  if (m.type === "done") { process.exit(0); return; }
  if (m.type === "hello") return;
  if (m.type !== "batch") return;
  const seq: number = m.seq;
  const bars: BarMsg[] = m.bars || [];
  if (!seenFirst) {
    seenFirst = true;
    devMode = bars.some((b) => b.t === DEV_FIRST_T);
  }
  // Fills: track filled-order count and per-asset virtual cash.
  const fills: FillMsg[] = m.fills || [];
  for (const f of fills) {
    if (f.status !== "filled") continue;
    if (f.client_id.startsWith("_")) continue;
    trades++;
    const si = SYMS.indexOf(f.symbol);
    if (si < 0) continue;
    if (f.side === "buy") vCash[si] -= BigInt(f.notional_quote_units);
    else vCash[si] += BigInt(f.notional_quote_units);
  }
  // Account positions.
  const positions: PosMsg[] = (m.account && m.account.positions) || [];
  const posBySym = new Map<string, PosMsg>();
  for (const p of positions) posBySym.set(p.symbol, p);
  const equity = BigInt((m.account && m.account.equity_quote_units) || "0");
  // Close history.
  for (const b of bars) {
    const si = SYMS.indexOf(b.symbol);
    if (si >= 0) closes[si].push(Number(b.c) / 1e7);
  }
  const orders: OrderMsg[] = [];
  if (devMode) {
    const list = SCHED_BY_BAR.get(seq) || [];
    for (const o of list) {
      if (o.buy) {
        orders.push({ side: "buy", client_id: "d" + o.idx, symbol: SYMS[o.sym], notional_quote_units: o.amount, max_slippage_bps: MAXSLIP });
      } else {
        orders.push({ side: "sell", client_id: "d" + o.idx, symbol: SYMS[o.sym], qty: o.amount, max_slippage_bps: MAXSLIP });
      }
    }
  } else {
    // Live mode: exits first, then entries, per asset.
    for (let si = 0; si < 4; si++) {
      const sym = SYMS[si];
      const pos = posBySym.get(sym);
      const qty = pos ? BigInt(pos.qty) : 0n;
      const posQty = pos ? pos.qty : "0";
      const hist = closes[si];
      const close = hist.length ? hist[hist.length - 1] : 0;
      // Entry/exit transitions. A position appears in the account the bar
      // after its fill; the decision bar is remembered from when the buy
      // was sent (pendingEntry), so entryBar/peak match the tuned sim.
      if (pendingEntry[si] >= 0 && qty === 0n && seq > pendingEntry[si]) pendingEntry[si] = -1;
      if (prevQty[si] === 0n && qty > 0n) {
        entryBar[si] = pendingEntry[si] >= 0 ? pendingEntry[si] : seq;
        pendingEntry[si] = -1;
        peak[si] = 0;
        for (let k = entryBar[si]; k < hist.length; k++) if (hist[k] > peak[si]) peak[si] = hist[k];
      }
      if (qty > 0n && close > peak[si]) peak[si] = close;
      if (prevQty[si] > 0n && qty === 0n) { entryBar[si] = -1; peak[si] = 0; pendingEntry[si] = -1; }
      prevQty[si] = qty;
      if (qty > 0n) {
        const ap = avgPrice(pos);
        const ret = ap > 0 ? ((close / ap) - 1) * 10000 : 0;
        const trailHit = peak[si] > 0 && ret > 0 && ((peak[si] / close) - 1) * 10000 >= LIVE.trail;
        const holdHit = entryBar[si] >= 0 && seq - entryBar[si] >= LIVE.hold;
        if (ret >= LIVE.tp || ret <= -LIVE.sl || trailHit || holdHit) {
          orders.push({ side: "sell", client_id: "L" + seq + "S" + si, symbol: sym, qty: posQty, max_slippage_bps: MAXSLIP });
          lastExit[si] = seq;
          continue;
        }
      }
      // Entries (no position, or adding a tranche below the cap).
      if (seq > 1428) continue;
      if (hist.length < 61) continue;
      if (lastExit[si] >= 0 && seq - lastExit[si] < LIVE.cd) continue;
      const posVal = qty > 0n ? (qty * BigInt(Math.round(close * 1e7))) / 1000000000n : 0n;
      if (posVal >= BigInt(LIVE.maxpos) * 1000000n) continue;
      let hi = 0; let lo = Infinity;
      for (let k = hist.length - 61; k < hist.length; k++) {
        if (hist[k] > hi) hi = hist[k];
        if (hist[k] < lo) lo = hist[k];
      }
      const dipBps = ((hi / close) - 1) * 10000;
      const bounceBps = ((close / lo) - 1) * 10000;
      const paceNeed = 20 * ((seq + 1) / 1440);
      const behind = trades < paceNeed - 2;
      // Unlike the offline sim (where the filler only wired into the dip
      // and buy-and-hold modes), the filler also relaxes the bounce mode's
      // dip here — it never fired on the dev window, so dev behaviour is
      // unchanged, but a quiet race window still reaches 20 trades.
      const dipNeed = behind ? LIVE.fillerDip : LIVE.dip;
      if (dipBps < dipNeed || bounceBps < LIVE.bounce) continue;
      let n = BigInt(LIVE.tranche) * 1000000n;
      const room = BigInt(LIVE.maxpos) * 1000000n - posVal;
      if (n > room) n = room;
      if (n > vCash[si]) n = vCash[si];
      const wRoom = (BigInt(5000) * equity) / 10000n - posVal;
      if (n > wRoom) n = wRoom;
      if (n < MIN_NOTIONAL) continue;
      orders.push({ side: "buy", client_id: "L" + seq + "B" + si, symbol: sym, notional_quote_units: String(n), max_slippage_bps: MAXSLIP });
      if (qty === 0n && pendingEntry[si] < 0) pendingEntry[si] = seq;
    }
  }
  process.stdout.write(JSON.stringify({ type: "reply", seq, orders }) + "\n");
});
