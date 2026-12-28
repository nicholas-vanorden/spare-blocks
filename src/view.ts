// Draws a game state and animates moves. The rules decide every outcome; this only shows it.
import * as THREE from 'three';
import { positionKey, tileAt, type Blade, type Level, type Position, type Tile } from './core/level';
import { coveredPositions, positionsUnder, type Block, type Direction, type GameEvent, type Move, type MoveResult, type State } from './core/rules';

const COLOR = {
  tile: 0xfff3d6,
  tileAlternate: 0xf7e3b5,
  tileSide: 0x9c5a3c,
  block: 0xd3224a,
  looseCube: 0xff8fa6,
  goal: 0x2a1430,
  goalRim: 0xd3224a,
  raisedTile: 0x5b2a4a,
  lowCeiling: 0x5b2a4a,
  pitWall: 0x7a3f4a,
  pitBottom: 0x64303f,
  deepPitBottom: 0x43203a,
  sunkBlock: 0xa81c40,
  blade: 0xeaf2f7,
  bladeGlow: 0x8fa3b0,
  bladeBase: 0x2a1430,
  groupMark: 0xffffff,
};
/** The colors of switch groups, in order. With more groups they repeat, and only the marks tell those groups apart. */
const GROUP_COLORS = [0x1c63d6, 0x1c7f4b, 0x7b3fc4, 0xb45309, 0x0b7f8c];

const ROLL_MS = 170;
const FALL_MS = 420;
const SINK_MS = 300;
const SPAWN_MS = 280;
const HOP_MS = 160;
const NUDGE_MS = 130;
const FALL_DISTANCE = 14;
const SPAWN_HEIGHT = 6;
const RAISED_TILE_HEIGHT = 0.8;
const CEILING_TOP = 1.4;
const CEILING_THICKNESS = 0.26;
const GATE_HEIGHT = 1.1;
const HOP_HEIGHT = 0.22;
/** How far a refused roll tips the block, in radians. */
const NUDGE_ANGLE = 0.12;

const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

const material = (color: number, roughness = 0.62) => new THREE.MeshStandardMaterial({ color, roughness });

/** A cube with rounded edges, slightly smaller than its position so that the cubes of a block stay distinct. */
function cubeGeometry(): THREE.BufferGeometry {
  const r = 0.4;
  const square = new THREE.Shape();
  square.moveTo(-r, -r);
  square.lineTo(r, -r);
  square.lineTo(r, r);
  square.lineTo(-r, r);
  square.closePath();
  const bevel = { bevelEnabled: true, bevelSize: 0.085, bevelThickness: 0.085, bevelSegments: 3 };
  return new THREE.ExtrudeGeometry(square, { depth: 2 * r, ...bevel }).translate(0, 0, -r);
}

/** A long wedge with its edge up, lying along z from 0. */
function bladeGeometry(): THREE.BufferGeometry {
  const profile = new THREE.Shape([new THREE.Vector2(-0.07, 0), new THREE.Vector2(0.07, 0), new THREE.Vector2(0, 0.72)]);
  return new THREE.ExtrudeGeometry(profile, { depth: 0.96, bevelEnabled: false });
}

type GroupTile = Extract<Tile, { group: string }>;

const cssColor = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

