const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Restrict to single worker to prevent Node 24 Windows worker fork memory crash
config.maxWorkers = 1;

module.exports = config;
