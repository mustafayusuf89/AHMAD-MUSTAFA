import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const ATTRIBUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';

interface AddressComponentV4 {
  longText?: string;
  shortText?: string;
  types?: string[];
}

interface GeocodeResultV4 {
  placeId?: string;
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  addressComponents?: AddressComponentV4[];
  types?: string[];
}

interface AddressComponentLegacy {
  long_name?: string;
  short_name?: string;
  types?: string[];
}

interface GeocodeResultLegacy {
  place_id?: string;
  formatted_address?: string;
  geometry?: { location?: { lat?: number; lng?: number } };
  address_components?: AddressComponentLegacy[];
  types?: string[];
}

function getMapsApiKey(): string {
  return process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';
}

function extractStreetFromV4(result: GeocodeResultV4): { streetName: string; areaName: string } {
  const comps = result.addressComponents || [];
  const route = comps.find((c) => c.types?.includes('route'))?.longText;
  const streetNumber = comps.find((c) => c.types?.includes('street_number'))?.longText;
  const sublocality =
    comps.find((c) => c.types?.includes('sublocality_level_1') || c.types?.includes('sublocality'))?.longText || '';
  const locality = comps.find((c) => c.types?.includes('locality'))?.longText || '';
  const premise = comps.find((c) => c.types?.includes('premise') || c.types?.includes('neighborhood'))?.longText || '';

  const fallbackFirstPart = (result.formattedAddress || '').split(',')[0]?.trim() || '';
  const streetName = route
    ? streetNumber
      ? `${streetNumber}, ${route}`
      : route
    : premise || sublocality || fallbackFirstPart;

  const areaName = [sublocality, locality].filter(Boolean).join(', ');
  return { streetName, areaName };
}

