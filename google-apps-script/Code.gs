/**
 * Dinaya Garden City — Google Apps Script Terpadu (Menu Spreadsheet + Web App /exec)
 *
 * URL Web App Deployment:
 * https://script.google.com/macros/s/AKfycbxywHtl7vMsQgbMeq9AtINDT2v9Un35rDdwIww8YuacINas83secKg6CwLpxIQOEzvS/exec
 *
 * Cara pasang & deploy:
 * 1. Buka Google Spreadsheet Anda -> menu Ekstensi (Extensions) -> Apps Script.
 * 2. Hapus isi editor bawaan, lalu tempel (paste) seluruh kode ini dan Simpan (Ctrl+S).
 * 3. Untuk mengaktifkan endpoint Web App (/exec):
 *    Klik "Deploy" (Terapkan) -> "Kelola deployment" -> Edit deployment aktif (atau Deployment baru):
 *    - Jenis: Aplikasi web (Web app)
 *    - Jalankan sebagai (Execute as): Saya (Me)
 *    - Yang memiliki akses (Who has access): Siapa saja (Anyone)
 *    - Klik Deploy.
 * 4. Muat ulang Google Spreadsheet untuk memunculkan menu "Dinaya Garden City" di toolbar atas.
 */

var DINAYA_SPREADSHEET_ID = '1f2bId9QJxifrt0miJdxwsKUbxe3SFaG5ZM7xK9VePkQ';

var DINAYA_WEB_APP_URL =
  'https://script.google.com/macros/s/AKfycbxywHtl7vMsQgbMeq9AtINDT2v9Un35rDdwIww8YuacINas83secKg6CwLpxIQOEzvS/exec';

function getDinayaSpreadsheet_() {
  return (
    SpreadsheetApp.getActiveSpreadsheet() ||
    SpreadsheetApp.openById(DINAYA_SPREADSHEET_ID)
  );
}

var DINAYA_TABS = {
  RESIDENTS: 'Data_Warga',
  DUES: 'Iuran_Bulanan',
  KAS_MASUK: 'Kas_Masuk',
  KAS_KELUAR: 'Kas_Keluar',
  SETTINGS: 'Pengaturan',
  HISTORI: 'Histori_Perubahan',
  ADMIN_USERS: 'Akun_Pengurus',
  SUMMARY: 'Ringkasan_Kas',
};

var DINAYA_HEADERS = {
  Data_Warga: [
    'ID',
    'No',
    'Blok',
    'No_Rumah',
    'Nama_Konsumen',
    'No_HP',
    'Nama_Pasangan',
    'No_HP_Pasangan',
    'Bidang_Pekerjaan',
    'Status_Rumah',
    'Nama_Pengontrak',
    'Masa_Kontrak',
    'No_HP_Pengontrak',
    'Aktif',
  ],
  Iuran_Bulanan: [
    'ID',
    'ID_Warga',
    'Periode',
    'Nominal',
    'Tanggal_Bayar',
    'Metode',
    'Catatan',
    'Dicatat_Oleh',
    'ID_Transaksi',
    'Dibuat_Pada',
  ],
  Kas_Masuk: [
    'ID',
    'Tanggal',
    'Kategori',
    'Keterangan',
    'Sumber_Warga',
    'Nominal',
    'Metode',
    'ID_Warga',
    'Periode',
    'Dicatat_Oleh',
    'Dibuat_Pada',
  ],
  Kas_Keluar: [
    'ID',
    'Tanggal',
    'Kategori',
    'Keterangan',
    'Penerima_Vendor',
    'Nominal',
    'Metode',
    'Dicatat_Oleh',
    'Dibuat_Pada',
  ],
  Pengaturan: ['Kunci', 'Nilai'],
  Histori_Perubahan: [
    'ID',
    'Waktu',
    'Admin',
    'Entitas',
    'Aksi',
    'ID_Target',
    'Ringkasan',
    'Detail',
  ],
  Akun_Pengurus: [
    'Username',
    'Nama_Tampilan',
    'Hash_Password',
    'Salt',
    'Peran',
    'Dibuat_Pada',
    'Diperbarui_Pada',
  ],
};

var DEFAULT_SETTINGS = [
  ['communityName', 'Dinaya Garden City'],
  ['monthlyDuesAmount', 150000],
  ['treasurerName', 'Bendahara Paguyuban'],
  ['bankInfo', ''],
  [
    'kasMasukCategories',
    'Iuran Bulanan | Saldo Awal Kas | Sumbangan / Donasi | Dana Sosial | Sewa Fasilitas Umum | Lain-lain Masuk',
  ],
  [
    'kasKeluarCategories',
    'Keamanan & Satpam | Kebersihan & Sampah | Listrik Jalan & Pos | Pemeliharaan Taman & Fasum | Kegiatan Warga | Administrasi & ATK | Perbaikan Infrastruktur | Lain-lain Keluar',
  ],
];

var BILLING_START_PERIOD = '2026-12';

/* ==================== WEB APP ENDPOINTS (/exec) ==================== */

/**
 * Handler GET untuk Web App Deployment.
 * - ?action=ping  -> cek status deployment & info spreadsheet
 * - ?action=state -> baca data publik (nomor HP disamarkan)
 */
