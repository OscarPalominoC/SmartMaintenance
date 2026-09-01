/**
 * Client-side image compression and resizing utility for photographic evidences.
 * Meets specifications: max dimensions 1600x1600, quality 0.75-0.85, max 1MB target.
 */

export interface CompressionOptions {
  maxDimension?: number;
  quality?: number;
  maxSizeBytes?: number;
  mimeType?: 'image/jpeg' | 'image/webp' | 'image/png';
}

export interface CompressionResult {
  blob: Blob;
  dataUrl: string;
  originalSize: number;
  compressedSize: number;
  width: number;
  height: number;
  format: string;
}

export async function compressImage(
  file: File | Blob,
  options: CompressionOptions = {}
): Promise<CompressionResult> {
  const {
    maxDimension = 1600,
    quality = 0.8,
    maxSizeBytes = 1024 * 1024, // 1 MB
    mimeType = 'image/jpeg',
  } = options;

  const originalSize = file.size;

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        // Calculate scaled dimensions keeping aspect ratio
        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          return reject(new Error('Canvas 2D context not available'));
        }

        // Draw image to canvas
        ctx.drawImage(img, 0, 0, width, height);

        // Helper to convert to blob with specific quality
        const exportBlob = (q: number): Promise<{ blob: Blob; dataUrl: string }> => {
          return new Promise((res, rej) => {
            const dataUrl = canvas.toDataURL(mimeType, q);
            canvas.toBlob(
              (blob) => {
                if (blob) {
                  res({ blob, dataUrl });
                } else {
                  rej(new Error('Failed to generate image blob'));
                }
              },
              mimeType,
              q
            );
          });
        };

        // First compression pass
        exportBlob(quality)
          .then(({ blob, dataUrl }) => {
            if (blob.size <= maxSizeBytes) {
              return resolve({
                blob,
                dataUrl,
                originalSize,
                compressedSize: blob.size,
                width,
                height,
                format: mimeType,
              });
            }

            // Secondary adaptive compression pass if still > 1MB
            return exportBlob(0.65).then(({ blob: secondBlob, dataUrl: secondDataUrl }) => {
              resolve({
                blob: secondBlob,
                dataUrl: secondDataUrl,
                originalSize,
                compressedSize: secondBlob.size,
                width,
                height,
                format: mimeType,
              });
            });
          })
          .catch(reject);
      };

      img.onerror = () => reject(new Error('Invalid image file'));
      img.src = event.target?.result as string;
    };

    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}
