"use client";

import { useEffect, useRef } from "react";
import {
  ACESFilmicToneMapping,
  BackSide,
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  LatheGeometry,
  LineBasicMaterial,
  LineSegments,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  Vector2,
  WebGLRenderer,
  type WebGLRenderTarget,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const ORANGE = 0xff6a2c;
const TEAL = 0x33cfd6;

// A turned ring with chamfered edges. Each profile edge is lathed on its own so
// the chamfers catch light as crisp lines while the circumference stays smooth.
function ringGeometry(radius: number, width: number, depth: number) {
  const w = width / 2;
  const d = depth / 2;
  const c = Math.min(width, depth) * 0.28;
  const profile = [
    [-w, -d + c],
    [-w, d - c],
    [-w + c, d],
    [w - c, d],
    [w, d - c],
    [w, -d + c],
    [w - c, -d],
    [-w + c, -d],
  ].map(([x, y]) => new Vector2(radius + x, y));
  const faces = profile.map((p, i) => new LatheGeometry([profile[(i + 1) % profile.length], p], 144));
  const merged = mergeGeometries(faces);
  faces.forEach((f) => f.dispose());
  merged.rotateX(Math.PI / 2);
  return merged;
}

// The room the metal reflects: near-black with a few coloured soft boxes.
function environment(renderer: WebGLRenderer): WebGLRenderTarget {
  const room = new Scene();
  const owned: (BufferGeometry | Material)[] = [];
  const add = (
    color: number,
    power: number,
    size: [number, number],
    at: [number, number, number]
  ) => {
    const geometry = new PlaneGeometry(...size);
    const material = new MeshBasicMaterial({
      color: new Color(color).multiplyScalar(power),
      side: DoubleSide,
    });
    const panel = new Mesh(geometry, material);
    panel.position.set(...at);
    panel.lookAt(0, 0, 0);
    room.add(panel);
    owned.push(geometry, material);
  };
  const shellGeometry = new SphereGeometry(20, 24, 16);
  const shellMaterial = new MeshBasicMaterial({ color: 0x0b0d13, side: BackSide });
  room.add(new Mesh(shellGeometry, shellMaterial));
  owned.push(shellGeometry, shellMaterial);

  add(ORANGE, 7, [6, 9], [-9, -3, 3]);
  add(TEAL, 6, [6, 9], [9, 4, 2]);
  add(0xfff1e6, 3.2, [14, 1.2], [0, 9, 4]);
  add(0xdfe8ff, 0.9, [9, 3.5], [1, 3, 10]);
  add(0xaab4c8, 0.45, [6, 6], [-4, -3, 9]);
  add(0xffb07a, 2, [8, 0.6], [-2, -9, -2]);

  const pmrem = new PMREMGenerator(renderer);
  const target = pmrem.fromScene(room, 0.03);
  pmrem.dispose();
  owned.forEach((o) => o.dispose());
  return target;
}

// Viewfinder frame: a faint 16:9 outline with brighter corner brackets.
function frame(width: number, color: number) {
  const x = width / 2;
  const y = (width * 9) / 32;
  const t = width * 0.14;
  const outline = [-x, -y, x, -y, x, -y, x, y, x, y, -x, y, -x, y, -x, -y];
  const corners: number[] = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const cx = sx * (x + 0.045);
      const cy = sy * (y + 0.045);
      corners.push(cx, cy, cx - sx * t, cy, cx, cy, cx, cy - sy * t);
    }
  }
  const group = new Group();
  for (const [points, opacity] of [
    [outline, 0.22],
    [corners, 0.85],
  ] as const) {
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      "position",
      new Float32BufferAttribute(
        points.flatMap((v, i) => (i % 2 ? [v, 0] : [v])),
        3
      )
    );
    group.add(
      new LineSegments(geometry, new LineBasicMaterial({ color, transparent: true, opacity }))
    );
  }
  return group;
}

