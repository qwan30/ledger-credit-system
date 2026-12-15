import * as T from "three";

type Point = [number, number, number];
type Shape = "box" | "leaf" | "round" | "pot";

export function dressSet(scene: T.Scene) {
  const batches = new Map<T.BufferGeometry, { matrix: T.Matrix4; color: number }[]>();
  const shapes = {
    box: new T.BoxGeometry(),
    leaf: new T.IcosahedronGeometry(1, 0),
    round: new T.SphereGeometry(1, 12, 9),
    pot: new T.CylinderGeometry(1, 0.74, 1, 14),
  };
  const obj = new T.Object3D();
  let seed = 75;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  function add(shape: Shape, color: number, xyz: Point, size: Point, angle = 0) {
    const geometry = shapes[shape];
    const items = batches.get(geometry) ?? [];
    obj.position.set(...xyz);
    obj.scale.set(...size);
    obj.rotation.set(0, 0, angle);
    obj.updateMatrix();
    items.push({ matrix: obj.matrix.clone(), color });
    batches.set(geometry, items);
  }

  function planter(x: number, y: number, z: number, scale = 1) {
    add("pot", 0xb95f3e, [x, y + scale * 0.26, z], [0.31 * scale, 0.52 * scale, 0.31 * scale]);
    add("pot", 0xe5955e, [x, y + scale * 0.49, z], [0.34 * scale, 0.09 * scale, 0.34 * scale]);
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4;
      const r = scale * (0.08 + random() * 0.25);
      const h = scale * (0.17 + random() * 0.29);
      add(
        "leaf",
        [0x278956, 0x6eaf34, 0x176443][i % 3],
        [x + Math.sin(a) * r, y + 0.49 * scale + h * 0.84, z + Math.cos(a) * r],
        [0.114 * scale, h, 0.115 * scale],
        -Math.sin(a) * 0.63,
      );
    }
  }

  function hedge(x: number, z: number, width: number) {
    add("box", 0x226044, [x, 0.54, z], [width, 1, 0.68]);
    for (let i = 0; i < width * 22; i++) {
      const px = x + (random() - 0.5) * width;
      const py = 0.74 + random() * 0.55;
      const pz = z + random() * 0.48;
      add(
        "leaf",
        [0x428046, 0x5fa331, 0x236b41][i % 3],
        [px, py, pz],
        [0.26, 0.23, 0.27],
        random(),
      );
      if (i % 2 === 0)
        add("round", i % 4 ? 0xff769a : 0xffc051, [px, py + 0.13, pz + 0.15], [0.075, 0.076, 0.09]);
    }
  }

  function tree(x: number, z: number) {
    add("pot", 0x794132, [x, 1.4, z], [0.14, 2.8, 0.14]);
    for (let i = 0; i < 55; i++) {
      const a = 2.4 * i;
      const r = random() * 1.75;
      const y = 3.68 - r * 0.54 + random() * 0.85;
      const color = [0x488533, 0x89ad29, 0x397b3c, 0x215b40, 0xdc6138][i % 5];
      add("leaf", color, [x + Math.sin(a) * r, y, z + Math.cos(a) * r], [0.69, 0.53, 0.63], a);
    }
  }

  for (const x of [-6.1, -1.3]) {
    add("box", 0xb17848, [x, 1.94, 1.92], [0.38, 3.8, 0.4]);
    for (const y of [0.34, 0.5, 2.93, 3.09]) add("box", 0xffcb60, [x, y, 1.92], [0.44, 0.08, 0.46]);
    planter(x, 0.125, 2.94, 1.16);
  }
  for (let i = 0; i < 26; i++) {
    add("box", 0x955132, [-6.02 + i * 0.19, 1.68, 1.7], [0.12, 3.22, 0.08]);
  }
  add("box", 0x164a43, [-3.66, 1.68, 1.57], [5, 3.22, 0.14]);
  add("box", 0xe4a23c, [-3.66, 2.97, 1.87], [4.56, 0.045, 0.14]);
  for (const x of [-5.28, -2.04]) {
    add("pot", 0x482f21, [x, 3.1, 2.45], [0.015, 1.7, 0.015]);
    add("round", 0xffd067, [x, 2.24, 2.45], [0.18, 0.24, 0.18]);
  }
  hedge(-16, 9.16, 11);
  hedge(16.85, 11.34, 9);
  hedge(17.5, -2.76, 10);
  for (const [x, z] of [
    [-19, 9],
    [-14.6, 8.7],
    [14.6, 11.2],
    [18, 10.75],
    [14.2, -2.8],
    [20, -2.8],
  ])
    tree(x, z);
  planter(-17.82, 0.16, 10.6, 0.8);
  planter(-14.86, 0.16, 11.25, 0.98);
  planter(19.34, 0.066, 15.23);
  planter(13.5, 0.066, 14.83, 1.15);
  planter(15.75, 0.1, -0.27, 1.26);
  planter(19.62, 0.1, -0.19, 0.92);

  for (let i = 0; i < 4; i++) {
    add("box", 0xae6b36, [13.4 + i * 0.88, 1.15, -2.04], [0.84, 2.4, 0.16]);
  }
  tree(13.6, -1);
  for (let i = 0; i < 15; i++) {
    const x = 15.95 + i * 0.25;
    const color = i % 2 ? 0xffefcd : 0xf25825;
    add("box", color, [x, 2.64, -0.04], [0.25, 0.29, 0.16]);
    add("round", color, [x, 2.5, -0.04], [0.125, 0.112, 0.08]);
  }
  for (let i = 0; i < 17; i++) {
    add("box", 0xba6a3a, [16.23 + i * 0.184, 0.66, -0.38], [0.162, 0.92, 0.06]);
  }
  for (const [i, x] of [16.52, 17.28, 18.04].entries()) {
    for (let j = 0; j < 17; j++) {
      const r = Math.sqrt(j) * 0.06;
      const px = x + r * Math.sin(2.4 * j);
      const pz = -0.92 + r * Math.cos(2.4 * j);
      add(
        "round",
        [0xff9f0f, 0x97c831, 0xef4021][i],
        [px, 1.61 - 0.58 * r, pz],
        [0.079, 0.076, 0.076],
      );
    }
  }
  const material = new T.MeshStandardMaterial({ roughness: 0.82 });
  for (const [geometry, items] of batches) {
    const mesh = new T.InstancedMesh(geometry, material, items.length);
    items.forEach(({ matrix, color }, index) => {
      mesh.setMatrixAt(index, matrix);
      mesh.setColorAt(index, new T.Color(color));
    });
    scene.add(mesh);
  }
}

