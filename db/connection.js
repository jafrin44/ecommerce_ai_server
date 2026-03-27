/**
 * Database Connection Module
 * Handles MongoDB connection using Mongoose with enterprise-level configurations
 * Falls back to in-memory MongoDB for development if local MongoDB is not available
 */

const mongoose = require('mongoose');

// In-memory MongoDB for development (auto-starts if no local MongoDB)
let mongod = null;

/**
 * Start in-memory MongoDB (for development only)
 */
const startInMemoryDB = async () => {
  const { MongoMemoryServer } = require('mongodb-memory-server');
  mongod = await MongoMemoryServer.create();
  const uri = mongod.getUri();
  console.log('Using in-memory MongoDB for development');
  return uri;
};

/**
 * Connect to MongoDB Database
 * @returns {Promise<void>}
 */
const connectDB = async () => {
  try {
    let mongoURI = process.env.MONGODB_URI;

    // Check if using local MongoDB
    const isLocalDB = mongoURI.includes('localhost') || mongoURI.includes('127.0.0.1');
    
    if (isLocalDB) {
      try {
        // Try local MongoDB first with short timeout
        await mongoose.connect(mongoURI, {
          dbName: process.env.DB_NAME || 'ecommerseai',
          serverSelectionTimeoutMS: 3000,
        });
        await mongoose.connection.close();
        
        // If successful, reconnect with full options
        await mongoose.connect(mongoURI, {
          dbName: process.env.DB_NAME || 'ecommerseai',
          maxPoolSize: 10,
          serverSelectionTimeoutMS: 5000,
          socketTimeoutMS: 45000,
        });
      } catch (localError) {
        // Local MongoDB not available, use in-memory
        console.log('Local MongoDB not found, starting in-memory database...');
        mongoURI = await startInMemoryDB();
        await mongoose.connect(mongoURI);
      }
    } else {
      // Production/Atlas connection with fallback
      try {
        await mongoose.connect(mongoURI, {
          dbName: process.env.DB_NAME || 'ecommerseai',
          maxPoolSize: 10,
          serverSelectionTimeoutMS: 10000, // 10 seconds for Atlas
          socketTimeoutMS: 45000,
          retryWrites: true,
          w: 'majority'
        });
      } catch (atlasError) {
        console.log('Atlas connection failed, falling back to in-memory database...');
        console.log('Error:', atlasError.message);
        mongoURI = await startInMemoryDB();
        await mongoose.connect(mongoURI);
      }
    }

    console.log(`MongoDB Connected: ${mongoose.connection.host}`);
    console.log(`Database Name: ${mongoose.connection.name}`);

    // Handle connection events
    mongoose.connection.on('error', (err) => {
      console.error(`MongoDB connection error: ${err}`);
    });

    mongoose.connection.on('disconnected', () => {
      console.warn('MongoDB disconnected. Attempting to reconnect...');
    });

    mongoose.connection.on('reconnected', () => {
      console.log('MongoDB reconnected successfully');
    });

    // Graceful shutdown
    process.on('SIGINT', async () => {
      await mongoose.connection.close();
      if (mongod) {
        await mongod.stop();
      }
      console.log('MongoDB connection closed through app termination');
      process.exit(0);
    });

  } catch (error) {
    console.error(`Database Connection Error: ${error.message}`);
    process.exit(1);
  }
};

module.exports = connectDB;