function build() {
  const scene = new Scene();
  const rig = new Group();
  scene.add(rig);

  const graphite = new MeshStandardMaterial({ color: 0x8b919d, metalness: 1, roughness: 0.3 });
  const titanium = new MeshStandardMaterial({ color: 0xd4d7de, metalness: 1, roughness: 0.2 });
  const copper = new MeshStandardMaterial({ color: 0xe0a27c, metalness: 1, roughness: 0.24 });

  const outer = new Group();
  const middle = new Group();
  const innerRing = new Group();
  const lens = new Group();
  rig.add(outer);
  outer.add(middle);
  middle.add(innerRing);
  innerRing.add(lens);

  outer.add(new Mesh(ringGeometry(1.72, 0.1, 0.1), graphite));
  middle.add(new Mesh(ringGeometry(1.43, 0.045, 0.085), titanium));
  innerRing.add(new Mesh(ringGeometry(1.15, 0.07, 0.05), copper));
  lens.add(new Mesh(ringGeometry(0.76, 0.12, 0.13), graphite));
  lens.add(new Mesh(ringGeometry(0.64, 0.018, 0.17), titanium));

  // Gimbal pivots: each pin sits on the axis the next ring turns around.
  const pin = new CylinderGeometry(0.028, 0.028, 1, 16);
  const addPins = (parent: Group, from: number, to: number, axis: "x" | "y") => {
    for (const side of [-1, 1]) {
      const m = new Mesh(pin, titanium);
      m.scale.y = to - from;
      const at = (side * (from + to)) / 2;
      if (axis === "x") {
        m.rotation.z = Math.PI / 2;
        m.position.x = at;
      } else m.position.y = at;
      parent.add(m);
    }
  };
  addPins(outer, 1.45, 1.68, "x");
  addPins(middle, 1.18, 1.41, "y");
  addPins(innerRing, 0.82, 1.12, "x");

  // Focus-scale ticks on the outer ring, with one orange index mark.
  const tickGeometry = new BoxGeometry(0.008, 1, 0.006);
  const tickMaterial = new MeshBasicMaterial({ color: 0x8a8f98 });
  const ticks = new InstancedMesh(tickGeometry, tickMaterial, 90);
  const dummy = new Object3D();
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2;
    const long = i % 9 === 0;
    const r = 1.72;
    dummy.position.set(Math.cos(a) * r, Math.sin(a) * r, 0.054);
    dummy.rotation.z = a - Math.PI / 2;
    dummy.scale.set(1, long ? 0.075 : 0.036, 1);
    dummy.updateMatrix();
    ticks.setMatrixAt(i, dummy.matrix);
  }
  outer.add(ticks);
  const index = new Mesh(new BoxGeometry(0.035, 0.15, 0.012), new MeshBasicMaterial({ color: ORANGE }));
  index.position.set(0, 1.72, 0.058);
  outer.add(index);

  // Lens element: a shallow dome, mostly reflection.
  const glass = new Mesh(
    new SphereGeometry(1.2, 48, 16, 0, Math.PI * 2, 0, Math.asin(0.62 / 1.2)),
    new MeshPhysicalMaterial({
      color: 0x0c1c24,
      metalness: 0.2,
      roughness: 0.06,
      transparent: true,
      opacity: 0.42,
      clearcoat: 1,
      iridescence: 1,
      iridescenceIOR: 1.6,
      envMapIntensity: 1.6,
      depthWrite: false,
      side: DoubleSide,
    })
  );
  glass.rotation.x = Math.PI / 2;
  glass.position.z = -1.2 * Math.cos(Math.asin(0.62 / 1.2));
  lens.add(glass);

  const frames = [
    { mesh: frame(0.92, TEAL), at: [1.35, 1.5, 0.5] as const },
    { mesh: frame(1.2, ORANGE), at: [-1.2, -1.55, 0.9] as const },
    { mesh: frame(0.7, 0xf2efe8), at: [1.75, -1.15, -1.3] as const },
  ];
  frames.forEach(({ mesh, at }) => {
    mesh.position.set(at[0], at[1], at[2]);
    scene.add(mesh);
  });

  const warm = new DirectionalLight(ORANGE, 2.2);
  warm.position.set(-4, -2, 3);
  const cool = new DirectionalLight(TEAL, 2);
  cool.position.set(4, 3, 2);
  scene.add(warm, cool);

  return { scene, rig, middle, innerRing, lens, frames };
}