function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    var action = String(params.action || 'state').trim().toLowerCase();
    var ss = getDinayaSpreadsheet_();

    if (action === 'ping') {
      return jsonOutput_({
        ok: true,
        service: 'dinaya-garden-city-apps-script',
        webAppUrl: DINAYA_WEB_APP_URL,
        spreadsheetId: ss.getId(),
        spreadsheetUrl: ss.getUrl(),
        title: ss.getName(),
        currentPeriod: getCurrentPeriodJakarta_(),
      });
    }

    ensureCoreTabsExist_(ss, false);
    var snapshot = readFullStoreSnapshot_(ss, false);
    return jsonOutput_({
      ok: true,
      spreadsheetId: ss.getId(),
      spreadsheetUrl: ss.getUrl(),
      title: ss.getName(),
      syncedAt: new Date().toISOString(),
      data: snapshot,
    });
  } catch (err) {
    return jsonOutput_({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  }
}

/**
 * Handler POST untuk sinkronisasi dari aplikasi web Dinaya Garden City.
 * Mendukung action:
 * - pull_full       : ambil seluruh data termasuk No_HP & Akun_Pengurus (dipanggil server aplikasi)
 * - sync_all        : tulis semua tab (termasuk Akun_Pengurus) + perbarui Ringkasan_Kas
 * - sync_ledger     : tulis Iuran_Bulanan, Kas_Masuk, Kas_Keluar, Histori_Perubahan + perbarui Ringkasan_Kas
 * - sync_residents  : tulis Data_Warga, Histori_Perubahan + perbarui Ringkasan_Kas
 * - sync_settings   : tulis Pengaturan, Histori_Perubahan + perbarui Ringkasan_Kas
 * - sync_users      : tulis Akun_Pengurus & Histori_Perubahan
 * - refresh_summary : perbarui tab Ringkasan_Kas saja
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    var bodyText = (e && e.postData && e.postData.contents) || '{}';
    var req = JSON.parse(bodyText);
    var action = String(req.action || '').trim().toLowerCase();
    var payload = req.payload || {};
    var ss = getDinayaSpreadsheet_();

    ensureCoreTabsExist_(ss, false);

    if (action === 'pull_full') {
      var fullSnapshot = readFullStoreSnapshot_(ss, true);
      return jsonOutput_({
        ok: true,
        spreadsheetId: ss.getId(),
        spreadsheetUrl: ss.getUrl(),
        title: ss.getName(),
        syncedAt: new Date().toISOString(),
        data: fullSnapshot,
      });
    }

    if (action === 'sync_all') {
      if (Array.isArray(payload.residents) && payload.residents.length > 0) {
        writeResidentsTab_(ss, payload.residents);
      }
      if (Array.isArray(payload.duesPayments)) {
        writeDuesTab_(ss, payload.duesPayments);
      }
      if (Array.isArray(payload.transactions)) {
        writeKasMasukTab_(ss, payload.transactions);
        writeKasKeluarTab_(ss, payload.transactions);
      }
      if (payload.settings) {
        writeSettingsTab_(ss, payload.settings);
      }
      if (Array.isArray(payload.auditLogs)) {
        writeHistoriTab_(ss, payload.auditLogs);
      }
      if (Array.isArray(payload.adminUsers)) {
        writeAdminUsersTab_(ss, payload.adminUsers);
      }
      refreshSummaryTab();
      return jsonOutput_({
        ok: true,
        action: action,
        spreadsheetId: ss.getId(),
        spreadsheetUrl: ss.getUrl(),
        title: ss.getName(),
        syncedAt: new Date().toISOString(),
      });
    }

    if (action === 'sync_ledger') {
      if (Array.isArray(payload.duesPayments)) {
        writeDuesTab_(ss, payload.duesPayments);
      }
      if (Array.isArray(payload.transactions)) {
        writeKasMasukTab_(ss, payload.transactions);
        writeKasKeluarTab_(ss, payload.transactions);
      }
      if (Array.isArray(payload.auditLogs)) {
        writeHistoriTab_(ss, payload.auditLogs);
      }
      refreshSummaryTab();
      return jsonOutput_({
        ok: true,
        action: action,
        syncedAt: new Date().toISOString(),
      });
    }

    if (action === 'sync_residents') {
      if (Array.isArray(payload.residents)) {
        writeResidentsTab_(ss, payload.residents);
      }
      if (Array.isArray(payload.auditLogs)) {
        writeHistoriTab_(ss, payload.auditLogs);
      }
      refreshSummaryTab();
      return jsonOutput_({
        ok: true,
        action: action,
        syncedAt: new Date().toISOString(),
      });
    }

    if (action === 'sync_settings') {
      if (payload.settings) {
        writeSettingsTab_(ss, payload.settings);
      }
      if (Array.isArray(payload.auditLogs)) {
        writeHistoriTab_(ss, payload.auditLogs);
      }
      refreshSummaryTab();
      return jsonOutput_({
        ok: true,
        action: action,
        syncedAt: new Date().toISOString(),
      });
    }

    if (action === 'sync_users') {
      if (Array.isArray(payload.adminUsers)) {
        writeAdminUsersTab_(ss, payload.adminUsers);
      }
      if (Array.isArray(payload.auditLogs)) {
        writeHistoriTab_(ss, payload.auditLogs);
      }
      return jsonOutput_({
        ok: true,
        action: action,
        syncedAt: new Date().toISOString(),
      });
    }

    if (action === 'refresh_summary') {
      refreshSummaryTab();
      return jsonOutput_({
        ok: true,
        action: action,
        syncedAt: new Date().toISOString(),
      });
    }

    return jsonOutput_({
      ok: false,
      error: 'Action tidak dikenali: ' + action,
    });
  } catch (err) {
    return jsonOutput_({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  } finally {
    try {
      lock.releaseLock();
    } catch (_) {}
  }
}

/* ==================== MENU & OTOMATISASI SPREADSHEET ==================== */

/**
 * Menambahkan menu khusus di Google Sheets saat spreadsheet dibuka.
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Dinaya Garden City')
    .addItem('1. Siapkan / Rapikan Semua Tab & Header', 'setupDinayaSpreadsheet')
    .addItem('2. Perbarui Tab Ringkasan & Tunggakan', 'refreshSummaryTab')
    .addItem('3. Pasang Dropdown Validasi Data', 'setupDataValidation')
    .addToUi();
}

/**
 * Membuat seluruh tab wajib sesuai struktur aplikasi web, merapikan header,
 * mengisi Pengaturan default jika kosong, dan memasang validasi dropdown.
 */
function setupDinayaSpreadsheet() {
  var ss = getDinayaSpreadsheet_();
  ensureCoreTabsExist_(ss, true);

  var sheet1 = ss.getSheetByName('Sheet1');
  if (sheet1 && sheet1.getLastRow() === 0 && ss.getSheets().length > 1) {
    ss.deleteSheet(sheet1);
  }

  setupDataValidation();
  refreshSummaryTab();

  SpreadsheetApp.getUi().alert(
    'Struktur tab Dinaya Garden City sudah siap dan tab Ringkasan_Kas berhasil diperbarui.'
  );
}

function ensureCoreTabsExist_(ss, applyFormatting) {
  var requiredTabs = [
    DINAYA_TABS.RESIDENTS,
    DINAYA_TABS.DUES,
    DINAYA_TABS.KAS_MASUK,
    DINAYA_TABS.KAS_KELUAR,
    DINAYA_TABS.SETTINGS,
    DINAYA_TABS.HISTORI,
    DINAYA_TABS.ADMIN_USERS,
  ];

  for (var i = 0; i < requiredTabs.length; i++) {
    var name = requiredTabs[i];
    var sheet = ss.getSheetByName(name);
    var created = false;
    if (!sheet) {
      sheet = ss.insertSheet(name);
      created = true;
    }

    var headers = DINAYA_HEADERS[name];
    if (created || applyFormatting || sheet.getLastRow() === 0) {
      var headerRange = sheet.getRange(1, 1, 1, headers.length);
      headerRange.setValues([headers]);
      headerRange
        .setBackground('#0F766E')
        .setFontColor('#FFFFFF')
        .setFontWeight('bold')
        .setHorizontalAlignment('left')
        .setVerticalAlignment('middle');
      sheet.setRowHeight(1, 30);
      sheet.setFrozenRows(1);

      if (name === DINAYA_TABS.DUES) {
        sheet.getRange('C:C').setNumberFormat('@');
        sheet.getRange('D:D').setNumberFormat('#,##0');
        sheet.getRange('E:E').setNumberFormat('yyyy-mm-dd');
      } else if (name === DINAYA_TABS.KAS_MASUK) {
        sheet.getRange('B:B').setNumberFormat('yyyy-mm-dd');
        sheet.getRange('F:F').setNumberFormat('#,##0');
        sheet.getRange('I:I').setNumberFormat('@');
      } else if (name === DINAYA_TABS.KAS_KELUAR) {
        sheet.getRange('B:B').setNumberFormat('yyyy-mm-dd');
        sheet.getRange('F:F').setNumberFormat('#,##0');
      } else if (name === DINAYA_TABS.RESIDENTS) {
        sheet.getRange('F:F').setNumberFormat('@');
        sheet.getRange('H:H').setNumberFormat('@');
        sheet.getRange('M:M').setNumberFormat('@');
      } else if (name === DINAYA_TABS.ADMIN_USERS) {
        sheet.getRange('A:G').setNumberFormat('@');
      }

      if (applyFormatting) {
        sheet.autoResizeColumns(1, headers.length);
      }
    }
  }

  var settingsSheet = ss.getSheetByName(DINAYA_TABS.SETTINGS);
  if (settingsSheet && settingsSheet.getLastRow() <= 1) {
    var nowIso = new Date().toISOString();
    var rows = DEFAULT_SETTINGS.slice();
    rows.push(['updatedAt', nowIso]);
    settingsSheet.getRange(2, 1, rows.length, 2).setValues(rows);
    if (applyFormatting) {
      settingsSheet.autoResizeColumns(1, 2);
    }
  }
}

/**
 * Memasang dropdown pilihan (Metode Bayar, Aktif, Kategori Kas) agar input manual di Sheets rapi.
 */
function setupDataValidation() {
  var ss = getDinayaSpreadsheet_();
  var settingsMap = readSettingsMap_(ss);

  var methodRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['Transfer', 'Tunai'], true)
    .setAllowInvalid(false)
    .build();

  var activeRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['YA', 'TIDAK'], true)
    .setAllowInvalid(false)
    .build();

  var statusRumahRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['Dihuni Pemilik', 'Dikontrakkan', 'Kosong / Belum Dihuni'], true)
    .setAllowInvalid(true)
    .build();

  var wargaSheet = ss.getSheetByName(DINAYA_TABS.RESIDENTS);
  if (wargaSheet) {
    wargaSheet.getRange('J2:J500').setDataValidation(statusRumahRule);
    wargaSheet.getRange('N2:N500').setDataValidation(activeRule);
  }

  var duesSheet = ss.getSheetByName(DINAYA_TABS.DUES);
  if (duesSheet) {
    duesSheet.getRange('F2:F2000').setDataValidation(methodRule);
  }

  var masukCats = splitPipeList_(
    settingsMap.kasMasukCategories,
    DEFAULT_SETTINGS[4][1].split('|')
  );
  var masukCatRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(masukCats, true)
    .setAllowInvalid(true)
    .build();

  var masukSheet = ss.getSheetByName(DINAYA_TABS.KAS_MASUK);
  if (masukSheet) {
    masukSheet.getRange('C2:C2000').setDataValidation(masukCatRule);
    masukSheet.getRange('G2:G2000').setDataValidation(methodRule);
  }

  var keluarCats = splitPipeList_(
    settingsMap.kasKeluarCategories,
    DEFAULT_SETTINGS[5][1].split('|')
  );
  var keluarCatRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(keluarCats, true)
    .setAllowInvalid(true)
    .build();

  var keluarSheet = ss.getSheetByName(DINAYA_TABS.KAS_KELUAR);
  if (keluarSheet) {
    keluarSheet.getRange('C2:C2000').setDataValidation(keluarCatRule);
    keluarSheet.getRange('G2:G2000').setDataValidation(methodRule);
  }

  var roleRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['admin', 'pengurus'], true)
    .setAllowInvalid(false)
    .build();
  var usersSheet = ss.getSheetByName(DINAYA_TABS.ADMIN_USERS);
  if (usersSheet) {
    usersSheet.getRange('E2:E200').setDataValidation(roleRule);
  }
}

