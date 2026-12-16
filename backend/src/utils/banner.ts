// VFX PANEL colourful banner (ANSI) used by the console, the boot log and installers.
const R = '\x1b[0m';
const c = (n: number) => `\x1b[38;5;${n}m`;
const GRAD = [93, 99, 135, 171, 207, 213];

const ART = [
    '██╗   ██╗███████╗██╗  ██╗    ██████╗  █████╗ ███╗   ██╗███████╗██╗     ',
    '██║   ██║██╔════╝╚██╗██╔╝    ██╔══██╗██╔══██╗████╗  ██║██╔════╝██║     ',
    '██║   ██║█████╗   ╚███╔╝     ██████╔╝███████║██╔██╗ ██║█████╗  ██║     ',
    '╚██╗ ██╔╝██╔══╝   ██╔██╗     ██╔═══╝ ██╔══██║██║╚██╗██║██╔══╝  ██║     ',
    ' ╚████╔╝ ██║     ██╔╝ ██╗    ██║     ██║  ██║██║ ╚████║███████╗███████╗',
    '  ╚═══╝  ╚═╝     ╚═╝  ╚═╝    ╚═╝     ╚═╝  ╚═╝╚═╝  ╚═══╝╚══════╝╚══════╝',
];

/** Full banner (6 art lines + tagline). */
export function vfxBannerLines(subtitle = 'SMM • VPS • HOSTING • PANEL'): string[] {
    const lines = ART.map((l, i) => `${c(GRAD[i % GRAD.length])}${l}${R}`);
    lines.push(`${c(141)}  ${subtitle}${R}`);
    lines.push(`${c(240)}  Owner ${c(213)}SOURAJITVFX${c(240)} • ${c(177)}VFX STUDIO 2026${R}`);
    return lines;
}

/** Compact banner for narrow terminals / mobile consoles. */
export function vfxCompactBannerLines(): string[] {
    return [
        `${c(93)}╔══════════════════════════════╗${R}`,
        `${c(135)}║${R}  ${c(213)}◆ ${'\x1b[1m'}VFX PANEL${R}  ${c(141)}by SOURAJITVFX${R} ${c(135)}║${R}`,
        `${c(93)}╚══════════════════════════════╝${R}`,
    ];
}

export function vfxProgressBar(step: number, total: number, label: string): string {
    const filled = Math.round((step / total) * 24);
    const bar = `${c(171)}${'█'.repeat(filled)}${c(238)}${'░'.repeat(24 - filled)}${R}`;
    return `  ${bar} ${c(250)}${String(Math.round((step / total) * 100)).padStart(3)}%${R} ${c(141)}${label}${R}`;
}

export function printBootBanner(version: string, log: (line: string) => void = (l) => console.log(l)): void {
    log('');
    for (const l of vfxBannerLines()) log(l);
    log(`${c(240)}  Version ${c(213)}${version}${R}`);
    log('');
}

/** Narrow (<= 34 columns) banner that fits phone consoles. */
export function vfxMiniBannerLines(): string[] {
    const art = [
        '╦  ╦╔═╗═╗ ╦  ╔═╗╔═╗╔╗╔╔═╗╦  ',
        '╚╗╔╝╠╣ ╔╩╦╝  ╠═╝╠═╣║║║║╣ ║  ',
        ' ╚╝ ╚  ╩ ╚═  ╩  ╩ ╩╝╚╝╚═╝╩═╝',
    ];
    return [
        ...art.map((l, i) => `${c([135, 171, 213][i])}${l}${R}`),
        `${c(141)} by ${c(213)}SOURAJITVFX${c(141)} • ${c(177)}VFX STUDIO${R}`,
    ];
}
