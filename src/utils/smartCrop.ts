/**
 * Smart Thumbnail & Album Art AI Cropper
 * Inspired by V-Notch SmartThumbnailCropService & ArtworkFrameDetector.
 * 
 * Features:
 * 1. Automatic Pillarbox & Letterbox Detection: Trims black or dark margins common in YouTube / video thumbnails.
 * 2. Visual Saliency & Face / Subject Energy Analysis: Computes the focal point of dominant subjects.
 * 3. Optimal 1:1 Square Framing: Crops around the subject with portrait eye-level bias so heads/faces aren't chopped off.
 * 4. High-Performance In-Memory Cache: Fast instantaneous lookups for repeated tracks.
 */

// LRU Cache for cropped artworks by source signature
const cropCache = new Map<string, string>();
const MAX_CACHE_SIZE = 64;

interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Trims black/dark letterbox bars (top/bottom) or pillarbox bars (left/right)
 */
function detectContentBounds(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): Bounds {
  // Sample down to max 160x160 for fast analysis
  const sampleW = Math.min(width, 160);
  const sampleH = Math.min(height, 160);

  const offscreen = document.createElement('canvas');
  offscreen.width = sampleW;
  offscreen.height = sampleH;
  const offCtx = offscreen.getContext('2d', { willReadFrequently: true });
  if (!offCtx) return { x: 0, y: 0, width, height };

  offCtx.drawImage(ctx.canvas, 0, 0, sampleW, sampleH);
  const imgData = offCtx.getImageData(0, 0, sampleW, sampleH).data;

  const isDarkPixel = (r: number, g: number, b: number) => {
    // Luminance threshold for black/dark bars (< 26 out of 255)
    return 0.299 * r + 0.587 * g + 0.114 * b < 26;
  };

  let top = 0;
  for (let y = 0; y < sampleH * 0.4; y++) {
    let rowDarkCount = 0;
    for (let x = 0; x < sampleW; x += 2) {
      const idx = (y * sampleW + x) * 4;
      if (isDarkPixel(imgData[idx], imgData[idx + 1], imgData[idx + 2])) {
        rowDarkCount++;
      }
    }
    if (rowDarkCount > (sampleW / 2) * 0.88) {
      top = y;
    } else {
      break;
    }
  }

  let bottom = sampleH - 1;
  for (let y = sampleH - 1; y > sampleH * 0.6; y--) {
    let rowDarkCount = 0;
    for (let x = 0; x < sampleW; x += 2) {
      const idx = (y * sampleW + x) * 4;
      if (isDarkPixel(imgData[idx], imgData[idx + 1], imgData[idx + 2])) {
        rowDarkCount++;
      }
    }
    if (rowDarkCount > (sampleW / 2) * 0.88) {
      bottom = y;
    } else {
      break;
    }
  }

  let left = 0;
  for (let x = 0; x < sampleW * 0.4; x++) {
    let colDarkCount = 0;
    for (let y = top; y <= bottom; y += 2) {
      const idx = (y * sampleW + x) * 4;
      if (isDarkPixel(imgData[idx], imgData[idx + 1], imgData[idx + 2])) {
        colDarkCount++;
      }
    }
    const evaluatedHeight = Math.max(1, (bottom - top) / 2);
    if (colDarkCount > evaluatedHeight * 0.88) {
      left = x;
    } else {
      break;
    }
  }

  let right = sampleW - 1;
  for (let x = sampleW - 1; x > sampleW * 0.6; x--) {
    let colDarkCount = 0;
    for (let y = top; y <= bottom; y += 2) {
      const idx = (y * sampleW + x) * 4;
      if (isDarkPixel(imgData[idx], imgData[idx + 1], imgData[idx + 2])) {
        colDarkCount++;
      }
    }
    const evaluatedHeight = Math.max(1, (bottom - top) / 2);
    if (colDarkCount > evaluatedHeight * 0.88) {
      right = x;
    } else {
      break;
    }
  }

  const scaleX = width / sampleW;
  const scaleY = height / sampleH;

  const cleanX = Math.round(left * scaleX);
  const cleanY = Math.round(top * scaleY);
  const cleanW = Math.max(64, Math.round((right - left + 1) * scaleX));
  const cleanH = Math.max(64, Math.round((bottom - top + 1) * scaleY));

  return { x: cleanX, y: cleanY, width: cleanW, height: cleanH };
}

/**
 * Computes the optimal focal point (center of visual subject/interest)
 */
