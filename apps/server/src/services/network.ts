import os from 'os';
import net from 'net';

export function getLanAddresses(): { name: string; address: string }[] {
  return Object.entries(os.networkInterfaces()).flatMap(([name, interfaces]) =>
    (interfaces || [])
      .filter((entry) => entry.family === 'IPv4' && !entry.internal)
      .map((entry) => ({ name, address: entry.address }))
  );
}

export function getRequestProxyHost(localAddress: string | undefined, port: number): string {
  const address = localAddress?.replace(/^::ffff:/, '');
  const host = address && net.isIPv4(address) ? address : '127.0.0.1';
  return `${host}:${port}`;
}
