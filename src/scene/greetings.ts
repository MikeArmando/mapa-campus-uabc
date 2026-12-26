import type { Vector3 } from 'three';

const GREET_METERS = 8;
const GREET_SECONDS = 2.6;
const PAUSE_SECONDS = 6;

export interface Greeting {
  /** Live position of the person being greeted, or null when not greeting. */
  toward: Vector3 | null;
  until: number;
  nextAt: number;
}

export interface Greeter {
  position: Vector3;
  greeting: Greeting;
}

/** Newcomers wait a moment, so a crowd does not wave all at once. */
export function createGreeting(now: number, random = Math.random): Greeting {
  return { toward: null, until: 0, nextAt: now + 1 + random() * 3 };
}

/** Makes people who are near each other wave from time to time, in pairs. */
export function updateGreetings(
  people: Greeter[],
  now: number,
  random = Math.random
): void {
  for (const { greeting } of people) {
    if (now >= greeting.until) greeting.toward = null;
  }
  const ready = people.filter(({ greeting }) => now >= greeting.nextAt);
  const pairs = ready
    .flatMap((a, i) =>
      ready.slice(i + 1).map((b) => ({
        a,
        b,
        meters: Math.hypot(
          a.position.x - b.position.x,
          a.position.z - b.position.z
        ),
      }))
    )
    .filter(({ meters }) => meters < GREET_METERS)
    .sort((one, other) => one.meters - other.meters);

  for (const { a, b } of pairs) {
    if (a.greeting.toward || b.greeting.toward) continue;
    for (const [from, to] of [
      [a, b],
      [b, a],
    ]) {
      const until = now + GREET_SECONDS;
      from.greeting.toward = to.position;
      from.greeting.until = until;
      from.greeting.nextAt = until + PAUSE_SECONDS * (0.5 + random());
    }
  }
}
