export interface MailContent {
  subject: string;
  text: string;
  html: string;
}

function layout(title: string, body: string): string {
  return `<!doctype html>
<html><body style="margin:0;padding:32px;background:#0f172a;color:#e2e8f0;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
  <div style="max-width:520px;margin:0 auto;background:#111827;border:1px solid #1f2937;border-radius:16px;padding:28px">
    <p style="margin:0 0 20px;font-size:12px;letter-spacing:.18em;color:#38bdf8">PROMPT-AI.ART</p>
    <h1 style="margin:0 0 16px;font-size:20px;color:#f8fafc">${title}</h1>
    ${body}
    <p style="margin:28px 0 0;font-size:12px;color:#64748b">如果这不是你的操作，请忽略这封邮件。</p>
  </div>
</body></html>`;
}

export function verifyEmailMail(locale: string, url: string): MailContent {
  if (locale === 'en') {
    return {
      subject: 'Verify your Prompt-AI.ART email',
      text: `Verify your email by opening this link:\n\n${url}\n\nThis link expires in 24 hours.`,
      html: layout(
        'Verify your email',
        `<p style="margin:0 0 20px;line-height:1.7;color:#cbd5e1">Open the link below to verify your email. It expires in 24 hours.</p>
         <a href="${url}" style="display:inline-block;background:#0ea5e9;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none">Verify email</a>`,
      ),
    };
  }

  return {
    subject: '验证你的 Prompt-AI.ART 邮箱',
    text: `打开下面的链接验证邮箱：\n\n${url}\n\n链接 24 小时内有效。`,
    html: layout(
      '验证你的邮箱',
      `<p style="margin:0 0 20px;line-height:1.7;color:#cbd5e1">点击下方按钮完成邮箱验证，链接 24 小时内有效。</p>
       <a href="${url}" style="display:inline-block;background:#0ea5e9;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none">验证邮箱</a>`,
    ),
  };
}

export function resetPasswordMail(locale: string, url: string): MailContent {
  if (locale === 'en') {
    return {
      subject: 'Reset your Prompt-AI.ART password',
      text: `Reset your password by opening this link:\n\n${url}\n\nThis link expires in 1 hour.`,
      html: layout(
        'Reset your password',
        `<p style="margin:0 0 20px;line-height:1.7;color:#cbd5e1">Open the link below to set a new password. It expires in 1 hour.</p>
         <a href="${url}" style="display:inline-block;background:#0ea5e9;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none">Reset password</a>`,
      ),
    };
  }

  return {
    subject: '重置你的 Prompt-AI.ART 密码',
    text: `打开下面的链接重置密码：\n\n${url}\n\n链接 1 小时内有效。`,
    html: layout(
      '重置密码',
      `<p style="margin:0 0 20px;line-height:1.7;color:#cbd5e1">点击下方按钮设置新密码，链接 1 小时内有效。</p>
       <a href="${url}" style="display:inline-block;background:#0ea5e9;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none">重置密码</a>`,
    ),
  };
}
