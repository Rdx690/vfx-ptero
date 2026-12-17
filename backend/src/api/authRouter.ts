import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Request, Response, Router } from 'express';
import rateLimit from 'express-rate-limit';
import { config } from '../config/index';
import { db } from '../database/connection';
import { ensureCsrfCookie, formatApiError, getCookieOptions, sha256Hex } from '../middleware/auth';
import { logActivity } from '../services/activityService';
import { ensureWallet, ECO_KEYS } from '../services/economy';
import { isMailConfigured, mailButton, mailLayout, sendMail } from '../services/mailer';
import { getSettings } from '../services/settingsStore';
import { logger } from '../utils/logger';
import { verifyTotpCode } from '../utils/totp';

const router = Router();

const authLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
        res.status(429).json(
            formatApiError(429, 'TooManyRequestsHttpException', 'Too many authentication attempts. Please wait a minute.')
        );
    },
});

function normalizeBcryptHash(hash: string): string {
    // Laravel stores bcrypt hashes as $2y$10$...; bcryptjs supports $2a$/$2b$
    if (hash.startsWith('$2y$')) {
        return '$2a$' + hash.slice(4);
    }
    return hash;
}

export async function createSessionForUser(req: Request, res: Response, userId: number): Promise<void> {
    const sid = crypto.randomBytes(32).toString('hex');
    const expires = new Date(Date.now() + config.sessionTtlHours * 3600 * 1000);
    const expiresSql = expires.toISOString().slice(0, 19).replace('T', ' ');
    await db.execute(
        'INSERT INTO sessions (id, user_id, ip_address, user_agent, payload, last_activity, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [
            sid,
            userId,
            req.ip || null,
            (req.headers['user-agent'] || '').slice(0, 500),
            '{}',
            Math.floor(Date.now() / 1000),
            expiresSql,
        ]
    );
    res.cookie(config.sessionCookieName, sid, getCookieOptions(req, true, config.sessionTtlHours * 3600 * 1000));
}

// In-memory short-lived 2FA checkpoint tokens (5 minute TTL)
const checkpointTokens = new Map<string, { userId: number; expiresAt: number }>();

router.get('/sanctum/csrf-cookie', (req: Request, res: Response) => {
    ensureCsrfCookie(req, res, true);
    res.status(204).end();
});

async function countUsers(): Promise<number> {
    const row = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM users');
    return Number(row?.cnt || 0);
}

async function getAuthSiteSettings(): Promise<{ siteName: string; registrationEnabled: boolean; googleEnabled: boolean }> {
    const map = await getSettings([
        'settings:app:name', 'settings:auth:registration_enabled', ECO_KEYS.googleEnabled, ECO_KEYS.googleId, ECO_KEYS.googleSecret,
    ]);
    return {
        siteName: map['settings:app:name'] || config.appName,
        registrationEnabled: process.env.REGISTRATION_ENABLED === '0'
            ? false
            : process.env.REGISTRATION_ENABLED === '1'
              ? true
              : String(map['settings:auth:registration_enabled'] ?? '1').trim() !== '0',
        googleEnabled: map[ECO_KEYS.googleEnabled] === '1' && Boolean(map[ECO_KEYS.googleId]) && Boolean(map[ECO_KEYS.googleSecret]),
    };
}

const registerLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
        res.status(429).json(
            formatApiError(429, 'TooManyRequestsHttpException', 'Too many sign-up attempts from this address. Please try again later.')
        );
    },
});

// VFX PANEL login page (replaces the stock SPA login screen)
router.get('/auth/login', async (req: Request, res: Response) => {
    if ((await countUsers()) === 0) {
        res.redirect('/auth/setup');
        return;
    }
    if (req.user) {
        res.redirect('/');
        return;
    }
    const csrfToken = ensureCsrfCookie(req, res, true);
    const { siteName, registrationEnabled, googleEnabled } = await getAuthSiteSettings();
    const notice = req.query.error
        ? String(req.query.error).slice(0, 200)
        : req.query.registration === 'disabled' ? 'Public registration is currently disabled. Please contact the administrator.' : '';
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.render('auth/login', { csrfToken, siteName, registrationEnabled, notice, googleEnabled });
});

// VFX PANEL registration page
router.get('/auth/register', async (req: Request, res: Response) => {
    if ((await countUsers()) === 0) {
        res.redirect('/auth/setup');
        return;
    }
    if (req.user) {
        res.redirect('/');
        return;
    }
    const { siteName, registrationEnabled, googleEnabled } = await getAuthSiteSettings();
    if (!registrationEnabled) {
        res.redirect('/auth/login?registration=disabled');
        return;
    }
    const queryRef = String(req.query.ref || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 16).toUpperCase();
    if (queryRef) res.cookie('vfx_ref', queryRef, { maxAge: 7 * 86_400_000, httpOnly: true, sameSite: 'lax', path: '/' });
    const ref = queryRef || String(req.cookies?.vfx_ref || '');
    const csrfToken = ensureCsrfCookie(req, res, true);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.render('auth/register', { csrfToken, siteName, googleEnabled, ref });
});