/**
 * Trigger otomatis saat admin mengedit langsung di Google Sheets:
 * otomatis mengisi ID unik & kolom Dibuat_Pada jika masih kosong agar terbaca oleh aplikasi web.
 */
function onEdit(e) {
  if (!e || !e.range) return;
  var sheet = e.range.getSheet();
  var sheetName = sheet.getName();
  var row = e.range.getRow();
  if (row <= 1) return;

  var nowIso = new Date().toISOString();

  if (sheetName === DINAYA_TABS.DUES) {
    var idCell = sheet.getRange(row, 1);
    var residentCell = sheet.getRange(row, 2);
    var periodCell = sheet.getRange(row, 3);
    if (!idCell.getValue() && residentCell.getValue() && periodCell.getValue()) {
      idCell.setValue('DUES-' + generateShortId_());
    }
    var createdCell = sheet.getRange(row, 10);
    if (!createdCell.getValue() && residentCell.getValue()) {
      createdCell.setValue(nowIso);
    }
  } else if (sheetName === DINAYA_TABS.KAS_MASUK) {
    var kmIdCell = sheet.getRange(row, 1);
    var kmDateCell = sheet.getRange(row, 2);
    var kmDescCell = sheet.getRange(row, 4);
    if (!kmIdCell.getValue() && (kmDateCell.getValue() || kmDescCell.getValue())) {
      kmIdCell.setValue('KM-' + generateShortId_());
    }
    var kmCreatedCell = sheet.getRange(row, 11);
    if (!kmCreatedCell.getValue() && (kmDateCell.getValue() || kmDescCell.getValue())) {
      kmCreatedCell.setValue(nowIso);
    }
  } else if (sheetName === DINAYA_TABS.KAS_KELUAR) {
    var kkIdCell = sheet.getRange(row, 1);
    var kkDateCell = sheet.getRange(row, 2);
    var kkDescCell = sheet.getRange(row, 4);
    if (!kkIdCell.getValue() && (kkDateCell.getValue() || kkDescCell.getValue())) {
      kkIdCell.setValue('KK-' + generateShortId_());
    }
    var kkCreatedCell = sheet.getRange(row, 9);
    if (!kkCreatedCell.getValue() && (kkDateCell.getValue() || kkDescCell.getValue())) {
      kkCreatedCell.setValue(nowIso);
    }
  }
}

