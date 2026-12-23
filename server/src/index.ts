import { createPokerServer } from './app.js';
import { SERVER_CONFIG } from './config.js';

export { createPokerServer, type PokerServerBundle } from './app.js';

const { httpServer } = createPokerServer();
httpServer.listen(SERVER_CONFIG.port, '0.0.0.0', () => {
  console.log(
    `PokerGame server listening on http://0.0.0.0:${SERVER_CONFIG.port}`
  );
});