router.post('/auth/register', registerLimiter, async (req: Request, res: Response) => {
    if ((await countUsers()) === 0) {
        res.status(403).json(formatApiError(403, 'SetupRequiredException', 'Create the first administrator at /auth/setup before registering users.'));
        return;
    }
    const { registrationEnabled } = await getAuthSiteSettings();
    if (!registrationEnabled) {
        res.status(403).json(formatApiError(403, 'RegistrationDisabledException', 'Public registration is disabled.'));
        return;
    }
    // Honeypot: real users never fill this hidden field
    if (String(req.body?.website || '').trim() !== '') {
        res.status(422).json(formatApiError(422, 'ValidationException', 'Registration could not be completed.'));
        return;
    }

    const email = String(req.body?.email || '').trim().toLowerCase();
    const username = String(req.body?.username || '').trim().toLowerCase();
    const nameFirst = String(req.body?.name_first || '').trim().slice(0, 64);
    const nameLast = String(req.body?.name_last || '').trim().slice(0, 64);
    const password = String(req.body?.password || '');
    const passwordConfirmation = String(req.body?.password_confirmation || '');

    const fail = (message: string) => {
        res.status(422).json(formatApiError(422, 'ValidationException', message));
    };
    if (!nameFirst || !nameLast) return fail('First name and last name are required.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 191) return fail('Please enter a valid email address.');
    if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) {
        return fail('Username must be 3–32 characters (letters, numbers, dots, underscores, hyphens) and start with a letter or number.');
    }
    if (password.length < 8 || password.length > 128) return fail('Password must be between 8 and 128 characters.');
    if (password !== passwordConfirmation) return fail('Passwords do not match.');

    const taken = await db.queryOne<{ id: number }>('SELECT id FROM users WHERE LOWER(username) = ? OR LOWER(email) = ?', [username, email]);
    if (taken) return fail('That username or email address is already registered.');

    const hash = await bcrypt.hash(password, 12);
    const inserted = await db.execute(
        `INSERT INTO users (uuid, username, email, name_first, name_last, password, language, root_admin, gravatar)
         VALUES (?, ?, ?, ?, ?, ?, 'en', 0, 1)`,
        [crypto.randomUUID(), username, email, nameFirst, nameLast, hash]
    );
    const newUserId = Number(inserted.insertId);

    try {
        await ensureWallet(newUserId, String(req.body?.ref || req.cookies?.vfx_ref || ''));
        res.clearCookie('vfx_ref', { path: '/' });
    } catch (err) {
        logger.warn('Wallet creation failed', { error: (err as Error).message });
    }
    void (async () => {
        if (!(await isMailConfigured())) return;
        const site = (await getSettings(['settings:app:name']))['settings:app:name'] || config.appName;
        await sendMail(email, `Welcome to ${site}`, mailLayout(site, `Welcome, ${nameFirst}!`,
            `Your account <b>${username}</b> is ready.${mailButton(config.appUrl, 'Open dashboard')}`));
    })();

    await createSessionForUser(req, res, newUserId);
    await logActivity({
        event: 'auth:register',
        ip: req.ip,
        actorId: newUserId,
        subjectType: 'user',
        subjectId: newUserId,
    });

    res.status(201).json({ data: { complete: true, intended: '/' } });
});

router.get('/auth/setup', async (req: Request, res: Response) => {
    const totalUsers = await countUsers();
    if (totalUsers > 0) {
        res.redirect(req.user ? '/' : '/auth/login');
        return;
    }
    const csrfToken = ensureCsrfCookie(req, res, true);
    const siteSetting = await db.queryOne<{ value: string }>(
        "SELECT value FROM settings WHERE `key` = 'settings:app:name'"
    );
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.render('setup', {
        csrfToken,
        siteName: siteSetting?.value || config.appName,
        error: '',
        form: {},
    });
});

