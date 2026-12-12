import { OutstationLeg, StationMode, UserPreferences, WorkTrip } from '../types/miles';

export function round2(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

/**
 * Computes mileage breakdown with the rule:
 * "Tambahan 1km bagi setiap 10km" -> +1 km for every full 10 km traveled.
 */
export function calculateMileageBreakdown(baseOneWayKm: number, isRoundTrip: boolean) {
  const safeBase = Math.max(0, Math.min(5000, Number.isFinite(baseOneWayKm) ? baseOneWayKm : 0));
  const travelDistanceKm = round2(isRoundTrip ? safeBase * 2 : safeBase);
  const bonusDistanceKm = Math.floor(travelDistanceKm / 10);
  const totalDistanceKm = round2(travelDistanceKm + bonusDistanceKm);
  return {
    baseDistanceKm: round2(safeBase),
    travelDistanceKm,
    bonusDistanceKm,
    totalDistanceKm,
  };
}

export function toLocalDateTimeInput(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const mins = pad(date.getMinutes());
  return `${year}-${month}-${day}T${hours}:${mins}`;
}

export function calculateWorkDuration(
  startTimeStr: string,
  endTimeStr: string
): { durationMinutes: number; isOvernight: boolean } {
  if (!startTimeStr || !endTimeStr) {
    return { durationMinutes: 0, isOvernight: false };
  }
  const start = new Date(startTimeStr);
  const end = new Date(endTimeStr);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return { durationMinutes: 0, isOvernight: false };
  }

  let diffMs = end.getTime() - start.getTime();
  // Guard if user accidentally selected same date while ending early morning after midnight
  if (diffMs < 0 && end.getHours() < 12 && start.getHours() >= 12) {
    diffMs += 24 * 60 * 60 * 1000;
  }

  const durationMinutes = Math.max(0, Math.min(10080, Math.round(diffMs / 60000)));
  const startDay = start.toDateString();
  const endDay = end.toDateString();
  const crossedMidnight = startDay !== endDay || end.getTime() < start.getTime();
  const endedEarlyMorning = crossedMidnight && end.getHours() <= 9;
  const isOvernight = crossedMidnight || endedEarlyMorning;

  return { durationMinutes, isOvernight };
}

