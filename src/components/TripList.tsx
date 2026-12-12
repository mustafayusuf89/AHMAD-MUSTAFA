import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  CheckSquare,
  Clock,
  Download,
  FileSpreadsheet,
  MapPin,
  Moon,
  Pencil,
  Search,
  Square,
  Trash2,
} from 'lucide-react';
import { TripFilter, UserPreferences, WorkTrip } from '../types/miles';
import {
  calculateWorkDuration,
  evaluateAllowanceEligibility,
  exportTripsToCsv,
  exportTripsToExcel,
  formatDateTimeMalay,
  formatDurationMalay,
  formatOutstationLegLabel,
  toLocalDateTimeInput,
} from '../utils/calculations';

interface TripListProps {
  trips: WorkTrip[];
  preferences: UserPreferences;
  isLoading: boolean;
  onToggleComplete: (
    trip: WorkTrip,
    patch: {
      isCompleted: boolean;
      endTime: string;
      isOvernight: boolean;
      durationMinutes: number;
      qualifiesDay: boolean;
      qualifiesMeal: boolean;
    }
  ) => Promise<void>;
  onEditTrip: (trip: WorkTrip) => void;
  onFocusMap: (trip: WorkTrip) => void;
  onDeleteTrip: (tripId: string) => Promise<void>;
}

function getNextMorningDateTime(startTimeStr: string, hour: number, minute = 0): string {
  const base = startTimeStr ? new Date(startTimeStr) : new Date();
  if (Number.isNaN(base.getTime())) return toLocalDateTimeInput();
  const next = new Date(base);
  next.setDate(next.getDate() + 1);
  next.setHours(hour, minute, 0, 0);
  return toLocalDateTimeInput(next);
}

function isFromEarlierDate(startTimeStr: string): boolean {
  if (!startTimeStr) return false;
  const start = new Date(startTimeStr);
  if (Number.isNaN(start.getTime())) return false;
  return start.toDateString() !== new Date().toDateString();
}