/**
 * Membuat / memperbarui tab Ringkasan_Kas berisi:
 * - Saldo kas, total masuk, total keluar
 * - 5 mutasi kas terbaru, 5 sumber kas masuk, 5 rincian kas keluar
 * - Daftar warga yang belum bayar / menunggak > 1 bulan (sejak Desember 2026)
 */
function refreshSummaryTab() {
  var ss = getDinayaSpreadsheet_();
  var summarySheet = ss.getSheetByName(DINAYA_TABS.SUMMARY);
  if (!summarySheet) {
    summarySheet = ss.insertSheet(DINAYA_TABS.SUMMARY);
  }
  summarySheet.clear();

  var settingsMap = readSettingsMap_(ss);
  var monthlyDues = parseAmount_(settingsMap.monthlyDuesAmount) || 150000;
  var communityName = settingsMap.communityName || 'Dinaya Garden City';
  var currentPeriod = getCurrentPeriodJakarta_();
  var activePeriod = currentPeriod < BILLING_START_PERIOD ? BILLING_START_PERIOD : currentPeriod;

  var residents = readResidents_(ss, true);
  var dues = readDues_(ss);
  var masukList = readKasMasuk_(ss);
  var keluarList = readKasKeluar_(ss);

  var prevPeriod = shiftPeriodStr_(activePeriod, -1);
  var openingBalance = 0;
  var currMasuk = 0;
  var totalMasuk = 0;
  var masukByCat = {};
  for (var i = 0; i < masukList.length; i++) {
    var mPeriod = masukList[i].date.slice(0, 7);
    totalMasuk += masukList[i].amount;
    if (mPeriod < activePeriod) {
      openingBalance += masukList[i].amount;
    }
    if (mPeriod === activePeriod) {
      currMasuk += masukList[i].amount;
      masukByCat[masukList[i].category] = (masukByCat[masukList[i].category] || 0) + masukList[i].amount;
    }
  }

  var currKeluar = 0;
  var totalKeluar = 0;
  var keluarByCat = {};
  for (var j = 0; j < keluarList.length; j++) {
    var kPeriod = keluarList[j].date.slice(0, 7);
    totalKeluar += keluarList[j].amount;
    if (kPeriod < activePeriod) {
      openingBalance -= keluarList[j].amount;
    }
    if (kPeriod === activePeriod) {
      currKeluar += keluarList[j].amount;
      keluarByCat[keluarList[j].category] = (keluarByCat[keluarList[j].category] || 0) + keluarList[j].amount;
    }
  }

  var closingActivePeriod = openingBalance + currMasuk - currKeluar;
  var saldo = totalMasuk - totalKeluar;
  var allTx = masukList
    .concat(keluarList)
    .filter(function (tx) {
      var p = tx.date.slice(0, 7);
      return p === prevPeriod || p === activePeriod;
    })
    .sort(function (a, b) {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return b.createdAt.localeCompare(a.createdAt);
    });

  var paidMap = {};
  for (var d = 0; d < dues.length; d++) {
    paidMap[dues[d].residentId + '|' + dues[d].period] = true;
  }

  var periodRange = enumeratePeriods_(BILLING_START_PERIOD, activePeriod);
  var arrearsRows = [];
  for (var r = 0; r < residents.length; r++) {
    var res = residents[r];
    if (!res.isActive) continue;
    var unpaid = [];
    for (var p = 0; p < periodRange.length; p++) {
      if (!paidMap[res.id + '|' + periodRange[p]]) {
        unpaid.push(periodRange[p]);
      }
    }
    if (unpaid.length > 0) {
      var phone = normalizePhone_(res.noHpPengontrak || res.noHp || res.noHpPasangan);
      arrearsRows.push({
        id: res.id,
        unit: 'Blok ' + res.blok + ' No. ' + res.noRumah,
        nama: res.namaPengontrak ? res.namaPengontrak + ' (Pemilik: ' + res.namaKonsumen + ')' : res.namaKonsumen,
        status: unpaid.length > 1 ? 'Nunggak ' + unpaid.length + ' Bln' : 'Belum Bayar (' + activePeriod + ')',
        monthsCount: unpaid.length,
        totalTagihan: unpaid.length * monthlyDues,
        periodeTunggakan: unpaid.join(', '),
        waUrl: phone
          ? 'https://wa.me/' +
            phone +
            '?text=' +
            encodeURIComponent(
              'Halo Bapak/Ibu ' +
                res.namaKonsumen +
                ' (Blok ' +
                res.blok +
                ' No. ' +
                res.noRumah +
                '), pengingat iuran kas ' +
                communityName +
                ' belum lunas untuk periode: ' +
                unpaid.join(', ') +
                ' (Total Rp ' +
                (unpaid.length * monthlyDues).toLocaleString('id-ID') +
                '). Terima kasih.'
            )
          : '',
      });
    }
  }

  arrearsRows.sort(function (a, b) {
    if (b.monthsCount !== a.monthsCount) return b.monthsCount - a.monthsCount;
    return a.id.localeCompare(b.id);
  });

  summarySheet.getRange('A1:G1').merge().setValue(communityName.toUpperCase() + ' — RINGKASAN KAS & TUNGGAKAN')
    .setBackground('#122320').setFontColor('#C6A562').setFontWeight('bold').setFontSize(13);
  summarySheet.setRowHeight(1, 34);

  summarySheet.getRange('A2:G2').merge().setValue(
    'Diperbarui: ' + Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd/MM/yyyy HH:mm') + ' WIB | Rincian 2 Bulan Berjalan: ' + prevPeriod + ' s.d. ' + activePeriod
  ).setFontColor('#475569').setFontSize(10);

  var kpiRows = [
    ['Ringkasan Keuangan (Saldo Bergulir)', 'Nilai'],
    ['Saldo Kas Saat Ini (Bergulir)', saldo],
    ['Closing Akhir Bulan Sebelumnya (' + prevPeriod + ')', openingBalance],
    ['Kas Masuk Bulan Berjalan (' + activePeriod + ')', currMasuk],
    ['Kas Keluar Bulan Berjalan (' + activePeriod + ')', currKeluar],
    ['Closing / Dilanjutkan (' + activePeriod + ')', closingActivePeriod],
    ['Tarif Iuran Bulanan Default', monthlyDues],
    ['Warga Aktif Terdaftar', residents.filter(function (x) { return x.isActive; }).length],
    ['Warga Belum Lunas / Menunggak', arrearsRows.length],
  ];
  summarySheet.getRange(4, 1, kpiRows.length, 2).setValues(kpiRows);
  summarySheet.getRange(4, 1, 1, 2).setBackground('#0F766E').setFontColor('#FFFFFF').setFontWeight('bold');
  summarySheet.getRange('B5:B10').setNumberFormat('#,##0');

  var mutasiStart = 15;
  summarySheet.getRange(mutasiStart, 1, 1, 6).setValues([
    ['5 Mutasi Kas Terbaru (' + prevPeriod + ' – ' + activePeriod + ')', 'Tipe', 'Kategori', 'Keterangan', 'Pihak', 'Nominal']
  ]).setBackground('#0F766E').setFontColor('#FFFFFF').setFontWeight('bold');
  var top5Mutasi = allTx.slice(0, 5);
  if (top5Mutasi.length > 0) {
    var mutasiValues = top5Mutasi.map(function (tx) {
      return [tx.date, tx.type === 'masuk' ? 'Masuk' : 'Keluar', tx.category, tx.description, tx.counterparty, tx.amount];
    });
    summarySheet.getRange(mutasiStart + 1, 1, mutasiValues.length, 6).setValues(mutasiValues);
    summarySheet.getRange(mutasiStart + 1, 6, mutasiValues.length, 1).setNumberFormat('#,##0');
  }

  var catStart = mutasiStart + 8;
  var topMasukCats = sortMapDesc_(masukByCat).slice(0, 5);
  var topKeluarCats = sortMapDesc_(keluarByCat).slice(0, 5);

  summarySheet.getRange(catStart, 1, 1, 2).setValues([
    ['5 Sumber Kas Masuk (' + activePeriod + ')', 'Total']
  ]).setBackground('#0F766E').setFontColor('#FFFFFF').setFontWeight('bold');
  if (topMasukCats.length > 0) {
    summarySheet.getRange(catStart + 1, 1, topMasukCats.length, 2).setValues(topMasukCats);
    summarySheet.getRange(catStart + 1, 2, topMasukCats.length, 1).setNumberFormat('#,##0');
  }

  summarySheet.getRange(catStart, 4, 1, 2).setValues([
    ['5 Rincian Kas Keluar (' + activePeriod + ')', 'Total']
  ]).setBackground('#991B1B').setFontColor('#FFFFFF').setFontWeight('bold');
  if (topKeluarCats.length > 0) {
    summarySheet.getRange(catStart + 1, 4, topKeluarCats.length, 2).setValues(topKeluarCats);
    summarySheet.getRange(catStart + 1, 5, topKeluarCats.length, 1).setNumberFormat('#,##0');
  }

  var arrStart = catStart + 8;
  summarySheet.getRange(arrStart, 1, 1, 7).setValues([
    ['ID Unit', 'Blok / Rumah', 'Nama Warga', 'Status', 'Total Tagihan', 'Periode Belum Lunas', 'Link Pengingat WA']
  ]).setBackground('#B45309').setFontColor('#FFFFFF').setFontWeight('bold');

  if (arrearsRows.length > 0) {
    var arrValues = arrearsRows.map(function (item) {
      return [
        item.id,
        item.unit,
        item.nama,
        item.status,
        item.totalTagihan,
        item.periodeTunggakan,
        item.waUrl,
      ];
    });
    summarySheet.getRange(arrStart + 1, 1, arrValues.length, 7).setValues(arrValues);
    summarySheet.getRange(arrStart + 1, 5, arrValues.length, 1).setNumberFormat('#,##0');
  } else {
    summarySheet.getRange(arrStart + 1, 1).setValue('Seluruh warga aktif sudah lunas sampai periode ' + activePeriod);
  }

  summarySheet.autoResizeColumns(1, 7);
}

