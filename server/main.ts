// server/main.ts
import { serve } from '@hono/node-server';
import { createNodeWebSocket } from '@hono/node-ws';
import { networkInterfaces } from 'os';
import { initDb, getActiveMatches } from './infra/db';
import { getCourt } from './infra/StateStore';
import { createApp } from './api/index';
import { createWsRoute } from './api/routes/ws';

const PORT = Number(process.env['PORT'] ?? 9000);

// Initialise DB first — everything else depends on it
await initDb();

// Rehydrate in-memory court state from DB (survives tsx watch restarts)
for (const { courtId, matchId, config } of getActiveMatches()) {
  try {
    getCourt(courtId).startMatch(config, matchId);
    console.log(`  ♻  Restored match ${matchId} on court ${courtId}`);
  } catch { /* invalid courtId, skip */ }
}

const app = createApp();
const { injectWebSocket, upgradeWebSocket } = createNodeWebSocket({ app });
app.route('/ws', createWsRoute(upgradeWebSocket));

const server = serve({ fetch: app.fetch, port: PORT }, (info) => {
  const ips = getLocalIPs();

  console.log('\n🥒  The Pickle Podium  v2');
  console.log('─'.repeat(42));
  console.log(`   Local:    http://localhost:${info.port}`);
  ips.forEach(ip => console.log(`   Network:  http://${ip}:${info.port}`));
  console.log('');
  console.log('   Referee (court 1):');
  ips.forEach(ip => console.log(`     http://${ip}:${info.port}/?role=referee&court=1`));
  console.log('   Scoreboard (court 1):');
  ips.forEach(ip => console.log(`     http://${ip}:${info.port}/?role=scoreboard&court=1`));
  console.log('─'.repeat(42));
  console.log('');
});

injectWebSocket(server);

function getLocalIPs(): string[] {
  return Object.values(networkInterfaces())
    .flat()
    .filter((i): i is NonNullable<typeof i> => !!i && i.family === 'IPv4' && !i.internal)
    .map(i => i.address);
}