export function TripList({
  trips,
  preferences,
  isLoading,
  onToggleComplete,
  onEditTrip,
  onFocusMap,
  onDeleteTrip,
}: TripListProps) {
  const [filter, setFilter] = useState<TripFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [isExportingExcel, setIsExportingExcel] = useState(false);

  // Inline editor state for Masa Selesai (useful when user forgot to tick Selesai until the next day)
  const [editingEndTripId, setEditingEndTripId] = useState<string | null>(null);
  const [endTimeDraft, setEndTimeDraft] = useState('');

  const filteredTrips = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return trips.filter((t) => {
      if (filter === 'ongoing' && t.isCompleted) return false;
      if (filter === 'completed' && !t.isCompleted) return false;
      if (filter === 'overnight' && !t.isOvernight) return false;
      if (filter === 'outstation' && t.stationMode !== 'outstation') return false;
      if (filter === 'instation' && t.stationMode === 'outstation') return false;
      if (!q) return true;
      return (
        t.perkara.toLowerCase().includes(q) ||
        t.lokasiKerja.toLowerCase().includes(q) ||
        t.officeName.toLowerCase().includes(q) ||
        t.notes.toLowerCase().includes(q)
      );
    });
  }, [trips, filter, searchQuery]);

  const openEndTimeEditor = (trip: WorkTrip) => {
    setEditingEndTripId(trip.id);
    if (trip.endTime) {
      setEndTimeDraft(trip.endTime);
    } else if (isFromEarlierDate(trip.startTime)) {
      // Suggest next morning 06:00 if started on a previous day, else now
      setEndTimeDraft(getNextMorningDateTime(trip.startTime, 6, 0));
    } else {
      setEndTimeDraft(toLocalDateTimeInput());
    }
  };

  const saveEndTimeAndComplete = async (trip: WorkTrip, endTimeValue: string) => {
    if (!endTimeValue) return;
    setBusyId(trip.id);
    try {
      const { durationMinutes, isOvernight } = calculateWorkDuration(trip.startTime, endTimeValue);
      const allowance = evaluateAllowanceEligibility({
        baseDistanceKm: trip.baseDistanceKm,
        stationMode: trip.stationMode,
        durationMinutes,
        isOvernight,
        rules: preferences,
      });

      await onToggleComplete(trip, {
        isCompleted: true,
        endTime: endTimeValue,
        isOvernight,
        durationMinutes,
        qualifiesDay: allowance.qualifiesDay,
        qualifiesMeal: allowance.qualifiesMeal,
      });
      setEditingEndTripId(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickTickComplete = async (trip: WorkTrip) => {
    // If the user forgot to tick Selesai yesterday/last night (started on an earlier day),
    // open the inline Masa Selesai editor directly so they can enter the real finish time!
    if (!trip.isCompleted && isFromEarlierDate(trip.startTime)) {
      openEndTimeEditor(trip);
      return;
    }

    setBusyId(trip.id);
    try {
      const nextCompleted = !trip.isCompleted;
      const resolvedEndTime = nextCompleted
        ? trip.endTime || toLocalDateTimeInput()
        : trip.endTime;

      const { durationMinutes, isOvernight } =
        resolvedEndTime && trip.startTime
          ? calculateWorkDuration(trip.startTime, resolvedEndTime)
          : { durationMinutes: trip.durationMinutes, isOvernight: trip.isOvernight };

      const allowance = evaluateAllowanceEligibility({
        baseDistanceKm: trip.baseDistanceKm,
        stationMode: trip.stationMode,
        durationMinutes,
        isOvernight,
        rules: preferences,
      });

      await onToggleComplete(trip, {
        isCompleted: nextCompleted,
        endTime: resolvedEndTime,
        isOvernight,
        durationMinutes,
        qualifiesDay: allowance.qualifiesDay,
        qualifiesMeal: allowance.qualifiesMeal,
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleExportExcel = async () => {
    setIsExportingExcel(true);
    try {
      await exportTripsToExcel(filteredTrips, preferences);
    } finally {
      setIsExportingExcel(false);
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-slate-200 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Senarai Rekod Kerja &amp; Perjalanan</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tick kotak Selesai apabila kerja tamat, atau klik Edit Masa Selesai jika terlupa tick keesokannya.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleExportExcel()}
              disabled={filteredTrips.length === 0 || isExportingExcel}
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {isExportingExcel ? 'Menjana...' : 'Export Excel (.xlsx)'}
            </button>
            <button
              type="button"
              onClick={() => exportTripsToCsv(filteredTrips, preferences)}
              disabled={filteredTrips.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(
              [
                ['all', 'Semua'],
                ['ongoing', 'Belum Selesai'],
                ['completed', 'Selesai'],
                ['overnight', 'Sampai Pagi'],
                ['outstation', 'Outstation'],
                ['instation', 'In-Station'],
              ] as [TripFilter, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filter === key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 sm:max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari perkara, jalan atau hotel..."
              className="w-full min-h-[40px] pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="divide-y divide-slate-100">
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="p-4 sm:p-5 animate-pulse flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-slate-100 shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-4 bg-slate-100 rounded w-1/3" />
                <div className="h-3 bg-slate-100 rounded w-2/3" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredTrips.length === 0 ? (
        <div className="p-8 text-center">
          <p className="text-sm font-medium text-slate-700">Tiada rekod kerja ditemui</p>
          <p className="text-xs text-slate-500 mt-1">
            {trips.length === 0
              ? 'Gunakan borang di sebelah untuk stamp lokasi kerja dan simpan rekod pertama anda.'
              : 'Cuba tukar penapis atau kata kunci carian anda.'}
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-200">
          {filteredTrips.map((trip) => {
            const isBusy = busyId === trip.id;
            const isEditingEnd = editingEndTripId === trip.id;
            const claimRm =
              trip.totalDistanceKm * preferences.kmRate +
              (trip.qualifiesDay ? preferences.dayAllowanceRate : 0) +
              (trip.qualifiesMeal ? preferences.mealAllowanceRate : 0);

            const draftPreview = isEditingEnd
              ? calculateWorkDuration(trip.startTime, endTimeDraft)
              : null;
            const draftAllowance =
              isEditingEnd && draftPreview
                ? evaluateAllowanceEligibility({
                    baseDistanceKm: trip.baseDistanceKm,
                    stationMode: trip.stationMode,
                    durationMinutes: draftPreview.durationMinutes,
                    isOvernight: draftPreview.isOvernight,
                    rules: preferences,
                  })
                : null;

            const isOutstation = trip.stationMode === 'outstation';

            return (
              <li
                key={trip.id}
                className={`p-4 sm:p-5 transition-colors ${
                  !trip.isCompleted ? 'bg-amber-50/35 hover:bg-amber-50/60' : 'hover:bg-slate-50/70'
                }`}
              >
                <div className="flex items-start gap-3.5">
                  {/* Interactive Tick Selesai Checkbox */}
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleQuickTickComplete(trip)}
                    aria-label={trip.isCompleted ? 'Tandakan belum selesai' : 'Tick selesai'}
                    title={trip.isCompleted ? 'Sudah Selesai (klik untuk ubah)' : 'Klik untuk tick Selesai'}
                    className={`min-h-[44px] min-w-[44px] rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                      trip.isCompleted
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                        : 'bg-white border-amber-300 text-amber-700 hover:bg-amber-50'
                    }`}
                  >
                    {trip.isCompleted ? (
                      <CheckSquare className="w-5 h-5" />
                    ) : (
                      <Square className="w-5 h-5" />
                    )}
                  </button>

                  {/* Main Details */}
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <h3 className="text-sm sm:text-base font-semibold text-slate-900 truncate">
                        {trip.perkara}
                      </h3>
                      <div className="text-xs font-mono tabular-nums font-semibold text-slate-900">
                        {trip.totalDistanceKm.toFixed(1)} km
                        {preferences.kmRate > 0 || preferences.dayAllowanceRate > 0 || preferences.mealAllowanceRate > 0 ? (
                          <span className="text-slate-500 font-normal"> · RM {claimRm.toFixed(2)}</span>
                        ) : null}
                      </div>
                    </div>

                    {/* Lokasi Jalan + Titik Mula & Mod Tugas (Unboxed Metadata) */}
                    <div className="text-xs sm:text-sm text-slate-700 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-medium text-slate-900">{trip.lokasiKerja}</span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className={isOutstation ? 'font-semibold text-indigo-700' : 'text-slate-600 font-medium'}>
                        {isOutstation ? 'Outstation' : 'In-Station'}
                      </span>
                      {isOutstation && trip.outstationLeg && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="text-indigo-700">{formatOutstationLegLabel(trip.outstationLeg)}</span>
                        </>
                      )}
                      {trip.officeName && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="text-slate-500">
                            Dari {trip.originType === 'hotel' ? 'Hotel' : 'Pejabat'}: {trip.officeName}
                          </span>
                        </>
                      )}
                    </div>

                    {/* Masa Kerja, Status Selesai, Jarak (+1km/10km) & Kelayakan */}
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
                      {trip.isCompleted ? (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Selesai
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                          <Clock className="w-3.5 h-3.5" />
                          Belum Selesai (Aktif)
                        </span>
                      )}

                      {trip.isOvernight && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-medium text-indigo-700">
                            <Moon className="w-3.5 h-3.5" />
                            Kerja sampai pagi
                          </span>
                        </>
                      )}

                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatDateTimeMalay(trip.startTime)} →{' '}
                        {trip.endTime ? formatDateTimeMalay(trip.endTime) : 'Sedang bertugas'}
                      </span>

                      {trip.durationMinutes > 0 && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatDurationMalay(trip.durationMinutes)}
                          </span>
                        </>
                      )}
                    </div>

                    {isOutstation && (trip.travelStartTime || trip.travelEndTime) && (
                      <div className="text-xs text-indigo-800 font-mono tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-sans font-medium">Travel Outstation:</span>
                        <span>
                          Mula {trip.travelStartTime ? formatDateTimeMalay(trip.travelStartTime) : '—'}
                        </span>
                        <span className="text-indigo-300" aria-hidden="true">→</span>
                        <span>
                          Tutup {trip.travelEndTime ? formatDateTimeMalay(trip.travelEndTime) : 'Masih aktif'}
                        </span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
                      <span className="font-mono tabular-nums">
                        Asal {trip.travelDistanceKm.toFixed(1)} km + Tambahan {trip.bonusDistanceKm} km
                        {trip.isRoundTrip ? ' (Pergi & Balik)' : ' (Sehala)'}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className={trip.qualifiesDay ? 'font-medium text-emerald-700' : 'text-slate-400'}>
                        Day: {trip.qualifiesDay ? 'Layak' : 'Tidak'}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className={trip.qualifiesMeal ? 'font-medium text-emerald-700' : 'text-slate-400'}>
                        Meal: {trip.qualifiesMeal ? 'Layak' : 'Tidak'}
                      </span>
                    </div>

                    {trip.notes && <p className="text-xs text-slate-500 italic">{trip.notes}</p>}

                    {/* Inline Edit Masa Selesai Panel */}
                    {isEditingEnd && (
                      <div className="mt-2.5 p-3.5 bg-white border border-slate-200 rounded-lg space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900">
                            Tetapkan atau Edit Masa Selesai Sebenar
                          </span>
                          <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                            Mula: {formatDateTimeMalay(trip.startTime)}
                          </span>
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                          <input
                            type="datetime-local"
                            value={endTimeDraft}
                            onChange={(e) => setEndTimeDraft(e.target.value)}
                            aria-label="Masa Selesai"
                            className="flex-1 min-h-[40px] px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEndTimeDraft(getNextMorningDateTime(trip.startTime, 2, 0))}
                              className="px-2.5 py-1.5 text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md whitespace-nowrap"
                            >
                              +1h 02:00
                            </button>
                            <button
                              type="button"
                              onClick={() => setEndTimeDraft(getNextMorningDateTime(trip.startTime, 6, 0))}
                              className="px-2.5 py-1.5 text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md whitespace-nowrap"
                            >
                              +1h 06:00
                            </button>
                            <button
                              type="button"
                              onClick={() => setEndTimeDraft(toLocalDateTimeInput())}
                              className="px-2.5 py-1.5 text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md whitespace-nowrap"
                            >
                              Sekarang
                            </button>
                          </div>
                        </div>

                        {draftPreview && draftAllowance && (
                          <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                            <span className="font-mono tabular-nums font-medium text-slate-800">
                              Tempoh: {formatDurationMalay(draftPreview.durationMinutes)}
                            </span>
                            {draftPreview.isOvernight && (
                              <>
                                <span className="text-slate-300">·</span>
                                <span className="text-indigo-700 font-medium">Kerja sampai pagi</span>
                              </>
                            )}
                            <span className="text-slate-300">·</span>
                            <span>
                              Day: {draftAllowance.qualifiesDay ? 'Layak' : 'Tidak'} · Meal:{' '}
                              {draftAllowance.qualifiesMeal ? 'Layak' : 'Tidak'}
                            </span>
                          </div>
                        )}

                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingEndTripId(null)}
                            className="px-3 py-1.5 min-h-[36px] text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-300 rounded-md"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            disabled={isBusy || !endTimeDraft}
                            onClick={() => void saveEndTimeAndComplete(trip, endTimeDraft)}
                            className="px-3.5 py-1.5 min-h-[36px] text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-md"
                          >
                            {isBusy ? 'Menyimpan...' : 'Simpan Masa & Selesai'}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Actions */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          isEditingEnd ? setEditingEndTripId(null) : openEndTimeEditor(trip)
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-amber-800 hover:text-amber-950 px-2 py-1 rounded hover:bg-amber-100/70 transition-colors"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        Edit Masa Selesai
                      </button>
                      {trip.hasWorkCoords && (
                        <button
                          type="button"
                          onClick={() => onFocusMap(trip)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 px-2 py-1 rounded hover:bg-blue-50 transition-colors"
                        >
                          <MapPin className="w-3.5 h-3.5" />
                          Peta
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onEditTrip(trip)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 px-2 py-1 rounded hover:bg-slate-100 transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Sunting
                      </button>

                      {confirmDeleteId === trip.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              await onDeleteTrip(trip.id);
                              setConfirmDeleteId(null);
                            }}
                            className="text-xs font-semibold text-red-700 hover:underline px-2 py-1"
                          >
                            Sahkan Padam
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-xs text-slate-500 hover:text-slate-700 px-1.5 py-1"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(trip.id)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-red-700 px-2 py-1 rounded hover:bg-red-50 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Padam
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
