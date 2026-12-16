import { db } from '../database/connection';

export async function getSettings(keys: string[]): Promise<Record<string, string>> {
    if (!keys.length) return {};
    const rows = await db.query<{ key: string; value: string }>(
        `SELECT \`key\`, value FROM settings WHERE \`key\` IN (${keys.map(() => '?').join(',')})`,
        keys
    );
    const out: Record<string, string> = {};
    for (const r of rows) out[r.key] = r.value;
    return out;
}

export async function getSetting(key: string, fallback = ''): Promise<string> {
    const row = await db.queryOne<{ value: string }>('SELECT value FROM settings WHERE `key` = ?', [key]);
    return row?.value ?? fallback;
}

export async function setSetting(key: string, value: string): Promise<void> {
    const exists = await db.queryOne<{ id: number }>('SELECT id FROM settings WHERE `key` = ?', [key]);
    if (exists) await db.execute('UPDATE settings SET value = ? WHERE `key` = ?', [value, key]);
    else await db.execute('INSERT INTO settings (`key`, value) VALUES (?, ?)', [key, value]);
}
