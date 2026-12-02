import * as THREE from "../vendor/three.module.min.js";
import { mergeGeometries } from "../vendor/BufferGeometryUtils.js";

// An original tabletop model. Units are metres in the model's coordinate frame;
// tile top .38, rail centre .46, token centre .62. All four stations share it.
const C = {
  paper: 0xece7d8, stone: 0xdad8ca, sand: 0xc9cab8, pale: 0xf5f1e5,
  sage: 0x9aa78c, fern: 0x60765c, ink: 0x35483b, dark: 0x26342a,
  rust: 0xa83f28, zinc: 0xb0b7a9, warm: 0xc5a678, white: 0xf8f3e8,
};
const mats = Object.fromEntries(Object.entries(C).map(([name, color]) => [
  name, new THREE.MeshStandardMaterial({
    color, roughness: ["paper","pale","white","stone"].includes(name) ? .89 : name === "rust" ? .39 : .61,
    metalness: name === "warm" ? .52 : name === "rust" ? .13 : .03,
  }),
]));
const signal = new THREE.MeshStandardMaterial({ color: 0xd45b39, emissive: 0xbd4329, emissiveIntensity: .75, roughness: .35 });
const deliveredSignal = new THREE.MeshStandardMaterial({ color: 0x8aa680, emissive: 0x4a7950, emissiveIntensity: .6, roughness: .48 });
const uncertainSignal = new THREE.MeshStandardMaterial({ color: 0xe7b655, emissive: 0xae7625, emissiveIntensity: .35, roughness: .5 });
const geom = new Map();
const v = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const smooth = n => n * n * (3 - 2 * n);

function beveledBox(w, h, d, radius = .035) {
  const r = Math.min(radius, w * .24, h * .24, d * .24);
  const key = [w, h, d, r].join("/");
  if (geom.has(key)) return geom.get(key);
  const shape = new THREE.Shape();
  const x = w / 2 - r, y = h / 2 - r;
  shape.moveTo(-x, -y); shape.lineTo(x, -y); shape.lineTo(x, y);
  shape.lineTo(-x, y); shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: d - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r,
    bevelSegments: 2, curveSegments: 1, steps: 1,
  });
  g.translate(0, 0, -(d - 2 * r) / 2);
  geom.set(key, g);
  return g;
}

function mesh(parent, geometry, material, x, y, z, shadow = true) {
  const m = new THREE.Mesh(geometry, typeof material === "string" ? mats[material] : material);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
function box(parent, w, h, d, x, y, z, material = "paper", r = .035, shadow = true) {
  return mesh(parent, beveledBox(w, h, d, r), material, x, y, z, shadow);
}
function cylinder(parent, radius, h, x, y, z, material, segments = 24) {
  return mesh(parent, new THREE.CylinderGeometry(radius, radius, h, segments), material, x, y, z);
}
function group(parent, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}
function tube(parent, points, radius, material = "fern") {
  const curve = new THREE.CatmullRomCurve3(points.map(p => v(...p)), false, "centripetal");
  const pipe = mesh(parent, new THREE.TubeGeometry(curve, Math.max(12, points.length * 7), radius, 8, false), material, 0, 0, 0, false);
  pipe.userData.curve = curve;
  return pipe;
}
function lines(parent, points, color, opacity = 1) {
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const line = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color, opacity, transparent: opacity < 1 }));
  parent.add(line);
  return line;
}
function plaque(parent, text, w, h, x, y, z, { horizontal = false, dark = false } = {}) {
  const c = document.createElement("canvas");
  c.width = 512; c.height = Math.round(512 * h / w);
  const ctx = c.getContext("2d");
  ctx.fillStyle = dark ? "#34483b" : "#e9e5d8";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = dark ? "#f3eee3" : "#3e4d40";
  ctx.font = "750 " + Math.round(c.height * .50) + "px Manrope, Segoe UI, sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(text, c.width / 2, c.height / 2, c.width * .93);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const plane = mesh(parent, new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex }), x, y, z, false);
  if (horizontal) plane.rotation.x = -Math.PI / 2;
  return plane;
}

