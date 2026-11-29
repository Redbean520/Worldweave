import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import packageInfo from './package.json' with {type:'json'};
import {stagePlanetWorkspace} from './scripts/build/planet-workspace.mjs';

export default defineConfig(({command, mode}) => ({
  define:{__WORLDWEAVE_VERSION__:JSON.stringify(packageInfo.version)},
  plugins:[react()], base:'./',
  server:{port:1420, strictPort:true, watch:{ignored:['**/src-tauri/target/**', '**/test-results/**', '**/.local-deps/**']}},
  clearScreen:false,
  publicDir:mode === 'test' ? false : stagePlanetWorkspace(command),
}));