export function formatDurationMalay(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '0m';
  const hrs = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}j`;
  return `${hrs}j ${mins}m`;
}

export function formatDateTimeMalay(isoLocal: string): string {
  if (!isoLocal) return '—';
  const d = new Date(isoLocal);
  if (Number.isNaN(d.getTime())) return isoLocal;
  return d.toLocaleString('ms-MY', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatOutstationLegLabel(leg: OutstationLeg): string {
  if (leg === 'depart') return 'Hari 1: Bertolak';
  if (leg === 'site') return 'Di Lokasi: Hotel ↔ Site';
  if (leg === 'return') return 'Hari Akhir: Tutup Travel';
  return '—';
}

export function evaluateAllowanceEligibility(params: {
  baseDistanceKm: number;
  stationMode?: StationMode;
  durationMinutes?: number;
  isOvernight?: boolean;
  rules: Pick<UserPreferences, 'dayMinKm'>;
}): {
  qualifiesMeal: boolean;
  qualifiesDay: boolean;
  mealReason: string;
  dayReason: string;
} {
  if (params.stationMode === 'outstation') {
    return {
      qualifiesDay: true,
      qualifiesMeal: false,
      dayReason: 'Tugas Outstation',
      mealReason: 'Outstation (guna elaun Day)',
    };
  }

  const { dayMinKm } = params.rules;
  const oneWayKm = Number.isFinite(params.baseDistanceKm) ? Math.max(0, params.baseDistanceKm) : 0;
  const isOverLimit = oneWayKm > dayMinKm;

  const qualifiesDay = isOverLimit;
  const qualifiesMeal = !isOverLimit;

  const dayReason = isOverLimit
    ? `Site > ${dayMinKm} km (1 hala)`
    : `Site ≤ ${dayMinKm} km (1 hala)`;

  const mealReason = !isOverLimit
    ? `Site ≤ ${dayMinKm} km (Meal sahaja)`
    : `Layak Day (site > ${dayMinKm} km)`;

  return { qualifiesMeal, qualifiesDay, mealReason, dayReason };
}

export function haversineDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return round2(R * c);
}

export function exportTripsToCsv(trips: WorkTrip[], prefs: UserPreferences): void {
  const headers = [
    'Mod Tugas',
    'Fasa Outstation',
    'Titik Mula',
    'Perkara',
    'Lokasi Kerja (Nama Jalan)',
    'Alamat Penuh',
    'Nama Pejabat / Hotel Mula',
    'Masa Mula Kerja',
    'Masa Tamat Kerja',
    'Waktu Mula Travel (Outstation)',
    'Waktu Tutup Travel (Outstation)',
    'Status Selesai',
    'Kerja Sampai Pagi',
    'Tempoh (Minit)',
    'Jarak Sehala (km)',
    'Pergi Balik',
    'Jarak Perjalanan (km)',
    'Tambahan 1km/10km (km)',
    'Jumlah Jarak (km)',
    'Kelayakan Day',
    'Kelayakan Meal',
    'Anggaran Tuntutan (RM)',
    'Catatan',
  ];

  const escapeCsv = (value: string | number | boolean) => {
    const str = String(value ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = trips.map((t) => {
    const claimRm =
      t.totalDistanceKm * prefs.kmRate +
      (t.qualifiesDay ? prefs.dayAllowanceRate : 0) +
      (t.qualifiesMeal ? prefs.mealAllowanceRate : 0);

    return [
      t.stationMode === 'outstation' ? 'Outstation' : 'In-Station',
      t.stationMode === 'outstation' ? formatOutstationLegLabel(t.outstationLeg) : '—',
      t.originType === 'hotel' ? 'Hotel Penginapan' : 'Pejabat',
      t.perkara,
      t.lokasiKerja,
      t.fullAddress,
      t.officeName,
      t.startTime,
      t.endTime || 'Sedang bertugas',
      t.travelStartTime || '—',
      t.travelEndTime || '—',
      t.isCompleted ? 'Selesai' : 'Belum Selesai',
      t.isOvernight ? 'Ya' : 'Tidak',
      t.durationMinutes,
      t.baseDistanceKm,
      t.isRoundTrip ? 'Ya' : 'Tidak',
      t.travelDistanceKm,
      t.bonusDistanceKm,
      t.totalDistanceKm,
      t.qualifiesDay ? 'Layak' : 'Tidak',
      t.qualifiesMeal ? 'Layak' : 'Tidak',
      round2(claimRm).toFixed(2),
      t.notes,
    ]
      .map(escapeCsv)
      .join(',');
  });

  const csvContent = [headers.map(escapeCsv).join(','), ...rows].join('\n');
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `apps-miles-rekod-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function formatShortExcelDate(dateKey: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return dateKey;
  const [, yearStr, monthStr, dayStr] = match;
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthIdx = Number(monthStr) - 1;
  const mLabel = monthNames[monthIdx] || monthStr;
  return `${dayStr}-${mLabel}-${yearStr.slice(-2)}`;
}

function formatStopName(trip: WorkTrip, prefs: UserPreferences): string {
  const rawName = (trip.officeName || prefs.officeName || 'Pejabat').trim();
  if (trip.originType === 'hotel') {
    return /hotel/i.test(rawName) ? rawName : `HOTEL(${rawName})`;
  }
  return /pejabat/i.test(rawName) ? rawName : `PEJABAT(${rawName})`;
}

