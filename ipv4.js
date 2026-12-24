'use strict';

const IPv4 = (() => {
    const octet = '(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
    const pattern = new RegExp(`^${octet}(\\.${octet}){3}$`);
    const isValidIP = (ip) => typeof ip === 'string' && pattern.test(ip.trim());
    const ipToLong = (ip) => isValidIP(ip)
        ? ip.split('.').reduce((acc, octet) => (acc << 8) + Number(octet), 0) >>> 0
        : 0;
    const maskPrefix = (mask) => {
        if (!isValidIP(mask)) return -1;
        const bits = ipToLong(mask).toString(2).padStart(32, '0');
        return /^1*0*$/.test(bits) ? bits.lastIndexOf('1') + 1 : -1;
    };
    const selectStaticRoute = (target, routes) => {
        if (!isValidIP(target)) return undefined;
        const ip = ipToLong(target);
        let best, bestPrefix = -1;
        for (const route of routes) {
            const prefix = maskPrefix(route.mask);
            if (prefix <= bestPrefix || !isValidIP(route.dest) || !isValidIP(route.nextHop)) continue;
            const mask = ipToLong(route.mask);
            const destination = ipToLong(route.dest);
            if (((destination & mask) >>> 0) !== destination || ((ip & mask) >>> 0) !== destination) continue;
            best = route;
            bestPrefix = prefix;
        }
        return best;
    };
    return { isValidIP, ipToLong, maskPrefix, selectStaticRoute };
})();