function extractStreetFromLegacy(result: GeocodeResultLegacy): { streetName: string; areaName: string } {
  const comps = result.address_components || [];
  const route = comps.find((c) => c.types?.includes('route'))?.long_name;
  const streetNumber = comps.find((c) => c.types?.includes('street_number'))?.long_name;
  const sublocality =
    comps.find((c) => c.types?.includes('sublocality_level_1') || c.types?.includes('sublocality'))?.long_name || '';
  const locality = comps.find((c) => c.types?.includes('locality'))?.long_name || '';
  const premise = comps.find((c) => c.types?.includes('premise') || c.types?.includes('neighborhood'))?.long_name || '';

  const fallbackFirstPart = (result.formatted_address || '').split(',')[0]?.trim() || '';
  const streetName = route
    ? streetNumber
      ? `${streetNumber}, ${route}`
      : route
    : premise || sublocality || fallbackFirstPart;

  const areaName = [sublocality, locality].filter(Boolean).join(', ');
  return { streetName, areaName };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Server-side proxy for Google Maps Geocoding API (avoids browser CORS trap)
  app.get('/api/geocode/reverse', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);

    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      res.status(400).json({ error: 'Koordinat latitud/longitud tidak sah.' });
      return;
    }

    const apiKey = getMapsApiKey();
    if (!apiKey) {
      res.status(503).json({ error: 'Kunci API Google Maps belum dikonfigurasi.' });
      return;
    }

    const referer = typeof req.headers.referer === 'string' ? req.headers.referer : undefined;
    const baseHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': 'results.placeId,results.formattedAddress,results.addressComponents,results.types',
      'X-Goog-Maps-Solution-ID': ATTRIBUTION_ID,
    };
    if (referer) {
      baseHeaders['Referer'] = referer;
    }

    try {
      const v4Url = new URL('https://geocode.googleapis.com/v4/geocode/location');
      v4Url.searchParams.set('location.latitude', String(lat));
      v4Url.searchParams.set('location.longitude', String(lng));
      v4Url.searchParams.set('languageCode', 'ms');

      const v4Resp = await fetch(v4Url.toString(), { method: 'GET', headers: baseHeaders });
      if (v4Resp.status === 429) {
        res.status(429).json({ error: 'RESOURCE_EXHAUSTED', message: 'Had kuota Google Maps Geocoding dicapai.' });
        return;
      }

      if (v4Resp.ok) {
        const v4Data = (await v4Resp.json()) as { results?: GeocodeResultV4[]; error?: { status?: string } };
        if (v4Data.error?.status === 'RESOURCE_EXHAUSTED') {
          res.status(429).json({ error: 'RESOURCE_EXHAUSTED' });
          return;
        }
        const preferred =
          v4Data.results?.find((r) => r.addressComponents?.some((c) => c.types?.includes('route'))) ||
          v4Data.results?.[0];
        if (preferred) {
          const { streetName, areaName } = extractStreetFromV4(preferred);
          res.json({
            streetName,
            areaName,
            formattedAddress: preferred.formattedAddress || streetName,
            placeId: preferred.placeId || '',
            source: 'google-v4',
          });
          return;
        }
      }

      // Fallback to Geocoding JSON endpoint if v4 isn't active on the key
      const legacyHeaders: Record<string, string> = {};
      if (referer) legacyHeaders['Referer'] = referer;
      const legacyUrl = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      legacyUrl.searchParams.set('latlng', `${lat},${lng}`);
      legacyUrl.searchParams.set('language', 'ms');
      legacyUrl.searchParams.set('key', apiKey);

      const legacyResp = await fetch(legacyUrl.toString(), { headers: legacyHeaders });
      if (legacyResp.status === 429) {
        res.status(429).json({ error: 'RESOURCE_EXHAUSTED' });
        return;
      }

      const legacyData = (await legacyResp.json()) as {
        status?: string;
        results?: GeocodeResultLegacy[];
        error_message?: string;
      };

      if (legacyData.status === 'OVER_QUERY_LIMIT') {
        res.status(429).json({ error: 'RESOURCE_EXHAUSTED', message: legacyData.error_message });
        return;
      }

      const preferredLegacy =
        legacyData.results?.find((r) => r.address_components?.some((c) => c.types?.includes('route'))) ||
        legacyData.results?.[0];

      if (preferredLegacy) {
        const { streetName, areaName } = extractStreetFromLegacy(preferredLegacy);
        res.json({
          streetName,
          areaName,
          formattedAddress: preferredLegacy.formatted_address || streetName,
          placeId: preferredLegacy.place_id || '',
          source: 'google-geocode',
        });
        return;
      }

      res.status(404).json({
        error: 'NOT_FOUND',
        message: legacyData.error_message || 'Tiada nama jalan ditemui untuk koordinat ini.',
      });
    } catch (error) {
      console.error('Reverse geocode error:', error);
      res.status(502).json({ error: 'Gagal menghubungi perkhidmatan lokasi.' });
    }
  });

  app.get('/api/geocode/forward', async (req, res) => {
    const address = typeof req.query.address === 'string' ? req.query.address.trim() : '';
    if (!address || address.length > 300) {
      res.status(400).json({ error: 'Alamat carian tidak sah.' });
      return;
    }

    const apiKey = getMapsApiKey();
    if (!apiKey) {
      res.status(503).json({ error: 'Kunci API Google Maps belum dikonfigurasi.' });
      return;
    }

    const referer = typeof req.headers.referer === 'string' ? req.headers.referer : undefined;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': 'results.placeId,results.location,results.formattedAddress,results.addressComponents',
      'X-Goog-Maps-Solution-ID': ATTRIBUTION_ID,
    };
    if (referer) headers['Referer'] = referer;

    try {
      const v4Url = new URL(`https://geocode.googleapis.com/v4/geocode/address/${encodeURIComponent(address)}`);
      v4Url.searchParams.set('languageCode', 'ms');
      v4Url.searchParams.set('regionCode', 'my');

      const v4Resp = await fetch(v4Url.toString(), { method: 'GET', headers });
      if (v4Resp.status === 429) {
        res.status(429).json({ error: 'RESOURCE_EXHAUSTED' });
        return;
      }

      if (v4Resp.ok) {
        const data = (await v4Resp.json()) as { results?: GeocodeResultV4[] };
        const first = data.results?.[0];
        if (first && first.location?.latitude !== undefined && first.location?.longitude !== undefined) {
          const { streetName, areaName } = extractStreetFromV4(first);
          res.json({
            lat: first.location.latitude,
            lng: first.location.longitude,
            streetName,
            areaName,
            formattedAddress: first.formattedAddress || address,
            placeId: first.placeId || '',
          });
          return;
        }
      }

      const legacyHeaders: Record<string, string> = {};
      if (referer) legacyHeaders['Referer'] = referer;
      const legacyUrl = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      legacyUrl.searchParams.set('address', address);
      legacyUrl.searchParams.set('region', 'my');
      legacyUrl.searchParams.set('language', 'ms');
      legacyUrl.searchParams.set('key', apiKey);

      const legacyResp = await fetch(legacyUrl.toString(), { headers: legacyHeaders });
      if (legacyResp.status === 429) {
        res.status(429).json({ error: 'RESOURCE_EXHAUSTED' });
        return;
      }

      const legacyData = (await legacyResp.json()) as {
        status?: string;
        results?: GeocodeResultLegacy[];
        error_message?: string;
      };
      if (legacyData.status === 'OVER_QUERY_LIMIT') {
        res.status(429).json({ error: 'RESOURCE_EXHAUSTED' });
        return;
      }

      const firstLegacy = legacyData.results?.[0];
      if (
        firstLegacy &&
        firstLegacy.geometry?.location?.lat !== undefined &&
        firstLegacy.geometry?.location?.lng !== undefined
      ) {
        const { streetName, areaName } = extractStreetFromLegacy(firstLegacy);
        res.json({
          lat: firstLegacy.geometry.location.lat,
          lng: firstLegacy.geometry.location.lng,
          streetName,
          areaName,
          formattedAddress: firstLegacy.formatted_address || address,
          placeId: firstLegacy.place_id || '',
        });
        return;
      }

      res.status(404).json({ error: 'NOT_FOUND', message: 'Lokasi tidak ditemui.' });
    } catch (error) {
      console.error('Forward geocode error:', error);
      res.status(502).json({ error: 'Gagal mencari lokasi.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Apps Miles server running on port ${PORT}`);
  });
}

void startServer();
