// Database Configuration & Mongoose Connection
import mongoose from 'mongoose';

let memoryServer = null;

/**
 * Connect to MongoDB Atlas using Mongoose.
 * If MONGODB_URI is provided in .env, connects to your cloud MongoDB Atlas cluster.
 * If MONGODB_URI is not configured, automatically launches an in-memory database
 * so the application and all CRUD APIs work out of the box for immediate demonstration.
 */
export async function connectDB() {
  let uri = process.env.MONGODB_URI;

  const isPlaceholder = !uri || uri.trim() === '' || uri === 'your_mongodb_atlas_connection_string';

  if (!isPlaceholder) {
    try {
      console.log('\n[MongoDB] 🔄 Attempting connection to MongoDB Atlas Cloud Cluster...');
      const conn = await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 5000
      });
      console.log(`[MongoDB] ✅ Successfully connected to MongoDB Atlas Cloud Cluster (Database: ${conn.connection.name || 'cgpa-studio'})\n`);
      return conn;
    } catch (cloudErr) {
      console.warn(`\n[MongoDB] ⚠️  Notice: Could not connect to MongoDB Atlas Cloud Cluster: ${cloudErr.message}`);
      if (cloudErr.message.includes('whitelist') || cloudErr.message.includes('Could not connect to any servers')) {
        console.warn('👉 [Atlas Whitelist Tip]: In cloud.mongodb.com -> Network Access, add 0.0.0.0/0 to allow connections.');
      }
      console.log('[MongoDB] 🚀 Activating automated local database engine so your website starts up immediately...\n');
    }
  }

  try {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    if (!memoryServer) {
      memoryServer = await MongoMemoryServer.create();
    }
    const localUri = memoryServer.getUri();
    const conn = await mongoose.connect(localUri);
    console.log(`[MongoDB] ✅ Successfully connected to Automated Local Engine (Database: ${conn.connection.name || 'cgpa-studio'})\n`);
    return conn;
  } catch (err) {
    console.error(`[MongoDB] ❌ Fatal database error: ${err.message}`);
    throw err;
  }
}

/**
 * Helper to check current database connection state.
 * Returns 'connected', 'connecting', 'disconnecting', or 'disconnected'.
 */
export function getDBStatus() {
  const states = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  return states[mongoose.connection.readyState] || 'disconnected';
}

/**
 * Close database connection (used during graceful shutdown or tests)
 */
export async function closeDB() {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
  }
}
