/* ============================================================================
   exif_guard.js — 獨立水密隔艙 EXIF 取證/警示外掛
   Version: 20261228_1

   設計原則：
   1. 只在 capture 階段監聽 #galleryFileInput / #cmMwFile 的 change，
      不攔截瀏覽器預設行為、不取代 input.files、不重複編碼；既有 Canvas 洗 EXIF 照常。
   2. 只讀取原始檔案的 metadata，純前端二進位解析 JPEG/PNG/WebP；HEIC/未知格式
      降級 unknown，不阻塞上傳。
   3. 絕不儲存原始 GPS 座標、原始照片、原始 Make/Model/Software；只存布林、
      年份、關鍵字、SHA-256/雜湊與帳號雜湊。
   4. 零 Supabase / 零 Auth / 零寫入；不彈 alert/confirm/prompt。
   ========================================================================== */
(function () {
  'use strict';
  if (window.__cbExifGuardLoaded) { return; }
  window.__cbExifGuardLoaded = true;

  var VERSION = '20261228_1';
  var KEY = 'cm_exif_evidence_v1';
  var MAX_ENTRIES = 200;
  var TTL_MS = 30 * 24 * 60 * 60 * 1000;
  var TAG_DATE_ORIGINAL = 0x9003; /* EXIF DateTimeOriginal */
  var SOFTWARE_KEYWORDS = [
    'Midjourney', 'Stable Diffusion', 'Photoshop', 'Meitu', 'Xiaohongshu',
    'DALL-E', 'Firefly', 'Canva'
  ];

  var memory = [];

  function _u16(dv, off, le) {
    if (off < 0 || off + 2 > dv.buffer.byteLength) { return 0; }
    return dv.getUint16(off, le);
  }
  function _u32(dv, off, le) {
    if (off < 0 || off + 4 > dv.buffer.byteLength) { return 0; }
    return dv.getUint32(off, le);
  }
  function _asBytes(buf) {
    return buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  }
  function _typeSize(type) {
    if (type === 1 || type === 2 || type === 6 || type === 7) { return 1; }
    if (type === 3 || type === 8) { return 2; }
    if (type === 4 || type === 9 || type === 11) { return 4; }
    if (type === 5 || type === 10 || type === 12) { return 8; }
    return 0;
  }
  function _readAscii(buf, off, count) {
    buf = _asBytes(buf);
    if (!buf || off < 0 || off >= buf.byteLength) { return ''; }
    var end = Math.min(off + count, buf.byteLength);
    var bytes = buf.subarray(off, end);
    var nul = bytes.indexOf(0);
    if (nul >= 0) { bytes = bytes.slice(0, nul); }
    try { return new TextDecoder('utf-8').decode(bytes); }
    catch (e) { return String.fromCharCode.apply(null, bytes); }
  }
  function _readIfd(buf, dv, offset, tiffBase, le, out, depth) {
    if (depth > 4) { return out; }
    if (offset <= 0 || offset + 2 > buf.byteLength) { return out; }
    var count = _u16(dv, offset, le);
    if (count > 512) { return out; }
    out._count = count;
    for (var i = 0; i < count; i++) {
      var eo = offset + 2 + i * 12;
      if (eo + 12 > buf.byteLength) { break; }
      var tag = _u16(dv, eo, le);
      var type = _u16(dv, eo + 2, le);
      var num = _u32(dv, eo + 4, le);
      var valueOff = _u32(dv, eo + 8, le);
      var size = _typeSize(type);
      if (!size) { continue; }
      var total = num * size;
      if (total > 1024 * 1024) { continue; }
      if (tag === 0x8769 || tag === 0x8825) {
        if (valueOff > 0) {
          if (tag === 0x8769) { out._exifIFD = valueOff; }
          else { out._gpsIFD = valueOff; }
        }
        continue;
      }
      var abs = (total <= 4) ? (eo + 8) : (tiffBase + valueOff);
      if (abs < 0 || abs + total > buf.byteLength) { continue; }
      if (tag === 0x010F) { out.make = _readAscii(buf, abs, num); }
      else if (tag === 0x0110) { out.model = _readAscii(buf, abs, num); }
      else if (tag === 0x0131) { out.software = _readAscii(buf, abs, num); }
      else if (tag === 0x0132) { out.dateTime = _readAscii(buf, abs, num); }
      else if (tag === TAG_DATE_ORIGINAL) { out.dateTimeOriginal = _readAscii(buf, abs, num); }
    }
    return out;
  }
  function _parseTiff(buf) {
    buf = _asBytes(buf);
    if (!buf || buf.byteLength < 8) { return null; }
    var dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    var le = (buf[0] === 0x49 && buf[1] === 0x49);
    var be = (buf[0] === 0x4D && buf[1] === 0x4D);
    if (!le && !be) { return null; }
    if (_u16(dv, 2, le) !== 42) { return null; }
    var ifd0 = _u32(dv, 4, le);
    var out = _readIfd(buf, dv, ifd0, 0, le, {}, 0);
    var exif = out._exifIFD ? _readIfd(buf, dv, out._exifIFD, 0, le, {}, 1) : {};
    var gps = out._gpsIFD ? _readIfd(buf, dv, out._gpsIFD, 0, le, {}, 1) : null;
    return {
      make: out.make || '',
      model: out.model || '',
      software: out.software || '',
      dateTimeOriginal: exif[TAG_DATE_ORIGINAL] || out.dateTimeOriginal || '',
      dateTime: out.dateTime || '',
      gpsPresent: !!(gps && gps._count > 0),
      parseOk: true
    };
  }
  function _unknown(format) {
    return {
      format: format || 'unknown',
      hasExifSegment: false,
      parseOk: false,
      gpsPresent: false,
      make: '',
      model: '',
      software: '',
      dateTimeOriginal: '',
      dateTime: '',
      exifFull: null
    };
  }
  function _isExifHeader(buf, off) {
    return !!buf && off + 6 <= buf.byteLength &&
      buf[off] === 0x45 && buf[off + 1] === 0x78 && buf[off + 2] === 0x69 &&
      buf[off + 3] === 0x66 && buf[off + 4] === 0 && buf[off + 5] === 0;
  }
  function _parseJpeg(buf) {
    buf = _asBytes(buf);
    if (!buf || buf.byteLength < 4 || buf[0] !== 0xFF || buf[1] !== 0xD8) {
      return _unknown('jpeg');
    }
    var dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    var offset = 2;
    var exifFull = null;
    while (offset + 4 <= buf.byteLength) {
      if (buf[offset] !== 0xFF) { offset++; continue; }
      while (offset < buf.byteLength && buf[offset] === 0xFF) { offset++; }
      if (offset >= buf.byteLength) { break; }
      var marker = buf[offset++];
      if (marker === 0xD8 || marker === 0xD9) { continue; }
      if (marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) { continue; }
      if (offset + 2 > buf.byteLength) { break; }
      var segLen = _u16(dv, offset, false);
      if (segLen < 2) { break; }
      var segStart = offset + 2;
      var segEnd = offset + segLen;
      if (segEnd > buf.byteLength) { break; }
      if (marker === 0xE1 && _isExifHeader(buf, segStart)) {
        exifFull = buf.slice(segStart, segEnd);
      }
      offset = segEnd;
      if (marker === 0xDA) { break; }
    }
    if (!exifFull) {
      return {
        format: 'jpeg', hasExifSegment: false, parseOk: false, gpsPresent: false,
        make: '', model: '', software: '', dateTimeOriginal: '', dateTime: '',
        exifFull: null
      };
    }
    var tiffStart = _isExifHeader(exifFull, 0) ? 6 : 0;
    var tiff = _parseTiff(exifFull.slice(tiffStart));
    return {
      format: 'jpeg',
      hasExifSegment: true,
      parseOk: !!tiff,
      gpsPresent: !!(tiff && tiff.gpsPresent),
      make: tiff ? tiff.make : '',
      model: tiff ? tiff.model : '',
      software: tiff ? tiff.software : '',
      dateTimeOriginal: tiff ? tiff.dateTimeOriginal : '',
      dateTime: tiff ? tiff.dateTime : '',
      exifFull: exifFull
    };
  }
  function _fourCC(buf, off) {
    return String.fromCharCode(buf[off], buf[off + 1], buf[off + 2], buf[off + 3]);
  }
  function _parsePng(buf) {
    buf = _asBytes(buf);
    if (!buf || buf.byteLength < 8 ||
        buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4E || buf[3] !== 0x47 ||
        buf[4] !== 0x0D || buf[5] !== 0x0A || buf[6] !== 0x1A || buf[7] !== 0x0A) {
      return _unknown('png');
    }
    var dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    var offset = 8;
    var exifFull = null;
    while (offset + 8 <= buf.byteLength) {
      var dataLen = _u32(dv, offset, false);
      var type = _fourCC(buf, offset + 4);
      var dataStart = offset + 8;
      var dataEnd = dataStart + dataLen;
      if (dataEnd + 4 > buf.byteLength) { break; }
      if (type === 'eXIf') { exifFull = buf.slice(dataStart, dataEnd); }
      offset = dataEnd + 4;
    }
    if (!exifFull) {
      return {
        format: 'png', hasExifSegment: false, parseOk: false, gpsPresent: false,
        make: '', model: '', software: '', dateTimeOriginal: '', dateTime: '',
        exifFull: null
      };
    }
    var tiffStart = _isExifHeader(exifFull, 0) ? 6 : 0;
    var tiff = _parseTiff(exifFull.slice(tiffStart));
    return {
      format: 'png',
      hasExifSegment: true,
      parseOk: !!tiff,
      gpsPresent: !!(tiff && tiff.gpsPresent),
      make: tiff ? tiff.make : '',
      model: tiff ? tiff.model : '',
      software: tiff ? tiff.software : '',
      dateTimeOriginal: tiff ? tiff.dateTimeOriginal : '',
      dateTime: tiff ? tiff.dateTime : '',
      exifFull: exifFull
    };
  }
  function _parseWebp(buf) {
    buf = _asBytes(buf);
    if (!buf || buf.byteLength < 12 ||
        buf[0] !== 0x52 || buf[1] !== 0x49 || buf[2] !== 0x46 || buf[3] !== 0x46 ||
        buf[8] !== 0x57 || buf[9] !== 0x45 || buf[10] !== 0x42 || buf[11] !== 0x50) {
      return _unknown('webp');
    }
    var dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    var offset = 12;
    var exifFull = null;
    while (offset + 8 <= buf.byteLength) {
      var type = _fourCC(buf, offset);
      var dataLen = _u32(dv, offset + 4, false);
      var dataStart = offset + 8;
      var dataEnd = dataStart + dataLen;
      if (dataEnd + (dataLen & 1) > buf.byteLength) { break; }
      if (type === 'EXIF') { exifFull = buf.slice(dataStart, dataEnd); }
      offset = dataEnd + (dataLen & 1);
    }
    if (!exifFull) {
      return {
        format: 'webp', hasExifSegment: false, parseOk: false, gpsPresent: false,
        make: '', model: '', software: '', dateTimeOriginal: '', dateTime: '',
        exifFull: null
      };
    }
    var tiffStart = _isExifHeader(exifFull, 0) ? 6 : 0;
    var tiff = _parseTiff(exifFull.slice(tiffStart));
    return {
      format: 'webp',
      hasExifSegment: true,
      parseOk: !!tiff,
      gpsPresent: !!(tiff && tiff.gpsPresent),
      make: tiff ? tiff.make : '',
      model: tiff ? tiff.model : '',
      software: tiff ? tiff.software : '',
      dateTimeOriginal: tiff ? tiff.dateTimeOriginal : '',
      dateTime: tiff ? tiff.dateTime : '',
      exifFull: exifFull
    };
  }
  function _parseFile(buf) {
    buf = _asBytes(buf);
    if (!buf || buf.byteLength < 4) { return _unknown('unknown'); }
    if (buf[0] === 0xFF && buf[1] === 0xD8) { return _parseJpeg(buf); }
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) { return _parsePng(buf); }
    if (buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
        buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50) { return _parseWebp(buf); }
    return _unknown('unknown');
  }
  function _readFile(file) {
    return new Promise(function (resolve, reject) {
      if (file && typeof file.arrayBuffer === 'function') {
        file.arrayBuffer().then(resolve, reject);
        return;
      }
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(reader.error || new Error('read failed')); };
      reader.readAsArrayBuffer(file);
    });
  }
  function _hashBuffer(buf) {
    return new Promise(function (resolve) {
      try {
        if (window.crypto && window.crypto.subtle && window.crypto.subtle.digest) {
          window.crypto.subtle.digest('SHA-256', buf).then(function (hash) {
            var bytes = new Uint8Array(hash);
            var hex = '';
            for (var i = 0; i < bytes.length; i++) {
              hex += ('0' + bytes[i].toString(16)).slice(-2);
            }
            resolve(hex);
          }, function () { resolve(null); });
        } else {
          resolve(null);
        }
      } catch (e) { resolve(null); }
    });
  }
  function _hashString(text) {
    return new Promise(function (resolve) {
      try {
        if (window.crypto && window.crypto.subtle && window.crypto.subtle.digest) {
          var data = new TextEncoder().encode(String(text));
          window.crypto.subtle.digest('SHA-256', data).then(function (hash) {
            var bytes = new Uint8Array(hash);
            var hex = '';
            for (var i = 0; i < bytes.length; i++) {
              hex += ('0' + bytes[i].toString(16)).slice(-2);
            }
            resolve(hex);
          }, function () { resolve(null); });
        } else {
          var h = 2166136261;
          var s = String(text);
          for (var i = 0; i < s.length; i++) {
            h ^= s.charCodeAt(i);
            h = Math.imul(h, 16777619);
          }
          resolve(('00000000' + (h >>> 0).toString(16)).slice(-8));
        }
      } catch (e) { resolve(null); }
    });
  }
  function _softwareMatched(software) {
    var lower = String(software || '').toLowerCase();
    var hits = [];
    for (var i = 0; i < SOFTWARE_KEYWORDS.length; i++) {
      var key = SOFTWARE_KEYWORDS[i];
      if (lower.indexOf(key.toLowerCase()) >= 0 && hits.indexOf(key) < 0) { hits.push(key); }
    }
    return hits;
  }
  function _year(value) {
    var m = String(value || '').match(/(19|20)\d{2}/);
    return m ? parseInt(m[0], 10) : null;
  }
  function _currentAccountId() {
    try {
      if (typeof currentUser !== 'undefined' && currentUser && currentUser.id) { return String(currentUser.id); }
    } catch (e) {}
    try {
      if (window.currentUser && window.currentUser.id) { return String(window.currentUser.id); }
    } catch (e) {}
    try {
      if (typeof currentProfile !== 'undefined' && currentProfile && currentProfile.id) { return String(currentProfile.id); }
    } catch (e) {}
    try {
      if (window.currentProfile && window.currentProfile.id) { return String(window.currentProfile.id); }
    } catch (e) {}
    return 'anonymous';
  }
  function _readStore() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) { return []; }
      var arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return memory.slice(); }
  }
  function _writeStore(list) {
    memory = list.slice();
    try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) {}
  }
  function _prune(list) {
    var cutoff = Date.now() - TTL_MS;
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (!e || !e.capturedAt) { continue; }
      var ts = new Date(e.capturedAt).getTime();
      if (!isFinite(ts) || ts < cutoff) { continue; }
      out.push(e);
    }
    out.sort(function (a, b) { return String(b.capturedAt).localeCompare(String(a.capturedAt)); });
    if (out.length > MAX_ENTRIES) { out = out.slice(0, MAX_ENTRIES); }
    return out;
  }
  function _analyzeFile(file, source, target) {
    return _readFile(file).then(function (ab) {
      var parsed = _parseFile(ab);
      return _hashBuffer(ab).then(function (sha) {
        var exifHash = parsed.exifFull ? _hashBuffer(parsed.exifFull) : Promise.resolve(null);
        var modelText = (parsed.make || '') + '\u0000' + (parsed.model || '');
        var modelHash = (parsed.make || parsed.model) ? _hashString(modelText) : Promise.resolve(null);
        var software = parsed.software || '';
        var softwareHash = software ? _hashString(software) : Promise.resolve(null);
        return Promise.all([exifHash, modelHash, softwareHash]).then(function (vals) {
          return {
            source: source,
            target: target,
            format: parsed.format || 'unknown',
            hasExifSegment: !!parsed.hasExifSegment,
            parseOk: !!parsed.parseOk,
            gpsPresent: !!parsed.gpsPresent,
            captureYear: _year(parsed.dateTimeOriginal || parsed.dateTime),
            softwareMatched: _softwareMatched(software),
            sha256: sha,
            exifHash: vals[0],
            makeModelHash: vals[1],
            softwareHash: vals[2],
            size: file.size,
            type: file.type || ''
          };
        });
      });
    });
  }
  function _entryFromMeta(meta, accountHash) {
    return {
      v: 1,
      sha256: meta.sha256 || null,
      exifHash: meta.exifHash || null,
      format: meta.format || 'unknown',
      exifPresent: !!meta.hasExifSegment,
      parseOk: !!meta.parseOk,
      gpsPresent: !!meta.gpsPresent,
      captureYear: meta.captureYear != null ? meta.captureYear : null,
      isLegacyPhoto: meta.captureYear ? (new Date().getFullYear() - meta.captureYear >= 5) : false,
      softwareMatched: meta.softwareMatched || [],
      softwareHash: meta.softwareHash || null,
      makeModelHash: meta.makeModelHash || null,
      accountHash: accountHash || null,
      source: meta.source,
      target: meta.target,
      size: meta.size,
      type: meta.type,
      capturedAt: new Date().toISOString(),
      duplicate: false,
      modelMismatch: false,
      verdict: 'unknown'
    };
  }
  function _scanBatch(files, source, target) {
    var metas = [];
    var chain = Promise.resolve();
    for (var i = 0; i < files.length; i++) {
      (function (idx) {
        chain = chain.then(function () {
          return _analyzeFile(files[idx], source, target).then(function (meta) { metas[idx] = meta; });
        });
      }(i));
    }
    return chain.then(function () {
      var accountHash = _hashString(_currentAccountId());
      return accountHash.then(function (ah) {
        var existing = _readStore();
        var entries = [];
        for (var j = 0; j < metas.length; j++) { entries.push(_entryFromMeta(metas[j], ah)); }
        var seen = {};
        for (var k = 0; k < existing.length; k++) {
          if (existing[k].sha256) { seen[existing[k].sha256] = true; }
        }
        for (var n = 0; n < entries.length; n++) {
          if (entries[n].sha256) {
            if (seen[entries[n].sha256]) { entries[n].duplicate = true; }
            else { seen[entries[n].sha256] = true; }
          }
        }
        var models = {};
        for (var a = 0; a < existing.length; a++) {
          if (existing[a].accountHash === ah && existing[a].makeModelHash) { models[existing[a].makeModelHash] = true; }
        }
        for (var b = 0; b < entries.length; b++) {
          if (entries[b].makeModelHash) { models[entries[b].makeModelHash] = true; }
        }
        var mismatch = Object.keys(models).length > 1;
        for (var c = 0; c < entries.length; c++) {
          if (entries[c].makeModelHash && mismatch) { entries[c].modelMismatch = true; }
        }
        for (var d = 0; d < entries.length; d++) {
          var e = entries[d];
          if (e.duplicate) { e.verdict = 'duplicate'; }
          else if (e.format === 'unknown') { e.verdict = 'unknown'; }
          else if (e.exifPresent && !e.parseOk) { e.verdict = 'unknown'; }
          else if (e.gpsPresent || e.softwareMatched.length > 0 || e.modelMismatch) { e.verdict = 'metadata'; }
          else { e.verdict = 'clean'; }
        }
        _writeStore(_prune(existing.concat(entries)));
      });
    });
  }
  function _onFileChange(e) {
    var t = e.target;
    if (!t || !t.files || !t.files.length) { return; }
    if (t.id !== 'galleryFileInput' && t.id !== 'cmMwFile') { return; }
    var source = (t.id === 'galleryFileInput') ? 'profile-gallery' : 'moments-post';
    var target = (t.id === 'galleryFileInput') ? 'user-photos' : 'moments_posts:data-url';
    var files = [];
    for (var i = 0; i < t.files.length; i++) { files.push(t.files[i]); }
    _scanBatch(files, source, target).catch(function () {});
  }
  document.addEventListener('change', _onFileChange, true);

  function getSummary() {
    var list = _readStore();
    var out = {
      version: VERSION,
      key: KEY,
      total: list.length,
      gpsPresent: 0,
      softwareMatched: 0,
      modelMismatch: 0,
      duplicate: 0,
      clean: 0,
      metadata: 0,
      unknown: 0,
      legacy: 0,
      bySource: {}
    };
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (!e) { continue; }
      if (e.gpsPresent) { out.gpsPresent++; }
      if (e.softwareMatched && e.softwareMatched.length) { out.softwareMatched++; }
      if (e.modelMismatch) { out.modelMismatch++; }
      if (e.duplicate) { out.duplicate++; }
      if (e.isLegacyPhoto) { out.legacy++; }
      if (e.verdict === 'clean') { out.clean++; }
      else if (e.verdict === 'metadata') { out.metadata++; }
      else if (e.verdict === 'duplicate') { /* already counted */ }
      else { out.unknown++; }
      out.bySource[e.source || 'unknown'] = (out.bySource[e.source || 'unknown'] || 0) + 1;
    }
    return out;
  }

  window.cbExifGuard = {
    getSummary: getSummary,
    version: VERSION,
    key: KEY
  };
})();
