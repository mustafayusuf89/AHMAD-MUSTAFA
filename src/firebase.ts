import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import {
  BLUEPRINT_LIMITS,
  DEFAULT_PREFERENCES,
  OriginType,
  OutstationLeg,
  StationMode,
  UserPreferences,
  WorkTrip,
} from './types/miles';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

function clampString(value: string, maxLen: number): string {
  return String(value ?? '').trim().slice(0, maxLen);
}

function clampNum(value: number, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function normalizeStationMode(value: unknown): StationMode {
  return value === 'outstation' ? 'outstation' : 'instation';
}

function normalizeOutstationLeg(value: unknown): OutstationLeg {
  if (value === 'depart' || value === 'site' || value === 'return') return value;
  return '';
}

function normalizeOriginType(value: unknown): OriginType {
  return value === 'hotel' ? 'hotel' : 'office';
}

function assertValidId(id: string): void {
  if (!id || id.length > BLUEPRINT_LIMITS.MAX_ID_LENGTH || !BLUEPRINT_LIMITS.ID_PATTERN.test(id)) {
    throw new Error('ID dokumen tidak sah.');
  }
}

export async function loadUserPreferences(uid: string): Promise<UserPreferences> {
  assertValidId(uid);
  const prefPath = `users/${uid}/settings/default`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'settings', 'default'));
    if (!snap.exists()) {
      return { ownerId: uid, ...DEFAULT_PREFERENCES };
    }
    const d = snap.data();
    return {
      ownerId: uid,
      officeName: String(d.officeName ?? DEFAULT_PREFERENCES.officeName),
      officeStreet: String(d.officeStreet ?? ''),
      officeAddress: String(d.officeAddress ?? ''),
      hasOfficeCoords: Boolean(d.hasOfficeCoords),
      officeLat: Number(d.officeLat ?? DEFAULT_PREFERENCES.officeLat),
      officeLng: Number(d.officeLng ?? DEFAULT_PREFERENCES.officeLng),
      outstationActive: Boolean(d.outstationActive),
      outstationHotelName: String(d.outstationHotelName ?? ''),
      outstationHotelAddress: String(d.outstationHotelAddress ?? ''),
      hasOutstationHotelCoords: Boolean(d.hasOutstationHotelCoords),
      outstationHotelLat: Number(d.outstationHotelLat ?? 0),
      outstationHotelLng: Number(d.outstationHotelLng ?? 0),
      outstationTravelStart: String(d.outstationTravelStart ?? ''),
      outstationTravelEnd: String(d.outstationTravelEnd ?? ''),
      mealMinHours: Number(d.mealMinHours ?? DEFAULT_PREFERENCES.mealMinHours),
      dayMinHours: Number(d.dayMinHours ?? DEFAULT_PREFERENCES.dayMinHours),
      dayMinKm: Number(d.dayMinKm ?? DEFAULT_PREFERENCES.dayMinKm),
      dayAllowanceRate: Number(d.dayAllowanceRate ?? DEFAULT_PREFERENCES.dayAllowanceRate),
      mealAllowanceRate: Number(d.mealAllowanceRate ?? DEFAULT_PREFERENCES.mealAllowanceRate),
      kmRate: Number(d.kmRate ?? DEFAULT_PREFERENCES.kmRate),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, prefPath);
  }
}

export async function saveUserPreferences(uid: string, prefs: Omit<UserPreferences, 'ownerId'>): Promise<void> {
  assertValidId(uid);
  const prefPath = `users/${uid}/settings/default`;
  const ref = doc(db, 'users', uid, 'settings', 'default');

  const sanitized = {
    officeName: clampString(prefs.officeName, BLUEPRINT_LIMITS.MAX_OFFICE_NAME_LENGTH) || 'Pejabat Utama',
    officeStreet: clampString(prefs.officeStreet, BLUEPRINT_LIMITS.MAX_LOKASI_LENGTH),
    officeAddress: clampString(prefs.officeAddress, BLUEPRINT_LIMITS.MAX_ADDRESS_LENGTH),
    hasOfficeCoords: Boolean(prefs.hasOfficeCoords),
    officeLat: clampNum(prefs.officeLat, -90, 90),
    officeLng: clampNum(prefs.officeLng, -180, 180),
    outstationActive: Boolean(prefs.outstationActive),
    outstationHotelName: clampString(prefs.outstationHotelName, BLUEPRINT_LIMITS.MAX_HOTEL_NAME_LENGTH),
    outstationHotelAddress: clampString(prefs.outstationHotelAddress, BLUEPRINT_LIMITS.MAX_ADDRESS_LENGTH),
    hasOutstationHotelCoords: Boolean(prefs.hasOutstationHotelCoords),
    outstationHotelLat: clampNum(prefs.outstationHotelLat, -90, 90),
    outstationHotelLng: clampNum(prefs.outstationHotelLng, -180, 180),
    outstationTravelStart: clampString(prefs.outstationTravelStart, BLUEPRINT_LIMITS.MAX_TIME_LENGTH),
    outstationTravelEnd: clampString(prefs.outstationTravelEnd, BLUEPRINT_LIMITS.MAX_TIME_LENGTH),
    mealMinHours: clampNum(prefs.mealMinHours, 0, 24),
    dayMinHours: clampNum(prefs.dayMinHours, 0, 24),
    dayMinKm: clampNum(prefs.dayMinKm, 0, 5000),
    dayAllowanceRate: clampNum(prefs.dayAllowanceRate, 0, 10000),
    mealAllowanceRate: clampNum(prefs.mealAllowanceRate, 0, 10000),
    kmRate: clampNum(prefs.kmRate, 0, 100),
    updatedAt: serverTimestamp(),
  };

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, sanitized);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...sanitized,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, prefPath);
  }
}

