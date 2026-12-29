// Engram v12.0 — Architectural Spatial 3D Office Studio Engine (Zero-Build)
// =========================================================================
// Complete visual & architectural overhaul of 03 // Office 3D:
//   - Full-bleed obsidian glass architectural floorplate (4 clean zones)
//   - Central Engram Core holographic plinth with curved Bezier data beams
//   - Translucent volumetric AST file-heat prisms (real codebase heatmap data)
//   - Sleek geometric holographic agent pods (zero cartoon clutter)
//   - Strict 2D AABB label collision avoidance + viewport edge clamping (0 label soup)
//   - Real measured FPS (zero Math.max(58) faking) + 0 FPS when hidden/inactive
//   - Full backward compatibility with Frustum Culling & Follow Camera contracts
// =========================================================================
(function () {
  'use strict';

  const STUDIO_ZONES = [
    {
      id: 'command',
      label: 'COMMAND CORE',
      sub: 'Engram Orchestrator',
      x1: -210, z1: -260, x2: 210, z2: -60,
      accent: '#22d3ee',
      fill: 'rgba(34, 211, 238, 0.045)',
      stroke: 'rgba(34, 211, 238, 0.24)',
    },
    {
      id: 'engineering',
      label: 'ENGINEERING BAY',
      sub: 'Swarm Lanes & AST Desks',
      x1: -340, z1: -25, x2: 210, z2: 245,
      accent: '#10b981',
      fill: 'rgba(16, 185, 129, 0.04)',
      stroke: 'rgba(16, 185, 129, 0.22)',
    },
    {
      id: 'sessions',
      label: 'LIVE SESSIONS',
      sub: 'Active IDE & Subagents',
      x1: 240, z1: -260, x2: 495, z2: 115,
      accent: '#818cf8',
      fill: 'rgba(129, 140, 248, 0.045)',
      stroke: 'rgba(129, 140, 248, 0.24)',
    },
    {
      id: 'lounge',
      label: 'LOUNGE & MCP',
      sub: 'Standby · Server Rack',
      x1: -495, z1: -260, x2: -240, z2: 245,
      accent: '#f59e0b',
      fill: 'rgba(245, 158, 11, 0.035)',
      stroke: 'rgba(245, 158, 11, 0.20)',
    },
  ];

  // Cleanly spaced architectural workstation coordinates (generous breathing room)
  const STUDIO_DESKS = [
    // Command Core (0..1)
    { x: -78, z: -155, zone: 'command', dir: 0 },
    { x: 78,  z: -155, zone: 'command', dir: 0 },
    // Engineering Bay Row 1 (2..5)
    { x: -245, z: 45,  zone: 'engineering', dir: 0 },
    { x: -105, z: 45,  zone: 'engineering', dir: 0 },
    { x: 35,   z: 45,  zone: 'engineering', dir: 0 },
    { x: 155,  z: 45,  zone: 'engineering', dir: 0 },
    // Engineering Bay Row 2 (6..9)
    { x: -245, z: 165, zone: 'engineering', dir: 0 },
    { x: -105, z: 165, zone: 'engineering', dir: 0 },
    { x: 35,   z: 165, zone: 'engineering', dir: 0 },
    { x: 155,  z: 165, zone: 'engineering', dir: 0 },
    // Live Sessions Wing (10..17)
    { x: 310, z: -195, zone: 'sessions', dir: 1 },
    { x: 430, z: -195, zone: 'sessions', dir: 1 },
    { x: 310, z: -105, zone: 'sessions', dir: 1 },
    { x: 430, z: -105, zone: 'sessions', dir: 1 },
    { x: 310, z: -15,  zone: 'sessions', dir: 1 },
    { x: 430, z: -15,  zone: 'sessions', dir: 1 },
    { x: 310, z: 70,   zone: 'sessions', dir: 1 },
    { x: 430, z: 70,   zone: 'sessions', dir: 1 },
    // Overflow Engineering / East Bay (18..23)
    { x: 295, z: 165, zone: 'engineering', dir: 0 },
    { x: 415, z: 165, zone: 'engineering', dir: 0 },
    { x: -175, z: 220, zone: 'engineering', dir: 0 },
    { x: -35,  z: 220, zone: 'engineering', dir: 0 },
    { x: 95,   z: 220, zone: 'engineering', dir: 0 },
    { x: 235,  z: 220, zone: 'engineering', dir: 0 },
  ];

  const LOUNGE_SPOTS = [
    { x: -415, z: -155 },
    { x: -320, z: -155 },
    { x: -415, z: -55 },
    { x: -320, z: -55 },
    { x: -415, z: 55 },
    { x: -320, z: 55 },
    { x: -415, z: 165 },
    { x: -320, z: 165 },
  ];

  const st = {
    hoveredAgentId: null,
    hoveredDeskIdx: -1,
    drawerOpen: false,
    radarVisible: false,
    initializedCam: false,
    lastFrameTs: 0,
    fpsAccumFrames: 0,
    fpsLastSample: 0,
    measuredFps: 0,
    hitAgents: [],
    hitDesks: [],
    pulseBoostUntil: 0,
    rafId: 0,
    ecoTimerId: 0,
    pointerBound: false,
    viewW: 1100,
    viewH: 700,
    effZoom: 0.92,
  };

  function _proj(x, y, z) {
    const yaw = (typeof officeCam !== 'undefined' && Number.isFinite(officeCam.yaw)) ? officeCam.yaw : -0.62;
    const pitch = (typeof officeCam !== 'undefined' && Number.isFinite(officeCam.pitch)) ? officeCam.pitch : 0.54;
    const tx = (typeof officeCam !== 'undefined' && Number.isFinite(officeCam.targetX)) ? officeCam.targetX : 0;
    const tz = (typeof officeCam !== 'undefined' && Number.isFinite(officeCam.targetZ)) ? officeCam.targetZ : -10;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const sinP = Math.sin(pitch);
    const cosP = Math.cos(pitch);
    const rx = (x - tx) * cosY - (z - tz) * sinY;
    const rz = (x - tx) * sinY + (z - tz) * cosY;
    const sx = st.viewW * 0.5 + rx * st.effZoom;
    const sy = st.viewH * 0.50 + (rz * sinP - y * cosP) * st.effZoom;
    return { x: sx, y: sy, depth: rz };
  }

  function _hexToRgba(hex, alpha) {
    const clean = String(hex || '#22d3ee').replace('#', '').trim();
    if (clean.length === 3) {
      const r = parseInt(clean[0] + clean[0], 16) || 34;
      const g = parseInt(clean[1] + clean[1], 16) || 211;
      const b = parseInt(clean[2] + clean[2], 16) || 238;
      return `rgba(${r},${g},${b},${alpha})`;
    }
    const r = parseInt(clean.slice(0, 2), 16) || 34;
    const g = parseInt(clean.slice(2, 4), 16) || 211;
    const b = parseInt(clean.slice(4, 6), 16) || 238;
    return `rgba(${r},${g},${b},${alpha})`;
  }

  function _deptAccent(dept, status) {
    if (status !== 'working') return '#64748b';
    const d = String(dept || '').toUpperCase();
    if (d === 'COMMAND') return '#22d3ee';
    if (d === 'SCOUT') return '#38bdf8';
    if (d === 'UI') return '#06b6d4';
    if (d === 'API') return '#a78bfa';
    if (d === 'TESTS' || d === 'QA') return '#f59e0b';
    if (d === 'DOCS') return '#10b981';
    if (d === 'SESSION' || d === 'CONVERSATION' || d === 'SUBAGENT') return '#818cf8';
    return '#10b981';
  }

  function _heatColor(pct) {
    if (pct >= 72) return { top: '#fb7185', glow: 'rgba(251, 113, 133, 0.35)', stroke: 'rgba(251, 113, 133, 0.72)' };
    if (pct >= 42) return { top: '#fbbf24', glow: 'rgba(251, 191, 36, 0.30)', stroke: 'rgba(251, 191, 36, 0.65)' };
    return { top: '#38bdf8', glow: 'rgba(56, 189, 248, 0.25)', stroke: 'rgba(56, 189, 248, 0.55)' };
  }

  function _drawPoly(ctx, pts, fill, stroke, lineWidth) {
    if (!pts || pts.length < 3) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth || 1;
      ctx.stroke();
    }
  }

  function _drawIsoBox(ctx, cx, cy, cz, w, h, d, topCol, leftCol, rightCol, strokeCol) {
    const hw = w * 0.5;
    const hd = d * 0.5;
    const y0 = cy;
    const y1 = cy + h;
    const p000 = _proj(cx - hw, y0, cz - hd);
    const p100 = _proj(cx + hw, y0, cz - hd);
    const p101 = _proj(cx + hw, y0, cz + hd);
    const p001 = _proj(cx - hw, y0, cz + hd);
    const p010 = _proj(cx - hw, y1, cz - hd);
    const p110 = _proj(cx + hw, y1, cz - hd);
    const p111 = _proj(cx + hw, y1, cz + hd);
    const p011 = _proj(cx - hw, y1, cz + hd);

    // Draw side faces facing viewer based on camera yaw
    const sinY = Math.sin(officeCam.yaw);
    const cosY = Math.cos(officeCam.yaw);
    if (cosY >= 0) {
      _drawPoly(ctx, [p001, p101, p111, p011], rightCol, strokeCol, 0.8);
    } else {
      _drawPoly(ctx, [p000, p100, p110, p010], rightCol, strokeCol, 0.8);
    }
    if (sinY >= 0) {
      _drawPoly(ctx, [p100, p101, p111, p110], leftCol, strokeCol, 0.8);
    } else {
      _drawPoly(ctx, [p000, p001, p011, p010], leftCol, strokeCol, 0.8);
    }
    _drawPoly(ctx, [p010, p110, p111, p011], topCol, strokeCol, 0.85);
  }

  function _drawRoundedRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function _rectsOverlap(a, b, pad) {
    const p = pad || 4;
    return !(a.x + a.w + p < b.x || b.x + b.w + p < a.x || a.y + a.h + p < b.y || b.y + b.h + p < a.y);
  }

  function _placeNonOverlappingLabel(placed, x, y, w, h, canvasW, canvasH) {
    const minX = 14;
    const maxX = Math.max(minX, canvasW - w - 14);
    const minY = 62;
    const maxY = Math.max(minY, canvasH - h - 76);

    const offsets = [
      [0, 0],
      [0, -(h + 8)],
      [w * 0.45, -14],
      [-w * 0.45, -14],
      [0, h + 10],
    ];
    for (let i = 0; i < offsets.length; i++) {
      const cx = Math.max(minX, Math.min(maxX, x + offsets[i][0]));
      const cy = Math.max(minY, Math.min(maxY, y + offsets[i][1]));
      const cand = { x: cx, y: cy, w, h };
      if (!placed.some(r => _rectsOverlap(r, cand, 5))) {
        placed.push(cand);
        return cand;
      }
    }
    return null;
  }

  function _ag(sim) {
    return (sim && sim.data && typeof sim.data === 'object') ? sim.data : (sim || {});
  }

  function _computeDeskSlotForAgent(sim, idx) {
    const agent = _ag(sim);
    const isWorking = agent.status === 'working';
    const isSession = agent.kind === 'conversation' || agent.kind === 'subagent';
    if (!isWorking) {
      const lSpot = LOUNGE_SPOTS[idx % LOUNGE_SPOTS.length];
      return { x: lSpot.x, z: lSpot.z, deskIndex: -1 };
    }
    if (isSession) {
      const sIdx = 10 + (idx % 8);
      const s = STUDIO_DESKS[sIdx] || STUDIO_DESKS[0];
      return { x: s.x, z: s.z + 24, deskIndex: sIdx };
    }
    const rawIdx = Number.isInteger(agent.desk_index) ? agent.desk_index : idx;
    const clamped = Math.max(0, Math.min(STUDIO_DESKS.length - 1, rawIdx));
    const d = STUDIO_DESKS[clamped] || STUDIO_DESKS[0];
    return { x: d.x, z: d.z + 24, deskIndex: clamped };
  }

  // Toggle floating glass inspector drawer cleanly
  function toggleOfficeInspectorDrawer(forceState) {
    const side = document.querySelector('#officeWorkspace .office-sidebar');
    const btn = document.getElementById('btnToggleOfficeInspector');
    if (!side) return;
    st.drawerOpen = typeof forceState === 'boolean' ? forceState : !st.drawerOpen;
    side.classList.toggle('open', st.drawerOpen);
    if (btn) {
      btn.classList.toggle('primary', st.drawerOpen);
      btn.setAttribute('aria-pressed', st.drawerOpen ? 'true' : 'false');
    }
  }
  window.toggleOfficeInspectorDrawer = toggleOfficeInspectorDrawer;

  function toggleOfficeRadarOverlay(forceState) {
    const wrap = document.getElementById('officeRadarWrap');
    const btn = document.getElementById('btnToggleOfficeRadar');
    if (!wrap) return;
    st.radarVisible = typeof forceState === 'boolean' ? forceState : !st.radarVisible;
    wrap.classList.toggle('visible', st.radarVisible);
    if (btn) btn.classList.toggle('primary', st.radarVisible);
  }
  window.toggleOfficeRadarOverlay = toggleOfficeRadarOverlay;

  function _initSpatialStudioCamera() {
    if (st.initializedCam || typeof officeCam === 'undefined') return;
    st.initializedCam = true;
    officeCam.yaw = -0.62;
    officeCam.pitch = 0.54;
    officeCam.zoom = 0.92;
    officeCam.targetX = 0;
    officeCam.targetZ = -10;
    officeCam.followMode = false;
    if (typeof syncOfficeFollowUI === 'function') syncOfficeFollowUI();
  }

  function _bindStudioInteractions() {
    if (st.pointerBound) return;
    const canvas = document.getElementById('office3DCanvas');
    if (!canvas) return;
    st.pointerBound = true;

    let downPos = null;
    canvas.addEventListener('pointermove', (ev) => {
      if (activeMainView !== 'office') return;
      const rect = canvas.getBoundingClientRect();
      const mx = ev.clientX - rect.left;
      const my = ev.clientY - rect.top;

      let hovAg = null;
      let bestDist = 26;
      for (let i = st.hitAgents.length - 1; i >= 0; i--) {
        const h = st.hitAgents[i];
        const d = Math.hypot(mx - h.sx, my - h.sy);
        if (d < bestDist) {
          bestDist = d;
          hovAg = h.agent_id;
        }
      }
      st.hoveredAgentId = hovAg;

      let hovDesk = -1;
      if (!hovAg) {
        let bestDeskDist = 30;
        for (let i = st.hitDesks.length - 1; i >= 0; i--) {
          const hd = st.hitDesks[i];
          const d = Math.hypot(mx - hd.sx, my - hd.sy);
          if (d < bestDeskDist) {
            bestDeskDist = d;
            hovDesk = hd.desk_index;
          }
        }
      }
      st.hoveredDeskIdx = hovDesk;
      canvas.style.cursor = (hovAg || hovDesk >= 0) ? 'pointer' : (officeCam.dragging ? 'grabbing' : 'grab');
    });

    canvas.addEventListener('pointerdown', (ev) => {
      downPos = { x: ev.clientX, y: ev.clientY };
    });

    canvas.addEventListener('pointerup', (ev) => {
      if (!downPos) return;
      const moved = Math.hypot(ev.clientX - downPos.x, ev.clientY - downPos.y);
      downPos = null;
      if (moved > 6) return;

      if (st.hoveredAgentId) {
        if (typeof selectOfficeAgent === 'function') selectOfficeAgent(st.hoveredAgentId);
        toggleOfficeInspectorDrawer(true);
      } else if (st.hoveredDeskIdx >= 0) {
        if (typeof selectOfficeHoloTower === 'function') selectOfficeHoloTower(st.hoveredDeskIdx, { focusCamera: true });
        toggleOfficeInspectorDrawer(true);
      }
    });
  }

  function _drawArchitecturalFloor(ctx, W, H, nowMs) {
    // 1. Deep obsidian studio radial backdrop
    const bgGrad = ctx.createRadialGradient(W * 0.5, H * 0.44, 24, W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
    bgGrad.addColorStop(0, '#0a1222');
    bgGrad.addColorStop(0.52, '#050812');
    bgGrad.addColorStop(1, '#02040a');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // 2. Architectural base plinth slab (1080 x 580 centered)
    const sx1 = -530, sx2 = 530, sz1 = -295, sz2 = 280;
    const thickness = 18;
    const t00 = _proj(sx1, 0, sz1);
    const t10 = _proj(sx2, 0, sz1);
    const t11 = _proj(sx2, 0, sz2);
    const t01 = _proj(sx1, 0, sz2);
    const b00 = _proj(sx1, -thickness, sz1);
    const b10 = _proj(sx2, -thickness, sz1);
    const b11 = _proj(sx2, -thickness, sz2);
    const b01 = _proj(sx1, -thickness, sz2);

    // Soft ambient shadow under floor slab
    ctx.save();
    ctx.globalAlpha = 0.55;
    _drawPoly(ctx, [
      { x: b00.x, y: b00.y + 18 },
      { x: b10.x, y: b10.y + 18 },
      { x: b11.x, y: b11.y + 18 },
      { x: b01.x, y: b01.y + 18 },
    ], '#000000', null);
    ctx.restore();

    // Slab rim sides
    _drawPoly(ctx, [t01, t11, b11, b01], '#080e1a', 'rgba(148, 163, 184, 0.14)', 1);
    _drawPoly(ctx, [t10, t11, b11, b10], '#060a14', 'rgba(148, 163, 184, 0.10)', 1);
    _drawPoly(ctx, [t00, t01, b01, b00], '#070c17', 'rgba(148, 163, 184, 0.10)', 1);

    // Top obsidian glass deck
    const deckGrad = ctx.createLinearGradient(t00.x, t00.y, t11.x, t11.y);
    deckGrad.addColorStop(0, 'rgba(13, 21, 36, 0.94)');
    deckGrad.addColorStop(0.5, 'rgba(9, 14, 26, 0.96)');
    deckGrad.addColorStop(1, 'rgba(7, 11, 20, 0.95)');
    _drawPoly(ctx, [t00, t10, t11, t01], deckGrad, 'rgba(56, 189, 248, 0.22)', 1.2);

    // 3. Batched architectural grid (single stroke call!)
    ctx.save();
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.055)';
    ctx.lineWidth = 0.85;
    for (let gx = sx1 + 55; gx < sx2; gx += 55) {
      const a = _proj(gx, 0.5, sz1);
      const b = _proj(gx, 0.5, sz2);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    for (let gz = sz1 + 55; gz < sz2; gz += 55) {
      const a = _proj(sx1, 0.5, gz);
      const b = _proj(sx2, 0.5, gz);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
    ctx.restore();

    // 4. Four Architectural Zones
    STUDIO_ZONES.forEach(z => {
      const z00 = _proj(z.x1, 1, z.z1);
      const z10 = _proj(z.x2, 1, z.z1);
      const z11 = _proj(z.x2, 1, z.z2);
      const z01 = _proj(z.x1, 1, z.z2);
      _drawPoly(ctx, [z00, z10, z11, z01], z.fill, z.stroke, 1);

      // Clean recessed zone label near front-bottom corner (always unobstructed by desks!)
      const lblPt = _proj(z.x1 + 14, 1.5, z.z2 - 12);
      if (lblPt.x > 16 && lblPt.x < W - 110 && lblPt.y > 58 && lblPt.y < H - 70) {
        ctx.save();
        ctx.font = '700 9px "JetBrains Mono", monospace';
        ctx.fillStyle = _hexToRgba(z.accent, 0.82);
        ctx.textAlign = 'left';
        ctx.fillText(z.label, lblPt.x, lblPt.y);
        ctx.restore();
      }
    });

    // 5. Central Engram Core Holographic Plinth (0, 0, -155)
    const coreX = 0, coreZ = -155;
    const coreBase = _proj(coreX, 2, coreZ);
    const coreTop = _proj(coreX, 32, coreZ);
    const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.0026);

    // Soft radial aura on floor
    const auraR = 46 * Math.max(0.65, st.effZoom);
    const aura = ctx.createRadialGradient(coreBase.x, coreBase.y, 4, coreBase.x, coreBase.y, auraR);
    aura.addColorStop(0, `rgba(34, 211, 238, ${0.28 + pulse * 0.14})`);
    aura.addColorStop(0.55, 'rgba(16, 185, 129, 0.08)');
    aura.addColorStop(1, 'rgba(34, 211, 238, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(coreBase.x, coreBase.y, auraR, 0, Math.PI * 2);
    ctx.fill();

    // Base plinth
    _drawIsoBox(ctx, coreX, 0, coreZ, 54, 10, 54, 'rgba(15, 32, 52, 0.95)', 'rgba(10, 22, 38, 0.95)', 'rgba(8, 17, 30, 0.95)', 'rgba(34, 211, 238, 0.48)');

    // Orbiting 3D ring around core crystal
    ctx.save();
    ctx.strokeStyle = `rgba(34, 211, 238, ${0.42 + pulse * 0.28})`;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    const ringR = 24;
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * Math.PI * 2 + nowMs * 0.0009;
      const rx = coreX + Math.cos(a) * ringR;
      const rz = coreZ + Math.sin(a) * ringR;
      const ry = 26 + Math.sin(a * 2 + nowMs * 0.0014) * 5;
      const p = _proj(rx, ry, rz);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();

    // Floating cyan core orb
    const orbR = 8.5 * Math.max(0.7, st.effZoom);
    const orbG = ctx.createRadialGradient(coreTop.x - 2, coreTop.y - 2, 1, coreTop.x, coreTop.y, orbR * 2.1);
    orbG.addColorStop(0, '#ecfeff');
    orbG.addColorStop(0.35, '#22d3ee');
    orbG.addColorStop(0.75, 'rgba(16, 185, 129, 0.35)');
    orbG.addColorStop(1, 'rgba(34, 211, 238, 0)');
    ctx.fillStyle = orbG;
    ctx.beginPath();
    ctx.arc(coreTop.x, coreTop.y, orbR * 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 6. Minimalist MCP Server Blades (West Lounge North Wall)
    const mcps = (typeof officeMcpServers !== 'undefined' && Array.isArray(officeMcpServers)) ? officeMcpServers.slice(0, 6) : [];
    mcps.forEach((srv, idx) => {
      const rx = -458 + (idx % 2) * 46;
      const rz = -228 + Math.floor(idx / 2) * 46;
      const enabled = srv.enabled !== false && srv.status !== 'disabled';
      const topC = enabled ? 'rgba(16, 185, 129, 0.25)' : 'rgba(51, 65, 85, 0.25)';
      const strokeC = enabled ? 'rgba(52, 211, 153, 0.5)' : 'rgba(100, 116, 139, 0.25)';
      _drawIsoBox(ctx, rx, 0, rz, 26, 36, 20, topC, 'rgba(10, 16, 28, 0.92)', 'rgba(7, 12, 22, 0.95)', strokeC);
      const ledPt = _proj(rx, 30, rz + 10);
      ctx.fillStyle = enabled ? '#34d399' : '#475569';
      ctx.beginPath();
      ctx.arc(ledPt.x, ledPt.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function _drawWorkstationsAndHeatPrisms(ctx, nowMs, placedLabels, W, H) {
    st.hitDesks = [];
    const showHeat = typeof officeShowHeatmap3D === 'undefined' ? true : !!officeShowHeatmap3D;
    const towers = (typeof officeDeskTowersData !== 'undefined' && Array.isArray(officeDeskTowersData)) ? officeDeskTowersData : [];
    const towerByDesk = new Map();
    towers.forEach(t => {
      if (t && Number.isInteger(t.desk_index)) towerByDesk.set(t.desk_index, t);
    });
    const pulseActive = nowMs < st.pulseBoostUntil;
    const activeDeskCount = Math.min(STUDIO_DESKS.length, Math.max(10, towers.length + 2));

    // Sort desks back-to-front by projected depth
    const orderedDesks = [];
    for (let i = 0; i < activeDeskCount; i++) {
      const d = STUDIO_DESKS[i];
      const p = _proj(d.x, 0, d.z);
      orderedDesks.push({ idx: i, desk: d, proj: p, tower: towerByDesk.get(i) || null });
    }
    orderedDesks.sort((a, b) => a.proj.y - b.proj.y);

    const heatCalloutCandidates = [];

    orderedDesks.forEach(({ idx, desk, tower }) => {
      const isSelectedDesk = (typeof selectedOfficeHoloDeskIdx !== 'undefined' && selectedOfficeHoloDeskIdx === idx);
      const isHoveredDesk = st.hoveredDeskIdx === idx;
      const isBusy = !!(tower && tower.agent_status === 'working');
      const accent = isSelectedDesk ? '#22d3ee' : (isBusy ? '#10b981' : '#334155');

      // Sleek architectural glass desk
      _drawIsoBox(
        ctx,
        desk.x, 0, desk.z,
        66, 15, 34,
        isSelectedDesk || isHoveredDesk ? 'rgba(20, 42, 64, 0.96)' : 'rgba(13, 21, 35, 0.94)',
        'rgba(9, 14, 25, 0.95)',
        'rgba(7, 11, 20, 0.95)',
        isSelectedDesk || isHoveredDesk ? 'rgba(34, 211, 238, 0.72)' : _hexToRgba(accent, 0.34)
      );

      // Subtle holographic monitor strip on desk back edge
      _drawIsoBox(
        ctx,
        desk.x, 15, desk.z - 10,
        34, 14, 3,
        _hexToRgba(accent, 0.75),
        _hexToRgba(accent, 0.35),
        _hexToRgba(accent, 0.45),
        _hexToRgba(accent, 0.75)
      );

      const hitPt = _proj(desk.x, 18, desk.z);
      st.hitDesks.push({ desk_index: idx, sx: hitPt.x, sy: hitPt.y, tower });

      // Translucent volumetric AST File-Heat Prism (clean, refined, NEVER giant opaque red spikes!)
      if (showHeat && tower && (tower.heat_pct > 0 || tower.edits > 0)) {
        const pct = Math.max(8, Math.min(100, Number(tower.heat_pct || 0)));
        const hc = _heatColor(pct);
        const hCol = (16 + (pct / 100) * 48) * (pulseActive ? 1.18 : 1.0);
        const px = desk.x + 22;
        const pz = desk.z - 8;

        // Subtle translucent glass column
        _drawIsoBox(
          ctx,
          px, 16, pz,
          12, hCol, 12,
          _hexToRgba(hc.top, 0.55),
          _hexToRgba(hc.top, 0.20),
          _hexToRgba(hc.top, 0.30),
          hc.stroke
        );

        // Glowing top cap dot
        const topPt = _proj(px, 16 + hCol, pz);
        ctx.fillStyle = hc.top;
        ctx.beginPath();
        ctx.arc(topPt.x, topPt.y, isSelectedDesk || isHoveredDesk ? 4.2 : 2.8, 0, Math.PI * 2);
        ctx.fill();

        if (isSelectedDesk || isHoveredDesk || pct >= 55) {
          heatCalloutCandidates.push({
            priority: (isSelectedDesk ? 1000 : 0) + (isHoveredDesk ? 800 : 0) + pct,
            x: topPt.x,
            y: topPt.y - 14,
            file: String(tower.file_name || ''),
            edits: Number(tower.edits || 0),
            pct,
            color: hc.top,
          });
        }
      }
    });

    return heatCalloutCandidates;
  }

  function _drawSynapticBeams(ctx, sims, nowMs) {
    const corePt = _proj(0, 28, -155);
    sims.forEach((sim, idx) => {
      const ag = _ag(sim);
      if (sim.culled || ag.status !== 'working') return;
      const agPt = _proj(sim.x, 34, sim.z);
      const midX = (corePt.x + agPt.x) * 0.5;
      const midY = Math.min(corePt.y, agPt.y) - 38 - (idx % 3) * 10;
      const col = _deptAccent(ag.department, ag.status);
      const isSel = sim.agent_id === selectedOfficeAgentId;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(corePt.x, corePt.y);
      ctx.quadraticCurveTo(midX, midY, agPt.x, agPt.y);
      ctx.strokeStyle = _hexToRgba(col, isSel ? 0.58 : 0.22);
      ctx.lineWidth = isSel ? 1.8 : 1.0;
      ctx.stroke();

      // Traveling data pulse along bezier arc
      const t = ((nowMs * 0.00055) + idx * 0.23) % 1.0;
      const inv = 1 - t;
      const px = inv * inv * corePt.x + 2 * inv * t * midX + t * t * agPt.x;
      const py = inv * inv * corePt.y + 2 * inv * t * midY + t * t * agPt.y;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(px, py, isSel ? 3.2 : 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  function _drawAgentPod(ctx, sim, nowMs) {
    const ag = _ag(sim);
    const isSel = sim.agent_id === selectedOfficeAgentId;
    const isHov = sim.agent_id === st.hoveredAgentId;
    const isWorking = ag.status === 'working';
    const accent = _deptAccent(ag.department, ag.status);
    const bob = isWorking ? Math.sin(nowMs * 0.004 + (sim.deskIndex || 0)) * 2.2 : 0;

    const basePt = _proj(sim.x, 1, sim.z);
    const bodyPt = _proj(sim.x, 16 + bob, sim.z);
    const headPt = _proj(sim.x, 34 + bob, sim.z);
    const scale = Math.max(0.65, Math.min(1.45, st.effZoom));

    // Ground shadow & status halo ring
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.ellipse(basePt.x, basePt.y + 2, 13 * scale, 6.5 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Status / selection ring
    const ringR = (isSel ? 17 : 13) * scale;
    ctx.strokeStyle = isSel ? '#22d3ee' : _hexToRgba(accent, isWorking ? 0.68 : 0.30);
    ctx.lineWidth = isSel ? 2.0 : 1.1;
    ctx.beginPath();
    ctx.ellipse(basePt.x, basePt.y + 1, ringR, ringR * 0.5, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Sleek futuristic holographic capsule body
    const bw = 11 * scale;
    const bh = 18 * scale;
    const grad = ctx.createLinearGradient(bodyPt.x - bw, bodyPt.y - bh * 0.5, bodyPt.x + bw, bodyPt.y + bh * 0.5);
    grad.addColorStop(0, _hexToRgba(accent, isWorking ? 0.42 : 0.22));
    grad.addColorStop(1, 'rgba(11, 18, 32, 0.94)');
    _drawRoundedRect(ctx, bodyPt.x - bw * 0.75, bodyPt.y - bh * 0.55, bw * 1.5, bh, 6 * scale);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = isSel || isHov ? '#f8fafc' : _hexToRgba(accent, 0.72);
    ctx.lineWidth = isSel ? 1.5 : 1.0;
    ctx.stroke();

    // Glowing floating head orb + visor highlight
    const hr = 6.2 * scale;
    const hGrad = ctx.createRadialGradient(headPt.x - 1.5, headPt.y - 1.5, 1, headPt.x, headPt.y, hr);
    hGrad.addColorStop(0, '#f8fafc');
    hGrad.addColorStop(0.45, accent);
    hGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = hGrad;
    ctx.beginPath();
    ctx.arc(headPt.x, headPt.y, hr, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    return { basePt, headPt };
  }

  function _drawCleanLabels(ctx, sims, heatCandidates, W, H) {
    const placed = [];

    // Priority sort: Selected > Hovered > Working Real Sessions > Working Core > Idle
    const labelQueue = sims
      .filter(s => !s.culled)
      .map(s => {
        const ag = _ag(s);
        const isSel = s.agent_id === selectedOfficeAgentId;
        const isHov = s.agent_id === st.hoveredAgentId;
        const prio = (isSel ? 1000 : 0) + (isHov ? 800 : 0) + (ag.status === 'working' ? 200 : 20) + (ag.is_real_session ? 120 : 0);
        return { sim: s, ag, prio, isSel, isHov };
      })
      .sort((a, b) => b.prio - a.prio);

    let regularShown = 0;
    const MAX_REGULAR_LABELS = 6;

    labelQueue.forEach(({ sim, ag, isSel, isHov }) => {
      if (!isSel && !isHov && regularShown >= MAX_REGULAR_LABELS) return;
      const headPt = _proj(sim.x, 46, sim.z);
      const accent = _deptAccent(ag.department, ag.status);
      const shortName = String(ag.name || sim.agent_id || 'Agent').split('•')[0].trim().slice(0, 20);

      ctx.save();
      if (isSel || isHov) {
        const taskRaw = String(ag.current_task || (ag.status === 'working' ? 'Ativo' : 'Standby')).replace(/^[⚡☕🎯\s]+/, '').trim();
        const taskLine = taskRaw.length > 34 ? taskRaw.slice(0, 33) + '…' : taskRaw;
        ctx.font = '700 10.5px "JetBrains Mono", monospace';
        const w1 = ctx.measureText(shortName).width;
        ctx.font = '500 9.2px "JetBrains Mono", monospace';
        const w2 = ctx.measureText(taskLine).width;
        const boxW = Math.min(238, Math.max(w1, w2) + 28);
        const boxH = 36;
        const rect = _placeNonOverlappingLabel(placed, headPt.x - boxW * 0.5, headPt.y - boxH - 8, boxW, boxH, W, H);
        if (rect) {
          // Subtle leader stem
          ctx.beginPath();
          ctx.moveTo(headPt.x, headPt.y);
          ctx.lineTo(rect.x + rect.w * 0.5, rect.y + rect.h);
          ctx.strokeStyle = _hexToRgba(accent, 0.55);
          ctx.lineWidth = 1;
          ctx.stroke();

          _drawRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 7);
          ctx.fillStyle = 'rgba(7, 11, 22, 0.90)';
          ctx.fill();
          ctx.strokeStyle = isSel ? '#22d3ee' : _hexToRgba(accent, 0.72);
          ctx.lineWidth = isSel ? 1.3 : 1.0;
          ctx.stroke();

          // Status dot + Name
          ctx.fillStyle = accent;
          ctx.beginPath();
          ctx.arc(rect.x + 10, rect.y + 12.5, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.font = '700 10.5px "JetBrains Mono", monospace';
          ctx.fillStyle = '#f8fafc';
          ctx.textAlign = 'left';
          ctx.fillText(shortName, rect.x + 18, rect.y + 16);

          ctx.font = '500 9.2px "JetBrains Mono", monospace';
          ctx.fillStyle = '#94a3b8';
          ctx.fillText(taskLine, rect.x + 10, rect.y + 29);
        }
      } else {
        ctx.font = '600 9.5px "JetBrains Mono", monospace';
        const tw = ctx.measureText(shortName).width;
        const boxW = tw + 20;
        const boxH = 20;
        const rect = _placeNonOverlappingLabel(placed, headPt.x - boxW * 0.5, headPt.y - boxH - 4, boxW, boxH, W, H);
        if (rect) {
          regularShown++;
          _drawRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 10);
          ctx.fillStyle = 'rgba(6, 10, 20, 0.76)';
          ctx.fill();
          ctx.strokeStyle = _hexToRgba(accent, 0.42);
          ctx.lineWidth = 0.85;
          ctx.stroke();

          ctx.fillStyle = accent;
          ctx.beginPath();
          ctx.arc(rect.x + 8, rect.y + 10, 2.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#e2e8f0';
          ctx.textAlign = 'left';
          ctx.fillText(shortName, rect.x + 14, rect.y + 13.5);
        }
      }
      ctx.restore();
    });

    // Up to 3 clean non-overlapping file-heat badges (zero overlap with agent pills!)
    heatCandidates.sort((a, b) => b.priority - a.priority);
    let heatShown = 0;
    for (let i = 0; i < heatCandidates.length && heatShown < 3; i++) {
      const hc = heatCandidates[i];
      const lbl = `${hc.file.slice(0, 18)} · ${hc.edits}e`;
      ctx.save();
      ctx.font = '600 8.8px "JetBrains Mono", monospace';
      const boxW = ctx.measureText(lbl).width + 16;
      const boxH = 18;
      const rect = _placeNonOverlappingLabel(placed, hc.x - boxW * 0.5, hc.y - boxH, boxW, boxH, W, H);
      if (rect) {
        heatShown++;
        _drawRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 5);
        ctx.fillStyle = 'rgba(8, 12, 22, 0.84)';
        ctx.fill();
        ctx.strokeStyle = _hexToRgba(hc.color, 0.55);
        ctx.lineWidth = 0.85;
        ctx.stroke();
        ctx.fillStyle = hc.color;
        ctx.textAlign = 'left';
        ctx.fillText(lbl, rect.x + 8, rect.y + 12.2);
      }
      ctx.restore();
    }
  }

  function _renderCleanRadar(sims) {
    if (!st.radarVisible) return;
    const rc = document.getElementById('officeRadarCanvas');
    if (!rc) return;
    const rctx = rc.getContext('2d');
    if (!rctx) return;
    const rw = rc.width, rh = rc.height;
    rctx.clearRect(0, 0, rw, rh);
    rctx.fillStyle = 'rgba(4, 8, 16, 0.88)';
    rctx.fillRect(0, 0, rw, rh);

    // Minimalist radar rings
    rctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
    rctx.lineWidth = 0.8;
    [22, 42, 62].forEach(rad => {
      rctx.beginPath();
      rctx.arc(rw * 0.5, rh * 0.5, rad, 0, Math.PI * 2);
      rctx.stroke();
    });

    const cntEl = document.getElementById('radarBlipCount');
    if (cntEl) cntEl.textContent = `${sims.length} AG`;

    sims.forEach(s => {
      const ag = _ag(s);
      const rx = rw * 0.5 + (s.x / 560) * (rw * 0.44);
      const ry = rh * 0.5 + (s.z / 320) * (rh * 0.44);
      const isSel = s.agent_id === selectedOfficeAgentId;
      rctx.fillStyle = isSel ? '#22d3ee' : _deptAccent(ag.department, ag.status);
      rctx.beginPath();
      rctx.arc(rx, ry, isSel ? 3.8 : 2.5, 0, Math.PI * 2);
      rctx.fill();
    });
  }

  function _scheduleNextStudioFrame(delayMs) {
    if (st.ecoTimerId) {
      clearTimeout(st.ecoTimerId);
      st.ecoTimerId = 0;
    }
    if (document.hidden || activeMainView !== 'office') {
      officeAnimRunning = false;
      return;
    }
    if (delayMs > 0) {
      st.ecoTimerId = setTimeout(() => {
        st.ecoTimerId = 0;
        if (!document.hidden && activeMainView === 'office') {
          st.rafId = requestAnimationFrame(renderOfficeStudio3DLoop);
        } else {
          officeAnimRunning = false;
        }
      }, delayMs);
    } else {
      st.rafId = requestAnimationFrame(renderOfficeStudio3DLoop);
    }
  }

  function renderOfficeStudio3DLoop(nowMs) {
    if (document.hidden || activeMainView !== 'office') {
      officeAnimRunning = false;
      return;
    }
    const canvas = document.getElementById('office3DCanvas');
    if (!canvas) {
      officeAnimRunning = false;
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      officeAnimRunning = false;
      return;
    }

    _initSpatialStudioCamera();
    _bindStudioInteractions();

    // Sync canvas DPR cleanly
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const cssW = Math.max(300, Math.round(canvas.clientWidth || 800));
    const cssH = Math.max(240, Math.round(canvas.clientHeight || 500));
    if (Math.abs(canvas.width - Math.round(cssW * dpr)) > 2 || Math.abs(canvas.height - Math.round(cssH * dpr)) > 2) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Honest measured FPS (handles tab switch gaps cleanly without reporting fake 1 FPS or fake 58 FPS)
    if (!st.fpsLastSample || (nowMs - st.fpsLastSample) > 3000) {
      st.fpsLastSample = nowMs;
      st.fpsAccumFrames = 1;
    } else {
      st.fpsAccumFrames++;
      const fpsDt = nowMs - st.fpsLastSample;
      if (fpsDt >= 700) {
        st.measuredFps = Math.max(1, Math.min(60, Math.round((st.fpsAccumFrames * 1000) / fpsDt)));
        const fpsEl = document.getElementById('offStatFps');
        if (fpsEl) fpsEl.textContent = `${st.measuredFps} FPS`;
        st.fpsAccumFrames = 0;
        st.fpsLastSample = nowMs;
      }
    }

    if (officeCam.autoRotate && !officeCam.dragging) {
      officeCam.yaw += 0.0024;
    }

    // Update clean spatial target coordinates & walking physics
    const sims = Object.values(officeSimAgents || {});
    let anyMoving = false;
    sims.forEach((sim, idx) => {
      const slot = _computeDeskSlotForAgent(sim, idx);
      sim.targetX = slot.x;
      sim.targetZ = slot.z;
      sim.deskIndex = slot.deskIndex;

      if (!Number.isFinite(sim.x) || !Number.isFinite(sim.z)) {
        sim.x = slot.x;
        sim.z = slot.z;
      }
      const dx = sim.targetX - sim.x;
      const dz = sim.targetZ - sim.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 1.5) {
        anyMoving = true;
        const step = Math.min(dist, 3.8);
        sim.x += (dx / dist) * step;
        sim.z += (dz / dist) * step;
      } else {
        sim.x = sim.targetX;
        sim.z = sim.targetZ;
      }
    });

    // Preserve Follow Camera contract
    const followedSim = (typeof getOfficeSimAgent === 'function' ? getOfficeSimAgent(selectedOfficeAgentId) : null) || officeSimAgents[selectedOfficeAgentId];
    if (officeCam.followMode && followedSim && typeof stepOfficeFollowCamera === 'function') {
      stepOfficeFollowCamera(officeCam, followedSim);
    }

    // Update projection cache & View Frustum Culling
    if (typeof updateOfficeCamTrig === 'function') updateOfficeCamTrig();
    if (typeof computeOfficeFrustum === 'function') {
      window._activeOfficeFrustum = computeOfficeFrustum(cssW, cssH, officeCam, 80);
    }

    let visCount = 0;
    let cullCount = 0;
    const cullOn = typeof officeFrustumCullingEnabled === 'undefined' ? true : !!officeFrustumCullingEnabled;
    sims.forEach(sim => {
      const inView = (!cullOn || typeof isAgentInOfficeFrustum !== 'function') ? true : isAgentInOfficeFrustum(sim, window._activeOfficeFrustum);
      sim.culled = !inView;
      if (inView) visCount++;
      else cullCount++;
    });

    const cullEl = document.getElementById('offStatCulled');
    const savedEl = document.getElementById('offStatCullSaved');
    if (cullEl) cullEl.textContent = `${visCount}/${sims.length} Vis`;
    if (savedEl) savedEl.textContent = cullCount > 0 ? `(${cullCount} culled)` : '';

    // Crisp Retina CSS-pixel projection space (responsive framing for 1280x800 and 1800x920+)
    st.viewW = cssW;
    st.viewH = cssH;
    st.effZoom = (officeCam.zoom || 0.92) * Math.min(1.18, Math.max(0.68, Math.min(cssW / 1160, cssH / 640)));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = cssW;
    const H = cssH;

    // 1. Floorplate, Zones, Core Plinth & MCP Rack
    _drawArchitecturalFloor(ctx, W, H, nowMs);

    // 2. Desks & Volumetric File Heat Prisms
    const heatCandidates = _drawWorkstationsAndHeatPrisms(ctx, nowMs, [], W, H);

    // 3. Curved Synaptic Beams to Working Agents
    _drawSynapticBeams(ctx, sims, nowMs);

    // 4. Depth-Sorted Holographic Agent Pods
    st.hitAgents = [];
    const visibleSims = sims
      .filter(s => !s.culled)
      .map(s => ({ sim: s, depth: _proj(s.x, 0, s.z).y }))
      .sort((a, b) => a.depth - b.depth);

    visibleSims.forEach(({ sim }) => {
      const pts = _drawAgentPod(ctx, sim, nowMs);
      st.hitAgents.push({
        agent_id: sim.agent_id,
        sx: pts.headPt.x,
        sy: pts.headPt.y + 12,
      });
    });

    // 5. Crisp Collision-Free Labels (Zero Label Soup!)
    _drawCleanLabels(ctx, sims, heatCandidates, W, H);

    // 6. Optional Radar 2D
    _renderCleanRadar(sims);

    // Adaptive Eco-FPS scheduling
    const activeMotion = officeCam.dragging || officeCam.autoRotate || anyMoving || nowMs < st.pulseBoostUntil;
    _scheduleNextStudioFrame(activeMotion ? 0 : 42);
  }

  // Override pulse handler cleanly so towers glow without clutter
  const _origPulse = window.pulseOfficeHoloTowers3D;
  window.pulseOfficeHoloTowers3D = function () {
    st.pulseBoostUntil = performance.now() + 2600;
    if (typeof _origPulse === 'function') {
      try { _origPulse(); } catch (_e) {}
    }
  };

  // Override default floor agent resolution to show REAL floor agents first without stuffing 24 clones
  window.resolveActiveOfficeFloorAgents = function () {
    if (typeof officeFloorWingMode !== 'undefined') {
      if (officeFloorWingMode === 'wing_b' && Array.isArray(officeSwarmFleet48) && officeSwarmFleet48.length >= 25) {
        return officeSwarmFleet48.slice(24, 48);
      }
      if (officeFloorWingMode === 'all_48' && Array.isArray(officeSwarmFleet48) && officeSwarmFleet48.length > 0) {
        return officeSwarmFleet48.slice(0, 48);
      }
    }
    if (Array.isArray(officeBaseAgentsCache) && officeBaseAgentsCache.length > 0) {
      return officeBaseAgentsCache.slice(0, 18);
    }
    return Array.isArray(officeSwarmFleet48) ? officeSwarmFleet48.slice(0, 12) : [];
  };

  // Clean camera presets centered on the new 4-zone architectural floorplate
  window.setOfficeCameraPreset = function (preset) {
    if (typeof officeCam === 'undefined') return;
    officeCam.followMode = false;
    if (typeof syncOfficeFollowUI === 'function') syncOfficeFollowUI();
    const presets = {
      overview:   { yaw: -0.62, pitch: 0.54, zoom: 0.92, x: 0,    z: -10 },
      command:    { yaw: -0.45, pitch: 0.52, zoom: 1.32, x: 0,    z: -155 },
      swarm_wing: { yaw: -0.58, pitch: 0.56, zoom: 1.18, x: -45,  z: 105 },
      desks:      { yaw: -0.82, pitch: 0.52, zoom: 1.25, x: 355,  z: -60 },
      lounge:     { yaw: -0.35, pitch: 0.54, zoom: 1.22, x: -375, z: 0 },
      mcp_room:   { yaw: -0.30, pitch: 0.48, zoom: 1.42, x: -420, z: -185 },
    };
    const p = presets[preset] || presets.overview;
    officeCam.yaw = p.yaw;
    officeCam.pitch = p.pitch;
    officeCam.zoom = p.zoom;
    officeCam.targetX = p.x;
    officeCam.targetZ = p.z;
    if (typeof showToast === 'function') {
      showToast(`🎥 Office Studio: ${preset}`);
    }
  };

  // Bind visibilitychange pause/resume cleanly
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && typeof activeMainView !== 'undefined' && activeMainView === 'office' && !officeAnimRunning) {
      officeAnimRunning = true;
      requestAnimationFrame(renderOfficeStudio3DLoop);
    }
  });

  // Wire into global renderOffice3DLoop entry point cleanly
  window.renderOffice3DLoop = renderOfficeStudio3DLoop;
  window.renderOfficeStudio3DLoop = renderOfficeStudio3DLoop;
})();
