import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Request, Response, Router } from 'express';
import { config } from '../config/index';
import { db } from '../database/connection';
import { getCookieOptions } from '../middleware/auth';
import { logActivity } from '../services/activityService';
import { ensureWallet, ECO_KEYS } from '../services/economy';
import { getSettings } from '../services/settingsStore';
import { createSessionForUser } from './authRouter';

const router = Router();
const redirectUri = () => `${config.appUrl}/auth/google/callback`;

async function googleConfig() {
    const s = await getSettings([ECO_KEYS.googleEnabled, ECO_KEYS.googleId, ECO_KEYS.googleSecret, 'settings:auth:registration_enabled']);
    return {
        enabled: s[ECO_KEYS.googleEnabled] === '1' && Boolean(s[ECO_KEYS.googleId]) && Boolean(s[ECO_KEYS.googleSecret]),
        id: s[ECO_KEYS.googleId] || '',
        secret: s[ECO_KEYS.googleSecret] || '',
        registration: process.env.REGISTRATION_ENABLED === '0'
            ? false
            : process.env.REGISTRATION_ENABLED === '1'
              ? true
              : String(s['settings:auth:registration_enabled'] ?? '1') !== '0',
    };
}

router.get('/auth/google', async (req: Request, res: Response) => {
    const g = await googleConfig();
    if (!g.enabled) {
        res.redirect('/auth/login');
        return;
    }
    const state = crypto.randomBytes(16).toString('hex');
    res.cookie('vfx_oauth_state', state, getCookieOptions(req, true, 10 * 60 * 1000));
    const params = new URLSearchParams({
        client_id: g.id, redirect_uri: redirectUri(), response_type: 'code',
        scope: 'openid email profile', state, prompt: 'select_account',
    });
    res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

router.get('/auth/google/callback', async (req: Request, res: Response) => {
    const fail = (msg: string) => res.redirect(`/auth/login?error=${encodeURIComponent(msg)}`);
    try {
        const g = await googleConfig();
        if (!g.enabled) return fail('Google login is disabled.');
        const state = String(req.query.state || '');
        if (!state || state !== req.cookies?.vfx_oauth_state) return fail('Login session expired. Please try again.');
        res.clearCookie('vfx_oauth_state', getCookieOptions(req, true));
        const code = String(req.query.code || '');
        if (!code) return fail('Google sign-in was cancelled.');

        const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ code, client_id: g.id, client_secret: g.secret, redirect_uri: redirectUri(), grant_type: 'authorization_code' }),
        });
        const tokens: any = await tokenRes.json();
        if (!tokenRes.ok || !tokens.access_token) return fail('Google rejected the login. Check client ID/secret and redirect URI.');
        const infoRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
            headers: { Authorization: `Bearer ${tokens.access_token}` },
        });
        const info: any = await infoRes.json();
        if (!infoRes.ok || !info.sub || !info.email) return fail('Could not read your Google profile.');
        if (info.email_verified === false) return fail('Your Google email is not verified.');

        const email = String(info.email).toLowerCase();
        let userId: number | null = null;
        const link = await db.queryOne<{ user_id: number }>("SELECT user_id FROM vfx_oauth WHERE provider = 'google' AND subject = ?", [String(info.sub)]);
        if (link) userId = link.user_id;
        if (!userId) {
            const byEmail = await db.queryOne<{ id: number }>('SELECT id FROM users WHERE LOWER(email) = ?', [email]);
            if (byEmail) userId = byEmail.id;
        }
        let isNew = false;
        if (!userId) {
            if (!g.registration) return fail('Public registration is disabled.');
            let base = email.split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 24) || 'user';
            if (base.length < 3) base = `${base}vfx`;
            let username = base;
            for (let i = 0; await db.queryOne('SELECT id FROM users WHERE LOWER(username) = ?', [username]); i++) {
                username = `${base}${crypto.randomInt(100, 9999)}`;
                if (i > 20) return fail('Could not allocate a username.');
            }
            const hash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);
            const ins = await db.execute(
                `INSERT INTO users (uuid, username, email, name_first, name_last, password, language, root_admin, gravatar)
                 VALUES (?, ?, ?, ?, ?, ?, 'en', 0, 1)`,
                [crypto.randomUUID(), username, email, String(info.given_name || 'User').slice(0, 64), String(info.family_name || 'VFX').slice(0, 64), hash]
            );
            userId = Number(ins.insertId);
            isNew = true;
            await ensureWallet(userId, String(req.cookies?.vfx_ref || ''));
        }
        if (!link) {
            await db.execute("INSERT INTO vfx_oauth (user_id, provider, subject) VALUES (?, 'google', ?)", [userId, String(info.sub)]);
        }
        await createSessionForUser(req, res, userId);
        await logActivity({ event: isNew ? 'auth:register' : 'auth:success', ip: req.ip, actorId: userId, subjectType: 'user', subjectId: userId, properties: { provider: 'google' } });
        res.redirect('/');
    } catch (err) {
        fail(`Google login failed: ${(err as Error).message}`);
    }
});

export default router;