/* ==================== SERIALIZER & PARSER DATA ==================== */

function readFullStoreSnapshot_(ss, includeSensitive) {
  var settingsMap = readSettingsMap_(ss);
  var residents = readResidents_(ss, includeSensitive);
  var duesPayments = readDues_(ss);
  var transactions = readKasMasuk_(ss).concat(readKasKeluar_(ss));
  var auditLogs = includeSensitive ? readHistori_(ss) : [];
  var adminUsers = includeSensitive ? readAdminUsers_(ss) : [];

  return {
    residents: residents,
    duesPayments: duesPayments,
    transactions: transactions,
    auditLogs: auditLogs,
    adminUsers: adminUsers,
    settings: {
      communityName: settingsMap.communityName || 'Dinaya Garden City',
      monthlyDuesAmount: parseAmount_(settingsMap.monthlyDuesAmount) || 150000,
      treasurerName: settingsMap.treasurerName || 'Bendahara Paguyuban',
      bankInfo: settingsMap.bankInfo || '',
      kasMasukCategories: splitPipeList_(
        settingsMap.kasMasukCategories,
        DEFAULT_SETTINGS[4][1].split('|')
      ),
      kasKeluarCategories: splitPipeList_(
        settingsMap.kasKeluarCategories,
        DEFAULT_SETTINGS[5][1].split('|')
      ),
      updatedAt: settingsMap.updatedAt || new Date().toISOString(),
    },
    sheetResidentsCount: residents.length,
    hadExistingData: residents.length > 0 || duesPayments.length > 0 || transactions.length > 0,
  };
}

