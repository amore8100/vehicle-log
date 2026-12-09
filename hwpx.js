/* 도로청소차량 운행일지 — 계산과 hwpx 파일 만들기
 * 브라우저와 Node(테스트) 양쪽에서 쓴다. 외부 의존성은 호출할 때 넘겨받는다.
 */
(function (root) {
  'use strict';

  var HP = 'http://www.hancom.co.kr/hwpml/2011/paragraph';

  // 작업구간 표: 운행일지 표(두 번째 표)의 7~16행
  var ROUTE_FIRST_ROW = 7;
  var ROUTE_ROWS = 10;

  // 점검표(세 번째 표)에서 점검 항목이 있는 행
  var CHECK_ROWS = [2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 14, 15, 16, 17, 18, 19, 20];

  var CHECK_ITEMS = [
    '운행전 ① 엔진오일은 정상인가?(보조엔진 포함)',
    '운행전 ② 냉각수 보충상태는?',
    '운행전 ③ 에어크리너는(에어필터)?',
    '운행전 ④ 조정계통 작동은(계기포함)?',
    '운행전 ⑤ 타이어 공기압 및 트레드 마모상태는?',
    '운행전 ⑥ (주차)브레이크 작동상태는?',
    '운행전 ⑦ 각부의 누설개소는 없는가?',
    '운행전 ⑧ 운행에 필요한 연료 및 조향장치 작동은?',
    '운행중 ① 엔진 및 차체의 잡음은 없는가?',
    '운행중 ② 조향장치 및 제동장치 작동상태는?',
    '운행후 ① 타이어 공기압 및 마모상태는?',
    '운행후 ② 각부 누설개소는 없는가?',
    '운행후 ③ 케이블 및 벨트상태는?',
    '운행후 ④ 주차브레이크 작동상태는?',
    '운행후 ⑤ 정비, 청소 공구는 잘 보관하고 있는가?',
    '운행후 ⑥ 자동차문은 잘 잠겨 졌는가?',
    '운행후 ⑦ 열쇠는 보관함에 넣었는가?'
  ];

  function num(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = Number(String(v).replace(/,/g, ''));
    return isFinite(n) ? n : null;
  }

  function ymd(dateStr) {
    var p = String(dateStr).split('-');
    return { y: +p[0], m: +p[1], d: +p[2] };
  }

  function sameMonth(a, b) {
    return a.slice(0, 7) === b.slice(0, 7);
  }

  /* 오늘 값 계산
   * settings: { startDate, startTotal, startMonthKm, startMonthWork, workOffset }
   * records:  저장된 일지 목록 [{ date, km, workKm, total }]
   * entry:    { date, km, prevTotal(선택: 직접 고친 전일누계) }
   */
  function calc(settings, records, entry) {
    var date = entry.date;
    var km = num(entry.km) || 0;
    var offset = num(settings.workOffset);
    if (offset === null) offset = 5;

    var before = records
      .filter(function (r) { return r.date < date; })
      .sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    var last = before[before.length - 1];

    var autoPrev;
    if (last) autoPrev = num(last.total);
    else autoPrev = num(settings.startTotal) || 0;

    var prevTotal = num(entry.prevTotal);
    if (prevTotal === null) prevTotal = autoPrev;

    var workKm = Math.max(0, km - offset);
    var total = prevTotal + km;

    // 월 누계: 매월 1일 새로 시작
    var monthKm = km;
    var monthWork = workKm;
    var startDate = settings.startDate || '';
    if (startDate && sameMonth(startDate, date) && startDate < date) {
      monthKm += num(settings.startMonthKm) || 0;
      monthWork += num(settings.startMonthWork) || 0;
    }
    before.forEach(function (r) {
      if (sameMonth(r.date, date) && (!startDate || r.date > startDate)) {
        monthKm += num(r.km) || 0;
        monthWork += num(r.workKm) || 0;
      }
    });

    return {
      date: date,
      km: km,
      prevTotal: round1(prevTotal),
      autoPrevTotal: round1(autoPrev),
      total: round1(total),
      workKm: round1(workKm),
      monthKm: round1(monthKm),
      monthWork: round1(monthWork)
    };
  }

  function round1(n) {
    return Math.round(n * 10) / 10;
  }

  function spaced(name) {
    var s = String(name || '').replace(/\s+/g, '');
    return s ? ' ' + s.split('').join(' ') : '';
  }

  function fmt(n) {
    return n === null || n === undefined || n === '' ? '' : String(n);
  }

  /* 파일 이름: 261201_840소5554_도로청소차량운행일지.hwpx */
  function fileName(settings, date) {
    var d = ymd(date);
    var yy = String(d.y).slice(2);
    var mm = ('0' + d.m).slice(-2);
    var dd = ('0' + d.d).slice(-2);
    var car = String(settings.carNo || '차량').replace(/[^0-9A-Za-z가-힣]/g, '');
    return yy + mm + dd + '_' + car + '_도로청소차량운행일지.hwpx';
  }

  // ---------- XML 다루기 ----------

  function children(el, localName) {
    var out = [];
    for (var n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 1 && n.localName === localName) out.push(n);
    }
    return out;
  }

  function cellMap(tbl) {
    var map = {};
    var tcs = tbl.getElementsByTagNameNS(HP, 'tc');
    for (var i = 0; i < tcs.length; i++) {
      var tc = tcs[i];
      var addr = children(tc, 'cellAddr')[0];
      if (!addr) continue;
      map[addr.getAttribute('rowAddr') + ',' + addr.getAttribute('colAddr')] = tc;
    }
    return map;
  }

  function paragraphs(tc) {
    var sub = children(tc, 'subList')[0];
    return sub ? children(sub, 'p') : [];
  }

  function setParagraph(doc, p, text) {
    var run = children(p, 'run')[0];
    if (!run) {
      run = doc.createElementNS(HP, 'hp:run');
      run.setAttribute('charPrIDRef', '0');
      p.appendChild(run);
    }
    children(run, 't').forEach(function (t) { run.removeChild(t); });
    // 같은 문단의 다른 run에 남은 글자도 지운다
    children(p, 'run').slice(1).forEach(function (r) {
      children(r, 't').forEach(function (t) { r.removeChild(t); });
    });
    if (text !== '') {
      var t = doc.createElementNS(HP, 'hp:t');
      t.appendChild(doc.createTextNode(text));
      run.appendChild(t);
    }
  }

  // 글자가 들어갈 문단: hp:t가 있던 문단을 우선, 없으면 첫 문단
  function setCell(doc, tc, text) {
    var ps = paragraphs(tc);
    if (!ps.length) return;
    var target = ps[0];
    for (var i = 0; i < ps.length; i++) {
      if (ps[i].getElementsByTagNameNS(HP, 't').length) { target = ps[i]; break; }
    }
    setParagraph(doc, target, text);
  }

  function setCellParas(doc, tc, texts) {
    var ps = paragraphs(tc);
    texts.forEach(function (text, i) {
      if (ps[i]) setParagraph(doc, ps[i], text);
    });
  }

  /* section0.xml 글자 채우기 */
  function fillSection(xmlText, data, deps) {
    var doc = new deps.DOMParser().parseFromString(xmlText, 'application/xml');
    var tbls = doc.getElementsByTagNameNS(HP, 'tbl');
    if (tbls.length < 3) throw new Error('양식에서 표를 찾지 못했습니다.');
    var sign = cellMap(tbls[0]);
    var log = cellMap(tbls[1]);
    var chk = cellMap(tbls[2]);
    var s = data.settings;
    var c = data.calc;
    var e = data.entry;
    var d = ymd(c.date);

    function put(map, key, text) {
      if (map[key]) setCell(doc, map[key], text);
    }

    put(sign, '1,1', s.approverName || '');
    put(log, '0,0', d.y + '년   ' + d.m + '월   ' + d.d + '일');
    if (log['1,1']) setCellParas(doc, log['1,1'], [s.carGroup || '', s.carNo || '']);
    put(log, '1,4', c.km + 'km');
    put(log, '1,6', fmt(e.fuel) ? fmt(e.fuel) + 'Nm3' : '');
    put(log, '2,4', c.prevTotal + 'km ');
    put(log, '2,6', c.workKm + 'km');
    put(log, '3,1', spaced(s.driverName));
    put(log, '4,4', '  ' + c.total + 'km  ');
    put(log, '4,6', fmt(e.water) + '톤');
    put(log, '7,0', s.driverName || '');

    var routes = e.routes || [];
    for (var i = 0; i < ROUTE_ROWS; i++) {
      var r = routes[i] || {};
      var row = ROUTE_FIRST_ROW + i;
      put(log, row + ',1', r.road || '');
      put(log, row + ',2', r.section || '');
      put(log, row + ',5', r.start || '');
      put(log, row + ',6', r.end || '');
    }

    put(log, '17,2', String(c.monthKm));
    put(log, '17,6', String(c.monthWork));
    put(log, '18,1', e.noWorkReason || '');

    var checks = e.checks || [];
    CHECK_ROWS.forEach(function (row, idx) {
      var bad = checks[idx] === 'bad';
      put(chk, row + ',1', bad ? '' : 'O');
      put(chk, row + ',2', bad ? 'O' : '');
    });
    if (chk['21,0']) {
      var ps = paragraphs(chk['21,0']);
      if (ps[1]) setParagraph(doc, ps[1], e.checkDetail || '');
      if (ps[3]) setParagraph(doc, ps[3], e.accident || '');
    }

    var out = new deps.XMLSerializer().serializeToString(doc);
    // 브라우저에 따라 XML 선언이 빠지므로 원본 선언을 되살린다
    var decl = xmlText.match(/^<\?xml[^>]*\?>/);
    if (decl && out.indexOf('<?xml') !== 0) out = decl[0] + out;
    return out;
  }

  /* 미리보기 글(파일 탐색기에 보이는 요약)도 맞춰 둔다 */
  function previewText(data) {
    var s = data.settings, c = data.calc, e = data.entry, d = ymd(c.date);
    return '<도로청소차량 운행일지><주무관><' + (s.approverName || '') + '>\r\n' +
      '<' + d.y + '년 ' + d.m + '월 ' + d.d + '일>\r\n' +
      '<차량번호><' + (s.carGroup || '') + ' ' + (s.carNo || '') + '><운행계><' + c.km + 'km>' +
      '<주유량><' + (fmt(e.fuel) ? e.fuel + 'Nm3' : '') + '><전일누계><' + c.prevTotal + 'km>' +
      '<실작업거리><' + c.workKm + 'km>\r\n' +
      '<운전원><' + (s.driverName || '') + '><금일누계><' + c.total + 'km><물사용량><' + fmt(e.water) + '톤>\r\n';
  }

  /* hwpx 만들기: 양식(ArrayBuffer) + 값 → Uint8Array/Blob */
  function build(templateData, data, deps, outType) {
    return deps.JSZip.loadAsync(templateData).then(function (zip) {
      return zip.file('Contents/section0.xml').async('string').then(function (xml) {
        zip.file('Contents/section0.xml', fillSection(xml, data, deps));
        zip.file('Preview/PrvText.txt', previewText(data));
        // mimetype은 맨 앞, 압축하지 않은 채로 둬야 한글에서 열린다
        zip.file('mimetype', 'application/hwp+zip', { compression: 'STORE' });
        return zip.generateAsync({
          type: outType || 'blob',
          compression: 'DEFLATE',
          mimeType: 'application/hwp+zip'
        });
      });
    });
  }

  var api = {
    CHECK_ITEMS: CHECK_ITEMS,
    ROUTE_ROWS: ROUTE_ROWS,
    calc: calc,
    build: build,
    fillSection: fillSection,
    fileName: fileName
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Hwpx = api;
})(typeof window !== 'undefined' ? window : this);