let contactMaterial;
function contact(parent, x, z, w, d, y=.382) {
  if (!contactMaterial) {
    const c = document.createElement("canvas");
    c.width = c.height = 96;
    const ctx = c.getContext("2d");
    const gradient = ctx.createRadialGradient(48,48,8,48,48,47);
    gradient.addColorStop(0,"#28352c55"); gradient.addColorStop(.65,"#28352c29"); gradient.addColorStop(1,"#28352c00");
    ctx.fillStyle=gradient; ctx.fillRect(0,0,96,96);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    contactMaterial = new THREE.MeshBasicMaterial({map, transparent:true, depthWrite:false});
  }
  const shadow = mesh(parent, new THREE.PlaneGeometry(w,d), contactMaterial, x,y,z,false);
  shadow.rotation.x=-Math.PI/2;
}

function station(world, x, z, id, label, padMaterial, pickables) {
  const g = group(world, x, 0, z);
  g.name = label;
  box(g, 5.22, .08, 3.68, 0, .24, 0, "sand", .035);
  const pad = box(g, 5.08, .10, 3.54, 0, .33, 0, padMaterial, .035);
  pad.userData.shot = id;
  pickables.push(pad);
  // Number and name on a real, mounted label instead of a floating HUD.
  box(g, 2.06, .30, .09, -1.32, .47, 1.77, "ink", .018);
  plaque(g, String(id).padStart(2, "0") + "  " + label, 1.98, .25, -1.32, .47, 1.817, { dark: true });
  g.userData.highlight = box(g, 1.98, .027, .045, -1.32, .633, 1.79, "sage", .008, false);
  return g;
}

function documentSheet(parent, x, y, z, rot = 0, material = "white") {
  const g = group(parent, x, y, z);
  g.rotation.y = rot;
  box(g, .55, .025, .72, 0, .0125, 0, material, .008, false);
  box(g, .23, .006, .032, -.09, .028, -.21, "fern", .002, false);
  const p = [];
  for (let i = 0; i < 4; i++) {
    const zz = -.10 + i * .105;
    p.push(v(-.19, .03, zz), v(.17 - i * .025, .03, zz));
  }
  lines(g, p, C.fern, .73);
  return g;
}

function archiveStation(g) {
  // Separate file cabinets have solid walls, inset drawer fronts and handles.
  for (let i = 0; i < 3; i++) {
    const x = -1.62 + i * 1.12;
    contact(g,x,-1.11,1.24,.88);
    box(g, .97, 1.17, .64, x, .965, -1.11, "sage", .045);
    for (let j = 0; j < 3; j++) {
      const y = .59 + j * .36;
      box(g, .86, .28, .055, x, y, -.762, j === 2 ? "paper" : "pale", .012);
      box(g, .29, .041, .065, x, y + .015, -.704, "ink", .007, false);
      box(g, .15, .066, .014, x - .24, y, -.728, "sand", .003, false);
    }
  }
  // Input table and the scanner sit on either side of the centre rail.
  for (const x of [-1.75, -.85, .86, 1.76]) {
    box(g, .10, .46, .10, x, .61, .84, "ink", .014);
    box(g, .10, .46, .10, x, .61, 1.48, "ink", .014);
  }
  box(g, 1.23, .10, .97, -1.31, .89, 1.16, "stone", .02);
  box(g, 1.23, .10, .97, 1.31, .89, 1.16, "ink", .02);
  for (let j = 0; j < 4; j++) documentSheet(g, -1.36 + j * .02, .94 + j * .029, 1.13, -.08 + j * .025);
  // The scanner portal crosses the real record rail; the token fits through it.
  for (const z of [-.42,.42]) {
    box(g,.16,.59,.17,0,.675,z,"ink",.018);
    box(g,.25,.055,.23,0,.4075,z,"sage",.012);
  }
  box(g,.30,.14,1.01,0,.965,0,"pale",.028);
  const scanner = box(g,.19,.028,.66,0,.879,0,"rust",.008,false);
  const scannerLight=new THREE.PointLight(0xf0714c,0,.85,2);
  scannerLight.position.set(0,.81,0); g.add(scannerLight);
  contact(g,-1.31,1.16,1.6,1.28); contact(g,1.31,1.16,1.6,1.28);
  documentSheet(g, 1.31, .95, 1.18);
  // A separate structured output tray.
  box(g, .65, .15, .61, 1.76, .455, -.97, "ink", .02);
  for (let j = 0; j < 3; j++) box(g, .49, .045, .45, 1.76, .56 + .075 * j, -.97, "paper", .012);
  return { scanner, scannerLight };
}