function replaceSheetRows_(ss, tabName, headers, rows) {
  var sheet = ss.getSheetByName(tabName);
  if (!sheet) {
    sheet = ss.insertSheet(tabName);
  }
  sheet.clearContents();
  if (tabName === DINAYA_TABS.RESIDENTS) {
    sheet.getRange('F:F').setNumberFormat('@');
    sheet.getRange('H:H').setNumberFormat('@');
    sheet.getRange('M:M').setNumberFormat('@');
  } else if (tabName === DINAYA_TABS.ADMIN_USERS) {
    sheet.getRange('A:G').setNumberFormat('@');
  } else if (tabName === DINAYA_TABS.DUES) {
    sheet.getRange('C:C').setNumberFormat('@');
  } else if (tabName === DINAYA_TABS.KAS_MASUK) {
    sheet.getRange('I:I').setNumberFormat('@');
  }
  var allValues = [headers].concat(rows);
  sheet.getRange(1, 1, allValues.length, headers.length).setValues(allValues);
}

function writeResidentsTab_(ss, residents) {
  var rows = residents.map(function (r) {
    return [
      r.id || '',
      Number(r.no) || 0,
      r.blok || '',
      r.noRumah || '',
      r.namaKonsumen || '',
      r.noHp || '',
      r.namaPasangan || '',
      r.noHpPasangan || '',
      r.bidangPekerjaan || '',
      r.statusRumah || 'Dihuni Pemilik',
      r.namaPengontrak || '',
      r.masaKontrak || '',
      r.noHpPengontrak || '',
      r.isActive === false ? 'TIDAK' : 'YA',
    ];
  });
  replaceSheetRows_(ss, DINAYA_TABS.RESIDENTS, DINAYA_HEADERS.Data_Warga, rows);
}

function writeDuesTab_(ss, dues) {
  var rows = dues.map(function (d) {
    return [
      d.id || '',
      d.residentId || '',
      d.period || '',
      Number(d.amount) || 0,
      d.paidAt || '',
      d.method === 'Tunai' ? 'Tunai' : 'Transfer',
      d.note || '',
      d.recordedBy || '',
      d.transactionId || '',
      d.createdAt || '',
    ];
  });
  replaceSheetRows_(ss, DINAYA_TABS.DUES, DINAYA_HEADERS.Iuran_Bulanan, rows);
}

function writeKasMasukTab_(ss, transactions) {
  var rows = transactions
    .filter(function (t) {
      return t.type === 'masuk';
    })
    .map(function (t) {
      return [
        t.id || '',
        t.date || '',
        t.category || 'Lain-lain Masuk',
        t.description || '',
        t.counterparty || '',
        Number(t.amount) || 0,
        t.method === 'Tunai' ? 'Tunai' : 'Transfer',
        t.residentId || '',
        t.period || '',
        t.recordedBy || '',
        t.createdAt || '',
      ];
    });
  replaceSheetRows_(ss, DINAYA_TABS.KAS_MASUK, DINAYA_HEADERS.Kas_Masuk, rows);
}

