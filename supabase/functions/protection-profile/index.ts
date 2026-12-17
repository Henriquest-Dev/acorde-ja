// Serve o perfil de proteção do iPhone/Mac com o tipo que o Safari reconhece
// (application/x-apple-aspen-config). O GitHub Pages serve-o como ficheiro genérico.
// Público e sem dados pessoais: o mesmo perfil para todos.
const PROFILE = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n<plist version=\"1.0\">\n<dict>\n  <key>PayloadContent</key>\n  <array>\n    <dict>\n      <key>DNSSettings</key>\n      <dict>\n        <key>DNSProtocol</key>\n        <string>HTTPS</string>\n        <key>ServerURL</key>\n        <string>https://doh.cleanbrowsing.org/doh/family-filter/</string>\n        <key>ServerAddresses</key>\n        <array>\n          <string>185.228.168.168</string>\n          <string>185.228.169.168</string>\n          <string>2a0d:2a00:1::</string>\n          <string>2a0d:2a00:2::</string>\n        </array>\n      </dict>\n      <key>PayloadDescription</key>\n      <string>Filtra sites adultos em todo o aparelho (Wi-Fi e dados m\u00f3veis).</string>\n      <key>PayloadDisplayName</key>\n      <string>offly \u00b7 Filtro de DNS</string>\n      <key>PayloadIdentifier</key>\n      <string>app.offly.protection.dns</string>\n      <key>PayloadType</key>\n      <string>com.apple.dnsSettings.managed</string>\n      <key>PayloadUUID</key>\n      <string>8EBA4E5E-D9F4-4D39-94FC-8A322807BA00</string>\n      <key>PayloadVersion</key>\n      <integer>1</integer>\n    </dict>\n  </array>\n  <key>PayloadDescription</key>\n  <string>Prote\u00e7\u00e3o do offly: bloqueia sites adultos, proxies e VPNs de contorno em todo o aparelho, em qualquer navegador ou app. Para remover: Defini\u00e7\u00f5es &gt; Geral &gt; VPN e gest\u00e3o de dispositivos.</string>\n  <key>PayloadDisplayName</key>\n  <string>offly \u00b7 Prote\u00e7\u00e3o</string>\n  <key>PayloadIdentifier</key>\n  <string>app.offly.protection</string>\n  <key>PayloadOrganization</key>\n  <string>offly</string>\n  <key>PayloadRemovalDisallowed</key>\n  <false/>\n  <key>PayloadType</key>\n  <string>Configuration</string>\n  <key>PayloadUUID</key>\n  <string>926C8CEA-E11A-487B-B18B-9A10CD5E437F</string>\n  <key>PayloadVersion</key>\n  <integer>1</integer>\n</dict>\n</plist>\n";

Deno.serve((req) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('method_not_allowed', { status: 405 });
  return new Response(req.method === 'HEAD' ? null : PROFILE, {
    headers: {
      'content-type': 'application/x-apple-aspen-config',
      'content-disposition': 'attachment; filename="offly.mobileconfig"',
      'cache-control': 'public, max-age=3600',
      'x-content-type-options': 'nosniff',
    },
  });
});
