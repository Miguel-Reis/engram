// Engram v11.2 — Spatial 3D Brain Galaxy & SoA Physics Engine (Zero-Build)
// Dedicated to 01 // Córtex (#tacticalCortexShell / #tacticalGraphCanvas).
// Features:
//  - Workspace Archipelagos (1 luminous colored galaxy per project + category globular sub-clusters)
//  - Central Radiant Cyan/White Engram Core with 3 rotating 3D atomic rings
//  - Real 3D Structure-of-Arrays (Float32Array) Physics: gravity, repulsion, Hooke springs, damping & auto-sleep
//  - Parabolic 3D curved synaptic arcs + Hologram mode + Smooth cubic fly-to camera
//  - Live "Pergunte ao Engram" bar wired to /api/v11/neural/search + /api/v10/hipporag with glowing provenance beams
//  - Ultra-low CPU: batched draw calls, Eco-FPS pacing, 0 FPS pause on document.hidden

const GALAXY_PALETTE = [
  { hex: '#34d399', rgb: '52, 211, 153',  core: '#d1fae5', name: 'emerald' },
  { hex: '#38bdf8', rgb: '56, 189, 248',  core: '#e0f2fe', name: 'sky' },
  { hex: '#fb7185', rgb: '251, 113, 133', core: '#ffe4e6', name: 'coral' },
  { hex: '#fbbf24', rgb: '251, 191, 36',  core: '#fef3c7', name: 'gold' },
  { hex: '#e2e8f0', rgb: '226, 232, 240', core: '#ffffff', name: 'silver' },
  { hex: '#f472b6', rgb: '244, 114, 182', core: '#fce7f3', name: 'rose' },
  { hex: '#a78bfa', rgb: '167, 139, 250', core: '#ede9fe', name: 'violet' },
  { hex: '#2dd4bf', rgb: '45, 212, 191',  core: '#ccfbf1', name: 'teal' },
  { hex: '#fb923c', rgb: '251, 146, 60',  core: '#ffedd5', name: 'amber' },
  { hex: '#60a5fa', rgb: '96, 165, 250',  core: '#dbeafe', name: 'azure' }
];

const brainGalaxyState = {
  islands: [],             // [{ key, x, y, z, radius, color, count, subClusters, ringTilt }]
  islandByKey: new Map(),
  nodes: [],               // metadata per particle
  count: 0,
  // Structure-of-Arrays (SoA) Float32Array physics buffers
  posX: new Float32Array(0),
  posY: new Float32Array(0),
  posZ: new Float32Array(0),
  velX: new Float32Array(0),
  velY: new Float32Array(0),
  velZ: new Float32Array(0),
  homeX: new Float32Array(0),
  homeY: new Float32Array(0),
  homeZ: new Float32Array(0),
  // Projected screen coordinates per frame
  scrX: new Float32Array(0),
  scrY: new Float32Array(0),
  scrZ: new Float32Array(0),
  scrScale: new Float32Array(0),
  scrVis: new Uint8Array(0),
  // Synaptic links & parabolic bridges
  localLinks: [],          // [{ s, t, colorRgb }]
  interLinks: [],          // [{ s, t, kind }]
  pulses: [],              // [{ isInter, idx, t, speed, dir }]
  bgStars: [],             // deep space background stars
  // Interactive state
  hologramMode: false,
  showLinks: true,
  usageHeatMode: false,
  timeFilterHours: 0,
  selectedCategory: 'all',
  searchQuery: '',
  matchedIds: new Set(),
  selectedWorkspace: 'all',
  hoveredIdx: -1,
  hoveredIslandKey: null,
  selectedIdx: -1,
  // Active neural answer beams from Central Core (0,0,0) -> answering nodes
  answerBeams: [],         // [{ nodeIdx, dbId, score, isMultiHop, color, topic, workspace }]
  answerQuery: '',
  // Live-arriving star birth pulses (dbId -> performance.now() timestamp), recent feed & zoom reticle
  freshPulses: new Map(),
  liveFeedItems: [],       // [{ id, topic, workspace, category, seenAt }]
  zoomReticle: { x: 0, y: 0, untilMs: 0, zoomIn: true },
  // Physics energy & sleep gate (saves CPU once settled)
  physicsEnergy: 1.0,
  physicsStepsRemaining: 160,
  // Smooth camera flight
  cam: {
    x: 0, y: -1.45, z: -3.25,
    targetX: 0, targetY: -1.45, targetZ: -3.25,
    yaw: 0.0, pitch: 0.42,
    targetYaw: 0.0, targetPitch: 0.42,
    pivotX: 0, pivotY: 0, pivotZ: 0,
    targetPivotX: 0, targetPivotY: 0, targetPivotZ: 0,
    dist: 3.55, targetDist: 3.55,
    autoOrbit: true
  },
  dragging: false,
  dragMode: 'orbit',
  dragDist: 0,
  lastPtr: { x: 0, y: 0 },
  mousePos: { x: -999, y: -999 },
  keysDown: new Set(),
  tick: 0,
  running: false,
  timer: null,
  bound: false,
  lastFrameTs: 0
};

