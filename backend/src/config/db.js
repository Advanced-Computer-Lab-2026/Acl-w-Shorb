import mongoose from 'mongoose';
import { Resolver } from 'node:dns/promises';

async function connectionUri(uri) {
  if (!uri.startsWith('mongodb+srv://')) return uri;
  const parsed = new URL(uri);
  if (!parsed.hostname.endsWith('.mongodb.net')) return uri;

  const resolver = new Resolver({ timeout: 2500, tries: 1 });
  try {
    await resolver.resolveTxt(parsed.hostname);
    return uri;
  } catch (err) {
    // A missing TXT record is valid; only work around the observed network timeout.
    if (err.code !== 'ETIMEOUT') return uri;
  }

  const options = parsed.searchParams;
  const optionKey = (name) => [...options.keys()].find((key) => key.toLowerCase() === name);
  const service = options.get(optionKey('srvservicename')) || 'mongodb';
  const records = await resolver.resolveSrv(`_${service}._tcp.${parsed.hostname}`);
  const parentDomain = parsed.hostname.slice(parsed.hostname.indexOf('.') + 1);
  if (!records.length || records.some(({ name, port }) =>
    !name.toLowerCase().endsWith(`.${parentDomain}`) || !Number.isInteger(port) || port < 1 || port > 65535)) {
    throw new Error('Atlas DNS returned an invalid server list.');
  }

  // Atlas supplies authSource=admin via TXT. Standard seed lists retain replica-set discovery.
  if (!optionKey('authsource')) options.set('authSource', 'admin');
  if (!optionKey('tls') && !optionKey('ssl')) options.set('tls', 'true');
  for (const key of [...options.keys()]) {
    if (['srvservicename', 'srvmaxhosts'].includes(key.toLowerCase())) options.delete(key);
  }
  const credentials = parsed.username ? `${parsed.username}:${parsed.password}@` : '';
  const hosts = records.map(({ name, port }) => `${name}:${port}`).join(',');
  console.warn('Atlas TXT DNS lookup timed out; using its standard server list.');
  return `mongodb://${credentials}${hosts}${parsed.pathname || '/'}?${options}`;
}

/** Connects to MongoDB using MONGO_URI from backend/.env. */
export default async function connectDB(uri = process.env.MONGO_URI) {
  if (!uri) throw new Error('MONGO_URI is not set. Add it to backend/.env');
  await mongoose.connect(await connectionUri(uri));
  return mongoose.connection;
}
