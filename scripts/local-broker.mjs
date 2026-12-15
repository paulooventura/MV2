#!/usr/bin/env node
// A local PeerJS broker, for running the online probe with no internet:
//   npm i --no-save peer express
//   node scripts/local-broker.mjs            (listens on 127.0.0.1:9000)
//   node scripts/probe-online-journey.mjs --broker 127.0.0.1:9000
// Rooms on it never touch the public PeerJS broker or the Supabase relay.
import http from 'node:http';
import express from 'express';
import { ExpressPeerServer } from 'peer';

const PORT = Number(process.env.PORT || 9000);
const HOST = process.env.HOST || '127.0.0.1';
const app = express();
const server = http.createServer(app);
app.use('/', ExpressPeerServer(server, { path: '/', key: 'peerjs', allow_discovery: false, alive_timeout: 60000 }));
server.listen(PORT, HOST, () => console.log(`PeerJS broker on http://${HOST}:${PORT}/`));