export function subscribeUserTrips(
  uid: string,
  onData: (trips: WorkTrip[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  assertValidId(uid);
  const tripsPath = `users/${uid}/trips`;
  const q = query(
    collection(db, 'users', uid, 'trips'),
    where('ownerId', '==', uid),
    orderBy('startTime', 'desc'),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: WorkTrip[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          ownerId: String(d.ownerId ?? uid),
          stationMode: normalizeStationMode(d.stationMode),
          outstationLeg: normalizeOutstationLeg(d.outstationLeg),
          originType: normalizeOriginType(d.originType),
          travelStartTime: String(d.travelStartTime ?? ''),
          travelEndTime: String(d.travelEndTime ?? ''),
          perkara: String(d.perkara ?? ''),
          lokasiKerja: String(d.lokasiKerja ?? ''),
          fullAddress: String(d.fullAddress ?? ''),
          hasWorkCoords: Boolean(d.hasWorkCoords),
          workLat: Number(d.workLat ?? 0),
          workLng: Number(d.workLng ?? 0),
          officeName: String(d.officeName ?? ''),
          officeAddress: String(d.officeAddress ?? ''),
          startTime: String(d.startTime ?? ''),
          endTime: String(d.endTime ?? ''),
          isCompleted: Boolean(d.isCompleted),
          isOvernight: Boolean(d.isOvernight),
          baseDistanceKm: Number(d.baseDistanceKm ?? 0),
          isRoundTrip: Boolean(d.isRoundTrip),
          travelDistanceKm: Number(d.travelDistanceKm ?? 0),
          bonusDistanceKm: Number(d.bonusDistanceKm ?? 0),
          totalDistanceKm: Number(d.totalDistanceKm ?? 0),
          durationMinutes: Number(d.durationMinutes ?? 0),
          qualifiesDay: Boolean(d.qualifiesDay),
          qualifiesMeal: Boolean(d.qualifiesMeal),
          notes: String(d.notes ?? ''),
          createdAtMs: d.createdAt?.toMillis?.() ?? undefined,
        };
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, tripsPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createWorkTrip(
  uid: string,
  tripInput: Omit<WorkTrip, 'id' | 'ownerId' | 'createdAtMs'>
): Promise<string> {
  assertValidId(uid);
  const newDocRef = doc(collection(db, 'users', uid, 'trips'));
  assertValidId(newDocRef.id);
  const docPath = `users/${uid}/trips/${newDocRef.id}`;

  const payload = {
    ownerId: uid,
    stationMode: normalizeStationMode(tripInput.stationMode),
    outstationLeg: normalizeOutstationLeg(tripInput.outstationLeg),
    originType: normalizeOriginType(tripInput.originType),
    travelStartTime: clampString(tripInput.travelStartTime, BLUEPRINT_LIMITS.MAX_TIME_LENGTH),
    travelEndTime: clampString(tripInput.travelEndTime, BLUEPRINT_LIMITS.MAX_TIME_LENGTH),
    perkara: clampString(tripInput.perkara, BLUEPRINT_LIMITS.MAX_PERKARA_LENGTH) || 'Tugas Lapangan',
    lokasiKerja: clampString(tripInput.lokasiKerja, BLUEPRINT_LIMITS.MAX_LOKASI_LENGTH) || 'Lokasi Kerja',
    fullAddress: clampString(tripInput.fullAddress, BLUEPRINT_LIMITS.MAX_ADDRESS_LENGTH),
    hasWorkCoords: Boolean(tripInput.hasWorkCoords),
    workLat: clampNum(tripInput.workLat, -90, 90),
    workLng: clampNum(tripInput.workLng, -180, 180),
    officeName: clampString(tripInput.officeName, BLUEPRINT_LIMITS.MAX_OFFICE_NAME_LENGTH),
    officeAddress: clampString(tripInput.officeAddress, BLUEPRINT_LIMITS.MAX_ADDRESS_LENGTH),
    startTime: clampString(tripInput.startTime, BLUEPRINT_LIMITS.MAX_TIME_LENGTH),
    endTime: clampString(tripInput.endTime, BLUEPRINT_LIMITS.MAX_TIME_LENGTH),
    isCompleted: Boolean(tripInput.isCompleted),
    isOvernight: Boolean(tripInput.isOvernight),
    baseDistanceKm: clampNum(tripInput.baseDistanceKm, 0, 5000),
    isRoundTrip: Boolean(tripInput.isRoundTrip),
    travelDistanceKm: clampNum(tripInput.travelDistanceKm, 0, 10000),
    bonusDistanceKm: clampNum(tripInput.bonusDistanceKm, 0, 1000),
    totalDistanceKm: clampNum(tripInput.totalDistanceKm, 0, 11000),
    durationMinutes: clampNum(tripInput.durationMinutes, 0, 10080),
    qualifiesDay: Boolean(tripInput.qualifiesDay),
    qualifiesMeal: Boolean(tripInput.qualifiesMeal),
    notes: clampString(tripInput.notes, BLUEPRINT_LIMITS.MAX_NOTES_LENGTH),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(newDocRef, payload);
    return newDocRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function updateWorkTrip(
  uid: string,
  tripId: string,
  tripInput: Omit<WorkTrip, 'id' | 'ownerId' | 'createdAtMs'>
): Promise<void> {
  assertValidId(uid);
  assertValidId(tripId);
  const docPath = `users/${uid}/trips/${tripId}`;

  const payload = {
    stationMode: normalizeStationMode(tripInput.stationMode),
    outstationLeg: normalizeOutstationLeg(tripInput.outstationLeg),
    originType: normalizeOriginType(tripInput.originType),
    travelStartTime: clampString(tripInput.travelStartTime, BLUEPRINT_LIMITS.MAX_TIME_LENGTH),
    travelEndTime: clampString(tripInput.travelEndTime, BLUEPRINT_LIMITS.MAX_TIME_LENGTH),
    perkara: clampString(tripInput.perkara, BLUEPRINT_LIMITS.MAX_PERKARA_LENGTH) || 'Tugas Lapangan',
    lokasiKerja: clampString(tripInput.lokasiKerja, BLUEPRINT_LIMITS.MAX_LOKASI_LENGTH) || 'Lokasi Kerja',
    fullAddress: clampString(tripInput.fullAddress, BLUEPRINT_LIMITS.MAX_ADDRESS_LENGTH),
    hasWorkCoords: Boolean(tripInput.hasWorkCoords),
    workLat: clampNum(tripInput.workLat, -90, 90),
    workLng: clampNum(tripInput.workLng, -180, 180),
    officeName: clampString(tripInput.officeName, BLUEPRINT_LIMITS.MAX_OFFICE_NAME_LENGTH),
    officeAddress: clampString(tripInput.officeAddress, BLUEPRINT_LIMITS.MAX_ADDRESS_LENGTH),
    startTime: clampString(tripInput.startTime, BLUEPRINT_LIMITS.MAX_TIME_LENGTH),
    endTime: clampString(tripInput.endTime, BLUEPRINT_LIMITS.MAX_TIME_LENGTH),
    isCompleted: Boolean(tripInput.isCompleted),
    isOvernight: Boolean(tripInput.isOvernight),
    baseDistanceKm: clampNum(tripInput.baseDistanceKm, 0, 5000),
    isRoundTrip: Boolean(tripInput.isRoundTrip),
    travelDistanceKm: clampNum(tripInput.travelDistanceKm, 0, 10000),
    bonusDistanceKm: clampNum(tripInput.bonusDistanceKm, 0, 1000),
    totalDistanceKm: clampNum(tripInput.totalDistanceKm, 0, 11000),
    durationMinutes: clampNum(tripInput.durationMinutes, 0, 10080),
    qualifiesDay: Boolean(tripInput.qualifiesDay),
    qualifiesMeal: Boolean(tripInput.qualifiesMeal),
    notes: clampString(tripInput.notes, BLUEPRINT_LIMITS.MAX_NOTES_LENGTH),
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, 'users', uid, 'trips', tripId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function toggleTripCompletion(
  uid: string,
  tripId: string,
  patch: {
    isCompleted: boolean;
    endTime: string;
    isOvernight: boolean;
    durationMinutes: number;
    qualifiesDay: boolean;
    qualifiesMeal: boolean;
  }
): Promise<void> {
  assertValidId(uid);
  assertValidId(tripId);
  const docPath = `users/${uid}/trips/${tripId}`;

  try {
    await updateDoc(doc(db, 'users', uid, 'trips', tripId), {
      isCompleted: Boolean(patch.isCompleted),
      endTime: clampString(patch.endTime, BLUEPRINT_LIMITS.MAX_TIME_LENGTH),
      isOvernight: Boolean(patch.isOvernight),
      durationMinutes: clampNum(patch.durationMinutes, 0, 10080),
      qualifiesDay: Boolean(patch.qualifiesDay),
      qualifiesMeal: Boolean(patch.qualifiesMeal),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteWorkTrip(uid: string, tripId: string): Promise<void> {
  assertValidId(uid);
  assertValidId(tripId);
  const docPath = `users/${uid}/trips/${tripId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'trips', tripId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
