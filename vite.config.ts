import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import {stagePlanetWorkspace} from './scripts/build/planet-workspace.mjs';

export default defineConfig(({command, mode}) => ({
  plugins:[react()], base:'./',
  server:{port:1420, strictPort:true, watch:{ignored:['**/src-tauri/target/**', '**/test-results/**', '**/.local-deps/**']}},
  clearScreen:false,
  publicDir:mode === 'test' ? false : stagePlanetWorkspace(command),
}));
