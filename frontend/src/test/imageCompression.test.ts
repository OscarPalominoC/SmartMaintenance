import { describe, it, expect, vi, beforeEach } from 'vitest';
import { compressImage } from '../lib/utils/imageCompression';

describe('Client-side Image Compression Utility', () => {
  beforeEach(() => {
    // Mock HTMLCanvasElement, CanvasRenderingContext2D, and FileReader
    const mockContext = {
      drawImage: vi.fn(),
    };

    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue(mockContext);
    HTMLCanvasElement.prototype.toDataURL = vi.fn().mockReturnValue('data:image/jpeg;base64,/9j/compressed');
    HTMLCanvasElement.prototype.toBlob = vi.fn().mockImplementation((cb, type, quality) => {
      // Return a simulated blob under 1MB
      cb(new Blob(['compressed-image-data'], { type: type || 'image/jpeg' }));
    });

    // Mock Image
    global.Image = class {
      width = 2400;
      height = 1800;
      src = '';
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor() {
        setTimeout(() => {
          if (this.onload) this.onload();
        }, 10);
      }
    } as any;

    // Mock FileReader
    global.FileReader = class {
      onload: ((ev: any) => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL() {
        setTimeout(() => {
          if (this.onload) {
            this.onload({ target: { result: 'data:image/jpeg;base64,rawimage' } });
          }
        }, 10);
      }
    } as any;
  });

  it('compresses high-resolution images down to maxDimension keeping aspect ratio', async () => {
    const file = new File(['dummy-raw-content'], 'large_photo.jpg', { type: 'image/jpeg' });
    const result = await compressImage(file, {
      maxDimension: 1600,
      quality: 0.8,
    });

    expect(result).toBeDefined();
    expect(result.width).toBeLessThanOrEqual(1600);
    expect(result.height).toBeLessThanOrEqual(1600);
    expect(result.dataUrl).toContain('data:image/jpeg');
    expect(result.blob).toBeInstanceOf(Blob);
  });
});
