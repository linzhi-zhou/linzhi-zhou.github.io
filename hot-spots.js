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
    workspace: $("lab-workspace"),
    modeButtons: Array.from(document.querySelectorAll("[data-mode]")),
    modeSections: Array.from(document.querySelectorAll("[data-mode-only]")),
    modePlaceholder: $("lab-mode-placeholder"),
    modePlaceholderTitle: $("lab-mode-placeholder-title"),
    modePlaceholderText: $("lab-mode-placeholder-text"),
    functionWorkspace: $("lab-function-workspace"),
    functionForm: $("lab-function-form"),
    functionExpression: $("lab-function-expression"),
    functionExpression2: $("lab-function-expression-2"),
    functionXMin: $("lab-function-xmin"),
    functionXMax: $("lab-function-xmax"),
    functionMessage: $("lab-function-message"),
    functionStage: $("lab-function-stage"),
    functionCanvas: $("lab-function-canvas"),
    functionRegionTools: $("lab-function-regions"),
    functionRegionSelect: $("lab-function-region-select"),
    functionPointLimit: $("lab-function-point-limit"),
    functionUse: $("lab-function-use"),
    functionExamples: Array.from(document.querySelectorAll("[data-function-example]")),
    readout: document.querySelector(".lab-readout"),
    statLabel: $("lab-stat-label"),
    statValue: $("lab-stat-value"),
    maxStatus: $("lab-max-status"),
    minStatus: $("lab-min-status"),
    verdict: $("lab-verdict"),
    eigenModes: $("lab-eigenmodes"),
    eigenModeButtons: Array.from(document.querySelectorAll("[data-eigen-mode]")),
    tabs: Array.from(document.querySelectorAll(".lab-tab")),
    toolButtons: Array.from(document.querySelectorAll("[data-tool]")),
    undo: $("lab-undo"),
    redo: $("lab-redo"),
    sidesRow: $("lab-sides-row"),
    sides: $("lab-sides"),
    regularRadius: $("lab-regular-radius"),
    regularGenerate: $("lab-regular-generate"),
    anglePartsRow: $("lab-angle-parts-row"),
    angleParts: $("lab-angle-parts"),
    centerView: $("lab-center-view"),
    resetView: $("lab-reset-view"),
    drawTools: $("lab-draw-tools"),
    finishShape: $("lab-finish-shape"),
    cancelShape: $("lab-cancel-shape"),
    snap: $("lab-snap"),
    showIso: $("lab-show-iso"),
    showNodal: $("lab-show-nodal"),
    showCritical: $("lab-show-critical"),
    heatControls: $("lab-heat-controls"),
    signButtons: Array.from(document.querySelectorAll("[data-sign]")),
    play: $("lab-play"),
    restart: $("lab-restart"),
    legendIso: $("legend-iso"),
    legendCritical: $("legend-critical"),
    legendMaxPoint: $("legend-max-point"),
    legendMaxEdge: $("legend-max-edge"),
    legendMinPoint: $("legend-min-point"),
    legendMinEdge: $("legend-min-edge"),
  };

  if (!dom.stage || !dom.field || !dom.overlay) return;

  const TAU = Math.PI * 2;
  const RINGS = 14;
  const MAX_VERTICES = 64;
  const DEFAULT_FUNCTION_POINT_LIMIT = 24;
  const MAX_ANGLE_PARTS = 32;
  const MARQUEE_THRESHOLD = 3;
  const MARQUEE_HIT_PADDING = 4;
  const MESH_TARGET_VERTICES = 560;
  // A contour can pass exactly through a mesh node or along a mesh edge, most
  // visibly on the zero level of a symmetric mode. Keep those intersections
  // instead of dropping the triangle's contour segment.
  const CONTOUR_EPS = 1e-9;
  const MIN_REGULAR_RADIUS = 0.1;
  const MAX_REGULAR_RADIUS = 5;
  const FUNCTION_REGION_STEPS = 240;
  const FUNCTION_ROOT_ITERATIONS = 64;
  // Freehand edges get a six-degree detent; construction tools keep their
  // exact reference snapping regardless of the hand-drawing toggle.
  const SNAP_ANGLE_SIN = Math.sin((6 * Math.PI) / 180);
  const FREEHAND_SNAP_TOOLS = new Set([
    "point",
    "segment",
    "line",
    "polygon",
    "regular-polygon",
    "circle",
    "arc",
    "sector",
  ]);
  const DIRECTION_SNAP_TOOLS = new Set(["segment", "line", "polygon", "regular-polygon"]);
  // The fourth-corner completion accepts a hand-drawn near-right angle. The
  // geometry check used for mode alignment and edge labels is much stricter;
  // a visibly skewed quadrilateral must not be reported as a rectangle.
  const RECTANGLE_ANGLE_COS = 0.06;
  const RECTANGLE_GEOMETRY_SINE = Math.sin((1.5 * Math.PI) / 180);
  const RECTANGLE_EDGE_RANGE_RATIO = 0.08;
  const RECTANGLE_EDGE_MEAN_FRACTION = 0.75;
  const EIGEN_SHIFT = 1;
  const DEGENERATE_EIGEN_RELATIVE_TOLERANCE = 2e-5;
  const INDEPENDENT_EIGEN_MODE_MIN = 0.05;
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
        lambdaRepeated: "λ₁ · 重根 ×2",
        boundary: "边界",
        edge: "整条边",
        interior: "内部",
        verdictBoundary: "两处极值都落在边界上。",
        verdictEdges: "最热与最冷各是一整条边。",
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
        eqEigen: "−Δu = λ₁u · ∂ₙu = 0",
        eqHeat: "∂ₜu = Δu · ∂ₙu = 0",
        vertexLabel: "顶点",
        objectLabel: "对象",
        radiusLabel: "半径",
        angleLabel: "扇形角度",
        regionLabel: "区域",
        modeComing: "这个模式的工作区稍后再加入。",
        graph: {
          emptyExpression: "请输入 y = f(x) 的表达式。",
          emptyExpressions: "请输入两条函数 y = f(x) 和 y = g(x) 的表达式。",
          badExpression: "这个表达式无法解析，请检查括号、运算符和函数名。",
          unknownSymbol: (name) => `不认识“${name}”。可用变量 x、常量 pi、e，以及 sin、cos 等函数。`,
          functionNeedsParens: "函数名后面需要括号，例如 sin(x)。",
          functionArity: "这个函数的参数个数不对。",
          rangeX: "x 的区间里不能出现变量 x。",
          rangeInvalid: "x 的区间需要是两个有限数字，且下限小于上限。",
          noValues: "在这个区间里没有可绘制的实数值。",
          noClosed: "这两条曲线在这个区间内没有靠自身相交围出闭合区域。",
          regionsFound: (count) =>
            `两条曲线围出了 ${count} 个闭合区域。选择一个，可送入热点求解。`,
          regionOption: (index, min, max) =>
            `区域 ${index + 1} · x ∈ [${min}, ${max}]`,
          useRegion: "送入热点模式",
          regionUnavailable: "这个闭合区域太小，或形状无法用于热点求解。",
          regionCommitFailed: "没能把闭合区域加入主画板。",
          regionTooFewPoints:
            "按现在的“最多点数”，这个区域无法形成有效的简单边界。请把点数调大。",
          regionUsed: (count) => `已送入 ${count} 个边界点。`,
          placeholder: "输入两条函数，绘制它们的图像和闭合区域。",
          title: (first, second) => `y = ${first},  y = ${second}`,
          aria: (first, second, min, max, count) =>
            `函数 y = ${first} 与 y = ${second} 在 x 从 ${min} 到 ${max} 的图像；两条曲线围出 ${count} 个闭合区域`,
        },
        tool: {
          move: "拖点或整个图形，拖空白平移画板；拖动点时按吸附设置吸附到已有点、边或方向，吸附目标会高亮。四边形顶点吸到相邻两点连线时按三角形求解。热流模式下，点击场内添加热源。",
          point: "点击空白处加点；点击对象可让点留在该对象上。",
          segment: "依次点击两个点，把它们连成线段。",
          line: "点击两个点，作出过这两点的直线。",
          select:
            "拖动画出虚线框，碰到的点、线、面都会被选取；单击对象只选它。选中的闭合图形会成为求解区域。",
          delete:
            "已有选取时，点击本按钮一次删除所选对象；没有选取时，点击一个对象删除它以及依赖它的对象。",
          midpoint: "点击两个点、一条线段、多边形边，或一个圆、圆弧、扇形。",
          perpendicular: "先点击直线、线段或边，再点击一个点。",
          parallel: "先点击直线、线段或边，再点击一个点。",
          "perp-bisector": "点击两个点、一条线段或一条多边形边。",
          "angle-bisector": "三个点定角（中间是顶点），设置 n 等份；两条直线可作角平分线。",
          tangents: "点击一个点，以及一个圆、圆弧或扇形。",
          polygon: "依次点击各个顶点；点第一个顶点或按 Enter 闭合。",
          "regular-polygon": "点击两个相邻顶点；或填 n 与外接圆半径，在画布中心生成（可再拖动）。",
          circle: "点击圆心，再点击圆上一点。",
          arc: "点击圆心、起点，再点击终点方向。",
          sector: "点击圆心、起点，再点击终点方向。",
        },
        step: {
          segmentSecond: "线段：点击第二个点。",
          lineSecond: "直线：点击第二个点。",
          midpointSecond: "中点：点击第二个点。",
          perpendicularPoint: "垂线：点击点。",
          perpendicularBase: "垂线：点击直线或边。",
          parallelPoint: "平行线：点击点。",
          parallelBase: "平行线：点击直线或边。",
          perpBisectorSecond: "垂直平分线：点击第二个点。",
          angleVertex: "等分角：点击顶点。",
          angleThird: "等分角：点击第三个点。",
          angleSecondLine: "等分角：点击第二条直线。",
          tangentsPoint: "切线：点击这个点。",
          tangentsCircle: "切线：点击一个圆、圆弧或扇形。",
          polygonMore: (count) => `已有 ${count} 个顶点；继续点击，或点击第一个顶点闭合。`,
          regularSecond: "正多边形：点击第二个顶点。",
          circlePoint: "圆：点击圆上一点。",
          arcStart: "圆弧：点击起点。",
          arcEnd: "圆弧：点击终点方向。",
          sectorStart: "扇形：点击起点。",
          sectorEnd: "扇形：点击终点方向。",
        },
        snap: {
          point: "吸附到点",
          edge: "吸附到边",
          line: "吸附到线",
          curve: "吸附到曲线",
          direction: "吸附到方向",
          completion: "吸附到直角",
          triangle: "吸附：合并为三角形",
        },
        message: {
          polygonInvalid: "这个多边形自交或已经塌缩，不能作为区域。",
          polygonTooMany: "这里最多支持 64 个多边形顶点。",
          distinctPoints: "请选择两个不同的点。",
          tangentInside: "这个点在圆内，所以没有切线。",
          parallelLines: "这两条直线平行，角平分线没有交点。",
          differentLines: "请选择另一条直线。",
          needLine: "请点击一条直线或多边形边。",
          needCircle: "请点击一个圆、圆弧或扇形。",
          needPoint: "请点击一个点。",
          needThreePoints: "需要三个点。",
          polygonNeedThree: "多边形至少需要三个点。",
          sidesInvalid: "请输入 3 到 64 之间的整数边数。",
          regularRadiusInvalid: "请输入 0.1 到 5 之间的外接圆半径。",
          anglePartsInvalid: "请输入 2 到 32 之间的整数份数。",
          angleNeedPoints: "要分成三份或更多，请用三个点开始。",
          pointExists: "这里已经有一个点。",
          centerSelected: "圆心已经是一个点；已将它高亮。",
          selectionHint: (n) => `已选 ${n} 个对象；点击“删除”按钮或按 Delete 键删除。`,
          arcDegenerate: "换一个终点方向。",
          circleDegenerate: "换一个点作为半径端点。",
          invalidRegion: "这个图形不是求解器可用的简单闭合区域。",
          noRegion: "画一个闭合的多边形、圆或扇形，观察热点。",
          meshFailed: "求解器无法为这个图形划分网格，试试更简单的闭合区域。",
          invalidConstruction: "当前对象无法完成这个作图。",
        },
      }
    : {
        solving: "Solving the slow mode…",
        lambdaRepeated: "λ₁ · repeated ×2",
        boundary: "boundary",
        edge: "whole edge",
        interior: "interior",
        verdictBoundary: "Both extrema sit on the boundary.",
        verdictEdges: "The hottest and coldest values each occupy an entire edge.",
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
        eqEigen: "−Δu = λ₁u · ∂ₙu = 0",
        eqHeat: "∂ₜu = Δu · ∂ₙu = 0",
        vertexLabel: "Vertices",
        objectLabel: "Objects",
        radiusLabel: "Radius",
        angleLabel: "Sector angle",
        regionLabel: "Region",
        modeComing: "This mode's workspace will be added later.",
        graph: {
          emptyExpression: "Enter an expression for y = f(x).",
          emptyExpressions: "Enter two functions, y = f(x) and y = g(x).",
          badExpression: "That expression could not be parsed. Check the parentheses, operators and function names.",
          unknownSymbol: (name) => `Unknown symbol “${name}”. Use x, the constants pi and e, and functions such as sin and cos.`,
          functionNeedsParens: "A function name needs parentheses, as in sin(x).",
          functionArity: "That function has the wrong number of arguments.",
          rangeX: "An x bound cannot contain the variable x.",
          rangeInvalid: "The x bounds must be two finite numbers with the lower one smaller.",
          noValues: "There are no real values to plot on this interval.",
          noClosed: "These two curves do not form a closed region with each other inside this x interval.",
          regionsFound: (count) =>
            `${count} closed region${count === 1 ? "" : "s"} found. Choose one to use in the hot-spot solver.`,
          regionOption: (index, min, max) =>
            `Region ${index + 1} · x ∈ [${min}, ${max}]`,
          useRegion: "Use in Hot spot mode",
          regionUnavailable: "This closed region is too small or too irregular for the solver.",
          regionCommitFailed: "The closed region could not be added to the drawing.",
          regionTooFewPoints:
            "This region cannot form a valid simple boundary with the current point limit. Increase Max points.",
          regionUsed: (count) => `Added ${count} boundary points.`,
          placeholder: "Enter two functions to draw their graphs and closed regions.",
          title: (first, second) => `y = ${first},  y = ${second}`,
          aria: (first, second, min, max, count) =>
            `Graphs of y = ${first} and y = ${second} from x = ${min} to x = ${max}, enclosing ${count} closed region${count === 1 ? "" : "s"}`,
        },
        tool: {
          move: "Drag a point or a whole shape, or drag empty space to pan; dragged points snap to existing points, edges, or directions when snapping is on, and the target is highlighted. A quadrilateral vertex snapped to the line between its neighbors solves as a triangle. In heat mode, click the field to add a source.",
          point: "Click to add a point; click an object to keep it on that object.",
          segment: "Click two points to connect them with a segment.",
          line: "Click two points to draw the line through both.",
          select:
            "Drag a dashed box to select the points, lines and faces it touches; click one object to select just it. A selected closed shape becomes the hot-spot region.",
          delete:
            "With a selection, click this button once to delete the selected objects; with no selection, click an object to delete it and the objects built from it.",
          midpoint: "Click two points, a segment, polygon edge, or a circle, arc or sector.",
          perpendicular: "Click a line, segment or edge, then a point.",
          parallel: "Click a line, segment or edge, then a point.",
          "perp-bisector": "Click two points, a segment or a polygon edge.",
          "angle-bisector": "Three points (middle is the vertex) divide the angle into Parts (n); two lines give the bisector.",
          tangents: "Click a point and a circle, arc or sector.",
          polygon: "Click points in order; click the first point or press Enter to close.",
          "regular-polygon": "Click two adjacent vertices, or enter n and a circumradius to Generate at the center (then drag it).",
          circle: "Click the center, then a point on the circle.",
          arc: "Click the center, a start point, then an end direction.",
          sector: "Click the center, a start point, then an end direction.",
        },
        step: {
          segmentSecond: "Segment: click the second point.",
          lineSecond: "Line: click the second point.",
          midpointSecond: "Midpoint: click the second point.",
          perpendicularPoint: "Perpendicular: click the point.",
          perpendicularBase: "Perpendicular: click the line or edge.",
          parallelPoint: "Parallel: click the point.",
          parallelBase: "Parallel: click the line or edge.",
          perpBisectorSecond: "Perpendicular bisector: click the second point.",
          angleVertex: "Divide angle: click the vertex.",
          angleThird: "Divide angle: click the third point.",
          angleSecondLine: "Divide angle: click the second line.",
          tangentsPoint: "Tangents: click the point.",
          tangentsCircle: "Tangents: click a circle, arc or sector.",
          polygonMore: (count) =>
            `${count} vertices. Click more, or click the first point to close.`,
          regularSecond: "Regular polygon: click the second vertex.",
          circlePoint: "Circle: click a point on the circle.",
          arcStart: "Arc: click the start point.",
          arcEnd: "Arc: click the end direction.",
          sectorStart: "Sector: click the start point.",
          sectorEnd: "Sector: click the end direction.",
        },
        snap: {
          point: "Snapped to point",
          edge: "Snapped to edge",
          line: "Snapped to line",
          curve: "Snapped to curve",
          direction: "Snapped to direction",
          completion: "Snapped to right angle",
          triangle: "Snapped: collapse to triangle",
        },
        message: {
          polygonInvalid: "That polygon crosses itself or has collapsed, so it cannot be a region.",
          polygonTooMany: "This lab supports up to 64 polygon vertices.",
          distinctPoints: "Choose two different points.",
          tangentInside: "That point is inside the circle, so there is no tangent.",
          parallelLines: "Those lines are parallel, so their angle bisector is undefined.",
          differentLines: "Choose a different line.",
          needLine: "Click a straight line or a polygon edge.",
          needCircle: "Click a circle, arc or sector.",
          needPoint: "Click a point.",
          needThreePoints: "Three points are needed.",
          polygonNeedThree: "A polygon needs at least three points.",
          sidesInvalid: "Choose a whole number of sides from 3 to 64.",
          regularRadiusInvalid: "Choose a circumradius from 0.1 to 5.",
          anglePartsInvalid: "Choose a whole number of parts from 2 to 32.",
          angleNeedPoints: "Use three points to divide an angle into more than two parts.",
          pointExists: "A point is already there.",
          centerSelected: "The center is already a point; it is highlighted.",
          selectionHint: (n) =>
            `${n} object${n === 1 ? "" : "s"} selected; click Delete or press the Delete key to remove them.`,
          arcDegenerate: "Choose a different end direction.",
          circleDegenerate: "Choose a different point for the radius.",
          invalidRegion: "This shape is not a simple closed region for the solver.",
          noRegion: "Draw a closed polygon, circle or sector to solve its hot spots.",
          meshFailed: "The solver could not mesh this shape. Try a simpler closed region.",
          invalidConstruction: "That construction is not valid with the chosen objects.",
        },
      };

  const state = {
    handles: [],
    objects: [],
    activeRegionId: null,
    meshRegionId: null,
    tool: "polygon",
    mode: "drawing",
    draft: null,
    selection: [],
    marquee: null,
    regularSides: 6,
    regularRadius: 1,
    angleParts: 2,
    snap: true,
    undoStack: [],
    redoStack: [],
    editMessage: "",
    messageTimer: null,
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
    interaction: null,
    previewing: false,
    pointer: null,
  };

  const functionPlot = {
    expressionText: "sin(x)",
    displayExpression: "sin(x)",
    expression2Text: "cos(x)",
    displayExpression2: "cos(x)",
    xMinText: "-pi",
    xMaxText: "pi",
    xMin: -Math.PI,
    xMax: Math.PI,
    yMin: -1.2,
    yMax: 1.2,
    samples: [],
    samples2: [],
    evaluate: null,
    evaluate2: null,
    closedRegions: [],
    selectedRegion: -1,
    valid: false,
    loaded: false,
    width: 0,
    height: 0,
    dpr: 1,
  };
  let functionCtx = null;
  let functionRenderPending = false;

  const FUNCTION_CONSTANTS = Object.freeze({
    pi: Math.PI,
    e: Math.E,
    tau: TAU,
  });
  const FUNCTION_UNARY = Object.freeze({
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    asin: Math.asin,
    acos: Math.acos,
    atan: Math.atan,
    sinh: Math.sinh,
    cosh: Math.cosh,
    tanh: Math.tanh,
    asinh: Math.asinh,
    acosh: Math.acosh,
    atanh: Math.atanh,
    exp: Math.exp,
    log: Math.log,
    ln: Math.log,
    log10: Math.log10,
    log2: Math.log2,
    sqrt: Math.sqrt,
    abs: Math.abs,
    floor: Math.floor,
    ceil: Math.ceil,
    round: Math.round,
    sign: Math.sign,
    trunc: Math.trunc,
    cbrt: Math.cbrt,
    sec: (value) => 1 / Math.cos(value),
    csc: (value) => 1 / Math.sin(value),
    cot: (value) => 1 / Math.tan(value),
  });
  const FUNCTION_BINARY = Object.freeze({
    pow: Math.pow,
    min: Math.min,
    max: Math.max,
    atan2: Math.atan2,
  });
  const SUPERSCRIPT_DIGITS = Object.freeze({
    "⁰": "0",
    "¹": "1",
    "²": "2",
    "³": "3",
    "⁴": "4",
    "⁵": "5",
    "⁶": "6",
    "⁷": "7",
    "⁸": "8",
    "⁹": "9",
  });

  function hasOwn(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  function normalizeFunctionExpression(source) {
    let text = String(source ?? "").trim();
    if (!text) throw new Error(STR.graph.emptyExpression);
    text = text.replace(/^\s*(?:y|f\s*\(\s*x\s*\))\s*=\s*/i, "");
    text = text.replace(/⁻?[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (match) => {
      const negative = match.startsWith("⁻");
      const digits = match
        .replace("⁻", "")
        .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (digit) => SUPERSCRIPT_DIGITS[digit]);
      return `^${negative ? "-" : ""}${digits}`;
    });
    text = text
      .replace(/π/g, "pi")
      .replace(/τ/g, "tau")
      .replace(/[−–—]/g, "-")
      .replace(/[×·]/g, "*")
      .replace(/÷/g, "/")
      .replace(/\*\*/g, "^");
    return text.trim();
  }

  function needsImplicitProduct(previous, next) {
    const previousCanEnd =
      previous.type === "number" ||
      previous.type === ")" ||
      (previous.type === "ident" &&
        !hasOwn(FUNCTION_UNARY, previous.value) &&
        !hasOwn(FUNCTION_BINARY, previous.value));
    if (!previousCanEnd) return false;
    return next.type === "number" || next.type === "(" || next.type === "ident";
  }

  function tokenizeFunctionExpression(text) {
    const tokens = [];
    let index = 0;
    while (index < text.length) {
      const character = text[index];
      if (/\s/.test(character)) {
        index += 1;
        continue;
      }
      if (/[0-9.]/.test(character)) {
        const match = text
          .slice(index)
          .match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/);
        if (!match) throw new Error(STR.graph.badExpression);
        const end = index + match[0].length;
        if (text[end] === ".") throw new Error(STR.graph.badExpression);
        tokens.push({ type: "number", value: Number(match[0]) });
        index = end;
        continue;
      }
      if (/[A-Za-z_]/.test(character)) {
        const match = text.slice(index).match(/^[A-Za-z_][A-Za-z0-9_]*/);
        tokens.push({ type: "ident", value: match[0].toLowerCase() });
        index += match[0].length;
        continue;
      }
      if ("+-*/^(),".includes(character)) {
        tokens.push({ type: character, value: character });
        index += 1;
        continue;
      }
      throw new Error(STR.graph.badExpression);
    }
    if (!tokens.length) throw new Error(STR.graph.emptyExpression);
    const withProducts = [];
    for (const token of tokens) {
      const previous = withProducts[withProducts.length - 1];
      if (previous && needsImplicitProduct(previous, token)) {
        withProducts.push({ type: "*", value: "*" });
      }
      withProducts.push(token);
    }
    return withProducts;
  }

  function compileFunctionNode(node) {
    if (node.type === "number") {
      const value = node.value;
      return () => value;
    }
    if (node.type === "variable") {
      return (x) => x;
    }
    if (node.type === "unary") {
      const operand = compileFunctionNode(node.operand);
      if (node.operator === "+") return operand;
      return (x) => -operand(x);
    }
    if (node.type === "binary") {
      const left = compileFunctionNode(node.left);
      const right = compileFunctionNode(node.right);
      if (node.operator === "+") return (x) => left(x) + right(x);
      if (node.operator === "-") return (x) => left(x) - right(x);
      if (node.operator === "*") return (x) => left(x) * right(x);
      if (node.operator === "/") return (x) => left(x) / right(x);
      if (node.operator === "^") return (x) => Math.pow(left(x), right(x));
      throw new Error(STR.graph.badExpression);
    }
    if (node.type === "call") {
      const args = node.args.map(compileFunctionNode);
      if (hasOwn(FUNCTION_UNARY, node.name)) {
        const fn = FUNCTION_UNARY[node.name];
        return (x) => fn(args[0](x));
      }
      if (hasOwn(FUNCTION_BINARY, node.name)) {
        const fn = FUNCTION_BINARY[node.name];
        return (x) => fn(args[0](x), args[1](x));
      }
    }
    throw new Error(STR.graph.badExpression);
  }

  function compileFunctionExpression(source, options = {}) {
    const allowX = options.allowX !== false;
    const text = normalizeFunctionExpression(source);
    const tokens = tokenizeFunctionExpression(text);
    let position = 0;
    let usesX = false;

    const peek = () => tokens[position] || null;
    const expect = (type) => {
      if (!peek() || peek().type !== type) {
        throw new Error(STR.graph.badExpression);
      }
      position += 1;
    };

    function parseExpression() {
      let node = parseTerm();
      while (peek() && (peek().type === "+" || peek().type === "-")) {
        const operator = tokens[position].type;
        position += 1;
        node = { type: "binary", operator, left: node, right: parseTerm() };
      }
      return node;
    }

    function parseTerm() {
      let node = parseUnary();
      while (true) {
        const token = peek();
        if (!token) break;
        if (token.type === "*" || token.type === "/") {
          position += 1;
          node = {
            type: "binary",
            operator: token.type,
            left: node,
            right: parseUnary(),
          };
          continue;
        }
        if (token.type === "number" || token.type === "(" || token.type === "ident") {
          node = {
            type: "binary",
            operator: "*",
            left: node,
            right: parseUnary(),
          };
          continue;
        }
        break;
      }
      return node;
    }

    function parseUnary() {
      const token = peek();
      if (token && (token.type === "+" || token.type === "-")) {
        position += 1;
        return { type: "unary", operator: token.type, operand: parseUnary() };
      }
      return parsePower();
    }

    function parsePower() {
      let node = parsePrimary();
      if (peek() && peek().type === "^") {
        position += 1;
        node = {
          type: "binary",
          operator: "^",
          left: node,
          right: parseUnary(),
        };
      }
      return node;
    }

    function parsePrimary() {
      const token = peek();
      if (!token) throw new Error(STR.graph.badExpression);
      if (token.type === "number") {
        position += 1;
        return { type: "number", value: token.value };
      }
      if (token.type === "ident") {
        const name = token.value;
        if (name === "x") {
          if (!allowX) throw new Error(STR.graph.rangeX);
          position += 1;
          usesX = true;
          return { type: "variable" };
        }
        if (hasOwn(FUNCTION_CONSTANTS, name)) {
          position += 1;
          return { type: "number", value: FUNCTION_CONSTANTS[name] };
        }
        const unary = hasOwn(FUNCTION_UNARY, name);
        const binary = hasOwn(FUNCTION_BINARY, name);
        if (unary || binary) {
          position += 1;
          if (!peek() || peek().type !== "(") {
            throw new Error(STR.graph.functionNeedsParens);
          }
          position += 1;
          const args = [];
          if (!peek() || peek().type !== ")") {
            while (true) {
              args.push(parseExpression());
              if (peek() && peek().type === ",") {
                position += 1;
                continue;
              }
              break;
            }
          }
          expect(")");
          if (args.length !== (unary ? 1 : 2)) {
            throw new Error(STR.graph.functionArity);
          }
          return { type: "call", name, args };
        }
        throw new Error(STR.graph.unknownSymbol(name));
      }
      if (token.type === "(") {
        position += 1;
        const node = parseExpression();
        expect(")");
        return node;
      }
      throw new Error(STR.graph.badExpression);
    }

    const ast = parseExpression();
    if (position !== tokens.length) {
      throw new Error(STR.graph.badExpression);
    }
    return { evaluate: compileFunctionNode(ast), display: text, usesX };
  }

  function sampleFunctionValues(evaluate, xMin, xMax, count) {
    const samples = [];
    for (let index = 0; index <= count; index += 1) {
      const x = xMin + ((xMax - xMin) * index) / count;
      let y = NaN;
      try {
        y = evaluate(x);
      } catch (error) {
        y = NaN;
      }
      if (Number.isFinite(y) && Math.abs(y) < 1e-300) y = 0;
      samples.push({ x, y: Number.isFinite(y) ? y : NaN });
    }
    return samples;
  }

  function chooseFunctionYRange(samples) {
    const values = [];
    for (const sample of samples) {
      if (Number.isFinite(sample.y)) values.push(sample.y);
    }
    if (!values.length) return null;
    values.sort((a, b) => a - b);
    const at = (fraction) =>
      values[
        clamp(
          Math.floor((values.length - 1) * fraction),
          0,
          values.length - 1
        )
      ];
    let lower = at(0.05);
    let upper = at(0.95);
    const interquartile = at(0.75) - at(0.25);
    if (interquartile > 0) {
      lower = Math.max(values[0], lower - interquartile * 2.5);
      upper = Math.min(values[values.length - 1], upper + interquartile * 2.5);
    }
    if (!(upper > lower)) {
      lower = values[0];
      upper = values[values.length - 1];
    }
    if (!(upper > lower)) {
      const center = Number.isFinite(lower) ? lower : 0;
      const padding = Math.max(1, Math.abs(center) * 0.1);
      lower -= padding;
      upper += padding;
    }
    const padding = (upper - lower) * 0.08;
    lower -= padding;
    upper += padding;
    if (!Number.isFinite(lower) || !Number.isFinite(upper)) return null;
    return { min: lower, max: upper };
  }

  function functionPairAt(evaluateFirst, evaluateSecond, x) {
    try {
      const first = evaluateFirst(x);
      const second = evaluateSecond(x);
      if (!Number.isFinite(first) || !Number.isFinite(second)) return null;
      return { first, second, difference: first - second };
    } catch (error) {
      return null;
    }
  }

  function functionRootTolerance(first, second, ySpan) {
    return Math.max(
      1e-12 * Math.max(1, ySpan),
      Number.EPSILON * 256 * Math.max(1, Math.abs(first), Math.abs(second))
    );
  }

  function bisectFunctionIntersection(
    evaluateFirst,
    evaluateSecond,
    low,
    high,
    lowDifference,
    ySpan
  ) {
    let a = low;
    let b = high;
    let fa = lowDifference;
    for (let step = 0; step < FUNCTION_ROOT_ITERATIONS; step += 1) {
      const middle = (a + b) / 2;
      if (middle === a || middle === b) break;
      const value = functionPairAt(evaluateFirst, evaluateSecond, middle);
      if (!value) return null;
      if (value.difference === 0) {
        a = middle;
        b = middle;
        break;
      }
      if ((fa > 0) === (value.difference > 0)) {
        a = middle;
        fa = value.difference;
      } else {
        b = middle;
      }
    }
    const root = (a + b) / 2;
    const value = functionPairAt(evaluateFirst, evaluateSecond, root);
    if (!value) return null;
    if (
      Math.abs(value.difference) >
      functionRootTolerance(value.first, value.second, ySpan) * 16
    ) {
      return null;
    }
    return root;
  }

  function bisectFiniteFunctionBoundary(
    evaluateFirst,
    evaluateSecond,
    finiteX,
    undefinedX
  ) {
    let inside = finiteX;
    let outside = undefinedX;
    for (let step = 0; step < FUNCTION_ROOT_ITERATIONS; step += 1) {
      const middle = (inside + outside) / 2;
      if (middle === inside || middle === outside) break;
      if (functionPairAt(evaluateFirst, evaluateSecond, middle)) {
        inside = middle;
      } else {
        outside = middle;
      }
    }
    return inside;
  }

  function minimizeFunctionDifference(
    evaluateFirst,
    evaluateSecond,
    low,
    high
  ) {
    const ratio = (Math.sqrt(5) - 1) / 2;
    let a = low;
    let b = high;
    let c = b - ratio * (b - a);
    let d = a + ratio * (b - a);
    let valueC = functionPairAt(evaluateFirst, evaluateSecond, c);
    let valueD = functionPairAt(evaluateFirst, evaluateSecond, d);
    if (!valueC || !valueD) return null;
    let differenceC = Math.abs(valueC.difference);
    let differenceD = Math.abs(valueD.difference);
    for (let step = 0; step < FUNCTION_ROOT_ITERATIONS; step += 1) {
      if (differenceC < differenceD) {
        b = d;
        d = c;
        valueD = valueC;
        differenceD = differenceC;
        c = b - ratio * (b - a);
        valueC = functionPairAt(evaluateFirst, evaluateSecond, c);
        if (!valueC) return null;
        differenceC = Math.abs(valueC.difference);
      } else {
        a = c;
        c = d;
        valueC = valueD;
        differenceC = differenceD;
        d = a + ratio * (b - a);
        valueD = functionPairAt(evaluateFirst, evaluateSecond, d);
        if (!valueD) return null;
        differenceD = Math.abs(valueD.difference);
      }
    }
    const middle = (a + b) / 2;
    const value = functionPairAt(evaluateFirst, evaluateSecond, middle);
    if (!value) return null;
    return { x: middle, value };
  }

  function pointSegmentDistanceSquared(point, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    const px = point.x - a.x;
    const py = point.y - a.y;
    if (lengthSquared <= 1e-30) return px * px + py * py;
    const t = clamp((px * dx + py * dy) / lengthSquared, 0, 1);
    const ox = point.x - (a.x + dx * t);
    const oy = point.y - (a.y + dy * t);
    return ox * ox + oy * oy;
  }

  function closestPointOnSegment(point, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    if (lengthSquared <= 1e-30) return { x: a.x, y: a.y };
    const t = clamp(
      ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared,
      0,
      1
    );
    return { x: a.x + dx * t, y: a.y + dy * t };
  }

  function simplifyFunctionCurve(points, tolerance) {
    if (points.length <= 2) return points.slice();
    const keep = new Uint8Array(points.length);
    keep[0] = 1;
    keep[points.length - 1] = 1;
    const limit = tolerance * tolerance;
    const stack = [[0, points.length - 1]];
    while (stack.length) {
      const [start, end] = stack.pop();
      if (end - start <= 1) continue;
      let farthest = -1;
      let farthestIndex = -1;
      for (let index = start + 1; index < end; index += 1) {
        const distance = pointSegmentDistanceSquared(
          points[index],
          points[start],
          points[end]
        );
        if (distance > farthest) {
          farthest = distance;
          farthestIndex = index;
        }
      }
      if (farthest > limit) {
        keep[farthestIndex] = 1;
        stack.push([start, farthestIndex], [farthestIndex, end]);
      }
    }
    return points.filter((_, index) => keep[index]);
  }

  function functionRegionPolygon(region, maxVertices = MAX_VERTICES) {
    const pointLimit = clamp(
      Math.round(Number(maxVertices) || MAX_VERTICES),
      3,
      MAX_VERTICES
    );
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const point of region.topPoints.concat(region.bottomPoints)) {
      minX = Math.min(minX, point.x);
      maxX = Math.max(maxX, point.x);
      minY = Math.min(minY, point.y);
      maxY = Math.max(maxY, point.y);
    }
    const diagonal = Math.hypot(maxX - minX, maxY - minY);
    if (!(diagonal > 0)) return null;
    let tolerance = Math.max(diagonal / 4096, 1e-12);
    let fallback = null;
    for (let attempt = 0; attempt < 48; attempt += 1) {
      const top = simplifyFunctionCurve(region.topPoints, tolerance);
      const bottom = simplifyFunctionCurve(region.bottomPoints, tolerance);
      if (top.length + bottom.length - 2 <= pointLimit) {
        const candidate = top.slice();
        for (let index = bottom.length - 2; index >= 1; index -= 1) {
          candidate.push(bottom[index]);
        }
        if (candidate.length >= 3) {
          const result = {
            points: candidate.map((point) => ({ x: point.x, y: point.y })),
            area: Math.abs(signedArea(candidate)),
            solverValid: polygonIsValid(candidate),
          };
          if (result.solverValid) return result;
          if (!fallback) fallback = result;
        }
      }
      tolerance *= 1.6;
    }
    return fallback;
  }

  function buildClosedFunctionRegion(
    startX,
    endX,
    evaluateFirst,
    evaluateSecond,
    ySpan,
    continuityLimit
  ) {
    const middle = (startX + endX) / 2;
    const middleValue = functionPairAt(evaluateFirst, evaluateSecond, middle);
    if (!middleValue) return null;
    if (
      Math.abs(middleValue.difference) <=
      functionRootTolerance(middleValue.first, middleValue.second, ySpan)
    ) {
      return null;
    }
    const firstIsTop = middleValue.difference > 0;
    const topPoints = [];
    const bottomPoints = [];
    let previous = null;
    for (let index = 0; index <= FUNCTION_REGION_STEPS; index += 1) {
      const t = index / FUNCTION_REGION_STEPS;
      const x = startX + (endX - startX) * t;
      const value = functionPairAt(evaluateFirst, evaluateSecond, x);
      if (!value) return null;
      if (
        previous &&
        (Math.abs(value.first - previous.first) > continuityLimit ||
          Math.abs(value.second - previous.second) > continuityLimit)
      ) {
        return null;
      }
      if (index > 0 && index < FUNCTION_REGION_STEPS) {
        if ((value.difference > 0) !== firstIsTop) return null;
        if (
          Math.abs(value.difference) <=
          functionRootTolerance(value.first, value.second, ySpan)
        ) {
          return null;
        }
      }
      let top;
      let bottom;
      if (index === 0 || index === FUNCTION_REGION_STEPS) {
        const shared = (value.first + value.second) / 2;
        top = shared;
        bottom = shared;
      } else if (firstIsTop) {
        top = value.first;
        bottom = value.second;
      } else {
        top = value.second;
        bottom = value.first;
      }
      topPoints.push({ x, y: top });
      bottomPoints.push({ x, y: bottom });
      previous = value;
    }
    return {
      xMin: startX,
      xMax: endX,
      topPoints,
      bottomPoints,
      firstIsTop,
    };
  }

  function findClosedFunctionRegions(
    evaluateFirst,
    evaluateSecond,
    samplesFirst,
    samplesSecond,
    xMin,
    xMax,
    yMin,
    yMax
  ) {
    const count = Math.min(samplesFirst.length, samplesSecond.length);
    if (count < 2) return [];
    const xSpan = xMax - xMin;
    const ySpan = yMax - yMin;
    const continuityLimit =
      Math.max(Math.abs(yMin), Math.abs(yMax), ySpan) * 6 + 1e-9;
    const boundaryTolerance =
      Math.sqrt(Number.EPSILON) * 32 * Math.max(1, ySpan);
    const mergeTolerance = Math.max(1e-10, xSpan * 1e-9);
    const roots = [];
    const addRoot = (x) => {
      if (!Number.isFinite(x)) return;
      if (x < xMin - mergeTolerance || x > xMax + mergeTolerance) return;
      const clamped = clamp(x, xMin, xMax);
      const last = roots[roots.length - 1];
      if (last !== undefined && Math.abs(clamped - last) <= mergeTolerance) {
        return;
      }
      roots.push(clamped);
    };

    for (let index = 0; index < count; index += 1) {
      const first = samplesFirst[index];
      const second = samplesSecond[index];
      if (!Number.isFinite(first.y) || !Number.isFinite(second.y)) continue;
      const difference = first.y - second.y;
      const tolerance = functionRootTolerance(first.y, second.y, ySpan);
      if (Math.abs(difference) <= tolerance) addRoot(first.x);
      if (index === count - 1) continue;
      const nextFirst = samplesFirst[index + 1];
      const nextSecond = samplesSecond[index + 1];
      if (!Number.isFinite(nextFirst.y) || !Number.isFinite(nextSecond.y)) {
        continue;
      }
      if (
        Math.abs(nextFirst.y - first.y) > continuityLimit ||
        Math.abs(nextSecond.y - second.y) > continuityLimit
      ) {
        continue;
      }
      const nextDifference = nextFirst.y - nextSecond.y;
      const nextTolerance = functionRootTolerance(
        nextFirst.y,
        nextSecond.y,
        ySpan
      );
      if (
        Math.abs(difference) <= tolerance ||
        Math.abs(nextDifference) <= nextTolerance ||
        (difference > 0) === (nextDifference > 0)
      ) {
        continue;
      }
      const root = bisectFunctionIntersection(
        evaluateFirst,
        evaluateSecond,
        first.x,
        nextFirst.x,
        difference,
        ySpan
      );
      if (root !== null) addRoot(root);
    }

    const sharedFinite = samplesFirst.map((sample, index) => {
      const second = samplesSecond[index];
      return Number.isFinite(sample.y) && Number.isFinite(second.y);
    });
    const addBoundaryRoot = (x) => {
      const value = functionPairAt(evaluateFirst, evaluateSecond, x);
      if (!value) return;
      if (
        Math.max(Math.abs(value.first), Math.abs(value.second)) >
        continuityLimit
      ) {
        return;
      }
      if (Math.abs(value.difference) > boundaryTolerance) return;
      addRoot(x);
    };
    for (let index = 0; index < count; ) {
      if (!sharedFinite[index]) {
        index += 1;
        continue;
      }
      let end = index;
      while (end + 1 < count && sharedFinite[end + 1]) end += 1;
      if (index > 0) {
        addBoundaryRoot(
          bisectFiniteFunctionBoundary(
            evaluateFirst,
            evaluateSecond,
            samplesFirst[index].x,
            samplesFirst[index - 1].x
          )
        );
      }
      if (end < count - 1) {
        addBoundaryRoot(
          bisectFiniteFunctionBoundary(
            evaluateFirst,
            evaluateSecond,
            samplesFirst[end].x,
            samplesFirst[end + 1].x
          )
        );
      }
      index = end + 1;
    }

    for (let index = 1; index < count - 1; index += 1) {
      const previous = samplesFirst[index - 1];
      const current = samplesFirst[index];
      const next = samplesFirst[index + 1];
      const previousSecond = samplesSecond[index - 1];
      const currentSecond = samplesSecond[index];
      const nextSecond = samplesSecond[index + 1];
      if (
        !Number.isFinite(previous.y) ||
        !Number.isFinite(current.y) ||
        !Number.isFinite(next.y) ||
        !Number.isFinite(previousSecond.y) ||
        !Number.isFinite(currentSecond.y) ||
        !Number.isFinite(nextSecond.y)
      ) {
        continue;
      }
      const previousDifference = previous.y - previousSecond.y;
      const currentDifference = current.y - currentSecond.y;
      const nextDifference = next.y - nextSecond.y;
      const previousTolerance = functionRootTolerance(
        previous.y,
        previousSecond.y,
        ySpan
      );
      const currentTolerance = functionRootTolerance(
        current.y,
        currentSecond.y,
        ySpan
      );
      const nextTolerance = functionRootTolerance(
        next.y,
        nextSecond.y,
        ySpan
      );
      if (
        !(
          (previousDifference > 0 && currentDifference > 0) ||
          (previousDifference < 0 && currentDifference < 0)
        ) ||
        !(
          (currentDifference > 0 && nextDifference > 0) ||
          (currentDifference < 0 && nextDifference < 0)
        )
      ) {
        continue;
      }
      if (
        Math.abs(currentDifference) <= currentTolerance ||
        Math.abs(previousDifference) <= previousTolerance ||
        Math.abs(nextDifference) <= nextTolerance
      ) {
        continue;
      }
      if (
        Math.abs(currentDifference) > Math.abs(previousDifference) ||
        Math.abs(currentDifference) > Math.abs(nextDifference)
      ) {
        continue;
      }
      if (
        Math.abs(currentDifference) >= Math.abs(previousDifference) &&
        Math.abs(currentDifference) >= Math.abs(nextDifference)
      ) {
        // A flat plateau has no isolated minimum to refine.
        continue;
      }
      const minimum = minimizeFunctionDifference(
        evaluateFirst,
        evaluateSecond,
        previous.x,
        next.x
      );
      if (!minimum) continue;
      const value = minimum.value;
      if (
        Math.abs(value.difference) >
        functionRootTolerance(value.first, value.second, ySpan) * 16
      ) {
        continue;
      }
      addRoot(minimum.x);
    }

    roots.sort((a, b) => a - b);
    const uniqueRoots = [];
    for (const root of roots) {
      const last = uniqueRoots[uniqueRoots.length - 1];
      if (last === undefined || Math.abs(root - last) > mergeTolerance) {
        uniqueRoots.push(root);
      }
    }

    const regions = [];
    for (let index = 0; index < uniqueRoots.length - 1; index += 1) {
      const startX = uniqueRoots[index];
      const endX = uniqueRoots[index + 1];
      if (!(endX - startX > mergeTolerance)) continue;
      const region = buildClosedFunctionRegion(
        startX,
        endX,
        evaluateFirst,
        evaluateSecond,
        ySpan,
        continuityLimit
      );
      if (!region) continue;
      const polygon = functionRegionPolygon(region);
      if (!polygon) continue;
      region.polygon = polygon.points;
      region.area = polygon.area;
      region.solverValid = polygon.solverValid;
      regions.push(region);
    }
    return regions;
  }

  function hasFiniteFunctionValues(samples) {
    for (const sample of samples) {
      if (Number.isFinite(sample.y)) return true;
    }
    return false;
  }

  let nextObjectId = 1;
  let byId = new Map();

  let view = { w: 0, h: 0, cx: 0, cy: 0, scale: 1, panX: 0, panY: 0 };
  let viewFit = null;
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
      accent: parseColor(cssVar("--accent")),
    };
    buildLut();
    rasterDirty = true;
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

  function simplifiedDegenerateQuad(handles) {
    if (handles.length !== 4 || polygonIsValid(handles)) return null;
    for (let i = 0; i < 4; i += 1) {
      const current = handles[i];
      const previous = handles[(i + 3) % 4];
      const next = handles[(i + 1) % 4];
      const adjacentDuplicate =
        Math.hypot(current.x - previous.x, current.y - previous.y) < 1e-9 ||
        Math.hypot(current.x - next.x, current.y - next.y) < 1e-9;
      const incoming = { x: current.x - previous.x, y: current.y - previous.y };
      const outgoing = { x: next.x - current.x, y: next.y - current.y };
      const collinearReverse =
        Math.abs(incoming.x * outgoing.y - incoming.y * outgoing.x) < 1e-9 &&
        incoming.x * outgoing.x + incoming.y * outgoing.y < 0;
      let onNonAdjacentEdge = false;
      for (let edge = 0; edge < 4; edge += 1) {
        if (edge === i || edge === (i + 3) % 4) continue;
        const a = handles[edge];
        const b = handles[(edge + 1) % 4];
        if (pointOnSegment(a, b, current)) {
          onNonAdjacentEdge = true;
          break;
        }
      }
      if (!adjacentDuplicate && !collinearReverse && !onNonAdjacentEdge) continue;
      const remaining = handles.filter((_, index) => index !== i);
      if (polygonIsValid(remaining)) return remaining;
    }
    return null;
  }

  function simplifiedStraightQuad(handles) {
    if (handles.length !== 4) return null;
    for (let i = 0; i < 4; i += 1) {
      const previous = handles[(i + 3) % 4];
      const current = handles[i];
      const next = handles[(i + 1) % 4];
      const incoming = { x: current.x - previous.x, y: current.y - previous.y };
      const outgoing = { x: next.x - current.x, y: next.y - current.y };
      const cross = incoming.x * outgoing.y - incoming.y * outgoing.x;
      const dot = incoming.x * outgoing.x + incoming.y * outgoing.y;
      if (Math.abs(cross) > 1e-9 || dot <= 0) continue;
      if (!pointOnSegment(previous, next, current)) continue;
      const remaining = handles.filter((_, index) => index !== i);
      if (polygonIsValid(remaining)) return remaining;
    }
    return null;
  }

  const GEOM_EPS = 1e-9;

  function finitePoint(point) {
    return point && Number.isFinite(point.x) && Number.isFinite(point.y);
  }

  function unitVector(x, y) {
    const length = Math.hypot(x, y);
    if (!Number.isFinite(length) || length < GEOM_EPS) return null;
    return { x: x / length, y: y / length };
  }

  function normalizeAngle(angle) {
    const turned = angle % TAU;
    return turned < 0 ? turned + TAU : turned;
  }

  function sweptAngle(a0, a1) {
    return normalizeAngle(a1 - a0);
  }

  function isEdgeRef(ref) {
    return (
      ref &&
      typeof ref === "object" &&
      Number.isFinite(ref.edge) &&
      Number.isFinite(ref.index)
    );
  }

  function addRefDependency(ref, dependencies) {
    if (isEdgeRef(ref)) dependencies.add(ref.edge);
    else if (Number.isFinite(ref)) dependencies.add(ref);
  }

  function isClosedRegionObject(object) {
    return (
      object &&
      (object.type === "polygon" || object.type === "circle" || object.type === "sector")
    );
  }

  function addObject(definition) {
    const object = Object.assign({ id: nextObjectId }, definition);
    nextObjectId += 1;
    state.objects.push(object);
    return object;
  }

  function polygonPointObjects(polygon) {
    if (!polygon || polygon.type !== "polygon" || !Array.isArray(polygon.points)) return null;
    const points = [];
    for (const id of polygon.points) {
      const point = byId.get(id);
      if (!point || point.type !== "point" || !point.valid) return null;
      points.push(point);
    }
    return points.length >= 3 ? points : null;
  }

  function lineFromRef(ref) {
    if (isEdgeRef(ref)) {
      const polygon = byId.get(ref.edge);
      const points = polygonPointObjects(polygon);
      if (!points || ref.index < 0 || ref.index >= points.length) return null;
      const a = points[ref.index];
      const b = points[(ref.index + 1) % points.length];
      const direction = unitVector(b.x - a.x, b.y - a.y);
      if (!direction) return null;
      return {
        px: a.x,
        py: a.y,
        dx: direction.x,
        dy: direction.y,
        a,
        b,
        kind: "edge",
        object: polygon,
        index: ref.index,
      };
    }
    if (!Number.isFinite(ref)) return null;
    const object = byId.get(ref);
    if (!object || object.type !== "line" || !object.valid) return null;
    const direction = unitVector(object.dx, object.dy);
    if (!direction || !Number.isFinite(object.px) || !Number.isFinite(object.py)) return null;
    if (object.kind === "segment") {
      const a = byId.get(object.a);
      const b = byId.get(object.b);
      if (!a || !b || !a.valid || !b.valid) return null;
      return {
        px: a.x,
        py: a.y,
        dx: direction.x,
        dy: direction.y,
        a,
        b,
        kind: "segment",
        object,
      };
    }
    return {
      px: object.px,
      py: object.py,
      dx: direction.x,
      dy: direction.y,
      kind: "line",
      object,
    };
  }

  function circleFromRef(ref) {
    if (!Number.isFinite(ref)) return null;
    const object = byId.get(ref);
    if (
      !object ||
      !object.valid ||
      (object.type !== "circle" && object.type !== "arc" && object.type !== "sector")
    ) {
      return null;
    }
    return object;
  }

  function pathFromRef(ref) {
    const line = lineFromRef(ref);
    if (line) {
      return line.kind === "edge" || line.kind === "segment"
        ? { kind: "edge", px: line.px, py: line.py, dx: line.dx, dy: line.dy, a: line.a, b: line.b }
        : { kind: "line", px: line.px, py: line.py, dx: line.dx, dy: line.dy };
    }
    if (!Number.isFinite(ref)) return null;
    const object = byId.get(ref);
    if (!object || !object.valid) return null;
    if (object.type === "circle") {
      return { kind: "circle", cx: object.cx, cy: object.cy, r: object.r };
    }
    if (object.type === "arc") {
      return {
        kind: "arc",
        cx: object.cx,
        cy: object.cy,
        r: object.r,
        a0: object.a0,
        sweep: object.sweep,
      };
    }
    if (object.type === "sector") {
      return {
        kind: "sector",
        cx: object.cx,
        cy: object.cy,
        r: object.r,
        a0: object.a0,
        sweep: object.sweep,
      };
    }
    return null;
  }

  function pointFromPath(path, parameter) {
    if (!path) return null;
    if (path.kind === "line") {
      return { x: path.px + path.dx * parameter, y: path.py + path.dy * parameter };
    }
    if (path.kind === "edge") {
      const t = clamp(parameter, 0, 1);
      return { x: path.a.x + (path.b.x - path.a.x) * t, y: path.a.y + (path.b.y - path.a.y) * t };
    }
    if (path.kind === "circle") {
      return {
        x: path.cx + Math.cos(parameter) * path.r,
        y: path.cy + Math.sin(parameter) * path.r,
      };
    }
    if (path.kind === "arc" || path.kind === "sector") {
      const angle = path.a0 + path.sweep * clamp(parameter, 0, 1);
      return {
        x: path.cx + Math.cos(angle) * path.r,
        y: path.cy + Math.sin(angle) * path.r,
      };
    }
    return null;
  }

  function pathParameterFromPoint(path, x, y) {
    if (!path) return null;
    if (path.kind === "line") {
      return (x - path.px) * path.dx + (y - path.py) * path.dy;
    }
    if (path.kind === "edge") {
      const ux = path.b.x - path.a.x;
      const uy = path.b.y - path.a.y;
      const length2 = ux * ux + uy * uy;
      if (length2 < GEOM_EPS) return 0;
      return clamp(((x - path.a.x) * ux + (y - path.a.y) * uy) / length2, 0, 1);
    }
    if (path.kind === "circle") {
      return normalizeAngle(Math.atan2(y - path.cy, x - path.cx));
    }
    if (path.kind === "arc" || path.kind === "sector") {
      const angle = normalizeAngle(Math.atan2(y - path.cy, x - path.cx));
      const offset = normalizeAngle(angle - path.a0);
      if (offset <= path.sweep) return clamp(offset / Math.max(path.sweep, GEOM_EPS), 0, 1);
      const gap = TAU - path.sweep;
      return offset - path.sweep < gap - (offset - path.sweep) ? 1 : 0;
    }
    return null;
  }

  function evaluatePoint(object) {
    object.valid = false;
    if (object.kind === "free") {
      object.valid = Number.isFinite(object.x) && Number.isFinite(object.y);
      return;
    }
    if (object.kind === "onObject") {
      const path = pathFromRef(object.ref);
      const point = path && pathParameterFromPoint(path, object.x, object.y) !== null
        ? pointFromPath(path, object.param)
        : null;
      if (!point || !finitePoint(point)) return;
      object.x = point.x;
      object.y = point.y;
      object.valid = true;
      return;
    }
    if (object.kind === "midpoint") {
      if (isEdgeRef(object.ref)) {
        const polygon = byId.get(object.ref.edge);
        const points = polygonPointObjects(polygon);
        if (!points || object.ref.index >= points.length) return;
        const a = points[object.ref.index];
        const b = points[(object.ref.index + 1) % points.length];
        object.x = (a.x + b.x) / 2;
        object.y = (a.y + b.y) / 2;
        object.valid = true;
        return;
      }
      if (Number.isFinite(object.ref)) {
        const segment = byId.get(object.ref);
        if (!segment || segment.type !== "line" || segment.kind !== "segment" || !segment.valid) return;
        const a = byId.get(segment.a);
        const b = byId.get(segment.b);
        if (!a || !b || !a.valid || !b.valid) return;
        object.x = (a.x + b.x) / 2;
        object.y = (a.y + b.y) / 2;
        object.valid = true;
        return;
      }
      const a = byId.get(object.a);
      const b = byId.get(object.b);
      if (!a || !b || !a.valid || !b.valid) return;
      object.x = (a.x + b.x) / 2;
      object.y = (a.y + b.y) / 2;
      object.valid = true;
      return;
    }
    if (object.kind === "center") {
      const circle = circleFromRef(object.ref);
      if (!circle) return;
      object.x = circle.cx;
      object.y = circle.cy;
      object.valid = true;
      return;
    }
    if (object.kind === "regularVertex") {
      const a = byId.get(object.a);
      const b = byId.get(object.b);
      if (!a || !b || !a.valid || !b.valid) return;
      const sides = Math.round(object.sides);
      const index = Math.round(object.index);
      if (sides < 3 || index < 2 || index >= sides) return;
      const turn = TAU / sides;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      let x = a.x + dx;
      let y = a.y + dy;
      for (let step = 1; step < index; step += 1) {
        const cos = Math.cos(step * turn);
        const sin = Math.sin(step * turn);
        x += dx * cos - dy * sin;
        y += dx * sin + dy * cos;
      }
      object.x = x;
      object.y = y;
      object.valid = true;
    }
  }

  function evaluateLine(object) {
    object.valid = false;
    if (object.kind === "two-points" || object.kind === "segment") {
      const a = byId.get(object.a);
      const b = byId.get(object.b);
      if (!a || !b || !a.valid || !b.valid) return;
      const direction = unitVector(b.x - a.x, b.y - a.y);
      if (!direction) return;
      object.px = a.x;
      object.py = a.y;
      object.dx = direction.x;
      object.dy = direction.y;
      object.valid = true;
      return;
    }
    if (object.kind === "perpendicular" || object.kind === "parallel") {
      const base = lineFromRef(object.base);
      const point = byId.get(object.point);
      if (!base || !point || !point.valid) return;
      const dx = object.kind === "perpendicular" ? -base.dy : base.dx;
      const dy = object.kind === "perpendicular" ? base.dx : base.dy;
      object.px = point.x;
      object.py = point.y;
      object.dx = dx;
      object.dy = dy;
      object.valid = true;
      return;
    }
    if (object.kind === "perp-bisector") {
      let a = null;
      let b = null;
      if (isEdgeRef(object.base)) {
        const polygon = byId.get(object.base.edge);
        const points = polygonPointObjects(polygon);
        if (points && object.base.index < points.length) {
          a = points[object.base.index];
          b = points[(object.base.index + 1) % points.length];
        }
      } else if (Number.isFinite(object.base)) {
        const segment = byId.get(object.base);
        if (segment && segment.type === "line" && segment.kind === "segment" && segment.valid) {
          const candidateA = byId.get(segment.a);
          const candidateB = byId.get(segment.b);
          if (candidateA && candidateB && candidateA.valid && candidateB.valid) {
            a = candidateA;
            b = candidateB;
          }
        }
      } else {
        const candidateA = byId.get(object.a);
        const candidateB = byId.get(object.b);
        if (candidateA && candidateB && candidateA.valid && candidateB.valid) {
          a = candidateA;
          b = candidateB;
        }
      }
      if (!a || !b) return;
      const direction = unitVector(b.x - a.x, b.y - a.y);
      if (!direction) return;
      object.px = (a.x + b.x) / 2;
      object.py = (a.y + b.y) / 2;
      object.dx = -direction.y;
      object.dy = direction.x;
      object.valid = true;
      return;
    }
    if (object.kind === "angle-bisector") {
      const a = byId.get(object.a);
      const vertex = byId.get(object.b);
      const c = byId.get(object.c);
      if (!a || !vertex || !c || !a.valid || !vertex.valid || !c.valid) return;
      const u = unitVector(a.x - vertex.x, a.y - vertex.y);
      const v = unitVector(c.x - vertex.x, c.y - vertex.y);
      if (!u || !v) return;
      const parts = clamp(Math.round(Number(object.parts) || 2), 2, MAX_ANGLE_PARTS);
      const index = clamp(Math.round(Number(object.index) || 1), 1, parts - 1);
      const delta = Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y);
      const angle = (delta * index) / parts;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const direction = unitVector(
        u.x * cos - u.y * sin,
        u.x * sin + u.y * cos
      );
      if (!direction) return;
      object.px = vertex.x;
      object.py = vertex.y;
      object.dx = direction.x;
      object.dy = direction.y;
      object.valid = true;
      return;
    }
    if (object.kind === "bisector-lines") {
      const lineA = lineFromRef(object.lineA);
      const lineB = lineFromRef(object.lineB);
      if (!lineA || !lineB) return;
      const determinant = lineA.dx * lineB.dy - lineA.dy * lineB.dx;
      if (Math.abs(determinant) < 1e-8) return;
      const t =
        ((lineB.px - lineA.px) * lineB.dy - (lineB.py - lineA.py) * lineB.dx) /
        determinant;
      const px = lineA.px + lineA.dx * t;
      const py = lineA.py + lineA.dy * t;
      const sign = object.branch === 1 ? -1 : 1;
      const direction = unitVector(lineA.dx + sign * lineB.dx, lineA.dy + sign * lineB.dy);
      if (!direction) return;
      object.px = px;
      object.py = py;
      object.dx = direction.x;
      object.dy = direction.y;
      object.valid = true;
      return;
    }
    if (object.kind === "tangent") {
      const circle = circleFromRef(object.base);
      const point = byId.get(object.point);
      if (!circle || !point || !point.valid) return;
      const vx = point.x - circle.cx;
      const vy = point.y - circle.cy;
      const d2 = vx * vx + vy * vy;
      const r2 = circle.r * circle.r;
      if (d2 < r2 - 1e-8) return;
      if (Math.abs(d2 - r2) <= 1e-8) {
        if (object.branch === 1) return;
        const direction = unitVector(-vy, vx);
        if (!direction) return;
        object.px = point.x;
        object.py = point.y;
        object.dx = direction.x;
        object.dy = direction.y;
        object.valid = true;
        return;
      }
      const root = Math.sqrt(Math.max(0, d2 - r2));
      const sign = object.branch === 1 ? -1 : 1;
      const tx = (r2 * vx + sign * circle.r * root * vy) / d2;
      const ty = (r2 * vy - sign * circle.r * root * vx) / d2;
      const targetX = circle.cx + tx;
      const targetY = circle.cy + ty;
      const direction = unitVector(targetX - point.x, targetY - point.y);
      if (!direction) return;
      object.px = point.x;
      object.py = point.y;
      object.dx = direction.x;
      object.dy = direction.y;
      object.valid = true;
    }
  }

  function evaluateAllObjects() {
    byId = new Map();
    for (const object of state.objects) byId.set(object.id, object);
    for (const object of state.objects) {
      object.valid = false;
      if (object.type === "point") evaluatePoint(object);
      else if (object.type === "line") evaluateLine(object);
      else if (object.type === "circle") {
        const center = byId.get(object.center);
        const through = byId.get(object.through);
        if (!center || !through || !center.valid || !through.valid) continue;
        const radius = Math.hypot(through.x - center.x, through.y - center.y);
        if (!Number.isFinite(radius) || radius < 1e-6) continue;
        object.cx = center.x;
        object.cy = center.y;
        object.r = radius;
        object.valid = true;
      } else if (object.type === "arc" || object.type === "sector") {
        const center = byId.get(object.center);
        const start = byId.get(object.start);
        const end = byId.get(object.end);
        if (!center || !start || !end || !center.valid || !start.valid || !end.valid) {
          continue;
        }
        const startX = start.x - center.x;
        const startY = start.y - center.y;
        const endX = end.x - center.x;
        const endY = end.y - center.y;
        const radius = Math.hypot(startX, startY);
        if (radius < 1e-6 || Math.hypot(endX, endY) < 1e-6) continue;
        const a0 = Math.atan2(startY, startX);
        const a1 = Math.atan2(endY, endX);
        const sweep = sweptAngle(a0, a1);
        if (sweep < 1e-6) continue;
        object.cx = center.x;
        object.cy = center.y;
        object.r = radius;
        object.a0 = a0;
        object.sweep = sweep;
        object.valid = true;
      } else if (object.type === "polygon") {
        object.valid = polygonPointObjects(object) !== null;
      }
    }
  }

  function objectDependencies(object) {
    const dependencies = new Set();
    if (object.type === "point") {
      if (object.kind === "onObject" || object.kind === "center") {
        addRefDependency(object.ref, dependencies);
      } else if (object.kind === "midpoint") {
        if (isEdgeRef(object.ref) || Number.isFinite(object.ref)) {
          addRefDependency(object.ref, dependencies);
        } else {
          if (Number.isFinite(object.a)) dependencies.add(object.a);
          if (Number.isFinite(object.b)) dependencies.add(object.b);
        }
      } else if (object.kind === "regularVertex") {
        if (Number.isFinite(object.a)) dependencies.add(object.a);
        if (Number.isFinite(object.b)) dependencies.add(object.b);
      }
    } else if (object.type === "line") {
      addRefDependency(object.base, dependencies);
      if (Number.isFinite(object.point)) dependencies.add(object.point);
      if (Number.isFinite(object.a)) dependencies.add(object.a);
      if (Number.isFinite(object.b)) dependencies.add(object.b);
      if (Number.isFinite(object.c)) dependencies.add(object.c);
      addRefDependency(object.lineA, dependencies);
      addRefDependency(object.lineB, dependencies);
    } else if (object.type === "circle") {
      dependencies.add(object.center);
      dependencies.add(object.through);
    } else if (object.type === "arc" || object.type === "sector") {
      dependencies.add(object.center);
      dependencies.add(object.start);
      dependencies.add(object.end);
    } else if (object.type === "polygon") {
      for (const id of object.points) dependencies.add(id);
    }
    return dependencies;
  }

  function dependentClosure(rootIds) {
    const doomed = new Set();
    const queue = rootIds.filter((id) => Number.isFinite(id));
    while (queue.length) {
      const id = queue.pop();
      if (doomed.has(id)) continue;
      doomed.add(id);
      for (const object of state.objects) {
        if (doomed.has(object.id)) continue;
        if (objectDependencies(object).has(id)) queue.push(object.id);
      }
    }
    return doomed;
  }

  function activeRegionObject() {
    return state.activeRegionId === null ? null : byId.get(state.activeRegionId) || null;
  }

  function chooseActiveRegionFallback() {
    if (state.activeRegionId !== null) {
      const current = byId.get(state.activeRegionId);
      if (isClosedRegionObject(current) && current.valid && regionBoundary(current)) return;
    }
    let fallback = null;
    for (const object of state.objects) {
      if (isClosedRegionObject(object) && object.valid && regionBoundary(object)) fallback = object;
    }
    state.activeRegionId = fallback ? fallback.id : null;
  }

  function circularSegments(radius) {
    return clamp(Math.round((TAU * radius) / 0.08), 12, 64);
  }

  function sectorSegments(radius, sweep) {
    return clamp(Math.round((sweep * radius) / 0.08), 6, 62);
  }

  function regionBoundary(object) {
    if (!object || !object.valid) return null;
    if (object.type === "polygon") {
      const points = polygonPointObjects(object);
      if (!points) return null;
      let boundary = points.map((point) => ({ x: point.x, y: point.y }));
      if (polygonIsValid(boundary)) {
        return simplifiedStraightQuad(boundary) || boundary;
      }
      const simplified = simplifiedDegenerateQuad(boundary);
      return simplified || null;
    }
    if (object.type === "circle") {
      if (object.r < 1e-6) return null;
      const segments = circularSegments(object.r);
      const boundary = [];
      for (let i = 0; i < segments; i += 1) {
        const angle = (i / segments) * TAU;
        boundary.push({
          x: object.cx + Math.cos(angle) * object.r,
          y: object.cy + Math.sin(angle) * object.r,
        });
      }
      return polygonIsValid(boundary) ? boundary : null;
    }
    if (object.type === "sector") {
      if (object.r < 1e-6 || object.sweep < 1e-6) return null;
      const segments = sectorSegments(object.r, object.sweep);
      const boundary = [{ x: object.cx, y: object.cy }];
      for (let i = 0; i <= segments; i += 1) {
        const angle = object.a0 + object.sweep * (i / segments);
        boundary.push({
          x: object.cx + Math.cos(angle) * object.r,
          y: object.cy + Math.sin(angle) * object.r,
        });
      }
      return polygonIsValid(boundary) ? boundary : null;
    }
    return null;
  }

  function boundaryMatchesHandles(boundary) {
    if (!boundary || boundary.length !== state.handles.length) return false;
    for (let i = 0; i < boundary.length; i += 1) {
      if (
        Math.abs(boundary[i].x - state.handles[i].x) > 1e-9 ||
        Math.abs(boundary[i].y - state.handles[i].y) > 1e-9
      ) {
        return false;
      }
    }
    return true;
  }

  function clearActiveMesh() {
    clearTimeout(state.eigenTimer);
    state.eigenTimer = null;
    state.handles = [];
    state.mesh = null;
    state.meshRegionId = null;
    state.previewing = false;
    invalidateHeat();
    clearSolutionState();
    computeView();
    rasterDirty = true;
    requestRender();
  }

  function installActiveMesh(boundary, options) {
    const solve = Boolean(options && options.solve);
    clearTimeout(state.eigenTimer);
    state.eigenTimer = null;
    if (!boundary) {
      clearActiveMesh();
      return false;
    }
    const prepared = boundary.map((point) => ({ x: point.x, y: point.y }));
    if (signedArea(prepared) < 0) prepared.reverse();
    state.handles = prepared;
    state.subdiv = subdivisionFor(prepared.length);
    state.meshRegionId = state.activeRegionId;
    invalidateHeat();
    clearSolutionState();
    if (!previewGeometry()) {
      clearActiveMesh();
      return false;
    }
    if (solve) {
      state.previewing = false;
      finalizeGeometry();
    } else {
      state.previewing = true;
    }
    return true;
  }

  function syncActiveRegion(options) {
    const solve = !(options && options.preview);
    evaluateAllObjects();
    chooseActiveRegionFallback();
    const object = activeRegionObject();
    if (!object || !isClosedRegionObject(object)) {
      clearActiveMesh();
      return false;
    }
    const boundary = regionBoundary(object);
    if (!boundary) {
      clearActiveMesh();
      return false;
    }
    if (
      !(options && options.force) &&
      state.mesh &&
      state.meshRegionId === state.activeRegionId &&
      boundaryMatchesHandles(boundary)
    ) {
      evaluateAllObjects();
      return false;
    }
    return installActiveMesh(boundary, { solve });
  }

  function sceneSnapshot() {
    return {
      objects: JSON.parse(JSON.stringify(state.objects)),
      activeRegionId: state.activeRegionId,
    };
  }

  function restoreScene(snapshot) {
    state.objects = JSON.parse(JSON.stringify(snapshot.objects));
    state.activeRegionId = snapshot.activeRegionId;
    evaluateAllObjects();
  }

  function pushUndoSnapshot(snapshot) {
    state.undoStack.push(snapshot);
    if (state.undoStack.length > 100) state.undoStack.shift();
    state.redoStack = [];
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

  function radialCenter(points) {
    const kernel = polygonKernel(points);
    if (!kernel) return null;
    // The fan center must move with the region. Using the world origin
    // whenever it happened to be inside made the mesh change under a
    // translation, which could rotate a degenerate eigenmode.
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

  function eigenPairMetrics(mesh, model, u) {
    const ku = new Float64Array(mesh.n);
    const mu = new Float64Array(mesh.n);
    matvec(model.K, u, ku);
    matvec(model.M, u, mu);
    const eigenvalue = dot(u, ku) / Math.max(dot(u, mu), 1e-30);
    let residualSquared = 0;
    for (let i = 0; i < u.length; i += 1) {
      const component = ku[i] - eigenvalue * mu[i];
      residualSquared += component * component;
    }
    return {
      eigenvalue,
      residual:
        Math.sqrt(residualSquared) / Math.max(eigenvalue * norm(mu), 1e-30),
    };
  }

  function orthonormalSecondMode(mesh, model, candidate, primary) {
    // Power iteration seeded in different directions can return the same
    // simple eigenfunction. Project the candidate off the primary mode and
    // retain it only when a genuinely independent direction survives.
    const primaryProduct = matvec(model.M, primary.u);
    const overlap = dot(candidate.u, primaryProduct);
    const orthogonal = new Float64Array(mesh.n);
    for (let i = 0; i < mesh.n; i += 1) {
      orthogonal[i] = candidate.u[i] - overlap * primary.u[i];
    }
    recenterWeighted(orthogonal, model.rowSumM);
    const length = normalizeWeighted(orthogonal, model.M);
    if (length <= INDEPENDENT_EIGEN_MODE_MIN) return null;

    const metrics = eigenPairMetrics(mesh, model, orthogonal);
    const tolerance = Math.max(
      Math.abs(primary.eigenvalue) * DEGENERATE_EIGEN_RELATIVE_TOLERANCE,
      1e-7
    );
    if (
      !(metrics.eigenvalue > 0) ||
      Math.abs(metrics.eigenvalue - primary.eigenvalue) > tolerance ||
      metrics.residual > 5e-3
    ) {
      return null;
    }
    let largest = -Infinity;
    let largestMagnitude = 0;
    for (let i = 0; i < orthogonal.length; i += 1) {
      const value = orthogonal[i];
      if (value > largest) largest = value;
      const magnitude = Math.abs(value);
      if (magnitude > largestMagnitude) largestMagnitude = magnitude;
    }
    if (largest < 0 || (largest === 0 && largestMagnitude > 0)) {
      for (let i = 0; i < orthogonal.length; i += 1) orthogonal[i] *= -1;
    }
    return { u: orthogonal, ...metrics };
  }

  function solveFirstEigen(mesh, model) {
    const xSeed = new Float64Array(mesh.n);
    const ySeed = new Float64Array(mesh.n);
    const generic = new Float64Array(mesh.n);
    const centerX = (mesh.bounds.minX + mesh.bounds.maxX) / 2;
    const centerY = (mesh.bounds.minY + mesh.bounds.maxY) / 2;
    for (let i = 0; i < mesh.n; i += 1) {
      // Centered coordinates keep every seed translation-invariant. The
      // generic seed is only a fallback, but it must not reintroduce a
      // position-dependent choice of orientation.
      const x = mesh.x[i] - centerX;
      const y = mesh.y[i] - centerY;
      xSeed[i] = x;
      ySeed[i] = y;
      generic[i] = Math.sin(2.1 * x + 0.4) + 0.65 * Math.cos(1.6 * y - 0.7) + 0.3 * x * y;
    }

    const seeds = [
      ["x", xSeed],
      ["y", ySeed],
      ["generic", generic],
    ];
    const rectangle = rectangleSideGeometry(mesh);
    if (rectangle) {
      const [first, second] = rectangle.sides;
      let axis;
      if (Math.abs(first.length - second.length) > 1e-6 * Math.max(first.length, second.length)) {
        axis = first.length > second.length ? first : second;
      } else {
        const ax = Math.abs(first.dx / first.length);
        const bx = Math.abs(second.dx / second.length);
        axis = ax >= bx ? first : second;
      }
      const seed = new Float64Array(mesh.n);
      const dx = axis.dx / axis.length;
      const dy = axis.dy / axis.length;
      for (let i = 0; i < mesh.n; i += 1) {
        seed[i] = (mesh.x[i] - centerX) * dx + (mesh.y[i] - centerY) * dy;
      }
      seeds.push(["rect", seed]);
    }

    const candidates = seeds.map(([seed, values]) => ({
      ...eigenvectorsForSeed(mesh, model, values),
      seed,
    }));
    candidates.sort((a, b) => a.eigenvalue - b.eigenvalue);
    // A rectangle's first mode is aligned with its longer side. Seed the
    // power iteration directly in that direction; otherwise roundoff in the
    // nearly degenerate square case chooses a global x/y combination, whose
    // extrema fall at the corners instead of along the edges.
    const rectangleCandidate = candidates.find((candidate) => candidate.seed === "rect");
    let best = null;
    if (
      rectangleCandidate &&
      rectangleCandidate.residual < 5e-3 &&
      rectangleCandidate.eigenvalue > 0
    ) {
      best = rectangleCandidate;
    } else {
      const viable = candidates.filter(
        (candidate) => candidate.residual < 5e-3 && candidate.eigenvalue > 0
      );
      const pool = viable.length ? viable : candidates;
      const lowest = pool[0].eigenvalue;
      const tolerance = Math.max(Math.abs(lowest) * 1e-6, 1e-9);
      // Symmetric regions can have a degenerate first eigenspace. Its
      // different orientations are equally valid, and roundoff alone decides
      // which seed "wins". Prefer the x-seeded member of a numerical tie so
      // translating a region cannot rotate the displayed mode.
      const tied = pool.filter(
        (candidate) => candidate.eigenvalue <= lowest + tolerance
      );
      best =
        tied.find((candidate) => candidate.seed === "x") ||
        tied.find((candidate) => candidate.seed === "y") ||
        tied.find((candidate) => candidate.seed === "generic") ||
        pool[0];
    }
    return {
      u: best.u,
      lambda: best.eigenvalue,
      residual: best.residual,
      iterations: best.iterations,
      seed: best.seed,
      modeIndex: 0,
      modes: (() => {
        const modes = [
          {
            u: best.u,
            eigenvalue: best.eigenvalue,
            residual: best.residual,
            seed: best.seed,
          },
        ];
        const tolerance = Math.max(
          Math.abs(best.eigenvalue) * DEGENERATE_EIGEN_RELATIVE_TOLERANCE,
          1e-7
        );
        for (const candidate of candidates) {
          if (
            candidate === best ||
            candidate.residual > 5e-3 ||
            !(candidate.eigenvalue > 0) ||
            Math.abs(candidate.eigenvalue - best.eigenvalue) > tolerance
          ) {
            continue;
          }
          const second = orthonormalSecondMode(mesh, model, candidate, best);
          if (!second) continue;
          modes.push({
            ...second,
            seed: candidate.seed,
          });
          break;
        }
        return modes;
      })(),
      version: mesh.version,
      candidates: candidates.map((candidate) => ({
        seed: candidate.seed,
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

  function updateExtremeLegend(analysis) {
    const maxEdge = Boolean(analysis && analysis.maxEdge);
    const minEdge = Boolean(analysis && analysis.minEdge);
    const setHidden = (node, hidden) => {
      if (node && node.hidden !== hidden) node.hidden = hidden;
    };
    setHidden(dom.legendMaxPoint, maxEdge);
    setHidden(dom.legendMaxEdge, !maxEdge);
    setHidden(dom.legendMinPoint, minEdge);
    setHidden(dom.legendMinEdge, !minEdge);
  }

  function currentEigenModes() {
    if (
      state.field !== "eigen" ||
      !state.mesh ||
      !state.eigen ||
      state.eigen.version !== state.mesh.version ||
      !state.eigen.u ||
      state.eigen.u.length !== state.mesh.n ||
      !Array.isArray(state.eigen.modes)
    ) {
      return null;
    }
    return state.eigen.modes.length > 1 ? state.eigen.modes : null;
  }

  function updateEigenModeControls() {
    const modes = currentEigenModes();
    if (dom.eigenModes && dom.eigenModes.hidden !== !modes) {
      dom.eigenModes.hidden = !modes;
    }
    if (!dom.eigenModeButtons.length) return;
    const activeIndex =
      state.eigen && Number.isInteger(state.eigen.modeIndex)
        ? state.eigen.modeIndex
        : 0;
    for (const button of dom.eigenModeButtons) {
      const index = Number(button.dataset.eigenMode);
      button.setAttribute(
        "aria-pressed",
        String(Boolean(modes) && index === activeIndex)
      );
      button.disabled = !modes || index >= modes.length;
    }
  }

  function selectEigenMode(index) {
    const modes = currentEigenModes();
    if (!modes || !Number.isInteger(index) || !modes[index]) return;
    if (state.eigen.modeIndex === index) return;
    state.eigen.modeIndex = index;
    const mode = modes[index];
    state.eigen.u = mode.u;
    state.eigen.lambda = mode.eigenvalue;
    state.eigen.residual = mode.residual;
    state.eigen.seed = mode.seed;
    refreshField();
  }

  function markSolving() {
    state.analysis = null;
    updateExtremeLegend(null);
    setText(dom.statLabel, state.field === "eigen" ? "λ₁" : STR.timeLabel);
    setText(dom.statValue, "…");
    setText(dom.maxStatus, "…");
    setText(dom.minStatus, "…");
    dom.maxStatus.removeAttribute("data-kind");
    dom.minStatus.removeAttribute("data-kind");
    setText(dom.verdict, STR.solving);
    updateEigenModeControls();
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
    dom.equation.hidden =
      !state.mesh || Boolean(state.draft && state.draft.order.length);
    if (state.field === "eigen") {
      dom.equation.innerHTML = STR.eqEigen;
    } else {
      dom.equation.innerHTML = STR.eqHeat;
    }
    setText(dom.hint, state.editMessage || toolHint());
  }

  function draftPickCount() {
    return state.draft && Array.isArray(state.draft.order) ? state.draft.order.length : 0;
  }

  function toolHint() {
    const tool = state.tool;
    const draft = state.draft && state.draft.tool === tool ? state.draft : null;
    if (draft) {
      const points = draft.points.length;
      const refs = draft.refs.length;
      if (tool === "segment" && points === 1) return STR.step.segmentSecond;
      if (tool === "line" && points === 1) return STR.step.lineSecond;
      if (tool === "midpoint" && points === 1) return STR.step.midpointSecond;
      if (tool === "perpendicular") {
        if (points === 1 && refs === 0) return STR.step.perpendicularBase;
        if (refs === 1 && points === 0) return STR.step.perpendicularPoint;
      }
      if (tool === "parallel") {
        if (points === 1 && refs === 0) return STR.step.parallelBase;
        if (refs === 1 && points === 0) return STR.step.parallelPoint;
      }
      if (tool === "perp-bisector" && points === 1) {
        return STR.step.perpBisectorSecond;
      }
      if (tool === "angle-bisector") {
        if (draft.mode === "points") {
          if (points === 1) return STR.step.angleVertex;
          if (points === 2) return STR.step.angleThird;
        } else if (draft.mode === "lines" && refs === 1) {
          return STR.step.angleSecondLine;
        }
      }
      if (tool === "tangents") {
        if (points === 1) return STR.step.tangentsCircle;
        if (refs === 1) return STR.step.tangentsPoint;
      }
      if (tool === "polygon" && points > 0) return STR.step.polygonMore(points);
      if (tool === "regular-polygon" && points === 1) return STR.step.regularSecond;
      if (tool === "circle" && points === 1) return STR.step.circlePoint;
      if (tool === "arc") {
        if (points === 1) return STR.step.arcStart;
        if (points === 2) return STR.step.arcEnd;
      }
      if (tool === "sector") {
        if (points === 1) return STR.step.sectorStart;
        if (points === 2) return STR.step.sectorEnd;
      }
    }
    if (state.selection.length) {
      return STR.message.selectionHint(state.selection.length);
    }
    return STR.tool[tool] || "";
  }

  function updateRegionReadout() {
    if (state.mesh) return;
    const object = activeRegionObject();
    let label = STR.objectLabel;
    let value = String(state.objects.length);
    if (object && isClosedRegionObject(object)) {
      if (!object.valid) {
        label = STR.regionLabel;
        value = "—";
      } else if (object.type === "polygon") {
        label = STR.vertexLabel;
        value = String(object.points.length);
      } else if (object.type === "circle") {
        label = STR.radiusLabel;
        value = object.r.toFixed(2);
      } else if (object.type === "sector") {
        label = STR.angleLabel;
        value = `${((object.sweep * 180) / Math.PI).toFixed(1)}°`;
      }
    }
    setText(dom.statLabel, label);
    setText(dom.statValue, value);
    setText(dom.maxStatus, "—");
    setText(dom.minStatus, "—");
    dom.maxStatus.removeAttribute("data-kind");
    dom.minStatus.removeAttribute("data-kind");
    let verdict = state.editMessage || toolHint();
    if (!state.editMessage && object && isClosedRegionObject(object)) {
      if (!object.valid || !regionBoundary(object)) verdict = STR.message.invalidRegion;
      else verdict = STR.message.meshFailed;
    }
    setText(dom.verdict, verdict);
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
    const draft = state.draft;
    const hasMesh = Boolean(state.mesh);
    setPressed(dom.tabs, "data-field", state.field);
    setPressed(dom.signButtons, "data-sign", state.heat.sign);
    setPressed(dom.toolButtons, "data-tool", state.tool);
    if (dom.snap) dom.snap.checked = state.snap;
    if (dom.showIso) dom.showIso.checked = state.showIso;
    if (dom.showNodal) dom.showNodal.checked = state.showNodal;
    if (dom.showCritical) dom.showCritical.checked = state.showCritical;
    for (const tab of dom.tabs) tab.disabled = !hasMesh;
    if (dom.drawTools) {
      dom.drawTools.hidden = !draft || !draft.order.length;
    }
    if (dom.undo) {
      dom.undo.disabled = draftPickCount() === 0 && state.undoStack.length === 0;
    }
    if (dom.redo) {
      dom.redo.disabled = Boolean(draft) || state.redoStack.length === 0;
    }
    if (dom.finishShape) {
      dom.finishShape.hidden = !draft || draft.tool !== "polygon";
      dom.finishShape.disabled =
        !draft || draft.tool !== "polygon" || draft.points.length < 3;
    }
    if (dom.cancelShape) {
      dom.cancelShape.disabled = !draft || !draft.order.length;
    }
    if (dom.sidesRow) dom.sidesRow.hidden = state.tool !== "regular-polygon";
    if (dom.sides && document.activeElement !== dom.sides) {
      dom.sides.value = String(state.regularSides);
    }
    if (dom.regularRadius && document.activeElement !== dom.regularRadius) {
      dom.regularRadius.value = String(state.regularRadius);
    }
    if (dom.anglePartsRow) dom.anglePartsRow.hidden = state.tool !== "angle-bisector";
    if (dom.angleParts && document.activeElement !== dom.angleParts) {
      dom.angleParts.value = String(state.angleParts);
    }
    for (const button of dom.signButtons) button.disabled = !hasMesh;
    if (dom.play) dom.play.disabled = !hasMesh;
    if (dom.restart) dom.restart.disabled = !hasMesh;
    if (dom.heatControls) dom.heatControls.hidden = state.field !== "heat";
    if (dom.legendIso) dom.legendIso.hidden = !state.showIso;
    if (dom.legendCritical) dom.legendCritical.hidden = !state.showCritical;
    if (dom.readout) {
      dom.readout.setAttribute(
        "aria-live",
        draftPickCount() || state.field === "heat" || state.previewing ? "off" : "polite"
      );
    }
    if (!hasMesh) updateRegionReadout();
    updateEquationAndHint();
  }

  function setMode(mode) {
    const button = dom.modeButtons.find((item) => item.dataset.mode === mode);
    if (!button) return;
    const drawing = mode === "drawing";
    const graph = mode === "function";
    if (!drawing) {
      const interaction = state.interaction;
      if (interaction && interaction.pointerId !== undefined) {
        if (dom.overlay.hasPointerCapture?.(interaction.pointerId)) {
          dom.overlay.releasePointerCapture?.(interaction.pointerId);
        }
      }
      state.interaction = null;
      state.pointer = null;
      state.previewing = false;
    }
    state.mode = mode;
    if (dom.workspace) dom.workspace.hidden = !drawing;
    if (dom.functionWorkspace) dom.functionWorkspace.hidden = !graph;
    if (dom.modePlaceholder) dom.modePlaceholder.hidden = drawing || graph;
    for (const section of dom.modeSections) {
      section.classList.toggle(
        "lab-mode-hidden",
        section.dataset.modeOnly !== mode
      );
    }
    for (const item of dom.modeButtons) {
      item.setAttribute("aria-pressed", item.dataset.mode === mode ? "true" : "false");
    }
    if (graph) {
      ensureFunctionGraph();
      return;
    }
    if (!drawing) {
      setText(dom.modePlaceholderTitle, button.textContent.trim());
      setText(dom.modePlaceholderText, STR.modeComing);
      return;
    }
    resizeCanvases();
    computeView();
    rasterDirty = true;
    updateControls();
    updateCursor();
    requestRender();
  }

  function updatePlayLabel() {
    if (!dom.play) return;
    setText(dom.play, state.heat.playing ? STR.pause : STR.play);
  }

  function setPlaying(value) {
    state.heat.playing = Boolean(value);
    updatePlayLabel();
  }

  function boundaryCornerVertices(mesh) {
    const corners = new Set();
    const active = activeRegionObject();
    if (!active || !mesh || !mesh.handleVertices) return corners;
    if (active.type === "polygon") {
      for (const vertex of mesh.handleVertices) corners.add(vertex);
      return corners;
    }
    if (active.type !== "sector") return corners;
    const center = { x: active.cx, y: active.cy };
    const start = {
      x: active.cx + Math.cos(active.a0) * active.r,
      y: active.cy + Math.sin(active.a0) * active.r,
    };
    const end = {
      x: active.cx + Math.cos(active.a0 + active.sweep) * active.r,
      y: active.cy + Math.sin(active.a0 + active.sweep) * active.r,
    };
    for (const vertex of mesh.handleVertices) {
      const x = mesh.x[vertex];
      const y = mesh.y[vertex];
      if (
        Math.hypot(x - center.x, y - center.y) < 1e-7 ||
        Math.hypot(x - start.x, y - start.y) < 1e-7 ||
        Math.hypot(x - end.x, y - end.y) < 1e-7
      ) {
        corners.add(vertex);
      }
    }
    return corners;
  }

  function rectangleSideGeometry(mesh) {
    const active = activeRegionObject();
    if (
      !active ||
      active.type !== "polygon" ||
      !mesh ||
      !mesh.boundary ||
      !mesh.handleVertices
    ) {
      return null;
    }

    const boundary = mesh.boundary;
    const handlePositions = [];
    for (const vertex of mesh.handleVertices) {
      const position = boundary.indexOf(vertex);
      if (position >= 0) handlePositions.push(position);
    }
    if (handlePositions.length < 4) return null;
    handlePositions.sort((a, b) => a - b);

    // A polygon may carry an extra handle in the middle of a straight side.
    // Keep only genuine turns before checking the four corners.
    const cornerPositions = [];
    for (const position of handlePositions) {
      const current = boundary[position];
      const before = boundary[(position - 1 + boundary.length) % boundary.length];
      const after = boundary[(position + 1) % boundary.length];
      const ax = mesh.x[current] - mesh.x[before];
      const ay = mesh.y[current] - mesh.y[before];
      const bx = mesh.x[after] - mesh.x[current];
      const by = mesh.y[after] - mesh.y[current];
      const lengthA = Math.hypot(ax, ay);
      const lengthB = Math.hypot(bx, by);
      if (lengthA < 1e-9 || lengthB < 1e-9) continue;
      if (Math.abs(ax * by - ay * bx) > 1e-6 * lengthA * lengthB) {
        cornerPositions.push(position);
      }
    }
    if (cornerPositions.length !== 4) return null;

    const sides = [];
    for (let i = 0; i < 4; i += 1) {
      const from = cornerPositions[i];
      const to = cornerPositions[(i + 1) % 4];
      const ax = mesh.x[boundary[from]];
      const ay = mesh.y[boundary[from]];
      const bx = mesh.x[boundary[to]];
      const by = mesh.y[boundary[to]];
      const dx = bx - ax;
      const dy = by - ay;
      const length = Math.hypot(dx, dy);
      if (length < 1e-9) return null;
      sides.push({ from, to, dx, dy, length });
    }

    let turnSign = 0;
    for (let i = 0; i < 4; i += 1) {
      const incoming = sides[(i + 3) % 4];
      const outgoing = sides[i];
      const dot = incoming.dx * outgoing.dx + incoming.dy * outgoing.dy;
      if (
        Math.abs(dot) >
        RECTANGLE_GEOMETRY_SINE * incoming.length * outgoing.length
      ) {
        return null;
      }
      const turn = Math.sign(incoming.dx * outgoing.dy - incoming.dy * outgoing.dx);
      if (!turn) return null;
      if (!turnSign) turnSign = turn;
      else if (turn !== turnSign) return null;
    }

    for (let i = 0; i < 2; i += 1) {
      const a = sides[i];
      const b = sides[(i + 2) % 4];
      const cross = a.dx * b.dy - a.dy * b.dx;
      const dot = a.dx * b.dx + a.dy * b.dy;
      if (Math.abs(cross) > RECTANGLE_GEOMETRY_SINE * a.length * b.length) {
        return null;
      }
      if (dot >= 0) return null;
    }

    for (const side of sides) {
      const path = [];
      let position = side.from;
      for (let guard = 0; guard < boundary.length; guard += 1) {
        path.push(boundary[position]);
        if (position === side.to) break;
        position = (position + 1) % boundary.length;
      }
      if (path[path.length - 1] !== boundary[side.to]) return null;
      side.path = path;
    }

    return { cornerPositions, sides };
  }

  function rectanglePlateauEdges(mesh, values, maxValue, minValue, maxIndex, minIndex) {
    const none = { maxEdge: null, minEdge: null };
    const geometry = rectangleSideGeometry(mesh);
    if (!geometry) return none;

    const sides = [];
    for (const side of geometry.sides) {
      let sideMin = Infinity;
      let sideMax = -Infinity;
      let sideSum = 0;
      for (const index of side.path) {
        const value = values[index];
        if (value < sideMin) sideMin = value;
        if (value > sideMax) sideMax = value;
        sideSum += value;
      }
      sides.push({
        path: side.path,
        range: sideMax - sideMin,
        mean: sideSum / side.path.length,
      });
    }

    const span = maxValue - minValue;
    if (!(span > 1e-12)) return none;
    const rangeLimit = RECTANGLE_EDGE_RANGE_RATIO * span;
    const pairAFlat = sides[0].range <= rangeLimit && sides[2].range <= rangeLimit;
    const pairBFlat = sides[1].range <= rangeLimit && sides[3].range <= rangeLimit;
    if (pairAFlat === pairBFlat) return none;
    const plateau = pairAFlat ? [sides[0], sides[2]] : [sides[1], sides[3]];
    plateau.sort((a, b) => b.mean - a.mean);

    // In a pure rectangular mode the two flat sides carry the global maximum
    // and minimum. This also keeps a flat non-extreme edge from being labelled
    // as one when the square's degenerate mode mixes both directions.
    const amplitude = Math.max(Math.abs(maxValue), Math.abs(minValue));
    if (plateau[0].mean < RECTANGLE_EDGE_MEAN_FRACTION * amplitude) return none;
    if (plateau[1].mean > -RECTANGLE_EDGE_MEAN_FRACTION * amplitude) return none;
    if (
      !plateau[0].path.includes(maxIndex) ||
      !plateau[1].path.includes(minIndex)
    ) {
      return none;
    }

    return { maxEdge: plateau[0].path, minEdge: plateau[1].path };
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

    // The rectangle's plateau symmetry belongs to the slow eigenmode, not to
    // an arbitrary transient heat field.
    const extremeEdges =
      state.field === "eigen"
        ? rectanglePlateauEdges(mesh, values, maxValue, minValue, maxIndex, minIndex)
        : { maxEdge: null, minEdge: null };
    const maxEdge = extremeEdges.maxEdge;
    const minEdge = extremeEdges.minEdge;
    const extremeEdgeVertices = new Set();
    if (maxEdge) for (const index of maxEdge) extremeEdgeVertices.add(index);
    if (minEdge) for (const index of minEdge) extremeEdgeVertices.add(index);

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

    // Interior tests assume a full ring of neighbours. On an insulated boundary,
    // however, a non-vertex critical point is exactly a tangential extremum of the
    // boundary trace; its normal derivative already vanishes. Classify such points
    // by comparing them with the interior neighbours. Corners are left out because
    // they do not have a unique boundary tangent.
    const boundary = mesh.boundary;
    // A P1 boundary trace is noisier than the interior sign data.
    const boundaryTolerance = 8e-5;
    if (boundary && boundary.length >= 3) {
      const corners = boundaryCornerVertices(mesh);
      for (let position = 0; position < boundary.length; position += 1) {
        const index = boundary[position];
        if (corners.has(index) || extremeEdgeVertices.has(index)) continue;
        const previous = boundary[(position - 1 + boundary.length) % boundary.length];
        const next = boundary[(position + 1) % boundary.length];
        const before = values[previous] - values[index];
        const after = values[next] - values[index];
        if (
          Math.abs(before) <= boundaryTolerance ||
          Math.abs(after) <= boundaryTolerance ||
          before * after < 0
        ) {
          continue;
        }
        const interiorNeighbors = mesh.neighbors[index].filter(
          (neighbor) => !mesh.isBoundary[neighbor]
        );
        if (!interiorNeighbors.length) continue;
        const localMaximum = interiorNeighbors.every(
          (neighbor) => values[neighbor] < values[index] - boundaryTolerance
        );
        const localMinimum = interiorNeighbors.every(
          (neighbor) => values[neighbor] > values[index] + boundaryTolerance
        );
        if (before < 0) {
          if (localMaximum) maxima.push(index);
          else saddles.push(index);
        } else {
          if (localMinimum) minima.push(index);
          else saddles.push(index);
        }
      }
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
      maxEdge,
      minEdge,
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
      updateExtremeLegend(null);
      updateRegionReadout();
      updateEigenModeControls();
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
      setText(
        dom.statLabel,
        currentEigenModes() ? STR.lambdaRepeated : "λ₁"
      );
      setText(dom.statValue, state.eigen ? state.eigen.lambda.toFixed(3) : "…");
    } else {
      setText(dom.statLabel, STR.timeLabel);
      setText(dom.statValue, state.heat.t.toFixed(2));
    }
    setText(
      dom.maxStatus,
      analysis.maxEdge ? STR.edge : analysis.maxOnBoundary ? STR.boundary : STR.interior
    );
    setText(
      dom.minStatus,
      analysis.minEdge ? STR.edge : analysis.minOnBoundary ? STR.boundary : STR.interior
    );
    dom.maxStatus.dataset.kind = analysis.maxOnBoundary ? "boundary" : "interior";
    dom.minStatus.dataset.kind = analysis.minOnBoundary ? "boundary" : "interior";

    let verdict;
    if (state.field === "heat") {
      verdict = STR.verdictHeat;
    } else if (analysis.maxEdge && analysis.minEdge) {
      verdict = STR.verdictEdges;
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
    updateExtremeLegend(analysis);
    updateEigenModeControls();
  }

  function computeView() {
    const w = dom.stage.clientWidth;
    const h = dom.stage.clientHeight;
    if (!w || !h) return;
    const padX = Math.max(34, Math.min(66, w * 0.11));
    const padY = Math.max(36, Math.min(62, h * 0.12));
    const panX = Number.isFinite(view.panX) ? view.panX : 0;
    const panY = Number.isFinite(view.panY) ? view.panY : 0;
    let scale;
    let fitCenterX = 0;
    let fitCenterY = 0;
    if (
      viewFit &&
      Number.isFinite(viewFit.minX) &&
      Number.isFinite(viewFit.maxX) &&
      Number.isFinite(viewFit.minY) &&
      Number.isFinite(viewFit.maxY) &&
      viewFit.maxX > viewFit.minX &&
      viewFit.maxY > viewFit.minY
    ) {
      const spanX = viewFit.maxX - viewFit.minX;
      const spanY = viewFit.maxY - viewFit.minY;
      scale = Math.min((w - 2 * padX) / spanX, (h - 2 * padY) / spanY);
      scale = Math.max(1e-6, scale);
      fitCenterX = (viewFit.minX + viewFit.maxX) / 2;
      fitCenterY = (viewFit.minY + viewFit.maxY) / 2;
    } else {
      scale = Math.max(
        20,
        Math.min((w - 2 * padX) / 2.9, (h - 2 * padY) / 2.55)
      );
    }
    view = {
      w,
      h,
      cx: w / 2 - fitCenterX * scale + panX,
      cy: h / 2 + fitCenterY * scale + panY,
      scale,
      panX,
      panY,
      fitCenterX,
      fitCenterY,
    };
    syncStageGrid();
  }

  function syncStageGrid() {
    if (!dom.stage) return;
    dom.stage.style.backgroundPosition = `${view.panX || 0}px ${view.panY || 0}px`;
  }

  function applyViewPan() {
    if (!view.w || !view.h) return;
    const centerX = Number.isFinite(view.fitCenterX) ? view.fitCenterX : 0;
    const centerY = Number.isFinite(view.fitCenterY) ? view.fitCenterY : 0;
    view.cx = view.w / 2 - centerX * view.scale + view.panX;
    view.cy = view.h / 2 + centerY * view.scale + view.panY;
    rasterDirty = true;
    syncStageGrid();
    requestRender();
  }

  function sceneBounds() {
    let found = false;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const include = (x, y) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      found = true;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    };
    const includeCircle = (cx, cy, r) => {
      if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(r)) return;
      include(cx - r, cy - r);
      include(cx + r, cy + r);
    };
    for (const object of state.objects) {
      if (!object.valid) continue;
      if (object.type === "point") {
        include(object.x, object.y);
      } else if (object.type === "line" && object.kind === "segment") {
        const a = byId.get(object.a);
        const b = byId.get(object.b);
        if (a && b) {
          include(a.x, a.y);
          include(b.x, b.y);
        }
      } else if (object.type === "circle") {
        includeCircle(object.cx, object.cy, object.r);
      } else if (object.type === "arc" || object.type === "sector") {
        includeCircle(object.cx, object.cy, object.r);
      } else if (object.type === "polygon") {
        const points = polygonPointObjects(object);
        if (points) for (const point of points) include(point.x, point.y);
      }
    }
    return found ? { minX, maxX, minY, maxY } : null;
  }

  function centerDrawnObjects() {
    const bounds = sceneBounds();
    const centerX = Number.isFinite(view.fitCenterX) ? view.fitCenterX : 0;
    const centerY = Number.isFinite(view.fitCenterY) ? view.fitCenterY : 0;
    if (!bounds) {
      view.panX = 0;
      view.panY = 0;
      applyViewPan();
      return;
    }
    view.panX =
      (centerX - (bounds.minX + bounds.maxX) / 2) * view.scale;
    view.panY =
      ((bounds.minY + bounds.maxY) / 2 - centerY) * view.scale;
    applyViewPan();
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

  function formatFunctionNumber(value) {
    if (!Number.isFinite(value)) return "—";
    if (Math.abs(value) < 1e-12) return "0";
    const absolute = Math.abs(value);
    if (absolute >= 1e4 || absolute < 1e-3) {
      return value.toExponential(2).replace("e+", "e").replace(/-/g, "−");
    }
    return Number(value.toPrecision(4)).toString().replace("-", "−");
  }

  function niceFunctionStep(raw) {
    if (!Number.isFinite(raw) || raw <= 0) return 1;
    const exponent = Math.floor(Math.log10(raw));
    const fraction = raw / 10 ** exponent;
    let nice;
    if (fraction <= 1) nice = 1;
    else if (fraction <= 2) nice = 2;
    else if (fraction <= 2.5) nice = 2.5;
    else if (fraction <= 5) nice = 5;
    else nice = 10;
    return nice * 10 ** exponent;
  }

  function functionTicks(min, max, count) {
    const step = niceFunctionStep((max - min) / Math.max(1, count));
    const start = Math.ceil(min / step - 1e-9) * step;
    const ticks = [];
    const limit = max + step * 1e-7;
    for (let value = start; value <= limit && ticks.length < 100; value += step) {
      ticks.push(Math.abs(value) < step * 1e-9 ? 0 : value);
    }
    return ticks;
  }

  function setFunctionMessage(message, messageState) {
    if (!dom.functionMessage) return;
    const text = message || "";
    if (dom.functionMessage.textContent !== text) {
      dom.functionMessage.textContent = text;
    }
    if (messageState) dom.functionMessage.dataset.state = messageState;
    else delete dom.functionMessage.dataset.state;
  }

  function updateFunctionRegionControls() {
    if (
      !dom.functionRegionTools ||
      !dom.functionRegionSelect ||
      !dom.functionUse
    ) {
      return;
    }
    const regions = functionPlot.closedRegions;
    dom.functionRegionSelect.replaceChildren();
    if (!regions.length) {
      dom.functionRegionTools.hidden = true;
      dom.functionUse.disabled = true;
      dom.functionUse.removeAttribute("title");
      return;
    }
    regions.forEach((region, index) => {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = STR.graph.regionOption(
        index,
        formatFunctionNumber(region.xMin),
        formatFunctionNumber(region.xMax)
      );
      dom.functionRegionSelect.append(option);
    });
    const selected = clamp(functionPlot.selectedRegion, 0, regions.length - 1);
    functionPlot.selectedRegion = selected;
    dom.functionRegionSelect.value = String(selected);
    const region = regions[selected];
    dom.functionRegionTools.hidden = false;
    dom.functionUse.disabled = !region || !region.solverValid;
    dom.functionUse.textContent = STR.graph.useRegion;
    if (dom.functionUse.disabled) {
      dom.functionUse.title = STR.graph.regionUnavailable;
    } else {
      dom.functionUse.removeAttribute("title");
    }
  }

  function polygonBoundsFromPoints(points) {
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
    if (
      !Number.isFinite(minX) ||
      !Number.isFinite(maxX) ||
      !Number.isFinite(minY) ||
      !Number.isFinite(maxY)
    ) {
      return null;
    }
    return { minX, maxX, minY, maxY };
  }

  function functionPointLimitValue() {
    const input = dom.functionPointLimit;
    if (!input) return DEFAULT_FUNCTION_POINT_LIMIT;
    const raw = String(input.value).trim();
    const parsed = raw === "" ? NaN : Number(raw);
    if (!Number.isFinite(parsed)) {
      input.value = String(DEFAULT_FUNCTION_POINT_LIMIT);
      return DEFAULT_FUNCTION_POINT_LIMIT;
    }
    const limit = clamp(Math.round(parsed), 3, MAX_VERTICES);
    if (String(limit) !== input.value) input.value = String(limit);
    return limit;
  }

  function useFunctionRegion() {
    const regions = functionPlot.closedRegions;
    const region = regions[functionPlot.selectedRegion];
    if (
      !region ||
      !Array.isArray(region.polygon) ||
      !polygonIsValid(region.polygon)
    ) {
      setFunctionMessage(STR.graph.regionUnavailable, "error");
      return false;
    }
    const polygon = functionRegionPolygon(region, functionPointLimitValue());
    if (
      !polygon ||
      !polygon.solverValid ||
      !Array.isArray(polygon.points) ||
      !polygonIsValid(polygon.points)
    ) {
      setFunctionMessage(STR.graph.regionTooFewPoints, "error");
      return false;
    }
    const before = sceneSnapshot();
    const pointIds = polygon.points.map((point) =>
      createPointFromEntry({ x: point.x, y: point.y })
    );
    const addedPolygon = addObject({ type: "polygon", points: pointIds });
    const committed = commitNewObjects(
      before,
      pointIds.concat(addedPolygon.id),
      {
        activeId: addedPolygon.id,
        toolAfter: "move",
        message: STR.graph.regionCommitFailed,
      }
    );
    if (!committed) return false;
    const bounds = polygonBoundsFromPoints(polygon.points);
    if (bounds) {
      viewFit = bounds;
      view.panX = 0;
      view.panY = 0;
    }
    setMode("drawing");
    setFieldMode("eigen");
    showMessage(STR.graph.regionUsed(polygon.points.length));
    return true;
  }

  function updateFunctionAriaLabel() {
    if (!dom.functionCanvas || !functionPlot.valid) return;
    dom.functionCanvas.setAttribute(
      "aria-label",
      STR.graph.aria(
        functionPlot.displayExpression,
        functionPlot.displayExpression2,
        formatFunctionNumber(functionPlot.xMin),
        formatFunctionNumber(functionPlot.xMax),
        functionPlot.closedRegions.length
      )
    );
  }

  function fitCanvasText(ctx, text, maxWidth) {
    if (maxWidth <= 0) return "";
    if (ctx.measureText(text).width <= maxWidth) return text;
    const ellipsis = "…";
    let low = 0;
    let high = text.length;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (ctx.measureText(text.slice(0, middle) + ellipsis).width <= maxWidth) {
        low = middle;
      } else {
        high = middle - 1;
      }
    }
    return low ? text.slice(0, low) + ellipsis : ellipsis;
  }

  function resizeFunctionCanvas() {
    if (!dom.functionCanvas || !dom.functionStage) return false;
    if (!functionCtx) functionCtx = dom.functionCanvas.getContext("2d");
    if (!functionCtx) return false;
    const width = Math.round(dom.functionStage.clientWidth);
    const height = Math.round(dom.functionStage.clientHeight);
    if (width < 2 || height < 2) return false;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pixelWidth = Math.max(2, Math.round(width * dpr));
    const pixelHeight = Math.max(2, Math.round(height * dpr));
    if (dom.functionCanvas.width !== pixelWidth) {
      dom.functionCanvas.width = pixelWidth;
    }
    if (dom.functionCanvas.height !== pixelHeight) {
      dom.functionCanvas.height = pixelHeight;
    }
    functionPlot.width = width;
    functionPlot.height = height;
    functionPlot.dpr = dpr;
    functionCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return true;
  }

  function scheduleFunctionRender() {
    if (functionRenderPending) return;
    functionRenderPending = true;
    requestAnimationFrame(() => {
      functionRenderPending = false;
      if (state.mode === "function") drawFunctionGraph();
    });
  }

  function drawFunctionGraph() {
    if (!functionCtx || !dom.functionCanvas || !dom.functionStage) return;
    if (!resizeFunctionCanvas()) {
      scheduleFunctionRender();
      return;
    }
    const ctx = functionCtx;
    const width = functionPlot.width;
    const height = functionPlot.height;
    const compact = width < 440;
    const margin = {
      left: compact ? 38 : 50,
      right: compact ? 10 : 18,
      top: compact ? 30 : 34,
      bottom: compact ? 25 : 30,
    };
    const plot = {
      x: margin.left,
      y: margin.top,
      w: Math.max(1, width - margin.left - margin.right),
      h: Math.max(1, height - margin.top - margin.bottom),
    };

    ctx.fillStyle = rgba(colors.background, 1);
    ctx.fillRect(0, 0, width, height);

    if (
      !functionPlot.valid ||
      !functionPlot.samples.length ||
      !functionPlot.samples2.length
    ) {
      ctx.fillStyle = rgba(colors.text, 0.55);
      ctx.font = '13px Lato, "Noto Sans SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(STR.graph.placeholder, width / 2, height / 2);
      return;
    }

    const {
      xMin,
      xMax,
      yMin,
      yMax,
      samples,
      samples2,
    } = functionPlot;
    const curveColors = [colors.accent, colors.cold];
    const selectedRegion =
      functionPlot.closedRegions[functionPlot.selectedRegion] || null;
    const toX = (value) => plot.x + ((value - xMin) / (xMax - xMin)) * plot.w;
    const toY = (value) => plot.y + ((yMax - value) / (yMax - yMin)) * plot.h;
    const xTicks = functionTicks(
      xMin,
      xMax,
      clamp(Math.round(plot.w / 92), 3, 8)
    );
    const yTicks = functionTicks(
      yMin,
      yMax,
      clamp(Math.round(plot.h / 72), 3, 7)
    );

    ctx.save();
    ctx.font = '600 12px Lato, "Noto Sans SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const titleY = compact ? 15 : 17;
    ctx.fillStyle = rgba(colors.accent, 0.9);
    roundedRect(ctx, plot.x, titleY - 6, 3, 12, 1.5);
    ctx.fill();
    ctx.fillStyle = rgba(colors.text, 0.82);
    const title = fitCanvasText(
      ctx,
      STR.graph.title(
        functionPlot.displayExpression,
        functionPlot.displayExpression2
      ),
      plot.w - 12
    );
    ctx.fillText(title, plot.x + 9, titleY);

    ctx.save();
    ctx.beginPath();
    ctx.rect(plot.x, plot.y, plot.w, plot.h);
    ctx.clip();
    ctx.lineWidth = 1;
    ctx.strokeStyle = rgba(colors.text, 0.1);
    ctx.beginPath();
    for (const value of xTicks) {
      const screenX = Math.round(toX(value)) + 0.5;
      ctx.moveTo(screenX, plot.y);
      ctx.lineTo(screenX, plot.y + plot.h);
    }
    for (const value of yTicks) {
      const screenY = Math.round(toY(value)) + 0.5;
      ctx.moveTo(plot.x, screenY);
      ctx.lineTo(plot.x + plot.w, screenY);
    }
    ctx.stroke();

    for (const region of functionPlot.closedRegions) {
      ctx.beginPath();
      for (let index = 0; index < region.topPoints.length; index += 1) {
        const point = region.topPoints[index];
        const screenX = toX(point.x);
        const screenY = toY(point.y);
        if (index === 0) ctx.moveTo(screenX, screenY);
        else ctx.lineTo(screenX, screenY);
      }
      for (let index = region.bottomPoints.length - 2; index >= 1; index -= 1) {
        const point = region.bottomPoints[index];
        ctx.lineTo(toX(point.x), toY(point.y));
      }
      ctx.closePath();
      ctx.fillStyle = rgba(
        colors.accent,
        region === selectedRegion ? 0.2 : 0.1
      );
      ctx.fill();
    }

    const xAxisY = yMin <= 0 && yMax >= 0 ? toY(0) : null;
    const yAxisX = xMin <= 0 && xMax >= 0 ? toX(0) : null;
    ctx.strokeStyle = rgba(colors.text, 0.38);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    if (xAxisY !== null) {
      ctx.moveTo(plot.x, xAxisY);
      ctx.lineTo(plot.x + plot.w, xAxisY);
    }
    if (yAxisX !== null) {
      ctx.moveTo(yAxisX, plot.y);
      ctx.lineTo(yAxisX, plot.y + plot.h);
    }
    ctx.stroke();

    const ySpan = yMax - yMin;
    const continuityLimit =
      Math.max(Math.abs(yMin), Math.abs(yMax), ySpan) * 6 + 1e-9;
    const curves = [samples, samples2];
    for (let curveIndex = 0; curveIndex < curves.length; curveIndex += 1) {
      ctx.strokeStyle = rgba(curveColors[curveIndex], 0.96);
      ctx.lineWidth = compact ? 2 : 2.2;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.beginPath();
      let open = false;
      let previous = null;
      for (const sample of curves[curveIndex]) {
        if (
          !Number.isFinite(sample.y) ||
          Math.abs(sample.y) > continuityLimit
        ) {
          open = false;
          previous = null;
          continue;
        }
        const screenX = toX(sample.x);
        const screenY = toY(sample.y);
        if (
          !open ||
          (previous && Math.abs(sample.y - previous.y) > ySpan * 6)
        ) {
          ctx.moveTo(screenX, screenY);
          open = true;
        } else {
          ctx.lineTo(screenX, screenY);
        }
        previous = sample;
      }
      ctx.stroke();
    }
    ctx.restore();

    if (functionPlot.closedRegions.length) {
      const seen = new Set();
      ctx.save();
      for (const region of functionPlot.closedRegions) {
        for (const point of [
          region.topPoints[0],
          region.topPoints[region.topPoints.length - 1],
        ]) {
          const key = `${point.x.toFixed(9)}:${point.y.toFixed(9)}`;
          if (seen.has(key)) continue;
          seen.add(key);
          ctx.beginPath();
          ctx.arc(toX(point.x), toY(point.y), 3, 0, TAU);
          ctx.fillStyle = rgba(colors.background, 1);
          ctx.fill();
          ctx.strokeStyle = rgba(colors.text, 0.7);
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    ctx.strokeStyle = rgba(colors.text, 0.18);
    ctx.lineWidth = 1;
    ctx.strokeRect(
      plot.x + 0.5,
      plot.y + 0.5,
      Math.max(0, plot.w - 1),
      Math.max(0, plot.h - 1)
    );

    ctx.font = '10.5px Lato, "Noto Sans SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = rgba(colors.text, 0.62);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (const value of xTicks) {
      ctx.fillText(
        formatFunctionNumber(value),
        toX(value),
        plot.y + plot.h + 6
      );
    }
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (const value of yTicks) {
      ctx.fillText(
        formatFunctionNumber(value),
        plot.x - 6,
        toY(value)
      );
    }

    ctx.font = 'italic 11px Lato, "Noto Sans SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = rgba(colors.text, 0.62);
    if (xAxisY !== null) {
      ctx.textAlign = "right";
      ctx.textBaseline = "bottom";
      ctx.fillText("x", plot.x + plot.w - 2, xAxisY - 4);
    }
    if (yAxisX !== null) {
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText("y", yAxisX + 5, plot.y + 5);
    }
    ctx.restore();
  }

  function submitFunctionPlot() {
    if (
      !dom.functionExpression ||
      !dom.functionExpression2 ||
      !dom.functionXMin ||
      !dom.functionXMax
    ) {
      return false;
    }
    const expressionInput = dom.functionExpression.value.trim();
    const expression2Input = dom.functionExpression2.value.trim();
    const minInput = dom.functionXMin.value.trim();
    const maxInput = dom.functionXMax.value.trim();
    try {
      if (!expressionInput || !expression2Input) {
        throw new Error(STR.graph.emptyExpressions);
      }
      const compiled = compileFunctionExpression(expressionInput, {
        allowX: true,
      });
      const compiledSecond = compileFunctionExpression(expression2Input, {
        allowX: true,
      });
      const minCompiled = compileFunctionExpression(minInput, {
        allowX: false,
      });
      const maxCompiled = compileFunctionExpression(maxInput, {
        allowX: false,
      });
      const xMin = minCompiled.evaluate(0);
      const xMax = maxCompiled.evaluate(0);
      if (
        !Number.isFinite(xMin) ||
        !Number.isFinite(xMax) ||
        !Number.isFinite(xMax - xMin) ||
        !(xMin < xMax)
      ) {
        throw new Error(STR.graph.rangeInvalid);
      }
      const count = clamp(
        Math.round((functionPlot.width || 760) * 2),
        400,
        1800
      );
      const samples = sampleFunctionValues(compiled.evaluate, xMin, xMax, count);
      const samplesSecond = sampleFunctionValues(
        compiledSecond.evaluate,
        xMin,
        xMax,
        count
      );
      if (
        !hasFiniteFunctionValues(samples) ||
        !hasFiniteFunctionValues(samplesSecond)
      ) {
        throw new Error(STR.graph.noValues);
      }
      const range = chooseFunctionYRange(samples.concat(samplesSecond));
      if (!range) throw new Error(STR.graph.noValues);
      const regions = findClosedFunctionRegions(
        compiled.evaluate,
        compiledSecond.evaluate,
        samples,
        samplesSecond,
        xMin,
        xMax,
        range.min,
        range.max
      );
      functionPlot.expressionText = expressionInput;
      functionPlot.displayExpression = compiled.display;
      functionPlot.expression2Text = expression2Input;
      functionPlot.displayExpression2 = compiledSecond.display;
      functionPlot.xMinText = minInput;
      functionPlot.xMaxText = maxInput;
      functionPlot.xMin = xMin;
      functionPlot.xMax = xMax;
      functionPlot.yMin = range.min;
      functionPlot.yMax = range.max;
      functionPlot.samples = samples;
      functionPlot.samples2 = samplesSecond;
      functionPlot.evaluate = compiled.evaluate;
      functionPlot.evaluate2 = compiledSecond.evaluate;
      functionPlot.closedRegions = regions;
      functionPlot.selectedRegion = -1;
      let bestValidArea = -1;
      let bestAnyArea = -1;
      for (let index = 0; index < regions.length; index += 1) {
        const area = regions[index].area;
        if (area > bestAnyArea) bestAnyArea = area;
        if (
          regions[index].solverValid &&
          area > bestValidArea
        ) {
          bestValidArea = area;
          functionPlot.selectedRegion = index;
        }
      }
      if (functionPlot.selectedRegion < 0 && regions.length) {
        for (let index = 0; index < regions.length; index += 1) {
          if (regions[index].area === bestAnyArea) {
            functionPlot.selectedRegion = index;
            break;
          }
        }
      }
      functionPlot.valid = true;
      functionPlot.loaded = true;
      setFunctionMessage(
        regions.length
          ? STR.graph.regionsFound(regions.length)
          : STR.graph.noClosed
      );
      updateFunctionRegionControls();
      updateFunctionAriaLabel();
      drawFunctionGraph();
      return true;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : STR.graph.badExpression;
      setFunctionMessage(message, "error");
      return false;
    }
  }

  function ensureFunctionGraph() {
    if (!dom.functionCanvas || !dom.functionStage) return;
    if (!functionPlot.loaded) {
      submitFunctionPlot();
      return;
    }
    drawFunctionGraph();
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

  function forEachContourSegment(level, callback) {
    const values = state.fieldData;
    const mesh = state.mesh;
    if (!values || !mesh) return;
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
      const points = [];
      const addPoint = (x, y) => {
        for (let p = 0; p < points.length; p += 1) {
          if (
            Math.abs(points[p][0] - x) < 1e-6 &&
            Math.abs(points[p][1] - y) < 1e-6
          ) {
            return;
          }
        }
        points.push([x, y]);
      };

      const addCrossing = (u, v, from, to) => {
        if (
          !(
            (u > CONTOUR_EPS && v < -CONTOUR_EPS) ||
            (u < -CONTOUR_EPS && v > CONTOUR_EPS)
          )
        ) {
          return;
        }
        const parameter = u / (u - v);
        const x = sx[from] + (sx[to] - sx[from]) * parameter;
        const y = sy[from] + (sy[to] - sy[from]) * parameter;
        addPoint(x, y);
      };

      if (Math.abs(a) <= CONTOUR_EPS) addPoint(sx[i0], sy[i0]);
      if (Math.abs(b) <= CONTOUR_EPS) addPoint(sx[i1], sy[i1]);
      if (Math.abs(c) <= CONTOUR_EPS) addPoint(sx[i2], sy[i2]);
      addCrossing(a, b, i0, i1);
      addCrossing(b, c, i1, i2);
      addCrossing(c, a, i2, i0);
      // Three zero vertices mean the whole triangle is at the contour level
      // (including an all-zero field); that is not a one-dimensional curve.
      if (points.length === 2) {
        callback(points[0][0], points[0][1], points[1][0], points[1][1]);
      }
    }
  }

  function addContourToPath(path, level) {
    forEachContourSegment(level, (x0, y0, x1, y1) => {
      path.moveTo(x0, y0);
      path.lineTo(x1, y1);
    });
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

  function drawExtremeEdge(ctx, edge, color) {
    if (!edge || edge.length < 2) return;
    ctx.save();
    ctx.beginPath();
    edge.forEach((index, position) => {
      const px = overlayScreenX[index];
      const py = overlayScreenY[index];
      if (position === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = rgba(color, 0.18);
    ctx.lineWidth = 12;
    ctx.stroke();
    ctx.strokeStyle = rgba(color, 0.62);
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.restore();
  }

  function drawExtremeEdgeLabel(ctx, edge, label, color, boxes) {
    if (!edge || edge.length < 2) return;
    const first = edge[0];
    const last = edge[edge.length - 1];
    const px = (overlayScreenX[first] + overlayScreenX[last]) / 2;
    const py = (overlayScreenY[first] + overlayScreenY[last]) / 2;
    drawExtremeLabel(ctx, px, py, label, color, boxes);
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
    if (!overlayCtx) return;
    overlayCtx.setTransform(overlayDpr, 0, 0, overlayDpr, 0, 0);
    overlayCtx.clearRect(0, 0, view.w, view.h);
    if (!state.mesh) {
      drawGeometry(overlayCtx);
      drawDraft(overlayCtx);
      drawMoveSnap(overlayCtx);
      drawSelectionMarquee(overlayCtx);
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

    if (state.analysis) {
      drawExtremeEdge(overlayCtx, state.analysis.maxEdge, colors.hot);
      drawExtremeEdge(overlayCtx, state.analysis.minEdge, colors.cold);
    }

    drawGeometry(overlayCtx);

    if (state.showCritical) drawLocalCritical(overlayCtx);

    if (state.analysis) {
      const boxes = [];
      const max = state.analysis.maxIndex;
      const min = state.analysis.minIndex;
      const extremes = [
        [max, STR.maxLabel, colors.hot, state.analysis.maxEdge],
        [min, STR.minLabel, colors.cold, state.analysis.minEdge],
      ];
      for (const [index, label, color, edge] of extremes) {
        if (edge && edge.length >= 2) {
          drawExtremeEdgeLabel(overlayCtx, edge, label, color, boxes);
        } else {
          drawGlobalExtreme(overlayCtx, index, label, color, boxes);
        }
      }
    }
    drawDraft(overlayCtx);
    drawMoveSnap(overlayCtx);
    drawSelectionMarquee(overlayCtx);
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
    if (!mesh) {
      state.mesh = null;
      state.meshRegionId = null;
      state.modelDirty = true;
      state.geometryVersion += 1;
      computeView();
      rasterDirty = true;
      requestRender();
      return false;
    }
    state.mesh = mesh;
    state.meshRegionId = state.activeRegionId;
    state.modelDirty = true;
    state.geometryVersion = state.mesh.version;
    if (state.fieldData && state.fieldData.length !== state.mesh.n) {
      state.fieldData = null;
      state.analysis = null;
      updateExtremeLegend(null);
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
    state.previewing = false;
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
    updateExtremeLegend(null);
  }
  function isSelectedObject(id) {
    return state.selection.includes(id);
  }

  function draftUsesPointId(id) {
    if (!state.draft) return false;
    return state.draft.points.some((entry) => entry.id === id);
  }

  function draftUsesObjectId(id) {
    if (!state.draft) return false;
    return state.draft.refs.some((ref) => !isEdgeRef(ref) && ref === id);
  }

  function draftUsesEdge(edgeId, index) {
    if (!state.draft) return false;
    return state.draft.refs.some(
      (ref) => isEdgeRef(ref) && ref.edge === edgeId && ref.index === index
    );
  }

  function draftEntryPoint(entry) {
    if (entry.id) {
      const point = byId.get(entry.id);
      if (point && point.valid) return { x: point.x, y: point.y };
    }
    return { x: entry.x, y: entry.y };
  }

  function objectStrokeStyle(object) {
    if (isSelectedObject(object.id)) {
      return { color: colors.accent, alpha: 1, width: 2.15 };
    }
    if (draftUsesObjectId(object.id)) {
      return { color: colors.accent, alpha: 0.9, width: 1.6 };
    }
    if (state.activeRegionId === object.id) {
      return { color: colors.boundary, alpha: 0.92, width: 1.5 };
    }
    return {
      color: colors.boundary,
      alpha: object.type === "polygon" ? 0.58 : 0.68,
      width: 1.12,
    };
  }

  function strokeObjectPath(ctx, path, style) {
    ctx.beginPath();
    path();
    ctx.strokeStyle = rgba(style.color, style.alpha);
    ctx.lineWidth = style.width;
    ctx.stroke();
  }

  function polygonPath(ctx, points) {
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
  }

  function circlePath(ctx, object) {
    const center = project(object.cx, object.cy);
    const radius = object.r * view.scale;
    if (!Number.isFinite(center.x) || !Number.isFinite(radius)) return;
    ctx.arc(center.x, center.y, Math.max(0.1, radius), 0, TAU);
  }

  function arcPath(ctx, object, includeCenter) {
    const segments = 72;
    const center = project(object.cx, object.cy);
    if (Number.isFinite(center.x) && includeCenter) ctx.moveTo(center.x, center.y);
    for (let i = 0; i <= segments; i += 1) {
      const angle = object.a0 + object.sweep * (i / segments);
      const point = project(
        object.cx + Math.cos(angle) * object.r,
        object.cy + Math.sin(angle) * object.r
      );
      if (i === 0 && !includeCenter) ctx.moveTo(point.x, point.y);
      else if (i === 0 && includeCenter) ctx.lineTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    }
    if (includeCenter) ctx.closePath();
  }

  function drawClosedObject(ctx, object, style) {
    if (object.type === "polygon") {
      const points = polygonPointObjects(object);
      if (!points) return;
      const screenPoints = points.map((point) => project(point.x, point.y));
      strokeObjectPath(ctx, () => polygonPath(ctx, screenPoints), style);
    } else if (object.type === "circle") {
      strokeObjectPath(ctx, () => circlePath(ctx, object), style);
    } else if (object.type === "sector") {
      strokeObjectPath(ctx, () => arcPath(ctx, object, true), style);
    }
  }

  function drawInfiniteObject(ctx, object, style) {
    if (object.kind === "segment") {
      const a = byId.get(object.a);
      const b = byId.get(object.b);
      if (!a || !b || !a.valid || !b.valid) return;
      const from = project(a.x, a.y);
      const to = project(b.x, b.y);
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.strokeStyle = rgba(style.color, style.alpha);
      ctx.lineWidth = style.width;
      ctx.stroke();
      return;
    }
    const anchor = project(object.px, object.py);
    const direction = project(object.px + object.dx, object.py + object.dy);
    let dx = direction.x - anchor.x;
    let dy = direction.y - anchor.y;
    const length = Math.hypot(dx, dy);
    if (length < 1e-6) return;
    dx /= length;
    dy /= length;
    const reach = 2 * Math.hypot(view.w, view.h) + 40;
    ctx.beginPath();
    ctx.moveTo(anchor.x - dx * reach, anchor.y - dy * reach);
    ctx.lineTo(anchor.x + dx * reach, anchor.y + dy * reach);
    ctx.strokeStyle = rgba(style.color, style.alpha);
    ctx.lineWidth = style.width;
    ctx.stroke();
  }

  function drawArcObject(ctx, object, style) {
    strokeObjectPath(ctx, () => arcPath(ctx, object, false), style);
  }

  function drawPointObject(ctx, object) {
    if (!object.valid) return;
    const screen = project(object.x, object.y);
    const selected = isSelectedObject(object.id);
    const pending = draftUsesPointId(object.id);
    const radius = object.kind === "free" || object.kind === "onObject" ? 3.3 : 2.75;
    ctx.save();
    if (selected || pending) {
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, 8, 0, TAU);
      ctx.fillStyle = rgba(colors.accent, 0.16);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(screen.x, screen.y, radius, 0, TAU);
    ctx.fillStyle = rgba(colors.handleFill);
    ctx.fill();
    ctx.strokeStyle = selected || pending ? rgba(colors.accent) : rgba(colors.handle, 0.95);
    ctx.lineWidth = selected || pending ? 1.55 : 1.05;
    ctx.stroke();
    ctx.restore();
  }

  function drawGeometry(ctx) {
    if (!colors) return;
    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    for (const object of state.objects) {
      if ((object.type === "polygon" || object.type === "circle" || object.type === "sector") && object.valid) {
        drawClosedObject(ctx, object, objectStrokeStyle(object));
      }
    }
    for (const object of state.objects) {
      if (object.type === "line" && object.valid) {
        drawInfiniteObject(ctx, object, objectStrokeStyle(object));
      }
    }
    for (const object of state.objects) {
      if (object.type === "arc" && object.valid) {
        drawArcObject(ctx, object, objectStrokeStyle(object));
      }
    }
    if (state.draft) {
      for (const ref of state.draft.refs) {
        if (!isEdgeRef(ref)) continue;
        const polygon = byId.get(ref.edge);
        const points = polygonPointObjects(polygon);
        if (!points || ref.index >= points.length) continue;
        const a = project(points[ref.index].x, points[ref.index].y);
        const b = project(points[(ref.index + 1) % points.length].x, points[(ref.index + 1) % points.length].y);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = rgba(colors.accent, 0.9);
        ctx.lineWidth = 1.7;
        ctx.stroke();
      }
    }
    for (const object of state.objects) {
      if (object.type === "point") drawPointObject(ctx, object);
    }
    ctx.restore();
  }

  function drawDraftLine(ctx, a, b) {
    const from = project(a.x, a.y);
    const to = project(b.x, b.y);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  }

  function drawDraftInfiniteLine(ctx, x, y, dx, dy) {
    const anchor = project(x, y);
    const direction = project(x + dx, y + dy);
    let ux = direction.x - anchor.x;
    let uy = direction.y - anchor.y;
    const length = Math.hypot(ux, uy);
    if (length < 1e-6) return;
    ux /= length;
    uy /= length;
    const reach = 2 * Math.hypot(view.w, view.h) + 40;
    ctx.beginPath();
    ctx.moveTo(anchor.x - ux * reach, anchor.y - uy * reach);
    ctx.lineTo(anchor.x + ux * reach, anchor.y + uy * reach);
    ctx.stroke();
  }

  function draftMarkerPoints(draft) {
    return draft.points.map((entry) => draftEntryPoint(entry));
  }

  function drawDraft(ctx) {
    const draft = state.draft;
    if (!draft || !colors) return;
    const points = draftMarkerPoints(draft);
    const cursor = draft.cursor || null;
    const rawCursor = draft.rawCursor || cursor;
    const touch = Boolean(state.pointer && state.pointer.touch);
    const closurePadding = touch ? 20 : 14;
    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = rgba(colors.accent, 0.68);
    ctx.lineWidth = 1.25;

    if (cursor && draft.order.length) {
      ctx.save();
      ctx.setLineDash([5, 4]);
      if (draft.tool === "polygon" && points.length) {
        if (points.length > 1) {
          ctx.beginPath();
          points.forEach((point, index) => {
            const screen = project(point.x, point.y);
            if (index === 0) ctx.moveTo(screen.x, screen.y);
            else ctx.lineTo(screen.x, screen.y);
          });
          ctx.stroke();
        }
        const last = points[points.length - 1];
        drawDraftLine(ctx, last, cursor);
        if (points.length >= 3) drawDraftLine(ctx, cursor, points[0]);
      } else if (draft.tool === "regular-polygon" && points.length === 1) {
        const a = points[0];
        const sides = clamp(Math.round(state.regularSides), 3, MAX_VERTICES);
        const vertices = [{ x: a.x, y: a.y }, cursor];
        const turn = TAU / sides;
        const dx = cursor.x - a.x;
        const dy = cursor.y - a.y;
        let x = cursor.x;
        let y = cursor.y;
        for (let k = 2; k < sides; k += 1) {
          const angle = (k - 1) * turn;
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          x += dx * cos - dy * sin;
          y += dx * sin + dy * cos;
          vertices.push({ x, y });
        }
        ctx.beginPath();
        vertices.forEach((point, index) => {
          const screen = project(point.x, point.y);
          if (index === 0) ctx.moveTo(screen.x, screen.y);
          else ctx.lineTo(screen.x, screen.y);
        });
        ctx.closePath();
        ctx.stroke();
      } else if (draft.tool === "circle" && points.length === 1) {
        const center = points[0];
        const radius = Math.hypot(cursor.x - center.x, cursor.y - center.y);
        if (radius > 1e-6) {
          const screen = project(center.x, center.y);
          ctx.beginPath();
          ctx.arc(screen.x, screen.y, radius * view.scale, 0, TAU);
          ctx.stroke();
        }
        drawDraftLine(ctx, center, cursor);
      } else if ((draft.tool === "segment" || draft.tool === "line") && points.length === 1) {
        const a = points[0];
        if (draft.tool === "segment") {
          drawDraftLine(ctx, a, cursor);
        } else {
          const direction = unitVector(cursor.x - a.x, cursor.y - a.y);
          if (direction) drawDraftInfiniteLine(ctx, a.x, a.y, direction.x, direction.y);
        }
      } else if ((draft.tool === "arc" || draft.tool === "sector") && points.length >= 2) {
        const center = points[0];
        const start = points[1];
        const radius = Math.hypot(start.x - center.x, start.y - center.y);
        const a0 = Math.atan2(start.y - center.y, start.x - center.x);
        const a1 = Math.atan2(cursor.y - center.y, cursor.x - center.x);
        const sweep = sweptAngle(a0, a1);
        if (radius > 1e-6 && sweep > 1e-4) {
          ctx.beginPath();
          const centerScreen = project(center.x, center.y);
          if (draft.tool === "sector") ctx.moveTo(centerScreen.x, centerScreen.y);
          const segments = Math.max(16, Math.min(72, Math.round((sweep * radius) / 0.08)));
          for (let i = 0; i <= segments; i += 1) {
            const angle = a0 + sweep * (i / segments);
            const screen = project(
              center.x + Math.cos(angle) * radius,
              center.y + Math.sin(angle) * radius
            );
            if (i === 0 && draft.tool === "arc") ctx.moveTo(screen.x, screen.y);
            else if (i === 0) ctx.lineTo(screen.x, screen.y);
            else ctx.lineTo(screen.x, screen.y);
          }
          if (draft.tool === "sector") ctx.closePath();
          ctx.stroke();
        }
      } else if (draft.tool === "midpoint" && points.length === 1) {
        const first = points[0];
        const mid = { x: (first.x + cursor.x) / 2, y: (first.y + cursor.y) / 2 };
        drawDraftLine(ctx, first, cursor);
        const screen = project(mid.x, mid.y);
        ctx.beginPath();
        ctx.arc(screen.x, screen.y, 4.5, 0, TAU);
        ctx.stroke();
      } else if (draft.tool === "perp-bisector" && points.length === 1) {
        const a = points[0];
        const dx = cursor.x - a.x;
        const dy = cursor.y - a.y;
        const direction = unitVector(dx, dy);
        if (direction) {
          drawDraftInfiniteLine(
            ctx,
            (a.x + cursor.x) / 2,
            (a.y + cursor.y) / 2,
            -direction.y,
            direction.x
          );
        }
      } else if (draft.tool === "perpendicular" || draft.tool === "parallel") {
        if (draft.refs.length === 1) {
          const base = lineFromRef(draft.refs[0]);
          if (base) {
            const direction =
              draft.tool === "perpendicular"
                ? { x: -base.dy, y: base.dx }
                : { x: base.dx, y: base.dy };
            drawDraftInfiniteLine(ctx, cursor.x, cursor.y, direction.x, direction.y);
          }
        }
      } else if (draft.tool === "angle-bisector" && draft.mode === "points" && points.length === 2) {
        const a = points[0];
        const vertex = points[1];
        const u = unitVector(a.x - vertex.x, a.y - vertex.y);
        const v = unitVector(cursor.x - vertex.x, cursor.y - vertex.y);
        if (u && v) {
          const parts = clamp(Math.round(state.angleParts), 2, MAX_ANGLE_PARTS);
          const delta = Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y);
          for (let index = 1; index < parts; index += 1) {
            const angle = (delta * index) / parts;
            const cos = Math.cos(angle);
            const sin = Math.sin(angle);
            const direction = unitVector(
              u.x * cos - u.y * sin,
              u.x * sin + u.y * cos
            );
            if (direction) drawDraftInfiniteLine(ctx, vertex.x, vertex.y, direction.x, direction.y);
          }
        }
      } else if (draft.tool === "tangents" && draft.refs.length === 1) {
        const circle = circleFromRef(draft.refs[0]);
        if (circle) {
          const vx = cursor.x - circle.cx;
          const vy = cursor.y - circle.cy;
          const d2 = vx * vx + vy * vy;
          const r2 = circle.r * circle.r;
          if (d2 > r2 + 1e-8) {
            const root = Math.sqrt(Math.max(0, d2 - r2));
            for (const sign of [1, -1]) {
              const tx = (r2 * vx + sign * circle.r * root * vy) / d2;
              const ty = (r2 * vy - sign * circle.r * root * vx) / d2;
              drawDraftLine(
                ctx,
                cursor,
                { x: circle.cx + tx, y: circle.cy + ty }
              );
            }
          }
        }
      }
      ctx.restore();
    }

    let nearFirst = false;
    if (draft.tool === "polygon" && points.length >= 3 && rawCursor) {
      const first = project(points[0].x, points[0].y);
      const current = project(rawCursor.x, rawCursor.y);
      nearFirst = Math.hypot(first.x - current.x, first.y - current.y) <= closurePadding;
    }
    if (cursor && draft.snap && !nearFirst) {
      const screen = project(cursor.x, cursor.y);
      ctx.save();
      ctx.beginPath();
      if (draft.snap === "completion") {
        ctx.rect(screen.x - 4.5, screen.y - 4.5, 9, 9);
      } else {
        ctx.arc(screen.x, screen.y, 5.5, 0, TAU);
      }
      ctx.fillStyle = rgba(colors.accent, 0.12);
      ctx.fill();
      ctx.strokeStyle = rgba(colors.accent, 0.72);
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }

    for (let i = 0; i < points.length; i += 1) {
      const point = points[i];
      const screen = project(point.x, point.y);
      const first = i === 0;
      ctx.beginPath();
      if (first && draft.tool === "polygon" && points.length >= 3) {
        ctx.arc(screen.x, screen.y, nearFirst ? 9 : 7, 0, TAU);
        ctx.strokeStyle = rgba(nearFirst ? colors.hot : colors.accent, nearFirst ? 0.95 : 0.45);
        ctx.lineWidth = nearFirst ? 1.8 : 1.1;
        ctx.stroke();
        ctx.beginPath();
      }
      ctx.arc(screen.x, screen.y, first ? 4.2 : 3.5, 0, TAU);
      ctx.fillStyle = rgba(colors.handleFill);
      ctx.fill();
      ctx.strokeStyle = rgba(colors.accent, 0.95);
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawMoveSnap(ctx) {
    const target = state.interaction && state.interaction.snapTarget;
    if (!target || !colors) return;
    const center = project(target.x, target.y);
    if (!Number.isFinite(center.x) || !Number.isFinite(center.y)) return;
    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    if (target.snap === "triangle" && target.triangle && target.triangle.length === 3) {
      const triangle = target.triangle.map((point) => project(point.x, point.y));
      ctx.beginPath();
      polygonPath(ctx, triangle);
      ctx.fillStyle = rgba(colors.accent, 0.07);
      ctx.fill();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = rgba(colors.accent, 0.5);
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.setLineDash([]);
      if (target.chord && target.chord.length === 2) {
        const a = project(target.chord[0].x, target.chord[0].y);
        const b = project(target.chord[1].x, target.chord[1].y);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = rgba(colors.accent, 0.95);
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }
    } else if (target.snap === "curve" && target.ref != null) {
      const path = pathFromRef(target.ref);
      if (path) {
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = rgba(colors.accent, 0.9);
        ctx.lineWidth = 2.4;
        if (path.kind === "edge") {
          const a = project(path.a.x, path.a.y);
          const b = project(path.b.x, path.b.y);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        } else if (path.kind === "line") {
          drawDraftInfiniteLine(ctx, path.px, path.py, path.dx, path.dy);
        } else if (path.kind === "circle") {
          const c = project(path.cx, path.cy);
          ctx.beginPath();
          ctx.arc(c.x, c.y, Math.max(0.1, path.r * view.scale), 0, TAU);
          ctx.stroke();
        } else if (path.kind === "arc" || path.kind === "sector") {
          ctx.beginPath();
          arcPath(ctx, path, false);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }
    } else if (target.snap === "completion" && target.guides) {
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = rgba(colors.accent, 0.65);
      ctx.lineWidth = 1.6;
      for (const guide of target.guides) {
        const point = project(guide.x, guide.y);
        ctx.beginPath();
        ctx.moveTo(center.x, center.y);
        ctx.lineTo(point.x, point.y);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    } else if (
      target.snap === "direction" &&
      target.anchor &&
      target.direction
    ) {
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = rgba(colors.accent, 0.8);
      ctx.lineWidth = 1.8;
      drawDraftInfiniteLine(
        ctx,
        target.anchor.x,
        target.anchor.y,
        target.direction.x,
        target.direction.y
      );
      ctx.setLineDash([]);
    }

    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(center.x, center.y, 10, 0, TAU);
    ctx.fillStyle = rgba(colors.accent, 0.12);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(center.x, center.y, 6.5, 0, TAU);
    ctx.strokeStyle = rgba(colors.accent, 0.98);
    ctx.lineWidth = 2;
    ctx.stroke();

    const label = target.label ? STR.snap[target.label] : "";
    if (label) {
      drawExtremeLabel(ctx, center.x, center.y, label, colors.accent, []);
    }
    ctx.restore();
  }

  function clearMessage() {
    state.editMessage = "";
    if (state.messageTimer) {
      clearTimeout(state.messageTimer);
      state.messageTimer = null;
    }
  }

  function drawSelectionMarquee(ctx) {
    if (!state.marquee || !colors) return;
    ctx.save();
    ctx.fillStyle = rgba(colors.accent, 0.08);
    ctx.fillRect(state.marquee.x, state.marquee.y, state.marquee.w, state.marquee.h);
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = rgba(colors.accent, 0.95);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(state.marquee.x, state.marquee.y, state.marquee.w, state.marquee.h);
    ctx.restore();
  }

  function showMessage(message) {
    clearMessage();
    state.editMessage = message || "";
    if (state.editMessage) {
      state.messageTimer = window.setTimeout(() => {
        if (state.editMessage !== message) return;
        state.editMessage = "";
        state.messageTimer = null;
        updateControls();
        requestRender();
      }, 4500);
    }
    updateControls();
    requestRender();
  }

  function currentDraft() {
    return state.draft && state.draft.tool === state.tool ? state.draft : null;
  }

  function makeDraft(mode) {
    if (!state.draft || state.draft.tool !== state.tool) {
      state.draft = {
        tool: state.tool,
        points: [],
        refs: [],
        order: [],
        mode: mode || null,
        cursor: null,
        rawCursor: null,
        snap: null,
      };
    } else if (mode && !state.draft.mode) {
      state.draft.mode = mode;
    }
    return state.draft;
  }

  function draftAddPoint(draft, entry) {
    draft.points.push(entry);
    draft.order.push({ kind: "point", index: draft.points.length - 1 });
  }

  function draftAddRef(draft, ref) {
    draft.refs.push(ref);
    draft.order.push({ kind: "ref", index: draft.refs.length - 1 });
  }

  function removeLastDraftPick() {
    const draft = state.draft;
    if (!draft || !draft.order.length) return;
    const last = draft.order.pop();
    if (last.kind === "point") draft.points.splice(last.index, 1);
    else draft.refs.splice(last.index, 1);
    if (!draft.order.length) {
      state.draft = null;
    } else if (draft.tool === "angle-bisector" && !draft.points.length && !draft.refs.length) {
      draft.mode = null;
    }
    clearMessage();
    updateControls();
    updateCursor();
    requestRender();
  }

  function cancelDraft() {
    if (!state.draft) return;
    state.draft = null;
    clearMessage();
    updateControls();
    updateCursor();
    requestRender();
  }

  function finishDraftChange() {
    state.editMessage = "";
    if (state.draft && state.pointer) {
      updateDraftCursorFromScreen(
        state.pointer.x,
        state.pointer.y,
        state.pointer.touch ? 17 : 10
      );
    }
    updateControls();
    updateCursor();
    requestRender();
  }

  function pickPaddingFor(event) {
    return event && event.pointerType === "touch" ? 17 : 10;
  }

  function screenSegmentDistance(px, py, a, b) {
    const ax = project(a.x, a.y);
    const bx = project(b.x, b.y);
    const dx = bx.x - ax.x;
    const dy = bx.y - ax.y;
    const length2 = dx * dx + dy * dy;
    if (length2 < 1e-9) return Math.hypot(px - ax.x, py - ax.y);
    const t = clamp(((px - ax.x) * dx + (py - ax.y) * dy) / length2, 0, 1);
    return Math.hypot(px - (ax.x + dx * t), py - (ax.y + dy * t));
  }

  function screenLineDistance(px, py, object) {
    if (object.kind === "segment") {
      const a = byId.get(object.a);
      const b = byId.get(object.b);
      if (!a || !b || !a.valid || !b.valid) return Infinity;
      return screenSegmentDistance(px, py, a, b);
    }
    const anchor = project(object.px, object.py);
    const direction = project(object.px + object.dx, object.py + object.dy);
    let dx = direction.x - anchor.x;
    let dy = direction.y - anchor.y;
    const length = Math.hypot(dx, dy);
    if (length < 1e-9) return Infinity;
    dx /= length;
    dy /= length;
    return Math.abs((px - anchor.x) * dy - (py - anchor.y) * dx);
  }

  function findPointAt(sx, sy, padding) {
    let best = null;
    let bestDistance = padding;
    for (const object of state.objects) {
      if (object.type !== "point" || !object.valid) continue;
      const screen = project(object.x, object.y);
      const distance = Math.hypot(screen.x - sx, screen.y - sy);
      if (distance <= bestDistance) {
        best = { object, distance };
        bestDistance = distance;
      }
    }
    return best;
  }

  function findDraggablePointAt(sx, sy, padding) {
    let best = null;
    let bestDistance = padding;
    for (const object of state.objects) {
      if (
        object.type !== "point" ||
        !object.valid ||
        (object.kind !== "free" && object.kind !== "onObject")
      ) {
        continue;
      }
      const screen = project(object.x, object.y);
      const distance = Math.hypot(screen.x - sx, screen.y - sy);
      if (distance <= bestDistance) {
        best = { object, distance };
        bestDistance = distance;
      }
    }
    return best;
  }

  function findLineTargetAt(sx, sy, padding, options) {
    const opts = options || {};
    let best = null;
    let bestDistance = padding;
    if (!opts.edgesOnly) {
      for (const object of state.objects) {
        if (object.type !== "line" || !object.valid) continue;
        if (opts.segmentsOnly && object.kind !== "segment") continue;
        const distance = screenLineDistance(sx, sy, object);
        if (distance <= bestDistance) {
          best = { kind: "line", ref: object.id, object, distance };
          bestDistance = distance;
        }
      }
    }
    if (!opts.linesOnly && !opts.segmentsOnly) {
      for (const object of state.objects) {
        if (object.type !== "polygon" || !object.valid) continue;
        const points = polygonPointObjects(object);
        if (!points) continue;
        for (let i = 0; i < points.length; i += 1) {
          const a = points[i];
          const b = points[(i + 1) % points.length];
          const distance = screenSegmentDistance(sx, sy, a, b);
          if (distance <= bestDistance) {
            best = {
              kind: "edge",
              ref: { edge: object.id, index: i },
              object,
              distance,
            };
            bestDistance = distance;
          }
        }
      }
    }
    return best;
  }

  function findCircleTargetAt(sx, sy, padding, options) {
    const opts = options || {};
    let best = null;
    let bestDistance = padding;
    for (const object of state.objects) {
      if (
        !object.valid ||
        (object.type !== "circle" && object.type !== "arc" && object.type !== "sector")
      ) {
        continue;
      }
      if (opts.circlesOnly && object.type !== "circle") continue;
      if (object.type !== "circle") {
        const world = screenToWorld(sx, sy);
        const angle = Math.atan2(world.y - object.cy, world.x - object.cx);
        const offset = normalizeAngle(angle - object.a0);
        if (offset > object.sweep) continue;
      }
      const center = project(object.cx, object.cy);
      const radius = object.r * view.scale;
      const distance = Math.abs(Math.hypot(sx - center.x, sy - center.y) - radius);
      if (distance <= bestDistance) {
        best = { object, ref: object.id, distance };
        bestDistance = distance;
      }
    }
    return best;
  }

  function findCurveTargetAt(sx, sy, padding) {
    const line = findLineTargetAt(sx, sy, padding);
    const circle = findCircleTargetAt(sx, sy, padding);
    if (!line) return circle ? { ref: circle.ref, distance: circle.distance, kind: "circle" } : null;
    if (!circle) return { ref: line.ref, distance: line.distance, kind: line.kind };
    return line.distance <= circle.distance
      ? { ref: line.ref, distance: line.distance, kind: line.kind }
      : { ref: circle.ref, distance: circle.distance, kind: "circle" };
  }

  function pointInPolygonWorld(object, x, y) {
    const points = polygonPointObjects(object);
    if (!points) return false;
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
      const a = points[i];
      const b = points[j];
      const crosses =
        a.y > y !== b.y > y &&
        x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x;
      if (crosses) inside = !inside;
    }
    return inside;
  }

  function pointInSectorWorld(object, x, y) {
    const dx = x - object.cx;
    const dy = y - object.cy;
    if (Math.hypot(dx, dy) > object.r + 1e-9) return false;
    const angle = normalizeAngle(Math.atan2(dy, dx) - object.a0);
    return angle <= object.sweep + 1e-9;
  }

  function findAnyObjectAt(sx, sy, padding, options) {
    const opts = options || {};
    if (!opts.ignorePoints) {
      const point = findPointAt(sx, sy, padding);
      if (point) return { object: point.object, distance: point.distance };
    }
    const line = findLineTargetAt(sx, sy, padding);
    const circle = findCircleTargetAt(sx, sy, padding);
    let curve = null;
    if (line && circle) {
      curve =
        line.distance <= circle.distance
          ? { object: line.object, distance: line.distance }
          : { object: circle.object, distance: circle.distance };
    } else if (line) {
      curve = { object: line.object, distance: line.distance };
    } else if (circle) {
      curve = { object: circle.object, distance: circle.distance };
    }
    if (curve) return curve;

    const world = screenToWorld(sx, sy);
    for (let i = state.objects.length - 1; i >= 0; i -= 1) {
      const object = state.objects[i];
      if (!isClosedRegionObject(object) || !object.valid) continue;
      if (object.type === "polygon" && pointInPolygonWorld(object, world.x, world.y)) {
        return { object, distance: 0 };
      }
      if (
        object.type === "circle" &&
        Math.hypot(world.x - object.cx, world.y - object.cy) <= object.r
      ) {
        return { object, distance: 0 };
      }
      if (object.type === "sector" && pointInSectorWorld(object, world.x, world.y)) {
        return { object, distance: 0 };
      }
    }
    return null;
  }

  function refsEqual(a, b) {
    if (isEdgeRef(a) || isEdgeRef(b)) {
      return isEdgeRef(a) && isEdgeRef(b) && a.edge === b.edge && a.index === b.index;
    }
    return a === b;
  }

  function snapActiveForTool() {
    return state.snap || !FREEHAND_SNAP_TOOLS.has(state.tool);
  }

  function directionSnapEntry(draft, pointer) {
    if (!state.snap || !draft || !DIRECTION_SNAP_TOOLS.has(draft.tool)) return null;
    const points = draft.points;
    if (!points.length) return null;
    const anchor = draftEntryPoint(points[points.length - 1]);
    const dx = pointer.x - anchor.x;
    const dy = pointer.y - anchor.y;
    const length = Math.hypot(dx, dy);
    if (length < GEOM_EPS) return null;
    const candidates = [
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ];
    if (draft.tool === "polygon" && points.length >= 2) {
      const previous = draftEntryPoint(points[points.length - 2]);
      const direction = unitVector(anchor.x - previous.x, anchor.y - previous.y);
      if (direction) {
        candidates.push(direction, { x: -direction.y, y: direction.x });
      }
    }
    let best = null;
    for (const candidate of candidates) {
      const sine = Math.abs(dx * candidate.y - dy * candidate.x) / length;
      if (sine <= SNAP_ANGLE_SIN && (!best || sine < best.sine)) {
        best = { candidate, sine };
      }
    }
    if (!best) return null;
    const along = dx * best.candidate.x + dy * best.candidate.y;
    return {
      x: anchor.x + best.candidate.x * along,
      y: anchor.y + best.candidate.y * along,
      snap: "direction",
    };
  }

  function rectangleCompletionEntry(draft, sx, sy, padding) {
    if (
      !state.snap ||
      !draft ||
      draft.tool !== "polygon" ||
      draft.points.length !== 3
    ) {
      return null;
    }
    const [p0, p1, p2] = draft.points.map(draftEntryPoint);
    const e1 = { x: p1.x - p0.x, y: p1.y - p0.y };
    const e2 = { x: p2.x - p1.x, y: p2.y - p1.y };
    const length1 = Math.hypot(e1.x, e1.y);
    const length2 = Math.hypot(e2.x, e2.y);
    if (length1 < GEOM_EPS || length2 < GEOM_EPS) return null;
    if (Math.abs(e1.x * e2.x + e1.y * e2.y) / (length1 * length2) > RECTANGLE_ANGLE_COS) {
      return null;
    }
    const target = { x: p0.x + e2.x, y: p0.y + e2.y };
    const screen = project(target.x, target.y);
    if (Math.hypot(sx - screen.x, sy - screen.y) > padding + 6) return null;
    return { x: target.x, y: target.y, snap: "completion" };
  }

  function draftPointEntryFromScreen(sx, sy, padding) {
    if (snapActiveForTool()) {
      const existing = findPointAt(sx, sy, padding);
      if (existing) {
        return {
          id: existing.object.id,
          x: existing.object.x,
          y: existing.object.y,
        };
      }
      const curve = findCurveTargetAt(sx, sy, padding);
      if (curve) {
        const path = pathFromRef(curve.ref);
        if (path) {
          const cursorWorld = screenToWorld(sx, sy);
          const param = pathParameterFromPoint(path, cursorWorld.x, cursorWorld.y);
          const snapped = param === null ? null : pointFromPath(path, param);
          if (snapped) {
            return { x: snapped.x, y: snapped.y, on: curve.ref, param };
          }
        }
      }
    }
    const world = screenToWorld(
      clamp(sx, 0, Math.max(0, view.w)),
      clamp(sy, 0, Math.max(0, view.h))
    );
    const draft = currentDraft();
    const completion = rectangleCompletionEntry(draft, sx, sy, padding);
    if (completion) return completion;
    const directional = directionSnapEntry(draft, world);
    if (directional) return directional;
    return { x: world.x, y: world.y };
  }

  function updateDraftCursorFromScreen(sx, sy, padding) {
    if (!state.draft) return;
    const raw = screenToWorld(
      clamp(sx, 0, Math.max(0, view.w)),
      clamp(sy, 0, Math.max(0, view.h))
    );
    const entry = draftPointEntryFromScreen(sx, sy, padding);
    state.draft.rawCursor = raw;
    state.draft.cursor = { x: entry.x, y: entry.y };
    state.draft.snap = entry.snap || null;
  }

  function draftContainsPoint(draft, entry) {
    for (const existing of draft.points) {
      if (existing.id != null && entry.id != null && existing.id === entry.id) return true;
      const a = draftEntryPoint(existing);
      const b = draftEntryPoint(entry);
      if (Math.hypot(a.x - b.x, a.y - b.y) < 1e-6) return true;
    }
    return false;
  }

  function createPointFromEntry(entry) {
    if (entry.id != null) return entry.id;
    const definition = entry.on
      ? {
          type: "point",
          kind: "onObject",
          ref: entry.on,
          param: entry.param,
          x: entry.x,
          y: entry.y,
        }
      : { type: "point", kind: "free", x: entry.x, y: entry.y };
    return addObject(definition).id;
  }

  function commitNewObjects(before, objectIds, options) {
    const opts = options || {};
    evaluateAllObjects();
    let valid = true;
    for (const id of objectIds) {
      const object = byId.get(id);
      if (!object || !object.valid) {
        valid = false;
        break;
      }
      if (isClosedRegionObject(object) && !regionBoundary(object)) {
        valid = false;
        break;
      }
    }
    if (!valid) {
      restoreScene(before);
      state.previewing = false;
      chooseActiveRegionFallback();
      showMessage(opts.message || STR.message.invalidConstruction);
      updateCursor();
      requestRender();
      return false;
    }
    if (opts.activeId !== undefined) state.activeRegionId = opts.activeId;
    pushUndoSnapshot(before);
    state.selection = [];
    state.marquee = null;
    state.draft = null;
    clearMessage();
    if (opts.toolAfter) state.tool = opts.toolAfter;
    syncActiveRegion({ force: opts.activeId !== undefined });
    updateControls();
    updateCursor();
    requestRender();
    return true;
  }

  function finishPolygonDraft() {
    const draft = currentDraft();
    if (!draft || state.tool !== "polygon") return false;
    if (draft.points.length < 3) {
      showMessage(STR.message.polygonNeedThree);
      return false;
    }
    const coordinates = draft.points.map((entry) => draftEntryPoint(entry));
    if (!polygonIsValid(coordinates)) {
      showMessage(STR.message.polygonInvalid);
      return false;
    }
    const before = sceneSnapshot();
    const pointIds = draft.points.map(createPointFromEntry);
    const polygon = addObject({ type: "polygon", points: pointIds });
    return commitNewObjects(before, pointIds.concat(polygon.id), {
      activeId: polygon.id,
      toolAfter: "move",
      message: STR.message.polygonInvalid,
    });
  }

  function pushRedoSnapshot(snapshot) {
    state.redoStack.push(snapshot);
    if (state.redoStack.length > 100) state.redoStack.shift();
  }

  function undoAction() {
    if (draftPickCount() > 0) {
      removeLastDraftPick();
      return;
    }
    if (!state.undoStack.length) return;
    const current = sceneSnapshot();
    const previous = state.undoStack.pop();
    pushRedoSnapshot(current);
    state.draft = null;
    state.selection = [];
    state.marquee = null;
    clearMessage();
    restoreScene(previous);
    chooseActiveRegionFallback();
    syncActiveRegion({ force: true });
    updateControls();
    updateCursor();
    requestRender();
  }

  function redoAction() {
    if (state.draft || !state.redoStack.length) return;
    const current = sceneSnapshot();
    const next = state.redoStack.pop();
    state.undoStack.push(current);
    if (state.undoStack.length > 100) state.undoStack.shift();
    state.selection = [];
    state.marquee = null;
    clearMessage();
    restoreScene(next);
    chooseActiveRegionFallback();
    syncActiveRegion({ force: true });
    updateControls();
    updateCursor();
    requestRender();
  }

  function setTool(tool) {
    if (!STR.tool[tool]) return;
    if (tool === "delete" && state.selection.length) {
      deleteObjectsByIds(state.selection);
      return;
    }
    if (state.tool === tool) {
      if (state.draft) cancelDraft();
      return;
    }
    state.tool = tool;
    state.draft = null;
    state.selection = [];
    state.marquee = null;
    clearMessage();
    updateControls();
    updateCursor();
    requestRender();
  }

  function deleteObjectById(id) {
    return deleteObjectsByIds([id]);
  }

  function deleteObjectsByIds(ids) {
    const rootIds = (Array.isArray(ids) ? ids : [ids]).filter(
      (id) => Number.isFinite(id) && byId.has(id)
    );
    if (!rootIds.length) return false;
    const before = sceneSnapshot();
    const doomed = dependentClosure(rootIds);
    state.objects = state.objects.filter((object) => !doomed.has(object.id));
    state.selection = state.selection.filter((id) => !doomed.has(id));
    state.draft = null;
    state.marquee = null;
    evaluateAllObjects();
    chooseActiveRegionFallback();
    pushUndoSnapshot(before);
    clearMessage();
    syncActiveRegion();
    updateControls();
    updateCursor();
    requestRender();
    return true;
  }

  function setSelection(ids) {
    const wanted = new Set(ids.filter((id) => Number.isFinite(id) && byId.has(id)));
    state.selection = state.objects
      .filter((object) => wanted.has(object.id) && object.valid)
      .map((object) => object.id);
    const closed = state.objects.filter(
      (object) => wanted.has(object.id) && isClosedRegionObject(object)
    );
    if (closed.length && !closed.some((object) => object.id === state.activeRegionId)) {
      state.activeRegionId = closed[closed.length - 1].id;
      syncActiveRegion({ force: true });
    }
    clearMessage();
    updateControls();
    updateCursor();
    requestRender();
  }

  function toolSelectAt(sx, sy, padding) {
    const hit = findAnyObjectAt(sx, sy, padding);
    setSelection(hit ? [hit.object.id] : []);
  }

  function selectionRectFromPoints(a, b) {
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    return {
      x,
      y,
      w: Math.max(a.x, b.x) - x,
      h: Math.max(a.y, b.y) - y,
    };
  }

  function selectionWorldRect(rect) {
    const first = screenToWorld(rect.x, rect.y);
    const second = screenToWorld(rect.x + rect.w, rect.y + rect.h);
    const padding = MARQUEE_HIT_PADDING / Math.max(view.scale, 1e-6);
    return {
      minX: Math.min(first.x, second.x) - padding,
      maxX: Math.max(first.x, second.x) + padding,
      minY: Math.min(first.y, second.y) - padding,
      maxY: Math.max(first.y, second.y) + padding,
    };
  }

  function worldRectCorners(rect) {
    return [
      { x: rect.minX, y: rect.minY },
      { x: rect.maxX, y: rect.minY },
      { x: rect.maxX, y: rect.maxY },
      { x: rect.minX, y: rect.maxY },
    ];
  }

  function pointInWorldRect(point, rect) {
    return (
      point.x >= rect.minX &&
      point.x <= rect.maxX &&
      point.y >= rect.minY &&
      point.y <= rect.maxY
    );
  }

  function segmentTouchesWorldRect(a, b, rect) {
    if (pointInWorldRect(a, rect) || pointInWorldRect(b, rect)) return true;
    const corners = worldRectCorners(rect);
    for (let i = 0; i < 4; i += 1) {
      if (segmentsIntersect(a, b, corners[i], corners[(i + 1) % 4])) return true;
    }
    return false;
  }

  function polygonTouchesWorldRect(object, rect) {
    const points = polygonPointObjects(object);
    if (!points || points.length < 3) return false;
    if (points.some((point) => pointInWorldRect(point, rect))) return true;
    for (let i = 0; i < points.length; i += 1) {
      if (
        segmentTouchesWorldRect(
          points[i],
          points[(i + 1) % points.length],
          rect
        )
      ) {
        return true;
      }
    }
    return worldRectCorners(rect).some((corner) =>
      pointInPolygonWorld(object, corner.x, corner.y)
    );
  }

  function circleTouchesWorldRect(object, rect) {
    const nearestX = clamp(object.cx, rect.minX, rect.maxX);
    const nearestY = clamp(object.cy, rect.minY, rect.maxY);
    return Math.hypot(object.cx - nearestX, object.cy - nearestY) <= object.r + 1e-9;
  }

  function pointAngleOnArc(object, x, y) {
    const angle = Math.atan2(y - object.cy, x - object.cx);
    return normalizeAngle(angle - object.a0) <= object.sweep + 1e-9;
  }

  function arcTouchesWorldRect(object, rect) {
    if (!(object.r > 1e-9)) return false;
    const startX = object.cx + Math.cos(object.a0) * object.r;
    const startY = object.cy + Math.sin(object.a0) * object.r;
    const endAngle = object.a0 + object.sweep;
    const endX = object.cx + Math.cos(endAngle) * object.r;
    const endY = object.cy + Math.sin(endAngle) * object.r;
    if (
      pointInWorldRect({ x: startX, y: startY }, rect) ||
      pointInWorldRect({ x: endX, y: endY }, rect)
    ) {
      return true;
    }
    const radius2 = object.r * object.r;
    for (const x of [rect.minX, rect.maxX]) {
      const dx = x - object.cx;
      if (Math.abs(dx) > object.r + 1e-9) continue;
      const dy = Math.sqrt(Math.max(0, radius2 - dx * dx));
      for (const y of [object.cy + dy, object.cy - dy]) {
        if (
          y >= rect.minY - 1e-9 &&
          y <= rect.maxY + 1e-9 &&
          pointAngleOnArc(object, x, y)
        ) {
          return true;
        }
      }
    }
    for (const y of [rect.minY, rect.maxY]) {
      const dy = y - object.cy;
      if (Math.abs(dy) > object.r + 1e-9) continue;
      const dx = Math.sqrt(Math.max(0, radius2 - dy * dy));
      for (const x of [object.cx + dx, object.cx - dx]) {
        if (
          x >= rect.minX - 1e-9 &&
          x <= rect.maxX + 1e-9 &&
          pointAngleOnArc(object, x, y)
        ) {
          return true;
        }
      }
    }
    return false;
  }

  function sectorTouchesWorldRect(object, rect) {
    const center = { x: object.cx, y: object.cy };
    if (pointInWorldRect(center, rect)) return true;
    if (
      worldRectCorners(rect).some((corner) =>
        pointInSectorWorld(object, corner.x, corner.y)
      )
    ) {
      return true;
    }
    const start = {
      x: object.cx + Math.cos(object.a0) * object.r,
      y: object.cy + Math.sin(object.a0) * object.r,
    };
    const endAngle = object.a0 + object.sweep;
    const end = {
      x: object.cx + Math.cos(endAngle) * object.r,
      y: object.cy + Math.sin(endAngle) * object.r,
    };
    if (
      segmentTouchesWorldRect(center, start, rect) ||
      segmentTouchesWorldRect(center, end, rect)
    ) {
      return true;
    }
    return arcTouchesWorldRect(object, rect);
  }

  function lineTouchesWorldRect(object, rect) {
    if (!Number.isFinite(object.px) || !Number.isFinite(object.py)) return false;
    if (Math.abs(object.dx) + Math.abs(object.dy) < 1e-12) {
      return false;
    }
    let min = Infinity;
    let max = -Infinity;
    for (const corner of worldRectCorners(rect)) {
      const side =
        object.dx * (corner.y - object.py) - object.dy * (corner.x - object.px);
      min = Math.min(min, side);
      max = Math.max(max, side);
    }
    return min <= 1e-9 && max >= -1e-9;
  }

  function objectTouchesSelection(object, rect) {
    if (!object.valid) return false;
    if (object.type === "point") return pointInWorldRect(object, rect);
    if (object.type === "line") {
      if (object.kind === "segment") {
        const a = byId.get(object.a);
        const b = byId.get(object.b);
        if (!a || !b || !a.valid || !b.valid) return false;
        return segmentTouchesWorldRect(a, b, rect);
      }
      return lineTouchesWorldRect(object, rect);
    }
    if (object.type === "polygon") return polygonTouchesWorldRect(object, rect);
    if (object.type === "circle") return circleTouchesWorldRect(object, rect);
    if (object.type === "arc") return arcTouchesWorldRect(object, rect);
    if (object.type === "sector") return sectorTouchesWorldRect(object, rect);
    return false;
  }

  function objectsTouchedBySelectionRect(rect) {
    const worldRect = selectionWorldRect(rect);
    return state.objects
      .filter((object) => objectTouchesSelection(object, worldRect))
      .map((object) => object.id);
  }

  function toolSelectMarquee(start, end) {
    const rect = selectionRectFromPoints(start, end);
    setSelection(objectsTouchedBySelectionRect(rect));
  }

  function toolDeleteAt(sx, sy, padding) {
    const hit = findAnyObjectAt(sx, sy, padding);
    if (!hit) return;
    deleteObjectById(hit.object.id);
  }

  function toolAddPointAt(sx, sy, padding) {
    if (snapActiveForTool() && findPointAt(sx, sy, padding)) {
      showMessage(STR.message.pointExists);
      return;
    }
    const entry = draftPointEntryFromScreen(sx, sy, padding);
    const before = sceneSnapshot();
    const id = createPointFromEntry(entry);
    commitNewObjects(before, [id], { message: STR.message.invalidConstruction });
  }


  function handleSequenceCommit(result, message) {
    if (result) return true;
    removeLastDraftPick();
    showMessage(message || STR.message.invalidConstruction);
    return false;
  }

  function selectCircleCenter(object) {
    const center = byId.get(object.center);
    if (!center) {
      showMessage(STR.message.invalidConstruction);
      return;
    }
    state.selection = [center.id];
    showMessage(STR.message.centerSelected);
    updateCursor();
    requestRender();
  }

  function toolMidpointAt(sx, sy, padding) {
    const draft = currentDraft();
    if (!draft || !draft.order.length) {
      const pointHit = findPointAt(sx, sy, padding);
      if (pointHit) {
        const next = makeDraft();
        draftAddPoint(next, {
          id: pointHit.object.id,
          x: pointHit.object.x,
          y: pointHit.object.y,
        });
        finishDraftChange();
        return;
      }
      const edge = findLineTargetAt(sx, sy, padding, { edgesOnly: true });
      const segment = findLineTargetAt(sx, sy, padding, { segmentsOnly: true });
      const circle = findCircleTargetAt(sx, sy, padding);
      const line = edge && segment
        ? edge.distance <= segment.distance ? edge : segment
        : edge || segment;
      if (line || circle) {
        if (circle && (!line || circle.distance <= line.distance)) {
          selectCircleCenter(circle.object);
          return;
        }
        const before = sceneSnapshot();
        const midpoint = addObject({
          type: "point",
          kind: "midpoint",
          ...(line.kind === "edge"
            ? { ref: line.ref }
            : { ref: line.object.id }),
        });
        commitNewObjects(before, [midpoint.id], {
          message: STR.message.invalidConstruction,
        });
        return;
      }
      const next = makeDraft();
      draftAddPoint(next, draftPointEntryFromScreen(sx, sy, padding));
      finishDraftChange();
      return;
    }
    if (draft.points.length === 1) {
      const entry = draftPointEntryFromScreen(sx, sy, padding);
      if (draftContainsPoint(draft, entry)) {
        showMessage(STR.message.distinctPoints);
        return;
      }
      draftAddPoint(draft, entry);
      const before = sceneSnapshot();
      const pointIds = draft.points.map(createPointFromEntry);
      const midpoint = addObject({
        type: "point",
        kind: "midpoint",
        a: pointIds[0],
        b: pointIds[1],
      });
      const result = commitNewObjects(before, pointIds.concat(midpoint.id), {
        message: STR.message.invalidConstruction,
      });
      handleSequenceCommit(result, STR.message.invalidConstruction);
    }
  }

  function finishLineWithPoint(draft) {
    const before = sceneSnapshot();
    const pointId = createPointFromEntry(draft.points[0]);
    const line = addObject({
      type: "line",
      kind: state.tool,
      base: draft.refs[0],
      point: pointId,
    });
    const result = commitNewObjects(before, [pointId, line.id], {
      message: STR.message.invalidConstruction,
    });
    handleSequenceCommit(result, STR.message.invalidConstruction);
  }

  function toolParallelPerpendicularAt(sx, sy, padding) {
    const draft = currentDraft();
    if (!draft || !draft.order.length) {
      const pointHit = findPointAt(sx, sy, padding);
      if (pointHit) {
        const next = makeDraft();
        draftAddPoint(next, {
          id: pointHit.object.id,
          x: pointHit.object.x,
          y: pointHit.object.y,
        });
        finishDraftChange();
        return;
      }
      const line = findLineTargetAt(sx, sy, padding);
      if (line) {
        const next = makeDraft();
        draftAddRef(next, line.ref);
        finishDraftChange();
        return;
      }
      const next = makeDraft();
      draftAddPoint(next, draftPointEntryFromScreen(sx, sy, padding));
      finishDraftChange();
      return;
    }
    if (draft.refs.length === 1 && draft.points.length === 0) {
      draftAddPoint(draft, draftPointEntryFromScreen(sx, sy, padding));
      finishDraftChange();
      finishLineWithPoint(draft);
      return;
    }
    if (draft.points.length === 1 && draft.refs.length === 0) {
      const line = findLineTargetAt(sx, sy, padding);
      if (!line) {
        showMessage(STR.message.needLine);
        return;
      }
      draftAddRef(draft, line.ref);
      finishDraftChange();
      finishLineWithPoint(draft);
    }
  }

  function toolPerpBisectorAt(sx, sy, padding) {
    const draft = currentDraft();
    if (!draft || !draft.order.length) {
      const pointHit = findPointAt(sx, sy, padding);
      if (pointHit) {
        const next = makeDraft();
        draftAddPoint(next, {
          id: pointHit.object.id,
          x: pointHit.object.x,
          y: pointHit.object.y,
        });
        finishDraftChange();
        return;
      }
      const edge = findLineTargetAt(sx, sy, padding, { edgesOnly: true });
      const segment = findLineTargetAt(sx, sy, padding, { segmentsOnly: true });
      const lineTarget = edge && segment
        ? edge.distance <= segment.distance ? edge : segment
        : edge || segment;
      if (lineTarget) {
        const before = sceneSnapshot();
        const line = addObject({
          type: "line",
          kind: "perp-bisector",
          ...(lineTarget.kind === "edge"
            ? { base: lineTarget.ref }
            : { base: lineTarget.object.id }),
        });
        commitNewObjects(before, [line.id], {
          message: STR.message.invalidConstruction,
        });
        return;
      }
      const next = makeDraft();
      draftAddPoint(next, draftPointEntryFromScreen(sx, sy, padding));
      finishDraftChange();
      return;
    }
    if (draft.points.length === 1) {
      const entry = draftPointEntryFromScreen(sx, sy, padding);
      if (draftContainsPoint(draft, entry)) {
        showMessage(STR.message.distinctPoints);
        return;
      }
      draftAddPoint(draft, entry);
      const before = sceneSnapshot();
      const pointIds = draft.points.map(createPointFromEntry);
      const line = addObject({
        type: "line",
        kind: "perp-bisector",
        a: pointIds[0],
        b: pointIds[1],
      });
      const result = commitNewObjects(before, pointIds.concat(line.id), {
        message: STR.message.invalidConstruction,
      });
      handleSequenceCommit(result, STR.message.invalidConstruction);
    }
  }

  function commitAnglePoints(draft) {
    const before = sceneSnapshot();
    const pointIds = draft.points.map(createPointFromEntry);
    const parts = clamp(Math.round(state.angleParts), 2, MAX_ANGLE_PARTS);
    const lineIds = [];
    for (let index = 1; index < parts; index += 1) {
      const line = addObject({
        type: "line",
        kind: "angle-bisector",
        a: pointIds[0],
        b: pointIds[1],
        c: pointIds[2],
        index,
        parts,
      });
      lineIds.push(line.id);
    }
    const result = commitNewObjects(before, pointIds.concat(lineIds), {
      message: STR.message.invalidConstruction,
    });
    handleSequenceCommit(result, STR.message.invalidConstruction);
  }

  function commitAngleLines(draft) {
    if (state.angleParts !== 2) {
      removeLastDraftPick();
      showMessage(STR.message.angleNeedPoints);
      return;
    }
    const before = sceneSnapshot();
    const line0 = addObject({
      type: "line",
      kind: "bisector-lines",
      lineA: draft.refs[0],
      lineB: draft.refs[1],
      branch: 0,
    });
    const line1 = addObject({
      type: "line",
      kind: "bisector-lines",
      lineA: draft.refs[0],
      lineB: draft.refs[1],
      branch: 1,
    });
    const result = commitNewObjects(before, [line0.id, line1.id], {
      message: STR.message.invalidConstruction,
    });
    handleSequenceCommit(result, STR.message.invalidConstruction);
  }

  function toolAngleBisectorAt(sx, sy, padding) {
    const draft = currentDraft();
    if (!draft || !draft.order.length) {
      const pointHit = findPointAt(sx, sy, padding);
      if (pointHit) {
        const next = makeDraft("points");
        draftAddPoint(next, {
          id: pointHit.object.id,
          x: pointHit.object.x,
          y: pointHit.object.y,
        });
        finishDraftChange();
        return;
      }
      const line = findLineTargetAt(sx, sy, padding);
      if (line) {
        if (state.angleParts !== 2) {
          showMessage(STR.message.angleNeedPoints);
          return;
        }
        const next = makeDraft("lines");
        draftAddRef(next, line.ref);
        finishDraftChange();
        return;
      }
      const next = makeDraft("points");
      draftAddPoint(next, draftPointEntryFromScreen(sx, sy, padding));
      finishDraftChange();
      return;
    }
    if (draft.mode === "points") {
      if (draft.points.length >= 3) return;
      const entry = draftPointEntryFromScreen(sx, sy, padding);
      if (draftContainsPoint(draft, entry)) {
        showMessage(STR.message.needThreePoints);
        return;
      }
      draftAddPoint(draft, entry);
      if (draft.points.length === 3) {
        finishDraftChange();
        commitAnglePoints(draft);
      } else {
        finishDraftChange();
      }
      return;
    }
    if (draft.mode === "lines") {
      if (draft.refs.length >= 2) return;
      const line = findLineTargetAt(sx, sy, padding);
      if (!line) {
        showMessage(STR.message.needLine);
        return;
      }
      if (refsEqual(draft.refs[0], line.ref)) {
        showMessage(STR.message.differentLines);
        return;
      }
      draftAddRef(draft, line.ref);
      const lineA = lineFromRef(draft.refs[0]);
      const lineB = lineFromRef(draft.refs[1]);
      if (!lineA || !lineB) {
        removeLastDraftPick();
        showMessage(STR.message.invalidConstruction);
        return;
      }
      const determinant = lineA.dx * lineB.dy - lineA.dy * lineB.dx;
      if (Math.abs(determinant) < 1e-8) {
        removeLastDraftPick();
        showMessage(STR.message.parallelLines);
        return;
      }
      finishDraftChange();
      commitAngleLines(draft);
    }
  }

  function completeTangents(draft) {
    if (draft.points.length !== 1 || draft.refs.length !== 1) return;
    const circle = circleFromRef(draft.refs[0]);
    const pointEntry = draft.points[0];
    const point = draftEntryPoint(pointEntry);
    if (!circle) {
      removeLastDraftPick();
      showMessage(STR.message.needCircle);
      return;
    }
    const vx = point.x - circle.cx;
    const vy = point.y - circle.cy;
    const d2 = vx * vx + vy * vy;
    const r2 = circle.r * circle.r;
    if (d2 < r2 - 1e-8) {
      draft.points = [];
      draft.order = draft.order.filter((item) => item.kind !== "point");
      showMessage(STR.message.tangentInside);
      updateCursor();
      requestRender();
      return;
    }
    const before = sceneSnapshot();
    const pointId = createPointFromEntry(pointEntry);
    const lineIds = [];
    const branches = Math.abs(d2 - r2) <= 1e-8 ? [0] : [0, 1];
    for (const branch of branches) {
      const line = addObject({
        type: "line",
        kind: "tangent",
        base: draft.refs[0],
        point: pointId,
        branch,
      });
      lineIds.push(line.id);
    }
    const result = commitNewObjects(before, [pointId].concat(lineIds), {
      message: STR.message.invalidConstruction,
    });
    if (!result) {
      removeLastDraftPick();
      showMessage(STR.message.invalidConstruction);
    }
  }

  function toolTangentsAt(sx, sy, padding) {
    const draft = currentDraft();
    if (!draft || !draft.order.length) {
      const pointHit = findPointAt(sx, sy, padding);
      if (pointHit) {
        const next = makeDraft();
        draftAddPoint(next, {
          id: pointHit.object.id,
          x: pointHit.object.x,
          y: pointHit.object.y,
        });
        finishDraftChange();
        return;
      }
      const circle = findCircleTargetAt(sx, sy, padding);
      if (circle) {
        const next = makeDraft();
        draftAddRef(next, circle.ref);
        finishDraftChange();
        return;
      }
      const next = makeDraft();
      draftAddPoint(next, draftPointEntryFromScreen(sx, sy, padding));
      finishDraftChange();
      return;
    }
    if (draft.points.length === 1 && draft.refs.length === 0) {
      const circle = findCircleTargetAt(sx, sy, padding);
      if (!circle) {
        showMessage(STR.message.needCircle);
        return;
      }
      draftAddRef(draft, circle.ref);
      finishDraftChange();
      completeTangents(draft);
      return;
    }
    if (draft.refs.length === 1 && draft.points.length === 0) {
      draftAddPoint(draft, draftPointEntryFromScreen(sx, sy, padding));
      finishDraftChange();
      completeTangents(draft);
      return;
    }
    if (draft.points.length === 1 && draft.refs.length === 1) {
      finishDraftChange();
      completeTangents(draft);
    }
  }

  function toolPolygonAt(sx, sy, padding) {
    const draft = currentDraft();
    if (draft && draft.points.length) {
      const first = project(
        draftEntryPoint(draft.points[0]).x,
        draftEntryPoint(draft.points[0]).y
      );
      const touch = Boolean(state.pointer && state.pointer.touch);
      if (Math.hypot(sx - first.x, sy - first.y) <= (touch ? 20 : 14)) {
        if (draft.points.length >= 3) {
          finishPolygonDraft();
        } else {
          showMessage(STR.message.polygonNeedThree);
        }
        return;
      }
    }
    const entry = draftPointEntryFromScreen(sx, sy, padding);
    if (draft && draftContainsPoint(draft, entry)) {
      showMessage(STR.message.pointExists);
      return;
    }
    const next = draft || makeDraft();
    if (next.points.length >= MAX_VERTICES) {
      showMessage(STR.message.polygonTooMany);
      return;
    }
    draftAddPoint(next, entry);
    finishDraftChange();
  }

  function addRegularPolygon(entries, sides) {
    const before = sceneSnapshot();
    const pointIds = entries.map(createPointFromEntry);
    const vertexIds = [];
    const [a, b] = pointIds;
    vertexIds.push(a, b);
    for (let k = 2; k < sides; k += 1) {
      const vertex = addObject({
        type: "point",
        kind: "regularVertex",
        a,
        b,
        index: k,
        sides,
      });
      vertexIds.push(vertex.id);
    }
    const polygon = addObject({ type: "polygon", points: vertexIds });
    const result = commitNewObjects(before, vertexIds.concat(polygon.id), {
      activeId: polygon.id,
      toolAfter: "move",
      message: STR.message.polygonInvalid,
    });
    handleSequenceCommit(result, STR.message.polygonInvalid);
  }

  function commitRegularPolygon(draft) {
    addRegularPolygon(draft.points, clamp(Math.round(state.regularSides), 3, MAX_VERTICES));
  }

  function generateRegularPolygon() {
    if (state.tool !== "regular-polygon") return;
    if (!normalizeSidesInput() || !normalizeRegularRadiusInput()) return;
    const sides = clamp(Math.round(state.regularSides), 3, MAX_VERTICES);
    const radius = clamp(Number(state.regularRadius) || 1, MIN_REGULAR_RADIUS, MAX_REGULAR_RADIUS);
    const center = screenToWorld(view.w / 2, view.h / 2);
    const turn = TAU / sides;
    const start = sides % 2 === 0 ? Math.PI / 2 - turn / 2 : Math.PI / 2;
    if (state.draft) cancelDraft();
    addRegularPolygon(
      [
        {
          x: center.x + radius * Math.cos(start),
          y: center.y + radius * Math.sin(start),
        },
        {
          x: center.x + radius * Math.cos(start + turn),
          y: center.y + radius * Math.sin(start + turn),
        },
      ],
      sides
    );
  }

  function toolRegularPolygonAt(sx, sy, padding) {
    const draft = currentDraft();
    if (!draft || !draft.order.length) {
      const next = makeDraft();
      draftAddPoint(next, draftPointEntryFromScreen(sx, sy, padding));
      finishDraftChange();
      return;
    }
    if (draft.points.length === 1) {
      const entry = draftPointEntryFromScreen(sx, sy, padding);
      if (draftContainsPoint(draft, entry)) {
        showMessage(STR.message.distinctPoints);
        return;
      }
      draftAddPoint(draft, entry);
      finishDraftChange();
      commitRegularPolygon(draft);
    }
  }

  function toolCircleAt(sx, sy, padding) {
    const draft = currentDraft();
    if (!draft || !draft.order.length) {
      const next = makeDraft();
      draftAddPoint(next, draftPointEntryFromScreen(sx, sy, padding));
      finishDraftChange();
      return;
    }
    if (draft.points.length === 1) {
      const entry = draftPointEntryFromScreen(sx, sy, padding);
      if (draftContainsPoint(draft, entry)) {
        showMessage(STR.message.distinctPoints);
        return;
      }
      const center = draftEntryPoint(draft.points[0]);
      const through = draftEntryPoint(entry);
      if (Math.hypot(center.x - through.x, center.y - through.y) < 1e-6) {
        showMessage(STR.message.circleDegenerate);
        return;
      }
      draftAddPoint(draft, entry);
      finishDraftChange();
      const before = sceneSnapshot();
      const pointIds = draft.points.map(createPointFromEntry);
      const circle = addObject({
        type: "circle",
        center: pointIds[0],
        through: pointIds[1],
      });
      const result = commitNewObjects(before, pointIds.concat(circle.id), {
        activeId: circle.id,
        toolAfter: "move",
        message: STR.message.circleDegenerate,
      });
      handleSequenceCommit(result, STR.message.circleDegenerate);
    }
  }

  function toolTwoPointLineAt(sx, sy, padding) {
    const draft = currentDraft();
    if (!draft || !draft.order.length) {
      const next = makeDraft();
      draftAddPoint(next, draftPointEntryFromScreen(sx, sy, padding));
      finishDraftChange();
      return;
    }
    if (draft.points.length === 1) {
      const entry = draftPointEntryFromScreen(sx, sy, padding);
      if (draftContainsPoint(draft, entry)) {
        showMessage(STR.message.distinctPoints);
        return;
      }
      draftAddPoint(draft, entry);
      finishDraftChange();
      const before = sceneSnapshot();
      const pointIds = draft.points.map(createPointFromEntry);
      const line = addObject({
        type: "line",
        kind: state.tool === "segment" ? "segment" : "two-points",
        a: pointIds[0],
        b: pointIds[1],
      });
      const result = commitNewObjects(before, pointIds.concat(line.id), {
        message: STR.message.invalidConstruction,
      });
      handleSequenceCommit(result, STR.message.invalidConstruction);
    }
  }

  function toolArcSectorAt(kind, sx, sy, padding) {
    const draft = currentDraft();
    if (!draft || !draft.order.length) {
      const next = makeDraft();
      draftAddPoint(next, draftPointEntryFromScreen(sx, sy, padding));
      finishDraftChange();
      return;
    }
    if (draft.points.length < 3) {
      const entry = draftPointEntryFromScreen(sx, sy, padding);
      if (draftContainsPoint(draft, entry)) {
        showMessage(
          draft.points.length === 2 ? STR.message.arcDegenerate : STR.message.distinctPoints
        );
        return;
      }
      if (draft.points.length === 1) {
        const center = draftEntryPoint(draft.points[0]);
        const start = draftEntryPoint(entry);
        if (Math.hypot(center.x - start.x, center.y - start.y) < 1e-6) {
          showMessage(STR.message.distinctPoints);
          return;
        }
      } else if (draft.points.length === 2) {
        const center = draftEntryPoint(draft.points[0]);
        const start = draftEntryPoint(draft.points[1]);
        const end = draftEntryPoint(entry);
        const a0 = Math.atan2(start.y - center.y, start.x - center.x);
        const a1 = Math.atan2(end.y - center.y, end.x - center.x);
        if (sweptAngle(a0, a1) < 1e-6) {
          showMessage(STR.message.arcDegenerate);
          return;
        }
      }
      draftAddPoint(draft, entry);
      if (draft.points.length < 3) {
        finishDraftChange();
        return;
      }
      const before = sceneSnapshot();
      const pointIds = draft.points.map(createPointFromEntry);
      const shape = addObject({
        type: kind,
        center: pointIds[0],
        start: pointIds[1],
        end: pointIds[2],
      });
      const options = { message: STR.message.arcDegenerate };
      if (kind === "sector") {
        options.activeId = shape.id;
        options.toolAfter = "move";
      }
      const result = commitNewObjects(before, pointIds.concat(shape.id), options);
      handleSequenceCommit(result, STR.message.arcDegenerate);
    }
  }

  function handleToolClick(sx, sy, event) {
    clearMessage();
    const touch = Boolean(event && event.pointerType === "touch");
    state.pointer = { x: sx, y: sy, touch };
    const padding = touch ? 17 : 10;
    switch (state.tool) {
      case "point":
        toolAddPointAt(sx, sy, padding);
        break;
      case "select":
        toolSelectAt(sx, sy, padding);
        break;
      case "delete":
        toolDeleteAt(sx, sy, padding);
        break;
      case "segment":
      case "line":
        toolTwoPointLineAt(sx, sy, padding);
        break;
      case "midpoint":
        toolMidpointAt(sx, sy, padding);
        break;
      case "perpendicular":
      case "parallel":
        toolParallelPerpendicularAt(sx, sy, padding);
        break;
      case "perp-bisector":
        toolPerpBisectorAt(sx, sy, padding);
        break;
      case "angle-bisector":
        toolAngleBisectorAt(sx, sy, padding);
        break;
      case "tangents":
        toolTangentsAt(sx, sy, padding);
        break;
      case "polygon":
        toolPolygonAt(sx, sy, padding);
        break;
      case "regular-polygon":
        toolRegularPolygonAt(sx, sy, padding);
        break;
      case "circle":
        toolCircleAt(sx, sy, padding);
        break;
      case "arc":
        toolArcSectorAt("arc", sx, sy, padding);
        break;
      case "sector":
        toolArcSectorAt("sector", sx, sy, padding);
        break;
      default:
        break;
    }
    updateControls();
    updateCursor();
  }

  function setFieldMode(mode) {
    if (mode === state.field || !state.mesh || state.previewing || state.interaction) return;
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
      state.mode === "drawing" &&
      state.field === "heat" &&
      state.heat.playing &&
      state.mesh &&
      state.heat.initialized &&
      !state.modelDirty &&
      !state.previewing &&
      !state.interaction &&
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

  function updateCursor() {
    if (!dom.overlay || !view.w || !view.h) return;
    if (state.interaction) {
      dom.overlay.style.cursor = "grabbing";
      return;
    }
    if (state.tool === "move") {
      const pointer = state.pointer;
      const dragObject =
        pointer &&
        findAnyObjectAt(
          pointer.x,
          pointer.y,
          pointer.touch ? 18 : 12,
          { ignorePoints: true }
        );
      if (
        pointer &&
        findDraggablePointAt(
          pointer.x,
          pointer.y,
          pointer.touch ? 18 : 12
        )
      ) {
        dom.overlay.style.cursor = "grab";
      } else if (
        dragObject &&
        collectFreePoints(dragObject.object.id).length
      ) {
        dom.overlay.style.cursor = "grab";
      } else if (state.field === "heat" && state.mesh) {
        dom.overlay.style.cursor = "crosshair";
      } else {
        dom.overlay.style.cursor = "grab";
      }
      return;
    }
    dom.overlay.style.cursor = "crosshair";
  }

  function polygonVertexContext(pointId) {
    const containing = [];
    for (const object of state.objects) {
      if (object.type !== "polygon" || !Array.isArray(object.points)) continue;
      const index = object.points.indexOf(pointId);
      if (index >= 0) containing.push({ polygon: object, index });
    }
    if (!containing.length) return null;
    const active = activeRegionObject();
    if (active && active.type === "polygon") {
      const selected = containing.find((entry) => entry.polygon.id === active.id);
      if (selected) return selected;
    }
    return containing[0];
  }

  function findMovePointTarget(sx, sy, padding, pointId, closure, context) {
    let best = null;
    let bestDistance = padding;
    for (const object of state.objects) {
      if (object.type !== "point" || !object.valid || object.id === pointId) continue;
      if (closure.has(object.id)) continue;
      if (
        context &&
        context.polygon.points.length !== 4 &&
        context.polygon.points.includes(object.id)
      ) {
        continue;
      }
      const screen = project(object.x, object.y);
      const distance = Math.hypot(screen.x - sx, screen.y - sy);
      if (distance <= bestDistance) {
        best = { object, distance };
        bestDistance = distance;
      }
    }
    return best;
  }

  function findMoveCurveTarget(sx, sy, padding, closure, context) {
    let best = null;
    let bestDistance = padding;
    const world = screenToWorld(sx, sy);
    const consider = (ref, distance, kind) => {
      if (distance <= bestDistance) {
        best = { ref, distance, kind };
        bestDistance = distance;
      }
    };
    for (const object of state.objects) {
      if (!object.valid) continue;
      if (object.type === "line") {
        if (closure.has(object.id)) continue;
        consider(object.id, screenLineDistance(sx, sy, object), "line");
        continue;
      }
      if (object.type === "circle" || object.type === "arc" || object.type === "sector") {
        if (closure.has(object.id)) continue;
        if (object.type !== "circle") {
          const angle = Math.atan2(world.y - object.cy, world.x - object.cx);
          const offset = normalizeAngle(angle - object.a0);
          if (offset > object.sweep) continue;
        }
        const center = project(object.cx, object.cy);
        const radius = object.r * view.scale;
        consider(
          object.id,
          Math.abs(Math.hypot(sx - center.x, sy - center.y) - radius),
          object.type
        );
        continue;
      }
      if (object.type !== "polygon") continue;
      const points = polygonPointObjects(object);
      if (!points) continue;
      const own = context && context.polygon.id === object.id;
      if (!own && closure.has(object.id)) continue;
      if (own && object.points.length !== 4) continue;
      for (let index = 0; index < points.length; index += 1) {
        if (
          own &&
          (index === context.index || (index + 1) % points.length === context.index)
        ) {
          continue;
        }
        const a = points[index];
        const b = points[(index + 1) % points.length];
        consider(
          { edge: object.id, index },
          screenSegmentDistance(sx, sy, a, b),
          "edge"
        );
      }
    }
    return best;
  }

  function moveRectangleTarget(polygon, index) {
    if (!polygon || polygon.points.length !== 4) return null;
    const points = polygonPointObjects(polygon);
    if (!points) return null;
    const corner = points[(index + 2) % 4];
    const a = points[(index + 1) % 4];
    const b = points[(index + 3) % 4];
    const first = { x: a.x - corner.x, y: a.y - corner.y };
    const second = { x: b.x - corner.x, y: b.y - corner.y };
    const lengthA = Math.hypot(first.x, first.y);
    const lengthB = Math.hypot(second.x, second.y);
    if (lengthA < GEOM_EPS || lengthB < GEOM_EPS) return null;
    if (
      Math.abs(first.x * second.x + first.y * second.y) >
      RECTANGLE_GEOMETRY_SINE * lengthA * lengthB
    ) {
      return null;
    }
    return {
      x: a.x + b.x - corner.x,
      y: a.y + b.y - corner.y,
      guides: [
        { x: a.x, y: a.y },
        { x: b.x, y: b.y },
      ],
    };
  }

  function moveTriangleTarget(polygon, index, sx, sy, padding) {
    if (!polygon || polygon.points.length !== 4) return null;
    const points = polygonPointObjects(polygon);
    if (!points) return null;
    const previous = points[(index + 3) % 4];
    const next = points[(index + 1) % 4];
    const distance = screenSegmentDistance(sx, sy, previous, next);
    if (distance > padding) return null;
    const chordLength = Math.hypot(next.x - previous.x, next.y - previous.y);
    if (chordLength < GEOM_EPS) return null;
    const target = closestPointOnSegment(
      screenToWorld(sx, sy),
      previous,
      next
    );
    return {
      x: target.x,
      y: target.y,
      snap: "triangle",
      label: "triangle",
      distance,
      chord: [
        { x: previous.x, y: previous.y },
        { x: next.x, y: next.y },
      ],
      triangle: [
        points[(index + 1) % 4],
        points[(index + 2) % 4],
        points[(index + 3) % 4],
      ].map((point) => ({ x: point.x, y: point.y })),
    };
  }

  function moveDirectionTarget(polygon, index, pointer) {
    const points = polygonPointObjects(polygon);
    if (!points) return null;
    const count = points.length;
    const anchors = [
      {
        anchor: points[(index + 3) % count],
        other: points[(index + 2) % count],
      },
      {
        anchor: points[(index + 1) % count],
        other: points[(index + 2) % count],
      },
    ];
    let best = null;
    for (const { anchor, other } of anchors) {
      const dx = pointer.x - anchor.x;
      const dy = pointer.y - anchor.y;
      const length = Math.hypot(dx, dy);
      if (length < GEOM_EPS) continue;
      const candidates = [
        { x: 1, y: 0 },
        { x: 0, y: 1 },
      ];
      const direction = unitVector(anchor.x - other.x, anchor.y - other.y);
      if (direction) {
        candidates.push(direction, { x: -direction.y, y: direction.x });
      }
      for (const candidate of candidates) {
        const sine = Math.abs(dx * candidate.y - dy * candidate.x) / length;
        if (sine <= SNAP_ANGLE_SIN && (!best || sine < best.sine)) {
          best = { anchor, candidate, sine, dx, dy };
        }
      }
    }
    if (!best) return null;
    const along = best.dx * best.candidate.x + best.dy * best.candidate.y;
    return {
      x: best.anchor.x + best.candidate.x * along,
      y: best.anchor.y + best.candidate.y * along,
      snap: "direction",
      label: "direction",
      anchor: { x: best.anchor.x, y: best.anchor.y },
      direction: { x: best.candidate.x, y: best.candidate.y },
    };
  }

  function snapMovePoint(point, sx, sy, padding) {
    if (!state.snap) return null;
    const context = polygonVertexContext(point.id);
    const closure = dependentClosure([point.id]);
    const pointTarget = findMovePointTarget(
      sx,
      sy,
      padding,
      point.id,
      closure,
      context
    );
    if (pointTarget) {
      return {
        x: pointTarget.object.x,
        y: pointTarget.object.y,
        snap: "point",
        label: "point",
        pointId: pointTarget.object.id,
      };
    }
    const chordTarget = context
      ? moveTriangleTarget(
          context.polygon,
          context.index,
          sx,
          sy,
          padding
        )
      : null;
    const curveTarget = findMoveCurveTarget(
      sx,
      sy,
      padding,
      closure,
      context
    );
    if (
      chordTarget &&
      (!curveTarget || chordTarget.distance <= curveTarget.distance)
    ) {
      return chordTarget;
    }
    if (curveTarget) {
      const path = pathFromRef(curveTarget.ref);
      if (path) {
        const world = screenToWorld(sx, sy);
        const parameter = pathParameterFromPoint(path, world.x, world.y);
        const snapped = parameter === null ? null : pointFromPath(path, parameter);
        if (snapped) {
          return {
            x: snapped.x,
            y: snapped.y,
            snap: "curve",
            label:
              curveTarget.kind === "edge"
                ? "edge"
                : curveTarget.kind === "line"
                  ? "line"
                  : "curve",
            ref: curveTarget.ref,
            curveKind: curveTarget.kind,
          };
        }
      }
    }
    if (context && context.polygon.points.length === 4) {
      const target = moveRectangleTarget(context.polygon, context.index);
      if (target) {
        const screen = project(target.x, target.y);
        if (Math.hypot(sx - screen.x, sy - screen.y) <= padding + 6) {
          return {
            x: target.x,
            y: target.y,
            snap: "completion",
            label: "completion",
            guides: target.guides,
          };
        }
      }
    }
    if (context) {
      const target = moveDirectionTarget(
        context.polygon,
        context.index,
        screenToWorld(sx, sy)
      );
      if (target) return target;
    }
    return null;
  }

  function updateDraggedPoint(interaction, sx, sy) {
    const object = byId.get(interaction.pointId);
    if (
      !object ||
      object.type !== "point" ||
      (object.kind !== "free" && object.kind !== "onObject")
    ) {
      return false;
    }
    const world = screenToWorld(sx, sy);
    if (!Number.isFinite(world.x) || !Number.isFinite(world.y)) return false;
    const previous = { x: object.x, y: object.y, param: object.param };
    if (object.kind === "free") {
      const snapped = snapMovePoint(object, sx, sy, interaction.snapPadding || 10);
      interaction.snap = snapped ? snapped.snap : null;
      interaction.snapTarget = snapped || null;
      const target = snapped || world;
      object.x = target.x;
      object.y = target.y;
    } else {
      interaction.snap = null;
      interaction.snapTarget = null;
      const path = pathFromRef(object.ref);
      if (!path) return false;
      const param = pathParameterFromPoint(path, world.x, world.y);
      if (param === null || !Number.isFinite(param)) return false;
      object.param = param;
    }
    evaluateAllObjects();
    const active = activeRegionObject();
    if (
      active &&
      isClosedRegionObject(active) &&
      !regionBoundary(active)
    ) {
      object.x = previous.x;
      object.y = previous.y;
      if (previous.param !== undefined) object.param = previous.param;
      else delete object.param;
      evaluateAllObjects();
      interaction.snap = null;
      interaction.snapTarget = null;
      return false;
    }
    syncActiveRegion({ preview: true });
    return true;
  }

  function finalizePointDrag(interaction) {
    if (!interaction.moved) return;
    pushUndoSnapshot(interaction.before);
    clearMessage();
    evaluateAllObjects();
    chooseActiveRegionFallback();
    syncActiveRegion({ force: true });
    updateControls();
    updateCursor();
    requestRender();
  }

  function collectFreePoints(rootId) {
    const visited = new Set();
    const points = [];
    const queue = [rootId];
    while (queue.length) {
      const id = queue.pop();
      if (!Number.isFinite(id) || visited.has(id)) continue;
      visited.add(id);
      const object = byId.get(id);
      if (!object) continue;
      if (object.type === "point" && object.kind === "free") {
        points.push(object);
        continue;
      }
      for (const dependency of objectDependencies(object)) queue.push(dependency);
    }
    return points;
  }

  function startObjectDrag(object, point, pointerId) {
    if (!object) return null;
    const freePoints = collectFreePoints(object.id);
    if (!freePoints.length) return null;
    return {
      type: "drag-object",
      objectId: object.id,
      pointerId,
      startX: point.x,
      startY: point.y,
      origins: freePoints.map((item) => ({ id: item.id, x: item.x, y: item.y })),
      before: sceneSnapshot(),
      moved: false,
      clickHeat: state.field === "heat" && Boolean(state.mesh),
    };
  }

  function updateObjectDrag(interaction, sx, sy) {
    const start = screenToWorld(interaction.startX, interaction.startY);
    const current = screenToWorld(sx, sy);
    if (!Number.isFinite(current.x) || !Number.isFinite(current.y)) return false;
    const dx = current.x - start.x;
    const dy = current.y - start.y;
    for (const origin of interaction.origins) {
      const point = byId.get(origin.id);
      if (!point) continue;
      point.x = origin.x + dx;
      point.y = origin.y + dy;
    }
    evaluateAllObjects();
    const active = activeRegionObject();
    if (active && isClosedRegionObject(active) && !regionBoundary(active)) {
      for (const origin of interaction.origins) {
        const point = byId.get(origin.id);
        if (!point) continue;
        point.x = origin.x;
        point.y = origin.y;
      }
      evaluateAllObjects();
      return false;
    }
    syncActiveRegion({ preview: true });
    return true;
  }

  function finalizeObjectDrag(interaction) {
    if (!interaction.moved) return;
    pushUndoSnapshot(interaction.before);
    clearMessage();
    evaluateAllObjects();
    chooseActiveRegionFallback();
    syncActiveRegion({ force: true });
    updateControls();
    updateCursor();
    requestRender();
  }

  function handlePointerDown(event) {
    if (state.interaction) return;
    if (event.button !== undefined && event.button !== 0) return;
    if (event.isPrimary === false) return;
    const point = eventPoint(event);
    const touch = event.pointerType === "touch";
    state.pointer = { x: point.x, y: point.y, touch };
    dom.overlay.focus({ preventScroll: true });
    if (state.tool === "move") {
      clearMessage();
      const dragging = findDraggablePointAt(point.x, point.y, touch ? 20 : 12);
      if (dragging) {
        state.interaction = {
          type: "drag-point",
          pointId: dragging.object.id,
          pointerId: event.pointerId,
          startX: point.x,
          startY: point.y,
          snapPadding: touch ? 17 : 10,
          moved: false,
          snap: null,
          snapTarget: null,
          before: sceneSnapshot(),
        };
        dom.overlay.setPointerCapture?.(event.pointerId);
        updateCursor();
        event.preventDefault();
        return;
      }
      if (findPointAt(point.x, point.y, touch ? 20 : 12)) {
        updateControls();
        event.preventDefault();
        return;
      }
      const objectHit = findAnyObjectAt(point.x, point.y, touch ? 20 : 12, {
        ignorePoints: true,
      });
      const objectDrag = objectHit && startObjectDrag(objectHit.object, point, event.pointerId);
      if (objectDrag) {
        state.interaction = objectDrag;
        dom.overlay.setPointerCapture?.(event.pointerId);
        updateCursor();
        event.preventDefault();
        return;
      }
      state.interaction = {
        type: "pan",
        pointerId: event.pointerId,
        startX: point.x,
        startY: point.y,
        panX: view.panX,
        panY: view.panY,
        moved: false,
        clickHeat: state.field === "heat" && Boolean(state.mesh),
      };
      dom.overlay.setPointerCapture?.(event.pointerId);
      updateCursor();
      event.preventDefault();
      return;
    }
    if (state.tool === "select") {
      clearMessage();
      state.interaction = {
        type: "marquee-select",
        pointerId: event.pointerId,
        startX: point.x,
        startY: point.y,
        moved: false,
      };
      state.marquee = null;
      dom.overlay.setPointerCapture?.(event.pointerId);
      updateCursor();
      event.preventDefault();
      return;
    }
    handleToolClick(point.x, point.y, event);
    event.preventDefault();
  }

  function handlePointerMove(event) {
    const point = eventPoint(event);
    const touch = event.pointerType === "touch";
    state.pointer = { x: point.x, y: point.y, touch };
    const interaction = state.interaction;
    if (interaction) {
      if (interaction.pointerId !== undefined && interaction.pointerId !== event.pointerId) return;
      if (interaction.type === "marquee-select") {
        const distance = Math.hypot(
          point.x - interaction.startX,
          point.y - interaction.startY
        );
        if (!interaction.moved && distance < MARQUEE_THRESHOLD) return;
        interaction.moved = true;
        state.marquee = selectionRectFromPoints(
          { x: interaction.startX, y: interaction.startY },
          point
        );
        requestRender();
        event.preventDefault();
        return;
      }
      if (interaction.type === "drag-point") {
        const distance = Math.hypot(
          point.x - interaction.startX,
          point.y - interaction.startY
        );
        if (!interaction.moved && distance < 3) return;
        if (updateDraggedPoint(interaction, point.x, point.y)) {
          interaction.moved = true;
          state.previewing = true;
          requestRender();
        }
        event.preventDefault();
        return;
      }
      if (interaction.type === "drag-object") {
        const distance = Math.hypot(
          point.x - interaction.startX,
          point.y - interaction.startY
        );
        if (!interaction.moved && distance < 3) return;
        if (updateObjectDrag(interaction, point.x, point.y)) {
          interaction.moved = true;
          state.previewing = true;
          requestRender();
        }
        event.preventDefault();
        return;
      }
      if (interaction.type === "pan") {
        const distance = Math.hypot(
          point.x - interaction.startX,
          point.y - interaction.startY
        );
        if (!interaction.moved && distance < 3) return;
        interaction.moved = true;
        view.panX = interaction.panX + point.x - interaction.startX;
        view.panY = interaction.panY + point.y - interaction.startY;
        applyViewPan();
        event.preventDefault();
        return;
      }
      return;
    }
    if (state.draft) {
      updateDraftCursorFromScreen(point.x, point.y, touch ? 17 : 10);
      requestRender();
    }
    updateCursor();
  }

  function handlePointerUp(event) {
    const interaction = state.interaction;
    if (!interaction) return;
    if (interaction.pointerId !== undefined && interaction.pointerId !== event.pointerId) return;
    const point = eventPoint(event);
    state.interaction = null;
    if (dom.overlay.hasPointerCapture?.(event.pointerId)) {
      dom.overlay.releasePointerCapture?.(event.pointerId);
    }
    if (interaction.type === "drag-point") {
      finalizePointDrag(interaction);
    } else if (interaction.type === "drag-object") {
      finalizeObjectDrag(interaction);
    } else if (interaction.type === "marquee-select") {
      const start = { x: interaction.startX, y: interaction.startY };
      state.marquee = null;
      if (interaction.moved) {
        toolSelectMarquee(start, point);
      } else {
        toolSelectAt(start.x, start.y, event.pointerType === "touch" ? 17 : 10);
      }
    }
    if (
      (interaction.type === "pan" || interaction.type === "drag-object") &&
      !interaction.moved &&
      interaction.clickHeat &&
      state.field === "heat" &&
      state.mesh
    ) {
      const sign = event.shiftKey ? -state.heat.sign : state.heat.sign;
      addHeatSource(point.x, point.y, sign);
      updateControls();
      requestRender();
    }
    state.pointer = { x: point.x, y: point.y, touch: event.pointerType === "touch" };
    updateCursor();
    requestRender();
    event.preventDefault();
  }

  function handlePointerCancel(event) {
    const interaction = state.interaction;
    if (!interaction) return;
    if (interaction.pointerId !== undefined && interaction.pointerId !== event.pointerId) return;
    state.interaction = null;
    if (dom.overlay.hasPointerCapture?.(event.pointerId)) {
      dom.overlay.releasePointerCapture?.(event.pointerId);
    }
    if (interaction.type === "drag-point") {
      finalizePointDrag(interaction);
    } else if (interaction.type === "drag-object") {
      finalizeObjectDrag(interaction);
    } else if (interaction.type === "marquee-select") {
      state.marquee = null;
    }
    updateCursor();
    requestRender();
  }

  function isFormField(target) {
    if (!target) return false;
    const tag = target.tagName ? target.tagName.toLowerCase() : "";
    return (
      tag === "input" ||
      tag === "select" ||
      tag === "textarea" ||
      Boolean(target.isContentEditable)
    );
  }

  function handleKeyDown(event) {
    if (state.interaction) return;
    if (isFormField(event.target)) return;
    if (event.ctrlKey || event.metaKey) {
      if (event.altKey) return;
      const key = String(event.key || "").toLowerCase();
      if (key === "z") {
        event.preventDefault();
        if (event.shiftKey) redoAction();
        else undoAction();
        return;
      }
      if (key === "y") {
        event.preventDefault();
        redoAction();
        return;
      }
    }
    if (event.key === "Escape") {
      if (state.draft) {
        event.preventDefault();
        cancelDraft();
      } else if (state.selection.length) {
        event.preventDefault();
        setSelection([]);
      }
      return;
    }
    if (event.key === "Enter") {
      const target = event.target;
      if (target && target.closest && target.closest("button, a")) return;
      if (state.tool === "polygon" && currentDraft()) {
        event.preventDefault();
        finishPolygonDraft();
      }
      return;
    }
    if (event.key === "Backspace" || event.key === "Delete") {
      const target = event.target;
      if (target && target.closest && target.closest("button, a")) return;
      if (state.draft && draftPickCount() > 0) {
        event.preventDefault();
        removeLastDraftPick();
        return;
      }
      if (state.selection.length) {
        event.preventDefault();
        deleteObjectsByIds(state.selection);
      }
    }
  }

  function normalizeSidesInput() {
    const raw = String(dom.sides.value).trim();
    const value = Number(raw);
    let sides = state.regularSides;
    let invalid = false;
    if (raw === "" || !Number.isFinite(value) || !Number.isInteger(value)) {
      invalid = true;
      sides = state.regularSides;
    } else if (value < 3 || value > MAX_VERTICES) {
      invalid = true;
      sides = clamp(value, 3, MAX_VERTICES);
    } else {
      sides = value;
    }
    state.regularSides = sides;
    dom.sides.value = String(sides);
    if (invalid) {
      showMessage(STR.message.sidesInvalid);
    } else {
      clearMessage();
      updateControls();
    }
    requestRender();
    return !invalid;
  }

  function normalizeRegularRadiusInput() {
    if (!dom.regularRadius) return false;
    const raw = String(dom.regularRadius.value).trim();
    const value = Number(raw);
    let radius = state.regularRadius;
    let invalid = false;
    if (raw === "" || !Number.isFinite(value) || value <= 0) {
      invalid = true;
      radius = state.regularRadius;
    } else if (value < MIN_REGULAR_RADIUS || value > MAX_REGULAR_RADIUS) {
      invalid = true;
      radius = clamp(value, MIN_REGULAR_RADIUS, MAX_REGULAR_RADIUS);
    } else {
      radius = value;
    }
    state.regularRadius = radius;
    dom.regularRadius.value = String(radius);
    if (invalid) {
      showMessage(STR.message.regularRadiusInvalid);
    } else {
      clearMessage();
      updateControls();
    }
    return !invalid;
  }

  function normalizeAnglePartsInput() {
    const raw = String(dom.angleParts.value).trim();
    const value = Number(raw);
    let parts = state.angleParts;
    let invalid = false;
    if (raw === "" || !Number.isFinite(value) || !Number.isInteger(value)) {
      invalid = true;
      parts = state.angleParts;
    } else if (value < 2 || value > MAX_ANGLE_PARTS) {
      invalid = true;
      parts = clamp(value, 2, MAX_ANGLE_PARTS);
    } else {
      parts = value;
    }
    state.angleParts = parts;
    dom.angleParts.value = String(parts);
    if (invalid) {
      showMessage(STR.message.anglePartsInvalid);
    } else {
      clearMessage();
      updateControls();
    }
    requestRender();
  }

  function wireEvents() {
    dom.tabs.forEach((button) => {
      button.addEventListener("click", () => setFieldMode(button.dataset.field));
    });
    for (const button of dom.toolButtons) {
      button.addEventListener("click", () => setTool(button.dataset.tool));
    }
    for (const button of dom.modeButtons) {
      button.addEventListener("click", () => setMode(button.dataset.mode));
    }
    for (const button of dom.eigenModeButtons) {
      button.addEventListener("click", () =>
        selectEigenMode(Number(button.dataset.eigenMode))
      );
    }
    dom.functionForm?.addEventListener("submit", (event) => {
      event.preventDefault();
      submitFunctionPlot();
    });
    for (const button of dom.functionExamples) {
      button.addEventListener("click", () => {
        if (dom.functionExpression) {
          dom.functionExpression.value = button.dataset.functionExample;
        }
        if (dom.functionExpression2) {
          dom.functionExpression2.value =
            button.dataset.functionExample2 || "0";
        }
        if (dom.functionXMin) dom.functionXMin.value = button.dataset.xmin;
        if (dom.functionXMax) dom.functionXMax.value = button.dataset.xmax;
        submitFunctionPlot();
      });
    }
    for (const input of [
      dom.functionExpression,
      dom.functionExpression2,
      dom.functionXMin,
      dom.functionXMax,
    ]) {
      input?.addEventListener("input", () => {
        if (dom.functionMessage?.textContent) setFunctionMessage("");
      });
    }
    dom.functionRegionSelect?.addEventListener("change", () => {
      const index = Number(dom.functionRegionSelect.value);
      if (!Number.isInteger(index) || !functionPlot.closedRegions[index]) return;
      functionPlot.selectedRegion = index;
      updateFunctionRegionControls();
      drawFunctionGraph();
    });
    dom.functionUse?.addEventListener("click", () => {
      useFunctionRegion();
    });
    dom.undo?.addEventListener("click", undoAction);
    dom.redo?.addEventListener("click", redoAction);
    dom.centerView?.addEventListener("click", centerDrawnObjects);
    dom.resetView?.addEventListener("click", () => {
      viewFit = null;
      view.panX = 0;
      view.panY = 0;
      computeView();
      rasterDirty = true;
      requestRender();
    });
    dom.finishShape?.addEventListener("click", finishPolygonDraft);
    dom.cancelShape?.addEventListener("click", cancelDraft);
    dom.sides?.addEventListener("input", () => {
      const value = Number(dom.sides.value);
      if (Number.isInteger(value) && value >= 3 && value <= MAX_VERTICES) {
        state.regularSides = value;
        clearMessage();
        updateControls();
        requestRender();
      }
    });
    dom.sides?.addEventListener("change", normalizeSidesInput);
    dom.regularRadius?.addEventListener("input", () => {
      const value = Number(dom.regularRadius.value);
      if (Number.isFinite(value) && value >= MIN_REGULAR_RADIUS && value <= MAX_REGULAR_RADIUS) {
        state.regularRadius = value;
        clearMessage();
        updateControls();
      }
    });
    dom.regularRadius?.addEventListener("change", normalizeRegularRadiusInput);
    dom.regularGenerate?.addEventListener("click", generateRegularPolygon);
    dom.angleParts?.addEventListener("input", () => {
      const value = Number(dom.angleParts.value);
      if (Number.isInteger(value) && value >= 2 && value <= MAX_ANGLE_PARTS) {
        state.angleParts = value;
        if (
          state.draft &&
          state.draft.tool === "angle-bisector" &&
          state.draft.mode === "lines" &&
          value !== 2
        ) {
          cancelDraft();
        }
        clearMessage();
        updateControls();
        requestRender();
      }
    });
    dom.angleParts?.addEventListener("change", normalizeAnglePartsInput);
    dom.snap?.addEventListener("change", () => {
      state.snap = dom.snap.checked;
      if (state.draft && state.pointer) {
        updateDraftCursorFromScreen(
          state.pointer.x,
          state.pointer.y,
          state.pointer.touch ? 17 : 10
        );
      }
      clearMessage();
      updateControls();
      requestRender();
    });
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
      if (state.interaction) return;
      state.pointer = null;
      if (state.draft) {
        state.draft.cursor = null;
        state.draft.rawCursor = null;
        state.draft.snap = null;
        requestRender();
      }
      updateCursor();
    });
    document.addEventListener("keydown", handleKeyDown);
    new MutationObserver(() => {
      readColors();
      requestRender();
      if (state.mode === "function") drawFunctionGraph();
    }).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    const resizeObserver = new ResizeObserver(() => {
      resizeCanvases();
      if (state.mode === "function") drawFunctionGraph();
      requestRender();
    });
    resizeObserver.observe(dom.stage);
    if (dom.functionStage) resizeObserver.observe(dom.functionStage);
    document.fonts?.ready.then(() => {
      requestRender();
      if (state.mode === "function") drawFunctionGraph();
    });
  }

  function init() {
    fieldCtx = dom.field.getContext("2d");
    overlayCtx = dom.overlay.getContext("2d");
    if (!fieldCtx || !overlayCtx) return;
    if (dom.functionCanvas) functionCtx = dom.functionCanvas.getContext("2d");
    readColors();
    resizeCanvases();
    evaluateAllObjects();
    chooseActiveRegionFallback();
    updatePlayLabel();
    wireEvents();
    setMode(state.mode);
    updateControls();
    requestRender();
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
        get objects() {
          return state.objects;
        },
        get analysis() {
          return state.analysis;
        },
        solve: () => solveFirstEigen(state.mesh, state.model),
        project,
        click: (x, y) => handleToolClick(x, y, { pointerType: "mouse" }),
        clickWorld: (x, y) => {
          const screen = project(x, y);
          handleToolClick(screen.x, screen.y, { pointerType: "mouse" });
        },
        setTool,
        undo: undoAction,
        redo: redoAction,
        finishPolygon: finishPolygonDraft,
        cancelDraft,
        findPointAt,
        findLineTargetAt,
        findAnyObjectAt,
        buildMesh: () => buildMesh(),
        compileFunction: (source, allowX = true) =>
          compileFunctionExpression(source, { allowX }),
        get functionPlot() {
          return functionPlot;
        },
        plotFunction: submitFunctionPlot,
        useFunctionRegion,
        drawFunction: drawFunctionGraph,
        polygonIsValid,
        signedArea,
        radialCenter,
        selectCircleCenter,
        contourSegments: (level = 0) => {
          if (!state.mesh || !state.fieldData) return [];
          projectScreenVertices();
          const segments = [];
          forEachContourSegment(level, (x0, y0, x1, y1) => {
            segments.push([x0, y0, x1, y1]);
          });
          return segments;
        },
      };
    }
  }

  init();
})();
