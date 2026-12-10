import fs from 'fs';
import path from 'path';
import { createPrivateKey, createPublicKey, randomUUID, X509Certificate } from 'crypto';
import mockttp from 'mockttp';

export interface CertificateAuthority {
  key: string;
  cert: string;
}

function readCertificateAuthority(filePath: string): CertificateAuthority {
  const data: unknown = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (!data || typeof data !== 'object' || !('key' in data) || !('cert' in data) ||
      typeof data.key !== 'string' || typeof data.cert !== 'string') {
    throw new Error(`Invalid CA file: ${filePath}`);
  }
  const certificate = new X509Certificate(data.cert);
  const publicKey = createPublicKey(createPrivateKey(data.key));
  if (!certificate.ca || !certificate.publicKey.equals(publicKey)) {
    throw new Error(`CA certificate and private key do not match: ${filePath}`);
  }
  return { key: data.key, cert: data.cert };
}

export async function loadCertificateAuthority(
  filePath = process.env.CA_PATH || path.join(process.cwd(), '.chameleoproxy', 'ca.json')
): Promise<CertificateAuthority> {
  const resolvedPath = path.resolve(filePath);
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true, mode: 0o700 });
  if (fs.existsSync(resolvedPath)) return readCertificateAuthority(resolvedPath);

  const ca = await mockttp.generateCACertificate();
  const temporaryPath = `${resolvedPath}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporaryPath, JSON.stringify(ca), { mode: 0o600, flag: 'wx' });
    try {
      fs.linkSync(temporaryPath, resolvedPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
    return readCertificateAuthority(resolvedPath);
  } finally {
    if (fs.existsSync(temporaryPath)) fs.unlinkSync(temporaryPath);
  }
}
