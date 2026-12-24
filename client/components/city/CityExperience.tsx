import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Building2, Camera, Car, Compass, Expand,
  DoorOpen, GalleryHorizontalEnd, Gauge, Hand, Info, KeyRound, Map as MapIcon, MapPin, Minus, Plus,
  RotateCcw, Search, Volume2, Warehouse, X, Clock, Navigation,
} from 'lucide-react';
import {
  CITY_CAMERA_LABELS,
  CITY_DISTRICT_NAMES,
  CITY_DISTRICT_PROJECTIONS,
  CITY_ROUTING_BOUNDARY_LAT,
  CITY_ROUTING_DISTRICT_IDS,
  convertCityPoint,
  unprojectCityPoint,
  type CityCameraMode,
  type CityDestination,
  type CityDistrictData,
  type CityDistrictId,
  type CityIndex,
  type CityRenderStats,
  type CityRoutingData,
  projectCityPoint,
} from '../../../shared/city';
import type { DashboardData, PageName, Property } from '../../../shared/types';
import {
  CITY_SIGNAL_LABELS,
  EMPTY_CITY_LIFE_TELEMETRY,
  cityEventBoost,
  cityTimelineMinutes,
  formatCityTime,
  type CityLifeTelemetry,
} from '../../../shared/city-life';
import {
  EMPTY_TRANSPORT_TELEMETRY,
  TRANSPORT_MODE_LABELS,
  type CityTransportPosition,
  type CityTransportTelemetry,
  type CityTransportTrip,
  type TransportMode,
  transportServesDistrict,
} from '../../../shared/transport';
import {
  EMPTY_VEHICLE_TELEMETRY,
  VEHICLE_CATALOG_BY_KEY,
  type CityGarage,
  type CityVehiclePosition,
  type CityVehicleTelemetry,
  type VehicleCatalogKey,
} from '../../../shared/vehicle';
import { api } from '../../lib/api';
import { loadCityDistrict, loadCityIndex, loadCityRouting } from '../../lib/city/data';
import { destinationsForDistrict } from '../../lib/city/destinations';
import { vehicleDistrictTransition } from '../../lib/city/district-transition';
import { useCityProfessionalDirectory } from '../../lib/city/use-professional-directory';
import { RoadNetworkManager } from '../../lib/city/road-network';
import { RoutePlanner } from '../../lib/city/route-planner';
import { buildNavigation, navigationForDistrict, navigationFromPoints, navigationProgress, type CityNavigation } from '../../lib/city/navigation';
import { consumeCityTripRequest, type CityTripRequest } from '../../lib/city/trip-request';
import type { VehicleTouchControl } from '../../lib/city/vehicle-manager';
import { CityWorldManager } from '../../lib/city/world';
import { cx } from '../../lib/format';
import { EmptyState, LoadingBlock } from '../ui';
import { CityGaragePanel } from './CityGaragePanel';
import { CityStrategicMap } from './CityStrategicMap';
import { CityTransportPanel } from './CityTransportPanel';
import { CityDestinationExperience } from './CityDestinationExperience';

const EXPLORE_CAMERA_MODES: CityCameraMode[] = ['top', 'isometric', 'free', 'cinematic'];
const DRIVING_CAMERA_MODES: CityCameraMode[] = ['chase', 'cockpit', 'cinematic', 'top'];
const COLLISION_LABELS = {
  building: 'Ostacolo: edificio',
  road: 'Limite della carreggiata',
  bounds: 'Limite del quartiere',
  vehicle: 'Ostacolo: veicolo',
  pedestrian: 'Attenzione: pedone',
};

function isRoutingDistrict(districtId: CityDistrictId | null | undefined): boolean {
  return Boolean(districtId && (CITY_ROUTING_DISTRICT_IDS as readonly string[]).includes(districtId));
}

function mergeCityClockDashboard(current: DashboardData, next: DashboardData): DashboardData {
  if (current.save.week !== next.save.week || current.save.gameDate !== next.save.gameDate) return current;
  const currentAbsolute = cityTimelineMinutes(current.save.cityDayOffset, current.save.cityTimeMinutes);
  const nextAbsolute = cityTimelineMinutes(next.save.cityDayOffset, next.save.cityTimeMinutes);
  if (nextAbsolute < currentAbsolute) return current;
  return {
    ...current,
    save: {
      ...current.save,
      cityTimeMinutes: next.save.cityTimeMinutes,
      cityDayOffset: next.save.cityDayOffset,
      updatedAt: next.save.updatedAt,
    },
  };
}

