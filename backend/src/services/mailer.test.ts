import assert from 'node:assert/strict';
import test from 'node:test';
import { MAIL_KEYS, resolveMailConfig } from './mailer';

test('resolveMailConfig uses Gmail SMTP environment values ahead of database settings', () => {
    const config = resolveMailConfig({
        [MAIL_KEYS.host]: 'old-host.example',
        [MAIL_KEYS.username]: 'old-user',
        [MAIL_KEYS.password]: 'old-password',
    }, {
        SMTP_HOST: 'smtp.gmail.com',
        SMTP_USERNAME: 'owner@gmail.com',
        SMTP_PASSWORD: 'gmail-app-password',
        SMTP_FROM_ADDRESS: 'owner@gmail.com',
    });
    assert.deepEqual(config, {
        host: 'smtp.gmail.com',
        port: 587,
        encryption: 'tls',
        username: 'owner@gmail.com',
        password: 'gmail-app-password',
        fromAddress: 'owner@gmail.com',
        fromName: 'VFX PANEL',
    });
});

test('resolveMailConfig defaults port 465 to implicit TLS and preserves stored settings as fallback', () => {
    const config = resolveMailConfig({
        [MAIL_KEYS.host]: 'smtp.example.com',
        [MAIL_KEYS.port]: '465',
        [MAIL_KEYS.username]: 'mail-user',
        [MAIL_KEYS.encryption]: '',
        [MAIL_KEYS.fromAddress]: 'no-reply@example.com',
        [MAIL_KEYS.fromName]: 'Existing Name',
    }, {});
    assert.equal(config.host, 'smtp.example.com');
    assert.equal(config.port, 465);
    assert.equal(config.encryption, 'ssl');
    assert.equal(config.username, 'mail-user');
    assert.equal(config.fromAddress, 'no-reply@example.com');
    assert.equal(config.fromName, 'Existing Name');
});
