import * as THREE from 'three';
import type { CityPoint } from '../../../shared/city';
import {
  cityDayPhase,
  cityVisibility,
  normalizeCityMinutes,
  cityWeatherGrip,
  cityWeatherSpeedFactor,
  type CityDayPhase,
  type CityWeather,
} from '../../../shared/city-life';
import { createRandom } from '../../../shared/rng';
import type { CityQuality } from './city-geometry';
import type { CityGeometryResult } from './city-geometry';

interface WeatherSceneLinks {
  scene: THREE.Scene;
  sun: THREE.DirectionalLight;
  hemisphere: THREE.HemisphereLight;
  fill: THREE.DirectionalLight;
  skyTexture: THREE.CanvasTexture;
}

export interface CityWeatherEnvironment {
  grip: number;
  speedFactor: number;
  visibility: number;
  night: boolean;
}

export class WeatherManager {
  readonly root = new THREE.Group();
  private readonly links: WeatherSceneLinks;
  private readonly rain: THREE.LineSegments;
  private readonly snow: THREE.Points;
  private readonly rainPositions: Float32Array;
  private readonly snowPositions: Float32Array;
  private readonly random: () => number;
  private readonly dropCount: number;
  private geometry: CityGeometryResult | null = null;
  private lastSkyKey = '';
  private environment: CityWeatherEnvironment = { grip: 1, speedFactor: 1, visibility: 1900, night: false };