export function CityExperience({ dashboard, properties, navigate, notify, onDashboard }: {
  dashboard: DashboardData;
  properties: Property[];
  navigate: (page: PageName) => void;
  notify: (message: string, tone?: 'success' | 'error') => void;
  onDashboard: (dashboard: DashboardData) => void;
}) {
  const [index, setIndex] = useState<CityIndex | null>(null);
  const [indexError, setIndexError] = useState('');
  const [view, setView] = useState<'map' | 'explore'>('map');
  const [districtId, setDistrictId] = useState<CityDistrictId | null>(null);
  const [data, setData] = useState<CityDistrictData | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedDistrictId, setSelectedDistrictId] = useState<CityDistrictId | null>(null);
  const [routingData, setRoutingData] = useState<CityRoutingData | null>(null);
  const [routingError, setRoutingError] = useState('');
  const [catalogData, setCatalogData] = useState<Partial<Record<CityDistrictId, CityDistrictData>>>({});
  const [cameraMode, setCameraMode] = useState<CityCameraMode>('isometric');
  const [stats, setStats] = useState<CityRenderStats | null>(null);
  const [loadingDistrict, setLoadingDistrict] = useState(false);
  const [worldReady, setWorldReady] = useState(false);
  const [worldError, setWorldError] = useState('');
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'property' | 'gallery' | 'museum' | 'other'>('all');
  const [garageOpen, setGarageOpen] = useState(false);
  const [garage, setGarage] = useState<CityGarage | null>(null);
  const [garageBusy, setGarageBusy] = useState(false);
  const [telemetry, setTelemetry] = useState<CityVehicleTelemetry>({ ...EMPTY_VEHICLE_TELEMETRY });
  const [transportTelemetry, setTransportTelemetry] = useState<CityTransportTelemetry>({ ...EMPTY_TRANSPORT_TELEMETRY });
  const [lifeTelemetry, setLifeTelemetry] = useState<CityLifeTelemetry>({ ...EMPTY_CITY_LIFE_TELEMETRY });
  const [activeTrip, setActiveTrip] = useState<CityTransportTrip | null>(null);
  const [transportBusy, setTransportBusy] = useState(false);
  const [appointmentId, setAppointmentId] = useState<string | null>(null);
  const [lastArrival, setLastArrival] = useState<CityTransportTrip | null>(null);
  const [experienceDestination, setExperienceDestination] = useState<CityDestination | null>(null);
  const [experienceArrived, setExperienceArrived] = useState(false);
  const canvasContainer = useRef<HTMLDivElement>(null);
  const worldRef = useRef<CityWorldManager | null>(null);
  const loadSequence = useRef(0);
  const garageRef = useRef<CityGarage | null>(null);
  const dataRef = useRef<CityDistrictData | null>(null);
  const catalogDataRef = useRef<Partial<Record<CityDistrictId, CityDistrictData>>>({});
  const activeVehicleRef = useRef<CityGarage['vehicles'][number] | null>(null);
  const transportRunningRef = useRef(false);
  const cameraModeRef = useRef(cameraMode);
  const mountedRef = useRef(true);
  const persistSequence = useRef(0);
  const activeTripRef = useRef<CityTransportTrip | null>(null);
  const pendingTripRequest = useRef<CityTripRequest | null>(null);
  const startedTransportRef = useRef<string | null>(null);
  const navigateWhenReadyRef = useRef(false);
  const districtTransitionRef = useRef(false);
  const districtTransitionSequence = useRef(0);
  const transportProgressSequence = useRef(0);
  const transportMutationSequence = useRef(0);
  const transportDistrictSequence = useRef(0);
  const transportWaitApplied = useRef<Set<string>>(new Set());
  const quality = dashboard.save.settings.quality;
  const saveId = dashboard.save.id;
  const dashboardRef = useRef(dashboard);
  dashboardRef.current = dashboard;
  dataRef.current = data;
  catalogDataRef.current = catalogData;
  const { directory, error: directoryError, reload: reloadDirectory } = useCityProfessionalDirectory(saveId);
  const destinations = useMemo(() => data ? destinationsForDistrict(data, properties, directory) : [], [data, properties, directory]);
  const catalogDestinations = useMemo(() => Object.values(catalogData)
    .filter((district): district is CityDistrictData => Boolean(district))
    .flatMap((district) => destinationsForDistrict(district, properties, directory)), [catalogData, properties, directory]);
  cameraModeRef.current = cameraMode;

  const updateGarage = useCallback((next: CityGarage) => {
    garageRef.current = next;
    if (mountedRef.current) setGarage(next);
  }, []);

  const updateActiveTrip = useCallback((next: CityTransportTrip | null) => {
    activeTripRef.current = next;
    if (mountedRef.current) setActiveTrip(next);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    if (directoryError) notify(`Directory professionale non completa: ${directoryError}`, 'error');
  }, [directoryError, notify]);

  useEffect(() => {
    let active = true;
    loadCityIndex().then((result) => {
      if (active) setIndex(result);
    }).catch((reason) => {
      if (active) setIndexError(reason instanceof Error ? reason.message : 'Mappa città non disponibile');
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    loadCityRouting().then((result) => {
      if (active) setRoutingData(result);
    }).catch((reason) => {
      if (active) setRoutingError(reason instanceof Error ? reason.message : 'Routing interquartiere non disponibile');
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    garageRef.current = null;
    setGarage(null);
    api.garage(saveId).then((result) => {
      if (active) updateGarage(result);
    }).catch((reason) => {
      if (active) notify(reason instanceof Error ? reason.message : 'Garage non disponibile', 'error');
    });
    return () => { active = false; };
  }, [saveId, notify, updateGarage]);

  const loadDistrict = useCallback(async (id: CityDistrictId, explore: boolean, automatic = false) => {
    const currentTrip = activeTripRef.current;
    if (!automatic && currentTrip && (currentTrip.status === 'waiting' || currentTrip.status === 'in_progress') && startedTransportRef.current === currentTrip.id) {
      notify('Completa o annulla il viaggio in corso prima di cambiare quartiere.', 'error');
      return false;
    }
    if (!automatic && currentTrip && (currentTrip.status === 'completed' || currentTrip.status === 'cancelled')) {
      updateActiveTrip(null);
      setAppointmentId(null);
    }
    if (automatic) worldRef.current?.suspend();
    startedTransportRef.current = null;
    if (!automatic) worldRef.current?.flushVehicle();
    const sequence = ++loadSequence.current;
    setDistrictId(id);
    setLoadingDistrict(true);
    setWorldError('');
    setSelectedId(null);
    setSelectedDistrictId(null);
    setData(null);
    setStats(null);
    setTelemetry({ ...EMPTY_VEHICLE_TELEMETRY });
    setCameraMode('isometric');
    if (!explore) setView('map');
    try {
      const result = await loadCityDistrict(id);
      if (sequence !== loadSequence.current) return false;
      setData(result);
      if (explore) setView('explore');
      return true;
    } catch (reason) {
      if (sequence !== loadSequence.current) return false;
      const message = reason instanceof Error ? reason.message : 'Quartiere non disponibile';
      setWorldError(message);
      notify(message, 'error');
      return false;
    } finally {
      if (sequence === loadSequence.current) setLoadingDistrict(false);
    }
  }, [notify, updateActiveTrip]);

  useEffect(() => {
    let active = true;
    const current = data ? [data] : [];
    const currentIds = current.map((district) => district.id);
    const connectedIds = data && routingData && isRoutingDistrict(data.id)
      ? routingData.districtIds.filter((id) => !currentIds.includes(id))
      : [];
    const ids = [...currentIds, ...connectedIds];
    Promise.all(ids.map((id) => id === data?.id && data ? Promise.resolve(data) : loadCityDistrict(id))).then((districts) => {
      if (!active) return;
      const next: Partial<Record<CityDistrictId, CityDistrictData>> = {};
      for (const district of districts) next[district.id] = district;
      for (const district of current) next[district.id] = district;
      setCatalogData(next);
    }).catch(() => {
      if (!active) return;
      const next: Partial<Record<CityDistrictId, CityDistrictData>> = {};
      for (const district of current) next[district.id] = district;
      setCatalogData(next);
    });
    return () => { active = false; };
  }, [data, routingData]);

  useEffect(() => {
    let active = true;
    setLastArrival(null);
    api.lastArrival(saveId).then((trip) => {
      if (active) setLastArrival(trip);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [saveId]);

  useEffect(() => {
    let active = true;
    transportWaitApplied.current.clear();
    updateActiveTrip(null);
    setTransportTelemetry({ ...EMPTY_TRANSPORT_TELEMETRY });
    setAppointmentId(null);
    api.activeTransport(saveId).then((trip) => {
      if (!active) return;
      const requested = consumeCityTripRequest();
      const pending = trip
        ? { appointmentId: trip.appointmentId ?? '', destination: trip.destination }
        : requested;
      if (trip) {
        if (trip.status === 'in_progress') transportWaitApplied.current.add(trip.id);
        updateActiveTrip(trip);
        setAppointmentId(trip.appointmentId);
      }
      if (pending) {
        pendingTripRequest.current = pending;
        setAppointmentId(pending.appointmentId || null);
        const resumeDistrict = trip?.position?.districtId ?? trip?.origin.districtId ?? pending.destination.districtId;
        void loadDistrict(resumeDistrict, !trip, Boolean(trip));
      }
    }).catch((reason) => {
      if (active) notify(reason instanceof Error ? reason.message : 'Trasporti non disponibili', 'error');
    });
    return () => { active = false; };
  }, [saveId, loadDistrict, notify, updateActiveTrip]);

  useEffect(() => {
    const pending = pendingTripRequest.current;
    if (!pending || !data) return;
    setSelectedId(pending.destination.id);
    setSelectedDistrictId(pending.destination.districtId);
    pendingTripRequest.current = null;
  }, [data, catalogDestinations]);

  const selected = useMemo(() => catalogDestinations.find((item) => item.id === selectedId && item.districtId === selectedDistrictId)
    ?? destinations.find((item) => item.id === selectedId && item.districtId === (selectedDistrictId ?? data?.id))
    ?? null,
  [catalogDestinations, destinations, selectedId, selectedDistrictId, data?.id]);
  const network = useMemo(() => data ? new RoadNetworkManager(data) : null, [data]);
  const planner = useMemo(() => network ? new RoutePlanner(network) : null, [network]);
  const routingNetwork = useMemo(() => routingData && data && isRoutingDistrict(data.id) ? new RoadNetworkManager(routingData) : null, [routingData, data?.id]);
  const routingPlanner = useMemo(() => routingNetwork ? new RoutePlanner(routingNetwork) : null, [routingNetwork]);
  const crossDistrict = Boolean(selected && data && selected.districtId !== data.id);
  const routingDistrictsSupported = Boolean(selected && data && isRoutingDistrict(data.id) && isRoutingDistrict(selected.districtId));
  const routingSupported = Boolean(routingDistrictsSupported && routingData);
  const access = useMemo(() => {
    if (!selected || !data) return null;
    if (crossDistrict) {
      if (!routingPlanner || !routingData || !routingSupported) return null;
      const point = convertCityPoint(selected, CITY_DISTRICT_PROJECTIONS[selected.districtId], routingData.projection);
      const node = routingPlanner.nearestAccessNode({ ...selected, ...point });
      if (!node) return null;
      return { node, distance: Math.hypot(node.x - point.x, node.z - point.z) };
    }
    if (!planner) return null;
    const node = planner.nearestAccessNode(selected);
    if (!node) return null;
    return { node, distance: Math.hypot(node.x - selected.x, node.z - selected.z) };
  }, [planner, routingPlanner, routingData, routingSupported, crossDistrict, selected, data]);
  const activeVehicle = garage?.vehicles.find((vehicle) => vehicle.id === garage.activeVehicleId) ?? null;
  activeVehicleRef.current = activeVehicle;
  const activeSpecs = activeVehicle ? VEHICLE_CATALOG_BY_KEY[activeVehicle.catalogKey] : null;
  const inspectorDestination = selected ?? (activeTrip && data && transportServesDistrict(activeTrip, data.id) ? activeTrip.destination : null);
  const origin = useMemo<CityDestination | null>(() => {
    if (!data) return null;
    if (activeTrip && activeTrip.origin.districtId === data.id) return activeTrip.origin;
    if (activeVehicle?.positionInitialized && activeVehicle.districtId === data.id && activeSpecs) {
      return {
        id: `vehicle:${activeVehicle.id}`,
        districtId: data.id,
        name: `${activeSpecs.brand} ${activeSpecs.name} · posizione auto`,
        kind: 'other',
        kindLabel: 'Automobile personale',
        lon: data.projection.referenceLon + activeVehicle.x / data.projection.metersPerDegreeLon,
        lat: data.projection.referenceLat - activeVehicle.z / data.projection.metersPerDegreeLat,
        x: activeVehicle.x,
        z: activeVehicle.z,
        address: 'Posizione salvata nel garage',
        description: 'Partenza dalla posizione persistente del veicolo attivo.',
        simulated: true,
        entityId: activeVehicle.id,
      };
    }
    const property = destinations.find((item) => item.kind === 'property' && item.status !== 'available');
    if (property) return property;
    const center = projectCityPoint(data.center[0], data.center[1], data.projection);
    return {
      id: `district:${data.id}:center`,
      districtId: data.id,
      name: `${data.name} · centro`,
      kind: 'other',
      kindLabel: 'Punto di partenza',
      lon: data.center[0],
      lat: data.center[1],
      x: center.x,
      z: center.z,
      address: data.name,
      description: 'Centro del quartiere caricato.',
      simulated: true,
    };
  }, [data, activeTrip, activeVehicle, activeSpecs, destinations]);
  const planningNavigation = useMemo<CityNavigation | null>(() => {
    if (activeTrip && data && transportServesDistrict(activeTrip, data.id)) {
      return navigationFromPoints(activeTrip.route, activeTrip.distance, activeTrip.durationSeconds);
    }
    if (!data || !origin || !inspectorDestination) return null;
    if (inspectorDestination.districtId !== data.id) {
      if (!routingPlanner || !routingNetwork || !routingData || !routingSupported) return null;
      const globalOrigin = { ...origin, ...convertCityPoint(origin, data.projection, routingData.projection) };
      const globalDestination = {
        ...inspectorDestination,
        ...convertCityPoint(inspectorDestination, CITY_DISTRICT_PROJECTIONS[inspectorDestination.districtId], routingData.projection),
      };
      const route = routingPlanner.findRouteBetweenPoints(globalOrigin, globalDestination, { mode: 'driving' });
      if (!route || route.distance < 5) return null;
      const result = buildNavigation(route, routingNetwork, (nodeId) => routingData.nodeDistricts[String(nodeId)]);
      if (result.points[0]) result.points[0].districtId = data.id;
      const last = result.points[result.points.length - 1];
      if (last) last.districtId = inspectorDestination.districtId;
      return result;
    }
    if (!planner || !network) return null;
    const route = planner.findRouteBetweenPoints(origin, inspectorDestination, { mode: 'driving' });
    return route && route.distance >= 5 ? buildNavigation(route, network, () => data.id) : null;
  }, [activeTrip, data, planner, network, routingPlanner, routingNetwork, routingData, routingSupported, origin, inspectorDestination]);
  const navigation = useMemo<CityNavigation | null>(() => planningNavigation && data
    ? navigationForDistrict(planningNavigation.points, data, planningNavigation.distance, planningNavigation.durationSeconds)
    : null,
  [planningNavigation, data]);
  const routeError = inspectorDestination && !activeTrip && !navigation
    ? crossDistrict && !routingDistrictsSupported
      ? 'Il routing interquartiere è disponibile soltanto tra SoHo e Tribeca. Chelsea resterà esclusa finché non saranno disponibili dati OSM stradali collegati.'
      : crossDistrict && !routingData && !routingError
        ? 'Caricamento del grafo stradale interquartiere…'
        : crossDistrict && routingError
          ? routingError
          : 'Nessun percorso stradale valido collega questi punti. Prova un’altra destinazione o un diverso punto di partenza.'
    : '';
  const transportRunning = Boolean(activeTrip && transportTelemetry.tripId === activeTrip.id && (transportTelemetry.status === 'waiting' || transportTelemetry.status === 'in_progress'));
  transportRunningRef.current = transportRunning;
  const transportGuidance = useMemo(() => navigation && transportRunning
    ? navigationProgress(navigation, transportTelemetry, transportTelemetry.progress * navigation.distance)
    : null,
  [navigation, transportRunning, transportTelemetry]);
  const nearbyDestination = useMemo(() => {
    if (!data || transportRunning || !telemetry.vehicleId || (!telemetry.driving && !telemetry.parked)) return null;
    let nearest: CityDestination | null = null;
    let nearestDistance = 60;
    for (const destination of destinations) {
      if (!destination.experience) continue;
      const distance = Math.hypot(destination.x - telemetry.x, destination.z - telemetry.z);
      if (distance < nearestDistance) {
        nearest = destination;
        nearestDistance = distance;
      }
    }
    return nearest;
  }, [data, destinations, telemetry.vehicleId, telemetry.driving, telemetry.parked, telemetry.x, telemetry.z, transportRunning]);
  const completedArrivalId = activeTrip?.status === 'completed' ? activeTrip.destination.id : null;
  const storedArrivalId = lastArrival && data && lastArrival.destination.districtId === data.id ? lastArrival.destination.id : null;
  const arrivalDestinationId = completedArrivalId ?? nearbyDestination?.id ?? storedArrivalId;
  const inspectorArrived = Boolean(inspectorDestination?.experience && (inspectorDestination.experience.type === 'owned_gallery' || inspectorDestination.id === arrivalDestinationId));

  function openDestinationExperience(destination: CityDestination, arrived: boolean) {
    if (!destination.experience) return;
    setExperienceDestination(destination);
    setExperienceArrived(arrived || destination.experience.type === 'owned_gallery');
  }

  useEffect(() => {
    if (activeTrip && data && transportServesDistrict(activeTrip, data.id)) {
      setSelectedId(activeTrip.destination.id);
      setSelectedDistrictId(activeTrip.destination.districtId);
      setAppointmentId(activeTrip.appointmentId);
    }
  }, [activeTrip?.id, data?.id]);

  const filteredDestinations = useMemo(() => catalogDestinations.filter((destination) => {
    const matchesSearch = `${destination.name} ${destination.kindLabel} ${destination.address}`.toLowerCase().includes(search.trim().toLowerCase());
    const matchesKind = kindFilter === 'all' || (kindFilter === 'other'
      ? !['property', 'gallery', 'museum'].includes(destination.kind)
      : destination.kind === kindFilter);
    return matchesSearch && matchesKind;
  }), [catalogDestinations, search, kindFilter]);

  const handleWorldSelect = useCallback((id: string | null) => {
    setSelectedId(id);
    setSelectedDistrictId(id ? dataRef.current?.id ?? null : null);
  }, []);
  const handleStats = useCallback((next: CityRenderStats) => setStats(next), []);
  const handleCameraChange = useCallback((mode: CityCameraMode) => setCameraMode(mode), []);
  const handleWorldError = useCallback((message: string) => setWorldError(message), []);
  const handleVehicleTelemetry = useCallback((next: CityVehicleTelemetry) => {
    setTelemetry(next);
    const currentData = dataRef.current;
    const currentVehicle = activeVehicleRef.current;
    if (!next.driving || !next.districtId || next.districtId !== currentData?.id || districtTransitionRef.current || transportRunningRef.current) return;
    if (currentData.id !== 'soho' && currentData.id !== 'tribeca') return;
    const geographic = unprojectCityPoint(next, currentData.projection);
    const nextDistrict: CityDistrictId | null = currentData.id === 'soho' && geographic.lat <= CITY_ROUTING_BOUNDARY_LAT
      ? 'tribeca'
      : currentData.id === 'tribeca' && geographic.lat >= CITY_ROUTING_BOUNDARY_LAT
        ? 'soho'
        : null;
    const destinationData = nextDistrict ? catalogDataRef.current[nextDistrict] : null;
    if (!nextDistrict || !destinationData || !currentVehicle) return;
    const position = vehicleDistrictTransition(next, currentData, destinationData, VEHICLE_CATALOG_BY_KEY[currentVehicle.catalogKey]);
    if (!position) return;
    districtTransitionRef.current = true;
    const transitionSequence = ++districtTransitionSequence.current;
    worldRef.current?.suspend();
    navigateWhenReadyRef.current = true;
    const sequence = ++persistSequence.current;
    void api.saveVehiclePosition(saveId, currentVehicle.id, position).then((nextGarage) => {
      if (sequence === persistSequence.current) updateGarage(nextGarage);
      return loadDistrict(position.districtId, true, true);
    }).catch((reason) => {
      navigateWhenReadyRef.current = false;
      worldRef.current?.resume();
      notify(reason instanceof Error ? reason.message : 'Passaggio di quartiere non riuscito', 'error');
    }).finally(() => {
      if (transitionSequence === districtTransitionSequence.current) districtTransitionRef.current = false;
    });
  }, [loadDistrict, notify, saveId, updateGarage]);
  const handleVehicleNotice = useCallback((message: string, tone?: 'success' | 'error') => notify(message, tone), [notify]);
  const handleVehiclePersist = useCallback((vehicleId: string, position: CityVehiclePosition) => {
    const sequence = ++persistSequence.current;
    api.saveVehiclePosition(saveId, vehicleId, position).then((next) => {
      if (sequence === persistSequence.current) updateGarage(next);
    }).catch((reason) => {
      if (mountedRef.current && sequence === persistSequence.current) notify(reason instanceof Error ? reason.message : 'Salvataggio del veicolo non riuscito', 'error');
    });
  }, [saveId, notify, updateGarage]);

  const handleTransportTelemetry = useCallback((next: CityTransportTelemetry) => {
    setTransportTelemetry(next);
    const trip = activeTripRef.current;
    const currentData = dataRef.current;
    if (!trip || next.tripId !== trip.id || !next.districtId || districtTransitionRef.current) return;
    if (next.districtId === currentData?.id) return;
    if ((next.status !== 'waiting' && next.status !== 'in_progress') || (trip.status !== 'waiting' && trip.status !== 'in_progress')) return;
    if (!transportServesDistrict(trip, next.districtId)) return;
    districtTransitionRef.current = true;
    const transitionSequence = ++districtTransitionSequence.current;
    transportDistrictSequence.current += 1;
    worldRef.current?.suspend();
    const position: CityTransportPosition = {
      districtId: next.districtId,
      x: next.x,
      z: next.z,
      heading: next.heading,
    };
    const progressSequence = ++transportProgressSequence.current;
    const persist = next.status === 'in_progress'
      ? api.updateTransport(saveId, trip.id, { action: 'progress', position, progress: next.progress })
      : Promise.resolve(null);
    void persist.then((result) => {
      if (progressSequence !== transportProgressSequence.current || transitionSequence !== districtTransitionSequence.current) return false;
      if (result) updateActiveTrip(result.trip);
      return loadDistrict(next.districtId!, true, true);
    }).catch((reason) => {
      if (transitionSequence !== districtTransitionSequence.current) return;
      worldRef.current?.resume();
      notify(reason instanceof Error ? reason.message : 'Passaggio di quartiere non riuscito', 'error');
    }).finally(() => {
      if (transitionSequence === districtTransitionSequence.current) districtTransitionRef.current = false;
    });
  }, [loadDistrict, notify, saveId, updateActiveTrip]);
  const handleLifeTelemetry = useCallback((next: CityLifeTelemetry) => setLifeTelemetry(next), []);
  const handleCityClockPersist = useCallback((deltaMinutes: number): Promise<boolean> => {
    return api.advanceCityTime(saveId, deltaMinutes).then((next) => {
      if (mountedRef.current) onDashboard(mergeCityClockDashboard(dashboardRef.current, next));
      return true;
    }).catch((reason) => {
      if (mountedRef.current) notify(reason instanceof Error ? reason.message : 'Salvataggio orario città non riuscito', 'error');
      return false;
    });
  }, [saveId, notify, onDashboard]);
  const handleTransportStart = useCallback((trip: CityTransportTrip, position: CityTransportPosition) => {
    const sequence = ++transportMutationSequence.current;
    const districtSequence = transportDistrictSequence.current;
    transportProgressSequence.current += 1;
    setTransportBusy(true);
    api.updateTransport(saveId, trip.id, { action: 'start', position }).then((result) => {
      if (sequence !== transportMutationSequence.current || districtSequence !== transportDistrictSequence.current) return;
      if (!transportWaitApplied.current.has(trip.id)) {
        worldRef.current?.addExternalCityMinutes(trip.waitGameMinutes);
        transportWaitApplied.current.add(trip.id);
      }
      updateActiveTrip(result.trip);
      if (result.dashboard) onDashboard(result.dashboard);
    }).catch((reason) => {
      if (sequence !== transportMutationSequence.current || districtSequence !== transportDistrictSequence.current) return;
      startedTransportRef.current = null;
      worldRef.current?.clearTransport();
      notify(reason instanceof Error ? reason.message : 'Avvio del viaggio non riuscito', 'error');
    }).finally(() => {
      if (sequence === transportMutationSequence.current) setTransportBusy(false);
    });
  }, [saveId, notify, onDashboard, updateActiveTrip]);
  const handleTransportProgress = useCallback((trip: CityTransportTrip, position: CityTransportPosition, progress: number) => {
    const sequence = ++transportProgressSequence.current;
    api.updateTransport(saveId, trip.id, { action: 'progress', position, progress }).then((result) => {
      if (sequence === transportProgressSequence.current && position.districtId === dataRef.current?.id) updateActiveTrip(result.trip);
    }).catch((reason) => {
      if (sequence === transportProgressSequence.current && position.districtId === dataRef.current?.id && activeTripRef.current?.id === trip.id) {
        notify(reason instanceof Error ? reason.message : 'Salvataggio del viaggio non riuscito', 'error');
      }
    });
  }, [saveId, notify, updateActiveTrip]);
  const handleTransportArrived = useCallback((trip: CityTransportTrip, position: CityTransportPosition) => {
    const sequence = ++transportMutationSequence.current;
    transportProgressSequence.current += 1;
    setTransportBusy(true);
    api.updateTransport(saveId, trip.id, { action: 'complete', position }).then(async (result) => {
      if (sequence !== transportMutationSequence.current) return;
      const waitApplied = transportWaitApplied.current.has(trip.id)
        || (activeTripRef.current?.id === trip.id && activeTripRef.current.status === 'in_progress');
      worldRef.current?.addExternalCityMinutes(trip.travelGameMinutes + (waitApplied ? 0 : trip.waitGameMinutes));
      transportWaitApplied.current.delete(trip.id);
      updateActiveTrip(result.trip);
      setLastArrival(result.trip);
      if (result.dashboard) onDashboard(result.dashboard);
      if (trip.mode === 'automatic') updateGarage(await api.garage(saveId));
      startedTransportRef.current = null;
      worldRef.current?.clearTransport();
      if (dataRef.current?.id !== trip.destination.districtId) {
        districtTransitionRef.current = true;
        const transitionSequence = ++districtTransitionSequence.current;
        void loadDistrict(trip.destination.districtId, true, true).finally(() => {
          if (transitionSequence === districtTransitionSequence.current) districtTransitionRef.current = false;
        });
      }
      notify(`Destinazione raggiunta: ${trip.destination.name}.`);
    }).catch((reason) => {
      if (sequence === transportMutationSequence.current) notify(reason instanceof Error ? reason.message : 'Arrivo non registrato', 'error');
    }).finally(() => {
      if (sequence === transportMutationSequence.current) setTransportBusy(false);
    });
  }, [saveId, notify, onDashboard, updateActiveTrip, updateGarage, loadDistrict]);

  useEffect(() => {
    if (view !== 'explore' || !data || !canvasContainer.current) return;
    let cancelled = false;
    let world: CityWorldManager | null = null;
    setWorldReady(false);
    const timer = window.setTimeout(() => {
      if (cancelled || !canvasContainer.current) return;
      try {
        world = new CityWorldManager({
          container: canvasContainer.current,
          quality,
          lifeContext: {
            seed: dashboard.save.seed,
            week: dashboard.save.week,
            gameDate: dashboard.save.gameDate,
            districtId: data.id,
            eventBoost: cityEventBoost(dashboard.life.events, dashboard.save.week),
          },
          initialCityMinutes: cityTimelineMinutes(dashboard.save.cityDayOffset, dashboard.save.cityTimeMinutes),
          onLifeTelemetry: handleLifeTelemetry,
          onCityClockPersist: handleCityClockPersist,
          onSelect: handleWorldSelect,
          onStats: handleStats,
          onCameraChange: handleCameraChange,
          onError: handleWorldError,
          onVehicleTelemetry: handleVehicleTelemetry,
          onVehiclePersist: handleVehiclePersist,
          onVehicleNotice: handleVehicleNotice,
          onTransportTelemetry: handleTransportTelemetry,
          onTransportStart: handleTransportStart,
          onTransportProgress: handleTransportProgress,
          onTransportArrived: handleTransportArrived,
        });
        worldRef.current = world;
        world.setDistrict(data, destinations);
        if (garageRef.current) world.setGarage(garageRef.current);
        world.setCameraMode(cameraModeRef.current);
        setWorldReady(true);
      } catch (reason) {
        setWorldError(reason instanceof Error ? reason.message : 'WebGL non disponibile');
      }
    }, 40);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      world?.dispose();
      if (worldRef.current === world) worldRef.current = null;
      startedTransportRef.current = null;
      setWorldReady(false);
    };
  }, [view, data, destinations, quality, handleWorldSelect, handleStats, handleCameraChange, handleWorldError, handleVehicleTelemetry, handleVehiclePersist, handleVehicleNotice, handleTransportTelemetry, handleTransportStart, handleTransportProgress, handleTransportArrived, handleLifeTelemetry, handleCityClockPersist]);

  useEffect(() => {
    worldRef.current?.setPaused(Boolean(experienceDestination));
  }, [experienceDestination, worldReady]);

  useEffect(() => {
    if (!worldReady) return;
    worldRef.current?.setLifeContext({
      seed: dashboard.save.seed,
      week: dashboard.save.week,
      gameDate: dashboard.save.gameDate,
      districtId: data?.id ?? 'chelsea',
      eventBoost: cityEventBoost(dashboard.life.events, dashboard.save.week),
    });
  }, [worldReady, dashboard.save.seed, dashboard.save.week, dashboard.save.gameDate, dashboard.life.events, data?.id]);

  useEffect(() => {
    if (!worldReady) return;
    worldRef.current?.setCityTime(cityTimelineMinutes(dashboard.save.cityDayOffset, dashboard.save.cityTimeMinutes));
  }, [worldReady, dashboard.save.week, dashboard.save.gameDate]);

  useEffect(() => {
    if (!worldReady) return;
    worldRef.current?.setRoute(navigation);
  }, [navigation, worldReady]);

  useEffect(() => {
    if (garage && worldReady) worldRef.current?.setGarage(garage);
  }, [garage, worldReady]);

  useEffect(() => {
    const trip = activeTrip;
    if (view !== 'explore' || !worldReady || !trip || !navigation || !data || !transportServesDistrict(trip, data.id)) return;
    if (trip.status !== 'waiting' && trip.status !== 'in_progress') return;
    if (startedTransportRef.current === trip.id) return;
    if (trip.mode === 'automatic' && !garage?.activeVehicleId) return;
    if (garage) worldRef.current?.setGarage(garage);
    if (worldRef.current?.startTransport(trip, navigation)) startedTransportRef.current = trip.id;
  }, [view, worldReady, activeTrip, navigation, data, garage]);

  useEffect(() => {
    if (!worldReady || !navigateWhenReadyRef.current) return;
    navigateWhenReadyRef.current = !(worldRef.current?.enterActiveVehicle() ?? false);
  }, [worldReady, garage?.activeVehicleId, garage]);

  useEffect(() => {
    if (view !== 'explore' || !worldReady || garageOpen) return;
    if (selected && selected.districtId === data?.id) worldRef.current?.focusDestination(selected);
    else worldRef.current?.clearSelection();
  }, [selected, view, worldReady, garageOpen, data?.id]);

  useEffect(() => {
    if (garageOpen && worldReady) worldRef.current?.focusVehicle();
  }, [garageOpen, worldReady, garage?.activeVehicleId]);

  const chooseDestination = useCallback((id: string, districtId: CityDistrictId) => {
    const current = activeTripRef.current;
    if (current && (current.status === 'waiting' || current.status === 'in_progress')) {
      notify('Completa o annulla il viaggio in corso prima di cambiare destinazione.', 'error');
      return;
    }
    if (current) {
      updateActiveTrip(null);
      setAppointmentId(null);
    }
    setGarageOpen(false);
    setSelectedId(id);
    setSelectedDistrictId(districtId);
  }, [notify, updateActiveTrip]);

  function exploreSelected() {
    if (!selected) return;
    setGarageOpen(false);
    setView('explore');
  }

  function changeCamera(mode: CityCameraMode) {
    setCameraMode(mode);
    worldRef.current?.setCameraMode(mode);
  }

  function resetWorld() {
    if (transportRunning) return;
    if (telemetry.driving) {
      worldRef.current?.resetVehicle();
      return;
    }
    setSelectedId(null);
    setSelectedDistrictId(null);
    worldRef.current?.resetView();
  }

  function selectDistrict(id: CityDistrictId) {
    if (loadingDistrict) return;
    setGarageOpen(false);
    void loadDistrict(id, false);
  }

  function openGarage() {
    if (loadingDistrict) return;
    if (transportRunning) {
      notify('Il garage è disponibile al termine del viaggio in corso.', 'error');
      return;
    }
    setSelectedId(null);
    setSelectedDistrictId(null);
    if (!data) void loadDistrict('chelsea', true);
    else setView('explore');
    setGarageOpen(true);
  }

  async function purchase(key: VehicleCatalogKey, color: string) {
    setGarageBusy(true);
    try {
      const result = await api.purchaseVehicle(saveId, key, color);
      updateGarage(result.garage);
      onDashboard(result.dashboard);
      notify('Veicolo acquistato, attivato e pronto per la guida.');
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Acquisto del veicolo non riuscito', 'error');
    } finally {
      setGarageBusy(false);
    }
  }

  async function activate(vehicleId: string) {
    setGarageBusy(true);
    worldRef.current?.flushVehicle();
    try {
      const result = await api.activateVehicle(saveId, vehicleId);
      updateGarage(result.garage);
      onDashboard(result.dashboard);
      notify('Veicolo attivo aggiornato.');
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Selezione del veicolo non riuscita', 'error');
    } finally {
      setGarageBusy(false);
    }
  }

  async function bookTransport(mode: TransportMode) {
    if (!planningNavigation || !origin || !inspectorDestination) return;
    if (mode === 'automatic' && origin.districtId !== inspectorDestination.districtId) {
      notify('Il trasferimento automatico resta disponibile soltanto nello stesso quartiere: usa taxi o autista.', 'error');
      return;
    }
    if (telemetry.driving) {
      notify('Esci dall’automobile prima di prenotare un servizio di trasporto.', 'error');
      return;
    }
    setTransportBusy(true);
    try {
      const result = await api.createTransport(saveId, {
        mode,
        origin,
        destination: inspectorDestination,
        route: planningNavigation.points,
        appointmentId,
      });
      updateActiveTrip(result.trip);
      setAppointmentId(result.trip.appointmentId);
      onDashboard(result.dashboard);
      setGarageOpen(false);
      setView('explore');
      notify(mode === 'taxi' ? 'Taxi prenotato: il veicolo è in arrivo.' : mode === 'chauffeur' ? 'Autista prenotato: il veicolo di rappresentanza è in arrivo.' : 'Trasferimento automatico pronto.');
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Prenotazione non riuscita', 'error');
    } finally {
      setTransportBusy(false);
    }
  }

  function resumeTransport() {
    const trip = activeTrip;
    if (!trip) return;
    setAppointmentId(trip.appointmentId);
    setGarageOpen(false);
    startedTransportRef.current = null;
    const resumeDistrict = trip.position?.districtId ?? trip.origin.districtId;
    setSelectedId(trip.destination.id);
    setSelectedDistrictId(trip.destination.districtId);
    if (!data || data.id !== resumeDistrict) {
      pendingTripRequest.current = { appointmentId: trip.appointmentId ?? '', destination: trip.destination };
      void loadDistrict(resumeDistrict, true, true);
      return;
    }
    setView('explore');
  }

  async function cancelTransport() {
    const trip = activeTrip;
    if (!trip) return;
    const sequence = ++transportMutationSequence.current;
    transportProgressSequence.current += 1;
    setTransportBusy(true);
    try {
      const result = await api.updateTransport(saveId, trip.id, { action: 'cancel' });
      if (sequence !== transportMutationSequence.current) return;
      transportWaitApplied.current.delete(trip.id);
      updateActiveTrip(result.trip);
      if (result.dashboard) onDashboard(result.dashboard);
      startedTransportRef.current = null;
      worldRef.current?.clearTransport();
      notify(trip.status === 'waiting' && trip.cost > 0 ? 'Viaggio annullato e costo rimborsato.' : 'Viaggio annullato.');
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Annullamento non riuscito', 'error');
    } finally {
      if (sequence === transportMutationSequence.current) setTransportBusy(false);
    }
  }

  function dismissTransport() {
    startedTransportRef.current = null;
    worldRef.current?.clearTransport();
    updateActiveTrip(null);
    setAppointmentId(null);
    setTransportTelemetry({ ...EMPTY_TRANSPORT_TELEMETRY });
  }

  function startNavigation() {
    if (!activeVehicle) {
      notify('Acquista e attiva un’automobile nel garage per usare il navigatore.', 'error');
      return;
    }
    setGarageOpen(false);
    setView('explore');
    navigateWhenReadyRef.current = true;
    if (worldReady) {
      const entered = worldRef.current?.enterActiveVehicle() ?? false;
      navigateWhenReadyRef.current = !entered;
    }
  }

  function touchProps(control: VehicleTouchControl) {
    const release = () => worldRef.current?.setTouchControl(control, false);
    return {
      onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        worldRef.current?.setTouchControl(control, true);
      },
      onPointerUp: release,
      onPointerCancel: release,
      onLostPointerCapture: release,
      onContextMenu: (event: React.MouseEvent<HTMLButtonElement>) => event.preventDefault(),
    };
  }

  const districtSummary = index?.districts.find((item) => item.id === districtId) ?? null;
  const cameraModes = telemetry.driving || transportRunning ? DRIVING_CAMERA_MODES : EXPLORE_CAMERA_MODES;
  const speed = Math.abs(Math.round(telemetry.driving ? telemetry.speedKmh : transportTelemetry.speedKmh));
  const cityTime = view === 'explore' && worldReady ? lifeTelemetry.timeLabel : formatCityTime(dashboard.save.cityTimeMinutes);
  const panelPosition = transportRunning ? transportTelemetry : telemetry.vehicleId ? telemetry : origin;
  const transportInterdistrict = activeTrip
    ? activeTrip.origin.districtId !== activeTrip.destination.districtId
    : Boolean(origin && inspectorDestination && origin.districtId !== inspectorDestination.districtId);

  if (indexError) return <EmptyState icon={<MapIcon size={26} />} title="Mappa città non disponibile" description={indexError} />;
  if (!index) return <LoadingBlock label="Caricamento della geografia locale di New York" />;

  return (
    <div className="city-experience">
      <div className="info-banner"><Info size={17} /><p><strong>Fase 6 · routing interquartiere SoHo–Tribeca.</strong> Il navigatore A* usa i dati OSM locali collegati; taxi e autista attraversano il confine con progresso salvato. Chelsea resta esclusa dal routing interquartiere finché manca un corridoio stradale OSM verificato.</p></div>
      <div className="city-toolbar panel">
        <div className="city-view-tabs" role="tablist" aria-label="Vista della città">
          <button role="tab" aria-selected={view === 'map' && !garageOpen} className={cx(view === 'map' && !garageOpen && 'active')} onClick={() => { setGarageOpen(false); setView('map'); }}><MapIcon size={15} /> Mappa generale</button>
          <button role="tab" aria-selected={view === 'explore' && !garageOpen} className={cx(view === 'explore' && !garageOpen && 'active')} disabled={!data} onClick={() => { setGarageOpen(false); setView('explore'); }}><Expand size={15} /> Esplora in 3D</button>
          <button role="tab" aria-selected={garageOpen} className={cx(garageOpen && 'active')} disabled={transportRunning || loadingDistrict} onClick={openGarage}><Warehouse size={15} /> Garage</button>
        </div>
        <div className="city-district-tabs" aria-label="Quartieri disponibili">
          {index.districts.map((district) => <button key={district.id} className={cx(districtId === district.id && 'active')} disabled={transportRunning || loadingDistrict} onClick={() => selectDistrict(district.id)}>{district.name}<span>{district.counts.buildings.toLocaleString('it-IT')} edifici</span></button>)}
        </div>
        <button className="button button-outline button-small" onClick={() => { worldRef.current?.flushVehicle(); navigate('gallery'); }}><GalleryHorizontalEnd size={14} /> Torna alla galleria</button>
      </div>

      {view === 'map' && !garageOpen ? (
        <div className="city-map-layout">
          <section className="city-map-main panel">
            <CityStrategicMap index={index} districtId={districtId} destinations={catalogDestinations} selectedDestinationId={selectedId} selectedDestinationDistrictId={selectedDistrictId} routePoints={planningNavigation?.points ?? null} onDistrictSelect={selectDistrict} onDestinationSelect={chooseDestination} />
            {loadingDistrict && <div className="city-map-loading"><LoadingBlock label="Caricamento del quartiere e delle destinazioni" /></div>}
          </section>
          <aside className="city-map-sidebar">
            <section className="panel city-district-detail">
              <span className="eyebrow">NEW YORK · FASE 6</span>
              <h2>{districtSummary?.name ?? 'Scegli un quartiere'}</h2>
              <p className="city-map-clock"><Clock size={14} /> Orario cittadino · {cityTime}</p>
              {activeTrip && (activeTrip.status === 'waiting' || activeTrip.status === 'in_progress') && <div className="city-map-active-trip" data-trip-id={activeTrip.id}><Navigation size={16} /><div><strong>{TRANSPORT_MODE_LABELS[activeTrip.mode]}</strong><span>{activeTrip.destination.name} · {Math.round(activeTrip.progress * 100)}%</span></div><button className="button button-primary button-small" onClick={resumeTransport}>Riprendi</button></div>}
              <p>{districtSummary ? 'Esplora la geografia reale, guida la tua automobile e raggiunge le destinazioni culturali sulla rete stradale locale.' : 'Seleziona Chelsea, SoHo o Tribeca dalla mappa o dai tab per caricare il relativo dataset locale.'}</p>
              {districtSummary && <div className="city-district-numbers"><div><strong>{districtSummary.counts.buildings.toLocaleString('it-IT')}</strong><span>edifici</span></div><div><strong>{districtSummary.counts.roads.toLocaleString('it-IT')}</strong><span>strade</span></div><div><strong>{districtSummary.counts.pois.toLocaleString('it-IT')}</strong><span>POI OSM</span></div></div>}
              <button className="button button-primary button-full" disabled={!data || loadingDistrict} onClick={() => setView('explore')}><Expand size={15} /> Esplora il quartiere in 3D</button>
              <button className="button button-outline button-full city-map-garage-button" disabled={transportRunning || loadingDistrict} onClick={openGarage}><Warehouse size={15} /> Apri il garage</button>
            </section>
            <section className="panel city-how-to">
              <span className="eyebrow">CONTROLLI</span>
              <h3>La città è da vivere, non da completare</h3>
              <p>A piedi: <strong>WASD</strong> per muovere la vista, <strong>C</strong> per la telecamera, <strong>R</strong> per reimpostare. In auto: <strong>W/S</strong> acceleratore e freno-retromarcia, <strong>A/D</strong> sterzo, <strong>Spazio</strong> freno a mano, <strong>E</strong> entrare/uscire, <strong>P</strong> parcheggiare.</p>
              <p className="city-offline-note"><Compass size={14} /> Nessun tile live, asset commerciale o servizio cartografico a pagamento viene richiesto durante il gameplay.</p>
            </section>
          </aside>
        </div>
      ) : (
        <div className={cx('city-explore-layout', garageOpen && 'city-garage-open')}>
          {garageOpen ? <CityGaragePanel garage={garage} cash={dashboard.metrics.cash} busy={garageBusy || !garage} telemetry={telemetry} districtName={data?.name ?? 'Chelsea'} onPurchase={(key, color) => void purchase(key, color)} onActivate={(id) => void activate(id)} onEnter={() => worldRef.current?.enterActiveVehicle()} onExit={() => worldRef.current?.exitActiveVehicle()} onPark={() => worldRef.current?.toggleParked()} onReset={() => worldRef.current?.resetVehicle()} onFocus={() => worldRef.current?.focusVehicle()} /> : <aside className="panel city-destination-panel">
            <header className="city-panel-header"><div><span className="eyebrow">DESTINATIONS</span><h3>Luoghi da esplorare</h3></div><span>{filteredDestinations.length}</span></header>
            <label className="city-search"><Search size={14} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cerca galleria, museo, indirizzo…" aria-label="Cerca destinazioni" />{search && <button onClick={() => setSearch('')} aria-label="Cancella ricerca"><X size={13} /></button>}</label>
            <div className="city-kind-filters">{(['all', 'property', 'gallery', 'museum', 'other'] as const).map((kind) => <button key={kind} className={cx(kindFilter === kind && 'active')} onClick={() => setKindFilter(kind)}>{kind === 'all' ? 'Tutti' : kind === 'property' ? 'Immobili' : kind === 'gallery' ? 'Gallerie' : kind === 'museum' ? 'Musei' : 'Altri'}</button>)}</div>
            <div className="city-destination-list">
              {filteredDestinations.map((destination) => <button key={`${destination.districtId}:${destination.id}`} data-destination-id={destination.id} data-district-id={destination.districtId} data-entity-id={destination.entityId ?? ''} data-experience-type={destination.experience?.type ?? ''} className={cx('city-destination-card', selectedId === destination.id && selectedDistrictId === destination.districtId && 'active')} onClick={() => chooseDestination(destination.id, destination.districtId)}><span className={cx('city-destination-kind', `kind-${destination.kind}`)}>{destination.kindLabel} · {CITY_DISTRICT_NAMES[destination.districtId]}</span><strong>{destination.name}</strong><small>{destination.address || `${destination.lat.toFixed(5)}, ${destination.lon.toFixed(5)}`}</small>{destination.simulated && <em>Posizione di gioco simulata</em>}</button>)}
              {filteredDestinations.length === 0 && <EmptyState title="Nessuna destinazione" description="Modifica la ricerca o il filtro per vedere altri luoghi." />}
            </div>
          </aside>}

          <section className={cx('city-viewport', 'panel', (telemetry.driving || transportRunning) && 'driving')}>
            <div ref={canvasContainer} className="city-canvas-container" />
            {!worldReady && !worldError && <div className="city-world-loading"><LoadingBlock label="Generazione della geometria 3D e dei marker" /></div>}
            {worldError && <div className="city-world-error"><Info size={22} /><strong>Vista 3D non disponibile</strong><p>{worldError}</p><button className="button button-outline" onClick={() => setView('map')}>Torna alla mappa</button></div>}
            <div className="city-viewport-top"><span className="city-live-badge"><i /> {data?.name} · {CITY_CAMERA_LABELS[cameraMode]}</span><span className="city-quality-badge"><Clock size={11} /> {cityTime} · Qualità {quality === 'high' ? 'alta' : quality === 'medium' ? 'bilanciata' : 'essenziale'}</span></div>
            {worldReady && <div className="city-life-hud" data-time-minutes={lifeTelemetry.minutes} data-day-offset={lifeTelemetry.dayOffset} data-weather={lifeTelemetry.weather} data-density={lifeTelemetry.density} data-signal={lifeTelemetry.signal} data-active-vehicles={lifeTelemetry.activeVehicles} data-active-pedestrians={lifeTelemetry.activePedestrians} data-nearby-vehicles={lifeTelemetry.nearbyVehicles} data-nearby-pedestrians={lifeTelemetry.nearbyPedestrians} data-far-vehicles={lifeTelemetry.farVehicles} data-far-pedestrians={lifeTelemetry.farPedestrians} data-vehicle-cap={lifeTelemetry.vehicleCap} data-pedestrian-cap={lifeTelemetry.pedestrianCap} data-traffic-x={lifeTelemetry.trafficX} data-traffic-z={lifeTelemetry.trafficZ} data-traffic-speed={lifeTelemetry.trafficSpeedKmh} data-pedestrian-x={lifeTelemetry.pedestrianX} data-pedestrian-z={lifeTelemetry.pedestrianZ} data-grip={lifeTelemetry.grip}>
              <div className="city-life-primary"><Clock size={13} /><strong>{lifeTelemetry.timeLabel}</strong><span>{lifeTelemetry.phaseLabel} · {lifeTelemetry.weatherLabel}{lifeTelemetry.dayOffset > 0 ? ` · G+${lifeTelemetry.dayOffset}` : ''}</span></div>
              <div className="city-life-secondary"><span>{lifeTelemetry.densityLabel}</span><span>{lifeTelemetry.activeVehicles} veicoli · {lifeTelemetry.activePedestrians} pedoni</span></div>
              <div className="city-life-signal"><i className={cx('signal-dot', `signal-${lifeTelemetry.signal}`)} /><span>Semaforo: {CITY_SIGNAL_LABELS[lifeTelemetry.signal]}{lifeTelemetry.signal !== 'unknown' ? ` · ${lifeTelemetry.signalSeconds}s` : ''}</span></div>
              <small>Zone near/middle/far · aderenza {Math.round(lifeTelemetry.grip * 100)}% · visibilità {Math.round(lifeTelemetry.visibility)} m</small>
            </div>}
            {activeVehicle && !transportRunning && <button className="city-vehicle-entry" disabled={!worldReady || garageBusy} onClick={() => telemetry.driving ? worldRef.current?.exitActiveVehicle() : worldRef.current?.enterActiveVehicle()}><KeyRound size={14} />{telemetry.driving ? 'Esci dall’auto · E' : `Guida ${activeSpecs?.name ?? 'auto'} · E`}</button>}
            {nearbyDestination && !transportRunning && !garageOpen && <button className="city-nearby-destination" data-nearby-destination={nearbyDestination.id} onClick={() => { setSelectedId(nearbyDestination.id); setSelectedDistrictId(nearbyDestination.districtId); openDestinationExperience(nearbyDestination, true); }}><DoorOpen size={15} /><span>Destinazione vicina<strong>{nearbyDestination.name}</strong></span><b>{nearbyDestination.experience?.entryLabel}</b></button>}
            {(telemetry.driving || garageOpen) && telemetry.vehicleId && <div className="city-drive-hud" data-x={telemetry.x} data-z={telemetry.z} data-heading={telemetry.heading} data-speed={telemetry.speedKmh} data-gear={telemetry.gear} data-district-id={telemetry.districtId ?? ''}>
              <div className="city-speed-block"><Gauge size={17} /><strong className="city-speed-value">{speed}</strong><span>km/h</span><b>{telemetry.gear}</b></div>
              <span>{activeSpecs?.brand} {activeSpecs?.name}</span>
              <small className={cx(telemetry.collision && 'collision')}>{telemetry.collision ? COLLISION_LABELS[telemetry.collision] : telemetry.parkingLabel}</small>
            </div>}
            {transportRunning && activeTrip && <div className="city-transport-hud" data-trip-id={activeTrip.id} data-status={transportTelemetry.status} data-progress={transportTelemetry.progress} data-speed={transportTelemetry.speedKmh} data-district-id={transportTelemetry.districtId ?? ''}>
              <div><Navigation size={15} /><strong>{TRANSPORT_MODE_LABELS[activeTrip.mode]}</strong><span>{Math.round(transportTelemetry.progress * 100)}%</span></div>
              <i><b style={{ width: `${transportTelemetry.progress * 100}%` }} /></i>
              {transportGuidance?.instruction && <p className="city-transport-next"><Navigation size={12} /><span>Tra {Math.round(transportGuidance.distanceToInstruction)} m</span><strong>{transportGuidance.instruction.text}</strong></p>}
              <p><span>{speed} km/h</span><span>{transportTelemetry.status === 'waiting' ? 'Veicolo in arrivo' : `${Math.ceil(transportTelemetry.remainingSeconds)} s al termine`}</span></p>
              <div className="city-transport-hud-actions"><button onClick={() => navigate('agenda')}>Agenda</button><button onClick={() => navigate('people')}>Messaggi</button><button disabled={loadingDistrict} onClick={() => worldRef.current?.skipTransport()}>Salta</button></div>
            </div>}
            <div className="city-camera-controls" aria-label="Telecamere"><Camera size={15} />{cameraModes.map((mode) => <button key={mode} className={cx(cameraMode === mode && 'active')} onClick={() => changeCamera(mode)}>{CITY_CAMERA_LABELS[mode]}</button>)}</div>
            <div className="city-viewport-actions">{!telemetry.driving && !transportRunning && <><button className="icon-button" onClick={() => worldRef.current?.zoom(0.8)} aria-label="Ingrandisci"><Plus size={17} /></button><button className="icon-button" onClick={() => worldRef.current?.zoom(1.25)} aria-label="Riduci"><Minus size={17} /></button></>}<button className="icon-button" onClick={resetWorld} aria-label={telemetry.driving ? 'Riposiziona veicolo' : 'Reimposta vista'}><RotateCcw size={16} /></button></div>
            <div className="city-viewport-help">{transportRunning ? 'Viaggio automatico · C cambia telecamera · usa il pannello per saltare o annullare' : telemetry.driving ? 'W/S acceleratore e retromarcia · A/D sterzo · Spazio freno a mano · C telecamera · P sosta · R recupero' : 'Trascina · rotella · WASD · C telecamera · E auto · R reset'}</div>
            <div className="city-render-stats"><span>Draw call <strong>{stats?.drawCalls ?? '—'}</strong></span><span>Triangoli <strong>{stats ? stats.triangles.toLocaleString('it-IT') : '—'}</strong></span><span>Geometrie <strong>{stats?.geometries ?? '—'}</strong></span></div>
            {telemetry.driving && <div className="city-touch-controls" aria-label="Controlli dell’automobile">
              <div className="city-touch-steering"><button {...touchProps('left')} className="city-touch-left" aria-label="Sterza a sinistra"><ArrowLeft size={21} /></button><button {...touchProps('right')} className="city-touch-right" aria-label="Sterza a destra"><ArrowRight size={21} /></button></div>
              <div className="city-touch-secondary"><button className="city-touch-camera" aria-label="Cambia telecamera" onClick={() => { const next = DRIVING_CAMERA_MODES[(DRIVING_CAMERA_MODES.indexOf(cameraMode) + 1) % DRIVING_CAMERA_MODES.length]; changeCamera(next); }}><Camera size={17} /></button><button className="city-touch-horn" aria-label="Clacson" onClick={() => worldRef.current?.horn()}><Volume2 size={17} /></button><button {...touchProps('handbrake')} className="city-touch-handbrake" aria-label="Freno a mano"><Hand size={17} /><span>Freno a mano</span></button></div>
              <div className="city-touch-pedals"><button {...touchProps('reverse')} className="city-touch-reverse" aria-label="Freno e retromarcia"><ArrowDown size={22} /></button><button {...touchProps('brake')} className="city-touch-brake" aria-label="Freno"><Hand size={19} /></button><button {...touchProps('accelerator')} className="city-touch-accelerator" aria-label="Acceleratore"><ArrowUp size={24} /></button></div>
            </div>}
          </section>

          {garageOpen ? <aside className="panel city-inspector city-drive-inspector">
            <header className="city-panel-header"><div><span className="eyebrow">TELEMETRIA DI GUIDA</span><h3>{activeSpecs ? `${activeSpecs.brand} ${activeSpecs.name}` : 'Nessun veicolo attivo'}</h3></div><Car size={19} /></header>
            {activeVehicle ? <>
              <div className="city-drive-readout"><div><strong>{speed}</strong><span>km/h</span></div><b>{telemetry.gear}</b></div>
              <div className="city-position-grid"><div><span>Quartiere</span><strong>{data?.name}</strong></div><div><span>Posizione X</span><strong>{telemetry.x.toFixed(1)} m</strong></div><div><span>Posizione Z</span><strong>{telemetry.z.toFixed(1)} m</strong></div><div><span>Orientamento</span><strong>{telemetry.heading.toFixed(2)} rad</strong></div></div>
              <div className={cx('city-parking-status', telemetry.parkingAllowed && 'allowed')}><strong>{telemetry.parked ? 'Parcheggio inserito' : 'Parcheggio disponibile'}</strong><p>{telemetry.parkingLabel}</p></div>
              {telemetry.collision && <div className="city-collision-status"><strong>{COLLISION_LABELS[telemetry.collision]}</strong><p>Il veicolo è stato fermato o rallentato. Usa R per riposizionarlo in un punto stradale sicuro.</p></div>}
              <div className="city-driving-manual"><span className="eyebrow">COMANDI</span><p><kbd>W</kbd>/<kbd>↑</kbd> acceleratore · <kbd>S</kbd>/<kbd>↓</kbd> freno e retromarcia</p><p><kbd>A</kbd><kbd>D</kbd> sterzo · <kbd>Spazio</kbd> freno a mano</p><p><kbd>E</kbd> entrare/uscire · <kbd>C</kbd> telecamera · <kbd>H</kbd> clacson</p><p><kbd>P</kbd> parcheggio · <kbd>R</kbd> recupero su strada</p></div>
              <button className="button button-outline button-full" onClick={() => worldRef.current?.focusVehicle()}>Inquadra il veicolo</button>
              <p className="city-save-note">La posizione viene salvata agli eventi principali e a intervalli limitati durante la guida, senza scrivere a ogni frame.</p>
            </> : <EmptyState icon={<Car size={25} />} title="Nessuna automobile" description="Scegli un modello dal catalogo e acquistalo per generare il relativo modello 3D sulla strada." />}
          </aside> : <aside className="panel city-inspector">
            {inspectorDestination ? <>
              <header className="city-panel-header"><div><span className="eyebrow">DESTINAZIONE SELEZIONATA</span><h3>{inspectorDestination.name}</h3></div><button className="icon-button" disabled={transportRunning || loadingDistrict} onClick={() => { if (activeTrip) dismissTransport(); else { setSelectedId(null); setSelectedDistrictId(null); } }} aria-label="Chiudi destinazione"><X size={16} /></button></header>
              <span className={cx('city-inspector-kind', `kind-${inspectorDestination.kind}`)}>{inspectorDestination.kindLabel}</span>
              <p className="city-inspector-address"><MapPin size={14} /> {inspectorDestination.address || `${inspectorDestination.lat.toFixed(5)}, ${inspectorDestination.lon.toFixed(5)}`}</p>
              <p className="city-inspector-description">{inspectorDestination.description}</p>
              {inspectorDestination.simulated && <div className="city-simulated-note">{inspectorDestination.kind === 'property' && inspectorDestination.status === 'available' ? 'Indirizzo e disponibilità sono dati di gioco simulati, non un annuncio reale.' : 'La posizione è simulata. Entità, azioni e dati economici indicati nell’esperienza provengono dal salvataggio quando disponibili.'}</div>}
              {inspectorDestination.experience && <div className="city-entry-action">
                <button className={cx('button', 'button-full', inspectorArrived ? 'button-primary' : 'button-outline')} data-destination-experience={inspectorDestination.experience.type} onClick={() => openDestinationExperience(inspectorDestination, inspectorArrived)}><DoorOpen size={15} /> {inspectorArrived ? inspectorDestination.experience.entryLabel : 'Esplora l’interno in anteprima'}</button>
                <p>{inspectorArrived ? 'Arrivo o prossimità verificata: le azioni operative sono abilitate.' : 'Raggiungi il luogo in auto o con un trasporto per abilitare visite e operazioni in città.'}</p>
              </div>}
              {access && <div className="city-access-card"><span className="eyebrow">ACCESSO ALLA RETE STRADALE</span><strong>{Math.round(access.distance)} m dal nodo OSM più vicino</strong><span>Nodo {access.node.id} · {access.node.lon.toFixed(5)}, {access.node.lat.toFixed(5)}</span><small>Il navigatore A* usa questo accesso e mostra il percorso completo nel pannello trasporti.</small></div>}
              {selected && !activeTrip && <button className="button button-primary button-full" onClick={exploreSelected}><Expand size={15} /> Centra la vista 3D</button>}
              {selected?.kind === 'property' && selected.status !== 'available' && <button className="button button-outline button-full" onClick={() => navigate('gallery')}><Building2 size={15} /> Gestisci la mia galleria</button>}
              <CityTransportPanel navigation={navigation} origin={origin} destination={inspectorDestination} position={panelPosition} activeTrip={activeTrip} telemetry={transportTelemetry} running={transportRunning} busy={transportBusy || loadingDistrict} hasPersonalVehicle={Boolean(activeVehicle)} error={routeError} appointmentId={appointmentId ?? activeTrip?.appointmentId ?? null} interdistrict={transportInterdistrict} onNavigate={startNavigation} onBook={(mode) => void bookTransport(mode)} onResume={resumeTransport} onSkip={() => worldRef.current?.skipTransport()} onCancel={() => void cancelTransport()} onDismiss={dismissTransport} onOpenAppointment={() => navigate('agenda')} onEnter={() => openDestinationExperience(inspectorDestination, true)} />
            </> : <EmptyState icon={<MapPin size={25} />} title="Seleziona un luogo" description="Clicca un marker nella scena o una destinazione nell’elenco per vedere dettagli e accesso stradale." />}
            <div className="city-inspector-footer"><span className="eyebrow">FONTE GEOGRAFICA</span><p>© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a> · ODbL 1.0</p><small>Estratto locale {data?.source.osmTimestamp?.slice(0, 10) ?? 'non disponibile'} · geometria procedurale originale</small></div>
          </aside>}
        </div>
      )}
      <footer className="city-attribution-footer">Dati geografici © OpenStreetMap contributors, ODbL 1.0 · Veicoli e asset 3D procedurali originali · Nessuna API commerciale · <button onClick={() => { setGarageOpen(false); setView('map'); }}>Mappa generale</button></footer>
      {experienceDestination && <CityDestinationExperience key={`${experienceDestination.id}:${experienceArrived}`} saveId={saveId} destination={experienceDestination} dashboard={dashboard} quality={quality} arrived={experienceArrived} onClose={() => setExperienceDestination(null)} onDashboard={onDashboard} notify={notify} navigate={navigate} onChanged={reloadDirectory} />}
    </div>
  );
}
