import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { CityCameraMode, CityDestination, CityDistrictData, CityRenderStats } from '../../../shared/city';
import type { CityDynamicObstacle, CityLifeContext, CityLifeTelemetry } from '../../../shared/city-life';
import type { CityTransportPosition, CityTransportTelemetry, CityTransportTrip } from '../../../shared/transport';
import { VEHICLE_CATALOG_BY_KEY, type CityGarage, type CityVehiclePosition, type CityVehicleTelemetry } from '../../../shared/vehicle';
import { disposeCityGeometry, generateCityGeometry, type CityGeometryResult, type CityQuality, type CityRenderBounds } from './city-geometry';
import { RoadNetworkManager } from './road-network';
import type { VehicleControlInput } from './vehicle-controller';
import { VehicleManager, type VehicleTouchControl } from './vehicle-manager';
import type { CityNavigation } from './navigation';
import { TransportManager } from './transport-manager';
import { CityLifeManager } from './city-life-manager';

export interface CityWorldOptions {
  container: HTMLElement;
  quality: CityQuality;
  lifeContext: CityLifeContext;
  initialCityMinutes: number;
  onLifeTelemetry?: (telemetry: CityLifeTelemetry) => void;
  onCityClockPersist?: (deltaMinutes: number) => Promise<boolean>;
  onSelect: (destinationId: string | null) => void;
  onStats: (stats: CityRenderStats) => void;
  onCameraChange?: (mode: CityCameraMode) => void;
  onError?: (message: string) => void;
  onVehicleTelemetry?: (telemetry: CityVehicleTelemetry) => void;
  onVehiclePersist?: (vehicleId: string, position: CityVehiclePosition) => void;
  onVehicleNotice?: (message: string, tone?: 'success' | 'error') => void;
  onTransportTelemetry?: (telemetry: CityTransportTelemetry) => void;
  onTransportStart?: (trip: CityTransportTrip, position: CityTransportPosition) => void;
  onTransportProgress?: (trip: CityTransportTrip, position: CityTransportPosition, progress: number) => void;
  onTransportArrived?: (trip: CityTransportTrip, position: CityTransportPosition) => void;
}

interface CameraTween {
  fromPosition: THREE.Vector3;
  toPosition: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  startedAt: number;
  duration: number;
}

const CAMERA_MODES: CityCameraMode[] = ['top', 'isometric', 'free', 'cinematic'];
const DRIVING_CAMERA_MODES: CityCameraMode[] = ['chase', 'cockpit', 'cinematic', 'top'];

export class CityWorldManager {
  private readonly options: CityWorldOptions;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly skyTexture: THREE.CanvasTexture;
  private readonly environmentTarget: THREE.WebGLRenderTarget;
  private readonly sun: THREE.DirectionalLight;
  private readonly hemisphere: THREE.HemisphereLight;
  private readonly fill: THREE.DirectionalLight;
  private readonly life: CityLifeManager;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly resizeObserver: ResizeObserver;
  private readonly keys = new Set<string>();
  private readonly pendingKeys = new Set<string>();
  private readonly vehicles: VehicleManager;
  private readonly transport: TransportManager;
  private readonly driveTarget = new THREE.Vector3();
  private routeLine: THREE.Line | null = null;
  private audioContext: AudioContext | null = null;
  private frame = 0;
  private disposed = false;
  private suspended = false;
  private paused = false;
  private data: CityDistrictData | null = null;
  private geometry: CityGeometryResult | null = null;
  private destinations: CityDestination[] = [];
  private bounds: CityRenderBounds | null = null;
  private mode: CityCameraMode = 'isometric';
  private selectedId: string | null = null;
  private cameraTween: CameraTween | null = null;
  private label: THREE.Sprite | null = null;
  private pointerStart: { x: number; y: number } | null = null;
  private lastStatsAt = 0;
  private lastFrameAt = 0;

