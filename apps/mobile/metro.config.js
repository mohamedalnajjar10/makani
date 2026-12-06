const {getDefaultConfig} = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

if (process.platform === 'win32') {
  config.maxWorkers = 2;
}

// Keep Metro from watching backend-only workspaces and deep server-only dependencies on Windows.
const ignored = [
  /[/\\]apps[/\\](?:api|web|admin)[/\\].*/,
  /[/\\]packages[/\\](?:database|ui)[/\\].*/,
  /[/\\]node_modules[/\\](?:@opentelemetry|@nestjs|@playwright|playwright|next|@next|@testcontainers|drizzle-kit|orval|typescript|eslint|turbo|knip|dependency-cruiser)[/\\].*/,
];

config.resolver.blockList = Array.isArray(config.resolver.blockList)
  ? [...config.resolver.blockList, ...ignored]
  : config.resolver.blockList
    ? [config.resolver.blockList, ...ignored]
    : ignored;

module.exports = config;