export async function exportTripsToExcel(trips: WorkTrip[], prefs: UserPreferences): Promise<void> {
  const xlsxModule = await import('xlsx-js-style');
  const XLSX = xlsxModule.default ?? xlsxModule;

  const detailRows = trips.map((t, index) => {
    const claimRm =
      t.totalDistanceKm * prefs.kmRate +
      (t.qualifiesDay ? prefs.dayAllowanceRate : 0) +
      (t.qualifiesMeal ? prefs.mealAllowanceRate : 0);

    return {
      'Bil.': index + 1,
      'Mod Tugas': t.stationMode === 'outstation' ? 'Outstation' : 'In-Station',
      'Fasa Outstation': t.stationMode === 'outstation' ? formatOutstationLegLabel(t.outstationLeg) : '-',
      'Titik Mula': t.originType === 'hotel' ? 'Hotel Penginapan' : 'Pejabat',
      'Nama Pejabat / Hotel Mula': t.officeName || prefs.officeName,
      Perkara: t.perkara,
      'Lokasi Kerja (Nama Jalan)': t.lokasiKerja,
      'Alamat Penuh': t.fullAddress || '-',
      'Masa Mula Kerja': t.startTime.replace('T', ' '),
      'Masa Tamat / Selesai': t.endTime ? t.endTime.replace('T', ' ') : 'Sedang bertugas',
      'Waktu Mula Travel': t.travelStartTime ? t.travelStartTime.replace('T', ' ') : '-',
      'Waktu Tutup Travel': t.travelEndTime ? t.travelEndTime.replace('T', ' ') : '-',
      'Status Selesai': t.isCompleted ? 'Selesai' : 'Belum Selesai',
      'Kerja Sampai Pagi': t.isOvernight ? 'Ya' : 'Tidak',
      'Tempoh Kerja': formatDurationMalay(t.durationMinutes),
      'Jarak Sehala (km)': t.baseDistanceKm,
      'Pergi & Balik': t.isRoundTrip ? 'Ya (x2)' : 'Sehala',
      'Jarak Perjalanan (km)': t.travelDistanceKm,
      'Tambahan 1km/10km (km)': t.bonusDistanceKm,
      'Jumlah Jarak (km)': t.totalDistanceKm,
      'Kelayakan Day': t.qualifiesDay ? 'Layak' : 'Tidak',
      'Kelayakan Meal': t.qualifiesMeal ? 'Layak' : 'Tidak',
      'Anggaran Tuntutan (RM)': round2(claimRm),
      Catatan: t.notes || '',
    };
  });

  const totalTravelKm = round2(trips.reduce((acc, t) => acc + t.travelDistanceKm, 0));
  const totalBonusKm = round2(trips.reduce((acc, t) => acc + t.bonusDistanceKm, 0));
  const totalClaimKm = round2(trips.reduce((acc, t) => acc + t.totalDistanceKm, 0));
  const totalDayCount = trips.filter((t) => t.qualifiesDay).length;
  const totalMealCount = trips.filter((t) => t.qualifiesMeal).length;
  const totalOutstationCount = trips.filter((t) => t.stationMode === 'outstation').length;
  const totalInStationCount = trips.filter((t) => t.stationMode !== 'outstation').length;
  const totalClaimRm = round2(
    trips.reduce(
      (acc, t) =>
        acc +
        t.totalDistanceKm * prefs.kmRate +
        (t.qualifiesDay ? prefs.dayAllowanceRate : 0) +
        (t.qualifiesMeal ? prefs.mealAllowanceRate : 0),
      0
    )
  );

  detailRows.push({
    'Bil.': '' as unknown as number,
    'Mod Tugas': `${totalInStationCount} In / ${totalOutstationCount} Out`,
    'Fasa Outstation': '',
    'Titik Mula': '',
    'Nama Pejabat / Hotel Mula': '',
    Perkara: 'JUMLAH KESELURUHAN',
    'Lokasi Kerja (Nama Jalan)': '',
    'Alamat Penuh': '',
    'Masa Mula Kerja': '',
    'Masa Tamat / Selesai': '',
    'Waktu Mula Travel': '',
    'Waktu Tutup Travel': '',
    'Status Selesai': `${trips.filter((t) => t.isCompleted).length}/${trips.length} Selesai`,
    'Kerja Sampai Pagi': `${trips.filter((t) => t.isOvernight).length} rekod`,
    'Tempoh Kerja': '',
    'Jarak Sehala (km)': '' as unknown as number,
    'Pergi & Balik': '',
    'Jarak Perjalanan (km)': totalTravelKm,
    'Tambahan 1km/10km (km)': totalBonusKm,
    'Jumlah Jarak (km)': totalClaimKm,
    'Kelayakan Day': `${totalDayCount} layak`,
    'Kelayakan Meal': `${totalMealCount} layak`,
    'Anggaran Tuntutan (RM)': totalClaimRm,
    Catatan: '',
  });

  const detailSheet = XLSX.utils.json_to_sheet(detailRows);
  detailSheet['!cols'] = [
    { wch: 6 },
    { wch: 15 },
    { wch: 22 },
    { wch: 16 },
    { wch: 24 },
    { wch: 26 },
    { wch: 26 },
    { wch: 36 },
    { wch: 18 },
    { wch: 20 },
    { wch: 18 },
    { wch: 18 },
    { wch: 15 },
    { wch: 18 },
    { wch: 14 },
    { wch: 16 },
    { wch: 14 },
    { wch: 20 },
    { wch: 22 },
    { wch: 18 },
    { wch: 15 },
    { wch: 15 },
    { wch: 22 },
    { wch: 28 },
  ];

  // Tab 3: Laporan Harian (Styled layout matching user reference)
  const groupedByDate = new Map<string, WorkTrip[]>();
  for (const trip of trips) {
    const dateKey = (trip.startTime || '').slice(0, 10) || 'Tanpa-Tarikh';
    const existing = groupedByDate.get(dateKey);
    if (existing) {
      existing.push(trip);
    } else {
      groupedByDate.set(dateKey, [trip]);
    }
  }

  const sortedDateKeys = Array.from(groupedByDate.keys()).sort((a, b) => a.localeCompare(b));
  const thinBorder = {
    top: { style: 'thin', color: { rgb: '000000' } },
    bottom: { style: 'thin', color: { rgb: '000000' } },
    left: { style: 'thin', color: { rgb: '000000' } },
    right: { style: 'thin', color: { rgb: '000000' } },
  };

  const orangeHeaderStyle = {
    fill: { patternType: 'solid', fgColor: { rgb: 'E26B0A' } },
    font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: '000000' } },
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
    border: thinBorder,
  };

  const kmHeaderStyle = {
    font: { name: 'Calibri', sz: 11, bold: false, color: { rgb: '000000' } },
    alignment: { horizontal: 'center', vertical: 'center' },
  };

  const dailyCellStyle = {
    font: { name: 'Calibri', sz: 10, color: { rgb: '000000' } },
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
    border: thinBorder,
  };

  const kmCellStyle = {
    font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: '000000' } },
    alignment: { horizontal: 'center', vertical: 'center' },
  };

  const dailyAoa: (string | number)[][] = [['Tarikh', 'Keterangan Kerja', 'Lokasi Detail', 'KM']];
  const dailyRowHeights: { hpt: number }[] = [{ hpt: 22 }];

  for (const dateKey of sortedDateKeys) {
    const dayTrips = [...(groupedByDate.get(dateKey) || [])].sort((a, b) =>
      (a.startTime || '').localeCompare(b.startTime || '')
    );

    const hasHotel = dayTrips.some((t) => t.originType === 'hotel');
    const hasOffice = dayTrips.some((t) => t.originType !== 'hotel');
    const locationTags: string[] = [];
    if (hasOffice) locationTags.push('Pejabat');
    if (hasHotel) locationTags.push('Hotel');

    const komenParts: string[] = [];
    const routeStops: string[] = [];
    let dayKmTotal = 0;

    for (const t of dayTrips) {
      dayKmTotal += t.totalDistanceKm;

      const cleanLokasi = t.lokasiKerja.trim();
      if (
        cleanLokasi &&
        !locationTags.some((tag) => tag.toLowerCase() === cleanLokasi.toLowerCase())
      ) {
        locationTags.push(cleanLokasi);
      }

      const travelInfo =
        t.stationMode === 'outstation' && (t.travelStartTime || t.travelEndTime)
          ? ` [Outstation${t.travelStartTime ? ` mula ${formatDateTimeMalay(t.travelStartTime)}` : ''}${
              t.travelEndTime ? `, tutup ${formatDateTimeMalay(t.travelEndTime)}` : ''
            }]`
          : '';
      const noteSuffix = t.notes ? ` (${t.notes})` : '';
      komenParts.push(`${t.perkara.trim()}${noteSuffix}${travelInfo}`);

      if (t.totalDistanceKm > 0 || t.baseDistanceKm > 0) {
        const origStop = formatStopName(t, prefs);
        const destStop = cleanLokasi || 'Lokasi Kerja';
        if (routeStops.length === 0 || routeStops[routeStops.length - 1].toLowerCase() !== origStop.toLowerCase()) {
          routeStops.push(origStop);
        }
        if (routeStops[routeStops.length - 1].toLowerCase() !== destStop.toLowerCase()) {
          routeStops.push(destStop);
        }
        if (t.isRoundTrip && routeStops[routeStops.length - 1].toLowerCase() !== origStop.toLowerCase()) {
          routeStops.push(origStop);
        }
      }
    }

    dayKmTotal = round2(dayKmTotal);
    const keteranganText = `Lokasi ${locationTags.join('/')} Komen:${komenParts.join('.')}`;
    const lokasiDetailText = dayKmTotal > 0 ? routeStops.join('-') : '';
    const kmValue: string | number =
      dayKmTotal > 0 ? (Number.isInteger(dayKmTotal) ? dayKmTotal : dayKmTotal) : '';

    dailyAoa.push([formatShortExcelDate(dateKey), keteranganText, lokasiDetailText, kmValue]);

    const estKeteranganLines = Math.ceil(keteranganText.length / 52);
    const estDetailLines = Math.ceil(lokasiDetailText.length / 44);
    const maxLines = Math.max(2, estKeteranganLines, estDetailLines);
    dailyRowHeights.push({ hpt: Math.max(54, maxLines * 15 + 20) });
  }

  const dailyReportSheet = XLSX.utils.aoa_to_sheet(dailyAoa);
  dailyReportSheet['!cols'] = [{ wch: 15 }, { wch: 58 }, { wch: 50 }, { wch: 14 }];
  dailyReportSheet['!rows'] = dailyRowHeights;

  for (let r = 0; r < dailyAoa.length; r++) {
    const rowNum = r + 1;
    const isHeader = r === 0;
    const colRefs = [`A${rowNum}`, `B${rowNum}`, `C${rowNum}`, `D${rowNum}`];
    colRefs.forEach((ref, cIdx) => {
      if (!dailyReportSheet[ref]) {
        dailyReportSheet[ref] = { t: 's', v: '' };
      }
      if (isHeader) {
        dailyReportSheet[ref].s = cIdx < 3 ? orangeHeaderStyle : kmHeaderStyle;
      } else {
        dailyReportSheet[ref].s = cIdx < 3 ? dailyCellStyle : kmCellStyle;
      }
    });
  }

  const summaryRows = [
    { Perkara: 'Pejabat Lalai', Nilai: `${prefs.officeName}${prefs.officeStreet ? ` (${prefs.officeStreet})` : ''}` },
    { Perkara: 'Hotel Outstation Terkini', Nilai: prefs.outstationHotelName || '-' },
    { Perkara: 'Jumlah Rekod', Nilai: trips.length },
    { Perkara: 'Rekod In-Station', Nilai: totalInStationCount },
    { Perkara: 'Rekod Outstation', Nilai: totalOutstationCount },
    { Perkara: 'Rekod Selesai', Nilai: trips.filter((t) => t.isCompleted).length },
    { Perkara: 'Rekod Belum Selesai', Nilai: trips.filter((t) => !t.isCompleted).length },
    { Perkara: 'Kerja Sampai Pagi', Nilai: trips.filter((t) => t.isOvernight).length },
    { Perkara: 'Jumlah Jarak Asal (km)', Nilai: totalTravelKm },
    { Perkara: 'Jumlah Tambahan 1km/10km (km)', Nilai: totalBonusKm },
    { Perkara: 'Jumlah Jarak Tuntutan (km)', Nilai: totalClaimKm },
    { Perkara: 'Bilangan Kelayakan Day', Nilai: totalDayCount },
    { Perkara: 'Bilangan Kelayakan Meal', Nilai: totalMealCount },
    { Perkara: 'Kadar Per km (RM)', Nilai: prefs.kmRate },
    { Perkara: 'Kadar Elaun Day (RM)', Nilai: prefs.dayAllowanceRate },
    { Perkara: 'Kadar Elaun Meal (RM)', Nilai: prefs.mealAllowanceRate },
    { Perkara: 'Anggaran Jumlah Tuntutan (RM)', Nilai: totalClaimRm },
  ];

  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  summarySheet['!cols'] = [{ wch: 34 }, { wch: 42 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, dailyReportSheet, 'Laporan Harian');
  XLSX.utils.book_append_sheet(wb, detailSheet, 'Rekod Apps Miles');
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Ringkasan Tuntutan');

  XLSX.writeFile(wb, `apps-miles-rekod-${new Date().toISOString().slice(0, 10)}.xlsx`);
}
