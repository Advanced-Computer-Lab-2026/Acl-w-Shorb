// WHATWG URL cannot parse the comma-separated authority used by direct MongoDB replica-set URIs.
export function withMongoDatabase(uri, databaseName) {
  if (typeof uri !== 'string' || typeof databaseName !== 'string' || !databaseName.trim()) {
    throw new TypeError('A MongoDB URI and database name are required.');
  }
  const match = /^(mongodb(?:\+srv)?:\/\/[^/?]+)(?:\/[^?]*)?(\?.*)?$/.exec(uri);
  if (!match) throw new TypeError('MONGO_URI is not a valid MongoDB connection URI.');
  return `${match[1]}/${encodeURIComponent(databaseName)}${match[2] || ''}`;
}

export function mongoDatabaseName(uri) {
  if (typeof uri !== 'string') throw new TypeError('A MongoDB URI is required.');
  const match = /^mongodb(?:\+srv)?:\/\/[^/?]+(?:\/([^?]*))?(?:\?.*)?$/.exec(uri);
  if (!match) throw new TypeError('MONGO_URI is not a valid MongoDB connection URI.');
  return decodeURIComponent(match[1] || '');
}
