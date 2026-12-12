import { useEffect, useState, type FormEvent } from 'react';
import { Building2, LocateFixed, Save, X } from 'lucide-react';
import { BLUEPRINT_LIMITS, UserPreferences } from '../types/miles';
import { reverseGeocodeStreet } from '../utils/mapsHelpers';
import { PlaceSearchInput, SelectedPlaceResult } from './PlaceSearchInput';

interface OfficeSettingsModalProps {
  isOpen: boolean;
  preferences: UserPreferences;
  onClose: () => void;
  onSave: (prefs: Omit<UserPreferences, 'ownerId'>) => Promise<void>;
}

export function OfficeSettingsModal({
  isOpen,
  preferences,
  onClose,
  onSave,
}: OfficeSettingsModalProps) {
  const [officeName, setOfficeName] = useState(preferences.officeName);
  const [officeStreet, setOfficeStreet] = useState(preferences.officeStreet);
  const [officeAddress, setOfficeAddress] = useState(preferences.officeAddress);
  const [hasOfficeCoords, setHasOfficeCoords] = useState(preferences.hasOfficeCoords);
  const [officeLat, setOfficeLat] = useState(preferences.officeLat);
  const [officeLng, setOfficeLng] = useState(preferences.officeLng);

  const [mealMinHours, setMealMinHours] = useState(String(preferences.mealMinHours));
  const [dayMinHours, setDayMinHours] = useState(String(preferences.dayMinHours));
  const [dayMinKm, setDayMinKm] = useState(String(preferences.dayMinKm));
  const [dayAllowanceRate, setDayAllowanceRate] = useState(String(preferences.dayAllowanceRate));
  const [mealAllowanceRate, setMealAllowanceRate] = useState(String(preferences.mealAllowanceRate));
  const [kmRate, setKmRate] = useState(String(preferences.kmRate));

  const [isStamping, setIsStamping] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setOfficeName(preferences.officeName);
      setOfficeStreet(preferences.officeStreet);
      setOfficeAddress(preferences.officeAddress);
      setHasOfficeCoords(preferences.hasOfficeCoords);
      setOfficeLat(preferences.officeLat);
      setOfficeLng(preferences.officeLng);
      setMealMinHours(String(preferences.mealMinHours));
      setDayMinHours(String(preferences.dayMinHours));
      setDayMinKm(String(preferences.dayMinKm));
      setDayAllowanceRate(String(preferences.dayAllowanceRate));
      setMealAllowanceRate(String(preferences.mealAllowanceRate));
      setKmRate(String(preferences.kmRate));
      setStatusMsg(null);
      setErrorMsg(null);
    }
  }, [isOpen, preferences]);

  if (!isOpen) return null;

  const handleStampOfficeGps = () => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!('geolocation' in navigator)) {
      setErrorMsg('Pelayar tidak menyokong GPS.');
      return;
    }

    setIsStamping(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setHasOfficeCoords(true);
        setOfficeLat(lat);
        setOfficeLng(lng);

        try {
          const geo = await reverseGeocodeStreet(lat, lng);
          setOfficeStreet(geo.streetName);
          setOfficeAddress(geo.formattedAddress);
          setStatusMsg(`Pejabat lalai di-stamp di ${geo.streetName}`);
        } catch (err) {
          setOfficeStreet((prev) => prev || `Pejabat (${lat.toFixed(5)}, ${lng.toFixed(5)})`);
          setErrorMsg(err instanceof Error ? err.message : 'Koordinat pejabat disimpan.');
        } finally {
          setIsStamping(false);
        }
      },
      () => {
        setIsStamping(false);
        setErrorMsg('Gagal mendapatkan lokasi GPS semasa.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handlePlaceSelect = (place: SelectedPlaceResult) => {
    setOfficeStreet(place.streetName);
    setOfficeAddress(place.formattedAddress);
    setHasOfficeCoords(true);
    setOfficeLat(place.lat);
    setOfficeLng(place.lng);
    setStatusMsg(`Alamat pejabat dipilih: ${place.streetName}`);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!officeName.trim()) {
      setErrorMsg('Sila masukkan nama pejabat lalai.');
      return;
    }

    setIsSaving(true);
    try {
      await onSave({
        officeName: officeName.trim().slice(0, BLUEPRINT_LIMITS.MAX_OFFICE_NAME_LENGTH),
        officeStreet: officeStreet.trim().slice(0, BLUEPRINT_LIMITS.MAX_LOKASI_LENGTH),
        officeAddress: (officeAddress || officeStreet).trim().slice(0, BLUEPRINT_LIMITS.MAX_ADDRESS_LENGTH),
        hasOfficeCoords,
        officeLat,
        officeLng,
        outstationActive: preferences.outstationActive,
        outstationHotelName: preferences.outstationHotelName,
        outstationHotelAddress: preferences.outstationHotelAddress,
        hasOutstationHotelCoords: preferences.hasOutstationHotelCoords,
        outstationHotelLat: preferences.outstationHotelLat,
        outstationHotelLng: preferences.outstationHotelLng,
        outstationTravelStart: preferences.outstationTravelStart,
        outstationTravelEnd: preferences.outstationTravelEnd,
        mealMinHours: Math.max(0, Math.min(24, Number(mealMinHours) || 0)),
        dayMinHours: Math.max(0, Math.min(24, Number(dayMinHours) || 0)),
        dayMinKm: Math.max(0, Math.min(5000, Number(dayMinKm) || 0)),
        dayAllowanceRate: Math.max(0, Math.min(10000, Number(dayAllowanceRate) || 0)),
        mealAllowanceRate: Math.max(0, Math.min(10000, Number(mealAllowanceRate) || 0)),
        kmRate: Math.max(0, Math.min(100, Number(kmRate) || 0)),
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan tetapan pejabat.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="office-settings-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2">
            <Building2 className="w-5 h-5 text-blue-700" />
            <h2 id="office-settings-title" className="text-base font-semibold text-slate-900">
              Tetapan Default Pejabat &amp; Kelayakan Elaun
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup tetapan"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="office-name" className="text-sm font-medium text-slate-700">
                Nama Pejabat Lalai
              </label>
              <button
                type="button"
                onClick={handleStampOfficeGps}
                disabled={isStamping}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium bg-blue-50 text-blue-800 hover:bg-blue-100 rounded-lg transition-colors"
              >
                <LocateFixed className="w-3.5 h-3.5" />
                {isStamping ? 'Mengesan...' : 'Stamp Lokasi Semasa'}
              </button>
            </div>
            <input
              id="office-name"
              type="text"
              maxLength={BLUEPRINT_LIMITS.MAX_OFFICE_NAME_LENGTH}
              value={officeName}
              onChange={(e) => setOfficeName(e.target.value)}
              placeholder="Contoh: Ibu Pejabat Kuala Lumpur"
              className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />

            <PlaceSearchInput
              id="office-street"
              label="Nama Jalan / Alamat Pejabat"
              value={officeStreet}
              onChange={(v) => setOfficeStreet(v)}
              onPlaceSelected={handlePlaceSelect}
              placeholder="Cari alamat pejabat lalai anda..."
            />

            {officeAddress && officeAddress !== officeStreet && (
              <p className="text-xs text-slate-500">Alamat penuh: {officeAddress}</p>
            )}
            {statusMsg && <p className="text-xs font-medium text-emerald-700">{statusMsg}</p>}
          </div>

          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Syarat Kelayakan Day &amp; Meal</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Jika jarak 1 hala ke site melebihi had ini, rekod layak Day; jika kurang atau sama, layak Meal sahaja.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="day-min-km" className="block text-xs font-medium text-slate-700 mb-1">
                  Had Jarak Site 1 Hala untuk Day (km)
                </label>
                <input
                  id="day-min-km"
                  type="number"
                  step="1"
                  min="0"
                  max="5000"
                  value={dayMinKm}
                  onChange={(e) => setDayMinKm(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex items-center text-xs text-slate-600">
                <span>
                  <strong className="text-slate-900">&gt; {dayMinKm || 25} km (1 hala):</strong> Day
                  <br />
                  <strong className="text-slate-900">≤ {dayMinKm || 25} km (1 hala):</strong> Meal sahaja
                </span>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-4 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Kadar Anggaran Tuntutan (RM)</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="rate-day" className="block text-xs text-slate-600 mb-1">
                  Elaun Day (RM)
                </label>
                <input
                  id="rate-day"
                  type="number"
                  step="1"
                  min="0"
                  value={dayAllowanceRate}
                  onChange={(e) => setDayAllowanceRate(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="rate-meal" className="block text-xs text-slate-600 mb-1">
                  Elaun Meal (RM)
                </label>
                <input
                  id="rate-meal"
                  type="number"
                  step="1"
                  min="0"
                  value={mealAllowanceRate}
                  onChange={(e) => setMealAllowanceRate(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="rate-km" className="block text-xs text-slate-600 mb-1">
                  Kadar / km (RM)
                </label>
                <input
                  id="rate-km"
                  type="number"
                  step="0.05"
                  min="0"
                  value={kmRate}
                  onChange={(e) => setKmRate(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg inline-flex items-center gap-2"
            >
              <Save className="w-4 h-4" />
              {isSaving ? 'Menyimpan...' : 'Simpan Tetapan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