function contextStation(g) {
  // Five individual source columns and one routed context hub.
  const pulses=[];
  for (let i = 0; i < 5; i++) {
    const x = -1.85 + i * .92;
    const h = [.6, .92, .72, 1.02, .80][i];
    cylinder(g, .28, .07, x, .415, -1.02, "ink");
    cylinder(g, .24, h, x, .45 + h / 2, -1.02, i === 2 ? "fern" : "sage");
    cylinder(g, .255, .075, x, .48 + h, -1.02, "paper");
    for (let j = 0; j < 2; j++) cylinder(g, .246, .035, x, .56 + j * .16, -1.02, "stone");
    contact(g,x,-1.02,.70,.65);
    const pipe=tube(g, [[x,.405,-.76],[x,.405,-.49],[x*.5,.405,-.30],[0,.405,-.18]], .026, "fern");
    const pulse=mesh(g,new THREE.SphereGeometry(.058,12,8),signal,x,.46,-.76,false);
    pulses.push({pulse,curve:pipe.userData.curve});
  }
  // The central node lives in front of the rail, physically connected by pipes.
  tube(g, [[0,.393,-.18],[0,.393,.15],[0,.393,.47]], .012, "fern");
  contact(g,0,.97,1.55,1.50);
  cylinder(g, .64, .08, 0, .42, .97, "ink", 32);
  cylinder(g, .50, .31, 0, .61, .97, "sage", 32);
  cylinder(g, .56, .07, 0, .80, .97, "paper", 32);
  cylinder(g, .30, .33, 0, 1.00, .97, "ink", 24);
  cylinder(g, .34, .06, 0, 1.19, .97, "rust", 24);
  const orbit = mesh(g, new THREE.TorusGeometry(.43, .027, 8, 40), "warm", 0, 1.05, .97);
  orbit.rotation.x = Math.PI / 2;
  const ringDot=mesh(g,new THREE.SphereGeometry(.043,12,8),"rust",.43,1.05,.97,false);
  for (const x of [-1.62, 1.62]) {
    tube(g, [[x,.41,.91],[x*.6,.41,.91],[Math.sign(x)*.57,.41,.97]], .033, "fern");
    for (let j = 0; j < 3; j++) {
      const z = .65 + j * .36;
      box(g, .55, .11 + .08 * j, .29, x, .38 + (.11 + .08 * j) / 2, z, j === 1 ? "sage" : "pale", .025);
    }
  }
  return {pulses,orbit,ringDot};
}

function approvalStation(g) {
  const gate = group(g, 0, 0, 0);
  const pillars = [-.79,.79];
  for (const z of pillars) {
    contact(g,0,z,.64,.74);
    box(gate, .43, .13, .56, 0, .445, z, "dark", .045);
    box(gate, .27, 1.47, .40, 0, 1.245, z, "rust", .045);
    box(gate, .34, .16, .48, 0, 1.98, z, "ink", .026);
  }
  box(gate, .37, .25, 2.05, 0, 2.08, 0, "rust", .045);
  // Each leaf hinges on its own post and clears the central track.
  const wings = [];
  for (const sign of [-1, 1]) {
    const pivot = group(gate, 0, .49, sign * .62);
    box(pivot, .116, 1.18, .60, 0, .59, -sign * .30, "rust", .022);
    for (let j = 0; j < 4; j++) box(pivot, .021, .035, .48, .067, .24 + j * .24, -sign * .30, "sand", .005, false);
    wings.push(pivot);
  }
  // Front control surface and its actual state indicator.
  box(g, .77, .62, .66, -.97, .69, 1.11, "ink", .055);
  box(g, .73, .10, .62, -.97, 1.05, 1.11, "stone", .025);
  box(g, .48, .026, .33, -.97, 1.114, 1.05, "dark", .012, false);
  const indicator = cylinder(g, .078, .05, -.80, 1.145, 1.17, "rust", 16);
  box(g, .92, .23, .81, 1.38, .495, -1.05, "sage", .035);
  box(g, .77, .44, .55, 1.38, .84, -1.05, "paper", .035);
  for (let j = 0; j < 3; j++) box(g, .51, .045, .035, 1.38, .73 + j * .13, -.756, "ink", .007, false);
  return { wings, indicator };
}

