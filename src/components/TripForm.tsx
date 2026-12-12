import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Briefcase,
  Building2,
  CheckSquare,
  Clock,
  Compass,
  Hotel,
  LocateFixed,
  Moon,
  RotateCcw,
  Save,
  Square,
} from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  LatLngPoint,
  OriginType,
  OutstationLeg,
  StationMode,
  UserPreferences,
  WorkTrip,
} from '../types/miles';
import {
  calculateMileageBreakdown,
  calculateWorkDuration,
  evaluateAllowanceEligibility,
  formatDateTimeMalay,
  formatDurationMalay,
  haversineDistanceKm,
  round2,
  toLocalDateTimeInput,
} from '../utils/calculations';
import { reverseGeocodeStreet } from '../utils/mapsHelpers';
import { PlaceSearchInput, SelectedPlaceResult } from './PlaceSearchInput';

const PERKARA_PRESETS = [
  'Lawatan Tapak',
  'Penyelenggaraan',
  'Mesyuarat Klien',
  'Penghantaran Dokumen',
  'Pemeriksaan Teknikal',
];

interface TripFormProps {
  preferences: UserPreferences;
  editingTrip: WorkTrip | null;
  computedRouteKm: number | null;
  onWorkLocationChanged: (coords: LatLngPoint | null, label: string, isOngoing: boolean) => void;
  onOriginTypeChanged: (originType: OriginType) => void;
  onUpdateOutstationPrefs: (patch: {
    outstationActive?: boolean;
    outstationHotelName?: string;
    outstationHotelAddress?: string;
    hasOutstationHotelCoords?: boolean;
    outstationHotelLat?: number;
    outstationHotelLng?: number;
    outstationTravelStart?: string;
    outstationTravelEnd?: string;
  }) => Promise<void>;
  onOpenOfficeSettings: () => void;
  onSubmitTrip: (payload: Omit<WorkTrip, 'id' | 'ownerId' | 'createdAtMs'>, editingId?: string) => Promise<void>;
  onCancelEdit: () => void;
}

