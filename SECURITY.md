# Security

Report vulnerabilities privately to info@meteotrust.ru. Do not include passwords, API keys, personal coordinates or account data in public issues. This integration accepts API keys only through its configuration UI.

## Tablet controls (0.2.0)

Tablet HTTP accepts only a configured RFC1918 IPv4, a fixed command route and a 64-hex key stored as a credential. No redirects or message-defined destinations. Use the APK sender-IP allowlist and keep HTTP inside a trusted LAN. MQTT supports verified TLS and separate broker credentials. Give each tablet a unique topic and restrict broker ACLs. Controls use non-retained QoS 0 without replay after disconnection, and MQTT requires a recent live state. An accepted command is not proof of foreground app state. Broker or LAN administrator access is trusted; this integration is not an authentication boundary against a compromised broker.