  constructor(options: CityWorldOptions) {
    this.options = options;
    this.renderer = new THREE.WebGLRenderer({ antialias: options.quality !== 'low', powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, options.quality === 'high' ? 1.75 : options.quality === 'medium' ? 1.35 : 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.renderer.shadowMap.enabled = options.quality === 'high';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.environmentTarget = pmrem.fromScene(room, 0.04);
    this.scene.environment = this.environmentTarget.texture;
    this.scene.environmentIntensity = options.quality === 'low' ? 0.18 : 0.28;
    room.dispose();
    pmrem.dispose();
    this.renderer.domElement.className = 'city-webgl-canvas';
    this.renderer.domElement.tabIndex = 0;
    this.renderer.domElement.setAttribute('aria-label', 'Esplorazione tridimensionale del quartiere di New York');
    options.container.appendChild(this.renderer.domElement);
    this.skyTexture = createSkyTexture();
    this.scene.background = this.skyTexture;
    this.scene.fog = new THREE.Fog('#b7c4c7', 320, 1900);
    this.camera = new THREE.PerspectiveCamera(47, 1, 0.5, 6500);
    this.camera.position.set(260, 240, 260);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = 18;
    this.controls.maxDistance = 1500;
    this.controls.maxPolarAngle = Math.PI / 2.04;
    this.controls.target.set(0, 0, 0);
    this.controls.addEventListener('start', () => { this.cameraTween = null; });
    this.hemisphere = new THREE.HemisphereLight('#dce8ed', '#62644f', 1.22);
    this.scene.add(this.hemisphere);
    this.sun = new THREE.DirectionalLight('#fff0d2', 2.65);
    this.sun.position.set(-360, 420, 240);
    this.sun.castShadow = options.quality === 'high';
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.radius = 4;
    this.sun.shadow.camera.left = -620;
    this.sun.shadow.camera.right = 620;
    this.sun.shadow.camera.top = 620;
    this.sun.shadow.camera.bottom = -620;
    this.sun.shadow.camera.near = 20;
    this.sun.shadow.camera.far = 1500;
    this.sun.shadow.bias = -0.00025;
    this.scene.add(this.sun, this.sun.target);
    this.fill = new THREE.DirectionalLight('#9eb7c8', 0.34);
    this.fill.position.set(300, 180, -400);
    this.scene.add(this.fill);
    this.vehicles = new VehicleManager({
      quality: options.quality,
      onPersist: (vehicleId, position) => options.onVehiclePersist?.(vehicleId, position),
      onTelemetry: (telemetry) => options.onVehicleTelemetry?.(telemetry),
      onNotice: (message, tone) => options.onVehicleNotice?.(message, tone),
    });
    this.scene.add(this.vehicles.root);
    this.transport = new TransportManager({
      quality: options.quality,
      onTelemetry: (telemetry) => options.onTransportTelemetry?.(telemetry),
      onStart: (trip, position) => options.onTransportStart?.(trip, position),
      onProgress: (trip, position, progress) => options.onTransportProgress?.(trip, position, progress),
      onArrived: (trip, position) => options.onTransportArrived?.(trip, position),
    });
    this.scene.add(this.transport.root);
    this.life = new CityLifeManager({
      quality: options.quality,
      context: options.lifeContext,
      initialMinutes: options.initialCityMinutes,
      scene: this.scene,
      sun: this.sun,
      hemisphere: this.hemisphere,
      fill: this.fill,
      skyTexture: this.skyTexture,
      onTelemetry: (telemetry) => options.onLifeTelemetry?.(telemetry),
      onClockPersist: options.onCityClockPersist,
    });
    this.scene.add(this.life.root);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(options.container);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.addEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('pagehide', this.onPageHide);
    this.resize();
    this.applyCameraPreset('isometric', true);
    this.animate(0);
  }

  setDistrict(data: CityDistrictData, destinations: CityDestination[]): void {
    this.setRoute(null);
    this.transport.clear();
    this.vehicles.root.visible = true;
    const next = generateCityGeometry(data, destinations, this.options.quality);
    if (this.geometry) disposeCityGeometry(this.geometry.group);
    this.clearLabel();
    this.data = data;
    this.destinations = destinations;
    this.geometry = next;
    this.bounds = next.bounds;
    this.selectedId = null;
    this.scene.add(next.group);
    if (this.mode === 'chase' || this.mode === 'cockpit') this.mode = 'free';
    const network = new RoadNetworkManager(data);
    this.vehicles.setDistrict(data, network);
    this.life.setDistrict(data, network, this.districtTarget(), next);
    this.updateSun();
    this.applyCameraPreset(this.mode, true);
    this.emitStats();
  }

  setGarage(garage: CityGarage): void {
    if (this.disposed || this.suspended) return;
    this.vehicles.setGarage(garage);
  }

  setLifeContext(context: Partial<CityLifeContext>): void {
    this.life.setContext(context);
  }

  setCityTime(minutes: number): void {
    this.life.setCityTime(minutes);
  }

  addExternalCityMinutes(minutes: number): void {
    this.life.addExternalCityMinutes(minutes);
  }

  flushCityClock(): void {
    this.life.flushClock(performance.now() / 1000);
  }

  suspend(): void {
    if (this.disposed || this.suspended) return;
    this.suspended = true;
    this.paused = true;
    this.keys.clear();
    this.pendingKeys.clear();
    this.vehicles.clearTouch();
    this.flushCityClock();
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  resume(): void {
    if (this.disposed || !this.suspended) return;
    this.suspended = false;
    this.paused = false;
    this.lastFrameAt = 0;
    this.frame = requestAnimationFrame(this.animate);
  }

  setPaused(paused: boolean): void {
    if (this.disposed || this.suspended || this.paused === paused) return;
    this.paused = paused;
    this.keys.clear();
    this.pendingKeys.clear();
    this.vehicles.clearTouch();
    if (paused) {
      this.flushCityClock();
      this.vehicles.flush();
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    } else {
      this.lastFrameAt = 0;
      this.frame = requestAnimationFrame(this.animate);
    }
  }

  setRoute(navigation: CityNavigation | null): void {
    if (this.routeLine) {
      this.routeLine.removeFromParent();
      this.routeLine.geometry.dispose();
      (this.routeLine.material as THREE.Material).dispose();
      this.routeLine = null;
    }
    if (!navigation || navigation.points.length < 2) return;
    const geometry = new THREE.BufferGeometry().setFromPoints(navigation.points.map((point) => new THREE.Vector3(point.x, 0.32, point.z)));
    const material = new THREE.LineBasicMaterial({ color: '#f4d58a', depthTest: false, transparent: true, opacity: 0.96 });
    this.routeLine = new THREE.Line(geometry, material);
    this.routeLine.renderOrder = 12;
    this.routeLine.frustumCulled = false;
    this.scene.add(this.routeLine);
  }

  startTransport(trip: CityTransportTrip, navigation: CityNavigation): boolean {
    if (this.disposed || this.suspended) return false;
    if (this.vehicles.isDriving) {
      this.options.onVehicleNotice?.('Esci dall’automobile prima di prenotare un altro trasporto.', 'error');
      return false;
    }
    const active = this.vehicles.activeVehicle;
    if (trip.mode === 'automatic' && !active) {
      this.options.onVehicleNotice?.('Seleziona un’automobile attiva nel garage.', 'error');
      return false;
    }
    this.transport.start(trip, navigation, active ? { catalogKey: active.catalogKey, color: active.color } : undefined, this.data?.id);
    this.vehicles.root.visible = trip.mode !== 'automatic';
    this.keys.clear();
    this.pendingKeys.clear();
    this.mode = 'chase';
    this.controls.enabled = false;
    this.controls.autoRotate = false;
    this.cameraTween = null;
    this.options.onCameraChange?.(this.mode);
    this.updateDrivingCamera(0.016, performance.now(), true);
    return true;
  }

  skipTransport(): void {
    if (!this.disposed && !this.suspended) this.transport.skip();
  }

  clearTransport(): void {
    if (this.disposed || this.suspended) return;
    this.transport.clear();
    this.vehicles.root.visible = true;
    this.controls.enabled = true;
    this.mode = 'free';
    this.options.onCameraChange?.(this.mode);
    this.applyCameraPreset(this.mode);
  }

  setCameraMode(mode: CityCameraMode): void {
    const driving = this.vehicles.isDriving;
    const transporting = this.transport.active;
    if (!driving && !transporting && (mode === 'chase' || mode === 'cockpit')) {
      this.options.onVehicleNotice?.('Entra in un veicolo per usare questa telecamera.', 'error');
      return;
    }
    if ((driving || transporting) && (mode === 'free' || mode === 'isometric')) mode = 'chase';
    this.mode = mode;
    this.controls.enabled = !driving && !transporting;
    this.controls.autoRotate = !driving && !transporting && mode === 'cinematic';
    this.controls.autoRotateSpeed = 0.42;
    this.controls.minPolarAngle = mode === 'top' ? 0 : mode === 'isometric' ? 0.22 : 0.04;
    this.controls.maxPolarAngle = mode === 'top' ? 0.22 : mode === 'cinematic' ? 1.3 : Math.PI / 2.04;
    if (driving || transporting) {
      this.cameraTween = null;
      this.updateDrivingCamera(0.016, performance.now());
    } else {
      this.applyCameraPreset(mode);
    }
    this.options.onCameraChange?.(mode);
  }

  enterActiveVehicle(): boolean {
    if (this.disposed || this.suspended) return false;
    if (this.transport.active) {
      this.options.onVehicleNotice?.('Il trasferimento automatico è già in corso.', 'error');
      return false;
    }
    if (!this.vehicles.enter()) return false;
    this.keys.clear();
    this.pendingKeys.clear();
    this.mode = 'chase';
    this.controls.enabled = false;
    this.cameraTween = null;
    this.driveTarget.copy(this.controls.target);
    this.options.onCameraChange?.(this.mode);
    this.updateDrivingCamera(0.016, performance.now());
    return true;
  }

  exitActiveVehicle(): boolean {
    if (this.disposed || this.suspended) return false;
    if (!this.vehicles.exit()) return false;
    this.keys.clear();
    this.pendingKeys.clear();
    this.mode = 'free';
    this.controls.enabled = true;
    this.options.onCameraChange?.(this.mode);
    this.focusVehicle();
    return true;
  }

  toggleParked(): boolean {
    return !this.disposed && !this.suspended && this.vehicles.toggleParked();
  }

  resetVehicle(): void {
    if (!this.disposed && !this.suspended) this.vehicles.reset();
  }

  setTouchControl(control: VehicleTouchControl, pressed: boolean): void {
    if (!this.disposed && !this.suspended) this.vehicles.setTouchControl(control, pressed);
  }

  flushVehicle(): void {
    if (!this.disposed && !this.suspended) this.vehicles.flush();
  }

  focusVehicle(): void {
    const position = this.vehicles.position;
    if (!position) return;
    const target = new THREE.Vector3(position.x, 1, position.z);
    if (this.vehicles.isDriving) {
      this.updateDrivingCamera(0.016, performance.now(), true);
      return;
    }
    const behind = new THREE.Vector3(-Math.sin(position.heading) * 15, 10, -Math.cos(position.heading) * 15);
    this.tweenCamera(target.clone().add(behind), target);
  }

  horn(): void {
    this.audioContext ??= new AudioContext();
    void this.audioContext.resume();
    const now = this.audioContext.currentTime;
    const gain = this.audioContext.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.16, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
    gain.connect(this.audioContext.destination);
    for (const frequency of [370, 466]) {
      const oscillator = this.audioContext.createOscillator();
      oscillator.type = 'square';
      oscillator.frequency.setValueAtTime(frequency, now);
      oscillator.connect(gain);
      oscillator.start(now);
      oscillator.stop(now + 0.33);
    }
  }

  private updateDrivingCamera(delta: number, time: number, immediate = false): void {
    const transporting = this.transport.active;
    const position = transporting ? this.transport.position : this.vehicles.position;
    const vehicle = this.vehicles.activeVehicle;
    const specs = transporting ? this.transport.specs : vehicle ? VEHICLE_CATALOG_BY_KEY[vehicle.catalogKey] : null;
    if (!position || !specs) return;
    const center = new THREE.Vector3(position.x, 0.7, position.z);
    const forward = new THREE.Vector3(Math.sin(position.heading), 0, Math.cos(position.heading));
    const desired = new THREE.Vector3();
    const target = new THREE.Vector3();
    if (this.mode === 'cockpit') {
      desired.copy(center).addScaledVector(forward, 0.25);
      desired.y = specs.height * 0.82;
      target.copy(center).addScaledVector(forward, 36);
      target.y = specs.height * 0.72;
    } else if (this.mode === 'top') {
      desired.copy(center).add(new THREE.Vector3(0, 155, 0.01));
      target.copy(center);
    } else if (this.mode === 'cinematic') {
      const angle = time * 0.00016 + position.heading;
      const radius = 10 + specs.length;
      desired.copy(center).add(new THREE.Vector3(Math.sin(angle) * radius, 5.5, Math.cos(angle) * radius));
      target.copy(center).add(new THREE.Vector3(0, 0.8, 0));
    } else {
      desired.copy(center).addScaledVector(forward, -(6.5 + specs.length * 0.65));
      desired.y = 3.4 + specs.height * 0.72;
      target.copy(center).addScaledVector(forward, 7);
      target.y = 1.15;
    }
    if (immediate) {
      this.camera.position.copy(desired);
      this.driveTarget.copy(target);
    } else {
      const blend = 1 - Math.exp(-delta * (this.mode === 'cockpit' ? 14 : 5.5));
      this.camera.position.lerp(desired, blend);
      this.driveTarget.lerp(target, blend);
    }
    this.camera.lookAt(this.driveTarget);
  }

  focusDestination(destination: CityDestination | null): void {
    this.selectedId = destination?.id ?? null;
    this.updateMarkerColors();
    this.updateLabel(destination);
    if (!destination || this.vehicles.isDriving || this.transport.active) return;
    const target = new THREE.Vector3(destination.x, 0, destination.z);
    const offset = this.cameraOffset(this.mode, true);
    this.tweenCamera(target.clone().add(offset), target);
  }

  clearSelection(): void {
    this.selectedId = null;
    this.updateMarkerColors();
    this.clearLabel();
  }

  zoom(factor: number): void {
    if (this.vehicles.isDriving || this.transport.active) return;
    const offset = this.camera.position.clone().sub(this.controls.target);
    const distance = clamp(offset.length() * factor, this.controls.minDistance, this.controls.maxDistance);
    offset.setLength(distance);
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
  }

  resetView(): void {
    if (this.transport.active) return;
    if (this.vehicles.isDriving) {
      this.resetVehicle();
      return;
    }
    this.clearSelection();
    this.options.onSelect(null);
    this.applyCameraPreset(this.mode);
  }

  private updateSun(): void {
    const target = this.districtTarget();
    this.sun.target.position.copy(target);
    this.sun.position.copy(target).add(new THREE.Vector3(-360, 420, 240));
    this.sun.target.updateMatrixWorld();
  }

  private cameraOffset(mode: CityCameraMode, focused = false): THREE.Vector3 {
    const scale = focused ? 0.42 : 1;
    if (mode === 'top') return new THREE.Vector3(0, 470 * scale, 0.01);
    if (mode === 'isometric') return new THREE.Vector3(210 * scale, 190 * scale, 210 * scale);
    if (mode === 'free') return new THREE.Vector3(140 * scale, 105 * scale, 180 * scale);
    if (mode === 'chase') return new THREE.Vector3(12 * scale, 7 * scale, 12 * scale);
    if (mode === 'cockpit') return new THREE.Vector3(0, 2 * scale, 0.01);
    return new THREE.Vector3(280 * scale, 160 * scale, 280 * scale);
  }

  private districtTarget(): THREE.Vector3 {
    if (!this.bounds) return new THREE.Vector3(0, 0, 0);
    return new THREE.Vector3((this.bounds.minX + this.bounds.maxX) / 2, 0, (this.bounds.minZ + this.bounds.maxZ) / 2);
  }

  private applyCameraPreset(mode: CityCameraMode, immediate = false): void {
    if (this.vehicles.isDriving || this.transport.active) {
      this.updateDrivingCamera(0.016, performance.now(), immediate);
      return;
    }
    const target = this.districtTarget();
    const position = target.clone().add(this.cameraOffset(mode));
    if (immediate) {
      this.cameraTween = null;
      this.camera.position.copy(position);
      this.controls.target.copy(target);
      this.camera.lookAt(target);
      this.controls.update();
    } else {
      this.tweenCamera(position, target);
    }
  }

  private tweenCamera(position: THREE.Vector3, target: THREE.Vector3): void {
    this.cameraTween = {
      fromPosition: this.camera.position.clone(),
      toPosition: position,
      fromTarget: this.controls.target.clone(),
      toTarget: target,
      startedAt: performance.now(),
      duration: 850,
    };
  }

  private updateMarkerColors(): void {
    if (!this.geometry) return;
    for (const mesh of this.geometry.markerMeshes) {
      const ids = mesh.userData.destinationIds as string[];
      ids.forEach((id, index) => {
        const destination = this.destinations.find((item) => item.id === id);
        const selected = id === this.selectedId;
        const color = selected ? '#f5d78e' : destination?.kind === 'property' ? '#8fb39a' : mesh === this.geometry?.markerMeshes[0] ? '#c6a15b' : '#e2c77e';
        mesh.setColorAt(index, new THREE.Color(color));
      });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  private updateLabel(destination: CityDestination | null): void {
    this.clearLabel();
    if (!destination) return;
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 160;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.fillStyle = 'rgba(24, 29, 26, 0.92)';
    context.fillRect(8, 8, 624, 144);
    context.strokeStyle = '#c6a15b';
    context.lineWidth = 3;
    context.strokeRect(8, 8, 624, 144);
    context.fillStyle = '#f5efe2';
    context.font = '600 32px sans-serif';
    context.fillText(destination.name, 30, 65, 580);
    context.fillStyle = '#c9b78f';
    context.font = '20px sans-serif';
    context.fillText(destination.kindLabel, 30, 112, 580);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
    this.label = new THREE.Sprite(material);
    this.label.position.set(destination.x, 14, destination.z);
    this.label.scale.set(52, 13, 1);
    this.label.renderOrder = 20;
    this.scene.add(this.label);
  }

  private clearLabel(): void {
    if (!this.label) return;
    this.label.removeFromParent();
    this.label.material.map?.dispose();
    this.label.material.dispose();
    this.label = null;
  }

  private onPointerDown = (event: PointerEvent): void => {
    this.pointerStart = { x: event.clientX, y: event.clientY };
    this.renderer.domElement.focus();
  };

  private onPointerUp = (event: PointerEvent): void => {
    const start = this.pointerStart;
    this.pointerStart = null;
    if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) return;
    const destinationId = this.pickDestination(event);
    this.options.onSelect(destinationId);
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (event.buttons !== 0) return;
    this.renderer.domElement.style.cursor = this.pickDestination(event) ? 'pointer' : 'grab';
  };

  private pickDestination(event: PointerEvent): string | null {
    if (!this.geometry) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.geometry.markerMeshes, false);
    const hit = hits[0];
    if (!hit || hit.instanceId === undefined) return null;
    const ids = hit.object.userData.destinationIds as string[] | undefined;
    return ids?.[hit.instanceId] ?? null;
  }

  private onContextLost = (event: Event): void => {
    event.preventDefault();
    this.options.onError?.('Contesto WebGL interrotto. Ricarica la vista per riprendere l’esplorazione.');
  };

  private onKeyDown = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement | null;
    if (target?.matches('input, textarea, select, [contenteditable="true"]')) return;
    const key = event.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift', ' '].includes(key)) this.pendingKeys.add(key);
    if (event.repeat && ['c', 'e', 'r', 'p', 'h'].includes(key)) return;
    if (this.transport.active) {
      this.pendingKeys.clear();
      if (key === 'c') {
        const next = DRIVING_CAMERA_MODES[(DRIVING_CAMERA_MODES.indexOf(this.mode) + 1) % DRIVING_CAMERA_MODES.length];
        this.setCameraMode(next);
      }
      return;
    }
    if (this.vehicles.isDriving) {
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
        this.keys.add(key);
        if (key.startsWith('arrow') || key === ' ') event.preventDefault();
      }
      if (key === 'c') {
        const next = DRIVING_CAMERA_MODES[(DRIVING_CAMERA_MODES.indexOf(this.mode) + 1) % DRIVING_CAMERA_MODES.length];
        this.setCameraMode(next);
      }
      if (key === 'e') this.exitActiveVehicle();
      if (key === 'r') this.resetVehicle();
      if (key === 'p') this.toggleParked();
      if (key === 'h') this.horn();
      return;
    }
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(key)) {
      this.keys.add(key);
      if (key.startsWith('arrow')) event.preventDefault();
    }
    if (key === 'e') {
      this.enterActiveVehicle();
      return;
    }
    if (key === 'c') {
      const next = CAMERA_MODES[(CAMERA_MODES.indexOf(this.mode) + 1) % CAMERA_MODES.length];
      this.setCameraMode(next);
    }
    if (key === 'r') this.resetView();
    if (key === '+' || key === '=') this.zoom(0.82);
    if (key === '-') this.zoom(1.22);
  };

