// Services FiveM scripts normally talk to. Sending data anywhere else is not proof of anything,
// but it is worth a look. Extend the list with "knownHosts" in the configuration.
const KNOWN = [
  'discord.com', 'discordapp.com', 'cfx.re', 'fivem.net', 'github.com', 'githubusercontent.com', 'tebex.io',
  'steampowered.com', 'steamcommunity.com', 'ip-api.com', 'proxycheck.io', 'scamalytics.com', 'imgur.com',
  'fivemanage.com', 'fivemerr.com', 'localhost', '127.0.0.1',
];

function hostOf(url) {
  const m = /^https?:\/\/(?:[^@/\s]*@)?([^/:\s?#]+)/i.exec(url);
  return m ? m[1].toLowerCase() : null;
}

function isKnown(host, extra) {
  return KNOWN.concat(extra || []).some((k) => host === k || host.endsWith('.' + k));
}

function isAddress(host) {
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host);
}

module.exports = { KNOWN, hostOf, isKnown, isAddress };