router.post('/auth/setup', authLimiter, async (req: Request, res: Response) => {
    const totalUsers = await countUsers();
    if (totalUsers > 0) {
        if (req.headers.accept?.includes('application/json')) {
            res.status(403).json(formatApiError(403, 'SetupLockedException', 'Initial administrator setup is already complete.'));
        } else {
            res.redirect('/auth/login');
        }
        return;
    }

    const email = String(req.body?.email || '').trim().toLowerCase();
    const username = String(req.body?.username || '').trim().toLowerCase();
    const nameFirst = String(req.body?.name_first || 'System').trim().slice(0, 64) || 'System';
    const nameLast = String(req.body?.name_last || 'Admin').trim().slice(0, 64) || 'Admin';
    const password = String(req.body?.password || '');
    const passwordConfirmation = String(req.body?.password_confirmation || '');

    const renderSetupError = async (message: string) => {
        const csrfToken = ensureCsrfCookie(req, res);
        const siteSetting = await db.queryOne<{ value: string }>(
            "SELECT value FROM settings WHERE `key` = 'settings:app:name'"
        );
        res.status(422).render('setup', {
            csrfToken,
            siteName: siteSetting?.value || config.appName,
            error: message,
            form: { email, username, name_first: nameFirst, name_last: nameLast },
        });
    };

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 191) {
        await renderSetupError('Please enter a valid email address.');
        return;
    }
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
        await renderSetupError('Username must be 3–32 characters using only letters, numbers, dots, underscores, or hyphens.');
        return;
    }
    if (password.length < 8 || password.length > 128) {
        await renderSetupError('Password must be between 8 and 128 characters.');
        return;
    }
    if (password !== passwordConfirmation) {
        await renderSetupError('Passwords do not match.');
        return;
    }

    const hash = await bcrypt.hash(password, 12);
    const uuid = crypto.randomUUID();

    // Final guard right before insert to prevent concurrent double-setup
    if ((await countUsers()) > 0) {
        res.redirect('/auth/login');
        return;
    }

    const inserted = await db.execute(
        `INSERT INTO users (uuid, username, email, name_first, name_last, password, language, root_admin, gravatar)
         VALUES (?, ?, ?, ?, ?, ?, 'en', 1, 1)`,
        [uuid, username, email, nameFirst, nameLast, hash]
    );
    const newUserId = Number(inserted.insertId || 1);

    // Ensure any pre-seeded servers without a valid owner belong to the new root admin
    await db.execute('UPDATE servers SET owner_id = ? WHERE owner_id NOT IN (SELECT id FROM users)', [newUserId]);

    await createSessionForUser(req, res, newUserId);
    await logActivity({
        event: 'auth:setup-admin',
        ip: req.ip,
        actorId: newUserId,
        subjectType: 'user',
        subjectId: newUserId,
    });

    res.redirect('/');
});

router.post('/auth/login', authLimiter, async (req: Request, res: Response) => {
    const identifier = String(req.body?.user || req.body?.username || req.body?.email || '').trim();
    const password = String(req.body?.password || '');

    if (!identifier || !password) {
        res.status(422).json(formatApiError(422, 'ValidationException', 'A username/email and password are required.'));
        return;
    }

    const user = await db.queryOne<any>('SELECT * FROM users WHERE LOWER(username) = ? OR LOWER(email) = ?', [
        identifier.toLowerCase(),
        identifier.toLowerCase(),
    ]);

    if (!user || !(await bcrypt.compare(password, normalizeBcryptHash(user.password)))) {
        await logActivity({
            event: 'auth:fail',
            ip: req.ip,
            properties: { identifier },
        });
        res.status(400).json(
            formatApiError(400, 'InvalidCredentialsException', 'These credentials do not match our records.')
        );
        return;
    }

    if (user.use_totp && user.totp_secret) {
        const token = crypto.randomBytes(24).toString('hex');
        checkpointTokens.set(token, { userId: user.id, expiresAt: Date.now() + 5 * 60 * 1000 });
        res.json({
            data: {
                complete: false,
                confirmation_token: token,
            },
        });
        return;
    }

    await createSessionForUser(req, res, user.id);
    await logActivity({
        event: 'auth:success',
        ip: req.ip,
        actorId: user.id,
        subjectType: 'user',
        subjectId: user.id,
    });

    res.json({
        data: {
            complete: true,
            intended: '/',
        },
    });
});

