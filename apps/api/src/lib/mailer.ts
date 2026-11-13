import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import nodemailer, { type Transporter } from 'nodemailer';
import { config } from '../config/env';
import { logger } from './logger';

export interface OutgoingMail {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface SentMail extends OutgoingMail {
  sentAt: Date;
}

const testOutbox: SentMail[] = [];

let transport: Transporter | null = null;

function getTransport(): Transporter {
  if (transport) return transport;

  if (config.MAIL_TRANSPORT === 'smtp') {
    transport = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth:
        config.smtp.user && config.smtp.pass
          ? { user: config.smtp.user, pass: config.smtp.pass }
          : undefined,
    });
  } else {
    transport = nodemailer.createTransport({
      streamTransport: true,
      buffer: true,
      newline: 'unix',
    });
  }

  return transport;
}

export async function sendMail(mail: OutgoingMail): Promise<void> {
  if (config.isTest) {
    testOutbox.push({ ...mail, sentAt: new Date() });
    if (testOutbox.length > 50) testOutbox.shift();
    return;
  }

  if (config.MAIL_TRANSPORT === 'file') {
    const info = await getTransport().sendMail({
      from: config.MAIL_FROM,
      ...mail,
    });

    const message = typeof info.message === 'string' ? Buffer.from(info.message) : info.message;
    const filename = `${Date.now()}-${randomBytes(4).toString('hex')}.eml`;

    await mkdir(config.mailDir, { recursive: true });
    await writeFile(path.join(config.mailDir, filename), message ?? Buffer.from(mail.text));
    logger.info({ file: filename, to: mail.to, subject: mail.subject }, 'mail written');
    return;
  }

  await getTransport().sendMail({ from: config.MAIL_FROM, ...mail });
}

export function takeSentMails(): SentMail[] {
  return testOutbox.splice(0, testOutbox.length);
}