export function dressCharacter(root: T.Group, role: "an" | "friend" | "lan") {
  const head = root.getObjectByName("Head")!;
  const chest = root.getObjectByName("Chest")!;
  root.scale.set(1.12, 0.97, 1.12);
  const sphere = new T.SphereGeometry(1, 16, 12);
  function accent(parent: T.Object3D, color: number, position: Point, size: Point, angle = 0) {
    const piece = new T.Mesh(sphere, new T.MeshStandardMaterial({ color }));
    piece.position.set(...position);
    piece.scale.set(...size);
    piece.rotation.z = angle;
    parent.add(piece);
  }
  if (role === "lan") {
    const hat = new T.Mesh(
      new T.ConeGeometry(0.258, 0.14, 24),
      new T.MeshStandardMaterial({ color: 0xf6c985 }),
    );
    hat.position.y = 0.308;
    head.add(hat);
  } else if (role === "an") {
    accent(head, 0x35212a, [-0.04, 0.237, 0.08], [0.129, 0.063, 0.092], 0.35);
    accent(head, 0x392029, [0.09, 0.225, 0.075], [0.079, 0.052, 0.086], -0.68);
    const zipper = new T.Mesh(
      new T.BoxGeometry(0.01, 0.32, 0.017),
      new T.MeshStandardMaterial({ color: 0x174a4c }),
    );
    zipper.position.set(0, 0.04, 0.156);
    chest.add(zipper);
    accent(chest, 0xffdb7a, [0, 0.159, 0.17], [0.012, 0.028, 0.009]);
    for (const side of [-1, 1]) {
      accent(chest, 0x152f47, [side * 0.112, 0.073, 0.091], [0.023, 0.159, 0.044], side * 0.06);
      accent(chest, 0x167567, [side * 0.078, 0.18, 0.07], [0.043, 0.086, 0.068], -side * 0.6);
    }
  } else {
    accent(head, 0xffefbf, [-0.143, 0.199, 0.068], [0.033, 0.031, 0.024]);
    accent(head, 0xf9a225, [-0.143, 0.2, 0.089], [0.015, 0.014, 0.015]);
    root.traverse((mesh) => {
      if (mesh instanceof T.Mesh && /_(top|sleeve)$/.test(mesh.material.name))
        mesh.material.color.set(0xf5a825);
    });
  }
  return () => {
    head.scale.setScalar(1.36);
    head.position.y = 0.047;
  };
}
