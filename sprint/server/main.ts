import { createServer } from 'node:http';
import { createApi } from './api';
import { DATA } from './paths';

const PORT = Number(process.env.SPRINT_PORT ?? 5620);

const api = createApi(DATA, { onQuit: () => process.exit(0) });

const server = createServer({ requestTimeout: 0 }, (req, res) => {
  // Tiwi's window shows everything: the engine only answers /api
  void api.handle(req, res, () => res.writeHead(404).end());
});
server.on('error', (e) => {
  console.error(`Tiwi ne peut pas démarrer : ${e.message}`);
  process.exit(1);
});
server.listen(PORT, '127.0.0.1', () => console.log(`Tiwi : http://127.0.0.1:${PORT}`));