function writeKasKeluarTab_(ss, transactions) {
  var rows = transactions
    .filter(function (t) {
      return t.type === 'keluar';
    })
    .map(function (t) {
      return [
        t.id || '',
        t.date || '',
        t.category || 'Lain-lain Keluar',
        t.description || '',
        t.counterparty || '',
        Number(t.amount) || 0,
        t.method === 'Tunai' ? 'Tunai' : 'Transfer',
        t.recordedBy || '',
        t.createdAt || '',
      ];
    });
  replaceSheetRows_(ss, DINAYA_TABS.KAS_KELUAR, DINAYA_HEADERS.Kas_Keluar, rows);
}

function writeSettingsTab_(ss, settings) {
  var rows = [
    ['communityName', settings.communityName || 'Dinaya Garden City'],
    ['monthlyDuesAmount', Number(settings.monthlyDuesAmount) || 150000],
    ['treasurerName', settings.treasurerName || 'Bendahara Paguyuban'],
    ['bankInfo', settings.bankInfo || ''],
    [
      'kasMasukCategories',
      Array.isArray(settings.kasMasukCategories)
        ? settings.kasMasukCategories.join(' | ')
        : DEFAULT_SETTINGS[4][1],
    ],
    [
      'kasKeluarCategories',
      Array.isArray(settings.kasKeluarCategories)
        ? settings.kasKeluarCategories.join(' | ')
        : DEFAULT_SETTINGS[5][1],
    ],
    ['updatedAt', settings.updatedAt || new Date().toISOString()],
  ];
  replaceSheetRows_(ss, DINAYA_TABS.SETTINGS, DINAYA_HEADERS.Pengaturan, rows);
}

function writeHistoriTab_(ss, auditLogs) {
  var rows = auditLogs.map(function (l) {
    return [
      l.id || '',
      l.timestamp || '',
      l.actorEmail || '',
      l.entity || 'pengaturan',
      l.action || 'ubah',
      l.targetId || '',
      l.summary || '',
      l.details || '',
    ];
  });
  replaceSheetRows_(ss, DINAYA_TABS.HISTORI, DINAYA_HEADERS.Histori_Perubahan, rows);
}

function writeAdminUsersTab_(ss, adminUsers) {
  var rows = adminUsers.map(function (u) {
    var role = String(u.role || '').trim().toLowerCase() === 'pengurus' ? 'pengurus' : 'admin';
    return [
      String(u.username || '').trim().toLowerCase(),
      String(u.displayName || u.username || '').trim(),
      String(u.passwordHash || '').trim(),
      String(u.salt || '').trim(),
      role,
      String(u.createdAt || '').trim(),
      String(u.updatedAt || '').trim(),
    ];
  });
  replaceSheetRows_(ss, DINAYA_TABS.ADMIN_USERS, DINAYA_HEADERS.Akun_Pengurus, rows);
  var sheet = ss.getSheetByName(DINAYA_TABS.ADMIN_USERS);
  if (sheet) {
    sheet.getRange('A:G').setNumberFormat('@');
  }
}

/* ==================== HELPER INTERNAL ==================== */

function jsonOutput_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function readSettingsMap_(ss) {
  var sheet = ss.getSheetByName(DINAYA_TABS.SETTINGS);
  var map = {};
  if (!sheet || sheet.getLastRow() < 2) return map;
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues();
  for (var i = 0; i < values.length; i++) {
    var k = String(values[i][0] || '').trim();
    var v = String(values[i][1] || '').trim();
    if (k) map[k] = v;
  }
  return map;
}

function readResidents_(ss, includeSensitive) {
  var sheet = ss.getSheetByName(DINAYA_TABS.RESIDENTS);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 14).getValues();
  var list = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var id = String(r[0] || '').trim();
    var nama = String(r[4] || '').trim();
    if (!id || !nama) continue;
    list.push({
      id: id,
      no: parseAmount_(r[1]) || i + 1,
      blok: String(r[2] || '').trim().toUpperCase(),
      noRumah: String(r[3] || '').trim(),
      namaKonsumen: nama,
      noHp: includeSensitive ? String(r[5] || '').trim() : '',
      namaPasangan: String(r[6] || '').trim(),
      noHpPasangan: includeSensitive ? String(r[7] || '').trim() : '',
      bidangPekerjaan: String(r[8] || '').trim(),
      statusRumah: String(r[9] || 'Dihuni Pemilik').trim() || 'Dihuni Pemilik',
      namaPengontrak: String(r[10] || '').trim(),
      masaKontrak: String(r[11] || '').trim(),
      noHpPengontrak: includeSensitive ? String(r[12] || '').trim() : '',
      isActive: String(r[13] || 'YA').trim().toUpperCase() !== 'TIDAK',
    });
  }
  return list;
}

function readDues_(ss) {
  var sheet = ss.getSheetByName(DINAYA_TABS.DUES);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 10).getValues();
  var list = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var id = String(r[0] || '').trim();
    var residentId = String(r[1] || '').trim();
    var period = formatPeriodCell_(r[2]);
    if (!id || !residentId || !period) continue;
    list.push({
      id: id,
      residentId: residentId,
      period: period,
      amount: parseAmount_(r[3]),
      paidAt: formatDateCell_(r[4]),
      method: String(r[5] || '').trim().toLowerCase() === 'tunai' ? 'Tunai' : 'Transfer',
      note: String(r[6] || '').trim(),
      recordedBy: String(r[7] || '').trim(),
      transactionId: String(r[8] || '').trim(),
      createdAt: String(r[9] || '').trim() || new Date().toISOString(),
    });
  }
  return list;
}

