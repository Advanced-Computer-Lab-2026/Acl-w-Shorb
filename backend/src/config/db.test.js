// Connection configuration tests only: no network, database records or .env changes.
// Run from backend/: node --test src/config/db.test.js
import { beforeEach, afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { Resolver } from 'node:dns/promises';
import mongoose from 'mongoose';
import connectDB from './db.js';

const srvUri = 'mongodb+srv://test%40user:p%3Aa%2Fss@cluster.example.mongodb.net/my_database?retryWrites=true&w=majority&appName=ACL%20Project';
const servers = [
  { name: 'shard-00.example.mongodb.net', port: 27017 },
  { name: 'shard-01.example.mongodb.net', port: 27017 },
];
let connectedUris;

beforeEach(() => {
  connectedUris = [];
  mock.method(mongoose, 'connect', async (uri) => { connectedUris.push(uri); });
  mock.method(Resolver.prototype, 'resolveTxt', async () => { throw Object.assign(new Error('timeout'), { code: 'ETIMEOUT' }); });
  mock.method(Resolver.prototype, 'resolveSrv', async (host) => {
    assert.equal(host, '_mongodb._tcp.cluster.example.mongodb.net');
    return servers;
  });
  mock.method(console, 'warn', () => {});
});
afterEach(() => mock.restoreAll());

test('a TXT timeout uses every SRV server and preserves credentials, database and options', async () => {
  const connection = await connectDB(srvUri);
  assert.equal(connection, mongoose.connection);
  assert.equal(connectedUris.length, 1);
  const [base, query] = connectedUris[0].split('?');
  assert.equal(base, 'mongodb://test%40user:p%3Aa%2Fss@shard-00.example.mongodb.net:27017,shard-01.example.mongodb.net:27017/my_database');
  const options = new URLSearchParams(query);
  assert.equal(options.get('tls'), 'true');
  assert.equal(options.get('authSource'), 'admin');
  assert.equal(options.get('retryWrites'), 'true');
  assert.equal(options.get('w'), 'majority');
  assert.equal(options.get('appName'), 'ACL Project');
  assert.equal(options.has('directConnection'), false, 'must retain replica-set discovery');
});

test('healthy Atlas DNS keeps the original SRV connection string', async () => {
  mock.method(Resolver.prototype, 'resolveTxt', async () => [['authSource=admin']]);
  const resolveSrv = mock.method(Resolver.prototype, 'resolveSrv', () => assert.fail('No fallback needed'));
  await connectDB(srvUri);
  assert.deepEqual(connectedUris, [srvUri]);
  assert.equal(resolveSrv.mock.callCount(), 0);
});

test('missing TXT records and non-timeout DNS failures are left to the driver', async () => {
  for (const code of ['ENODATA', 'ENOTFOUND', 'ECONNREFUSED']) {
    mock.method(Resolver.prototype, 'resolveTxt', async () => { throw Object.assign(new Error('DNS error'), { code }); });
    await connectDB(srvUri);
  }
  assert.deepEqual(connectedUris, [srvUri, srvUri, srvUri]);
});

test('standard URIs and non-Atlas SRV URIs are not changed or probed', async () => {
  const txt = mock.method(Resolver.prototype, 'resolveTxt', () => assert.fail('Do not probe unrelated connections'));
  for (const uri of ['mongodb://localhost:27017/test', 'mongodb+srv://user:password@cluster.example.org/db']) {
    await connectDB(uri);
    assert.equal(connectedUris.at(-1), uri);
  }
  assert.equal(txt.mock.callCount(), 0);
});

test('explicit auth, TLS and replica-set options are preserved, including mixed-case keys', async () => {
  await connectDB(`${srvUri}&AuthSource=custom&TLS=true&replicaSet=atlas-test`);
  const options = new URLSearchParams(connectedUris[0].split('?')[1]);
  assert.equal(options.get('AuthSource'), 'custom');
  assert.equal(options.get('TLS'), 'true');
  assert.equal(options.has('authSource'), false);
  assert.equal(options.has('tls'), false);
  assert.equal(options.get('replicaSet'), 'atlas-test');
});

test('SRV-only options are used for discovery and removed from the standard URI', async () => {
  mock.method(Resolver.prototype, 'resolveSrv', async (host) => {
    assert.equal(host, '_custom._tcp.cluster.example.mongodb.net');
    return servers;
  });
  await connectDB(`${srvUri}&srvServiceName=custom&srvMaxHosts=0`);
  const options = new URLSearchParams(connectedUris[0].split('?')[1]);
  assert.equal(options.has('srvServiceName'), false);
  assert.equal(options.has('srvMaxHosts'), false);
});

test('invalid, empty or unrelated SRV server lists cannot be used to connect', async () => {
  for (const records of [[], [{ name: 'unrelated.example.org', port: 27017 }], [{ name: servers[0].name, port: 0 }]]) {
    mock.method(Resolver.prototype, 'resolveSrv', async () => records);
    await assert.rejects(connectDB(srvUri), /invalid server list/);
  }
  assert.equal(connectedUris.length, 0);
});

test('connection failures still propagate instead of triggering more fallbacks', async () => {
  const failure = new Error('Authentication failed');
  mock.method(mongoose, 'connect', async () => { throw failure; });
  await assert.rejects(connectDB(srvUri), (err) => err === failure);
});

test('an empty URI fails before querying DNS or connecting', async () => {
  await assert.rejects(connectDB(''), /MONGO_URI is not set/);
  assert.equal(connectedUris.length, 0);
});
