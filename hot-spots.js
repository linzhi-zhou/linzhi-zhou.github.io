(function () {
  "use strict";

  const root = document.documentElement;
  const isChinese = root.lang.toLowerCase().startsWith("zh");
  const $ = (id) => document.getElementById(id);
  const dom = {
    stage: $("lab-stage"),
    field: $("lab-field"),
    overlay: $("lab-overlay"),
    equation: $("lab-equation"),
    hint: $("lab-hint"),
    readout: document.querySelector(".lab-readout"),
    statLabel: $("lab-stat-label"),
    statValue: $("lab-stat-value"),
    maxStatus: $("lab-max-status"),
    minStatus: $("lab-min-status"),
    verdict: $("lab-verdict"),
    tabs: Array.from(document.querySelectorAll(".lab-tab")),
    shape: $("lab-shape"),
    resetShape: $("lab-reset-shape"),
    showIso: $("lab-show-iso"),
    showNodal: $("lab-show-nodal"),
    showCritical: $("lab-show-critical"),
    heatControls: $("lab-heat-controls"),
    signButtons: Array.from(document.querySelectorAll("[data-sign]")),
    play: $("lab-play"),
    restart: $("lab-restart"),
    legendIso: $("legend-iso"),
    legendCritical: $("legend-critical"),
  };

  if (!dom.stage || !dom.field || !dom.overlay) return;

  const TAU = Math.PI * 2;
  const RINGS = 14;
  const EIGEN_SHIFT = 1;
  const HEAT_DT = 0.012;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const DEBUG = new URLSearchParams(window.location.search).has("debug");

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const dot = (a, b) => {
    let sum = 0;
    for (let i = 0; i < a.length; i += 1) sum += a[i] * b[i];
    return sum;
  };
  const norm = (a) => Math.sqrt(dot(a, a));
  const setText = (node, text) => {
    if (node && node.textContent !== text) node.textContent = text;
  };

  const STR = isChinese
    ? {
        solving: "正在求解最慢的模式…",
        boundary: "边界",
        interior: "内部",
        verdictBoundary: "两处极值都落在边界上。",
        verdictOneInside: "至少有一处极值落在内部。",
        verdictBothInside: "两处极值都落在内部。",
        verdictHeat: "绝热边界下，温度差正在慢慢消散；最慢的模式会留到最后。",
        saddleOne: "（有 1 个鞍点）",
        saddles: (n) => `（有 ${n} 个鞍点）`,
        timeLabel: "时间",
        maxLabel: "最大",
        minLabel: "最小",
        play: "继续",
        pause: "暂停",
        hintEigen: "拖动边界上的小圆点，捏出新的平面区域。",
        hintHeat: "点击场内加热，Shift 点击降温；拖动边界圆点可捏形状。",
        eqEigen: "−Δu = λ₁u · ∂ₙu = 0",
        eqHeat: "∂ₜu = Δu · ∂ₙu = 0",
      }
    : {
        solving: "Solving the slow mode…",
        boundary: "boundary",
        interior: "interior",
        verdictBoundary: "Both extrema sit on the boundary.",
        verdictOneInside: "One extremum lies inside on this mesh.",
        verdictBothInside: "Both extrema lie inside on this mesh.",
        verdictHeat: "Insulated diffusion: the imbalance is smoothing out; the slowest mode will last.",
        saddleOne: "One saddle is marked.",
        saddles: (n) => `${n} saddles are marked.`,
        timeLabel: "time",
        maxLabel: "max",
        minLabel: "min",
        play: "Play",
        pause: "Pause",
        hintEigen: "Drag the rim handles to reshape the planar region.",
        hintHeat: "Click to add heat, Shift-click for cold; drag rim handles to reshape the region.",
        eqEigen: "−Δu = λ₁u · ∂ₙu = 0",
        eqHeat: "∂ₜu = Δu · ∂ₙu = 0",
      };

  function regularPolygon(count, radius, start) {
    const points = [];
    for (let i = 0; i < count; i += 1) {
      const angle = start + (i * TAU) / count;
      points.push([radius * Math.cos(angle), radius * Math.sin(angle)]);
    }
    return points;
  }

  function starPolygon() {
    const points = [];
    for (let i = 0; i < 8; i += 1) {
      const angle = (i * TAU) / 8;
      const radius = i % 2 === 0 ? 1.14 : 0.55;
      points.push([radius * Math.cos(angle), radius * Math.sin(angle)]);
    }
    return points;
  }

  const SHAPES = {
    triangle: [
      [0.09, 1.2],
      [-1.05, -0.78],
      [1.02, -0.78],
    ],
    square: regularPolygon(4, 1.18, -Math.PI / 4),
    pentagon: regularPolygon(5, 1.07, Math.PI / 2),
    star: starPolygon(),
    disk: regularPolygon(12, 1.02, Math.PI / 2),
    blob: [
      [1.02 * Math.cos((90 * Math.PI) / 180), 1.02 * Math.sin((90 * Math.PI) / 180)],
      [0.83 * Math.cos((142 * Math.PI) / 180), 0.83 * Math.sin((142 * Math.PI) / 180)],
      [1.12 * Math.cos((198 * Math.PI) / 180), 1.12 * Math.sin((198 * Math.PI) / 180)],
      [0.9 * Math.cos((250 * Math.PI) / 180), 0.9 * Math.sin((250 * Math.PI) / 180)],
      [1.08 * Math.cos((301 * Math.PI) / 180), 1.08 * Math.sin((301 * Math.PI) / 180)],
      [0.85 * Math.cos((351 * Math.PI) / 180), 0.85 * Math.sin((351 * Math.PI) / 180)],
      [1.1 * Math.cos((44 * Math.PI) / 180), 1.1 * Math.sin((44 * Math.PI) / 180)],
    ],
  };

  const state = {
    shapeKey: "triangle",
    handles: [],
    subdiv: 12,
    field: "eigen",
    showIso: true,
    showNodal: true,
    showCritical: true,
    mesh: null,
    model: null,
    modelDirty: true,
    geometryVersion: 0,
    eigen: null,
    eigenTimer: null,
    heat: {
      u: null,
      t: 0,
      initialized: false,
      playing: false,
      sign: 1,
      settled: false,
    },
    fieldData: null,
    analysis: null,
    sourceMean: 0,
    hoverHandle: -1,
    interaction: null,
    previewing: false,
  };

  let view = { w: 0, h: 0, cx: 0, cy: 0, scale: 1 };
  let fieldQx = 1;
  let fieldQy = 1;
  let fieldW = 0;
  let fieldH = 0;
  let overlayDpr = 1;
  let fieldImage = null;
  let triBuffer = null;
  let b1Buffer = null;
  let b2Buffer = null;
  let overlayScreenX = null;
  let overlayScreenY = null;
  let rasterDirty = true;
  let renderQueued = false;
  let lastHeatTick = 0;
  let colors = null;
  let lut = null;
  let fieldCtx = null;
  let overlayCtx = null;

  function parseColor(value) {
    const text = String(value || "").trim();
    if (/^#[0-9a-f]{6}$/i.test(text)) {
      return [
        parseInt(text.slice(1, 3), 16),
        parseInt(text.slice(3, 5), 16),
        parseInt(text.slice(5, 7), 16),
        1,
      ];
    }
    if (/^#[0-9a-f]{3}$/i.test(text)) {
      return [
        parseInt(text[1] + text[1], 16),
        parseInt(text[2] + text[2], 16),
        parseInt(text[3] + text[3], 16),
        1,
      ];
    }
    const match = text.match(/^rgba?\(([^)]+)\)$/i);
    if (match) {
      const parts = match[1].split(/[,\s/]+/).filter(Boolean).map(Number);
      return [parts[0] || 0, parts[1] || 0, parts[2] || 0, parts.length > 3 ? parts[3] : 1];
    }
    return [0, 0, 0, 1];
  }

  function cssVar(name) {
    return getComputedStyle(root).getPropertyValue(name).trim();
  }

  function rgba(color, alpha) {
    const a = alpha === undefined ? color[3] : alpha;
    return `rgba(${Math.round(color[0])}, ${Math.round(color[1])}, ${Math.round(color[2])}, ${a})`;
  }

  function mixColor(a, b, t) {
    return [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
    ];
  }

  function readColors() {
    colors = {
      hot: parseColor(cssVar("--lab-hot")),
      cold: parseColor(cssVar("--lab-cold")),
      palette: [
        parseColor(cssVar("--lab-palette-cold")),
        parseColor(cssVar("--lab-palette-cool")),
        parseColor(cssVar("--lab-palette-neutral")),
        parseColor(cssVar("--lab-palette-warm")),
        parseColor(cssVar("--lab-palette-hot")),
      ],
      contour: parseColor(cssVar("--lab-contour")),
      boundary: parseColor(cssVar("--lab-boundary")),
      handle: parseColor(cssVar("--lab-handle")),
      handleFill: parseColor(cssVar("--lab-handle-fill")),
      chip: parseColor(cssVar("--lab-chip")),
      chipBorder: parseColor(cssVar("--lab-chip-border")),
      handleHalo: parseColor(cssVar("--lab-handle-halo")),
      nodal: parseColor(cssVar("--lab-nodal")),
      nodalHalo: parseColor(cssVar("--lab-nodal-halo")),
      text: parseColor(cssVar("--text")),
      background: parseColor(cssVar("--background")),
    };
    buildLut();
  }

  function buildLut() {
    lut = new Uint8Array(768);
    for (let i = 0; i < 256; i += 1) {
      const t = (i / 255) * 4;
      const index = Math.min(3, Math.floor(t));
      const f = t - index;
      const mixed = mixColor(colors.palette[index], colors.palette[index + 1], f);
      lut[i * 3] = Math.round(mixed[0]);
      lut[i * 3 + 1] = Math.round(mixed[1]);
      lut[i * 3 + 2] = Math.round(mixed[2]);
    }
  }

  function subdivisionFor(count) {
    return Math.max(2, Math.round(36 / count));
  }

  function setShape(key, { resetHeat = false } = {}) {
    const preset = SHAPES[key] || SHAPES.triangle;
    state.shapeKey = SHAPES[key] ? key : "triangle";
    state.handles = preset.map(([x, y]) => ({ x, y }));
    state.subdiv = subdivisionFor(state.handles.length);
    if (dom.shape) dom.shape.value = state.shapeKey;
    if (resetHeat) invalidateHeat();
    state.eigen = null;
  }

  function polygonIsValid(handles) {
    const count = handles.length;
    if (count < 3) return false;
    const lengths = handles.map((handle) => Math.hypot(handle.x, handle.y));
    if (lengths.some((length) => length < 0.3 || length > 1.45)) return false;
    for (let i = 0; i < count; i += 1) {
      const a = handles[i];
      const b = handles[(i + 1) % count];
      const cross = a.x * b.y - a.y * b.x;
      const scale = Math.max(1e-6, Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y));
      if (cross / scale <= 0.008) return false;
    }
    return true;
  }

  function buildMesh() {
    state.geometryVersion += 1;
    const handles = state.handles;
    const boundaryCount = handles.length;
    const perEdge = state.subdiv;
    const nB = boundaryCount * perEdge;
    const n = 1 + RINGS * nB;
    const x = new Float64Array(n);
    const y = new Float64Array(n);
    const boundaryX = new Float64Array(nB);
    const boundaryY = new Float64Array(nB);
    const boundary = new Uint16Array(nB);

    for (let i = 0; i < boundaryCount; i += 1) {
      const a = handles[i];
      const b = handles[(i + 1) % boundaryCount];
      for (let k = 0; k < perEdge; k += 1) {
        const t = k / perEdge;
        const index = i * perEdge + k;
        boundaryX[index] = a.x + (b.x - a.x) * t;
        boundaryY[index] = a.y + (b.y - a.y) * t;
      }
    }

    for (let r = 1; r <= RINGS; r += 1) {
      const t = r / RINGS;
      for (let k = 0; k < nB; k += 1) {
        const index = 1 + (r - 1) * nB + k;
        x[index] = t * boundaryX[k];
        y[index] = t * boundaryY[k];
      }
    }

    for (let k = 0; k < nB; k += 1) {
      boundary[k] = 1 + (RINGS - 1) * nB + k;
    }

    const triangles = [];
    const ring = (r, k) => 1 + (r - 1) * nB + ((k + nB) % nB);
    for (let k = 0; k < nB; k += 1) {
      triangles.push(0, ring(1, k), ring(1, k + 1));
    }
    for (let r = 1; r < RINGS; r += 1) {
      for (let k = 0; k < nB; k += 1) {
        const a = ring(r, k);
        const b = ring(r, k + 1);
        const c = ring(r + 1, k);
        const d = ring(r + 1, k + 1);
        triangles.push(a, c, d, a, d, b);
      }
    }

    const tri = new Uint16Array(triangles);
    const triCount = tri.length / 3;
    const neighborSets = Array.from({ length: n }, () => new Set());

    for (let t = 0; t < triCount; t += 1) {
      const i0 = tri[t * 3];
      const i1 = tri[t * 3 + 1];
      const i2 = tri[t * 3 + 2];
      neighborSets[i0].add(i1);
      neighborSets[i0].add(i2);
      neighborSets[i1].add(i0);
      neighborSets[i1].add(i2);
      neighborSets[i2].add(i0);
      neighborSets[i2].add(i1);
    }

    const neighbors = neighborSets.map((set) => Array.from(set));
    for (let i = 0; i < n; i += 1) {
      neighbors[i].sort(
        (a, b) =>
          Math.atan2(y[a] - y[i], x[a] - x[i]) - Math.atan2(y[b] - y[i], x[b] - x[i])
      );
    }

    const isBoundary = new Uint8Array(n);
    for (let k = 0; k < boundary.length; k += 1) isBoundary[boundary[k]] = 1;

    const handleVertices = new Uint16Array(boundaryCount);
    for (let i = 0; i < boundaryCount; i += 1) {
      handleVertices[i] = 1 + (RINGS - 1) * nB + i * perEdge;
    }

    return {
      x,
      y,
      n,
      tri,
      triCount,
      boundary,
      isBoundary,
      neighbors,
      handleVertices,
      boundaryCount,
      perEdge,
      nB,
      version: state.geometryVersion,
    };
  }

  function addRow(rows, row, column, value) {
    if (!value) return;
    const entry = rows[row].get(column) || 0;
    rows[row].set(column, entry + value);
  }

  function csrFromRows(rows) {
    const n = rows.length;
    let nonzeros = 0;
    for (const row of rows) nonzeros += row.size;
    const rowPtr = new Int32Array(n + 1);
    const col = new Int32Array(nonzeros);
    const val = new Float64Array(nonzeros);
    const diag = new Float64Array(n);
    let cursor = 0;
    for (let i = 0; i < n; i += 1) {
      rowPtr[i] = cursor;
      for (const [j, value] of rows[i]) {
        col[cursor] = j;
        val[cursor] = value;
        if (i === j) diag[i] = value;
        cursor += 1;
      }
    }
    rowPtr[n] = cursor;
    return { n, rowPtr, col, val, diag };
  }

  function combineCsr(a, aScale, b, bScale) {
    const rows = Array.from({ length: a.n }, () => new Map());
    for (let i = 0; i < a.n; i += 1) {
      for (let p = a.rowPtr[i]; p < a.rowPtr[i + 1]; p += 1) {
        addRow(rows, i, a.col[p], a.val[p] * aScale);
      }
      for (let p = b.rowPtr[i]; p < b.rowPtr[i + 1]; p += 1) {
        addRow(rows, i, b.col[p], b.val[p] * bScale);
      }
    }
    return csrFromRows(rows);
  }

  function matvec(matrix, x, out) {
    const target = out || new Float64Array(matrix.n);
    for (let i = 0; i < matrix.n; i += 1) {
      let sum = 0;
      for (let p = matrix.rowPtr[i]; p < matrix.rowPtr[i + 1]; p += 1) {
        sum += matrix.val[p] * x[matrix.col[p]];
      }
      target[i] = sum;
    }
    return target;
  }

  function cgSolve(matrix, rhs, initial, tolerance, maxIterations) {
    const n = matrix.n;
    const x = initial ? new Float64Array(initial) : new Float64Array(n);
    const residual = new Float64Array(n);
    const preconditioned = new Float64Array(n);
    const direction = new Float64Array(n);
    const product = new Float64Array(n);
    matvec(matrix, x, product);
    for (let i = 0; i < n; i += 1) residual[i] = rhs[i] - product[i];
    const rhsNorm = norm(rhs);
    const target = tolerance * Math.max(rhsNorm, 1e-30);
    if (norm(residual) <= target) {
      return { x, iterations: 0, residual: norm(residual) / Math.max(rhsNorm, 1e-30) };
    }

    for (let i = 0; i < n; i += 1) {
      preconditioned[i] = residual[i] / Math.max(matrix.diag[i], 1e-30);
      direction[i] = preconditioned[i];
    }
    let rz = dot(residual, preconditioned);
    let iterations = 0;
    for (; iterations < maxIterations; iterations += 1) {
      matvec(matrix, direction, product);
      const pAp = dot(direction, product);
      if (!Number.isFinite(pAp) || Math.abs(pAp) < 1e-30) break;
      const alpha = rz / pAp;
      for (let i = 0; i < n; i += 1) {
        x[i] += alpha * direction[i];
        residual[i] -= alpha * product[i];
      }
      if (norm(residual) <= target) {
        iterations += 1;
        break;
      }
      for (let i = 0; i < n; i += 1) {
        preconditioned[i] = residual[i] / Math.max(matrix.diag[i], 1e-30);
      }
      const nextRz = dot(residual, preconditioned);
      const beta = nextRz / Math.max(rz, 1e-30);
      for (let i = 0; i < n; i += 1) {
        direction[i] = preconditioned[i] + beta * direction[i];
      }
      rz = nextRz;
    }
    return { x, iterations, residual: norm(residual) / Math.max(rhsNorm, 1e-30) };
  }

  function assembleModel(mesh) {
    const n = mesh.n;
    const kRows = Array.from({ length: n }, () => new Map());
    const mRows = Array.from({ length: n }, () => new Map());
    const x = mesh.x;
    const y = mesh.y;
    const tri = mesh.tri;

    for (let t = 0; t < mesh.triCount; t += 1) {
      const ids = [tri[t * 3], tri[t * 3 + 1], tri[t * 3 + 2]];
      const doubleArea =
        (x[ids[1]] - x[ids[0]]) * (y[ids[2]] - y[ids[0]]) -
        (y[ids[1]] - y[ids[0]]) * (x[ids[2]] - x[ids[0]]);
      if (Math.abs(doubleArea) < 1e-12) continue;
      const area = Math.abs(doubleArea) / 2;
      const gradients = [];
      for (let a = 0; a < 3; a += 1) {
        const j = (a + 1) % 3;
        const k = (a + 2) % 3;
        gradients.push([
          (y[ids[j]] - y[ids[k]]) / doubleArea,
          (x[ids[k]] - x[ids[j]]) / doubleArea,
        ]);
      }

      for (let a = 0; a < 3; a += 1) {
        for (let b = 0; b < 3; b += 1) {
          const stiffness =
            area *
            (gradients[a][0] * gradients[b][0] + gradients[a][1] * gradients[b][1]);
          const mass = (area / 12) * (a === b ? 2 : 1);
          addRow(kRows, ids[a], ids[b], stiffness);
          addRow(mRows, ids[a], ids[b], mass);
        }
      }
    }

    const K = csrFromRows(kRows);
    const M = csrFromRows(mRows);
    const Aeig = combineCsr(K, 1, M, EIGEN_SHIFT);
    const Aheat = combineCsr(M, 1, K, HEAT_DT);
    const rowSumM = new Float64Array(n);
    for (let i = 0; i < n; i += 1) {
      let sum = 0;
      for (let p = M.rowPtr[i]; p < M.rowPtr[i + 1]; p += 1) sum += M.val[p];
      rowSumM[i] = sum;
    }
    return { K, M, Aeig, Aheat, rowSumM };
  }

  function buildModel() {
    state.model = assembleModel(state.mesh);
    state.modelDirty = false;
  }

  function ensureModel() {
    if (state.modelDirty || !state.model) buildModel();
  }

  function weightedMean(values) {
    let numerator = 0;
    let denominator = 0;
    const weights = state.model.rowSumM;
    for (let i = 0; i < values.length; i += 1) {
      numerator += values[i] * weights[i];
      denominator += weights[i];
    }
    return denominator ? numerator / denominator : 0;
  }

  function recenterWeighted(values, weights) {
    let numerator = 0;
    let denominator = 0;
    for (let i = 0; i < values.length; i += 1) {
      numerator += values[i] * weights[i];
      denominator += weights[i];
    }
    const mean = denominator ? numerator / denominator : 0;
    for (let i = 0; i < values.length; i += 1) values[i] -= mean;
    return mean;
  }

  function normalizeWeighted(values, matrix) {
    const product = matvec(matrix, values);
    const length = Math.sqrt(Math.max(0, dot(values, product)));
    if (length > 1e-30) {
      for (let i = 0; i < values.length; i += 1) values[i] /= length;
    }
    return length;
  }

  function eigenvectorsForSeed(mesh, model, seed) {
    const u = new Float64Array(seed);
    recenterWeighted(u, model.rowSumM);
    normalizeWeighted(u, model.M);
    let previous = null;
    let eigenvalue = 0;
    let residual = Infinity;
    let iterations = 0;
    let lastCg = { iterations: 0, residual: 0 };
    const rhs = new Float64Array(mesh.n);
    const ku = new Float64Array(mesh.n);
    const mu = new Float64Array(mesh.n);

    for (let iteration = 0; iteration < 80; iteration += 1) {
      matvec(model.M, u, rhs);
      const rhsMean = dot(rhs, new Float64Array(rhs.length).fill(1)) / rhs.length;
      for (let i = 0; i < rhs.length; i += 1) rhs[i] -= rhsMean;
      const solved = cgSolve(model.Aeig, rhs, previous, 1e-8, 400);
      lastCg = solved;
      previous = solved.x;
      recenterWeighted(previous, model.rowSumM);
      normalizeWeighted(previous, model.M);
      u.set(previous);

      matvec(model.K, u, ku);
      matvec(model.M, u, mu);
      eigenvalue = dot(u, ku) / Math.max(dot(u, mu), 1e-30);
      let residualSquared = 0;
      for (let i = 0; i < u.length; i += 1) {
        const component = ku[i] - eigenvalue * mu[i];
        residualSquared += component * component;
      }
      residual =
        Math.sqrt(residualSquared) / Math.max(eigenvalue * norm(mu), 1e-30);
      iterations = iteration + 1;
      if (iteration >= 12 && residual < 4e-5) break;
    }

    const largest = Math.max(...u);
    const largestMagnitude = Math.max(...u.map((value) => Math.abs(value)));
    if (largest < 0 || (largest === 0 && largestMagnitude > 0)) {
      for (let i = 0; i < u.length; i += 1) u[i] *= -1;
    }

    return {
      u,
      eigenvalue,
      residual,
      iterations,
      lastCgIterations: lastCg.iterations,
      lastCgResidual: lastCg.residual,
    };
  }

  function solveFirstEigen(mesh, model) {
    const xSeed = new Float64Array(mesh.n);
    const ySeed = new Float64Array(mesh.n);
    const generic = new Float64Array(mesh.n);
    for (let i = 0; i < mesh.n; i += 1) {
      const x = mesh.x[i];
      const y = mesh.y[i];
      xSeed[i] = x;
      ySeed[i] = y;
      generic[i] = Math.sin(2.1 * x + 0.4) + 0.65 * Math.cos(1.6 * y - 0.7) + 0.3 * x * y;
    }

    const candidates = [xSeed, ySeed, generic].map((seed) =>
      eigenvectorsForSeed(mesh, model, seed)
    );
    candidates.sort((a, b) => a.eigenvalue - b.eigenvalue);
    const accepted = candidates.find(
      (candidate) => candidate.residual < 5e-3 && candidate.eigenvalue > 0
    );
    const best = accepted || candidates[0];
    return {
      u: best.u,
      lambda: best.eigenvalue,
      residual: best.residual,
      iterations: best.iterations,
      version: mesh.version,
      candidates: candidates.map((candidate) => ({
        lambda: candidate.eigenvalue,
        residual: candidate.residual,
        iterations: candidate.iterations,
        lastCgIterations: candidate.lastCgIterations,
        lastCgResidual: candidate.lastCgResidual,
      })),
    };
  }

  function invalidateHeat() {
    state.heat.u = null;
    state.heat.initialized = false;
    state.heat.t = 0;
    state.heat.settled = false;
  }

  function ensureHeatInitialized() {
    if (state.heat.initialized && state.heat.u && state.heat.u.length === state.mesh.n) {
      return;
    }
    const mesh = state.mesh;
    const u = new Float64Array(mesh.n);
    const sigma = 0.22;
    const denominator = 2 * sigma * sigma;
    for (let i = 0; i < mesh.n; i += 1) {
      const x = mesh.x[i];
      const y = mesh.y[i];
      const hot = Math.exp(
        -((x + 0.4) * (x + 0.4) + (y - 0.03) * (y - 0.03)) / denominator
      );
      const cold = Math.exp(
        -((x - 0.4) * (x - 0.4) + (y + 0.03) * (y + 0.03)) / denominator
      );
      u[i] = hot - cold;
    }
    state.heat.u = u;
    state.heat.t = 0;
    state.heat.initialized = true;
    state.heat.settled = false;
  }

  function markSolving() {
    state.analysis = null;
    setText(dom.statValue, "…");
    setText(dom.maxStatus, "…");
    setText(dom.minStatus, "…");
    dom.maxStatus.removeAttribute("data-kind");
    dom.minStatus.removeAttribute("data-kind");
    setText(dom.verdict, STR.solving);
  }

  function solveEigenNow() {
    ensureModel();
    if (state.modelDirty || !state.mesh) return;
    const result = solveFirstEigen(state.mesh, state.model);
    state.eigen = result;
    refreshField();
  }

  function scheduleEigenSolve(delay) {
    clearTimeout(state.eigenTimer);
    if (!state.mesh) return;
    if (state.modelDirty) return;
    const version = state.mesh.version;
    markSolving();
    state.eigenTimer = window.setTimeout(() => {
      state.eigenTimer = null;
      if (
        !state.mesh ||
        state.modelDirty ||
        state.mesh.version !== version ||
        state.field !== "eigen"
      ) {
        return;
      }
      state.eigen = solveFirstEigen(state.mesh, state.model);
      refreshField();
    }, delay === undefined ? 30 : delay);
  }

  function updateEquationAndHint() {
    if (!dom.equation || !dom.hint) return;
    if (state.field === "eigen") {
      dom.equation.innerHTML = STR.eqEigen;
      dom.hint.textContent = STR.hintEigen;
    } else {
      dom.equation.innerHTML = STR.eqHeat;
      dom.hint.textContent = STR.hintHeat;
    }
  }

  function setPressed(buttons, attribute, value) {
    for (const button of buttons) {
      button.setAttribute(
        "aria-pressed",
        button.getAttribute(attribute) === String(value) ? "true" : "false"
      );
    }
  }

  function updateControls() {
    setPressed(dom.tabs, "data-field", state.field);
    setPressed(dom.signButtons, "data-sign", state.heat.sign);
    if (dom.showIso) dom.showIso.checked = state.showIso;
    if (dom.showNodal) dom.showNodal.checked = state.showNodal;
    if (dom.showCritical) dom.showCritical.checked = state.showCritical;
    if (dom.shape) dom.shape.value = state.shapeKey;
    if (dom.heatControls) dom.heatControls.hidden = state.field !== "heat";
    if (dom.legendIso) dom.legendIso.hidden = !state.showIso;
    if (dom.legendCritical) dom.legendCritical.hidden = !state.showCritical;
    if (dom.readout) {
      dom.readout.setAttribute("aria-live", state.field === "heat" ? "off" : "polite");
    }
    updateEquationAndHint();
  }

  function updatePlayLabel() {
    if (!dom.play) return;
    setText(dom.play, state.heat.playing ? STR.pause : STR.play);
  }

  function setPlaying(value) {
    state.heat.playing = Boolean(value);
    updatePlayLabel();
  }

  function analyzeField(values) {
    const mesh = state.mesh;
    let maxIndex = 0;
    let minIndex = 0;
    let maxValue = -Infinity;
    let minValue = Infinity;
    for (let i = 0; i < values.length; i += 1) {
      if (values[i] > maxValue) {
        maxValue = values[i];
        maxIndex = i;
      }
      if (values[i] < minValue) {
        minValue = values[i];
        minIndex = i;
      }
    }

    const maxima = [];
    const minima = [];
    const saddles = [];
    const tolerance = 2e-5;
    for (let i = 0; i < mesh.n; i += 1) {
      if (mesh.isBoundary[i]) continue;
      const link = mesh.neighbors[i];
      if (link.length < 3) continue;
      const signs = [];
      let hasPositive = false;
      let hasNegative = false;
      let hasFlat = false;
      for (const neighbor of link) {
        const difference = values[neighbor] - values[i];
        if (difference > tolerance) {
          signs.push(1);
          hasPositive = true;
        } else if (difference < -tolerance) {
          signs.push(-1);
          hasNegative = true;
        } else {
          signs.push(0);
          hasFlat = true;
        }
      }
      if (hasFlat) continue;
      if (!hasNegative) {
        maxima.push(i);
        continue;
      }
      if (!hasPositive) {
        minima.push(i);
        continue;
      }
      let transitions = 0;
      for (let j = 0; j < signs.length; j += 1) {
        if (signs[j] !== signs[(j + 1) % signs.length]) transitions += 1;
      }
      if (transitions >= 4) saddles.push(i);
    }

    const filterAdjacent = (list) => {
      const set = new Set(list);
      return list.filter(
        (index) => !mesh.neighbors[index].some((neighbor) => set.has(neighbor))
      );
    };
    const localMaxima = filterAdjacent(maxima).filter((i) => i !== maxIndex);
    const localMinima = filterAdjacent(minima).filter((i) => i !== minIndex);
    const filteredSaddles = filterAdjacent(saddles);

    return {
      maxIndex,
      minIndex,
      maxValue,
      minValue,
      maxOnBoundary: Boolean(mesh.isBoundary[maxIndex]),
      minOnBoundary: Boolean(mesh.isBoundary[minIndex]),
      localMaxima,
      localMinima,
      saddles: filteredSaddles,
    };
  }

  function refreshField() {
    let source = null;
    if (state.field === "eigen" && state.eigen) {
      source = state.eigen.u;
    } else if (state.field === "heat" && state.heat.initialized) {
      source = state.heat.u;
    }
    if (!source || source.length !== state.mesh.n) {
      state.fieldData = null;
      state.analysis = null;
      markSolving();
      requestRender();
      return;
    }

    let mean = 0;
    if (state.model) mean = weightedMean(source);
    else mean = source.reduce((sum, value) => sum + value, 0) / source.length;
    state.sourceMean = mean;

    const centered = new Float64Array(source.length);
    let maximum = 0;
    for (let i = 0; i < source.length; i += 1) {
      const value = source[i] - mean;
      centered[i] = value;
      const magnitude = Math.abs(value);
      if (magnitude > maximum) maximum = magnitude;
    }
    if (maximum < 1e-14) {
      centered.fill(0);
      maximum = 1;
    }
    for (let i = 0; i < centered.length; i += 1) centered[i] /= maximum;
    state.fieldData = centered;
    state.analysis = analyzeField(centered);
    updateReadout(state.analysis);
    requestRender();
  }

  function saddleNote(count) {
    if (!count) return "";
    return count === 1 ? STR.saddleOne : STR.saddles(count);
  }

  function updateReadout(analysis) {
    if (!analysis) {
      markSolving();
      return;
    }
    if (state.field === "eigen") {
      setText(dom.statLabel, "λ₁");
      setText(dom.statValue, state.eigen ? state.eigen.lambda.toFixed(3) : "…");
    } else {
      setText(dom.statLabel, STR.timeLabel);
      setText(dom.statValue, state.heat.t.toFixed(2));
    }
    setText(dom.maxStatus, analysis.maxOnBoundary ? STR.boundary : STR.interior);
    setText(dom.minStatus, analysis.minOnBoundary ? STR.boundary : STR.interior);
    dom.maxStatus.dataset.kind = analysis.maxOnBoundary ? "boundary" : "interior";
    dom.minStatus.dataset.kind = analysis.minOnBoundary ? "boundary" : "interior";

    let verdict;
    if (state.field === "heat") {
      verdict = STR.verdictHeat;
    } else if (analysis.maxOnBoundary && analysis.minOnBoundary) {
      verdict = STR.verdictBoundary;
    } else if (!analysis.maxOnBoundary && !analysis.minOnBoundary) {
      verdict = STR.verdictBothInside;
    } else {
      verdict = STR.verdictOneInside;
    }
    if (state.showCritical && analysis.saddles.length) {
      verdict += " " + saddleNote(analysis.saddles.length);
    }
    setText(dom.verdict, verdict);
  }

  function computeView() {
    if (!state.mesh) return;
    const w = dom.stage.clientWidth;
    const h = dom.stage.clientHeight;
    if (!w || !h) return;
    const padX = Math.max(34, Math.min(66, w * 0.11));
    const padY = Math.max(36, Math.min(62, h * 0.12));
    const scale = Math.min((w - 2 * padX) / 2.9, (h - 2 * padY) / 2.55);
    view = {
      w,
      h,
      cx: w / 2,
      cy: h / 2,
      scale: Math.max(20, scale),
    };
  }

  function project(x, y) {
    return {
      x: view.cx + view.scale * x,
      y: view.cy - view.scale * y,
    };
  }

  function projectToField(index) {
    const x = state.mesh.x[index];
    const y = state.mesh.y[index];
    return {
      x: (view.cx + view.scale * x) * fieldQx,
      y: (view.cy - view.scale * y) * fieldQy,
    };
  }

  function allocateFieldBuffers(width, height) {
    fieldW = width;
    fieldH = height;
    fieldImage = fieldCtx.createImageData(width, height);
    triBuffer = new Int16Array(width * height);
    b1Buffer = new Float32Array(width * height);
    b2Buffer = new Float32Array(width * height);
  }

  function resizeCanvases() {
    const w = dom.stage.clientWidth;
    const h = dom.stage.clientHeight;
    if (!w || !h) return;
    overlayDpr = Math.min(2, window.devicePixelRatio || 1);
    const overlayWidth = Math.max(2, Math.round(w * overlayDpr));
    const overlayHeight = Math.max(2, Math.round(h * overlayDpr));
    if (dom.overlay.width !== overlayWidth || dom.overlay.height !== overlayHeight) {
      dom.overlay.width = overlayWidth;
      dom.overlay.height = overlayHeight;
    }

    const quality = Math.min(1.25, Math.max(0.9, window.devicePixelRatio || 1));
    const width = Math.max(2, Math.round(w * quality));
    const height = Math.max(2, Math.round(h * quality));
    if (
      !fieldImage ||
      width !== fieldW ||
      height !== fieldH ||
      !state.mesh
    ) {
      fieldQx = width / w;
      fieldQy = height / h;
      dom.field.width = width;
      dom.field.height = height;
      allocateFieldBuffers(width, height);
    } else {
      fieldQx = width / w;
      fieldQy = height / h;
    }
    computeView();
    rasterDirty = true;
  }

  function rasterizeField() {
    if (!state.mesh || !triBuffer) return;
    const mesh = state.mesh;
    const width = fieldW;
    const height = fieldH;
    triBuffer.fill(-1);

    const px = new Float64Array(mesh.n);
    const py = new Float64Array(mesh.n);
    for (let i = 0; i < mesh.n; i += 1) {
      const projected = projectToField(i);
      px[i] = projected.x;
      py[i] = projected.y;
    }

    for (let t = 0; t < mesh.triCount; t += 1) {
      const i0 = mesh.tri[t * 3];
      const i1 = mesh.tri[t * 3 + 1];
      const i2 = mesh.tri[t * 3 + 2];
      const x0 = px[i0];
      const y0 = py[i0];
      const x1 = px[i1];
      const y1 = py[i1];
      const x2 = px[i2];
      const y2 = py[i2];
      const determinant = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
      if (Math.abs(determinant) < 1e-9) continue;
      const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
      const maxX = Math.min(width - 1, Math.ceil(Math.max(x0, x1, x2)));
      const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
      const maxY = Math.min(height - 1, Math.ceil(Math.max(y0, y1, y2)));
      if (maxX < minX || maxY < minY) continue;

      for (let y = minY; y <= maxY; y += 1) {
        const sampleY = y + 0.5;
        for (let x = minX; x <= maxX; x += 1) {
          const sampleX = x + 0.5;
          const w0 =
            ((y1 - y2) * (sampleX - x2) + (x2 - x1) * (sampleY - y2)) / determinant;
          const w1 =
            ((y2 - y0) * (sampleX - x2) + (x0 - x2) * (sampleY - y2)) / determinant;
          const w2 = 1 - w0 - w1;
          if (w0 < -1e-7 || w1 < -1e-7 || w2 < -1e-7) continue;
          const index = y * width + x;
          triBuffer[index] = t;
          b1Buffer[index] = w1;
          b2Buffer[index] = w2;
        }
      }
    }
    rasterDirty = false;
  }

  function drawFieldImage() {
    if (!fieldImage) return;
    const data = fieldImage.data;
    data.fill(0);
    const values = state.fieldData;
    if (!values) {
      fieldCtx.putImageData(fieldImage, 0, 0);
      return;
    }
    const mesh = state.mesh;
    const tri = mesh.tri;

    for (let index = 0; index < triBuffer.length; index += 1) {
      const t = triBuffer[index];
      if (t < 0) continue;
      const i0 = tri[t * 3];
      const i1 = tri[t * 3 + 1];
      const i2 = tri[t * 3 + 2];
      const b1 = b1Buffer[index];
      const b2 = b2Buffer[index];
      const b0 = 1 - b1 - b2;
      const value = b0 * values[i0] + b1 * values[i1] + b2 * values[i2];
      const colorIndex = clamp(Math.round((value * 0.5 + 0.5) * 255), 0, 255);
      const offset = index * 4;
      data[offset] = lut[colorIndex * 3];
      data[offset + 1] = lut[colorIndex * 3 + 1];
      data[offset + 2] = lut[colorIndex * 3 + 2];
      data[offset + 3] = 255;
    }

    fieldCtx.putImageData(fieldImage, 0, 0);
  }

  function projectScreenVertices() {
    const mesh = state.mesh;
    if (!overlayScreenX || overlayScreenX.length !== mesh.n) {
      overlayScreenX = new Float64Array(mesh.n);
      overlayScreenY = new Float64Array(mesh.n);
    }
    for (let i = 0; i < mesh.n; i += 1) {
      const projected = project(mesh.x[i], mesh.y[i]);
      overlayScreenX[i] = projected.x;
      overlayScreenY[i] = projected.y;
    }
  }

  function addContourToPath(path, level) {
    const values = state.fieldData;
    const mesh = state.mesh;
    const tri = mesh.tri;
    const sx = overlayScreenX;
    const sy = overlayScreenY;
    for (let t = 0; t < mesh.triCount; t += 1) {
      const i0 = tri[t * 3];
      const i1 = tri[t * 3 + 1];
      const i2 = tri[t * 3 + 2];
      const a = values[i0] - level;
      const b = values[i1] - level;
      const c = values[i2] - level;
      let count = 0;
      let firstX = 0;
      let firstY = 0;
      let secondX = 0;
      let secondY = 0;

      const addCrossing = (u, v, from, to) => {
        if (!((u > 0 && v < 0) || (u < 0 && v > 0))) return;
        const parameter = u / (u - v);
        const x = sx[from] + (sx[to] - sx[from]) * parameter;
        const y = sy[from] + (sy[to] - sy[from]) * parameter;
        if (count === 0) {
          firstX = x;
          firstY = y;
        } else {
          secondX = x;
          secondY = y;
        }
        count += 1;
      };
      addCrossing(a, b, i0, i1);
      addCrossing(b, c, i1, i2);
      addCrossing(c, a, i2, i0);
      if (count === 2) {
        path.moveTo(firstX, firstY);
        path.lineTo(secondX, secondY);
      }
    }
  }

  function roundedRect(ctx, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    ctx.lineTo(x + width, y + height - r);
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    ctx.lineTo(x + r, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function nearestPointOnRect(px, py, rect) {
    return {
      x: clamp(px, rect.x, rect.x + rect.w),
      y: clamp(py, rect.y, rect.y + rect.h),
    };
  }

  function labelFits(rect, boxes) {
    const margin = 6;
    if (
      rect.x < margin ||
      rect.y < margin ||
      rect.x + rect.w > view.w - margin ||
      rect.y + rect.h > view.h - margin
    ) {
      return false;
    }
    for (const other of boxes) {
      if (
        rect.x < other.x + other.w + 4 &&
        rect.x + rect.w + 4 > other.x &&
        rect.y < other.y + other.h + 4 &&
        rect.y + rect.h + 4 > other.y
      ) {
        return false;
      }
    }
    return true;
  }

  function drawExtremeLabel(ctx, px, py, label, color, boxes) {
    ctx.save();
    ctx.font = '700 9px Lato, "Noto Sans SC", "Microsoft YaHei", sans-serif';
    const textWidth = ctx.measureText(label).width;
    const width = textWidth + 12;
    const height = 17;
    const radialX = px - view.cx;
    const radialY = py - view.cy;
    const radialLength = Math.hypot(radialX, radialY) || 1;
    const baseAngle = Math.atan2(radialY / radialLength, radialX / radialLength);
    const angles = [
      baseAngle,
      baseAngle - Math.PI / 2,
      baseAngle + Math.PI / 2,
      baseAngle - Math.PI / 4,
      baseAngle + Math.PI / 4,
      baseAngle + Math.PI,
      -Math.PI / 2,
      Math.PI,
      0,
      Math.PI / 2,
    ];
    const candidates = [];
    for (const angle of angles) {
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      const distance = 11 + (Math.abs(dx) * width + Math.abs(dy) * height) / 2;
      const cx = px + dx * distance;
      const cy = py + dy * distance;
      candidates.push({
        dx,
        dy,
        x: cx - width / 2,
        y: cy - height / 2,
        w: width,
        h: height,
      });
    }
    let chosen = candidates.find((candidate) => labelFits(candidate, boxes));
    if (!chosen) {
      chosen = candidates[0];
      chosen.x = clamp(chosen.x, 6, view.w - width - 6);
      chosen.y = clamp(chosen.y, 6, view.h - height - 6);
    }
    boxes.push(chosen);
    const anchor = nearestPointOnRect(px, py, chosen);
    const lineX = px + ((anchor.x - px) * 5) / Math.max(1, Math.hypot(anchor.x - px, anchor.y - py));
    const lineY = py + ((anchor.y - py) * 5) / Math.max(1, Math.hypot(anchor.x - px, anchor.y - py));
    ctx.beginPath();
    ctx.moveTo(lineX, lineY);
    ctx.lineTo(anchor.x, anchor.y);
    ctx.strokeStyle = rgba(colors.text, 0.32);
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.shadowColor = "rgba(0, 0, 0, 0.12)";
    ctx.shadowBlur = 7;
    ctx.shadowOffsetY = 1;
    roundedRect(ctx, chosen.x, chosen.y, chosen.w, chosen.h, 4.5);
    ctx.fillStyle = rgba(colors.chip);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = rgba(colors.chipBorder);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = rgba(color);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, chosen.x + chosen.w / 2, chosen.y + chosen.h / 2 + 0.2);
    ctx.restore();
  }

  function drawGlobalExtreme(ctx, index, label, color, boxes) {
    const px = overlayScreenX[index];
    const py = overlayScreenY[index];
    ctx.save();
    ctx.beginPath();
    ctx.arc(px, py, 11, 0, TAU);
    ctx.fillStyle = rgba(color, 0.1);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px, py, 4.7, 0, TAU);
    ctx.fillStyle = rgba(colors.chip);
    ctx.fill();
    ctx.strokeStyle = rgba(color);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px, py, 2, 0, TAU);
    ctx.fillStyle = rgba(color);
    ctx.fill();
    ctx.restore();
    drawExtremeLabel(ctx, px, py, label, color, boxes);
  }

  function drawHandles(ctx) {
    const mesh = state.mesh;
    if (!mesh) return;
    for (let i = 0; i < mesh.handleVertices.length; i += 1) {
      const index = mesh.handleVertices[i];
      const px = overlayScreenX[index];
      const py = overlayScreenY[index];
      const hovered = state.hoverHandle === i;
      ctx.save();
      if (hovered) {
        ctx.beginPath();
        ctx.arc(px, py, 9, 0, TAU);
        ctx.fillStyle = rgba(colors.handleHalo);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(px, py, hovered ? 4.2 : 3.3, 0, TAU);
      ctx.fillStyle = rgba(colors.handleFill);
      ctx.fill();
      ctx.strokeStyle = hovered ? rgba(colors.hot) : rgba(colors.handle, 0.9);
      ctx.lineWidth = hovered ? 1.5 : 1.05;
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawHoverHandle(ctx) {
    if (state.hoverHandle < 0 || !state.mesh) return;
    const index = state.mesh.handleVertices[state.hoverHandle];
    if (index === undefined) return;
    const px = overlayScreenX[index];
    const py = overlayScreenY[index];
    ctx.save();
    ctx.beginPath();
    ctx.arc(px, py, 13, 0, TAU);
    ctx.strokeStyle = rgba(colors.hot, 0.55);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  function drawLocalCritical(ctx) {
    const analysis = state.analysis;
    if (!analysis) return;
    const drawDot = (index, color) => {
      const px = overlayScreenX[index];
      const py = overlayScreenY[index];
      ctx.beginPath();
      ctx.arc(px, py, 2.4, 0, TAU);
      ctx.fillStyle = rgba(color);
      ctx.fill();
      ctx.strokeStyle = rgba(colors.chip, 0.9);
      ctx.lineWidth = 1.1;
      ctx.stroke();
    };
    for (const index of analysis.localMaxima) drawDot(index, colors.hot);
    for (const index of analysis.localMinima) drawDot(index, colors.cold);

    ctx.save();
    for (const index of analysis.saddles) {
      const px = overlayScreenX[index];
      const py = overlayScreenY[index];
      ctx.beginPath();
      ctx.moveTo(px, py - 3.8);
      ctx.lineTo(px + 3.8, py);
      ctx.lineTo(px, py + 3.8);
      ctx.lineTo(px - 3.8, py);
      ctx.closePath();
      ctx.fillStyle = rgba(colors.chip);
      ctx.fill();
      ctx.strokeStyle = rgba(colors.text, 0.85);
      ctx.lineWidth = 1.15;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawOverlay() {
    if (!overlayCtx || !state.mesh) return;
    overlayCtx.setTransform(overlayDpr, 0, 0, overlayDpr, 0, 0);
    overlayCtx.clearRect(0, 0, view.w, view.h);
    projectScreenVertices();
    const mesh = state.mesh;

    overlayCtx.save();
    overlayCtx.lineJoin = "round";
    overlayCtx.lineCap = "round";

    if (state.fieldData && state.showIso) {
      const levels = [-0.8, -0.6, -0.4, -0.2, 0.2, 0.4, 0.6, 0.8];
      for (const level of levels) {
        const path = new Path2D();
        addContourToPath(path, level);
        overlayCtx.strokeStyle = rgba(colors.contour);
        overlayCtx.lineWidth = 1;
        overlayCtx.stroke(path);
      }
    }

    overlayCtx.beginPath();
    for (let i = 0; i < mesh.boundary.length; i += 1) {
      const index = mesh.boundary[i];
      const x = overlayScreenX[index];
      const y = overlayScreenY[index];
      if (i === 0) overlayCtx.moveTo(x, y);
      else overlayCtx.lineTo(x, y);
    }
    overlayCtx.closePath();
    overlayCtx.strokeStyle = rgba(colors.boundary);
    overlayCtx.lineWidth = 1.3;
    overlayCtx.stroke();

    if (state.fieldData && state.showNodal) {
      const nodalPath = new Path2D();
      addContourToPath(nodalPath, 0);
      overlayCtx.strokeStyle = rgba(colors.nodalHalo, 0.9);
      overlayCtx.lineWidth = 4.4;
      overlayCtx.stroke(nodalPath);
      overlayCtx.strokeStyle = rgba(colors.nodal);
      overlayCtx.lineWidth = 2.1;
      overlayCtx.stroke(nodalPath);
    }

    drawHandles(overlayCtx);

    if (state.showCritical) drawLocalCritical(overlayCtx);

    if (state.analysis) {
      const boxes = [];
      const max = state.analysis.maxIndex;
      const min = state.analysis.minIndex;
      const extremes = [
        [max, STR.maxLabel, colors.hot],
        [min, STR.minLabel, colors.cold],
      ];
      for (const [index, label, color] of extremes) {
        drawGlobalExtreme(overlayCtx, index, label, color, boxes);
      }
    }
    drawHoverHandle(overlayCtx);
    overlayCtx.restore();
  }

  function drawScene() {
    if (!state.mesh) return;
    if (rasterDirty) rasterizeField();
    drawFieldImage();
    drawOverlay();
  }

  function requestRender() {
    if (renderQueued) return;
    renderQueued = true;
    window.requestAnimationFrame(() => {
      renderQueued = false;
      drawScene();
    });
  }

  function findHandleAt(x, y, padding) {
    if (!state.mesh) return -1;
    let best = -1;
    let bestDistance = padding;
    for (let i = 0; i < state.mesh.handleVertices.length; i += 1) {
      const index = state.mesh.handleVertices[i];
      const px = overlayScreenX ? overlayScreenX[index] : project(0, 0).x;
      const py = overlayScreenY ? overlayScreenY[index] : project(0, 0).y;
      const distance = Math.hypot(px - x, py - y);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = i;
      }
    }
    return best;
  }

  function eventPoint(event) {
    const rect = dom.overlay.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function screenToWorld(sx, sy) {
    return {
      x: (sx - view.cx) / view.scale,
      y: (view.cy - sy) / view.scale,
    };
  }

  function pickFieldVertex(sx, sy) {
    if (!state.mesh || !triBuffer) return null;
    const px = clamp(Math.floor(sx * fieldQx), 0, fieldW - 1);
    const py = clamp(Math.floor(sy * fieldQy), 0, fieldH - 1);
    const index = py * fieldW + px;
    const t = triBuffer[index];
    if (t < 0) return null;
    const mesh = state.mesh;
    const i0 = mesh.tri[t * 3];
    const i1 = mesh.tri[t * 3 + 1];
    const i2 = mesh.tri[t * 3 + 2];
    const b1 = b1Buffer[index];
    const b2 = b2Buffer[index];
    const b0 = 1 - b1 - b2;
    return {
      x: b0 * mesh.x[i0] + b1 * mesh.x[i1] + b2 * mesh.x[i2],
      y: b0 * mesh.y[i0] + b1 * mesh.y[i1] + b2 * mesh.y[i2],
    };
  }

  function addHeatSource(sx, sy, sign) {
    if (state.field !== "heat" || !state.heat.initialized) return;
    const point = pickFieldVertex(sx, sy);
    if (!point) return;
    const u = state.heat.u;
    const mesh = state.mesh;
    const sigma = 0.17;
    const denominator = 2 * sigma * sigma;
    for (let i = 0; i < mesh.n; i += 1) {
      const dx = mesh.x[i] - point.x;
      const dy = mesh.y[i] - point.y;
      u[i] += sign * Math.exp(-(dx * dx + dy * dy) / denominator);
    }
    state.heat.settled = false;
    refreshField();
  }

  function previewGeometry() {
    state.mesh = buildMesh();
    state.modelDirty = true;
    state.geometryVersion = state.mesh.version;
    if (state.fieldData && state.fieldData.length !== state.mesh.n) {
      state.fieldData = null;
      state.analysis = null;
    }
    if (state.eigen && state.eigen.u.length !== state.mesh.n) state.eigen = null;
    if (state.heat.u && state.heat.u.length !== state.mesh.n) invalidateHeat();
    computeView();
    rasterDirty = true;
    requestRender();
  }

  function finalizeGeometry() {
    ensureModel();
    if (state.field === "heat") {
      ensureHeatInitialized();
      refreshField();
    } else if (
      !state.eigen ||
      state.eigen.version !== state.mesh.version ||
      state.modelDirty
    ) {
      scheduleEigenSolve();
    } else {
      refreshField();
    }
  }

  function applyShapePreset(key) {
    setShape(key, { resetHeat: true });
    state.fieldData = null;
    state.analysis = null;
    previewGeometry();
    finalizeGeometry();
    updateControls();
  }

  function setFieldMode(mode) {
    if (mode === state.field) return;
    clearTimeout(state.eigenTimer);
    state.eigenTimer = null;
    ensureModel();
    if (mode === "eigen") {
      setPlaying(false);
      invalidateHeat();
      state.field = "eigen";
      updateControls();
      if (
        !state.eigen ||
        state.eigen.version !== state.mesh.version ||
        state.eigen.u.length !== state.mesh.n
      ) {
        solveEigenNow();
      } else {
        refreshField();
      }
      requestRender();
    } else {
      state.field = "heat";
      invalidateHeat();
      ensureHeatInitialized();
      updateControls();
      setPlaying(!reducedMotion);
      refreshField();
      requestRender();
    }
  }

  function simulateHeat() {
    if (!state.heat.initialized || !state.model) return;
    const rhs = matvec(state.model.M, state.heat.u);
    const solved = cgSolve(state.model.Aheat, rhs, state.heat.u, 1e-8, 70);
    state.heat.u = solved.x;
    state.heat.t += HEAT_DT;
    refreshField();
  }

  function heatLoop(timestamp) {
    if (
      state.field === "heat" &&
      state.heat.playing &&
      state.heat.initialized &&
      !state.modelDirty &&
      !document.hidden
    ) {
      if (!lastHeatTick) lastHeatTick = timestamp;
      if (timestamp - lastHeatTick >= 30) {
        lastHeatTick = timestamp;
        simulateHeat();
        requestRender();
      }
    } else {
      lastHeatTick = timestamp;
    }
    window.requestAnimationFrame(heatLoop);
  }

  function setHover(index) {
    if (state.hoverHandle === index) return;
    state.hoverHandle = index;
    updateCursor();
    requestRender();
  }

  function updateCursor() {
    if (!dom.overlay) return;
    if (state.interaction) {
      dom.overlay.style.cursor =
        state.interaction.type === "handle" ? "grabbing" : "crosshair";
    } else if (state.hoverHandle >= 0) {
      dom.overlay.style.cursor = "grab";
    } else if (state.field === "heat") {
      dom.overlay.style.cursor = "crosshair";
    } else {
      dom.overlay.style.cursor = "default";
    }
  }

  function handlePointerDown(event) {
    if (event.button !== undefined && event.button !== 0) return;
    const point = eventPoint(event);
    if (!overlayScreenX) return;
    const padding = event.pointerType === "touch" ? 20 : 14;
    const handle = findHandleAt(point.x, point.y, padding);
    if (handle >= 0) {
      state.interaction = {
        type: "handle",
        handle,
        pointerId: event.pointerId,
        moved: false,
      };
      dom.overlay.setPointerCapture?.(event.pointerId);
      updateCursor();
      event.preventDefault();
      return;
    }
    if (state.field !== "heat") return;
    state.interaction = {
      type: "background",
      startX: point.x,
      startY: point.y,
      moved: false,
      pointerId: event.pointerId,
    };
    dom.overlay.setPointerCapture?.(event.pointerId);
    updateCursor();
    event.preventDefault();
  }

  function handlePointerMove(event) {
    const point = eventPoint(event);
    if (!state.interaction) {
      const padding = event.pointerType === "touch" ? 20 : 14;
      setHover(findHandleAt(point.x, point.y, padding));
      return;
    }
    const interaction = state.interaction;
    if (interaction.type === "handle") {
      const handle = state.handles[interaction.handle];
      const next = screenToWorld(point.x, point.y);
      if (!Number.isFinite(next.x) || !Number.isFinite(next.y)) return;
      if (Math.hypot(next.x - handle.x, next.y - handle.y) < 1e-4) return;
      const trial = state.handles.map((item) => ({ x: item.x, y: item.y }));
      trial[interaction.handle] = next;
      if (!polygonIsValid(trial)) return;
      state.handles = trial;
      interaction.moved = true;
      previewGeometry();
      state.previewing = true;
      event.preventDefault();
      return;
    }
    const dx = point.x - interaction.startX;
    const dy = point.y - interaction.startY;
    if (!interaction.moved && Math.hypot(dx, dy) < 4) return;
    interaction.moved = true;
    event.preventDefault();
  }

  function handlePointerUp(event) {
    if (!state.interaction) return;
    const interaction = state.interaction;
    const point = eventPoint(event);
    state.interaction = null;
    state.hoverHandle = -1;
    state.previewing = false;
    if (dom.overlay.hasPointerCapture?.(event.pointerId)) {
      dom.overlay.releasePointerCapture?.(event.pointerId);
    }
    if (interaction.type === "handle") {
      if (interaction.moved) finalizeGeometry();
    } else if (!interaction.moved && state.field === "heat") {
      const sign = event.shiftKey ? -state.heat.sign : state.heat.sign;
      addHeatSource(point.x, point.y, sign);
    }
    updateCursor();
    requestRender();
    event.preventDefault();
  }

  function handlePointerCancel() {
    if (!state.interaction) return;
    const wasHandle = state.interaction.type === "handle" && state.interaction.moved;
    state.interaction = null;
    state.hoverHandle = -1;
    state.previewing = false;
    if (wasHandle) finalizeGeometry();
    updateCursor();
    requestRender();
  }

  function wireEvents() {
    dom.tabs.forEach((button) => {
      button.addEventListener("click", () => setFieldMode(button.dataset.field));
    });
    dom.shape?.addEventListener("change", () => {
      applyShapePreset(dom.shape.value);
    });
    dom.resetShape?.addEventListener("click", () => applyShapePreset(state.shapeKey));
    dom.showIso?.addEventListener("change", () => {
      state.showIso = dom.showIso.checked;
      updateControls();
      requestRender();
    });
    dom.showNodal?.addEventListener("change", () => {
      state.showNodal = dom.showNodal.checked;
      requestRender();
    });
    dom.showCritical?.addEventListener("change", () => {
      state.showCritical = dom.showCritical.checked;
      updateControls();
      refreshField();
    });
    dom.signButtons.forEach((button) => {
      button.addEventListener("click", () => {
        state.heat.sign = Number(button.dataset.sign);
        setPressed(dom.signButtons, "data-sign", state.heat.sign);
      });
    });
    dom.play?.addEventListener("click", () => {
      if (state.field !== "heat") return;
      setPlaying(!state.heat.playing);
      requestRender();
    });
    dom.restart?.addEventListener("click", () => {
      if (state.field !== "heat") return;
      invalidateHeat();
      ensureHeatInitialized();
      setPlaying(true);
      refreshField();
    });
    dom.overlay.addEventListener("pointerdown", handlePointerDown);
    dom.overlay.addEventListener("pointermove", handlePointerMove);
    dom.overlay.addEventListener("pointerup", handlePointerUp);
    dom.overlay.addEventListener("pointercancel", handlePointerCancel);
    dom.overlay.addEventListener("pointerleave", () => {
      if (!state.interaction) setHover(-1);
    });
    new MutationObserver(() => {
      readColors();
      requestRender();
    }).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    const resizeObserver = new ResizeObserver(() => {
      resizeCanvases();
      requestRender();
    });
    resizeObserver.observe(dom.stage);
    document.fonts?.ready.then(() => requestRender());
  }

  function init() {
    fieldCtx = dom.field.getContext("2d");
    overlayCtx = dom.overlay.getContext("2d");
    if (!fieldCtx || !overlayCtx) return;
    setShape("triangle");
    readColors();
    state.mesh = buildMesh();
    state.geometryVersion = state.mesh.version;
    buildModel();
    resizeCanvases();
    updateControls();
    updatePlayLabel();
    wireEvents();
    requestRender();
    scheduleEigenSolve(30);
    window.requestAnimationFrame(heatLoop);
    if (DEBUG) {
      window.__lab = {
        state,
        get view() {
          return view;
        },
        solve: () => solveFirstEigen(state.mesh, state.model),
        get analysis() {
          return state.analysis;
        },
      };
    }
  }

  init();
})();
