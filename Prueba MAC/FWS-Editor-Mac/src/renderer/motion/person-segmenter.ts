import { FilesetResolver, ImageSegmenter } from '@mediapipe/tasks-vision';

let segmenterPromise: Promise<ImageSegmenter | null> | null = null;
let segmenterFailed = false;
let lastVideoTsMs = 0;

function getMediapipePaths(): { wasmUrl: string; modelUrl: string } {
  const isElectron =
    typeof window !== 'undefined' && Boolean(window.lumacut);
  if (isElectron) {
    return {
      wasmUrl: 'fws-media://app-asset/mediapipe/wasm',
      modelUrl: 'fws-media://app-asset/mediapipe/selfie_segmenter.tflite'
    };
  }
  return {
    wasmUrl: './mediapipe/wasm',
    modelUrl: './mediapipe/selfie_segmenter.tflite'
  };
}

export async function getPersonSegmenter(): Promise<ImageSegmenter | null> {
  if (segmenterFailed) {
    return null;
  }
  if (segmenterPromise) {
    return segmenterPromise;
  }

  segmenterPromise = (async () => {
    const { wasmUrl, modelUrl } = getMediapipePaths();
    try {
      const vision = await FilesetResolver.forVisionTasks(wasmUrl);
      return await ImageSegmenter.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: modelUrl,
          delegate: 'CPU'
        },
        runningMode: 'VIDEO',
        outputCategoryMask: false,
        outputConfidenceMasks: true
      });
    } catch (err) {
      console.warn('MediaPipe ImageSegmenter unavailable:', err);
      segmenterFailed = true;
      return null;
    }
  })();

  return segmenterPromise;
}

export function resetSegmenterTimestamp(): void {
  lastVideoTsMs = 0;
}

export async function segmentVideoFrameToMask(
  videoEl: HTMLVideoElement,
  maskCanvas: HTMLCanvasElement
): Promise<boolean> {
  if (
    !videoEl ||
    videoEl.readyState < 2 ||
    videoEl.videoWidth <= 0 ||
    videoEl.videoHeight <= 0
  ) {
    return false;
  }

  const segmenter = await getPersonSegmenter();
  if (!segmenter) {
    return false;
  }

  const nowMs = Math.max(
    lastVideoTsMs + 1,
    Math.round(performance.now())
  );
  lastVideoTsMs = nowMs;

  try {
    const result = segmenter.segmentForVideo(videoEl, nowMs);
    try {
      const confMask = result.confidenceMasks?.[0];
      if (!confMask) {
        return false;
      }

      const w = confMask.width;
      const h = confMask.height;
      const floats = confMask.getAsFloat32Array();

      if (maskCanvas.width !== w || maskCanvas.height !== h) {
        maskCanvas.width = w;
        maskCanvas.height = h;
      }

      const maskCtx = maskCanvas.getContext('2d');
      if (!maskCtx) {
        return false;
      }

      const imgData = maskCtx.createImageData(w, h);
      const pixels = imgData.data;

      // Soft feathered edge between 0.34 and 0.68 confidence
      for (let i = 0; i < floats.length; i++) {
        const p = floats[i];
        let alpha = 0;
        if (p >= 0.68) {
          alpha = 255;
        } else if (p > 0.34) {
          alpha = Math.round(((p - 0.34) / 0.34) * 255);
        }
        const offset = i * 4;
        pixels[offset] = 255;
        pixels[offset + 1] = 255;
        pixels[offset + 2] = 255;
        pixels[offset + 3] = alpha;
      }

      maskCtx.putImageData(imgData, 0, 0);
      return true;
    } finally {
      result.close();
    }
  } catch {
    return false;
  }
}