function deliveryStation(g) {
  const statusLights = [];
  const bars=[];
  for (let i = 0; i < 3; i++) {
    const x = -.95 + i * 1.12;
    contact(g,x,-1.06,1.14,.96);
    box(g, .83, 1.37, .70, x, 1.065, -1.06, "ink", .045);
    box(g, .74, .10, .61, x, 1.80, -1.06, "sage", .025);
    for (let j = 0; j < 5; j++) {
      const y = .55 + j * .25;
      box(g, .68, .16, .04, x, y, -.687, "dark", .012);
      box(g, .39, .034, .017, x - .08, y, -.657, "sage", .003, false);
      const light = box(g, .055, .055, .025, x + .24, y, -.648, "sand", .005, false);
      statusLights.push(light);
    }
  }
  // A ranked output on a physical tray, with five descending bars.
  box(g, 2.45, .12, .98, -.68, .44, 1.12, "stone", .04);
  for (let i = 0; i < 5; i++) {
    const h = [.91,.72,.52,.33,.17][i];
    const bar=box(g, .34, h, .57, -1.58 + i * .45, .50 + h / 2, 1.12, i === 0 ? "rust" : "sage", .028);
    bars.push({bar,height:h});
    box(g, .25, .035, .04, -1.58 + i * .45, .55, 1.43, "paper", .006, false);
  }
  box(g, .79, .11, .77, 1.63, .435, 1.12, "ink", .035);
  documentSheet(g, 1.63, .50, 1.12, .06);
  return {statusLights,bars};
}

