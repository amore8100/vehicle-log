(function () {
  'use strict';

  var CONFIG = window.APP_CONFIG || {};
  var KEY_SETTINGS = 'vl.settings.v1';
  var KEY_RECORDS = 'vl.records.v1';
  var KEY_THEME = 'vl.theme';
  var ROUTE_ROWS = Hwpx.ROUTE_ROWS;

  // ---------- 저장 ----------
  function load(key, fallback) {
    try {
      var v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch (e) { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (e) { toast('이 휴대폰에 저장하지 못했어요. 사생활 보호 모드인지 확인해 주세요.'); return false; }
  }

  var settings = load(KEY_SETTINGS, null);
  var records = load(KEY_RECORDS, []);
  var todayChecks = [];
  var todayRoutes = [];

  // ---------- 도우미 ----------
  function $(id) { return document.getElementById(id); }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function clean(v) { return String(v || '').trim(); }
  function numOrEmpty(v) {
    v = clean(v).replace(/,/g, '');
    return v === '' || isNaN(Number(v)) ? '' : v;
  }
  function comma(n) { return n === null || n === undefined || n === '' ? '-' : Number(n).toLocaleString('ko-KR'); }
  var toastTimer;
  function toast(msg, ms) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('on'); }, ms || 3500);
  }
  function emptyRoutes() {
    var a = [];
    for (var i = 0; i < ROUTE_ROWS; i++) a.push({ road: '', section: '', start: '', end: '' });
    return a;
  }
  function copyRoutes(r) {
    var out = emptyRoutes();
    (r || []).forEach(function (x, i) {
      if (i < ROUTE_ROWS) out[i] = { road: x.road || '', section: x.section || '', start: x.start || '', end: x.end || '' };
    });
    return out;
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }

  // ---------- 화면 전환 ----------
  function show(view) {
    document.querySelectorAll('nav button').forEach(function (b) {
      if (b.dataset.view === view) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    document.querySelectorAll('section.view').forEach(function (s) {
      s.classList.toggle('on', s.id === 'view-' + view);
    });
    $('sticky').style.display = view === 'today' ? '' : 'none';
    if (view === 'history') renderHistory();
    window.scrollTo(0, 0);
  }
  document.querySelectorAll('nav button').forEach(function (b) {
    b.addEventListener('click', function () { show(b.dataset.view); });
  });

  // ---------- 작업구간 입력칸 ----------
  function routeEditor(container, routes, onChange) {
    container.innerHTML = '';
    routes.forEach(function (r, i) {
      var div = document.createElement('div');
      div.className = 'route';
      div.innerHTML =
        '<div class="n">' + (i + 1) + '번째 줄</div>' +
        '<div class="row2"><input data-k="road" placeholder="도로명" value="' + esc(r.road) + '">' +
        '<input data-k="section" placeholder="구간 (예: 이화교~능산길)" value="' + esc(r.section) + '"></div>' +
        '<div class="row2"><label class="t">출발 시간<input data-k="start" placeholder="직접 입력" inputmode="numeric" value="' + esc(r.start) + '"></label>' +
        '<label class="t">도착 시간<input data-k="end" placeholder="직접 입력" inputmode="numeric" value="' + esc(r.end) + '"></label></div>';
      div.querySelectorAll('input').forEach(function (inp) {
        inp.addEventListener('input', function () {
          routes[i][inp.dataset.k] = inp.value;
          if (onChange) onChange();
        });
        // 시간은 숫자만 눌러도 05:30 모양으로 맞춘다 (예: 530 → 05:30, 6 → 06:00)
        if (inp.dataset.k === 'start' || inp.dataset.k === 'end') {
          inp.addEventListener('blur', function () {
            var t = fmtTime(inp.value);
            if (t !== inp.value) {
              inp.value = t;
              routes[i][inp.dataset.k] = t;
              if (onChange) onChange();
            }
          });
        }
      });
      container.appendChild(div);
    });
  }
  function fmtTime(v) {
    var raw = clean(v);
    var d = raw.replace(/[^0-9]/g, '');
    if (!d || d.length > 4 || /[^0-9:.\s시분]/.test(raw)) return raw;
    var h, m;
    if (/[:.\s시]/.test(raw)) {
      var parts = raw.split(/[^0-9]+/).filter(Boolean);
      h = parts[0]; m = parts[1] || '0';
    } else if (d.length <= 2) { h = d; m = '0'; }
    else { h = d.slice(0, d.length - 2); m = d.slice(-2); }
    h = Number(h); m = Number(m);
    if (h > 24 || m > 59) return raw;
    return ('0' + h).slice(-2) + ':' + ('0' + m).slice(-2);
  }
  function routeSummary(routes) {
    var used = routes.filter(function (r) { return clean(r.road) || clean(r.section); });
    if (!used.length) return '(비어 있음)';
    return '(' + used.length + '줄: ' + used.map(function (r) { return clean(r.road); }).filter(Boolean).slice(0, 3).join(', ') + (used.length > 3 ? ' 외' : '') + ')';
  }

  // ---------- 점검표 ----------
  function renderChecks() {
    var box = $('checks');
    box.innerHTML = '';
    Hwpx.CHECK_ITEMS.forEach(function (label, i) {
      var div = document.createElement('div');
      div.className = 'check';
      var bad = todayChecks[i] === 'bad';
      div.innerHTML = '<span>' + esc(label) + '</span><span class="seg">' +
        '<button type="button" class="' + (bad ? '' : 'on') + '">양호</button>' +
        '<button type="button" class="bad ' + (bad ? 'on' : '') + '">점검요</button></span>';
      var bs = div.querySelectorAll('button');
      bs[0].addEventListener('click', function () { todayChecks[i] = 'ok'; renderChecks(); });
      bs[1].addEventListener('click', function () { todayChecks[i] = 'bad'; renderChecks(); });
      box.appendChild(div);
    });
    var nBad = todayChecks.filter(function (c) { return c === 'bad'; }).length;
    $('checks-sum').textContent = nBad ? '점검요 ' + nBad + '개' : '모두 양호';
    $('checks-sum').className = nBad ? 'note warn' : 'note';
  }

  // ---------- 오늘 일지 ----------
  function fillToday(date) {
    var rec = records.filter(function (r) { return r.date === date; })[0];
    $('date').value = date;
    if (rec) {
      var e = rec.entry || {};
      $('km').value = e.km != null ? e.km : '';
      $('fuel').value = e.fuel || '';
      $('water').value = e.water || '';
      $('prev').value = e.prevTotal != null && e.prevTotal !== '' ? e.prevTotal : '';
      $('checkDetail').value = e.checkDetail || '';
      $('accident').value = e.accident || '';
      $('noWork').value = e.noWorkReason || '';
      todayRoutes = copyRoutes(e.routes);
      todayChecks = (e.checks || []).slice();
    } else {
      ['km', 'fuel', 'water', 'prev', 'checkDetail', 'accident', 'noWork'].forEach(function (id) { $(id).value = ''; });
      todayRoutes = copyRoutes(settings && settings.routes);
      todayChecks = [];
    }
    routeEditor($('today-routes'), todayRoutes, function () { $('routes-sum').textContent = routeSummary(todayRoutes); });
    $('routes-sum').textContent = routeSummary(todayRoutes);
    renderChecks();
    recalc();
  }

  function currentEntry() {
    return {
      date: $('date').value || todayStr(),
      km: numOrEmpty($('km').value),
      fuel: numOrEmpty($('fuel').value),
      water: numOrEmpty($('water').value),
      prevTotal: numOrEmpty($('prev').value),
      routes: copyRoutes(todayRoutes),
      checks: todayChecks.slice(),
      checkDetail: clean($('checkDetail').value),
      accident: clean($('accident').value),
      noWorkReason: clean($('noWork').value)
    };
  }

  function otherRecords(date) {
    return records.filter(function (r) { return r.date !== date; }).map(function (r) { return r.calc; });
  }

  function recalc() {
    if (!settings) return null;
    var e = currentEntry();
    var c = Hwpx.calc(settings, otherRecords(e.date), e);
    $('prev').placeholder = String(c.autoPrevTotal);
    $('s-total').textContent = comma(c.total) + ' km';
    $('s-work').textContent = comma(c.workKm) + ' km';
    $('s-mkm').textContent = comma(c.monthKm);
    $('s-mwork').textContent = comma(c.monthWork);
    var note = '';
    if (e.prevTotal !== '' && Number(e.prevTotal) !== c.autoPrevTotal) note = '전일누계를 직접 고쳤어요. 자동값은 ' + comma(c.autoPrevTotal) + ' km예요.';
    else if (records.some(function (r) { return r.date === e.date; })) note = '이 날짜 일지가 이미 있어요. 보내면 새 값으로 바뀌어요.';
    $('s-note').textContent = note;
    return c;
  }

  ['date', 'km', 'prev'].forEach(function (id) {
    $(id).addEventListener('input', function () {
      if (id === 'date') fillToday($('date').value || todayStr());
      else recalc();
    });
  });

  $('routes-save-default').addEventListener('click', function () {
    if (!settings) return;
    settings.routes = copyRoutes(todayRoutes);
    save(KEY_SETTINGS, settings);
    toast('이 작업구간을 기본값으로 저장했어요.');
  });

  // ---------- 파일 만들기 ----------
  var templatePromise;
  function template() {
    if (!templatePromise) {
      templatePromise = fetch('template/template.hwpx', { cache: 'no-cache' }).then(function (r) {
        if (!r.ok) throw new Error('양식 파일을 불러오지 못했어요.');
        return r.arrayBuffer();
      });
      templatePromise.catch(function () { templatePromise = null; });
    }
    return templatePromise;
  }
  var deps = { JSZip: window.JSZip, DOMParser: window.DOMParser, XMLSerializer: window.XMLSerializer };

  function makeFile(rec) {
    return template().then(function (buf) {
      return Hwpx.build(buf, { settings: rec.settings, calc: rec.calc, entry: rec.entry }, deps, 'blob');
    }).then(function (blob) {
      var name = Hwpx.fileName(rec.settings, rec.calc.date);
      return { blob: blob, name: name };
    });
  }

  function subjectOf(rec) {
    return '[운행일지] ' + rec.calc.date + ' ' + (rec.settings.carNo || '') + ' ' + (rec.settings.driverName || '');
  }

  function download(f) {
    var url = URL.createObjectURL(f.blob);
    var a = document.createElement('a');
    a.href = url; a.download = f.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
  }

  function toBase64(blob) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result).split(',')[1]); };
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
  }

  function copyText(text) {
    try { if (navigator.clipboard) return navigator.clipboard.writeText(text).catch(function () {}); } catch (e) {}
    return Promise.resolve();
  }

  // 메일 서버(구글 Apps Script)가 설정돼 있으면 거기로, 아니면 휴대폰 공유/저장
  function deliver(rec, f) {
    // 지난 기록을 다시 보낼 때도 지금 설정의 메일 주소를 쓴다
    var to = clean((settings && settings.email) || rec.settings.email);
    var subject = subjectOf(rec);
    if (CONFIG.mailEndpoint && !to) {
      toast('설정에 받을 회사 메일 주소를 넣고 저장한 뒤, 다시 보내기를 눌러 주세요. 오늘 기록은 저장됐어요.', 7000);
      show('settings');
      $('set-email').focus();
      return Promise.resolve();
    }
    if (CONFIG.mailEndpoint && to) {
      return toBase64(f.blob).then(function (b64) {
        return fetch(CONFIG.mailEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ key: CONFIG.mailKey || '', to: to, subject: subject, filename: f.name, data: b64,
            driverName: rec.settings.driverName || '', carNo: rec.settings.carNo || '', logDate: rec.calc.date,
            body: rec.calc.date + ' 도로청소차량 운행일지입니다.\n운행계 ' + rec.calc.km + 'km, 금일누계 ' + rec.calc.total + 'km' })
        });
      }).then(function (r) { return r.json(); }).then(function (res) {
        if (!res || !res.ok) throw new Error((res && res.error) || '메일을 보내지 못했어요.');
        toast(to + ' 로 보냈어요.', 4500);
      }).catch(function (err) {
        toast('메일 발송 실패: ' + err.message + ' — 파일로 대신 저장할게요.', 6000);
        return shareOrSave(rec, f, to, subject);
      });
    }
    return shareOrSave(rec, f, to, subject);
  }

  // 사용 기록 (메일 발송은 서버가 직접 기록하고, 파일 저장·공유만 여기서 알린다)
  function logUse(rec, method) {
    if (!CONFIG.mailEndpoint) return;
    try {
      fetch(CONFIG.mailEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ key: CONFIG.mailKey || '', action: 'log', method: method,
          driverName: rec.settings.driverName || '', carNo: rec.settings.carNo || '', logDate: rec.calc.date,
          to: clean((settings && settings.email) || rec.settings.email) })
      }).catch(function () {});
    } catch (e) {}
  }

  function shareOrSave(rec, f, to, subject) {
    logUse(rec, '파일 저장/공유');
    var file;
    try { file = new File([f.blob], f.name, { type: 'application/hwp+zip' }); } catch (e) { file = null; }
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      return copyText(to).then(function () {
        return navigator.share({ files: [file], title: subject, text: subject });
      }).then(function () {
        if (to) toast('메일 앱에서 받는 사람 칸에 붙여넣기 하세요. (' + to + ' 복사됨)', 6000);
      }).catch(function (err) {
        if (err && err.name === 'AbortError') return;
        download(f);
        toast('파일을 저장했어요. 메일에 첨부해서 보내 주세요.', 5000);
      });
    }
    download(f);
    toast('파일을 저장했어요. 메일에 첨부해서 ' + (to || '회사 메일') + ' 로 보내 주세요.', 6000);
    return Promise.resolve();
  }

  $('send').addEventListener('click', function () {
    if (!settings) { toast('먼저 설정을 저장해 주세요.'); show('settings'); return; }
    var e = currentEntry();
    if (e.km === '') { toast('운행계를 입력해 주세요.'); $('km').focus(); return; }
    var c = recalc();
    var rec = {
      date: e.date,
      entry: e,
      calc: c,
      settings: JSON.parse(JSON.stringify(settings)),
      savedAt: new Date().toISOString()
    };
    records = records.filter(function (r) { return r.date !== e.date; }).concat([rec])
      .sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    save(KEY_RECORDS, records);
    var btn = $('send');
    btn.disabled = true; btn.textContent = '파일 만드는 중…';
    makeFile(rec).then(function (f) { return deliver(rec, f); })
      .catch(function (err) { toast('파일을 만들지 못했어요: ' + err.message, 6000); })
      .then(function () { btn.disabled = false; btn.textContent = '일지 파일 만들어 메일로 보내기'; recalc(); });
  });

  // ---------- 지난 기록 ----------
  function renderHistory() {
    var box = $('hist-list');
    if (!records.length) { box.innerHTML = '<p class="note">아직 저장된 일지가 없어요.</p>'; return; }
    box.innerHTML = '';
    records.slice().reverse().forEach(function (rec) {
      var div = document.createElement('div');
      div.className = 'hist';
      div.innerHTML = '<div><div class="d">' + esc(rec.date) + '</div><div class="m">운행 ' + comma(rec.calc.km) +
        'km · 누계 ' + comma(rec.calc.total) + 'km</div></div><div class="acts">' +
        '<button class="btn ghost small" data-a="open">열기</button>' +
        '<button class="btn ghost small" data-a="file">파일</button>' +
        '<button class="btn ghost small" data-a="del">삭제</button></div>';
      div.querySelector('[data-a=open]').addEventListener('click', function () { show('today'); fillToday(rec.date); });
      div.querySelector('[data-a=file]').addEventListener('click', function () {
        makeFile(rec).then(function (f) { return deliver(rec, f); }).catch(function (err) { toast(err.message); });
      });
      var del = div.querySelector('[data-a=del]');
      del.addEventListener('click', function () {
        if (del.dataset.armed) {
          records = records.filter(function (r) { return r.date !== rec.date; });
          save(KEY_RECORDS, records);
          renderHistory();
          toast(rec.date + ' 기록을 지웠어요.');
        } else {
          del.dataset.armed = '1'; del.textContent = '한 번 더';
          setTimeout(function () { delete del.dataset.armed; del.textContent = '삭제'; }, 3000);
        }
      });
      box.appendChild(div);
    });
  }

  $('backup').addEventListener('click', function () {
    var blob = new Blob([JSON.stringify({ app: 'vehicle-log', version: 1, settings: settings, records: records }, null, 1)], { type: 'application/json' });
    download({ blob: blob, name: '운행일지_백업_' + todayStr() + '.json' });
  });
  $('restore').addEventListener('change', function () {
    var f = this.files && this.files[0];
    if (!f) return;
    f.text().then(function (txt) {
      var data = JSON.parse(txt);
      if (!data || data.app !== 'vehicle-log') throw new Error('운행일지 백업 파일이 아니에요.');
      settings = data.settings || settings;
      records = data.records || [];
      save(KEY_SETTINGS, settings); save(KEY_RECORDS, records);
      loadSettingsForm(); renderHistory(); fillToday(todayStr()); updateWho();
      toast('백업을 불러왔어요. 기록 ' + records.length + '개');
    }).catch(function (err) { toast('불러오지 못했어요: ' + err.message); });
    this.value = '';
  });

  // ---------- 설정 ----------
  var setRoutes = [];
  function loadSettingsForm() {
    var s = settings || {};
    $('set-driver').value = s.driverName || '';
    $('set-approver').value = s.approverName || '';
    $('set-group').value = s.carGroup || '';
    $('set-car').value = s.carNo || '';
    $('set-email').value = s.email || '';
    $('set-sdate').value = s.startDate || '';
    $('set-stotal').value = s.startTotal != null ? s.startTotal : '';
    $('set-smkm').value = s.startMonthKm || '';
    $('set-smwork').value = s.startMonthWork || '';
    $('set-offset').value = s.workOffset != null ? s.workOffset : '';
    setRoutes = copyRoutes(s.routes);
    routeEditor($('set-routes'), setRoutes);
  }

  $('set-driver').addEventListener('input', function () {
    if (!$('set-approver').dataset.touched) $('set-approver').value = this.value;
  });
  $('set-approver').addEventListener('input', function () { this.dataset.touched = '1'; });

  $('save-settings').addEventListener('click', function () {
    var s = {
      driverName: clean($('set-driver').value),
      approverName: clean($('set-approver').value),
      carGroup: clean($('set-group').value),
      carNo: clean($('set-car').value),
      email: clean($('set-email').value),
      startDate: $('set-sdate').value,
      startTotal: numOrEmpty($('set-stotal').value),
      startMonthKm: numOrEmpty($('set-smkm').value),
      startMonthWork: numOrEmpty($('set-smwork').value),
      workOffset: numOrEmpty($('set-offset').value) === '' ? '5' : numOrEmpty($('set-offset').value),
      routes: copyRoutes(setRoutes)
    };
    var missing = [];
    if (!s.driverName) missing.push('운전원 이름');
    if (!s.carNo) missing.push('차량번호');
    if (s.startTotal === '') missing.push('기준 누계');
    if (missing.length) { toast(missing.join(', ') + '을(를) 넣어 주세요.'); return; }
    if (s.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.email)) { toast('메일 주소 형식을 확인해 주세요.'); return; }
    var doms = CONFIG.mailDomains || [];
    if (s.email && doms.length && doms.indexOf(s.email.toLowerCase().split('@')[1]) < 0) {
      toast('회사 메일(@' + doms[0] + ') 주소를 넣어 주세요.'); return;
    }
    settings = s;
    if (save(KEY_SETTINGS, settings)) {
      updateWho();
      toast('설정을 저장했어요.');
      show('today');
      fillToday($('date').value || todayStr());
    }
  });

  function updateWho() {
    $('who').textContent = settings
      ? [settings.carGroup, settings.carNo, settings.driverName].filter(Boolean).join(' · ')
      : '처음 한 번 설정해 주세요';
  }

  // ---------- 화면 모드 ----------
  function applyTheme(v) {
    if (v) document.documentElement.setAttribute('data-theme', v);
    else document.documentElement.removeAttribute('data-theme');
  }
  var theme = load(KEY_THEME, '');
  applyTheme(theme);
  $('theme').value = theme;
  $('theme').addEventListener('change', function () { save(KEY_THEME, this.value); applyTheme(this.value); });

  // ---------- 시작 ----------
  loadSettingsForm();
  updateWho();
  if (settings) {
    fillToday(todayStr());
  } else {
    $('date').value = todayStr();
    show('settings');
  }

  var ms = $('mail-status');
  if (ms) ms.textContent = CONFIG.mailEndpoint
    ? '메일 자동 발송: 켜짐 — 보내기 버튼을 누르면 이 주소로 일지 파일이 바로 갑니다. (' + (CONFIG.version || '') + ')'
    : '메일 자동 발송: 꺼짐 — 파일을 저장한 뒤 직접 메일에 첨부해 주세요.';

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
})();
