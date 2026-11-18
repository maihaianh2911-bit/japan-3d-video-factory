import {Config} from '@remotion/cli/config';

// Used by the Studio and the CLI (npx remotion render). The pipeline renders with tools/render.mjs, which sets the
// same options itself: the software WebGL of Chrome (--gl=angle, no GPU needed) and JPEG frames.
Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(92);
Config.setChromiumOpenGlRenderer('angle');
Config.setCodec('h264');
Config.setPixelFormat('yuv420p');
Config.setOverwriteOutput(true);
