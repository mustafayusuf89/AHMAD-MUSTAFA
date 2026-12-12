export const BLUEPRINT_LIMITS = {
  MAX_ID_LENGTH: 128,
  MAX_OFFICE_NAME_LENGTH: 120,
  MAX_HOTEL_NAME_LENGTH: 160,
  MAX_PERKARA_LENGTH: 200,
  MAX_LOKASI_LENGTH: 200,
  MAX_ADDRESS_LENGTH: 400,
  MAX_TIME_LENGTH: 40,
  MAX_NOTES_LENGTH: 500,
  ID_PATTERN: /^[a-zA-Z0-9_\-]+$/,
} as const;

export type StationMode = 'instation' | 'outstation';
export type OutstationLeg = '' | 'depart' | 'site' | 'return';
export type OriginType = 'office' | 'hotel';

export interface UserPreferences {
  ownerId: string;
  officeName: string;
  officeStreet: string;
  officeAddress: string;
  hasOfficeCoords: boolean;
  officeLat: number;
  officeLng: number;
  outstationActive: boolean;
  outstationHotelName: string;
  outstationHotelAddress: string;
  hasOutstationHotelCoords: boolean;
  outstationHotelLat: number;
  outstationHotelLng: number;
  outstationTravelStart: string;
  outstationTravelEnd: string;
  mealMinHours: number;
  dayMinHours: number;
  dayMinKm: number;
  dayAllowanceRate: number;
  mealAllowanceRate: number;
  kmRate: number;
}

export interface WorkTrip {
  id: string;
  ownerId: string;
  stationMode: StationMode;
  outstationLeg: OutstationLeg;
  originType: OriginType;
  travelStartTime: string;
  travelEndTime: string;
  perkara: string;
  lokasiKerja: string;
  fullAddress: string;
  hasWorkCoords: boolean;
  workLat: number;
  workLng: number;
  officeName: string;
  officeAddress: string;
  startTime: string;
  endTime: string;
  isCompleted: boolean;
  isOvernight: boolean;
  baseDistanceKm: number;
  isRoundTrip: boolean;
  travelDistanceKm: number;
  bonusDistanceKm: number;
  totalDistanceKm: number;
  durationMinutes: number;
  qualifiesDay: boolean;
  qualifiesMeal: boolean;
  notes: string;
  createdAtMs?: number;
}

export type TripFilter = 'all' | 'ongoing' | 'completed' | 'overnight' | 'outstation' | 'instation';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export const DEFAULT_PREFERENCES: Omit<UserPreferences, 'ownerId'> = {
  officeName: 'Pejabat Utama',
  officeStreet: '',
  officeAddress: '',
  hasOfficeCoords: false,
  officeLat: 3.139,
  officeLng: 101.6869,
  outstationActive: false,
  outstationHotelName: '',
  outstationHotelAddress: '',
  hasOutstationHotelCoords: false,
  outstationHotelLat: 0,
  outstationHotelLng: 0,
  outstationTravelStart: '',
  outstationTravelEnd: '',
  mealMinHours: 4,
  dayMinHours: 8,
  dayMinKm: 25,
  dayAllowanceRate: 50,
  mealAllowanceRate: 25,
  kmRate: 0.8,
};
