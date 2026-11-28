import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import {stagePlanetWorkspace} from './planet-workspace.mjs';

export default defineConfig(({command, mode}) => ({
  plugins:[react()], base:'./', server:{port:1420,strictPort:true}, clearScreen:false,
  publicDir:mode === 'test' ? false : stagePlanetWorkspace(command),
}));