function computeSaliencyFocalPoint(
  ctx: CanvasRenderingContext2D,
  bounds: Bounds
): { focalX: number; focalY: number } {
  const sampleW = 64;
  const sampleH = 64;
  const offscreen = document.createElement('canvas');
  offscreen.width = sampleW;
  offscreen.height = sampleH;
  const offCtx = offscreen.getContext('2d', { willReadFrequently: true });

  if (!offCtx) {
    return {
      focalX: bounds.x + bounds.width / 2,
      focalY: bounds.y + bounds.height / 2,
    };
  }

  offCtx.drawImage(
    ctx.canvas,
    bounds.x,
    bounds.y,
    bounds.width,
    bounds.height,
    0,
    0,
    sampleW,
    sampleH
  );

  const imgData = offCtx.getImageData(0, 0, sampleW, sampleH).data;

  let totalWeight = 0;
  let weightedX = 0;
  let weightedY = 0;

  for (let y = 1; y < sampleH - 1; y++) {
    for (let x = 1; x < sampleW - 1; x++) {
      const idx = (y * sampleW + x) * 4;
      const r = imgData[idx];
      const g = imgData[idx + 1];
      const b = imgData[idx + 2];

      // Sobel gradient approximation for edges
      const idxRight = (y * sampleW + (x + 1)) * 4;
      const idxDown = ((y + 1) * sampleW + x) * 4;

      const edgeX = Math.abs(imgData[idxRight] - r) + Math.abs(imgData[idxRight + 1] - g);
      const edgeY = Math.abs(imgData[idxDown] - r) + Math.abs(imgData[idxDown + 1] - g);
      const edgeMagnitude = edgeX + edgeY;

      // Warm skin/face tone & saturation boost
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const saturation = maxC === 0 ? 0 : (maxC - minC) / maxC;
      const isWarm = r > g && g > b && r > 60;
      const skinBoost = isWarm ? 1.8 : 1.0;

      // Center bias weight
      const distFromCenterX = Math.abs(x - sampleW / 2) / (sampleW / 2);
      const centerFactor = 1.0 - distFromCenterX * 0.4;

      const energy = edgeMagnitude * saturation * skinBoost * centerFactor;

      if (energy > 12) {
        weightedX += x * energy;
        weightedY += y * energy;
        totalWeight += energy;
      }
    }
  }

  if (totalWeight === 0) {
    return {
      focalX: bounds.x + bounds.width / 2,
      focalY: bounds.y + bounds.height * 0.45,
    };
  }

  const normX = weightedX / totalWeight / sampleW;
  const normY = weightedY / totalWeight / sampleH;

  // Portrait eye-level bias: keep focal point in upper 40-50% for humans
  const biasedY = Math.min(0.55, Math.max(0.35, normY));

  return {
    focalX: bounds.x + normX * bounds.width,
    focalY: bounds.y + biasedY * bounds.height,
  };
}

/**
 * Smart-crops an input image URL into an optimal 1:1 square
 */
export async function smartCropToSquare(
  imageUrl: string,
  targetSize = 256
): Promise<string> {
  if (!imageUrl) return '';

  // Check cache
  const cached = cropCache.get(imageUrl);
  if (cached) return cached;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      try {
        const origW = img.naturalWidth || img.width;
        const origH = img.naturalHeight || img.height;

        // If already perfect square within 2% margin and no letterbox risk
        if (Math.abs(origW - origH) / Math.max(origW, origH) < 0.02) {
          cropCache.set(imageUrl, imageUrl);
          resolve(imageUrl);
          return;
        }

        // Draw original into work canvas
        const workCanvas = document.createElement('canvas');
        workCanvas.width = origW;
        workCanvas.height = origH;
        const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });
        if (!workCtx) {
          resolve(imageUrl);
          return;
        }

        workCtx.drawImage(img, 0, 0);

        // 1. Detect and strip black bars / letterboxing
        const cleanBounds = detectContentBounds(workCtx, origW, origH);

        // 2. Compute focal point
        const { focalX, focalY } = computeSaliencyFocalPoint(workCtx, cleanBounds);

        // 3. Optimal square crop size
        const cropSize = Math.min(cleanBounds.width, cleanBounds.height);

        // Center crop around focal point while keeping inside clean bounds
        let cropLeft = Math.round(focalX - cropSize / 2);
        let cropTop = Math.round(focalY - cropSize / 2);

        // Clamp to clean bounds
        if (cropLeft < cleanBounds.x) cropLeft = cleanBounds.x;
        if (cropLeft + cropSize > cleanBounds.x + cleanBounds.width) {
          cropLeft = cleanBounds.x + cleanBounds.width - cropSize;
        }

        if (cropTop < cleanBounds.y) cropTop = cleanBounds.y;
        if (cropTop + cropSize > cleanBounds.y + cleanBounds.height) {
          cropTop = cleanBounds.y + cleanBounds.height - cropSize;
        }

        // 4. Render into target square canvas
        const outputCanvas = document.createElement('canvas');
        outputCanvas.width = targetSize;
        outputCanvas.height = targetSize;
        const outCtx = outputCanvas.getContext('2d');
        if (!outCtx) {
          resolve(imageUrl);
          return;
        }

        outCtx.imageSmoothingEnabled = true;
        outCtx.imageSmoothingQuality = 'high';

        outCtx.drawImage(
          workCanvas,
          cropLeft,
          cropTop,
          cropSize,
          cropSize,
          0,
          0,
          targetSize,
          targetSize
        );

        const croppedDataUrl = outputCanvas.toDataURL('image/jpeg', 0.92);

        // Save to cache
        if (cropCache.size >= MAX_CACHE_SIZE) {
          const firstKey = cropCache.keys().next().value;
          if (firstKey) cropCache.delete(firstKey);
        }
        cropCache.set(imageUrl, croppedDataUrl);

        resolve(croppedDataUrl);
      } catch (err) {
        console.warn('SmartCrop failed, using original:', err);
        resolve(imageUrl);
      }
    };

    img.onerror = () => {
      resolve(imageUrl);
    };

    img.src = imageUrl;
  });
}