function buildWorld(scene) {
  const world = group(scene);
  world.name = "Field atlas";
  // One continuous raised substrate; no floating districts.
  box(world, 14.35, .36, 9.75, 0, .02, 0, "stone", .14);
  box(world, 14.10, .11, 9.50, 0, -.215, 0, "ink", .05);
  box(world, 14.04, .13, 9.44, 0, -.325, 0, "sand", .06);
  const grid = [];
  for (let x = -6.8; x <= 6.8; x += .4) grid.push(v(x,.201,-4.62),v(x,.201,4.62));
  for (let z = -4.6; z <= 4.6; z += .4) grid.push(v(-6.94,.201,z),v(6.94,.201,z));
  lines(world, grid, 0x909b8d, .30);
  // The centre is intentionally open; the engraved compass belongs to the atlas.
  cylinder(world, .79, .055, 0, .2275, 0, "stone", 48);
  const compass = mesh(world, new THREE.TorusGeometry(.64,.017,8,48), "fern", 0, .27,0,false);
  compass.rotation.x = -Math.PI / 2;
  lines(world, [v(-.57,.272,0),v(.57,.272,0),v(0,.272,-.57),v(0,.272,.57)], C.fern, .7);
  const needle = mesh(world,new THREE.ConeGeometry(.12,.58,3),"rust",0,.293,0,false);
  needle.rotation.set(Math.PI/2,0,-Math.PI/5);
  plaque(world, "FIELD ATLAS", 1.75, .29, 0, .205, .96, { horizontal: true });
  const pickables = [];
  const a = station(world, -3.75, -2.65, 1, "DOCUMENTS", "paper", pickables);
  const b = station(world, 3.75, -2.65, 2, "CONTEXT", "paper", pickables);
  const c = station(world, 3.75, 2.65, 3, "APPROVAL", "paper", pickables);
  const d = station(world, -3.75, 2.65, 4, "PRODUCTION", "paper", pickables);
  const archive=archiveStation(a), context=contextStation(b);
  const gate = approvalStation(c);
  const delivery = deliveryStation(d);

  // A single, continuous arclength-parametrised rail. The gate is at x=3.75.
  const path = new THREE.CurvePath();
  const p = (x,z) => v(x,.455,z);
  path.add(new THREE.LineCurve3(p(-6.3,-2.65),p(5.87,-2.65)));
  path.add(new THREE.QuadraticBezierCurve3(p(5.87,-2.65),p(6.58,-2.65),p(6.58,-1.94)));
  path.add(new THREE.LineCurve3(p(6.58,-1.94),p(6.58,1.94)));
  path.add(new THREE.QuadraticBezierCurve3(p(6.58,1.94),p(6.58,2.65),p(5.87,2.65)));
  path.add(new THREE.LineCurve3(p(5.87,2.65),p(-6.3,2.65)));
  mesh(world, new THREE.TubeGeometry(path, 160, .047, 10, false), "rust", 0, 0, 0);
  for (let i = 0; i <= 46; i++) {
    const pos = path.getPointAt(i / 46);
    const onPad = Math.abs(pos.z) > 2.1 && Math.abs(pos.x) > 1.23 && Math.abs(pos.x) < 6.29;
    if (!onPad) cylinder(world, .044, .24, pos.x, .32, pos.z, "ink", 10);
  }
  const token = group(world);
  box(token, .33, .128, .25, 0, 0, 0, "rust", .034);
  box(token, .22, .040, .17, 0, .068, 0, "pale", .012, false);
  plaque(token, "R-021", .20, .082, 0,.09,0,{ horizontal:true });
  const tokenBody = token.children[0];
  const records = Array.from({ length:12 }, (_, i) => {
    const parcel = group(world);
    box(parcel, .55, .20, .40, 0, 0, 0, "white", .045);
    plaque(parcel, String(i + 1).padStart(2, "0"), .37, .24, 0, .106, 0, { horizontal:true });
    parcel.visible = false;
    return parcel;
  });
  const holdPad = box(world, 1.05, .10, .75, 4.65, .43, 3.83, "ink", .04);
  holdPad.userData.shot = 5;
  pickables.push(holdPad);
  plaque(world, "HOLD", .66, .20, 4.65, .49, 3.83, { horizontal:true, dark:true });
  const fractionNear = (x,z) => {
    let best = 0, distance = Infinity;
    for (let i = 0; i <= 1500; i++) {
      const p = path.getPointAt(i / 1500);
      const d = (p.x-x)**2 + (p.z-z)**2;
      if (d < distance) { distance = d; best = i / 1500; }
    }
    return best;
  };
  const positions = {
    start: fractionNear(-5.75,-2.65), archive: fractionNear(-3.75,-2.65), context: fractionNear(3.75,-2.65),
    waiting: fractionNear(4.65,2.65), end: fractionNear(-3.75,2.65),
  };
  if (!(positions.start < positions.archive && positions.archive < positions.context
      && positions.context < positions.waiting && positions.waiting < positions.end)) {
    throw new Error("Record waypoints must follow the rail in order.");
  }
  const held = path.getPointAt(positions.waiting);
  if (held.x < 4.5 || Math.abs(held.z-2.65)>.02) throw new Error("Record is not clear of the gate's swing.");
  return { world, path, token, tokenBody, records, holdPad, positions, gate, archive, context, delivery, stations:[a,b,c,d], pickables };
}

function batchStatic(model) {
  const dynamic = new Set([
    ...model.pickables, model.gate.indicator, model.archive.scanner, model.context.ringDot,
    ...model.context.pulses.map(p => p.pulse), ...model.delivery.statusLights,
    ...model.delivery.bars.map(b => b.bar), ...model.stations.map(s => s.userData.highlight),
  ]);
  for (const root of [model.token, ...model.records, ...model.gate.wings]) root.traverse(o => dynamic.add(o));
  model.world.updateMatrixWorld(true);
  const buckets = new Map();
  model.world.traverse(o => {
    if (!o.isMesh || dynamic.has(o) || o.material.transparent || Array.isArray(o.material)) return;
    const key = [o.material.uuid, o.castShadow, o.receiveShadow].join("/");
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(o);
  });
  for (const meshes of buckets.values()) {
    if (meshes.length < 2) continue;
    const copies = meshes.map(o => {
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      return g.applyMatrix4(o.matrixWorld);
    });
    const merged = mergeGeometries(copies, false);
    copies.forEach(g => g.dispose());
    if (!merged) continue;
    const first = meshes[0];
    const batch = new THREE.Mesh(merged, first.material);
    batch.name = "Static " + first.material.uuid.slice(0,8);
    batch.castShadow = first.castShadow; batch.receiveShadow = first.receiveShadow;
    model.world.add(batch);
    meshes.forEach(o => o.removeFromParent());
  }
}

