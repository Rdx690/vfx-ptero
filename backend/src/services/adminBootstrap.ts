import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { db } from '../database/connection';
import { logger } from '../utils/logger';

export interface AdminBootstrapConfig {
    email: string;
    username: string;
    password: string;
    nameFirst: string;
    nameLast: string;
}

export function readAdminBootstrapConfig(env: NodeJS.ProcessEnv = process.env): AdminBootstrapConfig | null {
    const email = String(env.ADMIN_EMAIL || '').trim().toLowerCase();
    const username = String(env.ADMIN_USERNAME || '').trim().toLowerCase();
    const password = String(env.ADMIN_PASSWORD || '');
    const supplied = Boolean(email || username || password);

    if (!supplied) return null;
    if (!email || !username || !password) {
        throw new Error('Set ADMIN_EMAIL, ADMIN_USERNAME, and ADMIN_PASSWORD together to enable initial admin bootstrap.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 191) {
        throw new Error('ADMIN_EMAIL must be a valid email address (maximum 191 characters).');
    }
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
        throw new Error('ADMIN_USERNAME must be 3–32 lowercase letters, numbers, dots, underscores, or hyphens.');
    }
    if (password.length < 12 || password.length > 128) {
        throw new Error('ADMIN_PASSWORD must be 12–128 characters long.');
    }

    return {
        email,
        username,
        password,
        nameFirst: String(env.ADMIN_NAME_FIRST || 'System').trim().slice(0, 64) || 'System',
        nameLast: String(env.ADMIN_NAME_LAST || 'Administrator').trim().slice(0, 64) || 'Administrator',
    };
}

/** Create the root administrator once on a fresh database; never reset an existing account on redeploy. */
export async function bootstrapAdminFromEnvironment(env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
    const admin = readAdminBootstrapConfig(env);
    if (!admin) return false;

    const existing = await db.queryOne<{ count: number | string }>('SELECT COUNT(*) AS count FROM users');
    if (Number(existing?.count || 0) > 0) {
        logger.info('Environment admin bootstrap skipped because the database already contains users.');
        return false;
    }

    const passwordHash = await bcrypt.hash(admin.password, 12);
    await db.execute(
        `INSERT INTO users (uuid, username, email, name_first, name_last, password, language, root_admin, gravatar)
         VALUES (?, ?, ?, ?, ?, ?, 'en', 1, 1)`,
        [crypto.randomUUID(), admin.username, admin.email, admin.nameFirst, admin.nameLast, passwordHash]
    );
    logger.info('Initial root administrator created from environment variables.');
    return true;
}