/** The goal's lid, with one bar for each cube of the length it needs. */
function lidTexture(length: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d')!;
  c.fillStyle = cssColor(COLOR.goalRim);
  c.fillRect(0, 0, 128, 128);
  c.fillStyle = cssColor(COLOR.tile);
  const pitch = Math.min(30, 120 / length); // Bars get thinner when many must fit.
  const bar = (pitch * 22) / 30;
  const top = 64 - (length * pitch - (pitch - bar)) / 2;
  for (let i = 0; i < length; i++) c.fillRect(38, top + i * pitch, 52, bar);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** How far a block drops into the pits under it before it rests on the highest. */
const sinkDistance = ({ elevations }: State, block: Block): number =>
  Math.min(...positionsUnder(block).map(({ x, y }) => -elevations[positionKey(x, y)]!));

/** An event in which a block, or a piece cut off it, drops. */
type Drop = Extract<GameEvent, { block: Block }>;

function dropDistance({ type, block }: Drop, before: State): number {
  switch (type) {
    case 'lost':
      return FALL_DISTANCE;
    case 'won':
      return block.length;
    case 'sunk':
      return sinkDistance(before, block);
  }
}

export class View {
  readonly #renderer: THREE.WebGLRenderer;
  readonly #scene = new THREE.Scene();
  readonly #camera = new THREE.PerspectiveCamera(28, 1, 0.1, 200);
  readonly #sun = new THREE.DirectionalLight(0xfff4e0, 2.5);
  readonly #board = new THREE.Group();
  /** Holds the block in play and anything falling. */
  readonly #moving = new THREE.Group();
  readonly #cube = cubeGeometry();
  readonly #box = new THREE.BoxGeometry(1, 1, 1);
  readonly #blade = bladeGeometry();
  readonly #materials = {
    tile: material(COLOR.tile),
    tileAlternate: material(COLOR.tileAlternate),
    tileSide: material(COLOR.tileSide),
    block: material(COLOR.block, 0.42),
    looseCube: material(COLOR.looseCube, 0.42),
    goal: material(COLOR.goal),
    goalRim: material(COLOR.goalRim),
    raisedTile: material(COLOR.raisedTile),
    lowCeiling: new THREE.MeshStandardMaterial({
      color: COLOR.lowCeiling,
      roughness: 0.62,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    }),
    pitWall: material(COLOR.pitWall),
    pitBottom: material(COLOR.pitBottom),
    deepPitBottom: material(COLOR.deepPitBottom),
    sunkBlock: material(COLOR.sunkBlock, 0.42),
    blade: new THREE.MeshStandardMaterial({
      color: COLOR.blade,
      roughness: 0.3,
      emissive: COLOR.bladeGlow,
      emissiveIntensity: 0.45,
    }),
    bladeBase: material(COLOR.bladeBase),
    groups: GROUP_COLORS.map((color) => material(color)),
    groupMark: material(COLOR.groupMark),
    lid: new THREE.MeshStandardMaterial({ roughness: 0.6 }),
  };
  readonly #reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  #level: Level;
  #raisedTileHeight = RAISED_TILE_HEIGHT;
  /** Numbers the level's switch groups from 0. */
  #groupNumbers: ReadonlyMap<string, number> = new Map();
  /** The next frame of the animation in progress. */
  #frame = 0;

  /** Throws if the browser can't show 3D graphics. */
  constructor(canvas: HTMLCanvasElement, level: Level) {
    this.#renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.#renderer.shadowMap.enabled = true;
    this.#renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.#renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    // Phones can drop the graphics context. Three.js sets itself up again when it returns, but doesn't redraw.
    canvas.addEventListener('webglcontextrestored', () => this.#draw());

    const { shadow } = this.#sun;
    this.#sun.castShadow = true;
    shadow.mapSize.set(2048, 2048);
    shadow.bias = -0.0006;
    shadow.normalBias = 0.02;
    Object.assign(shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, far: 40 });
    this.#scene.add(new THREE.HemisphereLight(0xffffff, 0xe0a060, 1.7), this.#sun, this.#sun.target);
    this.#scene.add(this.#board, this.#moving);
    this.#level = level;
    this.load(level);
  }

  /** Prepares for another level. Call `show` afterwards to draw it. */
  load(level: Level): void {
    this.#level = level;
    const { width, height } = level;
    this.#sun.position.set(width / 2 - 5, 13, height / 2 + 4);
    this.#sun.target.position.set(width / 2, 0, height / 2);
    const hasCeiling = [...level.tiles.values()].some(({ type }) => type === 'low-ceiling');
    this.#raisedTileHeight = hasCeiling ? CEILING_TOP : RAISED_TILE_HEIGHT; // Walls reach up to the ceilings.
    this.#groupNumbers = new Map([...level.switchGroups.keys()].map((group, i) => [group, i]));
    const { lid } = this.#materials;
    lid.map?.dispose();
    for (const tile of level.tiles.values()) if (tile.type === 'goal') lid.map = lidTexture(tile.length);
    this.fit();
  }

  /** Sizes the drawing to the canvas and moves the camera to where the whole board is visible. */
  fit(): void {
    const canvas = this.#renderer.domElement;
    const { clientWidth, clientHeight } = canvas;
    if (!clientWidth || !clientHeight) return;
    const camera = this.#camera;
    this.#renderer.setSize(clientWidth, clientHeight, false);
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();

    const { width, height, startLength } = this.#level;
    const top = Math.max(1.6, startLength - 0.4); // Leaves room for a long block standing at the back.
    const direction = new THREE.Vector3(0.26, 1.25, 1).normalize();
    const middle = new THREE.Vector3(width / 2, 0, height / 2);
    const corners = [0, width].flatMap((x) =>
      [0, height].flatMap((z) => [-0.6, top].map((y) => new THREE.Vector3(x, y, z))),
    );
    for (let distance = 6; distance < 90; distance += 0.4) {
      camera.position.copy(middle).addScaledVector(direction, distance);
      camera.lookAt(middle);
      camera.updateMatrixWorld();
      const visible = corners.every((corner) => {
        const { x, y } = corner.clone().project(camera);
        return Math.abs(x) <= 0.95 && Math.abs(y) <= 0.93;
      });
      if (visible) break;
    }
    this.#draw();
  }

  /** Draws a state from scratch, stopping any animation in progress. */
  show(state: State): void {
    cancelAnimationFrame(this.#frame);
    this.#build(state);
    this.#draw();
  }

  /**
   * Animates a move from `before`, ending with the resulting state on screen. If `show` stops the animation, the
   * promise never resolves, so whatever awaits it doesn't run.
   */
  async play(before: State, { state, events }: MoveResult, move: Move): Promise<void> {
    if (before.block && move !== 'swap') await this.#roll(before.block, move);

    const has = (type: GameEvent['type']) => events.some((event) => event.type === type);
    const drops = events.filter((event) => 'block' in event);
    if (drops.length > 0) await this.#drop(before, state, drops, has('spawned') || state.status !== 'playing');
    if (has('spawned')) {
      this.#build(state);
      await this.#tween(SPAWN_MS, (t) => (this.#moving.position.y = SPAWN_HEIGHT * (1 - t) ** 2));
    } else if (state.status === 'playing' && (has('attached') || has('cut') || has('swapped'))) {
      this.#build(state);
      await this.#tween(HOP_MS, (t) => (this.#moving.position.y = HOP_HEIGHT * Math.sin(t * Math.PI)));
    }
    this.show(state);
  }

  /** Drops blocks and pieces all at once. `blockGone` says that one of them was the block in play. */
  async #drop(before: State, after: State, drops: readonly Drop[], blockGone: boolean): Promise<void> {
    this.#build({ ...after, elevations: before.elevations }); // The pits are still open.
    this.#moving.position.y = 0;
    if (blockGone) this.#moving.clear();
    const falling = drops.map((drop) => ({ mesh: this.#blockMesh(drop.block), distance: dropDistance(drop, before) }));
    for (const { mesh } of falling) this.#moving.add(mesh);
    await this.#tween(drops.some(({ type }) => type === 'lost') ? FALL_MS : SINK_MS, (t) => {
      for (const { mesh, distance } of falling) mesh.position.y = -distance * t * t;
    });
  }

  /** Animates a refused roll. Like `play`, it never resolves if `show` stops it. */
  async nudge(state: State, direction: Direction): Promise<void> {
    if (state.block)
      await this.#tip(state.block, direction, NUDGE_MS, (t) => NUDGE_ANGLE * Math.sin(t * Math.PI));
    this.show(state);
  }

  #roll(block: Block, direction: Direction): Promise<void> {
    return this.#tip(block, direction, ROLL_MS, (t) => (Math.PI / 2) * t * t * (3 - 2 * t));
  }

  /** Swings the block around the bottom edge it rolls over. `angle` gives how far, from the progress. */
  async #tip(block: Block, direction: Direction, ms: number, angle: (progress: number) => number): Promise<void> {
    const far = positionsUnder(block).at(-1)!;
    const pivot = new THREE.Group();
    pivot.position.set(direction === 'R' ? far.x + 1 : block.x, 0, direction === 'D' ? far.y + 1 : block.y);
    const mesh = this.#blockMesh(block);
    mesh.position.copy(pivot.position).negate();
    pivot.add(mesh);
    this.#moving.clear();
    this.#moving.add(pivot);

    const axis = direction === 'L' || direction === 'R' ? 'z' : 'x';
    const sign = direction === 'R' || direction === 'U' ? -1 : 1;
    await this.#tween(ms, (t) => (pivot.rotation[axis] = sign * angle(t)));
  }

  #tween(ms: number, update: (progress: number) => void): Promise<void> {
    if (this.#reducedMotion.matches) {
      update(1);
      return Promise.resolve();
    }
    return new Promise((done) => {
      const start = performance.now();
      const step = () => {
        const progress = Math.min(1, (performance.now() - start) / ms);
        update(progress);
        this.#draw();
        if (progress < 1) this.#frame = requestAnimationFrame(step);
        else done();
      };
      this.#frame = requestAnimationFrame(step);
    });
  }

  #draw(): void {
    this.#renderer.render(this.#scene, this.#camera);
  }

  #build(state: State): void {
    const { block, status, elevations, looseCubes, openGroups } = state;
    this.#board.clear();
    this.#moving.clear();
    this.#moving.position.y = status === 'won' && block ? -block.length : 0; // A winning block fills the goal.
    const covered = new Set(coveredPositions(state).map(({ x, y }) => positionKey(x, y)));
    for (const tile of this.#level.tiles.values()) {
      if (tile.type === 'switch')
        this.#addSwitch(tile, covered.has(positionKey(tile.x, tile.y)) || openGroups.includes(tile.group));
      else if (tile.type === 'gate') this.#addGate(tile, openGroups.includes(tile.group));
      else if (tile.type === 'goal') this.#addGoal(tile, status === 'won' || block?.length === tile.length);
      else if (tile.type === 'low-ceiling') this.#addLowCeiling(tile);
      else if (tile.type === 'start' || tile.elevation === 0) this.#addFlush(tile);
      else if (tile.elevation > 0) this.#addRaised(tile);
      else this.#addPit(tile, -tile.elevation, elevations[positionKey(tile.x, tile.y)]!);
    }
    for (const blade of this.#level.blades) this.#addBlade(blade);
    for (const { x, y } of looseCubes)
      this.#board.add(this.#cubeMesh(this.#materials.looseCube, [x + 0.5, 0.5, y + 0.5]));
    if (block) this.#moving.add(this.#blockMesh(block));
  }

  #addFlush({ x, y }: Position): void {
    const top = (x + y) % 2 ? this.#materials.tile : this.#materials.tileAlternate;
    this.#addBox(top, [x + 0.5, -0.06, y + 0.5], [0.97, 0.12, 0.97]);
    this.#addBox(this.#materials.tileSide, [x + 0.5, -0.28, y + 0.5], [0.97, 0.32, 0.97]);
  }

  #addRaised({ x, y }: Position): void {
    const height = this.#raisedTileHeight;
    const middle = height / 2 - 0.22;
    this.#addBox(this.#materials.raisedTile, [x + 0.5, middle, y + 0.5], [1, height + 0.44, 1]);
  }

  /** See-through, so that a block under it stays visible. */
  #addLowCeiling({ x, y }: Position): void {
    this.#addFlush({ x, y });
    const middle = CEILING_TOP - CEILING_THICKNESS / 2;
    this.#addBox(this.#materials.lowCeiling, [x + 0.5, middle, y + 0.5], [1, CEILING_THICKNESS, 1]).castShadow = false;
  }

  #addSwitch(tile: GroupTile, down: boolean): void {
    this.#addFlush(tile);
    if (down) this.#addPlate(tile, 0.01, 0.03);
    else this.#addPlate(tile, 0.035, 0.08);
  }

  /** Posts while closed, and a strip across the tile once open. Marked only if the level has other groups. */
  #addGate(tile: GroupTile, open: boolean): void {
    const { x, y } = tile;
    const number = this.#groupNumbers.get(tile.group)!;
    const groupMaterial = this.#groupMaterial(number);
    const hasMarks = this.#groupNumbers.size > 1;
    this.#addFlush(tile);
    if (open) {
      this.#addBox(groupMaterial, [x + 0.5, 0.01, y + 0.5], [0.3, 0.03, 0.97]);
      if (hasMarks) this.#addMarks(tile, 0.03, { count: number + 1, columns: 1, pitch: 0.9 / (number + 1), size: 0.16 });
      return;
    }
    for (const offset of [-0.32, 0, 0.32])
      this.#addBox(groupMaterial, [x + 0.5, GATE_HEIGHT / 2, y + 0.5 + offset], [0.2, GATE_HEIGHT, 0.2]);
    if (hasMarks) this.#addPlate(tile, GATE_HEIGHT + 0.04, 0.08);
  }

  /** The top of a switch, with as many marks as the number of its group. Closed gates have the same one. */
  #addPlate({ x, y, group }: GroupTile, middle: number, height: number): void {
    const number = this.#groupNumbers.get(group)!;
    const columns = Math.ceil(Math.sqrt(number + 1));
    this.#addBox(this.#groupMaterial(number), [x + 0.5, middle, y + 0.5], [0.7, height, 0.7]);
    this.#addMarks({ x, y }, middle + height / 2 + 0.005, { count: number + 1, columns, pitch: 0.6 / columns, size: 0.3 });
  }

  /** Draws white squares in rows around the middle of a tile. They are smaller than `size` if `pitch` leaves less room. */
  #addMarks(
    { x, y }: Position,
    height: number,
    { count, columns, pitch, size }: Readonly<Record<'count' | 'columns' | 'pitch' | 'size', number>>,
  ): void {
    const side = Math.min(size, pitch * 0.65);
    const rows = Math.ceil(count / columns);
    for (let i = 0; i < count; i++) {
      const row = Math.floor(i / columns);
      const inRow = Math.min(columns, count - row * columns);
      const dx = ((i % columns) - (inRow - 1) / 2) * pitch;
      const dz = (row - (rows - 1) / 2) * pitch;
      this.#addBox(this.#materials.groupMark, [x + 0.5 + dx, height, y + 0.5 + dz], [side, 0.02, side]);
    }
  }

  #groupMaterial(number: number): THREE.Material {
    const { groups } = this.#materials;
    return groups[number % groups.length]!;
  }

  #addBlade({ x, y, side }: Blade): void {
    const mesh = new THREE.Mesh(this.#blade, this.#materials.blade);
    mesh.castShadow = true;
    this.#board.add(mesh);
    if (side === 'right') {
      mesh.position.set(x + 1, 0, y + 0.02);
      this.#addBox(this.#materials.bladeBase, [x + 1, 0.02, y + 0.5], [0.24, 0.05, 0.98]);
    } else {
      mesh.rotation.y = Math.PI / 2;
      mesh.position.set(x + 0.02, 0, y + 1);
      this.#addBox(this.#materials.bladeBase, [x + 0.5, 0.02, y + 1], [0.98, 0.05, 0.24]);
    }
  }

  /** A pit of the given original depth, filled up to `elevation` by sunk blocks. Neighboring pits share one opening. */
  #addPit({ x, y }: Position, depth: number, elevation: number): void {
    const { pitWall, pitBottom, deepPitBottom, tileSide, sunkBlock } = this.#materials;
    const materials = { bottom: depth > 1 ? deepPitBottom : pitBottom, wall: pitWall, rim: tileSide };
    this.#addOpening({ x, y }, depth, materials, ([dx, dy]) => {
      const neighbor = tileAt(this.#level, x + dx, y + dy);
      return neighbor?.type !== 'plain' || neighbor.elevation >= 0;
    });
    for (let bottom = -depth; bottom < elevation; bottom++)
      this.#board.add(this.#cubeMesh(sunkBlock, [x + 0.5, bottom + 0.5, y + 0.5]));
  }

  /** The goal is a hole. It is open when the block in play has the right length, and otherwise has a lid showing it. */
  #addGoal({ x, y, length }: Extract<Tile, { type: 'goal' }>, open: boolean): void {
    const { goal, goalRim, lid } = this.#materials;
    this.#addOpening({ x, y }, length, { bottom: goal, wall: goal, rim: goalRim }, () => true);
    if (open) return;
    this.#addBox(lid, [x + 0.5, -0.05, y + 0.5], [0.86, 0.08, 0.86]).castShadow = false;
  }

  /** Draws the inside of a goal or pit. `hasWall` says which sides have a wall and rim. */
  #addOpening(
    { x, y }: Position,
    depth: number,
    { bottom, wall, rim }: Readonly<Record<'bottom' | 'wall' | 'rim', THREE.Material>>,
    hasWall: (side: (typeof SIDES)[number]) => boolean,
  ): void {
    const middleX = x + 0.5;
    const middleZ = y + 0.5;
    this.#addBox(bottom, [middleX, -depth - 0.05, middleZ], [1, 0.1, 1]);
    for (const side of SIDES.filter(hasWall)) {
      const [dx, dz] = side;
      const wallMiddle = [middleX + dx * 0.47, -depth / 2 - 0.02, middleZ + dz * 0.47] as const;
      this.#addBox(wall, wallMiddle, [dx ? 0.06 : 1, depth, dz ? 0.06 : 1]);
      const rimMiddle = [middleX + dx * 0.46, 0.005, middleZ + dz * 0.46] as const;
      this.#addBox(rim, rimMiddle, [dx ? 0.08 : 1, 0.05, dz ? 0.08 : 1]);
    }
  }

  #addBox(
    boxMaterial: THREE.Material,
    position: readonly [number, number, number],
    size: readonly [number, number, number],
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(this.#box, boxMaterial);
    mesh.position.set(...position);
    mesh.scale.set(...size);
    mesh.castShadow = mesh.receiveShadow = true;
    this.#board.add(mesh);
    return mesh;
  }

  #blockMesh(block: Block): THREE.Group {
    const group = new THREE.Group();
    for (let i = 0; i < block.length; i++) {
      const x = block.x + 0.5 + (block.orientation === 'x' ? i : 0);
      const height = 0.5 + (block.orientation === 'standing' ? i : 0);
      const z = block.y + 0.5 + (block.orientation === 'y' ? i : 0);
      group.add(this.#cubeMesh(this.#materials.block, [x, height, z]));
    }
    return group;
  }

  #cubeMesh(cubeMaterial: THREE.Material, position: readonly [number, number, number]): THREE.Mesh {
    const mesh = new THREE.Mesh(this.#cube, cubeMaterial);
    mesh.position.set(...position);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}
