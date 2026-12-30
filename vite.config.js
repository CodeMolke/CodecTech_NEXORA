import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig(({mode})=>({resolve:{alias:{'nexora-backend':mode==='firebase'?'/src/cloud.js':'/src/local.js'}},plugins:[react()],server:{port:5173,proxy:{'/api':{target:'http://127.0.0.1:4000',changeOrigin:false},'/socket.io':{target:'http://127.0.0.1:4000',ws:true,changeOrigin:false}}}}));