export function Gyroscope() {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    const section = host?.closest("section");
    if (!host || !section) return;

    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    } catch {
      return;
    }
    const canvas = renderer.domElement;
    canvas.style.cssText = "display:block;width:100%;height:100%";
    host.appendChild(canvas);
    renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1));
    renderer.toneMapping = ACESFilmicToneMapping;

    const { scene, rig, middle, innerRing, lens, frames } = build();
    let env = environment(renderer);
    scene.environment = env.texture;

    const camera = new PerspectiveCamera(30, 1, 0.1, 50);
    camera.position.z = 10.5;

    const pointer = new Vector2();
    const lean = new Vector2();
    let time = 4;
    let last = 0;
    let onScreen = true;
    let lost = false;

    const render = (now: number) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      time += dt;
      lean.lerp(pointer, Math.min(1, dt * 3));
      const p = Math.min(1, Math.max(0, window.scrollY / (section.offsetHeight || 1)));

      rig.rotation.set(
        0.22 + Math.sin(time * 0.19) * 0.07 + lean.y * 0.14 + p * 0.5,
        -0.5 + Math.sin(time * 0.13) * 0.2 + lean.x * 0.18 + p * 1.4,
        time * 0.025
      );
      rig.position.y = p * 1.1;
      middle.rotation.x = 0.45 + Math.sin(time * 0.23) * 0.4;
      innerRing.rotation.y = -0.55 + Math.sin(time * 0.17 + 1) * 0.5;
      lens.rotation.x = -0.25 + Math.sin(time * 0.29 + 2) * 0.5;
      frames.forEach(({ mesh, at }, i) => {
        const depth = 1 + at[2] * 0.35;
        mesh.position.set(
          at[0] - lean.x * 0.14 * depth,
          at[1] + Math.sin(time * 0.4 + i * 2.1) * 0.07 + lean.y * 0.1 * depth + p * depth * 1.3,
          at[2]
        );
        mesh.rotation.set(lean.y * 0.12, -0.18 + lean.x * 0.2 + p * 0.6, 0);
      });
      canvas.style.opacity = String(Math.max(0, 1 - p * 1.5));
      renderer.render(scene, camera);
      host.setAttribute("data-ready", "");
    };

    const sync = () => {
      last = 0;
      renderer.setAnimationLoop(onScreen && !document.hidden && !lost ? render : null);
    };

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = host;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // Pull back on narrow boxes so the outer ring is never cropped.
      camera.position.z = 10.5 / Math.min(1, camera.aspect / 0.92);
      camera.updateProjectionMatrix();
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(host);
    const io = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      sync();
    });
    io.observe(section);

    const onPointer = (e: PointerEvent) =>
      pointer.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
    const onLost = (e: Event) => {
      e.preventDefault();
      lost = true;
      host.removeAttribute("data-ready");
      sync();
    };
    const onRestored = () => {
      lost = false;
      env.dispose();
      env = environment(renderer);
      scene.environment = env.texture;
      sync();
    };
    window.addEventListener("pointermove", onPointer, { passive: true });
    document.addEventListener("visibilitychange", sync);
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);
    sync();

    return () => {
      renderer.setAnimationLoop(null);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("pointermove", onPointer);
      document.removeEventListener("visibilitychange", sync);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      scene.traverse((o) => {
        const node = o as Partial<Mesh>;
        node.geometry?.dispose();
        const m = node.material;
        if (m) (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose());
        if (o instanceof InstancedMesh) o.dispose();
      });
      env.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      host.removeAttribute("data-ready");
    };
  }, []);

  return <div ref={hostRef} data-hero3d aria-hidden="true" />;
}
