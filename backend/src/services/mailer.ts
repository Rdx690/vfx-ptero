import { config } from '../config/index';
import { logger } from '../utils/logger';
import { getSettings } from './settingsStore';

const P = 'settings:pterodactyl:mail:';
export const MAIL_KEYS = {
    host: `${P}mailers:smtp:host`,
    port: `${P}mailers:smtp:port`,
    username: `${P}mailers:smtp:username`,
    password: `${P}mailers:smtp:password`,
    encryption: `${P}mailers:smtp:encryption`, // tls (STARTTLS) | ssl | none
    fromAddress: `${P}from:address`,
    fromName: `${P}from:name`,
};

export interface MailResult { ok: boolean; error?: string }

export interface MailConfig {
    host: string;
    port: number;
    encryption: string;
    username: string;
    password: string;
    fromAddress: string;
    fromName: string;
}

export function resolveMailConfig(
    settings: Record<string, string>,
    env: NodeJS.ProcessEnv = process.env
): MailConfig {
    const choose = (envKey: string, settingKey: string, fallback = '') =>
        String(env[envKey] || settings[settingKey] || fallback).trim();
    const portText = choose('SMTP_PORT', MAIL_KEYS.port, '587');
    const candidatePort = Number(portText);
    const port = Number.isInteger(candidatePort) && candidatePort >= 1 && candidatePort <= 65535 ? candidatePort : 587;
    const encryption = choose('SMTP_ENCRYPTION', MAIL_KEYS.encryption, port === 465 ? 'ssl' : 'tls').toLowerCase();
    const username = choose('SMTP_USERNAME', MAIL_KEYS.username);

    return {
        host: choose('SMTP_HOST', MAIL_KEYS.host),
        port,
        encryption: ['tls', 'ssl', 'none'].includes(encryption) ? encryption : (port === 465 ? 'ssl' : 'tls'),
        username,
        password: choose('SMTP_PASSWORD', MAIL_KEYS.password),
        fromAddress: choose('SMTP_FROM_ADDRESS', MAIL_KEYS.fromAddress, username || 'no-reply@localhost'),
        fromName: choose('SMTP_FROM_NAME', MAIL_KEYS.fromName, config.appName),
    };
}

export async function isMailConfigured(): Promise<boolean> {
    const s = await getSettings([MAIL_KEYS.host]);
    return Boolean(resolveMailConfig(s).host);
}

export function mailLayout(siteName: string, title: string, bodyHtml: string): string {
    return `<!doctype html><html><body style="margin:0;background:#05010d;padding:24px;font-family:Arial,Helvetica,sans-serif;color:#f5f0ff">
<table width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
<table width="520" cellspacing="0" cellpadding="0" style="max-width:520px;background:#120a24;border:1px solid #3b1d6e;border-radius:16px">
<tr><td style="padding:26px 28px 6px;text-align:center"><div style="font-size:22px;font-weight:800;letter-spacing:.18em;color:#d8b9ff">${siteName}</div>
<div style="font-size:11px;letter-spacing:.2em;color:#8f82b3;margin-top:4px">SMM • VPS • HOSTING • PANEL</div></td></tr>
<tr><td style="padding:14px 28px 4px"><h2 style="margin:0 0 10px;font-size:18px;color:#fff">${title}</h2>
<div style="font-size:14px;line-height:1.6;color:#cfc4ea">${bodyHtml}</div></td></tr>
<tr><td style="padding:18px 28px 24px;font-size:11px;color:#7d71a0;text-align:center">&copy; ${new Date().getFullYear()} VFX STUDIO &bull; Owner SOURAJITVFX</td></tr>
</table></td></tr></table></body></html>`;
}

export function mailButton(url: string, label: string): string {
    return `<p style="margin:18px 0"><a href="${url}" style="background:#8b2cf5;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:700;display:inline-block">${label}</a></p>
<p style="font-size:12px;color:#8f82b3;word-break:break-all">${url}</p>`;
}

export async function sendMail(to: string, subject: string, html: string, text?: string): Promise<MailResult> {
    const s = await getSettings(Object.values(MAIL_KEYS));
    const mail = resolveMailConfig(s);
    if (!mail.host) return { ok: false, error: 'SMTP host is not configured (set SMTP_HOST or use Admin → VFX Settings → Mail).' };

    try {
        // Loaded lazily so the panel still boots if the dependency was not installed yet.
        const mod: any = await import('nodemailer');
        const nodemailer = mod.default || mod;
        const transporter = nodemailer.createTransport({
            host: mail.host,
            port: mail.port,
            secure: mail.encryption === 'ssl',
            requireTLS: mail.encryption === 'tls',
            ignoreTLS: mail.encryption === 'none',
            auth: mail.username ? { user: mail.username, pass: mail.password } : undefined,
            connectionTimeout: 12_000,
            greetingTimeout: 12_000,
            socketTimeout: 20_000,
        });
        await transporter.sendMail({
            from: `"${mail.fromName.replace(/"/g, '')}" <${mail.fromAddress}>`,
            to,
            subject,
            html,
            text: text || subject,
        });
        return { ok: true };
    } catch (err) {
        const message = (err as Error).message || String(err);
        logger.warn('SMTP send failed', { to, error: message });
        return { ok: false, error: message };
    }
}
