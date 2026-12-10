// Expo SDK 54 detects the pnpm workspace on its own; this file only exists to make that explicit.
const { getDefaultConfig } = require('expo/metro-config');
module.exports = getDefaultConfig(__dirname);