function readKasMasuk_(ss) {
  var sheet = ss.getSheetByName(DINAYA_TABS.KAS_MASUK);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 11).getValues();
  var list = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var id = String(r[0] || '').trim();
    var date = formatDateCell_(r[1]);
    if (!id || !date) continue;
    list.push({
      id: id,
      type: 'masuk',
      date: date,
      category: String(r[2] || 'Lain-lain Masuk').trim(),
      description: String(r[3] || '').trim(),
      counterparty: String(r[4] || '').trim(),
      amount: parseAmount_(r[5]),
      method: String(r[6] || '').trim().toLowerCase() === 'tunai' ? 'Tunai' : 'Transfer',
      residentId: String(r[7] || '').trim() || undefined,
      period: formatPeriodCell_(r[8]) || undefined,
      recordedBy: String(r[9] || '').trim(),
      createdAt: String(r[10] || '').trim() || new Date().toISOString(),
    });
  }
  return list;
}

function readKasKeluar_(ss) {
  var sheet = ss.getSheetByName(DINAYA_TABS.KAS_KELUAR);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 9).getValues();
  var list = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var id = String(r[0] || '').trim();
    var date = formatDateCell_(r[1]);
    if (!id || !date) continue;
    list.push({
      id: id,
      type: 'keluar',
      date: date,
      category: String(r[2] || 'Lain-lain Keluar').trim(),
      description: String(r[3] || '').trim(),
      counterparty: String(r[4] || '').trim(),
      amount: parseAmount_(r[5]),
      method: String(r[6] || '').trim().toLowerCase() === 'tunai' ? 'Tunai' : 'Transfer',
      recordedBy: String(r[7] || '').trim(),
      createdAt: String(r[8] || '').trim() || new Date().toISOString(),
    });
  }
  return list;
}

function readHistori_(ss) {
  var sheet = ss.getSheetByName(DINAYA_TABS.HISTORI);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 8).getValues();
  var list = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var id = String(r[0] || '').trim();
    var timestamp = String(r[1] || '').trim();
    var summary = String(r[6] || '').trim();
    if (!id || !timestamp || !summary) continue;
    list.push({
      id: id,
      timestamp: timestamp,
      actorEmail: String(r[2] || '').trim(),
      entity: String(r[3] || 'pengaturan').trim(),
      action: String(r[4] || 'ubah').trim(),
      targetId: String(r[5] || '').trim(),
      summary: summary,
      details: String(r[7] || '').trim(),
    });
  }
  return list;
}

function readAdminUsers_(ss) {
  var sheet = ss.getSheetByName(DINAYA_TABS.ADMIN_USERS);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var colCount = Math.max(sheet.getLastColumn(), 7);
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, Math.min(colCount, 7)).getValues();
  var list = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var username = String(r[0] || '').trim().toLowerCase();
    var passwordHash = String(r[2] || '').trim();
    var salt = String(r[3] || '').trim();
    if (!username || !passwordHash || !salt) continue;
    var col4 = String(r[4] || '').trim().toLowerCase();
    var hasRoleCol = col4 === 'admin' || col4 === 'pengurus';
    var role = hasRoleCol ? col4 : 'admin';
    var createdAt = String((hasRoleCol ? r[5] : r[4]) || '').trim() || new Date().toISOString();
    var updatedAt = String((hasRoleCol ? r[6] : r[5]) || '').trim() || new Date().toISOString();
    list.push({
      username: username,
      displayName: String(r[1] || username).trim() || username,
      passwordHash: passwordHash,
      salt: salt,
      role: role,
      createdAt: createdAt,
      updatedAt: updatedAt,
    });
  }
  return list;
}

function splitPipeList_(raw, fallback) {
  var source = raw ? String(raw).split('|') : fallback;
  var out = [];
  for (var i = 0; i < source.length; i++) {
    var item = String(source[i]).trim();
    if (item && out.indexOf(item) === -1) out.push(item);
  }
  return out;
}

function parseAmount_(raw) {
  if (typeof raw === 'number') return isFinite(raw) ? raw : 0;
  var cleaned = String(raw || '').replace(/[^0-9.-]/g, '');
  var n = Number(cleaned);
  return isFinite(n) ? n : 0;
}

function formatDateCell_(val) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, 'Asia/Jakarta', 'yyyy-MM-dd');
  }
  return String(val || '').trim();
}

function formatPeriodCell_(val) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, 'Asia/Jakarta', 'yyyy-MM');
  }
  return String(val || '').trim();
}

function getCurrentPeriodJakarta_() {
  return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM');
}

function shiftPeriodStr_(period, deltaMonths) {
  var parts = String(period || '').split('-');
  var y = Number(parts[0]) || new Date().getFullYear();
  var m = (Number(parts[1]) || 1) - 1;
  var dt = new Date(y, m + deltaMonths, 1);
  return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0');
}

function enumeratePeriods_(startPeriod, endPeriod) {
  var result = [];
  var partsS = startPeriod.split('-');
  var partsE = endPeriod.split('-');
  var sy = Number(partsS[0]);
  var sm = Number(partsS[1]);
  var ey = Number(partsE[0]);
  var em = Number(partsE[1]);
  if (!sy || !sm || !ey || !em) return result;
  var y = sy;
  var m = sm;
  while (y < ey || (y === ey && m <= em)) {
    result.push(y + '-' + (m < 10 ? '0' + m : String(m)));
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
    if (result.length > 120) break;
  }
  return result;
}

function sortMapDesc_(map) {
  var pairs = [];
  for (var k in map) {
    if (Object.prototype.hasOwnProperty.call(map, k)) {
      pairs.push([k, map[k]]);
    }
  }
  pairs.sort(function (a, b) {
    return b[1] - a[1];
  });
  return pairs;
}

function normalizePhone_(raw) {
  var digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.charAt(0) === '0') return '62' + digits.slice(1);
  if (digits.charAt(0) === '8') return '62' + digits;
  return digits;
}

function generateShortId_() {
  return Utilities.getUuid().slice(0, 8).toUpperCase();
}
