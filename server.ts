// Root runtime entry bridge for AI Studio / `tsx server.ts`.
// All backend implementation lives under ./backend/node-express/ and ./backend/java-spring/.
import 'dotenv/config';
import './backend/node-express/app.ts';
