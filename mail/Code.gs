/**
 * 운행일지 메일 발송용 구글 Apps Script
 * 앱이 보낸 hwpx 파일을 회사 메일로 보낸다. 받는 주소는 아래 도메인으로만 보낸다.
 *
 * 설정 방법은 mail/README.md 참고.
 */

// 받을 수 있는 회사 메일 도메인 (예: 'korea.kr')
var ALLOWED_DOMAINS = ['jn.go.kr', 'jungnang.go.kr'];

// 앱 config.js의 mailKey와 같은 아무 문자열 (남이 이 주소로 메일을 못 보내게 막는 용도)
var SHARED_KEY = 'vlog-4e2e20ad4d790471';

var MAX_BYTES = 2 * 1024 * 1024;

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    if (SHARED_KEY && req.key !== SHARED_KEY) return reply({ ok: false, error: '인증 키가 맞지 않아요.' });

    var to = String(req.to || '').trim().toLowerCase();
    var domain = to.split('@')[1] || '';
    if (!/^[^\s@,;]+@[^\s@,;]+$/.test(to) || ALLOWED_DOMAINS.indexOf(domain) < 0) {
      return reply({ ok: false, error: '회사 메일 주소(' + ALLOWED_DOMAINS.join(', ') + ')로만 보낼 수 있어요.' });
    }
    var name = String(req.filename || '');
    if (!/\.hwpx$/.test(name)) return reply({ ok: false, error: '운행일지 파일이 아니에요.' });

    var bytes = Utilities.base64Decode(String(req.data || ''));
    if (!bytes.length || bytes.length > MAX_BYTES) return reply({ ok: false, error: '파일 크기가 맞지 않아요.' });

    MailApp.sendEmail({
      to: to,
      subject: String(req.subject || '운행일지').slice(0, 200),
      body: String(req.body || '운행일지를 첨부합니다.').slice(0, 2000),
      name: '운행일지 앱',
      attachments: [Utilities.newBlob(bytes, 'application/hwp+zip', name)]
    });
    return reply({ ok: true });
  } catch (err) {
    return reply({ ok: false, error: String(err && err.message || err) });
  }
}

// 처음 한 번, 편집기 위쪽에서 이 함수를 골라 [실행]을 누르세요.
// 구글 권한 승인 창이 뜨고, 이 구글 계정 자신에게 시험 메일이 갑니다.
function testSend() {
  var to = Session.getEffectiveUser().getEmail();
  MailApp.sendEmail(to, '운행일지 앱 시험 메일', '이 메일이 보이면 메일 발송 권한 설정이 끝났습니다.', { name: '운행일지 앱' });
  Logger.log('보냄: ' + to + ' / 오늘 남은 발송 가능 수: ' + MailApp.getRemainingDailyQuota());
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