export function TripForm({
  preferences,
  editingTrip,
  computedRouteKm,
  onWorkLocationChanged,
  onOriginTypeChanged,
  onUpdateOutstationPrefs,
  onOpenOfficeSettings,
  onSubmitTrip,
  onCancelEdit,
}: TripFormProps) {
  const [stationMode, setStationMode] = useState<StationMode>('instation');
  const [outstationLeg, setOutstationLeg] = useState<OutstationLeg>('depart');
  const [originType, setOriginType] = useState<OriginType>('office');
  const [travelStartTime, setTravelStartTime] = useState('');
  const [travelEndTime, setTravelEndTime] = useState('');

  const [hotelName, setHotelName] = useState(preferences.outstationHotelName);
  const [hotelAddress, setHotelAddress] = useState(preferences.outstationHotelAddress);
  const [isStampingHotel, setIsStampingHotel] = useState(false);
  const [hotelStatusMsg, setHotelStatusMsg] = useState<string | null>(null);

  const [perkara, setPerkara] = useState('');
  const [lokasiKerja, setLokasiKerja] = useState('');
  const [fullAddress, setFullAddress] = useState('');
  const [workCoords, setWorkCoords] = useState<LatLngPoint | null>(null);
  const [startTime, setStartTime] = useState(() => toLocalDateTimeInput());
  const [endTime, setEndTime] = useState('');
  const [isCompleted, setIsCompleted] = useState(false);
  const [baseDistanceStr, setBaseDistanceStr] = useState('0');
  const [isRoundTrip, setIsRoundTrip] = useState(true);
  const [notes, setNotes] = useState('');

  const [manualAllowanceOverride, setManualAllowanceOverride] = useState(false);
  const [manualDay, setManualDay] = useState(false);
  const [manualMeal, setManualMeal] = useState(false);

  const [isStampingGps, setIsStampingGps] = useState(false);
  const [gpsStatusMsg, setGpsStatusMsg] = useState<string | null>(null);
  const [gpsErrorMsg, setGpsErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const hasAutoSyncedOutstationRef = useRef(false);

  // Sync hotel fields from loaded preferences
  useEffect(() => {
    setHotelName(preferences.outstationHotelName);
    setHotelAddress(preferences.outstationHotelAddress);
  }, [preferences.outstationHotelName, preferences.outstationHotelAddress]);

  // If user has an active outstation session when preferences first load, prefill Outstation Hotel <-> Site
  useEffect(() => {
    if (
      !editingTrip &&
      !hasAutoSyncedOutstationRef.current &&
      preferences.ownerId &&
      preferences.outstationActive
    ) {
      hasAutoSyncedOutstationRef.current = true;
      setStationMode('outstation');
      setOutstationLeg('site');
      setOriginType(preferences.hasOutstationHotelCoords ? 'hotel' : 'office');
      setTravelStartTime(preferences.outstationTravelStart || '');
      setTravelEndTime('');
      setIsRoundTrip(true);
      onOriginTypeChanged(preferences.hasOutstationHotelCoords ? 'hotel' : 'office');
    }
  }, [
    editingTrip,
    preferences.ownerId,
    preferences.outstationActive,
    preferences.hasOutstationHotelCoords,
    preferences.outstationTravelStart,
    onOriginTypeChanged,
  ]);

  // Sync when editingTrip changes
  useEffect(() => {
    if (editingTrip) {
      setStationMode(editingTrip.stationMode);
      setOutstationLeg(editingTrip.outstationLeg || (editingTrip.stationMode === 'outstation' ? 'site' : ''));
      setOriginType(editingTrip.originType);
      setTravelStartTime(editingTrip.travelStartTime || '');
      setTravelEndTime(editingTrip.travelEndTime || '');
      setPerkara(editingTrip.perkara);
      setLokasiKerja(editingTrip.lokasiKerja);
      setFullAddress(editingTrip.fullAddress);
      const coords = editingTrip.hasWorkCoords
        ? { lat: editingTrip.workLat, lng: editingTrip.workLng }
        : null;
      setWorkCoords(coords);
      setStartTime(editingTrip.startTime || toLocalDateTimeInput());
      setEndTime(editingTrip.endTime || '');
      setIsCompleted(editingTrip.isCompleted);
      setBaseDistanceStr(String(editingTrip.baseDistanceKm));
      setIsRoundTrip(editingTrip.isRoundTrip);
      setNotes(editingTrip.notes || '');
      setManualAllowanceOverride(true);
      setManualDay(editingTrip.qualifiesDay);
      setManualMeal(editingTrip.qualifiesMeal);
      setGpsStatusMsg(null);
      setGpsErrorMsg(null);
      setHotelStatusMsg(null);
      setFormError(null);
      onOriginTypeChanged(editingTrip.originType);
      onWorkLocationChanged(coords, editingTrip.lokasiKerja, !editingTrip.isCompleted);
    }
  }, [editingTrip, onOriginTypeChanged, onWorkLocationChanged]);

  // Apply computed route driving distance from Google Routes API when available
  useEffect(() => {
    if (computedRouteKm !== null && computedRouteKm > 0 && !editingTrip) {
      setBaseDistanceStr(String(round2(computedRouteKm)));
    }
  }, [computedRouteKm, editingTrip]);

  const effectiveOriginCoords = useMemo((): LatLngPoint | null => {
    if (stationMode === 'outstation' && originType === 'hotel') {
      return preferences.hasOutstationHotelCoords
        ? { lat: preferences.outstationHotelLat, lng: preferences.outstationHotelLng }
        : null;
    }
    return preferences.hasOfficeCoords
      ? { lat: preferences.officeLat, lng: preferences.officeLng }
      : null;
  }, [stationMode, originType, preferences]);

  const recomputeStraightKmFromCoords = (dest: LatLngPoint | null, nextOriginCoords?: LatLngPoint | null) => {
    const orig = nextOriginCoords === undefined ? effectiveOriginCoords : nextOriginCoords;
    if (orig && dest) {
      const straightKm = haversineDistanceKm(orig.lat, orig.lng, dest.lat, dest.lng);
      setBaseDistanceStr(String(straightKm));
    }
  };

  const handleSelectStationMode = (nextMode: StationMode) => {
    setStationMode(nextMode);
    if (nextMode === 'instation') {
      setOriginType('office');
      onOriginTypeChanged('office');
      recomputeStraightKmFromCoords(
        workCoords,
        preferences.hasOfficeCoords ? { lat: preferences.officeLat, lng: preferences.officeLng } : null
      );
    } else {
      const defaultLeg: OutstationLeg = preferences.outstationActive ? 'site' : 'depart';
      setOutstationLeg(defaultLeg);
      const nextOrigin: OriginType =
        defaultLeg === 'depart' ? 'office' : preferences.hasOutstationHotelCoords ? 'hotel' : 'office';
      setOriginType(nextOrigin);
      onOriginTypeChanged(nextOrigin);
      setIsRoundTrip(defaultLeg === 'site');
      if (!travelStartTime) {
        setTravelStartTime(preferences.outstationTravelStart || toLocalDateTimeInput());
      }
    }
  };

  const handleSelectOutstationLeg = (leg: OutstationLeg) => {
    setOutstationLeg(leg);
    if (leg === 'depart') {
      setOriginType('office');
      onOriginTypeChanged('office');
      setIsRoundTrip(false);
      if (!travelStartTime) {
        setTravelStartTime(preferences.outstationTravelStart || toLocalDateTimeInput());
      }
      recomputeStraightKmFromCoords(
        workCoords,
        preferences.hasOfficeCoords ? { lat: preferences.officeLat, lng: preferences.officeLng } : null
      );
    } else if (leg === 'site') {
      setOriginType('hotel');
      onOriginTypeChanged('hotel');
      setIsRoundTrip(true);
      if (!travelStartTime && preferences.outstationTravelStart) {
        setTravelStartTime(preferences.outstationTravelStart);
      }
      recomputeStraightKmFromCoords(
        workCoords,
        preferences.hasOutstationHotelCoords
          ? { lat: preferences.outstationHotelLat, lng: preferences.outstationHotelLng }
          : null
      );
    } else if (leg === 'return') {
      setOriginType('hotel');
      onOriginTypeChanged('hotel');
      setIsRoundTrip(false);
      if (!travelStartTime && preferences.outstationTravelStart) {
        setTravelStartTime(preferences.outstationTravelStart);
      }
      if (!travelEndTime) {
        setTravelEndTime(toLocalDateTimeInput());
      }
      recomputeStraightKmFromCoords(
        workCoords,
        preferences.hasOutstationHotelCoords
          ? { lat: preferences.outstationHotelLat, lng: preferences.outstationHotelLng }
          : null
      );
    }
  };

  const handleSelectOriginType = (nextOrigin: OriginType) => {
    setOriginType(nextOrigin);
    onOriginTypeChanged(nextOrigin);
    const nextCoords =
      nextOrigin === 'hotel'
        ? preferences.hasOutstationHotelCoords
          ? { lat: preferences.outstationHotelLat, lng: preferences.outstationHotelLng }
          : null
        : preferences.hasOfficeCoords
          ? { lat: preferences.officeLat, lng: preferences.officeLng }
          : null;
    recomputeStraightKmFromCoords(workCoords, nextCoords);
  };

  const handleStampHotelGps = () => {
    setHotelStatusMsg(null);
    setGpsErrorMsg(null);
    if (!('geolocation' in navigator)) {
      setGpsErrorMsg('Pelayar ini tidak menyokong GPS untuk lokasi hotel.');
      return;
    }

    setIsStampingHotel(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        let resolvedName = `Hotel (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
        let resolvedAddress = resolvedName;

        try {
          const geo = await reverseGeocodeStreet(lat, lng);
          resolvedName = geo.streetName;
          resolvedAddress = geo.formattedAddress;
        } catch {
          // keep coordinate fallback
        }

        setHotelName(resolvedName);
        setHotelAddress(resolvedAddress);
        setHotelStatusMsg(`Hotel penginapan disimpan: ${resolvedName}`);
        setOriginType('hotel');
        onOriginTypeChanged('hotel');
        recomputeStraightKmFromCoords(workCoords, { lat, lng });

        try {
          await onUpdateOutstationPrefs({
            outstationHotelName: resolvedName.slice(0, BLUEPRINT_LIMITS.MAX_HOTEL_NAME_LENGTH),
            outstationHotelAddress: resolvedAddress.slice(0, BLUEPRINT_LIMITS.MAX_ADDRESS_LENGTH),
            hasOutstationHotelCoords: true,
            outstationHotelLat: lat,
            outstationHotelLng: lng,
          });
        } finally {
          setIsStampingHotel(false);
        }
      },
      () => {
        setIsStampingHotel(false);
        setGpsErrorMsg('Gagal mendapatkan lokasi GPS hotel. Sila cari nama hotel/jalan di bawah.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleHotelPlaceSelected = async (place: SelectedPlaceResult) => {
    setHotelName(place.streetName);
    setHotelAddress(place.formattedAddress);
    setHotelStatusMsg(`Hotel penginapan dipilih: ${place.streetName}`);
    setOriginType('hotel');
    onOriginTypeChanged('hotel');
    recomputeStraightKmFromCoords(workCoords, { lat: place.lat, lng: place.lng });
    await onUpdateOutstationPrefs({
      outstationHotelName: place.streetName.slice(0, BLUEPRINT_LIMITS.MAX_HOTEL_NAME_LENGTH),
      outstationHotelAddress: place.formattedAddress.slice(0, BLUEPRINT_LIMITS.MAX_ADDRESS_LENGTH),
      hasOutstationHotelCoords: true,
      outstationHotelLat: place.lat,
      outstationHotelLng: place.lng,
    });
  };

  const handleUseOfficeAsReturnDest = () => {
    const destName = preferences.officeStreet || preferences.officeName;
    const destAddr = preferences.officeAddress || preferences.officeStreet || preferences.officeName;
    const coords = preferences.hasOfficeCoords
      ? { lat: preferences.officeLat, lng: preferences.officeLng }
      : null;

    setLokasiKerja(destName);
    setFullAddress(destAddr);
    setWorkCoords(coords);
    if (!perkara.trim()) {
      setPerkara('Perjalanan Pulang ke Pejabat (Tutup Travel)');
    }
    const nowStr = toLocalDateTimeInput();
    setTravelEndTime(nowStr);
    setEndTime(nowStr);
    setIsCompleted(true);
    setGpsStatusMsg(`Destinasi pulang ditetapkan ke ${destName}`);
    onWorkLocationChanged(coords, destName, false);
    if (coords) {
      recomputeStraightKmFromCoords(coords);
    }
  };

  const parsedBaseKm = Math.max(0, Number(baseDistanceStr) || 0);
  const mileage = useMemo(
    () => calculateMileageBreakdown(parsedBaseKm, isRoundTrip),
    [parsedBaseKm, isRoundTrip]
  );

  const { durationMinutes, isOvernight } = useMemo(() => {
    if (!startTime || !endTime) {
      const startDate = startTime ? new Date(startTime) : null;
      const now = new Date();
      const crossMidnightNow =
        startDate && !Number.isNaN(startDate.getTime())
          ? startDate.toDateString() !== now.toDateString()
          : false;
      return { durationMinutes: 0, isOvernight: crossMidnightNow };
    }
    return calculateWorkDuration(startTime, endTime);
  }, [startTime, endTime]);

  const autoAllowance = useMemo(
    () =>
      evaluateAllowanceEligibility({
        baseDistanceKm: parsedBaseKm,
        stationMode,
        durationMinutes,
        isOvernight,
        rules: preferences,
      }),
    [parsedBaseKm, stationMode, durationMinutes, isOvernight, preferences]
  );

  const qualifiesDay = manualAllowanceOverride ? manualDay : autoAllowance.qualifiesDay;
  const qualifiesMeal = manualAllowanceOverride ? manualMeal : autoAllowance.qualifiesMeal;

  const handleStampLocation = () => {
    setGpsErrorMsg(null);
    setGpsStatusMsg(null);

    if (!('geolocation' in navigator)) {
      setGpsErrorMsg('Pelayar ini tidak menyokong GPS. Sila taip atau cari nama jalan.');
      return;
    }

    setIsStampingGps(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const coords = { lat, lng };
        setWorkCoords(coords);

        try {
          const geo = await reverseGeocodeStreet(lat, lng);
          setLokasiKerja(geo.streetName);
          setFullAddress(geo.formattedAddress);
          setGpsStatusMsg(`Lokasi di-stamp: ${geo.streetName}`);
          onWorkLocationChanged(coords, geo.streetName, !isCompleted);
        } catch (err) {
          const fallbackLabel = `Lokasi GPS (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
          setLokasiKerja((prev) => prev || fallbackLabel);
          setFullAddress(fallbackLabel);
          setGpsErrorMsg(
            err instanceof Error
              ? `${err.message} Koordinat disimpan — anda boleh sunting nama jalan.`
              : 'Nama jalan gagal dikesan automatik; koordinat disimpan.'
          );
          onWorkLocationChanged(coords, lokasiKerja || fallbackLabel, !isCompleted);
        } finally {
          recomputeStraightKmFromCoords(coords);
          setIsStampingGps(false);
        }
      },
      (geoErr) => {
        setIsStampingGps(false);
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setGpsErrorMsg('Akses lokasi ditolak. Benarkan lokasi di pelayar atau cari nama jalan di bawah.');
        } else {
          setGpsErrorMsg('Isyarat GPS lemah atau tamat masa. Sila cari atau taip nama jalan.');
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  const handlePlaceSelected = (place: SelectedPlaceResult) => {
    const coords = { lat: place.lat, lng: place.lng };
    setLokasiKerja(place.streetName);
    setFullAddress(place.formattedAddress);
    setWorkCoords(coords);
    setGpsStatusMsg(`Jalan dipilih: ${place.streetName}`);
    setGpsErrorMsg(null);
    onWorkLocationChanged(coords, place.streetName, !isCompleted);
    recomputeStraightKmFromCoords(coords);
  };

  const handleToggleCompleted = () => {
    const next = !isCompleted;
    setIsCompleted(next);
    if (next && !endTime) {
      setEndTime(toLocalDateTimeInput());
    }
    onWorkLocationChanged(workCoords, lokasiKerja, !next);
  };

  const resetForm = () => {
    setPerkara('');
    setLokasiKerja('');
    setFullAddress('');
    setWorkCoords(null);
    setStartTime(toLocalDateTimeInput());
    setEndTime('');
    setIsCompleted(false);
    setBaseDistanceStr('0');
    setIsRoundTrip(stationMode === 'instation' || outstationLeg === 'site');
    setNotes('');
    setManualAllowanceOverride(false);
    setGpsStatusMsg(null);
    setGpsErrorMsg(null);
    setHotelStatusMsg(null);
    setFormError(null);
    onWorkLocationChanged(null, '', true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!perkara.trim()) {
      setFormError('Sila isi ruangan Perkara kerja.');
      return;
    }
    if (!lokasiKerja.trim()) {
      setFormError('Sila stamp atau masukkan nama jalan Lokasi Kerja.');
      return;
    }
    if (!startTime) {
      setFormError('Sila tetapkan Masa Mula kerja.');
      return;
    }
    if (isCompleted && !endTime) {
      setFormError('Sila tetapkan Masa Tamat atau klik butang Stamp Tamat sebelum tanda Selesai.');
      return;
    }
    if (stationMode === 'outstation' && outstationLeg === 'return' && !travelEndTime) {
      setFormError('Sila tetapkan Waktu Tutup Travel / Sampai Pejabat.');
      return;
    }

    const effectiveOriginType: OriginType = stationMode === 'outstation' ? originType : 'office';
    const resolvedOriginName =
      effectiveOriginType === 'hotel'
        ? (hotelName.trim() || preferences.outstationHotelName || 'Hotel Penginapan').slice(
            0,
            BLUEPRINT_LIMITS.MAX_OFFICE_NAME_LENGTH
          )
        : preferences.officeName;
    const resolvedOriginAddress =
      effectiveOriginType === 'hotel'
        ? (hotelAddress || hotelName || preferences.outstationHotelAddress).slice(
            0,
            BLUEPRINT_LIMITS.MAX_ADDRESS_LENGTH
          )
        : (preferences.officeStreet || preferences.officeAddress).slice(
            0,
            BLUEPRINT_LIMITS.MAX_ADDRESS_LENGTH
          );

    setIsSaving(true);
    try {
      await onSubmitTrip(
        {
          stationMode,
          outstationLeg: stationMode === 'outstation' ? outstationLeg : '',
          originType: effectiveOriginType,
          travelStartTime: stationMode === 'outstation' ? travelStartTime : '',
          travelEndTime: stationMode === 'outstation' ? travelEndTime : '',
          perkara: perkara.trim().slice(0, BLUEPRINT_LIMITS.MAX_PERKARA_LENGTH),
          lokasiKerja: lokasiKerja.trim().slice(0, BLUEPRINT_LIMITS.MAX_LOKASI_LENGTH),
          fullAddress: fullAddress.trim().slice(0, BLUEPRINT_LIMITS.MAX_ADDRESS_LENGTH),
          hasWorkCoords: Boolean(workCoords),
          workLat: workCoords ? workCoords.lat : 0,
          workLng: workCoords ? workCoords.lng : 0,
          officeName: resolvedOriginName,
          officeAddress: resolvedOriginAddress,
          startTime,
          endTime: endTime || '',
          isCompleted,
          isOvernight,
          baseDistanceKm: mileage.baseDistanceKm,
          isRoundTrip,
          travelDistanceKm: mileage.travelDistanceKm,
          bonusDistanceKm: mileage.bonusDistanceKm,
          totalDistanceKm: mileage.totalDistanceKm,
          durationMinutes,
          qualifiesDay,
          qualifiesMeal,
          notes: notes.trim().slice(0, BLUEPRINT_LIMITS.MAX_NOTES_LENGTH),
        },
        editingTrip?.id
      );

      // Update outstation session state in UserPreferences automatically
      if (!editingTrip && stationMode === 'outstation') {
        if (outstationLeg === 'depart') {
          await onUpdateOutstationPrefs({
            outstationActive: true,
            outstationTravelStart: travelStartTime || startTime,
            outstationTravelEnd: '',
          });
        } else if (outstationLeg === 'site') {
          await onUpdateOutstationPrefs({
            outstationActive: true,
            outstationTravelStart: travelStartTime || preferences.outstationTravelStart || startTime,
          });
        } else if (outstationLeg === 'return') {
          await onUpdateOutstationPrefs({
            outstationActive: false,
            outstationTravelStart: travelStartTime || preferences.outstationTravelStart,
            outstationTravelEnd: travelEndTime,
          });
          setStationMode('instation');
          setOriginType('office');
          setTravelEndTime('');
          onOriginTypeChanged('office');
        }
      }

      if (editingTrip) {
        onCancelEdit();
      }
      resetForm();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan rekod kerja.');
    } finally {
      setIsSaving(false);
    }
  };

  const officeSummaryText =
    preferences.officeStreet || preferences.officeAddress || 'Belum ditetapkan';
  const hotelSummaryText =
    hotelName || preferences.outstationHotelName || 'Belum ditetapkan';

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5"
    >
      <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {editingTrip ? 'Kemaskini Rekod Kerja' : 'Stamp Lokasi & Rekod Kerja'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Pilih mod In-Station (pejabat) atau Outstation (pejabat / hotel penginapan) sebelum stamp lokasi.
          </p>
        </div>
        {editingTrip && (
          <button
            type="button"
            onClick={() => {
              onCancelEdit();
              resetForm();
            }}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 px-2.5 py-1.5 rounded-md border border-slate-200 shrink-0"
          >
            Batal Sunting
          </button>
        )}
      </div>

      {/* Mod Tugas: Tick In-Station atau Outstation */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-slate-700">Mod Perjalanan</span>
          {preferences.outstationActive && (
            <span className="text-xs font-medium text-indigo-700 font-mono tabular-nums">
              Sesi Outstation aktif · Mula {formatDateTimeMalay(preferences.outstationTravelStart)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => handleSelectStationMode('instation')}
            className={`min-h-[48px] px-3.5 py-2.5 rounded-lg border text-left flex items-center gap-2.5 transition-colors ${
              stationMode === 'instation'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {stationMode === 'instation' ? (
              <CheckSquare className="w-4 h-4 shrink-0" />
            ) : (
              <Square className="w-4 h-4 text-slate-400 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-semibold">In-Station</div>
              <div className={`text-[11px] truncate ${stationMode === 'instation' ? 'text-slate-300' : 'text-slate-500'}`}>
                Default dari Pejabat
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleSelectStationMode('outstation')}
            className={`min-h-[48px] px-3.5 py-2.5 rounded-lg border text-left flex items-center gap-2.5 transition-colors ${
              stationMode === 'outstation'
                ? 'bg-indigo-700 text-white border-indigo-700'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {stationMode === 'outstation' ? (
              <CheckSquare className="w-4 h-4 shrink-0" />
            ) : (
              <Square className="w-4 h-4 text-slate-400 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-semibold">Outstation</div>
              <div className={`text-[11px] truncate ${stationMode === 'outstation' ? 'text-indigo-100' : 'text-slate-500'}`}>
                Pejabat / Hotel ke Site
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* Panel Outstation */}
      {stationMode === 'outstation' ? (
        <div className="bg-indigo-50/50 border border-indigo-200 rounded-lg p-3.5 space-y-3.5">
          {/* Fasa Outstation */}
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-indigo-950 block">Fasa Perjalanan Outstation</span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleSelectOutstationLeg('depart')}
                className={`px-2.5 py-2 min-h-[42px] rounded-lg border text-xs font-medium text-left transition-colors ${
                  outstationLeg === 'depart'
                    ? 'bg-indigo-700 text-white border-indigo-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="font-semibold">Hari 1: Bertolak</div>
                <div className={`text-[10px] mt-0.5 ${outstationLeg === 'depart' ? 'text-indigo-100' : 'text-slate-500'}`}>
                  Pejabat → Lokasi luar
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleSelectOutstationLeg('site')}
                className={`px-2.5 py-2 min-h-[42px] rounded-lg border text-xs font-medium text-left transition-colors ${
                  outstationLeg === 'site'
                    ? 'bg-indigo-700 text-white border-indigo-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="font-semibold">Di Lokasi: Hotel ↔ Site</div>
                <div className={`text-[10px] mt-0.5 ${outstationLeg === 'site' ? 'text-indigo-100' : 'text-slate-500'}`}>
                  Hotel ke site sekitar
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleSelectOutstationLeg('return')}
                className={`px-2.5 py-2 min-h-[42px] rounded-lg border text-xs font-medium text-left transition-colors ${
                  outstationLeg === 'return'
                    ? 'bg-indigo-700 text-white border-indigo-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="font-semibold">Hari Akhir: Tutup Travel</div>
                <div className={`text-[10px] mt-0.5 ${outstationLeg === 'return' ? 'text-indigo-100' : 'text-slate-500'}`}>
                  Pulang ke pejabat
                </div>
              </button>
            </div>
          </div>

          {/* Titik Mula: Pejabat vs Hotel */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-indigo-950">Titik Mula Perjalanan</span>
              <button
                type="button"
                onClick={onOpenOfficeSettings}
                className="text-[11px] font-medium text-blue-700 hover:underline"
              >
                Ubah Pejabat Lalai
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleSelectOriginType('office')}
                className={`min-h-[42px] px-3 py-2 rounded-lg border text-xs font-medium flex items-center gap-2 transition-colors ${
                  originType === 'office'
                    ? 'bg-white border-indigo-600 text-indigo-950 ring-1 ring-indigo-600'
                    : 'bg-white/70 border-slate-200 text-slate-600 hover:bg-white'
                }`}
              >
                <Building2 className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                <span className="truncate">Pejabat ({preferences.officeName})</span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectOriginType('hotel')}
                className={`min-h-[42px] px-3 py-2 rounded-lg border text-xs font-medium flex items-center gap-2 transition-colors ${
                  originType === 'hotel'
                    ? 'bg-white border-indigo-600 text-indigo-950 ring-1 ring-indigo-600'
                    : 'bg-white/70 border-slate-200 text-slate-600 hover:bg-white'
                }`}
              >
                <Hotel className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                <span className="truncate">Hotel ({hotelSummaryText})</span>
              </button>
            </div>
          </div>

          {/* Hotel Penginapan Location Setup */}
          <div className="bg-white border border-indigo-200/80 rounded-lg p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800">
                Lokasi Hotel Penginapan
              </span>
              <button
                type="button"
                onClick={handleStampHotelGps}
                disabled={isStampingHotel}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 text-white text-xs font-medium rounded-md transition-colors whitespace-nowrap"
              >
                <LocateFixed className="w-3.5 h-3.5" />
                {isStampingHotel ? 'Mengesan Hotel...' : 'Stamp Hotel (GPS)'}
              </button>
            </div>

            <PlaceSearchInput
              id="hotel-penginapan-input"
              value={hotelName}
              onChange={(val) => setHotelName(val)}
              onPlaceSelected={(p) => void handleHotelPlaceSelected(p)}
              placeholder="Cari nama hotel atau jalan penginapan..."
              biasLatLng={
                preferences.hasOutstationHotelCoords
                  ? { lat: preferences.outstationHotelLat, lng: preferences.outstationHotelLng }
                  : preferences.hasOfficeCoords
                    ? { lat: preferences.officeLat, lng: preferences.officeLng }
                    : null
              }
            />
            {hotelStatusMsg && <p className="text-xs font-medium text-emerald-700">{hotelStatusMsg}</p>}
            {originType === 'hotel' && !preferences.hasOutstationHotelCoords && (
              <p className="text-[11px] text-amber-700">
                Stamp atau pilih lokasi hotel di atas supaya jarak dari hotel ke site dapat dikira di peta.
              </p>
            )}
          </div>

          {/* Waktu Mula Travel & Waktu Tutup Travel */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="waktu-mula-travel" className="text-xs font-medium text-slate-700">
                  Waktu Mula Travel
                </label>
                <button
                  type="button"
                  onClick={() => setTravelStartTime(toLocalDateTimeInput())}
                  className="text-[11px] font-medium text-indigo-700 hover:underline"
                >
                  Stamp Mula Travel
                </button>
              </div>
              <input
                id="waktu-mula-travel"
                type="datetime-local"
                value={travelStartTime}
                onChange={(e) => setTravelStartTime(e.target.value)}
                className="w-full min-h-[42px] px-3 py-1.5 text-xs sm:text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="waktu-tutup-travel" className="text-xs font-medium text-slate-700">
                  Waktu Tutup Travel / Balik
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const now = toLocalDateTimeInput();
                    setTravelEndTime(now);
                    if (outstationLeg !== 'return') {
                      handleSelectOutstationLeg('return');
                    }
                  }}
                  className="text-[11px] font-medium text-indigo-700 hover:underline"
                >
                  Tutup Travel
                </button>
              </div>
              <input
                id="waktu-tutup-travel"
                type="datetime-local"
                value={travelEndTime}
                onChange={(e) => setTravelEndTime(e.target.value)}
                className="w-full min-h-[42px] px-3 py-1.5 text-xs sm:text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
          </div>

          {outstationLeg === 'return' && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-indigo-900">
                Hari terakhir pulang ke pejabat? Isi destinasi dengan Pejabat Lalai secara pantas.
              </span>
              <button
                type="button"
                onClick={handleUseOfficeAsReturnDest}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] bg-white border border-indigo-300 hover:bg-indigo-100 text-indigo-900 text-xs font-semibold rounded-md transition-colors whitespace-nowrap"
              >
                <Briefcase className="w-3.5 h-3.5" />
                Isi Lokasi: Pejabat &amp; Tutup Travel
              </button>
            </div>
          )}
        </div>
      ) : (
        /* Default Pejabat Strip (In-Station) */
        <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-500">Default Pejabat (In-Station)</div>
            <div className="text-sm font-medium text-slate-900 truncate">
              {preferences.officeName} · <span className="text-slate-600 font-normal">{officeSummaryText}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenOfficeSettings}
            className="text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0 px-2.5 py-1.5 rounded-md hover:bg-blue-50 transition-colors min-h-[36px]"
          >
            Tukar Pejabat
          </button>
        </div>
      )}

      {/* Lokasi Kerja + Stamp GPS */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium text-slate-700">
            {stationMode === 'outstation' && outstationLeg === 'return'
              ? 'Destinasi Pulang (Nama Jalan / Pejabat)'
              : 'Lokasi Kerja (Nama Jalan)'}
          </span>
          <button
            type="button"
            onClick={handleStampLocation}
            disabled={isStampingGps}
            className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[44px] bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <LocateFixed className="w-4 h-4" />
            {isStampingGps ? 'Mengesan Nama Jalan...' : 'Stamp Lokasi Kerja'}
          </button>
        </div>

        <PlaceSearchInput
          id="lokasi-kerja-input"
          value={lokasiKerja}
          onChange={(val) => setLokasiKerja(val)}
          onPlaceSelected={handlePlaceSelected}
          placeholder="Contoh: Jalan Tun Razak (atau tekan Stamp Lokasi)"
          biasLatLng={effectiveOriginCoords}
        />

        {fullAddress && fullAddress !== lokasiKerja && (
          <p className="text-xs text-slate-500 leading-snug">Alamat penuh: {fullAddress}</p>
        )}
        {gpsStatusMsg && (
          <p className="text-xs font-medium text-emerald-700 flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5 shrink-0" />
            <span>{gpsStatusMsg}</span>
          </p>
        )}
        {gpsErrorMsg && <p className="text-xs text-amber-700">{gpsErrorMsg}</p>}
      </div>

      {/* Perkara */}
      <div className="space-y-2">
        <label htmlFor="perkara-input" className="block text-sm font-medium text-slate-700">
          Perkara
        </label>
        <input
          id="perkara-input"
          type="text"
          maxLength={BLUEPRINT_LIMITS.MAX_PERKARA_LENGTH}
          value={perkara}
          onChange={(e) => setPerkara(e.target.value)}
          placeholder="Nyatakan urusan atau tugasan kerja..."
          className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
        />
        <div className="flex flex-wrap gap-1.5">
          {PERKARA_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setPerkara(preset)}
              className={`px-2.5 py-1 text-xs rounded-md border transition-colors ${
                perkara === preset
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {preset}
            </button>
          ))}
        </div>
      </div>

      {/* Masa Kerja & Tick Selesai */}
      <div className="space-y-3 pt-1 border-t border-slate-100">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-slate-700">Masa Kerja</span>
          {(durationMinutes > 0 || isOvernight) && (
            <span className="text-xs font-mono tabular-nums text-slate-700 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-slate-500" />
              {durationMinutes > 0 ? `Tempoh: ${formatDurationMalay(durationMinutes)}` : 'Sedang berjalan'}
              {isOvernight && (
                <span className="inline-flex items-center gap-1 text-amber-700 font-sans font-medium">
                  · <Moon className="w-3 h-3" /> Kerja sampai pagi
                </span>
              )}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="masa-mula" className="text-xs text-slate-600">
                Masa Mula
              </label>
              <button
                type="button"
                onClick={() => setStartTime(toLocalDateTimeInput())}
                className="text-xs font-medium text-blue-700 hover:underline"
              >
                Stamp Mula
              </button>
            </div>
            <input
              id="masa-mula"
              type="datetime-local"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="masa-tamat" className="text-xs text-slate-600">
                Masa Tamat
              </label>
              <button
                type="button"
                onClick={() => {
                  setEndTime(toLocalDateTimeInput());
                  setIsCompleted(true);
                }}
                className="text-xs font-medium text-blue-700 hover:underline"
              >
                Stamp Tamat
              </button>
            </div>
            <input
              id="masa-tamat"
              type="datetime-local"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        {/* Tick Selesai Switch */}
        <button
          type="button"
          onClick={handleToggleCompleted}
          className={`w-full text-left px-3.5 py-2.5 min-h-[48px] rounded-lg border flex items-start gap-3 transition-colors ${
            isCompleted
              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
              : 'bg-amber-50/60 border-amber-200 text-amber-950'
          }`}
        >
          {isCompleted ? (
            <CheckSquare className="w-5 h-5 text-emerald-700 mt-0.5 shrink-0" />
          ) : (
            <Square className="w-5 h-5 text-amber-700 mt-0.5 shrink-0" />
          )}
          <div>
            <div className="text-sm font-semibold">
              {isCompleted ? 'Selesai — Kerja telah tamat' : 'Belum Selesai — Tick apabila kerja tamat'}
            </div>
            <p className="text-xs opacity-80 mt-0.5">
              {isCompleted
                ? 'Rekod ini ditanda selesai dan tempoh kerja dikira penuh.'
                : 'Biarkan tidak bertanda jika kerja masih berjalan atau kerja sampai pagi esok.'}
            </p>
          </div>
        </button>
      </div>

      {/* Jarak Perjalanan + 1km bagi setiap 10km */}
      <div className="space-y-3 pt-1 border-t border-slate-100">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
          <div>
            <label htmlFor="jarak-km" className="block text-sm font-medium text-slate-700 mb-1">
              Jarak Perjalanan Sehala (km)
            </label>
            <input
              id="jarak-km"
              type="number"
              step="0.1"
              min="0"
              max="5000"
              value={baseDistanceStr}
              onChange={(e) => setBaseDistanceStr(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <button
            type="button"
            onClick={() => setIsRoundTrip((v) => !v)}
            className={`min-h-[44px] px-3.5 py-2 rounded-lg border text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
              isRoundTrip
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {isRoundTrip ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
            <span>Pergi &amp; Balik (×2)</span>
          </button>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
          <div className="text-slate-600">
            Jarak: <span className="font-semibold text-slate-900">{mileage.travelDistanceKm.toFixed(1)} km</span>
            {' + '}
            Tambahan (1km/10km):{' '}
            <span className="font-semibold text-blue-700">+{mileage.bonusDistanceKm} km</span>
          </div>
          <div className="text-sm font-semibold text-slate-900">
            Jumlah: {mileage.totalDistanceKm.toFixed(1)} km
          </div>
        </div>
      </div>

      {/* Kelayakan Day / Meal */}
      <div className="space-y-2.5 pt-1 border-t border-slate-100">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-slate-700">Kelayakan Day / Meal</span>
          {manualAllowanceOverride && (
            <button
              type="button"
              onClick={() => setManualAllowanceOverride(false)}
              className="text-xs text-blue-700 hover:underline"
            >
              Guna Kiraan Automatik
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              setManualAllowanceOverride(true);
              setManualDay(!qualifiesDay);
              setManualMeal(qualifiesMeal);
            }}
            className={`min-h-[44px] px-3 py-2 rounded-lg border text-left flex items-center gap-2.5 transition-colors ${
              qualifiesDay
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {qualifiesDay ? (
              <CheckSquare className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <Square className="w-4 h-4 text-slate-400 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="text-xs font-semibold">Elaun Day (Harian)</div>
              <div className="text-[11px] opacity-75 truncate">{autoAllowance.dayReason}</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setManualAllowanceOverride(true);
              setManualMeal(!qualifiesMeal);
              setManualDay(qualifiesDay);
            }}
            className={`min-h-[44px] px-3 py-2 rounded-lg border text-left flex items-center gap-2.5 transition-colors ${
              qualifiesMeal
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {qualifiesMeal ? (
              <CheckSquare className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <Square className="w-4 h-4 text-slate-400 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="text-xs font-semibold">Elaun Meal (Makan)</div>
              <div className="text-[11px] opacity-75 truncate">{autoAllowance.mealReason}</div>
            </div>
          </button>
        </div>
      </div>

      {/* Catatan */}
      <div>
        <label htmlFor="catatan-input" className="block text-xs font-medium text-slate-600 mb-1">
          Catatan Tambahan (Pilihan)
        </label>
        <input
          id="catatan-input"
          type="text"
          maxLength={BLUEPRINT_LIMITS.MAX_NOTES_LENGTH}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="No. rujukan projek, tol, atau nota syif..."
          className="w-full min-h-[40px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
        />
      </div>

      {formError && (
        <div role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {formError}
        </div>
      )}

      <div className="flex items-center gap-3 pt-1">
        <button
          type="submit"
          disabled={isSaving}
          className="flex-1 min-h-[46px] px-5 py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2 transition-colors"
        >
          <Save className="w-4 h-4" />
          {isSaving ? 'Menyimpan...' : editingTrip ? 'Simpan Perubahan' : 'Simpan Rekod Kerja'}
        </button>

        <button
          type="button"
          onClick={resetForm}
          className="min-h-[46px] px-4 py-2.5 border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors"
        >
          <RotateCcw className="w-4 h-4" />
          Set Semula
        </button>
      </div>
    </form>
  );
}
