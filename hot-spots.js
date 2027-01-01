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
    shapeActions: $("lab-shape-actions"),
    resetShape: $("lab-reset-shape"),
    drawShape: $("lab-draw-shape"),
    vertexTools: $("lab-vertex-tools"),
    insertPoint: $("lab-insert-point"),
    removePoint: $("lab-remove-point"),
    drawTools: $("lab-draw-tools"),
    undoPoint: $("lab-undo-point"),
    finishShape: $("lab-finish-shape"),
    cancelShape: $("lab-cancel-shape"),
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
  const MAX_VERTICES = 64;
  const MESH_TARGET_VERTICES = 560;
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
        vertexLabel: "顶点",
        drawPrompt: "依次点击放置顶点；点第一个顶点或按 Enter 闭合。",
        drawInvalid: "这个多边形自交或已经塌缩。撤销一点，或移动顶点。",
        insertHint: "在区域内或外点击；最近的一条边会被拆开并与新顶点连接。",
        removeHint: "点击一个顶点删除它；至少保留三个顶点。",
        customHint: "拖动顶点改形；用“插入顶点”加点，用“删除顶点”删点。",
        toolError: "这次编辑会让多边形自交。",
        atLeastThree: "多边形至少需要三个顶点。",
        maxVertices: "这个编辑器最多支持 64 个顶点。",
        hintEigen: "拖动边界顶点，或自己画一个多边形，改出新的平面区域。",
        hintHeat: "点击场内加热，Shift 点击降温；拖动边界顶点或自己画多边形。",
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
        vertexLabel: "Vertices",
        drawPrompt: "Click to place vertices in order; click the first vertex or press Enter to close.",
        drawInvalid: "That polygon crosses itself or has collapsed. Undo a point, or move a vertex.",
        insertHint: "Click inside or outside the region. The nearest boundary edge splits and joins the new vertex.",
        removeHint: "Click a vertex to remove it. At least three vertices must remain.",
        customHint: "Drag vertices to reshape. Use Insert point to add one and Remove point to delete one.",
        toolError: "That edit would make the polygon cross itself.",
        atLeastThree: "A polygon needs at least three vertices.",
        maxVertices: "This editor supports up to 64 vertices.",
        hintEigen: "Drag the boundary vertices, or draw your own polygon, to reshape the planar region.",
        hintHeat: "Click to add heat, Shift-click for cold; drag vertices or draw your own polygon.",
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
    customPolygon: null,
    drawing: null,
    vertexTool: null,
    editMessage: "",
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

  function clonePoints(points) {
    return points.map((point) => ({ x: point.x, y: point.y }));
  }

  function signedArea(points) {
    let sum = 0;
    for (let i = 0; i < points.length; i += 1) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      sum += a.x * b.y - b.x * a.y;
    }
    return sum / 2;
  }

  function polygonCentroid(points) {
    const area = signedArea(points);
    if (Math.abs(area) < 1e-12) return null;
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < points.length; i += 1) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      const cross = a.x * b.y - b.x * a.y;
      cx += (a.x + b.x) * cross;
      cy += (a.y + b.y) * cross;
    }
    return { x: cx / (6 * area), y: cy / (6 * area) };
  }

  function orient(a, b, c) {
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  }

  function pointOnSegment(a, b, p) {
    const eps = 1e-10;
    return (
      Math.abs(orient(a, b, p)) <= eps &&
      p.x >= Math.min(a.x, b.x) - eps &&
      p.x <= Math.max(a.x, b.x) + eps &&
      p.y >= Math.min(a.y, b.y) - eps &&
      p.y <= Math.max(a.y, b.y) + eps
    );
  }

  function segmentsIntersect(a, b, c, d) {
    const eps = 1e-10;
    const o1 = orient(a, b, c);
    const o2 = orient(a, b, d);
    const o3 = orient(c, d, a);
    const o4 = orient(c, d, b);
    if (
      ((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) &&
      ((o3 > eps && o4 < -eps) || (o3 < -eps && o4 > eps))
    ) {
      return true;
    }
    return (
      pointOnSegment(a, b, c) ||
      pointOnSegment(a, b, d) ||
      pointOnSegment(c, d, a) ||
      pointOnSegment(c, d, b)
    );
  }

  function polygonIsSimple(points) {
    const count = points.length;
    if (count < 3) return false;
    for (let i = 0; i < count; i += 1) {
      const a = points[i];
      const b = points[(i + 1) % count];
      if (!Number.isFinite(a.x) || !Number.isFinite(a.y)) return false;
      if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-9) return false;
    }
    for (let i = 0; i < count; i += 1) {
      const a = points[i];
      const b = points[(i + 1) % count];
      for (let j = i + 1; j < count; j += 1) {
        if (j === i + 1 || (i === 0 && j === count - 1)) continue;
        const c = points[j];
        const d = points[(j + 1) % count];
        if (segmentsIntersect(a, b, c, d)) return false;
      }
    }
    return true;
  }

  function setShape(key, { resetHeat = false } = {}) {
    const preset = SHAPES[key];
    if (!preset) return false;
    state.shapeKey = key;
    state.handles = preset.map(([x, y]) => ({ x, y }));
    state.subdiv = subdivisionFor(state.handles.length);
    if (dom.shape) dom.shape.value = state.shapeKey;
    if (resetHeat) invalidateHeat();
    state.eigen = null;
    return true;
  }

  function polygonIsValid(handles) {
    const count = handles.length;
    if (count < 3 || count > MAX_VERTICES) return false;
    if (!Number.isFinite(signedArea(handles))) return false;
    if (Math.abs(signedArea(handles)) < 0.01) return false;
    for (let i = 0; i < count; i += 1) {
      const a = handles[i];
      const b = handles[(i + 1) % count];
      if (Math.hypot(b.x - a.x, b.y - a.y) < 0.04) return false;
    }
    for (let i = 0; i < count; i += 1) {
      const previous = handles[(i + count - 1) % count];
      const current = handles[i];
      const next = handles[(i + 1) % count];
      const incoming = {
        x: current.x - previous.x,
        y: current.y - previous.y,
      };
      const outgoing = {
        x: next.x - current.x,
        y: next.y - current.y,
      };
      const cross = incoming.x * outgoing.y - incoming.y * outgoing.x;
      const dot = incoming.x * outgoing.x + incoming.y * outgoing.y;
      if (Math.abs(cross) < 1e-9 && dot < 0) return false;
    }
    return polygonIsSimple(handles);
  }

  function clipByEdge(points, a, b, sign) {
    if (!points.length) return [];
    const out = [];
    const eps = 1e-10;
    const value = (p) => sign * ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));
    for (let i = 0; i < points.length; i += 1) {
      const p = points[i];
      const q = points[(i + 1) % points.length];
      const fp = value(p);
      const fq = value(q);
      const pInside = fp >= -eps;
      const qInside = fq >= -eps;
      if (pInside) out.push(p);
      if (pInside !== qInside) {
        const denominator = fp - fq;
        if (Math.abs(denominator) > 1e-14) {
          const t = fp / denominator;
          out.push({
            x: p.x + (q.x - p.x) * t,
            y: p.y + (q.y - p.y) * t,
          });
        }
      }
    }
    return out;
  }

  function polygonKernel(points) {
    const area = signedArea(points);
    if (Math.abs(area) < 1e-12) return null;
    const sign = area > 0 ? 1 : -1;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const point of points) {
      minX = Math.min(minX, point.x);
      maxX = Math.max(maxX, point.x);
      minY = Math.min(minY, point.y);
      maxY = Math.max(maxY, point.y);
    }
    const pad = Math.max(maxX - minX, maxY - minY, 1) * 2 + 1;
    let kernel = [
      { x: minX - pad, y: minY - pad },
      { x: maxX + pad, y: minY - pad },
      { x: maxX + pad, y: maxY + pad },
      { x: minX - pad, y: maxY + pad },
    ];
    for (let i = 0; i < points.length; i += 1) {
      kernel = clipByEdge(kernel, points[i], points[(i + 1) % points.length], sign);
      if (kernel.length < 3) return null;
    }
    return Math.abs(signedArea(kernel)) > 1e-9 ? kernel : null;
  }

  function pointInKernel(points, point, sign, margin) {
    for (let i = 0; i < points.length; i += 1) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (!length) return false;
      const side =
        (sign * ((b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x))) / length;
      if (side < margin) return false;
    }
    return true;
  }

  function radialCenter(points) {
    const kernel = polygonKernel(points);
    if (!kernel) return null;
    const sign = signedArea(points) > 0 ? 1 : -1;
    if (pointInKernel(points, { x: 0, y: 0 }, sign, 0.06)) return { x: 0, y: 0 };
    return polygonCentroid(kernel);
  }

  function packageMesh(xInput, yInput, triangleInput, boundaryInput, handleVertices, options) {
    const x = xInput instanceof Float64Array ? xInput : new Float64Array(xInput);
    const y = yInput instanceof Float64Array ? yInput : new Float64Array(yInput);
    const n = x.length;
    const tri = new Uint16Array(triangleInput);
    const triCount = tri.length / 3;
    const boundary = new Uint16Array(boundaryInput);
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
          Math.atan2(y[a] - y[i], x[a] - x[i]) -
          Math.atan2(y[b] - y[i], x[b] - x[i])
      );
    }
    const isBoundary = new Uint8Array(n);
    for (let i = 0; i < boundary.length; i += 1) isBoundary[boundary[i]] = 1;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < n; i += 1) {
      minX = Math.min(minX, x[i]);
      maxX = Math.max(maxX, x[i]);
      minY = Math.min(minY, y[i]);
      maxY = Math.max(maxY, y[i]);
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
      boundaryCount: boundary.length,
      perEdge: options.perEdge || 0,
      nB: boundary.length,
      kind: options.kind,
      center: options.center || null,
      bounds: { minX, maxX, minY, maxY },
      version: state.geometryVersion,
    };
  }

  function buildRadialMesh(handles, center, perEdge) {
    const boundaryCount = handles.length;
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

    x[0] = center.x;
    y[0] = center.y;
    for (let r = 1; r <= RINGS; r += 1) {
      const t = r / RINGS;
      for (let k = 0; k < nB; k += 1) {
        const index = 1 + (r - 1) * nB + k;
        x[index] = center.x + t * (boundaryX[k] - center.x);
        y[index] = center.y + t * (boundaryY[k] - center.y);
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

    const handleVertices = new Uint16Array(boundaryCount);
    for (let i = 0; i < boundaryCount; i += 1) {
      handleVertices[i] = 1 + (RINGS - 1) * nB + i * perEdge;
    }

    return packageMesh(x, y, triangles, boundary, handleVertices, {
      kind: "radial",
      center,
      perEdge,
    });
  }

  function pointInTriangle(a, b, c, p) {
    const eps = -1e-10;
    return (
      orient(a, b, p) >= eps && orient(b, c, p) >= eps && orient(c, a, p) >= eps
    );
  }

  function pointStrictlyInsideTriangle(a, b, c, p) {
    const eps = 1e-10;
    return (
      orient(a, b, p) > eps && orient(b, c, p) > eps && orient(c, a, p) > eps
    );
  }

  function tryEarClip(points, includeBoundary) {
    const count = points.length;
    if (count < 3) return null;
    const ccw = signedArea(points) > 0;
    const order = [];
    for (let i = 0; i < count; i += 1) {
      order.push(ccw ? i : count - 1 - i);
    }
    const triangles = [];
    while (order.length > 3) {
      let found = false;
      const length = order.length;
      for (let i = 0; i < length; i += 1) {
        const previous = points[order[(i + length - 1) % length]];
        const current = points[order[i]];
        const next = points[order[(i + 1) % length]];
        if (orient(previous, current, next) <= 1e-12) continue;
        let contains = false;
        for (let j = 0; j < length; j += 1) {
          if (j === i || j === (i + length - 1) % length || j === (i + 1) % length) {
            continue;
          }
          const candidate = points[order[j]];
          const blocked = includeBoundary
            ? pointInTriangle(previous, current, next, candidate)
            : pointStrictlyInsideTriangle(previous, current, next, candidate);
          if (blocked) {
            contains = true;
            break;
          }
        }
        if (contains) continue;
        triangles.push(
          order[(i + length - 1) % length],
          order[i],
          order[(i + 1) % length]
        );
        order.splice(i, 1);
        found = true;
        break;
      }
      if (!found) return null;
    }
    triangles.push(order[0], order[1], order[2]);
    return triangles;
  }

  function earClip(points) {
    return tryEarClip(points, true) || tryEarClip(points, false);
  }

  function refineUniformOnce(x, y, triangles) {
    const midpointCache = new Map();
    const getMidpoint = (a, b) => {
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      const cached = midpointCache.get(key);
      if (cached !== undefined) return cached;
      const index = x.length;
      x.push((x[a] + x[b]) / 2);
      y.push((y[a] + y[b]) / 2);
      midpointCache.set(key, index);
      return index;
    };
    const nextTriangles = [];
    for (let t = 0; t < triangles.length; t += 3) {
      const a = triangles[t];
      const b = triangles[t + 1];
      const c = triangles[t + 2];
      const ab = getMidpoint(a, b);
      const bc = getMidpoint(b, c);
      const ca = getMidpoint(c, a);
      nextTriangles.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
    }
    return { x, y, triangles: nextTriangles };
  }

  function chooseUniformLevels(count) {
    let vertices = count;
    let edges = 2 * count - 3;
    let faces = count - 2;
    let boundary = count;
    let level = 0;
    for (let step = 0; step < 8; step += 1) {
      if (vertices + edges > MESH_TARGET_VERTICES) break;
      vertices += edges;
      faces *= 4;
      boundary *= 2;
      edges = (3 * faces + boundary) / 2;
      level += 1;
    }
    return level;
  }

  function refineToNodeTarget(x, y, triangles, target) {
    const need = target - x.length;
    if (need <= 0) return triangles;
    const triCount = triangles.length / 3;
    const areas = new Float64Array(triCount);
    for (let t = 0; t < triCount; t += 1) {
      const a = triangles[t * 3];
      const b = triangles[t * 3 + 1];
      const c = triangles[t * 3 + 2];
      areas[t] =
        Math.abs(
          (x[b] - x[a]) * (y[c] - y[a]) - (y[b] - y[a]) * (x[c] - x[a])
        ) / 2;
    }
    const order = Array.from({ length: triCount }, (_, index) => index).sort(
      (a, b) => areas[b] - areas[a]
    );
    const selected = new Uint8Array(triCount);
    let added = 0;
    for (const t of order) {
      if (added >= need || areas[t] < 1e-10) break;
      selected[t] = 1;
      added += 1;
    }
    if (!added) return triangles;
    const nextTriangles = [];
    let nextIndex = x.length;
    for (let t = 0; t < triCount; t += 1) {
      const a = triangles[t * 3];
      const b = triangles[t * 3 + 1];
      const c = triangles[t * 3 + 2];
      if (!selected[t]) {
        nextTriangles.push(a, b, c);
        continue;
      }
      const index = nextIndex;
      nextIndex += 1;
      x.push((x[a] + x[b] + x[c]) / 3);
      y.push((y[a] + y[b] + y[c]) / 3);
      nextTriangles.push(a, b, index, b, c, index, c, a, index);
    }
    return nextTriangles;
  }

  function extractBoundaryOrder(triangles, n) {
    const edges = new Map();
    for (let t = 0; t < triangles.length; t += 3) {
      const vertices = [triangles[t], triangles[t + 1], triangles[t + 2]];
      for (let i = 0; i < 3; i += 1) {
        const a = vertices[i];
        const b = vertices[(i + 1) % 3];
        const key = a < b ? `${a}:${b}` : `${b}:${a}`;
        const existing = edges.get(key);
        if (existing) existing.count += 1;
        else edges.set(key, { a, b, count: 1 });
      }
    }
    const boundaryNeighbors = Array.from({ length: n }, () => []);
    for (const edge of edges.values()) {
      if (edge.count !== 1) continue;
      boundaryNeighbors[edge.a].push(edge.b);
      boundaryNeighbors[edge.b].push(edge.a);
    }
    let start = 0;
    while (start < n && boundaryNeighbors[start].length === 0) start += 1;
    if (start >= n) return null;
    const order = [start];
    let previous = -1;
    let current = start;
    for (let step = 0; step < n; step += 1) {
      const candidates = boundaryNeighbors[current];
      if (!candidates.length) return null;
      let next = candidates.find((node) => node !== previous);
      if (next === undefined) return null;
      if (next === start) return order;
      order.push(next);
      previous = current;
      current = next;
    }
    return null;
  }

  function buildGeneralMesh(handles) {
    const count = handles.length;
    const x = handles.map((point) => point.x);
    const y = handles.map((point) => point.y);
    let triangles = earClip(handles);
    if (!triangles) return null;
    const levels = chooseUniformLevels(count);
    for (let level = 0; level < levels; level += 1) {
      const refined = refineUniformOnce(x, y, triangles);
      triangles = refined.triangles;
    }
    triangles = refineToNodeTarget(x, y, triangles, MESH_TARGET_VERTICES);
    const boundary = extractBoundaryOrder(triangles, x.length);
    if (!boundary) return null;
    const handleVertices = new Uint16Array(count);
    for (let i = 0; i < count; i += 1) handleVertices[i] = i;
    return packageMesh(x, y, triangles, boundary, handleVertices, {
      kind: "ear",
      center: null,
    });
  }

  function buildMesh() {
    state.geometryVersion += 1;
    const handles = state.handles;
    const count = handles.length;
    const center = radialCenter(handles);
    const perEdge = subdivisionFor(count);
    if (center && 1 + RINGS * count * perEdge <= 900) {
      return buildRadialMesh(handles, center, perEdge);
    }
    const general = buildGeneralMesh(handles);
    if (general) return general;
    return center ? buildRadialMesh(handles, center, 1) : null;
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
    if (!state.mesh) {
      state.model = null;
      state.modelDirty = true;
      return;
    }
    state.model = assembleModel(state.mesh);
    state.modelDirty = false;
  }

  function ensureModel() {
    if (!state.mesh) return;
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
    if (!state.mesh) return;
    if (state.heat.initialized && state.heat.u && state.heat.u.length === state.mesh.n) {
      return;
    }
    const mesh = state.mesh;
    const u = new Float64Array(mesh.n);
    const width = Math.max(0.2, mesh.bounds.maxX - mesh.bounds.minX);
    const height = Math.max(0.2, mesh.bounds.maxY - mesh.bounds.minY);
    const scale = clamp(Math.min(width, height) / 2.2, 0.25, 1.4);
    const centerX = (mesh.bounds.minX + mesh.bounds.maxX) / 2;
    const centerY = (mesh.bounds.minY + mesh.bounds.maxY) / 2;
    const sigma = 0.22 * scale;
    const denominator = 2 * sigma * sigma;
    const offset = 0.4 * scale;
    for (let i = 0; i < mesh.n; i += 1) {
      const x = mesh.x[i];
      const y = mesh.y[i];
      const hot = Math.exp(
        -((x - centerX + offset) * (x - centerX + offset) +
          (y - centerY - 0.03 * scale) * (y - centerY - 0.03 * scale)) /
          denominator
      );
      const cold = Math.exp(
        -((x - centerX - offset) * (x - centerX - offset) +
          (y - centerY + 0.03 * scale) * (y - centerY + 0.03 * scale)) /
          denominator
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
    setText(dom.statLabel, state.field === "eigen" ? "λ₁" : STR.timeLabel);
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
    } else {
      dom.equation.innerHTML = STR.eqHeat;
    }
    let hint;
    if (state.drawing) hint = STR.drawPrompt;
    else if (state.editMessage) hint = state.editMessage;
    else if (state.vertexTool === "insert") hint = STR.insertHint;
    else if (state.vertexTool === "remove") hint = STR.removeHint;
    else if (state.shapeKey === "custom") hint = STR.customHint;
    else if (state.field === "eigen") hint = STR.hintEigen;
    else hint = STR.hintHeat;
    setText(dom.hint, hint);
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
    const drawing = Boolean(state.drawing);
    setPressed(dom.tabs, "data-field", state.field);
    setPressed(dom.signButtons, "data-sign", state.heat.sign);
    if (dom.showIso) dom.showIso.checked = state.showIso;
    if (dom.showNodal) dom.showNodal.checked = state.showNodal;
    if (dom.showCritical) dom.showCritical.checked = state.showCritical;
    if (dom.shape) dom.shape.value = state.shapeKey;
    if (dom.shape) dom.shape.disabled = drawing;
    for (const tab of dom.tabs) tab.disabled = drawing;
    if (dom.shapeActions) dom.shapeActions.hidden = drawing;
    if (dom.vertexTools) dom.vertexTools.hidden = drawing;
    if (dom.drawTools) dom.drawTools.hidden = !drawing;
    if (dom.drawShape) dom.drawShape.disabled = drawing;
    if (dom.insertPoint) {
      dom.insertPoint.setAttribute(
        "aria-pressed",
        state.vertexTool === "insert" ? "true" : "false"
      );
      dom.insertPoint.disabled = drawing || !state.mesh;
    }
    if (dom.removePoint) {
      dom.removePoint.setAttribute(
        "aria-pressed",
        state.vertexTool === "remove" ? "true" : "false"
      );
      dom.removePoint.disabled = drawing || !state.mesh;
    }
    if (dom.undoPoint) dom.undoPoint.disabled = !state.drawing?.points.length;
    if (dom.finishShape) dom.finishShape.disabled = !state.drawing || state.drawing.points.length < 3;
    for (const button of dom.signButtons) button.disabled = drawing;
    if (dom.play) dom.play.disabled = drawing;
    if (dom.restart) dom.restart.disabled = drawing;
    if (dom.heatControls) dom.heatControls.hidden = state.field !== "heat";
    if (dom.legendIso) dom.legendIso.hidden = !state.showIso;
    if (dom.legendCritical) dom.legendCritical.hidden = !state.showCritical;
    if (dom.readout) {
      dom.readout.setAttribute(
        "aria-live",
        drawing || state.field === "heat" ? "off" : "polite"
      );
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
    if (!state.mesh) {
      state.fieldData = null;
      state.analysis = null;
      if (state.drawing) updateDrawingReadout();
      else markSolving();
      requestRender();
      return;
    }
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

  function drawDraft(ctx) {
    const drawing = state.drawing;
    if (!drawing) return;
    const points = drawing.points.map((point) => project(point.x, point.y));
    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    if (points.length > 1) {
      ctx.beginPath();
      points.forEach((point, index) => {
        if (index === 0) ctx.moveTo(point.x, point.y);
        else ctx.lineTo(point.x, point.y);
      });
      ctx.strokeStyle = rgba(colors.boundary);
      ctx.lineWidth = 1.7;
      ctx.stroke();
    }

    let cursor = null;
    let nearFirst = false;
    if (drawing.cursor) {
      cursor = project(drawing.cursor.x, drawing.cursor.y);
      if (points.length) {
        ctx.save();
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(points[points.length - 1].x, points[points.length - 1].y);
        ctx.lineTo(cursor.x, cursor.y);
        ctx.strokeStyle = rgba(colors.hot, 0.65);
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      }
      if (points.length >= 3) {
        nearFirst = Math.hypot(cursor.x - points[0].x, cursor.y - points[0].y) <= 18;
      }
    }

    for (let i = 0; i < points.length; i += 1) {
      const point = points[i];
      const first = i === 0;
      ctx.beginPath();
      if (first && points.length >= 3) {
        ctx.arc(point.x, point.y, nearFirst ? 10 : 8, 0, TAU);
        ctx.strokeStyle = rgba(nearFirst ? colors.hot : colors.handle, nearFirst ? 0.95 : 0.45);
        ctx.lineWidth = nearFirst ? 1.8 : 1.1;
        ctx.stroke();
        ctx.beginPath();
      }
      ctx.arc(point.x, point.y, first ? 4.2 : 3.6, 0, TAU);
      ctx.fillStyle = rgba(colors.handleFill);
      ctx.fill();
      ctx.strokeStyle = rgba(first ? colors.hot : colors.handle, 0.9);
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawOverlay() {
    if (!overlayCtx) return;
    overlayCtx.setTransform(overlayDpr, 0, 0, overlayDpr, 0, 0);
    overlayCtx.clearRect(0, 0, view.w, view.h);
    if (!state.mesh) {
      drawDraft(overlayCtx);
      return;
    }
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
    if (!state.mesh) {
      if (fieldCtx) fieldCtx.clearRect(0, 0, dom.field.width, dom.field.height);
      drawOverlay();
      return;
    }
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
    const mesh = buildMesh();
    if (!mesh) return false;
    state.mesh = mesh;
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
    return true;
  }

  function finalizeGeometry() {
    if (!state.mesh) return;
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

  function clearSolutionState() {
    state.model = null;
    state.modelDirty = true;
    state.eigen = null;
    state.fieldData = null;
    state.analysis = null;
  }

  function applyShapePreset(key) {
    if (!setShape(key, { resetHeat: true })) return;
    clearSolutionState();
    state.vertexTool = null;
    state.editMessage = "";
    previewGeometry();
    finalizeGeometry();
    updateControls();
  }

  function applyCustomPolygon() {
    if (!state.customPolygon || state.customPolygon.length < 3) {
      startDrawing();
      return;
    }
    clearTimeout(state.eigenTimer);
    state.eigenTimer = null;
    state.shapeKey = "custom";
    state.handles = clonePoints(state.customPolygon);
    state.subdiv = subdivisionFor(state.handles.length);
    if (dom.shape) dom.shape.value = "custom";
    invalidateHeat();
    clearSolutionState();
    state.vertexTool = null;
    state.editMessage = "";
    previewGeometry();
    finalizeGeometry();
    updateControls();
  }

  function applyShapeChoice(key) {
    if (key === "custom") applyCustomPolygon();
    else applyShapePreset(key);
  }

  function chooseShape(key) {
    if (state.drawing) restoreDrawingState();
    applyShapeChoice(key);
  }

  function resetCurrentShape() {
    if (state.drawing) return;
    state.vertexTool = null;
    state.editMessage = "";
    if (state.shapeKey === "custom") applyCustomPolygon();
    else applyShapePreset(state.shapeKey);
  }

  function updateDrawingReadout() {
    if (!state.drawing) return;
    setText(dom.statLabel, STR.vertexLabel);
    setText(dom.statValue, String(state.drawing.points.length));
    setText(dom.maxStatus, "—");
    setText(dom.minStatus, "—");
    dom.maxStatus.removeAttribute("data-kind");
    dom.minStatus.removeAttribute("data-kind");
    setText(dom.verdict, state.drawing.error || STR.drawPrompt);
  }

  function startDrawing() {
    if (state.drawing) return;
    if (!state.handles.length) return;
    const previous = {
      shapeKey: state.shapeKey,
      handles: clonePoints(state.handles),
      subdiv: state.subdiv,
      customPolygon: state.customPolygon ? clonePoints(state.customPolygon) : null,
      heatPlaying: state.heat.playing,
    };
    clearTimeout(state.eigenTimer);
    state.eigenTimer = null;
    setPlaying(false);
    state.drawing = {
      points: [],
      cursor: null,
      error: "",
      previous,
    };
    state.vertexTool = null;
    state.editMessage = "";
    state.shapeKey = "custom";
    state.handles = [];
    state.mesh = null;
    clearSolutionState();
    state.interaction = null;
    state.hoverHandle = -1;
    state.previewing = false;
    if (dom.shape) dom.shape.value = "custom";
    updateDrawingReadout();
    updateControls();
    updateCursor();
    requestRender();
    dom.overlay.focus?.({ preventScroll: true });
  }

  function restoreDrawingState() {
    if (!state.drawing) return null;
    const previous = state.drawing.previous;
    state.drawing = null;
    state.vertexTool = null;
    state.editMessage = "";
    state.shapeKey = previous.shapeKey;
    state.handles = clonePoints(previous.handles);
    state.subdiv = previous.subdiv;
    state.customPolygon = previous.customPolygon ? clonePoints(previous.customPolygon) : null;
    state.mesh = null;
    clearSolutionState();
    state.interaction = null;
    state.hoverHandle = -1;
    state.previewing = false;
    if (dom.shape) dom.shape.value = state.shapeKey;
    if (!state.handles.length) setShape("triangle");
    return previous;
  }

  function cancelDrawing() {
    const previous = restoreDrawingState();
    if (!previous) return;
    clearTimeout(state.eigenTimer);
    state.eigenTimer = null;
    if (!previewGeometry()) {
      setShape("triangle", { resetHeat: true });
      clearSolutionState();
      previewGeometry();
    }
    finalizeGeometry();
    if (state.field === "heat" && previous.heatPlaying) setPlaying(true);
    updateControls();
    updateCursor();
    requestRender();
  }

  function finishDrawing() {
    if (!state.drawing) return;
    const points = state.drawing.points;
    if (points.length < 3) {
      state.drawing.error = STR.atLeastThree;
      updateDrawingReadout();
      updateControls();
      requestRender();
      return;
    }
    const trial = clonePoints(points);
    if (!polygonIsValid(trial)) {
      state.drawing.error = STR.drawInvalid;
      updateDrawingReadout();
      updateControls();
      requestRender();
      return;
    }
    if (signedArea(trial) < 0) trial.reverse();
    const previous = state.drawing.previous;
    clearTimeout(state.eigenTimer);
    state.eigenTimer = null;
    state.drawing = null;
    state.vertexTool = null;
    state.editMessage = "";
    state.shapeKey = "custom";
    state.handles = trial;
    state.subdiv = subdivisionFor(trial.length);
    if (dom.shape) dom.shape.value = "custom";
    invalidateHeat();
    clearSolutionState();
    if (!previewGeometry()) {
      state.drawing = {
        points: trial,
        cursor: null,
        error: STR.drawInvalid,
        previous,
      };
      setPlaying(false);
      updateDrawingReadout();
      updateControls();
      requestRender();
      return;
    }
    state.customPolygon = clonePoints(trial);
    finalizeGeometry();
    if (state.field === "heat" && previous.heatPlaying) setPlaying(true);
    updateControls();
    updateCursor();
    requestRender();
  }

  function undoDrawingPoint() {
    if (!state.drawing || !state.drawing.points.length) return;
    state.drawing.points.pop();
    state.drawing.error = "";
    updateDrawingReadout();
    updateControls();
    requestRender();
  }

  function addDrawingPoint(point) {
    if (!state.drawing) return;
    if (state.drawing.points.length >= MAX_VERTICES) {
      state.drawing.error = STR.maxVertices;
      updateDrawingReadout();
      return;
    }
    const last = state.drawing.points[state.drawing.points.length - 1];
    const minDistance = 8 / Math.max(1, view.scale);
    if (last && Math.hypot(point.x - last.x, point.y - last.y) < minDistance) return;
    state.drawing.points.push({ x: point.x, y: point.y });
    state.drawing.error = "";
    updateDrawingReadout();
    updateControls();
    requestRender();
  }

  function setVertexTool(tool) {
    if (state.drawing) return;
    state.vertexTool = state.vertexTool === tool ? null : tool;
    state.editMessage = "";
    state.hoverHandle = -1;
    updateControls();
    updateCursor();
    requestRender();
  }

  function nearestBoundaryEdge(points, point) {
    let bestIndex = -1;
    let bestDistance = Infinity;
    for (let i = 0; i < points.length; i += 1) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lengthSquared = dx * dx + dy * dy;
      const t = lengthSquared
        ? clamp(((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared, 0, 1)
        : 0;
      const px = a.x + t * dx;
      const py = a.y + t * dy;
      const distance = Math.hypot(point.x - px, point.y - py);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = i;
      }
    }
    return { index: bestIndex, distance: bestDistance };
  }

  function insertVertexAt(point) {
    if (!state.mesh || !state.handles.length) return;
    if (state.handles.length >= MAX_VERTICES) {
      state.editMessage = STR.maxVertices;
      updateControls();
      return;
    }
    const proximity = 9 / Math.max(1, view.scale);
    for (const handle of state.handles) {
      if (Math.hypot(point.x - handle.x, point.y - handle.y) < proximity) return;
    }
    const edge = nearestBoundaryEdge(state.handles, point);
    if (edge.index < 0) return;
    const trial = clonePoints(state.handles);
    trial.splice(edge.index + 1, 0, { x: point.x, y: point.y });
    if (!polygonIsValid(trial)) {
      state.editMessage = STR.toolError;
      updateControls();
      return;
    }
    const previousHandles = state.handles;
    const previousSubdiv = state.subdiv;
    state.handles = trial;
    state.subdiv = subdivisionFor(trial.length);
    state.editMessage = "";
    if (!previewGeometry()) {
      state.handles = previousHandles;
      state.subdiv = previousSubdiv;
      state.editMessage = STR.toolError;
      updateControls();
      return;
    }
    invalidateHeat();
    finalizeGeometry();
    updateControls();
  }

  function removeVertexAt(index) {
    if (!state.mesh || !state.handles.length) return;
    if (state.handles.length <= 3) {
      state.editMessage = STR.atLeastThree;
      updateControls();
      return;
    }
    const trial = state.handles.filter((_, i) => i !== index);
    if (!polygonIsValid(trial)) {
      state.editMessage = STR.toolError;
      updateControls();
      return;
    }
    const previousHandles = state.handles;
    const previousSubdiv = state.subdiv;
    state.handles = trial;
    state.subdiv = subdivisionFor(trial.length);
    state.editMessage = "";
    if (!previewGeometry()) {
      state.handles = previousHandles;
      state.subdiv = previousSubdiv;
      state.editMessage = STR.toolError;
      updateControls();
      return;
    }
    invalidateHeat();
    finalizeGeometry();
    updateControls();
  }

  function setFieldMode(mode) {
    if (mode === state.field || !state.mesh || state.drawing) return;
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
    if (!state.mesh || !state.heat.initialized || !state.model) return;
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
      state.mesh &&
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
    if (state.drawing) {
      dom.overlay.style.cursor = "crosshair";
    } else if (state.vertexTool) {
      dom.overlay.style.cursor = state.hoverHandle >= 0 ? "pointer" : "crosshair";
    } else if (state.interaction) {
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
    if (state.drawing) {
      const drawing = state.drawing;
      if (drawing.points.length >= 3) {
        const first = project(drawing.points[0].x, drawing.points[0].y);
        const closePadding = event.pointerType === "touch" ? 20 : 14;
        if (Math.hypot(point.x - first.x, point.y - first.y) <= closePadding) {
          finishDrawing();
          event.preventDefault();
          return;
        }
      }
      addDrawingPoint(screenToWorld(point.x, point.y));
      event.preventDefault();
      return;
    }
    if (!overlayScreenX) return;
    const padding = event.pointerType === "touch" ? 20 : 14;
    if (state.vertexTool === "insert") {
      insertVertexAt(screenToWorld(point.x, point.y));
      event.preventDefault();
      return;
    }
    if (state.vertexTool === "remove") {
      const target = findHandleAt(point.x, point.y, padding);
      if (target >= 0) removeVertexAt(target);
      event.preventDefault();
      return;
    }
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
    if (state.drawing) {
      state.drawing.cursor = screenToWorld(point.x, point.y);
      requestRender();
      return;
    }
    if (!state.interaction) {
      const padding = event.pointerType === "touch" ? 20 : 14;
      if (state.vertexTool === "insert") {
        setHover(-1);
        return;
      }
      setHover(findHandleAt(point.x, point.y, padding));
      return;
    }
    const interaction = state.interaction;
    if (interaction.type === "handle") {
      const handle = state.handles[interaction.handle];
      const next = screenToWorld(
        clamp(point.x, 7, Math.max(7, view.w - 7)),
        clamp(point.y, 7, Math.max(7, view.h - 7))
      );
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

  function handleKeyDown(event) {
    if (!state.drawing) return;
    const target = event.target;
    const tag = target && target.tagName ? target.tagName.toLowerCase() : "";
    const formField =
      tag === "input" ||
      tag === "select" ||
      tag === "textarea" ||
      (target && target.isContentEditable);
    if (event.key === "Escape") {
      event.preventDefault();
      cancelDrawing();
      return;
    }
    if (event.key === "Enter") {
      if (target && target.closest && target.closest("button, a, input, select, textarea")) {
        return;
      }
      event.preventDefault();
      finishDrawing();
      return;
    }
    if ((event.key === "Backspace" || event.key === "Delete") && !formField) {
      event.preventDefault();
      undoDrawingPoint();
    }
  }

  function wireEvents() {
    dom.tabs.forEach((button) => {
      button.addEventListener("click", () => setFieldMode(button.dataset.field));
    });
    dom.shape?.addEventListener("change", () => {
      chooseShape(dom.shape.value);
    });
    dom.resetShape?.addEventListener("click", resetCurrentShape);
    dom.drawShape?.addEventListener("click", startDrawing);
    dom.insertPoint?.addEventListener("click", () => setVertexTool("insert"));
    dom.removePoint?.addEventListener("click", () => setVertexTool("remove"));
    dom.undoPoint?.addEventListener("click", undoDrawingPoint);
    dom.finishShape?.addEventListener("click", finishDrawing);
    dom.cancelShape?.addEventListener("click", cancelDrawing);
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
      if (state.drawing) {
        state.drawing.cursor = null;
        requestRender();
      } else if (!state.interaction) {
        setHover(-1);
      }
    });
    document.addEventListener("keydown", handleKeyDown);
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
        get mesh() {
          return state.mesh;
        },
        get view() {
          return view;
        },
        solve: () => solveFirstEigen(state.mesh, state.model),
        get analysis() {
          return state.analysis;
        },
        chooseShape,
        resetCurrentShape,
        startDrawing,
        finishDrawing,
        cancelDrawing,
        undoDrawingPoint,
        addDrawingPoint: (x, y) => addDrawingPoint({ x, y }),
        insertVertexAt,
        removeVertexAt,
        setVertexTool,
        polygonIsValid,
        signedArea,
        radialCenter,
        buildMesh: () => buildMesh(),
      };
    }
  }

  init();
})();
