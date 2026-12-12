export interface GeocodeResult {
  streetName: string;
  areaName: string;
  formattedAddress: string;
  placeId?: string;
}

export function triggerQuotaExceededIfApplicable(errOrMessage: unknown): boolean {
  const text = errOrMessage instanceof Error ? errOrMessage.message : String(errOrMessage ?? '');
  if (
    text.includes('RESOURCE_EXHAUSTED') ||
    text.includes('OVER_QUERY_LIMIT') ||
    text.includes('429') ||
    text.includes('OverQuotaMapError') ||
    text.includes('QuotaExceededError')
  ) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    return true;
  }
  return false;
}

export async function reverseGeocodeStreet(lat: number, lng: number): Promise<GeocodeResult> {
  const resp = await fetch(
    `/api/geocode/reverse?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`
  );

  if (resp.status === 429) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    throw new Error('Had kuota Google Maps dicapai.');
  }

  const data = (await resp.json().catch(() => ({}))) as {
    streetName?: string;
    areaName?: string;
    formattedAddress?: string;
    placeId?: string;
    error?: string;
    message?: string;
  };

  if (data.error === 'RESOURCE_EXHAUSTED') {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    throw new Error('Had kuota Google Maps dicapai.');
  }

  if (!resp.ok || !data.streetName) {
    throw new Error(data.message || 'Nama jalan tidak dapat dikesan daripada GPS.');
  }

  return {
    streetName: data.streetName,
    areaName: data.areaName || '',
    formattedAddress: data.formattedAddress || data.streetName,
    placeId: data.placeId,
  };
}

export function extractStreetNameFromPlace(place: google.maps.places.Place): {
  streetName: string;
  formattedAddress: string;
} {
  const comps = place.addressComponents || [];
  const route = comps.find((c) => c.types?.includes('route'))?.longText;
  const streetNum = comps.find((c) => c.types?.includes('street_number'))?.longText;
  const formatted = place.formattedAddress || place.displayName || '';
  const firstSegment = formatted.split(',')[0]?.trim() || '';

  const streetName = route
    ? streetNum
      ? `${streetNum}, ${route}`
      : route
    : place.displayName || firstSegment;

  return {
    streetName: streetName || formatted,
    formattedAddress: formatted,
  };
}
