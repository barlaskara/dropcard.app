/**
 * Loads an uploaded image File into an ImageData buffer for DrawCode OpenCV processing.
 */
export async function loadImageFileAsImageData(
  file: File,
  includePreviewDataUrl = false,
): Promise<{ imageData: ImageData; dataUrl?: string }> {
  const img = new Image();
  const url = URL.createObjectURL(file);

  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Failed to load image file"));
      img.src = url;
    });

    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context unavailable");
    ctx.drawImage(img, 0, 0);

    return {
      imageData: ctx.getImageData(0, 0, canvas.width, canvas.height),
      dataUrl: includePreviewDataUrl ? canvas.toDataURL("image/png") : undefined,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