  private keyActive(key: string): boolean {
    return this.keys.has(key) || this.pendingKeys.has(key);
  }

  private onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.key.toLowerCase());
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.pendingKeys.clear();
    this.vehicles.clearTouch();
  };

  private onPageHide = (): void => {
    if (this.suspended || this.disposed) return;
    this.flushCityClock();
    this.vehicles.flush();
  };

  private moveCamera(delta: number): void {
    if (this.vehicles.isDriving || this.transport.active || this.mode === 'cinematic') return;
    const forward = this.controls.target.clone().sub(this.camera.position);
    forward.y = 0;
    if (forward.lengthSq() < 0.001) forward.set(0, 0, -1);
    forward.normalize();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const movement = new THREE.Vector3();
    if (this.keyActive('w') || this.keyActive('arrowup')) movement.add(forward);
    if (this.keyActive('s') || this.keyActive('arrowdown')) movement.sub(forward);
    if (this.keyActive('d') || this.keyActive('arrowright')) movement.add(right);
    if (this.keyActive('a') || this.keyActive('arrowleft')) movement.sub(right);
    if (movement.lengthSq() === 0) return;
    movement.normalize().multiplyScalar((this.keyActive('shift') ? 190 : 72) * delta);
    this.camera.position.add(movement);
    this.controls.target.add(movement);
  }

  private resize(): void {
    const width = this.options.container.clientWidth;
    const height = this.options.container.clientHeight;
    if (!width || !height) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  private emitStats(): void {
    if (!this.data) return;
    this.options.onStats({
      buildings: this.data.counts.buildings,
      roads: this.data.counts.roads,
      destinations: this.destinations.length,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
    });
  }

  private animate = (time: number): void => {
    if (this.disposed || this.suspended || this.paused) return;
    this.frame = requestAnimationFrame(this.animate);
    const delta = this.lastFrameAt ? Math.min(0.2, Math.max(0.001, (time - this.lastFrameAt) / 1000)) : 0.001;
    this.lastFrameAt = time;
    const driving = this.vehicles.isDriving;
    const transporting = this.transport.active;
    if (this.cameraTween && !driving && !transporting) {
      const progress = clamp((time - this.cameraTween.startedAt) / this.cameraTween.duration, 0, 1);
      const eased = 1 - (1 - progress) ** 3;
      this.camera.position.lerpVectors(this.cameraTween.fromPosition, this.cameraTween.toPosition, eased);
      this.controls.target.lerpVectors(this.cameraTween.fromTarget, this.cameraTween.toTarget, eased);
      if (progress >= 1) this.cameraTween = null;
    }
    const input: VehicleControlInput = {
      accelerator: this.keyActive('w') || this.keyActive('arrowup') ? 1 : 0,
      brake: 0,
      reverse: this.keyActive('s') || this.keyActive('arrowdown') ? 1 : 0,
      steering: (this.keyActive('d') || this.keyActive('arrowright') ? 1 : 0) - (this.keyActive('a') || this.keyActive('arrowleft') ? 1 : 0),
      handbrake: this.keyActive(' '),
    };
    const focus = this.transport.active && this.transport.position
      ? this.transport.position
      : this.vehicles.isDriving && this.vehicles.position
        ? this.vehicles.position
        : this.controls.target;
    const heading = this.transport.active && this.transport.position
      ? this.transport.position.heading
      : this.vehicles.position?.heading ?? 0;
    const externalObstacles: CityDynamicObstacle[] = [];
    const externalPosition = this.transport.active ? this.transport.position : this.vehicles.position;
    const externalSpecs = this.transport.active ? this.transport.specs : this.vehicles.activeVehicle ? VEHICLE_CATALOG_BY_KEY[this.vehicles.activeVehicle.catalogKey] : null;
    if (externalPosition && externalSpecs) {
      externalObstacles.push({
        id: this.transport.active ? 'transport-player' : 'personal-player',
        kind: 'vehicle',
        x: externalPosition.x,
        z: externalPosition.z,
        heading: externalPosition.heading,
        length: externalSpecs.length,
        width: externalSpecs.width,
      });
    }
    this.life.update({
      delta,
      elapsedSeconds: time / 1000,
      focus,
      heading,
      externalObstacles,
      advanceClock: !transporting,
    });
    this.vehicles.update(delta, input, time, this.life.environment, this.life.getObstacles());
    this.transport.update(delta, time, this.life.environment, this.life.getObstacles());
    if (this.vehicles.isDriving || this.transport.active) {
      this.updateDrivingCamera(delta, time);
    } else {
      this.moveCamera(delta);
      this.controls.update();
    }
    this.pendingKeys.clear();
    this.renderer.render(this.scene, this.camera);
    if (time - this.lastStatsAt > 1200) {
      this.lastStatsAt = time;
      this.emitStats();
    }
  };

  dispose(flushVehicle = true): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('pagehide', this.onPageHide);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.removeEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.controls.dispose();
    this.vehicles.dispose(flushVehicle && !this.suspended);
    this.transport.dispose();
    this.life.dispose();
    this.setRoute(null);
    if (this.audioContext) void this.audioContext.close();
    if (this.geometry) disposeCityGeometry(this.geometry.group);
    this.clearLabel();
    this.scene.clear();
    this.scene.background = null;
    this.scene.environment = null;
    this.environmentTarget.dispose();
    this.skyTexture.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

function createSkyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 512;
  const context = canvas.getContext('2d')!;
  const gradient = context.createLinearGradient(0, 0, 0, 512);
  gradient.addColorStop(0, '#6f8fa8');
  gradient.addColorStop(0.48, '#b7c8cd');
  gradient.addColorStop(1, '#e5d8bd');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 32, 512);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}