// Parallel projection and one fixed orientation keep every station in the same world.
const SHOTS = [
  { look:[0,.25,0], height:13.1, width:19.8 },
  { look:[-3.75,.72,-2.65], height:5.8, width:8.0 },
  { look:[3.75,.75,-2.65], height:5.8, width:8.0 },
  { look:[3.74,.91,2.65], height:5.5, width:7.8 },
  { look:[-3.75,.78,2.65], height:5.8, width:8.0 },
];

export function createAtlas(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setClearColor(0xf2efe6, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, .15, 90);
  // Baked studio environment: broad, restrained reflections on lacquer and brass.
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x6d7869);
  for (const [pos,size,color] of [
    [[-4,6,3],[6,5],[2.7,2.4,1.9]],
    [[5,3,-3],[3,6],[1.1,1.4,1.3]],
  ]) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(...size),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(...color), toneMapped: false }));
    panel.position.set(...pos); panel.lookAt(0,0,0); envScene.add(panel);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(envScene, .035);
  scene.environment = environment.texture;
  scene.environmentIntensity = .48;
  pmrem.dispose();
  envScene.traverse(obj => { if (obj.isMesh) { obj.geometry.dispose(); obj.material.dispose(); } });
  const fill = new THREE.HemisphereLight(0xfff8e5, 0x718471, 1.08);
  scene.add(fill);
  const sun = new THREE.DirectionalLight(0xffeedb, 2.96);
  sun.position.set(-7, 13, 8);
  sun.castShadow = true;
  const shadowSize = canvas.parentElement.clientWidth < 600 ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: .5, far: 35 });
  sun.shadow.normalBias = .025;
  sun.shadow.bias = -.00012;
  scene.add(sun);
  scene.add(sun.target);
  const rim = new THREE.DirectionalLight(0xd6e0cf,.42);
  rim.position.set(8,4,-6); scene.add(rim);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(90,90), new THREE.ShadowMaterial({ opacity:.20 }));
  ground.rotation.x = -Math.PI/2; ground.position.y = -.40; ground.receiveShadow = true;
  scene.add(ground);
  const model = buildWorld(scene);
  batchStatic(model);
  const ray = new THREE.Raycaster(), pointer = new THREE.Vector2();
  const lookAt = new THREE.Vector3(), target = new THREE.Vector3();
  const direction = v(1,1,1).normalize(), up = v(0,1,0);
  let aspect = 1, width = 0, height = 0, lastRecord, lastGate, lastActivity;
  let viewHeight = 13.1, viewYaw = 0, firstFrame = true, lastMachine = 0, renderedDelivered = false, renderedFlagged = false, recordCount = 0, frontProgress = 0;
  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return false;
    if (Math.abs(rect.width-width)<.5 && Math.abs(rect.height-height)<.5) return false;
    width = rect.width; height = rect.height; aspect = width / height;
    // Limit pixels instead of multiplying by every device pixel ratio.
    const scale = Math.min(devicePixelRatio || 1, 1.65, Math.sqrt(1_450_000/(width*height)));
    renderer.setSize(Math.round(width*scale), Math.round(height*scale), false);
    return true;
  }
  function draw({ progress = 0, record = model.positions.start, gate = 0, delivered = false,
    immediate = false, hover = 0, yaw = 0, dragging = false, dt = 1/60, activity = 0, activityProgress = 0, blocked = false, flagged = false,
    shift = null, reduced = false } = {}) {
    const resized = resize();
    if (!width || !height) return false;
    progress = clamp(immediate ? Math.round(progress) : progress, 0, 4);
    const lo = Math.floor(progress), hi = Math.min(4, lo+1), t = smooth(progress-lo);
    target.fromArray(SHOTS[lo].look).lerp(v(...SHOTS[hi].look), t);
    const fromHeight = Math.max(SHOTS[lo].height, SHOTS[lo].width/aspect);
    const toHeight = Math.max(SHOTS[hi].height, SHOTS[hi].width/aspect);
    let targetHeight = fromHeight + (toHeight-fromHeight)*t;
    if (shift) { target.set(3.15,.65,0); targetHeight = Math.max(9.2,11.2/aspect); }
    const alpha = immediate || resized || firstFrame ? 1 : 1-Math.exp(-14*dt);
    lookAt.lerp(target, alpha);
    viewHeight += (targetHeight-viewHeight)*alpha;
    viewYaw += (yaw-viewYaw)*(dragging ? 1 : alpha);
    const settling = lookAt.distanceTo(target)>.002 || Math.abs(targetHeight-viewHeight)>.002 || Math.abs(yaw-viewYaw)>.001;
    if (!settling) { lookAt.copy(target); viewHeight=targetHeight; viewYaw=yaw; }
    camera.left = -viewHeight*aspect/2; camera.right = viewHeight*aspect/2;
    camera.top = viewHeight/2; camera.bottom = -viewHeight/2;
    camera.updateProjectionMatrix();
    camera.position.copy(direction).applyAxisAngle(up,viewYaw).multiplyScalar(30).add(lookAt);
    camera.lookAt(lookAt);
    firstFrame = false;
    model.token.visible = !shift;
    model.records.forEach(parcel => { parcel.visible = false; });
    recordCount = 0;
    frontProgress = shift?.jobs[0]?.p || 0;
    if (shift) {
      const displayRecord = (job, fraction, outgoing = null) => {
        const parcel = model.records[job.id - 1];
        parcel.visible = true; recordCount++;
        parcel.position.copy(model.path.getPointAt(clamp(fraction,0,1)));
        parcel.position.y += .15;
        parcel.rotation.y = Math.atan2(model.path.getTangentAt(clamp(fraction,0,1)).x, model.path.getTangentAt(clamp(fraction,0,1)).z) - Math.PI/2;
        parcel.children[0].material = job.checked ? job.type === "conflict" ? signal : deliveredSignal : job.hint ? uncertainSignal : mats.white;
        if (outgoing?.action === "hold") parcel.position.z += (reduced ? 1 : outgoing.t) * 1.18;
        if (outgoing?.action === "ship") parcel.children[0].material = job.type === "conflict" ? signal : deliveredSignal;
      };
      for (const job of shift.jobs) {
        const p = reduced ? Math.floor(job.p * 4) / 4 : job.p;
        displayRecord(job, model.positions.start + (model.positions.waiting-model.positions.start) * p);
      }
      if (shift.out) {
        const out = shift.out;
        const travel = reduced ? 1 : clamp((out.t-.2)/.8,0,1);
        displayRecord(out, model.positions.waiting + (out.action === "ship" ? (model.positions.end-model.positions.waiting)*travel : 0), out);
      }
      gate = shift.out?.action === "ship" ? reduced ? 1 : clamp(shift.out.t/.2,0,1) : 0;
      delivered = shift.lastOutcome === "good" || shift.lastOutcome === "bad";
      flagged = shift.lastOutcome === "bad";
      blocked = shift.jam;
      activity = shift.checking ? 2 : shift.out?.action === "ship" ? 4 : 0;
      activityProgress = reduced ? 1 : shift.checking ? 1-shift.checking : shift.out?.t || 0;
    }
    const pos = model.path.getPointAt(clamp(record,0,1));
    const tangent = model.path.getTangentAt(clamp(record,0,1));
    model.token.position.copy(pos); model.token.position.y += .111;
    model.token.rotation.y = Math.atan2(tangent.x, tangent.z) - Math.PI/2;
    model.tokenBody.material = delivered && !flagged ? deliveredSignal : signal;
    model.gate.wings[0].rotation.y = gate * Math.PI / 2;
    model.gate.wings[1].rotation.y = -gate * Math.PI / 2;
    model.gate.indicator.material = delivered && !flagged ? deliveredSignal : signal;
    model.delivery.statusLights.forEach(m => { m.material = delivered ? flagged ? signal : deliveredSignal : mats.sand; });
    const scanning = shift ? reduced ? 0 : Math.max(0,...shift.jobs.map(job=>1-Math.abs(job.p-.14)*12))
      : activity === 1 ? Math.sin(Math.PI*activityProgress) : Math.max(0,1-Math.abs(record-model.positions.archive)*70)*.2;
    model.archive.scanner.material = scanning > .15 ? signal : mats.rust;
    model.archive.scanner.position.y = .879 - scanning*.14;
    model.archive.scannerLight.intensity = scanning * .85;
    const contextProgress = activity === 2 ? activityProgress : record >= model.positions.context ? 1 : 0;
    model.context.pulses.forEach(({pulse,curve},i) => {
      const p = clamp(contextProgress*1.33-i*.075,0,1);
      pulse.position.copy(curve.getPointAt(p)); pulse.position.y += .047;
      pulse.visible = activity === 2 || (blocked && i === 2);
    });
    const angle = contextProgress*Math.PI*1.5;
    model.context.ringDot.position.set(Math.cos(angle)*.43,1.05,.97+Math.sin(angle)*.43);
    model.context.ringDot.material = blocked ? signal : mats.rust;
    for (const [i,{bar,height}] of model.delivery.bars.entries()) {
      const activation = activity === 4 ? .2+.8*smooth(clamp((activityProgress-i*.08)/.68,0,1)) : delivered ? 1 : .2;
      bar.scale.y = activation;
      bar.position.y = .50 + height*activation/2;
    }
    model.stations.forEach((s,i) => {
      s.userData.highlight.material = shift && ((i === 1 && (shift.jam || shift.checking)) || (i === 2 && shift.jobs[0]?.p === 1))
        ? uncertainSignal : (hover === i+1 || (!shift && Math.round(progress) === i+1)) ? mats.rust : mats.sage;
    });
    model.holdPad.material = hover === 5 ? uncertainSignal : mats.ink;
    if (shift || record !== lastRecord || gate !== lastGate || activityProgress !== lastActivity) {
      renderer.shadowMap.needsUpdate = true;
      lastRecord = record; lastGate = gate; lastActivity = activityProgress;
    }
    renderer.render(scene, camera);
    lastMachine = activity;
    renderedDelivered = delivered; renderedFlagged = delivered && flagged;
    return settling;
  }
  function pick(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    pointer.set((clientX-rect.left)/rect.width*2-1, -(clientY-rect.top)/rect.height*2+1);
    ray.setFromCamera(pointer, camera);
    return ray.intersectObjects(model.pickables, false)[0]?.object.userData.shot ?? null;
  }
  return {
    draw, pick, positions: model.positions,
    stats: () => ({
      drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
      geometries: renderer.info.memory.geometries, revision: THREE.REVISION,
      gateAngle: model.gate.wings[0].rotation.y.toFixed(3),
      tokenX: model.token.position.x.toFixed(3), tokenZ: model.token.position.z.toFixed(3),
      projection:"orthographic", yaw:viewYaw.toFixed(3), viewHeight:viewHeight.toFixed(3),
      cameraX:lookAt.x.toFixed(3), activity:lastMachine,
      tokenScreenX:model.token.position.clone().project(camera).x.toFixed(3),
      tokenScreenY:model.token.position.clone().project(camera).y.toFixed(3),
      delivered:renderedDelivered, flagged:renderedFlagged,
      recordCount,
      frontProgress:frontProgress.toFixed(3),
      contextScreenX:model.stations[1].position.clone().add(v(0,.6,0)).project(camera).x.toFixed(3),
      contextScreenY:model.stations[1].position.clone().add(v(0,.6,0)).project(camera).y.toFixed(3),
      gateScreenX:model.stations[2].position.clone().add(v(0,.6,0)).project(camera).x.toFixed(3),
      gateScreenY:model.stations[2].position.clone().add(v(0,.6,0)).project(camera).y.toFixed(3),
      holdScreenX:model.holdPad.position.clone().project(camera).x.toFixed(3),
      holdScreenY:model.holdPad.position.clone().project(camera).y.toFixed(3),
    }),
    dispose: () => { environment.dispose(); renderer.dispose(); },
  };
}
