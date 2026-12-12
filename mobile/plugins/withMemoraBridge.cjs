// Opt-in, local prebuild only. No gateway credentials or private keys enter the mobile tree.
const {X509Certificate} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {withAndroidManifest, withDangerousMod, AndroidConfig} = require('expo/config-plugins');

function loadBridge(folder) {
  const read = file => fs.readFileSync(path.join(folder, file));
  const host = read('address').toString().trim().match(/^([\d.]+):(?:8443|18443)$/)?.[1];
  if (!host || !/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(host)) {
    throw Error('Use a private Memora phone bridge address.');
  }
  const ca = new X509Certificate(read('Memora.cer'));
  const leaf = new X509Certificate(read('device.pem'));
  if (!ca.ca || !leaf.checkIP(host) || !leaf.verify(ca.publicKey)
      || Date.parse(leaf.validTo) <= Date.now() || Date.parse(ca.validTo) <= Date.now()) {
    throw Error('Check the Memora bridge certificate and address.');
  }
  return {host, certificate: ca.raw};
}

module.exports = function withMemoraBridge(config) {
  const folder = process.env.MEMORA_ANDROID_BRIDGE;
  if (!folder) return config;
  config = withAndroidManifest(config, current => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(current.modResults);
    app.$['android:networkSecurityConfig'] = '@xml/memora_network_security_config';
    return current;
  });
  return withDangerousMod(config, ['android', async current => {
    const {host, certificate} = loadBridge(folder);
    const resources = path.join(current.modRequest.platformProjectRoot, 'app/src/main/res');
    for (const kind of ['raw', 'xml']) fs.mkdirSync(path.join(resources, kind), {recursive:true});
    fs.writeFileSync(path.join(resources, 'raw/memora_ca.cer'), certificate);
    fs.writeFileSync(path.join(resources, 'xml/memora_network_security_config.xml'),
`<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <domain-config cleartextTrafficPermitted="false">
    <domain includeSubdomains="false">${host}</domain>
    <trust-anchors>
      <certificates src="@raw/memora_ca" />
    </trust-anchors>
  </domain-config>
</network-security-config>
`);
    return current;
  }]);
};
