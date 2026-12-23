import type { CityVehiclePosition, VehicleCatalogItem } from '../../../shared/vehicle';
import type { CityWeatherEnvironment } from './weather-manager';

export interface VehicleMotionState {
  x: number;
  z: number;
  heading: number;
  speed: number;
  steering: number;
  wheelSpin: number;
  parked: boolean;
}

export interface VehicleControlInput {
  accelerator: number;
  brake: number;
  reverse: number;
  steering: number;
  handbrake: boolean;
}

export const NEUTRAL_VEHICLE_INPUT: VehicleControlInput = {
  accelerator: 0,
  brake: 0,
  reverse: 0,
  steering: 0,
  handbrake: false,
};

export function createVehicleMotionState(position?: Partial<CityVehiclePosition>): VehicleMotionState {
  return {
    x: position?.x ?? 0,
    z: position?.z ?? 0,
    heading: position?.heading ?? 0,
    speed: 0,
    steering: 0,
    wheelSpin: 0,
    parked: position?.parked ?? true,
  };
}

function clamp(value: number, minimum = 0, maximum = 1): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function moveTowards(value: number, target: number, amount: number): number {
  if (value < target) return Math.min(target, value + amount);
  if (value > target) return Math.max(target, value - amount);
  return target;
}

export function stepVehicle(
  state: VehicleMotionState,
  input: VehicleControlInput,
  specs: VehicleCatalogItem,
  delta: number,
  environment: Pick<CityWeatherEnvironment, 'grip' | 'speedFactor'> = { grip: 1, speedFactor: 1 },
): VehicleMotionState {
  const dt = clamp(delta, 0, 0.05);
  if (dt === 0 || state.parked) return { ...state, speed: 0, steering: 0 };
  const accelerator = clamp(input.accelerator);
  const brake = clamp(input.brake);
  const reverse = clamp(input.reverse);
  const steeringInput = clamp(input.steering, -1, 1);
  const maximumSpeed = specs.topSpeedKmh / 3.6 * environment.speedFactor;
  const maximumReverse = 8 * environment.speedFactor;
  const traction = (specs.drivetrain === 'AWD' ? 1.06 : specs.drivetrain === 'FWD' ? 0.97 : 1) * environment.grip;
  const massFactor = clamp(1700 / specs.mass, 0.76, 1.12);
  let speed = state.speed;

  if (accelerator > 0) {
    const progression = Math.max(0.18, 1 - Math.max(0, speed) / maximumSpeed * 0.72);
    speed += specs.acceleration * traction * massFactor * accelerator * progression * dt;
  }
  if (reverse > 0) {
    if (speed > 0.25) speed = moveTowards(speed, 0, specs.braking * reverse * dt);
    else speed -= specs.acceleration * 0.55 * traction * reverse * dt;
  }
  if (brake > 0) speed = moveTowards(speed, 0, specs.braking * brake * environment.grip * dt);
  if (input.handbrake) speed = moveTowards(speed, 0, specs.braking * 1.3 * environment.grip * dt);
  if (accelerator === 0 && reverse === 0 && brake === 0 && !input.handbrake) {
    const rollingResistance = 0.42 + Math.abs(speed) * 0.025;
    speed = moveTowards(speed, 0, rollingResistance * dt);
    speed -= speed * Math.abs(speed) * 0.0018 * dt;
  }
  speed = clamp(speed, -maximumReverse, maximumSpeed);
  if (Math.abs(speed) < 0.015 && accelerator === 0 && reverse === 0) speed = 0;

  const steeringLimit = specs.steering / (1 + Math.abs(speed) * 0.12);
  const targetSteering = -steeringInput * steeringLimit;
  const steeringRate = Math.abs(steeringInput) > 0.01 ? 2.7 : 4.2;
  const steering = moveTowards(state.steering, targetSteering, steeringRate * dt);
  const heading = state.heading + speed / specs.wheelBase * Math.tan(steering) * 0.42 * dt;
  const distance = speed * dt;

  return {
    x: state.x + Math.sin(heading) * distance,
    z: state.z + Math.cos(heading) * distance,
    heading,
    speed,
    steering,
    wheelSpin: state.wheelSpin + speed / specs.wheelRadius * dt,
    parked: false,
  };
}
