import { dressCharacter, dressSet } from "./scenery";
import * as T from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { SceneState } from "./stage";
import { forecast, money, wallet } from "./story";

const shots = [
  {
    x: -3.7,
    z: 3.2,
    yaw: -0.18,
    elevation: 0.24,
    distance: 4.85,
    actor: [-4.64, 0.17, 3.52, 0.47],
  },
  {
    x: -16.1,
    z: 13.2,
    yaw: 0.03,
    elevation: 0.33,
    distance: 4.72,
    actor: [-15.47, 0.23, 13.64, -0.91],
  },
  {
    x: 17.55,
    z: -0.28,
    yaw: 0.47,
    elevation: 0.2,
    distance: 5.04,
    actor: [16.68, 0.1, 0.41, 2.02],
  },
  {
    x: 16.76,
    z: 15.52,
    yaw: -0.16,
    elevation: 0.36,
    distance: 6.4,
    actor: [15.5, 0.066, 15.78, 0.12],
  },
];

function release(root: T.Object3D) {
  const textures = new Set<T.Texture>();
  root.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return;
    if (mesh instanceof T.InstancedMesh) mesh.dispose();
    mesh.geometry.dispose();
    if (mesh instanceof T.SkinnedMesh) mesh.skeleton.dispose();
    for (const mat of [mesh.material].flat()) {
      for (const value of Object.values(mat)) if (value instanceof T.Texture) textures.add(value);
      mat.dispose();
    }
  });
  for (const map of textures) {
    map.dispose();
    if (typeof ImageBitmap !== "undefined" && map.image instanceof ImageBitmap) map.image.close();
  }
}

function actor(model: GLTF, clip: string) {
  const mixer = new T.AnimationMixer(model.scene);
  const rest = T.AnimationClip.findByName(model.animations, "Idle");
  const gesture = T.AnimationClip.findByName(model.animations, clip);
  if (!rest || !gesture) throw new Error("Missing character animation");
  const idle = mixer.clipAction(rest).play();
  const action = mixer.clipAction(gesture);
  action.setLoop(T.LoopOnce, 1);
  action.clampWhenFinished = true;
  mixer.addEventListener("finished", () => idle.reset().play().crossFadeFrom(action, 0.25, false));
  return {
    mixer,
    move(x: number, y: number, z: number, yaw: number) {
      model.scene.position.set(x, y, z);
      model.scene.rotation.y = yaw;
    },
    react() {
      action.reset().play().crossFadeFrom(idle, 0.22, false);
    },
  };
}

function display(world: T.Object3D) {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 384;
  const ctx = canvas.getContext("2d")!;
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.flipY = false;
  for (const name of ["Financial_Mirror_Screen", "Group_Fund_Screen", "Travel_Departure_Screen"]) {
    const mesh = world.getObjectByName(name);
    if (mesh instanceof T.Mesh) {
      const previous = mesh.material;
      mesh.material = new T.MeshBasicMaterial({ map: texture });
      previous.map?.dispose();
      previous.dispose();
    }
  }
  return ({ stop, choice, unexpected }: SceneState) => {
    const { amount, balance } = forecast(choice, unexpected);
    ctx.fillStyle = "#084f49";
    ctx.fillRect(0, 0, 768, 384);
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffce68";
    ctx.font = "bold 46px Arial";
    ctx.fillText(["VÍ CỦA AN", "QUỸ CHUYẾN ĐI", "", "CUỐI THÁNG"][stop], 384, 105);
    ctx.fillStyle = "#fffce9";
    ctx.font = "bold 88px Arial";
    ctx.fillText(money([wallet, amount, 0, balance][stop]), 384, 225);
    ctx.font = "36px Arial";
    ctx.fillText("RIVERSIDE   /   MÔ PHỎNG", 384, 324);
    texture.needsUpdate = true;
  };
}

