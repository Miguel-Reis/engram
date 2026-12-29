// Engram v12.2 — Real Architectural Textured 3D Office Studio (Zero-Build WebGL2 + 2D HUD)
// =========================================================================================
// Full architectural 3D tech studio with procedural GPU textures & lightweight rendering:
//   - Zero external 3D libraries / zero network textures (100% CSP-safe, instant startup)
//   - 8 procedural 256x256 mipmapped GPU textures (oak parquet, micro-cement tiles,
//     acoustic oak wall slats, architectural plaster, woven rug, live syntax IDE screens,
//     42U server racks with LEDs, glass studio whiteboard)
//   - Cutaway architectural loft: North panoramic skyline window wall + West acoustic slat
//     feature wall, raised oak Command Core deck, 18 full workstations (dual monitors,
//     keyboards, desk lamps, ergonomic chairs), glass-walled MCP Server Room, Lounge with
//     L-sofa, coffee table, espresso bar & warm pendants, lush 3D potted plants, contact shadows
//   - Articulated multi-part 3D studio characters (seated typing animation + walking stride)
//   - Day / Night architectural lighting switcher (🌙 Night Studio ↔ ☀️ Daylight Loft)
//   - Sub-pixel synced transparent 2D HUD layer (#office3DCanvas) for crisp AABB labels & beams
//   - Ultra-lightweight: static world pre-batched into ~10 VBOs, <0.5ms GPU, 0 FPS when hidden
//   - Graceful fallback to 2D Canvas if WebGL2 is unavailable
// =========================================================================================
(function () {
  'use strict';

  // -------------------------------------------------------------------------
  // 1. ARCHITECTURAL FLOORPLAN & WORKSTATION COORDINATES
  // -------------------------------------------------------------------------
  const STUDIO_ZONES = [
    { id: 'command',     label: 'COMMAND CORE',    x1: -200, z1: -265, x2: 200,  z2: -65,  lblX: -186, lblZ: -74,  accent: '#22d3ee' },
    { id: 'engineering', label: 'ENGINEERING BAY', x1: -255, z1: -20,  x2: 220,  z2: 245,  lblX: -222, lblZ: 256,  accent: '#10b981' },
    { id: 'sessions',    label: 'LIVE SESSIONS',   x1: 245,  z1: -260, x2: 495,  z2: 220,  lblX: 258,  lblZ: 248,  accent: '#818cf8' },
    { id: 'servers',     label: 'MCP SERVER ROOM', x1: -505, z1: -265, x2: -245, z2: -85,  lblX: -488, lblZ: -102, accent: '#34d399' },
    { id: 'lounge',      label: 'LOUNGE & BAR',    x1: -505, z1: -45,  x2: -280, z2: 245,  lblX: -432, lblZ: 242,  accent: '#f59e0b' },
  ];

  // Generously spaced studio workstations (facing north = 0, facing west = 1)
  const STUDIO_DESKS = [
    // Command Core Executive Desks (0..1)
    { x: -118, z: -158, zone: 'command',     dir: 0, exec: true },
    { x: 118,  z: -158, zone: 'command',     dir: 0, exec: true },
    // Engineering Bay Row 1 (2..5)
    { x: -190, z: 45,   zone: 'engineering', dir: 0 },
    { x: -72,  z: 45,   zone: 'engineering', dir: 0 },
    { x: 46,   z: 45,   zone: 'engineering', dir: 0 },
    { x: 164,  z: 45,   zone: 'engineering', dir: 0 },
    // Engineering Bay Row 2 (6..9)
    { x: -190, z: 168,  zone: 'engineering', dir: 0 },
    { x: -72,  z: 168,  zone: 'engineering', dir: 0 },
    { x: 46,   z: 168,  zone: 'engineering', dir: 0 },
    { x: 164,  z: 168,  zone: 'engineering', dir: 0 },
    // Live Sessions Focus Wing (10..17)
    { x: 315,  z: -195, zone: 'sessions',    dir: 0 },
    { x: 430,  z: -195, zone: 'sessions',    dir: 0 },
    { x: 315,  z: -95,  zone: 'sessions',    dir: 0 },
    { x: 430,  z: -95,  zone: 'sessions',    dir: 0 },
    { x: 315,  z: 15,   zone: 'sessions',    dir: 0 },
    { x: 430,  z: 15,   zone: 'sessions',    dir: 0 },
    { x: 315,  z: 125,  zone: 'sessions',    dir: 0 },
    { x: 430,  z: 125,  zone: 'sessions',    dir: 0 },
  ];

  // Natural hangout spots in the Lounge & Coffee Bar
  const LOUNGE_SPOTS = [
    { x: -425, z: 58,  seated: true,  faceYaw: 0.3 },   // Sofa left
    { x: -375, z: 58,  seated: true,  faceYaw: -0.1 },  // Sofa center
    { x: -338, z: 105, seated: true,  faceYaw: -1.4 },  // Sofa chaise
    { x: -445, z: 155, seated: true,  faceYaw: 0.6 },   // Armchair 1
    { x: -355, z: 192, seated: false, faceYaw: -0.8 },  // Near coffee table
    { x: -445, z: -12, seated: false, faceYaw: 0.2 },   // Barista counter
    { x: -370, z: -12, seated: false, faceYaw: -0.3 },  // Espresso bar
    { x: -310, z: 170, seated: false, faceYaw: 0.8 },   // Plant corner
  ];

  const st = {
    hoveredAgentId: null,
    hoveredDeskIdx: -1,
    drawerOpen: false,
    radarVisible: false,
    lightingMode: (typeof localStorage !== 'undefined' && localStorage.getItem('engram_office_light')) || 'night',
    initializedCam: false,
    fpsAccumFrames: 0,
    fpsLastSample: 0,
    measuredFps: 0,
    hitAgents: [],
    hitDesks: [],
    pulseBoostUntil: 0,
    zoomReticle: { x: 0, y: 0, untilMs: 0, zoomIn: true },
    rafId: 0,
    ecoTimerId: 0,
    pointerBound: false,
    viewW: 1100,
    viewH: 700,
    vpMat: new Float32Array(16),
    camPos: [0, 380, 520],
    glReady: false,
    glFailed: false,
    gl: null,
    glCanvas: null,
    prog: null,
    loc: {},
    textures: {},
    staticBatches: [],
    glassBatches: [],
    dynBuf: null,
    dynData: new Float32Array(40000),
    dynPtr: 0,
  };

  // -------------------------------------------------------------------------
  // 2. COMPACT MAT4 MATH (ZERO ALLOCATION IN RENDER LOOP)
  // -------------------------------------------------------------------------
  const _mView = new Float32Array(16);
  const _mProj = new Float32Array(16);

  function mat4Perspective(out, fovy, aspect, near, far) {
    const f = 1.0 / Math.tan(fovy * 0.5);
    const nf = 1 / (near - far);
    out.fill(0);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) * nf;
    out[11] = -1;
    out[14] = 2 * far * near * nf;
    return out;
  }

  function mat4LookAt(out, eye, center, up) {
    let zx = eye[0] - center[0];
    let zy = eye[1] - center[1];
    let zz = eye[2] - center[2];
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len; zy /= len; zz /= len;

    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz) || 1;
    xx /= len; xy /= len; xz /= len;

    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
    out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
    out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
    out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    out[15] = 1;
    return out;
  }

  function mat4Mul(out, a, b) {
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
      out[c * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
      out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
      out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return out;
  }

  function _updateCameraMatrices(W, H) {
    const yaw = (typeof officeCam !== 'undefined' && Number.isFinite(officeCam.yaw)) ? officeCam.yaw : -0.58;
    const pitchRaw = (typeof officeCam !== 'undefined' && Number.isFinite(officeCam.pitch)) ? officeCam.pitch : 0.56;
    const pitch = Math.max(0.24, Math.min(1.22, pitchRaw));
    const zoom = (typeof officeCam !== 'undefined' && Number.isFinite(officeCam.zoom)) ? officeCam.zoom : 0.94;
    const tx = (typeof officeCam !== 'undefined' && Number.isFinite(officeCam.targetX)) ? officeCam.targetX : 0;
    const tz = (typeof officeCam !== 'undefined' && Number.isFinite(officeCam.targetZ)) ? officeCam.targetZ : -18;

    const aspect = Math.max(0.5, W / Math.max(1, H));
    const baseDist = aspect < 1.35 ? 1180 : 1040;
    const dist = Math.max(320, Math.min(2200, baseDist / Math.max(0.42, Math.min(2.6, zoom))));

    // Spherical orbit camera aligned with officeCam.yaw & pitch
    const horiz = dist * Math.cos(pitch);
    const camX = tx - Math.sin(yaw) * horiz;
    const camY = 26 + dist * Math.sin(pitch);
    const camZ = tz + Math.cos(yaw) * horiz;

    st.camPos[0] = camX;
    st.camPos[1] = camY;
    st.camPos[2] = camZ;

    mat4Perspective(_mProj, 34 * (Math.PI / 180), aspect, 25, 4200);
    mat4LookAt(_mView, st.camPos, [tx, 18, tz], [0, 1, 0]);
    mat4Mul(st.vpMat, _mProj, _mView);
  }

  function _raycastOfficeFloorPlane(sx, sy, planeY) {
    const W = Math.max(1, st.viewW || 1100);
    const H = Math.max(1, st.viewH || 700);
    _updateCameraMatrices(W, H);
    const aspect = Math.max(0.5, W / H);
    const tanHalf = Math.tan((34 * Math.PI) / 360);
    const ndcX = (sx / W) * 2 - 1;
    const ndcY = 1 - (sy / H) * 2;
    const vx = ndcX * aspect * tanHalf;
    const vy = ndcY * tanHalf;

    // Extract orthonormal camera basis directly from column-major _mView
    const rx = _mView[0], ry = _mView[4], rz = _mView[8];
    const ux = _mView[1], uy = _mView[5], uz = _mView[9];
    const fx = -_mView[2], fy = -_mView[6], fz = -_mView[10];

    const dx = fx + rx * vx + ux * vy;
    const dy = fy + ry * vx + uy * vy;
    const dz = fz + rz * vx + uz * vy;

    if (dy >= -0.04) return null;
    const t = ((planeY !== undefined ? planeY : 18) - st.camPos[1]) / dy;
    if (t < 20 || t > 3800) return null;
    return {
      x: st.camPos[0] + dx * t,
      z: st.camPos[2] + dz * t,
    };
  }

  window.handleOfficeWebGLWheelZoom = function (e) {
    if (typeof officeCam === 'undefined') return;
    const canvas = document.getElementById('office3DCanvas');
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    const oldZoom = officeCam.zoom || 0.96;
    const zoomIn = e.deltaY < 0;
    const step = Math.min(0.22, Math.max(0.08, Math.abs(e.deltaY) * 0.0012));
    const factor = zoomIn ? (1 + step) : (1 / (1 + step));
    const newZoom = Math.max(0.45, Math.min(3.2, oldZoom * factor));
    if (Math.abs(newZoom - oldZoom) < 0.001) return;

    const hit = _raycastOfficeFloorPlane(sx, sy, 18);
    const distFromCenter = Math.hypot(sx - rect.width * 0.5, sy - rect.height * 0.5);
    if (officeCam.followMode && distFromCenter > 32) {
      officeCam.followMode = false;
      if (typeof syncOfficeFollowUI === 'function') syncOfficeFollowUI();
    }

    officeCam.zoom = newZoom;
    if (officeCam.followMode) {
      officeCam.followZoom = newZoom;
    } else if (hit) {
      const scaleRatio = 1 - (oldZoom / newZoom);
      officeCam.targetX = Math.max(-520, Math.min(520, officeCam.targetX + (hit.x - officeCam.targetX) * scaleRatio));
      officeCam.targetZ = Math.max(-300, Math.min(280, officeCam.targetZ + (hit.z - officeCam.targetZ) * scaleRatio));
      if (!zoomIn && newZoom < 0.78) {
        const pull = Math.min(0.22, (0.78 - newZoom) * 0.45);
        officeCam.targetX += (-10 - officeCam.targetX) * pull;
        officeCam.targetZ += (-18 - officeCam.targetZ) * pull;
      }
    }

    const now = performance.now();
    st.zoomReticle = { x: sx, y: sy, untilMs: now + 340, zoomIn };
    st.pulseBoostUntil = Math.max(st.pulseBoostUntil, now + 420);
  };

  function _proj(x, y, z) {
    const m = st.vpMat;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const cz = m[2] * x + m[6] * y + m[10] * z + m[14];
    const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (cw <= 0.001) return { x: -9999, y: -9999, depth: 99999, visible: false };
    const invW = 1 / cw;
    return {
      x: (cx * invW * 0.5 + 0.5) * st.viewW,
      y: (0.5 - cy * invW * 0.5) * st.viewH,
      depth: cz * invW,
      scale: Math.max(0.4, Math.min(2.2, 950 / cw)),
      visible: true,
    };
  }

  // -------------------------------------------------------------------------
  // 3. COLOR & HELPER UTILITIES
  // -------------------------------------------------------------------------
  function _hexToRgb01(hex) {
    const c = String(hex || '#22d3ee').replace('#', '').trim();
    if (c.length === 3) {
      return [parseInt(c[0] + c[0], 16) / 255, parseInt(c[1] + c[1], 16) / 255, parseInt(c[2] + c[2], 16) / 255];
    }
    return [
      (parseInt(c.slice(0, 2), 16) || 34) / 255,
      (parseInt(c.slice(2, 4), 16) || 211) / 255,
      (parseInt(c.slice(4, 6), 16) || 238) / 255,
    ];
  }

  function _hexToRgba(hex, alpha) {
    const [r, g, b] = _hexToRgb01(hex);
    return `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${alpha})`;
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
    if (pct >= 72) return { hex: '#fb7185', rgb: [0.98, 0.44, 0.52] };
    if (pct >= 42) return { hex: '#fbbf24', rgb: [0.98, 0.75, 0.14] };
    return { hex: '#38bdf8', rgb: [0.22, 0.74, 0.97] };
  }

  function _ag(sim) {
    return (sim && sim.data && typeof sim.data === 'object') ? sim.data : (sim || {});
  }

  // Deterministic pseudo-random for crisp procedural textures (identical every load)
  function _hash2(x, y) {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return s - Math.floor(s);
  }

  // -------------------------------------------------------------------------
  // 4. PROCEDURAL 256x256 GPU TEXTURES (ZERO EXTERNAL ASSETS, ~4MS STARTUP)
  // -------------------------------------------------------------------------
  function _makeCanvasTex(gl, size, drawFn, repeat) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    drawFn(ctx, size);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    const ext = gl.getExtension('EXT_texture_filter_anisotropic');
    if (ext) {
      const maxAniso = gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4;
      gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, maxAniso));
    }
    return tex;
  }

  function _buildAllProceduralTextures(gl) {
    const T = {};

    // 1) Plain white 1x1 (for solid colored / shaded PBR materials)
    T.white = _makeCanvasTex(gl, 8, (ctx, s) => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, s, s);
    }, true);

    // 2) Polished Architectural Micro-Cement Concrete Floor Tiles (256x256)
    T.concrete = _makeCanvasTex(gl, 256, (ctx, s) => {
      ctx.fillStyle = '#252c3a';
      ctx.fillRect(0, 0, s, s);
      // Subtle organic trowel mottling
      for (let i = 0; i < 650; i++) {
        const x = _hash2(i, 1) * s;
        const y = _hash2(i, 2) * s;
        const r = 4 + _hash2(i, 3) * 18;
        const lum = _hash2(i, 4) > 0.5 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.045)';
        ctx.fillStyle = lum;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Fine architectural 2x2 large-format porcelain/concrete tile seams
      ctx.strokeStyle = 'rgba(8, 12, 20, 0.52)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, s - 2, s - 2);
      ctx.beginPath();
      ctx.moveTo(s * 0.5, 0); ctx.lineTo(s * 0.5, s);
      ctx.moveTo(0, s * 0.5); ctx.lineTo(s, s * 0.5);
      ctx.stroke();
      // Crisp micro-bevel highlight on tile edge
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(s * 0.5 + 2, 0); ctx.lineTo(s * 0.5 + 2, s);
      ctx.moveTo(0, s * 0.5 + 2); ctx.lineTo(s, s * 0.5 + 2);
      ctx.stroke();
    }, true);

    // 3) Warm European Oak Parquet Flooring (256x256)
    T.oak = _makeCanvasTex(gl, 256, (ctx, s) => {
      const planks = 8;
      const ph = s / planks;
      for (let r = 0; r < planks; r++) {
        const y = r * ph;
        const splitX = ((r % 2) * 0.5 + _hash2(r, 9) * 0.25) * s;
        const segs = [[0, splitX], [splitX, s]];
        segs.forEach(([x0, x1], si) => {
          const v = _hash2(r * 3 + si, 5);
          const rr = Math.round(132 + v * 28);
          const gg = Math.round(92 + v * 22);
          const bb = Math.round(58 + v * 14);
          ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
          ctx.fillRect(x0, y, x1 - x0, ph);
          // Wood grain fibers
          for (let g = 0; g < 16; g++) {
            const gy = y + (g + 0.5) * (ph / 16);
            ctx.strokeStyle = g % 3 === 0 ? 'rgba(42,24,10,0.13)' : 'rgba(255,220,175,0.06)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(x0, gy);
            ctx.bezierCurveTo(
              x0 + (x1 - x0) * 0.33, gy + (_hash2(r, g) - 0.5) * 3,
              x0 + (x1 - x0) * 0.66, gy + (_hash2(g, r) - 0.5) * 3,
              x1, gy
            );
            ctx.stroke();
          }
          // Plank joint seam
          ctx.strokeStyle = 'rgba(22, 13, 6, 0.55)';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(x0 + 0.5, y + 0.5, Math.max(1, x1 - x0 - 1), ph - 1);
        });
      }
    }, true);

    // 4) Acoustic Vertical Oak Wood Slats over Dark Felt (Feature Wall)
    T.slats = _makeCanvasTex(gl, 256, (ctx, s) => {
      ctx.fillStyle = '#11141c';
      ctx.fillRect(0, 0, s, s);
      const count = 16;
      const step = s / count;
      for (let i = 0; i < count; i++) {
        const x = i * step;
        const v = _hash2(i, 12);
        const grad = ctx.createLinearGradient(x, 0, x + step * 0.66, 0);
        grad.addColorStop(0, `rgb(${Math.round(135 + v * 20)}, ${Math.round(92 + v * 16)}, ${Math.round(56 + v * 12)})`);
        grad.addColorStop(0.75, `rgb(${Math.round(108 + v * 18)}, ${Math.round(72 + v * 14)}, ${Math.round(42 + v * 10)})`);
        grad.addColorStop(1, '#3a2414');
        ctx.fillStyle = grad;
        ctx.fillRect(x + 2, 0, step * 0.66, s);
        // Subtle vertical wood grain
        ctx.fillStyle = 'rgba(255, 224, 180, 0.08)';
        ctx.fillRect(x + 3, 0, 1.5, s);
      }
    }, true);

    // 5) Architectural Plaster / Concrete Wall with subtle panel joints
    T.plaster = _makeCanvasTex(gl, 256, (ctx, s) => {
      const g = ctx.createLinearGradient(0, 0, 0, s);
      g.addColorStop(0, '#2a3344');
      g.addColorStop(1, '#1e2635');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 400; i++) {
        ctx.fillStyle = _hash2(i, 7) > 0.5 ? 'rgba(255,255,255,0.022)' : 'rgba(0,0,0,0.03)';
        ctx.fillRect(_hash2(i, 8) * s, _hash2(i, 9) * s, 6, 3);
      }
      // Subtle vertical architectural reveal seams + baseboard
      ctx.strokeStyle = 'rgba(8, 12, 20, 0.32)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(s * 0.5, 0); ctx.lineTo(s * 0.5, s);
      ctx.stroke();
      ctx.fillStyle = '#121824';
      ctx.fillRect(0, s - 16, s, 16);
    }, true);

    // 6) Woven Charcoal-Indigo Lounge Area Rug
    T.carpet = _makeCanvasTex(gl, 128, (ctx, s) => {
      ctx.fillStyle = '#252c3d';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 4) {
        for (let x = 0; x < s; x += 4) {
          const v = _hash2(x, y);
          ctx.fillStyle = ((x + y) % 8 === 0)
            ? `rgba(148,163,184,${0.08 + v * 0.08})`
            : `rgba(15,23,42,${0.18 + v * 0.12})`;
          ctx.fillRect(x, y, 3, 2);
        }
      }
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.22)';
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, s - 8, s - 8);
    }, true);

    // 7) Live Syntax-Highlighted IDE Monitor Texture (256x128)
    T.screen = _makeCanvasTex(gl, 256, (ctx, s) => {
      ctx.fillStyle = '#09111f';
      ctx.fillRect(0, 0, s, s);
      // Top IDE bar
      ctx.fillStyle = '#111c2e';
      ctx.fillRect(0, 0, s, 18);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(8, 6, 6, 6);
      ctx.fillStyle = '#f59e0b'; ctx.fillRect(18, 6, 6, 6);
      ctx.fillStyle = '#10b981'; ctx.fillRect(28, 6, 6, 6);
      // Sidebar file explorer
      ctx.fillStyle = '#0d1626';
      ctx.fillRect(0, 18, 48, s - 18);
      for (let i = 0; i < 11; i++) {
        ctx.fillStyle = i === 2 ? '#22d3ee' : 'rgba(148,163,184,0.38)';
        ctx.fillRect(8, 28 + i * 16, 20 + (i % 3) * 6, 5);
      }
      // Syntax-highlighted code lines
      const cols = ['#22d3ee', '#34d399', '#a78bfa', '#fbbf24', '#e2e8f0', '#38bdf8'];
      for (let line = 0; line < 14; line++) {
        const y = 28 + line * 13;
        const indent = (line % 4 === 0) ? 0 : ((line % 3) * 14);
        let cx = 58 + indent;
        for (let tok = 0; tok < 4; tok++) {
          const w = 14 + Math.floor(_hash2(line, tok) * 34);
          if (cx + w > s - 10) break;
          ctx.fillStyle = cols[(line + tok * 2) % cols.length];
          ctx.fillRect(cx, y, w, 5);
          cx += w + 6;
        }
      }
      // Bottom terminal glow strip
      ctx.fillStyle = '#071520';
      ctx.fillRect(48, s - 42, s - 48, 42);
      ctx.fillStyle = '#10b981';
      ctx.fillRect(58, s - 30, 82, 5);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(58, s - 18, 124, 5);
    }, false);

    // 8) 42U Server Rack Perforated Steel + Status LEDs
    T.server = _makeCanvasTex(gl, 256, (ctx, s) => {
      ctx.fillStyle = '#101622';
      ctx.fillRect(0, 0, s, s);
      // Rack side rails
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, 0, 14, s);
      ctx.fillRect(s - 14, 0, 14, s);
      const blades = 10;
      const bh = (s - 16) / blades;
      for (let i = 0; i < blades; i++) {
        const y = 8 + i * bh;
        ctx.fillStyle = '#172030';
        ctx.fillRect(18, y + 2, s - 36, bh - 5);
        // Ventilation slots
        ctx.fillStyle = '#070b12';
        for (let vx = 26; vx < s - 78; vx += 8) {
          ctx.fillRect(vx, y + 6, 4, bh - 13);
        }
        // Bright status LEDs
        ctx.fillStyle = i % 3 === 0 ? '#22d3ee' : '#10b981';
        ctx.fillRect(s - 56, y + bh * 0.4, 8, 5);
        ctx.fillStyle = i % 4 === 1 ? '#fbbf24' : '#38bdf8';
        ctx.fillRect(s - 42, y + bh * 0.4, 6, 5);
        ctx.fillStyle = '#34d399';
        ctx.fillRect(s - 31, y + bh * 0.4, 5, 5);
      }
    }, false);

    // 9) Architectural Glass Whiteboard with Diagram Strokes
    T.whiteboard = _makeCanvasTex(gl, 256, (ctx, s) => {
      ctx.fillStyle = '#dce7f2';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, s - 6, s - 6);
      // Architecture boxes & arrows
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 3;
      ctx.strokeRect(24, 34, 62, 42);
      ctx.strokeRect(104, 34, 62, 42);
      ctx.strokeRect(184, 34, 50, 42);
      ctx.strokeStyle = '#059669';
      ctx.strokeRect(64, 128, 126, 46);
      // Arrows
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(86, 55); ctx.lineTo(104, 55);
      ctx.moveTo(166, 55); ctx.lineTo(184, 55);
      ctx.moveTo(135, 76); ctx.lineTo(128, 128);
      ctx.stroke();
      // Sticky notes
      ctx.fillStyle = '#fde047'; ctx.fillRect(24, 194, 34, 30);
      ctx.fillStyle = '#67e8f9'; ctx.fillRect(68, 194, 34, 30);
      ctx.fillStyle = '#fda4af'; ctx.fillRect(112, 194, 34, 30);
    }, false);

    // 10) Panoramic Studio Skyline Window Texture
    T.window = _makeCanvasTex(gl, 256, (ctx, s) => {
      const g = ctx.createLinearGradient(0, 0, 0, s);
      g.addColorStop(0, '#0f203c');
      g.addColorStop(0.55, '#1d3c66');
      g.addColorStop(0.85, '#3b577d');
      g.addColorStop(1, '#1e293b');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      // Distant soft city skyline silhouettes
      ctx.fillStyle = 'rgba(8, 14, 28, 0.72)';
      const blds = [
        [8, 118, 28], [40, 88, 32], [76, 132, 24], [104, 72, 36],
        [146, 104, 26], [176, 62, 34], [214, 110, 34],
      ];
      blds.forEach(([bx, by, bw]) => {
        ctx.fillRect(bx, by, bw, s - by);
        // Tiny warm skyscraper window dots
        ctx.fillStyle = 'rgba(253, 224, 140, 0.45)';
        for (let wy = by + 8; wy < s - 12; wy += 12) {
          for (let wx = bx + 5; wx < bx + bw - 6; wx += 8) {
            if (_hash2(wx, wy) > 0.45) ctx.fillRect(wx, wy, 3, 4);
          }
        }
        ctx.fillStyle = 'rgba(8, 14, 28, 0.72)';
      });
      // Diagonal glass specular sheen
      const sheen = ctx.createLinearGradient(0, 0, s, s);
      sheen.addColorStop(0, 'rgba(186, 230, 253, 0.14)');
      sheen.addColorStop(0.4, 'rgba(186, 230, 253, 0.02)');
      sheen.addColorStop(0.52, 'rgba(255, 255, 255, 0.12)');
      sheen.addColorStop(0.65, 'rgba(186, 230, 253, 0.0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(0, 0, s, s);
    }, false);

    // 11) Bright Daylight Panoramic Studio Window Texture (used when lightingMode === 'day')
    T.windowDay = _makeCanvasTex(gl, 256, (ctx, s) => {
      const g = ctx.createLinearGradient(0, 0, 0, s);
      g.addColorStop(0, '#4f9be8');
      g.addColorStop(0.52, '#8ac6f8');
      g.addColorStop(0.84, '#d9eefc');
      g.addColorStop(1, '#b7d2e8');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      // Soft wispy sunlit clouds
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.ellipse(68, 52, 46, 12, 0, 0, Math.PI * 2);
      ctx.ellipse(182, 40, 52, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      // Sunlit glass skyscrapers silhouette
      const blds = [
        [8, 134, 28, '#7ca2c7'], [40, 108, 32, '#8ab0d4'], [76, 144, 24, '#7397bc'],
        [104, 92, 36, '#90b6d9'], [146, 120, 26, '#7ba0c4'], [176, 84, 34, '#95bcdf'], [214, 126, 34, '#80a6cb'],
      ];
      blds.forEach(([bx, by, bw, col]) => {
        ctx.fillStyle = col;
        ctx.fillRect(bx, by, bw, s - by);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
        for (let wy = by + 8; wy < s - 10; wy += 12) {
          ctx.fillRect(bx + 4, wy, bw - 8, 3);
        }
      });
      // Crisp daylight glass reflection
      const sheen = ctx.createLinearGradient(0, 0, s, s);
      sheen.addColorStop(0, 'rgba(255, 255, 255, 0.30)');
      sheen.addColorStop(0.45, 'rgba(255, 255, 255, 0.04)');
      sheen.addColorStop(0.56, 'rgba(255, 255, 255, 0.22)');
      sheen.addColorStop(0.70, 'rgba(255, 255, 255, 0.0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(0, 0, s, s);
    }, false);

    return T;
  }

  // -------------------------------------------------------------------------
  // 5. GEOMETRY BUILDER (12 FLOATS PER VERTEX: pos3, norm3, uv2, col4)
  // -------------------------------------------------------------------------
  const STRIDE = 12;

  function _createMeshAcc() {
    return { arr: [] };
  }

  function _pushVert(acc, x, y, z, nx, ny, nz, u, v, r, g, b, a) {
    acc.arr.push(x, y, z, nx, ny, nz, u, v, r, g, b, a);
  }

  function _pushQuad(acc, p0, p1, p2, p3, n, u0, v0, u1, v1, col) {
    const [r, g, b, a] = col;
    const [nx, ny, nz] = n;
    _pushVert(acc, p0[0], p0[1], p0[2], nx, ny, nz, u0, v0, r, g, b, a);
    _pushVert(acc, p1[0], p1[1], p1[2], nx, ny, nz, u1, v0, r, g, b, a);
    _pushVert(acc, p2[0], p2[1], p2[2], nx, ny, nz, u1, v1, r, g, b, a);
    _pushVert(acc, p0[0], p0[1], p0[2], nx, ny, nz, u0, v0, r, g, b, a);
    _pushVert(acc, p2[0], p2[1], p2[2], nx, ny, nz, u1, v1, r, g, b, a);
    _pushVert(acc, p3[0], p3[1], p3[2], nx, ny, nz, u0, v1, r, g, b, a);
  }

  // Add axis-aligned or Y-rotated 3D box (cx, yBottom, cz, w, h, d)
  function _addBox(acc, cx, y0, cz, w, h, d, col, uvScale, rotY) {
    const hw = w * 0.5, hd = d * 0.5, y1 = y0 + h;
    const c = col.length === 4 ? col : [col[0], col[1], col[2], 1.0];
    const us = uvScale || 1;
    const cos = rotY ? Math.cos(rotY) : 1;
    const sin = rotY ? Math.sin(rotY) : 0;

    function xf(lx, ly, lz) {
      if (!rotY) return [cx + lx, ly, cz + lz];
      return [cx + lx * cos - lz * sin, ly, cz + lx * sin + lz * cos];
    }
    function nf(nx, ny, nz) {
      if (!rotY) return [nx, ny, nz];
      return [nx * cos - nz * sin, ny, nx * sin + nz * cos];
    }

    const p000 = xf(-hw, y0, -hd), p100 = xf(hw, y0, -hd), p101 = xf(hw, y0, hd), p001 = xf(-hw, y0, hd);
    const p010 = xf(-hw, y1, -hd), p110 = xf(hw, y1, -hd), p111 = xf(hw, y1, hd), p011 = xf(-hw, y1, hd);

    const uw = us > 0 ? (w / us) : 1;
    const ud = us > 0 ? (d / us) : 1;
    const uh = us > 0 ? (h / us) : 1;

    // Top (+Y)
    _pushQuad(acc, p010, p110, p111, p011, [0, 1, 0], 0, 0, uw, ud, c);
    // Front (+Z)
    _pushQuad(acc, p001, p101, p111, p011, nf(0, 0, 1), 0, 0, uw, uh, c);
    // Back (-Z)
    _pushQuad(acc, p100, p000, p010, p110, nf(0, 0, -1), 0, 0, uw, uh, c);
    // Right (+X)
    _pushQuad(acc, p101, p100, p110, p111, nf(1, 0, 0), 0, 0, ud, uh, c);
    // Left (-X)
    _pushQuad(acc, p000, p001, p011, p010, nf(-1, 0, 0), 0, 0, ud, uh, c);
  }

  // Soft baked ground contact shadow quad (slightly above floor y)
  function _addShadowQuad(acc, cx, y, cz, w, d, alpha) {
    const hw = w * 0.5, hd = d * 0.5;
    _pushQuad(
      acc,
      [cx - hw, y, cz - hd], [cx + hw, y, cz - hd], [cx + hw, y, cz + hd], [cx - hw, y, cz + hd],
      [0, 1, 0], 0, 0, 1, 1, [0.01, 0.02, 0.04, alpha || 0.36]
    );
  }

  // Octahedron / diamond crystal (for Engram Core)
  function _addDiamond(acc, cx, cy, cz, r, h, rotY, col) {
    const top = [cx, cy + h, cz];
    const bot = [cx, cy - h, cz];
    const pts = [];
    for (let i = 0; i < 6; i++) {
      const a = rotY + (i / 6) * Math.PI * 2;
      pts.push([cx + Math.cos(a) * r, cy, cz + Math.sin(a) * r]);
    }
    const [cr, cg, cb, ca] = col;
    for (let i = 0; i < 6; i++) {
      const a = pts[i], b = pts[(i + 1) % 6];
      const mx = (a[0] + b[0]) * 0.5 - cx;
      const mz = (a[2] + b[2]) * 0.5 - cz;
      const ln = Math.hypot(mx, h * 0.5, mz) || 1;
      // Upper face
      _pushVert(acc, top[0], top[1], top[2], mx / ln, (h * 0.5) / ln, mz / ln, 0.5, 1, cr, cg, cb, ca);
      _pushVert(acc, a[0], a[1], a[2], mx / ln, (h * 0.5) / ln, mz / ln, 0, 0, cr, cg, cb, ca);
      _pushVert(acc, b[0], b[1], b[2], mx / ln, (h * 0.5) / ln, mz / ln, 1, 0, cr, cg, cb, ca);
      // Lower face
      _pushVert(acc, bot[0], bot[1], bot[2], mx / ln, -(h * 0.5) / ln, mz / ln, 0.5, 0, cr * 0.8, cg * 0.8, cb * 0.8, ca);
      _pushVert(acc, b[0], b[1], b[2], mx / ln, -(h * 0.5) / ln, mz / ln, 1, 1, cr * 0.8, cg * 0.8, cb * 0.8, ca);
      _pushVert(acc, a[0], a[1], a[2], mx / ln, -(h * 0.5) / ln, mz / ln, 0, 1, cr * 0.8, cg * 0.8, cb * 0.8, ca);
    }
  }

  // -------------------------------------------------------------------------
  // 6. BUILD STATIC ARCHITECTURAL STUDIO WORLD (BATCHED BY MATERIAL)
  // -------------------------------------------------------------------------
  function _addWorkstationFurniture(M, x, z, isExec) {
    const deskW = isExec ? 92 : 76;
    const deskD = isExec ? 44 : 38;
    const yBase = isExec ? 5 : 0;
    const deskH = 26;

    // Ground contact shadow
    _addShadowQuad(M.glass, x, yBase + 0.6, z + 6, deskW + 18, deskD + 30, 0.34);

    // Powder-coated steel desk legs (A-frame side panels + crossbeam)
    const legCol = [0.16, 0.19, 0.25, 1.0];
    _addBox(M.solid, x - deskW * 0.44, yBase, z - deskD * 0.38, 3.2, deskH - 2, deskD * 0.76, legCol, 0);
    _addBox(M.solid, x + deskW * 0.44, yBase, z - deskD * 0.38, 3.2, deskH - 2, deskD * 0.76, legCol, 0);
    _addBox(M.solid, x, yBase + 7, z - deskD * 0.34, deskW * 0.86, 2.5, 2.5, legCol, 0);

    // Thick architectural walnut/oak desktop (textured!)
    const topTint = isExec ? [0.98, 0.90, 0.80, 1.0] : [0.88, 0.84, 0.78, 1.0];
    _addBox(M.oak, x, yBase + deskH - 2.5, z, deskW, 3.0, deskD, topTint, 110);

    // Dark wool felt desk mat + mechanical keyboard + mouse
    const topY = yBase + deskH + 0.5;
    _addBox(M.solid, x - 3, topY, z + 4, 42, 0.6, 17, [0.12, 0.14, 0.19, 1.0], 0);
    _addBox(M.solid, x - 7, topY + 0.6, z + 4, 21, 1.4, 7.5, [0.22, 0.25, 0.32, 1.0], 0);
    _addBox(M.solid, x + 11, topY + 0.6, z + 5, 3.8, 1.2, 5.5, [0.24, 0.28, 0.36, 1.0], 0);

    // Ceramic coffee mug
    _addBox(M.solid, x + deskW * 0.33, topY, z + 6, 4.2, 5.2, 4.2, [0.88, 0.85, 0.80, 1.0], 0);

    // Dual Monitor Arm + Curved Ultrawide Main Display + Vertical Side Display
    const monZ = z - deskD * 0.28;
    _addBox(M.solid, x - 4, topY, monZ - 2, 3.2, 12, 3.2, [0.18, 0.21, 0.28, 1.0], 0);
    // Main bezel + emissive IDE code screen
    _addBox(M.solid, x - 6, topY + 8, monZ, isExec ? 42 : 34, 19, 2.2, [0.08, 0.10, 0.15, 1.0], 0);
    _pushQuad(
      M.screen,
      [x - 6 - (isExec ? 19.5 : 15.5), topY + 9.2, monZ + 1.3],
      [x - 6 + (isExec ? 19.5 : 15.5), topY + 9.2, monZ + 1.3],
      [x - 6 + (isExec ? 19.5 : 15.5), topY + 25.8, monZ + 1.3],
      [x - 6 - (isExec ? 19.5 : 15.5), topY + 25.8, monZ + 1.3],
      [0, 0, 1], 0, 0, 1, 1, [1.0, 1.0, 1.0, 1.0]
    );
    // Secondary angled portrait code monitor
    const sx = x + (isExec ? 24 : 20);
    _addBox(M.solid, sx, topY + 7, monZ + 3, 13, 21, 2.0, [0.09, 0.11, 0.16, 1.0], 0, -0.35);
    _pushQuad(
      M.screen,
      [sx - 4.8, topY + 8.5, monZ + 5.8],
      [sx + 4.8, topY + 8.5, monZ + 2.4],
      [sx + 4.8, topY + 26.8, monZ + 2.4],
      [sx - 4.8, topY + 26.8, monZ + 5.8],
      [-0.34, 0, 0.94], 0, 0, 1, 1, [0.92, 0.96, 1.0, 1.0]
    );

    // Warm architectural desk lamp on left edge
    _addBox(M.solid, x - deskW * 0.39, topY, monZ + 2, 5.5, 1.2, 5.5, [0.18, 0.20, 0.24, 1.0], 0);
    _addBox(M.solid, x - deskW * 0.39, topY + 1.2, monZ + 2, 1.6, 16, 1.6, [0.22, 0.24, 0.28, 1.0], 0);
    _addBox(M.emissive, x - deskW * 0.35, topY + 16, monZ + 4, 8, 2.4, 4.2, [1.0, 0.84, 0.56, 1.0], 0);

    // Ergonomic Mesh Office Chair positioned in front of desk
    const cz = z + 27;
    _addBox(M.solid, x, yBase + 1.5, cz, 16, 2.0, 3.2, [0.15, 0.17, 0.22, 1.0], 0);
    _addBox(M.solid, x, yBase + 1.5, cz, 3.2, 2.0, 16, [0.15, 0.17, 0.22, 1.0], 0);
    _addBox(M.solid, x, yBase + 3.5, cz, 3.2, 11, 3.2, [0.22, 0.25, 0.30, 1.0], 0);
    // Seat cushion + armrests + mesh backrest
    const chairFabric = isExec ? [0.20, 0.28, 0.38, 1.0] : [0.18, 0.21, 0.27, 1.0];
    _addBox(M.solid, x, yBase + 14.5, cz, 19, 3.5, 18, chairFabric, 0);
    _addBox(M.solid, x, yBase + 18, cz + 8.2, 18, 21, 2.8, chairFabric, 0);
    _addBox(M.solid, x - 10, yBase + 18, cz + 1, 2.2, 6.5, 12, [0.14, 0.16, 0.20, 1.0], 0);
    _addBox(M.solid, x + 10, yBase + 18, cz + 1, 2.2, 6.5, 12, [0.14, 0.16, 0.20, 1.0], 0);
  }

  function _addPottedPlant(M, x, yBase, z, scale) {
    const s = scale || 1.0;
    _addShadowQuad(M.glass, x, yBase + 0.6, z, 28 * s, 28 * s, 0.32);
    // Minimalist matte ceramic planter + dark soil
    _addBox(M.solid, x, yBase, z, 18 * s, 16 * s, 18 * s, [0.76, 0.73, 0.68, 1.0], 0);
    _addBox(M.solid, x, yBase + 15.2 * s, z, 15 * s, 1.4 * s, 15 * s, [0.20, 0.14, 0.10, 1.0], 0);
    // Branched stems
    _addBox(M.solid, x, yBase + 16 * s, z, 2.8 * s, 20 * s, 2.8 * s, [0.34, 0.24, 0.15, 1.0], 0);
    // Layered 3D emerald foliage clusters (natural organic silhouette)
    const leaf1 = [0.16, 0.48, 0.31, 1.0];
    const leaf2 = [0.22, 0.60, 0.38, 1.0];
    const leaf3 = [0.12, 0.38, 0.24, 1.0];
    _addBox(M.solid, x, yBase + 27 * s, z, 18 * s, 11 * s, 18 * s, leaf3, 0, 0.35);
    _addBox(M.solid, x - 5 * s, yBase + 33 * s, z + 3 * s, 14 * s, 10 * s, 14 * s, leaf1, 0, 0.8);
    _addBox(M.solid, x + 5 * s, yBase + 35 * s, z - 4 * s, 13 * s, 10 * s, 13 * s, leaf2, 0, -0.4);
    _addBox(M.solid, x, yBase + 41 * s, z, 11 * s, 8 * s, 11 * s, leaf2, 0, 0.15);
  }

  function _buildStaticStudioWorld(gl) {
    const M = {
      concrete: _createMeshAcc(),
      oak:      _createMeshAcc(),
      slats:    _createMeshAcc(),
      plaster:  _createMeshAcc(),
      carpet:   _createMeshAcc(),
      screen:   _createMeshAcc(),
      server:   _createMeshAcc(),
      whiteboard: _createMeshAcc(),
      window:   _createMeshAcc(),
      solid:    _createMeshAcc(),
      emissive: _createMeshAcc(),
      glass:    _createMeshAcc(),
    };

    // -----------------------------------------------------------------------
    // A. ARCHITECTURAL FLOOR SLAB (1060 x 560) & ZONE FLOORING
    // -----------------------------------------------------------------------
    // Deep architectural plinth base under floor
    _addBox(M.solid, 0, -20, -10, 1074, 19.5, 576, [0.07, 0.09, 0.13, 1.0], 0);
    // Main polished architectural concrete floor slab
    _addBox(M.concrete, 0, -1, -10, 1060, 1.2, 560, [0.95, 0.97, 1.0, 1.0], 115);

    // Zone 1: Command Core Raised Warm European Oak Parquet Deck
    _addBox(M.oak, 0, 0, -165, 405, 5.2, 200, [1.0, 0.96, 0.90, 1.0], 130);
    // Recessed cyan architectural LED trim along Command Core front/sides
    _addBox(M.emissive, 0, 0.5, -64.5, 406, 2.2, 1.6, [0.18, 0.85, 0.96, 1.0], 0);
    _addBox(M.emissive, -203, 0.5, -165, 1.6, 2.2, 200, [0.18, 0.85, 0.96, 1.0], 0);
    _addBox(M.emissive, 203, 0.5, -165, 1.6, 2.2, 200, [0.18, 0.85, 0.96, 1.0], 0);

    // Zone 5: Lounge Warm Oak Floor + Textured Woven Area Rug
    _addBox(M.oak, -395, 0, 102, 230, 1.6, 290, [0.94, 0.88, 0.80, 1.0], 135);
    _addBox(M.carpet, -395, 1.6, 118, 178, 1.2, 152, [0.95, 0.96, 1.0, 1.0], 90);

    // Zone 4: Raised Dark Technical Floor inside MCP Server Room
    _addBox(M.concrete, -378, 0, -176, 250, 2.5, 182, [0.58, 0.66, 0.78, 1.0], 68);

    // Subtle zone floor accent trim lines
    _addBox(M.emissive, -18, 0.4, -22, 470, 0.8, 1.5, [0.08, 0.72, 0.50, 1.0], 0);
    _addBox(M.emissive, 244, 0.4, -20, 1.5, 0.8, 480, [0.50, 0.54, 0.96, 1.0], 0);

    // -----------------------------------------------------------------------
    // B. CUTAWAY ARCHITECTURAL WALLS (NORTH PANORAMIC WINDOWS + WEST OAK SLATS)
    // -----------------------------------------------------------------------
    const wallH = 138;
    const northZ = -290;
    const westX = -530;

    // North Architectural Wall — Solid Structural Piers + Header + Sill
    _addBox(M.plaster, 0, 0, northZ, 1066, 26, 12, [0.92, 0.95, 1.0, 1.0], 120);        // Lower sill wall
    _addBox(M.plaster, 0, wallH - 16, northZ, 1066, 16, 14, [0.92, 0.95, 1.0, 1.0], 120); // Top architectural beam
    const pierXs = [-522, -236, 224, 522];
    pierXs.forEach(px => {
      _addBox(M.plaster, px, 26, northZ, 26, wallH - 42, 14, [0.92, 0.95, 1.0, 1.0], 100);
    });

    // 3 Panoramic Floor-to-Ceiling Studio Windows with Aluminum Mullions & City Skyline!
    const windowBays = [
      { x1: -509, x2: -249 },
      { x1: -223, x2: 211 },
      { x1: 237,  x2: 509 },
    ];
    windowBays.forEach(bay => {
      const w = bay.x2 - bay.x1;
      const cx = (bay.x1 + bay.x2) * 0.5;
      // Glowing skyline window quad
      _pushQuad(
        M.window,
        [bay.x1, 26, northZ + 4.5],
        [bay.x2, 26, northZ + 4.5],
        [bay.x2, wallH - 16, northZ + 4.5],
        [bay.x1, wallH - 16, northZ + 4.5],
        [0, 0, 1], 0, 0, 1, 1, [1.0, 1.0, 1.0, 1.0]
      );
      // Black anodized aluminum mullions
      const divs = Math.max(2, Math.round(w / 95));
      for (let i = 1; i < divs; i++) {
        const mx = bay.x1 + (w * i) / divs;
        _addBox(M.solid, mx, 26, northZ + 5.5, 3.2, wallH - 42, 4.5, [0.10, 0.12, 0.16, 1.0], 0);
      }
      _addBox(M.solid, cx, 92, northZ + 5.5, w, 2.8, 4.5, [0.10, 0.12, 0.16, 1.0], 0);
      // Subtle floor moonlight/sunlight projection patch inside room!
      _pushQuad(
        M.glass,
        [bay.x1 + 12, 1.5, northZ + 12],
        [bay.x2 - 12, 1.5, northZ + 12],
        [bay.x2 - 2,  1.5, northZ + 105],
        [bay.x1 + 22, 1.5, northZ + 105],
        [0, 1, 0], 0, 0, 1, 1, [0.45, 0.72, 0.98, 0.06]
      );
    });

    // West Architectural Feature Wall (Oak Acoustic Wood Slats + Studio Signage + Whiteboard)
    _addBox(M.plaster, westX, 0, -10, 12, wallH, 566, [0.90, 0.93, 0.98, 1.0], 120);
    // Warm vertical acoustic oak slats panel along Lounge & Center-West wall
    _pushQuad(
      M.slats,
      [westX + 6.8, 14, -45],
      [westX + 6.8, 14, 240],
      [westX + 6.8, wallH - 12, 240],
      [westX + 6.8, wallH - 12, -45],
      [1, 0, 0], 0, 0, 2.4, 1.0, [1.0, 0.96, 0.90, 1.0]
    );
    // Architectural backlit light bar above West slats
    _addBox(M.emissive, westX + 8.5, wallH - 14, 98, 3.0, 2.5, 265, [1.0, 0.82, 0.52, 1.0], 0);

    // Architectural Glass Whiteboard mounted on Server/Command divider pier
    _addBox(M.solid, -236, 44, -278, 86, 54, 3.0, [0.16, 0.20, 0.26, 1.0], 0);
    _pushQuad(
      M.whiteboard,
      [-276, 47, -276],
      [-196, 47, -276],
      [-196, 95, -276],
      [-276, 95, -276],
      [0, 0, 1], 0, 0, 1, 1, [1.0, 1.0, 1.0, 1.0]
    );

    // Open Architectural Studio Bookshelf against West Lounge Wall (visible colorful books!)
    _addBox(M.oak, -521, 2, 140, 3.2, 74, 68, [0.76, 0.68, 0.58, 1.0], 90);        // Back panel
    _addBox(M.oak, -513, 2, 107.5, 19, 74, 3.0, [0.85, 0.78, 0.68, 1.0], 90);      // North side
    _addBox(M.oak, -513, 2, 172.5, 19, 74, 3.0, [0.85, 0.78, 0.68, 1.0], 90);      // South side
    [2, 22, 42, 62, 73.5].forEach(sy => {
      _addBox(M.oak, -513, sy, 140, 19, 2.6, 65, [0.90, 0.82, 0.72, 1.0], 90);
    });
    const bookCols = [
      [0.14, 0.74, 0.86, 1], [0.94, 0.64, 0.18, 1], [0.16, 0.72, 0.50, 1],
      [0.56, 0.48, 0.92, 1], [0.90, 0.36, 0.46, 1], [0.86, 0.88, 0.94, 1],
    ];
    for (let shelf = 0; shelf < 3; shelf++) {
      const sy = 4.6 + shelf * 20;
      for (let b = 0; b < 7; b++) {
        _addBox(M.solid, -511, sy, 114 + b * 8.4, 13.5, 12 + (b % 3) * 2.4, 5.4, bookCols[(shelf * 3 + b) % bookCols.length], 0);
      }
    }

    // -----------------------------------------------------------------------
    // C. GLASS-ENCLOSED MCP SERVER ROOM (NORTHWEST CORNER)
    // -----------------------------------------------------------------------
    // 6 Full 42U Server Racks with perforated fronts & glowing LEDs
    for (let i = 0; i < 6; i++) {
      const rx = -480 + (i % 3) * 58;
      const rz = -238 + Math.floor(i / 3) * 66;
      _addShadowQuad(M.glass, rx, 3.0, rz, 44, 38, 0.38);
      _addBox(M.solid, rx, 2.5, rz, 34, 68, 28, [0.10, 0.13, 0.19, 1.0], 0);
      // Textured 42U blade front panel
      _pushQuad(
        M.server,
        [rx - 15.5, 5, rz + 14.3],
        [rx + 15.5, 5, rz + 14.3],
        [rx + 15.5, 68, rz + 14.3],
        [rx - 15.5, 68, rz + 14.3],
        [0, 0, 1], 0, 0, 1, 1, [1.0, 1.0, 1.0, 1.0]
      );
      // Top emerald status beacon bar
      _addBox(M.emissive, rx, 70.5, rz + 11, 22, 1.8, 2.2, [0.16, 0.88, 0.62, 1.0], 0);
    }

    // Architectural Glass Partition Walls enclosing Server Room (black steel mullions + translucent glass!)
    const partH = 92;
    // South glass wall of Server Room (z = -85, from x = -522 to -252, leaving doorway gap)
    _addBox(M.solid, -425, 0, -85, 194, 4, 4, [0.10, 0.12, 0.17, 1.0], 0);
    _addBox(M.solid, -425, partH, -85, 194, 4, 4, [0.10, 0.12, 0.17, 1.0], 0);
    [-520, -456, -392, -328].forEach(mx => _addBox(M.solid, mx, 0, -85, 3.2, partH + 2, 4, [0.10, 0.12, 0.17, 1.0], 0));
    _pushQuad(M.glass, [-518, 4, -85], [-330, 4, -85], [-330, partH, -85], [-518, partH, -85], [0, 0, 1], 0, 0, 1, 1, [0.30, 0.78, 0.85, 0.14]);
    // East glass wall of Server Room (x = -252, from z = -280 to -85)
    _addBox(M.solid, -252, 0, -182, 4, 4, 195, [0.10, 0.12, 0.17, 1.0], 0);
    _addBox(M.solid, -252, partH, -182, 4, 4, 195, [0.10, 0.12, 0.17, 1.0], 0);
    [-276, -214, -150, -86].forEach(mz => _addBox(M.solid, -252, 0, mz, 4, partH + 2, 3.2, [0.10, 0.12, 0.17, 1.0], 0));
    _pushQuad(M.glass, [-252, 4, -276], [-252, 4, -86], [-252, partH, -86], [-252, partH, -276], [1, 0, 0], 0, 0, 1, 1, [0.30, 0.78, 0.85, 0.14]);

    // Glass acoustic divider separating Engineering Bay & Live Sessions Wing
    _addBox(M.solid, 240, 0, -25, 3.5, 4, 340, [0.12, 0.14, 0.20, 1.0], 0);
    _addBox(M.solid, 240, 62, -25, 3.5, 3, 340, [0.12, 0.14, 0.20, 1.0], 0);
    [-190, -80, 30, 140].forEach(mz => _addBox(M.solid, 240, 0, mz, 3.5, 64, 3.5, [0.12, 0.14, 0.20, 1.0], 0));
    _pushQuad(M.glass, [240, 4, -190], [240, 4, 140], [240, 62, 140], [240, 62, -190], [1, 0, 0], 0, 0, 1, 1, [0.48, 0.56, 0.96, 0.11]);

    // -----------------------------------------------------------------------
    // D. CENTRAL ENGRAM HOLOGRAPHIC CORE TABLE (0, 5, -158)
    // -----------------------------------------------------------------------
    _addShadowQuad(M.glass, 0, 5.6, -158, 86, 86, 0.36);
    _addBox(M.solid, 0, 5, -158, 36, 16, 36, [0.11, 0.16, 0.24, 1.0], 0);
    _addBox(M.emissive, 0, 21, -158, 42, 2.2, 42, [0.14, 0.86, 0.96, 1.0], 0);
    // Smoked holographic glass console tabletop
    _addBox(M.glass, 0, 22.8, -158, 66, 2.5, 66, [0.16, 0.72, 0.88, 0.34], 0);

    // -----------------------------------------------------------------------
    // E. ALL 18 ARCHITECTURAL WORKSTATIONS (DESKS, DUAL MONITORS, CHAIRS)
    // -----------------------------------------------------------------------
    STUDIO_DESKS.forEach(d => _addWorkstationFurniture(M, d.x, d.z, !!d.exec));

    // -----------------------------------------------------------------------
    // F. LOUNGE & BARISTA COFFEE BAR (SOUTHWEST CORNER)
    // -----------------------------------------------------------------------
    // L-Shaped Modern Architectural Sofa (slate fabric + oak plinth + warm pillows)
    const sofaFab = [0.24, 0.28, 0.37, 1.0];
    const sofaDark = [0.18, 0.21, 0.29, 1.0];
    _addShadowQuad(M.glass, -395, 3.2, 62, 134, 48, 0.34);
    _addBox(M.oak, -395, 3, 56, 118, 5, 38, [0.85, 0.78, 0.68, 1.0], 90);
    _addBox(M.solid, -395, 8, 58, 116, 9, 34, sofaFab, 0);          // Main seat cushion
    _addBox(M.solid, -395, 17, 43, 116, 16, 9, sofaDark, 0);        // Backrest
    _addBox(M.solid, -451, 8, 58, 8, 17, 36, sofaDark, 0);          // Left armrest
    // L-chaise wing
    _addBox(M.oak, -342, 3, 102, 36, 5, 58, [0.85, 0.78, 0.68, 1.0], 90);
    _addBox(M.solid, -342, 8, 102, 34, 9, 56, sofaFab, 0);
    _addBox(M.solid, -327, 17, 102, 8, 14, 56, sofaDark, 0);
    // Warm amber & teal accent throw pillows
    _addBox(M.solid, -434, 17, 51, 13, 11, 6, [0.88, 0.56, 0.16, 1.0], 0, 0.22);
    _addBox(M.solid, -356, 17, 51, 13, 11, 6, [0.14, 0.68, 0.72, 1.0], 0, -0.25);

    // Accent Lounge Armchair
    _addShadowQuad(M.glass, -445, 3.2, 155, 38, 38, 0.30);
    _addBox(M.oak, -445, 3, 155, 28, 5, 28, [0.85, 0.78, 0.68, 1.0], 80);
    _addBox(M.solid, -445, 8, 155, 28, 9, 26, [0.76, 0.48, 0.22, 1.0], 0, 0.45);
    _addBox(M.solid, -453, 17, 162, 26, 15, 7, [0.68, 0.42, 0.18, 1.0], 0, 0.45);

    // Low Oak & Glass Coffee Table
    _addShadowQuad(M.glass, -402, 3.2, 118, 60, 38, 0.28);
    _addBox(M.solid, -424, 3, 118, 3, 12, 26, [0.16, 0.18, 0.22, 1.0], 0);
    _addBox(M.solid, -380, 3, 118, 3, 12, 26, [0.16, 0.18, 0.22, 1.0], 0);
    _addBox(M.oak, -402, 14, 118, 54, 2.5, 32, [0.95, 0.88, 0.78, 1.0], 85);
    // Open silver laptop + 2 mugs on coffee table
    _addBox(M.solid, -412, 16.5, 118, 14, 1.0, 10, [0.74, 0.78, 0.84, 1.0], 0, 0.2);
    _addBox(M.solid, -390, 16.5, 120, 4, 4.5, 4, [0.92, 0.90, 0.86, 1.0], 0);

    // Barista Espresso Coffee Bar Counter (North edge of Lounge)
    _addShadowQuad(M.glass, -405, 2.4, -22, 144, 44, 0.34);
    _addBox(M.oak, -405, 1.5, -26, 134, 31, 30, [0.72, 0.56, 0.40, 1.0], 90);
    // Dark architectural marble countertop
    _addBox(M.solid, -405, 32.5, -26, 140, 3.2, 34, [0.14, 0.16, 0.22, 1.0], 0);
    // Brushed chrome commercial espresso machine + warm cup stack
    _addBox(M.solid, -432, 35.7, -28, 28, 18, 20, [0.72, 0.76, 0.82, 1.0], 0);
    _addBox(M.solid, -432, 39, -18, 22, 8, 3, [0.14, 0.17, 0.22, 1.0], 0);
    _addBox(M.emissive, -432, 50, -17.5, 14, 1.6, 1.2, [1.0, 0.65, 0.22, 1.0], 0);
    _addBox(M.solid, -384, 35.7, -26, 14, 12, 14, [0.22, 0.26, 0.34, 1.0], 0); // Grinder
    // 2 Warm Glowing Architectural Pendant Lamps hanging over Coffee Bar
    [-432, -378].forEach(px => {
      _addBox(M.solid, px, 78, -24, 1.4, 42, 1.4, [0.16, 0.18, 0.22, 1.0], 0);
      _addBox(M.solid, px, 72, -24, 16, 6.5, 16, [0.15, 0.17, 0.22, 1.0], 0);
      _addBox(M.emissive, px, 70.5, -24, 12, 2.0, 12, [1.0, 0.82, 0.48, 1.0], 0);
    });

    // -----------------------------------------------------------------------
    // G. LUSH 3D POTTED STUDIO PLANTS (ORGANIC WARMTH AROUND THE SPACE)
    // -----------------------------------------------------------------------
    _addPottedPlant(M, -214, 5, -252, 1.15);
    _addPottedPlant(M, 214,  5, -252, 1.15);
    _addPottedPlant(M, -496, 1.5, 224, 1.25);
    _addPottedPlant(M, -296, 1.5, 220, 1.05);
    _addPottedPlant(M, 226,  0, 228, 1.15);
    _addPottedPlant(M, 488,  0, -248, 1.15);
    _addPottedPlant(M, 488,  0, 222, 1.10);
    _addPottedPlant(M, -246, 0, -56, 0.92);

    // Upload each material mesh as a single static GPU VBO!
    st.staticBatches = [];
    st.glassBatches = [];
    const upload = (acc, texKey, emissiveStrength, isGlass) => {
      if (!acc.arr.length) return;
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(acc.arr), gl.STATIC_DRAW);
      const batch = {
        buf,
        count: acc.arr.length / STRIDE,
        texKey,
        tex: st.textures[texKey] || st.textures.white,
        emissive: emissiveStrength || 0.0,
      };
      if (isGlass) st.glassBatches.push(batch);
      else st.staticBatches.push(batch);
    };

    upload(M.concrete,   'concrete',   0.0,  false);
    upload(M.oak,        'oak',        0.0,  false);
    upload(M.slats,      'slats',      0.0,  false);
    upload(M.plaster,    'plaster',    0.0,  false);
    upload(M.carpet,     'carpet',     0.0,  false);
    upload(M.whiteboard, 'whiteboard', 0.14, false);
    upload(M.server,     'server',     0.22, false);
    upload(M.screen,     'screen',     0.72, false);
    upload(M.window,     'window',     0.65, false);
    upload(M.solid,      'white',      0.0,  false);
    upload(M.emissive,   'white',      0.92, false);
    upload(M.glass,      'white',      0.10, true);
  }

  // -------------------------------------------------------------------------
  // 7. WEBGL2 SHADER & ENGINE INITIALIZATION (LIGHTWEIGHT PBR-LITE)
  // -------------------------------------------------------------------------
  const VS_SRC = `#version 300 es
    precision highp float;
    layout(location=0) in vec3 aPos;
    layout(location=1) in vec3 aNorm;
    layout(location=2) in vec2 aUv;
    layout(location=3) in vec4 aCol;
    uniform mat4 uVP;
    out vec3 vWorldPos;
    out vec3 vNorm;
    out vec2 vUv;
    out vec4 vCol;
    void main() {
      vWorldPos = aPos;
      vNorm = aNorm;
      vUv = aUv;
      vCol = aCol;
      gl_Position = uVP * vec4(aPos, 1.0);
    }
  `;

  const FS_SRC = `#version 300 es
    precision highp float;
    in vec3 vWorldPos;
    in vec3 vNorm;
    in vec2 vUv;
    in vec4 vCol;
    uniform sampler2D uTex;
    uniform vec3 uCamPos;
    uniform float uEmissive;
    uniform float uDayFactor;
    out vec4 outColor;

    void main() {
      vec4 texCol = texture(uTex, vUv);
      vec3 base = texCol.rgb * vCol.rgb;
      float alpha = texCol.a * vCol.a;
      vec3 N = normalize(vNorm);
      if (!gl_FrontFacing) N = -N;
      vec3 V = normalize(uCamPos - vWorldPos);

      // Key architectural directional light (sunlight / studio moon-key)
      vec3 Lkey = normalize(mix(vec3(0.45, 0.78, 0.42), vec3(0.55, 0.82, 0.35), uDayFactor));
      float ndl = max(dot(N, Lkey), 0.0);

      // Hemisphere ambient (cool architectural sky / warm oak bounce)
      vec3 skyAmb = mix(vec3(0.18, 0.24, 0.36), vec3(0.58, 0.68, 0.80), uDayFactor);
      vec3 gndAmb = mix(vec3(0.10, 0.09, 0.11), vec3(0.32, 0.28, 0.24), uDayFactor);
      vec3 hemi = mix(gndAmb, skyAmb, N.y * 0.5 + 0.5);

      // Key diffuse
      vec3 keyCol = mix(vec3(0.72, 0.84, 0.98), vec3(1.05, 0.99, 0.90), uDayFactor);
      vec3 lit = base * (hemi + keyCol * ndl * mix(0.68, 0.86, uDayFactor));

      // Warm Lounge Pendant & Coffee Bar local point light (-405, 78, -20)
      vec3 pWarm = vec3(-405.0, 82.0, 15.0) - vWorldPos;
      float dWarm = length(pWarm);
      float attWarm = 1.0 / (1.0 + 0.000016 * dWarm * dWarm);
      float ndWarm = max(dot(N, normalize(pWarm)), 0.0);
      lit += base * vec3(1.0, 0.74, 0.40) * ndWarm * attWarm * mix(0.85, 0.32, uDayFactor);

      // Cool Cyan Engram Core local point light (0, 44, -158)
      vec3 pCore = vec3(0.0, 46.0, -158.0) - vWorldPos;
      float dCore = length(pCore);
      float attCore = 1.0 / (1.0 + 0.000022 * dCore * dCore);
      float ndCore = max(dot(N, normalize(pCore)), 0.0);
      lit += base * vec3(0.16, 0.84, 0.96) * ndCore * attCore * mix(0.75, 0.30, uDayFactor);

      // Soft Emerald Server Room light (-385, 58, -195)
      vec3 pSrv = vec3(-385.0, 58.0, -195.0) - vWorldPos;
      float dSrv = length(pSrv);
      float attSrv = 1.0 / (1.0 + 0.000032 * dSrv * dSrv);
      float ndSrv = max(dot(N, normalize(pSrv)), 0.0);
      lit += base * vec3(0.14, 0.82, 0.56) * ndSrv * attSrv * mix(0.55, 0.18, uDayFactor);

      // Subtle architectural Blinn-Phong specular sheen
      vec3 H = normalize(Lkey + V);
      float spec = pow(max(dot(N, H), 0.0), 28.0) * 0.16;
      lit += keyCol * spec;

      // Emissive blend (screens, lamps, core, skyline windows)
      vec3 finalCol = mix(lit, base * 1.15, clamp(uEmissive, 0.0, 1.0));

      // Subtle distance vignette / atmospheric depth
      float fogDist = length(uCamPos - vWorldPos);
      float fogFactor = clamp((fogDist - 1350.0) / 1400.0, 0.0, 0.38);
      vec3 fogCol = mix(vec3(0.025, 0.04, 0.08), vec3(0.11, 0.16, 0.24), uDayFactor);
      finalCol = mix(finalCol, fogCol, fogFactor);

      outColor = vec4(finalCol, alpha);
    }
  `;

  function _compileShader(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.warn('[Office3D WebGL] Shader error:', gl.getShaderInfoLog(s));
      gl.deleteShader(s);
      return null;
    }
    return s;
  }

  function _ensureWebGL() {
    if (st.glReady) return true;
    if (st.glFailed) return false;
    const stage = document.getElementById('officeStageWrap');
    const hudCanvas = document.getElementById('office3DCanvas');
    if (!stage || !hudCanvas) return false;

    let glCanvas = document.getElementById('officeWebGLCanvas');
    if (!glCanvas) {
      glCanvas = document.createElement('canvas');
      glCanvas.id = 'officeWebGLCanvas';
      glCanvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;z-index:1;pointer-events:none;';
      stage.insertBefore(glCanvas, hudCanvas);
      hudCanvas.style.zIndex = '2';
      hudCanvas.style.background = 'transparent';
    }

    const gl = glCanvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) {
      st.glFailed = true;
      glCanvas.style.display = 'none';
      return false;
    }

    const vs = _compileShader(gl, gl.VERTEX_SHADER, VS_SRC);
    const fs = _compileShader(gl, gl.FRAGMENT_SHADER, FS_SRC);
    if (!vs || !fs) {
      st.glFailed = true;
      return false;
    }
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      st.glFailed = true;
      return false;
    }

    st.gl = gl;
    st.glCanvas = glCanvas;
    st.prog = prog;
    st.loc = {
      uVP: gl.getUniformLocation(prog, 'uVP'),
      uTex: gl.getUniformLocation(prog, 'uTex'),
      uCamPos: gl.getUniformLocation(prog, 'uCamPos'),
      uEmissive: gl.getUniformLocation(prog, 'uEmissive'),
      uDayFactor: gl.getUniformLocation(prog, 'uDayFactor'),
    };
    st.textures = _buildAllProceduralTextures(gl);
    _buildStaticStudioWorld(gl);
    st.dynBuf = gl.createBuffer();
    st.glReady = true;
    return true;
  }

  function _bindAttribs(gl) {
    const bp = STRIDE * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, bp, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, bp, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, bp, 24);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, bp, 32);
  }

  function _drawBatch(gl, buf, count, tex, emissive) {
    if (!count) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    _bindAttribs(gl);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1f(st.loc.uEmissive, emissive || 0.0);
    gl.drawArrays(gl.TRIANGLES, 0, count);
  }

  function _drawDynMesh(gl, acc, emissive) {
    if (!acc.arr.length) return;
    const count = acc.arr.length / STRIDE;
    gl.bindBuffer(gl.ARRAY_BUFFER, st.dynBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(acc.arr), gl.DYNAMIC_DRAW);
    _bindAttribs(gl);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, st.textures.white);
    gl.uniform1f(st.loc.uEmissive, emissive || 0.0);
    gl.drawArrays(gl.TRIANGLES, 0, count);
  }

  // -------------------------------------------------------------------------
  // 8. ARTICULATED 3D STUDIO CHARACTERS & DYNAMIC HOLOGRAPHIC ELEMENTS
  // -------------------------------------------------------------------------
  function _addArticulated3DAgent(dynOpaque, dynEmissive, dynGlass, sim, nowMs) {
    const ag = _ag(sim);
    const isWorking = ag.status === 'working';
    const isSel = sim.agent_id === selectedOfficeAgentId;
    const isHov = sim.agent_id === st.hoveredAgentId;
    const accentHex = _deptAccent(ag.department, ag.status);
    const accRgb = _hexToRgb01(accentHex);

    const x = sim.x;
    const z = sim.z;
    const yBase = (sim.deskIndex === 0 || sim.deskIndex === 1) ? 5.2 : 0.2;
    const isMoving = !!sim._moving;
    const phase = nowMs * 0.008 + (sim.deskIndex || 0) * 1.3;

    // Ground shadow & selection/status ring
    _addShadowQuad(dynGlass, x, yBase + 0.5, z, 22, 22, 0.34);
    if (isSel || isHov || isWorking) {
      const rCol = isSel ? [0.14, 0.88, 0.96, 0.72] : [accRgb[0], accRgb[1], accRgb[2], isWorking ? 0.42 : 0.22];
      const rw = isSel ? 24 : 18;
      _addBox(dynEmissive, x, yBase + 0.4, z - rw * 0.5, rw, 1.0, 1.5, rCol, 0);
      _addBox(dynEmissive, x, yBase + 0.4, z + rw * 0.5, rw, 1.0, 1.5, rCol, 0);
      _addBox(dynEmissive, x - rw * 0.5, yBase + 0.4, z, 1.5, 1.0, rw, rCol, 0);
      _addBox(dynEmissive, x + rw * 0.5, yBase + 0.4, z, 1.5, 1.0, rw, rCol, 0);
    }

    const pantsCol = [0.14, 0.17, 0.24, 1.0];
    const shoeCol  = [0.85, 0.88, 0.92, 1.0];
    const skinCol  = [0.86, 0.70, 0.58, 1.0];
    const hairCol  = [0.14, 0.13, 0.16, 1.0];
    const jacketCol = isWorking
      ? [0.18 + accRgb[0] * 0.58, 0.18 + accRgb[1] * 0.58, 0.22 + accRgb[2] * 0.58, 1.0]
      : [0.30, 0.34, 0.42, 1.0];

    const seated = (isWorking && !isMoving) || (!!sim._loungeSeated && !isMoving);
    const yaw = isMoving ? (sim._walkYaw || 0) : (seated && isWorking ? 0 : (sim._idleYaw || 0));

    if (seated) {
      // Seated Studio Posture (cleanly perched on ergonomic chair / sofa)
      const seatY = yBase + 16.5;
      const typeBob = isWorking ? Math.sin(nowMs * 0.014 + (sim.deskIndex || 0)) * 1.4 : 0;

      // Shoes + bent lower legs
      _addBox(dynOpaque, x - 4.2, yBase + 0.5, z - 5, 4.0, 3.0, 6.2, shoeCol, 0);
      _addBox(dynOpaque, x + 4.2, yBase + 0.5, z - 5, 4.0, 3.0, 6.2, shoeCol, 0);
      _addBox(dynOpaque, x - 4.2, yBase + 3.5, z - 3.5, 4.0, 12.5, 4.4, pantsCol, 0);
      _addBox(dynOpaque, x + 4.2, yBase + 3.5, z - 3.5, 4.0, 12.5, 4.4, pantsCol, 0);
      // Thighs forward
      _addBox(dynOpaque, x, seatY - 1.5, z - 1.5, 13.5, 4.2, 10.5, pantsCol, 0);
      // Torso jacket
      _addBox(dynOpaque, x, seatY + 2.5, z + 1.5, 13.5, 15.5, 8.2, jacketCol, 0);
      // Articulated forearms typing toward keyboard
      _addBox(dynOpaque, x - 8.2, seatY + 7.5 + typeBob * 0.4, z - 4.5, 3.5, 4.0, 11.5, jacketCol, 0);
      _addBox(dynOpaque, x + 8.2, seatY + 7.5 - typeBob * 0.4, z - 4.5, 3.5, 4.0, 11.5, jacketCol, 0);
      // Head + hair + glowing studio headset accent
      const headY = seatY + 19.0 + Math.abs(typeBob) * 0.25;
      _addBox(dynOpaque, x, headY, z + 1.0, 9.6, 9.6, 9.6, skinCol, 0);
      _addBox(dynOpaque, x, headY + 6.5, z + 1.4, 10.2, 3.8, 10.2, hairCol, 0);
      _addBox(dynEmissive, x, headY + 4.2, z - 4.0, 7.6, 2.0, 1.4, [accRgb[0], accRgb[1], accRgb[2], 1.0], 0);
    } else {
      // Standing / Walking Studio Posture (with articulated leg & arm stride!)
      const stride = isMoving ? Math.sin(phase) * 5.2 : 0;
      const bounce = isMoving ? Math.abs(Math.cos(phase)) * 1.6 : 0;
      const hipY = yBase + 16.5 + bounce;
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const part = (acc, lx, ly, lz, w, h, d, col) => {
        const wx = x + lx * cy - lz * sy;
        const wz = z + lx * sy + lz * cy;
        _addBox(acc, wx, ly, wz, w, h, d, col, 0, yaw);
      };

      // Legs
      part(dynOpaque, -3.6, yBase, stride, 4.2, 3.0, 6.2, shoeCol);
      part(dynOpaque, 3.6, yBase, -stride, 4.2, 3.0, 6.2, shoeCol);
      part(dynOpaque, -3.6, yBase + 3.0, stride * 0.6, 4.2, 14.0, 4.4, pantsCol);
      part(dynOpaque, 3.6, yBase + 3.0, -stride * 0.6, 4.2, 14.0, 4.4, pantsCol);
      // Torso
      part(dynOpaque, 0, hipY, 0, 13.8, 16.5, 8.2, jacketCol);
      // Swinging arms
      part(dynOpaque, -8.6, hipY + 3.0, -stride * 0.5, 3.4, 12.5, 4.0, jacketCol);
      part(dynOpaque, 8.6, hipY + 3.0, stride * 0.5, 3.4, 12.5, 4.0, jacketCol);
      // Head + hair + headset LED
      const headY = hipY + 17.5;
      part(dynOpaque, 0, headY, 0, 9.6, 9.6, 9.6, skinCol);
      part(dynOpaque, 0, headY + 6.6, 0, 10.2, 3.8, 10.2, hairCol);
      part(dynEmissive, 0, headY + 4.0, 4.6, 7.2, 1.9, 1.2, [accRgb[0], accRgb[1], accRgb[2], 1.0]);
    }
  }

  function _renderWebGLScene(W, H, dpr, sims, nowMs) {
    const gl = st.gl;
    const cw = Math.round(W * dpr);
    const ch = Math.round(H * dpr);
    if (st.glCanvas.width !== cw || st.glCanvas.height !== ch) {
      st.glCanvas.width = cw;
      st.glCanvas.height = ch;
    }

    const isDay = st.lightingMode === 'day';
    gl.viewport(0, 0, cw, ch);
    if (isDay) gl.clearColor(0.09, 0.13, 0.20, 1.0);
    else gl.clearColor(0.02, 0.035, 0.068, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(st.prog);
    gl.uniformMatrix4fv(st.loc.uVP, false, st.vpMat);
    gl.uniform3fv(st.loc.uCamPos, st.camPos);
    gl.uniform1i(st.loc.uTex, 0);
    gl.uniform1f(st.loc.uDayFactor, isDay ? 1.0 : 0.0);

    // 1. Opaque Static Architectural Studio (10 batched GPU VBOs!)
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    for (let i = 0; i < st.staticBatches.length; i++) {
      const b = st.staticBatches[i];
      const tex = (b.texKey === 'window' && isDay) ? (st.textures.windowDay || b.tex) : b.tex;
      const em = (b.texKey === 'window' && isDay) ? 0.82 : b.emissive;
      _drawBatch(gl, b.buf, b.count, tex, em);
    }

    // 2. Dynamic Opaque & Emissive Elements (Agents + Engram Core Crystal + Heat Prisms)
    const dynOpaque = _createMeshAcc();
    const dynEmissive = _createMeshAcc();
    const dynGlass = _createMeshAcc();

    // Floating spinning Engram Core Holographic Crystal (0, 44, -158)
    const coreBob = Math.sin(nowMs * 0.0028) * 3.5;
    _addDiamond(dynEmissive, 0, 46 + coreBob, -158, 11.5, 16, nowMs * 0.0012, [0.18, 0.90, 0.98, 0.95]);
    // Orbiting mini data satellites around Core
    for (let s = 0; s < 3; s++) {
      const a = nowMs * 0.0018 + s * (Math.PI * 2 / 3);
      const sx = Math.cos(a) * 24;
      const sz = -158 + Math.sin(a) * 24;
      const sy = 44 + Math.sin(a * 2) * 5;
      _addBox(dynEmissive, sx, sy, sz, 3.2, 3.2, 3.2, [0.35, 0.95, 0.78, 1.0], 0, a);
    }

    // Articulated 3D Studio Characters
    for (let i = 0; i < sims.length; i++) {
      const sim = sims[i];
      if (!sim.culled) _addArticulated3DAgent(dynOpaque, dynEmissive, dynGlass, sim, nowMs);
    }

    // Translucent 3D AST File-Heat Glass Prisms on Desks
    const showHeat = typeof officeShowHeatmap3D === 'undefined' ? true : !!officeShowHeatmap3D;
    const towers = (typeof officeDeskTowersData !== 'undefined' && Array.isArray(officeDeskTowersData)) ? officeDeskTowersData : [];
    const pulseActive = nowMs < st.pulseBoostUntil;
    const heatCandidates = [];
    st.hitDesks = [];

    const towerByDesk = new Map();
    towers.forEach(t => { if (t && Number.isInteger(t.desk_index)) towerByDesk.set(t.desk_index, t); });

    for (let i = 0; i < STUDIO_DESKS.length; i++) {
      const desk = STUDIO_DESKS[i];
      const tower = towerByDesk.get(i) || null;
      const yBase = desk.exec ? 5.2 : 0;
      const hitPt = _proj(desk.x, yBase + 28, desk.z);
      if (hitPt.visible) st.hitDesks.push({ desk_index: i, sx: hitPt.x, sy: hitPt.y, tower });

      if (showHeat && tower && (tower.heat_pct > 0 || tower.edits > 0)) {
        const pct = Math.max(10, Math.min(100, Number(tower.heat_pct || 0)));
        const hc = _heatColor(pct);
        const hCol = (18 + (pct / 100) * 52) * (pulseActive ? 1.18 : 1.0);
        const px = desk.x + (desk.exec ? 34 : 28);
        const pz = desk.z - 10;
        const py = yBase + 27.5;
        // Glowing base pedestal + translucent glass prism + bright top cap
        _addBox(dynEmissive, px, py, pz, 11, 2.0, 11, [hc.rgb[0], hc.rgb[1], hc.rgb[2], 0.95], 0);
        _addBox(dynGlass, px, py + 2.0, pz, 9.5, hCol, 9.5, [hc.rgb[0], hc.rgb[1], hc.rgb[2], 0.34], 0);
        _addBox(dynEmissive, px, py + 2.0 + hCol, pz, 9.5, 2.4, 9.5, [hc.rgb[0], hc.rgb[1], hc.rgb[2], 0.98], 0);

        const isSelDesk = (typeof selectedOfficeHoloDeskIdx !== 'undefined' && selectedOfficeHoloDeskIdx === i);
        const isHovDesk = st.hoveredDeskIdx === i;
        if (isSelDesk || isHovDesk || pct >= 55) {
          const topPt = _proj(px, py + 6 + hCol, pz);
          if (topPt.visible) {
            heatCandidates.push({
              priority: (isSelDesk ? 1000 : 0) + (isHovDesk ? 800 : 0) + pct,
              x: topPt.x,
              y: topPt.y - 10,
              file: String(tower.file_name || ''),
              edits: Number(tower.edits || 0),
              pct,
              color: hc.hex,
            });
          }
        }
      }
    }

    // Draw dynamic opaque characters & bright emissive details
    _drawDynMesh(gl, dynOpaque, 0.04);
    _drawDynMesh(gl, dynEmissive, 0.90);

    // 3. Translucent Glass Partitions, Contact Shadows & Volumetric Heat Prisms
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    for (let i = 0; i < st.glassBatches.length; i++) {
      const b = st.glassBatches[i];
      _drawBatch(gl, b.buf, b.count, b.tex, b.emissive);
    }
    _drawDynMesh(gl, dynGlass, 0.25);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    return heatCandidates;
  }

  // -------------------------------------------------------------------------
  // 9. TRANSPARENT 2D RETINA HUD OVERLAY (ZERO-OVERLAP LABELS & SYNAPTIC ARCS)
  // -------------------------------------------------------------------------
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
    const minY = 66;
    const maxY = Math.max(minY, canvasH - h - 82);
    const offsets = [[0, 0], [0, -(h + 8)], [w * 0.48, -14], [-w * 0.48, -14], [0, h + 10]];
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

  function _renderHudOverlay2D(ctx, W, H, sims, heatCandidates, nowMs) {
    ctx.clearRect(0, 0, W, H);

    // 1. Subtle architectural zone floor captions
    ctx.save();
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    STUDIO_ZONES.forEach(z => {
      const pt = _proj(z.lblX !== undefined ? z.lblX : (z.x1 + 14), 4, z.lblZ !== undefined ? z.lblZ : (z.z2 - 12));
      if (pt.visible && pt.x > 16 && pt.x < W - 120 && pt.y > 64 && pt.y < H - 104) {
        ctx.fillStyle = _hexToRgba(z.accent, 0.82);
        ctx.fillText(z.label, pt.x, pt.y);
      }
    });
    ctx.restore();

    // 2. Curved Synaptic Data Beams from Engram Core to Working Agents
    const corePt = _proj(0, 48, -158);
    if (corePt.visible) {
      sims.forEach((sim, idx) => {
        const ag = _ag(sim);
        if (sim.culled || ag.status !== 'working') return;
        const agPt = _proj(sim.x, 42, sim.z);
        if (!agPt.visible) return;
        const midX = (corePt.x + agPt.x) * 0.5;
        const midY = Math.min(corePt.y, agPt.y) - 42 - (idx % 3) * 10;
        const col = _deptAccent(ag.department, ag.status);
        const isSel = sim.agent_id === selectedOfficeAgentId;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(corePt.x, corePt.y);
        ctx.quadraticCurveTo(midX, midY, agPt.x, agPt.y);
        ctx.strokeStyle = _hexToRgba(col, isSel ? 0.65 : 0.24);
        ctx.lineWidth = isSel ? 1.8 : 1.0;
        ctx.stroke();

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

    // 3. Collect hitboxes for pointer picking
    st.hitAgents = [];
    sims.forEach(s => {
      if (s.culled) return;
      const p = _proj(s.x, 34, s.z);
      if (p.visible) st.hitAgents.push({ agent_id: s.agent_id, sx: p.x, sy: p.y });
    });

    // 4. Crisp Collision-Free Labels (Zero Label Soup!)
    const placed = [];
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
      const headPt = _proj(sim.x, 54, sim.z);
      if (!headPt.visible) return;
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
        const boxW = Math.min(242, Math.max(w1, w2) + 28);
        const boxH = 36;
        const rect = _placeNonOverlappingLabel(placed, headPt.x - boxW * 0.5, headPt.y - boxH - 8, boxW, boxH, W, H);
        if (rect) {
          ctx.beginPath();
          ctx.moveTo(headPt.x, headPt.y);
          ctx.lineTo(rect.x + rect.w * 0.5, rect.y + rect.h);
          ctx.strokeStyle = _hexToRgba(accent, 0.58);
          ctx.lineWidth = 1;
          ctx.stroke();

          _drawRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 7);
          ctx.fillStyle = 'rgba(7, 11, 22, 0.90)';
          ctx.fill();
          ctx.strokeStyle = isSel ? '#22d3ee' : _hexToRgba(accent, 0.72);
          ctx.lineWidth = isSel ? 1.35 : 1.0;
          ctx.stroke();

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
          ctx.fillStyle = 'rgba(6, 10, 20, 0.78)';
          ctx.fill();
          ctx.strokeStyle = _hexToRgba(accent, 0.44);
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

    // 5. Up to 3 clean non-overlapping AST File-Heat badges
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
        ctx.strokeStyle = _hexToRgba(hc.color, 0.58);
        ctx.lineWidth = 0.85;
        ctx.stroke();
        ctx.fillStyle = hc.color;
        ctx.textAlign = 'left';
        ctx.fillText(lbl, rect.x + 8, rect.y + 12.2);
      }
      ctx.restore();
    }

    // 6. Crisp subtle WebGL2 Cursor-Zoom Reticle feedback (340ms)
    if (st.zoomReticle && nowMs < st.zoomReticle.untilMs) {
      const rem = (st.zoomReticle.untilMs - nowMs) / 340;
      const rad = st.zoomReticle.zoomIn ? (6 + rem * 12) : (18 - rem * 10);
      ctx.save();
      ctx.strokeStyle = `rgba(34, 211, 238, ${(rem * 0.58).toFixed(3)})`;
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.arc(st.zoomReticle.x, st.zoomReticle.y, rad, 0, Math.PI * 2);
      ctx.stroke();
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

  // -------------------------------------------------------------------------
  // 10. AGENT SLOT ASSIGNMENT, INTERACTIONS & LIGHTING CONTROLS
  // -------------------------------------------------------------------------
  function _computeDeskSlotForAgent(sim, idx) {
    const agent = _ag(sim);
    const isWorking = agent.status === 'working';
    const isSession = agent.kind === 'conversation' || agent.kind === 'subagent';
    if (!isWorking) {
      const lSpot = LOUNGE_SPOTS[idx % LOUNGE_SPOTS.length];
      return { x: lSpot.x, z: lSpot.z, deskIndex: -1, loungeSeated: !!lSpot.seated, idleYaw: lSpot.faceYaw || 0 };
    }
    if (isSession) {
      const sIdx = 10 + (idx % 8);
      const s = STUDIO_DESKS[sIdx] || STUDIO_DESKS[0];
      return { x: s.x, z: s.z + 25, deskIndex: sIdx, loungeSeated: false, idleYaw: 0 };
    }
    const rawIdx = Number.isInteger(agent.desk_index) ? agent.desk_index : idx;
    const clamped = Math.max(0, Math.min(STUDIO_DESKS.length - 1, rawIdx));
    const d = STUDIO_DESKS[clamped] || STUDIO_DESKS[0];
    return { x: d.x, z: d.z + 25, deskIndex: clamped, loungeSeated: false, idleYaw: 0 };
  }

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

  function _syncLightBtnUI() {
    const btn = document.getElementById('btnOfficeLightMode');
    if (!btn) return;
    const isDay = st.lightingMode === 'day';
    btn.textContent = isDay ? '☀️ Dia' : '🌙 Noite';
    btn.classList.toggle('primary', isDay);
  }

  function toggleOfficeLightingMode(forceMode) {
    st.lightingMode = forceMode || (st.lightingMode === 'day' ? 'night' : 'day');
    try { localStorage.setItem('engram_office_light', st.lightingMode); } catch (_e) {}
    _syncLightBtnUI();
    if (typeof showToast === 'function') {
      showToast(st.lightingMode === 'day' ? '☀️ Office Studio: Luz Natural de Dia' : '🌙 Office Studio: Iluminação Noturna');
    }
  }
  window.toggleOfficeLightingMode = toggleOfficeLightingMode;

  function _initSpatialStudioCamera() {
    if (st.initializedCam || typeof officeCam === 'undefined') return;
    st.initializedCam = true;
    officeCam.yaw = -0.58;
    officeCam.pitch = 0.54;
    officeCam.zoom = 0.96;
    officeCam.targetX = -10;
    officeCam.targetZ = -18;
    officeCam.followMode = false;
    _syncLightBtnUI();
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
      let bestDist = 28;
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
        let bestDeskDist = 32;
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

  // -------------------------------------------------------------------------
  // 11. MAIN ECO-FPS RENDER LOOP (0 FPS WHEN HIDDEN, ~24 IDLE, 60 ACTIVE)
  // -------------------------------------------------------------------------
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

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const cssW = Math.max(300, Math.round(canvas.clientWidth || 800));
    const cssH = Math.max(240, Math.round(canvas.clientHeight || 500));
    if (Math.abs(canvas.width - Math.round(cssW * dpr)) > 2 || Math.abs(canvas.height - Math.round(cssH * dpr)) > 2) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Honest measured FPS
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

    // Update walking & seating targets
    const sims = Object.values(officeSimAgents || {});
    let anyMoving = false;
    sims.forEach((sim, idx) => {
      const slot = _computeDeskSlotForAgent(sim, idx);
      sim.targetX = slot.x;
      sim.targetZ = slot.z;
      sim.deskIndex = slot.deskIndex;
      sim._loungeSeated = slot.loungeSeated;
      sim._idleYaw = slot.idleYaw;

      if (!Number.isFinite(sim.x) || !Number.isFinite(sim.z)) {
        sim.x = slot.x;
        sim.z = slot.z;
      }
      const dx = sim.targetX - sim.x;
      const dz = sim.targetZ - sim.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 1.5) {
        anyMoving = true;
        sim._moving = true;
        sim._walkYaw = Math.atan2(dx, dz);
        const step = Math.min(dist, 3.8);
        sim.x += (dx / dist) * step;
        sim.z += (dz / dist) * step;
      } else {
        sim._moving = false;
        sim.x = sim.targetX;
        sim.z = sim.targetZ;
      }
    });

    // Preserve Follow Camera contract
    const followedSim = (typeof getOfficeSimAgent === 'function' ? getOfficeSimAgent(selectedOfficeAgentId) : null) || officeSimAgents[selectedOfficeAgentId];
    if (officeCam.followMode && followedSim && typeof stepOfficeFollowCamera === 'function') {
      stepOfficeFollowCamera(officeCam, followedSim);
    }

    // Preserve View Frustum Culling contract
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

    st.viewW = cssW;
    st.viewH = cssH;
    _updateCameraMatrices(cssW, cssH);

    // Render Real Textured 3D WebGL2 Scene + Synced Transparent 2D Vector HUD
    let heatCandidates = [];
    if (_ensureWebGL()) {
      heatCandidates = _renderWebGLScene(cssW, cssH, dpr, sims, nowMs);
      _renderHudOverlay2D(ctx, cssW, cssH, sims, heatCandidates, nowMs);
    } else {
      // Minimal safe fallback if WebGL2 is unavailable
      ctx.fillStyle = '#060a14';
      ctx.fillRect(0, 0, cssW, cssH);
      _renderHudOverlay2D(ctx, cssW, cssH, sims, [], nowMs);
    }

    _renderCleanRadar(sims);

    // Adaptive Eco-FPS scheduling
    const activeMotion = officeCam.dragging || officeCam.autoRotate || anyMoving || nowMs < st.pulseBoostUntil;
    _scheduleNextStudioFrame(activeMotion ? 0 : 42);
  }

  // Override pulse handler cleanly
  const _origPulse = window.pulseOfficeHoloTowers3D;
  window.pulseOfficeHoloTowers3D = function () {
    st.pulseBoostUntil = performance.now() + 2600;
    if (typeof _origPulse === 'function') {
      try { _origPulse(); } catch (_e) {}
    }
  };

  // Resolve real floor agents cleanly without artificial 24x padding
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

  // Clean camera presets centered on the real architectural studio zones
  window.setOfficeCameraPreset = function (preset) {
    if (typeof officeCam === 'undefined') return;
    officeCam.followMode = false;
    if (typeof syncOfficeFollowUI === 'function') syncOfficeFollowUI();
    const presets = {
      overview:   { yaw: -0.58, pitch: 0.54, zoom: 0.96, x: -10,  z: -18 },
      command:    { yaw: -0.32, pitch: 0.48, zoom: 1.50, x: 0,    z: -158 },
      swarm_wing: { yaw: -0.52, pitch: 0.54, zoom: 1.32, x: -15,  z: 105 },
      desks:      { yaw: -0.78, pitch: 0.50, zoom: 1.36, x: 370,  z: -40 },
      lounge:     { yaw: -0.44, pitch: 0.50, zoom: 1.48, x: -392, z: 82 },
      mcp_room:   { yaw: -0.38, pitch: 0.48, zoom: 1.54, x: -380, z: -178 },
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

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && typeof activeMainView !== 'undefined' && activeMainView === 'office' && !officeAnimRunning) {
      officeAnimRunning = true;
      requestAnimationFrame(renderOfficeStudio3DLoop);
    }
  });

  window.renderOffice3DLoop = renderOfficeStudio3DLoop;
  window.renderOfficeStudio3DLoop = renderOfficeStudio3DLoop;
})();
