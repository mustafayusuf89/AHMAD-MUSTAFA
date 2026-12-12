import { useCallback, useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { MapPin, Search, X } from 'lucide-react';
import { extractStreetNameFromPlace, triggerQuotaExceededIfApplicable } from '../utils/mapsHelpers';

export interface SelectedPlaceResult {
  streetName: string;
  formattedAddress: string;
  lat: number;
  lng: number;
}

interface PlaceSearchInputProps {
  value: string;
  onChange: (value: string) => void;
  onPlaceSelected: (result: SelectedPlaceResult) => void;
  placeholder?: string;
  label?: string;
  id?: string;
  biasLatLng?: { lat: number; lng: number } | null;
}

const HAS_MAPS_KEY = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY);

export function PlaceSearchInput(props: PlaceSearchInputProps) {
  if (!HAS_MAPS_KEY) {
    return (
      <div>
        {props.label && (
          <label htmlFor={props.id} className="block text-sm font-medium text-slate-700 mb-1.5">
            {props.label}
          </label>
        )}
        <input
          id={props.id}
          type="text"
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
          placeholder={props.placeholder || 'Taip nama jalan atau lokasi...'}
          className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
        />
      </div>
    );
  }
  return <PlacesAutocompleteInput {...props} />;
}

function PlacesAutocompleteInput({
  value,
  onChange,
  onPlaceSelected,
  placeholder = 'Taip nama jalan atau lokasi...',
  label,
  id,
  biasLatLng,
}: PlaceSearchInputProps) {
  const placesLib = useMapsLibrary('places');
  const [isOpen, setIsOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const trimmed = value.trim();
  const biasKey = biasLatLng ? `${biasLatLng.lat.toFixed(3)},${biasLatLng.lng.toFixed(3)}` : '';

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    if (!placesLib || !isOpen) return;

    if (trimmed.length < 2) {
      lastFetchedKeyRef.current = null;
      setSuggestions([]);
      setErrorMsg(null);
      setIsLoading(false);
      return;
    }

    const requestKey = `${trimmed}::${biasKey}::${retryCount}`;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    let completed = false;

    const timerId = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedKeyRef.current = requestKey;

      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }

      const request: google.maps.places.AutocompleteRequest = {
        input: trimmed,
        includedRegionCodes: ['my'],
        language: 'ms',
        sessionToken: sessionTokenRef.current,
        ...(biasLatLng
          ? {
              locationBias: {
                center: biasLatLng,
                radius: 35000,
              },
            }
          : {}),
      };

      setIsLoading(true);
      setErrorMsg(null);

      AutocompleteSuggestion.fetchAutocompleteSuggestions(request)
        .then((res) => {
          if (cancelled) return;
          completed = true;
          setSuggestions(res.suggestions || []);
          setIsLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          completed = true;
          setSuggestions([]);
          setIsLoading(false);
          triggerQuotaExceededIfApplicable(err);
          setErrorMsg('Carian cadangan alamat tidak tersedia buat masa ini.');
        });
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      if (!completed && lastFetchedKeyRef.current === requestKey) {
        lastFetchedKeyRef.current = null;
      }
    };
  }, [placesLib, isOpen, trimmed, biasKey, biasLatLng, retryCount]);

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;

      const place = suggestion.placePrediction.toPlace();
      try {
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location', 'addressComponents'],
        });
        const loc = place.location;
        if (!loc) return;

        const { streetName, formattedAddress } = extractStreetNameFromPlace(place);
        onPlaceSelected({
          streetName,
          formattedAddress,
          lat: loc.lat(),
          lng: loc.lng(),
        });

        sessionTokenRef.current = null;
        lastFetchedKeyRef.current = null;
        setSuggestions([]);
        setIsOpen(false);
      } catch (err: unknown) {
        triggerQuotaExceededIfApplicable(err);
        setErrorMsg('Gagal mendapatkan butiran lokasi.');
      }
    },
    [placesLib, onPlaceSelected]
  );

  return (
    <div ref={containerRef} className="relative">
      {label && (
        <label htmlFor={id} className="block text-sm font-medium text-slate-700 mb-1.5">
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
        <input
          id={id}
          type="text"
          value={value}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setIsOpen(true);
          }}
          placeholder={placeholder}
          className="w-full min-h-[44px] pl-9 pr-9 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
        />
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              setSuggestions([]);
            }}
            aria-label="Kosongkan carian"
            className="absolute right-1 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-600 rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {isOpen && (isLoading || errorMsg || suggestions.length > 0) && (
        <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden">
          {isLoading && (
            <div className="px-3.5 py-2.5 text-xs text-slate-500">Mencari cadangan jalan...</div>
          )}
          {errorMsg && (
            <div className="px-3.5 py-2.5 text-xs text-amber-800 bg-amber-50 flex items-center justify-between gap-2">
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={() => {
                  lastFetchedKeyRef.current = null;
                  setRetryCount((c) => c + 1);
                }}
                className="font-medium underline shrink-0"
              >
                Cuba Lagi
              </button>
            </div>
          )}
          {suggestions.length > 0 && (
            <ul className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
              {suggestions.map((suggestion) => {
                const pred = suggestion.placePrediction;
                if (!pred) return null;
                return (
                  <li key={pred.placeId || pred.text.text}>
                    <button
                      type="button"
                      onClick={() => {
                        void handleSelectSuggestion(suggestion);
                      }}
                      className="w-full text-left px-3.5 py-2.5 min-h-[44px] hover:bg-slate-50 flex items-start gap-2.5 transition-colors"
                    >
                      <MapPin className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" />
                      <span className="text-sm text-slate-800 leading-snug">{pred.text.text}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