function _parseMemoryTimestampMs(tsStr) {
  if (!tsStr) return 0;
  const s = String(tsStr).trim();
  if (!s) return 0;
  // Normalize SQLite "YYYY-MM-DD HH:MM:SS" to ISO UTC cleanly
  const iso = (s.includes(' ') && !s.includes('T')) ? s.replace(' ', 'T') + 'Z' : s;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function _nodePassesSpatialFilters(nd, nowEpochMs) {
  const st = brainGalaxyState;
  if (st.selectedCategory && st.selectedCategory !== 'all') {
    if (String(nd.category || 'general').toLowerCase() !== st.selectedCategory) return false;
  }
  if (st.timeFilterHours > 0) {
    if (!nd.createdMs) return false;
    if ((nowEpochMs - nd.createdMs) > st.timeFilterHours * 3600000) return false;
  }
  return true;
}

function _galaxyHash(str) {
  let h = 2166136261;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function _galaxyColorForWorkspace(wsKey, idx) {
  const k = String(wsKey || 'global').toLowerCase();
  if (k === 'brain_mcp') return GALAXY_PALETTE[1];       // Electric Ice-Blue
  if (k === 'mike-gsp') return GALAXY_PALETTE[0];        // Emerald Mint
  if (k === 'global') return GALAXY_PALETTE[4];          // Silver Starlight
  if (k === 'shadowmeter2') return GALAXY_PALETTE[2];    // Coral
  if (k === 'mt2') return GALAXY_PALETTE[3];             // Solar Gold
  if (k === 'jarvis-cortex-os') return GALAXY_PALETTE[6];// Soft Violet
  if (k === 'anti') return GALAXY_PALETTE[5];            // Rose Magenta
  if (k === 'app') return GALAXY_PALETTE[7];             // Teal Cyan
  return GALAXY_PALETTE[(idx + 2) % GALAXY_PALETTE.length];
}

function wakeBrainGalaxyPhysics(steps = 120, impulse = 0.0) {
  brainGalaxyState.physicsStepsRemaining = Math.max(brainGalaxyState.physicsStepsRemaining, steps);
  brainGalaxyState.physicsEnergy = Math.max(brainGalaxyState.physicsEnergy, 0.5);
  if (impulse > 0 && brainGalaxyState.count > 0) {
    const n = brainGalaxyState.count;
    for (let i = 0; i < n; i++) {
      const a = ((i * 2654435761) >>> 0) % 628 / 100;
      const b = (((i * 1597334677) >>> 0) % 200 - 100) / 100;
      brainGalaxyState.velX[i] += Math.cos(a) * impulse;
      brainGalaxyState.velY[i] += b * impulse * 0.45;
      brainGalaxyState.velZ[i] += Math.sin(a) * impulse;
    }
  }
}

function _updateGalaxyCameraFromOrbit() {
  const c = brainGalaxyState.cam;
  // Spherical orbit camera positioned around (pivotX, pivotY, pivotZ)
  const cosP = Math.cos(c.pitch);
  const sinP = Math.sin(c.pitch);
  const cosY = Math.cos(c.yaw);
  const sinY = Math.sin(c.yaw);
  // Camera sits at distance `dist` looking toward pivot
  c.x = c.pivotX - sinY * cosP * c.dist;
  c.y = c.pivotY - sinP * c.dist;
  c.z = c.pivotZ - cosY * cosP * c.dist;
}

function _projectGalaxy3D(x, y, z, cx, cy, camX, camY, camZ, cosY, sinY, cosP, sinP, focal) {
  const dx = x - camX;
  const dy = y - camY;
  const dz = z - camZ;
  const vx = dx * cosY - dz * sinY;
  const vz1 = dx * sinY + dz * cosY;
  const vy = dy * cosP - vz1 * sinP;
  const vz = dy * sinP + vz1 * cosP;
  if (vz <= 0.18) return null;
  const persp = focal / vz;
  return {
    sx: cx + vx * persp,
    sy: cy + vy * persp,
    rz: vz,
    scale: Math.min(4.5, 3.2 / vz)
  };
}

function buildBrainGalaxy3DScene(opts = {}) {
  const st = brainGalaxyState;
  const preserveExistingPos = Boolean(opts && opts.preserveExistingPos);
  const prevPosById = new Map();
  if (preserveExistingPos && st.count > 0 && st.nodes.length === st.count) {
    for (let i = 0; i < st.count; i++) {
      const nd = st.nodes[i];
      if (nd && nd.id != null) {
        prevPosById.set(nd.id, [st.posX[i], st.posY[i], st.posZ[i]]);
      }
    }
  }
  const rawNodes = (typeof graphData !== 'undefined' && graphData && Array.isArray(graphData.nodes)) ? graphData.nodes : [];
  const rawLinks = (typeof graphData !== 'undefined' && graphData && Array.isArray(graphData.links)) ? graphData.links : [];

  // Select up to 1,200 memory/checkpoint nodes so every workspace looks lush & nebula-like like GK OS!
  const memNodes = rawNodes
    .filter(n => n && (n.node_type === 'memory' || n.node_type === 'checkpoint'))
    .sort((a, b) => ((Number(b.importance || 3) * 10 + Number(b.access_count || 0)) - (Number(a.importance || 3) * 10 + Number(a.access_count || 0))))
    .slice(0, 1200);

  // Group by workspace (each workspace becomes a luminous 3D island/galaxy on the galactic plane)
  const wsMap = new Map();
  for (const n of memNodes) {
    const ws = String(n.workspace || 'global').trim() || 'global';
    if (!wsMap.has(ws)) wsMap.set(ws, []);
    wsMap.get(ws).push(n);
  }
  const wsEntries = Array.from(wsMap.entries()).sort((a, b) => b[1].length - a[1].length);
  if (!wsEntries.length) {
    wsEntries.push(['brain_mcp', []]);
  }

  // Place workspace islands on a balanced 2-ring elliptical galactic archipelago around the central core (0,0,0)
  // Carefully spaced in angle so foreground/midground islands look cinematic and labels NEVER overlap!
  const innerSlots = [
    { ang: -0.45, rx: 1.55, rz: 1.05, y:  0.08 },  // bottom-right hero cluster (like LAAZE blue!)
    { ang:  2.78, rx: 1.62, rz: 1.02, y: -0.04 },  // mid-left hero cluster (like Travel Plus green!)
    { ang: -1.68, rx: 1.48, rz: 1.15, y: -0.14 },  // top-center-back silver cluster (like App GKOS!)
    { ang:  0.22, rx: 1.72, rz: 1.08, y: -0.06 },  // right coral cluster (like GK Ventures!)
    { ang:  2.18, rx: 1.52, rz: 0.96, y:  0.14 },  // bottom-left pink cluster (like Pessoal!)
    { ang: -0.95, rx: 1.58, rz: 1.12, y: -0.12 },  // top-right gold cluster
    { ang:  3.48, rx: 1.78, rz: 1.15, y: -0.10 },  // upper-left emerald/teal
    { ang:  1.15, rx: 1.42, rz: 1.05, y:  0.16 }   // front-center-left
  ];

  st.islands = [];
  st.islandByKey = new Map();
  wsEntries.forEach(([wsKey, list], idx) => {
    const col = _galaxyColorForWorkspace(wsKey, idx);
    let ix, iy, iz;
    if (idx < innerSlots.length) {
      const slot = innerSlots[idx];
      ix = Math.cos(slot.ang) * slot.rx;
      iz = Math.sin(slot.ang) * slot.rz;
      iy = slot.y;
    } else {
      const extraIdx = idx - innerSlots.length;
      const ang = (extraIdx / Math.max(1, wsEntries.length - innerSlots.length)) * Math.PI * 2 + 0.55;
      ix = Math.cos(ang) * 2.28;
      iz = Math.sin(ang) * 1.48;
      iy = ((extraIdx % 3) - 1) * 0.14;
    }

    // Island visual radius scales cleanly with sqrt(memory count)
    const islandR = Math.max(0.22, Math.min(0.62, 0.17 + Math.sqrt(list.length) * 0.022));

    // Group island's memories by category into tight globular sub-clusters!
    const catMap = new Map();
    for (const m of list) {
      const cat = String(m.category || 'general').toLowerCase();
      if (!catMap.has(cat)) catMap.set(cat, []);
      catMap.get(cat).push(m);
    }
    const catEntries = Array.from(catMap.entries()).sort((a, b) => b[1].length - a[1].length);
    const subClusters = [];
    catEntries.forEach(([catKey, catList], cIdx) => {
      const subAng = (cIdx / Math.max(1, catEntries.length)) * Math.PI * 2 + (idx * 0.7);
      const subDist = cIdx === 0 ? islandR * 0.12 : islandR * (0.42 + (cIdx % 2) * 0.22);
      subClusters.push({
        key: catKey,
        cx: ix + Math.cos(subAng) * subDist,
        cy: iy + (((cIdx % 3) - 1) * 0.055),
        cz: iz + Math.sin(subAng) * subDist * 0.78,
        spread: Math.max(0.08, Math.min(0.28, 0.065 + Math.sqrt(catList.length) * 0.012)),
        count: catList.length
      });
    });

    const island = {
      key: wsKey,
      x: ix,
      y: iy,
      z: iz,
      radius: islandR,
      color: col,
      count: list.length,
      subClusters,
      subMap: new Map(subClusters.map(sc => [sc.key, sc])),
      ringTilt: 0.18 + (idx % 4) * 0.07,
      sx: 0, sy: 0, rz: 0, scale: 1, visible: false
    };
    st.islands.push(island);
    st.islandByKey.set(wsKey, island);
  });

  // Allocate SoA Float32Arrays for all memory stars
  const N = memNodes.length;
  st.count = N;
  st.posX = new Float32Array(N);
  st.posY = new Float32Array(N);
  st.posZ = new Float32Array(N);
  st.velX = new Float32Array(N);
  st.velY = new Float32Array(N);
  st.velZ = new Float32Array(N);
  st.homeX = new Float32Array(N);
  st.homeY = new Float32Array(N);
  st.homeZ = new Float32Array(N);
  st.scrX = new Float32Array(N);
  st.scrY = new Float32Array(N);
  st.scrZ = new Float32Array(N);
  st.scrScale = new Float32Array(N);
  st.scrVis = new Uint8Array(N);
  st.nodes = new Array(N);

  const idToIdx = new Map();
  const dbIdToIdx = new Map();

  for (let i = 0; i < N; i++) {
    const n = memNodes[i];
    const ws = String(n.workspace || 'global').trim() || 'global';
    const cat = String(n.category || 'general').toLowerCase();
    const island = st.islandByKey.get(ws) || st.islands[0];
    const sub = (island && island.subMap.get(cat)) || { cx: island.x, cy: island.y, cz: island.z, spread: island.radius * 0.65 };

    // Deterministic globular distribution (denser near sub-cluster core, sparkling halo outside — exact GK OS look!)
    const h1 = _galaxyHash(n.id || i);
    const h2 = _galaxyHash((n.id || i) + '_phi');
    const h3 = _galaxyHash((n.id || i) + '_rad');
    const theta = ((h1 % 1000) / 1000) * Math.PI * 2;
    const u = ((h2 % 1000) / 1000) * 2 - 1;
    const rFactor = Math.pow((h3 % 1000) / 1000, 0.58); // globular density falloff
    const r = sub.spread * (0.15 + rFactor * 1.12);
    const sinPhi = Math.sqrt(Math.max(0, 1 - u * u));

    const hx = sub.cx + Math.cos(theta) * sinPhi * r;
    const hy = sub.cy + u * r * 0.62; // slight disk flattening
    const hz = sub.cz + Math.sin(theta) * sinPhi * r * 0.88;

    st.homeX[i] = hx;
    st.homeY[i] = hy;
    st.homeZ[i] = hz;

    const prevP = preserveExistingPos ? prevPosById.get(n.id) : null;
    if (prevP) {
      // Keep existing stars calm at their exact settled 3D coordinates during live updates!
      st.posX[i] = prevP[0];
      st.posY[i] = prevP[1];
      st.posZ[i] = prevP[2];
    } else if (preserveExistingPos) {
      // Brand-new live memory arrives smoothly from near the Engram core into its project galaxy!
      st.posX[i] = hx * 0.45;
      st.posY[i] = hy - 0.18;
      st.posZ[i] = hz * 0.45;
    } else {
      // Slight initial offset so physics gently breathes & settles into formation on initial load!
      st.posX[i] = hx + (Math.cos(theta) * 0.045);
      st.posY[i] = hy + (u * 0.025);
      st.posZ[i] = hz + (Math.sin(theta) * 0.045);
    }
    st.velX[i] = 0;
    st.velY[i] = 0;
    st.velZ[i] = 0;

    const imp = Math.min(10, Math.max(1, Number(n.importance || 4)));
    // Subtle luminous tint variation inside each island (some pinpoint white stars inside each colored cloud!)
    const isBrightCore = (h1 % 7 === 0) || imp >= 8;
    const nodeColor = isBrightCore ? island.color.core : island.color.hex;

    const createdRaw = String(n.created_at || n.updated_at || '');
    const accCnt = Number(n.access_count || 0);
    st.nodes[i] = {
      id: n.id,
      db_id: n.db_id || (typeof n.id === 'string' && n.id.startsWith('mem_') ? Number(n.id.slice(4)) : Number(n.id) || 0),
      label: String(n.label || n._cleanLabel || 'Memory'),
      fact: String(n.fact || ''),
      workspace: ws,
      category: cat,
      source: String(n.source || n.agent_source || ws),
      created_at: createdRaw,
      createdMs: _parseMemoryTimestampMs(createdRaw),
      importance: imp,
      access_count: accCnt,
      tags: String(n.tags || ''),
      color: nodeColor,
      islandColor: island.color,
      radius: 1.05 + Math.min(1.65, imp * 0.14) + Math.min(0.65, Math.log1p(accCnt) * 0.24) + (isBrightCore ? 0.22 : 0),
      rawNode: n
    };

    idToIdx.set(n.id, i);
    if (st.nodes[i].db_id) dbIdToIdx.set(st.nodes[i].db_id, i);
  }

  // Build real synaptic links + graceful high-arching inter-island bridges
  st.localLinks = [];
  st.interLinks = [];
  const seenEdge = new Set();
  for (const l of rawLinks) {
    if (!l || l.kind === 'tag_link') continue;
    const si = idToIdx.get(l.source);
    const ti = idToIdx.get(l.target);
    if (si === undefined || ti === undefined || si === ti) continue;
    const ek = si < ti ? `${si}:${ti}` : `${ti}:${si}`;
    if (seenEdge.has(ek)) continue;
    seenEdge.add(ek);
    const na = st.nodes[si];
    const nb = st.nodes[ti];
    if (na.workspace === nb.workspace) {
      if (st.localLinks.length < 420) {
        st.localLinks.push({ s: si, t: ti, colorRgb: na.islandColor.rgb });
      }
    } else if (st.interLinks.length < 64) {
      st.interLinks.push({ s: si, t: ti, kind: l.kind || 'bridge' });
    }
  }

  // Ensure every pair of adjacent workspace islands has at least a few graceful white/silver parabolic bridges
  if (st.interLinks.length < 18 && st.islands.length >= 2) {
    const islandTopNode = new Map();
    for (let i = 0; i < N; i++) {
      const ws = st.nodes[i].workspace;
      if (!islandTopNode.has(ws)) islandTopNode.set(ws, i);
    }
    for (let a = 0; a < st.islands.length && st.interLinks.length < 28; a++) {
      const b = (a + 1) % st.islands.length;
      const c = (a + 2) % st.islands.length;
      const ia = islandTopNode.get(st.islands[a].key);
      const ib = islandTopNode.get(st.islands[b].key);
      const ic = islandTopNode.get(st.islands[c].key);
      if (ia !== undefined && ib !== undefined && ia !== ib) {
        st.interLinks.push({ s: ia, t: ib, kind: 'bridge' });
      }
      if (a % 2 === 0 && ia !== undefined && ic !== undefined && ia !== ic) {
        st.interLinks.push({ s: ia, t: ic, kind: 'bridge' });
      }
    }
  }

  // Subtle travelling pulses on inter-island arcs
  st.pulses = [];
  for (let p = 0; p < Math.min(20, st.interLinks.length); p++) {
    st.pulses.push({
      isInter: true,
      idx: p,
      t: (p * 0.19) % 1,
      speed: 0.0035 + (p % 4) * 0.0012,
      dir: p % 2 === 0 ? 1 : -1
    });
  }

  // Deep-space crisp starfield (far background depth)
  st.bgStars = [];
  for (let i = 0; i < 160; i++) {
    const h = _galaxyHash('bg_' + i);
    st.bgStars.push({
      u: ((h % 1000) / 1000),
      v: (((h >>> 10) % 1000) / 1000),
      sz: (i % 7 === 0) ? 1.6 : 1.0,
      a: 0.10 + ((h >>> 20) % 35) / 100
    });
  }

  st._dbIdToIdx = dbIdToIdx;
  wakeBrainGalaxyPhysics(preserveExistingPos ? 55 : 110, 0.0);
  _renderSpatialWorkspaceLegendAndControls();
  _bindBrainGalaxyInteractions();
}

function onBrainGalaxyLiveMemoriesAdded(addedDbIds = [], addedItems = []) {
  const st = brainGalaxyState;
  const now = performance.now();
  const seenAt = new Date().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const ids = Array.isArray(addedDbIds) ? addedDbIds : [];
  for (let i = 0; i < ids.length; i++) {
    const numId = Number(ids[i] || 0);
    if (numId > 0) st.freshPulses.set(numId, now);
  }
  const feedAdded = [];
  if (Array.isArray(addedItems)) {
    for (let i = 0; i < addedItems.length; i++) {
      const it = addedItems[i];
      const numId = Number((it && it.id) || 0);
      if (numId > 0) {
        st.freshPulses.set(numId, now);
        feedAdded.push({
          id: numId,
          topic: String(it.topic || `Memória #${numId}`),
          workspace: String(it.workspace || 'global'),
          category: String(it.category || 'general'),
          seenAt,
        });
      }
    }
  }
  // If addedItems was empty, hydrate feed entries from freshly loaded 3D nodes
  if (!feedAdded.length && ids.length) {
    ids.slice(0, 6).forEach(numId => {
      const idx = st._dbIdToIdx ? st._dbIdToIdx.get(Number(numId)) : -1;
      const nd = (idx !== undefined && idx >= 0) ? st.nodes[idx] : null;
      if (nd) {
        feedAdded.push({
          id: Number(numId),
          topic: nd.label,
          workspace: nd.workspace,
          category: nd.category,
          seenAt,
        });
      }
    });
  }
  if (feedAdded.length) {
    const existingIds = new Set(feedAdded.map(x => x.id));
    st.liveFeedItems = [...feedAdded, ...st.liveFeedItems.filter(x => !existingIds.has(x.id))].slice(0, 8);
    renderBrainLiveFeedList();
  }
  if (st.freshPulses.size > 0) {
    wakeBrainGalaxyPhysics(75, 0.0);
    if (typeof lastUserActivityMs !== 'undefined') lastUserActivityMs = now;
    startBrainGalaxy3DLoop();
  }
}
window.onBrainGalaxyLiveMemoriesAdded = onBrainGalaxyLiveMemoriesAdded;

function renderBrainLiveFeedList() {
  const st = brainGalaxyState;
  const listEl = document.getElementById('brainLiveFeedList');
  const cntBadge = document.getElementById('brainLiveFeedCount');
  if (cntBadge) {
    cntBadge.textContent = st.liveFeedItems.length > 0 ? String(st.liveFeedItems.length) : '';
    cntBadge.style.display = st.liveFeedItems.length > 0 ? 'inline-flex' : 'none';
  }
  if (!listEl) return;
  let items = st.liveFeedItems;
  if (!items.length && st.count > 0) {
    // Show the 6 most recent memories from the current graph so the panel is immediately useful!
    items = st.nodes
      .slice()
      .sort((a, b) => (b.createdMs || b.db_id || 0) - (a.createdMs || a.db_id || 0))
      .slice(0, 6)
      .map(nd => ({
        id: nd.db_id,
        topic: nd.label,
        workspace: nd.workspace,
        category: nd.category,
        seenAt: nd.created_at ? String(nd.created_at).slice(11, 16) : 'live',
      }));
  }
  if (!items.length) {
    listEl.innerHTML = '<div style="color:#64748b; font-size:10px; padding:6px 2px;">A aguardar novas memórias ao vivo via SSE...</div>';
    return;
  }
  listEl.innerHTML = items.map(it => {
    const isl = st.islandByKey.get(it.workspace);
    const col = isl ? isl.color.hex : '#34d399';
    return `
      <div class="spatial-live-row" onclick="flyBrainGalaxyToDbId(${Number(it.id) || 0})">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:6px;">
          <span style="display:inline-flex; align-items:center; gap:5px; min-width:0;">
            <span class="spatial-legend-dot" style="background:${col}; flex-shrink:0;"></span>
            <strong style="color:#f8fafc; font-size:10.5px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(it.topic.slice(0, 38))}</strong>
          </span>
          <span style="font-family:var(--font-mono); font-size:9px; color:#64748b; flex-shrink:0;">${escapeHtml(it.seenAt || '')}</span>
        </div>
        <div style="display:flex; align-items:center; justify-content:space-between; font-size:9px; font-family:var(--font-mono); color:#94a3b8; margin-top:2px;">
          <span>${escapeHtml(it.workspace)} · ${escapeHtml(it.category)}</span>
          <span style="color:#34d399;">Ver ➔</span>
        </div>
      </div>
    `;
  }).join('');
}
window.renderBrainLiveFeedList = renderBrainLiveFeedList;

function toggleBrainLiveFeedPopover(forceOpen) {
  const pop = document.getElementById('brainLiveFeedPopover');
  const btn = document.getElementById('btnSpatialLiveFeed');
  if (!pop) return;
  const isOpen = typeof forceOpen === 'boolean' ? forceOpen : !pop.classList.contains('open');
  pop.classList.toggle('open', isOpen);
  if (btn) btn.classList.toggle('active', isOpen);
  if (isOpen) renderBrainLiveFeedList();
}
window.toggleBrainLiveFeedPopover = toggleBrainLiveFeedPopover;

function flyBrainGalaxyToDbId(dbId) {
  const numId = Number(dbId || 0);
  if (!numId) return;
  if (typeof activeMainView !== 'undefined' && activeMainView !== 'graph' && typeof switchMainView === 'function') {
    switchMainView('graph');
  }
  if (typeof brainViewStyle !== 'undefined' && brainViewStyle !== 'tactical' && typeof setBrainViewStyle === 'function') {
    setBrainViewStyle('tactical');
  }
  const st = brainGalaxyState;
  let idx = st._dbIdToIdx ? st._dbIdToIdx.get(numId) : -1;
  if (idx === undefined || idx < 0) {
    idx = st.nodes.findIndex(n => Number(n.db_id) === numId);
  }
  if (idx >= 0) {
    toggleBrainLiveFeedPopover(false);
    st.freshPulses.set(numId, performance.now());
    flyBrainGalaxyToNodeIdx(idx);
    const nd = st.nodes[idx];
    const match = (typeof activeNodes !== 'undefined' ? activeNodes : []).find(a => a.id === nd.id) || nd.rawNode;
    if (match && typeof selectNode === 'function') selectNode(match, false, true);
  } else if (typeof showToast === 'function') {
    showToast(`Memória #${numId} carregada no Córtex.`);
  }
}
window.flyBrainGalaxyToDbId = flyBrainGalaxyToDbId;

function onBrainSpatialTimeFilterChange(hoursVal) {
  const st = brainGalaxyState;
  st.timeFilterHours = Number(hoursVal || 0) || 0;
  _renderSpatialWorkspaceLegendAndControls();
  if (typeof lastUserActivityMs !== 'undefined') lastUserActivityMs = performance.now();
  startBrainGalaxy3DLoop();
}
window.onBrainSpatialTimeFilterChange = onBrainSpatialTimeFilterChange;

function onBrainSpatialCatFilterChange(catVal) {
  const st = brainGalaxyState;
  st.selectedCategory = String(catVal || 'all').trim().toLowerCase() || 'all';
  _renderSpatialWorkspaceLegendAndControls();
  if (typeof lastUserActivityMs !== 'undefined') lastUserActivityMs = performance.now();
  startBrainGalaxy3DLoop();
}
window.onBrainSpatialCatFilterChange = onBrainSpatialCatFilterChange;

function toggleBrainSpatialUsageHeat() {
  const st = brainGalaxyState;
  st.usageHeatMode = !st.usageHeatMode;
  const btn = document.getElementById('btnSpatialHeatUsageToggle');
  if (btn) btn.classList.toggle('active', st.usageHeatMode);
  if (typeof lastUserActivityMs !== 'undefined') lastUserActivityMs = performance.now();
  if (typeof showToast === 'function') {
    showToast(st.usageHeatMode
      ? '✦ Mapa de Utilização: Dourado = Mais citadas · Cinza = Frias/Nunca citadas'
      : '✦ Mapa de Utilização desativado (cores por projeto)');
  }
  startBrainGalaxy3DLoop();
}
window.toggleBrainSpatialUsageHeat = toggleBrainSpatialUsageHeat;

async function runBrainConsolidateColdMemoriesUI() {
  try {
    if (typeof showToast === 'function') showToast('🧹 A consolidar memórias frias & duplicadas...');
    const ws = (brainGalaxyState.selectedWorkspace && brainGalaxyState.selectedWorkspace !== 'all')
      ? brainGalaxyState.selectedWorkspace
      : 'all';
    const res = await fetch('/api/v12/consolidate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspace: ws, dry_run: false, stale_days: 14 }),
    });
    const data = await res.json();
    if (data && data.ok) {
      const merged = Number(data.merged_duplicates || data.clusters_merged || 0);
      const decayed = Number(data.decayed_stale || data.stale_demoted || 0);
      if (typeof showToast === 'function') {
        showToast(`🧹 Consolidação concluída: ${merged} duplicadas fundidas · ${decayed} frias ajustadas`);
      }
      if (typeof fetchGraph === 'function') await fetchGraph({ preserveCamera: true, liveUpdate: true });
    } else if (typeof showToast === 'function') {
      showToast('⚠️ Erro na consolidação: ' + (data && data.error ? data.error : 'desconhecido'));
    }
  } catch (e) {
    if (typeof showToast === 'function') showToast('⚠️ Falha de rede ao consolidar memórias');
  }
}
window.runBrainConsolidateColdMemoriesUI = runBrainConsolidateColdMemoriesUI;

function _stepBrainGalaxyPhysics() {
  const st = brainGalaxyState;
  const N = st.count;
  if (N <= 0 || st.physicsStepsRemaining <= 0) return;

  const px = st.posX, py = st.posY, pz = st.posZ;
  const vx = st.velX, vy = st.velY, vz = st.velZ;
  const hx = st.homeX, hy = st.homeY, hz = st.homeZ;

  // 1. Anchor cluster gravity (Hooke pull toward globular home position)
  const kHome = 0.068;
  for (let i = 0; i < N; i++) {
    vx[i] += (hx[i] - px[i]) * kHome;
    vy[i] += (hy[i] - py[i]) * kHome;
    vz[i] += (hz[i] - pz[i]) * kHome;
  }

  // 2. Real synaptic Hooke springs (subtle structural attraction along real memory edges)
  const links = st.localLinks;
  const kSpring = 0.0085;
  const restLen = 0.14;
  for (let k = 0; k < links.length; k++) {
    const s = links[k].s;
    const t = links[k].t;
    const dx = px[t] - px[s];
    const dy = py[t] - py[s];
    const dz = pz[t] - pz[s];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-4;
    const f = ((d - restLen) / d) * kSpring;
    vx[s] += dx * f; vy[s] += dy * f; vz[s] += dz * f;
    vx[t] -= dx * f; vy[t] -= dy * f; vz[t] -= dz * f;
  }

  // 3. Fast sampled local repulsion (prevents overlapping points without O(N^2) CPU spike!)
  const stride = Math.max(1, Math.floor(N / 160));
  const minD2 = 0.0036; // 0.06^2
  for (let i = 0; i < N; i += stride) {
    const endJ = Math.min(N, i + 20);
    for (let j = i + 1; j < endJ; j++) {
      const dx = px[j] - px[i];
      const dy = py[j] - py[i];
      const dz = pz[j] - pz[i];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > 1e-6 && d2 < minD2) {
        const push = (minD2 - d2) * 0.22;
        vx[i] -= dx * push; vy[i] -= dy * push; vz[i] -= dz * push;
        vx[j] += dx * push; vy[j] += dy * push; vz[j] += dz * push;
      }
    }
  }

  // 4. Integrate with viscous damping + measure kinetic energy for auto-sleep
  let energy = 0;
  const damp = 0.84;
  for (let i = 0; i < N; i++) {
    vx[i] *= damp;
    vy[i] *= damp;
    vz[i] *= damp;
    px[i] += vx[i];
    py[i] += vy[i];
    pz[i] += vz[i];
    energy += vx[i] * vx[i] + vy[i] * vy[i] + vz[i] * vz[i];
  }

  st.physicsEnergy = energy;
  st.physicsStepsRemaining--;
  if (energy < 0.00008 && st.physicsStepsRemaining < 90) {
    st.physicsStepsRemaining = 0; // Sleep cleanly -> 0% physics CPU when settled!
  }
}