  constructor(quality: CityQuality, links: WeatherSceneLinks, seed: string) {
    this.links = links;
    this.root.name = 'city-weather';
    this.dropCount = quality === 'high' ? 420 : quality === 'medium' ? 240 : 120;
    this.random = createRandom(`weather-particles:${seed}`);
    this.rainPositions = new Float32Array(this.dropCount * 6);
    this.snowPositions = new Float32Array(this.dropCount * 3);
    const rainGeometry = new THREE.BufferGeometry();
    rainGeometry.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    const rainMaterial = new THREE.LineBasicMaterial({ color: '#b9d5e4', transparent: true, opacity: 0.42, depthWrite: false });
    this.rain = new THREE.LineSegments(rainGeometry, rainMaterial);
    this.rain.frustumCulled = false;
    this.rain.name = 'city-rain';
    const snowGeometry = new THREE.BufferGeometry();
    snowGeometry.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3));
    const snowMaterial = new THREE.PointsMaterial({ color: '#f4f6f2', size: 0.22, transparent: true, opacity: 0.82, depthWrite: false });
    this.snow = new THREE.Points(snowGeometry, snowMaterial);
    this.snow.frustumCulled = false;
    this.snow.name = 'city-snow';
    this.root.add(this.rain, this.snow);
    this.rain.visible = false;
    this.snow.visible = false;
    this.resetParticles({ x: 0, z: 0 });
  }

  setGeometry(geometry: CityGeometryResult | null): void {
    this.geometry = geometry;
    this.lastSkyKey = '';
  }

  get currentEnvironment(): CityWeatherEnvironment {
    return this.environment;
  }

  update(delta: number, elapsedSeconds: number, minutes: number, weather: CityWeather, focus: CityPoint): void {
    const phase = cityDayPhase(minutes);
    const visibility = cityVisibility(weather, minutes);
    this.environment = { grip: cityWeatherGrip(weather), speedFactor: cityWeatherSpeedFactor(weather), visibility, night: phase === 'night' };
    this.updateSky(minutes, phase, weather);
    this.updateLighting(minutes, phase, weather, focus, visibility);
    this.updateParticles(delta, elapsedSeconds, weather, focus);
  }

  private updateSky(minutes: number, phase: CityDayPhase, weather: CityWeather): void {
    const key = `${phase}:${weather}`;
    if (key === this.lastSkyKey) return;
    this.lastSkyKey = key;
    const canvas = this.links.skyTexture.image as HTMLCanvasElement;
    const context = canvas.getContext('2d');
    if (!context) return;
    const palettes: Record<CityDayPhase, [string, string, string]> = {
      dawn: ['#4c5d78', '#c78f7d', '#f2c48f'],
      morning: ['#6f8fa8', '#b7c8cd', '#e5d8bd'],
      afternoon: ['#668da9', '#b5cbd3', '#e7d7b8'],
      sunset: ['#3d465f', '#b56f62', '#e7a66f'],
      night: ['#080f22', '#111d35', '#29334a'],
    };
    const palette = palettes[phase];
    const gradient = context.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, weather === 'clear' ? palette[0] : mixColor(palette[0], '#59636b', 0.58));
    gradient.addColorStop(0.48, weather === 'clear' ? palette[1] : mixColor(palette[1], '#77838a', 0.62));
    gradient.addColorStop(1, weather === 'clear' ? palette[2] : mixColor(palette[2], '#59636b', 0.45));
    context.fillStyle = gradient;
    context.fillRect(0, 0, canvas.width, canvas.height);
    this.links.skyTexture.needsUpdate = true;
    this.links.scene.background = this.links.skyTexture;
    this.links.scene.userData.cityMinutes = minutes;
  }

  private updateLighting(minutes: number, phase: CityDayPhase, weather: CityWeather, focus: CityPoint, visibility: number): void {
    const daylight = daylightFactor(minutes);
    const night = phase === 'night';
    const wet = weather === 'rain' || weather === 'heavy-rain' || weather === 'snow';
    const normalizedMinutes = normalizeCityMinutes(minutes);
    const sunHeight = Math.max(70, Math.sin((normalizedMinutes - 360) / 720 * Math.PI) * 420);
    this.links.sun.position.set(focus.x - 360, sunHeight, focus.z + 240);
    this.links.sun.target.position.set(focus.x, 0, focus.z);
    this.links.sun.target.updateMatrixWorld();
    this.links.sun.intensity = (night ? 0.12 : 0.45 + daylight * 2.2) * (weather === 'clear' ? 1 : 0.62);
    this.links.sun.color.set(phase === 'dawn' || phase === 'sunset' ? '#ffd0a0' : night ? '#8ea9d8' : '#fff0d2');
    this.links.hemisphere.intensity = (night ? 0.3 : 0.62 + daylight * 0.6) * (weather === 'clear' ? 1 : 0.78);
    this.links.hemisphere.color.set(night ? '#26385c' : wet ? '#aebdc5' : '#dce8ed');
    this.links.hemisphere.groundColor.set(night ? '#111820' : '#62644f');
    this.links.fill.intensity = night ? 0.18 : 0.34;
    const fogColor = night ? '#111a2b' : wet ? '#7e8d94' : phase === 'sunset' ? '#b58d7d' : '#b7c4c7';
    if (this.links.scene.fog instanceof THREE.Fog) {
      this.links.scene.fog.color.set(fogColor);
      this.links.scene.fog.near = weather === 'fog' ? 35 : 180;
      this.links.scene.fog.far = visibility;
    } else {
      this.links.scene.fog = new THREE.Fog(fogColor, weather === 'fog' ? 35 : 180, visibility);
    }
    const materials = this.geometry?.materials;
    if (materials) {
      materials.roads.roughness = wet ? 0.28 : 0.9;
      materials.roads.metalness = wet ? 0.24 : 0;
      materials.windows.emissive.set(night ? '#d7b66f' : '#000000');
      materials.windows.emissiveIntensity = night ? 0.72 : 0;
      materials.lights.emissiveIntensity = night || wet ? 1.65 : 0.32;
      materials.ground.color.set(night ? '#3d4642' : wet ? '#707d78' : '#8e9387');
    }
    this.links.scene.environmentIntensity = night ? 0.12 : wet ? 0.2 : 0.28;
  }

  private updateParticles(delta: number, elapsedSeconds: number, weather: CityWeather, focus: CityPoint): void {
    const raining = weather === 'rain' || weather === 'heavy-rain';
    const snowing = weather === 'snow';
    this.rain.visible = raining;
    this.snow.visible = snowing;
    if (!raining && !snowing) return;
    const count = weather === 'heavy-rain' ? this.dropCount : Math.floor(this.dropCount * 0.62);
    const fall = (weather === 'heavy-rain' ? 32 : weather === 'rain' ? 23 : 5) * Math.min(0.2, delta);
    for (let index = 0; index < count; index += 1) {
      if (raining) {
        const offset = index * 6;
        this.rainPositions[offset + 1] -= fall;
        this.rainPositions[offset + 4] -= fall;
        if (this.rainPositions[offset + 1] < 0) this.resetRainDrop(index, focus);
        this.rainPositions[offset] += Math.sin(elapsedSeconds * 0.7 + index) * 0.008;
        this.rainPositions[offset + 3] = this.rainPositions[offset] + 0.08;
        this.rainPositions[offset + 4] = this.rainPositions[offset + 1] - 0.85;
        this.rainPositions[offset + 5] = this.rainPositions[offset + 2];
      } else {
        const offset = index * 3;
        this.snowPositions[offset + 1] -= fall;
        this.snowPositions[offset] += Math.sin(elapsedSeconds + index) * 0.012;
        if (this.snowPositions[offset + 1] < 0) this.resetSnowDrop(index, focus);
      }
    }
    (this.rain.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.snow.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  private resetParticles(focus: CityPoint): void {
    for (let index = 0; index < this.dropCount; index += 1) {
      this.resetRainDrop(index, focus);
      this.resetSnowDrop(index, focus);
    }
  }

  private resetRainDrop(index: number, focus: CityPoint): void {
    const offset = index * 6;
    const x = focus.x + (this.random() - 0.5) * 150;
    const z = focus.z + (this.random() - 0.5) * 150;
    const y = 8 + this.random() * 38;
    this.rainPositions[offset] = x;
    this.rainPositions[offset + 1] = y;
    this.rainPositions[offset + 2] = z;
    this.rainPositions[offset + 3] = x + 0.08;
    this.rainPositions[offset + 4] = y - 0.85;
    this.rainPositions[offset + 5] = z;
  }

  private resetSnowDrop(index: number, focus: CityPoint): void {
    const offset = index * 3;
    this.snowPositions[offset] = focus.x + (this.random() - 0.5) * 150;
    this.snowPositions[offset + 1] = 5 + this.random() * 35;
    this.snowPositions[offset + 2] = focus.z + (this.random() - 0.5) * 150;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.rain.geometry.dispose();
    (this.rain.material as THREE.Material).dispose();
    this.snow.geometry.dispose();
    (this.snow.material as THREE.Material).dispose();
    this.geometry = null;
  }
}

export interface CityGeometryMaterials {
  roads: THREE.MeshStandardMaterial;
  windows: THREE.MeshStandardMaterial;
  lights: THREE.MeshStandardMaterial;
  ground: THREE.MeshStandardMaterial;
}

function daylightFactor(minutes: number): number {
  const normalized = ((minutes % 1440) + 1440) % 1440;
  if (normalized <= 360 || normalized >= 1140) return 0;
  return Math.max(0, Math.sin((normalized - 360) / 780 * Math.PI));
}

function mixColor(first: string, second: string, amount: number): string {
  return `#${new THREE.Color(first).lerp(new THREE.Color(second), amount).getHexString()}`;
}