export async function mount(
  canvas: HTMLCanvasElement,
  read: () => SceneState,
  signal: AbortSignal,
) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(40, 1, 0.08, 80);
  const sun = new T.DirectionalLight(0xffebc6, 2.55);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 35 });
  sun.shadow.normalBias = 0.012;
  sun.shadow.bias = -0.00015;
  scene.add(sun, sun.target, new T.HemisphereLight(0xfff8ef, 0xccbaad, 1.54));
  scene.background = new T.Color(0xfff2dc);
  scene.fog = new T.FogExp2(0xfff2dc, 0.041);
  let dirty = true;
  const resize = new ResizeObserver(() => {
    dirty = true;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    const wide = w > 750 && w > h;
    camera.fov = Math.min(78, Math.max(40, (44 * h) / w));
    camera.setViewOffset(w, h, wide ? -Math.min(0.18 * w, 245) : 0, wide ? 0 : -h * 0.055, w, h);
  });
  resize.observe(canvas);
  signal.addEventListener(
    "abort",
    () => {
      resize.disconnect();
      renderer.setAnimationLoop(null);
      sun.shadow.dispose();
      release(scene);
      renderer.dispose();
    },
    { once: true },
  );

  const loader = new GLTFLoader().setPath("/ledger-game/");
  const models = await Promise.all(
    [
      "bank-world",
      "npcs/npc-avatar-an",
      "npcs/npc-avatar-friend-b",
      "bank-avatar-merchant-lan",
      "props/prop-travel-bus",
    ].map(async (file) => {
      const model = await loader.loadAsync(file + ".glb");
      if (signal.aborted) release(model.scene);
      else scene.add(model.scene);
      return model;
    }),
  );
  if (signal.aborted) return;
  const [world, student, companion, merchant, shuttle] = models;
  const bus = shuttle.scene;
  bus.rotation.y = Math.PI;
  bus.traverse((part) => {
    if (!(part instanceof T.Mesh)) return;
    if (part.material.name === "District / ivory") part.material.color.set(0xffb226);
    if (part.material.name === "District / glass_pane") {
      part.material.color.set(0x184454);
      part.material.opacity = 0.92;
    }
  });
  dressSet(scene);
  const fit = [
    dressCharacter(student.scene, "an"),
    dressCharacter(companion.scene, "friend"),
    dressCharacter(merchant.scene, "lan"),
  ];
  scene.traverse((mesh) => {
    if (mesh instanceof T.Mesh) {
      if (mesh.material.name === "District / cyan_glow") {
        mesh.material.color.set(0x204b48);
        mesh.material.emissive.set(0x122316);
      }
      mesh.castShadow = !mesh.material.transparent;
      mesh.receiveShadow = true;
    }
  });
  const updateBoard = display(world.scene);
  const an = actor(student, "Talk_Gesture");
  const friend = actor(companion, "Talk_Gesture");
  const lan = actor(merchant, "Interact_Terminal");
  friend.move(-16.87, 0.23, 13.61, 0.92);
  lan.move(17.65, 0.1, -1.66, -0.2);
  merchant.scene.scale.y = 1.06;

  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let offset = 0,
    angle = 0,
    lift = 0,
    start = 0,
    last = 0;
  let previous: SceneState | undefined;
  function rotate(delta: number) {
    dirty = true;
    offset = T.MathUtils.clamp(offset + delta, -0.32, 0.32);
  }
  canvas.addEventListener(
    "pointerdown",
    (event) => {
      canvas.setPointerCapture(event.pointerId);
      start = event.clientX;
    },
    { signal },
  );
  canvas.addEventListener(
    "pointermove",
    (event) => {
      if (canvas.hasPointerCapture(event.pointerId)) {
        rotate((start - event.clientX) * 0.005);
        start = event.clientX;
      }
    },
    { signal },
  );
  canvas.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        rotate(event.key === "ArrowLeft" ? -0.1 : 0.1);
      }
    },
    { signal },
  );

  renderer.setAnimationLoop((time) => {
    const dt = Math.max(0, Math.min(0.05, (time - last) / 1000));
    last = time;
    const current = read();
    const shot = shots[current.stop];
    const still = calm.matches;
    const changed =
      previous?.stop !== current.stop ||
      previous.choice !== current.choice ||
      previous.unexpected !== current.unexpected;
    if (still && !changed && !dirty) return;
    dirty = !still;
    if (previous?.stop !== current.stop) {
      offset = 0;
      angle = -0.18;
      lift = 1;
      const [x, y, z, facing] = shot.actor;
      an.move(x, y, z, facing);
      sun.target.position.set(shot.x, 0, shot.z);
      sun.position.set(shot.x - 5, 9, shot.z + 4);
      sun.color.set(current.stop === 3 ? 0xffc079 : 0xffebc6);
    }
    if (changed) {
      updateBoard(current);
      if (!calm.matches) [an, friend, lan, an][current.stop].react();
      previous = current;
    }
    lift = still ? 0 : T.MathUtils.damp(lift, 0, 3, dt);
    angle = still ? offset : T.MathUtils.damp(angle, offset, 7, dt);
    bus.visible = current.stop === 3;
    bus.position.set(20.34 + lift * 10, 0.055, 17.64);
    const yaw = shot.yaw + (current.stop === 3 ? angle * 0.5 : angle);
    const pitch = shot.elevation + lift * 0.13;
    const radius = shot.distance + lift * 0.85;
    camera.position.setFromSphericalCoords(radius, Math.PI / 2 - pitch, yaw);
    camera.position.x += shot.x;
    camera.position.z += shot.z;
    camera.position.y += 1.18;
    camera.lookAt(shot.x, 1.18, shot.z);
    for (const person of [an, friend, lan]) person.mixer.update(still ? 0 : dt);
    fit.forEach((adjust) => adjust());
    renderer.render(scene, camera);
  });
}