function _renderSpatialWorkspaceLegendAndControls() {
  const st = brainGalaxyState;
  const renderedMemories = (typeof graphData !== 'undefined' && graphData && graphData.nodes)
    ? graphData.nodes.filter(n => n.node_type === 'memory' || n.node_type === 'checkpoint').length
    : st.count;
  const totalMemories = (typeof graphData !== 'undefined' && graphData && graphData.stats && Number(graphData.stats.total_memories) > 0)
    ? Number(graphData.stats.total_memories)
    : renderedMemories;

  // Update top-right summary line (consistent with footer real active memory total + active filter counts)
  const summaryEl = document.getElementById('brainSpatialSummaryTxt');
  if (summaryEl) {
    const nowTxt = new Date().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
    const memLbl = totalMemories === 1 ? 'memória' : 'memórias';
    const projLbl = st.islands.length === 1 ? 'projeto' : 'projetos';
    const hasFilter = (st.timeFilterHours > 0) || (st.selectedCategory && st.selectedCategory !== 'all');
    if (hasFilter) {
      const nowEpoch = Date.now();
      let matchCnt = 0;
      for (let i = 0; i < st.count; i++) {
        if (_nodePassesSpatialFilters(st.nodes[i], nowEpoch)) matchCnt++;
      }
      summaryEl.textContent = `${matchCnt.toLocaleString('pt-PT')} / ${totalMemories.toLocaleString('pt-PT')} ${memLbl} (filtro) · ${st.islands.length} ${projLbl}`;
    } else {
      summaryEl.textContent = `${totalMemories.toLocaleString('pt-PT')} ${memLbl} · ${st.islands.length} ${projLbl} · sincronizado às ${nowTxt}`;
    }
  }

  // Update category filter dropdown dynamically with real categories
  const catSel = document.getElementById('brainSpatialCatSelect');
  if (catSel) {
    const catCounts = new Map();
    for (let i = 0; i < st.count; i++) {
      const c = String(st.nodes[i].category || 'general').toLowerCase();
      catCounts.set(c, (catCounts.get(c) || 0) + 1);
    }
    const prevCat = st.selectedCategory || 'all';
    const sortedCats = Array.from(catCounts.entries()).sort((a, b) => b[1] - a[1]);
    catSel.innerHTML = `<option value="all">Cat: Todas</option>` +
      sortedCats.map(([c, cnt]) => `<option value="${escapeHtml(c)}" ${c === prevCat ? 'selected' : ''}>${escapeHtml(c)} (${cnt})</option>`).join('');
    catSel.value = catCounts.has(prevCat) ? prevCat : 'all';
  }

  renderBrainLiveFeedList();

  // Update workspace filter dropdown
  const sel = document.getElementById('brainSpatialWsSelect');
  if (sel) {
    const prevVal = st.selectedWorkspace || 'all';
    sel.innerHTML = `<option value="all">Tudo (${st.islands.length})</option>` +
      st.islands.map(isl => `<option value="${escapeHtml(isl.key)}" ${isl.key === prevVal ? 'selected' : ''}>${escapeHtml(isl.key)} (${isl.count})</option>`).join('');
    sel.value = st.islandByKey.has(prevVal) ? prevVal : 'all';
  }

  // Render sleek bottom-left transparent workspace legend (exact GK OS style!)
  const leg = document.getElementById('tacticalLegendOverlay');
  if (leg) {
    const rowsHtml = st.islands.slice(0, 14).map(isl => {
      const isAct = st.selectedWorkspace === isl.key;
      return `
        <div class="spatial-legend-row ${isAct ? 'active' : ''}" data-ws-key="${escapeHtml(isl.key)}" onclick="focusBrainGalaxyWorkspace(this.dataset.wsKey)">
          <span class="spatial-legend-left">
            <span class="spatial-legend-dot" style="background:${isl.color.hex}; box-shadow:0 0 7px ${isl.color.hex};"></span>
            <span class="spatial-legend-name">${escapeHtml(isl.key)}</span>
          </span>
          <span class="spatial-legend-cnt">${isl.count.toLocaleString('pt-PT')}</span>
        </div>
      `;
    }).join('');
    leg.innerHTML = rowsHtml || '<div style="font-size:10px; color:#71717a;">Sem workspaces indexados</div>';
  }
}

