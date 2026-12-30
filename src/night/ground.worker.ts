import { paintGround, type Word } from './groundPaint';

/** The ground's own thread (`ground.ts`): the canvas comes first, then what the page says. */
let paint: ReturnType<typeof paintGround> = null;
onmessage = ({ data }: MessageEvent<Word | OffscreenCanvas>) => {
  if (!(data instanceof OffscreenCanvas)) return paint?.(data);
  paint = paintGround(data, () => postMessage('lost'), () => postMessage('there'));
  if (!paint) postMessage('none');
};
