import { defineConfig } from 'astro/config';
import fs from 'node:fs';
import path from 'node:path';
import cfg from './site.config.mjs';

// Local preview only: serve audio from ..\work\media\<workSite> when AUDIO_BASE=/local-media (npm run dev does this).
const localMedia = {
  name: 'local-media',
  configureServer(server) {
    const root = path.resolve(`../work/media/${cfg.workSite}`);
    server.middlewares.use('/local-media', (req, res, next) => {
      const p = path.join(root, decodeURIComponent(req.url.split('?')[0]));
      if (!p.startsWith(root) || !fs.existsSync(p)) return next();
      const size = fs.statSync(p).size;
      const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Accept-Ranges', 'bytes');
      if (range) {
        const start = range[1] ? +range[1] : 0, end = range[2] ? +range[2] : size - 1;
        res.statusCode = 206;
        res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
        res.setHeader('Content-Length', end - start + 1);
        return fs.createReadStream(p, { start, end }).pipe(res);
      }
      res.setHeader('Content-Length', size);
      fs.createReadStream(p).pipe(res);
    });
  },
};

export default defineConfig({
  site: cfg.siteUrl,
  // For testing on <user>.github.io/<repo>/ set BASE_PATH=/<repo>/ (Phase 6a); the real site uses "/".
  base: process.env.BASE_PATH || '/',
  trailingSlash: 'always',
  build: { format: 'directory' },
  vite: { plugins: [localMedia] },
});