function focusBrainGalaxyWorkspace(wsKey) {
  const st = brainGalaxyState;
  const key = String(wsKey || 'all').trim();
  if (!key || key === 'all' || st.selectedWorkspace === key) {
    st.selectedWorkspace = 'all';
    resetBrainGalaxyCamera(false);
  } else {
    const isl = st.islandByKey.get(key);
    if (!isl) return;
    st.selectedWorkspace = key;
    st.cam.autoOrbit = false;
    st.cam.targetPivotX = isl.x;
    st.cam.targetPivotY = isl.y;
    st.cam.targetPivotZ = isl.z;
    st.cam.targetDist = Math.max(1.25, isl.radius * 3.4);
    st.cam.targetPitch = 0.36;
    wakeBrainGalaxyPhysics(75, 0.008);
  }
  const sel = document.getElementById('brainSpatialWsSelect');
  if (sel) sel.value = st.selectedWorkspace;
  _renderSpatialWorkspaceLegendAndControls();
  startBrainGalaxy3DLoop();
}

function onBrainSpatialWsDropdownChange(val) {
  const st = brainGalaxyState;
  if (!val || val === 'all') {
    st.selectedWorkspace = 'all';
    resetBrainGalaxyCamera(false);
    _renderSpatialWorkspaceLegendAndControls();
    return;
  }
  st.selectedWorkspace = ''; // force select rather than toggle off
  focusBrainGalaxyWorkspace(val);
}

function setBrainSpatialSubMode(mode) {
  const st = brainGalaxyState;
  st.hologramMode = (mode === 'holograma');
  const bCer = document.getElementById('btnSpatialModeCerebro');
  const bHol = document.getElementById('btnSpatialModeHolograma');
  if (bCer) bCer.classList.toggle('active', !st.hologramMode);
  if (bHol) bHol.classList.toggle('active', st.hologramMode);
  wakeBrainGalaxyPhysics(60, 0.005);
  startBrainGalaxy3DLoop();
}

function toggleBrainSpatialLinks() {
  const st = brainGalaxyState;
  st.showLinks = !st.showLinks;
  const btn = document.getElementById('btnSpatialLinksToggle');
  if (btn) btn.classList.toggle('active', st.showLinks);
  startBrainGalaxy3DLoop();
}

function onBrainSpatialSearchInput(val) {
  const st = brainGalaxyState;
  const q = String(val || '').trim().toLowerCase();
  st.searchQuery = q;
  st.matchedIds.clear();
  if (!q) return;
  for (let i = 0; i < st.count; i++) {
    const n = st.nodes[i];
    if (
      n.label.toLowerCase().includes(q) ||
      n.workspace.toLowerCase().includes(q) ||
      n.category.toLowerCase().includes(q) ||
      n.tags.toLowerCase().includes(q) ||
      n.fact.toLowerCase().includes(q)
    ) {
      st.matchedIds.add(i);
    }
  }
  if (st.matchedIds.size > 0) {
    wakeBrainGalaxyPhysics(45, 0.003);
  }
}

function onBrainSpatialSearchEnter() {
  const st = brainGalaxyState;
  if (!st.matchedIds.size) return;
  const firstIdx = st.matchedIds.values().next().value;
  if (firstIdx !== undefined) {
    flyBrainGalaxyToNodeIdx(firstIdx);
  }
}

function flyBrainGalaxyToNodeIdx(idx) {
  const st = brainGalaxyState;
  if (idx < 0 || idx >= st.count) return;
  st.cam.autoOrbit = false;
  st.cam.targetPivotX = st.posX[idx];
  st.cam.targetPivotY = st.posY[idx];
  st.cam.targetPivotZ = st.posZ[idx];
  st.cam.targetDist = 1.05;
  st.cam.targetPitch = 0.28;
  st.selectedIdx = idx;
  wakeBrainGalaxyPhysics(60, 0.004);
  const node = st.nodes[idx];
  if (node && typeof renderTacticalProvenanceWidget === 'function') {
    renderTacticalProvenanceWidget(node);
  }
  startBrainGalaxy3DLoop();
}

function resetBrainGalaxyCamera(showMsg = true) {
  const c = brainGalaxyState.cam;
  c.targetPivotX = 0;
  c.targetPivotY = 0;
  c.targetPivotZ = 0;
  c.targetYaw = 0.0;
  c.targetPitch = 0.42;
  c.targetDist = 3.55;
  c.autoOrbit = true;
  brainGalaxyState.selectedWorkspace = 'all';
  brainGalaxyState.selectedIdx = -1;
  _renderSpatialWorkspaceLegendAndControls();
  if (showMsg && typeof showToast === 'function') {
    showToast('⟳ Vista galáctica 3D recentrada');
  }
}

function clearBrainSpatialAnswer() {
  brainGalaxyState.answerBeams = [];
  brainGalaxyState.answerQuery = '';
  const box = document.getElementById('brainSpatialAnswerCard');
  if (box) box.classList.remove('open');
}

async function submitBrainSpatialAskUI() {
  const input = document.getElementById('brainSpatialAskInput');
  const btn = document.getElementById('btnBrainSpatialAsk');
  const box = document.getElementById('brainSpatialAnswerCard');
  const bodyEl = document.getElementById('brainSpatialAnswerBody');
  const metaEl = document.getElementById('brainSpatialAnswerMeta');
  const q = (input ? input.value : '').trim();
  if (!q) return;

  if (btn) { btn.disabled = true; btn.textContent = '…'; }
  if (box) box.classList.add('open');
  if (metaEl) metaEl.textContent = 'A consultar Neural Cortex 4 Camadas + HippoRAG 2-Hop...';
  if (bodyEl) bodyEl.innerHTML = '<div style="color:#7dd3fc; font-size:11px; padding:6px 0;">✦ A traçar feixes sinápticos no Cérebro 3D...</div>';

  const st = brainGalaxyState;
  const wsParam = (st.selectedWorkspace && st.selectedWorkspace !== 'all') ? st.selectedWorkspace : 'all';

  try {
    const [nRes, hRes] = await Promise.all([
      fetch(`/api/v11/neural/search?q=${encodeURIComponent(q)}&workspace=${encodeURIComponent(wsParam)}&top_k=6&rerank=1&mlp=1`).then(r => r.json()).catch(() => null),
      fetch(`/api/v10/hipporag?q=${encodeURIComponent(q)}&workspace=${encodeURIComponent(wsParam)}&top_k=4&hops=2`).then(r => r.json()).catch(() => null)
    ]);

    const neuralItems = (nRes && Array.isArray(nRes.results)) ? nRes.results : [];
    const hippoItems = (hRes && Array.isArray(hRes.results)) ? hRes.results.filter(r => r && r.is_multi_hop) : [];

    // Map returned memory IDs to 3D galaxy particle indices & fire luminous provenance beams!
    const beams = [];
    const seenBeamIds = new Set();
    const matchToNodeIdx = (item) => {
      const dbId = Number(item.id || item.memory_id || 0);
      if (dbId && st._dbIdToIdx && st._dbIdToIdx.has(dbId)) return st._dbIdToIdx.get(dbId);
      const tLow = String(item.topic || '').trim().toLowerCase();
      if (tLow) {
        for (let i = 0; i < st.count; i++) {
          if (st.nodes[i].label.toLowerCase() === tLow) return i;
        }
      }
      // Fallback: pick first node in the same workspace island
      const ws = String(item.workspace || 'global').toLowerCase();
      for (let i = 0; i < st.count; i++) {
        if (st.nodes[i].workspace.toLowerCase() === ws) return i;
      }
      return -1;
    };

    neuralItems.forEach((item, idx) => {
      const dbId = Number(item.id || 0);
      if (dbId && seenBeamIds.has(dbId)) return;
      if (dbId) seenBeamIds.add(dbId);
      const nIdx = matchToNodeIdx(item);
      const col = (nIdx >= 0 && st.nodes[nIdx]) ? st.nodes[nIdx].islandColor.hex : '#38bdf8';
      beams.push({
        nodeIdx: nIdx,
        dbId,
        topic: item.topic || 'Memória',
        fact: String(item.fact || ''),
        workspace: item.workspace || 'global',
        cos: Number(item.neural_cosine || 0),
        cross: Number(item.cross_score || 0),
        mlp: Number(item.mlp_score || 0),
        isMultiHop: false,
        color: col,
        rank: idx + 1
      });
    });

    hippoItems.slice(0, 2).forEach(item => {
      const dbId = Number(item.id || 0);
      if (dbId && seenBeamIds.has(dbId)) return;
      if (dbId) seenBeamIds.add(dbId);
      const nIdx = matchToNodeIdx(item);
      beams.push({
        nodeIdx: nIdx,
        dbId,
        topic: item.topic || 'Descoberta 2-Hop',
        fact: String(item.path_reason || item.fact || ''),
        workspace: item.workspace || 'global',
        ppr: Number(item.ppr_score || 0),
        isMultiHop: true,
        color: '#a78bfa',
        rank: beams.length + 1
      });
    });

    st.answerBeams = beams;
    st.answerQuery = q;
    wakeBrainGalaxyPhysics(110, 0.012);

    // Smoothly frame the top answering galaxy while keeping central core visible
    const topValid = beams.find(b => b.nodeIdx >= 0);
    if (topValid) {
      const ti = topValid.nodeIdx;
      st.cam.autoOrbit = false;
      st.cam.targetPivotX = st.posX[ti] * 0.45;
      st.cam.targetPivotY = st.posY[ti] * 0.35;
      st.cam.targetPivotZ = st.posZ[ti] * 0.45;
      st.cam.targetDist = 2.65;
    }

    const intentLbl = (nRes && nRes.intent && nRes.intent.intent) ? nRes.intent.intent : 'semantic';
    const msLbl = nRes && nRes.elapsed_ms ? `${Number(nRes.elapsed_ms).toFixed(0)}ms` : 'live';
    if (metaEl) {
      metaEl.innerHTML = `<span>✦ ${beams.length} fontes iluminadas no Cérebro 3D</span> · <span style="color:#7dd3fc;">${escapeHtml(intentLbl)}</span> · <span>${msLbl}</span>`;
    }

    if (bodyEl) {
      if (!beams.length) {
        bodyEl.innerHTML = '<div style="color:#94a3b8; font-size:11px; padding:4px 0;">Nenhuma memória relevante encontrada para esta pergunta.</div>';
      } else {
        bodyEl.innerHTML = beams.map(b => `
          <div class="spatial-answer-row" data-nidx="${b.nodeIdx}" onclick="if(Number(this.dataset.nidx)>=0) flyBrainGalaxyToNodeIdx(Number(this.dataset.nidx))">
            <div class="spatial-answer-top">
              <span style="display:inline-flex; align-items:center; gap:6px; min-width:0;">
                <span class="spatial-legend-dot" style="background:${b.color}; box-shadow:0 0 6px ${b.color};"></span>
                <strong style="color:#f8fafc; font-size:11px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(b.topic)}</strong>
                <span style="color:#94a3b8; font-size:9.5px; flex-shrink:0;">${escapeHtml(b.workspace)}</span>
              </span>
              <span style="font-family:var(--font-mono); font-size:9px; color:${b.isMultiHop ? '#c4b5fd' : '#7dd3fc'}; white-space:nowrap; flex-shrink:0;">
                ${b.isMultiHop ? `⚡ 2-Hop PPR ${(b.ppr || 0).toFixed(3)}` : `MLP ${(b.mlp || 0).toFixed(2)} · Cos ${(b.cos || 0).toFixed(2)}`}
              </span>
            </div>
            <div style="color:#a1a1aa; font-size:10px; line-height:1.35; margin-top:2px;">${escapeHtml(b.fact.slice(0, 175))}</div>
          </div>
        `).join('');
      }
    }
    startBrainGalaxy3DLoop();
  } catch (_err) {
    if (bodyEl) bodyEl.innerHTML = '<div style="color:#fda4af; font-size:11px;">Erro ao consultar o Cérebro Neural.</div>';
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '↑'; }
  }
}

