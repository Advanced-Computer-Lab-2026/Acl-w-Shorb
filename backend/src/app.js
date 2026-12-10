// Express app setup. Kept separate from server.js so the app can be imported without starting it.
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import routes from './routes/index.js';
import whatsappWebhook from './routes/whatsappWebhook.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';

const app = express();

// cors first so even error responses (e.g. bad JSON) reach the browser.
// credentials: true lets the browser send the auth cookie from the React app.
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173', credentials: true }));
// Meta signs the original JSON bytes, so this route parses its own request body.
app.use('/api/whatsapp/webhook', whatsappWebhook);
app.use(express.json());
app.use(cookieParser()); // puts the login cookie in req.cookies

app.use('/api', routes);

// Must stay last: unknown routes, then every thrown error.
app.use(notFound);
app.use(errorHandler);

export default app;
