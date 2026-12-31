// Vehicles change a few physics constants. The same table is used on the phone and the TV, so runs stay identical.

export type VehicleId = 'classic' | 'cart' | 'bathtub' | 'wheelchair' | 'portapotty';

export interface Vehicle {
  id: VehicleId;
  /** Gravity multiplier: heavy vehicles plunge harder down steep drops. */
  gravity: number;
  /** Friction multiplier on lines: heavy vehicles lose more speed on the flat. */
  friction: number;
  /** Takeoff spin multiplier: top-heavy vehicles flip more easily. */
  spin: number;
  /** Built-in push (px/s²) along the vehicle's nose while it touches a line. */
  thrust: number;
  /** Top speed (px/s). Above about 1900 the skis could pass through a line in one substep. */
  maxSpeed: number;
  /** Rider hitbox: head and torso height above the skis, and their radii. */
  headUp: number;
  headR: number;
  torsoUp: number;
  torsoR: number;
}

export const VEHICLES: Record<VehicleId, Vehicle> = {
  classic: { id: 'classic', gravity: 1, friction: 1, spin: 1, thrust: 0, maxSpeed: 1150, headUp: 27, headR: 7, torsoUp: 15, torsoR: 5 },
  cart: { id: 'cart', gravity: 1, friction: 1.6, spin: 1.35, thrust: 0, maxSpeed: 1150, headUp: 34, headR: 7, torsoUp: 21, torsoR: 6 },
  bathtub: { id: 'bathtub', gravity: 1.4, friction: 3, spin: 0.85, thrust: 0, maxSpeed: 1250, headUp: 24, headR: 7, torsoUp: 13, torsoR: 6 },
  wheelchair: { id: 'wheelchair', gravity: 1, friction: 0.8, spin: 1, thrust: 300, maxSpeed: 1400, headUp: 30, headR: 7, torsoUp: 17, torsoR: 5 },
  portapotty: { id: 'portapotty', gravity: 1, friction: 1, spin: 1.1, thrust: 0, maxSpeed: 1150, headUp: 46, headR: 7, torsoUp: 28, torsoR: 8 },
};

export const VEHICLE_IDS = Object.keys(VEHICLES) as VehicleId[];

export const isVehicle = (v: unknown): v is VehicleId => typeof v === 'string' && v in VEHICLES;

export const vehicleOf = (id: VehicleId | undefined): Vehicle => VEHICLES[id ?? 'classic'] ?? VEHICLES.classic;