function _bindBrainGalaxyInteractions() {
  const st = brainGalaxyState;
  if (st.bound) return;
  const cvs = document.getElementById('tacticalGraphCanvas');
  if (!cvs) return;
  st.bound = true;

  cvs.addEventListener('contextmenu', ev => ev.preventDefault());

  cvs.addEventListener('mousedown', ev => {
    st.dragging = true;
    st.dragDist = 0;
    st.lastPtr = { x: ev.clientX, y: ev.clientY };
    st.cam.autoOrbit = false;
    const isPan = ev.button === 2 || ev.button === 1 || ev.shiftKey;
    st.dragMode = isPan ? 'pan' : 'orbit';
    cvs.classList.add('is-dragging');
    if (typeof lastUserActivityMs !== 'undefined') lastUserActivityMs = performance.now();
  });

  window.addEventListener('mouseup', () => {
    if (!st.dragging) return;
    st.dragging = false;
    cvs.classList.remove('is-dragging');
  });

  cvs.addEventListener('mousemove', ev => {
    const rect = cvs.getBoundingClientRect();
    const mx = ev.clientX - rect.left;
    const my = ev.clientY - rect.top;
    st.mousePos.x = mx;
    st.mousePos.y = my;
    if (typeof lastUserActivityMs !== 'undefined') lastUserActivityMs = performance.now();

    if (st.dragging) {
      const dx = ev.clientX - st.lastPtr.x;
      const dy = ev.clientY - st.lastPtr.y;
      st.dragDist += Math.hypot(dx, dy);
      st.lastPtr = { x: ev.clientX, y: ev.clientY };
      if (st.dragMode === 'pan') {
        const cosY = Math.cos(st.cam.targetYaw);
        const sinY = Math.sin(st.cam.targetYaw);
        const cosP = Math.cos(st.cam.targetPitch);
        const sinP = Math.sin(st.cam.targetPitch);
        const sp = Math.max(0.0018, st.cam.targetDist * 0.00145);
        // True 1:1 screen-plane panning along camera orthonormal right & down vectors
        const rightX = cosY, rightZ = -sinY;
        const downX = -sinY * sinP, downY = cosP, downZ = -cosY * sinP;
        st.cam.targetPivotX = Math.max(-4.5, Math.min(4.5, st.cam.targetPivotX - (rightX * dx + downX * dy) * sp));
        st.cam.targetPivotY = Math.max(-3.0, Math.min(3.0, st.cam.targetPivotY - (downY * dy) * sp));
        st.cam.targetPivotZ = Math.max(-4.5, Math.min(4.5, st.cam.targetPivotZ - (rightZ * dx + downZ * dy) * sp));
      } else {
        st.cam.targetYaw += dx * 0.0058;
        st.cam.targetPitch = Math.max(-1.15, Math.min(1.28, st.cam.targetPitch + dy * 0.0052));
      }
      return;
    }

    // Hit-test closest visible star
    let bestIdx = -1;
    let bestD = 14;
    for (let i = 0; i < st.count; i++) {
      if (!st.scrVis[i]) continue;
      const d = Math.hypot(mx - st.scrX[i], my - st.scrY[i]);
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    st.hoveredIdx = bestIdx;

    // If not hovering a specific star, check island label / center hover
    let hovIsl = null;
    if (bestIdx < 0) {
      for (let k = 0; k < st.islands.length; k++) {
        const isl = st.islands[k];
        if (!isl.visible) continue;
        if (Math.hypot(mx - isl.sx, my - isl.sy) < Math.max(24, isl.radius * 78 * isl.scale)) {
          hovIsl = isl.key;
          break;
        }
      }
    }
    st.hoveredIslandKey = hovIsl;
    cvs.style.cursor = (bestIdx >= 0 || hovIsl) ? 'pointer' : 'grab';

    // Update clean floating hover tooltip
    const tip = document.getElementById('brainSpatialTooltip');
    if (tip) {
      if (bestIdx >= 0) {
        const nd = st.nodes[bestIdx];
        tip.innerHTML = `
          <div style="display:flex; align-items:center; gap:6px; margin-bottom:2px;">
            <span class="spatial-legend-dot" style="background:${nd.islandColor.hex};"></span>
            <strong style="color:#f8fafc; font-size:11px;">${escapeHtml(nd.label.slice(0, 56))}</strong>
          </div>
          <div style="color:#7dd3fc; font-size:9px; font-family:var(--font-mono); margin-bottom:3px;">${escapeHtml(nd.workspace)} · ${escapeHtml(nd.category)} · imp ${nd.importance}</div>
          <div style="color:#a1a1aa; font-size:9.5px; line-height:1.3;">${escapeHtml(nd.fact.slice(0, 140))}</div>
        `;
        const left = Math.min(rect.width - 270, Math.max(12, mx + 14));
        const top = Math.min(rect.height - 96, Math.max(12, my - 14));
        tip.style.left = left + 'px';
        tip.style.top = top + 'px';
        tip.style.display = 'block';
      } else {
        tip.style.display = 'none';
      }
    }
  });

  cvs.addEventListener('mouseleave', () => {
    st.hoveredIdx = -1;
    st.hoveredIslandKey = null;
    const tip = document.getElementById('brainSpatialTooltip');
    if (tip) tip.style.display = 'none';
  });

  cvs.addEventListener('click', () => {
    if (st.dragDist >= 6) return;
    if (st.hoveredIdx >= 0) {
      st.selectedIdx = st.hoveredIdx;
      const picked = st.nodes[st.hoveredIdx];
      const match = (typeof activeNodes !== 'undefined' ? activeNodes : []).find(a => a.id === picked.id) || picked.rawNode;
      if (match && typeof selectNode === 'function') {
        selectNode(match, false, true);
      }
      if (typeof renderTacticalProvenanceWidget === 'function') {
        renderTacticalProvenanceWidget(picked);
      }
      wakeBrainGalaxyPhysics(45, 0.004);
    } else if (st.hoveredIslandKey) {
      focusBrainGalaxyWorkspace(st.hoveredIslandKey);
    }
  });

  cvs.addEventListener('dblclick', () => {
    if (st.hoveredIdx >= 0) {
      flyBrainGalaxyToNodeIdx(st.hoveredIdx);
    } else if (st.hoveredIslandKey) {
      focusBrainGalaxyWorkspace(st.hoveredIslandKey);
    }
  });

  cvs.addEventListener('wheel', ev => {
    ev.preventDefault();
    st.cam.autoOrbit = false;
    const now = performance.now();
    if (typeof lastUserActivityMs !== 'undefined') lastUserActivityMs = now;

    const rect = cvs.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    const mx = ev.clientX - rect.left;
    const my = ev.clientY - rect.top;
    st.mousePos.x = mx;
    st.mousePos.y = my;

    const c = st.cam;
    const oldDist = c.targetDist;
    const zoomIn = ev.deltaY < 0;
    const stepRatio = Math.min(0.24, Math.max(0.07, Math.abs(ev.deltaY) * 0.0012));
    const factor = zoomIn ? (1 - stepRatio) : (1 + stepRatio * 1.08);
    const newDist = Math.max(0.45, Math.min(8.5, oldDist * factor));
    if (Math.abs(newDist - oldDist) < 1e-4) return;

    // Exact 3D Zoom-to-Cursor: keep the 3D star, galaxy island, or galactic-plane point under cursor locked under the pointer!
    const cx = w * 0.50;
    const cy = h * 0.50;
    const focal = Math.min(w * 0.56, h * 1.18);
    const ndx = (mx - cx) / Math.max(1, focal);
    const ndy = (my - cy) / Math.max(1, focal);

    const cosY = Math.cos(c.targetYaw), sinY = Math.sin(c.targetYaw);
    const cosP = Math.cos(c.targetPitch), sinP = Math.sin(c.targetPitch);
    const rightX = cosY, rightY = 0, rightZ = -sinY;
    const downX = -sinY * sinP, downY = cosP, downZ = -cosY * sinP;
    const fwdX = sinY * cosP, fwdY = sinP, fwdZ = cosY * cosP;

    // Default anchor: exact 3D point on the pivot focal plane directly under cursor
    let anchorX = c.targetPivotX + (rightX * ndx + downX * ndy) * oldDist;
    let anchorY = c.targetPivotY + (rightY * ndx + downY * ndy) * oldDist;
    let anchorZ = c.targetPivotZ + (rightZ * ndx + downZ * ndy) * oldDist;

    if (zoomIn && st.hoveredIdx >= 0 && st.hoveredIdx < st.count) {
      // Laser-lock onto the exact 3D memory star under the mouse pointer!
      anchorX = st.posX[st.hoveredIdx];
      anchorY = st.posY[st.hoveredIdx];
      anchorZ = st.posZ[st.hoveredIdx];
    } else {
      // Ray-intersect galactic plane (or hovered island's plane) when camera isn't edge-on
      const camX = c.targetPivotX - fwdX * oldDist;
      const camY = c.targetPivotY - fwdY * oldDist;
      const camZ = c.targetPivotZ - fwdZ * oldDist;
      const rdx = fwdX + rightX * ndx + downX * ndy;
      const rdy = fwdY + rightY * ndx + downY * ndy;
      const rdz = fwdZ + rightZ * ndx + downZ * ndy;
      const planeY = (st.hoveredIslandKey && st.islandByKey.has(st.hoveredIslandKey))
        ? st.islandByKey.get(st.hoveredIslandKey).y
        : c.targetPivotY;
      if (Math.abs(rdy) > 0.16) {
        const tHit = (planeY - camY) / rdy;
        if (tHit > 0.35 && tHit < 9.5) {
          const hx = camX + rdx * tHit;
          const hz = camZ + rdz * tHit;
          if (Math.hypot(hx, hz) < 5.5) {
            anchorX = hx;
            anchorY = planeY;
            anchorZ = hz;
          }
        }
      }
    }

    const alpha = 1 - (newDist / oldDist); // >0 zooming in toward anchor, <0 zooming out
    c.targetPivotX = Math.max(-4.5, Math.min(4.5, c.targetPivotX + (anchorX - c.targetPivotX) * alpha));
    c.targetPivotY = Math.max(-3.0, Math.min(3.0, c.targetPivotY + (anchorY - c.targetPivotY) * alpha));
    c.targetPivotZ = Math.max(-4.5, Math.min(4.5, c.targetPivotZ + (anchorZ - c.targetPivotZ) * alpha));

    // When zooming far out past overview distance, gently re-center toward galactic core so you never get lost
    if (!zoomIn && newDist > 4.2) {
      const pull = Math.min(0.24, (newDist - 4.2) * 0.08);
      c.targetPivotX *= (1 - pull);
      c.targetPivotY *= (1 - pull);
      c.targetPivotZ *= (1 - pull);
    }

    c.targetDist = newDist;
    st.zoomReticle = { x: mx, y: my, untilMs: now + 380, zoomIn };
    startBrainGalaxy3DLoop();
  }, { passive: false });

  window.addEventListener('keydown', ev => {
    if (typeof activeMainView === 'undefined' || activeMainView !== 'graph' || brainViewStyle !== 'tactical') return;
    const tag = (ev.target && ev.target.tagName) ? ev.target.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || ev.ctrlKey || ev.metaKey) return;
    const k = ev.key.toLowerCase();
    if (k === 'r') {
      resetBrainGalaxyCamera(true);
      return;
    }
    if (k === ' ') {
      ev.preventDefault();
      if (typeof window.toggleTacticalAutoOrbit === 'function') window.toggleTacticalAutoOrbit();
      return;
    }
    if (k === '+' || k === '=') {
      st.cam.autoOrbit = false;
      st.cam.targetDist = Math.max(0.45, st.cam.targetDist * 0.86);
      startBrainGalaxy3DLoop();
      return;
    }
    if (k === '-' || k === '_') {
      st.cam.autoOrbit = false;
      st.cam.targetDist = Math.min(8.5, st.cam.targetDist * 1.15);
      startBrainGalaxy3DLoop();
      return;
    }
    if (['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
      st.keysDown.add(k);
      st.cam.autoOrbit = false;
    }
  });

  window.addEventListener('keyup', ev => st.keysDown.delete(ev.key.toLowerCase()));
  window.addEventListener('blur', () => st.keysDown.clear());
}

function _scheduleBrainGalaxyFrame(delayMs) {
  const st = brainGalaxyState;
  if (document.hidden || typeof activeMainView === 'undefined' || activeMainView !== 'graph' || brainViewStyle !== 'tactical') {
    st.running = false;
    return;
  }
  if (delayMs <= 0) {
    requestAnimationFrame(renderBrainGalaxy3D);
  } else {
    if (st.timer) clearTimeout(st.timer);
    st.timer = setTimeout(() => {
      st.timer = null;
      if (!document.hidden && activeMainView === 'graph' && brainViewStyle === 'tactical') {
        requestAnimationFrame(renderBrainGalaxy3D);
      } else {
        st.running = false;
      }
    }, delayMs);
  }
}

function startBrainGalaxy3DLoop() {
  const st = brainGalaxyState;
  if (!st.count && typeof graphData !== 'undefined' && graphData && graphData.nodes && graphData.nodes.length) {
    buildBrainGalaxy3DScene();
  }
  if (st.running || document.hidden) return;
  st.running = true;
  requestAnimationFrame(renderBrainGalaxy3D);
}

function stopBrainGalaxy3DLoop() {
  brainGalaxyState.running = false;
  if (brainGalaxyState.timer) {
    clearTimeout(brainGalaxyState.timer);
    brainGalaxyState.timer = null;
  }
}

function renderBrainGalaxy3D() {
  const st = brainGalaxyState;
  if (document.hidden || typeof activeMainView === 'undefined' || activeMainView !== 'graph' || brainViewStyle !== 'tactical') {
    st.running = false;
    return;
  }

  const cvs = document.getElementById('tacticalGraphCanvas');
  if (!cvs || !cvs.parentElement) {
    st.running = false;
    return;
  }
  const w = cvs.parentElement.clientWidth;
  const h = cvs.parentElement.clientHeight;
  if (w <= 0 || h <= 0) {
    _scheduleBrainGalaxyFrame(350);
    return;
  }

  const dpr = Math.min(window.devicePixelRatio || 1, 1.35);
  const expW = Math.round(w * dpr);
  const expH = Math.round(h * dpr);
  if (Math.abs(cvs.width - expW) > 4 || Math.abs(cvs.height - expH) > 4) {
    cvs.width = expW;
    cvs.height = expH;
  }
  const ctx = cvs.getContext('2d');
  if (!ctx) {
    st.running = false;
    return;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const nowMs = performance.now();
  const idleMs = nowMs - (typeof lastUserActivityMs !== 'undefined' ? lastUserActivityMs : 0);
  const ecoIdle = typeof isEcoGpuIdle === 'function' && isEcoGpuIdle();
  const hasFreshPulses = st.freshPulses && st.freshPulses.size > 0;
  const hasReticle = st.zoomReticle && nowMs < st.zoomReticle.untilMs;
  const activeInteraction = st.dragging || st.keysDown.size > 0 || idleMs < 2500 || st.answerBeams.length > 0 || st.physicsStepsRemaining > 0 || hasFreshPulses || hasReticle;

  // Step 3D SoA Physics (automatically sleeps at 0% CPU once particles settle!)
  _stepBrainGalaxyPhysics();

  // Keyboard smooth free-flight
  const c = st.cam;
  if (st.keysDown.size > 0) {
    const cosY = Math.cos(c.targetYaw);
    const sinY = Math.sin(c.targetYaw);
    const step = 0.04;
    if (st.keysDown.has('w') || st.keysDown.has('arrowup')) c.targetDist = Math.max(0.55, c.targetDist - step * 1.4);
    if (st.keysDown.has('s') || st.keysDown.has('arrowdown')) c.targetDist = Math.min(8.5, c.targetDist + step * 1.4);
    if (st.keysDown.has('a') || st.keysDown.has('arrowleft')) { c.targetPivotX -= cosY * step; c.targetPivotZ += sinY * step; }
    if (st.keysDown.has('d') || st.keysDown.has('arrowright')) { c.targetPivotX += cosY * step; c.targetPivotZ -= sinY * step; }
    if (st.keysDown.has('q')) c.targetPivotY -= step;
    if (st.keysDown.has('e')) c.targetPivotY += step;
  } else if (c.autoOrbit && !st.dragging && !ecoIdle) {
    c.targetYaw += 0.0012;
  }

  c.pivotX += (c.targetPivotX - c.pivotX) * 0.11;
  c.pivotY += (c.targetPivotY - c.pivotY) * 0.11;
  c.pivotZ += (c.targetPivotZ - c.pivotZ) * 0.11;
  c.yaw += (c.targetYaw - c.yaw) * 0.12;
  c.pitch += (c.targetPitch - c.pitch) * 0.12;
  c.dist += (c.targetDist - c.dist) * 0.12;
  _updateGalaxyCameraFromOrbit();

  st.tick += ecoIdle ? 0.012 : 0.022;

  const cosY = Math.cos(c.yaw);
  const sinY = Math.sin(c.yaw);
  const cosP = Math.cos(c.pitch);
  const sinP = Math.sin(c.pitch);
  const cx = w * 0.50;
  const cy = h * 0.50;
  const focal = Math.min(w * 0.56, h * 1.18);

  // 1. Deep space pitch-black void + ultra-subtle starfield
  ctx.fillStyle = '#030508';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#cbd5e1';
  for (let i = 0; i < st.bgStars.length; i++) {
    const bs = st.bgStars[i];
    ctx.globalAlpha = bs.a;
    ctx.fillRect(bs.u * w, bs.v * h, bs.sz, bs.sz);
  }
  ctx.globalAlpha = 1;

  // Project Central Core (0, 0, 0)
  const coreP = _projectGalaxy3D(0, 0, 0, cx, cy, c.x, c.y, c.z, cosY, sinY, cosP, sinP, focal);

  // 2. Concentric 3D Galactic Plane Orbital Rings (subtle elegance, boosted in Holograma mode)
  const ringRadii = st.hologramMode ? [0.75, 1.35, 1.95, 2.55] : [1.05, 1.72, 2.40];
  ctx.strokeStyle = st.hologramMode ? 'rgba(56, 189, 248, 0.16)' : 'rgba(148, 163, 184, 0.065)';
  ctx.lineWidth = st.hologramMode ? 0.9 : 0.7;
  const ringSegs = 56;
  ctx.beginPath();
  for (let ri = 0; ri < ringRadii.length; ri++) {
    const rad = ringRadii[ri];
    let started = false;
    for (let s = 0; s <= ringSegs; s++) {
      const a = (s / ringSegs) * Math.PI * 2;
      const p = _projectGalaxy3D(Math.cos(a) * rad * 1.12, 0.02, Math.sin(a) * rad * 0.74, cx, cy, c.x, c.y, c.z, cosY, sinY, cosP, sinP, focal);
      if (!p) { started = false; continue; }
      if (!started) { ctx.moveTo(p.sx, p.sy); started = true; }
      else ctx.lineTo(p.sx, p.sy);
    }
  }
  ctx.stroke();

  // 3. Project Workspace Islands + draw subtle local elliptical halo & orbital ring per island
  for (let k = 0; k < st.islands.length; k++) {
    const isl = st.islands[k];
    const ip = _projectGalaxy3D(isl.x, isl.y, isl.z, cx, cy, c.x, c.y, c.z, cosY, sinY, cosP, sinP, focal);
    if (!ip || ip.sx < -160 || ip.sx > w + 160 || ip.sy < -160 || ip.sy > h + 160) {
      isl.visible = false;
      continue;
    }
    isl.visible = true;
    isl.sx = ip.sx;
    isl.sy = ip.sy;
    isl.rz = ip.rz;
    isl.scale = ip.scale;

    const isFocusedWs = st.selectedWorkspace === 'all' || st.selectedWorkspace === isl.key;
    const dimFactor = isFocusedWs ? 1.0 : 0.22;

    // Soft colored nebula glow behind each island + dense volumetric sub-cluster spheres (GK OS look!)
    const glowR = Math.max(24, Math.min(130, isl.radius * 125 * ip.scale));
    const grad = ctx.createRadialGradient(ip.sx, ip.sy, 2, ip.sx, ip.sy, glowR);
    grad.addColorStop(0, `rgba(${isl.color.rgb}, ${(0.18 * dimFactor).toFixed(3)})`);
    grad.addColorStop(0.55, `rgba(${isl.color.rgb}, ${(0.05 * dimFactor).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(3, 5, 8, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(ip.sx, ip.sy, glowR, 0, Math.PI * 2);
    ctx.fill();

    // Volumetric globular sub-cluster halos (top 3 category spheres per workspace)
    const maxSubGlows = Math.min(3, isl.subClusters.length);
    for (let si = 0; si < maxSubGlows; si++) {
      const sc = isl.subClusters[si];
      if (sc.count < 3) continue;
      const sp = _projectGalaxy3D(sc.cx, sc.cy, sc.cz, cx, cy, c.x, c.y, c.z, cosY, sinY, cosP, sinP, focal);
      if (!sp) continue;
      const sr = Math.max(12, Math.min(54, sc.spread * 110 * sp.scale));
      const sg = ctx.createRadialGradient(sp.sx, sp.sy, 1, sp.sx, sp.sy, sr);
      sg.addColorStop(0, `rgba(${isl.color.rgb}, ${(0.24 * dimFactor).toFixed(3)})`);
      sg.addColorStop(0.6, `rgba(${isl.color.rgb}, ${(0.06 * dimFactor).toFixed(3)})`);
      sg.addColorStop(1, 'rgba(3, 5, 8, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(sp.sx, sp.sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Fine 3D elliptical orbit ring encircling each workspace island (exact GK OS signature!)
    ctx.strokeStyle = `rgba(${isl.color.rgb}, ${((st.hologramMode ? 0.34 : 0.16) * dimFactor).toFixed(3)})`;
    ctx.lineWidth = st.hoveredIslandKey === isl.key ? 1.25 : 0.7;
    ctx.beginPath();
    let started = false;
    const rIsl = isl.radius * 1.18;
    for (let s = 0; s <= 28; s++) {
      const a = (s / 28) * Math.PI * 2;
      const ox = isl.x + Math.cos(a) * rIsl;
      const oz = isl.z + Math.sin(a) * rIsl * 0.82;
      const oy = isl.y + Math.sin(a + isl.ringTilt) * 0.04;
      const op = _projectGalaxy3D(ox, oy, oz, cx, cy, c.x, c.y, c.z, cosY, sinY, cosP, sinP, focal);
      if (!op) { started = false; continue; }
      if (!started) { ctx.moveTo(op.sx, op.sy); started = true; }
      else ctx.lineTo(op.sx, op.sy);
    }
    ctx.stroke();

    // Core -> Island graceful parabolic filament
    if (st.showLinks && coreP) {
      const midX = isl.x * 0.5;
      const midZ = isl.z * 0.5;
      const midY = Math.min(0, isl.y) - (0.24 + isl.radius * 0.35);
      const mp = _projectGalaxy3D(midX, midY, midZ, cx, cy, c.x, c.y, c.z, cosY, sinY, cosP, sinP, focal);
      if (mp) {
        ctx.strokeStyle = `rgba(186, 230, 253, ${((st.hologramMode ? 0.22 : 0.11) * dimFactor).toFixed(3)})`;
        ctx.lineWidth = 0.75;
        ctx.beginPath();
        ctx.moveTo(coreP.sx, coreP.sy);
        ctx.quadraticCurveTo(mp.sx, mp.sy, ip.sx, ip.sy);
        ctx.stroke();
      }
    }
  }

  // 4. Project all N particles in SoA arrays
  const N = st.count;
  const px = st.posX, py = st.posY, pz = st.posZ;
  const sx = st.scrX, sy = st.scrY, sz = st.scrZ, ss = st.scrScale, sv = st.scrVis;
  for (let i = 0; i < N; i++) {
    const p = _projectGalaxy3D(px[i], py[i], pz[i], cx, cy, c.x, c.y, c.z, cosY, sinY, cosP, sinP, focal);
    if (p && p.sx >= -40 && p.sx <= w + 40 && p.sy >= -40 && p.sy <= h + 40) {
      sv[i] = 1;
      sx[i] = p.sx;
      sy[i] = p.sy;
      sz[i] = p.rz;
      ss[i] = p.scale;
    } else {
      sv[i] = 0;
    }
  }

  // 5. Draw Graceful High-Arching Parabolic Inter-Island Bridges (batched single path!)
  if (st.showLinks && st.interLinks.length) {
    ctx.strokeStyle = st.hologramMode ? 'rgba(125, 211, 252, 0.24)' : 'rgba(226, 232, 240, 0.14)';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    for (let k = 0; k < st.interLinks.length; k++) {
      const e = st.interLinks[k];
      if (!sv[e.s] || !sv[e.t]) continue;
      const mx3 = (px[e.s] + px[e.t]) * 0.5;
      const mz3 = (pz[e.s] + pz[e.t]) * 0.5;
      const dist3 = Math.hypot(px[e.s] - px[e.t], pz[e.s] - pz[e.t]);
      const my3 = Math.min(py[e.s], py[e.t]) - Math.min(0.65, 0.18 + dist3 * 0.16);
      const mp = _projectGalaxy3D(mx3, my3, mz3, cx, cy, c.x, c.y, c.z, cosY, sinY, cosP, sinP, focal);
      if (!mp) continue;
      ctx.moveTo(sx[e.s], sy[e.s]);
      ctx.quadraticCurveTo(mp.sx, mp.sy, sx[e.t], sy[e.t]);
    }
    ctx.stroke();

    // Subtle travelling white light pulses along parabolic bridges
    ctx.fillStyle = '#e0f2fe';
    for (let p = 0; p < st.pulses.length; p++) {
      const pl = st.pulses[p];
      if (!ecoIdle) {
        pl.t += pl.speed * pl.dir;
        if (pl.t > 1) pl.t = 0;
        if (pl.t < 0) pl.t = 1;
      }
      const e = st.interLinks[pl.idx];
      if (!e || !sv[e.s] || !sv[e.t]) continue;
      const mx3 = (px[e.s] + px[e.t]) * 0.5;
      const mz3 = (pz[e.s] + pz[e.t]) * 0.5;
      const dist3 = Math.hypot(px[e.s] - px[e.t], pz[e.s] - pz[e.t]);
      const my3 = Math.min(py[e.s], py[e.t]) - Math.min(0.65, 0.18 + dist3 * 0.16);
      const t = pl.t;
      const u = 1 - t;
      const bx = u * u * px[e.s] + 2 * u * t * mx3 + t * t * px[e.t];
      const by = u * u * py[e.s] + 2 * u * t * my3 + t * t * py[e.t];
      const bz = u * u * pz[e.s] + 2 * u * t * mz3 + t * t * pz[e.t];
      const bp = _projectGalaxy3D(bx, by, bz, cx, cy, c.x, c.y, c.z, cosY, sinY, cosP, sinP, focal);
      if (bp) {
        ctx.fillRect(bp.sx - 1.2, bp.sy - 1.2, 2.4, 2.4);
      }
    }
  }

  // 6. Draw Intra-Island Synapses (batched — super subtle crystalline web inside zoomed/focused islands)
  if (st.showLinks && st.localLinks.length) {
    ctx.strokeStyle = st.hologramMode ? 'rgba(56, 189, 248, 0.16)' : 'rgba(203, 213, 225, 0.08)';
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    for (let k = 0; k < st.localLinks.length; k++) {
      const e = st.localLinks[k];
      if (!sv[e.s] || !sv[e.t]) continue;
      ctx.moveTo(sx[e.s], sy[e.s]);
      ctx.lineTo(sx[e.t], sy[e.t]);
    }
    ctx.stroke();
  }

  // 7. Central Radiant Cyan/White Engram Core + 3 Atomic Gyroscopic Rings (exact GK OS centerpiece!)
  if (coreP) {
    const pulse = 1 + Math.sin(st.tick * 2.0) * 0.07;
    const coreR = Math.max(10, Math.min(34, 15 * coreP.scale * pulse));

    // Volumetric cyan/ice aura
    const cg = ctx.createRadialGradient(coreP.sx, coreP.sy, 1, coreP.sx, coreP.sy, coreR * 4.2);
    cg.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
    cg.addColorStop(0.16, 'rgba(165, 243, 252, 0.92)');
    cg.addColorStop(0.38, 'rgba(56, 189, 248, 0.42)');
    cg.addColorStop(0.70, 'rgba(14, 165, 233, 0.10)');
    cg.addColorStop(1, 'rgba(3, 5, 8, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(coreP.sx, coreP.sy, coreR * 4.2, 0, Math.PI * 2);
    ctx.fill();

    // 3 tilted rotating 3D atomic rings around the core
    const atomRings = [
      { r: 0.34, rx: 0.92, ry: st.tick * 0.55,       rz: 0.42,  col: 'rgba(186, 230, 253, 0.58)', lw: 1.05 },
      { r: 0.42, rx: -0.78, ry: -st.tick * 0.42 + 1, rz: -0.58, col: 'rgba(125, 211, 252, 0.44)', lw: 0.9 },
      { r: 0.50, rx: 0.35, ry: st.tick * 0.28 + 2.2, rz: 0.85,  col: 'rgba(241, 245, 249, 0.28)', lw: 0.75 }
    ];
    for (let ar = 0; ar < atomRings.length; ar++) {
      const rd = atomRings[ar];
      const cosRx = Math.cos(rd.rx), sinRx = Math.sin(rd.rx);
      const cosRy = Math.cos(rd.ry), sinRy = Math.sin(rd.ry);
      const cosRz = Math.cos(rd.rz), sinRz = Math.sin(rd.rz);
      ctx.strokeStyle = rd.col;
      ctx.lineWidth = rd.lw;
      ctx.beginPath();
      let started = false;
      for (let s = 0; s <= 36; s++) {
        const a = (s / 36) * Math.PI * 2;
        const x0 = Math.cos(a) * rd.r;
        const z0 = Math.sin(a) * rd.r;
        // Tilt X -> Spin Y -> Roll Z
        const y1 = -z0 * sinRx;
        const z1 = z0 * cosRx;
        const x2 = x0 * cosRy + z1 * sinRy;
        const z2 = -x0 * sinRy + z1 * cosRy;
        const x3 = x2 * cosRz - y1 * sinRz;
        const y3 = x2 * sinRz + y1 * cosRz;
        const rp = _projectGalaxy3D(x3, y3, z2, cx, cy, c.x, c.y, c.z, cosY, sinY, cosP, sinP, focal);
        if (!rp) { started = false; continue; }
        if (!started) { ctx.moveTo(rp.sx, rp.sy); started = true; }
        else ctx.lineTo(rp.sx, rp.sy);
      }
      ctx.stroke();
    }

    // Crisp white specular core label
    ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
    ctx.font = '500 10px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Engram', coreP.sx, coreP.sy + coreR * 2.7 + 12);
    ctx.textAlign = 'left';
  }

  // 8. Batched Luminous Memory Stars (grouped by color + Time/Category/Usage-Heat filters!)
  const hasSearch = Boolean(st.searchQuery);
  const hasSpatialFilter = (st.timeFilterHours > 0) || (st.selectedCategory && st.selectedCategory !== 'all');
  const nowEpochMs = Date.now();
  const answerSet = new Set(st.answerBeams.map(b => b.nodeIdx).filter(i => i >= 0));
  const colorBuckets = new Map(); // hex -> [x, y, r, alpha]

  for (let i = 0; i < N; i++) {
    if (!sv[i]) continue;
    const nd = st.nodes[i];
    const isHov = (i === st.hoveredIdx);
    const isSel = (i === st.selectedIdx);
    const isAns = answerSet.has(i);
    const isSearchHit = hasSearch && st.matchedIds.has(i);
    const wsMatch = (st.selectedWorkspace === 'all' || nd.workspace === st.selectedWorkspace);
    const filterPass = !hasSpatialFilter || _nodePassesSpatialFilters(nd, nowEpochMs);
    const accCnt = Number(nd.access_count || 0);

    let alpha = Math.max(0.32, Math.min(0.96, 1.15 - sz[i] * 0.14));
    if (hasSearch && !isSearchHit) alpha *= 0.12;
    else if (hasSpatialFilter && !filterPass && !isAns) alpha *= 0.09;
    else if (st.answerBeams.length > 0 && !isAns) alpha *= 0.24;
    else if (!wsMatch && !isAns) alpha *= 0.18;

    let starHex = nd.color;
    let heatBoost = 1.0;
    if (st.usageHeatMode && !isHov && !isAns) {
      if (accCnt >= 8) {
        starHex = '#fbbf24'; // Top heavily-cited radiant gold pinpoint star
        alpha = Math.min(1.0, alpha * 1.25);
        heatBoost = 1.22;
      } else if (accCnt >= 2) {
        starHex = '#38bdf8'; // Active cited cyan star
        alpha = Math.min(0.94, alpha * 1.02);
        heatBoost = 1.04;
      } else {
        starHex = '#475569'; // Cold / rarely-cited memory
        alpha *= 0.24;
        heatBoost = 0.82;
      }
    }

    if (isHov || isSel || isAns || isSearchHit) alpha = 1.0;

    const r = Math.max(0.9, Math.min(4.2, nd.radius * heatBoost * Math.pow(ss[i], 0.65) * (isHov || isAns ? 1.75 : (isSearchHit || (hasSpatialFilter && filterPass) ? 1.32 : 1.0))));
    const hex = (isHov || isAns) ? '#ffffff' : starHex;
    let bucket = colorBuckets.get(hex);
    if (!bucket) { bucket = []; colorBuckets.set(hex, bucket); }
    bucket.push(sx[i], sy[i], r, alpha);

    // Extra luminous bloom halo for hovered / selected / answering / top-cited stars (crystalline, never blobby)
    if (isHov || isSel || isAns || isSearchHit || (st.usageHeatMode && accCnt >= 14 && filterPass)) {
      ctx.save();
      ctx.globalAlpha = isAns ? 0.42 : (st.usageHeatMode && accCnt >= 14 ? 0.16 : 0.30);
      ctx.fillStyle = isAns ? '#7dd3fc' : (st.usageHeatMode && accCnt >= 14 ? '#fbbf24' : nd.islandColor.hex);
      ctx.beginPath();
      ctx.arc(sx[i], sy[i], r * (st.usageHeatMode && !isHov && !isAns ? 2.3 : 3.4), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  colorBuckets.forEach((arr, hex) => {
    ctx.fillStyle = hex;
    for (let k = 0; k < arr.length; k += 4) {
      const x = arr[k], y = arr[k + 1], r = arr[k + 2], a = arr[k + 3];
      ctx.globalAlpha = a;
      if (r <= 1.75) {
        ctx.fillRect(x - r * 0.75, y - r * 0.75, r * 1.5, r * 1.5);
      } else {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
  ctx.globalAlpha = 1;

  // 9. Active Neural Answer Provenance Beams (glowing energy arcs from Engram Core -> answering stars!)
  if (coreP && st.answerBeams.length) {
    for (let b = 0; b < st.answerBeams.length; b++) {
      const bm = st.answerBeams[b];
      if (bm.nodeIdx < 0 || !sv[bm.nodeIdx]) continue;
      const ti = bm.nodeIdx;
      const mx3 = px[ti] * 0.5;
      const mz3 = pz[ti] * 0.5;
      const my3 = Math.min(0, py[ti]) - 0.42;
      const mp = _projectGalaxy3D(mx3, my3, mz3, cx, cy, c.x, c.y, c.z, cosY, sinY, cosP, sinP, focal);
      if (!mp) continue;

      // Glowing outer beam + crisp inner filament
      ctx.strokeStyle = bm.isMultiHop ? 'rgba(167, 139, 250, 0.75)' : 'rgba(125, 211, 252, 0.85)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(coreP.sx, coreP.sy);
      ctx.quadraticCurveTo(mp.sx, mp.sy, sx[ti], sy[ti]);
      ctx.stroke();

      // Travelling provenance pulse from core -> source memory
      const pt = (st.tick * 0.85 + b * 0.17) % 1;
      const u = 1 - pt;
      const bx = 2 * u * pt * mx3 + pt * pt * px[ti];
      const by = 2 * u * pt * my3 + pt * pt * py[ti];
      const bz = 2 * u * pt * mz3 + pt * pt * pz[ti];
      const bp = _projectGalaxy3D(bx, by, bz, cx, cy, c.x, c.y, c.z, cosY, sinY, cosP, sinP, focal);
      if (bp) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(bp.sx, bp.sy, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 9B. Live Star-Birth Expanding Shockwave Rings for newly arrived memories!
  if (st.freshPulses && st.freshPulses.size > 0) {
    const PULSE_TTL = 6500;
    st.freshPulses.forEach((bornMs, dbId) => {
      const age = nowMs - bornMs;
      if (age > PULSE_TTL) {
        st.freshPulses.delete(dbId);
        return;
      }
      const nIdx = st._dbIdToIdx ? st._dbIdToIdx.get(dbId) : -1;
      if (nIdx === undefined || nIdx < 0 || !sv[nIdx]) return;
      const nd = st.nodes[nIdx];
      const life = 1 - (age / PULSE_TTL);
      const wave = (age % 1300) / 1300;
      const rad = 5 + wave * 34;

      ctx.save();
      // Expanding shockwave ring
      ctx.strokeStyle = `rgba(52, 211, 153, ${(life * (1 - wave) * 0.92).toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(sx[nIdx], sy[nIdx], rad, 0, Math.PI * 2);
      ctx.stroke();

      // Radiant birth core flare
      const flareR = 11 * life + 3;
      const fg = ctx.createRadialGradient(sx[nIdx], sy[nIdx], 0.5, sx[nIdx], sy[nIdx], flareR);
      fg.addColorStop(0, `rgba(255, 255, 255, ${(life * 0.98).toFixed(3)})`);
      fg.addColorStop(0.4, `rgba(52, 211, 153, ${(life * 0.65).toFixed(3)})`);
      fg.addColorStop(1, 'rgba(52, 211, 153, 0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(sx[nIdx], sy[nIdx], flareR, 0, Math.PI * 2);
      ctx.fill();

      // Crisp floating "+ NEW" pill above newly materialized star
      if (nd && age < 4800) {
        const lbl = `✦ ${nd.label.slice(0, 28)}`;
        ctx.font = '600 10px "JetBrains Mono", monospace';
        const tw = ctx.measureText(lbl).width + 14;
        const bx = Math.max(12, Math.min(w - tw - 12, sx[nIdx] - tw * 0.5));
        const by = Math.max(66, sy[nIdx] - 26);
        ctx.globalAlpha = Math.min(1, life * 1.4);
        ctx.fillStyle = 'rgba(6, 15, 24, 0.88)';
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.72)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(bx, by, tw, 18, 9) : ctx.rect(bx, by, tw, 18);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#a7f3d0';
        ctx.fillText(lbl, bx + 7, by + 12.5);
      }
      ctx.restore();
    });
  }

  // 9C. Crisp Subtle Zoom-to-Cursor Reticle feedback (380ms)
  if (st.zoomReticle && nowMs < st.zoomReticle.untilMs) {
    const rem = (st.zoomReticle.untilMs - nowMs) / 380;
    const rad = st.zoomReticle.zoomIn ? (6 + rem * 12) : (18 - rem * 10);
    ctx.save();
    ctx.strokeStyle = `rgba(125, 211, 252, ${(rem * 0.55).toFixed(3)})`;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(st.zoomReticle.x, st.zoomReticle.y, rad, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 10. Clean Floating Workspace Island Labels (minimalist, zero boxy clutter — exact GK OS look!)
  const placedLabels = [];
  ctx.textAlign = 'center';
  for (let k = 0; k < st.islands.length; k++) {
    const isl = st.islands[k];
    if (!isl.visible) continue;
    const isSelWs = st.selectedWorkspace === 'all' || st.selectedWorkspace === isl.key;
    const ly = isl.sy - Math.max(18, Math.min(72, isl.radius * 72 * isl.scale)) - 8;
    const lx = isl.sx;
    // Skip if out of bounds or overlapping another label
    if (lx < 75 || lx > w - 75 || ly < 66 || ly > h - 86) continue;
    if (placedLabels.some(pl => Math.abs(pl.x - lx) < 88 && Math.abs(pl.y - ly) < 28)) continue;
    placedLabels.push({ x: lx, y: ly });

    ctx.globalAlpha = isSelWs ? 0.92 : 0.28;
    ctx.fillStyle = st.hoveredIslandKey === isl.key ? '#ffffff' : '#e2e8f0';
    ctx.font = '600 11px "Plus Jakarta Sans", -apple-system, sans-serif';
    ctx.fillText(isl.key, lx, ly);

    ctx.globalAlpha = isSelWs ? 0.56 : 0.18;
    ctx.fillStyle = '#94a3b8';
    ctx.font = '400 9px "JetBrains Mono", monospace';
    ctx.fillText(`${isl.count.toLocaleString('pt-PT')} memórias`, lx, ly + 12);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';

  // Eco-FPS pacing: ~60 FPS interacting/flying/answering, ~20 FPS calm orbit, ~6 FPS idle, 0 FPS hidden
  if (ecoIdle && st.physicsStepsRemaining <= 0 && !st.answerBeams.length) {
    _scheduleBrainGalaxyFrame(160);
  } else if (!activeInteraction) {
    _scheduleBrainGalaxyFrame(48);
  } else {
    _scheduleBrainGalaxyFrame(0);
  }
}

// Bridge standard Tactical 3D hooks seamlessly to the new Spatial 3D Brain Galaxy Engine!
window.buildTactical3DScene = buildBrainGalaxy3DScene;
window.startTactical3DLoop = startBrainGalaxy3DLoop;
window.stopTactical3DLoop = stopBrainGalaxy3DLoop;
window.renderTactical3DGraph = renderBrainGalaxy3D;
window.renderTacticalLegend = _renderSpatialWorkspaceLegendAndControls;
window.resetTacticalCamera = resetBrainGalaxyCamera;
window.toggleTacticalWidgetsDock = function () {
  const grid = document.querySelector('#tacticalCortexShell .tactical-widgets-grid');
  const btn = document.getElementById('btnTacToggleDock');
  if (!grid) return;
  const collapsed = grid.classList.toggle('collapsed');
  if (btn) btn.classList.toggle('active', !collapsed);
  setTimeout(() => {
    if (typeof resizeTacticalCanvas === 'function') resizeTacticalCanvas();
  }, 220);
};
window.toggleTacticalAutoOrbit = function () {
  brainGalaxyState.cam.autoOrbit = !brainGalaxyState.cam.autoOrbit;
  const btn = document.getElementById('btnTacAutoOrbit');
  if (btn) btn.classList.toggle('active', brainGalaxyState.cam.autoOrbit);
};
window.resizeTacticalCanvas = function () {
  const cvs = document.getElementById('tacticalGraphCanvas');
  if (!cvs || !cvs.parentElement) return;
  const w = cvs.parentElement.clientWidth;
  const h = cvs.parentElement.clientHeight;
  if (w <= 0 || h <= 0) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.35);
  cvs.width = Math.round(w * dpr);
  cvs.height = Math.round(h * dpr);
};

// If the Spatial Brain is already active when this module finishes loading, initialize immediately!
if (typeof brainViewStyle !== 'undefined' && brainViewStyle === 'tactical') {
  setTimeout(() => {
    if (typeof graphData !== 'undefined' && graphData && graphData.nodes && graphData.nodes.length) {
      buildBrainGalaxy3DScene();
    }
    startBrainGalaxy3DLoop();
  }, 60);
}
