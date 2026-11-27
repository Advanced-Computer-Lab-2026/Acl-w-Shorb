import test from 'node:test';
import assert from 'node:assert/strict';
import { mongoDatabaseName, withMongoDatabase } from './mongoUri.js';

test('replaces the database in an Atlas SRV URI and preserves options', () => {
  assert.equal(
    withMongoDatabase('mongodb+srv://user:pass@cluster.example/original?retryWrites=true&w=majority', 'fixture-db'),
    'mongodb+srv://user:pass@cluster.example/fixture-db?retryWrites=true&w=majority',
  );
});

test('replaces the database in a multi-host replica-set URI', () => {
  assert.equal(
    withMongoDatabase('mongodb://user:pass@one.example:27017,two.example:27017/old?replicaSet=rs0&authSource=admin', 'fixture-db'),
    'mongodb://user:pass@one.example:27017,two.example:27017/fixture-db?replicaSet=rs0&authSource=admin',
  );
});

test('adds a database when the URI has no path and rejects malformed input', () => {
  assert.equal(withMongoDatabase('mongodb://localhost?directConnection=true', 'fixture-db'), 'mongodb://localhost/fixture-db?directConnection=true');
  assert.throws(() => withMongoDatabase('not-a-uri', 'fixture-db'), /valid MongoDB/);
});

test('reads the database from single-host and replica-set URIs', () => {
  assert.equal(mongoDatabaseName('mongodb+srv://user:pass@cluster.example/usms_notification_ui?retryWrites=true'), 'usms_notification_ui');
  assert.equal(mongoDatabaseName('mongodb://user:pass@one.example,two.example/usms_notification_ui_x?replicaSet=rs0'), 'usms_notification_ui_x');
  assert.equal(mongoDatabaseName('mongodb://localhost?directConnection=true'), '');
});
