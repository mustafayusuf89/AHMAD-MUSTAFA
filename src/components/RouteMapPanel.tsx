import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Navigation, Route as RouteIcon } from 'lucide-react';
import { LatLngPoint, OriginType } from '../types/miles';
import { triggerQuotaExceededIfApplicable } from '../utils/mapsHelpers';

type ComputeRoutesPromise = ReturnType<typeof google.maps.routes.Route.computeRoutes>;

interface RouteLayerProps {
  origin: LatLngPoint;
  destination: LatLngPoint;
  onDistanceComputed?: (distanceKm: number, durationText: string) => void;
}

function RoutePolylineLayer({ origin, destination, onDistanceComputed }: RouteLayerProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);
  const onComputedRef = useRef(onDistanceComputed);

  useEffect(() => {
    onComputedRef.current = onDistanceComputed;
  });

  const oLat = origin.lat;
  const oLng = origin.lng;
  const dLat = destination.lat;
  const dLng = destination.lng;

  useEffect(() => {
    if (!routesLib || !map) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      return;
    }

    const requestKey = `${oLat.toFixed(5)},${oLng.toFixed(5)}->${dLat.toFixed(5)},${dLng.toFixed(5)}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    let activePromise: ComputeRoutesPromise;

    if (inFlightRef.current?.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: { lat: oLat, lng: oLng },
        destination: { lat: dLat, lng: dLng },
        travelMode: 'DRIVING' as google.maps.TravelModeString,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      };

      activePromise = routesLib.Route.computeRoutes(request);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        if (!routes || routes.length === 0) return;

        const route = routes[0];
        const newPolylines = route.createPolylines();
        newPolylines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor: '#1D4ED8',
            strokeOpacity: 0.9,
            strokeWeight: 5,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (route.viewport) {
          map.fitBounds(route.viewport, 48);
        }

        if (typeof route.distanceMeters === 'number' && onComputedRef.current) {
          const km = Math.round((route.distanceMeters / 1000) * 100) / 100;
          const mins = typeof route.durationMillis === 'number' ? Math.round(route.durationMillis / 60000) : 0;
          const durText = mins > 0 ? `${mins} minit` : '';
          onComputedRef.current(km, durText);
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        triggerQuotaExceededIfApplicable(error);
        console.error('Route computation failed:', error);
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, oLat, oLng, dLat, dLng]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

interface RouteMapPanelProps {
  originCoords: LatLngPoint | null;
  originLabel: string;
  originType?: OriginType;
  workCoords: LatLngPoint | null;
  workLabel: string;
  isOngoing?: boolean;
  onRouteDistanceComputed?: (distanceKm: number, durationText: string) => void;
  hasMapsKey: boolean;
}

export function RouteMapPanel({
  originCoords,
  originLabel,
  originType = 'office',
  workCoords,
  workLabel,
  isOngoing = false,
  onRouteDistanceComputed,
  hasMapsKey,
}: RouteMapPanelProps) {
  const [activeInfo, setActiveInfo] = useState<'origin' | 'work' | null>(null);
  const [routeSummary, setRouteSummary] = useState<{ km: number; dur: string } | null>(null);

  const originMarkerRef = useRef<google.maps.marker.AdvancedMarkerElement | null>(null);
  const workMarkerRef = useRef<google.maps.marker.AdvancedMarkerElement | null>(null);

  const handleRouteResult = useCallback(
    (km: number, dur: string) => {
      setRouteSummary({ km, dur });
      onRouteDistanceComputed?.(km, dur);
    },
    [onRouteDistanceComputed]
  );

  const defaultCenter: LatLngPoint = workCoords || originCoords || { lat: 3.139, lng: 101.6869 };
  const defaultZoom = workCoords || originCoords ? 13 : 11;
  const isHotelOrigin = originType === 'hotel';

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <RouteIcon className="w-4 h-4 text-blue-700 shrink-0" />
          <h2 className="text-sm font-semibold text-slate-900">
            {isHotelOrigin ? 'Peta Laluan Hotel ke Lokasi Kerja' : 'Peta Laluan Pejabat ke Lokasi Kerja'}
          </h2>
        </div>
        <div className="text-xs text-slate-500 tabular-nums">
          {routeSummary ? (
            <span className="font-mono font-medium text-slate-700">
              Laluan memandu: {routeSummary.km.toFixed(1)} km
              {routeSummary.dur ? ` · ~${routeSummary.dur}` : ''}
            </span>
          ) : (
            <span>
              {isHotelOrigin
                ? 'Paparan langsung GPS & hotel penginapan'
                : 'Paparan langsung GPS & pejabat lalai'}
            </span>
          )}
        </div>
      </div>

      {!hasMapsKey ? (
        <div className="h-[300px] lg:h-[340px] flex flex-col items-center justify-center p-6 text-center bg-slate-50">
          <Navigation className="w-7 h-7 text-slate-400 mb-2" />
          <p className="text-sm font-medium text-slate-700">Peta Google Maps belum diaktifkan</p>
          <p className="text-xs text-slate-500 mt-1 max-w-sm">
            Anda masih boleh merekod lokasi kerja, nama jalan, masa kerja, dan jarak secara manual.
          </p>
        </div>
      ) : (
        <div className="h-[300px] lg:h-[340px] w-full relative">
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={defaultCenter}
            defaultZoom={defaultZoom}
            gestureHandling="greedy"
            disableDefaultUI={false}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            style={{ width: '100%', height: '100%' }}
          >
            {originCoords && (
              <AdvancedMarker
                ref={(el) => {
                  originMarkerRef.current = el;
                }}
                position={originCoords}
                onClick={() => setActiveInfo('origin')}
              >
                <Pin
                  background={isHotelOrigin ? '#4338CA' : '#1D4ED8'}
                  borderColor={isHotelOrigin ? '#312E81' : '#1E3A8A'}
                  glyphColor="#FFFFFF"
                  glyphText={isHotelOrigin ? 'H' : 'P'}
                />
              </AdvancedMarker>
            )}

            {workCoords && (
              <AdvancedMarker
                ref={(el) => {
                  workMarkerRef.current = el;
                }}
                position={workCoords}
                onClick={() => setActiveInfo('work')}
              >
                <Pin
                  background={isOngoing ? '#B45309' : '#15803D'}
                  borderColor={isOngoing ? '#78350F' : '#14532D'}
                  glyphColor="#FFFFFF"
                  glyphText="K"
                />
              </AdvancedMarker>
            )}

            {activeInfo === 'origin' && originMarkerRef.current && originCoords && (
              <InfoWindow anchor={originMarkerRef.current} onCloseClick={() => setActiveInfo(null)}>
                <div className="text-xs text-slate-900 max-w-[210px]">
                  <div className="font-semibold">
                    {isHotelOrigin ? 'Hotel Penginapan (Outstation)' : 'Pejabat Lalai'}
                  </div>
                  <div className="text-slate-600 mt-0.5">
                    {originLabel || (isHotelOrigin ? 'Hotel Penginapan' : 'Pejabat Utama')}
                  </div>
                </div>
              </InfoWindow>
            )}

            {activeInfo === 'work' && workMarkerRef.current && workCoords && (
              <InfoWindow anchor={workMarkerRef.current} onCloseClick={() => setActiveInfo(null)}>
                <div className="text-xs text-slate-900 max-w-[210px]">
                  <div className="font-semibold">Lokasi Kerja</div>
                  <div className="text-slate-600 mt-0.5">{workLabel || 'Lokasi Stamp'}</div>
                </div>
              </InfoWindow>
            )}

            {originCoords && workCoords && (
              <RoutePolylineLayer
                origin={originCoords}
                destination={workCoords}
                onDistanceComputed={handleRouteResult}
              />
            )}
          </GoogleMap>
        </div>
      )}
    </div>
  );
}
