const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);
// The types and date helpers in ../shared are used by the server and the website too. This app is not an npm
// workspace (the website needs React 18, Expo needs React 19), so Metro has to be told about that folder.
config.watchFolders = [...(config.watchFolders ?? []), path.resolve(__dirname, '../shared/src')];

module.exports = config;
