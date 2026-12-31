import type { RaceWorld } from './world';

/**
 * The running physics world, shared between the host and the TV view on the main TV
 * (they live in the same page). A second TV has no host and therefore no world.
 */
let current: RaceWorld | null = null;

export function liveWorld(): RaceWorld | null {
  return current;
}

export function setLiveWorld(world: RaceWorld | null): void {
  current = world;
}
