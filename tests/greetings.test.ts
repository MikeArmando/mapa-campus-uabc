import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import {
  createGreeting,
  updateGreetings,
  type Greeter,
} from '../src/scene/greetings';

const noDelay = () => 0;

function personAt(x: number): Greeter {
  return {
    position: new Vector3(x, 0, 0),
    greeting: createGreeting(0, noDelay),
  };
}

test('two people near each other greet each other', () => {
  const [ana, luis] = [personAt(0), personAt(5)];
  updateGreetings([ana, luis], 1, noDelay);
  assert.equal(ana.greeting.toward, luis.position);
  assert.equal(luis.greeting.toward, ana.position);
});

test('people far apart do not greet', () => {
  const people = [personAt(0), personAt(20)];
  updateGreetings(people, 1, noDelay);
  assert.deepEqual(
    people.map(({ greeting }) => greeting.toward),
    [null, null]
  );
});

test('someone who just arrived waits before greeting', () => {
  const people = [personAt(0), personAt(5)];
  updateGreetings(people, 0.5, noDelay);
  assert.equal(people[0].greeting.toward, null);
});

test('a greeting ends and does not repeat right away', () => {
  const people = [personAt(0), personAt(5)];
  updateGreetings(people, 1, noDelay);
  updateGreetings(people, 4, noDelay);
  assert.equal(people[0].greeting.toward, null);
  updateGreetings(people, 7, noDelay);
  assert.notEqual(people[0].greeting.toward, null);
});

test('each person greets only the nearest one', () => {
  const [far, middle, near] = [personAt(0), personAt(5), personAt(7)];
  updateGreetings([far, middle, near], 1, noDelay);
  assert.equal(far.greeting.toward, null);
  assert.equal(middle.greeting.toward, near.position);
  assert.equal(near.greeting.toward, middle.position);
});
