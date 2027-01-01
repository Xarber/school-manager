// SPDX-License-Identifier: AGPL-3.0-only
// One message for SMTP and Resend. No remote images, links or tracking.
function escapeHtml(value) {
    const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return value.replace(/[&<>"']/g, character => entities[character]);
}

function schoolMail(to, school, code, locale) {
    const it = locale === 'it';
    const title = it ? 'Verifica la tua email scolastica' : 'Verify your school email';
    const instruction = it ? 'Inserisci questo codice in School Manager per iscriverti a'
        : 'Enter this code in School Manager to join';
    const expiry = it ? 'Il codice scade tra 5 minuti.' : 'This code expires in 5 minutes.';
    const help = it ? 'Non condividere il codice. Se non hai richiesto la verifica, ignora questa email.'
        : 'Keep this code private. If you didn’t request it, you can ignore this email.';

    return {
        to,
        subject: title + ' · School Manager',
        text: [title, code, instruction + ' ' + school + '.', expiry, help].join('\n\n'),
        html: `<!doctype html>
<html lang="${it ? 'it' : 'en'}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;background:#f2f5fa;color:#17233c;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 12px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
      style="max-width:480px;background:#fff;border:1px solid #dfe6f2;border-radius:22px;text-align:left">
      <tr><td style="padding:28px 24px">
        <div style="font-size:15px;font-weight:700;color:#115daf">School Manager</div>
        <h1 style="font-size:25px;line-height:1.2;margin:16px 0 12px">${title}</h1>
        <p style="font-size:16px;line-height:1.5;margin:0">${instruction} <strong style="overflow-wrap:anywhere">${escapeHtml(school)}</strong>.</p>
        <div dir="ltr" style="margin:24px 0 12px;padding:20px 4px;background:#edf4ff;border-radius:14px;text-align:center;color:#10498e;font:700 32px monospace;letter-spacing:5px">${code}</div>
        <p style="font-size:14px;text-align:center;margin:0 0 24px;color:#425675">${expiry}</p>
        <p style="margin:0;border-top:1px solid #e1e7f1;padding-top:18px;font-size:14px;line-height:1.5;color:#425675">${help}</p>
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`,
    };
}

module.exports = { schoolMail };
