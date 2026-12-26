import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import * as THREE from 'three';
import {
  DISTINCT_LOOKS,
  PresenceRenderer,
  type Surface,
} from '../src/scene/presenceRenderer';

const LIBRARY: Surface = { height: 9, buildingId: 'b-42' };
const GROUND: Surface = { height: 0, buildingId: null };
const ANA: [number, number] = [31.8648, -116.6672];
/** The look of the first person who is not the owner of the map. */
const FIRST_LOOK = DISTINCT_LOOKS;

function drawPeople(
  t: TestContext,
  surface: Surface,
  people: Parameters<PresenceRenderer['updateSnapshot']>[0]
): PresenceRenderer {
  const context = new Proxy({}, { get: () => () => {}, set: () => true });
  const page = { createElement: () => ({ getContext: () => context }) };
  Object.defineProperty(globalThis, 'document', {
    value: page,
    configurable: true,
  });
  t.after(() => Reflect.deleteProperty(globalThis, 'document'));
  const renderer = new PresenceRenderer({
    toon3: new THREE.DataTexture(),
    shadowMat: new THREE.MeshBasicMaterial(),
    inkOutlineMat: new THREE.MeshBasicMaterial(),
  } as unknown as ConstructorParameters<typeof PresenceRenderer>[0]);
  renderer.setSurface(() => surface);
  renderer.updateSnapshot(people);
  renderer.update(0.016, 0);
  return renderer;
}

/** The solid parts that touch the ground: the feet of a figure. */
function footprint(renderer: PresenceRenderer): THREE.Box3 {
  const box = new THREE.Box3();
  const matrix = new THREE.Matrix4();
  const vertex = new THREE.Vector3();
  for (const mesh of renderer.group.children as THREE.InstancedMesh[]) {
    if (!mesh.castShadow) continue;
    const { position } = mesh.geometry.attributes;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      for (let v = 0; v < position.count; v++) {
        vertex.fromBufferAttribute(position, v).applyMatrix4(matrix);
        if (vertex.y < 0.5) box.expandByPoint(vertex);
      }
    }
  }
  return box;
}

test('a person inside a building has no figure or label on the map', (t) => {
  t.mock.method(Math, 'random', () => 0);
  const renderer = drawPeople(t, LIBRARY, { p: [ANA], names: ['Ana'], me: 0 });
  assert.ok(footprint(renderer).isEmpty());
  assert.deepEqual(renderer.getLabels(), []);
  const [person] = renderer.getPeopleIndoors();
  assert.deepEqual(person, {
    buildingId: 'b-42',
    look: 0,
    isMe: true,
    name: 'Ana',
    note: null,
  });
});

test('a person outdoors is a figure that stands on the ground', (t) => {
  const renderer = drawPeople(t, GROUND, { p: [ANA] });
  assert.ok(footprint(renderer).getSize(new THREE.Vector3()).x > 0.8);
  assert.deepEqual(renderer.getPeopleIndoors(), []);
});

test('two people who cross keep their own figure while they have a note', (t) => {
  const NEAR: [number, number] = [31.8648, -116.66715];
  const [first, second] = ['a', 'b'].map((id) => ({ id, text: id }));
  const renderer = drawPeople(t, GROUND, {
    p: [ANA, NEAR],
    notes: [first, second],
  });
  assert.equal(renderer.getPerson(FIRST_LOOK)?.note?.id, 'a');
  renderer.updateSnapshot({ p: [NEAR, ANA], notes: [first, second] });
  assert.equal(renderer.getPerson(FIRST_LOOK)?.note?.id, 'a');
  assert.equal(renderer.getPerson(FIRST_LOOK + 1)?.note?.id, 'b');
});

test('someone who leaves the map is no longer found', (t) => {
  const renderer = drawPeople(t, GROUND, { p: [ANA] });
  assert.ok(renderer.getPerson(FIRST_LOOK));
  renderer.updateSnapshot({ p: [] });
  assert.equal(renderer.getPerson(FIRST_LOOK), null);
});

test('a person who jumps leaves the ground and lands again', (t) => {
  const renderer = drawPeople(t, GROUND, { p: [ANA] });
  renderer.jump(FIRST_LOOK);
  renderer.update(0.35, 0.35);
  assert.ok(footprint(renderer).isEmpty());
  renderer.update(0.45, 0.8);
  assert.ok(!footprint(renderer).isEmpty());
});

for (const [random, myLook] of [
  [0, 0],
  [0.5, 45],
  [0.999, 89],
]) {
  test(`the own figure keeps look ${myLook} during the visit`, (t) => {
    t.mock.method(Math, 'random', () => random);
    const FAR: [number, number] = [31.8655, -116.6672];
    const LUIS: [number, number] = [31.8648, -116.66715];
    const renderer = drawPeople(t, GROUND, { p: [ANA], me: 0 });
    const ownLook = () => renderer.getLabels().find(({ isMe }) => isMe)?.look;
    assert.equal(ownLook(), myLook);
    const views = {
      'shows the name': { p: [ANA], names: ['Ana'], me: 0 },
      'hides the name': { p: [ANA], me: 0 },
      'jumps with the GPS': { p: [FAR], me: 0 },
      'shares again, after another person': {
        p: [LUIS, ANA],
        names: ['Luis', null],
        me: 1,
      },
    };
    for (const [action, view] of Object.entries(views)) {
      if (action.startsWith('shares again')) renderer.updateSnapshot({ p: [] });
      renderer.updateSnapshot(view);
      assert.equal(ownLook(), myLook, action);
    }
    assert.equal(renderer.getPerson(FIRST_LOOK)?.name, 'Luis');
  });
}
