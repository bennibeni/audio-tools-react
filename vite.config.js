import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {audioApi} from './server.js';

export default defineConfig({
  plugins: [react(), audioApi()],
  publicDir: false,
  server: {host: '127.0.0.1', port: 5173, strictPort: true},
  preview: {host: '127.0.0.1'},
});