router.post('/auth/login/checkpoint', authLimiter, async (req: Request, res: Response) => {
    const token = String(req.body?.confirmation_token || '');
    const authCode = String(req.body?.authentication_code || '').trim();
    const recoveryToken = String(req.body?.recovery_token || '').trim();

    const pending = checkpointTokens.get(token);
    if (!pending || pending.expiresAt < Date.now()) {
        checkpointTokens.delete(token);
        res.status(400).json(
            formatApiError(400, 'InvalidTwoFactorTokenException', 'The authentication token has expired. Please log in again.')
        );
        return;
    }

    const user = await db.queryOne<any>('SELECT * FROM users WHERE id = ?', [pending.userId]);
    if (!user) {
        res.status(400).json(formatApiError(400, 'InvalidCredentialsException', 'Account not found.'));
        return;
    }

    let valid = false;
    if (recoveryToken) {
        const rec = await db.queryOne<{ id: number; token: string }>(
            'SELECT id, token FROM user_recovery_tokens WHERE user_id = ?',
            [user.id]
        );
        const allRecs = await db.query<{ id: number; token: string }>(
            'SELECT id, token FROM user_recovery_tokens WHERE user_id = ?',
            [user.id]
        );
        const hashed = sha256Hex(recoveryToken);
        const matched = allRecs.find((r) => r.token === hashed || r.token === recoveryToken);
        if (matched) {
            valid = true;
            await db.execute('DELETE FROM user_recovery_tokens WHERE id = ?', [matched.id]);
        } else if (rec && rec.token === hashed) {
            valid = true;
        }
    } else if (authCode && user.totp_secret) {
        valid = verifyTotpCode(user.totp_secret, authCode, 1);
    }

    if (!valid) {
        res.status(400).json(
            formatApiError(400, 'TwoFactorAuthenticationTokenInvalid', 'The two-factor authentication token is invalid.')
        );
        return;
    }

    checkpointTokens.delete(token);
    await createSessionForUser(req, res, user.id);
    await db.execute('UPDATE users SET totp_authenticated_at = CURRENT_TIMESTAMP WHERE id = ?', [user.id]);
    await logActivity({
        event: 'auth:checkpoint',
        ip: req.ip,
        actorId: user.id,
        subjectType: 'user',
        subjectId: user.id,
    });

    res.json({
        data: {
            complete: true,
            intended: '/',
        },
    });
});

router.post('/auth/password', authLimiter, async (req: Request, res: Response) => {
    const email = String(req.body?.email || '').trim();
    if (!email) {
        res.status(422).json(formatApiError(422, 'ValidationException', 'Email address is required.'));
        return;
    }

    const user = await db.queryOne<any>('SELECT id, email FROM users WHERE email = ?', [email]);
    if (user) {
        const rawToken = crypto.randomBytes(24).toString('hex');
        await db.execute('DELETE FROM password_resets WHERE email = ?', [user.email]);
        await db.execute('INSERT INTO password_resets (email, token) VALUES (?, ?)', [
            user.email,
            sha256Hex(rawToken),
        ]);
        const resetUrl = `${config.appUrl}/auth/password/reset/${rawToken}?email=${encodeURIComponent(user.email)}`;
        const site = (await getSettings(['settings:app:name']))['settings:app:name'] || config.appName;
        const sent = await sendMail(user.email, `${site} password reset`, mailLayout(site, 'Reset your password',
            `We received a request to reset your password. This link works once.${mailButton(resetUrl, 'Reset password')}<p style="font-size:12px">If you did not ask for this, ignore this email.</p>`));
        if (!sent.ok) {
            logger.warn('Password reset email was not sent (configure SMTP in Admin > VFX Settings). Reset link for admin use:', { resetUrl, reason: sent.error });
        }
        await logActivity({
            event: 'auth:reset-password',
            ip: req.ip,
            actorId: user.id,
            subjectType: 'user',
            subjectId: user.id,
        });
    }

    res.json({
        status: 'We have e-mailed your password reset link!',
    });
});

router.post('/auth/password/reset', authLimiter, async (req: Request, res: Response) => {
    const email = String(req.body?.email || '').trim();
    const token = String(req.body?.token || '').trim();
    const password = String(req.body?.password || '');
    const passwordConfirmation = String(req.body?.password_confirmation || '');

    if (!email || !token || password.length < 8 || password !== passwordConfirmation) {
        res.status(422).json(
            formatApiError(422, 'ValidationException', 'Valid email, reset token, and matching password (min 8 chars) are required.')
        );
        return;
    }

    const resetRow = await db.queryOne<{ id: number; token: string }>(
        'SELECT id, token FROM password_resets WHERE email = ?',
        [email]
    );
    if (!resetRow || resetRow.token !== sha256Hex(token)) {
        res.status(400).json(formatApiError(400, 'InvalidTokenException', 'This password reset token is invalid.'));
        return;
    }

    const user = await db.queryOne<any>('SELECT id FROM users WHERE email = ?', [email]);
    if (!user) {
        res.status(400).json(formatApiError(400, 'NotFoundHttpException', 'User account not found.'));
        return;
    }

    const hash = await bcrypt.hash(password, 10);
    await db.execute('UPDATE users SET password = ? WHERE id = ?', [hash, user.id]);
    await db.execute('DELETE FROM password_resets WHERE email = ?', [email]);
    await createSessionForUser(req, res, user.id);

    res.json({
        redirect_to: '/',
        send_to_login: false,
    });
});

router.post('/auth/logout', async (req: Request, res: Response) => {
    const sid = req.cookies?.[config.sessionCookieName];
    if (sid) {
        await db.execute('DELETE FROM sessions WHERE id = ?', [sid]);
    }
    res.clearCookie(config.sessionCookieName, getCookieOptions(req, true));
    res.status(204).end();
});

export default router;
