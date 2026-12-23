import serverless from 'serverless-http';
import { createExpressApp } from '../../server/app.ts';

const expressApp = createExpressApp();

export const handler = serverless(expressApp, {
  binary: ['image/*', 'application/octet-stream'],
});
