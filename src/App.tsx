import { useCallback, useEffect, useMemo, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  CheckSquare,
  Clock,
  Compass,
  FlaskConical,
  LogIn,
  LogOut,
  MapPin,
  Moon,
  RotateCcw,
  Route as RouteIcon,
} from 'lucide-react';
import { OfficeSettingsModal } from './components/OfficeSettingsModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RouteMapPanel } from './components/RouteMapPanel';
import { TripForm } from './components/TripForm';
import { TripList } from './components/TripList';
import { createInitialDemoTrips, DEMO_PREFERENCES } from './data/demoData';
import {
  auth,
  createWorkTrip,
  deleteWorkTrip,
  googleProvider,
  loadUserPreferences,
  saveUserPreferences,
  subscribeUserTrips,
  toggleTripCompletion,
  updateWorkTrip,
} from './firebase';
import { DEFAULT_PREFERENCES, LatLngPoint, OriginType, UserPreferences, WorkTrip } from './types/miles';
import { round2 } from './utils/calculations';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

function AppsMilesShell() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);

  const [preferences, setPreferences] = useState<UserPreferences>({
    ownerId: '',
    ...DEFAULT_PREFERENCES,
  });
  const [trips, setTrips] = useState<WorkTrip[]>([]);
  const [tripsLoading, setTripsLoading] = useState(false);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);

  const [isDemoMode, setIsDemoMode] = useState(false);
  const [demoPreferences, setDemoPreferences] = useState<UserPreferences>(DEMO_PREFERENCES);
  const [demoTrips, setDemoTrips] = useState<WorkTrip[]>(() => createInitialDemoTrips());

  const [editingTrip, setEditingTrip] = useState<WorkTrip | null>(null);
  const [isOfficeModalOpen, setIsOfficeModalOpen] = useState(false);

  const [activeOriginType, setActiveOriginType] = useState<OriginType>('office');
  const [activeWorkCoords, setActiveWorkCoords] = useState<LatLngPoint | null>(null);
  const [activeWorkLabel, setActiveWorkLabel] = useState('');
  const [activeWorkOngoing, setActiveWorkOngoing] = useState(true);
  const [computedRouteKm, setComputedRouteKm] = useState<number | null>(null);

  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [splashFading, setSplashFading] = useState(false);

  const dismissSplash = useCallback(() => {
    setSplashFading(true);
    window.setTimeout(() => {
      setShowSplash(false);
    }, 280);
  }, []);

  // Opening splash screen with maroon car icon, Miles, and Design by Empy
  useEffect(() => {
    const fadeTimer = window.setTimeout(() => {
      setSplashFading(true);
    }, 1800);
    const hideTimer = window.setTimeout(() => {
      setShowSplash(false);
    }, 2150);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(hideTimer);
    };
  }, []);

  // Listen for Tier 1 & Tier 2 Google Maps quota events
  useEffect(() => {
    const handleQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  // Auth Readiness Gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        setIsDemoMode(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Load preferences & subscribe to user's trips only when authenticated
  useEffect(() => {
    if (!authReady || !user) {
      setTrips([]);
      setPreferences({ ownerId: '', ...DEFAULT_PREFERENCES });
      return;
    }

    let cancelled = false;
    setTripsLoading(true);
    setFirestoreError(null);

    loadUserPreferences(user.uid)
      .then((loaded) => {
        if (!cancelled) {
          setPreferences(loaded);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setFirestoreError(err instanceof Error ? err.message : 'Gagal memuatkan tetapan pejabat.');
        }
      });

    const unsubTrips = subscribeUserTrips(
      user.uid,
      (items) => {
        if (!cancelled) {
          setTrips(items);
          setTripsLoading(false);
        }
      },
      (err) => {
        if (!cancelled) {
          setTripsLoading(false);
          setFirestoreError(err.message);
        }
      }
    );

    return () => {
      cancelled = true;
      unsubTrips();
    };
  }, [authReady, user]);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Log masuk Google dibatalkan atau gagal.'
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setTrips([]);
    setPreferences({ ownerId: '', ...DEFAULT_PREFERENCES });
    setEditingTrip(null);
    setActiveWorkCoords(null);
    setActiveWorkLabel('');
    setComputedRouteKm(null);
    setActiveOriginType('office');
    setFirestoreError(null);
  };

  const isActiveSession = Boolean(user) || isDemoMode;
  const activePreferences = user ? preferences : demoPreferences;
  const activeTrips = user ? trips : demoTrips;
  const activeTripsLoading = user ? tripsLoading : false;

  const handleEnterDemoMode = () => {
    setAuthError(null);
    setEditingTrip(null);
    setActiveWorkCoords(null);
    setActiveWorkLabel('');
    setComputedRouteKm(null);
    setActiveOriginType('office');
    setDemoPreferences(DEMO_PREFERENCES);
    setDemoTrips(createInitialDemoTrips());
    setIsDemoMode(true);
  };

  const handleExitDemoMode = () => {
    setIsDemoMode(false);
    setEditingTrip(null);
    setActiveWorkCoords(null);
    setActiveWorkLabel('');
    setComputedRouteKm(null);
    setActiveOriginType('office');
  };

  const handleResetDemoData = () => {
    setDemoPreferences(DEMO_PREFERENCES);
    setDemoTrips(createInitialDemoTrips());
    setEditingTrip(null);
    setActiveWorkCoords(null);
    setActiveWorkLabel('');
    setComputedRouteKm(null);
    setActiveOriginType('office');
  };

  const handleSavePreferences = async (nextPrefs: Omit<UserPreferences, 'ownerId'>) => {
    if (user) {
      await saveUserPreferences(user.uid, nextPrefs);
      setPreferences({ ownerId: user.uid, ...nextPrefs });
      return;
    }
    if (isDemoMode) {
      setDemoPreferences({ ownerId: 'demo-user', ...nextPrefs });
    }
  };

  const handleUpdateOutstationPrefs = useCallback(
    async (patch: {
      outstationActive?: boolean;
      outstationHotelName?: string;
      outstationHotelAddress?: string;
      hasOutstationHotelCoords?: boolean;
      outstationHotelLat?: number;
      outstationHotelLng?: number;
      outstationTravelStart?: string;
      outstationTravelEnd?: string;
    }) => {
      const base = user ? preferences : demoPreferences;
      const merged: Omit<UserPreferences, 'ownerId'> = {
        officeName: base.officeName,
        officeStreet: base.officeStreet,
        officeAddress: base.officeAddress,
        hasOfficeCoords: base.hasOfficeCoords,
        officeLat: base.officeLat,
        officeLng: base.officeLng,
        outstationActive: patch.outstationActive ?? base.outstationActive,
        outstationHotelName: patch.outstationHotelName ?? base.outstationHotelName,
        outstationHotelAddress: patch.outstationHotelAddress ?? base.outstationHotelAddress,
        hasOutstationHotelCoords:
          patch.hasOutstationHotelCoords ?? base.hasOutstationHotelCoords,
        outstationHotelLat: patch.outstationHotelLat ?? base.outstationHotelLat,
        outstationHotelLng: patch.outstationHotelLng ?? base.outstationHotelLng,
        outstationTravelStart: patch.outstationTravelStart ?? base.outstationTravelStart,
        outstationTravelEnd: patch.outstationTravelEnd ?? base.outstationTravelEnd,
        mealMinHours: base.mealMinHours,
        dayMinHours: base.dayMinHours,
        dayMinKm: base.dayMinKm,
        dayAllowanceRate: base.dayAllowanceRate,
        mealAllowanceRate: base.mealAllowanceRate,
        kmRate: base.kmRate,
      };
      if (user) {
        await saveUserPreferences(user.uid, merged);
        setPreferences({ ownerId: user.uid, ...merged });
      } else if (isDemoMode) {
        setDemoPreferences({ ownerId: 'demo-user', ...merged });
      }
    },
    [user, isDemoMode, preferences, demoPreferences]
  );

  const handleSubmitTrip = async (
    payload: Omit<WorkTrip, 'id' | 'ownerId' | 'createdAtMs'>,
    editingId?: string
  ) => {
    if (user) {
      if (editingId) {
        await updateWorkTrip(user.uid, editingId, payload);
      } else {
        await createWorkTrip(user.uid, payload);
      }
      return;
    }
    if (isDemoMode) {
      if (editingId) {
        setDemoTrips((prev) =>
          prev.map((t) => (t.id === editingId ? { ...t, ...payload } : t))
        );
      } else {
        const newDemoTrip: WorkTrip = {
          id: `demo-trip-${Date.now()}`,
          ownerId: 'demo-user',
          ...payload,
          createdAtMs: Date.now(),
        };
        setDemoTrips((prev) =>
          [newDemoTrip, ...prev].sort((a, b) => b.startTime.localeCompare(a.startTime))
        );
      }
    }
  };

  const handleToggleComplete = async (
    trip: WorkTrip,
    patch: {
      isCompleted: boolean;
      endTime: string;
      isOvernight: boolean;
      durationMinutes: number;
      qualifiesDay: boolean;
      qualifiesMeal: boolean;
    }
  ) => {
    if (user) {
      await toggleTripCompletion(user.uid, trip.id, patch);
      return;
    }
    if (isDemoMode) {
      setDemoTrips((prev) =>
        prev.map((t) => (t.id === trip.id ? { ...t, ...patch } : t))
      );
    }
  };

  const handleDeleteTrip = async (tripId: string) => {
    if (user) {
      await deleteWorkTrip(user.uid, tripId);
    } else if (isDemoMode) {
      setDemoTrips((prev) => prev.filter((t) => t.id !== tripId));
    }
    if (editingTrip?.id === tripId) {
      setEditingTrip(null);
    }
  };

  const handleWorkLocationChanged = useCallback(
    (coords: LatLngPoint | null, label: string, isOngoing: boolean) => {
      setActiveWorkCoords(coords);
      setActiveWorkLabel(label);
      setActiveWorkOngoing(isOngoing);
      if (!coords) {
        setComputedRouteKm(null);
      }
    },
    []
  );

  const handleOriginTypeChanged = useCallback((nextOrigin: OriginType) => {
    setActiveOriginType(nextOrigin);
  }, []);

  const handleRouteDistanceComputed = useCallback((distanceKm: number) => {
    setComputedRouteKm(distanceKm);
  }, []);

  const handleFocusMap = (trip: WorkTrip) => {
    if (!trip.hasWorkCoords) return;
    const tripOrigin: OriginType =
      trip.originType === 'hotel' && activePreferences.hasOutstationHotelCoords ? 'hotel' : 'office';
    setActiveOriginType(tripOrigin);
    setActiveWorkCoords({ lat: trip.workLat, lng: trip.workLng });
    setActiveWorkLabel(trip.lokasiKerja);
    setActiveWorkOngoing(!trip.isCompleted);
    document.getElementById('peta-laluan')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const summary = useMemo(() => {
    let totalKm = 0;
    let totalBonusKm = 0;
    let dayCount = 0;
    let mealCount = 0;
    let ongoingCount = 0;
    let totalClaimRm = 0;

    for (const t of activeTrips) {
      totalKm += t.totalDistanceKm;
      totalBonusKm += t.bonusDistanceKm;
      if (t.qualifiesDay) dayCount += 1;
      if (t.qualifiesMeal) mealCount += 1;
      if (!t.isCompleted) ongoingCount += 1;
      totalClaimRm +=
        t.totalDistanceKm * activePreferences.kmRate +
        (t.qualifiesDay ? activePreferences.dayAllowanceRate : 0) +
        (t.qualifiesMeal ? activePreferences.mealAllowanceRate : 0);
    }

    return {
      totalKm: round2(totalKm),
      totalBonusKm: round2(totalBonusKm),
      dayCount,
      mealCount,
      ongoingCount,
      totalClaimRm: round2(totalClaimRm),
    };
  }, [activeTrips, activePreferences]);

  const officeCoords = activePreferences.hasOfficeCoords
    ? { lat: activePreferences.officeLat, lng: activePreferences.officeLng }
    : null;
  const hotelCoords = activePreferences.hasOutstationHotelCoords
    ? { lat: activePreferences.outstationHotelLat, lng: activePreferences.outstationHotelLng }
    : null;

  const isHotelMapOrigin = activeOriginType === 'hotel' && Boolean(hotelCoords);
  const mapOriginCoords = isHotelMapOrigin ? hotelCoords : officeCoords;
  const mapOriginLabel = isHotelMapOrigin
    ? activePreferences.outstationHotelName || 'Hotel Penginapan'
    : `${activePreferences.officeName}${
        activePreferences.officeStreet ? ` · ${activePreferences.officeStreet}` : ''
      }`;
  const effectiveMapOriginType: OriginType = isHotelMapOrigin ? 'hotel' : 'office';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {showSplash && (
        <div
          onClick={dismissSplash}
          role="dialog"
          aria-modal="true"
          aria-label="Pembukaan Miles"
          className={`fixed inset-0 z-50 bg-[#FAF5F6] flex flex-col items-center justify-center p-6 cursor-pointer select-none transition-opacity duration-300 ${
            splashFading ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <div className="flex flex-col items-center text-center max-w-xs w-full">
            <div className="w-28 h-28 rounded-3xl bg-white border-2 border-[#800020]/20 shadow-lg flex items-center justify-center p-2 mb-5">
              <img
                src="/icon.svg"
                alt="Ikon Kereta Maroon Miles"
                className="w-full h-full object-contain"
              />
            </div>
            <h1 className="text-4xl font-bold tracking-tight text-[#580818] font-display">
              Miles
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 font-medium">
              Rekod Lokasi Kerja &amp; Tuntutan
            </p>
            <div className="mt-6 pt-4 border-t border-[#800020]/15 w-36">
              <p className="text-xs font-semibold tracking-wider uppercase text-[#800020]">
                Design by Empy
              </p>
            </div>
            <span className="mt-6 text-[11px] text-slate-400">
              Ketik mana-mana untuk teruskan
            </span>
          </div>
        </div>
      )}

      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="inline-flex items-center gap-2.5 text-xl font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0"
          >
            <img src="/icon.svg" alt="Ikon Miles" className="w-9 h-9 rounded-lg shrink-0" />
            <span>Miles</span>
          </a>

          {isActiveSession && (
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
              <a href="#borang-kerja" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
                Log Kerja
              </a>
              <a href="#peta-laluan" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
                Peta Laluan
              </a>
              <a href="#senarai-rekod" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
                Rekod Kerja
              </a>
              <button
                type="button"
                onClick={() => setIsOfficeModalOpen(true)}
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                Default Pejabat
              </button>
            </nav>
          )}

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            {user ? (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                Log Keluar
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                disabled={!authReady || isSigningIn}
                className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                Log Masuk
              </button>
            )}
          </div>
        </div>
      </header>

      <main id="top" className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {!authReady ? (
          <div className="py-20 text-center text-sm text-slate-500">Memuatkan Miles...</div>
        ) : !isActiveSession ? (
          <div className="max-w-3xl mx-auto py-8 sm:py-14">
            <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-10 space-y-6">
              <div className="space-y-3">
                <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight text-balance">
                  Rekod lokasi kerja, jarak perjalanan dan elaun dengan tepat.
                </h1>
                <p className="text-base text-slate-600 leading-relaxed max-w-2xl">
                  Direka untuk tugasan lapangan di Malaysia — stamp nama jalan GPS terus ke borang, kira jarak dari pejabat lalai bersama tambahan 1 km bagi setiap 10 km, dan bezakan kerja sampai pagi dengan tanda Selesai.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div className="flex items-start gap-3">
                  <MapPin className="w-5 h-5 text-blue-700 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold text-slate-900">Stamp Nama Jalan GPS</div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Isi nama jalan lokasi kerja secara automatik apabila anda menekan butang stamp.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <RouteIcon className="w-5 h-5 text-blue-700 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold text-slate-900">Tambahan +1 km / 10 km</div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Kiraan jarak perjalanan dari pejabat lalai disertakan bonus 1 km setiap 10 km.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Moon className="w-5 h-5 text-amber-700 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold text-slate-900">Tick Selesai Kerja Sampai Pagi</div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Syif lewat malam hingga pagi esok kekal berstatus aktif sehingga anda tick Selesai.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <CheckSquare className="w-5 h-5 text-emerald-700 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold text-slate-900">Kelayakan Day &amp; Meal</div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Penilaian automatik elaun harian dan makan berdasarkan tempoh kerja dan jarak.
                    </p>
                  </div>
                </div>
              </div>

              {authError && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                  {authError}
                </div>
              )}

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleGoogleSignIn()}
                  disabled={isSigningIn}
                  className="min-h-[48px] px-6 py-3 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2.5 transition-colors"
                >
                  <LogIn className="w-4 h-4" />
                  {isSigningIn ? 'Sedang log masuk...' : 'Log Masuk dengan Google'}
                </button>
                <button
                  type="button"
                  onClick={handleEnterDemoMode}
                  className="min-h-[48px] px-5 py-3 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-sm font-semibold rounded-lg inline-flex items-center gap-2 transition-colors"
                >
                  <FlaskConical className="w-4 h-4 text-indigo-700" />
                  Cuba Mod Demo (Untuk Ujian)
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {isDemoMode && !user && (
              <div className="bg-indigo-50 border border-indigo-200 text-indigo-950 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-2.5 text-xs sm:text-sm">
                  <FlaskConical className="w-4 h-4 text-indigo-700 shrink-0 mt-0.5 sm:mt-0" />
                  <div>
                    <span className="font-semibold">Mod Demo Aktif (Sesi Ujian)</span>
                    <span className="text-indigo-800">
                      {' '}
                      · Semua rekod contoh adalah sementara untuk ujian dan tidak menjejaskan data sebenar.
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleResetDemoData}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium text-indigo-900 bg-white border border-indigo-300 hover:bg-indigo-100 rounded-lg transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Contoh
                  </button>
                  <button
                    type="button"
                    onClick={handleExitDemoMode}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
                  >
                    Keluar Demo
                  </button>
                </div>
              </div>
            )}

            {firestoreError && (
              <div role="alert" className="bg-red-50 border border-red-200 text-red-800 rounded-xl px-4 py-3 text-xs sm:text-sm">
                Ralat simpanan data: {firestoreError}
              </div>
            )}

            {/* 4-Column KPI Strip */}
            <section aria-label="Ringkasan Tuntutan" className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs font-medium text-slate-500">Jumlah Jarak Tuntutan</div>
                <div className="text-xl sm:text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
                  {summary.totalKm.toFixed(1)} km
                </div>
                <div className="text-xs text-slate-500 font-mono tabular-nums mt-1">
                  Termasuk +{summary.totalBonusKm} km bonus
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs font-medium text-slate-500">Kelayakan Elaun Day</div>
                <div className="text-xl sm:text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
                  {summary.dayCount} <span className="text-sm font-normal text-slate-500">rekod</span>
                </div>
                <div className="text-xs text-emerald-700 font-mono tabular-nums mt-1">
                  RM {(summary.dayCount * activePreferences.dayAllowanceRate).toFixed(2)}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs font-medium text-slate-500">Kelayakan Elaun Meal</div>
                <div className="text-xl sm:text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
                  {summary.mealCount} <span className="text-sm font-normal text-slate-500">rekod</span>
                </div>
                <div className="text-xs text-emerald-700 font-mono tabular-nums mt-1">
                  RM {(summary.mealCount * activePreferences.mealAllowanceRate).toFixed(2)}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs font-medium text-slate-500">Kerja Belum Selesai</div>
                <div
                  className={`text-xl sm:text-2xl font-bold font-mono tabular-nums mt-1 flex items-center gap-2 ${
                    summary.ongoingCount > 0 ? 'text-amber-700' : 'text-slate-900'
                  }`}
                >
                  <span>{summary.ongoingCount}</span>
                  {summary.ongoingCount > 0 && <Clock className="w-5 h-5 text-amber-600" />}
                </div>
                <div className="text-xs text-slate-500 font-mono tabular-nums mt-1">
                  Anggaran: RM {summary.totalClaimRm.toFixed(2)}
                </div>
              </div>
            </section>

            {/* Main 2-Column Workspace */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div id="borang-kerja" className="lg:col-span-5">
                <TripForm
                  preferences={activePreferences}
                  editingTrip={editingTrip}
                  computedRouteKm={computedRouteKm}
                  onWorkLocationChanged={handleWorkLocationChanged}
                  onOriginTypeChanged={handleOriginTypeChanged}
                  onUpdateOutstationPrefs={handleUpdateOutstationPrefs}
                  onOpenOfficeSettings={() => setIsOfficeModalOpen(true)}
                  onSubmitTrip={handleSubmitTrip}
                  onCancelEdit={() => setEditingTrip(null)}
                />
              </div>

              <div className="lg:col-span-7 space-y-6">
                <div id="peta-laluan">
                  <RouteMapPanel
                    originCoords={mapOriginCoords}
                    originLabel={mapOriginLabel}
                    originType={effectiveMapOriginType}
                    workCoords={activeWorkCoords}
                    workLabel={activeWorkLabel}
                    isOngoing={activeWorkOngoing}
                    onRouteDistanceComputed={handleRouteDistanceComputed}
                    hasMapsKey={Boolean(MAPS_API_KEY)}
                  />
                </div>

                <div id="senarai-rekod">
                  <TripList
                    trips={activeTrips}
                    preferences={activePreferences}
                    isLoading={activeTripsLoading}
                    onToggleComplete={handleToggleComplete}
                    onEditTrip={(trip) => {
                      setEditingTrip(trip);
                      document.getElementById('borang-kerja')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    onFocusMap={handleFocusMap}
                    onDeleteTrip={handleDeleteTrip}
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <Compass className="w-3.5 h-3.5 text-[#800020]" />
            <span>Miles · Penjejak Lokasi Kerja &amp; Tuntutan Perjalanan · Design by Empy</span>
          </div>
          {user ? (
            <span>Log masuk sebagai {user.email}</span>
          ) : isDemoMode ? (
            <span>Sesi Mod Demo (Ujian)</span>
          ) : null}
        </div>
      </footer>

      <OfficeSettingsModal
        isOpen={isOfficeModalOpen}
        preferences={activePreferences}
        onClose={() => setIsOfficeModalOpen(false)}
        onSave={handleSavePreferences}
      />
      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  if (!MAPS_API_KEY) {
    return <AppsMilesShell />;
  }

  return (
    <APIProvider
      apiKey={MAPS_API_KEY}
      libraries={['places', 'routes']}
      language="ms"
      region="MY"
    >
      <AppsMilesShell />
    </APIProvider>
  );
}
